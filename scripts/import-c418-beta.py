#!/usr/bin/env python3
"""Restore the exact user-provided 30-track album and verify every full stream.

Usage: python scripts/import-c418-beta.py '/path/to/Minecraft - Volume Beta.zip'
Requires ffprobe and ffmpeg. Does not download, transcode or grant music rights.
"""
import argparse
from concurrent.futures import ThreadPoolExecutor
import hashlib
import json
from pathlib import Path, PurePosixPath
import shutil
import stat
import subprocess
import zipfile

ROOT = Path(__file__).resolve().parents[1]
parser = argparse.ArgumentParser(description=__doc__)
parser.add_argument('album_zip', type=Path)
parser.add_argument('--output-dir', type=Path, default=ROOT / 'public/assets/soundtrack/c418-beta')
args = parser.parse_args()
manifest = json.loads((ROOT / 'public/assets/soundtrack/c418-beta/manifest.json').read_text(encoding='utf-8'))
if not shutil.which('ffprobe') or not shutil.which('ffmpeg'):
    parser.error('ffprobe and ffmpeg must be installed to verify the complete recordings')

def sha256(data):
    return hashlib.sha256(data).hexdigest()

def require(condition, message):
    if not condition:
        raise ValueError(message)

require(args.album_zip.stat().st_size == manifest['source']['bytes'], 'Album ZIP size does not match the recorded source')
require(sha256(args.album_zip.read_bytes()) == manifest['source']['sha256'], 'Album ZIP checksum does not match the recorded source')
args.output_dir.mkdir(parents=True, exist_ok=True)
with zipfile.ZipFile(args.album_zip) as archive:
    entries = archive.infolist()
    require(len(entries) == 30, 'Expected exactly 30 archive members')
    require(sum(entry.file_size for entry in entries) == manifest['totalBytes'], 'Unexpected expanded byte count')
    for entry in entries:
        path = PurePosixPath(entry.filename)
        require(not entry.is_dir() and not path.is_absolute() and len(path.parts) == 1, 'Archive paths must be flat filenames')
        require('..' not in path.parts and '\\' not in entry.filename and '\x00' not in entry.filename, 'Unsafe archive path')
        require(not stat.S_ISLNK(entry.external_attr >> 16) and not entry.flag_bits & 1, 'Symlinks and encrypted members are not supported')
    require(archive.testzip() is None, 'Archive CRC check failed')
    require(set(archive.namelist()) == {track['originalFilename'] for track in manifest['tracks']}, 'Archive members differ from source manifest')
    for track in manifest['tracks']:
        name = track['file']
        require(PurePosixPath(name).name == name and name.endswith('.mp3'), 'Unsafe target filename')
        data = archive.read(track['originalFilename'])
        require(len(data) == track['bytes'] and sha256(data) == track['sha256'], 'Audio bytes do not match: ' + name)
        target = args.output_dir / name
        if target.exists():
            require(sha256(target.read_bytes()) == track['sha256'], 'Refusing to overwrite a different existing file: ' + name)
        else:
            target.write_bytes(data)

def validate(track):
    file = args.output_dir / track['file']
    probe = subprocess.run(['ffprobe', '-v', 'error', '-show_format', '-show_streams', '-of', 'json', str(file)], check=True, capture_output=True, text=True)
    metadata = json.loads(probe.stdout)
    audio = [stream for stream in metadata['streams'] if stream['codec_type'] == 'audio']
    require(len(audio) == 1 and audio[0]['codec_name'] == 'mp3', 'Expected a single MP3 audio stream: ' + file.name)
    require(int(audio[0]['sample_rate']) == track['sampleRate'] and audio[0]['channels'] == track['channels'], 'Unexpected audio format: ' + file.name)
    require(abs(float(metadata['format']['duration']) - track['durationSeconds']) < .2, 'Duration differs: ' + file.name)
    decode = subprocess.run(['ffmpeg', '-nostdin', '-v', 'error', '-xerror', '-i', str(file), '-map', '0:a:0', '-progress', 'pipe:1', '-nostats', '-f', 'null', '-'], capture_output=True, text=True, timeout=180)
    require(decode.returncode == 0, 'Full audio decode failed: ' + file.name + '\n' + decode.stderr[-2000:])
    progress = dict(line.split('=', 1) for line in decode.stdout.splitlines() if '=' in line)
    decoded_seconds = int(progress.get('out_time_us', '0')) / 1_000_000
    require(progress.get('progress') == 'end' and abs(decoded_seconds - track['durationSeconds']) < 2, 'Incomplete decoded stream: ' + file.name)
    return {'file': file.name, 'sha256': track['sha256'], 'decodedSeconds': decoded_seconds, 'fullDecode': 'passed'}

with ThreadPoolExecutor(max_workers=4) as pool:
    results = list(pool.map(validate, manifest['tracks']))
print(json.dumps({'tracks': results, 'totalBytes': manifest['totalBytes'], 'unchangedOriginalBytes': True, 'zipCrc': 'passed', 'fullDecode': '30/30 passed'}, ensure_ascii=False, indent=2))
