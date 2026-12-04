"""Freeze a released source ZIP and its evidence without ever replacing it.

The complete ZIP stays outside public/ (the host limits individual assets to
25 MiB). Its original bounded parts are copied byte-for-byte into a separate,
tracked history directory. Later builds include this fixed history once and
continue to exclude generated public/downloads, preventing recursive ZIPs.

Examples:
  python3 scripts/archive-release.py freeze --version 2.6.3 \
    --source-zip /path/released.zip --downloads /path/released-downloads \
    --sha256 <released-sha256> --source-commit <released-git-commit>
  python3 scripts/archive-release.py publication --version 2.6.3 --receipt /path/receipt.json
  python3 scripts/archive-release.py verify --version 2.6.3 --require-publication

Publication evidence is an optional, write-once sidecar. Adding it never
rewrites the frozen ZIP, its reports, or their checksums.
"""
from pathlib import Path, PurePosixPath
from urllib.parse import urlparse
import argparse
import datetime
import hashlib
import json
import os
import re
import shutil
import sys
import tempfile
import zipfile

ROOT = Path(__file__).resolve().parents[1]
DEFAULT_ARCHIVE_ROOT = ROOT / 'public' / 'release-archive'
SOURCE_FILE = 'deep-delvers-source.zip'
PART_BYTES = 24 * 1024 * 1024
READ_BYTES = 1024 * 1024
MAX_PARTS = 16
REPORT_FILES = (
    'source-parts.json', 'release.json', 'SHA256SUMS.txt', 'acceptance.json',
    'browser-acceptance.json', 'balance.json', 'risk-balance.json',
)
SHA256 = re.compile(r'[a-f0-9]{64}')
COMMIT = re.compile(r'[a-f0-9]{40}')
VERSION = re.compile(r'[0-9]+\.[0-9]+\.[0-9]+')


class ArchiveError(ValueError):
    pass


def require(condition, message):
    if not condition:
        raise ArchiveError(message)


def regular_file(path):
    require(path.is_file() and not path.is_symlink(), f'Expected a regular file: {path}')
    return path


def read_json(path):
    regular_file(path)
    require(path.stat().st_size <= 1024 * 1024, f'Metadata is unexpectedly large: {path}')
    value = json.loads(path.read_text(encoding='utf8'))
    require(isinstance(value, dict), f'Expected a JSON object: {path}')
    return value


def file_sha256(path, combined=None):
    digest = hashlib.sha256()
    with regular_file(path).open('rb') as source:
        while chunk := source.read(READ_BYTES):
            digest.update(chunk)
            if combined is not None:
                combined.update(chunk)
    return digest.hexdigest()


def version_directory(archive_root, version):
    require(isinstance(version, str) and VERSION.fullmatch(version), 'A stable x.y.z version is required')
    return Path(archive_root) / version


def validate_bundle(directory, version, expected_sha256, source_zip=None):
    """Validate every original report and part with bounded file reads."""
    require(directory.is_dir() and not directory.is_symlink(), 'Downloads directory is missing or is a symlink')
    require(isinstance(expected_sha256, str) and SHA256.fullmatch(expected_sha256), 'Invalid expected SHA-256')
    manifest = read_json(directory / 'source-parts.json')
    require(manifest.get('version') == version and manifest.get('file') == SOURCE_FILE, 'Source manifest version/file mismatch')
    require(manifest.get('sha256') == expected_sha256, 'Source manifest SHA-256 mismatch')
    require(type(manifest.get('bytes')) is int and manifest['bytes'] > 0, 'Invalid source size')
    parts = manifest.get('parts')
    require(isinstance(parts, list) and 1 <= len(parts) <= MAX_PARTS, 'Invalid source part count')
    combined = hashlib.sha256()
    total = 0
    checksums = {}
    for index, part in enumerate(parts, 1):
        name = f'deep-delvers-source.part-{index:02d}'
        require(isinstance(part, dict) and part.get('file') == name, 'Source part names must be sequential and local')
        require(type(part.get('bytes')) is int and 0 < part['bytes'] <= PART_BYTES, 'Source part exceeds the static asset limit')
        require(isinstance(part.get('sha256'), str) and SHA256.fullmatch(part['sha256']), 'Invalid source part checksum')
        path = regular_file(directory / name)
        require(path.stat().st_size == part['bytes'], f'Source part size mismatch: {name}')
        checksums[name] = file_sha256(path, combined)
        require(checksums[name] == part['sha256'], f'Source part checksum mismatch: {name}')
        total += part['bytes']
    require(total == manifest['bytes'], 'Source part total does not match the ZIP size')
    require(combined.hexdigest() == expected_sha256, 'Combined parts do not reproduce the released ZIP SHA-256')
    release = read_json(directory / 'release.json')
    for field in ('version', 'file', 'bytes', 'sha256'):
        require(release.get(field) == manifest[field], f'Release metadata mismatch: {field}')
    require(type(release.get('fileCount')) is int and release['fileCount'] > 0, 'Invalid source file count')
    require(release.get('staticParts') == len(parts), 'Release part count mismatch')
    require((directory / 'SHA256SUMS.txt').read_text(encoding='utf8') == f'{expected_sha256}  {SOURCE_FILE}\n', 'SHA256SUMS does not match the original ZIP')
    require(read_json(directory / 'acceptance.json').get('version') == version, 'Acceptance report version mismatch')
    require(read_json(directory / 'browser-acceptance.json').get('applicationVersion') == version, 'Browser report version mismatch')
    for name in REPORT_FILES:
        checksums[name] = file_sha256(directory / name)
    if source_zip is not None:
        require(regular_file(source_zip).stat().st_size == total, 'Complete ZIP size mismatch')
        require(file_sha256(source_zip) == expected_sha256, 'Complete ZIP checksum mismatch')
        with zipfile.ZipFile(source_zip) as archive:
            entries = archive.infolist()
            names = [entry.filename for entry in entries]
            require(len(set(names)) == len(names), 'ZIP contains duplicate entries')
            require(all(not name.startswith('/') and '..' not in PurePosixPath(name).parts for name in names), 'ZIP contains an unsafe source path')
            require(sum(not entry.is_dir() for entry in entries) == release['fileCount'], 'Complete ZIP file count mismatch')
            require(json.loads(archive.read('package.json'))['version'] == version, 'Complete ZIP application version mismatch')
            require(archive.testzip() is None, 'Complete ZIP CRC check failed')
    return {
        'version': version,
        'file': f'deep-delvers-v{version}-source.zip',
        'bytes': total,
        'sha256': expected_sha256,
        'fileCount': release['fileCount'],
        'checksums': dict(sorted(checksums.items())),
    }


def validate_publication(receipt, record):
    require(receipt.get('version') == record['version'], 'Publication version mismatch')
    require(receipt.get('sourceCommit') == record['sourceCommit'], 'Publication source commit mismatch')
    require(receipt.get('sourceArchiveSha256') == record['sourceArchive']['sha256'], 'Publication source archive mismatch')
    require(receipt.get('status') == 'succeeded', 'Publication must contain an actual successful platform receipt')
    project = receipt.get('projectId', '')
    require(isinstance(project, str) and re.fullmatch(r'appgprj_[a-f0-9]{32}', project), 'Invalid publication project ID')
    require(re.fullmatch(re.escape(project) + r'~appgver_[a-f0-9]{32}', receipt.get('versionId', '')), 'Publication version ID does not belong to the project')
    require(re.fullmatch(r'appgdep_[a-f0-9]{32}', receipt.get('deploymentId', '')), 'Invalid deployment ID')
    url = urlparse(receipt.get('url', ''))
    require(url.scheme == 'https' and (url.hostname or '').endswith('.chatgpt.site')
            and not url.username and not url.password and not url.query and not url.fragment, 'Invalid published Site URL')
    updated = datetime.datetime.fromisoformat(receipt.get('updatedAt', ''))
    require(updated.tzinfo is not None, 'Publication timestamp must include its time zone')
    smoke = receipt.get('browserSmokeTest')
    require(isinstance(smoke, dict) and smoke.get('status') in ('passed', 'partial', 'failed', 'blocked', 'not-run'),
            'Browser verification must have a separate, explicit status')


def verify_release(archive_root, version, require_publication=False):
    directory = version_directory(archive_root, version)
    record = read_json(directory / 'archive-record.json')
    require(record.get('formatVersion') == 1 and record.get('version') == version, 'Archive record version mismatch')
    require(isinstance(record.get('sourceCommit'), str) and COMMIT.fullmatch(record['sourceCommit']), 'Invalid frozen source commit')
    source = record.get('sourceArchive')
    require(isinstance(source, dict), 'Missing original source archive identity')
    checked = validate_bundle(directory, version, source.get('sha256'))
    require(source == {key: checked[key] for key in ('file', 'bytes', 'sha256', 'fileCount')}, 'Frozen archive identity changed')
    require(record.get('checksums') == checked['checksums'], 'Frozen report or part checksum changed')
    require(record.get('downloadPath') == f'/downloads/v{version}/{SOURCE_FILE}', 'Frozen download path changed')
    publication = directory / 'publication.json'
    if require_publication:
        require(publication.is_file(), 'Missing write-once publication evidence')
    if publication.exists():
        validate_publication(read_json(publication), record)
    allowed = set(checked['checksums']) | {'archive-record.json', 'publication.json'}
    require(all(path.name in allowed and path.is_file() and not path.is_symlink() for path in directory.iterdir()),
            'Unexpected file or directory in the frozen release')
    return {**source, 'version': version, 'sourceCommit': record['sourceCommit'], 'publicationRecorded': publication.is_file()}


def freeze_release(archive_root, version, source_zip, downloads, expected_sha256, source_commit):
    destination = version_directory(archive_root, version)
    require(not destination.exists(), f'Refusing to overwrite frozen release {version}; use verify instead')
    require(isinstance(source_commit, str) and COMMIT.fullmatch(source_commit), 'A full Git source commit is required')
    checked = validate_bundle(Path(downloads), version, expected_sha256, Path(source_zip))
    record = {
        'formatVersion': 1,
        'version': version,
        'sourceCommit': source_commit,
        'sourceArchive': {key: checked[key] for key in ('file', 'bytes', 'sha256', 'fileCount')},
        'downloadPath': f'/downloads/v{version}/{SOURCE_FILE}',
        'checksums': checked['checksums'],
    }
    destination.parent.mkdir(parents=True, exist_ok=True)
    with tempfile.TemporaryDirectory(prefix=f'.freeze-v{version}-', dir=destination.parent) as temporary:
        stage = Path(temporary) / version
        stage.mkdir()
        for name in checked['checksums']:
            shutil.copyfile(Path(downloads) / name, stage / name)
        (stage / 'archive-record.json').write_text(json.dumps(record, ensure_ascii=False, indent=2) + '\n', encoding='utf8')
        verify_release(stage.parent, version)
        # mkdir is exclusive: even another invocation cannot replace an archive
        # that appeared while the original files were being verified/copied.
        try:
            destination.mkdir()
        except FileExistsError as error:
            raise ArchiveError(f'Refusing to overwrite frozen release {version}') from error
        try:
            for path in stage.iterdir():
                path.rename(destination / path.name)
        except BaseException:
            shutil.rmtree(destination)
            raise
    return verify_release(destination.parent, version)


def record_publication(archive_root, version, receipt_path):
    verify_release(archive_root, version)
    directory = version_directory(archive_root, version)
    destination = directory / 'publication.json'
    require(not destination.exists(), f'Refusing to overwrite publication evidence for {version}')
    receipt = read_json(Path(receipt_path))
    validate_publication(receipt, read_json(directory / 'archive-record.json'))
    # Exclusive creation is intentional; retrying is a verify operation.
    with destination.open('xb') as output:
        output.write(Path(receipt_path).read_bytes())
        output.flush()
        os.fsync(output.fileno())
    return verify_release(archive_root, version, require_publication=True)


def main():
    parser = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    subcommands = parser.add_subparsers(dest='command', required=True)
    for name in ('freeze', 'verify', 'publication'):
        command = subcommands.add_parser(name)
        command.add_argument('--version', required=True)
        command.add_argument('--archive-root', type=Path, default=DEFAULT_ARCHIVE_ROOT)
        if name == 'freeze':
            command.add_argument('--source-zip', type=Path, required=True)
            command.add_argument('--downloads', type=Path, required=True)
            command.add_argument('--sha256', required=True)
            command.add_argument('--source-commit', required=True)
        elif name == 'verify':
            command.add_argument('--require-publication', action='store_true')
        else:
            command.add_argument('--receipt', type=Path, required=True)
    args = parser.parse_args()
    try:
        if args.command == 'freeze':
            result = freeze_release(args.archive_root, args.version, args.source_zip, args.downloads, args.sha256, args.source_commit)
        elif args.command == 'publication':
            result = record_publication(args.archive_root, args.version, args.receipt)
        else:
            result = verify_release(args.archive_root, args.version, args.require_publication)
        print(json.dumps(result, ensure_ascii=False))
    except (ArchiveError, OSError, ValueError, KeyError, TypeError, zipfile.BadZipFile) as error:
        print(f'Release archive error: {error}', file=sys.stderr)
        return 1
    return 0


if __name__ == '__main__':
    sys.exit(main())
