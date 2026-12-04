import test from 'node:test';
import assert from 'node:assert/strict';
import {createStructureScene,structureRailRoute,STRUCTURE_TOUR_IDS} from '../game/structures.mjs';
const NOW=Date.UTC(2026,10,23),key=t=>`${t.x}:${t.y}`;
const direction=(a,b)=>b.x>a.x?'E':b.x<a.x?'W':b.y>a.y?'S':'N';
const opposite={N:'S',S:'N',E:'W',W:'E'};

test('every architectural family varies by seed, remains reproducible and leaves mineable terrain',()=>{
 for(const id of STRUCTURE_TOUR_IDS){const signatures=new Set();for(let seed=0;seed<32;seed++){
  const a=createStructureScene(id,10,NOW,`layout-${seed}`),b=createStructureScene(id,10,NOW,`layout-${seed}`);assert.deepEqual(a,b,`${id} same seed`);assert.ok(a.length>=8&&a.length<70,`${id} retains terrain`);assert.equal(new Set(a.map(key)).size,a.length);
  for(const t of a){assert.ok(Number.isInteger(t.x)&&Number.isInteger(t.y)&&t.x>=0&&t.x<10&&t.y>=0&&t.y<10);assert.ok(t.scene.floor);if(t.scene.renewable){assert.equal(t.scene.protected,true);assert.equal(t.scene.allowsTools,false);}}
  signatures.add(JSON.stringify(a.map(t=>[t.x,t.y,t.scene.kind]).sort()));
  if(id==='stronghold'){assert.equal(a.filter(t=>t.scene.kind==='end_portal').length,1);assert.equal(a.filter(t=>t.scene.kind==='enchanting_table').length,1);assert.equal(a.filter(t=>t.scene.kind==='end_frame').length,8);}
 }assert.ok(signatures.size>=8,`${id} has ${signatures.size} real layouts`);}
});

test('every mine route has connected bends, reciprocal track ends, unique stations and no teleports',()=>{
 for(let seed=0;seed<128;seed++){
  const scene=createStructureScene('mineshaft',10,NOW,seed),route=structureRailRoute(scene),rails=new Map(scene.filter(t=>t.scene.kind==='rail').map(t=>[key(t),t.scene]));
  assert.ok(route.length>=12);assert.equal(route.length,rails.size);assert.equal(new Set(route.map(key)).size,route.length);
  assert.equal(rails.get(key(route[0])).station,'loading');const loop=!!rails.get(key(route[0])).trackLoop;assert.equal(rails.get(key(route[loop?Math.floor(route.length/2):route.length-1])).station,'unloading');
  assert.equal(scene.filter(t=>t.scene.cartStart).length,1);assert.ok([...rails.values()].filter(s=>/[-_]/.test(s.orientation)).length>=2);
  for(let i=0;i<route.length;i++){
   const current=route[i],track=rails.get(key(current));assert.equal(track.railIndex,i);assert.equal(track.railConnections.length,!loop&&(i===0||i===route.length-1)?1:2);
   if(i===route.length-1&&!loop)continue;const next=route[(i+1)%route.length],nextTrack=rails.get(key(next)),dir=direction(current,next);
   assert.equal(Math.abs(next.x-current.x)+Math.abs(next.y-current.y),1);assert.ok(track.railConnections.includes(dir));assert.ok(nextTrack.railConnections.includes(opposite[dir]));
  }
 }
});

test('legacy horizontal mineshafts still provide a full connected route without rewriting their scenery',()=>{
 const scene=Array.from({length:10},(_,x)=>({x,y:4,scene:{kind:x===7?'minecart':'rail',floor:'oak_planks',decoration:x===7?'minecart':'rail',orientation:'horizontal'}})),before=structuredClone(scene);
 assert.deepEqual(structureRailRoute(scene),Array.from({length:10},(_,x)=>({x,y:4})));assert.deepEqual(scene,before);
});
