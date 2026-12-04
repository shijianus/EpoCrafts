// The complete source archive uses bounded parts. The current release may keep
// them in R2 to fit the deployment archive; local/historical static parts remain
// supported. This route preserves the ordinary, single ZIP download.
export const SOURCE_DOWNLOAD_PATH = '/downloads/deep-delvers-source.zip';
const SOURCE_FILE = 'deep-delvers-source.zip';
// Historical URLs are an explicit allowlist, never a version/path supplied by
// the request. Each entry also pins the exact released archive's identity.
export const ARCHIVED_SOURCE_DOWNLOADS = Object.freeze([
  Object.freeze({
    version: '2.6.3',
    path: '/downloads/v2.6.3/deep-delvers-source.zip',
    assetBase: '/release-archive/2.6.3',
    downloadFile: 'deep-delvers-v2.6.3-source.zip',
    bytes: 55170258,
    sha256: 'a38ee6908693d95277e9bea67477f176a4129a1f6e3e00582662224f5fdf10be',
  }),
]);
const DOWNLOAD_TARGETS = new Map([
  [SOURCE_DOWNLOAD_PATH, { assetBase: '/downloads', downloadFile: SOURCE_FILE }],
  ...ARCHIVED_SOURCE_DOWNLOADS.map(release => [release.path, release]),
]);
export const MAX_SOURCE_PART_BYTES = 24 * 1024 * 1024;
const MAX_PARTS = 16;
const MAX_MANIFEST_BYTES = 16 * 1024;
const SHA256 = /^[a-f0-9]{64}$/;

function validManifest(value) {
  if (!value || typeof value !== 'object' || value.file !== SOURCE_FILE
    || typeof value.version !== 'string' || !/^\d+\.\d+\.\d+(?:[-+][\w.-]+)?$/.test(value.version)
    || !Number.isSafeInteger(value.bytes) || value.bytes <= 0
    || !SHA256.test(value.sha256 || '') || !Array.isArray(value.parts)
    || value.parts.length < 1 || value.parts.length > MAX_PARTS) return false;
  let bytes = 0;
  for (let index = 0; index < value.parts.length; index++) {
    const part = value.parts[index];
    // Exact numbered names prevent traversal, absolute URLs, duplicates, or
    // fetching any application/private resource through the asset binding.
    if (!part || part.file !== `deep-delvers-source.part-${String(index + 1).padStart(2, '0')}`
      || !Number.isSafeInteger(part.bytes) || part.bytes < 1 || part.bytes > MAX_SOURCE_PART_BYTES
      || !SHA256.test(part.sha256 || '')) return false;
    bytes += part.bytes;
  }
  return bytes === value.bytes;
}

export async function readSourceManifest(response, target = {}) {
  if (response.status !== 200 || !response.body) {
    await response.body?.cancel().catch(() => {});
    throw new Error('Missing source manifest');
  }
  const reader = response.body.getReader();
  const chunks = [];
  let size = 0;
  try {
    while (true) {
      const { value, done } = await reader.read();
      if (done) break;
      size += value.byteLength;
      if (size > MAX_MANIFEST_BYTES) throw new Error('Source manifest is too large');
      chunks.push(value);
    }
  } catch (error) {
    await reader.cancel(error).catch(() => {});
    throw error;
  } finally {
    reader.releaseLock();
  }
  const bytes = new Uint8Array(size);
  let offset = 0;
  for (const chunk of chunks) { bytes.set(chunk, offset); offset += chunk.byteLength; }
  const manifest = JSON.parse(new TextDecoder().decode(bytes));
  if (!validManifest(manifest)) throw new Error('Invalid source manifest');
  if (target.version && (manifest.version !== target.version
    || manifest.bytes !== target.bytes || manifest.sha256 !== target.sha256)) {
    throw new Error('Historical source identity does not match its frozen release');
  }
  return manifest;
}

// Both readers and the authenticated uploader derive keys solely from the
// already validated, server-owned manifest. No request supplies an object key.
export const sourcePartObjectKey = (manifest, part) => `releases/${manifest.sha256}/${part.file}`;

export function storedSourcePartMatches(object, manifest, part) {
  if (!object || object.size !== part.bytes) return false;
  const checksum = object.checksums?.sha256;
  // A release namespace and length alone do not establish object integrity.
  // Require an upload-verified SHA-256 from R2 or the verified-upload metadata.
  if (!checksum && !object.customMetadata?.sha256) return false;
  if (checksum) {
    const bytes = ArrayBuffer.isView(checksum)
      ? new Uint8Array(checksum.buffer, checksum.byteOffset, checksum.byteLength)
      : new Uint8Array(checksum);
    if (Array.from(bytes, byte => byte.toString(16).padStart(2, '0')).join('') !== part.sha256) return false;
  }
  if (object.customMetadata?.sha256 && object.customMetadata.sha256 !== part.sha256) return false;
  if (object.customMetadata?.release && object.customMetadata.release !== manifest.sha256) return false;
  return true;
}

function hasCompatibleDeclaredLength(response, bytes) {
  const length = response.headers.get('Content-Length');
  // Cloudflare's own asset Worker legitimately omits this optional header,
  // including on HEAD. A declared size must agree; actual GET bytes are always
  // counted below, independently of headers, before a part may complete.
  return length === null || (/^\d+$/.test(length) && Number(length) === bytes);
}

function unavailable(request) {
  return new Response(request.method === 'HEAD' ? null : 'Source download temporarily unavailable. Please retry shortly.', {
    status: 503,
    headers: { 'Content-Type': 'text/plain; charset=utf-8', 'Cache-Control': 'no-store', 'Retry-After': '60' },
  });
}

/**
 * Serve only fixed current/historical URLs; other application routes fall through.
 * All integrity hashes are verified when packaging. Runtime checks additionally
 * reject missing, oversized, truncated, or incorrectly ordered source parts.
 * @param {Request} request
 * @param {{fetch: (request: Request) => Promise<Response>} | undefined} assets
 * @param {{head: Function, get: Function} | undefined} bucket
 * @returns {Promise<Response | null>}
 */
export async function handleSourceDownload(request, assets, bucket) {
  const target = DOWNLOAD_TARGETS.get(new URL(request.url).pathname);
  if (!target) return null;
  if (request.method !== 'GET' && request.method !== 'HEAD') {
    return new Response('Use GET or HEAD to download the complete source archive.', {
      status: 405,
      headers: { Allow: 'GET, HEAD', 'Content-Type': 'text/plain; charset=utf-8', 'Cache-Control': 'no-store' },
    });
  }
  if (!assets || typeof assets.fetch !== 'function') return unavailable(request);

  const abortController = new AbortController();
  let activeReader;
  let activeWriter;
  let stopped = false;
  const stop = async (reason) => {
    if (stopped) return;
    stopped = true;
    abortController.abort(reason);
    if (activeReader) await activeReader.cancel(reason).catch(() => {});
    if (activeWriter) await activeWriter.abort(new Error('Source download cancelled')).catch(() => {});
  };
  const abort = () => { void stop(request.signal.reason); };
  const cleanup = () => request.signal.removeEventListener('abort', abort);
  if (request.signal.aborted) abort();
  else request.signal.addEventListener('abort', abort, { once: true });
  const fetchAsset = (pathname, method = 'GET') => assets.fetch(new Request(new URL(pathname, request.url), {
    // 'error' is unsupported at this Worker's compatibility date. Manual mode
    // never follows redirects; all non-200 responses are rejected below.
    method, signal: abortController.signal, redirect: 'manual', headers: { 'Accept-Encoding': 'identity' },
  }));

  let manifest;
  const partSources = new Map();
  // Frozen historical releases always use their original static assets.
  const currentBucket = !target.version && bucket;
  try {
    manifest = await readSourceManifest(await fetchAsset(`${target.assetBase}/source-parts.json`), target);
    // Check every part exists before returning a successful ZIP response.
    // Declared lengths, when supplied by the asset host, must also agree.
    for (const part of manifest.parts) {
      if (currentBucket) {
        const object = await currentBucket.head(sourcePartObjectKey(manifest, part));
        if (object) {
          if (!storedSourcePartMatches(object, manifest, part)) throw new Error('Stored source part does not match manifest');
          partSources.set(part.file, 'r2');
          continue;
        }
      }
      const response = await fetchAsset(`${target.assetBase}/${part.file}`, 'HEAD');
      if (response.status !== 200 || !hasCompatibleDeclaredLength(response, part.bytes)) {
        await response.body?.cancel().catch(() => {});
        throw new Error('Source part is unavailable');
      }
      await response.body?.cancel().catch(() => {});
      partSources.set(part.file, 'asset');
    }
    if (stopped) throw new Error('Source download aborted');
  } catch {
    await stop();
    cleanup();
    return unavailable(request);
  }

  const headers = {
    'Content-Type': 'application/zip',
    'Content-Disposition': `attachment; filename="${target.downloadFile}"`,
    'Content-Length': String(manifest.bytes),
    'Accept-Ranges': 'none',
    'Cache-Control': 'no-cache, no-transform',
    'ETag': `"sha256-${manifest.sha256}"`,
    'X-Content-Type-Options': 'nosniff',
    'X-Source-Version': manifest.version,
  };
  if (request.method === 'HEAD') {
    cleanup();
    return new Response(null, { headers });
  }

  // Workers ignores a manually set Content-Length on an ordinary stream.
  // Its native FixedLengthStream supplies that length without buffering the
  // archive. The standard fallback is for Node-based tests and local tooling.
  const stream = typeof globalThis.FixedLengthStream === 'function'
    ? new globalThis.FixedLengthStream(manifest.bytes)
    : new TransformStream();
  const writer = stream.writable.getWriter();
  activeWriter = writer;
  // Downstream cancellation must promptly abort an in-flight asset read, even
  // when the producer is waiting for data rather than writing a chunk.
  void writer.closed.catch(reason => stop(reason));
  void (async () => {
    try {
      for (const part of manifest.parts) {
        if (stopped) throw new Error('Source download cancelled');
        let response;
        if (partSources.get(part.file) === 'r2') {
          const object = await currentBucket.get(sourcePartObjectKey(manifest, part));
          if (object) {
            if (!storedSourcePartMatches(object, manifest, part) || !object.body) {
              await object.body?.cancel().catch(() => {});
              throw new Error('Stored source part changed after preflight');
            }
            response = new Response(object.body, { headers: { 'Content-Length': String(object.size) } });
          }
        }
        // A missing R2 object may fall back to the packaged static source during
        // local preview. An existing but invalid object never silently wins.
        response ??= await fetchAsset(`${target.assetBase}/${part.file}`);
        if (response.status !== 200 || !response.body || !hasCompatibleDeclaredLength(response, part.bytes)) {
          await response.body?.cancel().catch(() => {});
          throw new Error('Source part became unavailable');
        }
        if (stopped) {
          await response.body.cancel().catch(() => {});
          throw new Error('Source download cancelled');
        }
        const reader = response.body.getReader();
        activeReader = reader;
        let bytes = 0;
        try {
          while (true) {
            const { value, done } = await reader.read();
            if (done) break;
            if (stopped) throw new Error('Source download cancelled');
            bytes += value.byteLength;
            if (bytes > part.bytes) throw new Error('Source part exceeds declared size');
            await writer.write(value);
          }
          if (bytes !== part.bytes) throw new Error('Source part was truncated');
        } finally {
          // On failure, cancel before releasing the asset reader's lock.
          await reader.cancel().catch(() => {});
          reader.releaseLock();
          activeReader = undefined;
        }
      }
      await writer.close();
    } catch {
      await stop();
      await writer.abort(new Error('Source download interrupted; retry the complete ZIP download.')).catch(() => {});
    } finally {
      cleanup();
      writer.releaseLock();
    }
  })();
  return new Response(stream.readable, { headers });
}
