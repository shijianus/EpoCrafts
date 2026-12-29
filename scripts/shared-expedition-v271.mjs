import {mkdirSync,writeFileSync,readFileSync} from 'node:fs';
import {createHash} from 'node:crypto';
import path from 'node:path';
import {runSharedExpedition} from './lib/v271-simulation.mjs';
import {VERSION} from '../game/config.mjs';
import {ECONOMY_POLICY} from '../game/economy.mjs';

const root=path.resolve(import.meta.dirname,'..');
const sourceFiles=['game/engine.mjs','game/economy.mjs','game/config.mjs','game/progression.mjs','game/pearl-expansion.mjs','game/armor.mjs','game/rail-host.mjs','game/rail-network.mjs','scripts/lib/v271-simulation.mjs'];
const sourceHashes=Object.fromEntries(sourceFiles.map(file=>[file,createHash('sha256').update(readFileSync(path.join(root,file))).digest('hex')]));
const startedAt=new Date().toISOString();

const option=(name,fallback)=>{const argument=process.argv.find(value=>value.startsWith(`--${name}=`));return argument?Number(argument.split('=')[1]):fallback;};
const samples=option('samples',2),recruits=option('recruits',4);
if(!Number.isInteger(samples)||samples<1||samples>32||!Number.isInteger(recruits)||recruits<2||recruits>8)throw new Error('Use 1–32 samples and 2–8 recruits.');
const reports=[];
for(let sample=0;sample<samples;sample++)for(const strategy of ['screened','mixed']){
 const result=runSharedExpedition({seed:12_271_000+sample*7919,sample,recruits,strategy,opportunities:100,maxMines:900});
 if(result.totalSettlement!==result.totalStartingBalance+result.totalEarned-result.totalLost-result.totalCashEquipmentCost)throw new Error(`Shared expedition accounting mismatch: ${JSON.stringify(result)}`);
 if(result.runs.some(run=>run.errors.length))throw new Error(`Unexpected action errors: ${JSON.stringify(result)}`);
 reports.push(result);
 console.log(JSON.stringify({seed:result.seed,strategy,recruits,completeEnd:result.completeEnd,reachedEnd:result.reachedEnd,netherEyes:result.netherEyes,endGateOpened:result.endGateOpened,endRegions:result.endRegions,portalsBuilt:result.portalsBuilt,totalMined:result.totalMined,totalStartingBalance:result.totalStartingBalance/100,totalEarned:result.totalEarned/100,totalLost:result.totalLost/100,totalCashEquipmentCost:result.totalCashEquipmentCost/100,totalSettlement:result.totalSettlement/100,runs:result.runs.map(run=>({opened:run.opened,endOpened:run.layerOpened,settlement:run.points/100,bankrupt:run.bankrupt,reached:run.reached,minutes:run.minutes}))}));
}
const sourceUnchangedAtFinish=sourceFiles.every(file=>createHash('sha256').update(readFileSync(path.join(root,file))).digest('hex')===sourceHashes[file]);
const report={agentPolicyVersion:'public-risk-avoidance-v3',baselineReport:'shared-expedition-v271-baseline.json',startedAt,sourceHashes,sourceUnchangedAtFinish,version:VERSION,policyVersion:ECONOMY_POLICY.version,generatedAt:new Date().toISOString(),mode:'independent-shared-world-replay',seedProtocol:'12271000 + sample*7919; independent of both training and per-stage validation seeds',protocol:{participants:recruits,assignment:'All screened; separately 50% blind / 50% screened in alternating order.',activity:'Sequential recruits share the same real world, discovered geography, constructed portals and contributed End eyes. This is a progression/cost-allocation replay, not a concurrent-server load test.',costs:'Each recruit receives exactly the production starting wallet and finite starter tools. All other equipment is crafted from actual mined materials, bought for actual wallet cash, or obtained through actual recycling vouchers. No prebuilt fixture, injected item, infinite durability or ghost builder.',settlement:'Every recruit settles once. Only then is the shared round finalized through the production round-end tick. Bankrupt attempts and unfinished routes remain in the records.',stopping:'Each recruit seeks 100 End-region openings; earlier bankruptcy/resource exhaustion and the 900-mine / 12000-action guard remain failures. A subsequent recruit inherits only persistent public-world progress, never the previous player’s cleared wallet or inventory.',accounting:'total settlement = all starting wallets + actual earned rewards − actual risk losses − actual cash purchases. Material-based crafting/recycling is recorded separately in each run.'},accountingIdentityChecked:true,reports};
mkdirSync(path.join(root,'tests'),{recursive:true});mkdirSync(path.join(root,'public/downloads'),{recursive:true});
writeFileSync(path.join(root,'tests/shared-expedition-v271-report.json'),JSON.stringify(report,null,2)+'\n');
writeFileSync(path.join(root,'public/downloads/shared-expedition-v271.json'),JSON.stringify(report,null,2)+'\n');
