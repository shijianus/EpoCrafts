// Local deployment of Deep Delvers (深矿小队 · 绿宝石远征)
// - Serves the mirrored static site from ./mirror
// - Serves the real game API (/api/game, /api/health, /api/history) using the
//   original engine from ./source/game/http.mjs, backed by node:sqlite as a D1 shim.
import http from "node:http";
import { createReadStream } from "node:fs";
import { readFile, stat } from "node:fs/promises";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { DatabaseSync } from "node:sqlite";
import { handleGameRequest } from "./source/game/http.mjs";

const ROOT = path.dirname(fileURLToPath(import.meta.url));
const MIRROR = path.join(ROOT, "mirror");
const PORT = Number(process.env.PORT || 8080);
const DB_FILE = process.env.DB_FILE || path.join(ROOT, "delvers-local.db");

// ---------- D1 shim over node:sqlite ----------
const sqlite = new DatabaseSync(DB_FILE);
sqlite.exec(`
CREATE TABLE IF NOT EXISTS delver_history (room text NOT NULL, round_id text NOT NULL, ended_at integer NOT NULL, summary text NOT NULL, PRIMARY KEY(room, round_id));
CREATE INDEX IF NOT EXISTS delver_history_room ON delver_history (room, ended_at);
CREATE TABLE IF NOT EXISTS delver_parts (room text NOT NULL, part_key text NOT NULL, data text NOT NULL, PRIMARY KEY(room, part_key));
CREATE TABLE IF NOT EXISTS delver_presence (room text NOT NULL, player_id text NOT NULL, seen_at integer NOT NULL, PRIMARY KEY(room, player_id));
CREATE INDEX IF NOT EXISTS delver_presence_room ON delver_presence (room);
CREATE TABLE IF NOT EXISTS delver_receipts (room text NOT NULL, player_id text NOT NULL, request_id text NOT NULL, action_hash text NOT NULL, round_id text NOT NULL, message text NOT NULL, created_at integer NOT NULL, PRIMARY KEY(room, player_id, request_id));
CREATE INDEX IF NOT EXISTS delver_receipts_age ON delver_receipts (created_at);
CREATE TABLE IF NOT EXISTS delver_rooms (room text PRIMARY KEY NOT NULL, version integer DEFAULT 0 NOT NULL, meta text NOT NULL, commit_id text NOT NULL, updated_at integer NOT NULL);
CREATE TABLE IF NOT EXISTS delver_sessions (token_hash text PRIMARY KEY NOT NULL, player_id text NOT NULL, expires_at integer NOT NULL, created_at integer NOT NULL);
`);

function runStmt(stmt, params) {
  const r = stmt.run(...params);
  return { results: [], success: true, meta: { changes: Number(r.changes), last_row_id: Number(r.lastInsertRowid) } };
}
function allStmt(stmt, params) {
  const rows = stmt.all(...params);
  return { results: rows, success: true, meta: { changes: 0 } };
}
const DB = {
  prepare(sql) {
    const stmt = sqlite.prepare(sql);
    const isSelect = /^\s*(select|with)/i.test(sql);
    const bound = (params) => ({
      run: () => runStmt(stmt, params),
      all: () => allStmt(stmt, params),
      first: () => (isSelect ? stmt.all(...params)[0] ?? null : null),
      raw: () => stmt.all(...params),
    });
    return {
      bind: (...params) => bound(params),
      run: () => runStmt(stmt, []),
      all: () => allStmt(stmt, []),
      first: () => (isSelect ? stmt.all()[0] ?? null : null),
    };
  },
  async batch(statements) {
    sqlite.exec("BEGIN");
    try {
      const out = statements.map((s) => {
        if (s.__select) return s.__all();
        return s.__run();
      });
      sqlite.exec("COMMIT");
      return out;
    } catch (e) {
      sqlite.exec("ROLLBACK");
      throw e;
    }
  },
};
// wrap prepare so batch() can tell SELECT from writes and keep bound params
const origPrepare = DB.prepare.bind(DB);
DB.prepare = (sql) => {
  const p = origPrepare(sql);
  const isSelect = /^\s*(select|with)/i.test(sql);
  const baseBind = p.bind;
  p.bind = (...params) => {
    const b = baseBind(...params);
    return { ...b, __select: isSelect, __run: b.run, __all: b.all };
  };
  return p;
};

// ---------- static file serving ----------
const MIME = {
  ".html": "text/html; charset=utf-8", ".js": "text/javascript; charset=utf-8", ".mjs": "text/javascript; charset=utf-8",
  ".css": "text/css; charset=utf-8", ".json": "application/json; charset=utf-8", ".png": "image/png",
  ".jpg": "image/jpeg", ".jpeg": "image/jpeg", ".gif": "image/gif", ".svg": "image/svg+xml", ".webp": "image/webp",
  ".ogg": "audio/ogg", ".mp3": "audio/mpeg", ".wav": "audio/wav", ".flac": "audio/flac", ".tga": "image/x-tga",
  ".md": "text/markdown; charset=utf-8", ".txt": "text/plain; charset=utf-8", ".zip": "application/zip",
  ".ico": "image/x-icon", ".webmanifest": "application/manifest+json", ".woff": "font/woff", ".woff2": "font/woff2",
  ".xml": "application/xml", ".pdf": "application/pdf", ".py": "text/x-python; charset=utf-8",
};

async function serveStatic(pathname, res) {
  let p;
  try { p = decodeURIComponent(pathname); } catch { p = pathname; }
  if (p.includes("..")) { res.writeHead(403); res.end("forbidden"); return; }
  if (p.startsWith("/cdn-cgi/")) { res.writeHead(404, { "content-type": "text/plain" }); res.end("not found"); return; }
  const candidates = [path.join(MIRROR, p)];
  if (!path.extname(p)) {
    candidates.push(path.join(MIRROR, p, "index.html"));
    candidates.push(path.join(MIRROR, p + ".html"));
    candidates.push(path.join(MIRROR, "index.html")); // SPA fallback only for extensionless routes
  }
  // paths with a file extension that don't exist -> real 404 (never serve HTML as JS/CSS/assets)
  for (const file of candidates) {
    try {
      const st = await stat(file);
      if (!st.isFile()) continue;
      const ext = path.extname(file).toLowerCase();
      res.writeHead(200, {
        "content-type": MIME[ext] || "application/octet-stream",
        "content-length": st.size,
        "cache-control": ext === ".html" ? "no-cache" : "public, max-age=31536000, immutable",
      });
      createReadStream(file).pipe(res);
      return;
    } catch { /* try next */ }
  }
  res.writeHead(404, { "content-type": "text/plain; charset=utf-8" });
  res.end("not found: " + pathname);
}

// ---------- server ----------
const server = http.createServer(async (req, res) => {
  const url = new URL(req.url, `http://${req.headers.host || "localhost"}`);
  if (url.pathname.startsWith("/api/")) {
    try {
      const body = await new Promise((resolve) => {
        const chunks = [];
        req.on("data", (c) => chunks.push(c));
        req.on("end", () => resolve(Buffer.concat(chunks)));
      });
      const request = new Request(url, {
        method: req.method,
        headers: req.headers,
        body: ["GET", "HEAD"].includes(req.method) ? undefined : body,
      });
      const response = await handleGameRequest(request, { DB });
      const headers = {};
      response.headers.forEach((v, k) => { headers[k] = v; });
      res.writeHead(response.status, headers);
      res.end(Buffer.from(await response.arrayBuffer()));
    } catch (e) {
      res.writeHead(500, { "content-type": "application/json; charset=utf-8" });
      res.end(JSON.stringify({ ok: false, error: String(e) }));
    }
    return;
  }
  await serveStatic(url.pathname, res);
});

server.listen(PORT, "0.0.0.0", () => {
  console.log(`Deep Delvers local server running at http://localhost:${PORT}/`);
  console.log(`  play:   http://localhost:${PORT}/play`);
  console.log(`  api:    http://localhost:${PORT}/api/game?room=world`);
  console.log(`  db:     ${DB_FILE}`);
});
