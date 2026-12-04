import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {createStructureScene,STRUCTURE_TOUR_IDS} from '../game/structures.mjs';
import {createWorld,generateRegion,migrateWorld,view} from './helpers/legacy-engine.mjs';
import {STRUCTURES} from '../game/config.mjs';
import {railConnections} from '../game/transport.mjs';
const NOW=1795400000000;
const delta={N:[0,-1],E:[1,0],S:[0,1],W:[-1,0]},opposite={N:'S',E:'W',S:'N',W:'E'};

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

test('string seeds create distinct spatial layouts without relying on metadata or array order',()=>{
 for(const id of STRUCTURE_TOUR_IDS){
  const signatures=new Set();
  for(let index=0;index<32;index++){
   const seed=`layout-${index}`,cells=createStructureScene(id,10,NOW,seed);
   assert.deepEqual(cells,createStructureScene(id,10,NOW,seed));
   assert.ok(cells.length>=8&&cells.length<70);assert.equal(new Set(cells.map(c=>`${c.x}:${c.y}`)).size,cells.length);
   for(const {x,y,scene}of cells){assert.ok(Number.isInteger(x)&&Number.isInteger(y)&&x>=0&&y>=0&&x<10&&y<10);assert.ok(scene.floor);if(scene.renewable){assert.equal(scene.protected,true);assert.equal(scene.allowsTools,false);}}
   signatures.add(JSON.stringify(cells.map(c=>[c.x,c.y,c.scene.kind]).sort((a,b)=>a[1]-b[1]||a[0]-b[0])));
   if(id==='stronghold'){assert.equal(cells.filter(c=>c.scene.kind==='end_portal').length,1);assert.equal(cells.filter(c=>c.scene.kind==='end_frame').length,8);assert.equal(cells.filter(c=>c.scene.kind==='enchanting_table').length,1);}
  }
  assert.ok(signatures.size>=8,`${id} retains at least eight spatially distinct string-seeded layouts`);
 }
});

test('legacy straight tracks remain fully connected when read without rewriting their scenery',()=>{
 const region={size:10,tiles:Array.from({length:100},(_,i)=>({x:i%10,y:Math.floor(i/10),dug:Math.floor(i/10)===4,bedrock:false,lava:null,portal:null,deployment:null,revealed:null}))};
 for(let x=0;x<10;x++)region.tiles[40+x].scene={kind:x===7?'minecart':'rail',floor:'oak_planks',decoration:x===7?'minecart':'rail',orientation:'horizontal',protected:false,allowsTools:true};
 const before=structuredClone(region);
 for(let x=0;x<10;x++)assert.deepEqual(railConnections(region,region.tiles[40+x]),x===0?['E']:x===9?['W']:['E','W']);
 assert.deepEqual(region,before,'reading legacy geometry never changes coordinates, decorations or receipts');
});

test('seeded mine routes have real reciprocal bends, loops, branches and connected rail floors',()=>{
 const orientations=new Set();let loops=0,branches=0,ends=0;
 for(let seed=1;seed<=500;seed++){
  const scene=createStructureScene('mineshaft',10,NOW,seed),rails=scene.filter(c=>['rail','minecart'].includes(c.scene.kind));
  const byCell=new Map(rails.map(c=>[c.x+':'+c.y,c]));
  assert.equal(rails.filter(c=>c.scene.decoration==='minecart').length,1);
  assert.ok(rails.some(c=>['ne','nw','se','sw'].includes(c.scene.orientation)),'each new mine uses the bundled curved rail');
  for(const cell of rails){
   const connections=cell.scene.connections;orientations.add(cell.scene.orientation);
   assert.deepEqual(connections,Object.keys(delta).filter(d=>byCell.has((cell.x+delta[d][0])+':'+(cell.y+delta[d][1]))),'rail sockets match real adjacent floor cells');
   assert.ok(!cell.scene.protected&&cell.scene.allowsTools);
   for(const direction of connections){const next=byCell.get((cell.x+delta[direction][0])+':'+(cell.y+delta[direction][1]));assert.ok(next.scene.connections.includes(opposite[direction]));}
  }
  const seen=new Set(),queue=[rails[0]];
  while(queue.length){const cell=queue.shift(),key=cell.x+':'+cell.y;if(seen.has(key))continue;seen.add(key);for(const d of cell.scene.connections)queue.push(byCell.get((cell.x+delta[d][0])+':'+(cell.y+delta[d][1])));}
  assert.equal(seen.size,rails.length,'no disconnected decorative track');
  if(rails.reduce((n,c)=>n+c.scene.connections.length,0)/2>=rails.length)loops++;
  if(rails.some(c=>c.scene.connections.length>2))branches++;
  if(rails.some(c=>c.scene.connections.length===1))ends++;
 }
 assert.ok(loops>50&&loops<450,'both open routes and closed loops occur');
 assert.ok(branches>50&&ends>50,'branching and terminating routes are both usable');
 assert.deepEqual([...orientations].sort(),['horizontal','vertical','ne','nw','se','sw','junction'].sort());
});

test('the region saves its actual layout seed and reloads without rerolling architecture',()=>{
 const world=createWorld({id:'layout-persistence',seed:2513,now:NOW});
 const def=STRUCTURES.find(s=>s.id==='mineshaft');
 const region=generateRegion(world,{gx:0,gy:1,depth:1,forceStratum:'middle',forceStructure:def},NOW);
 assert.ok(Number.isSafeInteger(region.layoutSeed));
 const expected=createStructureScene('mineshaft',10,NOW,region.layoutSeed);
 const spawn=expected.find(cell=>cell.scene.decoration==='minecart');
 assert.equal(region.carts.length,1);assert.deepEqual([region.carts[0].x,region.carts[0].y],[spawn.x,spawn.y]);
 for(const cell of expected){const scene={...cell.scene};if(scene.decoration==='minecart'){scene.kind='rail';delete scene.decoration;}assert.deepEqual(region.tiles[cell.y*10+cell.x].scene,scene);}
 const saved=JSON.parse(JSON.stringify(world)),before=JSON.stringify(saved.regions[region.id].tiles);
 migrateWorld(saved,NOW+10000);
 assert.equal(JSON.stringify(saved.regions[region.id].tiles),before);
 const projected=view(saved,null,NOW+10000).worldRegions.find(r=>r.id===region.id);
 assert.equal(projected.layoutSeed,region.layoutSeed);
 assert.ok(projected.carts.length);assert.ok(projected.tiles.some(t=>['ne','nw','se','sw'].includes(t.rail?.orientation)));
 assert.deepEqual(saved.regions[region.id].carts,region.carts,'reload keeps the physical cart at its saved location');
});

test('every procedural floor and decoration resolves to a bundled original texture',()=>{
 const manifest=JSON.parse(readFileSync(new URL('../public/assets/minecraft/manifest.json',import.meta.url),'utf8')).gameTextures;
 for(const id of [...STRUCTURE_TOUR_IDS,'end_altar'])for(let seed=0;seed<50;seed++)for(const {scene}of createStructureScene(id,10,NOW,seed)){
  assert.ok(manifest[scene.floor],id+' floor '+scene.floor);
  if(scene.decoration)assert.ok(manifest[scene.decoration],id+' decoration '+scene.decoration);
 }
 assert.ok(manifest.rail_corner,'curved track is bundled rather than a missing placeholder');
});
