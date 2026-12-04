"""Fetch the pinned original assets needed by the v2.4 structure expansion.

This is an acquisition manifest, not a texture generator. Existing source entries
are verified, new files retain their upstream bytes, and prepare-assets.py builds
the deterministic browser adaptations afterwards.
"""
from pathlib import Path
from concurrent.futures import ThreadPoolExecutor
import hashlib, json, urllib.request
from PIL import Image

ROOT = Path(__file__).resolve().parent
SHA = '15701fa9c13923f12662984c32c124327e40e3d3'
BASE = f'https://raw.githubusercontent.com/Mojang/bedrock-samples/{SHA}/'
BLOCKS = {
 'copper_block':'copper_block','tuff':'tuff','tuff_bricks':'tuff_bricks',
 'chiseled_tuff':'chiseled_tuff','copper_grate':'copper_grate','copper_bulb':'copper_bulb_lit',
 'stone_bricks':'stonebrick','mossy_stone_bricks':'stonebrick_mossy','cracked_stone_bricks':'stonebrick_cracked',
 'bookshelf':'bookshelf','cobblestone':'cobblestone','mossy_cobblestone':'cobblestone_mossy',
 'oak_planks':'planks_oak','oak_log':'log_oak','oak_log_top':'log_oak_top',
 'rail':'rail_normal','rail_corner':'rail_normal_turned','powered_rail':'rail_golden_powered',
 'calcite':'calcite','smooth_basalt':'smooth_basalt','amethyst_block':'amethyst_block',
 'budding_amethyst':'budding_amethyst','amethyst_cluster':'amethyst_cluster',
 'amethyst_bud':'medium_amethyst_bud','quartz':'quartz_ore','nether_gold':'nether_gold_ore',
 'ancient_debris':'ancient_debris_side','ancient_debris_top':'ancient_debris_top',
 'end_portal_frame':'endframe_top','end_portal_frame_eye':'endframe_eye',
 'enchanting_table':'enchanting_table_top','gravel':'gravel','suspicious_gravel':'suspicious_gravel_0',
 'decorated_pot':'decorated_pot_side','terracotta_orange':'hardened_clay_stained_orange',
 'trial_spawner':'trial_spawner_top_active','vault':'vault_front_on',
}
ITEMS = {'minecart':'minecart_normal','quartz':'quartz','nether_gold':'gold_nugget',
 'gold_nugget':'gold_nugget','netherite_scrap':'netherite_scrap','netherite_ingot':'netherite_ingot',
 'netherite_pickaxe':'netherite_pickaxe','ender_eye':'ender_eye'}
EXTRA = {
 'entity/breeze/breeze.png':'resource_pack/textures/entity/breeze/breeze.png',
 'entity/breeze/breeze_eyes.png':'resource_pack/textures/entity/breeze/breeze_eyes.png',
 'entity/breeze/breeze_wind.png':'resource_pack/textures/entity/breeze/breeze_wind.png',
 'entity/skeleton/bogged.png':'resource_pack/textures/entity/skeleton/bogged.png',
 'entity/skeleton/bogged_clothes.png':'resource_pack/textures/entity/skeleton/bogged_clothes.png',
 'models/entity/breeze.geo.json':'resource_pack/models/entity/breeze.geo.json',
 'models/entity/bogged.geo.json':'resource_pack/models/entity/bogged.geo.json',
 'models/entity/bogged_armor.geo.json':'resource_pack/models/entity/bogged_armor.geo.json',
 'definitions/breeze.entity.json':'resource_pack/entity/breeze.entity.json',
 'definitions/bogged.entity.json':'resource_pack/entity/bogged.entity.json',
 'animations/breeze.animation.json':'resource_pack/animations/breeze.animation.json',
}

if __name__ == '__main__':
 state=json.loads((ROOT/'sources.original.json').read_text())
 existing={r['path']:r for r in state['files']}
 targets={**{'blocks/'+v+'.png':'resource_pack/textures/blocks/'+v+'.png' for v in BLOCKS.values()},
          **{'items/'+v+'.png':'resource_pack/textures/items/'+v+'.png' for v in ITEMS.values()},**EXTRA}
 def fetch(pair):
  path,source=pair;dest=ROOT/path
  if path in existing and dest.exists():
   row=existing[path]
   if hashlib.sha256(dest.read_bytes()).hexdigest()!=row['sha256']:raise RuntimeError('Hash mismatch '+path)
   return row
  data=urllib.request.urlopen(BASE+source,timeout=35).read()
  dest.parent.mkdir(parents=True,exist_ok=True);dest.write_bytes(data)
  row={'path':path,'url':'/assets/minecraft/'+path,'sourcePath':source,'sourceUrl':BASE+source,
       'sha256':hashlib.sha256(data).hexdigest(),'bytes':len(data),'processing':'none; original upstream bytes'}
  if path.endswith('.png'):
   with Image.open(dest) as im:row.update(width=im.width,height=im.height,mode=im.mode)
  return row
 results=[];failures=[]
 with ThreadPoolExecutor(max_workers=6) as pool:
  futures={pool.submit(fetch,pair):pair for pair in targets.items()}
  for future,pair in futures.items():
   try:results.append(future.result())
   except Exception as e:failures.append({'path':pair[0],'error':str(e)})
 for row in results:existing[row['path']]=row
 state['files']=sorted(existing.values(),key=lambda r:r['path'])
 if not failures:
  state['entities'].update(breeze=['breeze/breeze.png','breeze.geo.json','breeze.entity.json'],bogged=['skeleton/bogged.png','bogged.geo.json','bogged.entity.json'])
 (ROOT/'sources.original.json').write_text(json.dumps(state,ensure_ascii=False,indent=2)+'\n')
 print(json.dumps({'downloadedOrVerified':len(results),'failures':failures},ensure_ascii=False))
 if failures:raise SystemExit(1)
