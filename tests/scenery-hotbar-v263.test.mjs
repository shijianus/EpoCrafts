import test from 'node:test';
import assert from 'node:assert/strict';
import {existsSync,readFileSync} from 'node:fs';
import {BIOMES,STRUCTURES} from '../game/config.mjs';
import {SCENERY_PROFILES,regionScenery,regionSceneStep,scenerySeed} from '../game/region-scenery.mjs';

test('every ruin has its own exterior silhouette before any block is revealed',()=>{
 const features=new Set();
 for(const structure of STRUCTURES){
  const scene=regionScenery({structure,dimension:'overworld',biome:{id:'stone_caves'}});
  assert.equal(scene.key,structure.id);
  assert.ok(scene.feature&&scene.label);
  features.add(scene.feature);
 }
 assert.equal(features.size,STRUCTURES.length);
});

test('all generated biomes map to scenery and their terrain remains identifiable',()=>{
 const expected={swamp:'lush',surface:'surface',stone_caves:'cave',lush_caves:'lush',dripstone_caves:'dripstone',deep_dark:'ancient_city',deepslate:'deep',nether_wastes:'nether',crimson_forest:'crimson',warped_forest:'warped',soul_sand_valley:'soul',basalt_deltas:'basalt',end_islands:'end'};
 for(const [stratum,biomes] of Object.entries(BIOMES))for(const biome of biomes){
  const dimension=['nether','end'].includes(stratum)?stratum:'overworld';
  assert.equal(regionScenery({biome,stratum,dimension,material:biome.materials[0]}).key,expected[biome.id]);
 }
 assert.equal(regionScenery({material:'sand'}).key,'sand');
 assert.equal(regionScenery({material:'red_sand'}).key,'mesa');
 assert.equal(regionScenery({material:'terracotta'}).key,'mesa');
});

test('scenery only reads public geography and is deterministic across room polls',()=>{
 const base={id:'r-24',layoutSeed:490,dimension:'overworld',stratum:'middle',biome:{id:'lush_caves'},material:'stone'};
 const changed={...base,tiles:[{hidden:{kind:'tnt'},dug:true}],monsters:[{type:'warden'}],locked:true};
 assert.deepEqual(regionScenery(base),regionScenery(changed));
 assert.equal(scenerySeed(base),scenerySeed(changed));
 assert.notEqual(scenerySeed(base),scenerySeed({...base,layoutSeed:491}));
 assert.equal(regionScenery({dimension:'end',structure:{id:'stronghold'}}).key,'end');
});

test('every scene uses an existing original block texture',()=>{
 for(const scene of Object.values(SCENERY_PROFILES))assert.ok(existsSync(new URL(`../public/assets/minecraft/blocks/${scene.texture}`,import.meta.url)),scene.texture);
 for(const file of ['planks_oak.png','stonebrick.png','bookshelf.png'])assert.ok(existsSync(new URL(`../public/assets/minecraft/blocks/${file}`,import.meta.url)),file);
});

test('region spacing leaves a physical scenery gutter without corrupting camera values',()=>{
 for(const size of [140,278,400,570]){
  const step=regionSceneStep(size);
  assert.ok(step-size>=84);
  // Opposing outer rocks may meet, but never reach a neighbour's playable board.
  assert.ok(step-size>=size/6);
 }
 for(const bad of [NaN,Infinity,undefined,'invalid'])assert.ok(Number.isFinite(regionSceneStep(bad)));
});

test('the external E chest is never assigned a narrower column at any breakpoint',()=>{
 const css=readFileSync(new URL('../app/inventory-v25.css',import.meta.url),'utf8').replace(/\/\*[\s\S]*?\*\//g,'');
 let count=0;
 for(const rule of css.matchAll(/([^{}]+)\{([^{}]*)\}/g)){
  if(!rule[1].includes('.physical-slots'))continue;
  const columns=rule[2].match(/grid-template-columns:([^;}]+)/)?.[1];
  if(columns){assert.equal(columns.trim(),'repeat(10,minmax(0,1fr))');count++;}
 }
 assert.ok(count>=4,'desktop and both mobile layouts must keep ten equal columns');
 assert.match(css,/\.configurable-hotbar \.physical-slots>\.physical-slot\{[^}]*aspect-ratio:1[^}]*height:auto/);
 assert.match(css,/\.physical-slot\.bag-slot\{[^}]*margin-left:0/);
 assert.match(css,/\.backpack-hotbar\{[^}]*grid-template-columns:repeat\(9,minmax\(0,1fr\)\)/);
});

test('opening the desktop backpack cannot impose a rectangular height on the external hotbar',()=>{
 // Actual browser regression: the old, more-specific drawer selector forced
 // 58.59 × 46px cells despite the generic external hotbar's aspect-ratio:1.
 const css=readFileSync(new URL('../app/inventory-v25.css',import.meta.url),'utf8').replace(/\/\*[\s\S]*?\*\//g,'');
 let checked=0;
 for(const rule of css.matchAll(/([^{}]+)\{([^{}]*)\}/g)){
  const selector=rule[1].trim();
  if(!selector.includes('.drawer-is-open')||!selector.includes('.configurable-hotbar')||!selector.endsWith('.physical-slot'))continue;
  const height=rule[2].match(/(?:^|;)height:([^;}]+)/)?.[1];
  const maxHeight=rule[2].match(/(?:^|;)max-height:([^;}]+)/)?.[1];
  if(height)assert.equal(height.trim(),'auto',selector);
  if(maxHeight)assert.equal(maxHeight.trim(),'none',selector);
  assert.match(rule[2],/(?:^|;)aspect-ratio:1(?:;|$)/);
  checked++;
 }
 assert.ok(checked,'the desktop drawer variant must retain its explicit square geometry');
});
