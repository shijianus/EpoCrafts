import test from 'node:test';
import assert from 'node:assert/strict';
import {createWorld,join,act,tick} from '../game/engine.mjs';
import {ECONOMY_POLICY,LEGACY_REWARD_POLICY,LAYER_TARGETS,LAYER_BASE_CAPS,LAYER_SINGLE_CAPS,MAX_TOTAL_MINING_BONUS,miningCredit,rewardAtScale,finalizeRewardPoints} from '../game/economy.mjs';

const NOW=Date.UTC(2026,11,3,12);
const descriptor=layer=>({generationVersion:8,dimension:['nether','end'].includes(layer)?layer:'overworld',stratum:layer,depth:layer==='shallow'?0:layer==='middle'?2:3});
function cohort(amounts,{mined=40,current=true}={}){
 const settlements=amounts.map((amount,index)=>({id:`record-${index}`,playerId:`player-${index}`,amount,mined}));
 return {...(current?{economyPolicyVersion:'2.7.1'}:{}),settlements,players:Object.fromEntries(settlements.map(record=>[record.playerId,{balance:12345,settlement:structuredClone(record)}]))};
}

test('V2.7.1 final-settlement targets and complete bonus budgets are public fixed rules',()=>{
 assert.deepEqual(LAYER_TARGETS,{shallow:5000,middle:8000,deep:12000,nether:16000,end:20000});
 assert.deepEqual(LAYER_BASE_CAPS,{shallow:500,middle:600,deep:700,nether:900,end:1100});
 assert.deepEqual(LAYER_SINGLE_CAPS,{shallow:600,middle:720,deep:840,nether:1080,end:1320});
 assert.equal(MAX_TOTAL_MINING_BONUS,1.2);
 assert.equal(ECONOMY_POLICY.settlement.method,'fixed_conversion');
 assert.equal(ECONOMY_POLICY.targetMedian,undefined,'new rounds do not advertise a cohort-normalized median');
 assert.equal(LEGACY_REWARD_POLICY.targetMedian,15000);
});

test('ordinary per-cell cap applies before any structure, level or fortune bonus',()=>{
 for(const layer of Object.keys(LAYER_TARGETS)){
  const plain=descriptor(layer),rich={...plain,structure:{bonus:1.65}};
  for(const amount of [7,43,137,783,1691,7483,11063,1e12]){
   const base=miningCredit(amount,plain);
   assert.ok(base<=LAYER_BASE_CAPS[layer],layer);
   const bonus=miningCredit(amount,rich,{level:100,fortune:true});
   assert.ok(bonus<=LAYER_SINGLE_CAPS[layer],layer);
   assert.ok(bonus<=Math.ceil(base*1.2)+1,'rounding aside, all combined bonuses share +20%');
  }
  assert.equal(miningCredit(1e12,plain),LAYER_BASE_CAPS[layer]);
  assert.equal(miningCredit(1e12,rich,{level:100,fortune:true}),LAYER_SINGLE_CAPS[layer]);
  assert.equal(miningCredit(1e12,rich,{level:100,fortune:true,rewardPenalty:.6}),Math.round(LAYER_SINGLE_CAPS[layer]*.4));
 }
 assert.equal(rewardAtScale(100,descriptor('shallow'),NaN),0);
 assert.equal(rewardAtScale(100,descriptor('shallow'),Infinity),0);
 assert.equal(rewardAtScale(100,descriptor('shallow'),-1),0);
});

test('one new-world miner settles at the actual amount rather than being forced to 150',()=>{
 for(const amount of [0,3673,5000,8000,12000,16000,19999,20000,25000]){
  const world=cohort([amount]),result=finalizeRewardPoints(world,NOW);
  assert.equal(world.settlements[0].rewardPoints,amount);
  assert.equal(result.actualMean,amount);
  assert.equal(result.actualMedian,amount);
  assert.equal(result.payoutMode,'fixed_1_to_1');
  assert.equal(world.settlements[0].payoutMode,'fixed_1_to_1');
  assert.equal(world.settlements[0].monthlyPassEligible,amount>=20000);
 }
});

test('other player outcomes cannot alter a fixed-conversion reward or the 200 threshold',()=>{
 for(const others of [[],[0],[100],[1000000],[0,0,0,1,2000000]]){
  const world=cohort([19999,20000,...others]);finalizeRewardPoints(world,NOW);
  assert.equal(world.settlements[0].rewardPoints,19999);
  assert.equal(world.settlements[0].monthlyPassEligible,false);
  assert.equal(world.settlements[1].rewardPoints,20000);
  assert.equal(world.settlements[1].monthlyPassEligible,true);
  assert.equal(world.settlements[1].monthlyPassStatus,'eligible_not_connected');
 }
});

test('finalization is idempotent and preserves tile receipts, actual wallets and historical contracts',()=>{
 const world=cohort([5000,12000,20000]);
 world.regions={mine:{tiles:[{dug:true,revealed:{amount:137,by:'旧矿工'},outcome:null}]}};
 const before=structuredClone(world.regions),first=structuredClone(finalizeRewardPoints(world,NOW));
 assert.deepEqual(finalizeRewardPoints(world,NOW+10000),first);
 assert.deepEqual(world.regions,before);
 assert.equal(world.players['player-0'].balance,12345);
 assert.deepEqual(world.players['player-1'].settlement,world.settlements[1]);
 const legacy=cohort([5000],{current:false});finalizeRewardPoints(legacy,NOW);
 assert.equal(legacy.settlements[0].rewardPoints,15000);
 assert.equal(legacy.rewardSettlement.payoutMode,'cohort_curve');
 const original=structuredClone(legacy);
 legacy.economyPolicyVersion='2.7.1';finalizeRewardPoints(legacy,NOW+10000);
 assert.deepEqual(legacy.settlements,original.settlements,'finalized legacy receipts never migrate');
 assert.deepEqual(legacy.rewardSettlement,original.rewardSettlement);
});

test('fixed settlement rejects idle participation and malformed scores without inventing points',()=>{
 const idle=cohort([20000],{mined:9});finalizeRewardPoints(idle,NOW);
 assert.equal(idle.settlements[0].rewardPoints,0);
 assert.equal(idle.settlements[0].payoutStatus,'no_qualifying_mines');
 assert.equal(idle.settlements[0].monthlyPassEligible,false);
 for(const amount of [-1,NaN,Infinity,Number.MAX_SAFE_INTEGER+1,12.34,'20000']){
  const world=cohort([amount]);finalizeRewardPoints(world,NOW);
  assert.equal(world.settlements[0].rewardPoints,0);
 }
});

test('production mine receipts use the same caps independently of the miner wallet',()=>{
 const receipts=[];
 for(const balance of [2000,10000000]){
  const world=createWorld({id:`cap-wallet-${balance}`,seed:'v271-caps',now:NOW});
  const player=join(world,{id:'miner',name:'上限驗證'},NOW),region=world.regions[player.regionId];
  Object.assign(region,descriptor('middle'),{structure:{bonus:1.65},lavaFields:[],firstPearlAt:Number.MAX_SAFE_INTEGER,pearlCount:5});
  for(const tile of region.tiles)Object.assign(tile,{bedrock:false,dug:false,scene:null,outcrop:null,lava:null,secondaryTnt:null,bonusItems:[],outcome:{kind:'coal',quantity:1,amount:0}});
  const tile=region.tiles[0];tile.outcome={kind:'emerald',quantity:0,amount:7483};
  player.balance=balance;player.level=100;player.enchants.fortune=1;
  player.shield=10;player.tools=[{id:'test-pick',type:'netherite_pickaxe',durability:100,maxDurability:100,enchants:{}}];player.equippedToolId='test-pick';
  act(world,player.id,{type:'mine',x:0,y:0,confirm:true},NOW+1000);
  const receipt=structuredClone(tile.revealed);
  receipts.push(receipt.amount);
  assert.equal(receipt.collection.rewardAmount,LAYER_SINGLE_CAPS.middle);
  tick(world,NOW+5000);assert.deepEqual(tile.revealed,receipt,'later effects never re-roll a paid tile');
 }
 assert.deepEqual(receipts,[LAYER_SINGLE_CAPS.middle,LAYER_SINGLE_CAPS.middle]);
});
