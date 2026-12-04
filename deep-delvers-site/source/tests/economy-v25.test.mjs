import test from 'node:test';
import assert from 'node:assert/strict';
import {createWorld,join,act,tick} from '../game/engine.mjs';
import {MINING_REWARD_POLICY,EXPLOSION_POLICY,miningRewardAmount,explosionLossAmount,LAYER_REWARD_SCALES} from '../game/economy.mjs';
import {ACHIEVEMENTS} from '../game/config.mjs';
const NOW=Date.UTC(2026,10,23,12);
function fixture(){
 const w=createWorld({now:NOW,seed:'economy-v25',id:'cash-check'}),p=join(w,{id:'miner',name:'数值矿工'},NOW),r=w.regions[p.regionId];
 p.balance=2000;p.shield=0;p.tools=[{id:'stable',type:'netherite_pickaxe',durability:100,maxDurability:100,enchants:{}}];p.equippedToolId='stable';
 r.lavaFields=[];r.pearlCount=5;r.firstPearlAt=999;r.structure=null;
 for(const t of r.tiles){t.outcome={kind:'coal',amount:0,quantity:1};t.secondaryTnt=null;t.bonusItems=[];}
 return {w,p,r};
}

test('the public cash curve removes tiny positive payouts and contains bonuses at every layer',()=>{
 for(const layer of Object.keys(LAYER_REWARD_SCALES)){
  const region={dimension:['nether','end'].includes(layer)?layer:'overworld',stratum:layer};
  let previous=0;
  for(const raw of [1,7,13,19,47,73,137,317,783,1691,7483,11063,1_000_000]){
   const cash=miningRewardAmount(raw,region);assert.ok(cash>=100,'positive base should not retain a long sub-half-emerald tail');assert.ok(cash>=previous);previous=cash;
   const high=miningRewardAmount(raw,region,{structureBonus:1.65,level:100,fortune:true});
   assert.ok(high>=cash);assert.ok(high<=MINING_REWARD_POLICY.ordinaryCaps[layer]);
   assert.ok(miningRewardAmount(raw,region,{kind:'chest',structureBonus:1.65,level:100,fortune:true})<=2800);
  }
  assert.equal(miningRewardAmount(0,region),0);assert.equal(miningRewardAmount(-100,region),0);
 }
 assert.ok(Math.max(...ACHIEVEMENTS.map(a=>a.reward))<5000,'a milestone must not reintroduce triple-digit jumps');
});

test('dragon penalties reduce a capped payout rather than being swallowed by the cap',()=>{
 const r={dimension:'end'},options={structureBonus:1.65,level:100,fortune:true};
 const full=miningRewardAmount(100000,r,options),halved=miningRewardAmount(100000,r,{...options,penalty:.5});
 assert.equal(full,2000);assert.equal(halved,1000);assert.equal(miningRewardAmount(100000,r,{...options,penalty:.6}),800);
});

test('legacy and new uncovered cells receive the same new cash rules while paid receipts stay fixed',()=>{
 const {w,p,r}=fixture();r.generationVersion=5;r.tiles[0].outcome={kind:'emerald',amount:7483,quantity:0};
 act(w,p.id,{type:'mine',x:0,y:0,confirm:true},NOW+1000);
 const paid=r.tiles[0].revealed.amount,balance=p.balance;assert.equal(paid,miningRewardAmount(7483,r));assert.ok(paid<=1200);
 r.generationVersion=7;tick(w,NOW+2000);assert.equal(p.balance,balance);assert.equal(r.tiles[0].revealed.amount,paid);
 r.tiles[1].outcome={kind:'emerald',amount:7483,quantity:0};act(w,p.id,{type:'mine',x:1,y:0,confirm:true},NOW+3000);assert.equal(r.tiles[1].revealed.amount,paid);
});

test('TNT chooses the floor or the percentage, then applies protection exactly once',()=>{
 assert.equal(explosionLossAmount(2000,14,'tnt'),600);assert.equal(explosionLossAmount(10000,20,'tnt'),2000);
 assert.equal(explosionLossAmount(2000,14,'tnt',{protected:true}),420);
 assert.equal(explosionLossAmount(2000,14,'tnt',{nether:true}),600);
 assert.equal(explosionLossAmount(2000,11,'creeper'),400);assert.equal(explosionLossAmount(2000,11,'creeper',{nether:true}),600);
 assert.equal(EXPLOSION_POLICY.version,7);
});

test('new low-wallet fuses deduct the real minimum only at the deadline and cannot duplicate',()=>{
 const {w,p,r}=fixture();r.tiles[0].outcome={kind:'tnt',percent:14};
 act(w,p.id,{type:'mine',x:0,y:0,confirm:true},NOW+1000);
 assert.equal(w.explosions[0].damagePolicyVersion,7);assert.equal(p.balance,2000);
 tick(w,NOW+3999);assert.equal(p.balance,2000);tick(w,NOW+4000);assert.equal(p.balance,1400);
 tick(w,NOW+5000);assert.equal(p.balance,1400);assert.equal(w.explosions[0].losses[p.id],600);
});

test('shields still fully block a minimum charge and small wallets cannot go negative',()=>{
 for(const shield of [0,1]){
  const {w,p,r}=fixture();p.balance=300;p.shield=shield;r.tiles[0].outcome={kind:'tnt',percent:14};
  act(w,p.id,{type:'mine',x:0,y:0,confirm:true},NOW+1000);tick(w,NOW+4000);
  assert.equal(p.balance,shield?300:0);assert.equal(w.explosions[0].losses[p.id],shield?0:300);
 }
});

test('an already-committed legacy fuse keeps its old percentage rather than adding a retroactive floor',()=>{
 const {w,p,r}=fixture();r.tiles[0].outcome={kind:'tnt',percent:14};act(w,p.id,{type:'mine',x:0,y:0,confirm:true},NOW+1000);
 delete w.explosions[0].damagePolicyVersion;tick(w,NOW+4000);assert.equal(p.balance,1720);
});
