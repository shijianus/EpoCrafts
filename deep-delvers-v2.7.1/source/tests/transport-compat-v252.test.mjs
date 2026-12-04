import test from 'node:test';
import assert from 'node:assert/strict';
import {createWorld,join,act,tick,view,migrateWorld} from './helpers/legacy-engine.mjs';
import {WORLD_SCHEMA_VERSION} from '../game/config.mjs';
import {testDatabase} from './d1-fixture.mjs';
import {handleGameRequest} from '../game/http.mjs';
import {loadRoom,saveRoom} from '../game/storage.mjs';

const NOW=Date.UTC(2026,10,23,20),copy=structuredClone;
const ROUTE=[{x:1,y:1},{x:2,y:1},{x:3,y:1},{x:3,y:2},{x:3,y:3},{x:4,y:3},{x:5,y:3}];
function installRemote(w,p){
 const r=w.regions[p.regionId],bob=join(w,{id:'bob',name:'另一货主'},NOW);p.balance=bob.balance=100000;p.inventory.stone=100;bob.inventory.coal=100;
 r.monsters=[];r.nextSpawnAt=NOW+1e9;r.lavaFields=[];r.pearlCount=5;
 for(const t of r.tiles)Object.assign(t,{dug:true,bedrock:false,scene:null,outcome:null,secondaryTnt:null,bonusItems:[],lava:null,torch:null,portal:null,deployment:null,revealed:{kind:'iron',amount:555,collection:{claimed:true,rewardAmount:555}}});
 for(const [i,point]of ROUTE.entries())r.tiles[point.y*r.size+point.x].scene={kind:'rail',decoration:'rail',floor:'oak_planks',allowsTools:true,railIndex:i,cartTrack:true,railConnections:[],...(i===0?{cartStart:true,cartSpawn:true,station:'loading'}:i===ROUTE.length-1?{station:'unloading'}:{})};
 r.carts=[{id:'shared-deployed-cart',route:copy(ROUTE),routeIndex:2,x:3,y:1,fromX:2,fromY:1,direction:1,moving:true,cargo:{[p.id]:{stone:20,nether_gold:2},[bob.id]:{stone:4,coal:10}},capacity:64,loop:false,continuous:false,legacyAnywhere:false,stationIndices:[0,6],stepMs:650,stepStartedAt:NOW-150,updatedAt:NOW-150}];
 delete r.transportVersion;w.schemaVersion=8;w.interactionVersion=2;
 return {w,p,r,bob};
}
function fixture(){const w=createWorld({id:'parallel-schema-eight',now:NOW,seed:252}),p=join(w,{id:'alice',name:'原货主'},NOW);return installRemote(w,p);}

test('parallel schema-eight route carts preserve every contributor, station, 650 ms clock, paid tile and player preferences without duplicating static spawns',()=>{
 const f=fixture();f.p.hotbar=['coal',null,'torch','flint','bucket','obsidian','wood_pickaxe','map','scope'];f.p.hotbarConfigured=true;f.p.inventoryOrder=['coal','stone'];
 const old=copy(f.r.carts[0]),players=copy(f.w.players),tiles=copy(f.r.tiles),rng=f.w.rng,seq=f.w.sequence;delete tiles[11].scene.cartStart;delete tiles[11].scene.cartSpawn;
 assert.equal(migrateWorld(f.w,NOW),true);assert.equal(f.w.schemaVersion,WORLD_SCHEMA_VERSION);assert.equal(f.r.carts.length,1);const cart=f.r.carts[0];
 assert.equal(cart.id,old.id);assert.deepEqual(cart.cargoByOwner,old.cargo);assert.deepEqual(cart.cargo,{});assert.deepEqual([cart.x,cart.y,cart.fromX,cart.fromY],[old.x,old.y,old.fromX,old.fromY]);assert.equal(cart.lastStepAt,old.stepStartedAt);assert.equal(cart.lastMovedAt,old.updatedAt);assert.equal(cart.moving,true);assert.equal(cart.legacyRoute.stepMs,650);assert.deepEqual(cart.legacyRoute.stationIndices,[0,6]);assert.deepEqual(cart.legacyRoute.path,ROUTE);
 assert.deepEqual(f.w.players,players);assert.deepEqual(f.r.tiles,tiles);assert.equal(f.w.rng,rng);assert.equal(f.w.sequence,seq);
 const after=copy(f.w);assert.equal(migrateWorld(f.w,NOW+1),false);assert.deepEqual(f.w,after);
 const state=view(f.w,f.p.id,NOW),car=state.region.carts[0];assert.equal(car.load,36);assert.deepEqual(car.cargo,{stone:24,nether_gold:2,coal:10});assert.deepEqual(car.ownCargo,{stone:20,nether_gold:2});assert.equal(car.canTransfer,false);assert.equal(car.stepDurationMs,650);assert.equal(state.region.tiles[11].rail.station,'loading');assert.equal(JSON.stringify(state).includes('cargoByOwner'),false);
 assert.deepEqual(view(f.w,'bob',NOW).region.carts[0].ownCargo,{stone:4,coal:10});assert.deepEqual(view(f.w,null,NOW).region.carts[0].ownCargo,{});
});
test('a loaded migrated train advances once on the saved clock and stops at the old unloading station after a reload',()=>{
 const f=fixture();migrateWorld(f.w,NOW);const cart=f.r.carts[0];tick(f.w,NOW+499);assert.deepEqual([cart.x,cart.y],[3,1]);tick(f.w,NOW+500);assert.deepEqual([cart.x,cart.y],[3,2]);const once=copy(cart);tick(f.w,NOW+500);assert.deepEqual(cart,once);
 const restored=copy(f.w);tick(restored,NOW+2450);const c=restored.regions[f.r.id].carts[0];assert.deepEqual([c.x,c.y],[5,3]);assert.equal(c.moving,false);assert.equal(c.legacyRoute.index,6);assert.deepEqual(c.cargoByOwner,cart.cargoByOwner);
 act(restored,f.p.id,{type:'unload_cart',cartId:c.id,item:'stone',quantity:20},NOW+2451);assert.equal(restored.players[f.p.id].inventory.stone,120);assert.equal(c.cargoByOwner.bob.stone,4);assert.throws(()=>act(restored,f.p.id,{type:'unload_cart',cartId:c.id,item:'stone',quantity:1},NOW+2452),/属于你/);
 act(restored,f.p.id,{type:'move_cart',cartId:c.id},NOW+2500);tick(restored,NOW+2500+6*650);assert.deepEqual([c.x,c.y],[1,1]);assert.equal(c.moving,false);assert.equal(c.legacyRoute.index,0);
});
test('shared cargo keeps per-player withdrawal rights, total capacity and station gates while allowing new contributors',()=>{
 const f=fixture();migrateWorld(f.w,NOW);tick(f.w,NOW+2450);const cart=f.r.carts[0],stranger=join(f.w,{id:'charlie',name:'新货主'},NOW+2451);stranger.inventory.coal=100;
 const publicCart=view(f.w,stranger.id,NOW+2451).region.carts[0];assert.equal(publicCart.canManage,false);assert.equal(publicCart.canLoad,true);assert.deepEqual(publicCart.ownCargo,{});
 for(const mode of ['start','stop'])assert.throws(()=>act(f.w,stranger.id,{type:'move_cart',cartId:cart.id,mode},NOW+2452),/货主/);
 assert.throws(()=>act(f.w,stranger.id,{type:'unload_cart',cartId:cart.id,item:'stone',quantity:1},NOW+2452),/货主|属于你/);
 assert.throws(()=>act(f.w,stranger.id,{type:'load_cart',cartId:cart.id,item:'coal',quantity:29},NOW+2453),/最多/);assert.equal(stranger.inventory.coal,100);
 act(f.w,stranger.id,{type:'load_cart',cartId:cart.id,item:'coal',quantity:28},NOW+2454);assert.equal(view(f.w,f.p.id,NOW+2454).region.carts[0].load,64);assert.equal(stranger.inventory.coal,72);assert.equal(cart.cargoByOwner.bob.coal,10);assert.equal(cart.cargoByOwner.charlie.coal,28);
 act(f.w,stranger.id,{type:'move_cart',cartId:cart.id},NOW+2500);tick(f.w,NOW+3150);act(f.w,stranger.id,{type:'move_cart',cartId:cart.id,mode:'stop'},NOW+3151);
 const before=copy(cart.cargoByOwner);assert.equal(view(f.w,stranger.id,NOW+3151).region.carts[0].canTransfer,false);assert.throws(()=>act(f.w,stranger.id,{type:'unload_cart',cartId:cart.id,item:'coal',quantity:1},NOW+3152),/装卸站/);assert.deepEqual(cart.cargoByOwner,before);
 const next=f.r.tiles[3*f.r.size+3];next.deployment={kind:'obsidian',ownerId:f.p.id,ownerName:f.p.name};assert.throws(()=>act(f.w,stranger.id,{type:'move_cart',cartId:cart.id},NOW+3153),/挡住/);assert.equal(cart.moving,false);
});
test('settling one contributor cannot erase another cargo share; the last settlement parks an empty reusable cart without refunds',()=>{
 const f=fixture();migrateWorld(f.w,NOW);const cart=f.r.carts[0],bobCargo=copy(cart.cargoByOwner.bob),pMoney=f.p.balance;
 act(f.w,f.p.id,{type:'settle',confirm:true},NOW+1);assert.equal(cart.cargoByOwner.alice,undefined);assert.deepEqual(cart.cargoByOwner.bob,bobCargo);assert.equal(f.p.settlement.amount,pMoney);assert.deepEqual(f.p.inventory,{});
 assert.throws(()=>act(f.w,f.p.id,{type:'unload_cart',cartId:cart.id,item:'stone',quantity:1},NOW+2),/已经结算/);
 act(f.w,'bob',{type:'settle',confirm:true},NOW+3);assert.deepEqual(cart.cargoByOwner,{});assert.equal(cart.moving,false);assert.equal(cart.ownerId,null);assert.deepEqual(f.bob.inventory,{});
 const stranger=join(f.w,{id:'charlie',name:'接车矿工'},NOW+4);act(f.w,stranger.id,{type:'cart',mode:'recover',cartId:cart.id},NOW+5);assert.equal(stranger.inventory.minecart,1);tick(f.w,NOW+1000);assert.equal(f.r.carts.length,0);assert.throws(()=>act(f.w,stranger.id,{type:'cart',mode:'recover',cartId:cart.id},NOW+1001));assert.equal(stranger.inventory.minecart,1);
});
test('authoritative empty schema-eight cart arrays and unclaimed cargo never become new player-owned assets',()=>{
 const empty=fixture();empty.r.carts=[];migrateWorld(empty.w,NOW);tick(empty.w,NOW+1000);assert.deepEqual(empty.r.carts,[]);assert.equal(empty.r.tiles[11].scene.cartStart,undefined);assert.equal(empty.r.tiles[11].scene.station,'loading');
 const f=fixture();f.r.carts[0].cargo={'legacy-unclaimed:missing':{coal:7}};f.r.carts[0].moving=false;f.r.carts[0].routeIndex=0;f.r.carts[0].x=1;f.r.carts[0].y=1;migrateWorld(f.w,NOW);const cart=f.r.carts[0];assert.deepEqual(cart.cargoByOwner,{'legacy-unclaimed:missing':{coal:7}});assert.equal(view(f.w,f.p.id,NOW).region.carts[0].load,7);assert.equal(view(f.w,f.p.id,NOW).region.carts[0].canManage,false);
 assert.throws(()=>act(f.w,f.p.id,{type:'unload_cart',cartId:cart.id,item:'coal',quantity:7},NOW+1));assert.throws(()=>act(f.w,f.p.id,{type:'cart',mode:'recover',cartId:cart.id},NOW+2));assert.deepEqual(cart.cargoByOwner,{'legacy-unclaimed:missing':{coal:7}});
});
async function request(db,{action,cookie='',requestId=crypto.randomUUID(),now=NOW}={}){
 const response=await handleGameRequest(new Request('https://game.example/api/game?room=v252-compat',{method:action?'POST':'GET',headers:{...(cookie?{cookie}:{}),...(action?{'content-type':'application/json',origin:'https://game.example'}:{})},...(action?{body:JSON.stringify({room:'v252-compat',action,requestId})}:{})}),{DB:db},{now});
 return {status:response.status,data:await response.json(),cookie:response.headers.get('set-cookie')?.split(';')[0]||cookie};
}
test('different HTTP unload requests and receipt retries spend only the requesting owner share once after schema-eight migration',async()=>{
 const db=testDatabase();try{
  const guest=await request(db),joined=await request(db,{cookie:guest.cookie,action:{type:'join',name:'运输矿工'}}),id=joined.data.state.self.id,snapshot=await loadRoom(db,'v252-compat');
  const w=copy(snapshot.world),f=installRemote(w,w.players[id]);f.r.carts[0].moving=false;f.r.carts[0].routeIndex=6;f.r.carts[0].x=5;f.r.carts[0].y=3;
  assert.equal((await saveRoom(db,'v252-compat',snapshot,w,NOW)).saved,true);
  const action={type:'unload_cart',cartId:'shared-deployed-cart',item:'stone',quantity:20},ids=['unload-owner-a','unload-owner-b'];
  const results=await Promise.all(ids.map(requestId=>request(db,{cookie:guest.cookie,action,requestId,now:NOW+100})));assert.deepEqual(results.map(r=>r.status).sort(),[200,400]);
  const winner=results.findIndex(r=>r.status===200),retry=await request(db,{cookie:guest.cookie,action,requestId:ids[winner],now:NOW+200});assert.equal(retry.status,200);assert.equal(retry.data.repeated,true);
  const final=(await loadRoom(db,'v252-compat')).world,cart=final.regions[f.r.id].carts[0];assert.equal(final.schemaVersion,WORLD_SCHEMA_VERSION);assert.equal(final.players[id].inventory.stone,120);assert.equal(cart.cargoByOwner[id].stone,undefined);assert.equal(cart.cargoByOwner[id].nether_gold,2);assert.deepEqual(cart.cargoByOwner.bob,{stone:4,coal:10});assert.equal(final.regions[f.r.id].carts.length,1);
 }finally{db.close();}
});
