import test from 'node:test';
import assert from 'node:assert/strict';
import {readFile, readdir} from 'node:fs/promises';
import {createHash} from 'node:crypto';
import {inflateSync} from 'node:zlib';
import path from 'node:path';
import {fileURLToPath} from 'node:url';
import {findTexture} from '../game/finds.mjs';
import {CAMP_SYMBOLS} from '../game/civilization-data.mjs';
import {ITEM_NAMES,BIOMES,PICKS,WEAPONS} from '../game/config.mjs';

const root=fileURLToPath(new URL('../public/assets/minecraft/',import.meta.url));
const prefix='/assets/minecraft/';
const manifest=JSON.parse(await readFile(path.join(root,'manifest.json'),'utf8'));
const files=new Map(manifest.files.map(entry=>[entry.path,entry]));
const hash=bytes=>createHash('sha256').update(bytes).digest('hex');
const local=url=>{
 assert.ok(url.startsWith(prefix),`asset is not served from original Minecraft asset collection: ${url}`);
 const relative=url.slice(prefix.length);
 assert.ok(!relative.includes('..')&&!path.isAbsolute(relative));
 return path.join(root,relative);
};
const json=async url=>JSON.parse(await readFile(local(url),'utf8'));
function header(bytes){
 assert.equal(bytes.subarray(0,8).toString('hex'),'89504e470d0a1a0a');
 return {width:bytes.readUInt32BE(16),height:bytes.readUInt32BE(20),depth:bytes[24],color:bytes[25],interlace:bytes[28]};
}
function paeth(a,b,c){const p=a+b-c,pa=Math.abs(p-a),pb=Math.abs(p-b),pc=Math.abs(p-c);return pa<=pb&&pa<=pc?a:pb<=pc?b:c;}
// Decode the actual atlas scanlines so a tall static/repeated placeholder cannot
// pass the animation check just by reporting a large frame count.
function pixels(bytes){
 const h=header(bytes);
 assert.equal(h.depth,8);assert.equal(h.interlace,0);
 const channels=({0:1,2:3,3:1,4:2,6:4})[h.color];assert.ok(channels);
 const chunks=[];
 for(let offset=8;offset<bytes.length;){
  const length=bytes.readUInt32BE(offset),type=bytes.subarray(offset+4,offset+8).toString('ascii');
  if(type==='IDAT')chunks.push(bytes.subarray(offset+8,offset+8+length));
  offset+=12+length;
 }
 const filtered=inflateSync(Buffer.concat(chunks)),stride=h.width*channels;
 assert.equal(filtered.length,(stride+1)*h.height);
 const result=Buffer.alloc(stride*h.height);
 for(let y=0;y<h.height;y++){
  const filter=filtered[y*(stride+1)];assert.ok(filter<=4);
  for(let x=0;x<stride;x++){
   const raw=filtered[y*(stride+1)+x+1],a=x>=channels?result[y*stride+x-channels]:0,b=y?result[(y-1)*stride+x]:0,c=y&&x>=channels?result[(y-1)*stride+x-channels]:0;
   const predictor=filter===0?0:filter===1?a:filter===2?b:filter===3?Math.floor((a+b)/2):paeth(a,b,c);
   result[y*stride+x]=(raw+predictor)&255;
  }
 }
 return {...h,channels,stride,data:result};
}

test('source provenance is pinned to the official Mojang repository and retains its actual rights statement',async()=>{
 assert.equal(manifest.source.repository,'https://github.com/Mojang/bedrock-samples');
 assert.equal(manifest.source.commit,'15701fa9c13923f12662984c32c124327e40e3d3');
 assert.equal(manifest.source.version,'1.26.60.5');
 const license=await readFile(path.join(root,'LICENSE.md'),'utf8');
 assert.match(license,/Mojang AB\. All rights reserved\./);
 assert.match(license,/Minecraft End User License Agreement/);
 assert.match(manifest.source.license,/all rights reserved/i);
 const sourceNote=await readFile(path.join(root,'SOURCES.md'),'utf8');
 assert.ok(sourceNote.includes(manifest.source.commit));
 assert.ok(sourceNote.includes(String(manifest.files.length)));
 assert.match(sourceNote,/不是 MIT、CC0/);
});

test('every recorded source or derived file exists and matches its exact size and SHA-256',async()=>{
 assert.equal(files.size,manifest.files.length,'duplicate paths in asset manifest');
 assert.ok(files.size>=200);
 let originals=0,derived=0;
 for(const entry of manifest.files){
  const bytes=await readFile(local(entry.url));
  assert.equal(bytes.length,entry.bytes,entry.path);
  assert.equal(hash(bytes),entry.sha256,entry.path);
  assert.ok(entry.sourceUrl.startsWith(`https://raw.githubusercontent.com/Mojang/bedrock-samples/${manifest.source.commit}/`),entry.path);
  if(entry.derivedFrom){derived++;assert.ok(files.has(entry.derivedFrom),entry.derivedFrom);}
  else originals++;
  if(entry.path.endsWith('.png')){
   const h=header(bytes);assert.equal(h.width,entry.width,entry.path);assert.equal(h.height,entry.height,entry.path);
  }
 }
 assert.equal(originals,256);assert.equal(derived,36);
});

test('all gameplay textures resolve to licensed sources or original expedition artwork',async()=>{
 const keys=new Set(['clock',...Object.keys(ITEM_NAMES),...Object.keys(PICKS),...WEAPONS.map(v=>v.id),...Object.values(BIOMES).flat().flatMap(v=>v.materials||[v.material]).filter(Boolean)]);
 for(const key of keys){
  if(Object.hasOwn(CAMP_SYMBOLS,key)){assert.equal(typeof CAMP_SYMBOLS[key],'string');assert.ok(CAMP_SYMBOLS[key].length>0);continue;}
  const art=findTexture(key);
  if(art){
   const svg=await readFile(path.join(root,'..','finds',key+'.svg'),'utf8');
   assert.ok(art.endsWith('/'+key+'.svg')&&svg.includes('viewBox="0 0 16 16"')&&svg.includes('<path'));
   continue;
  }
  const entry=manifest.gameTextures[key];assert.ok(entry,`missing game texture: ${key}`);
  for(const url of [entry.url,entry.itemUrl,entry.blockUrl].filter(Boolean)){
   assert.ok(files.has(url.slice(prefix.length)),`${key}: image missing from provenance`);
   assert.ok((await readFile(local(url))).length>0);
  }
 }
 assert.ok(manifest.gameTextures.copper.blockUrl.endsWith('/blocks/copper_ore.png'));
 assert.ok(manifest.gameTextures.copper.itemUrl.endsWith('/items/copper_ingot.png'));
 assert.ok(manifest.gameTextures.iron.itemUrl.endsWith('/items/iron_ingot.png'));
 assert.ok(manifest.gameTextures.gold.itemUrl.endsWith('/items/gold_ingot.png'));
 assert.ok(manifest.gameTextures.gold.blockUrl.endsWith('/blocks/gold_ore.png'));
 for(let i=0;i<10;i++)assert.ok(manifest.gameTextures[`crack_${i}`].url.endsWith(`/environment/destroy_stage_${i}.png`));
 assert.ok(manifest.gameTextures.iron.blockUrl.endsWith('/blocks/iron_ore.png'));
 assert.equal(manifest.gameTextures.clock.url,'/assets/minecraft/items/clock_item.png');
 assert.equal(manifest.gameTextures.clock.sourcePath,'resource_pack/textures/items/clock_item.png');
 assert.equal(manifest.gameTextures.clock.frames,1);
 assert.equal(header(await readFile(local(manifest.gameTextures.stone.url))).width,16);
});

test('water, lava, portal and sculk are real multi-frame pixel atlases with frame timing metadata',async()=>{
 for(const key of ['water','lava','portal','sculk']){
  const entry=manifest.gameTextures[key],image=pixels(await readFile(local(entry.url)));
  assert.equal(entry.animated,true,key);
  assert.ok(entry.frames>1,key);
  assert.equal(entry.frameHeight*entry.frames,image.height,key);
  assert.equal(entry.frameWidth,image.width,key);
  assert.ok(entry.fps>0&&entry.ticksPerFrame>0,key);
  const frames=new Set();
  for(let i=0;i<entry.frames;i++)frames.add(hash(image.data.subarray(i*entry.frameHeight*image.stride,(i+1)*entry.frameHeight*image.stride)));
  assert.ok(frames.size>1,`${key} repeats one static image instead of a real animation`);
 }
 assert.equal(manifest.gameTextures.water.frames,32);
 assert.equal(manifest.gameTextures.lava.frames,32);
 assert.equal(manifest.gameTextures.lava.ticksPerFrame,16);
});

test('all required entities have complete parseable models, original skins and proportionate UV canvases',async()=>{
 for(const key of ['creeper','warden','zombie','skeleton','enderman','spider','ghast','blaze','dragon','steve','shield','breeze','bogged']){
  const entry=manifest.entities[key];assert.ok(entry,key);
  const data=await json(entry.model);
  const geometry=data['minecraft:geometry'].find(g=>g.description.identifier===entry.geometry);
  assert.ok(geometry&&geometry.bones.length,key);
  assert.ok(geometry.bones.some(b=>b.cubes?.length),key);
  const image=header(await readFile(local(entry.texture)));
  assert.equal(image.width/entry.textureWidth,image.height/entry.textureHeight,key);
  assert.ok(image.width/entry.textureWidth>=1,key);
  assert.equal(geometry.description.texture_width,entry.textureWidth,key);
  assert.equal(geometry.description.texture_height,entry.textureHeight,key);
  assert.ok((await readFile(local(entry.originalTexture))).length>0,key);
  assert.ok((await readFile(local(entry.originalModel))).length>0,key);
  const names=new Set(geometry.bones.map(b=>b.name));
  for(const bone of geometry.bones){
   if(bone.parent)assert.ok(names.has(bone.parent),`${key}: missing bone parent ${bone.parent}`);
   for(const cube of bone.cubes||[]){
    assert.equal(cube.origin.length,3,key);assert.equal(cube.size.length,3,key);
    assert.ok(cube.origin.every(Number.isFinite),key);assert.ok(cube.size.every(v=>Number.isFinite(v)&&v>=0),key);assert.ok(cube.uv,key);
   }
  }
 }
 assert.equal(manifest.entities.ghast.imageWidth/manifest.entities.ghast.textureWidth,2);
});

test('model adaptation keeps every original bone, cube, pivot and UV unchanged',async()=>{
 for(const [key,entry]of Object.entries(manifest.entities)){
  const original=await json(entry.originalModel),normalized=await json(entry.model);
  const selected=normalized['minecraft:geometry'].find(g=>g.description.identifier===entry.geometry);
  const raw=original['minecraft:geometry']?.find(g=>g.description.identifier===entry.geometry)||original[entry.geometry];
  assert.ok(raw,key);
  assert.deepEqual(selected.bones,raw.bones,`${key}: original geometry was changed`);
 }
});

test('TGA browser versions preserve RGB pixels and treat emissive alpha without making the mob disappear',async()=>{
 for(const key of ['enderman','spider','blaze','dragon']){
  const entry=manifest.entities[key];
  const rgbaUrl=entry.originalTexture.replace(/\.tga$/,'-rgba.png');
  const original=pixels(await readFile(local(rgbaUrl))),display=pixels(await readFile(local(entry.texture)));
  assert.equal(original.width,display.width);assert.equal(original.height,display.height);
  assert.equal(original.channels,4);assert.equal(display.channels,4);
  let opaque=0;
  for(let i=0;i<original.data.length;i+=4){
   assert.equal(display.data[i],original.data[i],key);assert.equal(display.data[i+1],original.data[i+1],key);assert.equal(display.data[i+2],original.data[i+2],key);
   assert.equal(display.data[i+3],original.data[i+3]>0?255:0,key);
   if(display.data[i+3])opaque++;
  }
  assert.ok(opaque>32,`${key}: no visible textured surface`);
 }
});

test('active game UI uses the original asset manifest and has no legacy replacement-sprite fallback',async()=>{
 const directory=fileURLToPath(new URL('../components/game/',import.meta.url));
 const names=await readdir(directory);
 let source='';
 for(const name of names)if(/\.(tsx|ts|css)$/.test(name))source+=await readFile(path.join(directory,name),'utf8');
 assert.ok(source.includes('/assets/minecraft/manifest.json'));
 assert.equal(source.includes('/assets/sprites/'),false);
 assert.equal(source.includes('pixel-perfection'),false);
 assert.equal(source.includes('kenney'),false);
 for(const entry of Object.values(manifest.gameTextures))assert.ok(entry.url.startsWith(prefix));
});


test('v2.4 structures and tiered Nether resources have original local texture mappings',async()=>{
 for(const key of ['copper_block','tuff','tuff_bricks','stone_bricks','bookshelf','oak_planks','oak_log','rail','minecart','calcite','smooth_basalt','amethyst_block','budding_amethyst','amethyst_cluster','cobblestone','mossy_cobblestone','end_portal_frame','enchanting_table','quartz','nether_gold','ancient_debris','netherite_scrap','netherite_ingot','netherite_pickaxe','ender_eye']){
  const entry=manifest.gameTextures[key];assert.ok(entry,key);assert.ok(files.has(entry.url.slice(prefix.length)),key);assert.ok((await readFile(local(entry.url))).length>32,key);
 }
 assert.ok(manifest.gameTextures.quartz.blockUrl.endsWith('/blocks/quartz_ore.png'));
 assert.ok(manifest.gameTextures.quartz.itemUrl.endsWith('/items/quartz.png'));
 assert.ok(manifest.gameTextures.nether_gold.blockUrl.endsWith('/blocks/nether_gold_ore.png'));
 assert.ok(manifest.gameTextures.nether_gold.itemUrl.endsWith('/items/gold_nugget.png'));
});

test('breeze wind and bogged clothes use separate original atlases and faithful geometry layers',async()=>{
 assert.equal(manifest.entities.breeze.layers.length,4);assert.equal(manifest.entities.bogged.layers.length,1);
 for(const key of ['breeze','bogged'])for(const layer of manifest.entities[key].layers){
  const data=await json(layer.model),geo=data['minecraft:geometry'].find(g=>g.description.identifier===layer.geometry);
  assert.ok(geo&&geo.bones.some(b=>b.cubes?.length),layer.geometry);
  const image=header(await readFile(local(layer.texture)));
  assert.equal(image.width/layer.textureWidth,image.height/layer.textureHeight,layer.geometry);
  assert.ok(files.has(layer.model.slice(prefix.length)));assert.ok(files.has(layer.texture.slice(prefix.length)));
  const normalizedFile=files.get(layer.model.slice(prefix.length));const original=await json(prefix+normalizedFile.derivedFrom);
  const raw=original['minecraft:geometry']?.find(g=>g.description.identifier===layer.geometry)||original[layer.geometry];
  assert.deepEqual(geo.bones,raw.bones,layer.geometry);
 }
});
