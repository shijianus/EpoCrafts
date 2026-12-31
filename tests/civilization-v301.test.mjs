import test from 'node:test';
import assert from 'node:assert/strict';
import {createWorld,join,act,tick,view,generateRegion} from '../game/engine.mjs';
import {DAY,START_BALANCE,CART_STEP_MS,PICKS} from '../game/config.mjs';
import {gameDurationMs} from '../game/time.mjs';
import {recordContribution} from '../game/contributions.mjs';
import {normalizeOrigins} from '../game/progression.mjs';
import {splitWorld} from '../game/storage.mjs';

const NOW=1_800_000_000_000;
function fixture(seed=301){
 const w=createWorld({now:NOW,seed,id:`civilization-${seed}`}),p=join(w,{id:'farmer',name:'农夫小麦'},NOW);
 let now=NOW;
 return {w,p,at:value=>{now=value;},camp:(operation,extra={})=>act(w,p.id,{type:'camp',operation,...extra},now),action:a=>act(w,p.id,a,now),state:()=>view(w,p.id,now)};
}
const tile=(c,x,y)=>c.plots[y*8+x];
function grant(p,bundle){for(const [id,n]of Object.entries(bundle))p.inventory[id]=(p.inventory[id]||0)+n;}

test('new rounds have one finite shared camp; repeat join and views never replenish it',()=>{
 const f=fixture();assert.equal(f.state().version,'3.0.1');assert.equal(f.state().camp.plots.length,48);
 f.camp('withdraw',{item:'oak_log',quantity:8});
 join(f.w,{id:'friend',name:'建造队友'},NOW+1);join(f.w,{id:f.p.id,name:f.p.name},NOW+2);
 assert.equal(f.w.camp.stock.inventory.oak_log,0);assert.equal(f.p.inventory.oak_log,8);
 assert.equal(f.state().camp.participation.score,0);
 assert.equal(Object.values(f.w.regions).length,1);assert.equal(f.state().region.tiles.length,100);
});

test('failed camp actions are atomic and reject prototype names, fractional amounts and coordinates',()=>{
 const f=fixture(),before=structuredClone({camp:f.w.camp,inventory:f.p.inventory});
 for(const args of [
  ['build',{item:'__proto__',x:0,y:1}],['build',{item:'furnace',x:99,y:1}],
  ['withdraw',{item:'oak_log',quantity:1.2}],['withdraw',{item:'oak_log',quantity:100}],
  ['make',{recipeId:'planks',quantity:3}],['build',{item:'anvil',x:0,y:1}],
  ['withdraw',{item:'__proto__',quantity:1}],['make',{recipeId:'planks',source:'spoof'}],
 ])assert.throws(()=>f.camp(...args));
 assert.deepEqual({camp:f.w.camp,inventory:f.p.inventory},before);
});

test('a zero-mining farmer can bootstrap production, qualify and receive a fixed settlement',()=>{
 const f=fixture();
 for(const [item,quantity]of Object.entries({oak_log:1,dirt:6,wheat_seeds:3}))f.camp('withdraw',{item,quantity});
 f.camp('make',{recipeId:'planks'});f.camp('build',{item:'crafting_table',x:4,y:2});
 const plots=[[2,2],[2,3],[3,3]];
 for(const [x,y]of plots){f.camp('build',{item:'farmland',x,y});f.camp('plant',{x,y});}
 assert.equal(f.state().camp.participation.score,0,'placements are not contribution');
 assert.throws(()=>f.camp('harvest',{x:2,y:2}),/没成熟/);
 f.at(NOW+gameDurationMs(90_000)+1);
 for(const [x,y]of plots)f.camp('harvest',{x,y});
 f.camp('make',{recipeId:'bread',quantity:3});
 assert.equal(f.p.mined,0);assert.equal(f.p.inventory.bread,3);
 assert.ok(f.state().camp.participation.eligible);assert.ok(f.state().camp.participation.score>=10);
 tick(f.w,NOW+DAY+1);
 assert.equal(f.p.settlement.mined,0);assert.equal(f.p.settlement.rewardPoints,START_BALANCE);
 assert.equal(f.p.settlement.payoutStatus,'final');
 const paid=structuredClone(f.p.settlement);tick(f.w,NOW+DAY+2);assert.deepEqual(f.p.settlement,paid);
});

test('deposits, withdrawals and repeated placement do not grant participation',()=>{
 const f=fixture();grant(f.p,{oak_planks:8,stone:8});f.camp('build',{item:'shared_chest',x:4,y:1});
 for(let n=0;n<10;n++){f.camp('deposit',{item:'stone',quantity:1});f.camp('withdraw',{item:'stone',quantity:1});}
 assert.equal(f.state().camp.participation.score,0);
});

test('hydrated lit crops mature sooner than dry dark crops and cannot be harvested twice',()=>{
 const f=fixture();grant(f.p,{dirt:4,wheat_seeds:2});
 for(const [x,y]of [[2,2],[7,5]]){f.camp('build',{item:'farmland',x,y});f.camp('plant',{x,y});}
 assert.ok(tile(f.w.camp,2,2).crop.readyAt<tile(f.w.camp,7,5).crop.readyAt);
 f.at(tile(f.w.camp,2,2).crop.readyAt);f.camp('harvest',{x:2,y:2});
 assert.throws(()=>f.camp('harvest',{x:2,y:2}));assert.throws(()=>f.camp('harvest',{x:7,y:5}));
 assert.equal(f.p.inventory.wheat,3);assert.equal(f.p.inventory.wheat_seeds,2);
});

test('forestry supplies the materials for real timed fishing and cooking',()=>{
 const f=fixture();grant(f.p,{oak_planks:4});f.camp('build',{item:'crafting_table',x:4,y:2});
 f.camp('harvest',{x:0,y:0});f.camp('harvest',{x:7,y:0});
 f.camp('make',{recipeId:'rod'});f.camp('fish',{x:1,y:2});
 assert.throws(()=>f.camp('fish',{x:1,y:2}),/还没动/);assert.equal(f.p.inventory.raw_fish||0,0);
 f.at(f.p.fishing.biteAt);f.camp('fish',{x:1,y:2});assert.equal(f.p.inventory.raw_fish,1);
 f.camp('fish',{x:1,y:2});assert.equal(f.p.inventory.raw_fish,1,'a second click starts a new cast');
 f.at(f.p.fishing.expiresAt+1);f.camp('fish',{x:1,y:2});assert.equal(f.p.inventory.raw_fish,1,'expired bites never pay');
});

test('furnace consumes exact input and fuel once; hopper delivers only through adjacent shared storage',()=>{
 const f=fixture();grant(f.p,{cobblestone:8,oak_planks:8,iron:5,redstone:2,sand:3,coal:1});
 f.camp('build',{item:'furnace',x:4,y:1});f.camp('build',{item:'hopper',x:5,y:1});f.camp('build',{item:'shared_chest',x:6,y:1});
 f.camp('smelt',{x:4,y:1,recipeId:'glass',quantity:3});assert.equal(f.p.inventory.sand,0);assert.equal(f.p.inventory.coal,3,'starter player coal was 3 before the granted fuel');
 const at=tile(f.w.camp,4,1).job.readyAt;tick(f.w,at-1);assert.equal(f.w.camp.stock.inventory.glass||0,0);
 tick(f.w,at);assert.equal(f.w.camp.stock.inventory.glass,3);assert.equal(tile(f.w.camp,4,1).job,null);
 tick(f.w,at);tick(f.w,at+1);assert.equal(f.w.camp.stock.inventory.glass,3);
 assert.ok(f.p.contributions.roles.building>=6);assert.equal(f.p.contributions.roles.processing,3);
 assert.throws(()=>f.camp('collect',{x:4,y:1}),/已经/);
});

test('a distant warehouse does not teleport furnace output; all players can collect a finished batch once',()=>{
 const f=fixture();grant(f.p,{cobblestone:8,oak_planks:8,sand:1});
 f.camp('build',{item:'furnace',x:4,y:1});f.camp('build',{item:'shared_chest',x:0,y:5});
 f.camp('smelt',{x:4,y:1,recipeId:'glass'});const at=tile(f.w.camp,4,1).job.readyAt;f.at(at);tick(f.w,at);
 assert.equal(f.w.camp.stock.inventory.glass||0,0);
 const q=join(f.w,{id:'collector',name:'物流小队'},at);
 act(f.w,q.id,{type:'camp',operation:'collect',x:4,y:1},at);
 assert.equal(q.inventory.glass,1);assert.throws(()=>f.camp('collect',{x:4,y:1}));
});

test('anvil repairs an existing enchanted tool with same-material input',()=>{
 const f=fixture();grant(f.p,{iron:7,stone:4});f.camp('build',{item:'anvil',x:4,y:1});
 const t={id:'remembered-pick',type:'iron_pickaxe',durability:1,maxDurability:2,enchants:{unbreaking:1}};f.p.tools.push(t);
 f.camp('repair',{toolId:t.id});const repaired=f.p.tools.find(v=>v.id===t.id);
 assert.equal(repaired.durability,2);assert.deepEqual(repaired.enchants,{unbreaking:1});assert.equal(f.p.inventory.iron,0);
 const before=structuredClone(f.p.inventory);assert.throws(()=>f.camp('repair',{toolId:t.id}),/已满/);assert.deepEqual(f.p.inventory,before);
});

test('food has finite charges and credits its producer only when another player consumes it',()=>{
 const f=fixture();grant(f.p,{oak_planks:12,wheat:3});f.camp('build',{item:'crafting_table',x:4,y:1});f.camp('build',{item:'shared_chest',x:5,y:1});
 f.camp('make',{recipeId:'bread'});f.camp('deposit',{item:'bread',quantity:1});
 const q=join(f.w,{id:'fed',name:'前线矿工'},NOW);
 act(f.w,q.id,{type:'camp',operation:'withdraw',item:'bread',quantity:1},NOW);
 assert.equal(f.p.contributions.roles.supply||0,0);
 act(f.w,q.id,{type:'camp',operation:'eat',item:'bread'},NOW);
 assert.equal(q.provisions.charges,3);assert.equal(f.p.contributions.roles.supply,2);
 assert.throws(()=>act(f.w,q.id,{type:'camp',operation:'eat',item:'bread'},NOW),/尚未用完/);
});

test('manufactured blocks retain shallow provenance through warehouse, placement and market delivery',()=>{
 const f=fixture();grant(f.p,{oak_planks:12,stone:4});f.p.materialOrigins={stone:{shallow:4}};
 f.camp('build',{item:'crafting_table',x:4,y:1});f.camp('build',{item:'shared_chest',x:5,y:1});f.camp('make',{recipeId:'bricks'});
 assert.deepEqual(normalizeOrigins(f.p,'stone_bricks'),{shallow:4});
 f.camp('deposit',{item:'stone_bricks',quantity:4});f.camp('withdraw',{item:'stone_bricks',quantity:4});
 assert.equal(normalizeOrigins(f.p,'stone_bricks').shallow,4);assert.equal(normalizeOrigins(f.p,'stone_bricks').deep||0,0);
 const r=f.w.regions[f.p.regionId],t=r.tiles[0];Object.assign(t,{dug:true,scene:null,lava:null,revealed:{kind:'empty'}});
 f.action({type:'place',item:'stone_bricks',x:0,y:0});f.action({type:'retrieve',x:0,y:0});
 assert.equal(normalizeOrigins(f.p,'stone_bricks').shallow,4);
});

test('player cargo carts use shaped current rails and preserve source tiers on unload',()=>{
 const f=fixture(),r=f.w.regions[f.p.regionId];r.lavaFields=[];grant(f.p,{rail:3,minecart:1,stone:4});f.p.materialOrigins={stone:{shallow:4}};
 for(let x=0;x<3;x++){Object.assign(r.tiles[10+x],{dug:true,scene:null,lava:null,torch:null,revealed:{kind:'empty'}});f.action({type:'place',item:'rail',x,y:1,shape:'EW'});}
 f.action({type:'place',item:'minecart',x:0,y:1});const id=r.carts[0].id;
 f.action({type:'cart',mode:'load',cartId:id,item:'stone',quantity:4});f.action({type:'cart',mode:'start',cartId:id});
 f.at(NOW+CART_STEP_MS*3);tick(f.w,NOW+CART_STEP_MS*3);assert.equal(r.carts[0].x,2);
 f.action({type:'cart',mode:'unload',cartId:id,item:'stone',quantity:4});assert.equal(f.p.inventory.stone,4);
 assert.equal(normalizeOrigins(f.p,'stone').shallow,4);assert.equal(f.p.contributions.roles.logistics,2);
 assert.equal(r.railNetwork.freightOnly,true);assert.equal(r.railNetwork.cart,null);
});

test('nether emergency engineering guarantees a third area for 1000 seeded fresh worlds',()=>{
 for(let seed=1;seed<=1000;seed++){
  const f=fixture(seed),r=generateRegion(f.w,{dimension:'nether',gx:0,gy:0,depth:2,forceStructure:false},NOW);
  f.p.regionId=r.id;f.p.netherUnlocked=true;
  for(let n=0;n<2;n++){
   for(const v of Object.values(f.w.regions).filter(r=>r.dimension==='nether')){for(const t of v.tiles){if(!t.bedrock&&!t.scene)t.dug=true;}v.dug=v.total;}
   const current=f.w.regions[f.p.regionId],status=f.state().frontier;
   assert.equal(status.emergency,true);const direction=status.directions.find(d=>d.available).id;
   const old=new Set(Object.keys(f.w.regions));f.action({type:'excavate',direction});
   const next=Object.values(f.w.regions).find(r=>!old.has(r.id));assert.equal(next.dimension,'nether');f.p.regionId=next.id;
   assert.notEqual(next.id,current.id);
  }
  assert.equal(Object.values(f.w.regions).filter(r=>r.dimension==='nether').length,3);
 }
});

test('engineering rejects locked regions and used directions, and freezes after dragon victory',()=>{
 const f=fixture(),r=f.w.regions[f.p.regionId];r.dug=8;grant(f.p,{stone:16});
 f.action({type:'excavate',direction:'left'});assert.equal(f.p.inventory.stone,8);
 assert.throws(()=>f.action({type:'excavate',direction:'left'}));r.locked=true;
 assert.throws(()=>f.action({type:'excavate',direction:'right'}));r.locked=false;f.w.dragon.defeatedAt=NOW;
 assert.equal(f.state().frontier,null);assert.throws(()=>f.action({type:'excavate',direction:'right'}));
});

test('piglin trade guarantees pearls within four trades and an eye consumes pearl plus powder once',()=>{
 const f=fixture(),r=generateRegion(f.w,{dimension:'nether',gx:0,gy:0,depth:2,forceStructure:false},NOW);
 f.p.regionId=r.id;f.p.netherUnlocked=true;grant(f.p,{gold:4,blaze_powder:1});
 for(let i=0;i<4;i++)f.action({type:'barter'});
 assert.equal(f.p.inventory.gold,0);assert.equal(f.p.inventory.ender_pearl,3);
 f.action({type:'contribute_eye'});assert.equal(f.w.endGate.eyes,1);assert.equal(f.p.inventory.blaze_powder,0);
 assert.throws(()=>f.action({type:'contribute_eye'}));assert.equal(f.w.endGate.eyes,1);
});

test('contribution receipts cannot be repeated or exceed the server category cap',()=>{
 const f=fixture();for(let i=0;i<100;i++)recordContribution(f.w,f.p,'same-outcome','supply',2,NOW);
 assert.equal(f.p.contributions.score,2);
 for(let i=0;i<100;i++)recordContribution(f.w,f.p,`different-${i}`,'supply',2,NOW);
 assert.equal(f.p.contributions.score,20);assert.ok(Object.keys(f.p.contributions.receipts).length<=10);
});

test('shared camp survives storage splitting; guest view never includes private food provenance or contributions',()=>{
 const f=fixture();recordContribution(f.w,f.p,'private','building',2,NOW);
 const saved=JSON.parse(splitWorld(f.w).meta);assert.equal(saved.camp.plots.length,48);
 const guest=view(f.w,null,NOW),json=JSON.stringify(guest);
 assert.equal(guest.self,null);assert.equal(guest.camp.participation.score,0);assert.ok(!json.includes('"receipts"'));assert.ok(!json.includes('"foodLots"'));
 const legacy=createWorld({now:NOW,policyVersion:'2.5.2'});assert.equal(view(legacy,null,NOW).camp,null);
});

test('new support players can continue with zero tools while historical worlds keep exhaustion rules',()=>{
 const f=fixture();f.p.tools=[];f.p.inventory={};f.p.balance=100;tick(f.w,NOW+1);assert.equal(f.p.status,'active');
 const old=createWorld({now:NOW,policyVersion:'2.5.2'}),p=join(old,{id:'old',name:'旧版矿工'},NOW);p.tools=[];p.inventory={};p.balance=100;
 tick(old,NOW+1);assert.equal(p.status,'settled');assert.equal(PICKS.wood_pickaxe.durability,2);
});

test('flowing lava cannot be bottled as new sources and taking the source retires the whole spill',()=>{
 const f=fixture(),r=generateRegion(f.w,{gx:0,gy:3,depth:3,forceStructure:false},NOW);
 f.p.regionId=r.id;f.p.inventory.bucket=1;
 for(const t of r.tiles)Object.assign(t,{dug:true,scene:null,portal:null,deployment:null,torch:null,trap:null,lava:null,revealed:{kind:'empty'}});
 r.lavaFields=[{id:'finite-source',x:2,y:2,cells:[22,23],revealed:true,base:{kind:'lava'}}];
 r.tiles[22].lava={sourceId:'finite-source'};r.tiles[22].revealed={kind:'lava'};
 r.tiles[23].lava={sourceId:'finite-source'};
 assert.throws(()=>f.action({type:'bucket',x:3,y:2}),/流动岩浆/);assert.equal(f.p.bucketContent,null);
 f.action({type:'bucket',x:2,y:2});assert.equal(f.p.bucketContent,'lava');assert.equal(r.tiles[23].lava,null);assert.equal(r.lavaFields.length,0);
 f.action({type:'bucket',x:5,y:5});f.p.bucketContent='water';f.action({type:'bucket',x:5,y:5});
 assert.equal(f.p.inventory.obsidian,1);assert.equal(f.p.bucketContent,null);
 assert.throws(()=>f.action({type:'bucket',x:5,y:5}),/可见的水或岩浆/);assert.equal(f.p.inventory.obsidian,1);
});
