import test from 'node:test';
import assert from 'node:assert/strict';
import {act,createWorld,generateRegion,join,migrateWorld,tick,view} from '../game/engine.mjs';
import {MINING_MS,EXPLOSION_FUSE_MS,WEB_MS,PICKS,STRUCTURES,BIOMES,CATALOG,PLACEABLE_ITEMS,RECIPES} from '../game/config.mjs';
import {applyRailAction,rollCargo,rollHaul,createRailState,publicRail,damageRails,sampleCart} from '../game/rail-network.mjs';
import {createPracticeScenario,practiceCommand,practiceProgress} from '../components/game/practice-scenarios.mjs';
import {resolveSlot} from '../components/game/inventory-model.mjs';

const now=1860000000000;
function fixture(){
 const w=createWorld({now,id:'expedition-280',seed:280});
 const p=join(w,{id:'miner',name:'探矿员'},now),r=w.regions[p.regionId];
 r.lavaFields=[];r.pearlCount=5;
 for(const t of r.tiles)Object.assign(t,{outcome:{kind:'water'},secondaryTnt:null,bonusItems:[]});
 const run=(a,at=now)=>act(w,p.id,a,at);
 const dig=(index,at=now+index*MINING_MS)=>run({type:'mine',x:index%10,y:Math.floor(index/10)},at);
 return {w,p,r,run,dig};
}
function tool(type,id,durability=1){
 return {type,id,durability,maxDurability:PICKS[type].durability,enchants:{}};
}
test('a hand-selected stone pick refills stone then diamond then wood, regardless of bag order',()=>{
 const {p,r,run,dig,w}=fixture();
 p.tools=[tool('wood_pickaxe','w',2),tool('diamond_pickaxe','d'),tool('stone_pickaxe','s2',4),tool('stone_pickaxe','s1',4)];
 r.stratum='middle';r.depth=1;
 run({type:'equip',toolId:'s1'});
 dig(0);assert.equal(p.equippedToolId,'s2');
 assert.equal(resolveSlot({kind:'tool',item:'stone_pickaxe',id:'s1'},view(w,p.id,now).self).tool.id,'s2');
 dig(1);assert.equal(p.equippedToolId,'d');
 dig(2);assert.equal(p.equippedToolId,'w');
 assert.throws(()=>dig(3),/中层/);assert.equal(p.tools[0].durability,2);
});
test('wood keeps its tier, skips unavailable types and a depleted slot follows the hand',()=>{
 const {p,dig}=fixture();
 p.tools=[tool('diamond_pickaxe','d'),tool('stone_pickaxe','s'),tool('wood_pickaxe','a'),tool('wood_pickaxe','b')];
 p.equippedToolId='a';
 for(const [i,expected]of ['b','s','d'].entries()){dig(i);assert.equal(p.equippedToolId,expected);}
});
test('a poisoned miner loses one random instance per successful opening for three hits, including the hand',()=>{
 const {p,w,r,dig,run}=fixture();
 r.tiles[0].outcome={kind:'poison_pot'};p.tools[0].durability=1;w.rng=1;
 const first=p.equippedToolId;
 dig(0);assert.equal(p.poisonSteps,2);assert.equal(p.tools.length,11);assert.notEqual(p.equippedToolId,first);
 assert.throws(()=>dig(1,now+MINING_MS-1),/结算/);assert.equal(p.poisonSteps,2);
 run({type:'equip',toolId:p.tools[3].id},now+MINING_MS-1);
 p.tools.forEach(t=>t.durability=10);
 dig(1);assert.equal(p.poisonSteps,1);assert.equal(p.tools.length,10);
 dig(2);assert.equal(p.poisonSteps,0);assert.equal(p.tools.length,9);
 dig(3);assert.equal(p.tools.length,9);
});
test('sleeping lily pool cures before the next poison tick, clears burn and cannot be covered',()=>{
 const {p,r,run,dig}=fixture();
 r.tiles[0].outcome={kind:'swamp'};p.burn={damage:123,steps:2};p.poisonSteps=2;
 const balance=p.balance;dig(0);assert.equal(p.balance,balance);
 assert.equal(p.burn,null);assert.equal(p.poisonSteps,0);assert.equal(p.inventory.stick,8);assert.equal(p.tools.length,12);
 p.inventory.detector=2;p.inventory.stone=3;
 for(const item of ['torch','detector','stone'])assert.throws(()=>run({type:'place',item,x:0,y:0}));
});
test('torch, liquid, spawner and deployment exclusions are shared, and flint can remove a foreign torch',()=>{
 const {p,r,run}=fixture();
 const target=r.tiles[0];target.dug=true;
 for(const props of [{revealed:{kind:'water'}},{lava:{}},{scene:{kind:'dungeon_core',allowsTools:true}},{deployment:{kind:'stone'}},{scene:{kind:'spawner',allowsTools:true}}]){
  Object.assign(target,props);
  assert.throws(()=>run({type:'torch',x:0,y:0}));assert.equal(p.inventory.torch,4);
  for(const key in props)delete target[key];
 }
 target.revealed={kind:'web',expired:true};target.torch={ownerId:'other'};
 p.inventory.flint=1;run({type:'ignite',x:0,y:0});
 assert.equal(target.torch,null);assert.equal(p.inventory.flint,0);assert.equal(target.revealed.kind,'web');
});
test('spider web locks only the map while trading, crafting, repair and equip remain usable',()=>{
 const {p,r,dig,run}=fixture();
 r.tiles[0].outcome={kind:'web'};dig(0);
 p.inventory.iron=3;p.armor=[{type:'iron_helmet',id:'helmet',equipped:false,durability:1}];
 run({type:'armor_equip',armorId:'helmet'});run({type:'armor_repair',armorId:'helmet'});
 run({type:'craft',item:'wood_pickaxe'});run({type:'buy',item:'coal',quantity:1});
 run({type:'equip',toolId:p.tools[1].id});assert.ok(p.armor[0].durability>1);
 assert.throws(()=>run({type:'travel',regionId:r.id}),/束缚/);assert.throws(()=>dig(1),/束缚/);
 assert.throws(()=>dig(1,now+WEB_MS-1),/束缚/);
 dig(1,now+WEB_MS);
});
test('mining is per miner, never queues another pick use, and waits for a fuse',()=>{
 const {w,p,r,dig,run}=fixture(),q=join(w,{id:'peer',name:'同伴'},now);
 const explodeAt=now+EXPLOSION_FUSE_MS;
 r.tiles[0].outcome={kind:'tnt',percent:14};dig(0);
 act(w,q.id,{type:'mine',x:1,y:0},now+10);
 assert.throws(()=>run({type:'use_item',item:'wood_pickaxe',x:2,y:0},explodeAt-1),/结算/);
 assert.equal(p.mined,1);assert.equal(r.tiles[2].dug,false);
 dig(2,explodeAt);assert.equal(w.explosions[0].status,'exploded');
 assert.throws(()=>dig(3,explodeAt+MINING_MS-1),/结算/);dig(3,explodeAt+MINING_MS);
});
test('nine actual TNT openings protect the next direct or secondary charge and retain ore',()=>{
 for(const secondary of [false,true]){
  const {p,r,dig}=fixture();p.shield=20;
  for(let i=0;i<=10;i++){
   r.tiles[i].outcome={kind:'tnt'};
   if(secondary&&i===9){r.tiles[i].outcome={kind:'iron',quantity:1};r.tiles[i].secondaryTnt={kind:'tnt'};}
   dig(i,now+EXPLOSION_FUSE_MS*i);
   assert.equal(p.tntStreak,i===9?0:i===10?1:i+1);
   assert.equal(!!r.tiles[i].revealed.eventId,i!==9);
  }
  if(secondary)assert.equal(p.inventory.iron,1);
 }
});
test('shallow and middle overworld geology excludes diamonds including private map chests and old unrevealed tiles',()=>{
 const {w,p,r,dig}=fixture();
 for(let depth=0;depth<=2;depth++)for(let i=0;i<6;i++){
  const area=generateRegion(w,{depth,gy:depth,gx:i+2,forceStructure:STRUCTURES.find(s=>s.id==='trail_ruins')},now);
  assert.equal(area.tiles.some(t=>t.outcome?.kind==='diamond'),false);
 }
 w.schemaVersion=10;r.tiles[2].outcome={kind:'diamond',quantity:2};p.inventory.diamond=3;p.inventory.redstone_block=2;
 assert.ok(migrateWorld(w,now));assert.equal(p.inventory.diamond,3);assert.equal(p.inventory.redstone,18);
 assert.equal(r.tiles[2].outcome.kind,'iron');assert.equal(migrateWorld(w,now),false);
 p.mapTarget={regionId:r.id,x:0,y:0};dig(0);assert.equal(p.chestReceipt.items.diamond,undefined);
 const deep=generateRegion(w,{depth:3,gy:3,gx:0,forceStructure:false},now);
 p.regionId=deep.id;
 assert.ok(view(w,p.id,now).recipes.some(r=>r.id==='diamond_pickaxe'));
});
test('special finds are generated only in their biomes and the swamp lesson can be completed',()=>{
 const {w}=fixture();
 for(const [stratum,biome,kind]of [['shallow','swamp','swamp'],['middle','lush_caves','glow_berries'],['middle','dripstone_caves','pointed_dripstone']]){
  const r=generateRegion(w,{forceBiome:BIOMES[stratum].find(b=>b.id===biome),depth:stratum==='middle'?1:0,forceStructure:false},now);
  assert.ok(r.tiles.some(t=>t.outcome?.kind===kind));
  assert.equal(r.tiles.some(t=>t.outcome?.kind==='swamp'),biome==='swamp');
 }
 let s=createPracticeScenario('swamp',now);
 for(const x of [3,4])s=practiceCommand(s,{type:'mine',x,y:4},s.now+1000).session;
 assert.ok(practiceProgress(s).every(step=>step.done));
});
test('a rail jackpot is rarer than a 25 emerald tile, rewards vary and no redstone block is sold or craftable',()=>{
 for(const items of [CATALOG,RECIPES])assert.ok(!items.some(v=>v.id==='redstone_block'));
 assert.ok(!PLACEABLE_ITEMS.includes('redstone_block'));
 const s=createRailState(),actor={id:'a',inventory:{redstone:99}};
 assert.throws(()=>applyRailAction(s,actor,{type:'craft',item:'redstone_block'},now));
 const variety=new Set();let max=0;
 for(let i=0;i<10000;i++){
  const haul=rollHaul(()=>i/10000);variety.add(JSON.stringify(haul.items));
  assert.ok(haul.emeralds<=5000);if(haul.emeralds===5000)max++;
 }
 assert.ok(variety.size>=10);assert.equal(max,1);
 assert.ok(Array.from({length:20},()=>rollCargo(()=>.4)).every(v=>v==='tnt'));
 const {p,r,dig}=fixture(),before=p.balance;
 r.tiles[0].outcome={kind:'emerald',jackpot:true,amount:999999};dig(0);assert.equal(p.balance-before,2500);
});
test('cart prizes stay hidden until claim and settle once, unrelated to the mining streak',()=>{
 for(const cargo of ['reward','tnt']){
  const {w,p,run}=fixture();
  const r=generateRegion(w,{depth:1,gy:1,forceStructure:STRUCTURES.find(v=>v.id==='mineshaft')},now);
  p.regionId=r.id;p.inventory.rail=5;p.tntStreak=9;
  for(const [x,y]of [[2,2],[3,4],[7,7]])run({type:'place',item:'rail',x,y});
  const s=r.railNetwork;tick(w,s.nextDepartureAt);
  const cart=s.cart;cart.cargo=cargo;cart.haul={items:{stick:1},emeralds:5000};
  assert.equal(publicRail(s).cart.haul,undefined);
  const at=cart.trajectory.segments[2].startAt+10;assert.ok(sampleCart(cart,at).x>=0);
  const before=p.balance,action={type:'rail_claim',regionId:r.id,cartId:cart.id};
  run(action,at);assert.equal(p.tntStreak,9);
  if(cargo==='reward')assert.equal(p.balance-before,5000);else assert.ok(p.balance<before);
  assert.throws(()=>run(action,at));
  damageRails(r.railNetwork,3,5,at);
  assert.equal(r.railNetwork.rails['3:5'].kind,'powered_rail');
 }
});
