// Mirror the live site: pages, chunks, css, assets referenced anywhere.
import { mkdir, writeFile, readFile, access } from "node:fs/promises";
import path from "node:path";
import { fileURLToPath } from "node:url";

const BASE = "https://deep-delvers-2d-kit.lauraevuh.chatgpt.site";
const ROOT = path.dirname(fileURLToPath(import.meta.url));
const MIRROR = path.join(ROOT, "mirror");
const SOURCE_PUBLIC = path.join(ROOT, "source", "public");

const queue = new Set();
const seen = new Set();
const report = { ok: [], fail: [] };

function addUrl(u) {
  if (!u || u.startsWith("#") || u.startsWith("mailto:") || u.startsWith("tel:") || u.startsWith("javascript:")) return;
  let url;
  try { url = new URL(u, BASE); } catch { return; }
  if (url.origin !== BASE) return;
  let p = decodeURIComponent(url.pathname);
  if (p.startsWith("/api/")) return; // handled locally by the API server
  if (seen.has(p) || queue.has(p)) return;
  queue.add(p);
}

// Seed: known pages
for (const p of ["/", "/play", "/guide", "/rules", "/downloads/deep-delvers-source.zip"]) addUrl(p);

// Seed: every file shipped in source/public (guarantees all assets)
async function seedPublic(dir, prefix) {
  let entries;
  try { entries = await readFile; } catch {}
  const { readdir } = await import("node:fs/promises");
  let list;
  try { list = await readdir(dir, { withFileTypes: true }); } catch { return; }
  for (const e of list) {
    const full = path.join(dir, e.name);
    const rel = prefix + "/" + e.name;
    if (e.isDirectory()) await seedPublic(full, rel);
    else addUrl(rel);
  }
}
await seedPublic(SOURCE_PUBLIC, "");

function localPath(p) {
  if (p.endsWith("/")) return path.join(MIRROR, p, "index.html");
  const ext = path.extname(p);
  if (!ext) return path.join(MIRROR, p, "index.html"); // route -> dir/index.html
  return path.join(MIRROR, p);
}

const MIME_FOR_SCAN = (p, ct) => ct.includes("javascript") || p.endsWith(".js") || ct.includes("text/css") || p.endsWith(".css") || ct.includes("html") || p.endsWith(".html") || ct.includes("json") || p.endsWith(".json");

async function fetchOne(p) {
  const url = BASE + p;
  try {
    const res = await fetch(url, { headers: { "user-agent": "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 Chrome/124.0 Safari/537.36" }, redirect: "follow" });
    const ct = res.headers.get("content-type") || "";
    const buf = Buffer.from(await res.arrayBuffer());
    if (!res.ok) { report.fail.push([p, res.status]); return; }
    const file = localPath(p);
    await mkdir(path.dirname(file), { recursive: true });
    await writeFile(file, buf);
    report.ok.push([p, res.status, buf.length, ct.split(";")[0]]);
    if (MIME_FOR_SCAN(p, ct)) {
      const text = buf.toString("utf8");
      if (ct.includes("html") || p.endsWith(".html")) {
        for (const m of text.matchAll(/(?:src|href)\s*=\s*"([^"]+)"/g)) addUrl(m[1]);
        for (const m of text.matchAll(/srcset\s*=\s*"([^"]+)"/g)) for (const part of m[1].split(",")) addUrl(part.trim().split(/\s+/)[0]);
      }
      if (ct.includes("css") || p.endsWith(".css")) {
        for (const m of text.matchAll(/url\(\s*['"]?([^'")]+)['"]?\s*\)/g)) addUrl(m[1]);
      }
      if (ct.includes("javascript") || p.endsWith(".js") || ct.includes("json")) {
        // quoted absolute paths
        for (const m of text.matchAll(/["'`](\/(?:_next|assets|downloads)\/[^"'`\s\\]+?)["'`]/g)) addUrl(m[1]);
        // unquoted /assets/... references (template strings, concatenations)
        for (const m of text.matchAll(/\/assets\/[A-Za-z0-9_\-./%]+/g)) addUrl(m[0]);
        for (const m of text.matchAll(/\/_next\/[A-Za-z0-9_\-./%]+/g)) addUrl(m[0]);
      }
    }
  } catch (e) {
    report.fail.push([p, String(e)]);
  }
}

// crawl loop until queue drains
let round = 0;
while (queue.size) {
  const batch = [...queue];
  queue.clear();
  seen.clear(); // allow re-add of new discoveries
  for (const p of batch) seen.add(p);
  round++;
  const CONC = 8;
  for (let i = 0; i < batch.length; i += CONC) {
    await Promise.all(batch.slice(i, i + CONC).map(fetchOne));
  }
  console.log(`round ${round}: fetched ${batch.length}, queue now ${queue.size}, total ok ${report.ok.length}, fail ${report.fail.length}`);
}

await writeFile(path.join(ROOT, "crawl-report.json"), JSON.stringify(report, null, 2));
console.log("DONE. ok:", report.ok.length, "fail:", report.fail.length);
if (report.fail.length) console.log("FAILURES:", JSON.stringify(report.fail.slice(0, 50), null, 2));
