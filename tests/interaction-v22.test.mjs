import {miningCredit} from '../game/economy.mjs';
import test from 'node:test';
import assert from 'node:assert/strict';
import {createWorld,join,act,tick,view,migrateWorld} from './helpers/legacy-engine.mjs';
import {BIOME_RISKS,BIOMES,DAY,EXPLOSION_FUSE_MS,WORLD_SCHEMA_VERSION} from '../game/config.mjs';
import {testDatabase} from './d1-fixture.mjs';
import {handleGameRequest} from '../game/http.mjs';
import {createRoom,loadRoom,saveRoom} from '../game/storage.mjs';

const NOW=Date.UTC(2026,10,22,12),ORIGIN='https://game.example';
const copy=value=>structuredClone(value);
const tile=(region,x,y)=>region.tiles[y*region.size+x];
const possessions=p=>copy({balance:p.balance,inventory:p.inventory,tools:p.tools,equippedToolId:p.equippedToolId,achievements:p.achievements,totalEarned:p.totalEarned,totalLost:p.totalLost});

function toolsFor(p,durability=1000){
  p.tools=[{id:`regression-pick-${p.id}`,type:'diamond_pickaxe',durability,maxDurability:durability,enchants:{}}];
  p.equippedToolId=p.tools[0].id;
}
function fixture(seed=2291){
  const world=createWorld({now:NOW,seed,id:`interaction-${seed}`});
  join(world,{id:'alice',name:'阿矿'},NOW);
  const player=world.players.alice,region=world.regions[player.regionId];
  player.balance=100_000;toolsFor(player);delete region.stratum;
  Object.assign(region,{generationVersion:5,material:'stone',structure:null,locked:false,noise:0,dug:0,total:100,pearlCount:5,pearlAttempts:0,firstPearlAt:999,lavaFields:[],monsters:[],portals:[],nextSpawnAt:NOW+1_000_000});
  for(const t of region.tiles)Object.assign(t,{bedrock:false,dug:false,material:'stone',outcome:{kind:'iron',quantity:3,amount:137},revealed:null,secondaryTnt:null,bonusItems:[],torch:null,trap:null,lava:null,portal:null});
  return {world,player,region};
}
function second(f,id='bob'){
  join(f.world,{id,name:id==='bob'?'小矿':`矿工${id}`},NOW);
  const p=f.world.players[id];p.balance=100_000;toolsFor(p);return p;
}
function neighbor(f,{id='next-region',dimension=f.region.dimension,gx=f.region.gx+1,gy=f.region.gy,depth=f.region.depth}={}){
  const r=copy(f.region);Object.assign(r,{id,dimension,gx,gy,depth,dug:0,monsters:[],portals:[],lavaFields:[]});
  f.world.regions[id]=r;return r;
}
function mine(f,x=0,y=0,at=NOW+1000,{creeper=false,retainRandom=false}={}){
  // These two PRNG states isolate a rare encounter from all unrelated fixtures.
  // Actual hidden rewards, pearl expansion, event scheduling and payout still use
  // the public engine entry point; no test-only event resolver is involved.
  if(!retainRandom)f.world.rng=creeper?1:0x12345678;
  return act(f.world,f.player.id,{type:'mine',x,y,confirm:true},at);
}
function pearlReady(region){region.pearlCount=0;region.pearlAttempts=0;region.firstPearlAt=1;}
function tnt(f,x=0,y=0,at=NOW+1000,percent=20){
  tile(f.region,x,y).outcome={kind:'tnt',percent};mine(f,x,y,at);
  const event=f.world.explosions.at(-1);assert.equal(event.type,'tnt');return event;
}
function creeper(f,at=NOW+1000){
  mine(f,0,0,at,{creeper:true});
  const event=f.world.explosions.at(-1);assert.equal(event?.type,'creeper','ordinary payout must independently activate the encounter');return event;
}
function clearRectangle(region,x,y,width,height){
  for(let yy=y;yy<y+height;yy++)for(let xx=x;xx<x+width;xx++)Object.assign(tile(region,xx,yy),{dug:true,bedrock:false,outcome:null,revealed:{kind:'empty',name:'已开采',amount:0,by:'测试矿工'},torch:null,trap:null,lava:null,portal:null});
}
async function request(db,{action,cookie='',room='v22-test',now=NOW,requestId=crypto.randomUUID()}={}){
  const req=new Request(`${ORIGIN}/api/game?room=${room}`,{method:action?'POST':'GET',headers:{...(cookie?{cookie}:{}),...(action?{'content-type':'application/json',origin:ORIGIN}:{})},...(action?{body:JSON.stringify({room,action,requestId})}:{})});
  const response=await handleGameRequest(req,{DB:db},{now});
  return {status:response.status,data:await response.json(),cookie:response.headers.get('set-cookie')?.split(';')[0]||cookie};
}
async function httpMiner(db,name,room='v22-test'){
  const guest=await request(db,{room});
  const joined=await request(db,{room,cookie:guest.cookie,action:{type:'join',name}});
  assert.equal(joined.status,200,joined.data.error);
  return {cookie:guest.cookie,id:joined.data.state.self.id};
}
async function prepareHttpPearl(db,room='v22-test'){
  const snapshot=await loadRoom(db,room),world=copy(snapshot.world),region=world.regions[world.startRegionId];
  Object.assign(region,{generationVersion:5,structure:null,monsters:[],lavaFields:[],nextSpawnAt:NOW+1_000_000});pearlReady(region);
  if(world.refinedExpedition){region.firstPearlAt=8;region.pearlAttempts=7;}
  Object.assign(tile(region,0,0),{dug:false,bedrock:false,material:'stone',outcome:{kind:'iron',quantity:3,amount:137},revealed:null,trap:null,torch:null,lava:null});
  for(const p of Object.values(world.players)){p.balance=100_000;toolsFor(p);}
  world.rng=0x12345678;
  assert.equal((await saveRoom(db,room,snapshot,world,NOW)).saved,true);
  return world;
}

test('v2.2 fresh areas have no artificial arrival holes, and natural outcomes contain neither chest nor creeper',()=>{
  for(let seed=1;seed<=120;seed++){
    const w=createWorld({now:NOW,seed,id:`full-start-${seed}`}),r=w.regions[w.startRegionId];
    assert.equal(w.schemaVersion,WORLD_SCHEMA_VERSION);
    assert.equal(r.tiles.length,100);assert.equal(r.total,100);assert.equal(r.dug,0);
    for(const t of r.tiles){assert.equal(t.dug,false);assert.equal(t.bedrock,false);assert.equal(t.material,'stone');assert.ok(t.outcome);assert.ok(!['chest','creeper'].includes(t.outcome.kind));}
  }
});

test('automatically generated shallow, middle and deep regions are full and restrict bedrock to deep overworld',()=>{
  let deepBedrock=0;const depths=new Set();
  for(let seed=1;seed<=14;seed++){
    const f=fixture(seed);f.player.balance=10_000_000;
    // Re-arm only the source pity fixture to sample actual newRegion output;
    // pearl probability/caps are tested separately from terrain generation.
    for(let i=0;i<9;i++){pearlReady(f.region);mine(f,i,0,NOW+(i+1)*EXPLOSION_FUSE_MS,{retainRandom:true});}
    for(const r of Object.values(f.world.regions).filter(r=>r.id!==f.region.id)){
      depths.add(Math.min(2,r.depth));assert.equal(r.dug,0);
      assert.equal(r.total,r.tiles.filter(t=>!t.bedrock&&!t.scene).length);
      for(const t of r.tiles){assert.equal(t.dug,!!t.scene);assert.equal(t.revealed,null);if(t.scene){assert.equal(t.outcome,null);continue;}if(t.bedrock){assert.equal(r.dimension,'overworld');assert.ok(r.depth>=2);deepBedrock++;}else{assert.ok(t.outcome);assert.ok(!['chest','creeper'].includes(t.outcome.kind));}}
    }
  }
  assert.deepEqual([...depths].sort(),[0,1,2]);assert.ok(deepBedrock>0);
});

test('a pearl is automatic shared expansion with a claimed marker, no inventory pearl and no teleport',()=>{
  const f=fixture(),bob=second(f);pearlReady(f.region);
  mine(f,2,3);
  assert.equal(Object.keys(f.world.regions).length,2);
  assert.equal(f.world.expansionCount,1);assert.equal(f.region.pearlCount,1);
  assert.equal(f.player.regionId,f.region.id);assert.deepEqual([f.player.x,f.player.y],[2,3]);
  assert.equal(f.player.inventory.pearl,undefined);assert.equal(f.player.pearlDiscoveries,1);
  const opened=tile(f.region,2,3);assert.equal(opened.revealed.collection.claimed,true);
  const created=opened.revealed.collection.bonusPearl;
  assert.ok(created?.regionId);assert.ok(f.world.regions[created.regionId]);
  assert.equal(view(f.world,bob.id,NOW+1000).regions.some(r=>r.id===created.regionId),true);
  assert.equal(view(f.world,null,NOW+1000).regions.length,2);
  assert.equal(view(f.world,f.player.id,NOW+1000).catalog.some(p=>p.id==='pearl'),false);
  const before=possessions(f.player),size=Object.keys(f.world.regions).length;
  assert.throws(()=>act(f.world,f.player.id,{type:'pearl'},NOW+1100));
  assert.deepEqual(possessions(f.player),before);assert.equal(Object.keys(f.world.regions).length,size);
});

test('connected world travel is free, includes formerly diagonal paths, and rejects other dimensions',()=>{
  const f=fixture();
  const defs={left:[-1,0],right:[1,0],up:[0,-1],down:[0,1]};
  for(const [id,[gx,gy]]of Object.entries(defs))neighbor(f,{id,gx,gy,depth:0});
  neighbor(f,{id:'diagonal',gx:1,gy:1});neighbor(f,{id:'other-dimension',dimension:'nether',gx:1,gy:0});
  const before=possessions(f.player),count=f.world.expansionCount;
  for(const [direction]of Object.entries(defs)){
    const current=view(f.world,f.player.id,NOW+100);
    assert.equal(current.region.neighbors[direction].id,direction);
    act(f.world,f.player.id,{type:'travel',regionId:direction},NOW+200);
    assert.equal(f.player.regionId,direction);assert.equal(view(f.world,f.player.id,NOW+200).region.id,direction);
    act(f.world,f.player.id,{type:'travel',regionId:f.region.id},NOW+300);
  }
  assert.deepEqual(possessions(f.player),before);assert.equal(f.world.expansionCount,count);
  act(f.world,f.player.id,{type:'travel',regionId:'diagonal'},NOW+350);assert.equal(f.player.regionId,'diagonal');act(f.world,f.player.id,{type:'travel',regionId:f.region.id},NOW+360);
  for(const regionId of ['other-dimension','missing'])assert.throws(()=>act(f.world,f.player.id,{type:'travel',regionId},NOW+400));
  assert.equal(f.player.regionId,f.region.id);
});

test('the HTTP receipt for a pearl mining request prevents a second payout or second expansion',async()=>{
  const db=testDatabase();
  try{
    const alice=await httpMiner(db,'珍珠甲'),before=await prepareHttpPearl(db);
    const action={type:'mine',x:0,y:0,confirm:true},requestId='v22-pearl-once-only';
    const first=await request(db,{cookie:alice.cookie,action,requestId,now:NOW+1000});
    assert.equal(first.status,200,first.data.error);
    const retry=await request(db,{cookie:alice.cookie,action,requestId,now:NOW+2000});
    assert.equal(retry.status,200,retry.data.error);assert.equal(retry.data.repeated,true);
    assert.equal(first.data.state.world.expansionCount,1);assert.equal(retry.data.state.world.expansionCount,1);
    assert.equal(retry.data.state.regions.length,2);assert.equal(retry.data.state.self.regionId,before.startRegionId);
    assert.deepEqual(retry.data.state.self.inventory,first.data.state.self.inventory);
    assert.deepEqual(retry.data.state.self.tools,first.data.state.self.tools);
    assert.equal(retry.data.state.self.balance,first.data.state.self.balance);
    const stored=(await loadRoom(db,'v22-test')).world;
    assert.equal(stored.regions[before.startRegionId].pearlCount,1);
    assert.equal(stored.players[alice.id].mined,1);
  }finally{db.close();}
});

test('two real HTTP sessions racing for one pearl block create exactly one public region',async()=>{
  const db=testDatabase();
  try{
    const a=await httpMiner(db,'珍珠甲'),b=await httpMiner(db,'珍珠乙');await prepareHttpPearl(db);
    const action={type:'mine',x:0,y:0,confirm:true};
    const results=await Promise.all([request(db,{cookie:a.cookie,action,now:NOW+1000}),request(db,{cookie:b.cookie,action,now:NOW+1000})]);
    assert.deepEqual(results.map(r=>r.status).sort(),[200,400]);
    const {world}=await loadRoom(db,'v22-test');
    assert.equal(Object.keys(world.regions).length,2);assert.equal(world.expansionCount,1);
    assert.equal(world.regions[world.startRegionId].pearlCount,1);
    assert.equal(world.players[a.id].mined+world.players[b.id].mined,1);
    assert.equal(world.players[a.id].balance+world.players[b.id].balance,200_000+miningCredit(137,world.regions[world.startRegionId]));
    for(const p of Object.values(world.players)){assert.equal(p.regionId,world.startRegionId);assert.equal(p.inventory.pearl,undefined);}
  }finally{db.close();}
});

test('deep automatic discoveries keep the End closed until Nether-eye construction',()=>{
  const f=fixture();Object.assign(f.region,{depth:2,gy:2,stratum:'deep',biome:{id:'deepslate',name:'深板岩矿层',materials:['deepslate']},material:'deepslate'});
  for(let i=0;i<6;i++){pearlReady(f.region);mine(f,i,1,NOW+(i+1)*1000);assert.equal(f.player.regionId,f.region.id);assert.equal(f.world.endUnlocked,false);assert.equal(f.world.dragon.unlockedAt,null);assert.equal(f.world.endRegionId,null);}
  assert.equal(f.world.endGate.eyes,0);assert.ok(Object.values(f.world.regions).some(r=>r.structure));
});

test('a newly entered Nether has 100 closed ordinary tiles and no bedrock or free central floor',()=>{
  const f=fixture();clearRectangle(f.region,0,0,3,4);
  f.player.portalUnlocked=true;f.player.inventory.obsidian=10;f.player.inventory.flint=1;
  act(f.world,f.player.id,{type:'portal',x:0,y:0,width:3,height:4},NOW+100);
  const id=f.region.portals[0].id;
  act(f.world,f.player.id,{type:'ignite',portalId:id},NOW+200);
  act(f.world,f.player.id,{type:'enter',portalId:id},NOW+300);
  const nether=f.world.regions[f.player.regionId];assert.equal(nether.dimension,'nether');assert.equal(nether.total,100);
  for(const t of nether.tiles){assert.equal(t.bedrock,false);assert.equal(t.dug,false);assert.ok(t.outcome);assert.ok(!['creeper','chest'].includes(t.outcome.kind));}
});

test('only a private map changes the winning miner reward into a chest; a rival cannot claim that chest',()=>{
  for(const rival of [false,true]){
    const f=fixture(rival?232:231),bob=second(f);f.player.inventory.map=1;f.region.structure={id:'trail_ruins',name:'古迹废墟',bonus:1};
    act(f.world,f.player.id,{type:'map'},NOW+100);const target=copy(f.player.mapTarget);
    assert.equal(tile(f.region,target.x,target.y).outcome.kind,'iron');
    assert.equal(view(f.world,bob.id,NOW+100).region.tiles.some(t=>t.mapTarget),false);
    const miner=rival?bob:f.player,balance=miner.balance,iron=miner.inventory.iron||0;
    f.world.rng=0x12345678;
    act(f.world,miner.id,{type:'mine',x:target.x,y:target.y,confirm:true},NOW+1000);
    assert.equal(f.player.mapTarget,null);
    const opened=tile(f.region,target.x,target.y);
    assert.equal(opened.revealed.kind,rival?'iron':'chest');
    assert.ok(miner.inventory.iron>iron);assert.ok(miner.balance>balance);
    if(rival)assert.equal(miner.balance-balance,miningCredit(137,f.region));
    else{assert.ok(opened.revealed.loot);assert.equal(Object.keys(opened.revealed.loot).some(k=>['map','scope','shield','pearl'].includes(k)),false);}
    const after=possessions(miner);
    assert.throws(()=>act(f.world,miner.id,{type:'mine',x:target.x,y:target.y,confirm:true},NOW+1500));
    assert.deepEqual(possessions(miner),after);
  }
});

test('a creeper is an independent visible event after normal ore payout, never hidden content or a tile monster',()=>{
  const f=fixture(),bob=second(f);f.player.inventory.scope=1;
  act(f.world,f.player.id,{type:'scope',x:0,y:0},NOW+100);
  assert.equal(f.player.scans[`${f.region.id}:0:0`].kind,'iron');
  const iron=f.player.inventory.iron||0,stone=f.player.inventory.stone||0,balance=f.player.balance;
  const event=creeper(f);
  assert.equal(f.player.inventory.iron,iron+3);assert.equal(f.player.inventory.stone,stone+1);assert.equal(f.player.balance,balance+miningCredit(137,f.region));
  assert.equal(tile(f.region,0,0).revealed.kind,'iron');assert.equal(tile(f.region,0,0).revealed.collection.claimed,true);
  assert.equal(f.region.monsters.some(m=>m.type==='creeper'),false);
  const own=view(f.world,f.player.id,NOW+1000),other=view(f.world,bob.id,NOW+1000);
  assert.equal(own.region.tiles[0].monster,undefined);assert.equal(other.region.tiles[0].monster,undefined);
  assert.equal(own.events[0].id,event.id);assert.equal(own.events[0].targetsSelf,true);assert.equal(other.events[0].targetsSelf,false);
  assert.equal('targetIds'in other.events[0],false);assert.equal('baseBalances'in other.events[0],false);
  assert.equal(other.region.monsters.some(m=>m.type==='creeper'),false);
});

test('a creeper detonates exactly at its fuse deadline, debits only its trigger once, and never becomes a repeated attacker',()=>{
  const f=fixture(),bob=second(f),event=creeper(f);
  const before=f.player.balance,bobBefore=bob.balance;
  assert.equal(event.explodeAt-event.startedAt,EXPLOSION_FUSE_MS);
  tick(f.world,event.explodeAt-1);assert.equal(event.status,'fusing');assert.equal(f.player.balance,before);
  tick(f.world,event.explodeAt);
  const expected=Math.max(1,Math.round(before*event.percent/100));
  assert.equal(event.status,'exploded');assert.equal(f.player.balance,before-expected);assert.equal(event.losses[f.player.id],expected);assert.equal(bob.balance,bobBefore);
  for(const at of [event.explodeAt,event.explodeAt+1,event.explodeAt+12_000,event.explodeAt+24_000])tick(f.world,at);
  assert.equal(f.player.balance,before-expected);assert.equal(bob.balance,bobBefore);
  assert.equal(f.region.monsters.length,0);assert.equal(f.player.levelUnlocked,false);
  assert.equal(tile(f.region,0,0).revealed.kind,'iron','the explosion cannot replace the already claimed ore');
});

test('direct penalty tiles and triggered player traps cannot stack an extra random creeper encounter',()=>{
  for(const kind of ['tnt','lava','web','trap','burn']){
    const f=fixture();
    if(kind==='tnt')tile(f.region,0,0).outcome={kind:'tnt',percent:20};
    if(kind==='lava')tile(f.region,0,0).outcome={kind:'lava',amount:100,burnDamage:10,burnSteps:3};
    if(kind==='web')tile(f.region,0,0).outcome={kind:'web'};
    if(kind==='trap')tile(f.region,0,0).trap={tier:1,ownerId:'another-miner',placedAt:NOW};
    if(kind==='burn')f.player.burn={damage:10,steps:3,stacks:1};
    mine(f,0,0,NOW+1000,{creeper:true});
    assert.equal(f.world.explosions.some(e=>e.type==='creeper'),false,kind);
    assert.equal(f.world.explosions.length,kind==='tnt'?1:0,kind);
  }
});

test('TNT waits for its fuse and a shield blocks exactly one of two scheduled explosions',()=>{
  const f=fixture();f.player.shield=1;
  const first=tnt(f,0,0,NOW+1000);assert.throws(()=>tnt(f,1,0,first.explodeAt-1),/结算/);
  assert.equal(first.explodeAt-first.startedAt,EXPLOSION_FUSE_MS);
  const before=f.player.balance;
  assert.equal(tile(f.region,0,0).revealed.eventId,first.id);assert.equal(tile(f.region,0,0).revealed.eventType,'tnt');
  tick(f.world,first.explodeAt-1);assert.equal(f.player.shield,1);assert.equal(f.player.balance,before);
  tick(f.world,first.explodeAt);assert.equal(f.player.shield,0);assert.equal(first.losses[f.player.id],0);assert.equal(f.player.balance,before);
  const secondEvent=tnt(f,1,0,first.explodeAt);
  tick(f.world,secondEvent.explodeAt);assert.equal(secondEvent.losses[f.player.id],20_000);assert.equal(f.player.balance,before-20_000);
  assert.equal(tile(f.region,0,0).revealed.kind,'empty');assert.equal(tile(f.region,1,0).revealed.kind,'empty');
  tick(f.world,secondEvent.explodeAt+1000);assert.equal(f.player.balance,before-20_000);
});

test('travelling away does not cancel a fuse and its target still receives an off-region warning',()=>{
  const f=fixture(),next=neighbor(f),event=tnt(f),before=f.player.balance;
  act(f.world,f.player.id,{type:'travel',regionId:next.id},NOW+1500);
  assert.equal(f.player.regionId,next.id);
  const visible=view(f.world,f.player.id,NOW+1500);
  assert.equal(visible.events.some(e=>e.id===event.id&&e.targetsSelf),true);
  assert.equal(visible.region.explosions.some(e=>e.id===event.id),false);
  tick(f.world,event.explodeAt);assert.equal(f.player.balance,before-20_000);assert.equal(event.status,'exploded');
});

test('voluntary cashout waits for all fuses, freezes actions and trading, and records the debited balance once',()=>{
  const f=fixture(),bob=second(f),next=neighbor(f);
  act(f.world,f.player.id,{type:'list',item:'stick',quantity:1,price:47},NOW+100);
  const listing=f.world.market[0].id;
  // Old saves may already have two committed fuses, even with the new mining lock.
  const first=tnt(f,0,0,NOW+1000),last={...structuredClone(first),id:'prior-fuse',x:1,explodeAt:first.explodeAt+500},before=f.player.balance;
  f.world.explosions.push(last);
  act(f.world,f.player.id,{type:'settle',confirm:true},NOW+1800);
  assert.equal(f.player.status,'active');assert.equal(f.player.settlement,null);assert.equal(f.player.settlementPending.readyAt,last.explodeAt);
  assert.equal(f.world.settlements.length,0);assert.equal(f.world.market.some(l=>l.id===listing),false);
  for(const action of [{type:'craft',item:'wood_pickaxe',quantity:1},{type:'buy',item:'stick',quantity:1},{type:'travel',regionId:next.id},{type:'shield'}])assert.throws(()=>act(f.world,f.player.id,action,NOW+1900),/清算|结算/);
  assert.throws(()=>act(f.world,bob.id,{type:'purchase',listingId:listing},NOW+1900));
  tick(f.world,first.explodeAt);assert.equal(f.player.status,'active');assert.ok(f.player.settlementPending);assert.equal(f.player.balance,before-20_000);
  tick(f.world,last.explodeAt);assert.equal(f.player.status,'settled');assert.equal(f.player.settlement.amount,before-40_000);assert.equal(f.player.settlementPending,null);
  assert.deepEqual(f.player.inventory,{});assert.deepEqual(f.player.tools,[]);
  tick(f.world,last.explodeAt+1);assert.equal(f.world.settlements.filter(s=>s.playerId===f.player.id).length,1);
});

test('breaking the last pick cannot cash out ahead of an already triggered fuse',()=>{
  const f=fixture();toolsFor(f.player,1);
  const event=tnt(f),before=f.player.balance;
  assert.equal(f.player.tools.length,0);assert.equal(f.player.status,'active');assert.ok(f.player.settlementPending);
  tick(f.world,event.explodeAt-1);assert.equal(f.player.settlement,null);
  tick(f.world,event.explodeAt);assert.equal(f.player.status,'settled');assert.equal(f.player.settlement.amount,before-20_000);
  assert.match(f.player.settlement.reason,/镐子/);
});

test('round expiry forces outstanding fuses to resolve before final balances are archived and cleared',()=>{
  const f=fixture();f.world.endsAt=NOW+1500;
  const event=tnt(f),before=f.player.balance;
  assert.ok(event.explodeAt>f.world.endsAt);
  tick(f.world,f.world.endsAt);
  assert.equal(event.status,'exploded');assert.equal(f.world.status,'ended');
  assert.equal(f.player.settlement.amount,before-20_000);assert.equal(f.player.balance,0);
  const records=copy(f.world.settlements);tick(f.world,event.explodeAt+DAY);assert.deepEqual(f.world.settlements,records);
});

test('an unlevelled miner can buy a weapon and kill the transient creeper before its fuse for a first kill',()=>{
  const f=fixture();f.world.netherUnlocked=true;f.player.netherUnlocked=true;f.player.inventory.redstone=6;
  act(f.world,f.player.id,{type:'weapon',key:'bow'},NOW+100);
  assert.equal(f.player.levelUnlocked,false);
  const event=creeper(f),lost=f.player.totalLost;
  act(f.world,f.player.id,{type:'attack',targetId:event.id},event.explodeAt-1);
  assert.equal(event.status,'defused');assert.equal(event.hp,0);assert.equal(f.player.levelUnlocked,true);assert.equal(f.player.xp,35);
  tick(f.world,event.explodeAt);assert.equal(f.player.totalLost,lost);assert.equal(f.region.monsters.some(m=>m.type==='creeper'),false);
});

test('a strike at the exact fuse deadline is too late, and TNT is never an attackable creature',()=>{
  for(const kind of ['creeper','tnt']){
    const f=fixture();f.world.netherUnlocked=true;f.player.netherUnlocked=true;f.player.inventory.redstone=6;
    act(f.world,f.player.id,{type:'weapon',key:'bow'},NOW+100);
    const event=kind==='creeper'?creeper(f):tnt(f),before=f.player.balance;
    const at=kind==='creeper'?event.explodeAt:event.startedAt+100;
    assert.throws(()=>act(f.world,f.player.id,{type:'attack',targetId:event.id},at));
    assert.equal(f.player.levelUnlocked,false);
    if(kind==='creeper'){assert.equal(event.status,'exploded');assert.ok(f.player.balance<before);}
    else{assert.equal(event.status,'fusing');assert.equal(f.player.balance,before);}
  }
});

test('another armed miner may defuse a last-pick target event and release its pending settlement',()=>{
  const f=fixture(),bob=second(f);f.world.netherUnlocked=true;bob.netherUnlocked=true;bob.inventory.redstone=6;
  act(f.world,bob.id,{type:'weapon',key:'bow'},NOW+100);toolsFor(f.player,1);
  const event=creeper(f),before=f.player.balance;
  assert.ok(f.player.settlementPending);assert.equal(f.player.status,'active');
  act(f.world,bob.id,{type:'attack',targetId:event.id},NOW+1500);
  assert.equal(event.status,'defused');assert.equal(bob.levelUnlocked,true);assert.equal(bob.xp,35);
  assert.equal(f.player.status,'settled');assert.equal(f.player.settlement.amount,before);
  tick(f.world,event.explodeAt);assert.equal(f.player.settlement.amount,before);
});

test('bulk crafting consumes the entire scaled recipe and creates separate tool instances',()=>{
  const f=fixture();f.player.inventory.iron=20;f.player.inventory.stick=10;
  const oldIds=new Set(f.player.tools.map(t=>t.id)),balance=f.player.balance;
  act(f.world,f.player.id,{type:'craft',item:'iron_pickaxe',quantity:7},NOW+100);
  assert.equal(f.player.inventory.iron,6);assert.equal(f.player.inventory.stick,3);assert.equal(f.player.balance,balance);
  const crafted=f.player.tools.filter(t=>!oldIds.has(t.id));assert.equal(crafted.length,7);assert.equal(new Set(crafted.map(t=>t.id)).size,7);
  for(const t of crafted){assert.equal(t.type,'iron_pickaxe');assert.equal(t.durability,2);assert.equal(t.maxDurability,2);}
  f.player.inventory.iron=9;
  act(f.world,f.player.id,{type:'craft',item:'bucket',quantity:3},NOW+200);
  assert.equal(f.player.inventory.bucket,3);assert.equal(f.player.inventory.iron,0);
  assert.equal(f.world.achievements.filter(a=>a.id==='first_bucket').length,1);
});

test('bulk crafting preflights every ingredient, output overflow and strict numeric quantities atomically',()=>{
  for(const missing of ['iron','stick']){
    const f=fixture();f.player.inventory.iron=10;f.player.inventory.stick=5;f.player.inventory[missing]-=1;
    const before=possessions(f.player),sequence=f.world.sequence;
    assert.throws(()=>act(f.world,f.player.id,{type:'craft',item:'iron_pickaxe',quantity:5},NOW+100),/材料|不足/);
    assert.deepEqual(possessions(f.player),before);assert.equal(f.world.sequence,sequence);
  }
  for(const quantity of [0,-1,1.5,100,NaN,Infinity,-Infinity,Number.MAX_SAFE_INTEGER,'2','',null,true,{},[]]){
    const f=fixture();f.player.inventory.stick=1000;const before=possessions(f.player),sequence=f.world.sequence;
    assert.throws(()=>act(f.world,f.player.id,{type:'craft',item:'wood_pickaxe',quantity},NOW+100),String(quantity));
    assert.deepEqual(possessions(f.player),before);assert.equal(f.world.sequence,sequence);
  }
  const f=fixture();f.player.inventory.stick=100;f.player.inventory.coal=100;f.player.inventory.torch=Number.MAX_SAFE_INTEGER;
  const before=possessions(f.player);assert.throws(()=>act(f.world,f.player.id,{type:'craft',item:'torch',quantity:1},NOW+100));assert.deepEqual(possessions(f.player),before);
  for(const item of ['__proto__','constructor','toString'])assert.throws(()=>act(f.world,f.player.id,{type:'craft',item,quantity:1},NOW+100));
});

test('bulk count defaults to one for old clients and accepts the explicit upper boundary of 99',()=>{
  const f=fixture();f.player.inventory.stick=300;f.player.inventory.coal=300;const torch=f.player.inventory.torch;
  act(f.world,f.player.id,{type:'craft',item:'torch'},NOW+100);
  act(f.world,f.player.id,{type:'craft',item:'torch',quantity:99},NOW+200);
  assert.equal(f.player.inventory.torch,torch+100);assert.equal(f.player.inventory.stick,200);assert.equal(f.player.inventory.coal,100);
});

test('a collected reward cannot be mined again but its floor still accepts legal torch and bucket interactions',()=>{
  const f=fixture();mine(f);
  const before=possessions(f.player),mined=f.player.mined,dug=f.region.dug;
  assert.throws(()=>mine(f,0,0,NOW+2000));assert.deepEqual(possessions(f.player),before);assert.equal(f.player.mined,mined);assert.equal(f.region.dug,dug);
  act(f.world,f.player.id,{type:'torch',x:0,y:0},NOW+2100);assert.ok(tile(f.region,0,0).torch);
  mine(f,1,0,NOW+2500);f.player.inventory.bucket=1;f.player.bucketContent='water';
  act(f.world,f.player.id,{type:'bucket',mode:'pour',x:1,y:0},NOW+2600);
  assert.equal(tile(f.region,1,0).revealed.kind,'water');assert.equal(f.player.bucketContent,null);
  act(f.world,f.player.id,{type:'bucket',mode:'collect',x:1,y:0},NOW+2700);assert.equal(f.player.bucketContent,'water');
  assert.throws(()=>mine(f,1,0,NOW+3000));
});

test('each biome really spawns its configured advanced creatures only for online level-unlocked miners',()=>{
  const defs=Object.values(BIOMES).flat();
  for(const [id,risk]of Object.entries(BIOME_RISKS)){
    const f=fixture(),bob=second(f),biome=defs.find(b=>b.id===id);assert.ok(biome,id);
    f.region.biome=copy(biome);f.region.structure=null;f.region.nextSpawnAt=NOW+100;
    f.region.dimension=id==='end_islands'?'end':BIOMES.nether.some(b=>b.id===id)?'nether':'overworld';
    tick(f.world,NOW+100);assert.equal(f.region.monsters.length,0,id);
    f.player.levelUnlocked=true;
    tick(f.world,NOW+101);assert.equal(f.region.monsters.length,1,id);
    const monster=f.region.monsters[0];assert.ok(risk.monsterPool.includes(monster.type),`${id}: ${monster.type}`);
    const initial=f.player.balance,bobInitial=bob.balance;
    tick(f.world,monster.nextAttackAt);
    assert.ok(f.player.balance<initial,id);assert.equal(bob.balance,bobInitial,id);
    assert.equal(view(f.world,bob.id,monster.nextAttackAt).region.monsters.length,0,id);
    assert.equal(view(f.world,f.player.id,monster.nextAttackAt).region.monsters.length,1,id);
  }
});

function legacyFixture(){
  const f=fixture(2301),r=f.region,p=f.player;f.world.schemaVersion=3;r.generationVersion=3;
  for(const [x,y]of [[4,4],[5,4],[4,5],[5,5]])Object.assign(tile(r,x,y),{dug:true,outcome:null,revealed:{kind:'empty',name:'抵达空地',amount:0,at:NOW}});
  r.total-=4;
  tile(r,5,4).torch={count:3,level:'orange',color:'orange',placedAt:NOW+1,ownerName:p.name};
  const portal={id:'legacy-portal',type:'nether',x:4,y:5,width:1,height:1,active:true,collapsed:false,uses:1,capacity:4,ownerId:p.id,visitors:[p.id],obsidian:10,targetRegionId:null};
  r.portals.push(portal);tile(r,4,5).portal=portal.id;
  r.lavaFields=[{id:'legacy-lava',x:5,y:5,cells:[55],revealed:false,base:{kind:'lava',amount:100,burnDamage:10,burnSteps:3}}];
  Object.assign(tile(r,0,0),{bedrock:true,material:'bedrock',outcome:null});r.total--;
  tile(r,1,0).outcome={kind:'chest',amount:6000,loot:{gold:2}};
  tile(r,2,0).outcome={kind:'creeper',percent:17};
  Object.assign(tile(r,3,0),{dug:true,outcome:null,revealed:{kind:'gold',name:'黄金',quantity:2,amount:573,by:p.name,at:NOW+20}});
  Object.assign(tile(r,4,0),{material:'obsidian',materialOverride:'obsidian',outcome:{kind:'empty',amount:0,quantity:0}});
  Object.assign(tile(r,5,0),{dug:true,outcome:null,revealed:{kind:'tnt',name:'TNT',amount:-500,by:p.name,at:NOW+21}});
  r.dug=2;r.noise=8;r.locked=true;r.wardenDefeated=false;
  r.monsters=[{id:'old-creeper',type:'creeper',name:'苦力怕',hp:34,maxHp:34,x:5,y:0,nextAttackAt:NOW+5000},{id:'old-warden',type:'warden',name:'监守者',hp:211,maxHp:280,x:4,y:4,nextAttackAt:NOW+7000}];
  Object.assign(p,{balance:8127,mined:2,level:3,xp:339,levelUnlocked:true,netherUnlocked:true,portalUnlocked:true,returnAnchor:{regionId:r.id,x:4,y:5,portalId:portal.id},mapTarget:{regionId:r.id,x:1,y:0,createdAt:NOW+10},enchants:{fortune:1}});
  p.inventory={stick:19,coal:7,iron:13,stone:7,torch:2,bucket:1};
  p.scans={[`${r.id}:1:0`]:{kind:'chest',at:NOW+11},[`${r.id}:2:0`]:{kind:'creeper',at:NOW+12},[`${r.id}:8:0`]:{kind:'iron',at:NOW+13}};
  f.world.market=[{id:'kept-order',item:'coal',name:'煤炭',quantity:2,price:47,sellerId:p.id,sellerName:p.name,createdAt:NOW+15,tools:null}];
  f.world.settlements=[{id:'past-settlement',playerId:'past-miner',name:'老矿工',amount:4639,at:NOW-100,reason:'主动提前退出',mined:91,level:4,totalEarned:7347,totalLost:2708}];
  return f;
}

test('schema-3 repair is idempotent, fills only untouched arrivals and preserves economy, deployments and warden state',()=>{
  const f=legacyFixture(),before=copy(f.world),oldRegion=before.regions[f.region.id],oldPlayer=before.players[f.player.id];
  assert.equal(migrateWorld(f.world,NOW+100),true);assert.equal(f.world.schemaVersion,WORLD_SCHEMA_VERSION);
  assert.equal(f.world.id,before.id);assert.equal(f.world.startedAt,before.startedAt);assert.equal(f.world.endsAt,before.endsAt);
  assert.equal(f.world.rng,before.rng);assert.equal(f.world.sequence,before.sequence);
  assert.deepEqual(possessions(f.player),possessions(oldPlayer));assert.deepEqual(f.world.market,before.market);assert.deepEqual(f.world.settlements,before.settlements);
  for(const key of ['level','xp','levelUnlocked','netherUnlocked','portalUnlocked','enchants','shield','burn','bucketContent','webUntil'])assert.deepEqual(f.player[key],oldPlayer[key],key);
  assert.equal(f.player.mined,oldPlayer.mined);assert.equal(f.region.dug,oldRegion.dug);assert.equal(f.region.total,oldRegion.total+2);
  assert.deepEqual(f.player.returnAnchor,oldPlayer.returnAnchor);assert.deepEqual(f.player.mapTarget,oldPlayer.mapTarget);
  assert.deepEqual([f.player.regionId,f.player.x,f.player.y],[oldPlayer.regionId,oldPlayer.x,oldPlayer.y]);
  assert.equal(tile(f.region,4,4).dug,false);assert.ok(tile(f.region,4,4).outcome);
  for(const [x,y]of [[5,4],[4,5],[5,5]])assert.deepEqual(tile(f.region,x,y),tile(oldRegion,x,y));
  assert.deepEqual(f.region.portals,oldRegion.portals);assert.deepEqual(f.region.lavaFields,oldRegion.lavaFields);
  assert.equal(tile(f.region,0,0).bedrock,false);assert.ok(tile(f.region,0,0).outcome);
  for(const x of [1,2])assert.ok(!['chest','creeper'].includes(tile(f.region,x,0).outcome.kind));
  assert.equal(f.player.scans[`${f.region.id}:1:0`],undefined);assert.equal(f.player.scans[`${f.region.id}:2:0`],undefined);
  assert.deepEqual(f.player.scans[`${f.region.id}:8:0`],oldPlayer.scans[`${f.region.id}:8:0`]);
  assert.deepEqual(tile(f.region,3,0),tile(oldRegion,3,0));assert.deepEqual(tile(f.region,4,0),tile(oldRegion,4,0));
  assert.deepEqual(tile(f.region,5,0).revealed,tile(oldRegion,5,0).revealed,'historic explosive payout is preserved without scheduling a new fuse');
  assert.equal(view(f.world,f.player.id,NOW+100).region.tiles[5].revealed.kind,'empty');assert.equal(f.world.explosions.length,0);
  assert.deepEqual(f.region.monsters,[oldRegion.monsters[1]]);assert.equal(f.region.noise,8);assert.equal(f.region.locked,true);assert.equal(f.region.wardenDefeated,false);
  const once=copy(f.world);assert.equal(migrateWorld(f.world,NOW+200),false);assert.deepEqual(f.world,once);
});

test('migration repairs never add untracked lava or new penalty sources to an already initialized fluid map',()=>{
  for(let seed=1;seed<=80;seed++){
    const f=fixture(`repair-source-${seed}`);f.world.schemaVersion=3;
    Object.assign(tile(f.region,4,4),{dug:true,outcome:null,revealed:{kind:'empty',name:'抵达空地',amount:0,at:NOW}});
    Object.assign(tile(f.region,0,0),{bedrock:true,material:'bedrock',outcome:null});f.region.total-=2;
    Object.assign(tile(f.region,6,6),{dug:true,outcome:null,revealed:{kind:'empty',name:'抵达空地',amount:0,at:NOW,collection:{claimed:true}}});
    f.region.lavaFields=[{id:'unchanged-fluid',x:8,y:8,cells:[88,89,98],revealed:true,base:{kind:'lava',amount:100,burnDamage:10,burnSteps:3}}];
    const fields=copy(f.region.lavaFields),claimed=copy(tile(f.region,6,6)),rng=f.world.rng;
    migrateWorld(f.world,NOW+100);
    for(const [x,y]of [[0,0],[4,4]]){
      const restored=tile(f.region,x,y);assert.equal(restored.dug,false);assert.equal(restored.bedrock,false);
      assert.ok(restored.outcome);assert.ok(!['lava','tnt','web','chest','creeper'].includes(restored.outcome.kind),`seed ${seed} cannot invent a new hazard during repair`);
    }
    assert.deepEqual(f.region.lavaFields,fields);assert.deepEqual(tile(f.region,6,6),claimed);assert.equal(f.world.rng,rng);
  }
});

test('legacy inventory and escrow pearls expand once without moving players or altering retained financial assets',()=>{
  const f=fixture(2302),bob=second(f);f.world.schemaVersion=3;
  f.player.inventory.pearl=2;bob.inventory.pearl=1;
  f.world.market=[{id:'retired-pearl',item:'pearl',quantity:1,price:1841,sellerId:f.player.id,sellerName:f.player.name},{id:'kept-coal',item:'coal',quantity:2,price:47,sellerId:bob.id,sellerName:bob.name}];
  const old=copy(f.world),size=Object.keys(old.regions).length;
  migrateWorld(f.world,NOW+100);
  assert.equal(Object.keys(f.world.regions).length,size+4);assert.equal(f.world.expansionCount,4);
  assert.deepEqual(f.world.market,[old.market[1]]);
  for(const p of [f.player,bob]){
    const original=old.players[p.id],inventory=copy(original.inventory);delete inventory.pearl;
    assert.deepEqual(p.inventory,inventory);assert.equal(p.balance,original.balance);assert.deepEqual(p.tools,original.tools);
    assert.deepEqual([p.regionId,p.x,p.y],[original.regionId,original.x,original.y]);
  }
  assert.equal(f.player.pearlDiscoveries,3);assert.equal(bob.pearlDiscoveries,1);
  const once=copy(f.world);migrateWorld(f.world,NOW+200);assert.deepEqual(f.world,once);
});

test('locked post-dragon migration retires old pearls without extending the map or changing its fixed finish target',()=>{
  const f=legacyFixture();f.world.dragon.defeatedAt=NOW-1;f.world.postDragonTarget=7;f.world.postDragonDug=3;
  f.player.inventory.pearl=3;f.world.market.push({id:'old-pearl',item:'pearl',quantity:2,price:1841,sellerId:f.player.id});
  const before=copy(f.world),count=Object.keys(before.regions).length;
  migrateWorld(f.world,NOW+100);
  assert.equal(Object.keys(f.world.regions).length,count);assert.equal(f.world.expansionCount,before.expansionCount);
  assert.equal(f.world.postDragonTarget,7);assert.equal(f.world.postDragonDug,3);assert.equal(f.player.balance,before.players[f.player.id].balance);
  assert.equal(f.player.inventory.pearl,undefined);assert.equal(f.world.market.some(l=>l.item==='pearl'),false);
  assert.deepEqual(f.world.settlements,before.settlements);
});

test('simultaneous public GET migration persists old pearls exactly once in the existing D1 world',async()=>{
  const db=testDatabase();
  try{
    const f=fixture(2303);f.world.schemaVersion=3;f.player.inventory.pearl=2;
    await createRoom(db,'migration-v22',f.world,NOW);
    const replies=await Promise.all([request(db,{room:'migration-v22',now:NOW+100}),request(db,{room:'migration-v22',now:NOW+100})]);
    for(const response of replies)assert.equal(response.status,200,response.data.error);
    const saved=await loadRoom(db,'migration-v22');
    assert.equal(saved.world.id,f.world.id);assert.equal(saved.world.schemaVersion,WORLD_SCHEMA_VERSION);assert.equal(saved.world.expansionCount,2);assert.equal(Object.keys(saved.world.regions).length,3);
    assert.equal(saved.world.players.alice.balance,f.player.balance);assert.equal(saved.world.players.alice.regionId,f.region.id);
    assert.equal(saved.world.players.alice.inventory.pearl,undefined);
    const once=copy(saved.world);await request(db,{room:'migration-v22',now:NOW+101});
    assert.deepEqual((await loadRoom(db,'migration-v22')).world,once);
  }finally{db.close();}
});
