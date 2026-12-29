import test from 'node:test';
import assert from 'node:assert/strict';
import {createWorld,join,act,view,generateRegion,tick} from './helpers/legacy-engine.mjs';
import {DISCOVERY_RETENTION_MS,recordPearlDiscovery,pruneRegionDiscoveries,publicRegionDiscoveries} from '../game/region-discoveries.mjs';
import {receiveDiscoveries,validDiscovery,pearlWorldPath,pearlPhase} from '../components/game/pearl-discovery.mjs';
import {testDatabase} from './d1-fixture.mjs';
import {handleGameRequest} from '../game/http.mjs';
import {loadRoom,saveRoom,splitWorld} from '../game/storage.mjs';
const NOW=Date.UTC(2026,11,2,12);

function fixture(){
 const w=createWorld({now:NOW,seed:263,id:'pearl-test-world'});join(w,{id:'alice',name:'甲矿工'},NOW);join(w,{id:'bob',name:'乙矿工'},NOW);
 const r=w.regions[w.startRegionId];prepare(w,r);return {w,r,a:w.players.alice,b:w.players.bob};
}
function prepare(w,r){
 Object.assign(r,{pearlCount:0,pearlAttempts:w.refinedExpedition?7:0,firstPearlAt:w.refinedExpedition?8:1,lavaFields:[],monsters:[],nextSpawnAt:NOW+3600000});
 const tile=r.tiles[23];Object.assign(tile,{dug:false,bedrock:false,scene:null,portal:null,outcome:{kind:'iron',quantity:2,amount:137},revealed:null,torch:null,trap:null,lava:null,secondaryTnt:null,bonusItems:[]});
 for(const p of Object.values(w.players)){p.balance=100000;p.tools=[{id:`qa-pick-${p.id}`,type:'diamond_pickaxe',durability:100,maxDurability:100,durabilityVersion:6,enchants:{}}];p.equippedToolId=p.tools[0].id;}
 w.rng=0x12345678;
}
function discover(f){act(f.w,f.a.id,{type:'mine',x:3,y:2,confirm:true},NOW+1000);return f.w.regionDiscoveries[0];}

test('mined pearl carries exact source tile, actor and destination to every room player',()=>{
 const f=fixture();const away=generateRegion(f.w,{dimension:'nether',gx:0,gy:0,depth:2},NOW);f.b.regionId=away.id;f.w.rng=0x12345678;
 const event=discover(f),own=view(f.w,f.a.id,NOW+1001),other=view(f.w,f.b.id,NOW+3500),spectator=view(f.w,null,NOW+3500);
 assert.equal(event.source.regionId,f.r.id);assert.equal(event.source.x,3);assert.equal(event.source.y,2);assert.equal(event.actor.id,f.a.id);
 assert.equal(event.actor.name,'甲矿工');assert.equal(event.startedAt,NOW+1000);assert.equal(event.type,'pearl');
 assert.ok(f.w.regions[event.target.regionId]);assert.notEqual(event.target.regionId,event.source.regionId);
 assert.deepEqual(other.regionDiscoveries,own.regionDiscoveries);assert.deepEqual(spectator.regionDiscoveries,own.regionDiscoveries);
 assert.equal(other.region.dimension,'nether');assert.equal(f.a.regionId,f.r.id,'finding a pearl must never teleport its owner');
 assert.equal(f.r.tiles[23].revealed.collection.bonusPearl.discoveryId,event.id);
 assert.equal(f.a.inventory.pearl,undefined);
});
test('animation queue is durable in room metadata and its public projection omits private state',()=>{
 const f=fixture(),event=discover(f);event.secretReward=900;event.actor.inventory={diamond:999};event.source.hiddenOutcome={kind:'diamond'};
 const split=splitWorld(f.w),stored=JSON.parse(split.meta);assert.equal(stored.regionDiscoveries[0].id,event.id);
 const pub=publicRegionDiscoveries(f.w,NOW+1001)[0];assert.equal(pub.secretReward,undefined);assert.equal(pub.actor.inventory,undefined);assert.equal(pub.source.hiddenOutcome,undefined);
 pub.actor.name='changed';assert.equal(event.actor.name,'甲矿工');
});
test('repeat tile actions and duplicate records cannot throw or create a second region',()=>{
 const f=fixture(),event=discover(f),count=Object.keys(f.w.regions).length;
 assert.throws(()=>act(f.w,f.a.id,{type:'mine',x:3,y:2,confirm:true},NOW+2000));
 assert.equal(recordPearlDiscovery(f.w,f.a,f.r,f.w.regions[event.target.regionId],NOW+2000),event);
 assert.equal(f.w.regionDiscoveries.length,1);assert.equal(Object.keys(f.w.regions).length,count);
});
test('retained delivery survives a slow poll but expires without deleting geography',()=>{
 const f=fixture(),event=discover(f);assert.equal(view(f.w,f.b.id,event.startedAt+DISCOVERY_RETENTION_MS).regionDiscoveries.length,1);
 assert.equal(view(f.w,f.b.id,event.startedAt+DISCOVERY_RETENTION_MS+1).regionDiscoveries.length,0);
 pruneRegionDiscoveries(f.w,event.startedAt+DISCOVERY_RETENTION_MS+1);assert.equal(f.w.regionDiscoveries.length,0);assert.ok(f.w.regions[event.target.regionId]);
});
test('event retention stays bounded and old saves without this additive field remain playable',()=>{
 const f=fixture();delete f.w.regionDiscoveries;assert.deepEqual(view(f.w,f.a.id,NOW).regionDiscoveries,[]);tick(f.w,NOW);
 for(let i=0;i<80;i++)recordPearlDiscovery(f.w,f.a,f.r,{...f.r,id:`target-${i}`,gx:i+1},NOW+i);
 assert.equal(f.w.regionDiscoveries.length,64);assert.equal(f.w.regionDiscoveries[0].target.regionId,'target-16');
 assert.equal(f.w.schemaVersion,11);
});

async function request(db,{action,cookie='',now=NOW,requestId=crypto.randomUUID()}={}){
 const origin='https://local-pearl.example',room='qa-pearl-http';
 const response=await handleGameRequest(new Request(`${origin}/api/game?room=${room}`,{method:action?'POST':'GET',headers:{...(cookie?{cookie}:{}),...(action?{'content-type':'application/json',origin}:{})},...(action?{body:JSON.stringify({room,action,requestId})}:{})}),{DB:db},{now});
 return {status:response.status,data:await response.json(),cookie:response.headers.get('set-cookie')?.split(';')[0]||cookie};
}
async function session(db,name){const guest=await request(db),joined=await request(db,{cookie:guest.cookie,action:{type:'join',name}});assert.equal(joined.status,200);return {cookie:guest.cookie,id:joined.data.state.self.id};}
async function readyHttp(db){const snapshot=await loadRoom(db,'qa-pearl-http'),world=structuredClone(snapshot.world);prepare(world,world.regions[world.startRegionId]);assert.equal((await saveRoom(db,'qa-pearl-http',snapshot,world,NOW)).saved,true);}
test('two independent HTTP sessions observe one committed pearl event and retries reuse it',async()=>{
 const db=testDatabase();try{
  const a=await session(db,'真实甲'),b=await session(db,'真实乙');await readyHttp(db);
  const action={type:'mine',x:3,y:2,confirm:true},requestId='pearl263-idempotency';
  const mined=await request(db,{cookie:a.cookie,action,requestId,now:NOW+1000});assert.equal(mined.status,200,mined.data.error);
  const observer=await request(db,{cookie:b.cookie,now:NOW+3500});assert.notEqual(observer.data.state.self.id,mined.data.state.self.id);assert.deepEqual(observer.data.state.regionDiscoveries,mined.data.state.regionDiscoveries);
  const retried=await request(db,{cookie:a.cookie,action,requestId,now:NOW+4000});assert.equal(retried.status,200);assert.equal(retried.data.repeated,true);assert.deepEqual(retried.data.state.regionDiscoveries,mined.data.state.regionDiscoveries);
  assert.equal((await loadRoom(db,'qa-pearl-http')).world.regionDiscoveries.length,1);
 }finally{db.close();}
});
test('a racing second session cannot duplicate the discovery animation or destination',async()=>{
 const db=testDatabase();try{
  const a=await session(db,'竞速甲'),b=await session(db,'竞速乙');await readyHttp(db);
  const results=await Promise.all([a,b].map(p=>request(db,{cookie:p.cookie,action:{type:'mine',x:3,y:2,confirm:true},now:NOW+1000})));
  assert.deepEqual(results.map(r=>r.status).sort(),[200,400]);
  const {world}=await loadRoom(db,'qa-pearl-http');assert.equal(world.regionDiscoveries.length,1);assert.equal(world.expansionCount,1);assert.equal(Object.keys(world.regions).length,2);
 }finally{db.close();}
});

test('first join is a baseline, live 2.5s polls replay the full flight exactly once',()=>{
 const f=fixture(),event=discover(f),opts={worldKey:'room:one',worldId:f.w.id,now:NOW};
 const baseline=receiveDiscoveries(null,[],opts);assert.equal(baseline.deliveries.length,0);
 const live=receiveDiscoveries(baseline,[event],{...opts,now:NOW+3500});assert.equal(live.deliveries.length,1);assert.equal(live.deliveries[0].mode,'flight');
 assert.equal(receiveDiscoveries(live,[event],{...opts,now:NOW+6000}).deliveries.length,0);
 assert.equal(receiveDiscoveries(null,[event],{...opts,now:NOW+3500}).deliveries.length,0,'reload must not re-hide an already visible region');
});
test('reconnect catches up with an arrival cue, reduced motion omits flight, and expired events stay silent',()=>{
 const f=fixture(),event=discover(f),opts={worldKey:'room:one',worldId:f.w.id,now:NOW};const baseline=receiveDiscoveries(null,[],opts);
 assert.equal(receiveDiscoveries(baseline,[event],{...opts,now:NOW+15000}).deliveries[0].mode,'arrival');
 assert.equal(receiveDiscoveries(baseline,[event],{...opts,now:NOW+2000,reducedMotion:true}).deliveries[0].mode,'arrival');
 assert.equal(receiveDiscoveries(baseline,[event],{...opts,now:NOW+62000}).deliveries.length,0);
});
test('room or world changes reset delivery and reject stale events from a previous game',()=>{
 const f=fixture(),event=discover(f),opts={worldKey:'room:one',worldId:f.w.id,now:NOW+2000};const seen=receiveDiscoveries(null,[event],opts);
 const switched=receiveDiscoveries(seen,[event],{...opts,worldKey:'different:two',worldId:'other-world'});assert.equal(switched.reset,true);assert.equal(switched.deliveries.length,0);assert.equal(switched.seen.length,0);
 const returned=receiveDiscoveries(switched,[event],opts);assert.equal(returned.deliveries.length,0);
});
test('malformed source positions, destinations, times and dimensions never reach CSS',()=>{
 const f=fixture(),event=discover(f);assert.equal(validDiscovery(event,f.w.id,NOW+3500),true);
 for(const mutate of [e=>e.source.x=10,e=>e.source.size=0,e=>e.target.gx=Infinity,e=>e.target.gy=NaN,e=>e.target.dimension='elsewhere',e=>e.startedAt=NOW+100000,e=>e.target.regionId=e.source.regionId]){const bad=structuredClone(event);mutate(bad);assert.equal(validDiscovery(bad,f.w.id,NOW+3500),false);}
});
test('pearl position stays on the actual source tile for resized and distant scene coordinates',()=>{
 const f=fixture(),event=discover(f);event.source.gx=-2;event.source.gy=3;event.target.gx=5;event.target.gy=4;
 for(const [size,step] of [[240,324],[570,730]]){
  const path=pearlWorldPath(event,size,step);assert.equal(path.from.x,-2*step-size/2+3.5*size/10);assert.equal(path.from.y,3*step-size/2+2.5*size/10);assert.deepEqual(path.target,{x:5*step,y:4*step});assert.ok(path.lift.y<path.from.y);assert.ok(path.mid.y<Math.min(path.from.y,path.target.y));
 }
});
test('discovery lifecycle has distinct emergence, flight, impact, materialization and cleanup phases',()=>{
 assert.equal(pearlPhase(0),'emerge');assert.equal(pearlPhase(299),'emerge');assert.equal(pearlPhase(300),'flight');
 assert.equal(pearlPhase(999),'flight');assert.equal(pearlPhase(1000),'reveal');
 assert.equal(pearlPhase(1449),'reveal');assert.equal(pearlPhase(1450),'arrived');
 assert.equal(pearlPhase(4949),'arrived');assert.equal(pearlPhase(4950),'done');
 assert.equal(pearlPhase(0,'arrival'),'reveal');assert.equal(pearlPhase(449,'arrival'),'reveal');assert.equal(pearlPhase(450,'arrival'),'arrived');
 assert.equal(pearlPhase(3949,'arrival'),'arrived');assert.equal(pearlPhase(3950,'arrival'),'done');
});
