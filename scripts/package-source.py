"""Build the public, reproducible source ZIP. Explicit inclusion prevents
session data, source credentials, local databases and build caches escaping.
Run after acceptance tests, before the production build.
"""
from pathlib import Path
import hashlib, json, zipfile, datetime, re, subprocess, sys
import xml.etree.ElementTree as ET

ROOT = Path(__file__).resolve().parents[1]
OUT = ROOT / 'public' / 'downloads'
OUT.mkdir(parents=True, exist_ok=True)
RELEASES = ROOT / '.sites-runtime' / 'releases'
RELEASES.mkdir(parents=True, exist_ok=True)
ZIP = RELEASES / 'deep-delvers-source.zip'
PART_BYTES = 24 * 1024 * 1024
VERSION = json.loads((ROOT/'package.json').read_text())['version']
if VERSION == '3.0.1':
    import runpy
    runpy.run_path(str(ROOT/'scripts/package-v301.py'),run_name='__main__')
    sys.exit(0)
assert re.fullmatch(r'[0-9]+\.[0-9]+\.[0-9]+', VERSION), 'A stable application version is required for a release archive'
BROWSER_REPORT_RELATIVE = f"tests/browser-v{VERSION.replace('.', '')}-report.json"
BALANCE_REPORT_RELATIVE = 'tests/balance-v271-report.json'
SHARED_REPORT_RELATIVE = 'tests/shared-expedition-v271-report.json'
MUSIC_MANIFEST_RELATIVE = 'public/assets/soundtrack/c418-beta/manifest.json'
# Historical evidence is a fixed input, not a copy of today's generated ZIP.
# Fail before packaging if the original release or its write-once provenance
# has changed. The verifier hashes parts incrementally rather than assembling
# a second 55 MiB archive in memory.
HISTORY_PREFIX = 'public/release-archive/2.6.3'
history_check = subprocess.run(
    [sys.executable, str(ROOT/'scripts/archive-release.py'), 'verify', '--version', '2.6.3', '--require-publication'],
    capture_output=True, text=True,
)
assert history_check.returncode == 0, history_check.stderr or 'Frozen v2.6.3 verification failed'
history = json.loads(history_check.stdout)
assert history['sha256'] == 'a38ee6908693d95277e9bea67477f176a4129a1f6e3e00582662224f5fdf10be', 'The released v2.6.3 ZIP identity must never change'
assert history['bytes'] == 55170258 and history['fileCount'] == 579, 'The released v2.6.3 ZIP must remain complete'
browser_report = ROOT/BROWSER_REPORT_RELATIVE
results = ROOT/'tests/results.xml'
snapshot = ROOT/'tests/input-checksums.json'
assert snapshot.exists(), 'Run npm run test:report before packaging'
test_snapshot=json.loads(snapshot.read_text())
tested_inputs=test_snapshot['inputs']
# File mtimes change when a release ZIP is extracted. Preserve the actual
# passing test run's timestamp from its checked input snapshot instead.
checked_at=test_snapshot.get('generatedAt')
assert isinstance(checked_at,str) and re.fullmatch(r'\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}(?:\.\d+)?(?:Z|[+-]\d{2}:\d{2})',checked_at), 'The tested input snapshot must record an ISO timestamp'
assert datetime.datetime.fromisoformat(checked_at.replace('Z','+00:00')).utcoffset() is not None, 'The tested input snapshot timestamp must include its timezone'
for name, expected in tested_inputs.items():
    source = ROOT/name
    assert source.is_file() and hashlib.sha256(source.read_bytes()).hexdigest()==expected, f'Tested input changed: {name}; run npm run test:report again'
# Select current evidence by the application version; never fall back to an
# earlier passing browser report. Historical reports remain inside the source
# archive but cannot become the public browser-acceptance.json for this build.
assert browser_report.is_file(), f'Missing current browser verification report: {BROWSER_REPORT_RELATIVE}'
browser_evidence = json.loads(browser_report.read_text(encoding='utf8'))
assert browser_evidence.get('applicationVersion')==VERSION, f'Browser report version does not match v{VERSION}: {BROWSER_REPORT_RELATIVE}'
if VERSION in {'2.7.5','2.7.6','2.7.7'}:
    required_checks = {'inventory','mine','torch','chest','armor','web','cargo','rail_tnt','trade','last','craft','recycle','fluid','portal','blast','regions','warden','endgame','structures','atlas','mobile','natural','navigation','freedom','armor_experience','camera_freedom','guide_catalog','rail_fire','rail_fire_live'}
    if VERSION in {'2.7.6','2.7.7'}:
        required_checks.update({'guided_focus','guide_recovery','centered_layout'})
    if VERSION == '2.7.7':
        required_checks.update({'field_hud','field_scenery'})
    passing = {check['name'] for check in browser_evidence.get('checks', []) if check.get('passed') is True}
    assert required_checks <= passing and all(check.get('passed') is True for check in browser_evidence['checks']), f'All v{VERSION} practice and browser journeys must pass before packaging'
    assert not browser_evidence.get('pageErrors'), f'Browser runtime errors block v{VERSION} packaging'
    for name, expected in browser_evidence['testedSourceHashes'].items():
        assert hashlib.sha256((ROOT/name).read_bytes()).hexdigest() == expected, f'Browser-tested source changed: {name}'
    journey = json.loads((ROOT/f"tests/full-journey-v{VERSION.replace('.','')}-report.json").read_text(encoding='utf8'))
    assert journey['applicationVersion'] == VERSION and journey['fixture'] is False and journey['terminal']['worldStatus'] == 'ended' and journey['terminal']['dragonDefeated'], 'Fresh-world natural victory evidence is required'
    for name, expected in journey['sourceHashes'].items():
        assert hashlib.sha256((ROOT/name).read_bytes()).hexdigest() == expected, f'Natural victory source changed: {name}'
assert BROWSER_REPORT_RELATIVE in tested_inputs, f'Current browser report was not included in the tested input snapshot: {BROWSER_REPORT_RELATIVE}; run npm run test:report again'

def checked_policy_report(relative, expected_mode):
    """Only publish current, independent evidence for the code being packed."""
    source = ROOT/relative
    assert source.is_file(), f'Missing current economic report: {relative}; regenerate the V2.7.1 report before packaging'
    assert relative in tested_inputs, f'Economic report was not included in the tested input snapshot: {relative}'
    evidence = json.loads(source.read_text(encoding='utf8'))
    assert evidence.get('version') == VERSION and evidence.get('policyVersion') == '2.7.1', f'Economic report version mismatch: {relative}'
    assert evidence.get('mode') == expected_mode, f'Training or historical results cannot replace independent validation: {relative}'
    assert evidence.get('accountingIdentityChecked') is True, f'Missing actual-accounting verification: {relative}'
    assert evidence.get('sourceUnchangedAtFinish') is True, f'Rules changed while economic validation was running: {relative}'
    source_hashes = evidence.get('sourceHashes', {})
    expected_sources = {'game/engine.mjs', 'game/economy.mjs', 'game/config.mjs', 'game/progression.mjs', 'game/pearl-expansion.mjs', 'game/armor.mjs', 'game/rail-host.mjs', 'game/rail-network.mjs', 'scripts/lib/v271-simulation.mjs'}
    assert expected_sources.issubset(source_hashes), f'Missing economic source fingerprints: {relative}'
    for name in expected_sources:
        assert hashlib.sha256((ROOT/name).read_bytes()).hexdigest() == source_hashes[name], f'Economic rules changed after validation: {name}; regenerate {relative}'
    return source

balance_report = checked_policy_report(BALANCE_REPORT_RELATIVE, 'independent-validation-seeds')
shared_report = checked_policy_report(SHARED_REPORT_RELATIVE, 'independent-shared-world-replay')
music_manifest = json.loads((ROOT/MUSIC_MANIFEST_RELATIVE).read_text(encoding='utf8'))
music_tracks = music_manifest['tracks']
assert music_manifest['trackCount'] == len(music_tracks) == 30, 'The full uploaded C418 Volume Beta collection must contain all 30 recordings'
assert len({track['file'] for track in music_tracks}) == 30, 'Duplicate C418 audio filenames are not allowed'
for track in music_tracks:
    assert re.fullmatch(r'c418-beta-[a-z0-9-]+\.mp3', track['file']), 'An invalid C418 asset path was found'
    audio = ROOT/Path(MUSIC_MANIFEST_RELATIVE).parent/track['file']
    assert audio.is_file() and audio.stat().st_size == track['bytes'], f'Missing or truncated C418 recording: {track["file"]}'
    assert hashlib.sha256(audio.read_bytes()).hexdigest() == track['sha256'], f'Original C418 recording bytes changed: {track["file"]}'
assert sum(track['bytes'] for track in music_tracks) == music_manifest['totalBytes'], 'C418 collection byte count does not match its manifest'
if results.exists():
    tree = ET.parse(results).getroot()
    cases = list(tree.iter('testcase'))
    failed = list(tree.iter('failure')) + list(tree.iter('error'))
    skipped = list(tree.iter('skipped'))
    assert cases and not failed and not skipped, 'Only a fully passing tested source can be packaged'
    counts = {name:sum(Path(c.attrib.get('file','')).name==f'{name}.test.mjs' for c in cases) for name in sorted(p.name.removesuffix('.test.mjs') for p in (ROOT/'tests').glob('*.test.mjs'))}
    report = {'version':VERSION,'checkedAt':checked_at,'scope':f'v{VERSION} 自动化回归（实际项目与结果以cases为准）：实操题、自由远征和素材图鉴、回收补给、安全宝箱、防具修补、匿名交易、开门屠龙与全局收尾；矿井断轨、全线锁定、场外发车、内置红石常亮加速、矿车随机奖励、一次检测、TNT断轨与共享领奖；schema 11存档兼容、沼泽解毒、逐格开采与同级补镐、新矿局2.7.1政策与未标记历史矿局原政策保留；分层材料来源台账、原子回收与补给、渐进配方、岩浆与黑曜石门槛、一次取水、下界施工与末地进度、5×6建议范围及软扩张、末地外岛与屠龙后锁图、单格收益与合并加成上限、固定结算。30首用户提供的C418原始录音与保留曲目共51首，检查原文件校验、完整媒体帧、区域固定选曲、普通陷阱与TNT不切歌、实际战斗例外、交叉淡化和媒体生命周期。继续回归十格等宽快捷栏、9列背包、区域外景、共享珍珠与镜头、生产导航、请求重试、真实SQLite事务、HTTP幂等及争用。经济分布见{BALANCE_REPORT_RELATIVE}和{SHARED_REPORT_RELATIVE}，分别区分既有路线招募、完整单人路线和共享世界个人账，保留入层失败；不能把设计目标当成实测均值。逐项浏览器操作另见{BROWSER_REPORT_RELATIVE}（公开/downloads/browser-acceptance.json），本次浏览器记录覆盖本地QA房间与练习区域；历史浏览器记录不作本版证据。媒体生命周期含可控测试桩；HTTP争用和顺序团体回放不代表并发负载、所有设备、主观听完全曲或长期生产压力测试','browserReport':BROWSER_REPORT_RELATIVE,'balanceReport':BALANCE_REPORT_RELATIVE,'sharedExpeditionReport':SHARED_REPORT_RELATIVE,'total':len(cases),'passed':len(cases),'failed':0,'skipped':0,**counts,'clockTests':'使用可注入服务端时钟检验24h和末影龙时间阶段，非真实等待24h','cases':[c.attrib.get('name') for c in cases]}
    for path in [OUT/'acceptance.json', ROOT/'tests/release-checks.json']:
        path.write_text(json.dumps(report,ensure_ascii=False,indent=2)+'\n',encoding='utf8')
else:
    raise AssertionError('Missing tests/results.xml; run npm run test:report')
(OUT/'balance.json').write_bytes(balance_report.read_bytes())
(OUT/'balance-v271.json').write_bytes(balance_report.read_bytes())
(OUT/'shared-expedition-v271.json').write_bytes(shared_report.read_bytes())
for relative, destination in [
    ('tests/balance-v271-final-summary.json', 'balance-v271-summary.json'),
    ('docs/balance-v271-results.md', 'balance-v271-results.md'),
    ('tests/risk-calibration-v271.json', 'risk-calibration-v271.json'),
]:
    evidence=ROOT/relative
    assert evidence.is_file() and relative in tested_inputs, f'Missing tested public evidence: {relative}; run npm run test:report again'
    (OUT/destination).write_bytes(evidence.read_bytes())
# This compatibility artifact is historical only; it never supplies balance.json.
risk_report=ROOT/'tests/risk-balance-report.json'
if risk_report.exists():
    (OUT/'risk-balance.json').write_bytes(risk_report.read_bytes())
(OUT/'browser-acceptance.json').write_bytes(browser_report.read_bytes())
ROOT_FILES = ['README.md','LICENSE','GAME_CONTRACT.md','package.json','package-lock.json','tsconfig.json','next.config.ts','vite.config.ts','drizzle.config.ts','cloudflare-env.d.ts','raw.d.ts','postcss.config.mjs','components.json','eslint.config.mjs','.gitignore','.npmrc','.openai/hosting.json']
SOURCE_DIRS = ['app','components','game','db','drizzle','docs','tests','scripts','lib','hooks','vendor','worker','public/assets','public/release-archive']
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
    name=p.relative_to(ROOT).as_posix()
    assert name in generated or name in tested_inputs, f'Untested new source file: {name}; run npm run test:report again'
with zipfile.ZipFile(ZIP, 'w', zipfile.ZIP_DEFLATED, compresslevel=9) as z:
    for p in sorted(files, key=lambda p: p.relative_to(ROOT).as_posix()):
        data = p.read_bytes()
        info = zipfile.ZipInfo(p.relative_to(ROOT).as_posix(), date_time=(2026,12,3,0,0,0))
        info.compress_type = zipfile.ZIP_DEFLATED
        info.external_attr = (0o755 if p.suffix in ['.sh'] else 0o644) << 16
        z.writestr(info,data)
with zipfile.ZipFile(ZIP) as z:
    assert z.testzip() is None
    names=set(z.namelist())
    assert not any(name.startswith('public/downloads/') for name in names), 'Generated downloads must never recurse into their own source ZIP'
    history_record = json.loads((ROOT/HISTORY_PREFIX/'archive-record.json').read_text(encoding='utf8'))
    for name in ['archive-record.json', 'publication.json', *history_record['checksums']]:
        assert f'{HISTORY_PREFIX}/{name}' in names, f'Missing frozen v2.6.3 record: {name}'
    for required in ['game/engine.mjs','game/http.mjs','game/storage.mjs','game/config.mjs','game/RULES.md','README.md','tests/engine.test.mjs','tests/storage.test.mjs','tests/api.test.mjs','tests/region-materials.test.mjs','tests/assets.test.mjs','app/page.tsx','app/guide/page.tsx','components/game/PracticeMine.tsx','components/game/MinecraftVisuals.tsx','components/game/MiningTileVisual.tsx','components/game/CreeperFuse.tsx','components/game/BatchCrafting.tsx','components/game/WardenLock.tsx','components/game/WorldViewport.tsx','components/game/MaterialsHome.tsx','app/expedition.css','app/home.css','app/mining-fx.css','tests/interaction-v23.test.mjs','tests/interaction-v22.test.mjs','tests/risk-v22.test.mjs','public/assets/minecraft/manifest.json','public/assets/minecraft/SOURCES.md','db/schema.ts']:
        assert required in names, f'Missing source: {required}'
    for required in ['game/transport.mjs','components/game/InventorySlots.tsx','components/game/inventory-model.mjs','components/game/MechanicsPractice.tsx','components/game/practice-scenarios.mjs','components/game/CaveAtmosphere.tsx','tests/gameplay-v25.test.mjs','tests/inventory-v25.test.mjs','tests/world-variants-v25.test.mjs','tests/balance-v25.test.mjs','tests/practice-v25.test.mjs']:
        assert required in names, f'Missing v2.5 source: {required}'
    for required in ['game/economy.mjs','game/structures.mjs','tests/economy-v24.test.mjs','tests/input-checksums.json','scripts/setup-local.mjs','scripts/local-database.mjs','scripts/run-tests.mjs','scripts/calibrate-economy.mjs']:
        assert required in names, f'Missing v2.4 source: {required}'
    for required in ['game/audio-scene.mjs','components/game/world-camera.mjs','lib/game-request.mjs','lib/audio-manager.ts','lib/source-download.mjs','tests/camera-v262.test.mjs','tests/game-request-v262.test.mjs','tests/source-download-v262.test.mjs','tests/browser-v262-report.json','scripts/compose-region-music.py','public/assets/soundtrack/original-scores.json','public/assets/soundtrack/ORIGINAL_SCORES.md']:
        assert required in names, f'Missing v2.6.2 source: {required}'
    for required in ['game/region-scenery.mjs','game/region-discoveries.mjs','components/game/RegionScenery.tsx','components/game/PearlDiscoveryFlight.tsx','components/game/pearl-discovery.mjs','components/audio/OfficialMinecraftMusic.tsx','app/region-scenery.css','app/pearl-discovery.css','app/official-music.css','tests/scenery-hotbar-v263.test.mjs','tests/pearl-discovery-v263.test.mjs',BROWSER_REPORT_RELATIVE]:
        assert required in names, f'Missing current release source: {required}'
    for required in ['game/progression.mjs','components/game/RecyclingSupply.tsx','app/progression-v271.css','lib/audio-catalogue.ts','components/audio/SoundStudio.tsx','scripts/import-c418-beta.py','scripts/balance-v271.mjs','scripts/shared-expedition-v271.mjs','scripts/lib/v271-simulation.mjs','docs/balance-v271-protocol.md','tests/progression-v271.test.mjs','tests/economy-v271.test.mjs','tests/balance-v271.test.mjs','tests/recycling-ui-v271.test.mjs','tests/settlement-display-v271.test.mjs','tests/music-c418-v271.test.mjs','public/assets/soundtrack/credits.json','public/assets/soundtrack/c418-beta/SHA256SUMS.txt',MUSIC_MANIFEST_RELATIVE,BALANCE_REPORT_RELATIVE,SHARED_REPORT_RELATIVE]:
        assert required in names, f'Missing v2.7.1 source or evidence: {required}'
    for required in ['game/rail-network.mjs','game/rail-host.mjs','components/game/RailTraffic.tsx','tests/rail-network.test.mjs','public/assets/rail/minecart_chest.png','public/assets/rail/minecart_normal.png','public/assets/minecraft/audio/minecart-roll.ogg','public/assets/minecraft/blocks/redstone_lamp_on.png','public/assets/minecraft/blocks/redstone_lamp_off.png','public/assets/minecraft/blocks/redstone_block.png']:
        assert required in names, f'Missing v2.7.2 railway source or asset: {required}'
    for required in ['game/armor.mjs','game/pearl-expansion.mjs','components/game/ArmorPanel.tsx','components/game/ChestLoot.tsx','tests/expedition-refinement.test.mjs']:
        assert required in names, f'Missing current expedition source: {required}'
    for required in ['components/game/PracticeMarket.tsx','components/game/PracticeAtlas.tsx','app/practice-v275.css','app/practice-game.css','app/armor.css','tests/armor-assets-v275.test.mjs','tests/practice-v275.test.mjs','scripts/browser-v275.mjs','scripts/full-journey-v275.mjs','tests/full-journey-v275-report.json']:
        assert required in names, f'Missing current practice source or journey evidence: {required}'
    for track in music_tracks:
        name = (Path(MUSIC_MANIFEST_RELATIVE).parent/track['file']).as_posix()
        assert name in names and hashlib.sha256(z.read(name)).hexdigest() == track['sha256'], f'Complete original C418 recording missing from ZIP: {name}'
archive_hash = hashlib.sha256()
with ZIP.open('rb') as archive:
    while chunk := archive.read(1024 * 1024):
        archive_hash.update(chunk)
digest = archive_hash.hexdigest()
# Workers Static Assets accepts at most 25 MiB per file. Keep the complete
# archive locally and serve its exact bytes from bounded static parts through
# the same /downloads/deep-delvers-source.zip URL in the Worker.
for previous in OUT.glob('deep-delvers-source.part-*'):
    previous.unlink()
(OUT/'deep-delvers-source.zip').unlink(missing_ok=True)
parts=[]
with ZIP.open('rb') as archive:
    while chunk := archive.read(PART_BYTES):
        name=f'deep-delvers-source.part-{len(parts)+1:02d}'
        (OUT/name).write_bytes(chunk)
        parts.append({'file':name,'bytes':len(chunk),'sha256':hashlib.sha256(chunk).hexdigest()})
assert sum(part['bytes'] for part in parts)==ZIP.stat().st_size
rebuilt=hashlib.sha256()
for part in parts:
    rebuilt.update((OUT/part['file']).read_bytes())
assert rebuilt.hexdigest()==digest, 'Source archive parts must reproduce the complete ZIP exactly'
(OUT/'source-parts.json').write_text(json.dumps({'version':VERSION,'file':'deep-delvers-source.zip','bytes':ZIP.stat().st_size,'sha256':digest,'parts':parts},ensure_ascii=False,indent=2)+'\n',encoding='utf8')
(OUT/'SHA256SUMS.txt').write_text(f'{digest}  deep-delvers-source.zip\n',encoding='utf8')
(OUT/'release.json').write_text(json.dumps({'version':VERSION,'file':'deep-delvers-source.zip','bytes':ZIP.stat().st_size,'sha256':digest,'fileCount':len(files),'delivery':'streamed complete ZIP','staticParts':len(parts)},ensure_ascii=False,indent=2)+'\n',encoding='utf8')
assert all(p.stat().st_size<=25*1024*1024 for p in (ROOT/'public').rglob('*') if p.is_file()), 'A static asset exceeds the 25 MiB deployment limit'
print(json.dumps({'archive':str(ZIP),'bytes':ZIP.stat().st_size,'files':len(files),'sha256':digest}))
