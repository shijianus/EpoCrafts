"""Package the current civilization release without relabelling historical evidence."""
from pathlib import Path
import datetime,hashlib,json,zipfile,xml.etree.ElementTree as ET

ROOT=Path(__file__).resolve().parents[1]
OUT=ROOT/'public/downloads'
RUNTIME=ROOT/'.sites-runtime/releases'
VERSION=json.loads((ROOT/'package.json').read_text(encoding='utf8'))['version']
assert VERSION=='3.0.1'
OUT.mkdir(parents=True,exist_ok=True);RUNTIME.mkdir(parents=True,exist_ok=True)
snapshot=json.loads((ROOT/'tests/input-checksums.json').read_text(encoding='utf8'))
def sha(p):
    with p.open('rb') as f:return hashlib.file_digest(f,'sha256').hexdigest()
for name,digest in snapshot['inputs'].items():
    assert (ROOT/name).is_file() and sha(ROOT/name)==digest,f'Changed tested input: {name}; rerun npm run test:report'
browser=json.loads((ROOT/'tests/browser-v301-report.json').read_text(encoding='utf8'))
assert browser['applicationVersion']==VERSION and browser['checks'] and all(c['passed'] for c in browser['checks'])
assert not browser['pageErrors']
for name,digest in browser['testedSourceHashes'].items():assert sha(ROOT/name)==digest,f'Changed browser-tested source: {name}'
validation=json.loads((ROOT/'tests/validation-v301.json').read_text(encoding='utf8'))
assert validation['version']==VERSION and validation['typecheck']['passed'] and validation['build']['passed']
for name,digest in validation['sourceHashes'].items():assert sha(ROOT/name)==digest,f'Changed validated source: {name}'
tree=ET.parse(ROOT/'tests/results.xml').getroot();cases=list(tree.iter('testcase'))
assert cases and not list(tree.iter('failure')) and not list(tree.iter('error')) and not list(tree.iter('skipped'))
acceptance={'version':VERSION,'checkedAt':snapshot['generatedAt'],'total':len(cases),'passed':len(cases),'failed':0,'skipped':0,'browserReport':'tests/browser-v301-report.json','validationReport':'tests/validation-v301.json','scope':'Current automated regression, camp two-session transactions, controlled clock farming and logistics, 1000 seeded Nether emergency routes, local production desktop/mobile camp UI. Does not establish long-term load, full new economic distributions or a natural complete dragon run.','lint':validation['lint']}
(OUT/'acceptance.json').write_text(json.dumps(acceptance,ensure_ascii=False,indent=2)+'\n',encoding='utf8')
for source,dest in [('tests/browser-v301-report.json','browser-acceptance.json'),('tests/validation-v301.json','validation-v301.json')]:
    (OUT/dest).write_bytes((ROOT/source).read_bytes())
economic={'version':VERSION,'status':'not-recalibrated','policyVersion':'2.7.1','scope':'Mining cash caps remain unchanged. New contribution qualification, finite shared bootstrap and material trade are verified by regression, not a new independent economic distribution study. Historical reports retain their original version.','validation':'/downloads/validation-v301.json'}
(OUT/'balance.json').write_text(json.dumps(economic,ensure_ascii=False,indent=2)+'\n',encoding='utf8')
(OUT/'shared-expedition-v271.json').write_text(json.dumps({'version':VERSION,'status':'not-rerun','scope':'Current shared-stock race and idempotent retries are covered by tests/civilization-api-v301.test.mjs. Historical sequential economy replay is not current new-camp evidence.'},ensure_ascii=False,indent=2)+'\n',encoding='utf8')
names=set(snapshot['inputs'])|{'tests/results.xml','tests/input-checksums.json'}
archive=RUNTIME/'deep-delvers-source.zip'
with zipfile.ZipFile(archive,'w',zipfile.ZIP_DEFLATED,compresslevel=3) as z:
    for name in sorted(names):
        assert not name.startswith(('public/downloads/','.git/','.sites-runtime/','node_modules/'))
        assert (ROOT/name).is_file()
        z.write(ROOT/name,name)
with zipfile.ZipFile(archive) as z:
    assert z.testzip() is None
    assert json.loads(z.read('package.json'))['version']==VERSION
    for required in ['game/civilization.mjs','components/game/CivilizationPanel.tsx','tests/civilization-api-v301.test.mjs','docs/V3.0.1.md']:
        assert required in z.namelist()
digest=sha(archive);parts=[];partsize=24*1024*1024
for previous in OUT.glob('deep-delvers-source.part-*'):previous.unlink()
with archive.open('rb') as f:
    while chunk:=f.read(partsize):
        name=f'deep-delvers-source.part-{len(parts)+1:02d}'
        (OUT/name).write_bytes(chunk);parts.append({'file':name,'bytes':len(chunk),'sha256':hashlib.sha256(chunk).hexdigest()})
rebuilt=hashlib.sha256()
for part in parts:
    with (OUT/part['file']).open('rb') as f:
        while chunk:=f.read(1024*1024):rebuilt.update(chunk)
assert rebuilt.hexdigest()==digest
meta={'version':VERSION,'file':'deep-delvers-source.zip','bytes':archive.stat().st_size,'sha256':digest,'fileCount':len(names),'delivery':'streamed complete ZIP','staticParts':len(parts)}
(OUT/'release.json').write_text(json.dumps(meta,indent=2)+'\n',encoding='utf8')
(OUT/'source-parts.json').write_text(json.dumps({**meta,'parts':parts},indent=2)+'\n',encoding='utf8')
(OUT/'SHA256SUMS.txt').write_text(f'{digest}  deep-delvers-source.zip\n',encoding='utf8')
print(json.dumps({'archive':str(archive),**meta}))
