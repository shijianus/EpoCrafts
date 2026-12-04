import test from 'node:test';
import assert from 'node:assert/strict';
import {createWorld,join,act,tick,view,migrateWorld,generateRegion} from '../game/engine.mjs';
import {STRUCTURES,WORLD_SCHEMA_VERSION,CATALOG} from '../game/config.mjs';
import {DEFAULT_HOTBAR,CART_CAPACITY,CART_STEP_MS} from '../game/items.mjs';
import {testDatabase} from './d1-fixture.mjs';
import {handleGameRequest} from '../game/http.mjs';
import {loadRoom,saveRoom} from '../game/storage.mjs';

const NOW=Date.UTC(2026,10,23,18),copy=structuredClone;
function fixture(seed=25){
  const w=createWorld({now:NOW,seed,id:`interaction-v25-${seed}`}),p=join(w,{id:'alice',name:'矿工甲'},NOW),r=w.regions[p.regionId];
  p.balance=100_000;p.tools=[{id:'durable',type:'diamond_pickaxe',durability:1000,maxDurability:1000,enchants:{},durabilityVersion:6}];p.equippedToolId='durable';
  r.monsters=[];r.nextSpawnAt=NOW+1e9;r.pearlCount=5;r.lavaFields=[];
  for(const t of r.tiles)Object.assign(t,{dug:false,bedrock:false,lava:null,torch:null,portal:null,outcome:{kind:'stone',quantity:1,amount:0},secondaryTnt:null,bonusItems:[]});
  return {w,p,r};
}
function floor(r,x,y){const t=r.tiles[y*r.size+x];Object.assign(t,{dug:true,bedrock:false,outcome:null,secondaryTnt:null,lava:null,revealed:{kind:'iron',name:'铁锭',quantity:2,amount:222,collection:{claimed:true,rewardKind:'iron',rewardQuantity:2,rewardAmount:222}}});return t;}
function manualFrame(f,x=1,y=1,width=3,height=4){
  f.p.inventory.obsidian=2*(width+height)-4;
  for(let dy=0;dy<height;dy++)for(let dx=0;dx<width;dx++){
    floor(f.r,x+dx,y+dy);
    if(!dx||!dy||dx===width-1||dy===height-1)act(f.w,f.p.id,{type:'use_item',item:'obsidian',x:x+dx,y:y+dy},NOW+10);
  }
}
function shaft(f){const r=generateRegion(f.w,{gx:0,gy:1,depth:1,forceStructure:STRUCTURES.find(s=>s.id==='mineshaft')},NOW);f.p.regionId=r.id;return r;}

test('every legal manually placed obsidian rectangle ignites from its real frame or interior and permits a Nether round trip',()=>{
  for(const [i,[width,height]]of [[3,4],[3,5],[4,4],[4,5],[5,4],[5,5]].entries()){
    const f=fixture(25+i);manualFrame(f,1,1,width,height);f.p.inventory.flint=1;
    assert.equal(f.p.portalUnlocked,false);assert.equal(f.p.inventory.obsidian,0);
    act(f.w,f.p.id,{type:'use_item',item:'flint',x:i%2?1:2,y:2},NOW+100);
    const portal=f.r.portals[0];assert.ok(portal.active);assert.equal(portal.width,width);assert.equal(portal.height,height);assert.equal(f.p.inventory.flint,0);
    assert.equal(f.r.tiles.filter(t=>t.portal===portal.id).length,width*height);
    act(f.w,f.p.id,{type:'enter',x:2,y:2},NOW+200);assert.equal(f.w.regions[f.p.regionId].dimension,'nether');assert.ok(f.p.weaponUnlocked);
    act(f.w,f.p.id,{type:'return'},NOW+300);assert.equal(f.p.regionId,f.r.id);
    assert.throws(()=>act(f.w,f.p.id,{type:'enter',portalId:portal.id},NOW+400),/一次往返/);
  }
});

test('invalid or obstructed frames and missing flint do not consume a single placed obsidian or create a portal',()=>{
  for(const obstacle of ['gap','interior','water','no_flint']){
    const f=fixture();manualFrame(f);f.p.inventory.flint=obstacle==='no_flint'?0:1;
    if(obstacle==='gap')f.r.tiles[11].deployment=null;
    if(obstacle==='interior')f.r.tiles[22].deployment={kind:'stone',ownerId:f.p.id};
    if(obstacle==='water')f.r.tiles[22].revealed.kind='water';
    const inventory=copy(f.p.inventory),tiles=copy(f.r.tiles);
    assert.throws(()=>act(f.w,f.p.id,{type:'ignite',x:2,y:2},NOW+100),/门框|打火石/);
    assert.deepEqual(f.p.inventory,inventory);assert.deepEqual(f.r.tiles,tiles);assert.equal(f.r.portals.length,0);
  }
});

test('legacy constructed Nether portals activate by a tile click and repeat activation consumes no extra flint',()=>{
  const f=fixture();for(let y=1;y<5;y++)for(let x=1;x<4;x++)floor(f.r,x,y);f.p.inventory.obsidian=10;f.p.inventory.flint=2;
  act(f.w,f.p.id,{type:'portal',x:1,y:1,width:3,height:4},NOW+10);
  act(f.w,f.p.id,{type:'ignite',x:1,y:2},NOW+20);assert.equal(f.p.inventory.flint,1);
  act(f.w,f.p.id,{type:'ignite',portalId:f.r.portals[0].id},NOW+30);assert.equal(f.p.inventory.flint,1);assert.equal(f.r.portals.length,1);
});

test('nine-slot hotbar and backpack ordering persist without manufacturing or consuming inventory',()=>{
  const f=fixture(),before=copy(f.p.inventory),slots=['obsidian','diamond_pickaxe',null,'bucket','flint','trap2','torch','map','coal'];
  assert.deepEqual(view(f.w,f.p.id,NOW).self.hotbar,DEFAULT_HOTBAR);
  act(f.w,f.p.id,{type:'configure_hotbar',slots},NOW+1);act(f.w,f.p.id,{type:'configure_inventory',items:['coal','diamond_pickaxe','obsidian']},NOW+2);
  assert.deepEqual(f.p.inventory,before);
  const loaded=copy(f.w),self=view(loaded,f.p.id,NOW+100).self;assert.deepEqual(self.hotbar,slots);assert.deepEqual(self.inventoryOrder,['coal','diamond_pickaxe','obsidian']);
  assert.equal(self.hotbarConfigured,true);
  for(const invalid of [[],[...slots,'stone'],slots.map((v,i)=>i===0?'__proto__':v)])assert.throws(()=>act(f.w,f.p.id,{type:'configure_hotbar',slots:invalid},NOW+3));
  assert.throws(()=>act(f.w,f.p.id,{type:'configure_inventory',items:['coal','coal']},NOW+4));assert.deepEqual(f.p.hotbar,slots);assert.deepEqual(f.p.inventory,before);
  f.p.webUntil=NOW+10000;act(f.w,f.p.id,{type:'configure_hotbar',slots:[...DEFAULT_HOTBAR]},NOW+5);assert.equal(f.p.webUntil,NOW+10000);
});

test('ordinary building blocks and torches can be placed and recovered once without reclaiming old mining receipts',()=>{
  const f=fixture(),t=floor(f.r,3,3),receipt=copy(t.revealed),tools=copy(f.p.tools);f.p.inventory.stone=2;
  act(f.w,f.p.id,{type:'use_item',item:'stone',x:3,y:3},NOW+10);assert.equal(f.p.inventory.stone,1);assert.equal(t.deployment.kind,'stone');assert.ok(view(f.w,f.p.id,NOW+10).region.tiles[33].recoverable);
  const bob=join(f.w,{id:'bob',name:'矿工乙'},NOW+15);assert.throws(()=>act(f.w,bob.id,{type:'recover',x:3,y:3},NOW+20),/自己/);
  act(f.w,f.p.id,{type:'use_item',item:'diamond_pickaxe',x:3,y:3},NOW+30);assert.equal(f.p.inventory.stone,2);assert.equal(t.deployment,null);assert.deepEqual(t.revealed,receipt);assert.deepEqual(f.p.tools,tools);assert.equal(f.p.mined,0);
  assert.throws(()=>act(f.w,f.p.id,{type:'recover',x:3,y:3},NOW+40),/没有/);
  const torches=f.p.inventory.torch;act(f.w,f.p.id,{type:'use_item',item:'torch',x:3,y:3},NOW+50);act(f.w,f.p.id,{type:'recover',x:3,y:3},NOW+60);assert.equal(f.p.inventory.torch,torches);assert.deepEqual(t.revealed,receipt);
});

test('bucket verbs follow their contents even with stale mode input, and collecting water removes its source',()=>{
  const f=fixture(),source=floor(f.r,1,1),target=floor(f.r,2,1);source.revealed.kind='water';f.p.inventory.bucket=1;
  act(f.w,f.p.id,{type:'bucket',mode:'pour',x:1,y:1},NOW+10);assert.equal(f.p.bucketContent,'water');assert.equal(source.revealed.kind,'empty');
  act(f.w,f.p.id,{type:'bucket',mode:'collect',x:2,y:1},NOW+20);assert.equal(f.p.bucketContent,null);assert.equal(target.revealed.kind,'water');assert.equal(f.p.inventory.bucket,1);
  assert.throws(()=>act(f.w,f.p.id,{type:'use_item',item:'bucket',x:1,y:1},NOW+30),/可见的水/);
  act(f.w,f.p.id,{type:'use_item',item:'bucket',x:2,y:1},NOW+40);assert.equal(f.p.bucketContent,'water');
  assert.throws(()=>act(f.w,f.p.id,{type:'use_item',item:'bucket',x:8,y:8},NOW+50),/已挖空/);assert.equal(f.p.bucketContent,'water');assert.equal(f.p.inventory.bucket,1);
});

test('mixing a full bucket makes exactly one obsidian and a filled bucket cannot be sold as an empty container',()=>{
  const f=fixture(),t=floor(f.r,2,2);t.revealed.kind='lava';t.lava={warning:false};f.r.lavaFields=[{id:'source',cells:[22],revealed:true,base:{kind:'lava'}}];f.p.inventory.bucket=1;f.p.bucketContent='water';
  const product=CATALOG.find(v=>v.id==='bucket');assert.throws(()=>act(f.w,f.p.id,{type:'list',item:'bucket',quantity:1,price:product.price},NOW+10),/装有液体/);assert.equal(f.p.inventory.bucket,1);
  act(f.w,f.p.id,{type:'use_item',item:'bucket',x:2,y:2},NOW+20);assert.equal(f.p.inventory.obsidian,1);assert.equal(f.p.bucketContent,null);assert.equal(t.lava,null);assert.equal(t.revealed.kind,'obsidian');
  assert.throws(()=>act(f.w,f.p.id,{type:'use_item',item:'bucket',x:2,y:2},NOW+30));assert.equal(f.p.inventory.obsidian,1);
});

test('minecart carries real owned cargo along a connected curved route and unloads exactly once at the far station',()=>{
  const f=fixture(),r=shaft(f),cart=r.carts[0];f.p.inventory.coal=40;
  assert.ok(cart.route.length>10);assert.ok(r.tiles.some(t=>/[-_]/.test(t.scene?.orientation||'')));
  for(let i=1;i<cart.route.length;i++)assert.equal(Math.abs(cart.route[i].x-cart.route[i-1].x)+Math.abs(cart.route[i].y-cart.route[i-1].y),1);
  act(f.w,f.p.id,{type:'load_cart',cartId:cart.id,item:'coal',quantity:24},NOW+10);assert.equal(f.p.inventory.coal,16);
  act(f.w,f.p.id,{type:'move_cart',cartId:cart.id},NOW+20);
  const snap=view(f.w,f.p.id,NOW+20).region.carts[0];assert.equal(snap.stepDurationMs,650);assert.equal(snap.load,24);assert.ok(snap.moving);
  tick(f.w,NOW+20+CART_STEP_MS*3);assert.equal(cart.routeIndex,3);assert.deepEqual([cart.x,cart.y],[cart.route[3].x,cart.route[3].y]);
  assert.throws(()=>act(f.w,f.p.id,{type:'unload_cart',cartId:cart.id,item:'coal',quantity:24},NOW+20+CART_STEP_MS*3),/停靠/);
  const destination=cart.stationIndices[1],reloaded=copy(f.w),arrival=NOW+20+CART_STEP_MS*destination;tick(reloaded,arrival);tick(reloaded,arrival);const end=reloaded.regions[r.id].carts[0];assert.equal(end.routeIndex,destination);assert.equal(end.moving,false);
  act(reloaded,f.p.id,{type:'unload_cart',cartId:cart.id,item:'coal',quantity:24},arrival+1);assert.equal(reloaded.players[f.p.id].inventory.coal,40);assert.equal(view(reloaded,f.p.id,arrival+1).region.carts[0].load,0);
  assert.throws(()=>act(reloaded,f.p.id,{type:'unload_cart',cartId:cart.id,item:'coal',quantity:24},arrival+2),/属于你/);
  act(reloaded,f.p.id,{type:'move_cart',cartId:cart.id},arrival+10);tick(reloaded,arrival+10+CART_STEP_MS*(end.loop?end.route.length-destination:destination));assert.equal(end.routeIndex,0);assert.equal(end.moving,false);
});

test('shared cargo capacity, contributor ownership, stopping and route obstruction are enforced on the server',()=>{
  const f=fixture(),r=shaft(f),cart=r.carts[0],bob=join(f.w,{id:'bob',name:'矿工乙'},NOW);bob.regionId=r.id;f.p.inventory.stone=100;bob.inventory.coal=30;
  act(f.w,f.p.id,{type:'load_cart',cartId:cart.id,item:'stone',quantity:50},NOW+1);
  const before=copy(bob.inventory);assert.throws(()=>act(f.w,bob.id,{type:'load_cart',cartId:cart.id,item:'coal',quantity:20},NOW+2),/容纳/);assert.deepEqual(bob.inventory,before);
  for(const mode of ['start','stop'])assert.throws(()=>act(f.w,bob.id,{type:'move_cart',cartId:cart.id,mode},NOW+2),/货主/);
  assert.equal(view(f.w,bob.id,NOW+2).region.carts[0].canManage,false);
  assert.throws(()=>act(f.w,bob.id,{type:'unload_cart',cartId:cart.id,item:'stone',quantity:1},NOW+3),/属于你/);
  assert.equal(view(f.w,bob.id,NOW+3).region.carts[0].cargo.stone,50);assert.deepEqual(view(f.w,bob.id,NOW+3).region.carts[0].ownCargo,{});
  act(f.w,bob.id,{type:'load_cart',cartId:cart.id,item:'coal',quantity:CART_CAPACITY-50},NOW+4);assert.equal(view(f.w,f.p.id,NOW+4).region.carts[0].load,CART_CAPACITY);
  act(f.w,f.p.id,{type:'move_cart',cartId:cart.id},NOW+10);tick(f.w,NOW+10+CART_STEP_MS*2);
  act(f.w,f.p.id,{type:'move_cart',cartId:cart.id,mode:'stop'},NOW+10+CART_STEP_MS*2);const held=cart.routeIndex;tick(f.w,NOW+5000);assert.equal(cart.routeIndex,held);
  assert.throws(()=>act(f.w,f.p.id,{type:'unload_cart',cartId:cart.id,item:'stone',quantity:1},NOW+5001),/停靠装卸站/);
  const block=cart.route[held+1];r.tiles[block.y*r.size+block.x].deployment={kind:'obsidian',ownerId:f.p.id,ownerName:f.p.name};assert.throws(()=>act(f.w,f.p.id,{type:'move_cart',cartId:cart.id},NOW+6000),/挡住/);
  act(f.w,f.p.id,{type:'recover',x:block.x,y:block.y},NOW+6100);act(f.w,f.p.id,{type:'move_cart',cartId:cart.id},NOW+6200);tick(f.w,NOW+30000);assert.equal(cart.routeIndex,cart.stationIndices[1]);
});

test('schema-six worlds acquire inventory preferences and one real cart without regenerating old tiles or duplicating assets',()=>{
  const f=fixture(),r=shaft(f);for(const t of r.tiles)delete t.scene;
  for(let x=0;x<10;x++){const t=floor(r,x,4);t.scene={kind:x===7?'minecart':'rail',floor:'oak_planks',decoration:x===7?'minecart':'rail',orientation:'horizontal',protected:false,allowsTools:true};}
  delete r.carts;delete f.w.interactionVersion;delete f.p.hotbar;delete f.p.inventoryOrder;f.w.schemaVersion=6;
  const money=f.p.balance,inventory=copy(f.p.inventory),rng=f.w.rng,receipt=copy(r.tiles[47].revealed);
  assert.equal(migrateWorld(f.w,NOW+100),true);assert.equal(f.w.schemaVersion,WORLD_SCHEMA_VERSION);assert.equal(f.p.balance,money);assert.deepEqual(f.p.inventory,inventory);assert.equal(f.w.rng,rng);assert.deepEqual(r.tiles[47].revealed,receipt);
  assert.equal(r.carts.length,1);assert.deepEqual([r.carts[0].x,r.carts[0].y],[7,4]);assert.equal(r.carts[0].route.length,10);assert.deepEqual(f.p.hotbar,DEFAULT_HOTBAR);
  const upgraded=copy(f.w);assert.equal(migrateWorld(f.w,NOW+200),false);assert.deepEqual(f.w,upgraded);
});

test('legacy null inventory and missing preference fields migrate to safe empty stacks without rewriting paid history',()=>{
  const f=fixture(),t=floor(f.r,1,1);f.r.generationVersion=5;t.revealed.amount=13245;t.revealed.collection.rewardAmount=13245;
  f.w.schemaVersion=6;delete f.w.interactionVersion;f.p.inventory=null;f.p.hotbar=null;f.p.inventoryOrder=[null,'coal','coal'];
  const balance=f.p.balance,receipt=copy(t.revealed);migrateWorld(f.w,NOW+100);
  assert.deepEqual(f.p.inventory,{});assert.deepEqual(f.p.hotbar,DEFAULT_HOTBAR);assert.deepEqual(f.p.inventoryOrder,['coal']);assert.equal(f.p.balance,balance);assert.deepEqual(t.revealed,receipt);
  assert.deepEqual(view(f.w,f.p.id,NOW+100).self.inventory,{});assert.equal(migrateWorld(f.w,NOW+200),false);
});

async function request(db,{action,cookie='',requestId=crypto.randomUUID(),now=NOW}={}){
  const response=await handleGameRequest(new Request('https://game.example/api/game?room=v25-interactions',{method:action?'POST':'GET',headers:{...(cookie?{cookie}:{}),...(action?{'content-type':'application/json',origin:'https://game.example'}:{})},...(action?{body:JSON.stringify({room:'v25-interactions',action,requestId})}:{})}),{DB:db},{now});
  return {status:response.status,data:await response.json(),cookie:response.headers.get('set-cookie')?.split(';')[0]||cookie};
}

test('real HTTP retries and competing requests cannot duplicate a manual portal or unload the same cargo twice',async()=>{
  const db=testDatabase();try{
    const guest=await request(db),joined=await request(db,{cookie:guest.cookie,action:{type:'join',name:'运输矿工'}}),id=joined.data.state.self.id;
    const snapshot=await loadRoom(db,'v25-interactions'),w=copy(snapshot.world),p=w.players[id],r=w.regions[p.regionId];p.balance=100000;p.inventory.flint=2;p.inventory.obsidian=10;
    for(let y=1;y<5;y++)for(let x=1;x<4;x++){floor(r,x,y);if(x===1||x===3||y===1||y===4)act(w,id,{type:'use_item',item:'obsidian',x,y},NOW+10);}
    assert.equal((await saveRoom(db,'v25-interactions',snapshot,w,NOW+10)).saved,true);
    const action={type:'ignite',x:2,y:2},responses=await Promise.all(['ignite-alpha','ignite-bravo'].map(requestId=>request(db,{cookie:guest.cookie,action,requestId,now:NOW+100})));
    assert.ok(responses.every(r=>r.status===200));const lit=await loadRoom(db,'v25-interactions');assert.equal(lit.world.regions[r.id].portals.length,1);assert.equal(lit.world.players[id].inventory.flint,1);
    const cartWorld=copy(lit.world),owner=cartWorld.players[id],mine=generateRegion(cartWorld,{gx:0,gy:1,depth:1,forceStructure:STRUCTURES.find(s=>s.id==='mineshaft')},NOW+200);owner.regionId=mine.id;owner.inventory.coal=10;const cart=mine.carts[0];act(cartWorld,id,{type:'load_cart',cartId:cart.id,item:'coal',quantity:10},NOW+210);
    assert.equal((await saveRoom(db,'v25-interactions',lit,cartWorld,NOW+210)).saved,true);
    const unload={type:'unload_cart',cartId:cart.id,item:'coal',quantity:10},results=await Promise.all(['unload-alpha','unload-bravo'].map(requestId=>request(db,{cookie:guest.cookie,action:unload,requestId,now:NOW+300})));
    assert.deepEqual(results.map(r=>r.status).sort(),[200,400]);const winner=results.findIndex(r=>r.status===200),requestId=['unload-alpha','unload-bravo'][winner];
    const retry=await request(db,{cookie:guest.cookie,action:unload,requestId,now:NOW+400});assert.equal(retry.status,200);assert.equal(retry.data.repeated,true);
    const final=(await loadRoom(db,'v25-interactions')).world;assert.equal(final.players[id].inventory.coal,10);assert.deepEqual(final.regions[mine.id].carts[0].cargo,{});
  }finally{db.close();}
});
