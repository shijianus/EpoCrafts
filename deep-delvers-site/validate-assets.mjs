// Validate that every mirrored file is served with 200 by the local server,
// and every URL referenced from HTML/CSS/JS also resolves.
import { readdir, readFile, stat } from "node:fs/promises";
import path from "node:path";
import { fileURLToPath } from "node:url";

const ROOT = path.dirname(fileURLToPath(import.meta.url));
const MIRROR = path.join(ROOT, "mirror");
const BASE = process.env.BASE || "http://localhost:8080";

async function* walk(dir) {
  for (const e of await readdir(dir, { withFileTypes: true })) {
    const full = path.join(dir, e.name);
    if (e.isDirectory()) yield* walk(full);
    else yield full;
  }
}

const urls = new Set();
// 1) every file on disk -> its URL
for await (const f of walk(MIRROR)) {
  const rel = "/" + path.relative(MIRROR, f).split(path.sep).join("/");
  urls.add(rel.endsWith("index.html") ? rel.slice(0, -"index.html".length) : rel);
}
// 2) every URL referenced inside html/css/js
const refd = new Set();
for await (const f of walk(MIRROR)) {
  const ext = path.extname(f);
  if (![".html", ".css", ".js", ".json"].includes(ext)) continue;
  const text = await readFile(f, "utf8");
  if (ext === ".html") {
    for (const m of text.matchAll(/(?:src|href)\s*=\s*"([^"]+)"/g)) refd.add(m[1]);
  } else if (ext === ".css") {
    for (const m of text.matchAll(/url\(\s*['"]?([^'")]+)['"]?\s*\)/g)) refd.add(m[1]);
  } else if (ext === ".js") {
    for (const m of text.matchAll(/["'`](\/(?:_next|assets|downloads)\/[^"'`\s\\]+?)["'`]/g)) refd.add(m[1]);
    for (const m of text.matchAll(/\/(?:assets|_next)\/[A-Za-z0-9_\-./%]+/g)) if (!m[0].includes("${")) refd.add(m[0]);
  }
}
for (const r of refd) {
  if (!r.startsWith("/")) continue;
  if (r.includes("${")) continue;
  urls.add(r.split("?")[0]);
}

let ok = 0, bad = [];
const CONC = 16;
const list = [...urls];
for (let i = 0; i < list.length; i += CONC) {
  await Promise.all(list.slice(i, i + CONC).map(async (u) => {
    try {
      const res = await fetch(BASE + u, { method: "GET" });
      if (res.ok && (await res.arrayBuffer()).byteLength > 0) ok++;
      else bad.push([u, res.status, "empty-or-error"]);
    } catch (e) { bad.push([u, "ERR", String(e)]); }
  }));
}
console.log(`checked ${list.length} urls -> ok ${ok}, bad ${bad.length}`);
if (bad.length) console.log(JSON.stringify(bad.slice(0, 60), null, 2));
