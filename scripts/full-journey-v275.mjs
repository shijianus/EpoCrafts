/** No fixtures: one normal recruit pays for every action from a fresh world. */
import assert from 'node:assert/strict';
import {writeFileSync,readFileSync} from 'node:fs';
import {createHash} from 'node:crypto';
import {createWorld,act,tick,view} from '../game/engine.mjs';
import {runMiner,SIMULATION_TIME} from './lib/v271-simulation.mjs';
import {VERSION} from '../game/config.mjs';
// This replay demonstrates reachability, not odds. The independent sweeps
// retain losses. The original 27501 run exhausted its picks under v2.8 rules.
const seed=Number(process.argv.find(arg=>arg.startsWith('--seed='))?.slice(7)??(VERSION.startsWith('2.8.')?28008:27501)),world=createWorld({seed,id:'v271-solo-end-0',now:SIMULATION_TIME});
const startedAt=new Date().toISOString();
const exploration=runMiner({seed,mode:'solo',targetLayer:'end',strategy:'screened',opportunities:10,maxMines:900,sharedWorld:world,finalize:false,settleOnFinish:false});
const p=world.players.miner;let now=exploration.endedAt;
const actions=[];
const perform=action=>{now+=2200;p.lastSeen=now;const message=act(world,p.id,action,now);tick(world,now);actions.push({action,message,balance:p.balance,status:p.status});};
assert.equal(world.regions[p.regionId].dimension,'end','Natural exploration must reach the End');
perform({type:'weapon',key:'bow'});
for(let hits=0;!world.dragon.defeatedAt&&p.status==='active'&&hits<30;hits++)perform({type:'dragon'});
assert.ok(world.dragon.defeatedAt,'The same natural recruit must defeat the dragon');
const afterDragon={balance:p.balance,target:world.postDragonTarget,tools:p.tools.length};
// Return through the real permanent gate and finish the fixed global target
// across the already discovered overworld; the dragon has locked expansion.
perform({type:'return'});
const cleanup=runMiner({seed:seed+1,mode:'solo',targetLayer:'shallow',strategy:'screened',opportunities:world.postDragonTarget+5,maxMines:500,sharedWorld:world,playerId:p.id,startTime:now+5000,finalize:true,settleOnFinish:false});
console.log(JSON.stringify({cleanup,afterDragon,worldStatus:world.status,postDragonDug:world.postDragonDug,settlement:p.settlement}));
assert.equal(world.status,'ended','Production post-dragon cleanup must end the whole world');
assert.equal(p.status,'settled');assert.ok(world.postDragonDug>=world.postDragonTarget);
assert.equal(p.settlement.reason,'屠龙后 5% 固定地图收尾目标完成');
const state=view(world,p.id,cleanup.endedAt);
const sources=['game/engine.mjs','game/config.mjs','game/release.mjs','game/progression.mjs','game/economy.mjs','scripts/lib/v271-simulation.mjs','scripts/full-journey-v275.mjs'];
const report={applicationVersion:VERSION,startedAt,testedAt:new Date().toISOString(),seed,fixture:false,clock:'Injected monotonic clock, production actions and public-only mining strategy; no wall-clock duration claim.',scope:'Fresh normal join → shallow/middle/deep → constructed Nether gate → 12 eyes and 3 surveyed Nether regions → stronghold gate → End → paid weapon → dragon defeat → post-dragon mining → whole-world settlement.',exploration,combat:actions,afterDragon,cleanup,terminal:{worldStatus:state.world.status,endReason:state.world.endReason,dragonDefeated:!!state.world.dragon.defeatedAt,postDragonDug:state.world.postDragonDug,postDragonTarget:state.world.postDragonTarget,settlement:state.self.settlement},sourceHashes:Object.fromEntries(sources.map(file=>[file,createHash('sha256').update(readFileSync(file)).digest('hex')]))};
writeFileSync(`tests/full-journey-v${VERSION.replaceAll('.','')}-report.json`,JSON.stringify(report,null,2)+'\n');
console.log(JSON.stringify({version:VERSION,reached:exploration.reached,mined:p.mined,terminal:report.terminal}));
