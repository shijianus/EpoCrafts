import { sqliteTable, text, integer, primaryKey, index } from "drizzle-orm/sqlite-core";

// Head and shards commit together; secret game state never reaches clients.
export const gameRooms = sqliteTable("delver_rooms", {
  room: text("room").primaryKey(), version: integer("version").notNull().default(0),
  meta: text("meta").notNull(), commitId: text("commit_id").notNull(), updatedAt: integer("updated_at").notNull(),
});
export const gameParts = sqliteTable("delver_parts", {
  room: text("room").notNull(), key: text("part_key").notNull(), data: text("data").notNull(),
}, (t) => [primaryKey({ columns: [t.room, t.key] })]);
export const gameSessions = sqliteTable("delver_sessions", {
  tokenHash: text("token_hash").primaryKey(), playerId: text("player_id").notNull(),
  expiresAt: integer("expires_at").notNull(), createdAt: integer("created_at").notNull(),
});
export const gamePresence = sqliteTable("delver_presence", {
  room: text("room").notNull(), playerId: text("player_id").notNull(), seenAt: integer("seen_at").notNull(),
}, (t) => [primaryKey({ columns: [t.room, t.playerId] }), index("delver_presence_room").on(t.room)]);
export const gameReceipts = sqliteTable("delver_receipts", {
  room: text("room").notNull(), playerId: text("player_id").notNull(), requestId: text("request_id").notNull(),
  actionHash: text("action_hash").notNull(), roundId: text("round_id").notNull(), message: text("message").notNull(), createdAt: integer("created_at").notNull(),
}, (t) => [primaryKey({ columns: [t.room, t.playerId, t.requestId] }), index("delver_receipts_age").on(t.createdAt)]);
export const gameHistory = sqliteTable("delver_history", {
  room: text("room").notNull(), roundId: text("round_id").notNull(), endedAt: integer("ended_at").notNull(), summary: text("summary").notNull(),
}, (t) => [primaryKey({ columns: [t.room, t.roundId] }), index("delver_history_room").on(t.room, t.endedAt)]);
