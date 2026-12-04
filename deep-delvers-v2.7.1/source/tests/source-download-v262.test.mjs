import test from 'node:test';
import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { mkdtemp, mkdir, writeFile, readFile, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { handleSourceDownload, SOURCE_DOWNLOAD_PATH } from '../lib/source-download.mjs';

const base = 'https://deep-delvers.example';
const sha = value => createHash('sha256').update(value).digest('hex');
const request = (method = 'GET', headers = {}, signal) => new Request(base + SOURCE_DOWNLOAD_PATH, { method, headers, signal });
function fixture({ contents = ['PK\u0003\u0004first', 'second', 'central-directory'], mutateManifest, intercept } = {}) {
  const bytes = contents.map(content => Buffer.from(content));
  const all = Buffer.concat(bytes);
  const manifest = {
    version: '2.6.2', file: 'deep-delvers-source.zip', bytes: all.length, sha256: sha(all),
    parts: bytes.map((body, index) => ({ file: `deep-delvers-source.part-${String(index + 1).padStart(2, '0')}`, bytes: body.length, sha256: sha(body) })),
  };
  mutateManifest?.(manifest);
  const calls = [];
  const assets = { async fetch(input) {
    const path = new URL(input.url).pathname;
    calls.push({ path, method: input.method, input });
    const intercepted = await intercept?.(input, path, { manifest, bytes, calls });
    if (intercepted) return intercepted;
    if (path === '/downloads/source-parts.json') return Response.json(manifest);
    const index = manifest.parts.findIndex(part => path === `/downloads/${part.file}`);
    if (index < 0) return new Response('missing', { status: 404 });
    return new Response(input.method === 'HEAD' ? null : bytes[index], { headers: { 'Content-Length': String(bytes[index].length) } });
  } };
  return { assets, manifest, calls, all };
}

test('only the fixed source URL is intercepted, and unsupported methods cannot fetch assets', async () => {
  assert.equal(await handleSourceDownload(new Request(base + '/api/game'), undefined), null);
  assert.equal(await handleSourceDownload(new Request(base + '/downloads/private.zip'), undefined), null);
  const response = await handleSourceDownload(request('POST'), { fetch() { throw new Error('must not fetch'); } });
  assert.equal(response.status, 405);
  assert.equal(response.headers.get('Allow'), 'GET, HEAD');
  const missing = await handleSourceDownload(request(), undefined);
  assert.equal(missing.status, 503);
  assert.match(await missing.text(), /temporarily unavailable/i);
  assert.equal(missing.headers.get('Cache-Control'), 'no-store');
});

test('GET preflights all parts then streams their exact bytes in order as one ZIP', async () => {
  const { assets, manifest, calls, all } = fixture();
  const response = await handleSourceDownload(request(), assets);
  assert.equal(response.status, 200);
  assert.equal(response.headers.get('Content-Type'), 'application/zip');
  assert.equal(response.headers.get('Content-Length'), String(all.length));
  assert.equal(response.headers.get('Content-Disposition'), 'attachment; filename="deep-delvers-source.zip"');
  assert.equal(response.headers.get('ETag'), `"sha256-${manifest.sha256}"`);
  assert.equal(response.headers.get('Accept-Ranges'), 'none');
  assert.deepEqual(Buffer.from(await response.arrayBuffer()), all);
  assert.deepEqual(calls.map(({ method, path }) => `${method} ${path}`), [
    'GET /downloads/source-parts.json',
    ...manifest.parts.map(part => `HEAD /downloads/${part.file}`),
    ...manifest.parts.map(part => `GET /downloads/${part.file}`),
  ]);
  assert.ok(calls.every(call => new URL(call.input.url).origin === base));
  assert.ok(calls.every(call => call.input.headers.get('Accept-Encoding') === 'identity'));
  assert.ok(calls.every(call => call.input.redirect === 'manual'));
});

test('HEAD reports the complete archive and checks parts without reading their bodies', async () => {
  const { assets, calls, all } = fixture();
  const response = await handleSourceDownload(request('HEAD'), assets);
  assert.equal(response.status, 200);
  assert.equal(response.headers.get('Content-Length'), String(all.length));
  assert.equal(response.body, null);
  assert.equal(calls.filter(call => call.method === 'GET').length, 1);
});

test('Cloudflare asset HEAD and GET may omit Content-Length while actual streamed bytes remain exact', async () => {
  for (const method of ['HEAD', 'GET']) {
    const { assets, all } = fixture({ intercept(input, path, { manifest, bytes }) {
      const index = manifest.parts.findIndex(part => path === `/downloads/${part.file}`);
      if (index >= 0) return new Response(input.method === 'HEAD' ? null : bytes[index]);
    } });
    const response = await handleSourceDownload(request(method), assets);
    assert.equal(response.status, 200);
    assert.equal(response.headers.get('Content-Length'), String(all.length));
    if (method === 'GET') assert.deepEqual(Buffer.from(await response.arrayBuffer()), all);
    else assert.equal(response.body, null);
  }
});

test('an omitted upstream length header never permits a truncated or oversized source part', async () => {
  for (const content of ['', 'more-than-the-first-part-declared']) {
    const { assets, calls } = fixture({ intercept(input, path) {
      if (/part-\d+$/.test(path) && input.method === 'HEAD') return new Response(null);
      if (path.endsWith('part-01') && input.method === 'GET') return new Response(content);
    } });
    const response = await handleSourceDownload(request(), assets);
    assert.equal(response.status, 200, 'HEAD found the part, but only the actual GET reveals corruption');
    await assert.rejects(response.arrayBuffer(), /Source download/);
    assert.equal(calls.filter(call => call.method === 'GET' && /part-0[23]$/.test(call.path)).length, 0);
  }
});

test('Range requests intentionally receive the entire valid ZIP with status 200', async () => {
  const { assets, all } = fixture();
  const response = await handleSourceDownload(request('GET', { Range: 'bytes=2-6' }), assets);
  assert.equal(response.status, 200);
  assert.equal(response.headers.get('Accept-Ranges'), 'none');
  assert.equal(response.headers.get('Content-Range'), null);
  assert.deepEqual(Buffer.from(await response.arrayBuffer()), all);
});

test('manifest traversal, remote URLs, reordering, invalid sizes and bad hashes fail before fetching a part', async () => {
  const invalid = [
    value => { value.file = 'private.zip'; },
    value => { value.version = 'broken'; },
    value => { value.parts[0].file = '../private'; },
    value => { value.parts[0].file = 'https://external.example/archive'; },
    value => { value.parts[0].file = 'deep-delvers-source.part-02'; },
    value => { value.parts[1].file = value.parts[0].file; },
    value => { value.parts[0].bytes = 0; },
    value => { value.parts[0].bytes = 24 * 1024 * 1024 + 1; },
    value => { value.parts[0].bytes = 2.5; },
    value => { value.bytes++; },
    value => { value.sha256 = 'not-a-hash'; },
    value => { value.parts[0].sha256 = 'not-a-hash'; },
    value => { value.parts = []; },
    value => { value.parts = Array(17).fill(value.parts[0]); },
  ];
  for (const mutateManifest of invalid) {
    const { assets, calls } = fixture({ mutateManifest });
    assert.equal((await handleSourceDownload(request(), assets)).status, 503);
    assert.equal(calls.length, 1, 'invalid metadata must not select any asset to fetch');
  }
});

test('oversized and malformed manifests are rejected with a clear failure', async () => {
  for (const content of ['bad JSON', ' '.repeat(16 * 1024 + 1)]) {
    const { assets, calls } = fixture({ intercept(input, path) {
      if (path.endsWith('.json')) return new Response(content);
    } });
    const response = await handleSourceDownload(request(), assets);
    assert.equal(response.status, 503);
    assert.equal(calls.length, 1);
  }
});

test('a missing or wrong-size later part returns 503 before any ZIP bytes are sent', async () => {
  for (const status of [404, 200]) {
    const { assets, calls } = fixture({ intercept(input, path) {
      if (input.method === 'HEAD' && path.endsWith('part-02')) return new Response(null, { status, headers: { 'Content-Length': '999' } });
    } });
    const response = await handleSourceDownload(request(), assets);
    assert.equal(response.status, 503);
    assert.equal(calls.filter(call => call.method === 'GET').length, 1);
  }
});

test('upstream failures do not expose internal errors or private request data', async () => {
  const response = await handleSourceDownload(request(), { async fetch() { throw new Error('secret-token=private'); } });
  assert.equal(response.status, 503);
  assert.doesNotMatch(await response.text(), /secret-token|private/);
});

test('redirects are rejected without following their destination', async () => {
  const { assets, calls } = fixture({ intercept(input, path) {
    if (path.endsWith('.json')) return new Response(null, { status: 302, headers: { Location: 'https://external.example/private' } });
  } });
  const response = await handleSourceDownload(request(), assets);
  assert.equal(response.status, 503);
  assert.equal(calls.length, 1);
  assert.equal(calls[0].input.redirect, 'manual');
});

test('a part truncated or enlarged after preflight errors the stream instead of completing a corrupt ZIP', async () => {
  for (const content of ['', 'too-many-bytes-for-the-first-part']) {
    const { assets, calls } = fixture({ intercept(input, path, { manifest }) {
      if (input.method === 'GET' && path.endsWith('part-01')) return new Response(content, { headers: { 'Content-Length': String(manifest.parts[0].bytes) } });
    } });
    const response = await handleSourceDownload(request(), assets);
    await assert.rejects(response.arrayBuffer(), /Source download/);
    assert.equal(calls.filter(call => call.method === 'GET' && /part-0[23]$/.test(call.path)).length, 0);
  }
});

test('cancelling a download cancels and unlocks the current asset without fetching later parts', { timeout: 2000 }, async () => {
  let upstream;
  let markCancelled;
  const cancelled = new Promise(resolve => { markCancelled = resolve; });
  const { assets, calls } = fixture({ intercept(input, path, { manifest }) {
    if (input.method === 'GET' && path.endsWith('part-01')) {
      upstream = new ReadableStream({
        pull(controller) { controller.enqueue(new Uint8Array([80])); },
        cancel() { markCancelled(); },
      }, { highWaterMark: 0 });
      return new Response(upstream, { headers: { 'Content-Length': String(manifest.parts[0].bytes) } });
    }
  } });
  const response = await handleSourceDownload(request(), assets);
  const reader = response.body.getReader();
  assert.deepEqual((await reader.read()).value, new Uint8Array([80]));
  await reader.cancel('user cancelled');
  await cancelled;
  await new Promise(resolve => setImmediate(resolve));
  assert.equal(upstream.locked, false);
  assert.equal(calls.filter(call => call.method === 'GET' && /part-0[23]$/.test(call.path)).length, 0);
  reader.releaseLock();
});

test('aborting the request releases an asset read and rejects the response stream', { timeout: 2000 }, async () => {
  const abortController = new AbortController();
  let upstream;
  let startRead;
  const started = new Promise(resolve => { startRead = resolve; });
  const { assets } = fixture({ intercept(input, path, { manifest }) {
    if (input.method === 'GET' && path.endsWith('part-01')) {
      upstream = new ReadableStream({ pull() { startRead(); } }, { highWaterMark: 0 });
      return new Response(upstream, { headers: { 'Content-Length': String(manifest.parts[0].bytes) } });
    }
  } });
  const response = await handleSourceDownload(request('GET', {}, abortController.signal), assets);
  await started;
  abortController.abort();
  await assert.rejects(response.arrayBuffer(), /Source download/);
  await new Promise(resolve => setImmediate(resolve));
  assert.equal(upstream.locked, false);
});

test('Workers uses the fixed-length stream constructor for the real HTTP Content-Length', async () => {
  const original = globalThis.FixedLengthStream;
  let length;
  globalThis.FixedLengthStream = class extends TransformStream { constructor(bytes) { super(); length = bytes; } };
  try {
    const { assets, all } = fixture();
    const response = await handleSourceDownload(request(), assets);
    assert.deepEqual(Buffer.from(await response.arrayBuffer()), all);
    assert.equal(length, all.length);
  } finally {
    if (original) globalThis.FixedLengthStream = original;
    else delete globalThis.FixedLengthStream;
  }
});

test('real Workerd assets and FixedLengthStream serve GET and HEAD at the production compatibility date', { timeout: 20000 }, async () => {
  // Node's Request supports redirect:'error', while this Workerd compatibility
  // date does not. Its actual asset binding also omits Content-Length. Keep a
  // native regression for both differences instead of relying only on mocks.
  const { Miniflare } = await import('miniflare');
  const directory = await mkdtemp(path.join(tmpdir(), 'source-download-regression-'));
  let worker;
  try {
    const assetDirectory = path.join(directory, 'public');
    await mkdir(path.join(assetDirectory, 'downloads'), { recursive: true });
    const { manifest, all } = fixture();
    const contents = ['PK\u0003\u0004first', 'second', 'central-directory'];
    for (let index = 0; index < manifest.parts.length; index++) {
      await writeFile(path.join(assetDirectory, 'downloads', manifest.parts[index].file), contents[index]);
    }
    await writeFile(path.join(assetDirectory, 'downloads/source-parts.json'), JSON.stringify(manifest));
    worker = new Miniflare({
      compatibilityDate: '2026-05-15',
      compatibilityFlags: ['nodejs_compat'],
      modulesRoot: directory,
      modules: [
        { type: 'ESModule', path: path.join(directory, 'worker.mjs'), contents: `
          import {handleSourceDownload} from './source-download.mjs';
          export default {async fetch(request, env) {
            if (new URL(request.url).pathname === '/runtime-probe') {
              const asset = await env.ASSETS.fetch(new Request('https://source.example/downloads/deep-delvers-source.part-01', {method:'HEAD'}));
              return Response.json({fixedLength:typeof FixedLengthStream === 'function', assetStatus:asset.status, declaredLength:asset.headers.get('Content-Length')});
            }
            return await handleSourceDownload(request, env.ASSETS) ?? new Response('Not found', {status:404});
          }};
        ` },
        { type: 'ESModule', path: path.join(directory, 'source-download.mjs'), contents: await readFile(new URL('../lib/source-download.mjs', import.meta.url), 'utf8') },
      ],
      assets: { directory: assetDirectory, binding: 'ASSETS', routerConfig: { has_user_worker: true } },
    });
    const probe = await (await worker.dispatchFetch('https://source.example/runtime-probe')).json();
    assert.equal(probe.fixedLength, true);
    assert.equal(probe.assetStatus, 200);
    assert.ok(probe.declaredLength === null || Number(probe.declaredLength) === manifest.parts[0].bytes);
    const head = await worker.dispatchFetch('https://source.example' + SOURCE_DOWNLOAD_PATH, { method: 'HEAD' });
    assert.equal(head.status, 200);
    assert.equal(head.headers.get('Content-Length'), String(all.length));
    assert.equal((await head.arrayBuffer()).byteLength, 0);
    const get = await worker.dispatchFetch('https://source.example' + SOURCE_DOWNLOAD_PATH);
    assert.equal(get.status, 200);
    assert.equal(get.headers.get('Content-Length'), String(all.length));
    const downloaded = Buffer.from(await get.arrayBuffer());
    assert.deepEqual(downloaded, all);
    assert.equal(sha(downloaded), manifest.sha256);
  } finally {
    await worker?.dispose();
    await rm(directory, { recursive: true, force: true });
  }
});
