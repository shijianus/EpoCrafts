import test from 'node:test';
import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { spawnSync } from 'node:child_process';
import { createReadStream, existsSync, mkdtempSync, mkdirSync, readFileSync, readdirSync, rmSync, statSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { Readable } from 'node:stream';
import { ARCHIVED_SOURCE_DOWNLOADS, handleSourceDownload } from '../lib/source-download.mjs';

const root = path.resolve(import.meta.dirname, '..');
const python = process.platform === 'win32' ? 'python' : 'python3';
const script = path.join(root, 'scripts/archive-release.py');
const frozen = ARCHIVED_SOURCE_DOWNLOADS.find(release => release.version === '2.6.3');
const frozenDirectory = path.join(root, 'public/release-archive/2.6.3');
const originalSha = 'a38ee6908693d95277e9bea67477f176a4129a1f6e3e00582662224f5fdf10be';
const originalCommit = 'c6d46e19f459cbec6e23eb1920bfe866a957970b';
const base = 'https://deep-delvers.example';
const sha = value => createHash('sha256').update(value).digest('hex');
const frozenManifest = JSON.parse(readFileSync(path.join(frozenDirectory, 'source-parts.json'), 'utf8'));

function historyAssets(mutateManifest, missingPart) {
  const manifest = structuredClone(frozenManifest);
  mutateManifest?.(manifest);
  const calls = [];
  const assets = { async fetch(request) {
    const pathname = new URL(request.url).pathname;
    calls.push({ method: request.method, pathname });
    assert.equal(new URL(request.url).origin, base);
    assert.equal(request.redirect, 'manual');
    assert.ok(pathname.startsWith('/release-archive/2.6.3/'), 'history must never use current generated downloads');
    if (pathname === '/release-archive/2.6.3/source-parts.json') return Response.json(manifest);
    const part = frozenManifest.parts.find(part => pathname === `/release-archive/2.6.3/${part.file}`);
    if (!part || part.file === missingPart) return new Response(null, { status: 404 });
    const file = path.join(frozenDirectory, part.file);
    const body = request.method === 'HEAD' ? null : Readable.toWeb(createReadStream(file, { highWaterMark: 64 * 1024 }), {
      strategy: { highWaterMark: 64 * 1024, size: chunk => chunk.byteLength },
    });
    return new Response(body, { headers: { 'Content-Length': String(statSync(file).size) } });
  } };
  return { assets, calls };
}

test('the historical URL streams the exact released 55 MB ZIP from bounded chunks, retaining its original SHA-256', async () => {
  assert.equal(frozen.sha256, originalSha);
  const { assets, calls } = historyAssets();
  const response = await handleSourceDownload(new Request(base + frozen.path), assets);
  assert.equal(response.status, 200);
  assert.equal(response.headers.get('Content-Disposition'), 'attachment; filename="deep-delvers-v2.6.3-source.zip"');
  assert.equal(response.headers.get('Content-Length'), '55170258');
  assert.equal(response.headers.get('X-Source-Version'), '2.6.3');
  assert.equal(response.headers.get('ETag'), `"sha256-${originalSha}"`);
  let bytes = 0;
  const digest = createHash('sha256');
  for await (const chunk of response.body) {
    assert.ok(chunk.byteLength <= 64 * 1024);
    bytes += chunk.byteLength;
    digest.update(chunk);
  }
  assert.equal(bytes, 55170258);
  assert.equal(digest.digest('hex'), originalSha);
  assert.deepEqual(calls.map(({ method, pathname }) => `${method} ${pathname}`), [
    'GET /release-archive/2.6.3/source-parts.json',
    ...frozenManifest.parts.map(part => `HEAD /release-archive/2.6.3/${part.file}`),
    ...frozenManifest.parts.map(part => `GET /release-archive/2.6.3/${part.file}`),
  ]);
});

test('historical HEAD verifies all original parts without reading a ZIP body', async () => {
  const { assets, calls } = historyAssets();
  const response = await handleSourceDownload(new Request(base + frozen.path, { method: 'HEAD' }), assets);
  assert.equal(response.status, 200);
  assert.equal(response.body, null);
  assert.equal(response.headers.get('Content-Length'), '55170258');
  assert.equal(calls.filter(call => call.method === 'GET').length, 1);
});

test('only explicitly registered historical versions can select assets', async () => {
  const assets = { fetch() { assert.fail('an unregistered path or method must not fetch assets'); } };
  for (const pathname of [
    '/downloads/v2.6.2/deep-delvers-source.zip',
    '/downloads/v2.6.4/deep-delvers-source.zip',
    '/downloads/v2.6.3/private.zip',
    '/downloads/v2.6.3/deep-delvers-source.zip/extra',
    '/downloads/%2e%2e%2fprivate/deep-delvers-source.zip',
  ]) assert.equal(await handleSourceDownload(new Request(base + pathname), assets), null);
  const response = await handleSourceDownload(new Request(base + frozen.path, { method: 'POST' }), assets);
  assert.equal(response.status, 405);
});

test('a current or altered manifest cannot replace the pinned historical release', async () => {
  for (const mutate of [
    manifest => { manifest.version = '2.6.4'; },
    manifest => { manifest.sha256 = '0'.repeat(64); },
    manifest => { manifest.bytes++; manifest.parts[2].bytes++; },
    manifest => { manifest.parts[0].file = '../../downloads/deep-delvers-source.part-01'; },
  ]) {
    const { assets, calls } = historyAssets(mutate);
    const response = await handleSourceDownload(new Request(base + frozen.path), assets);
    assert.equal(response.status, 503);
    assert.equal(calls.length, 1, 'reject changed identity before fetching a source part');
  }
});

test('a missing historical part fails before sending any ZIP bytes', async () => {
  const { assets, calls } = historyAssets(undefined, 'deep-delvers-source.part-03');
  const response = await handleSourceDownload(new Request(base + frozen.path), assets);
  assert.equal(response.status, 503);
  assert.equal(calls.filter(call => call.method === 'GET').length, 1);
});

function command(args) {
  return spawnSync(python, [script, ...args], { cwd: root, encoding: 'utf8' });
}

function success(result) {
  assert.equal(result.status, 0, result.stderr || result.error?.message);
  return JSON.parse(result.stdout);
}

function makeFixture() {
  // Small synthetic source packages exercise the archive writer. They never
  // alter the real released ZIP or claim to be production verification.
  const directory = mkdtempSync(path.join(tmpdir(), 'release-archive-v264-'));
  const downloads = path.join(directory, 'downloads');
  const archiveRoot = path.join(directory, 'history');
  const sourceZip = path.join(directory, 'source.zip');
  mkdirSync(downloads);
  const zip = spawnSync(python, ['-c', `
import json, sys, zipfile
with zipfile.ZipFile(sys.argv[1], 'w', zipfile.ZIP_DEFLATED) as archive:
    archive.writestr('package.json', json.dumps({'name':'archive-fixture','version':'2.6.3'}))
    archive.writestr('README.md', 'Local archive test fixture; not a deployed game.\\n')
    archive.writestr('game.mjs', 'export const version = "2.6.3";\\n')
`, sourceZip], { encoding: 'utf8' });
  assert.equal(zip.status, 0, zip.stderr);
  const bytes = readFileSync(sourceZip);
  const boundary = Math.ceil(bytes.length / 2);
  const parts = [bytes.subarray(0, boundary), bytes.subarray(boundary)].map((data, index) => {
    const file = `deep-delvers-source.part-${String(index + 1).padStart(2, '0')}`;
    writeFileSync(path.join(downloads, file), data);
    return { file, bytes: data.length, sha256: sha(data) };
  });
  const manifest = { version: '2.6.3', file: 'deep-delvers-source.zip', bytes: bytes.length, sha256: sha(bytes), parts };
  for (const [name, data] of Object.entries({
    'source-parts.json': manifest,
    'release.json': { version: manifest.version, file: manifest.file, bytes: manifest.bytes, sha256: manifest.sha256, fileCount: 3, staticParts: parts.length },
    'acceptance.json': { version: '2.6.3', scope: 'Synthetic archive fixture' },
    'browser-acceptance.json': { applicationVersion: '2.6.3', scope: 'Synthetic archive fixture' },
    'balance.json': {}, 'risk-balance.json': {},
  })) writeFileSync(path.join(downloads, name), JSON.stringify(data) + '\n');
  writeFileSync(path.join(downloads, 'SHA256SUMS.txt'), `${manifest.sha256}  deep-delvers-source.zip\n`);
  const common = ['--version', '2.6.3', '--archive-root', archiveRoot];
  const fixture = {
    directory, downloads, archiveRoot, sourceZip, manifest,
    destination: path.join(archiveRoot, '2.6.3'),
    freeze: () => command(['freeze', ...common, '--source-zip', sourceZip, '--downloads', downloads, '--sha256', manifest.sha256, '--source-commit', originalCommit]),
    verify: (...args) => command(['verify', ...common, ...args]),
    publication: receipt => {
      const file = path.join(directory, 'receipt.json');
      writeFileSync(file, JSON.stringify(receipt, null, 2) + '\n');
      return command(['publication', ...common, '--receipt', file]);
    },
  };
  return fixture;
}

function fixtureReceipt(fixture) {
  const projectId = 'appgprj_' + 'a'.repeat(32);
  return {
    version: '2.6.3', sourceCommit: originalCommit, sourceArchiveSha256: fixture.manifest.sha256,
    projectId, versionId: projectId + '~appgver_' + 'b'.repeat(32), deploymentId: 'appgdep_' + 'c'.repeat(32),
    status: 'succeeded', url: 'https://archive-fixture.example.chatgpt.site', updatedAt: '2026-12-03T05:42:35+00:00',
    browserSmokeTest: { status: 'blocked', reason: 'Synthetic fixture: deployment success is independent of browser access.' },
  };
}

test('the real V2.6.3 archive retains all original files, checksums and released commit', () => {
  const record = success(command(['verify', '--version', '2.6.3']));
  assert.equal(record.sha256, originalSha);
  assert.equal(record.sourceCommit, originalCommit);
  assert.equal(record.bytes, 55170258);
  assert.equal(record.fileCount, 579);
  assert.ok(readdirSync(frozenDirectory).every(name => statSync(path.join(frozenDirectory, name)).size <= 25 * 1024 * 1024));
});

test('freezing copies every original report and bounded part byte-for-byte without publishing an oversized ZIP', () => {
  const fixture = makeFixture();
  try {
    const result = success(fixture.freeze());
    assert.equal(result.sha256, fixture.manifest.sha256);
    assert.equal(result.publicationRecorded, false);
    for (const name of readdirSync(fixture.downloads)) {
      assert.deepEqual(readFileSync(path.join(fixture.destination, name)), readFileSync(path.join(fixture.downloads, name)));
    }
    assert.equal(existsSync(path.join(fixture.destination, 'deep-delvers-source.zip')), false);
    assert.equal(existsSync(path.join(fixture.destination, 'publication.json')), false);
    success(fixture.verify());
    const pending = fixture.verify('--require-publication');
    assert.notEqual(pending.status, 0);
    assert.match(pending.stderr, /Missing write-once publication evidence/);
  } finally { rmSync(fixture.directory, { recursive: true, force: true }); }
});

test('repeating a freeze is rejected and cannot overwrite any historical evidence', () => {
  const fixture = makeFixture();
  try {
    success(fixture.freeze());
    const before = Object.fromEntries(readdirSync(fixture.destination).map(name => [name, sha(readFileSync(path.join(fixture.destination, name)))]));
    writeFileSync(path.join(fixture.downloads, 'acceptance.json'), JSON.stringify({ version: '2.6.3', changed: true }));
    const repeat = fixture.freeze();
    assert.notEqual(repeat.status, 0);
    assert.match(repeat.stderr, /Refusing to overwrite frozen release/);
    const after = Object.fromEntries(readdirSync(fixture.destination).map(name => [name, sha(readFileSync(path.join(fixture.destination, name)))]));
    assert.deepEqual(after, before);
    success(fixture.verify());
  } finally { rmSync(fixture.directory, { recursive: true, force: true }); }
});

test('corrupt source parts or a mismatching complete ZIP are rejected before creating a historical version', () => {
  for (const target of ['part', 'zip']) {
    const fixture = makeFixture();
    try {
      const file = target === 'part' ? path.join(fixture.downloads, fixture.manifest.parts[0].file) : fixture.sourceZip;
      const bytes = readFileSync(file);
      bytes[0] ^= 1;
      writeFileSync(file, bytes);
      const result = fixture.freeze();
      assert.notEqual(result.status, 0);
      assert.match(result.stderr, /checksum mismatch/);
      assert.equal(existsSync(fixture.destination), false);
    } finally { rmSync(fixture.directory, { recursive: true, force: true }); }
  }
});

test('altering an already-frozen report is detected even if its version remains unchanged', () => {
  const fixture = makeFixture();
  try {
    success(fixture.freeze());
    writeFileSync(path.join(fixture.destination, 'browser-acceptance.json'), JSON.stringify({ applicationVersion: '2.6.3', changed: true }));
    const result = fixture.verify();
    assert.notEqual(result.status, 0);
    assert.match(result.stderr, /Frozen report or part checksum changed/);
  } finally { rmSync(fixture.directory, { recursive: true, force: true }); }
});

test('publication is a separate write-once receipt and preserves the exact frozen ZIP and reports', () => {
  const fixture = makeFixture();
  try {
    success(fixture.freeze());
    const recordBefore = readFileSync(path.join(fixture.destination, 'archive-record.json'));
    const receipt = fixtureReceipt(fixture);
    const published = success(fixture.publication(receipt));
    assert.equal(published.publicationRecorded, true);
    assert.equal(published.sha256, fixture.manifest.sha256);
    assert.deepEqual(readFileSync(path.join(fixture.destination, 'archive-record.json')), recordBefore);
    assert.deepEqual(JSON.parse(readFileSync(path.join(fixture.destination, 'publication.json'), 'utf8')), receipt);
    const changed = fixture.publication({ ...receipt, browserSmokeTest: { status: 'passed' } });
    assert.notEqual(changed.status, 0);
    assert.match(changed.stderr, /Refusing to overwrite publication evidence/);
    success(fixture.verify('--require-publication'));
  } finally { rmSync(fixture.directory, { recursive: true, force: true }); }
});

test('publication evidence cannot refer to a different source version, archive, commit, or failed deployment', () => {
  const fixture = makeFixture();
  try {
    success(fixture.freeze());
    for (const change of [
      { version: '2.6.4' }, { sourceArchiveSha256: '0'.repeat(64) },
      { sourceCommit: '0'.repeat(40) }, { status: 'failed' },
      { browserSmokeTest: undefined },
    ]) {
      assert.notEqual(fixture.publication({ ...fixtureReceipt(fixture), ...change }).status, 0);
      assert.equal(existsSync(path.join(fixture.destination, 'publication.json')), false);
    }
  } finally { rmSync(fixture.directory, { recursive: true, force: true }); }
});

test('unsafe part paths and non-semantic destination versions cannot escape the historical directory', () => {
  const fixture = makeFixture();
  try {
    const manifest = structuredClone(fixture.manifest);
    manifest.parts[0].file = '../../private';
    writeFileSync(path.join(fixture.downloads, 'source-parts.json'), JSON.stringify(manifest));
    const freeze = fixture.freeze();
    assert.notEqual(freeze.status, 0);
    assert.match(freeze.stderr, /Source part names must be sequential and local/);
    assert.equal(existsSync(fixture.destination), false);
    const traversal = command(['verify', '--version', '../../private', '--archive-root', fixture.archiveRoot]);
    assert.notEqual(traversal.status, 0);
    assert.match(traversal.stderr, /stable x.y.z version/);
  } finally { rmSync(fixture.directory, { recursive: true, force: true }); }
});
