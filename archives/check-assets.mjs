import { createHash } from 'node:crypto';
import { mkdir, readFile, readdir, writeFile } from 'node:fs/promises';
import path from 'node:path';

const base = new URL(process.argv[2]);
const dir = path.resolve(import.meta.dirname, '../public/assets');
const report = path.resolve(process.argv[3] || '.sites-runtime/asset-check.json');
const failures = [];
const records = [];
const groups = {};
const mime = new Map(Object.entries({
  '.png': 'image/png', '.svg': 'image/svg+xml', '.webp': 'image/webp',
  '.ogg': 'audio/ogg', '.mp3': 'audio/mpeg', '.wav': 'audio/wav',
  '.json': 'application/json', '.woff2': 'font/woff2', '.woff': 'font/woff',
}));

async function walk(directory) {
  const entries = await readdir(directory, {withFileTypes: true});
  const children = await Promise.all(entries.map(entry => {
    const file = path.join(directory, entry.name);
    return entry.isDirectory() ? walk(file) : file;
  }));
  return children.flat();
}

const hash = data => createHash('sha256').update(data).digest('hex');
const files = (await walk(dir)).sort();
let next = 0;
await Promise.all(Array.from({ length: 8 }, async () => {
  while (next < files.length) {
    const file = files[next++];
    const url = '/assets/' + path.relative(dir, file).split(path.sep).map(encodeURIComponent).join('/');
    const extension = path.extname(file).toLowerCase() || '(none)';
    groups[extension] = (groups[extension] || 0) + 1;
    try {
      const expected = await readFile(file);
      const response = await fetch(new URL(url, base), { signal: AbortSignal.timeout(30000) });
      const downloaded = Buffer.from(await response.arrayBuffer());
      const actualType = response.headers.get('content-type')?.split(';')[0];
      const sha256 = hash(downloaded);
      if (response.status !== 200 || downloaded.length !== expected.length || sha256 !== hash(expected)) {
        throw new Error(`HTTP ${response.status}, ${downloaded.length}/${expected.length} bytes, SHA-256 ${sha256}`);
      }
      if (mime.has(extension) && actualType !== mime.get(extension)) throw new Error(`media type ${actualType}`);
      records.push({url, type: actualType, bytes: downloaded.length, sha256});
    } catch (error) {
      failures.push({url, error: String(error)});
    }
  }
}));
const summary = {base: base.href, total: files.length, passed: records.length, failures, groups, bytes: records.reduce((sum, record) => sum + record.bytes, 0)};
records.sort((a, b) => a.url.localeCompare(b.url));
await mkdir(path.dirname(report), { recursive: true });
await writeFile(report, JSON.stringify({...summary, records}, null, 2) + '\n');
console.log(JSON.stringify(summary, null, 2));
if (failures.length) process.exitCode = 1;
