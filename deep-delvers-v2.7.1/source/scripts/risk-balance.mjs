/** Historical V2.5 stress scenario; not a V2.7.1 current-policy report.
 * Disclosed stress scenario, separate from equal-opportunity gross calibration.
 * Uniform random mining with real damage and naturally found shields. A durable
 * tool is supplied to isolate hazard pressure; no initial shield or mitigation
 * strategy is supplied. This does not predict prepared players' net earnings.
 */
import {mkdirSync,writeFileSync} from 'node:fs';
import path from 'node:path';
import {createWorld,join,act,tick,generateRegion} from '../game/engine.mjs';
import {BIOMES,START_BALANCE,ACHIEVEMENTS,VERSION} from '../game/config.mjs';
import {LEGACY_REWARD_POLICY,EXPLOSION_POLICY,LEGACY_LAYER_TARGETS as LAYER_TARGETS,LEGACY_LAYER_SINGLE_CAPS as LAYER_SINGLE_CAPS,TNT_MINIMUMS,median} from '../game/economy.mjs';
const ECONOMY_POLICY={...LEGACY_REWARD_POLICY,miningPolicyVersion:'2.5.0',benchmarkOpportunities:20};
const root=path.resolve(import.meta.dirname,'..'),NOW=1_800_000_000_000,rows=[];
const supplied=process.argv.find(a=>a.startsWith('--samples='));
const samples=supplied?Number(supplied.split('=')[1]):512;
if(!Number.isInteger(samples)||samples<64||samples>8192)throw new Error('Samples must be an integer between 64 and 8192.');
const opportunities=ECONOMY_POLICY.benchmarkOpportunities;
function quantile(values,q){const ordered=[...values].sort((a,b)=>a-b);return ordered[Math.floor((ordered.length-1)*q)];}
for(const layer of Object.keys(LAYER_TARGETS)){
 const balances=[],earned=[],lost=[],steps=[];let bankrupt=0,completed=0;
 for(let sample=0;sample<samples;sample++){
  const seed=1_250_000+sample*7919+Object.keys(LAYER_TARGETS).indexOf(layer)*3571;
  const w=createWorld({policyVersion:'2.5.2',id:`risk-${layer}-${sample}`,seed,now:NOW}),p=join(w,{id:'miner',name:'盲挖模拟'},NOW);
  // A natural bucket still works and shields still protect. Only one-time cash
  // achievements are excluded, including first_bucket from random functional loot.
  for(const achievement of ACHIEVEMENTS)w.firsts[achievement.id]='stress-benchmark-excluded';
  const dimension=['nether','end'].includes(layer)?layer:'overworld',depth=layer==='shallow'?0:layer==='middle'?1:3,pool=BIOMES[layer];
  const r=generateRegion(w,{dimension,depth,gx:1,gy:depth,forceStratum:layer,forceStructure:false,forceBiome:pool[sample%pool.length]},NOW);
  p.regionId=r.id;p.shield=0;p.tools=[{id:'stress-pick',type:'netherite_pickaxe',durability:1000,maxDurability:1000,enchants:{}}];p.equippedToolId='stress-pick';
  r.firstPearlAt=Number.MAX_SAFE_INTEGER;r.pearlCount=5;w.endGate.opened=true;
  const candidates=r.tiles.filter(t=>!t.bedrock&&!t.scene);let order=seed>>>0;
  for(let i=candidates.length-1;i>0;i--){order=(Math.imul(order,1664525)+1013904223)>>>0;const j=order%(i+1);[candidates[i],candidates[j]]=[candidates[j],candidates[i]];}
  let now=NOW,count=0;
  for(const t of candidates){
   if(count===opportunities||p.status!=='active')break;
   now=Math.max(now+4000,(p.webUntil||0)+400);p.lastSeen=now;
   tick(w,now);if(p.status!=='active')break;
   act(w,p.id,{type:'mine',x:t.x,y:t.y,confirm:true},now);count++;
   tick(w,now+3100);
  }
  if(w.achievements.length||p.achievements.length)throw new Error(`Achievement cash contaminated ${layer} sample ${sample}.`);
  const final=p.settlement?.amount??p.balance;
  if(!Number.isSafeInteger(final)||final<0)throw new Error(`Invalid ending balance for ${layer} sample ${sample}.`);
  balances.push(final);earned.push(p.totalEarned);lost.push(p.totalLost);steps.push(count);if(final===0)bankrupt++;if(count===opportunities)completed++;
 }
 rows.push({layer,samples,startingBalance:START_BALANCE/100,opportunities,singleRewardCap:LAYER_SINGLE_CAPS[layer]/100,tntMinimumBeforeProtection:TNT_MINIMUMS[layer]/100,creeperMinimumBeforeProtection:EXPLOSION_POLICY.creeperMinimum*(layer==='nether'?EXPLOSION_POLICY.netherCreatureMultiplier:1)/100,medianFinalBalance:median(balances)/100,p10FinalBalance:quantile(balances,.1)/100,p90FinalBalance:quantile(balances,.9)/100,medianGrossIncome:median(earned)/100,medianLoss:median(lost)/100,medianCompleted:median(steps),bankruptcies:bankrupt,bankruptcyRate:bankrupt/samples,completedRuns:completed,completionRate:completed/samples});
}
const report={version:VERSION,economyPolicyVersion:ECONOMY_POLICY.version,miningPolicyVersion:ECONOMY_POLICY.miningPolicyVersion,explosionPolicyVersion:EXPLOSION_POLICY.version,generatedAt:new Date().toISOString(),mode:'historical-v25-unassisted-stress',currentPolicy:false,samplesPerLayer:samples,seedProtocol:'1250000 + sample*7919 + layerIndex*3571; deterministic shuffled spatial order',scenario:`Blind mining with ${(START_BALANCE/100).toFixed(2)} starting emeralds, real hazard resolution, no initial shields, naturally discovered shields permitted, one supplied durable netherite tool, up to ${opportunities} opportunities; bankruptcy ends the run. Purchases, travel, tool costs and achievements excluded. No torches, scouting, bucket use or deliberate safe-outcrop selection. This measures unprepared hazard pressure, not a guarantee or forecast of ordinary net earnings.`,achievementCashExcluded:true,completionDefinition:'A completed run opens all requested cells; a final-cell blast may also cause bankruptcy, so completion and bankruptcy can overlap.',tntMinimums:Object.fromEntries(Object.entries(TNT_MINIMUMS).map(([layer,amount])=>[layer,amount/100])),creeperMinimum:EXPLOSION_POLICY.creeperMinimum/100,netherCreatureMultiplier:EXPLOSION_POLICY.netherCreatureMultiplier,rows};
for(const directory of ['tests','public/downloads'])mkdirSync(path.join(root,directory),{recursive:true});
for(const filename of ['tests/risk-balance-legacy-report.json','public/downloads/risk-balance-legacy.json'])writeFileSync(path.join(root,filename),JSON.stringify(report,null,2)+'\n');
console.log(JSON.stringify(report,null,2));
