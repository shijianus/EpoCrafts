/** A disclosed stress scenario, separate from the equal-opportunity gross benchmark.
 * Ordinary blind mining with real damage, natural found shields and a full tool.
 * No purchases, travel or achievements. This does not predict every player's net profit.
 */
import {writeFileSync} from 'node:fs';
import {createWorld,join,act,tick,generateRegion} from '../game/engine.mjs';
import {BIOMES,START_BALANCE,TNT_MIN_LOSS,VERSION,ACHIEVEMENTS} from '../game/config.mjs';
import {LAYER_TARGETS,median} from '../game/economy.mjs';
const NOW=1_800_000_000_000,samples=512,rows=[];
for(const layer of Object.keys(LAYER_TARGETS)){
 const balances=[],earned=[],lost=[],steps=[];let bankrupt=0;
 for(let sample=0;sample<samples;sample++){
  const seed=1_250_000+sample*7919+Object.keys(LAYER_TARGETS).indexOf(layer)*3571;
  const w=createWorld({id:`risk-${layer}-${sample}`,seed,now:NOW}),p=join(w,{id:'miner',name:'盲挖模拟'},NOW);
  // This deliberately underprepared cross-layer stress cohort excludes milestones.
  // Natural item drops, including shields, still resolve through the real engine.
  for(const achievement of ACHIEVEMENTS)w.firsts[achievement.id]='stress-suppressed';
  const dimension=['nether','end'].includes(layer)?layer:'overworld',depth=layer==='shallow'?0:layer==='middle'?1:3,pool=BIOMES[layer];
  const r=generateRegion(w,{dimension,depth,gx:1,gy:depth,forceStratum:layer,forceStructure:false,forceBiome:pool[sample%pool.length]},NOW);
  p.regionId=r.id;p.tools=[{id:'stress-pick',type:'netherite_pickaxe',durability:1000,maxDurability:1000,enchants:{}}];p.equippedToolId='stress-pick';
  r.firstPearlAt=Number.MAX_SAFE_INTEGER;r.pearlCount=5;w.endGate.opened=true;
  const candidates=r.tiles.filter(t=>!t.bedrock&&!t.scene);let order=seed>>>0;
  for(let i=candidates.length-1;i>0;i--){order=(Math.imul(order,1664525)+1013904223)>>>0;const j=order%(i+1);[candidates[i],candidates[j]]=[candidates[j],candidates[i]];}
  let now=NOW,count=0;
  for(const t of candidates){
   if(count===20||p.status!=='active')break;
   now=Math.max(now+4000,(p.webUntil||0)+400);p.lastSeen=now;
   tick(w,now);if(p.status!=='active')break;
   act(w,p.id,{type:'mine',x:t.x,y:t.y,confirm:true},now);count++;
   tick(w,now+3100);
  }
  const final=p.settlement?.amount??p.balance;
  balances.push(final);earned.push(p.totalEarned);lost.push(p.totalLost);steps.push(count);if(final===0)bankrupt++;
 }
 rows.push({layer,samples,startingBalance:START_BALANCE/100,opportunities:20,medianFinalBalance:median(balances)/100,medianGrossIncome:median(earned)/100,medianLoss:median(lost)/100,medianCompleted:median(steps),bankruptcyRate:bankrupt/samples});
}
const report={version:VERSION,generatedAt:new Date().toISOString(),scenario:'Each layer independently starts blind mining with 36.73 emeralds, real hazard resolution and no initial shields; naturally discovered shields are permitted. One durable netherite tool is supplied free, and its acquisition cost is excluded. No travel, crafting or purchases are simulated. Achievement awards are explicitly suppressed. Up to 20 opportunities; bankruptcy ends the run. This is an underprepared stress scenario, not a progression strategy, a measured human cohort or a guarantee of net earnings.',achievementsSuppressed:true,toolCostIncluded:false,travelSimulated:false,tntMinimum:TNT_MIN_LOSS/100,rows};
writeFileSync('tests/risk-balance-report.json',JSON.stringify(report,null,2)+'\n');
writeFileSync('public/downloads/risk-balance.json',JSON.stringify(report,null,2)+'\n');
console.log(JSON.stringify(report,null,2));
