import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {createStructureScene,createMinecartTrack,STRUCTURE_TOUR_IDS} from '../game/structures.mjs';
import {createWorld,generateRegion,migrateWorld,view} from '../game/engine.mjs';
import {STRUCTURES} from '../game/config.mjs';
const NOW=1795400000000;
const delta={N:[0,-1],E:[1,0],S:[0,1],W:[-1,0]},opposite={N:'S',E:'W',S:'N',W:'E'};
const adjacent=(a,b)=>Math.abs(a.x-b.x)+Math.abs(a.y-b.y)===1;

test('every structure has reproducible seeded variety without leaving its board or duplicating cells',()=>{
 for(const id of STRUCTURE_TOUR_IDS){
  const variants=new Set();
  for(let seed=0;seed<64;seed++){
   const cells=createStructureScene(id,10,NOW,seed);
   assert.deepEqual(cells,createStructureScene(id,10,NOW,seed));
   assert.ok(cells.length>=8&&cells.length<=55,id);
   assert.equal(new Set(cells.map(c=>c.x+':'+c.y)).size,cells.length);
   assert.ok(cells.every(c=>Number.isInteger(c.x)&&Number.isInteger(c.y)&&c.x>=0&&c.x<10&&c.y>=0&&c.y<10));
   variants.add(JSON.stringify(cells));
   if(id==='stronghold'){assert.equal(cells.filter(c=>c.scene.kind==='end_portal').length,1);assert.equal(cells.filter(c=>c.scene.kind==='end_frame').length,8);assert.equal(cells.filter(c=>c.scene.kind==='enchanting_table').length,1);}
   if(id==='amethyst_geode'){const nodes=cells.filter(c=>c.scene.renewable);assert.equal(nodes.length,4);assert.ok(nodes.every(c=>c.scene.protected&&!c.scene.allowsTools&&c.scene.readyAt===NOW));}
  }
  assert.ok(variants.size>=12,id+' should have visibly different arrangements');
 }
});

test('all five mine routes contain connected visible bends with reciprocal rail sockets',()=>{
 const variants=new Set(),orientations=new Set();let loops=0;
 for(let seed=0;seed<500;seed++){
  const path=createMinecartTrack(10,seed);variants.add(path[0].variant);if(path[0].trackLoop)loops++;
  assert.ok(path.some(t=>t.orientation.includes('-')),'a new mine route must actually use curved rails');
  assert.equal(new Set(path.map(t=>t.x+':'+t.y)).size,path.length);
  for(let i=0;i<path.length;i++){
   const a=path[i],b=path[i+1]||(a.trackLoop?path[0]:null);orientations.add(a.orientation);
   assert.equal(a.trackIndex,i);assert.equal(a.trackLength,path.length);assert.equal(a.connections.length,2);
   if(!b)continue;assert.ok(adjacent(a,b));
   const direction=Object.keys(delta).find(key=>a.x+delta[key][0]===b.x&&a.y+delta[key][1]===b.y);
   assert.ok(a.connections.includes(direction));assert.ok(b.connections.includes(opposite[direction]));
  }
  const scene=createStructureScene('mineshaft',10,NOW,seed),rails=scene.filter(c=>['rail','minecart'].includes(c.scene.kind));
  assert.equal(rails.length,path.length);assert.equal(rails.filter(c=>c.scene.cartSpawn).length,1);
  for(const cell of rails){const track=path[cell.scene.trackIndex];assert.equal(cell.x,track.x);assert.equal(cell.y,track.y);assert.equal(cell.scene.orientation,track.orientation);}
 }
 assert.equal(variants.size,5);assert.ok(loops>30&&loops<180);
 assert.deepEqual([...orientations].sort(),['horizontal','vertical','north-east','north-west','south-east','south-west'].sort());
});

test('the region saves its actual layout seed and reloads without rerolling architecture',()=>{
 const world=createWorld({id:'layout-persistence',seed:2513,now:NOW});
 const def=STRUCTURES.find(s=>s.id==='mineshaft');
 const region=generateRegion(world,{gx:0,gy:1,depth:1,forceStratum:'middle',forceStructure:def},NOW);
 assert.ok(Number.isSafeInteger(region.layoutSeed));
 const expected=createStructureScene('mineshaft',10,NOW,region.layoutSeed);
 for(const cell of expected)assert.deepEqual(region.tiles[cell.y*10+cell.x].scene,cell.scene);
 const saved=JSON.parse(JSON.stringify(world)),before=JSON.stringify(saved.regions[region.id].tiles);
 migrateWorld(saved,NOW+10000);
 assert.equal(JSON.stringify(saved.regions[region.id].tiles),before);
 const projected=view(saved,null,NOW+10000).worldRegions.find(r=>r.id===region.id);
 assert.equal(projected.layoutSeed,region.layoutSeed);
 assert.ok(projected.carts.length);assert.ok(projected.tiles.some(t=>t.scene?.orientation?.includes('-')));
});

test('every procedural floor and decoration resolves to a bundled original texture',()=>{
 const manifest=JSON.parse(readFileSync(new URL('../public/assets/minecraft/manifest.json',import.meta.url),'utf8')).gameTextures;
 for(const id of [...STRUCTURE_TOUR_IDS,'end_altar'])for(let seed=0;seed<50;seed++)for(const {scene}of createStructureScene(id,10,NOW,seed)){
  assert.ok(manifest[scene.floor],id+' floor '+scene.floor);
  if(scene.decoration)assert.ok(manifest[scene.decoration],id+' decoration '+scene.decoration);
 }
 assert.ok(manifest.rail_corner,'curved track is bundled rather than a missing placeholder');
});
