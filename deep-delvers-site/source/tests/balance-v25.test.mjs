import test from 'node:test';
import assert from 'node:assert/strict';
import {createWorld,join,act,generateRegion} from '../game/engine.mjs';
import {miningRewardAmount,MINING_REWARD_POLICY,LAYER_TARGETS} from '../game/economy.mjs';
import {ACHIEVEMENTS,POST_DRAGON_REWARD} from '../game/config.mjs';

const NOW=1_800_000_000_000,REWARD_LIMITS=MINING_REWARD_POLICY.ordinaryCaps;
const regionFor=layer=>({dimension:['nether','end'].includes(layer)?layer:'overworld',stratum:layer,depth:layer==='shallow'?0:layer==='middle'?1:3});

test('one public cash curve raises tiny positive rewards, remains monotone and bounds every layer',()=>{
 for(const [layer,limit]of Object.entries(REWARD_LIMITS)){
  const region=regionFor(layer);assert.equal(miningRewardAmount(0,region),0);
  assert.ok(miningRewardAmount(7,region)>=100,'positive discoveries no longer retain a sub-half-emerald tail');
  let prior=0;
  for(let raw=0;raw<=200_000;raw+=17){const value=miningRewardAmount(raw,region);assert.ok(Number.isSafeInteger(value));assert.ok(value>=prior&&value<=limit);prior=value;}
  const enhanced={level:100,structureBonus:1.65,fortune:true};
  assert.equal(miningRewardAmount(100_000_000,region,enhanced),limit);
  assert.equal(miningRewardAmount(100_000_000,region,{...enhanced,kind:'chest'}),MINING_REWARD_POLICY.treasureCap);
 }
});

test('production mining cannot return a hundred-emerald tile even at level 100 with fortune and rich structures',()=>{
 for(const layer of Object.keys(REWARD_LIMITS)){
  const w=createWorld({id:`bounded-${layer}`,seed:2505,now:NOW}),p=join(w,{id:'miner',name:'采矿验证'},NOW);
  const r=generateRegion(w,{...regionFor(layer),gx:1,gy:regionFor(layer).depth,forceStratum:layer,forceStructure:false},NOW);
  p.regionId=r.id;p.balance=10_000;p.level=100;p.enchants.fortune=1;p.shield=10;
  p.tools=[{id:'durable',type:'netherite_pickaxe',durability:100,maxDurability:100,enchants:{}}];p.equippedToolId='durable';
  r.firstPearlAt=Number.MAX_SAFE_INTEGER;r.pearlCount=5;r.lavaFields=[];r.structure={id:'ancient_city',bonus:1.65};
  const t=r.tiles.find(t=>!t.bedrock&&!t.scene);
  Object.assign(t,{dug:false,lava:null,outcrop:null,secondaryTnt:null,bonusItems:[],outcome:{kind:'emerald',amount:7483,quantity:0}});
  const previous=p.balance;
  act(w,p.id,{type:'mine',x:t.x,y:t.y,confirm:true},NOW+1000);
  assert.ok(t.revealed.amount>0&&t.revealed.amount<=REWARD_LIMITS[layer]);
  assert.equal(p.balance,previous+t.revealed.amount);
  assert.equal(p.totalEarned,t.revealed.amount);
 }
});

test('new rewards follow a gradual geological progression and bounded one-time achievements',()=>{
 const targets=Object.values(LAYER_TARGETS);
 for(let i=1;i<targets.length;i++){assert.ok(targets[i]>targets[i-1]);assert.ok(targets[i]/targets[i-1]<=1.35);}
 assert.equal(POST_DRAGON_REWARD,137);
 assert.ok(ACHIEVEMENTS.every(a=>a.reward>0&&a.reward<=4837));
 assert.ok(targets.at(-1)/targets[0]<=2.5);
});
