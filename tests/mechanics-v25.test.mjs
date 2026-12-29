import test from 'node:test';
import assert from 'node:assert/strict';
import {createWorld,join,act,tick,view,migrateWorld,generateRegion} from './helpers/legacy-engine.mjs';
import {WORLD_SCHEMA_VERSION,STRUCTURES,CART_STEP_MS} from '../game/config.mjs';
import {TNT_MINIMUMS} from '../game/economy.mjs';
import {testDatabase} from './d1-fixture.mjs';
import {loadRoom,saveRoom} from '../game/storage.mjs';
import {handleGameRequest} from '../game/http.mjs';

const NOW=Date.UTC(2026,10,23,16),clone=structuredClone,TNT_MIN_LOSS=TNT_MINIMUMS.shallow;
function fixture(seed=2501){
 const w=createWorld({id:`mechanics-${seed}`,now:NOW,seed}),p=join(w,{id:'alice',name:'矿车阿矿'},NOW),r=w.regions[p.regionId];
 p.balance=100_000;p.inventory={...p.inventory,obsidian:100,flint:10,bucket:1,stone:32,iron:15};
 p.tools=[{id:'durable',type:'diamond_pickaxe',durability:100,maxDurability:100,durabilityVersion:6,enchants:{}}];p.equippedToolId='durable';
 Object.assign(r,{pearlCount:5,lavaFields:[],nextSpawnAt:NOW+1e9,monsters:[]});
 for(const t of r.tiles)Object.assign(t,{bedrock:false,dug:true,outcome:null,secondaryTnt:null,bonusItems:[],revealed:{kind:'iron',quantity:1,amount:137,collection:{claimed:true,rewardKind:'iron',rewardQuantity:1}},torch:null,trap:null,lava:null,deployment:null,portal:null});
 return {w,p,r};
}
function frame(f,{x=1,y=1,width=3,height=4,missing=null}={}){
 let n=0;
 for(let dy=0;dy<height;dy++)for(let dx=0;dx<width;dx++)if(dx===0||dy===0||dx===width-1||dy===height-1){if(missing&&dx===missing[0]&&dy===missing[1])continue;act(f.w,f.p.id,{type:'place',item:'obsidian',x:x+dx,y:y+dy},NOW+10+(n++));}
 return {x,y,width,height,n};
}
function railFixture({migrate=true}={}){
 const f=fixture();const points=[[1,1],[2,1],[3,1],[3,2],[3,3],[4,3],[5,3]];
 for(const t of f.r.tiles)delete t.scene;
 for(let i=0;i<points.length;i++){
  const [x,y]=points[i],connections=[];
  for(const p of [points[i-1],points[i+1]].filter(Boolean)){const dx=p[0]-x,dy=p[1]-y;connections.push(dx===1?'E':dx===-1?'W':dy===1?'S':'N');}
  f.r.tiles[y*10+x].scene={kind:i===0?'minecart':'rail',decoration:i===0?'minecart':'rail',floor:'oak_planks',allowsTools:true,protected:false,connections,trackIndex:i,trackLength:points.length,trackLoop:false,cartSpawn:i===0};
 }
 // Exact persisted transport shape from the concurrently published schema-seven
 // build. Production migration must preserve it, including its one-second route.
 delete f.r.carts;f.w.schemaVersion=7;
 f.r.minecarts=[{id:`cart-${f.r.id}-1-1`,path:points.map(([x,y])=>({x,y})),index:0,loop:false,x:1,y:1,fromX:1,fromY:1,direction:1,moving:false,stepMs:1000,moveStartedAt:NOW,nextMoveAt:null,capacity:64,cargo:{},cargoOwnerId:null,cargoOwnerName:null}];
 if(migrate)tick(f.w,NOW);return {...f,cart:migrate?f.r.carts[0]:f.r.minecarts[0],points};
}

test('placed obsidian rectangles ignite by a clicked tile, consume flint once and complete a Nether return',()=>{
 for(const [width,height]of [[3,4],[3,5],[4,4],[4,5],[5,4],[5,5]]){
  const f=fixture(width*10+height),before=f.p.inventory.obsidian,receipt=clone(f.r.tiles[11].revealed);
  const built=frame(f,{width,height});assert.equal(f.p.portalUnlocked,false);assert.equal(f.p.inventory.obsidian,before-built.n);
  const flint=f.p.inventory.flint;act(f.w,f.p.id,{type:'ignite',x:2,y:2},NOW+100);
  assert.equal(f.r.portals.length,1);const portal=f.r.portals[0];assert.equal(portal.active,true);assert.equal(portal.obsidian,built.n);assert.equal(f.p.inventory.obsidian,before-built.n);assert.equal(f.p.inventory.flint,flint-1);assert.deepEqual(f.r.tiles[11].revealed,receipt);
  assert.throws(()=>act(f.w,f.p.id,{type:'ignite',x:1,y:1},NOW+101),/已经激活/);assert.equal(f.p.inventory.flint,flint-1);
  act(f.w,f.p.id,{type:'enter',portalId:portal.id},NOW+200);assert.equal(f.w.regions[f.p.regionId].dimension,'nether');assert.equal(f.p.weaponUnlocked,true);
  act(f.w,f.p.id,{type:'return'},NOW+300);assert.equal(f.p.regionId,f.r.id);assert.equal(portal.uses,1);
 }
});

test('incomplete or obstructed manual frames and missing flint do not consume construction or ignite resources',()=>{
 const f=fixture();frame(f,{missing:[0,0]});const before=clone(f.p.inventory);
 assert.throws(()=>act(f.w,f.p.id,{type:'ignite',x:2,y:2},NOW+100),/完整门框/);assert.deepEqual(f.p.inventory,before);assert.equal(f.r.portals.length,0);
 act(f.w,f.p.id,{type:'obsidian',x:1,y:1},NOW+110);act(f.w,f.p.id,{type:'place',item:'stone',x:2,y:2},NOW+120);
 assert.throws(()=>act(f.w,f.p.id,{type:'ignite',x:1,y:2},NOW+130),/完整门框/);assert.equal(f.r.portals.length,0);
 act(f.w,f.p.id,{type:'retrieve',x:2,y:2},NOW+140);f.p.inventory.flint=0;const snapshot=clone(f.r.tiles);
 assert.throws(()=>act(f.w,f.p.id,{type:'ignite',x:2,y:2},NOW+150),/打火石/);assert.deepEqual(f.r.tiles,snapshot);assert.equal(f.r.portals.length,0);
});

test('legacy registered portals can be ignited through coordinates even when an old tile has a stale dug flag',()=>{
 const f=fixture();act(f.w,f.p.id,{type:'portal',x:1,y:1,width:3,height:4},NOW+1);const portal=f.r.portals[0];
 f.r.tiles[11].dug=false;f.r.tiles[11].portal=null;
 act(f.w,f.p.id,{type:'ignite',x:1,y:1},NOW+2);assert.equal(portal.active,true);assert.equal(f.p.inventory.flint,9);
});

test('placed building materials are conserved, carry ownership and preserve the earned receipt below them',()=>{
 const f=fixture(),t=f.r.tiles[0],receipt=clone(t.revealed),balance=f.p.balance,stone=f.p.inventory.stone;
 act(f.w,f.p.id,{type:'place',item:'stone',x:0,y:0},NOW+10);assert.equal(f.p.inventory.stone,stone-1);assert.equal(t.deployment.ownerId,f.p.id);assert.deepEqual(t.revealed,receipt);
 join(f.w,{id:'bob',name:'旁观小矿'},NOW);assert.throws(()=>act(f.w,'bob',{type:'retrieve',x:0,y:0},NOW+20),/自己放置/);
 assert.equal(view(f.w,'bob',NOW+20).region.tiles[0].deployment.recoverableBySelf,false);
 act(f.w,f.p.id,{type:'retrieve',x:0,y:0},NOW+30);assert.equal(f.p.inventory.stone,stone);assert.equal(t.deployment,null);assert.deepEqual(t.revealed,receipt);assert.equal(f.p.balance,balance);
 assert.throws(()=>act(f.w,f.p.id,{type:'retrieve',x:0,y:0},NOW+40),/没有可回收/);assert.throws(()=>act(f.w,f.p.id,{type:'place',item:'iron',x:0,y:0},NOW+50),/不能当作方块/);
});

test('bucket use automatically alternates receiving and pouring and drains each visible source',()=>{
 const f=fixture(),a=f.r.tiles[0],b=f.r.tiles[1];a.revealed={kind:'water'};
 act(f.w,f.p.id,{type:'bucket',x:0,y:0},NOW+10);assert.equal(f.p.bucketContent,'water');assert.equal(a.revealed.kind,'empty');
 act(f.w,f.p.id,{type:'bucket',x:1,y:0,mode:'collect'},NOW+20);assert.equal(f.p.bucketContent,null);assert.equal(b.revealed.kind,'water');
 act(f.w,f.p.id,{type:'bucket',x:1,y:0,mode:'pour'},NOW+30);assert.equal(f.p.bucketContent,'water');assert.equal(b.revealed.kind,'empty');
 b.bedrock=true;assert.throws(()=>act(f.w,f.p.id,{type:'bucket',x:1,y:0},NOW+40),/基岩/);assert.equal(f.p.bucketContent,'water');
 b.bedrock=false;act(f.w,f.p.id,{type:'bucket',x:2,y:0},NOW+50);assert.equal(f.p.bucketContent,null);
 assert.throws(()=>act(f.w,f.p.id,{type:'bucket',x:0,y:0},NOW+60),/可见的水或岩浆/);
});

test('automatic water-lava mixing creates one obsidian and a blocked pour retains its contents',()=>{
 const f=fixture();f.p.bucketContent='water';f.r.tiles[0].lava={sourceId:'visible'};f.r.tiles[0].revealed={kind:'lava'};
 const n=f.p.inventory.obsidian;act(f.w,f.p.id,{type:'bucket',x:0,y:0},NOW+10);assert.equal(f.p.inventory.obsidian,n+1);assert.equal(f.p.bucketContent,null);assert.equal(f.r.tiles[0].lava,null);
 assert.throws(()=>act(f.w,f.p.id,{type:'bucket',x:0,y:0},NOW+20));assert.equal(f.p.inventory.obsidian,n+1);
 f.p.bucketContent='lava';act(f.w,f.p.id,{type:'place',item:'stone',x:1,y:0},NOW+30);
 assert.throws(()=>act(f.w,f.p.id,{type:'bucket',x:1,y:0},NOW+40),/不能覆盖方块/);assert.equal(f.p.bucketContent,'lava');
});

test('a real minecart transports conserved cargo around corners and back along a connected track',()=>{
 const f=railFixture(),{cart}=f;assert.equal(cart.legacyRoute.path.length,7);const initial=f.p.inventory.stone;
 act(f.w,f.p.id,{type:'cart',cartId:cart.id,mode:'load',item:'stone',quantity:12},NOW+10);assert.equal(cart.cargo.stone,12);assert.equal(f.p.inventory.stone,initial-12);
 act(f.w,f.p.id,{type:'cart',cartId:cart.id,mode:'start'},NOW+20);assert.throws(()=>act(f.w,f.p.id,{type:'cart',cartId:cart.id,mode:'unload',item:'stone'},NOW+30),/先停靠/);
 tick(f.w,NOW+3020);assert.deepEqual([cart.x,cart.y],[3,2]);assert.deepEqual([cart.fromX,cart.fromY],[3,1]);assert.equal(cart.cargo.stone,12);
 const shown=view(f.w,f.p.id,NOW+3020).region;assert.equal(shown.tiles[23].minecart.id,cart.id);assert.equal(shown.tiles[11].scene.kind,'rail');assert.equal(shown.tiles[11].minecart,undefined);
 tick(f.w,NOW+7020);assert.deepEqual([cart.x,cart.y],[4,3]);assert.equal(cart.legacyRoute.direction,-1);
 act(f.w,f.p.id,{type:'cart',cartId:cart.id,operation:'stop'},NOW+7100);act(f.w,f.p.id,{type:'cart',cartId:cart.id,mode:'unload',item:'stone',quantity:12},NOW+7200);
 assert.equal(f.p.inventory.stone,initial);assert.deepEqual(cart.cargo,{});assert.equal(cart.ownerId,f.p.id);
 assert.throws(()=>act(f.w,f.p.id,{type:'cart',cartId:cart.id,mode:'unload',item:'stone',quantity:12},NOW+7300),/没有足够/);
});

test('minecart cargo validates capacity, ownership, allowed materials and track obstacles atomically',()=>{
 const f=railFixture();f.p.inventory.stone=100;const {cart}=f;
 assert.throws(()=>act(f.w,f.p.id,{type:'cart',cartId:cart.id,mode:'load',item:'shield',quantity:1},NOW+1),/基础物资/);
 act(f.w,f.p.id,{type:'cart',cartId:cart.id,mode:'load',item:'stone',quantity:64},NOW+10);const before=clone(cart.cargo),inventory=clone(f.p.inventory);
 assert.throws(()=>act(f.w,f.p.id,{type:'cart',cartId:cart.id,mode:'load',item:'stone',quantity:1},NOW+20),/最多/);assert.deepEqual(cart.cargo,before);assert.deepEqual(f.p.inventory,inventory);
 join(f.w,{id:'bob',name:'另一矿工'},NOW);for(const mode of ['load','unload','start','stop'])assert.throws(()=>act(f.w,'bob',{type:'cart',cartId:cart.id,mode,item:'stone'},NOW+30),/其他矿工/);
 // Earlier v2.5 allowed a block over scenery rails. Preserve that saved obstacle
 // while current construction refuses to introduce another one.
 assert.throws(()=>act(f.w,f.p.id,{type:'place',item:'stone',x:3,y:1},NOW+40),/铁轨/);
 f.r.tiles[13].deployment={kind:'stone',ownerId:f.p.id,ownerName:f.p.name,placedAt:NOW};
 act(f.w,f.p.id,{type:'cart',cartId:cart.id,mode:'start'},NOW+50);tick(f.w,NOW+20050);
 assert.equal(cart.moving,false);assert.equal(cart.status,'blocked');assert.equal(view(f.w,f.p.id,NOW+20050).region.minecarts[0].blocked,true);assert.deepEqual([cart.x,cart.y],[2,1]);assert.deepEqual(cart.cargo,before);
 act(f.w,f.p.id,{type:'settle',confirm:true},NOW+21000);assert.deepEqual(cart.cargo,{});assert.equal(cart.ownerId,null);
});

test('schema eight absorbs old minecarts and removes their static spawn without changing geometry, RNG, receipts, inventories or balances',()=>{
 const f=railFixture({migrate:false}),before=clone({tiles:f.r.tiles,rng:f.w.rng,inventory:f.p.inventory,balance:f.p.balance});
 for(const t of before.tiles)if(t.scene?.kind==='minecart'||t.scene?.cartSpawn){t.scene.kind='rail';delete t.scene.decoration;delete t.scene.cartSpawn;}
 assert.equal(migrateWorld(f.w,NOW+10),true);assert.equal(f.w.schemaVersion,WORLD_SCHEMA_VERSION);assert.equal(f.r.carts.length,1);assert.equal(f.r.minecarts,undefined);assert.deepEqual({tiles:f.r.tiles,rng:f.w.rng,inventory:f.p.inventory,balance:f.p.balance},before);
 const after=clone(f.w);assert.equal(migrateWorld(f.w,NOW+20),false);assert.deepEqual(f.w,after);
});

function blastFixture(balance,{guard=false,shield=0}={}){
 const f=fixture();f.p.balance=balance;f.p.shield=shield;f.p.enchants=guard?{blast_guard:1}:{};
 Object.assign(f.r.tiles[0],{dug:false,outcome:{kind:'tnt',percent:20},revealed:null});act(f.w,f.p.id,{type:'mine',x:0,y:0,confirm:true},NOW+1000);return f;
}
test('TNT applies its minimum before blast protection, keeps large-balance percentage loss and cannot overdraw',()=>{
 for(const [balance,guard,shield,expected]of [[1000,false,0,TNT_MIN_LOSS],[1000,true,0,420],[10000,false,0,2000],[10000,true,0,1400],[1000,false,1,0],[300,false,0,300]]){
  const f=blastFixture(balance,{guard,shield});const before=f.p.balance;tick(f.w,NOW+4000);assert.equal(f.p.totalLost,expected);assert.equal(f.p.settlement?.amount??f.p.balance,before-expected);tick(f.w,NOW+5000);assert.equal(f.p.totalLost,expected);
 }
});
test('TNT minimum liability remains in warnings and resolves after travel and early settlement',()=>{
 const f=blastFixture(1500);const other=clone(f.r);Object.assign(other,{id:'next',gx:1,gy:0,portals:[]});f.w.regions.next=other;
 const warning=view(f.w,f.p.id,NOW+1001).warning;assert.ok(warning.worstLoss>=TNT_MIN_LOSS*2);
 act(f.w,f.p.id,{type:'travel',regionId:'next'},NOW+1100);act(f.w,f.p.id,{type:'settle',confirm:true},NOW+1200);assert.ok(f.p.settlementPending);
 tick(f.w,NOW+4000);assert.equal(f.p.settlement.amount,900);assert.equal(f.p.totalLost,TNT_MIN_LOSS);
});

async function request(db,{cookie='',action,requestId=crypto.randomUUID(),now=NOW}={}){
 const req=new Request('https://game.example/api/game?room=mechanics-v25',{method:action?'POST':'GET',headers:{...(cookie?{cookie}:{}),...(action?{'content-type':'application/json',origin:'https://game.example'}:{})},...(action?{body:JSON.stringify({room:'mechanics-v25',action,requestId})}:{})});
 const res=await handleGameRequest(req,{DB:db},{now});return {status:res.status,data:await res.json(),cookie:res.headers.get('set-cookie')?.split(';')[0]||cookie};
}
test('HTTP competing frame ignition and replay activate one portal and spend one flint',async()=>{
 const db=await testDatabase();try{
  const sessions=[];for(const name of ['点火甲矿','点火乙矿']){const guest=await request(db),j=await request(db,{cookie:guest.cookie,action:{type:'join',name}});sessions.push({cookie:guest.cookie,id:j.data.state.self.id});}
  const snap=await loadRoom(db,'mechanics-v25'),w=clone(snap.world),r=w.regions[w.startRegionId];
  Object.assign(r,{depth:3,gy:3,stratum:'deep'}); // Current HTTP rounds obey the first-portal depth gate.
  for(const t of r.tiles)Object.assign(t,{dug:true,outcome:null,revealed:{kind:'empty'},secondaryTnt:null,bedrock:false,lava:null,torch:null});r.pearlCount=5;r.lavaFields=[];
  for(let y=1;y<=4;y++)for(let x=1;x<=3;x++)if(x===1||x===3||y===1||y===4)r.tiles[y*10+x].deployment={kind:'obsidian',ownerId:sessions[0].id,ownerName:'点火甲矿',placedAt:NOW};
  for(const s of sessions){w.players[s.id].inventory.flint=2;w.players[s.id].balance=100000;}
  assert.equal((await saveRoom(db,'mechanics-v25',snap,w,NOW)).saved,true);
  const action={type:'ignite',x:2,y:2},ids=['ignite-frame-one','ignite-frame-two'];
  const results=await Promise.all(sessions.map((s,i)=>request(db,{cookie:s.cookie,action,requestId:ids[i],now:NOW+1000})));
  assert.deepEqual(results.map(r=>r.status).sort(),[200,400]);const winner=results.findIndex(r=>r.status===200);
  assert.equal((await request(db,{cookie:sessions[winner].cookie,action,requestId:ids[winner],now:NOW+2000})).status,200);
  const final=(await loadRoom(db,'mechanics-v25')).world;assert.equal(final.regions[r.id].portals.length,1);assert.equal(final.regions[r.id].portals[0].active,true);assert.equal(sessions.reduce((n,s)=>n+final.players[s.id].inventory.flint,0),3);
 }finally{db.close();}
});

test('HTTP concurrent cart loads and repeated unload receipts conserve the same physical cargo',async()=>{
 const db=await testDatabase();try{
  const guest=await request(db),joined=await request(db,{cookie:guest.cookie,action:{type:'join',name:'运输矿工'}}),id=joined.data.state.self.id;
  const snap=await loadRoom(db,'mechanics-v25'),w=clone(snap.world);
  // Load a historical parked-cart region into the current HTTP room.
  const legacy=createWorld({now:NOW,seed:25}),r=generateRegion(legacy,{gx:1,gy:1,depth:1,forceStratum:'middle',forceStructure:STRUCTURES.find(s=>s.id==='mineshaft')},NOW);w.regions[r.id]=r;
  const p=w.players[id];p.regionId=r.id;p.balance=100000;p.inventory.iron=10;
  const cart=r.carts[0];assert.ok(cart);assert.equal((await saveRoom(db,'mechanics-v25',snap,w,NOW)).saved,true);
  const load={type:'cart',cartId:cart.id,mode:'load',item:'iron',quantity:8};
  const results=await Promise.all(['cargo-load-a','cargo-load-b'].map(requestId=>request(db,{cookie:guest.cookie,action:load,requestId,now:NOW+1000})));
  assert.deepEqual(results.map(r=>r.status).sort(),[200,400]);const winner=results.findIndex(r=>r.status===200);
  assert.equal((await request(db,{cookie:guest.cookie,action:load,requestId:['cargo-load-a','cargo-load-b'][winner],now:NOW+2000})).status,200);
  let live=(await loadRoom(db,'mechanics-v25')).world;assert.equal(live.players[id].inventory.iron,2);assert.equal(live.regions[r.id].carts[0].cargo.iron,8);
  const unload={type:'cart',cartId:cart.id,mode:'unload',item:'iron',quantity:8};
  for(const now of [NOW+3000,NOW+4000])assert.equal((await request(db,{cookie:guest.cookie,action:unload,requestId:'cargo-unload-once',now})).status,200);
  live=(await loadRoom(db,'mechanics-v25')).world;assert.equal(live.players[id].inventory.iron,10);assert.deepEqual(live.regions[r.id].carts[0].cargo,{});
 }finally{db.close();}
});

test('seeded production mineshaft graphs and transport agree at bends, junctions, end stops and closed loops',()=>{
 let closed=0;const layouts=new Set(),vectors={N:[0,-1],E:[1,0],S:[0,1],W:[-1,0]},opposite={N:'S',E:'W',S:'N',W:'E'};
 for(let seed=0;seed<60;seed++){
  const w=createWorld({id:`production-carts-${seed}`,seed,now:NOW}),p=join(w,{id:'driver',name:'轨道矿工'},NOW),r=generateRegion(w,{gx:1,gy:1,depth:1,forceStratum:'middle',forceStructure:STRUCTURES.find(s=>s.id==='mineshaft')},NOW),cart=r.carts[0];p.regionId=r.id;p.balance=100000;
  const rails=view(w,p.id,NOW).region.tiles.filter(t=>t.rail);assert.ok(cart);assert.equal(rails.length,r.tiles.filter(t=>t.scene?.kind==='rail').length);assert.ok(rails.some(t=>['ne','nw','se','sw'].includes(t.rail.orientation)));
  let edges=0;for(const t of rails)for(const direction of t.rail.connections){
   const [dx,dy]=vectors[direction],neighbor=rails.find(v=>v.x===t.x+dx&&v.y===t.y+dy);assert.ok(neighbor,`missing rail at ${seed}:${t.x},${t.y}`);assert.ok(neighbor.rail.connections.includes(opposite[direction]));edges++;
  }
  layouts.add(JSON.stringify(rails.map(t=>[t.x,t.y,t.rail.connections])));if(edges/2>=rails.length)closed++;
  act(w,p.id,{type:'cart',cartId:cart.id,mode:'start'},NOW+100);
  let old=[cart.x,cart.y];for(let step=1;step<=rails.length+2;step++){
   const previousAt=NOW+100+(step-1)*CART_STEP_MS;
   if(!cart.moving){assert.equal(cart.status,'end');act(w,p.id,{type:'cart',cartId:cart.id,mode:'reverse'},previousAt);}
   tick(w,NOW+100+step*CART_STEP_MS);assert.equal(Math.abs(cart.x-old[0])+Math.abs(cart.y-old[1]),1);assert.ok(rails.some(t=>t.x===cart.x&&t.y===cart.y));old=[cart.x,cart.y];
  }
 }
 assert.ok(closed>0);assert.ok(layouts.size>=8);
});
