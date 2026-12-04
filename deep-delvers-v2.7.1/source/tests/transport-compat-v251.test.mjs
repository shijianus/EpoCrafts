import test from 'node:test';
import assert from 'node:assert/strict';
import {createWorld,join,migrateWorld,act,tick,view} from './helpers/legacy-engine.mjs';
import {WORLD_SCHEMA_VERSION,CART_STEP_MS,PLACEABLE_ITEMS,CART_CARGO_ITEMS} from '../game/config.mjs';

const NOW=Date.UTC(2026,10,23,20),copy=structuredClone;
const PATH=[{x:1,y:1},{x:2,y:1},{x:3,y:1},{x:3,y:2},{x:3,y:3},{x:2,y:3},{x:1,y:3},{x:1,y:2}];
function fixture(){
 const w=createWorld({id:'deployed-v7-compat',seed:251,now:NOW}),p=join(w,{id:'alice',name:'旧版矿工'},NOW),r=w.regions[p.regionId];join(w,{id:'bob',name:'另一矿工'},NOW);
 p.balance=100000;r.lavaFields=[];r.monsters=[];r.nextSpawnAt=NOW+1e9;r.pearlCount=5;
 for(const t of r.tiles)Object.assign(t,{dug:true,bedrock:false,scene:null,outcome:null,secondaryTnt:null,bonusItems:[],lava:null,torch:null,portal:null,deployment:null,revealed:{kind:'iron',quantity:1,amount:137,collection:{claimed:true,rewardKind:'iron'}}});
 for(const [index,point]of PATH.entries())r.tiles[point.y*10+point.x].scene={kind:index===0?'minecart':'rail',decoration:index===0?'minecart':'rail',floor:'oak_planks',allowsTools:true,protected:false,trackIndex:index,trackLength:PATH.length,trackLoop:true,cartSpawn:index===0};
 r.minecarts=[{id:'cart-deployed-old-1',path:copy(PATH),index:3,loop:true,x:3,y:2,fromX:3,fromY:3,direction:-1,moving:true,stepMs:1000,moveStartedAt:NOW-500,nextMoveAt:NOW+500,capacity:64,cargo:{stone:17,bookshelf:2,mossy_stone_bricks:3},cargoOwnerId:p.id,cargoOwnerName:p.name}];
 delete r.carts;delete r.transportVersion;w.schemaVersion=7;
 r.portals=[{id:'existing-portal',type:'nether',x:6,y:1,width:3,height:4,active:true,collapsed:false,uses:1,capacity:4,ownerId:p.id,ownerName:p.name,obsidian:10,visitors:['bob'],createdAt:NOW-1000,targetRegionId:null}];
 return {w,p,r};
}

test('deployed schema-seven carts migrate their exact loaded ownership, position, route and clock without duplicate spawns or geological changes',()=>{
 const f=fixture(),pBefore=copy(f.w.players),portals=copy(f.r.portals),rng=f.w.rng,sequence=f.w.sequence,tiles=copy(f.r.tiles),old=copy(f.r.minecarts[0]);
 const spawn=tiles[11];spawn.scene.kind='rail';delete spawn.scene.decoration;delete spawn.scene.cartSpawn;
 assert.equal(migrateWorld(f.w,NOW),true);assert.equal(f.w.schemaVersion,WORLD_SCHEMA_VERSION);assert.equal(f.r.transportVersion,3);assert.equal(f.r.minecarts,undefined);assert.equal(f.r.carts.length,1);
 const cart=f.r.carts[0];assert.equal(cart.id,old.id);assert.deepEqual([cart.x,cart.y,cart.fromX,cart.fromY],[old.x,old.y,old.fromX,old.fromY]);assert.deepEqual(cart.cargo,old.cargo);assert.equal(cart.ownerId,old.cargoOwnerId);assert.equal(cart.ownerName,old.cargoOwnerName);assert.equal(cart.moving,true);assert.equal(cart.direction,'N');
 assert.equal(cart.lastMovedAt,old.moveStartedAt);assert.equal(cart.lastStepAt,old.nextMoveAt-1000);assert.deepEqual(cart.legacyRoute.path,old.path);assert.equal(cart.legacyRoute.direction,-1);assert.equal(cart.legacyRoute.loop,true);
 assert.deepEqual(f.w.players,pBefore);assert.deepEqual(f.r.portals,portals);assert.deepEqual(f.r.tiles,tiles);assert.equal(f.w.rng,rng);assert.equal(f.w.sequence,sequence);
 const after=copy(f.w);assert.equal(migrateWorld(f.w,NOW+1),false);assert.deepEqual(f.w,after);
});

test('migrated loaded carts continue exactly once on their saved clock and accept legacy operation and numeric direction actions',()=>{
 const f=fixture();migrateWorld(f.w,NOW);const cart=f.r.carts[0],cargo=copy(cart.cargo);
 tick(f.w,NOW+499);assert.deepEqual([cart.x,cart.y],[3,2]);tick(f.w,NOW+500);assert.deepEqual([cart.x,cart.y],[3,1]);assert.deepEqual(cart.cargo,cargo);
 const once=copy(cart);tick(f.w,NOW+500);assert.deepEqual(cart,once);
 act(f.w,f.p.id,{type:'cart',cartId:cart.id,operation:'stop'},NOW+550);assert.equal(cart.moving,false);
 assert.throws(()=>act(f.w,'bob',{type:'cart',cartId:cart.id,operation:'unload',item:'stone',quantity:17},NOW+551),/其他矿工/);
 act(f.w,f.p.id,{type:'cart',cartId:cart.id,operation:'start',direction:1},NOW+600);tick(f.w,NOW+1600);assert.deepEqual([cart.x,cart.y],[3,2]);assert.equal(cart.legacyRoute.direction,1);
 act(f.w,f.p.id,{type:'cart',cartId:cart.id,operation:'stop'},NOW+1650);const before=f.p.inventory.stone||0;
 act(f.w,f.p.id,{type:'cart',cartId:cart.id,operation:'unload',item:'stone',quantity:17},NOW+1700);assert.equal(f.p.inventory.stone,before+17);assert.equal(cart.cargo.stone,undefined);assert.equal(cart.cargo.bookshelf,2);
 assert.throws(()=>act(f.w,f.p.id,{type:'cart',cartId:cart.id,operation:'unload',item:'stone',quantity:17},NOW+1701),/没有足够/);
});

test('an authoritative old empty minecarts array cannot resurrect its stale decorative spawn',()=>{
 const f=fixture();f.r.minecarts=[];migrateWorld(f.w,NOW);assert.deepEqual(f.r.carts,[]);assert.equal(f.r.tiles[11].scene.kind,'rail');assert.equal(f.r.tiles[11].scene.cartSpawn,undefined);
 for(const at of [NOW,NOW+1000,NOW+2000]){tick(f.w,at);assert.deepEqual(f.r.carts,[]);}
 assert.equal(view(f.w,f.p.id,NOW+2000).region.minecarts.length,0);
});

test('the other schema-seven carts format upgrades without resetting its current movement or physical cargo',()=>{
 const f=fixture();delete f.r.minecarts;for(const t of f.r.tiles)t.scene=null;f.r.carts=[];f.p.inventory.rail=2;f.p.inventory.minecart=1;f.p.inventory.coal=5;f.w.schemaVersion=WORLD_SCHEMA_VERSION;
 for(const x of [1,2])act(f.w,f.p.id,{type:'place',item:'rail',x,y:1},NOW+1);
 act(f.w,f.p.id,{type:'cart',mode:'place',x:1,y:1},NOW+2);const cart=f.r.carts[0];act(f.w,f.p.id,{type:'cart',mode:'load',cartId:cart.id,item:'coal',quantity:5},NOW+3);act(f.w,f.p.id,{type:'cart',mode:'start',cartId:cart.id},NOW+4);
 f.w.schemaVersion=7;f.r.transportVersion=1;const before=copy(cart),tiles=copy(f.r.tiles),inventory=copy(f.p.inventory),balance=f.p.balance;
 migrateWorld(f.w,NOW+5);assert.deepEqual(cart,before);assert.deepEqual(f.r.tiles,tiles);assert.deepEqual(f.p.inventory,inventory);assert.equal(f.p.balance,balance);assert.equal(f.r.carts.length,1);assert.equal(cart.legacyRoute,undefined);
 tick(f.w,NOW+4+CART_STEP_MS);assert.deepEqual([cart.x,cart.y],[2,1]);assert.equal(cart.cargo.coal,5);assert.equal(cart.moving,false);
});

test('legacy public aliases expose the same physical cargo and recovered placements without revealing saved route internals',()=>{
 const f=fixture();migrateWorld(f.w,NOW);const state=view(f.w,f.p.id,NOW),current=state.region.carts[0],old=state.region.minecarts[0];
 assert.equal(current.id,old.id);assert.deepEqual(current.cargo,old.cargo);assert.equal(current.load,old.cargoCount);assert.equal(current.stepMs,1000);assert.equal(old.cargoOwnerId,f.p.id);assert.equal(old.cargoOwnerName,f.p.name);assert.equal(old.direction,-1);assert.equal(old.nextMoveAt,NOW+500);assert.equal(old.trackLength,PATH.length);assert.equal(old.path,undefined);assert.equal(old.legacyRoute,undefined);
 assert.equal(state.region.tiles[23].cart.id,current.id);assert.equal(state.region.tiles[23].minecart.id,current.id);assert.equal(view(f.w,'bob',NOW).region.minecarts[0].canManage,false);
 for(const item of ['bookshelf','mossy_stone_bricks']){
  assert.ok(PLACEABLE_ITEMS.includes(item));assert.ok(CART_CARGO_ITEMS.includes(item));assert.ok(state.placeableItems.includes(item));assert.ok(state.cartMaterials.includes(item));
  f.p.inventory[item]=1;act(f.w,f.p.id,{type:'place',item,x:0,y:0},NOW+1);
  const visible=view(f.w,f.p.id,NOW+1).region.tiles[0].deployment;assert.equal(visible.canRetrieve,true);assert.equal(visible.recoverableBySelf,true);assert.equal(view(f.w,'bob',NOW+1).region.tiles[0].deployment.recoverableBySelf,false);
  act(f.w,f.p.id,{type:'retrieve',x:0,y:0},NOW+2);assert.equal(f.p.inventory[item],1);
 }
});
