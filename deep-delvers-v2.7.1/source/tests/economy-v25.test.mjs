import test from 'node:test';
import assert from 'node:assert/strict';
import {createWorld,join,act,tick,view} from './helpers/legacy-engine.mjs';
import {EXPLOSION_POLICY,miningCredit,explosionCharge} from '../game/economy.mjs';

const NOW=Date.UTC(2026,10,23,12);
function fixture({dimension='overworld',stratum='shallow',balance=2000}={}){
 const w=createWorld({now:NOW,seed:'economy-v25',id:'cash-check'}),p=join(w,{id:'miner',name:'数值矿工'},NOW),r=w.regions[p.regionId];
 p.balance=balance;p.shield=0;p.tools=[{id:'stable',type:'netherite_pickaxe',durability:100,maxDurability:100,enchants:{}}];p.equippedToolId='stable';
 w.endGate.opened=true;
 Object.assign(r,{dimension,stratum,depth:stratum==='deep'?3:0,lavaFields:[],monsters:[],pearlCount:5,firstPearlAt:999,structure:null,nextSpawnAt:NOW+1e9});
 for(const t of r.tiles)Object.assign(t,{dug:false,bedrock:false,scene:null,outcrop:null,torch:null,portal:null,lava:null,secondaryTnt:null,bonusItems:[],outcome:{kind:'coal',amount:0,quantity:1}});
 return {w,p,r};
}
function ignite(f,kind='creeper'){
 // Creepers are independent encounters, never hidden tile outcomes. This RNG
 // state activates the real encounter after a zero-cash ordinary mine.
 f.r.tiles[0].outcome=kind==='tnt'?{kind,percent:14}:{kind:'coal',amount:0,quantity:1};
 f.w.rng=kind==='creeper'?1:0x12345678;
 act(f.w,f.p.id,{type:'mine',x:0,y:0,confirm:true},NOW+1000);
 const blast=f.w.explosions.at(-1);assert.equal(blast?.type,kind);return blast;
}

test('paid cash receipts remain fixed when a legacy region receives a generation update',()=>{
 const f=fixture(),{w,p,r}=f;r.generationVersion=5;r.tiles[0].outcome={kind:'emerald',amount:137,quantity:0};
 act(w,p.id,{type:'mine',x:0,y:0,confirm:true},NOW+1000);
 const paid=structuredClone(r.tiles[0].revealed),balance=p.balance;
 assert.equal(paid.amount,miningCredit(137,r));
 r.generationVersion=7;tick(w,NOW+2000);
 assert.equal(p.balance,balance);assert.deepEqual(r.tiles[0].revealed,paid);
 r.tiles[1].outcome={kind:'emerald',amount:137,quantity:0};
 act(w,p.id,{type:'mine',x:1,y:0,confirm:true},NOW+3000);
 assert.equal(r.tiles[1].revealed.amount,miningCredit(137,r));
 assert.notEqual(r.tiles[1].revealed.amount,paid.amount,'future cells may use their new policy without rewriting a paid receipt');
 assert.deepEqual(r.tiles[0].revealed,paid);
});

test('creeper damage selects the 4 floor before Nether amplification and protection',()=>{
 for(const dimension of ['overworld','nether','end']){
  const region={dimension},multiplier=dimension==='nether'?1.5:1;
  assert.equal(explosionCharge({baseBalance:2000,percent:11,kind:'creeper',region}),400*multiplier);
  assert.equal(explosionCharge({baseBalance:2000,percent:11,kind:'creeper',region,blastGuard:true}),Math.round(400*multiplier*.7));
  assert.equal(explosionCharge({baseBalance:10000,percent:11,kind:'creeper',region}),Math.round(1100*multiplier));
 }
 assert.equal(EXPLOSION_POLICY.version,8);
 assert.equal(EXPLOSION_POLICY.creeperMinimum,400);
});

test('a new creeper fuse freezes its policy and trigger wallet, then pays exactly once at the deadline',()=>{
 const f=fixture(),blast=ignite(f);assert.equal(blast.damagePolicyVersion,EXPLOSION_POLICY.version);
 assert.equal(blast.baseBalances[f.p.id],2000);assert.equal(f.p.balance,2000);
 f.p.balance+=8000; // An intervening credit cannot increase an already committed liability.
 tick(f.w,blast.explodeAt-1);assert.equal(f.p.balance,10000);
 tick(f.w,blast.explodeAt);assert.equal(f.p.balance,9600);assert.equal(blast.losses[f.p.id],400);
 tick(f.w,blast.explodeAt+1000);assert.equal(f.p.balance,9600);assert.equal(blast.losses[f.p.id],400);
});

test('creeper minimum charges respect shields and cannot debit more than the remaining wallet',()=>{
 for(const dimension of ['overworld','nether'])for(const shield of [0,1]){
  const f=fixture({dimension,balance:300});f.p.shield=shield;const blast=ignite(f);
  tick(f.w,blast.explodeAt);
  assert.equal(f.p.balance,shield?300:0);assert.equal(blast.losses[f.p.id],shield?0:300);
  assert.equal(f.p.shield,0);assert.equal(f.p.status,shield?'active':'settled');
  if(!shield)assert.equal(f.p.settlement.amount,0);
 }
});

test('legacy, flat-floor and layer-floor TNT commitments retain their own loss and warning after an upgrade',()=>{
 const warnings=[];
 for(const [policy,expected] of [[undefined,280],[7,600],[8,900]]){
  const f=fixture({stratum:'deep'}),blast=ignite(f,'tnt');
  if(policy===undefined)delete blast.damagePolicyVersion;else blast.damagePolicyVersion=policy;
  warnings.push(view(f.w,f.p.id,NOW+2000).warning.worstLoss);
  tick(f.w,blast.explodeAt);
  assert.equal(blast.losses[f.p.id],expected);assert.equal(f.p.balance,2000-expected);
 }
 assert.equal(warnings[1]-warnings[0],320,'warning must use the same committed floor as actual deduction');
 assert.equal(warnings[2]-warnings[1],300);
});

test('a percentage-only legacy creeper fuse does not acquire a new minimum during its countdown',()=>{
 const f=fixture({dimension:'nether'}),blast=ignite(f);delete blast.damagePolicyVersion;
 tick(f.w,blast.explodeAt);assert.equal(blast.losses[f.p.id],330);assert.equal(f.p.balance,1670);
});
