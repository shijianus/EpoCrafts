"""Restore the upstream release ZIP from its checked Git LFS parts."""

import argparse
import hashlib
import json
from pathlib import Path
from tempfile import NamedTemporaryFile


ROOT = Path(__file__).resolve().parents[1]
PARTS_DIR = ROOT / 'original-release'


def restore(output: Path) -> None:
    manifest = json.loads((PARTS_DIR / 'manifest.json').read_text(encoding='utf-8'))
    digest = hashlib.sha256()
    size = 0
    temp_path = None
    try:
        with NamedTemporaryFile(dir=output.parent, suffix='.part', delete=False) as archive:
            temp_path = Path(archive.name)
            for number, part in enumerate(manifest['parts'], start=1):
                name = f'deep-delvers-source.part-{number:02d}'
                if part['file'] != name:
                    raise ValueError(f'Unexpected part name: {part["file"]}')
                data = (PARTS_DIR / name).read_bytes()
                if len(data) != part['bytes'] or hashlib.sha256(data).hexdigest() != part['sha256']:
                    raise ValueError(f'Invalid part: {name}. Run git lfs pull and try again.')
                archive.write(data)
                digest.update(data)
                size += len(data)
        if size != manifest['bytes'] or digest.hexdigest() != manifest['sha256']:
            raise ValueError('The reconstructed ZIP does not match the upstream checksum.')
        temp_path.replace(output)
    finally:
        if temp_path is not None:
            temp_path.unlink(missing_ok=True)
    print(f'{output} ({size} bytes, SHA-256 {digest.hexdigest()})')


if __name__ == '__main__':
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument('--output', type=Path, default=ROOT / 'deep-delvers-source.zip')
    restore(parser.parse_args().output.resolve())
