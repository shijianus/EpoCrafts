"""Upload verified source ZIP parts with the installed, ordinary curl client.

Run from the project root, or copy this file into the project's scripts/ folder.
Supply one JSON line on hidden stdin containing the HTTPS origin and token.
The credential is passed to curl only through ``--config -`` on its stdin;
it is never placed in argv, an environment variable, a file, or printed output.
No User-Agent, proxy, TLS identity, or redirect-following override is used.
"""
from pathlib import Path
import hashlib
import json
import re
import shutil
import subprocess
import sys
import time
import urllib.parse

MAX_PART = 24 * 1024 * 1024
MAX_MANIFEST = 16 * 1024
MAX_CONFIRMATION = 8192
STATUS_MARKER = b'\n__DEEP_DELVERS_CURL_STATUS__:'
WRITE_OUT = '\n__DEEP_DELVERS_CURL_STATUS__:%{http_code}\n'
SHA256 = re.compile(r'[a-f0-9]{64}')
VERSION = re.compile(r'\d+\.\d+\.\d+(?:[-+][\w.-]+)?')


class UploadError(Exception):
    """Only our fixed messages may reach stderr; never a transport exception."""


class HttpFailure(UploadError):
    def __init__(self, status):
        self.status = status
        super().__init__(f'Release endpoint returned HTTP {status}.')


class TransportFailure(UploadError):
    pass


def read_private_input():
    old = None
    if sys.stdin.isatty():
        try:
            import termios
            old = termios.tcgetattr(sys.stdin.fileno())
            changed = termios.tcgetattr(sys.stdin.fileno())
            changed[3] &= ~termios.ECHO
            termios.tcsetattr(sys.stdin.fileno(), termios.TCSANOW, changed)
        except Exception:
            raise UploadError('Hidden terminal input is unavailable; use a private stdin pipe.') from None
    print('Ready for release upload JSON on stdin (input is hidden).', flush=True)
    try:
        line = sys.stdin.readline(8193)
        if len(line) > 8192:
            raise UploadError('Upload configuration is too large.')
        value = json.loads(line)
        if not isinstance(value, dict):
            raise UploadError('Upload configuration must be a JSON object.')
        return value
    finally:
        if old is not None:
            termios.tcsetattr(sys.stdin.fileno(), termios.TCSANOW, old)


def release_root():
    # The scratch copy can run from a project cwd without embedding any session
    # directory. Once packaged under scripts/, its own project takes precedence.
    candidates = [Path(__file__).resolve().parents[1], Path.cwd().resolve()]
    for root in candidates:
        if (root / 'public/downloads/source-parts.json').is_file():
            return root
    raise UploadError('Run this uploader from the verified project root after packaging the source release.')


def manifest_for(root):
    file = root / 'public/downloads/source-parts.json'
    if file.is_symlink() or file.stat().st_size > MAX_MANIFEST:
        raise UploadError('The local source manifest is not a bounded regular file.')
    manifest = json.loads(file.read_bytes())
    if (not isinstance(manifest, dict) or manifest.get('file') != 'deep-delvers-source.zip'
            or not isinstance(manifest.get('version'), str) or not VERSION.fullmatch(manifest['version'])
            or type(manifest.get('bytes')) is not int or manifest['bytes'] < 1
            or not isinstance(manifest.get('sha256'), str) or not SHA256.fullmatch(manifest['sha256'])
            or not isinstance(manifest.get('parts'), list) or not 1 <= len(manifest['parts']) <= 16):
        raise UploadError('The local source manifest is invalid.')
    total = 0
    for index, part in enumerate(manifest['parts'], 1):
        if (not isinstance(part, dict) or part.get('file') != f'deep-delvers-source.part-{index:02d}'
                or type(part.get('bytes')) is not int or not 0 < part['bytes'] <= MAX_PART
                or not isinstance(part.get('sha256'), str) or not SHA256.fullmatch(part['sha256'])):
            raise UploadError('The local source manifest has an invalid part name, length, or digest.')
        total += part['bytes']
    if total != manifest['bytes']:
        raise UploadError('The source manifest total does not match its parts.')
    return manifest


def check_part(file, part, whole=None):
    if not file.is_file() or file.is_symlink() or file.stat().st_size != part['bytes']:
        raise UploadError('A local release part has the wrong type or length.')
    digest = hashlib.sha256()
    size = 0
    with file.open('rb') as stream:
        while chunk := stream.read(1024 * 1024):
            size += len(chunk)
            if size > part['bytes']:
                raise UploadError('A local release part changed during verification.')
            digest.update(chunk)
            if whole is not None:
                whole.update(chunk)
    if size != part['bytes'] or digest.hexdigest() != part['sha256']:
        raise UploadError('A local release part failed its SHA-256 integrity check.')


def config_for(token):
    if token is None:
        return b''
    # curl config uses double-quoted values. Strict ASCII validation excludes
    # newlines/control characters; quote/backslash escaping prevents injection.
    if not isinstance(token, str) or not re.fullmatch(r'[!-~]{32,512}', token):
        raise UploadError('A valid in-memory runtime upload credential is required.')
    escaped = token.replace('\\', '\\\\').replace('"', '\\"')
    return ('header = "Authorization: Bearer ' + escaped + '"\n').encode('ascii')


def curl_request(curl, url, *, method='GET', token=None, part_file=None, timeout=60, limit=MAX_MANIFEST):
    # -q must be first: an unrelated curlrc must not silently enable -L,
    # verbose/trace logging, or file output. Ordinary curl identity and the
    # existing environment's network settings are otherwise retained.
    args = [curl, '-q', '--silent', '--show-error', '--max-time', str(timeout),
            '--config', '-', '--write-out', WRITE_OUT]
    if method == 'HEAD':
        args.append('--head')
    elif method == 'POST':
        if part_file is None:
            raise UploadError('A verified local release part is required.')
        args += ['--request', 'POST', '--header', 'Content-Type: application/octet-stream',
                 '--header', 'Accept: application/json', '--data-binary', '@' + str(part_file)]
    elif method != 'GET':
        raise UploadError('Unsupported release request method.')
    if method != 'HEAD':
        args += ['--max-filesize', str(limit)]
    args += ['--url', url]
    try:
        completed = subprocess.run(args, input=config_for(token), stdout=subprocess.PIPE,
                                   stderr=subprocess.PIPE, timeout=timeout + 10, check=False)
    except (OSError, subprocess.TimeoutExpired):
        raise TransportFailure('The curl release request did not complete.') from None
    # Never print curl stderr, HTTP bodies, Request objects, or command reprs.
    body, marker, trailer = completed.stdout.rpartition(STATUS_MARKER)
    code = trailer.strip()
    if not marker or not re.fullmatch(rb'\d{3}', code):
        raise TransportFailure('The curl release request did not return a valid HTTP status.')
    status = int(code)
    # A 3xx is always a hard failure, with no attempt to visit its Location.
    if 300 <= status < 400:
        raise HttpFailure(status)
    if completed.returncode != 0:
        raise TransportFailure('The curl release request did not complete.')
    if status != 200:
        raise HttpFailure(status)
    if len(body) > (64 * 1024 if method == 'HEAD' else limit):
        raise UploadError('The release response exceeded the allowed size.')
    return body


def head_headers(raw):
    # curl can show a proxy's CONNECT response before the final HTTPS response.
    # Read only the last HTTP header block, never print any of the header text.
    blocks = raw.replace(b'\r\n', b'\n').split(b'\n\n')
    headers = None
    for block in blocks:
        lines = block.strip().split(b'\n')
        if not lines or not re.fullmatch(rb'HTTP/\S+\s+\d{3}(?:\s+.*)?', lines[0]):
            continue
        current = {}
        for line in lines[1:]:
            name, separator, value = line.partition(b':')
            if not separator:
                continue
            key = name.strip().lower().decode('ascii', errors='ignore')
            value = value.strip().decode('iso-8859-1')
            if key in current and current[key] != value:
                raise UploadError('The public ZIP endpoint returned conflicting response headers.')
            current[key] = value
        headers = current
    if headers is None:
        raise UploadError('The public ZIP endpoint did not return valid HTTP headers.')
    return headers


def run():
    curl = shutil.which('curl')
    if curl is None:
        raise UploadError('curl is not installed or is not available on PATH.')
    options = read_private_input()
    origin = options.get('origin', '')
    if not isinstance(origin, str):
        raise UploadError('Use an HTTPS Site origin without credentials, path, query, or fragment.')
    origin = origin.rstrip('/')
    parsed = urllib.parse.urlsplit(origin)
    if (parsed.scheme != 'https' or not parsed.hostname or parsed.username or parsed.password
            or parsed.path or parsed.query or parsed.fragment or any(ch.isspace() for ch in origin)):
        raise UploadError('Use an HTTPS Site origin without credentials, path, query, or fragment.')
    token = options.get('token', '')
    config_for(token)  # Validate without sending or persisting it.
    root = release_root()
    manifest = manifest_for(root)
    whole = hashlib.sha256()
    parts = []
    for part in manifest['parts']:
        file = root / 'public/downloads' / part['file']
        check_part(file, part, whole)
        parts.append(file)
    if whole.hexdigest() != manifest['sha256']:
        raise UploadError('The complete local ZIP identity does not match the manifest.')
    hosted = curl_request(curl, origin + '/downloads/source-parts.json')
    if json.loads(hosted) != manifest:
        raise UploadError('Hosted source manifest differs from this local release; publish the matching build first.')
    total = 0
    started = time.monotonic()
    for index, (part, file) in enumerate(zip(manifest['parts'], parts), 1):
        # Recheck immediately before curl opens the file. The server also checks
        # the exact length and SHA, so a concurrent rewrite cannot be accepted.
        for attempt in range(3):
            try:
                check_part(file, part)
                body = curl_request(curl, origin + f'/api/release-upload?part={index:02d}',
                                    method='POST', token=token, part_file=file,
                                    timeout=90, limit=MAX_CONFIRMATION)
                result = json.loads(body)
                if not isinstance(result, dict) or result.get('ok') is not True:
                    raise UploadError(f'Server did not confirm release part {index}.')
                break
            except HttpFailure as error:
                if error.status not in (429, 500, 502, 503, 504) or attempt == 2:
                    raise UploadError(f'Release part {index} returned HTTP {error.status}.') from None
            except TransportFailure:
                if attempt == 2:
                    raise UploadError(f'Release part {index} did not finish after three attempts.') from None
            time.sleep(1 + attempt)
        total += part['bytes']
        print(json.dumps({'part': index, 'parts': len(parts), 'uploadedBytes': total,
                          'totalBytes': manifest['bytes'], 'sha256': part['sha256']}), flush=True)
    raw = curl_request(curl, origin + '/downloads/deep-delvers-source.zip', method='HEAD', timeout=90)
    headers = head_headers(raw)
    if headers.get('x-source-version') != manifest['version'] or headers.get('content-length') != str(total):
        raise UploadError('The public ZIP endpoint did not confirm the complete release.')
    print(json.dumps({'status': 'uploaded-and-public-head-verified', 'version': manifest['version'],
                      'bytes': total, 'sha256': manifest['sha256'],
                      'elapsedSeconds': round(time.monotonic() - started, 2)}), flush=True)


if __name__ == '__main__':
    try:
        run()
    except Exception as error:
        message = str(error) if isinstance(error, UploadError) else 'Release upload failed before completion.'
        print(message, file=sys.stderr)
        sys.exit(1)
