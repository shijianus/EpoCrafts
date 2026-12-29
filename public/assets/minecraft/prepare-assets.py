from pathlib import Path
from PIL import Image
import json,re,hashlib,urllib.request,copy,runpy
ROOT=Path(__file__).resolve().parent
CACHE=ROOT
SHA='15701fa9c13923f12662984c32c124327e40e3d3'
BASE='https://raw.githubusercontent.com/Mojang/bedrock-samples/'+SHA+'/'
PREFIX='/assets/minecraft/'
state=json.loads((CACHE/'sources.original.json').read_text())
files=state['files']; bypath={v['path']:v for v in files}
for original in files:
 destination=ROOT/original['path']
 if not destination.exists():
  destination.parent.mkdir(parents=True,exist_ok=True)
  destination.write_bytes(urllib.request.urlopen(original['sourceUrl'],timeout=30).read())
 actual=hashlib.sha256(destination.read_bytes()).hexdigest()
 if actual!=original['sha256']:raise RuntimeError('Original asset hash changed: '+original['path'])
def record(path,source,processing,**extra):
 data=(ROOT/path).read_bytes()
 row={'path':path,'url':PREFIX+path,'sha256':hashlib.sha256(data).hexdigest(),'bytes':len(data),'processing':processing,**extra}
 if source:
  row['sourcePath']=source;row['sourceUrl']=BASE+source
 if Path(path).suffix.lower() in ['.png','.tga']:
  with Image.open(ROOT/path) as im:row.update(width=im.width,height=im.height,mode=im.mode)
 files.append(row);bypath[path]=row
 return row
for source in ['resource_pack/textures/blocks/grass_side_carried.png','resource_pack/textures/items/clock_item.png','resource_pack/textures/items/compass_item.png']:
 target=source.removeprefix('resource_pack/textures/')
 if not (ROOT/target).exists():(ROOT/target).write_bytes(urllib.request.urlopen(BASE+source,timeout=30).read())
 record(target,source,'none; original upstream bytes')
# Keep every original TGA. PNG display equivalents preserve all RGB pixels; Bedrock's
# nonzero alpha is an emission mask for these entities, not partial CSS opacity.
for row in list(files):
 if row['path'].endswith('.tga'):
  original=row['path'];converted=str(Path(original).with_suffix('.png'))
  rgba=Image.open(ROOT/original).convert('RGBA')
  original_png=str(Path(original).with_name(Path(original).stem+'-rgba.png'))
  rgba.save(ROOT/original_png)
  record(original_png,row['sourcePath'],'TGA decoded to PNG; all RGBA pixels preserved',derivedFrom=original)
  r,g,b,a=rgba.split();rgba=Image.merge('RGBA',(r,g,b,a.point(lambda x:255 if x>0 else 0)))
  rgba.save(ROOT/converted)
  record(converted,row['sourcePath'],'TGA RGB pixels preserved; nonzero emissive alpha normalized to opaque, alpha zero retained',derivedFrom=original)
def load_json(path):
 return json.loads(re.sub(r'^\s*//.*$', '', (ROOT/path).read_text(), flags=re.M))
flipbooks=load_json('flipbook_textures.json')
flips={v['flipbook_texture'].removeprefix('textures/'):v for v in flipbooks}
def texture(path,**extra):
 info=bypath[path];width=info['width'];height=info['height']
 frames=height//width if path.startswith('blocks/') and height>width and height%width==0 else 1
 flip=flips.get(path.removesuffix('.png'),{})
 if path=='blocks/water_still.png':flip=flips.get('blocks/water_still_grey',{})
 return {'url':PREFIX+path,'width':width,'height':height,'frameWidth':width,'frameHeight':width if frames>1 else height,'frames':frames,'animated':frames>1,'ticksPerFrame':flip.get('ticks_per_frame',1),'fps':20/flip.get('ticks_per_frame',1),'sourcePath':info.get('sourcePath'),'sourceUrl':info.get('sourceUrl'),**({'frameSequence':flip['frames']} if 'frames' in flip else {}),**extra}
entities={}
for kind,(skin,model,definition) in state['entities'].items():
 original_model='models/entity/'+model
 raw=load_json(original_model)
 skin_path='entity/'+skin
 display_skin=str(Path(skin_path).with_suffix('.png'))
 with Image.open(ROOT/display_skin) as im:skin_width,skin_height=im.size
 if 'minecraft:geometry' in raw:
  geometries=copy.deepcopy(raw['minecraft:geometry'])
 else:
  geometries=[]
  for key,value in raw.items():
   if not key.startswith('geometry.'):continue
   description={'identifier':key,'texture_width':value.get('texturewidth',skin_width),'texture_height':value.get('textureheight',skin_height)}
   description.update({k:v for k,v in value.items() if k.startswith('visible_bounds_')})
   geometries.append({'description':description,'bones':copy.deepcopy(value.get('bones',[]))})
 for geometry in geometries:
  geometry['description'].setdefault('texture_width',skin_width)
  geometry['description'].setdefault('texture_height',skin_height)
 normalized={'format_version':'1.16.0','minecraft:geometry':geometries}
 path='models/normalized/'+kind+'.json';(ROOT/path).parent.mkdir(parents=True,exist_ok=True)
 (ROOT/path).write_text(json.dumps(normalized,ensure_ascii=False,indent=2)+'\n')
 record(path,'resource_pack/'+original_model,'JSON format normalization only; original bone/cube geometry and UV coordinates retained',derivedFrom=original_model)
 description=geometries[0]['description']
 if definition:
  client=load_json('definitions/'+definition)['minecraft:client_entity']['description']
  requested=client.get('geometry',{}).get('default')
  found=next((v for v in geometries if v['description']['identifier']==requested),None)
  if found:description=found['description']
 else:client={}
 entry={'texture':PREFIX+display_skin,'model':PREFIX+path,'geometry':description['identifier'],'textureWidth':description['texture_width'],'textureHeight':description['texture_height'],'imageWidth':skin_width,'imageHeight':skin_height,'originalTexture':PREFIX+skin_path,'originalModel':PREFIX+original_model,'sourceTextureUrl':BASE+'resource_pack/textures/'+skin_path,'sourceModelUrl':BASE+'resource_pack/'+original_model,'definition':PREFIX+'definitions/'+definition if definition else None,'materials':client.get('materials',{})}
 # Layered mobs retain the original separate geometry and texture atlases. The
 # renderer composites them; neither skins nor source model geometry are merged.
 layer_specs={'breeze':[('breeze_eyes','breeze_eyes',1),('breeze_wind_top','breeze_wind',.72),('breeze_wind_mid','breeze_wind',.72),('breeze_wind_bottom','breeze_wind',.72)],'bogged':[('overlay','overlay',1)]}.get(kind,[])
 layers=[]
 for geometry_key,texture_key,opacity in layer_specs:
  geometry_id=client.get('geometry',{}).get(geometry_key)
  layer=next((g for g in geometries if g['description']['identifier']==geometry_id),None)
  layer_model=PREFIX+path
  if not layer and kind=='bogged' and geometry_key=='overlay':
   layer_original='models/entity/bogged_armor.geo.json';layer_raw=load_json(layer_original)[geometry_id]
   layer={'description':{'identifier':geometry_id,'texture_width':layer_raw['texturewidth'],'texture_height':layer_raw['textureheight']},'bones':copy.deepcopy(layer_raw['bones'])}
   layer_path='models/normalized/bogged_armor.json'
   (ROOT/layer_path).write_text(json.dumps({'format_version':'1.16.0','minecraft:geometry':[layer]},ensure_ascii=False,indent=2)+'\n')
   record(layer_path,'resource_pack/'+layer_original,'JSON container normalization only; all original armor bone/cube geometry retained',derivedFrom=layer_original)
   layer_model=PREFIX+layer_path
  texture_path=client.get('textures',{}).get(texture_key,'').removeprefix('textures/')+'.png'
  if not layer or texture_path not in bypath:raise RuntimeError('Missing original entity layer '+kind+' '+geometry_key)
  layers.append({'model':layer_model,'geometry':geometry_id,'texture':PREFIX+texture_path,'textureWidth':layer['description']['texture_width'],'textureHeight':layer['description']['texture_height'],'opacity':opacity})
 if layers:entry['layers']=layers
 if skin_path.endswith('.tga'):entry['alphaSemantics']='Bedrock emissive mask; display PNG keeps zero transparent and normalizes nonzero to opaque; original TGA and RGBA PNG retained'
 entities[kind]=entry
# Exact original texture face extractions for compact UI icons; these are not new drawings.
(ROOT/'faces').mkdir(exist_ok=True)
chest=Image.open(ROOT/'entity/chest/normal.png').convert('RGBA')
face=Image.new('RGBA',(16,16))
face.alpha_composite(chest.crop((14,14,28,19)),(1,1))
face.alpha_composite(chest.crop((14,33,28,43)),(1,6))
face.alpha_composite(chest.crop((1,1,3,5)),(7,4))
face.save(ROOT/'faces/chest.png')
record('faces/chest.png','resource_pack/textures/entity/chest/normal.png','Exact chest-front UV face crops assembled without painting: lid [14,14,28,19], base [14,33,28,43], latch [1,1,3,5]',derivedFrom='entity/chest/normal.png')
shield=Image.open(ROOT/'entity/shield.png').convert('RGBA')
face=Image.new('RGBA',(16,24));face.alpha_composite(shield.crop((1,1,13,23)),(2,1));face.save(ROOT/'faces/shield.png')
record('faces/shield.png','resource_pack/textures/entity/shield.png','Exact shield-front UV crop [1,1,13,23] with transparent padding; original model supplied for full 3D rendering',derivedFrom='entity/shield.png')
# Portraits are optional small fallbacks; full entities use the original model+skin.
for kind,entity in entities.items():
 if kind=='shield':continue
 model=load_json(entity['model'].removeprefix(PREFIX))
 geometry=next(g for g in model['minecraft:geometry'] if g['description']['identifier']==entity['geometry'])
 candidates=[]
 for bone in geometry['bones']:
  if ('head' in bone.get('name','').lower() or (kind=='ghast' and bone.get('name')=='body')):
   for cube in bone.get('cubes',[]):
    if all(float(v)>0 for v in cube.get('size',[])) and 'uv' in cube:candidates.append(cube)
 if not candidates:continue
 cube=max(candidates,key=lambda c:c['size'][0]*c['size'][1]*c['size'][2]);sx,sy,sz=cube['size'];uv=cube['uv']
 if isinstance(uv,list):u,v=uv[0]+sz,uv[1]+sz;uw,uh=sx,sy
 else:
  f=uv.get('north') or uv.get('south');u,v=f['uv'];uw,uh=f.get('uv_size',[sx,sy])
 scale=entity['imageWidth']/entity['textureWidth']
 box=tuple(round(n*scale) for n in [u,v,u+abs(uw),v+abs(uh)])
 original=entity['texture'].removeprefix(PREFIX)
 face=Image.open(ROOT/original).convert('RGBA').crop(box)
 path='faces/'+kind+'.png';face.save(ROOT/path)
 record(path,bypath[original]['sourcePath'],'Exact original head-front UV crop; no repainting',derivedFrom=original,uvBox=box)
 entity['portrait']=PREFIX+path
blocks={
 'stone':'stone','dirt':'dirt','sand':'sand','red_sand':'red_sand','terracotta':'hardened_clay','sandstone':'sandstone_normal','deepslate':'deepslate/deepslate','moss':'moss_block','dripstone':'dripstone_block','sculk':'sculk','bedrock':'bedrock','netherrack':'netherrack','soul_sand':'soul_sand','basalt':'basalt_side','crimson':'crimson_nylium_top','warped':'warped_nylium_top','endstone':'end_stone','obsidian':'obsidian','amethyst':'amethyst_block','coal':'coal_ore','copper':'copper_ore','iron':'iron_ore','redstone':'redstone_ore','lapis':'lapis_ore','gold':'gold_ore','diamond':'diamond_ore','emerald':'emerald_ore','torch':'torch_on','web':'web','tnt':'tnt_side','water':'water_still','lava':'lava_still','portal':'portal','fire':'fire_0','empty':'stone','grass':'grass_side_carried',
}
items={'stick':'stick','coal':'coal','copper':'copper_ingot','iron':'iron_ingot','gold':'gold_ingot','redstone':'redstone_dust','lapis':'dye_powder_blue_new','diamond':'diamond','emerald':'emerald','amethyst':'amethyst_shard','pearl':'ender_pearl','map':'map_filled','scope':'spyglass','bucket':'bucket_empty','bucket_water':'bucket_water','bucket_lava':'bucket_lava','flint':'flint_and_steel','wood_pickaxe':'wood_pickaxe','stone_pickaxe':'stone_pickaxe','copper_pickaxe':'copper_pickaxe','iron_pickaxe':'iron_pickaxe','gold_pickaxe':'gold_pickaxe','diamond_pickaxe':'diamond_pickaxe','sword':'iron_sword','bow':'bow_standby','arrow':'arrow','enchant':'book_enchanted','book':'book_enchanted','trap1':'string','trap2':'redstone_dust','trap3':'clock_item','clock':'clock_item','compass':'compass_item'}
additions=runpy.run_path(str(ROOT/'extend-v24-assets.py'))
blocks.update(additions['BLOCKS']);items.update(additions['ITEMS'])
blocks.update(redstone_block='redstone_block',detector='redstone_lamp_off',detector_lit='redstone_lamp_on')
armor_slots=('helmet','chestplate','leggings','boots')
for material in ('iron','gold','diamond'):
 for slot in armor_slots:
  key=f'{material}_{slot}'
  items[key]=key
for slot in armor_slots:
 key=f'empty_armor_slot_{slot}'
 items[key]=key
game={}
for key,name in blocks.items():game[key]=texture('blocks/'+name+'.png',blockUrl=PREFIX+'blocks/'+name+'.png')
for key,name in items.items():
 path='items/'+name+'.png'
 if path not in bypath:raise RuntimeError('Missing game item '+key+' '+path)
 if key in game:game[key]['itemUrl']=PREFIX+path
 else:game[key]=texture(path,itemUrl=PREFIX+path)
for key in ['chest','shield']:game[key]=texture('faces/'+key+'.png',itemUrl=PREFIX+'faces/'+key+'.png',derived=True)
for key,entity in entities.items():
 if key!='shield' and entity.get('portrait'):
  game[key]=texture(entity['portrait'].removeprefix(PREFIX),entity=key,portrait=True,derived=True)
for i in range(10):game['crack_'+str(i)]=texture(f'environment/destroy_stage_{i}.png')
manifest={
 'schemaVersion':1,'source':{'repository':'https://github.com/Mojang/bedrock-samples','commit':SHA,'branch':'main','version':'1.26.60.5','versionDate':'2026-10-27','retrievedDate':'2026-11-23','license':'Mojang proprietary / all rights reserved; subject to Minecraft EULA','licenseUrl':BASE+'LICENSE.md','eula':'https://www.minecraft.net/en-us/eula','usageGuidelines':'https://www.minecraft.net/en-us/usage-guidelines','officialDocumentation':'https://learn.microsoft.com/en-us/minecraft/creator/documents/moreinfosources','materialAlphaDocumentation':'https://learn.microsoft.com/en-us/minecraft/creator/documents/convertingtexturepacks'},
 'notice':'Minecraft assets remain the property of Mojang AB / Microsoft. This fan project is not official, approved by or associated with Mojang or Microsoft. No open-source license is asserted over these assets.',
 'gameTextures':game,'entities':entities,'files':sorted(files,key=lambda f:f['path'])
}
(ROOT/'manifest.json').write_text(json.dumps(manifest,ensure_ascii=False,indent=2)+'\n')
print('manifest',len(game),'game keys',len(entities),'entities',len(files),'tracked files')
print('water',game['water']);print('lava',game['lava'])
print('Entity keys:',', '.join(entities))
