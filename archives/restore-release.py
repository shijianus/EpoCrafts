"""Reassemble a Deep Delvers ZIP from verified GitHub Release parts."""

import argparse
import hashlib
import json
from pathlib import Path
from tempfile import NamedTemporaryFile


def restore(manifest_file: Path) -> None:
    manifest = json.loads(manifest_file.read_text(encoding='utf-8'))
    output = manifest_file.parent / manifest['file']
    if output.name != manifest['file'] or not output.name.endswith('.zip'):
        raise ValueError('Invalid archive filename')

    archive_hash = hashlib.sha256()
    archive_size = 0
    temp_path = None
    try:
        with NamedTemporaryFile(dir=output.parent, suffix='.tmp', delete=False) as archive:
            temp_path = Path(archive.name)
            for number, part in enumerate(manifest['parts'], start=1):
                name = f'{output.name}.part-{number:02d}'
                if part['file'] != name:
                    raise ValueError(f'Unexpected part name {part["file"]}')
                data = (output.parent / name).read_bytes()
                if len(data) != part['bytes'] or hashlib.sha256(data).hexdigest() != part['sha256']:
                    raise ValueError(f'Checksum or size mismatch for {name}')
                archive.write(data)
                archive_hash.update(data)
                archive_size += len(data)
        if archive_size != manifest['bytes'] or archive_hash.hexdigest() != manifest['sha256']:
            raise ValueError('Reassembled archive checksum or size mismatch')
        temp_path.replace(output)
    finally:
        if temp_path is not None:
            temp_path.unlink(missing_ok=True)
    print(f'{output.name} ({archive_size} bytes, SHA-256 {archive_hash.hexdigest()})')


if __name__ == '__main__':
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument('manifest', type=Path)
    restore(parser.parse_args().manifest.resolve())
