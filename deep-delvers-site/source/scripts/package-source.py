"""Build the public, reproducible source ZIP. Explicit inclusion prevents
session data, source credentials, local databases and build caches escaping.
Run after acceptance tests, before the production build.
"""
from pathlib import Path
import hashlib, json, zipfile, datetime
import xml.etree.ElementTree as ET

ROOT = Path(__file__).resolve().parents[1]
OUT = ROOT / 'public' / 'downloads'
OUT.mkdir(parents=True, exist_ok=True)
ZIP = OUT / 'deep-delvers-source.zip'
VERSION = json.loads((ROOT/'package.json').read_text())['version']
results = ROOT/'tests/results.xml'
snapshot = ROOT/'tests/input-checksums.json'
assert snapshot.exists(), 'Run npm run test:report before packaging'
tested_inputs=json.loads(snapshot.read_text())['inputs']
for name, expected in tested_inputs.items():
    source = ROOT/name
    assert source.is_file() and hashlib.sha256(source.read_bytes()).hexdigest()==expected, f'Tested input changed: {name}; run npm run test:report again'
if results.exists():
    tree = ET.parse(results).getroot()
    cases = list(tree.iter('testcase'))
    failed = list(tree.iter('failure')) + list(tree.iter('error'))
    skipped = list(tree.iter('skipped'))
    assert cases and not failed and not skipped, 'Only a fully passing tested source can be packaged'
    counts = {name:sum(Path(c.attrib.get('file','')).name==f'{name}.test.mjs' for c in cases) for name in sorted(p.name.removesuffix('.test.mjs') for p in (ROOT/'tests').glob('*.test.mjs'))}
    report = {'version':VERSION,'checkedAt':datetime.datetime.fromtimestamp(results.stat().st_mtime,datetime.timezone.utc).isoformat(),'scope':'自动化规则、坐标点火与手工门框、九格快捷栏与背包排序、物品放置回收、状态驱动铁桶、种子弯轨与环线、真实货物运输、三路音量与音景生命周期、平滑奖励与爆炸最低扣减、完整特殊结构、永久场景与晶簇再生、方向吸附、下界末影之眼与末地门、矿物镐级限制、分层工具耐久、附魔地点、公开奖励值结算、矿物后置TNT、全区域公开视图、批量合成、SQLite事务、HTTP幂等与争用、旧存档迁移、素材与音效验证；不代表长时并发压力测试或全部视觉效果的人工验收','total':len(cases),'passed':len(cases),'failed':0,'skipped':0,**counts,'clockTests':'使用可注入服务端时钟检验24h和末影龙时间阶段，非真实等待24h','cases':[c.attrib.get('name') for c in cases]}
    for path in [OUT/'acceptance.json', ROOT/'tests/release-checks.json']:
        path.write_text(json.dumps(report,ensure_ascii=False,indent=2)+'\n',encoding='utf8')
else:
    raise AssertionError('Missing tests/results.xml; run npm run test:report')
balance_report=ROOT/'tests/balance-report.json'
if balance_report.exists():
    (OUT/'balance.json').write_bytes(balance_report.read_bytes())
ROOT_FILES = ['README.md','LICENSE','GAME_CONTRACT.md','package.json','package-lock.json','tsconfig.json','next.config.ts','vite.config.ts','drizzle.config.ts','cloudflare-env.d.ts','raw.d.ts','postcss.config.mjs','components.json','eslint.config.mjs','.gitignore','.npmrc','.openai/hosting.json']
SOURCE_DIRS = ['app','components','game','db','drizzle','tests','scripts','lib','hooks','vendor','worker','public/assets']
files = set()
for name in ROOT_FILES:
    p = ROOT / name
    if p.is_file(): files.add(p)
for name in SOURCE_DIRS:
    for p in (ROOT/name).rglob('*'):
        if p.is_file() and not p.is_symlink() and not any(part in ['__pycache__','node_modules','.git','.sites-runtime','.wrangler'] for part in p.parts) and p.suffix not in ['.pyc','.pem'] and not p.name.startswith('.env'):
            files.add(p)
for p in (ROOT/'public').glob('*.svg'): files.add(p)
generated={'tests/results.xml','tests/release-checks.json','tests/input-checksums.json'}
for p in files:
    name=str(p.relative_to(ROOT))
    assert name in generated or name in tested_inputs, f'Untested new source file: {name}; run npm run test:report again'
with zipfile.ZipFile(ZIP, 'w', zipfile.ZIP_DEFLATED, compresslevel=9) as z:
    for p in sorted(files):
        data = p.read_bytes()
        info = zipfile.ZipInfo(str(p.relative_to(ROOT)), date_time=(2026,11,23,0,0,0))
        info.compress_type = zipfile.ZIP_DEFLATED
        info.external_attr = (0o755 if p.suffix in ['.sh'] else 0o644) << 16
        z.writestr(info,data)
with zipfile.ZipFile(ZIP) as z:
    assert z.testzip() is None
    names=set(z.namelist())
    for required in ['game/engine.mjs','game/http.mjs','game/storage.mjs','game/config.mjs','game/RULES.md','README.md','tests/engine.test.mjs','tests/storage.test.mjs','tests/api.test.mjs','tests/region-materials.test.mjs','tests/assets.test.mjs','app/page.tsx','app/guide/page.tsx','components/game/PracticeMine.tsx','components/game/MinecraftVisuals.tsx','components/game/MiningTileVisual.tsx','components/game/CreeperFuse.tsx','components/game/BatchCrafting.tsx','components/game/WardenLock.tsx','components/game/WorldViewport.tsx','components/game/MaterialsHome.tsx','app/expedition.css','app/home.css','app/mining-fx.css','tests/interaction-v23.test.mjs','tests/interaction-v22.test.mjs','tests/risk-v22.test.mjs','public/assets/minecraft/manifest.json','public/assets/minecraft/SOURCES.md','db/schema.ts']:
        assert required in names, f'Missing source: {required}'
    for required in ['game/economy.mjs','game/structures.mjs','tests/economy-v24.test.mjs','tests/input-checksums.json','scripts/setup-local.mjs','scripts/local-database.mjs','scripts/run-tests.mjs','scripts/calibrate-economy.mjs']:
        assert required in names, f'Missing v2.4 source: {required}'
digest = hashlib.sha256(ZIP.read_bytes()).hexdigest()
(OUT/'SHA256SUMS.txt').write_text(f'{digest}  deep-delvers-source.zip\n',encoding='utf8')
(OUT/'release.json').write_text(json.dumps({'version':VERSION,'file':'deep-delvers-source.zip','bytes':ZIP.stat().st_size,'sha256':digest,'fileCount':len(files)},ensure_ascii=False,indent=2)+'\n',encoding='utf8')
print(json.dumps({'archive':str(ZIP),'bytes':ZIP.stat().st_size,'files':len(files),'sha256':digest}))
