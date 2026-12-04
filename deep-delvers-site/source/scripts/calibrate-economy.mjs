/** Reproducible experiments through the production generator and action pipeline.
 * Fit seeds and validation seeds are disjoint. The first experiment isolates
 * mining cash; the second keeps the real starting wallet, finite tools, damage,
 * material recipes and prices. Neither predicts every player's experience.
 */
import {readFileSync,writeFileSync,mkdirSync} from 'node:fs';
import path from 'node:path';
import {createWorld,join,act,tick,generateRegion} from '../game/engine.mjs';
import {BIOMES,CATALOG,RECIPES,VERSION,START_BALANCE} from '../game/config.mjs';
import {ECONOMY_POLICY,LAYER_TARGETS,LAYER_REWARD_SCALES,MINING_REWARD_POLICY,EXPLOSION_POLICY,unscaledMiningReward,median} from '../game/economy.mjs';
const root=path.resolve(import.meta.dirname,'..'),fit=process.argv.includes('--calibrate');
const supplied=process.argv.find(a=>a.startsWith('--samples='));
const samples=supplied?Number(supplied.split('=')[1]):2048;
if(!Number.isInteger(samples)||samples<64||samples>8192)throw new Error('Samples must be an integer between 64 and 8192.');
const baseTime=1_800_000_000_000,layers=Object.keys(LAYER_TARGETS),cash=n=>Number((n/100).toFixed(3));
function quantile(values,q){const a=[...values].sort((x,y)=>x-y);return a[Math.floor((a.length-1)*q)]??0;}
function summary(values){return {median:cash(median(values)||0),p10:cash(quantile(values,.1)),p90:cash(quantile(values,.9)),p95:cash(quantile(values,.95)),maximum:cash(values.reduce((n,v)=>Math.max(n,v),0))};}
function shuffle(list,seed){let order=seed>>>0;for(let i=list.length-1;i>0;i--){order=(Math.imul(order,1664525)+1013904223)>>>0;const j=order%(i+1);[list[i],list[j]]=[list[j],list[i]];}return list;}
const rows=[];
for(const layer of layers){
 const yields=[],singles=[],positive=[],baseSamples=[];let observedHazards=0,attempts=0;
 for(let sample=0;sample<samples;sample++){
  const seed=(fit?250000:970000)+sample*7919+layers.indexOf(layer)*3571;
  const w=createWorld({now:baseTime,seed,id:`balance-${layer}-${sample}`});
  const p=join(w,{id:'benchmark-miner',name:'固定采样矿工'},baseTime);
  const dimension=['nether','end'].includes(layer)?layer:'overworld',depth=layer==='shallow'?0:layer==='middle'?1:3;
  const pool=BIOMES[layer].filter(b=>b.id!=='deep_dark'),biome=pool[sample%pool.length];
  const r=generateRegion(w,{dimension,gx:1,gy:depth,depth,forceStratum:layer,forceStructure:false,forceBiome:biome},baseTime);
  p.regionId=r.id;p.balance=1_000_000_000;p.shield=10000;
  p.tools=[{id:'benchmark-pick',type:'netherite_pickaxe',durability:10000,maxDurability:10000,enchants:{}}];p.equippedToolId='benchmark-pick';
  r.firstPearlAt=Number.MAX_SAFE_INTEGER;r.pearlCount=5;if(w.endGate)w.endGate.opened=true;
  let gross=0,steps=0;const sampleBase=[];
  const candidates=shuffle(r.tiles.filter(t=>!t.bedrock&&!t.scene),seed);
  for(const t of candidates){
   if(steps>=ECONOMY_POLICY.benchmarkOpportunities)break;
   const now=baseTime+1000*(steps+1),raw=structuredClone(t.outcome);p.webUntil=0;p.lastSeen=now;
   act(w,p.id,{type:'mine',x:t.x,y:t.y,confirm:true},now);
   const opened=r.tiles[t.y*r.size+t.x],amount=Math.max(0,opened.revealed?.amount||0);
   gross+=amount;singles.push(amount);if(amount>0)positive.push(amount);
   sampleBase.push(amount>0?unscaledMiningReward(raw?.amount||0,raw?.kind):0);
   if(['lava','web'].includes(opened.revealed?.kind)||opened.revealed?.eventId)observedHazards++;
   steps++;attempts++;
  }
  if(steps!==ECONOMY_POLICY.benchmarkOpportunities)throw new Error(`Insufficient benchmark cells: ${layer}`);
  yields.push(gross);baseSamples.push(sampleBase);
 }
 // Solve against the actual sampled reward bases, including zero-yield hazards
 // and caps, so the fit does not incorrectly assume unlimited linear payouts.
 const target=LAYER_TARGETS[layer],cap=MINING_REWARD_POLICY.ordinaryCaps[layer];
 const projected=s=>median(baseSamples.map(row=>row.reduce((sum,b)=>sum+(b?Math.round(Math.min(cap,b*s)):0),0)));
 let lo=.1,hi=8;for(let i=0;i<32;i++){const mid=(lo+hi)/2;if(projected(mid)<target)lo=mid;else hi=mid;}
 const measured=median(yields),scale=LAYER_REWARD_SCALES[layer],fittedScale=Number(((lo+hi)/2).toFixed(8));
 const row={layer,samples,opportunitiesPerSample:ECONOMY_POLICY.benchmarkOpportunities,target:cash(target),...summary(yields),single:summary(singles),positiveSingleMedian:cash(median(positive)||0),zeroYieldShare:Number(((singles.length-positive.length)/singles.length).toFixed(5)),positiveUnderHalfEmeraldShare:Number((positive.filter(n=>n<50).length/Math.max(1,positive.length)).toFixed(5)),singleCap:cash(cap),relativeError:Number(((measured-target)/target).toFixed(5)),scale,fittedScale,observedPenaltyShare:Number((observedHazards/attempts).toFixed(5))};
 rows.push(row);console.log(JSON.stringify(row));
}
if(fit){
 const filename=path.join(root,'game/economy.mjs'),old=readFileSync(filename,'utf8'),scales=Object.fromEntries(rows.map(r=>[r.layer,r.fittedScale]));
 const updated=old.replace(/export const LAYER_REWARD_SCALES = Object\.freeze\([^;]+\);/,`export const LAYER_REWARD_SCALES = Object.freeze(${JSON.stringify(scales)});`);
 if(updated===old)throw new Error('Calibration declaration not found or no changes needed.');
 writeFileSync(filename,updated);console.log('Fixed coefficients fitted. Run balance:report for independent validation.');
}else{
 const playabilitySamples=Math.min(samples,1024),prices=Object.fromEntries(CATALOG.map(x=>[x.item,x.price]));
 function playability(prepared){
  const records=[];
  for(let sample=0;sample<playabilitySamples;sample++){
   const seed=2850001+sample*3571,w=createWorld({now:baseTime,seed,id:`opening-${sample}`}),p=join(w,{id:'new-miner',name:'开局样本'},baseTime),r=w.regions[p.regionId];
   const candidates=shuffle([...r.tiles],seed),budget=prepared?40:20;let steps=0,now=baseTime,materialCost=0,purchases=0,craftedTools=0,craftedShields=0,placedTorches=0,twentyWallet=0;
   const tryCraft=id=>{const recipe=RECIPES.find(row=>row.id===id);if(!recipe||!Object.entries(recipe.costs).every(([item,n])=>(p.inventory[item]||0)>=n))return false;act(w,p.id,{type:'craft',item:id,quantity:1},now);materialCost+=Object.entries(recipe.costs).reduce((n,[item,q])=>n+(prices[item]||0)*q,0);if(id==='shield')craftedShields++;else craftedTools++;return true;};
   while(steps<budget&&p.status==='active'){
    now=Math.max(now+4000,(p.webUntil||0)+1);p.lastSeen=now;tick(w,now);if(steps===20)twentyWallet=p.balance;if(p.status!=='active')break;
    if(prepared){
     if(!p.shield)tryCraft('shield');
     const uses=p.tools.reduce((n,t)=>n+t.durability,0);
     if(uses<=4&&!tryCraft('stone_pickaxe')&&!tryCraft('wood_pickaxe')&&p.balance>837){act(w,p.id,{type:'buy',item:'wood_pickaxe',quantity:1},now);purchases+=prices.wood_pickaxe;}
     if(steps>0&&steps%6===0&&p.inventory.torch>0){const floor=r.tiles.find(t=>t.dug&&!t.scene&&!t.torch&&!t.lava&&!t.portal&&!t.deployment&&t.revealed?.kind!=='water');if(floor){act(w,p.id,{type:'torch',x:floor.x,y:floor.y},now);placedTorches++;}}
    }
    if(!p.tools.length||p.status!=='active')break;
    // Selection uses only public state: visible lava and old torch snapshots.
    // Hidden outcomes/secondary charges are never consulted by either policy.
    const available=candidates.filter(t=>!t.dug&&!t.scene&&!t.bedrock);
    const safeScore=t=>{if(t.lava)return 100;const readings=r.tiles.filter(n=>n.torch&&Math.abs(n.x-t.x)<=1&&Math.abs(n.y-t.y)<=1);return readings.some(n=>n.torch.level==='green')?0:readings.length?2+Math.min(...readings.map(n=>({green:0,yellow:1,orange:2,red:3,black:4})[n.torch.level]??4)):2;};
    const t=prepared?available.reduce((best,t)=>!best||safeScore(t)<safeScore(best)?t:best,null):available[0];if(!t)break;
    act(w,p.id,{type:'mine',x:t.x,y:t.y,confirm:true},now);steps++;
   }
   now+=4000;p.lastSeen=now;tick(w,now);if(steps===20)twentyWallet=p.balance;
   records.push({mined:steps,twentyWallet,wallet:p.settlement?.amount??p.balance,bankrupt:p.pendingBankruptcy||p.settlement?.reason==='余额耗尽'||p.balance===0,materialCost,purchases,craftedTools,craftedShields,placedTorches,earned:p.totalEarned,lost:p.totalLost});
  }
  const n=records.length,rate=fn=>Number((records.filter(fn).length/n).toFixed(5));
  return {samples:n,opportunities:prepared?40:20,policy:prepared?'Uses real iron/sticks to craft shields; crafts stone/wood picks before exhaustion, buying a wood pick only with a 6-emerald reserve; uses four starting torches and avoids publicly visible lava or risky torch snapshots. Stays in the starting region.':'No purchases, crafting, torch deployment or manual shields; accepts legitimate automatically equipped loot shields; chooses a seeded random order in the starting region.',startingEmeralds:cash(START_BALANCE),startingTools:'12 actual wooden picks, two shallow uses each; no added test tools or currency',wallet:summary(records.map(r=>r.wallet)),mined:{median:median(records.map(r=>r.mined)),p10:quantile(records.map(r=>r.mined),.1)},netWalletChange:summary(records.map(r=>r.wallet-START_BALANCE)),grossEarned:summary(records.map(r=>r.earned)),losses:summary(records.map(r=>r.lost)),survivedTwentyShare:rate(r=>r.twentyWallet>0),completedBudgetShare:rate(r=>r.mined>=(prepared?40:20)&&r.wallet>0),bankruptBeforeTenShare:rate(r=>r.mined<10&&r.bankrupt),bankruptShare:rate(r=>r.bankrupt),medianCraftMaterialReferenceValue:cash(median(records.map(r=>r.materialCost))||0),medianPurchases:cash(median(records.map(r=>r.purchases))||0),meanCraftedTools:Number((records.reduce((s,r)=>s+r.craftedTools,0)/n).toFixed(3)),meanCraftedShields:Number((records.reduce((s,r)=>s+r.craftedShields,0)/n).toFixed(3)),note:'Crafting spends inventory materials, not emerald cash; reference value discloses their opportunity cost. Wallets include real incidental achievement/loot effects. This is a reproducible strategy sample, not a guaranteed balance or measured human-player cohort.'};
 }
 const playabilityReport={unassisted:playability(false),prepared:playability(true)};
 console.log(JSON.stringify({playability:playabilityReport}));
 const report={version:VERSION,generatedAt:new Date().toISOString(),mode:'independent-seeded-validation',samplesPerLayer:samples,protocol:{...ECONOMY_POLICY,biomes:'Uniform rotation through each configured non-sculk ordinary biome list, including weighted middle entries',tools:'Equal-opportunity yield benchmark only: Netherite, ample durability, level0, no enchantments',penalties:'Yield benchmark shielded; hazardous zeroes retained. Separate opening-strategy cohorts use real wallets, finite tools, liquid damage and explosions.',excluded:'Yield benchmark excludes achievements, material resale, trading, purchases, treasure, renewable clusters, elapsed-time monsters, dragon effects and structure bonuses',interpretation:'Targets are gross mining yield over 20 opportunities, not wallet guarantees or complete-round earnings. Single medians include zero-yield hazards; positive medians are also disclosed.'},miningPolicy:MINING_REWARD_POLICY,explosionPolicy:EXPLOSION_POLICY,layers:rows.map(({fittedScale,...r})=>r),playability:playabilityReport,withinTenPercent:rows.every(r=>Math.abs(r.relativeError)<=.10)};
 for(const directory of ['tests','public/downloads'])mkdirSync(path.join(root,directory),{recursive:true});
 for(const name of ['tests/balance-report.json','public/downloads/balance.json'])writeFileSync(path.join(root,name),JSON.stringify(report,null,2)+'\n');
 if(!report.withinTenPercent)process.exitCode=1;
}
