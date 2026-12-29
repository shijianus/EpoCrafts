import { createWorld, join, tick, act, view } from "./engine.mjs";
import { loadRoom, createRoom, saveRoom, receiptFor, heartbeat, historyFor } from "./storage.mjs";
import { VERSION as API_VERSION, NEXT_ROUND_MS } from "./config.mjs";

const COOKIE = "delver_session_v2";
const SESSION_LIFETIME = 30 * 86400_000;
const json = (body, status = 200, cookie = null) => {
  const headers = new Headers({ "content-type": "application/json; charset=utf-8", "cache-control": "private, no-store, max-age=0", "x-content-type-options": "nosniff", "referrer-policy": "same-origin" });
  if (cookie) headers.set("set-cookie", cookie);
  return new Response(JSON.stringify(body), { status, headers });
};
export const hash = async (value) => Array.from(new Uint8Array(await crypto.subtle.digest("SHA-256", new TextEncoder().encode(value))), (b) => b.toString(16).padStart(2, "0")).join("");

async function sessionFor(request, db, now) {
  const existing = (request.headers.get("cookie") || "").split(";").map((s) => s.trim()).find((s) => s.startsWith(`${COOKIE}=`))?.slice(COOKIE.length + 1);
  if (existing && /^[a-f0-9]{64}$/.test(existing)) {
    const session = await db.prepare("SELECT player_id, expires_at FROM delver_sessions WHERE token_hash = ?").bind(await hash(existing)).first();
    if (session && session.expires_at > now) return { playerId: session.player_id, cookie: null };
  }
  const bytes = crypto.getRandomValues(new Uint8Array(32));
  const token = Array.from(bytes, (b) => b.toString(16).padStart(2, "0")).join("");
  const playerId = crypto.randomUUID();
  await db.prepare("INSERT INTO delver_sessions (token_hash, player_id, expires_at, created_at) VALUES (?, ?, ?, ?)").bind(await hash(token), playerId, now + SESSION_LIFETIME, now).run();
  const secure = new URL(request.url).protocol === "https:" ? "; Secure" : "";
  return { playerId, cookie: `${COOKIE}=${token}; Path=/; HttpOnly; SameSite=Strict; Max-Age=2592000${secure}` };
}

function roomCode(input) {
  const room = String(input || "world").trim().toLowerCase();
  if (!/^[a-z0-9][a-z0-9-]{2,23}$/.test(room)) throw new Error("房间代码须为3–24位英文、数字或连字符。");
  return room;
}

function seed() { return crypto.getRandomValues(new Uint32Array(1))[0] || 1729; }
function makeWorld(now) { return createWorld({ now, seed: seed(), id: crypto.randomUUID() }); }

function publicState(world, playerId, now, room) {
  const state = view(world, playerId, now);
  state.room = room;
  state.serverVersion = API_VERSION;
  state.world.now = now;
  if (world.status === "ended") state.world.nextRoundAt = (world.endedAt || world.endsAt) + NEXT_ROUND_MS;
  if (world.previousRound) state.world.previousRound = world.previousRound;
  return state;
}

function summaryFor(world, now) {
  const state = view(world, null, now);
  return { id: world.id, startedAt: world.startedAt, endedAt: world.endedAt || now, reason: world.endReason || "本局已结算", settlements: state.world?.settlements || state.settlements || [], rewardSettlement: state.world?.rewardSettlement || null, leaderboard: state.leaderboard || [], achievements: state.achievements || [] };
}

/** All requests derive the player identity from the HttpOnly session. No client
 * balances, outcomes, times, experience, inventory or player IDs are accepted.
 */
export async function handleGameRequest(request, env, options = {}) {
  const now = options.now ?? Date.now(), db = env.DB;
  if (!db) return json({ ok: false, error: "共享矿区的数据库暂不可用，请稍后重试。" }, 503);
  const url = new URL(request.url);
  if (url.pathname === "/api/health") {
    try { await db.prepare("SELECT room FROM delver_rooms LIMIT 1").first(); return json({ ok: true, version: API_VERSION, storage: "D1", authority: "server", now }); }
    catch { return json({ ok: false, error: "数据库尚未就绪。" }, 503); }
  }
  if (!["GET", "POST"].includes(request.method)) return json({ ok: false, error: "不支持的请求方式。" }, 405);
  if (request.method === "POST") {
    const origin = request.headers.get("origin");
    const forwardedHost = request.headers.get("x-forwarded-host");
    const expectedHost = url.host;
    let suppliedHost = "";
    try { suppliedHost = origin ? new URL(origin).host : ""; } catch { return json({ ok: false, error: "请求来源无效。" }, 403); }
    if (request.headers.get("sec-fetch-site") === "cross-site" || (origin && suppliedHost !== expectedHost && suppliedHost !== forwardedHost)) return json({ ok: false, error: "请从游戏页面发送操作。" }, 403);
    if (!(request.headers.get("content-type") || "").startsWith("application/json")) return json({ ok: false, error: "请求须为JSON格式。" }, 415);
  }
  let body = {}, room;
  try {
    if (request.method === "POST") {
      const text = await request.text();
      if (text.length > 8192) return json({ ok: false, error: "请求过大。" }, 413);
      body = JSON.parse(text);
      if (!body || typeof body !== "object" || Array.isArray(body)) throw new Error("操作格式无效。");
    }
    room = roomCode(body.room || url.searchParams.get("room"));
  } catch (error) { return json({ ok: false, error: error instanceof SyntaxError ? "请求内容无效。" : error.message }, 400); }
  if (url.pathname === "/api/history") return json({ ok: true, room, rounds: await historyFor(db, room) });
  if (url.pathname !== "/api/game") return json({ ok: false, error: "接口不存在。" }, 404);

  const session = await sessionFor(request, db, now);
  const action = request.method === "POST" ? body.action : null;
  if (action && (typeof action !== "object" || Array.isArray(action) || typeof action.type !== "string")) return json({ ok: false, error: "请选择有效操作。" }, 400, session.cookie);
  if (request.method === "POST" && !action) return json({ ok: false, error: "缺少操作。" }, 400, session.cookie);
  if (action && !/^[a-zA-Z0-9_-]{8,80}$/.test(body.requestId || "")) return json({ ok: false, error: "操作编号无效，请刷新后重试。" }, 400, session.cookie);
  const actionHash = action ? await hash(JSON.stringify(action)) : null;
  for (let attempt = 0; attempt < 8; attempt++) {
    let snapshot = await loadRoom(db, room);
    if (!snapshot) snapshot = await createRoom(db, room, makeWorld(now), now);
    let world = snapshot.world, history = null;
    tick(world, now);
    if (world.status === "ended" && now >= (world.endedAt || world.endsAt) + NEXT_ROUND_MS) {
      history = summaryFor(world, now);
      world = makeWorld(now);
      world.previousRound = history;
    }
    // Evaluate historical stage debuffs against previously recorded presence.
    // A miner returning after hours offline was not online at those events.
    const player = world.players[session.playerId];
    if (player?.status === "active") {
      if (action || now - (player.lastSeen || 0) >= 5_000) {
        await heartbeat(db, room, session.playerId, now);
      }
      player.lastSeen = now;
    }
    let error = null, message = "", receipt = null, repeated = false;
    if (action) {
      const prior = await receiptFor(db, room, session.playerId, body.requestId);
      if (prior) {
        if (prior.action_hash !== actionHash) error = { text: "操作编号已用于其他操作，请重新操作。", status: 409 };
        else { repeated = true; message = prior.message; }
      } else {
        const candidate = structuredClone(world);
        try {
          let result;
          if (action.type === "join") {
            const name = String(action.name || "").normalize("NFKC").trim().replace(/[\x00-\x1f\x7f<>]/g, "");
            if (name.length < 2 || name.length > 16) throw new Error("矿工昵称需要2–16个字符。");
            if (Object.values(candidate.players).filter((p) => p.status === "active").length >= 64 && !candidate.players[session.playerId]) throw new Error("本矿区已有64位矿工，请使用另一个房间代码。");
            result = join(candidate, { id: session.playerId, name }, now);
            if (candidate.players[session.playerId]) candidate.players[session.playerId].lastSeen = now;
          } else {
            if (!candidate.players[session.playerId]) throw new Error("请先输入昵称加入矿区。");
            result = act(candidate, session.playerId, action, now);
          }
          message = typeof result === "string" ? result : (result?.message || "操作已完成");
          world = candidate;
          receipt = { playerId: session.playerId, requestId: body.requestId, actionHash, message };
        } catch (err) {
          error = { text: err.message || "本次操作未完成，请重试。", status: 400 };
          if (err.code === "CONFIRM_REQUIRED" || err.confirmRequired) error.code = "CONFIRM_REQUIRED";
        }
      }
    }
    const saved = await saveRoom(db, room, snapshot, world, now, receipt, history);
    if (!saved.saved) continue;
    if (action?.type === "join" && !error && world.players[session.playerId]?.status === "active") await heartbeat(db, room, session.playerId, now);
    const state = publicState(world, session.playerId, now, room);
    if (error) return json({ ok: false, error: error.text, code: error.code, state, version: saved.version, serverNow: now }, error.status, session.cookie);
    // Time spent loading and persisting the round already counts towards a swing.
    return json({ ok: true, state, message, repeated, version: saved.version, serverNow: options.now ?? Date.now(), session: true }, 200, session.cookie);
  }
  return json({ ok: false, error: "同一矿格正在发生其他操作，请重试；本次请求不会重复扣款。", retryable: true }, 409, session.cookie);
}
