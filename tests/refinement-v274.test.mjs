import test from 'node:test';
import assert from 'node:assert/strict';
import {createWorld,join,act,tick,view,generateRegion} from '../game/engine.mjs';
import {expansionDestination,pearlChance} from '../game/pearl-expansion.mjs';
import {createRailState,applyRailAction,advanceRail,sampleCart,isPowered,POLICY} from '../game/rail-network.mjs';
import {STRUCTURES} from '../game/config.mjs';

const NOW=1_800_000_000_000;
function fixture(){
 const w=createWorld({now:NOW,seed:274}),p=join(w,{id:'a',name:'Alice'},NOW),q=join(w,{id:'b',name:'Bob'},NOW),r=w.regions[p.regionId];
 r.lavaFields=[];return {w,p,q,r};
}

test('a reserved treasure tile is safe for every miner even with conflicting legacy contents',()=>{
 for(const kind of ['tnt','creeper','lava','web']){
  const {w,p,q,r}=fixture(),t=r.tiles[0];
  Object.assign(t,{treasure:true,outcome:{kind,amount:1000},secondaryTnt:{kind:'tnt'},trap:{ownerId:q.id,tier:1},lava:{warning:true}});
  q.mapTarget={regionId:r.id,x:0,y:0};
  act(w,p.id,{type:'mine',x:0,y:0},NOW+500);
  assert.equal(p.totalLost,0);assert.equal(p.webUntil,0);assert.equal(w.explosions.length,0);
  assert.equal(t.lava,null);assert.equal(q.mapTarget,null);
 }
});

test('private scouting agrees with deterministic creepers and never reports TNT on a chest',()=>{
 const {w,p,r}=fixture();p.inventory.scope=3;
 r.tiles[0].outcome={kind:'creeper'};r.tiles[0].secondaryTnt=null;
 act(w,p.id,{type:'scope',x:0,y:0},NOW+1);
 assert.equal(view(w,p.id,NOW+1).self.scans[`${r.id}:0:0`].kind,'creeper');
 Object.assign(r.tiles[1],{outcome:{kind:'chest',loot:{iron:1}},secondaryTnt:{kind:'tnt'},trap:{tier:1,ownerId:'b'}});
 act(w,p.id,{type:'scope',x:1,y:0},NOW+2);
 const scan=view(w,p.id,NOW+2).self.scans[`${r.id}:1:0`];
 assert.equal(scan.kind,'chest');assert.equal(scan.secondaryTnt,false);assert.equal(scan.trap,undefined);
 assert.ok(!scan.description.includes('TNT'));
});

test('webbed players can arrange inventory and craft but cannot mine or travel',()=>{
 const {w,p}=fixture();p.webUntil=NOW+10000;
 act(w,p.id,{type:'configure_hotbar',slots:Array(9).fill(null)},NOW+1);
 act(w,p.id,{type:'craft',item:'wood_pickaxe'},NOW+2);
 assert.throws(()=>act(w,p.id,{type:'mine',x:0,y:0},NOW+500),/束缚/);
 assert.throws(()=>act(w,p.id,{type:'travel',regionId:p.regionId},NOW+501),/束缚/);
});

test('a vertical frontier expands sideways before a second descent and stays on adjacent layers',()=>{
 const top={gx:0,gy:0,dimension:'overworld'},lower={...top,gy:1};
 assert.deepEqual(expansionDestination([top],top,()=>.99),{gx:0,gy:1,dir:'down'});
 for(const roll of [0,.69,.7,.99]){
  const destination=expansionDestination([top,lower],lower,()=>roll);
  assert.equal(destination.gy,1);assert.equal(Math.abs(destination.gx),1);
 }
 const occupied=[top,lower,{...lower,gx:-1},{...lower,gx:1}];
 assert.deepEqual(expansionDestination(occupied,lower,()=>.99),{gx:0,gy:2,dir:'down'});
 occupied.push({...lower,gy:2});
 const destination=expansionDestination(occupied,lower,()=>.99);
 assert.equal(destination.gy,1);assert.equal(destination.gx,2);
});

test('initial expansion follows the 70/30 split and dimension penalties clamp the lowest rates',()=>{
 const root={gx:0,gy:0,dimension:'overworld'},counts={down:0,left:0,right:0};
 for(let i=0;i<1000;i++)counts[expansionDestination([root],root,()=>i/1000).dir]++;
 assert.equal(counts.down,300);assert.equal(counts.left+counts.right,700);
 assert.equal(pearlChance({endUnlocked:true},{depth:2},0),.8);
 assert.equal(pearlChance({netherUnlocked:true},{depth:3},2),0);
 assert.ok(Math.abs(pearlChance({netherUnlocked:true},{dimension:'nether',depth:2,gy:0},1)-.7)<1e-9);
 assert.ok(Math.abs(pearlChance({netherUnlocked:true},{dimension:'nether',depth:2,gy:1},1)-.06)<1e-9);
 assert.equal(pearlChance({netherUnlocked:true},{dimension:'nether',depth:2,gy:2},1),0);
});

test('generated functional drops favour shields and scopes over treasure maps',()=>{
 const counts={shield:0,scope:0,map:0};
 for(let seed=1;seed<=100;seed++){
  const w=createWorld({now:NOW,seed});
  for(const tile of w.regions[w.startRegionId].tiles)for(const item of tile.bonusItems||[])if(item.kind in counts)counts[item.kind]++;
 }
 assert.ok(counts.shield>counts.map*2,JSON.stringify(counts));
 assert.ok(counts.scope>counts.map*2,JSON.stringify(counts));
});

test('helmet, leggings and boots protect only their corresponding real hazards',()=>{
 const {w,p,q,r}=fixture();
 p.armor=['helmet','leggings','boots'].map(slot=>({id:slot,type:`iron_${slot}`,durability:8,equipped:true}));
 Object.assign(r.tiles[0],{outcome:{kind:'water'},secondaryTnt:null,trap:{ownerId:q.id,tier:1}});
 act(w,p.id,{type:'mine',x:0,y:0},NOW+500);
 assert.equal(p.totalLost,Math.round(237*.65));assert.equal(p.armor[0].durability,7);
 p.levelUnlocked=true;r.nextSpawnAt=NOW+100000;
 r.monsters=[{id:'mob',type:'zombie',name:'僵尸',hp:58,maxHp:58,nextAttackAt:NOW+1000}];
 const lost=p.totalLost;tick(w,NOW+1000);
 assert.equal(p.totalLost-lost,Math.round(213*.65));assert.equal(p.armor[1].durability,7);
 p.burn={steps:2,damage:200,stacks:1};
 Object.assign(r.tiles[1],{outcome:{kind:'iron',quantity:1},secondaryTnt:null,trap:null});
 act(w,p.id,{type:'mine',x:1,y:0},NOW+1500);
 assert.equal(p.armor[2].durability,7);assert.equal(p.armor[0].durability,7);assert.equal(p.armor[1].durability,7);
});

function railway(){
 const s=createRailState(),p={id:'a',name:'Alice',inventory:{rail:10,powered_rail:1,redstone_block:3}};
 for(const [x,y,shape,item]of [[2,2,'EW','rail'],[3,4,'NS','powered_rail'],[7,7,'EW','rail']])applyRailAction(s,p,{type:'place',x,y,shape,item},1000);
 advanceRail(s,s.nextDepartureAt,()=>.5);return {s,p};
}

test('permanent power keeps the same cart moving with no side block',()=>{
 const {s,p}=railway(),id=s.cart.id;
 assert.equal(s.cart.trajectory.stalled,false);
 const at=s.cart.trajectory.segments.find(q=>q.x===3&&q.y===4).startAt;
 advanceRail(s,at,()=>.5);const before=sampleCart(s.cart,at);
 assert.throws(()=>applyRailAction(s,p,{type:'place',x:2,y:4,item:'redstone_block'},at));
 assert.equal(s.cart.id,id);assert.deepEqual(before,sampleCart(s.cart,at));
 assert.ok(s.cart.trajectory.frames.some(f=>f.speed>POLICY.normalSpeed));
 advanceRail(s,s.cart.trajectory.endsAt,()=>.5);
 assert.equal(s.cart,null);assert.equal(s.events.filter(e=>e.type==='exit').length,1);
});

test('new mineshafts keep powered rails environmental and powered by default',()=>{
 const {w,p}=fixture(),r=generateRegion(w,{gx:1,gy:1,depth:1,forceStructure:STRUCTURES.find(s=>s.id==='mineshaft')},NOW);
 p.regionId=r.id;p.inventory.rail=3;
 for(const [x,y]of [[2,2],[3,4],[7,7]])act(w,p.id,{type:'place',item:'rail',x,y},NOW+1);
 tick(w,r.railNetwork.nextDepartureAt);
 assert.equal(r.railNetwork.cart.trajectory.stalled,false);
 assert.equal(Object.values(r.railNetwork.rails).filter(q=>q.kind==='powered_rail').length,2);
 assert.equal(Object.values(r.railNetwork.rails).filter(q=>q.kind==='powered_rail').every(q=>q.natural),true);
 assert.equal(isPowered(r.railNetwork,r.railNetwork.rails['3:5']),true);
});
