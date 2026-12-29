/** Current-policy measurement, always using actual production actions.
 * `frontier` recruits join an established expedition through a public portal,
 * first earn their own tools in the middle layer, and pay their own supplies.
 * `solo` recruits discover every route and pay their full solo progression cost.
 * Neither is silently represented as an observed population average.
 */
import {mkdirSync,writeFileSync,readFileSync,appendFileSync} from 'node:fs';
import {createHash} from 'node:crypto';
import path from 'node:path';
import {runMiner,LAYERS} from './lib/v271-simulation.mjs';
import {VERSION} from '../game/config.mjs';
import {ECONOMY_POLICY,LAYER_TARGETS,LAYER_BASE_CAPS,LAYER_SINGLE_CAPS,LAYER_REWARD_SCALES,LAYER_BENCHMARK_MINES,median} from '../game/economy.mjs';

const root=path.resolve(import.meta.dirname,'..');
const sourceFiles=['game/engine.mjs','game/economy.mjs','game/config.mjs','game/progression.mjs','game/pearl-expansion.mjs','game/armor.mjs','game/rail-host.mjs','game/rail-network.mjs','scripts/lib/v271-simulation.mjs'];
const sourceHashes=Object.fromEntries(sourceFiles.map(file=>[file,createHash('sha256').update(readFileSync(path.join(root,file))).digest('hex')]));
const startedAt=new Date().toISOString();

const option=(name,fallback)=>{const arg=process.argv.find(value=>value.startsWith(`--${name}=`));return arg?Number(arg.split('=')[1]):fallback;};
const samples=option('samples',64),soloSamples=option('solo-samples',4),overrideOpportunities=option('opportunities',0);
const training=process.argv.includes('--training');
if(!Number.isInteger(samples)||samples<4||samples>2048)throw new Error('samples must be an integer from 4 to 2048');
if(!Number.isInteger(soloSamples)||soloSamples<0||soloSamples>512)throw new Error('solo-samples must be an integer from 0 to 512');
if(overrideOpportunities&&(!Number.isInteger(overrideOpportunities)||overrideOpportunities<10||overrideOpportunities>100))throw new Error('opportunities must be an integer from 10 to 100');
const mean=values=>values.length?values.reduce((sum,value)=>sum+value,0)/values.length:null;
const percentile=(values,fraction)=>{const sorted=[...values].sort((a,b)=>a-b);return sorted.length?sorted[Math.floor((sorted.length-1)*fraction)]:null;};
const money=amount=>amount==null?null:Number((amount/100).toFixed(4));
mkdirSync(path.join(root,'tests'),{recursive:true});
const casesFile=path.join(root,`tests/balance-v271${training?'-training':''}-cases.ndjson`);writeFileSync(casesFile,'');
const records=[],rows=[];
for(const mode of ['frontier','solo']){
 const count=mode==='solo'?soloSamples:samples;
 if(!count)continue;
 for(const [layerIndex,layer] of LAYERS.entries())for(const strategy of ['blind','screened']){
  const cohort=[],opportunities=overrideOpportunities||LAYER_BENCHMARK_MINES[layer];
  for(let sample=0;sample<count;sample++){
   const seed=(training?2_710_000:11_271_000)+sample*7919+layerIndex*3571;
   const result=runMiner({seed,sample,targetLayer:layer,strategy,mode,opportunities});
   if(result.errors.length)throw new Error(`Unexpected production action errors: ${JSON.stringify(result)}`);
   if(result.final!==result.startingBalance+result.totalEarned-result.totalLost-result.expenses)throw new Error(`Accounting mismatch: ${JSON.stringify(result)}`);
   cohort.push(result);records.push(result);appendFileSync(casesFile,JSON.stringify(result)+'\n');
  }
  const entered=cohort.filter(result=>result.reached.includes(layer)),finals=cohort.map(result=>result.points),qualified=cohort.filter(result=>result.opened>=ECONOMY_POLICY.minMined),completed=cohort.filter(result=>result.completed);
  const row={mode,layer,strategy,samples:count,requestedLayerOpportunities:opportunities,designFinalSettlementMean:LAYER_TARGETS[layer]/100,observedMean:money(mean(finals)),stageEntryRate:entered.length/count,stageParticipantMean:money(mean(entered.map(result=>result.points))),median:money(median(finals)),p10:money(percentile(finals,.1)),p90:money(percentile(finals,.9)),qualifiedMean:money(mean(qualified.map(result=>result.points))),completedMean:money(mean(completed.map(result=>result.points))),completionRate:completed.length/count,bankruptcyRate:cohort.filter(result=>result.bankrupt).length/count,threshold200Rate:cohort.filter(result=>result.thresholdReached).length/count,meanOpened:mean(cohort.map(result=>result.opened)),meanLayerOpened:mean(cohort.map(result=>result.layerOpened)),meanGrossEarned:money(mean(cohort.map(result=>result.totalEarned))),meanLoss:money(mean(cohort.map(result=>result.totalLost))),meanCashEquipmentCost:money(mean(cohort.map(result=>result.expenses))),meanRecycledBlocks:mean(cohort.map(result=>result.recycledBlocks)),meanSupplyTools:mean(cohort.map(result=>result.recycledTools)),meanCraftedTools:mean(cohort.map(result=>result.craftedTools)),meanPurchasedTools:mean(cohort.map(result=>result.purchasedTools)),meanTorches:mean(cohort.map(result=>result.torchPlacements)),meanSimulatedMinutes:mean(cohort.map(result=>result.minutes))};
  rows.push(row);console.log(JSON.stringify(row));
 }
}
const mixes=['frontier','solo'].flatMap(mode=>LAYERS.map(layer=>{const pair=rows.filter(row=>row.mode===mode&&row.layer===layer);if(pair.length!==2)return null;const participants=records.filter(record=>record.mode===mode&&record.targetLayer===layer&&record.reached.includes(layer)),points=participants.map(record=>record.points);return {mode,layer,strategyMix:'50% blind / 50% screened assigned before play',samplesAssigned:pair.reduce((sum,row)=>sum+row.samples,0),stageParticipants:participants.length,designMean:LAYER_TARGETS[layer]/100,standardizedStageMean:pair.every(row=>row.stageParticipantMean!=null)?mean(pair.map(row=>row.stageParticipantMean)):null,standardization:'Equal weight to each strategy among stage entrants; assigned failures remain in rows and raw records',mean:money(mean(points)),median:money(median(points)),p90:money(percentile(points,.9)),threshold200Rate:participants.length?participants.filter(record=>record.thresholdReached).length/participants.length:0,relativeMeanError:points.length?mean(points)/LAYER_TARGETS[layer]-1:null};}).filter(Boolean));
const sourceUnchangedAtFinish=sourceFiles.every(file=>createHash('sha256').update(readFileSync(path.join(root,file))).digest('hex')===sourceHashes[file]);
for(const mix of mixes){mix.standardizedRelativeMeanError=mix.standardizedStageMean==null?null:mix.standardizedStageMean/mix.designMean-1;mix.withinTwentyPercent=mix.standardizedRelativeMeanError!=null&&Math.abs(mix.standardizedRelativeMeanError)<=.2;}
const riskBandDeclaration=readFileSync(path.join(root,'game/engine.mjs'),'utf8').match(/const generation8Bands=[^;]+;/)?.[0]||'Legacy aggregate encounter bands';
const report={riskBandDeclaration,agentPolicyVersion:'public-risk-avoidance-v3',baselineReport:'balance-v271-baseline.json',startedAt,sourceHashes,sourceUnchangedAtFinish,version:VERSION,policyVersion:ECONOMY_POLICY.version,generatedAt:new Date().toISOString(),mode:training?'training-seeds':'independent-validation-seeds',seedProtocol:`${training?2710000:11271000} + sample*7919 + layerIndex*3571; paired strategy seeds; choices use only public view state`,policy:{targetDefinition:'One player, one final round settlement; five stage design means. These are not per-region pools or per-20-mines gross payouts.',targetSettlementMeans:Object.fromEntries(Object.entries(LAYER_TARGETS).map(([key,value])=>[key,value/100])),fixedScales:LAYER_REWARD_SCALES,baseCaps:Object.fromEntries(Object.entries(LAYER_BASE_CAPS).map(([key,value])=>[key,value/100])),combinedBonusCaps:Object.fromEntries(Object.entries(LAYER_SINGLE_CAPS).map(([key,value])=>[key,value/100])),conversion:'Actual eligible settlement balance converts 1:1; no cohort normalization or wallet-dependent reward adjustment.'},protocol:{frontier:'A newcomer joins a route and portal already built by a shared team. The newcomer personally gathers initial minerals in the middle layer and pays every subsequent equipment/crafting/recycling cost. Builders’ earlier costs are not attributed to this recruit. It is not a full solo progression run or an end-to-end multiplayer cost-allocation claim.',solo:'A newcomer starts in the natural opening region with the normal starting balance and tools. Every region discovery, crafting, recycle, equipment purchase, water collection, portal construction and dimension entry is a production act. No added shields, cash, inventory, pre-cleared tiles or infinite durability.',strategy:'Both agents manage real equipment and react to an already visible fuse. Screened additionally places/retrieves actual torches, uses their published colour intervals, declines publicly inferred high-risk / certain TNT cells, travels to viable connected new regions or settles when none remain, avoids visible lava and dangerous personal scans, and uses real buckets/scopes when available. Decisions never read hidden outcomes.',stopping:`Pre-registered target-stage activity budgets: ${JSON.stringify(overrideOpportunities?Object.fromEntries(LAYERS.map(layer=>[layer,overrideOpportunities])):LAYER_BENCHMARK_MINES)} successful openings; deeper participants commit longer activity windows. Stop earlier at bankruptcy, no affordable usable tool, no reachable viable excavation, or the disclosed 900-mine / 12000-action safeguard. Unsuccessful routes and failed stage entries are retained. These are not equal-time comparisons.`,excluded:'No player-to-player transfers, stock market arbitrage, paid external rewards or combat optimizer. Solo bot success is not a guarantee for real players.',status:'Design targets require comparison to actual seeded distributions and later public-test telemetry. A target is never reported as an achieved mean merely because it appears in configuration.'},rows,mixes,accountingIdentityChecked:true,records};
mkdirSync(path.join(root,'tests'),{recursive:true});mkdirSync(path.join(root,'public/downloads'),{recursive:true});
const suffix=training?'-training':'';
writeFileSync(path.join(root,`tests/balance-v271${suffix}-report.json`),JSON.stringify(report,null,2)+'\n');
writeFileSync(path.join(root,`public/downloads/balance-v271${suffix}.json`),JSON.stringify(report,null,2)+'\n');
if(!training)writeFileSync(path.join(root,'public/downloads/balance.json'),JSON.stringify(report,null,2)+'\n');
