import {
  MAX_SOURCE_PART_BYTES, readSourceManifest, sourcePartObjectKey, storedSourcePartMatches,
} from './source-download.mjs';

export const RELEASE_UPLOAD_PATH = '/api/release-upload';
const encoder = new TextEncoder();
const json = (value, status = 200, headers = {}) => Response.json(value, {
  status,
  headers: { 'Cache-Control': 'no-store', 'X-Content-Type-Options': 'nosniff', ...headers },
});

async function authorized(request, secret) {
  const match = /^Bearer ([!-~]{32,512})$/i.exec(request.headers.get('Authorization') || '');
  if (!match) return false;
  // Compare fixed-size digests without an early exit or exposing token contents.
  const [expected, supplied] = await Promise.all([
    crypto.subtle.digest('SHA-256', encoder.encode(secret)),
    crypto.subtle.digest('SHA-256', encoder.encode(match[1])),
  ]);
  const left = new Uint8Array(expected), right = new Uint8Array(supplied);
  let different = 0;
  for (let index = 0; index < left.length; index++) different |= left[index] ^ right[index];
  return different === 0;
}

class InvalidBody extends Error {
  constructor(status) { super('Invalid release part body'); this.status = status; }
}

async function readPart(request, expectedBytes) {
  const declared = request.headers.get('Content-Length');
  if (declared !== null && (!/^\d+$/.test(declared) || Number(declared) !== expectedBytes)) {
    throw new InvalidBody(Number(declared) > expectedBytes ? 413 : 400);
  }
  if (!request.body || request.signal.aborted) throw new InvalidBody(400);
  // One validated part is the upper memory bound, never the complete ZIP.
  const bytes = new Uint8Array(expectedBytes);
  const reader = request.body.getReader();
  const abort = () => { void reader.cancel().catch(() => {}); };
  request.signal.addEventListener('abort', abort, { once: true });
  let size = 0;
  try {
    while (true) {
      const { done, value } = await reader.read();
      if (request.signal.aborted) throw new InvalidBody(400);
      if (done) break;
      if (!(value instanceof Uint8Array) || size + value.byteLength > expectedBytes) throw new InvalidBody(413);
      bytes.set(value, size);
      size += value.byteLength;
    }
    if (size !== expectedBytes) throw new InvalidBody(400);
    return bytes;
  } finally {
    request.signal.removeEventListener('abort', abort);
    await reader.cancel().catch(() => {});
    reader.releaseLock();
  }
}

function verifiedExisting(object, manifest, part) {
  // Only objects carrying an integrity checksum from a verified upload can
  // satisfy an idempotent retry without rewriting the bytes.
  return storedSourcePartMatches(object, manifest, part)
    && !!(object.checksums?.sha256 || object.customMetadata?.sha256);
}

/** Server-only, bounded release uploader. With no strong configured secret the
 * route is closed. All keys, lengths and digests come from ASSETS' fixed current
 * manifest; client-supplied paths, metadata and object keys are never accepted.
 * @param {Request} request
 * @param {{RELEASE_UPLOAD_TOKEN?: string, ASSETS?: {fetch: Function}, BUCKET?: {head: Function, put: Function}}} env
 * @returns {Promise<Response | null>}
 */
export async function handleReleaseUpload(request, env = {}) {
  const url = new URL(request.url);
  if (url.pathname !== RELEASE_UPLOAD_PATH) return null;
  const secret = env.RELEASE_UPLOAD_TOKEN;
  if (typeof secret !== 'string' || !/^[!-~]{32,512}$/.test(secret)) return json({ error: 'Not found' }, 404);
  if (!await authorized(request, secret)) return json({ error: 'Unauthorized' }, 401, { 'WWW-Authenticate': 'Bearer' });
  if (request.method !== 'POST') return json({ error: 'Use POST to upload a release part' }, 405, { Allow: 'POST' });

  const entries = [...url.searchParams.entries()];
  const number = url.searchParams.get('part');
  if (entries.length !== 1 || entries[0][0] !== 'part' || !/^(0[1-9]|1[0-6])$/.test(number || '')) {
    return json({ error: 'Invalid release part number' }, 400);
  }
  if (!env.ASSETS || typeof env.ASSETS.fetch !== 'function'
    || !env.BUCKET || typeof env.BUCKET.head !== 'function' || typeof env.BUCKET.put !== 'function') {
    return json({ error: 'Release storage is unavailable' }, 503);
  }

  let manifest;
  try {
    manifest = await readSourceManifest(await env.ASSETS.fetch(new Request(new URL('/downloads/source-parts.json', request.url), {
      method: 'GET', signal: request.signal, redirect: 'manual', headers: { 'Accept-Encoding': 'identity' },
    })));
  } catch { return json({ error: 'Release manifest is unavailable' }, 503); }
  const part = manifest.parts[Number(number) - 1];
  if (!part || part.bytes > MAX_SOURCE_PART_BYTES) return json({ error: 'Invalid release part number' }, 400);

  let bytes;
  try { bytes = await readPart(request, part.bytes); }
  catch (error) { return json({ error: 'Release part length does not match the manifest' }, error instanceof InvalidBody ? error.status : 400); }
  const digest = await crypto.subtle.digest('SHA-256', bytes);
  const hex = Array.from(new Uint8Array(digest), byte => byte.toString(16).padStart(2, '0')).join('');
  if (hex !== part.sha256) return json({ error: 'Release part checksum does not match the manifest' }, 422);

  const key = sourcePartObjectKey(manifest, part);
  const success = alreadyPresent => json({ ok: true, part: number, bytes: part.bytes, sha256: part.sha256, releaseSha256: manifest.sha256, alreadyPresent });
  try {
    const previous = await env.BUCKET.head(key);
    if (previous) return verifiedExisting(previous, manifest, part)
      ? success(true) : json({ error: 'Stored release part conflicts with the manifest' }, 409);
    const stored = await env.BUCKET.put(key, bytes, {
      onlyIf: { etagDoesNotMatch: '*' },
      sha256: digest,
      httpMetadata: { contentType: 'application/octet-stream', cacheControl: 'public, max-age=31536000, immutable' },
      customMetadata: { sha256: part.sha256, release: manifest.sha256 },
    });
    // A concurrent valid upload may have won the create-only write.
    if (!stored) return verifiedExisting(await env.BUCKET.head(key), manifest, part)
      ? success(true) : json({ error: 'Release storage is unavailable' }, 503);
    if (!verifiedExisting(stored, manifest, part)) return json({ error: 'Release storage verification failed' }, 503);
    return success(false);
  } catch { return json({ error: 'Release storage is unavailable' }, 503); }
}
