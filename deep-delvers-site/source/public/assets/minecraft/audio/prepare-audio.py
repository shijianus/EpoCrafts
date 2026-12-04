"""Restore and verify all bundled unmodified official sound samples.

The manifest pins the Java asset index and every selected content-addressed file.
No installed Minecraft client, external runtime sound host, or sound synthesis is
required. Run this after extracting the source ZIP if an OGG was removed.
"""
from pathlib import Path
from concurrent.futures import ThreadPoolExecutor
import hashlib,json,urllib.request

ROOT=Path(__file__).resolve().parent
def verify(row):
 target=ROOT/(row['id']+'.ogg')
 data=target.read_bytes() if target.exists() else urllib.request.urlopen(row['sourceUrl'],timeout=35).read()
 if len(data)!=row['size'] or hashlib.sha1(data).hexdigest()!=row['sha1'] or hashlib.sha256(data).hexdigest()!=row['sha256']:
  raise RuntimeError('Official sound hash mismatch: '+row['id'])
 if not target.exists():target.write_bytes(data)
 return row['id']
if __name__=='__main__':
 manifest=json.loads((ROOT/'manifest.json').read_text())
 with ThreadPoolExecutor(max_workers=5) as pool:results=list(pool.map(verify,manifest['assets']))
 print(json.dumps({'verified':len(results),'edition':manifest['edition'],'version':manifest['gameVersion']}))
