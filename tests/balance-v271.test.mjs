import test from 'node:test';
import assert from 'node:assert/strict';
import {choosePublicCell,rememberTorches,runMiner,publicEndGateReady} from '../scripts/lib/v271-simulation.mjs';

function publicBoard(){
 const tiles=Array.from({length:25},(_,index)=>({x:index%5,y:Math.floor(index/5),dug:false,bedrock:false,material:'stone'}));
 Object.assign(tiles[6],{dug:true,torch:{level:'green',placedAt:1}});
 return {self:{tools:[{id:'pick',type:'iron_pickaxe',rawDurability:2}],inventory:{}},region:{id:'public',dimension:'overworld',stratum:'shallow',size:5,tiles}};
}

test('simulation decisions use public torch observations and never select a disclosed hazard',()=>{
 const state=publicBoard(),knowledge=new Map();rememberTorches(state.region,knowledge);
 state.region.tiles[0].lava={warning:true};state.region.tiles[1].scan={kind:'iron',secondaryTnt:true};
 const cell=choosePublicCell(state,{knowledge,random:()=>.5});
 assert.ok(cell);assert.ok(!cell.lava&&!cell.scan?.secondaryTnt);
 assert.ok(cell.x<=2&&cell.y<=2,'green neighbours are preferred');
});

test('unpublished outcomes cannot steer the verification agent',()=>{
 const first=publicBoard(),second=structuredClone(first);
 for(const tile of first.region.tiles)tile.outcome={kind:'diamond',amount:10000};
 for(const tile of second.region.tiles)tile.outcome={kind:'tnt',percent:23};
 const a=choosePublicCell(first,{random:()=>.25}),b=choosePublicCell(second,{random:()=>.25});
 assert.deepEqual([a.x,a.y],[b.x,b.y]);
});

test('screened policy declines a fully disclosed high-risk frontier while the blind policy is unchanged',()=>{
 const tiles=Array.from({length:9},(_,index)=>({x:index%3,y:Math.floor(index/3),dug:false,bedrock:false,material:'stone'}));
 Object.assign(tiles[4],{dug:true,torch:{level:'black',placedAt:1}});
 const state={self:{tools:[{id:'pick',type:'iron_pickaxe',rawDurability:2}],inventory:{}},region:{id:'risk',dimension:'overworld',stratum:'shallow',size:3,tiles}};
 assert.equal(choosePublicCell(state,{strategy:'screened',random:()=>.5}),null);
 assert.ok(choosePublicCell(state,{strategy:'blind',random:()=>.5}));
});

test('a complete expedition returns for the End only after both published gate requirements are met',()=>{
 assert.equal(publicEndGateReady({eyes:12,required:12,surveyedRegions:2,requiredRegions:3}),false);
 assert.equal(publicEndGateReady({eyes:11,required:12,surveyedRegions:3,requiredRegions:3}),false);
 assert.equal(publicEndGateReady({eyes:12,required:12,surveyedRegions:3,requiredRegions:3}),true);
 assert.equal(publicEndGateReady({opened:true}),true);
});

test('real-game strategy replay pays for equipment and reconciles every cent deterministically',()=>{
 const options={seed:271123,targetLayer:'shallow',strategy:'screened',mode:'solo',opportunities:40};
 const first=runMiner(options),second=runMiner(options);
 assert.deepEqual(first,second);
 assert.equal(first.errors.length,0);
 assert.equal(first.final,first.startingBalance+first.totalEarned-first.totalLost-first.expenses);
 assert.equal(first.points,first.opened>=10?first.final:0);
 assert.ok(first.torchPlacements>0);
 assert.ok(first.actionCounts.mine>=10);
 assert.ok(first.recycledTools+first.craftedTools+first.purchasedTools>0,'ordinary finite tools really require replenishment');
});
