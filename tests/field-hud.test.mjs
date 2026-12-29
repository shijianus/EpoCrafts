import test from 'node:test';
import assert from 'node:assert/strict';
import {createWorld,generateRegion,view} from '../game/engine.mjs';
import {actionPickups,MAX_PICKUPS} from '../components/game/action-pickups.mjs';

test('exterior bedrock depends on real remaining pearl opportunities and the current lowest row',()=>{
 const now=1796700000000;
 const world=createWorld({now,seed:12,id:'field-floor'});
 const first=world.regions[world.startRegionId];
 assert.equal(view(world,null,now).region.bedrockFloor,false);
 first.pearlAttempts=first.total;
 assert.equal(view(world,null,now).region.bedrockFloor,true);
 const deeper=generateRegion(world,{gx:first.gx,gy:first.gy+1,depth:1,forceStructure:false},now);
 let projected=view(world,null,now);
 assert.equal(projected.region.bedrockFloor,false);
 assert.equal(projected.worldRegions.find(region=>region.id===deeper.id).bedrockFloor,false);
 world.dragon.defeatedAt=now;
 projected=view(world,null,now);
 assert.equal(projected.region.bedrockFloor,false);
 assert.equal(projected.worldRegions.find(region=>region.id===deeper.id).bedrockFloor,true);
});

test('pickups show committed mining gains, cap at five, and ignore a replayed reveal or crafting',()=>{
 const action={type:'mine',x:0,y:0};
 const before={world:{id:'w'},self:{id:'p',inventory:{stone:1},tools:[]},region:{id:'r',tiles:[{x:0,y:0,dug:false}]}};
 const after={world:before.world,self:{...before.self,eyeContribution:1,inventory:{stone:2,coal:4,iron:1,torch:2}},region:{id:'r',tiles:[{x:0,y:0,dug:true,revealed:{collection:{claimed:true,rewardAmount:125,bonusPearl:{regionId:'next'},bonusItems:[{kind:'ender_eye',quantity:1,contributed:true}]}}}]}};
 const actual=actionPickups(before,after,action);
 assert.equal(actual.length,MAX_PICKUPS);
 assert.deepEqual(actual.slice(0,4),[{item:'emerald',amount:125},{item:'pearl',amount:1},{item:'ender_eye',amount:1},{item:'stone',amount:1}]);
 assert.deepEqual(actionPickups(after,after,action),[]);
 assert.deepEqual(actionPickups(before,after,{type:'craft'}),[]);
 assert.deepEqual(actionPickups(before,{...after,self:{...after.self,id:'other'}},action),[]);
});
