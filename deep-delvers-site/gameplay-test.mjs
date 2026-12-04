// End-to-end gameplay test against the LOCAL deployment's real engine API.
import { randomUUID } from "node:crypto";

const BASE = process.env.BASE || "http://localhost:8080";
let cookie = "";

async function api(method, path, body) {
  const headers = { "content-type": "application/json" };
  if (cookie) headers.cookie = cookie;
  if (method === "POST") headers.origin = BASE;
  const res = await fetch(BASE + path, { method, headers, body: body ? JSON.stringify(body) : undefined });
  const setCookie = res.headers.get("set-cookie");
  if (setCookie) cookie = setCookie.split(";")[0];
  const text = await res.text();
  let json; try { json = JSON.parse(text); } catch { json = { raw: text.slice(0, 200) }; }
  return { status: res.status, json };
}
const rid = () => "t" + randomUUID().replace(/-/g, "");
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
let pass = 0, fail = 0;
function check(name, cond, extra) {
  if (cond) { pass++; console.log(`  PASS  ${name}`); }
  else { fail++; console.log(`  FAIL  ${name} ${extra ?? ""}`); }
}

const ROOM = "localtest5";

// wait until the player is no longer immobilised (web/burn mechanics)
async function waitFree() {
  for (let i = 0; i < 40; i++) {
    const r = await api("GET", `/api/game?room=${ROOM}`);
    if (!r.json.ok) return;
    state = r.json.state;
    const wu = state.self?.webUntil || 0;
    if (Date.now() >= wu) return;
    await sleep(Math.min(wu - Date.now() + 150, 3000));
  }
}

// 1. health
{ const r = await api("GET", `/api/health?room=${ROOM}`);
  check("GET /api/health ok", r.status === 200 && r.json.ok === true, JSON.stringify(r.json).slice(0, 120)); }

// 2. initial state
let state;
{ const r = await api("GET", `/api/game?room=${ROOM}`);
  check("GET /api/game creates room", r.status === 200 && r.json.ok === true, JSON.stringify(r.json).slice(0, 200));
  state = r.json.state;
  check("state has region.tiles array", Array.isArray(state?.region?.tiles) && state.region.tiles.length > 0,
    `region keys: ${Object.keys(state?.region || {}).join(",")}`);
  console.log(`  region: ${state.region.name}, size=${state.region.size}, tiles=${state.region.tiles.length}, dug=${state.region.dug}/${state.region.total}`);
}

// 3. join
{ const r = await api("POST", "/api/game", { room: ROOM, requestId: rid(), action: { type: "join", name: "本地矿工" } });
  check("POST join", r.status === 200 && r.json.ok === true, JSON.stringify(r.json).slice(0, 200));
  if (r.json.ok) state = r.json.state; }
const me = state?.self;
check("self present", !!me && me.name === "本地矿工" && typeof me.balance === "number" && me.tools?.length > 0,
  JSON.stringify(me && { name: me.name, balance: me.balance, tools: me.tools?.length, inv: me.inventory }));
console.log(`  joined at (${me.x},${me.y}), balance=${me.balance}, tools=${me.tools.map(t => t.type).join(",")}, inv=${JSON.stringify(me.inventory)}`);

// 4. mine several tiles (real gameplay loop)
{
  const tiles = state.region.tiles.filter((t) => !t.dug && !t.bedrock && !t.scene);
  let mined = 0, lastMsg = "";
  for (const t of tiles.slice(0, 8)) {
    let r = await api("POST", "/api/game", { room: ROOM, requestId: rid(), action: { type: "mine", x: t.x, y: t.y } });
    if (!r.json.ok && r.json.error?.includes("确认")) {
      r = await api("POST", "/api/game", { room: ROOM, requestId: rid(), action: { type: "mine", x: t.x, y: t.y, confirm: true } });
    }
    if (r.json.ok) { mined++; lastMsg = r.json.message || ""; state = r.json.state; }
    await sleep(320); // engine enforces >=300ms between mines
    await waitFree();  // spider-web tiles immobilise the miner for a while
  }
  check("mine action works (>=3 tiles mined)", mined >= 3, `mined=${mined}`);
  console.log(`  mined ${mined} tiles, last message: ${lastMsg}`);
  const dugNow = state.region.tiles.filter((t) => t.dug).length;
  check("region dug count increased", dugNow >= mined, `dug=${dugNow}`);
  console.log(`  player inv after mining: ${JSON.stringify(state.self.inventory)}, balance=${state.self.balance}`);
}

// 5. torch a tile
{
  await waitFree();
  const t = state.region.tiles.find((t) => t.dug && !t.bedrock && !t.scene && !t.torch);
  const r = await api("POST", "/api/game", { room: ROOM, requestId: rid(), action: { type: "torch", x: t.x, y: t.y } });
  check("torch action works", r.json.ok === true, JSON.stringify(r.json).slice(0, 150));
  if (r.json.ok) { state = r.json.state; console.log(`  torch placed at ${t.x},${t.y}: ${r.json.message}`); }
}

// 6. craft + equip
{
  await waitFree();
  const r = await api("POST", "/api/game", { room: ROOM, requestId: rid(), action: { type: "craft", item: "wood_pickaxe", quantity: 1 } });
  check("craft wood_pickaxe", r.json.ok === true, JSON.stringify(r.json).slice(0, 150));
  if (r.json.ok) state = r.json.state;
  const newTool = state.self.tools[state.self.tools.length - 1];
  const r2 = await api("POST", "/api/game", { room: ROOM, requestId: rid(), action: { type: "equip", toolId: newTool?.id } });
  check("equip tool", r2.json.ok === true, JSON.stringify(r2.json).slice(0, 120));
}

// 7. buy + sell on market
{
  await waitFree();
  const r = await api("POST", "/api/game", { room: ROOM, requestId: rid(), action: { type: "buy", item: "torch", quantity: 2 } });
  check("buy torch x2", r.json.ok === true, JSON.stringify(r.json).slice(0, 150));
  if (r.json.ok) state = r.json.state;
  const r2 = await api("POST", "/api/game", { room: ROOM, requestId: rid(), action: { type: "list", item: "stick", quantity: 1, price: 50 } });
  check("list item on market", r2.json.ok === true, JSON.stringify(r2.json).slice(0, 150));
}

// 8. idempotent retry with same requestId (buy again, same id -> repeated, no double charge)
{
  await waitFree();
  const id = rid();
  const before = (await api("GET", `/api/game?room=${ROOM}`)).json.state.self.inventory.torch || 0;
  const a = await api("POST", "/api/game", { room: ROOM, requestId: id, action: { type: "buy", item: "torch", quantity: 1 } });
  const b = await api("POST", "/api/game", { room: ROOM, requestId: id, action: { type: "buy", item: "torch", quantity: 1 } });
  const after = (await api("GET", `/api/game?room=${ROOM}`)).json.state.self.inventory.torch || 0;
  check("same requestId retried -> repeated receipt, item granted once",
    a.json.ok === true && b.json.ok === true && b.json.repeated === true && after - before === 1,
    JSON.stringify({ a: a.json.ok, bRepeated: b.json.repeated, bMsg: b.json.message, before, after }).slice(0, 250));
}

// 9. history endpoint
{ const r = await api("GET", `/api/history?room=${ROOM}`);
  check("GET /api/history ok", r.status === 200 && r.json.ok === true && Array.isArray(r.json.rounds)); }

// 10. final state sanity + logs show gameplay happened
{
  const r = await api("GET", `/api/game?room=${ROOM}`);
  const s = r.json.state;
  check("final state ok, player active", r.json.ok && s.self?.status === "active");
  console.log(`  final: balance=${s.self.balance} mined=${s.self.mined} inv=${JSON.stringify(s.self.inventory)}`);
  console.log(`  recent logs: ${s.logs.slice(-5).map((l) => l.message || l.text || JSON.stringify(l)).join(" | ").slice(0, 300)}`);
}

// 11. cross-origin rejection
{
  const res = await fetch(BASE + "/api/game", {
    method: "POST",
    headers: { "content-type": "application/json", origin: "https://evil.example.com", cookie },
    body: JSON.stringify({ room: ROOM, requestId: rid(), action: { type: "map" } }),
  });
  const j = await res.json();
  check("cross-origin POST rejected 403", res.status === 403 && j.ok === false, `${res.status}`);
}

console.log(`\nRESULT: ${pass} passed, ${fail} failed`);
process.exit(fail ? 1 : 0);
