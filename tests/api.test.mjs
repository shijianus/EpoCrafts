import test from "node:test";
import assert from "node:assert/strict";
import { testDatabase } from "./d1-fixture.mjs";
import { handleGameRequest } from "../game/http.mjs";
import { loadRoom, saveRoom } from "../game/storage.mjs";
import { DAY, NEXT_ROUND_MS } from "../game/config.mjs";
import { miningCredit } from "../game/economy.mjs";

const NOW = 1795359600000, ORIGIN = "https://game.example";
async function request(db, { action, cookie = "", room = "world", now = NOW, requestId = crypto.randomUUID(), headers = {} } = {}) {
  const req = new Request(`${ORIGIN}/api/game?room=${room}`, {
    method: action ? "POST" : "GET",
    headers: { ...(cookie ? { cookie } : {}), ...(action ? { "content-type": "application/json", origin: ORIGIN } : {}), ...headers },
    ...(action ? { body: JSON.stringify({ room, action, requestId }) } : {}),
  });
  const response = await handleGameRequest(req, { DB: db }, { now });
  const data = await response.json();
  return { status: response.status, data, cookie: response.headers.get("set-cookie")?.split(";")[0] || cookie, headers: response.headers };
}
async function miner(db, name, now = NOW) {
  const guest = await request(db, { now });
  const joined = await request(db, { cookie: guest.cookie, action: { type: "join", name }, now });
  assert.equal(joined.status, 200, joined.data.error);
  return { cookie: guest.cookie, playerId: joined.data.state.self.id, state: joined.data.state };
}
async function forceTile(db, x, y) {
  const snap = await loadRoom(db, "world"), next = structuredClone(snap.world);
  const r = Object.values(next.regions)[0], t = r.tiles.find((t) => t.x === x && t.y === y);
  Object.assign(t, { bedrock: false, dug: false, material: "dirt", outcome: { kind: "coal", quantity: 3, amount: 133 }, trap: null, torch: null, lava: null, secondaryTnt: null, bonusItems: [], scene: null, outcrop: null });
  r.pearlCount = 5; r.monsters = []; r.structure = null; r.lavaFields = [];
  assert.equal((await saveRoom(db, "world", snap, next, NOW)).saved, true);
  return r;
}

test("anonymous access gives a real redacted shared map and a protected session cookie", async () => {
  const db = testDatabase();
  const result = await request(db);
  assert.equal(result.status, 200);
  assert.equal(result.data.state.self, null);
  assert.equal(result.data.state.region.tiles.length, 100);
  assert.match(result.headers.get("set-cookie"), /HttpOnly/);
  assert.match(result.headers.get("set-cookie"), /Secure/);
  assert.match(result.headers.get("set-cookie"), /SameSite=Strict/);
  assert.doesNotMatch(JSON.stringify(result.data), /"(?:rng|outcome|firstPearlAt|endThrowAt)"\s*:/);
  db.close();
});

test("two separate sessions share mining while inventories and identities remain private", async () => {
  const db = testDatabase(), alice = await miner(db, "阿矿"), bob = await miner(db, "小矿");
  assert.notEqual(alice.playerId, bob.playerId);
  assert.equal(alice.state.region.id, bob.state.region.id);
  const forcedRegion = await forceTile(db, 0, 0);
  const before = (await request(db, { cookie: alice.cookie })).data.state.self.balance;
  const race = await Promise.all([
    request(db, { cookie: alice.cookie, action: { type: "mine", x: 0, y: 0, confirm: true }, now: NOW + 2000 }),
    request(db, { cookie: bob.cookie, action: { type: "mine", x: 0, y: 0, confirm: true }, now: NOW + 2000 }),
  ]);
  assert.equal(race.filter((r) => r.status === 200).length, 1);
  assert.equal(race.filter((r) => r.status === 400).length, 1);
  const [a, b] = await Promise.all([request(db, { cookie: alice.cookie, now: NOW + 3000 }), request(db, { cookie: bob.cookie, now: NOW + 3000 })]);
  assert.equal(a.data.state.region.tiles[0].dug, true);
  assert.equal(b.data.state.region.tiles[0].dug, true);
  assert.equal(a.data.state.self.balance + b.data.state.self.balance, before * 2 + miningCredit(133, forcedRegion));
  assert.equal(a.data.state.leaderboard.some((p) => "inventory" in p), false);
  assert.doesNotMatch(JSON.stringify(b.data.state), /"(?:rng|outcome|firstPearlAt|endThrowAt)"\s*:/);
  db.close();
});

test("retrying the same successful action ID never spends or rewards twice", async () => {
  const db = testDatabase(), alice = await miner(db, "阿矿");
  await forceTile(db, 0, 0);
  const requestId = "one-action-exactly-once", action = { type: "mine", x: 0, y: 0, confirm: true };
  const first = await request(db, { cookie: alice.cookie, action, requestId, now: NOW + 1000 });
  const retry = await request(db, { cookie: alice.cookie, action, requestId, now: NOW + 2000 });
  assert.equal(first.status, 200, first.data.error);
  assert.equal(retry.status, 200, retry.data.error);
  assert.equal(retry.data.repeated, true);
  assert.equal(retry.data.state.self.balance, first.data.state.self.balance);
  assert.equal(retry.data.state.self.tools.length, first.data.state.self.tools.length);
  const collision = await request(db, { cookie: alice.cookie, action: { type: "buy", item: "stick", quantity: 1 }, requestId, now: NOW + 3000 });
  assert.equal(collision.status, 409);
  assert.equal(collision.data.state.self.balance, first.data.state.self.balance);
  db.close();
});

test("API rolls back invalid actions, ignores forged authority, and rejects cross-site mutation", async () => {
  const db = testDatabase(), alice = await miner(db, "阿矿");
  const bad = await request(db, { cookie: alice.cookie, action: { type: "buy", item: "stick", quantity: -1, balance: 99999999, playerId: "another-player" }, now: NOW + 1000 });
  assert.equal(bad.status, 400);
  const after = await request(db, { cookie: alice.cookie, now: NOW + 2000 });
  assert.equal(after.data.state.self.balance, alice.state.self.balance);
  assert.deepEqual(after.data.state.self.inventory, alice.state.self.inventory);
  const forbidden = await request(db, { cookie: alice.cookie, action: { type: "buy", item: "stick", quantity: 1 }, headers: { origin: "https://evil.example", "sec-fetch-site": "cross-site" } });
  assert.equal(forbidden.status, 403);
  db.close();
});

test("reload resumes the same miner; private records cannot be read with a forged cookie", async () => {
  const db = testDatabase(), alice = await miner(db, "阿矿");
  const reload = await request(db, { cookie: alice.cookie, now: NOW + 1000 });
  assert.equal(reload.data.state.self.id, alice.playerId);
  const fake = await request(db, { cookie: `delver_session_v2=${"0".repeat(64)}`, now: NOW + 2000 });
  assert.equal(fake.data.state.self, null);
  const again = await request(db, { cookie: alice.cookie, action: { type: "join", name: "另一个名字" }, now: NOW + 3000 });
  assert.equal(again.data.state.self.tools.length, alice.state.self.tools.length);
  assert.equal(again.data.state.self.balance, alice.state.self.balance);
  db.close();
});

test("a game day settles atomically, resets at the next round deadline, and preserves public history", async () => {
  const db = testDatabase(), alice = await miner(db, "阿矿");
  const endsAt = NOW + DAY, nextRoundAt = endsAt + NEXT_ROUND_MS;
  assert.equal(alice.state.world.endsAt, endsAt);
  const before = await request(db, { cookie: alice.cookie, now: endsAt - 1 });
  assert.equal(before.data.state.world.status, "active");
  const end = await request(db, { cookie: alice.cookie, now: endsAt });
  assert.equal(end.data.state.world.status, "ended");
  assert.equal(end.data.state.world.nextRoundAt, nextRoundAt);
  assert.equal(end.data.state.self.balance, 0);
  assert.equal(end.data.state.self.settlement.amount, alice.state.self.balance);
  const waiting = await request(db, { cookie: alice.cookie, now: nextRoundAt - 1 });
  assert.equal(waiting.data.state.world.status, "ended");
  assert.equal(waiting.data.state.world.id, end.data.state.world.id);
  const next = await request(db, { cookie: alice.cookie, now: nextRoundAt });
  assert.equal(next.data.state.world.status, "active");
  assert.equal(next.data.state.self, null);
  assert.notEqual(next.data.state.world.id, end.data.state.world.id);
  const response = await handleGameRequest(new Request(`${ORIGIN}/api/history?room=world`), { DB: db }, { now: nextRoundAt });
  const history = await response.json();
  assert.equal(history.rounds.length, 1);
  assert.equal(history.rounds[0].id, end.data.state.world.id);
  assert.doesNotMatch(JSON.stringify(history), /"(?:rng|outcome|firstPearlAt|endThrowAt)"\s*:/);
  db.close();
});

test("two buyers competing for one listing transfer the escrow and payment exactly once", async () => {
  const db = testDatabase(), seller = await miner(db, "卖家"), a = await miner(db, "买家甲"), b = await miner(db, "买家乙");
  const listed = await request(db, { cookie: seller.cookie, action: { type: "list", item: "stick", quantity: 2, price: 47 }, now: NOW + 1000 });
  assert.equal(listed.status, 200, listed.data.error);
  assert.equal(listed.data.state.self.inventory.stick, 4);
  const listingId = listed.data.state.ownListings[0].id;
  const race = await Promise.all([
    request(db, { cookie: a.cookie, action: { type: "purchase", listingId }, now: NOW + 2000 }),
    request(db, { cookie: b.cookie, action: { type: "purchase", listingId }, now: NOW + 2000 }),
  ]);
  assert.equal(race.filter(r => r.status === 200).length, 1);
  assert.equal(race.filter(r => r.status === 400).length, 1);
  const buyers = await Promise.all([request(db, { cookie: a.cookie, now: NOW + 3000 }), request(db, { cookie: b.cookie, now: NOW + 3000 })]);
  assert.equal(buyers.reduce((sum,r) => sum + r.data.state.self.inventory.stick, 0), 14);
  assert.equal(buyers.reduce((sum,r) => sum + r.data.state.self.balance, 0), 3673 * 2 - 94);
  const finalSeller = await request(db, { cookie: seller.cookie, now: NOW + 3000 });
  const tradeAchievement = finalSeller.data.state.achievements.find(x => x.id === "first_trade");
  assert.equal(finalSeller.data.state.self.balance, 3673 + 94 + tradeAchievement.reward);
  assert.equal(finalSeller.data.state.market.length, 0);
  db.close();
});

test("settlement cancels escrow and prevents post-settlement sales or account reuse", async () => {
  const db = testDatabase(), seller = await miner(db, "卖家"), buyer = await miner(db, "买家");
  const listed = await request(db, { cookie: seller.cookie, action: { type: "list", item: "stick", quantity: 2, price: 47 }, now: NOW + 1000 });
  const listingId = listed.data.state.ownListings[0].id;
  const settled = await request(db, { cookie: seller.cookie, action: { type: "settle", confirm: true }, now: NOW + 2000 });
  assert.equal(settled.status, 200);
  assert.equal(settled.data.state.self.status, "settled");
  assert.deepEqual(settled.data.state.self.inventory, {});
  assert.equal(settled.data.state.market.length, 0);
  const buy = await request(db, { cookie: buyer.cookie, action: { type: "purchase", listingId }, now: NOW + 3000 });
  assert.equal(buy.status, 400);
  assert.equal(buy.data.state.self.balance, 3673);
  const rejoin = await request(db, { cookie: seller.cookie, action: { type: "join", name: "换个名字" }, now: NOW + 4000 });
  assert.equal(rejoin.data.state.self.status, "settled");
  assert.equal(rejoin.data.state.self.tools.length, 0);
  db.close();
});
