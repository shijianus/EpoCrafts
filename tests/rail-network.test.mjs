import test from 'node:test';import assert from 'node:assert/strict';
import {createRailState,defaultRailLayout,findRoute,applyRailAction,advanceRail,publicRail,makeTrajectory,sampleCart,isPowered,assertCellFree,key,OPP,POLICY,INITIAL_INVENTORY,rollCargo,RECIPES} from '../game/rail-network.mjs';
const miner=(id='a')=>({id,name:id,inventory:{...INITIAL_INVENTORY},health:20});
const opt=(cargo=.5)=>({random:()=>cargo});
function complete(s,p,t=1000,powered=false){const holes=[[2,2,'EW'],[3,4,'NS'],[s.size-3,s.size-3,'EW']];for(const [x,y,shape]of holes)applyRailAction(s,p,{type:'place',x,y,shape,item:powered&&x===3?'powered_rail':'rail'},t,opt());return s.route;}
function start(s,kind=.5,t=s.nextDepartureAt){advanceRail(s,t,()=>kind);return s.cart;}
function claimAt(s,p,x,y,roll=.5){const q=s.cart.trajectory.segments.find(v=>v.x===x&&v.y===y);return applyRailAction(s,p,{type:'claim',cartId:s.cart.id,x:999,y:999},(q.startAt+q.endAt)/2,opt(roll));}
test('auto placement joins a route built from either end and never changes locked ports',()=>{
 const path=[[0,2],[1,2],[1,3],[1,4],[2,4],[3,4],[4,4],[5,4],[6,4],[7,4],[8,4],[9,4],[9,5],[9,6],[9,7]];
 for(const tiles of [path,[...path].reverse()]){
  const s=createRailState(),p=miner();s.rails={};
  for(const [x,y]of tiles)applyRailAction(s,p,{type:'place',item:'rail',x,y,shape:'auto'},1000,opt());
  assert.ok(s.route,'Auto placement must produce a reciprocal edge-to-edge route');
  assert.deepEqual(s.route.map(q=>[q.x,q.y]),path);
  const connected=s.route.map(q=>({...s.rails[key(q.x,q.y)]}));
  applyRailAction(s,p,{type:'place',item:'rail',x:2,y:3,shape:'auto'},1001,opt());
  assert.deepEqual(s.route.map(q=>s.rails[key(q.x,q.y)]),connected);
 }
});
for(const size of [9,10,11])test(`${size}x${size}: gapped default, edge-to-edge route and lock`,()=>{const s=createRailState(size),p=miner();assert.equal(findRoute(s),null);advanceRail(s,999,()=>.9);assert.equal(s.cart,null);assert.equal(s.dispatchCount,0);const route=complete(s,p);assert.ok(route);assert.equal(route[0].incoming,'W');assert.equal(route.at(-1).outgoing,'E');assert.ok(route.every(q=>s.rails[key(q.x,q.y)].locked));assert.throws(()=>applyRailAction(s,p,{type:'remove',x:2,y:2},1000),/不可拆除/);assert.throws(()=>applyRailAction(s,p,{type:'rotate',x:2,y:2,shape:'NS'},1000),/不可轉動/);assert.equal(s.cart,null);advanceRail(s,s.nextDepartureAt-1,()=>.5);assert.equal(s.cart,null);start(s);assert.equal(s.dispatchCount,1);});
test('Wrong orientation never creates a route; touching rails do not form cross junctions',()=>{
 const s=createRailState(),p=miner();
 for(const [x,y,shape] of [[2,2,'NS'],[3,4,'NS'],[7,7,'EW']])applyRailAction(s,p,{type:'place',x,y,item:'rail',shape},1000);
 assert.equal(s.route,null);
 applyRailAction(s,p,{type:'rotate',x:2,y:2,shape:'EW'},1000);
 const {path}=defaultRailLayout(s.size);
 applyRailAction(s,p,{type:'place',x:2,y:3,item:'rail',shape:'NS'},1001);
 assert.deepEqual(findRoute(s).map(({x,y})=>({x,y})),path);
 assert.equal(s.rails['2:3'].locked,false);
});
test('Powered rails only straight; internal redstone accelerates',()=>{const s=createRailState(),p=miner();assert.throws(()=>applyRailAction(s,p,{type:'place',x:3,y:4,item:'powered_rail',shape:'EN'},1000),/不相容/);complete(s,p,1000,true);const r=s.rails['3:4'];assert.equal(isPowered(s,r),true);const fast=makeTrajectory(s,s.route,2000);assert.equal(fast.stalled,false);assert.ok(fast.frames.at(-1).x>s.size);assert.ok(Math.max(...fast.frames.map(f=>f.speed))>POLICY.normalSpeed);assert.ok(Math.max(...fast.frames.map(f=>f.speed))<=POLICY.poweredSpeed+.001);});
test('Cart follows every bend continuously including approaches outside the board',()=>{
 const s=createRailState();complete(s,miner());
 const cart=start(s),{frames,segments}=cart.trajectory;
 assert.equal(frames[0].x,-1.2);
 assert.ok(frames.at(-1).x>s.size);
 const turnBetween=(from,to)=>Math.abs(Math.atan2(Math.sin(to-from),Math.cos(to-from)));
 for(let i=1;i<frames.length;i++){
  const a=frames[i-1],b=frames[i];
  assert.ok(b.t>a.t);
  assert.ok(Math.hypot(b.x-a.x,b.y-a.y)<.065);
  assert.ok(turnBetween(a.angle,b.angle)<.15);
 }
 const turns=s.route.flatMap((p,i)=>OPP[p.incoming]!==p.outgoing?[segments[i]]:[]);
 assert.equal(turns.length,6);
 for(const q of turns){
  const a=sampleCart(cart,q.startAt),b=sampleCart(cart,q.endAt);
  assert.ok(Math.abs(turnBetween(a.angle,b.angle)-Math.PI/2)<.15);
 }
});
for(const item of ['rail','powered_rail','detector','torch','stone'])test(`placement of ${item} on rail rejected, no inventory loss`,()=>{const s=createRailState(),p=miner(),before=p.inventory[item];assert.throws(()=>applyRailAction(s,p,{type:'place',x:0,y:2,item,shape:'EW'},1000),/鐵軌格不可/);assert.equal(p.inventory[item],before);});
test('host placement guard and anchored holes',()=>{const s=createRailState(),p=miner();assert.throws(()=>assertCellFree(s,4,4,()=>false),/佔用/);assert.throws(()=>applyRailAction(s,p,{type:'place',x:4,y:4,item:'rail',shape:'EW'},1000,{canPlace:()=>false}),/佔用/);delete s.rails['0:2'];assert.throws(()=>applyRailAction(s,p,{type:'place',x:0,y:2,item:'torch'},1000),/只可/);assert.throws(()=>applyRailAction(s,p,{type:'place',x:0,y:2,item:'rail',shape:'NS'},1000),/不相容/);});
test('One-shot 5x5 overlapping detectors flag the same TNT cart, no retroactive detection, results public',()=>{const s=createRailState(),p=miner(),q=miner('b');applyRailAction(s,p,{type:'place',x:1,y:4,item:'detector'},1000);applyRailAction(s,q,{type:'place',x:2,y:3,item:'detector'},1000);complete(s,p);const c=start(s,.99);assert.ok(!JSON.stringify(publicRail(s).cart).includes('"cargo"'));advanceRail(s,c.trajectory.segments[3].endAt,()=>.99);assert.equal(s.devices['1:4'].cartId,c.id);assert.equal(s.devices['2:3'].cartId,c.id);assert.equal(s.devices['1:4'].lit,true);assert.equal(s.devices['2:3'].lit,true);assert.ok(Object.values(publicRail(s).devices).every(d=>d.spent));assert.throws(()=>applyRailAction(s,p,{type:'remove',x:1,y:4},s.lastTime),/不可回收/);const checks=s.events.filter(e=>e.type==='scan').length;advanceRail(s,c.trajectory.endsAt+POLICY.headway+30000,()=>.5);assert.equal(s.events.filter(e=>e.type==='scan').length,checks);assert.equal(s.devices['1:4'].cartId,c.id);});
test('Detector placed after a cart passed does not report retroactively',()=>{const s=createRailState(),p=miner();complete(s,p);const c=start(s,.99);const at=c.trajectory.segments.at(-2).startAt;advanceRail(s,at,()=>.99);applyRailAction(s,p,{type:'place',x:0,y:1,item:'detector'},at,opt(.99));assert.equal(s.devices['0:1'].spent,false);advanceRail(s,c.trajectory.endsAt,()=>.99);assert.equal(s.devices['0:1'].spent,false);});
test('Safe cargo consumes sensor without lighting, 5x5 excludes out-of-range',()=>{const s=createRailState(),p=miner();applyRailAction(s,p,{type:'place',x:0,y:0,item:'detector'},1000);applyRailAction(s,p,{type:'place',x:9,y:0,item:'detector'},1000);complete(s,p);const c=start(s,.12);advanceRail(s,c.trajectory.endsAt,()=>.5);assert.equal(s.devices['0:0'].spent,true);assert.equal(s.devices['0:0'].lit,false);assert.equal(s.devices['9:0'].spent,false);});
test('TNT blast at current server position, 3x3 ordinary rails destroyed, powered rail and devices survive',()=>{const s=createRailState(),p=miner();complete(s,p,1000,true);applyRailAction(s,p,{type:'place',x:4,y:4,item:'detector'},1000);const c=start(s,.99);claimAt(s,p,3,4,.99);assert.equal(p.health,14);assert.equal(s.cart,null);assert.equal(s.rails['3:3'],undefined);assert.equal(s.rails['3:5'],undefined);assert.equal(s.rails['3:4'].kind,'powered_rail');assert.equal(s.blocks['2:4'],undefined);assert.ok(s.devices['4:4']);assert.equal(s.route,null);assert.equal(s.nextDepartureAt,null);assert.equal(s.events.find(e=>e.type==='blast').x,3);assert.equal(s.events.find(e=>e.type==='blast').y,4);assert.throws(()=>applyRailAction(s,p,{type:'claim',cartId:c.id},s.lastTime),/已離開/);applyRailAction(s,p,{type:'place',x:3,y:3,item:'rail',shape:'NS'},s.lastTime);applyRailAction(s,p,{type:'place',x:3,y:5,item:'rail',shape:'NS'},s.lastTime);assert.ok(s.route);assert.ok(s.rails['3:3'].locked);assert.equal(s.dispatchCount,1);});
test('Claim is once per cart; two players cannot both receive a chest',()=>{const s=createRailState(),p=miner(),q=miner('b');complete(s,p);const c=start(s,.12);const before=p.inventory.coal||0;claimAt(s,p,2,2);assert.equal(p.inventory.coal,before+c.haul.items.coal);assert.equal(s.cart.claimed,true);assert.equal(s.cart.appearance,'empty');assert.throws(()=>applyRailAction(s,q,{type:'claim',cartId:c.id},s.lastTime),/已被領取/);assert.equal(q.inventory.rail,INITIAL_INVENTORY.rail);});
test('Cart outside board cannot be clicked even with spoofed coordinates; empty no grant',()=>{const s=createRailState(),p=miner();complete(s,p);const c=start(s,.05);assert.throws(()=>applyRailAction(s,p,{type:'claim',cartId:c.id,x:3,y:2},s.lastTime),/尚未入場/);const inv=structuredClone(p.inventory);claimAt(s,p,2,2,.1);assert.deepEqual(p.inventory,inv);});
test('A reopened line dispatches one live train per headway beyond six trips',()=>{
 const s=createRailState();complete(s,miner());
 for(let n=1;n<=8;n++){advanceRail(s,s.nextDepartureAt+100000,()=>.5);assert.equal(s.dispatchCount,n);advanceRail(s,s.lastTime,()=>.5);assert.equal(s.dispatchCount,n);advanceRail(s,s.cart.trajectory.endsAt,()=>.5);assert.equal(s.cart,null);}
});
test('Craft material conservation; invalid actions do not spend materials',()=>{const s=createRailState(),p=miner();for(const [item,r]of Object.entries(RECIPES)){const before=structuredClone(p.inventory);applyRailAction(s,p,{type:'craft',item},1000);assert.equal(p.inventory[item],(before[item]||0)+r.qty);for(const [k,n]of Object.entries(r.cost))assert.equal(p.inventory[k],before[k]-n);}const before=structuredClone(p.inventory);assert.throws(()=>applyRailAction(s,p,{type:'craft',item:'constructor'},1000),/配方/);assert.deepEqual(p.inventory,before);});
test('Cargo policy probabilities fixed, no direct balance grant',()=>{const freq={empty:0,reward:0,tnt:0};for(let i=0;i<10000;i++)freq[rollCargo(()=>i/10000)]++;assert.deepEqual(freq,{empty:1000,reward:500,tnt:8500});});


test('shared mine actions consume real inventory, protect the floor and pay one claimant',async()=>{
 const {createWorld,join,act,tick,view,generateRegion}=await import('../game/engine.mjs');
 const {STRUCTURES}=await import('../game/config.mjs');
 const now=1000000,w=createWorld({now}),p=join(w,{id:'alpha',name:'Alpha'},now),q=join(w,{id:'beta',name:'Beta'},now);
 const r=generateRegion(w,{gx:1,gy:1,depth:1,forceStructure:STRUCTURES.find(s=>s.id==='mineshaft')},now);
 p.regionId=q.regionId=r.id;p.balance=100000;
 assert.equal(r.railNetwork.route,null);assert.equal(r.carts.length,0);
 act(w,p.id,{type:'buy',item:'rail',quantity:3},now);
 assert.throws(()=>act(w,p.id,{type:'buy',item:'powered_rail'},now),/系统不出售/);
 assert.throws(()=>act(w,p.id,{type:'buy',item:'redstone_block'},now),/系统不出售/);
 act(w,p.id,{type:'buy',item:'detector'},now);
 for(const [x,y] of [[2,2],[3,4],[7,7]])act(w,p.id,{type:'place',x,y,item:'rail'},now);
 assert.throws(()=>act(w,p.id,{type:'retrieve',x:2,y:2},now));
 assert.throws(()=>act(w,q.id,{type:'use_item',item:'torch',x:2,y:2},now));
 const open=r.tiles.find(t=>t.x===2&&t.y===4);open.dug=true;
 act(w,p.id,{type:'place',x:2,y:4,item:'detector'},now);
 const power=r.tiles.find(t=>t.x===4&&t.y===5);power.dug=true;
 assert.throws(()=>act(w,p.id,{type:'place',x:4,y:5,item:'redstone_block'},now),/内置/);
 tick(w,r.railNetwork.nextDepartureAt);
 const c=r.railNetwork.cart;assert.ok(c.trajectory.segments.some(segment=>segment.powered));
 const crossing=c.trajectory.segments[2].startAt+100;
 tick(w,crossing);
 const publicState=view(w,q.id,crossing).region.railNetwork;
 assert.ok(publicState.devices['2:4'].spent);assert.equal(publicState.devices['2:4'].lit,c.cargo==='tnt');
 assert.equal(Object.hasOwn(publicState.cart,'cargo'),false);
 const claim={type:'rail_claim',regionId:r.id,cartId:c.id};act(w,p.id,claim,crossing);assert.throws(()=>act(w,q.id,claim,crossing));
});

test('production ignition burns fixed and ordinary rails, preserves power and restarts dispatch',async()=>{
 const {createWorld,join,act,tick,view,generateRegion}=await import('../game/engine.mjs');
 const {STRUCTURES}=await import('../game/config.mjs');
 const now=1000000,w=createWorld({now}),p=join(w,{id:'alpha',name:'Alpha'},now);
 const r=generateRegion(w,{gx:1,gy:1,depth:1,forceStructure:STRUCTURES.find(s=>s.id==='mineshaft')},now);
 p.regionId=r.id;Object.assign(p.inventory,{rail:10,redstone_block:2,coal:9});
 for(const [x,y] of [[2,2],[3,4],[7,7],[0,0],[4,5],[6,6]])r.tiles[y*r.size+x].dug=true;
 for(const [x,y] of [[2,2],[3,4],[7,7],[0,0]])act(w,p.id,{type:'place',item:'rail',x,y},now);

 const departure=r.railNetwork.nextDepartureAt;tick(w,departure);
 const first=r.railNetwork.cart.id,powered=key(3,5);
 const ignite=(x,y,at=departure)=>act(w,p.id,{type:'ignite',x,y},at);
 assert.throws(()=>ignite(3,5),/没有打火石/);
 assert.equal(r.railNetwork.cart.id,first);
 p.inventory.flint=3;
 ignite(0,0);assert.equal(r.railNetwork.cart.id,first);assert.equal(r.railNetwork.rails['0:0'],undefined);
 ignite(3,5);assert.equal(r.railNetwork.cart,null);assert.equal(r.railNetwork.nextDepartureAt,null);
 assert.equal(view(w,p.id,departure).region.railNetwork.burnedPoweredRails[powered].kind,'powered_rail');
 assert.throws(()=>ignite(3,5));assert.equal(p.inventory.flint,1);
 act(w,p.id,{type:'place',item:'rail',x:3,y:5},departure);
 assert.equal(r.railNetwork.burnedPoweredRails[powered],undefined);
 assert.ok(isPowered(r.railNetwork,r.railNetwork.rails[powered]));
 const restarted=r.railNetwork.nextDepartureAt;tick(w,restarted);
 assert.notEqual(r.railNetwork.cart.id,first);
 const next=r.railNetwork.cart;tick(w,next.trajectory.endsAt+1);
 assert.ok(r.railNetwork.events.some(e=>e.type==='exit'&&e.cartId===next.id));
 ignite(2,2,next.trajectory.endsAt+1);assert.equal(r.railNetwork.rails['2:2'],undefined);assert.equal(r.railNetwork.route,null);
 assert.equal(p.inventory.flint||0,0);
});

test('legacy freight keeps its cargo when the track under it burns',async()=>{
 const {createWorld,join,act}=await import('../game/engine.mjs');
 const now=1000000,w=createWorld({now}),p=join(w,{id:'alpha',name:'Alpha'},now);
 const r=w.regions[p.regionId],tile=r.tiles[0];
 Object.assign(tile,{dug:true,bedrock:false,portal:null,lava:null,scene:null,revealed:null,deployment:{kind:'rail',ownerId:p.id}});
 Object.assign(p.inventory,{flint:1,minecart:1,coal:4});
 act(w,p.id,{type:'cart',mode:'place',x:0,y:0},now);
 const cart=r.carts[0];
 act(w,p.id,{type:'cart',mode:'load',cartId:cart.id,item:'coal',quantity:3},now);
 const freight=structuredClone(cart.cargo);
 act(w,p.id,{type:'ignite',x:0,y:0},now);
 assert.equal(tile.deployment,null);
 assert.deepEqual(cart.cargo,freight);
 assert.equal(cart.moving,false);
 assert.equal(cart.status,'blocked');
});
