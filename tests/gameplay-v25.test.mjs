import test from 'node:test';
import assert from 'node:assert/strict';
import {createWorld,join,act,tick,view,migrateWorld,generateRegion} from './helpers/legacy-engine.mjs';
import {WORLD_SCHEMA_VERSION,CART_CAPACITY,CART_STEP_MS,STRUCTURES} from '../game/config.mjs';
import {testDatabase} from './d1-fixture.mjs';
import {handleGameRequest} from '../game/http.mjs';
import {loadRoom,saveRoom} from '../game/storage.mjs';

const NOW=Date.UTC(2026,10,23,16),ORIGIN='https://game.example';
const tile=(r,x,y)=>r.tiles[y*r.size+x];
function fixture(seed=2501){
  const w=createWorld({now:NOW,seed,id:`mechanics-${seed}`}),p=join(w,{id:'miner-a',name:'运输矿工'},NOW),r=w.regions[p.regionId];
  p.balance=100_000;r.lavaFields=[];r.pearlCount=5;r.nextSpawnAt=NOW+1e9;
  for(const t of r.tiles)Object.assign(t,{dug:true,bedrock:false,material:'stone',outcome:null,secondaryTnt:null,bonusItems:[],revealed:{kind:'iron',quantity:2,amount:0,collection:{claimed:true,rewardKind:'iron',rewardQuantity:2}},lava:null,torch:null,trap:null});
  return {w,p,r};
}
function frame(f,x=1,y=1,width=4,height=5){
  const perimeter=2*(width+height)-4;f.p.inventory.obsidian=perimeter;f.p.inventory.flint=2;
  for(let yy=y;yy<y+height;yy++)for(let xx=x;xx<x+width;xx++)if(xx===x||xx===x+width-1||yy===y||yy===y+height-1)act(f.w,f.p.id,{type:'place',item:'obsidian',x:xx,y:yy},NOW+10);
  return perimeter;
}
function railway(f,coords=[[1,1],[2,1],[3,1],[3,2],[3,3]]){
  f.p.inventory.rail=coords.length;f.p.inventory.minecart=1;
  for(const [x,y]of coords)act(f.w,f.p.id,{type:'place',item:'rail',x,y},NOW+10);
  act(f.w,f.p.id,{type:'cart',mode:'place',x:coords[0][0],y:coords[0][1]},NOW+20);
  return f.r.carts[0];
}

test('ordinary obsidian placement, coordinate ignition, Nether entry and return form one playable chain',()=>{
  for(const [width,height]of [[3,4],[4,5],[5,5]]){
    const f=fixture(width*10+height),receipt=structuredClone(tile(f.r,1,1).revealed);const obsidian=frame(f,1,1,width,height);
    assert.equal(f.p.portalUnlocked,false);assert.equal(f.p.inventory.obsidian,0);assert.equal(f.r.portals.length,0);
    act(f.w,f.p.id,{type:'ignite',x:2,y:2},NOW+100);
    const portal=f.r.portals[0];assert.equal(portal.active,true);assert.equal(portal.handBuilt,true);assert.equal(portal.obsidian,obsidian);assert.equal(f.p.inventory.flint,1);
    assert.deepEqual(tile(f.r,1,1).revealed,receipt);assert.equal(tile(f.r,1,1).deployment,null);
    assert.throws(()=>act(f.w,f.p.id,{type:'ignite',x:1,y:1},NOW+101),/已经激活/);assert.equal(f.p.inventory.flint,1);
    act(f.w,f.p.id,{type:'enter',portalId:portal.id},NOW+200);assert.equal(f.w.regions[f.p.regionId].dimension,'nether');assert.equal(f.p.weaponUnlocked,true);assert.equal(view(f.w,f.p.id,NOW+200).self.canReturn,true);
    act(f.w,f.p.id,{type:'return'},NOW+300);assert.equal(f.p.regionId,f.r.id);assert.equal(f.p.returnAnchor,null);
  }
});

test('missing corners, blocked interiors and missing flint do not consume or convert an invalid frame',()=>{
  for(const obstacle of ['corner','interior','liquid','flint']){
    const f=fixture();frame(f);
    if(obstacle==='corner')tile(f.r,1,1).deployment=null;
    if(obstacle==='interior'){f.p.inventory.stone=1;act(f.w,f.p.id,{type:'place',item:'stone',x:2,y:2},NOW+20);}
    if(obstacle==='liquid')tile(f.r,2,2).revealed={kind:'water'};
    if(obstacle==='flint')f.p.inventory.flint=0;
    const before=structuredClone(f.r.tiles),inventory=structuredClone(f.p.inventory);
    assert.throws(()=>act(f.w,f.p.id,{type:'ignite',x:2,y:2},NOW+100),/门框|打火石/);
    assert.deepEqual(f.r.tiles,before);assert.deepEqual(f.p.inventory,inventory);assert.equal(f.r.portals.length,0);
  }
});

test('a legacy blueprint portal still lights by its ID and accepts coordinate lighting without a second obsidian charge',()=>{
  const f=fixture();f.p.inventory.obsidian=10;f.p.inventory.flint=1;
  act(f.w,f.p.id,{type:'portal',x:0,y:0,width:3,height:4},NOW+10);const portal=f.r.portals[0];
  act(f.w,f.p.id,{type:'ignite',portalId:portal.id},NOW+20);assert.equal(portal.active,true);assert.equal(f.p.inventory.obsidian,0);assert.equal(f.p.inventory.flint,0);
});

test('empty buckets collect, full buckets pour, and stale explicit modes cannot invert their contents',()=>{
  const f=fixture();f.p.inventory.bucket=1;tile(f.r,1,1).revealed={kind:'water',collection:{claimed:true}};
  act(f.w,f.p.id,{type:'bucket',x:1,y:1,mode:'pour'},NOW+10);assert.equal(f.p.bucketContent,'water');assert.equal(tile(f.r,1,1).revealed.kind,'empty');
  act(f.w,f.p.id,{type:'bucket',x:2,y:1,mode:'collect'},NOW+20);assert.equal(f.p.bucketContent,null);assert.equal(tile(f.r,2,1).revealed.kind,'water');
  assert.throws(()=>act(f.w,f.p.id,{type:'bucket',x:1,y:1},NOW+30),/可见的水/);
  act(f.w,f.p.id,{type:'bucket',x:2,y:1},NOW+40);assert.equal(f.p.bucketContent,'water');assert.equal(tile(f.r,2,1).revealed.kind,'empty');
  tile(f.r,3,1).revealed={kind:'lava'};act(f.w,f.p.id,{type:'bucket',x:3,y:1},NOW+50);
  assert.equal(f.p.bucketContent,null);assert.equal(f.p.inventory.obsidian,1);assert.equal(tile(f.r,3,1).revealed.kind,'obsidian');
  assert.throws(()=>act(f.w,f.p.id,{type:'bucket',x:3,y:1},NOW+60),/可见的水/);assert.equal(f.p.inventory.obsidian,1);
});

test('bucket refusal preserves the liquid and never overwrites construction or protected scene cells',()=>{
  for(const obstacle of ['block','rail','torch','covered','bedrock','scene','same-fluid']){
    const f=fixture();f.p.inventory.bucket=1;f.p.bucketContent='water';const t=tile(f.r,2,2);
    if(obstacle==='block')t.deployment={kind:'obsidian'};
    if(obstacle==='rail')t.deployment={kind:'rail'};
    if(obstacle==='torch')t.torch={level:'green'};
    if(obstacle==='covered')t.dug=false;
    if(obstacle==='bedrock')t.bedrock=true;
    if(obstacle==='scene')t.scene={kind:'budding_amethyst',protected:true};
    if(obstacle==='same-fluid')t.revealed={kind:'water'};
    const before=structuredClone(t);assert.throws(()=>act(f.w,f.p.id,{type:'bucket',x:2,y:2},NOW+1));assert.equal(f.p.bucketContent,'water');assert.deepEqual(t,before);
  }
});

test('placing and retrieving a real block conserves inventory and its already-paid mining receipt',()=>{
  const f=fixture(),before=structuredClone(tile(f.r,1,1).revealed),balance=f.p.balance,mined=f.p.mined;
  f.p.inventory.stone=3;act(f.w,f.p.id,{type:'place',item:'stone',x:1,y:1},NOW+10);assert.equal(f.p.inventory.stone,2);
  assert.equal(view(f.w,f.p.id,NOW+10).region.tiles[11].deployment.canRetrieve,true);
  const other=join(f.w,{id:'miner-b',name:'另一矿工'},NOW+11);assert.throws(()=>act(f.w,other.id,{type:'retrieve',x:1,y:1},NOW+12),/其他矿工/);
  act(f.w,f.p.id,{type:'retrieve',x:1,y:1},NOW+20);assert.equal(f.p.inventory.stone,3);assert.deepEqual(tile(f.r,1,1).revealed,before);
  assert.equal(f.p.balance,balance);assert.equal(f.p.mined,mined);assert.throws(()=>act(f.w,f.p.id,{type:'retrieve',x:1,y:1},NOW+30));assert.equal(f.p.inventory.stone,3);
});

test('loaded minecarts follow a real L-shaped track, turn, stop, unload and reverse without creating resources',()=>{
  const f=fixture(),cart=railway(f);f.p.inventory.coal=20;
  const corner=view(f.w,f.p.id,NOW+30).region.tiles[13].rail;assert.deepEqual(corner.connections,['S','W']);assert.equal(corner.orientation,'sw');
  act(f.w,f.p.id,{type:'cart',mode:'load',cartId:cart.id,item:'coal',quantity:12},NOW+100);assert.equal(f.p.inventory.coal,8);assert.equal(cart.cargo.coal,12);
  act(f.w,f.p.id,{type:'cart',mode:'start',cartId:cart.id,direction:'E'},NOW+200);
  tick(f.w,NOW+200+CART_STEP_MS*2);assert.deepEqual([cart.x,cart.y],[3,1]);
  tick(f.w,NOW+200+CART_STEP_MS*3);assert.deepEqual([cart.x,cart.y],[3,2]);assert.equal(cart.direction,'S');
  tick(f.w,NOW+200+CART_STEP_MS*4);assert.deepEqual([cart.x,cart.y],[3,3]);assert.equal(cart.moving,false);assert.equal(cart.status,'end');
  const at=NOW+200+CART_STEP_MS*4;
  act(f.w,f.p.id,{type:'cart',mode:'unload',cartId:cart.id,item:'coal',quantity:12},at+1);assert.equal(f.p.inventory.coal,20);assert.deepEqual(cart.cargo,{});
  act(f.w,f.p.id,{type:'cart',mode:'reverse',cartId:cart.id},at+2);tick(f.w,at+2+CART_STEP_MS*4);assert.deepEqual([cart.x,cart.y],[1,1]);assert.equal(cart.moving,false);
  const state=view(f.w,f.p.id,at+2+CART_STEP_MS*4);assert.equal(state.region.tiles[11].cart.id,cart.id);assert.equal(state.region.carts[0].load,0);assert.equal(state.region.carts[0].capacity,64);assert.equal(state.region.carts[0].canManage,true);
});

test('cargo capacity, ownership, local region and stationary checks all reject invalid transfers atomically',()=>{
  const f=fixture(),cart=railway(f);f.p.inventory.coal=100;const other=join(f.w,{id:'miner-b',name:'第二矿工'},NOW+30);
  for(const quantity of [0,-1,.5,65,NaN,Infinity]){assert.throws(()=>act(f.w,f.p.id,{type:'cart',mode:'load',cartId:cart.id,item:'coal',quantity},NOW+100));assert.equal(f.p.inventory.coal,100);assert.deepEqual(cart.cargo,{});}
  assert.throws(()=>act(f.w,f.p.id,{type:'cart',mode:'load',cartId:cart.id,item:'bucket',quantity:1},NOW+101),/基础物资/);
  assert.throws(()=>act(f.w,other.id,{type:'cart',mode:'start',cartId:cart.id},NOW+102),/其他矿工/);
  act(f.w,f.p.id,{type:'cart',mode:'load',cartId:cart.id,item:'coal',quantity:CART_CAPACITY},NOW+200);
  assert.throws(()=>act(f.w,f.p.id,{type:'cart',mode:'load',cartId:cart.id,item:'coal',quantity:1},NOW+201),/最多装/);assert.equal(cart.cargo.coal,64);assert.equal(f.p.inventory.coal,36);
  assert.throws(()=>act(f.w,f.p.id,{type:'cart',mode:'recover',cartId:cart.id},NOW+202),/卸下/);
  act(f.w,f.p.id,{type:'cart',mode:'start',cartId:cart.id},NOW+300);
  assert.throws(()=>act(f.w,f.p.id,{type:'cart',mode:'unload',cartId:cart.id,item:'coal',quantity:1},NOW+301),/停靠/);
  const another=generateRegion(f.w,{gx:1,gy:0,forceStructure:false},NOW+310);f.p.regionId=another.id;
  assert.throws(()=>act(f.w,f.p.id,{type:'cart',mode:'stop',cartId:cart.id},NOW+311),/当前矿区/);assert.equal(cart.cargo.coal,64);
});

test('cart collisions stop safely, polling the same time cannot advance twice, and recovery cannot respawn a natural car',()=>{
  const f=fixture(),a=railway(f,[[1,1],[2,1],[3,1]]);f.p.inventory.minecart=1;
  act(f.w,f.p.id,{type:'cart',mode:'place',x:3,y:1},NOW+30);const b=f.r.carts[1];
  act(f.w,f.p.id,{type:'cart',mode:'start',cartId:a.id,direction:'E'},NOW+100);act(f.w,f.p.id,{type:'cart',mode:'start',cartId:b.id,direction:'W'},NOW+100);
  tick(f.w,NOW+100+CART_STEP_MS);assert.deepEqual([a.x,b.x],[2,3]);assert.equal(b.status,'blocked');
  const carts=structuredClone(f.r.carts);tick(f.w,NOW+100+CART_STEP_MS);assert.deepEqual(f.r.carts,carts);
  const natural=generateRegion(f.w,{gx:1,gy:1,depth:1,forceStructure:STRUCTURES.find(s=>s.id==='mineshaft')},NOW+2000);f.p.regionId=natural.id;
  assert.equal(natural.carts.length,1);const car=natural.carts[0];assert.equal(car.ownerId,null);
  act(f.w,f.p.id,{type:'cart',mode:'recover',cartId:car.id},NOW+2001);assert.equal(f.p.inventory.minecart,1);
  tick(f.w,NOW+3000);assert.equal(natural.carts.length,0);assert.throws(()=>act(f.w,f.p.id,{type:'cart',mode:'recover',cartId:car.id},NOW+3001));assert.equal(f.p.inventory.minecart,1);
});

test('schema seven migration preserves existing tiles, money, portal state and RNG, and upgrades a decorative car exactly once',()=>{
  const f=fixture(),t=tile(f.r,6,6);f.w.schemaVersion=6;delete f.r.carts;
  t.scene={kind:'minecart',decoration:'minecart',floor:'oak_planks',orientation:'horizontal',allowsTools:true};
  f.r.portals=[{id:'old-gate',type:'nether',x:0,y:0,width:3,height:4,active:true,visitors:[f.p.id],uses:1,capacity:4}];
  const ordinary=structuredClone(tile(f.r,1,1)),balance=f.p.balance,inventory=structuredClone(f.p.inventory),portals=structuredClone(f.r.portals),rng=f.w.rng,sequence=f.w.sequence;
  assert.equal(migrateWorld(f.w,NOW+100),true);assert.equal(f.w.schemaVersion,WORLD_SCHEMA_VERSION);assert.equal(f.r.carts.length,1);assert.equal(t.scene.kind,'rail');assert.equal(t.scene.decoration,undefined);
  assert.deepEqual(tile(f.r,1,1),ordinary);assert.deepEqual(f.r.portals,portals);assert.equal(f.p.balance,balance);assert.deepEqual(f.p.inventory,inventory);assert.equal(f.w.rng,rng);assert.equal(f.w.sequence,sequence);
  const after=structuredClone(f.w);assert.equal(migrateWorld(f.w,NOW+200),false);assert.deepEqual(f.w,after);
});

test('settlement retires cargo once and releases one empty public car without refunding or duplicating any asset',()=>{
  const f=fixture(),cart=railway(f),other=join(f.w,{id:'miner-b',name:'接班矿工'},NOW+30);f.p.inventory.coal=12;
  act(f.w,f.p.id,{type:'cart',mode:'load',cartId:cart.id,item:'coal',quantity:12},NOW+100);
  act(f.w,f.p.id,{type:'cart',mode:'start',cartId:cart.id},NOW+200);
  const balance=f.p.balance;act(f.w,f.p.id,{type:'settle',confirm:true},NOW+300);
  assert.equal(f.p.status,'settled');assert.equal(f.p.settlement.amount,balance);assert.deepEqual(f.p.inventory,{});
  assert.deepEqual(cart.cargo,{});assert.equal(cart.moving,false);assert.equal(cart.ownerId,null);assert.equal(cart.ownerName,null);
  assert.equal(view(f.w,f.p.id,NOW+300).region.carts[0].canManage,false);assert.equal(view(f.w,other.id,NOW+300).region.carts[0].canManage,true);
  for(const mode of ['start','unload','recover'])assert.throws(()=>act(f.w,f.p.id,{type:'cart',mode,cartId:cart.id,item:'coal',quantity:12},NOW+301),/已经结算/);
  assert.throws(()=>act(f.w,other.id,{type:'cart',mode:'unload',cartId:cart.id,item:'coal',quantity:12},NOW+302),/没有足够/);
  act(f.w,other.id,{type:'cart',mode:'recover',cartId:cart.id},NOW+400);assert.equal(other.inventory.minecart,1);assert.equal(f.r.carts.length,0);
  act(f.w,f.p.id,{type:'settle',confirm:true},NOW+500);tick(f.w,NOW+2000);
  assert.equal(other.inventory.minecart,1);assert.equal(f.r.carts.length,0);assert.equal(f.w.settlements.filter(s=>s.playerId===f.p.id).length,1);
});

test('rails reject physical blockages while a side-mounted torch stays compatible with train movement',()=>{
  for(const obstacle of ['water','stone','portal','bedrock']){
    const f=fixture(),cart=railway(f,[[1,1],[2,1],[3,1]]),middle=tile(f.r,2,1);
    if(obstacle==='water')middle.revealed={kind:'water'};
    if(obstacle==='stone'){middle.scene={kind:'rail',allowsTools:true};middle.deployment={kind:'stone'};}
    if(obstacle==='portal')middle.portal='occupied';
    if(obstacle==='bedrock')middle.bedrock=true;
    assert.throws(()=>act(f.w,f.p.id,{type:'cart',mode:'start',cartId:cart.id},NOW+100),/孤立铁轨/);assert.equal(cart.moving,false);assert.equal(view(f.w,f.p.id,NOW+100).region.tiles[12].rail,undefined);
  }
  const f=fixture(),cart=railway(f,[[1,1],[2,1],[3,1]]);f.p.inventory.torch=1;
  act(f.w,f.p.id,{type:'torch',x:2,y:1},NOW+30);act(f.w,f.p.id,{type:'cart',mode:'start',cartId:cart.id},NOW+100);tick(f.w,NOW+100+CART_STEP_MS*2);
  assert.deepEqual([cart.x,cart.y],[3,1]);assert.ok(tile(f.r,2,1).torch);assert.equal(tile(f.r,2,1).deployment.kind,'rail');
});

async function request(db,{action,cookie='',now=NOW,requestId=crypto.randomUUID()}={}){
  const response=await handleGameRequest(new Request(`${ORIGIN}/api/game?room=transport`,{method:action?'POST':'GET',headers:{...(cookie?{cookie}:{}),...(action?{'content-type':'application/json',origin:ORIGIN}:{})},...(action?{body:JSON.stringify({room:'transport',action,requestId})}:{})}),{DB:db},{now});
  return {status:response.status,data:await response.json(),cookie:response.headers.get('set-cookie')?.split(';')[0]||cookie};
}
test('real HTTP receipts prevent duplicate cart placement and cargo load/unload under retries',async()=>{
  const db=testDatabase();try{
    const guest=await request(db),joined=await request(db,{cookie:guest.cookie,action:{type:'join',name:'运输测试'}}),cookie=guest.cookie,pid=joined.data.state.self.id;
    const snap=await loadRoom(db,'transport'),w=structuredClone(snap.world),p=w.players[pid],r=w.regions[p.regionId];
    p.inventory.minecart=1;p.inventory.coal=25;r.lavaFields=[];r.nextSpawnAt=NOW+1e9;
    for(const x of [1,2,3])Object.assign(tile(r,x,1),{dug:true,bedrock:false,outcome:null,secondaryTnt:null,torch:null,lava:null,revealed:{kind:'empty'},deployment:{kind:'rail',ownerId:pid,ownerName:p.name}});
    assert.equal((await saveRoom(db,'transport',snap,w,NOW)).saved,true);
    const place={type:'cart',mode:'place',x:1,y:1},first=await request(db,{cookie,action:place,requestId:'cart-place-once',now:NOW+100}),again=await request(db,{cookie,action:place,requestId:'cart-place-once',now:NOW+200});
    assert.equal(first.status,200,first.data.error);assert.equal(again.data.repeated,true);assert.equal(again.data.state.region.carts.length,1);assert.equal(again.data.state.self.inventory.minecart,0);
    const cartId=first.data.state.region.carts[0].id,load={type:'cart',mode:'load',cartId,item:'coal',quantity:20};
    for(let i=0;i<2;i++){const result=await request(db,{cookie,action:load,requestId:'cart-load-once',now:NOW+300+i*100});assert.equal(result.status,200,result.data.error);assert.equal(result.data.state.self.inventory.coal,5);assert.equal(result.data.state.region.carts[0].cargo.coal,20);}
    const unload={type:'cart',mode:'unload',cartId,item:'coal',quantity:20};
    const race=await Promise.all([request(db,{cookie,action:unload,requestId:'cart-unload-once',now:NOW+500}),request(db,{cookie,action:unload,requestId:'cart-unload-once',now:NOW+500})]);
    for(const result of race){assert.equal(result.status,200,result.data.error);assert.equal(result.data.state.self.inventory.coal,25);assert.equal(result.data.state.region.carts[0].load,0);}
  }finally{db.close();}
});
