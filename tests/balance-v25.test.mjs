import test from 'node:test';
import assert from 'node:assert/strict';
import {createWorld,join,act,tick,view,generateRegion} from './helpers/legacy-engine.mjs';
import {LEGACY_LAYER_TARGETS as LAYER_TARGETS,LEGACY_LAYER_SINGLE_CAPS as LAYER_SINGLE_CAPS,TNT_MINIMUMS,miningCredit,explosionCharge,LEGACY_REWARD_POLICY} from '../game/economy.mjs';
import {RECIPES,CATALOG,ACHIEVEMENTS,BIOMES} from '../game/config.mjs';

const NOW=Date.UTC(2026,10,23,18),layers=Object.keys(LAYER_TARGETS);
const descriptor=layer=>({generationVersion:7,dimension:['nether','end'].includes(layer)?layer:'overworld',stratum:layer,depth:layer==='shallow'?0:layer==='middle'?1:3});
function fixture(layer='shallow',balance=100000){
 const w=createWorld({now:NOW,seed:'balance-25-'+layer,id:'cash-test'}),p=join(w,{id:'miner',name:'谨慎矿工'},NOW);
 const r=w.regions[p.regionId];Object.assign(r,descriptor(layer),{structure:null,monsters:[],lavaFields:[],pearlCount:5,nextSpawnAt:NOW+1e9});
 for(const t of r.tiles)Object.assign(t,{bedrock:false,dug:false,scene:null,outcrop:null,torch:null,portal:null,lava:null,secondaryTnt:null,bonusItems:[],outcome:{kind:'iron',quantity:1,amount:0}});
 p.balance=balance;p.tools=[{id:'pick',type:'netherite_pickaxe',durability:1000,maxDurability:1000,enchants:{}}];p.equippedToolId='pick';p.shield=0;
 return {w,p,r};
}
function mine(f,x=0,now=NOW+1000){f.w.rng=0x12345678;return act(f.w,f.p.id,{type:'mine',x,y:0,confirm:true},now);}

test('cash curve is monotone and capped after structures, level and fortune in every layer',()=>{
 for(const layer of layers){
  const r={...descriptor(layer),structure:{bonus:1.65}},cap=LAYER_SINGLE_CAPS[layer];
  const payouts=[0,7,33,73,137,783,1691,2837,7483,11063,99999999].map(amount=>miningCredit(amount,r,{level:100,fortune:true}));
  assert.equal(payouts[0],0);assert.equal(payouts.at(-1),cap);
  for(let i=1;i<payouts.length;i++){assert.ok(payouts[i]>=payouts[i-1]);assert.ok(Number.isSafeInteger(payouts[i]));assert.ok(payouts[i]<=cap);}
  assert.equal(miningCredit(999999,r,{level:100,fortune:true,rewardPenalty:.5}),Math.round(cap*.5),'dragon reduction applies to already capped reward');
  assert.equal(miningCredit(999999,r,{level:100,fortune:true,rewardPenalty:.6}),Math.round(cap*.4));
  assert.equal(miningCredit(999999,r,{level:100,fortune:true,rewardPenalty:1}),0);
 }
 assert.equal(miningCredit(NaN,descriptor('shallow')),0);assert.equal(miningCredit(-100,descriptor('end')),0);
});

test('ordinary and combat rewards cannot turn a pre-v6 legacy region into an uncapped jackpot',()=>{
 const r={generationVersion:5,dimension:'overworld',depth:20,structure:{bonus:1.65}};
 assert.equal(miningCredit(100000,r,{level:100,fortune:true}),LAYER_SINGLE_CAPS.deep);
 const f=fixture('end');f.p.level=100;f.p.enchants.fortune=1;f.r.structure={bonus:1.65};f.r.tiles[0].outcome={kind:'emerald',quantity:0,amount:7483};
 const before=f.p.balance;mine(f);assert.equal(f.r.tiles[0].revealed.amount,LAYER_SINGLE_CAPS.end);assert.equal(f.p.balance-before,LAYER_SINGLE_CAPS.end);
 assert.equal(f.r.tiles[0].revealed.collection.rewardAmount,LAYER_SINGLE_CAPS.end);
});

test('equal geological cash rewards never depend on rich versus poor wallets',()=>{
 const a=fixture('middle',2000),b=fixture('middle',10000000);
 for(const f of [a,b]){f.r.tiles[0].outcome={kind:'diamond',quantity:2,amount:1300};mine(f);}
 assert.equal(a.r.tiles[0].revealed.amount,b.r.tiles[0].revealed.amount);
 assert.equal(a.p.inventory.diamond,2);assert.equal(b.p.inventory.diamond,2);
});

test('TNT uses the greater of percentage and layer minimum, then protection',()=>{
 for(const layer of layers){
  const region=descriptor(layer),minimum=TNT_MINIMUMS[layer];
  assert.equal(explosionCharge({baseBalance:100,percent:14,kind:'tnt',region}),minimum);
  assert.equal(explosionCharge({baseBalance:100000,percent:23,kind:'tnt',region}),23000);
  assert.equal(explosionCharge({baseBalance:100,percent:14,kind:'tnt',region,blastGuard:true}),Math.round(minimum*.7));
  assert.equal(explosionCharge({baseBalance:100000,percent:23,kind:'tnt',region,blastGuard:true}),16100);
 }
 assert.equal(explosionCharge({baseBalance:100000,percent:20,kind:'creeper',region:descriptor('nether')}),30000,'nether creature multiplier does not apply to TNT');
});

test('minimum TNT damage can bankrupt a low-balance miner and settles only after the fuse',()=>{
 const f=fixture('shallow',550);f.r.tiles[0].outcome={kind:'tnt',percent:14};mine(f);
 const blast=f.w.explosions.at(-1);assert.equal(f.p.balance,550);assert.equal(f.p.status,'active');
 tick(f.w,blast.explodeAt-1);assert.equal(f.p.balance,550);
 tick(f.w,blast.explodeAt);assert.equal(f.p.balance,0);assert.equal(f.p.status,'settled');assert.equal(f.p.settlement.amount,0);assert.equal(blast.losses[f.p.id],550);
 const settled=structuredClone(f.p.settlement);tick(f.w,blast.explodeAt+1000);assert.deepEqual(f.p.settlement,settled);assert.equal(blast.losses[f.p.id],550);
});

test('secondary TNT minimum is charged after paying its ore, exactly once, without taking another player wallet',()=>{
 const f=fixture('middle',2000),other=join(f.w,{id:'other',name:'路过矿工'},NOW);other.balance=10000;
 f.r.tiles[0].outcome={kind:'iron',quantity:3,amount:137};f.r.tiles[0].secondaryTnt={kind:'tnt',percent:14};mine(f);
 const reward=f.r.tiles[0].revealed.amount,blast=f.w.explosions.at(-1);assert.equal(f.p.balance,2000+reward);assert.equal(f.p.inventory.iron,3);
 tick(f.w,blast.explodeAt);assert.equal(blast.losses[f.p.id],TNT_MINIMUMS.middle);assert.equal(f.p.balance,2000+reward-TNT_MINIMUMS.middle);assert.equal(other.balance,10000);
 tick(f.w,blast.explodeAt+1);assert.equal(f.p.balance,2000+reward-TNT_MINIMUMS.middle);assert.equal(f.r.tiles[0].revealed.collection.rewardAmount,reward);
});

test('one armed shield blocks one complete floor charge and protection discounts the next',()=>{
 const f=fixture('shallow',2000);f.p.shield=1;f.p.enchants.blast_guard=1;
 f.r.tiles[0].outcome={kind:'tnt',percent:14};mine(f);tick(f.w,NOW+4000);assert.equal(f.p.balance,2000);assert.equal(f.p.shield,0);
 f.r.tiles[1].outcome={kind:'tnt',percent:14};mine(f,1,NOW+5000);tick(f.w,NOW+8000);assert.equal(f.p.balance,1580);assert.equal(f.p.shield,0);
});

test('leaving a deep region cannot replace its pending TNT floor with the shallow floor',()=>{
 const f=fixture('deep',2000);f.r.tiles[0].outcome={kind:'tnt',percent:14};mine(f);const blast=f.w.explosions.at(-1);
 const shallow=generateRegion(f.w,{gx:1,gy:0,depth:0,forceStructure:false,forceStratum:'shallow',forceBiome:BIOMES.shallow[0]},NOW+1500);
 act(f.w,f.p.id,{type:'travel',regionId:shallow.id},NOW+2000);assert.equal(f.p.regionId,shallow.id);
 const warning=view(f.w,f.p.id,NOW+2000).warning;assert.ok(warning.worstLoss>=TNT_MINIMUMS.deep+TNT_MINIMUMS.shallow);
 tick(f.w,blast.explodeAt);assert.equal(blast.losses[f.p.id],TNT_MINIMUMS.deep);assert.equal(f.p.balance,1100);
});

test('new recipe output and bounded achievement amounts retain useful material progression',()=>{
 const rail=RECIPES.find(r=>r.id==='rail'),cart=RECIPES.find(r=>r.id==='minecart');
 assert.deepEqual(rail.costs,{iron:6,stick:1});assert.equal(rail.quantity,16);assert.deepEqual(cart.costs,{iron:5});
 assert.equal(CATALOG.find(i=>i.id==='minecart').system,false);assert.ok(ACHIEVEMENTS.every(a=>a.reward>0&&a.reward<3000));
 assert.deepEqual(LAYER_SINGLE_CAPS,{shallow:1200,middle:1400,deep:1600,nether:1800,end:2000});assert.equal(LEGACY_REWARD_POLICY.targetMedian,15000,'unmarked historical rounds retain their published cohort contract');
});


test('real generated regions in all five bands cap mining after level, fortune and rich-structure bonuses',()=>{
 for(const layer of layers){
  const w=createWorld({now:NOW,seed:2505,id:`cap-${layer}`}),p=join(w,{id:'miner',name:'上限验证'},NOW);
  const descriptorForLayer=descriptor(layer),r=generateRegion(w,{...descriptorForLayer,gx:1,gy:descriptorForLayer.depth,forceStratum:layer,forceStructure:false},NOW);
  p.regionId=r.id;p.balance=10000;p.level=100;p.enchants.fortune=1;p.shield=10;
  p.tools=[{id:'cap-pick',type:'netherite_pickaxe',durability:1000,maxDurability:1000,enchants:{}}];p.equippedToolId='cap-pick';
  r.pearlCount=5;r.lavaFields=[];r.structure={id:'ancient_city',bonus:1.65};w.endGate.opened=true;
  const tile=r.tiles.find(t=>!t.bedrock&&!t.scene);
  Object.assign(tile,{dug:false,lava:null,outcrop:null,secondaryTnt:null,bonusItems:[],outcome:{kind:'emerald',quantity:0,amount:7483}});
  const before=p.balance;w.rng=0x12345678;
  act(w,p.id,{type:'mine',x:tile.x,y:tile.y,confirm:true},NOW+1000);
  assert.equal(tile.revealed.amount,LAYER_SINGLE_CAPS[layer],layer);assert.equal(p.balance,before+tile.revealed.amount);assert.equal(p.totalEarned,tile.revealed.amount);
 }
});
