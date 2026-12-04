import test from 'node:test';
import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { mkdtemp, mkdir, writeFile, readFile, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { handleReleaseUpload, RELEASE_UPLOAD_PATH } from '../lib/release-upload.mjs';
import { handleSourceDownload, SOURCE_DOWNLOAD_PATH, ARCHIVED_SOURCE_DOWNLOADS, MAX_SOURCE_PART_BYTES, storedSourcePartMatches } from '../lib/source-download.mjs';

const origin = 'https://release.example';
const TOKEN = 'unit-test-only-release-token-with-more-than-32-characters';
const sha = bytes => createHash('sha256').update(bytes).digest('hex');
const key = (manifest, part) => `releases/${manifest.sha256}/${part.file}`;
const upload = (body, { query = '?part=01', token = TOKEN, method = 'POST', headers = {}, signal } = {}) => new Request(origin + RELEASE_UPLOAD_PATH + query, {
  method, headers: { ...(token ? { Authorization: `Bearer ${token}` } : {}), ...headers },
  ...(method === 'POST' ? { body, ...(body instanceof ReadableStream ? { duplex: 'half' } : {}) } : {}), signal,
});
const download = (method = 'GET', signal) => new Request(origin + SOURCE_DOWNLOAD_PATH, { method, signal });

function fixture({ staticParts = false, mutateManifest } = {}) {
  const bodies = ['PK\u0003\u0004first', 'second', 'central-directory'].map(value => Buffer.from(value));
  const all = Buffer.concat(bodies);
  const manifest = {
    version: '2.7.1', file: 'deep-delvers-source.zip', bytes: all.length, sha256: sha(all),
    parts: bodies.map((body, index) => ({ file: `deep-delvers-source.part-${String(index + 1).padStart(2, '0')}`, bytes: body.length, sha256: sha(body) })),
  };
  mutateManifest?.(manifest);
  const assetCalls = [], bucketCalls = [], objects = new Map();
  const metadata = object => ({ size: object.bytes.byteLength, checksums: { sha256: Buffer.from(sha(object.bytes), 'hex') }, customMetadata: object.customMetadata });
  const assets = { async fetch(input) {
    const pathname = new URL(input.url).pathname;
    assetCalls.push({ pathname, method: input.method, authorization: input.headers.get('Authorization') });
    if (pathname === '/downloads/source-parts.json') return Response.json(manifest);
    const index = manifest.parts.findIndex(part => pathname === `/downloads/${part.file}`);
    if (!staticParts || index < 0) return new Response(null, { status: 404 });
    return new Response(input.method === 'HEAD' ? null : bodies[index], { headers: { 'Content-Length': String(bodies[index].length) } });
  } };
  const bucket = {
    async head(name) { bucketCalls.push({ method: 'head', key: name }); const object = objects.get(name); return object ? metadata(object) : null; },
    async get(name) { bucketCalls.push({ method: 'get', key: name }); const object = objects.get(name); return object ? { ...metadata(object), body: new Response(object.bytes).body } : null; },
    async put(name, bytes, options) {
      bucketCalls.push({ method: 'put', key: name, options });
      assert.equal(Buffer.from(options.sha256).toString('hex'), sha(bytes), 'R2 receives the verified native checksum');
      if (objects.has(name) && options.onlyIf?.etagDoesNotMatch === '*') return null;
      const object = { bytes: Buffer.from(bytes), customMetadata: options.customMetadata };
      objects.set(name, object);
      return metadata(object);
    },
  };
  const env = { ASSETS: assets, BUCKET: bucket, RELEASE_UPLOAD_TOKEN: TOKEN };
  const fill = () => manifest.parts.forEach((part, index) => objects.set(key(manifest, part), { bytes: bodies[index], customMetadata: { sha256: part.sha256, release: manifest.sha256 } }));
  return { env, assets, bucket, bodies, all, manifest, objects, assetCalls, bucketCalls, fill };
}

test('upload is closed without a strong configured secret and authenticates before reading storage', async () => {
  const f = fixture();
  assert.equal(await handleReleaseUpload(new Request(origin + '/api/game'), f.env), null);
  for (const token of [undefined, '', 'short']) {
    assert.equal((await handleReleaseUpload(upload(f.bodies[0]), { ...f.env, RELEASE_UPLOAD_TOKEN: token })).status, 404);
  }
  for (const token of [null, 'incorrect-secret-that-is-long-enough-to-compare']) {
    const response = await handleReleaseUpload(upload(f.bodies[0], { token }), f.env);
    assert.equal(response.status, 401);
    assert.equal(response.headers.get('Cache-Control'), 'no-store');
    assert.doesNotMatch(await response.text(), new RegExp(TOKEN));
  }
  for (const method of ['GET', 'HEAD', 'DELETE']) {
    const response = await handleReleaseUpload(upload(null, { method }), f.env);
    assert.equal(response.status, 405);
    assert.equal(response.headers.get('Allow'), 'POST');
  }
  assert.equal(f.assetCalls.length, 0);
  assert.equal(f.bucketCalls.length, 0);
});

test('verified parts upload only to the current release namespace and valid retries are idempotent', async () => {
  const f = fixture();
  const first = await handleReleaseUpload(upload(f.bodies[0], { headers: { 'X-Object-Key': 'private/ignored' } }), f.env);
  assert.equal(first.status, 200);
  assert.deepEqual(await first.json(), { ok: true, part: '01', bytes: f.bodies[0].length, sha256: f.manifest.parts[0].sha256, releaseSha256: f.manifest.sha256, alreadyPresent: false });
  const second = await handleReleaseUpload(upload(f.bodies[0]), f.env);
  assert.equal(second.status, 200);
  assert.equal((await second.json()).alreadyPresent, true);
  assert.deepEqual([...f.objects.keys()], [key(f.manifest, f.manifest.parts[0])]);
  assert.equal(f.bucketCalls.filter(call => call.method === 'put').length, 1);
  assert.ok(f.assetCalls.every(call => call.pathname === '/downloads/source-parts.json' && call.authorization === null));
  const corruptRetry = await handleReleaseUpload(upload(Buffer.alloc(f.bodies[0].length, 3)), f.env);
  assert.equal(corruptRetry.status, 422, 'idempotence never skips body verification');
});

test('upload rejects arbitrary keys, duplicate parameters and parts outside the server manifest', async () => {
  const f = fixture();
  for (const query of ['', '?part=1', '?part=00', '?part=17', '?part=../private', '?part=https://evil.example', '?part=01&part=02', '?part=01&key=other']) {
    assert.equal((await handleReleaseUpload(upload(f.bodies[0], { query }), f.env)).status, 400);
  }
  assert.equal(f.assetCalls.length, 0);
  assert.equal((await handleReleaseUpload(upload(f.bodies[0], { query: '?part=04' }), f.env)).status, 400);
  assert.equal(f.bucketCalls.length, 0);
});

test('bad actual lengths, declared lengths and SHA256 never write an object', async () => {
  const f = fixture();
  const cases = [
    [f.bodies[0].subarray(1), {}, 400],
    [Buffer.concat([f.bodies[0], Buffer.from('!')]), {}, 413],
    [Buffer.alloc(f.bodies[0].length, 9), {}, 422],
    [f.bodies[0], { 'Content-Length': '2' }, 400],
    [f.bodies[0], { 'Content-Length': String(MAX_SOURCE_PART_BYTES + 1) }, 413],
  ];
  for (const [body, headers, status] of cases) {
    assert.equal((await handleReleaseUpload(upload(body, { headers }), f.env)).status, status);
  }
  let cancelled = false;
  const stream = new ReadableStream({ start(controller) { controller.enqueue(new Uint8Array(f.bodies[0].length + 1)); }, cancel() { cancelled = true; } });
  assert.equal((await handleReleaseUpload(upload(stream), f.env)).status, 413);
  assert.equal(cancelled, true);
  assert.equal(stream.locked, false);
  assert.equal(f.bucketCalls.length, 0);
});

test('unavailable bindings, invalid manifests and storage failures disclose no internal detail', async () => {
  const f = fixture();
  assert.equal((await handleReleaseUpload(upload(f.bodies[0]), { ...f.env, BUCKET: undefined })).status, 503);
  const invalid = fixture({ mutateManifest(value) { value.parts[0].bytes = MAX_SOURCE_PART_BYTES + 1; value.bytes = value.parts.reduce((sum, part) => sum + part.bytes, 0); } });
  assert.equal((await handleReleaseUpload(upload(invalid.bodies[0]), invalid.env)).status, 503);
  assert.equal(invalid.bucketCalls.length, 0);
  const broken = { ...f.env, BUCKET: { async head() { throw new Error(TOKEN + '-internal'); }, async put() { throw new Error('must not write'); } } };
  const response = await handleReleaseUpload(upload(f.bodies[0]), broken);
  assert.equal(response.status, 503);
  assert.doesNotMatch(await response.text(), /internal|unit-test-only/);
});

test('existing conflicting objects cannot be overwritten and concurrent identical uploads succeed', async () => {
  const f = fixture();
  const objectKey = key(f.manifest, f.manifest.parts[0]);
  f.objects.set(objectKey, { bytes: Buffer.alloc(f.bodies[0].length, 1), customMetadata: { sha256: '0'.repeat(64) } });
  assert.equal((await handleReleaseUpload(upload(f.bodies[0]), f.env)).status, 409);
  assert.equal(f.bucketCalls.filter(call => call.method === 'put').length, 0);
  f.objects.clear();
  const originalPut = f.bucket.put;
  f.bucket.put = async (...args) => { await originalPut(...args); return null; };
  const response = await handleReleaseUpload(upload(f.bodies[0]), f.env);
  assert.equal(response.status, 200);
  assert.equal((await response.json()).alreadyPresent, true);
});

test('current ZIP preflights R2 and streams all verified namespace parts in order', async () => {
  const f = fixture(); f.fill();
  const head = await handleSourceDownload(download('HEAD'), f.assets, f.bucket);
  assert.equal(head.status, 200);
  assert.equal(head.headers.get('Content-Length'), String(f.all.length));
  assert.equal(head.body, null);
  assert.equal(f.bucketCalls.filter(call => call.method === 'get').length, 0);
  const response = await handleSourceDownload(download(), f.assets, f.bucket);
  assert.equal(response.status, 200);
  assert.deepEqual(Buffer.from(await response.arrayBuffer()), f.all);
  assert.deepEqual(f.bucketCalls.filter(call => call.method === 'get').map(call => call.key), f.manifest.parts.map(part => key(f.manifest, part)));
  assert.ok(f.assetCalls.every(call => call.pathname === '/downloads/source-parts.json'), 'R2-backed production never fetches absent static parts');
});

test('missing R2 objects use local static fallback; missing parts in both stores return 503', async () => {
  const local = fixture({ staticParts: true });
  const response = await handleSourceDownload(download(), local.assets, local.bucket);
  assert.equal(response.status, 200);
  assert.deepEqual(Buffer.from(await response.arrayBuffer()), local.all);
  const missing = fixture(); missing.fill();
  missing.objects.delete(key(missing.manifest, missing.manifest.parts[1]));
  const failure = await handleSourceDownload(download(), missing.assets, missing.bucket);
  assert.equal(failure.status, 503);
  assert.equal(missing.bucketCalls.filter(call => call.method === 'get').length, 0);
});

test('a corrupt stored part fails preflight even when a static fallback exists', async () => {
  const f = fixture({ staticParts: true }); f.fill();
  f.objects.get(key(f.manifest, f.manifest.parts[0])).bytes = Buffer.alloc(f.bodies[0].length, 5);
  assert.equal((await handleSourceDownload(download(), f.assets, f.bucket)).status, 503);
  assert.equal(f.bucketCalls.filter(call => call.method === 'get').length, 0);
});

test('same-length R2 objects without a verified SHA256 are rejected before any ZIP bytes or ETag', async () => {
  for (const extra of [{}, { checksums: {}, customMetadata: {} }, { customMetadata: { sha256: '' } }]) {
    const f = fixture({ staticParts: true }); f.fill();
    const originalHead = f.bucket.head;
    f.bucket.head = async name => {
      const object = await originalHead(name);
      return { size: object.size, ...extra };
    };
    f.bucket.get = async () => { throw new Error('Unverified evil content must never be fetched'); };
    assert.equal(storedSourcePartMatches({ size: f.bodies[0].length, ...extra }, f.manifest, f.manifest.parts[0]), false);
    const response = await handleSourceDownload(download(), f.assets, f.bucket);
    assert.equal(response.status, 503);
    assert.equal(response.headers.get('ETag'), null);
    assert.equal(response.headers.get('Content-Type'), 'text/plain; charset=utf-8');
    assert.ok(f.assetCalls.every(call => call.pathname === '/downloads/source-parts.json'), 'invalid R2 metadata cannot silently fall back to static data');
  }
});

test('truncated R2 streams error and cancellation releases the current object without fetching another', { timeout: 3000 }, async () => {
  const f = fixture(); f.fill();
  const originalGet = f.bucket.get;
  f.bucket.get = async name => { const object = await originalGet(name); object.body = new Response(new Uint8Array(1)).body; return object; };
  const corrupt = await handleSourceDownload(download(), f.assets, f.bucket);
  await assert.rejects(corrupt.arrayBuffer(), /Source download/);
  assert.equal(f.bucketCalls.filter(call => call.method === 'get').length, 1);

  const second = fixture(); second.fill();
  let upstream, markCancelled;
  const cancelled = new Promise(resolve => { markCancelled = resolve; });
  const secondGet = second.bucket.get;
  second.bucket.get = async name => {
    const object = await secondGet(name);
    upstream = new ReadableStream({ pull(controller) { controller.enqueue(new Uint8Array([80])); }, cancel() { markCancelled(); } }, { highWaterMark: 0 });
    return { ...object, body: upstream };
  };
  const response = await handleSourceDownload(download(), second.assets, second.bucket);
  const reader = response.body.getReader();
  await reader.read(); await reader.cancel(); await cancelled;
  await new Promise(resolve => setImmediate(resolve));
  assert.equal(upstream.locked, false);
  assert.equal(second.bucketCalls.filter(call => call.method === 'get').length, 1);
  reader.releaseLock();
});

test('the frozen V2.6.3 source HEAD continues to use only static assets', async () => {
  const frozen = ARCHIVED_SOURCE_DOWNLOADS[0];
  const sizes = [MAX_SOURCE_PART_BYTES, MAX_SOURCE_PART_BYTES, frozen.bytes - MAX_SOURCE_PART_BYTES * 2];
  const manifest = { version: frozen.version, file: 'deep-delvers-source.zip', bytes: frozen.bytes, sha256: frozen.sha256, parts: sizes.map((bytes, index) => ({ file: `deep-delvers-source.part-${String(index + 1).padStart(2, '0')}`, bytes, sha256: 'a'.repeat(64) })) };
  const assets = { async fetch(request) {
    if (new URL(request.url).pathname.endsWith('/source-parts.json')) return Response.json(manifest);
    assert.equal(request.method, 'HEAD');
    const part = manifest.parts.find(item => request.url.endsWith(item.file));
    return new Response(null, { headers: { 'Content-Length': String(part.bytes) } });
  } };
  const bucket = { head() { throw new Error('Historical release must not read R2'); }, get() { throw new Error('Historical release must not read R2'); } };
  const response = await handleSourceDownload(new Request(origin + frozen.path, { method: 'HEAD' }), assets, bucket);
  assert.equal(response.status, 200);
  assert.equal(response.headers.get('Content-Length'), String(frozen.bytes));
  assert.equal(response.headers.get('ETag'), `"sha256-${frozen.sha256}"`);
});

test('native Workerd validates SHA256 uploads into R2 and serves the complete ZIP without static parts', { timeout: 20000 }, async () => {
  const { Miniflare } = await import('miniflare');
  const directory = await mkdtemp(path.join(tmpdir(), 'release-storage-v271-'));
  const f = fixture(); let worker;
  try {
    const publicDir = path.join(directory, 'public');
    await mkdir(path.join(publicDir, 'downloads'), { recursive: true });
    await writeFile(path.join(publicDir, 'downloads/source-parts.json'), JSON.stringify(f.manifest));
    worker = new Miniflare({
      compatibilityDate: '2026-05-15', compatibilityFlags: ['nodejs_compat'], modulesRoot: directory,
      modules: [
        { type: 'ESModule', path: path.join(directory, 'worker.mjs'), contents: `
          import {handleSourceDownload} from './source-download.mjs';
          import {handleReleaseUpload} from './release-upload.mjs';
          export default {async fetch(request, env) {
            return await handleReleaseUpload(request, env) ?? await handleSourceDownload(request, env.ASSETS, env.BUCKET) ?? new Response('Not found', {status:404});
          }};
        ` },
        { type: 'ESModule', path: path.join(directory, 'source-download.mjs'), contents: await readFile(new URL('../lib/source-download.mjs', import.meta.url), 'utf8') },
        { type: 'ESModule', path: path.join(directory, 'release-upload.mjs'), contents: await readFile(new URL('../lib/release-upload.mjs', import.meta.url), 'utf8') },
      ],
      bindings: { RELEASE_UPLOAD_TOKEN: TOKEN }, r2Buckets: ['BUCKET'],
      assets: { directory: publicDir, binding: 'ASSETS', routerConfig: { has_user_worker: true } },
    });
    for (let index = 0; index < f.bodies.length; index++) {
      const response = await worker.dispatchFetch(origin + RELEASE_UPLOAD_PATH + `?part=${String(index + 1).padStart(2, '0')}`, { method: 'POST', body: f.bodies[index], headers: { Authorization: `Bearer ${TOKEN}` } });
      assert.equal(response.status, 200, await response.clone().text());
      assert.equal((await response.json()).alreadyPresent, false);
    }
    const retry = await worker.dispatchFetch(origin + RELEASE_UPLOAD_PATH + '?part=01', { method: 'POST', body: f.bodies[0], headers: { Authorization: `Bearer ${TOKEN}` } });
    assert.equal(retry.status, 200);
    assert.equal((await retry.json()).alreadyPresent, true);
    const head = await worker.dispatchFetch(origin + SOURCE_DOWNLOAD_PATH, { method: 'HEAD' });
    assert.equal(head.status, 200);
    assert.equal(head.headers.get('Content-Length'), String(f.all.length));
    const downloaded = await worker.dispatchFetch(origin + SOURCE_DOWNLOAD_PATH);
    assert.equal(downloaded.status, 200);
    assert.deepEqual(Buffer.from(await downloaded.arrayBuffer()), f.all);
  } finally { await worker?.dispose(); await rm(directory, { recursive: true, force: true }); }
});
