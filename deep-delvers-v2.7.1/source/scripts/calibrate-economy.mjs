/** Historical V2.5 contract diagnostic (not V2.7.1 final-settlement calibration) using production region generation and
 * the actual mining action. Fit seeds and validation seeds are disjoint.
 * Published legacy coefficients are immutable; --calibrate is retired. Default
 * validates by replaying ordinary, shielded 20-opportunity excavations.
 * No live rooms, network, user wallets or random hidden outcomes are rewritten.
 */
import {readFileSync,writeFileSync,mkdirSync} from 'node:fs';
import path from 'node:path';
import {createWorld,join,act,generateRegion} from '../game/engine.mjs';
import {BIOMES,VERSION} from '../game/config.mjs';
import {LEGACY_REWARD_POLICY,LEGACY_LAYER_TARGETS as LAYER_TARGETS,LEGACY_LAYER_REWARD_SCALES as LAYER_REWARD_SCALES,LEGACY_LAYER_SINGLE_CAPS as LAYER_SINGLE_CAPS,TNT_MINIMUMS,median,rewardAtScale} from '../game/economy.mjs';
const root=path.resolve(import.meta.dirname,'..');
const fit=process.argv.includes('--calibrate');
if(fit)throw new Error('Published legacy coefficients are immutable. Use balance-v271.mjs to measure current-policy complete rounds.');
const ECONOMY_POLICY={...LEGACY_REWARD_POLICY,miningPolicyVersion:'2.5.0',benchmarkOpportunities:20};
const supplied=process.argv.find(a=>a.startsWith('--samples='));
const samples=supplied?Number(supplied.split('=')[1]):2048;
if(!Number.isInteger(samples)||samples<64||samples>8192)throw new Error('Samples must be an integer between 64 and 8192.');
const baseTime=1_800_000_000_000;
function quantile(values,q){const a=[...values].sort((x,y)=>x-y);return a.length?a[Math.floor((a.length-1)*q)]:0;}
const rows=[];
for(const [layer,target] of Object.entries(LAYER_TARGETS)){
 const yields=[],payments=[],rawRuns=[];let observedHazards=0,attempts=0;
 const dimension=['nether','end'].includes(layer)?layer:'overworld';
 const depth=layer==='shallow'?0:layer==='middle'?1:3;
 const descriptor={dimension,stratum:layer,depth,generationVersion:7,structure:null};
 for(let sample=0;sample<samples;sample++){
  const seed=(fit?250000:980000)+sample*7919+Object.keys(LAYER_TARGETS).indexOf(layer)*3571;
  const w=createWorld({policyVersion:'2.5.2',now:baseTime,seed,id:`balance-${layer}-${sample}`});
  const p=join(w,{id:'benchmark-miner',name:'固定采样矿工'},baseTime);
  const pool=BIOMES[layer].filter(b=>b.id!=='deep_dark');
  const biome=pool[sample%pool.length];
  const r=generateRegion(w,{dimension,gx:1,gy:depth,depth,forceStratum:layer,forceStructure:false,forceBiome:biome},baseTime);
  p.regionId=r.id;p.balance=1_000_000_000;p.shield=10000;
  p.tools=[{id:'benchmark-pick',type:'netherite_pickaxe',durability:10000,maxDurability:10000,enchants:{}}];p.equippedToolId='benchmark-pick';
  // Equal exposure, no side rewards: liquid-covered cells still pay zero. The
  // shields only keep each controlled sample alive for all 20 opportunities.
  r.firstPearlAt=Number.MAX_SAFE_INTEGER;r.pearlCount=5;
  if(w.endGate)w.endGate.opened=true;
  let gross=0,steps=0;const raw=[];
  const candidates=r.tiles.filter(t=>!t.bedrock&&!t.scene);
  let order=seed>>>0;for(let i=candidates.length-1;i>0;i--){order=(Math.imul(order,1664525)+1013904223)>>>0;const j=order%(i+1);[candidates[i],candidates[j]]=[candidates[j],candidates[i]];}
  for(const t of candidates){
   if(steps>=ECONOMY_POLICY.benchmarkOpportunities)break;
   const now=baseTime+1000*(steps+1);p.webUntil=0;p.lastSeen=now;
   const baseAmount=Math.max(0,t.outcome?.amount||0);
   act(w,p.id,{type:'mine',x:t.x,y:t.y,confirm:true},now);
   const opened=r.tiles[t.y*r.size+t.x],payment=Math.max(0,opened.revealed?.amount||0);
   gross+=payment;if(payment>0){payments.push(payment);raw.push(baseAmount);}
   if(['lava','web'].includes(opened.revealed?.kind)||opened.revealed?.eventId)observedHazards++;
   steps++;attempts++;
  }
  if(steps!==ECONOMY_POLICY.benchmarkOpportunities)throw new Error(`Insufficient benchmark cells: ${layer}`);
  yields.push(gross);rawRuns.push(raw);
 }
 const measured=median(yields),scale=LAYER_REWARD_SCALES[layer];
 let fittedScale=scale;
 if(fit){
  const medianAt=scale=>median(rawRuns.map(run=>run.reduce((sum,amount)=>sum+rewardAtScale(amount,descriptor,scale),0)));
  let lo=0,hi=1;while(medianAt(hi)<target&&hi<128)hi*=2;
  if(medianAt(hi)<target)throw new Error(`Target ${layer} exceeds the permitted payout cap.`);
  for(let i=0;i<45;i++){const mid=(lo+hi)/2;if(medianAt(mid)<target)lo=mid;else hi=mid;}
  fittedScale=Number(((lo+hi)/2).toFixed(8));
 }
 const row={layer,samples,opportunitiesPerSample:ECONOMY_POLICY.benchmarkOpportunities,target:target/100,median:measured/100,p10:quantile(yields,.1)/100,p90:quantile(yields,.9)/100,relativeError:Number(((measured-target)/target).toFixed(5)),scale,fittedScale,nonzeroRewardMedian:median(payments)/100,nonzeroRewardP90:quantile(payments,.9)/100,maxObservedReward:payments.reduce((a,b)=>Math.max(a,b),0)/100,singleRewardCap:LAYER_SINGLE_CAPS[layer]/100,tntMinimumBeforeProtection:TNT_MINIMUMS[layer]/100,observedPenaltyShare:Number((observedHazards/attempts).toFixed(5))};
 rows.push(row);console.log(JSON.stringify(row));
}
if(fit){
 const filename=path.join(root,'game/economy.mjs'),old=readFileSync(filename,'utf8');
 const scales=Object.fromEntries(rows.map(r=>[r.layer,r.fittedScale]));
 const replacement=`export const LAYER_REWARD_SCALES = Object.freeze(${JSON.stringify(scales)});`;
 const updated=old.replace(/export const LAYER_REWARD_SCALES = Object\.freeze\([^;]+\);/,replacement);
 if(updated===old)throw new Error('Calibration declaration not found or no changes needed.');
 writeFileSync(filename,updated);console.log('Fixed coefficients updated. Run npm run balance:report for independent validation.');
}else{
 const report={version:VERSION,generatedAt:new Date().toISOString(),mode:'historical-v25-gross-diagnostic',policyVersion:'2.5.2',currentPolicy:false,samplesPerLayer:samples,protocol:{...ECONOMY_POLICY,biomes:'Uniform rotation through each configured non-sculk ordinary biome list, including weighted middle entries',tools:'Netherite; ample durability; level 0; no enchantments',penalties:'Shielded to complete equal-length samples; hazardous cells still yield zero according to production rules',excluded:'Achievements, material resale, player trading, purchases, map treasure, renewable clusters, elapsed-time monsters, dragon penalties, structure bonuses',interpretation:'Targets are gross mining yield over 20 opportunities, not individual wallets, net profit, or every player payout'},layers:rows.map(({fittedScale,...r})=>r),withinTenPercent:rows.every(r=>Math.abs(r.relativeError)<=.10),singleRewardCapsRespected:rows.every(r=>r.maxObservedReward<=r.singleRewardCap)};
 for(const directory of ['tests','public/downloads'])mkdirSync(path.join(root,directory),{recursive:true});
 for(const name of ['tests/balance-legacy-report.json','public/downloads/balance-legacy.json'])writeFileSync(path.join(root,name),JSON.stringify(report,null,2)+'\n');
 if(!report.withinTenPercent||!report.singleRewardCapsRespected)process.exitCode=1;
}
