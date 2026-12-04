import test from "node:test";
import assert from "node:assert/strict";
import { testDatabase } from "./d1-fixture.mjs";
import { createRoom, loadRoom, saveRoom, heartbeat, receiptFor, historyFor } from "../game/storage.mjs";

const initial = () => ({ id: "round-a", revision: 0, startedAt: 1000, endsAt: 86401000, status: "active", players: { alice: { id: "alice", balance: 3673, lastSeen: 1000, inventory: { iron: 2 } } }, regions: { start: { id: "start", tiles: [{ dug: false, hidden: "tnt" }] } } });
const receipt = (requestId, message) => ({ playerId: "alice", requestId, actionHash: requestId, message });

test("D1 shards survive reload; presence remains separate from economic state", async () => {
  const db = testDatabase();
  await createRoom(db, "world", initial(), 1000);
  await heartbeat(db, "world", "alice", 2200);
  const saved = await loadRoom(db, "world");
  assert.equal(saved.world.players.alice.balance, 3673);
  assert.equal(saved.world.players.alice.lastSeen, 2200);
  assert.equal(saved.world.regions.start.tiles[0].hidden, "tnt");
  const result = await saveRoom(db, "world", saved, structuredClone(saved.world), 2300);
  assert.equal(result.unchanged, true);
  assert.equal(result.version, 0);
  db.close();
});

test("two miners racing for a tile commit exactly one payout and one receipt", async () => {
  const db = testDatabase();
  await createRoom(db, "world", initial(), 1000);
  const [a, b] = await Promise.all([loadRoom(db, "world"), loadRoom(db, "world")]);
  const aw = structuredClone(a.world), bw = structuredClone(b.world);
  aw.players.alice.balance += 101; aw.regions.start.tiles[0].dug = true;
  bw.players.alice.balance += 202; bw.regions.start.tiles[0].dug = true;
  const results = await Promise.all([saveRoom(db, "world", a, aw, 2000, receipt("request-a", "101")), saveRoom(db, "world", b, bw, 2000, receipt("request-b", "202"))]);
  assert.deepEqual(results.map((r) => r.saved), [true, false]);
  const final = await loadRoom(db, "world");
  assert.equal(final.world.players.alice.balance, 3774);
  assert.equal(final.version, 1);
  assert.equal(final.world.regions.start.tiles[0].dug, true);
  assert.equal((await receiptFor(db, "world", "alice", "request-a")).message, "101");
  assert.equal(await receiptFor(db, "world", "alice", "request-b"), null);
  db.close();
});

test("room initialization racing does not overwrite an existing world", async () => {
  const db = testDatabase();
  const second = initial(); second.players.alice.balance = 999;
  await Promise.all([createRoom(db, "world", initial(), 1000), createRoom(db, "world", second, 1001)]);
  const result = await loadRoom(db, "world");
  assert.equal(result.world.players.alice.balance, 3673);
  db.close();
});

test("next round replaces all old shards and atomically records the settlement", async () => {
  const db = testDatabase();
  await createRoom(db, "world", initial(), 1000);
  const snapshot = await loadRoom(db, "world");
  const next = { ...initial(), id: "round-b", players: {}, regions: { new: { id: "new", tiles: [] } } };
  await saveRoom(db, "world", snapshot, next, 10000, null, { id: "round-a", endedAt: 9999, settlements: [{ id: "alice", amount: 3673 }] });
  const result = await loadRoom(db, "world");
  assert.deepEqual(Object.keys(result.world.players), []);
  assert.deepEqual(Object.keys(result.world.regions), ["new"]);
  assert.equal((await historyFor(db, "world"))[0].settlements[0].amount, 3673);
  db.close();
});

test("separate room codes never share map, money, inventory or history", async () => {
  const db = testDatabase();
  await createRoom(db, "one", initial(), 1000);
  const other = initial(); other.players.alice.balance = 123;
  await createRoom(db, "two", other, 1000);
  const a = await loadRoom(db, "one");
  const changed = structuredClone(a.world); changed.players.alice.balance = 9999;
  await saveRoom(db, "one", a, changed, 2000);
  assert.equal((await loadRoom(db, "two")).world.players.alice.balance, 123);
  db.close();
});
