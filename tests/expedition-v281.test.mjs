import test from 'node:test';
import assert from 'node:assert/strict';
import {act,createWorld,generateRegion,join,view} from '../game/engine.mjs';
import {BIOMES,MINING_MS,PICKS,PLACEABLE_ITEMS,STRUCTURES} from '../game/config.mjs';
import {rollCargo,rollHaul} from '../game/rail-network.mjs';
import {refillSlots} from '../components/game/inventory-model.mjs';
import {tileLayers} from '../components/game/tile-layers.mjs';
import manifest from '../public/assets/minecraft/manifest.json' with {type:'json'};

const now=1861000000000;
function setup(){
 const w=createWorld({now,seed:281}),p=join(w,{id:'a',name:'回声矿工'},now),r=w.regions[p.regionId];
 r.lavaFields=[];r.pearlCount=5;
 for(const t of r.tiles)Object.assign(t,{outcome:{kind:'water'},secondaryTnt:null,bonusItems:[]});
 const run=(a,ms=0)=>act(w,p.id,a,now+ms);
 const dig=i=>run({type:'mine',x:i,y:0},i*MINING_MS);
 return {w,p,r,run,dig};
}
test('overlapping pots take 1, 2, 2, 1 independent tools, and a lily pool cures all pending hits',()=>{
 for(const cure of [true,false]){
  const {p,r,dig}=setup();
  for(const t of p.tools)t.durability=30;
  r.tiles[0].outcome=r.tiles[1].outcome={kind:'poison_pot'};
  if(cure)r.tiles[2].outcome={kind:'swamp'};
  const left=cure?[11,9,9,9,9]:[11,9,7,6,6];
  for(const [i,count]of left.entries()){
   dig(i);assert.equal(p.tools.length,count);
   assert.ok(p.tools.some(t=>t.id===p.equippedToolId));
  }
  assert.equal(p.poisonSteps,0);
 }
});
test('a rejected use_item during a reveal cannot change the hand or consume a charge',()=>{
 const {p,r,dig,run}=setup();
 dig(0);
 const hand=p.equippedToolId,other=p.tools[1];
 assert.throws(()=>run({type:'use_item',item:other.type,toolId:other.id,x:1,y:0},MINING_MS-1),/结算/);
 assert.equal(p.equippedToolId,hand);assert.equal(other.durability,PICKS[other.type].durability);
 assert.equal(r.tiles[1].dug,false);
});
test('pinned hand skips gaps without duplicating the replacement or changing intact pins',()=>{
 const ref=(id,item='stone_pickaxe')=>({kind:'tool',id,item});
 const slots=[ref('old'),ref('d','diamond_pickaxe'),ref('wood','wood_pickaxe'),ref('lost'),null];
 const tools=[{id:'wood',type:'wood_pickaxe'},{id:'d',type:'diamond_pickaxe'},{id:'s',type:'stone_pickaxe'}];
 const self={tools,equippedToolId:'d'};
 const next=refillSlots(slots,0,self);
 assert.deepEqual(next.map(r=>r?.id),['d','s','wood','lost',undefined]);
 assert.equal(refillSlots(next,0,self),next);assert.equal(slots[0].id,'old');
});
test('old discovered diamonds do not bypass the fourth layer and Nether discoveries unlock the recipe',()=>{
 const {w,p,run}=setup();p.inventory.diamond=4;p.progression.recipes.diamond_pickaxe=true;
 const old=view(w,p.id,now);
 assert.ok(!old.catalog.some(e=>['diamond','diamond_pickaxe'].includes(e.id)));
 assert.ok(!old.recipes.some(e=>e.id==='diamond_pickaxe'));
 assert.throws(()=>run({type:'buy',item:'diamond'}));
 assert.throws(()=>run({type:'craft',item:'diamond_pickaxe'}));
 p.netherUnlocked=true;
 run({type:'craft',item:'diamond_pickaxe'});
 assert.equal(p.inventory.diamond,2);
});
test('azaleas supply wood and a torch, resonance regrows harvested nodes only',()=>{
 const {w,p,r,dig,run}=setup();
 r.tiles[0].outcome={kind:'flowering_azalea'};dig(0);
 assert.ok(p.inventory.stick>=8&&p.inventory.stick<=10);assert.equal(p.inventory.torch,5);
 const cave=generateRegion(w,{depth:1,gy:1,forceStructure:STRUCTURES.find(s=>s.id==='amethyst_geode')},now);
 p.regionId=cave.id;cave.lavaFields=[];cave.pearlCount=5;
 p.tools[0].type='iron_pickaxe';p.tools[0].durability=2;
 const node=cave.tiles.find(t=>t.scene?.renewable),target=cave.tiles.find(t=>!t.dug&&!t.bedrock);
 const harvest={type:'harvest',x:node.x,y:node.y};
 run(harvest,1100);assert.throws(()=>run(harvest,1200),/生长/);
 target.outcome={kind:'resonant_amethyst'};target.secondaryTnt=null;
 run({type:'mine',x:target.x,y:target.y},1300);
 assert.equal(node.scene.readyAt,now+1300);run(harvest,1400);
 assert.equal(node.scene.harvests,2);
});
test('natural discoveries stay in their habitat and generated ordinary jackpots beat cart odds',()=>{
 const {w}=setup();let flowers=0,crystals=0,jackpots=0,tiles=0;
 for(let i=0;i<240;i++){
  const geode=i%3===0,depth=geode?1:0;
  const area=generateRegion(w,{depth,gy:depth,gx:i+1,forceBiome:geode?null:BIOMES.shallow.find(b=>b.id===(i%3===1?'swamp':'surface')),forceStructure:geode?STRUCTURES.find(s=>s.id==='amethyst_geode'):false},now);
  for(const t of area.tiles){
   if(!t.outcome)continue;
   tiles++;
   if(t.outcome.kind==='flowering_azalea'){assert.ok(['swamp','lush_caves'].includes(area.biome.id));flowers++;}
   if(t.outcome.kind==='resonant_amethyst'){assert.ok(geode);crystals++;}
   if(t.outcome.jackpot)jackpots++;
  }
 }
 let rewards=0,max=0;
 for(let i=0;i<10000;i++){
  if(rollCargo(()=>i/10000)==='reward')rewards++;
  if(rollHaul(()=>i/10000).emeralds===5000)max++;
 }
 assert.ok(flowers>0&&crystals>0);
 assert.equal(rewards,500);assert.equal(max,1);assert.ok(jackpots/tiles>rewards*max/1e8);
});
test('all placed blocks have a block texture, conceal a web and restore its receipt on removal',()=>{
 const {p,r,run}=setup(),t=r.tiles[0];
 t.dug=true;t.revealed={kind:'web',expired:true,collection:{claimed:true}};
 for(const item of [...PLACEABLE_ITEMS,'redstone_block']){
  const texture=manifest.gameTextures[item];
  assert.match(texture.blockUrl||texture.url,/\/blocks\//,item);
  if(['rail','detector','obsidian','redstone_block'].includes(item))continue;
  p.inventory[item]=1;
  run({type:'place',item,x:0,y:0});
  assert.deepEqual(tileLayers(t),{block:item,portalBlock:null,obscured:true});
  run({type:'retrieve',x:0,y:0});assert.equal(tileLayers(t).obscured,false);
  assert.equal(t.revealed.collection.claimed,true);assert.equal(p.inventory[item],1);
 }
 for(const k of ['blocks','devices','rails','burnedPoweredRails']){
  const network={blocks:{},devices:{},rails:{},burnedPoweredRails:{}};
  network[k]['0:0']={};assert.equal(tileLayers(t,network).obscured,true);
 }
});
