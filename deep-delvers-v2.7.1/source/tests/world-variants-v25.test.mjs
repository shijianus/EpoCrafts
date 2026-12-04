import test from 'node:test';
import assert from 'node:assert/strict';
import {createStructureScene,STRUCTURE_TOUR_IDS} from '../game/structures.mjs';
import {ensureTransport,railConnections,advanceCarts} from '../game/transport.mjs';
import {CART_STEP_MS,STRUCTURES} from '../game/config.mjs';
import {createWorld,generateRegion} from './helpers/legacy-engine.mjs';
const NOW=1805976000000;
const signature=cells=>JSON.stringify([...cells].sort((a,b)=>a.y-b.y||a.x-b.x));
const regionFor=seed=>{
 const layout=createStructureScene('mineshaft',10,NOW,seed),byCell=new Map(layout.map(c=>[`${c.x}:${c.y}`,c.scene]));
 return {id:`layout-${seed}`,size:10,tiles:Array.from({length:100},(_,i)=>{
  const x=i%10,y=Math.floor(i/10),scene=byCell.get(`${x}:${y}`)||null;
  // Mirror production scenery: excavated, non-bedrock, no liquid, portal or
  // deployment covering the architectural floor. Protection stays in scene.
  return {x,y,material:'stone',scene,dug:!!scene,bedrock:false,revealed:null,lava:null,portal:null,deployment:null};
 }),carts:[]};
};
test('structure generation is reproducible and each family has multiple distinct spatial layouts',()=>{
 for(const id of STRUCTURE_TOUR_IDS){const layouts=new Set();for(let seed=1;seed<=40;seed++){
  const a=createStructureScene(id,10,NOW,seed),b=createStructureScene(id,10,NOW,seed);assert.deepEqual(a,b,`${id}/${seed}`);layouts.add(signature(a));
  assert.ok(a.length>=8&&a.length<=65,`${id} retains a useful ordinary mining area`);assert.equal(new Set(a.map(c=>`${c.x}:${c.y}`)).size,a.length);
  for(const c of a){assert.ok(c.x>=0&&c.y>=0&&c.x<10&&c.y<10);if(c.scene.protected)assert.equal(c.scene.allowsTools,false);}
 }assert.ok(layouts.size>=6,`${id} has ${layouts.size} distinct layouts`);}
});
test('all generated mine tracks form one connected traversable graph with real bends and one cart',()=>{
 for(let seed=1;seed<=80;seed++){
  const w=createWorld({now:NOW,seed,id:`v25-layout-production-${seed}`});
  const r=generateRegion(w,{gx:1,gy:1,depth:1,forceStratum:'middle',forceStructure:STRUCTURES.find(s=>s.id==='mineshaft')},NOW);
  ensureTransport(r,NOW);const rails=r.tiles.filter(t=>t.scene?.kind==='rail');assert.ok(rails.length>=20);assert.equal(r.carts.length,1);
  assert.ok(rails.every(t=>t.dug&&!t.bedrock&&!t.portal&&!t.lava&&!t.scene.protected&&t.scene.allowsTools),'production rail floors are clear, excavated and operational');
  assert.ok(rails.some(t=>['ne','nw','se','sw'].includes(t.scene.orientation)),`seed ${seed} includes a turn`);
  const seen=new Set(),queue=[rails[0]],directions={N:[0,-1],E:[1,0],S:[0,1],W:[-1,0]};
  while(queue.length){const t=queue.shift(),key=`${t.x}:${t.y}`;if(seen.has(key))continue;seen.add(key);const connections=railConnections(r,t);assert.deepEqual(t.scene.connections,connections);for(const d of connections){const [dx,dy]=directions[d];queue.push(r.tiles[(t.y+dy)*10+t.x+dx]);}}
  assert.equal(seen.size,rails.length,`seed ${seed} contains no disconnected decorative rail`);
  const cart=r.carts[0],start=[cart.x,cart.y],at=r.tiles[cart.y*10+cart.x];cart.moving=true;cart.direction=railConnections(r,at)[0];advanceCarts(r,NOW+CART_STEP_MS);assert.notDeepEqual([cart.x,cart.y],start);assert.ok(rails.some(t=>t.x===cart.x&&t.y===cart.y));
 }
});
test('layout transforms retain all renewable nodes, protected gates and enchanting functions',()=>{
 for(let seed=1;seed<=50;seed++){
  const geode=createStructureScene('amethyst_geode',10,NOW,seed),nodes=geode.filter(c=>c.scene.renewable);assert.equal(nodes.length,4);assert.ok(nodes.every(c=>c.scene.readyAt===NOW&&c.scene.protected));
  const hold=createStructureScene('stronghold',10,NOW,seed);assert.equal(hold.filter(c=>c.scene.kind==='end_portal').length,1);assert.equal(hold.filter(c=>c.scene.kind==='end_frame').length,8);assert.equal(hold.filter(c=>c.scene.kind==='enchanting_table').length,1);
 }
});
test('turning decorative carts into entities is idempotent and keeps rail placement intact',()=>{
 const r=regionFor(29),before=structuredClone(r.tiles);ensureTransport(r,NOW);const once=structuredClone(r);ensureTransport(r,NOW+1000);assert.deepEqual(r,once);
 for(let i=0;i<100;i++){const original=before[i],current=r.tiles[i];assert.equal(current.x,original.x);assert.equal(current.y,original.y);assert.equal(current.scene?.floor,original.scene?.floor);assert.equal(current.scene?.protected,original.scene?.protected);if(original.scene?.decoration!=='minecart')assert.deepEqual(current,original);}
});
