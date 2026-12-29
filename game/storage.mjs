/** Durable, server-only room storage. D1 batch is a transaction. Every write is
 * conditional on one successful version compare-and-swap, including receipts.
 * Sharding by player/region avoids D1's per-row size limit for an expanding world.
 */
const rows = (result) => result?.results || [];

export function splitWorld(world) {
  const { players = {}, regions = {}, ...meta } = world;
  const parts = new Map();
  for (const [id, player] of Object.entries(players)) {
    const { lastSeen, ...persistent } = player;
    parts.set(`p:${id}`, JSON.stringify(persistent));
  }
  for (const [id, region] of Object.entries(regions)) parts.set(`r:${id}`, JSON.stringify(region));
  return { meta: JSON.stringify(meta), parts };
}

export async function loadRoom(db, room) {
  const result = await db.batch([
    db.prepare("SELECT version, meta FROM delver_rooms WHERE room = ?").bind(room),
    db.prepare("SELECT part_key, data FROM delver_parts WHERE room = ?").bind(room),
    db.prepare("SELECT player_id, seen_at FROM delver_presence WHERE room = ?").bind(room),
  ]);
  const head = rows(result[0])[0];
  if (!head) return null;
  const world = { ...JSON.parse(head.meta), players: {}, regions: {} };
  const parts = new Map();
  for (const row of rows(result[1])) {
    parts.set(row.part_key, row.data);
    const target = row.part_key.startsWith("p:") ? world.players : world.regions;
    target[row.part_key.slice(2)] = JSON.parse(row.data);
  }
  for (const p of Object.values(world.players)) p.lastSeen = 0;
  for (const row of rows(result[2])) if (world.players[row.player_id]) world.players[row.player_id].lastSeen = row.seen_at;
  return { world, version: head.version, meta: head.meta, parts };
}

export async function createRoom(db, room, world, now) {
  const commit = crypto.randomUUID();
  const split = splitWorld(world);
  const statements = [db.prepare("INSERT INTO delver_rooms (room, version, meta, commit_id, updated_at) VALUES (?, 0, ?, ?, ?) ON CONFLICT(room) DO NOTHING").bind(room, split.meta, commit, now)];
  for (const [key, data] of split.parts) statements.push(db.prepare("INSERT INTO delver_parts (room, part_key, data) SELECT ?, ?, ? WHERE EXISTS (SELECT 1 FROM delver_rooms WHERE room = ? AND commit_id = ?) ON CONFLICT(room, part_key) DO NOTHING").bind(room, key, data, room, commit));
  await db.batch(statements);
  return loadRoom(db, room);
}

export async function receiptFor(db, room, playerId, requestId) {
  return db.prepare("SELECT action_hash, message, round_id FROM delver_receipts WHERE room = ? AND player_id = ? AND request_id = ?").bind(room, playerId, requestId).first();
}

export async function saveRoom(db, room, snapshot, world, now, receipt = null, history = null) {
  let next = splitWorld(world);
  const sameRound = world.id === snapshot.world.id;
  const changed = next.meta !== snapshot.meta || next.parts.size !== snapshot.parts.size || [...next.parts].some(([k, v]) => snapshot.parts.get(k) !== v);
  if (!changed && !receipt && !history) return { saved: true, version: snapshot.version, unchanged: true };
  const commit = crypto.randomUUID(), version = snapshot.version + 1;
  world.revision = version;
  const { players: _p, regions: _r, ...metaOnly } = world;
  next = { meta: JSON.stringify(metaOnly), parts: next.parts };
  const guard = "EXISTS (SELECT 1 FROM delver_rooms WHERE room = ? AND commit_id = ?)";
  const statements = [db.prepare("UPDATE delver_rooms SET version = ?, meta = ?, commit_id = ?, updated_at = ? WHERE room = ? AND version = ?").bind(version, next.meta, commit, now, room, snapshot.version)];
  if (!sameRound) {
    statements.push(db.prepare(`DELETE FROM delver_parts WHERE room = ? AND ${guard}`).bind(room, room, commit));
    statements.push(db.prepare(`DELETE FROM delver_presence WHERE room = ? AND ${guard}`).bind(room, room, commit));
  } else {
    for (const key of snapshot.parts.keys()) if (!next.parts.has(key)) statements.push(db.prepare(`DELETE FROM delver_parts WHERE room = ? AND part_key = ? AND ${guard}`).bind(room, key, room, commit));
  }
  for (const [key, data] of next.parts) {
    if (sameRound && snapshot.parts.get(key) === data) continue;
    statements.push(db.prepare(`INSERT INTO delver_parts (room, part_key, data) SELECT ?, ?, ? WHERE ${guard} ON CONFLICT(room, part_key) DO UPDATE SET data = excluded.data`).bind(room, key, data, room, commit));
  }
  if (receipt) statements.push(db.prepare(`INSERT INTO delver_receipts (room, player_id, request_id, action_hash, round_id, message, created_at) SELECT ?, ?, ?, ?, ?, ?, ? WHERE ${guard} ON CONFLICT(room, player_id, request_id) DO NOTHING`).bind(room, receipt.playerId, receipt.requestId, receipt.actionHash, world.id, receipt.message, now, room, commit));
  if (history) statements.push(db.prepare(`INSERT INTO delver_history (room, round_id, ended_at, summary) SELECT ?, ?, ?, ? WHERE ${guard} ON CONFLICT(room, round_id) DO NOTHING`).bind(room, history.id, history.endedAt, JSON.stringify(history), room, commit));
  const result = await db.batch(statements);
  return { saved: (result[0]?.meta?.changes || 0) === 1, version };
}

export async function heartbeat(db, room, playerId, now) {
  await db.prepare("INSERT INTO delver_presence (room, player_id, seen_at) VALUES (?, ?, ?) ON CONFLICT(room, player_id) DO UPDATE SET seen_at = excluded.seen_at").bind(room, playerId, now).run();
}

export async function historyFor(db, room) {
  const result = await db.prepare("SELECT summary FROM delver_history WHERE room = ? ORDER BY ended_at DESC LIMIT 20").bind(room).all();
  return rows(result).map((r) => JSON.parse(r.summary));
}
