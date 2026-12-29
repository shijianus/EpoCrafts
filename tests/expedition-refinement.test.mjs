import test from 'node:test';
import assert from 'node:assert/strict';
import {createWorld,join,act,tick,view,generateRegion} from '../game/engine.mjs';
import {pearlChance,pearlSchedule,expansionDestination} from '../game/pearl-expansion.mjs';
import {CATALOG,MINING_MS,WEB_MS} from '../game/config.mjs';
import {ARMOR,useArmor} from '../game/armor.mjs';

const NOW=1_800_000_000_000;
function fixture(){
 const world=createWorld({now:NOW}),player=join(world,{id:'a',name:'Alice'},NOW);
 const other=join(world,{id:'b',name:'Bob'},NOW),region=world.regions[player.regionId];
 region.lavaFields=[];
 return {world,player,other,region};
}

test('a chest pays its owner with no TNT, creeper, trap or simultaneous burn',()=>{
 const {world,player,other,region}=fixture(),tile=region.tiles[0];
 Object.assign(tile,{outcome:{kind:'chest',amount:300,loot:{iron:4}},secondaryTnt:{kind:'tnt'},trap:{tier:1,ownerId:other.id}});
 player.burn={steps:2,damage:999,stacks:1};
 act(world,player.id,{type:'mine',x:0,y:0},NOW+500);
 assert.equal(world.explosions.length,0);
 assert.equal(player.totalLost,0);
 const own=view(world,player.id,NOW+501),shared=view(world,other.id,NOW+501);
 assert.equal(own.self.chestReceipt.items.iron,4);
 assert.equal(shared.self.chestReceipt,null);
 assert.equal(shared.region.tiles[0].revealed.kind,'chest');
 assert.equal(shared.region.tiles[0].revealed.loot,undefined);
});

test('web locks the mine, leaves the workbench open',()=>{
 const {world,player,other}=fixture();
 player.webUntil=NOW+WEB_MS;
 act(world,player.id,{type:'craft',item:'wood_pickaxe'},NOW+500);
 assert.throws(()=>act(world,player.id,{type:'settle',confirm:true},NOW+500),/束缚/);
 assert.ok(view(world,player.id,NOW+501).leaderboard.some(entry=>entry.id===other.id));
 assert.throws(()=>act(world,player.id,{type:'mine',x:0,y:0},NOW+600),/束缚/);
});

test('a new round settles directly after the last pick breaks even with spare materials',()=>{
 const {world,player,region}=fixture();
 player.tools=[{id:'last',type:'wood_pickaxe',durability:1,maxDurability:2,enchants:{}}];
 player.equippedToolId='last';
 player.inventory.stick=30;
 Object.assign(region.tiles[0],{outcome:{kind:'water'},secondaryTnt:null,trap:null});
 assert.equal(view(world,player.id,NOW).warning.lastPick,true);
 act(world,player.id,{type:'mine',x:0,y:0},NOW+500);
 assert.equal(player.status,'settled');
 assert.equal(player.settlement.reason,'镐子耗尽');
});

test('iron armor unlocks in middle strata, wears only for its hazard and repairs from the matching material',()=>{
 const {world,player,region}=fixture();
 player.inventory.iron=30;
 assert.throws(()=>act(world,player.id,{type:'craft',item:'iron_chestplate'},NOW),/尚未解锁/);
 const middle=generateRegion(world,{gx:0,gy:1,depth:1,forceStructure:false},NOW);
 player.regionId=middle.id;
 act(world,player.id,{type:'craft',item:'iron_chestplate'},NOW);
 act(world,player.id,{type:'craft',item:'iron_boots'},NOW);
 const [chest,boots]=player.armor;
 player.regionId=region.id;
 Object.assign(region.tiles[0],{outcome:{kind:'web'},secondaryTnt:null,trap:null});
 const hitAt=NOW+500;
 act(world,player.id,{type:'mine',x:0,y:0},hitAt);
 assert.equal(player.webUntil-hitAt,4875);
 assert.equal(chest.durability,7);
 assert.equal(boots.durability,8);
 const iron=player.inventory.iron;
 act(world,player.id,{type:'armor_repair',armorId:chest.id},player.webUntil);
 assert.equal(player.inventory.iron,iron-1);
 assert.equal(chest.durability,8);
});

test('torch counts buried creepers, TNT and player traps as three exclusive tiles',()=>{
 const {world,player,other,region}=fixture();
 for(const t of region.tiles)Object.assign(t,{outcome:{kind:'water'},secondaryTnt:null,trap:null});
 region.tiles[11].dug=true;
 region.tiles[0].outcome={kind:'creeper'};
 region.tiles[1].outcome={kind:'tnt'};
 region.tiles[2].trap={tier:1,ownerId:other.id};
 act(world,player.id,{type:'torch',x:1,y:1},NOW);
 assert.equal(view(world,player.id,NOW).region.tiles[11].torch.color,'orange');
 assert.throws(()=>act(world,player.id,{type:'trap',x:0,y:0,tier:1},NOW),/不能布置/);
});

test('pearl attempts respect regional limits and expansion never skips a depth',()=>{
 assert.equal(pearlSchedule({total:100,firstPearlAt:8}).cap,2);
 assert.equal(pearlSchedule({total:100,structure:{id:'mineshaft'},firstPearlAt:17}).cap,3);
 assert.equal(pearlChance({}, {depth:20},1),.1);
 assert.equal(pearlChance({}, {depth:0},1),.8);
 assert.ok(Math.abs(pearlChance({}, {depth:1},1)-.16)<1e-9);
 assert.equal(pearlChance({netherUnlocked:true},{depth:0},0),.9);
 assert.equal(pearlChance({endUnlocked:true},{depth:20},1),0);
 const origin={gx:0,gy:0,dimension:'overworld'};
 const peers=[origin,{...origin,gx:-1},{...origin,gx:1}];
 assert.deepEqual(expansionDestination(peers,origin,()=>0),{gx:0,gy:1,dir:'down'});
 peers.push({...origin,gy:1});
 assert.deepEqual(expansionDestination(peers,origin,()=>0),{gx:-2,gy:0,dir:'left'});
 const {world,player,region}=fixture();
 region.firstPearlAt=8;region.pearlAttempts=7;
 Object.assign(region.tiles[0],{outcome:{kind:'iron',quantity:1},secondaryTnt:null,trap:null});
 act(world,player.id,{type:'mine',x:0,y:0},NOW+500);
 assert.equal(region.pearlCount,1);
 assert.equal(Object.keys(world.regions).length,2);
});

test('bankruptcy cues start below seven and the last swing never asks for confirmation',()=>{
 const {world,player,region}=fixture();
 player.balance=2000;
 assert.equal(view(world,player.id,NOW).warning.bankruptRisk,false);
 player.balance=700;
 assert.equal(view(world,player.id,NOW).warning.bankruptRisk,false);
 player.balance=699;
 assert.equal(view(world,player.id,NOW).warning.bankruptRisk,true);
 Object.assign(region.tiles[0],{outcome:{kind:'water'},secondaryTnt:null,trap:null});
 act(world,player.id,{type:'mine',x:0,y:0},NOW+500);
 assert.equal(player.mined,1);
});

test('all four armor slots combine without spending unrelated durability and expire after use',()=>{
 for(const material of ['iron','gold','diamond']){
  const player={armor:['helmet','chestplate','leggings','boots'].map(slot=>({
   id:slot,type:material+'_'+slot,durability:1,equipped:true,
  }))};
  for(const piece of player.armor){
   const def=ARMOR[piece.type];
   const protectedAmount=useArmor(player,piece.id,1000,{immunity:['chestplate','boots'].includes(piece.id)});
   assert.equal(protectedAmount,material==='diamond'&&['chestplate','boots'].includes(piece.id)?0:Math.round(1000*(1-def.protection)));
   assert.equal(piece.durability,0);
   assert.equal(useArmor(player,piece.id,1000),1000);
   assert.ok(player.armor.filter(p=>p.durability>0).every(p=>p.id!==piece.id));
  }
 }
});

test('new region pearl rolls stay within the promised window and never produce a third ordinary pearl',()=>{
 for(let seed=1;seed<=35;seed++){
  const world=createWorld({now:NOW,seed}),player=join(world,{id:'a',name:'Alice'},NOW);
  const region=world.regions[player.regionId];
  region.lavaFields=[];
  const first=region.firstPearlAt;
  assert.ok(first>=8&&first<=17);
  player.tools=[{id:'qa-pick',type:'diamond_pickaxe',durability:150,maxDurability:150,enchants:{}}];
  player.equippedToolId='qa-pick';
  for(const [i,tile]of region.tiles.entries()){
   Object.assign(tile,{outcome:{kind:'water'},secondaryTnt:null,trap:null});
   act(world,player.id,{type:'mine',x:tile.x,y:tile.y},NOW+(i+1)*MINING_MS);
   if(i+1===first)assert.equal(region.pearlCount,1);
   assert.ok(region.pearlCount<=2);
  }
 }
});

test('market keeps own listings separate, redacts sellers and pays escrow at advertised prices',()=>{
 const {world,player,other}=fixture();
 for(const offer of CATALOG.filter(entry=>entry.system))assert.equal(offer.price,offer.maxPrice);
 assert.ok(!CATALOG.some(entry=>entry.id==='powered_rail'));
 act(world,player.id,{type:'list',item:'coal',quantity:1,price:40},NOW);
 act(world,player.id,{type:'list',item:'coal',quantity:1,price:45},NOW+400);
 const seller=view(world,player.id,NOW+401),buyer=view(world,other.id,NOW+401);
 assert.equal(seller.market.length,0);
 assert.equal(seller.ownListings.length,2);
 assert.deepEqual(buyer.market.map(offer=>offer.price),[40,45]);
 assert.ok(buyer.market.every(offer=>!('sellerId' in offer)&&!('sellerName' in offer)));
 const before=other.balance;
 act(world,other.id,{type:'purchase',listingId:buyer.market[0].id},NOW+500);
 tick(world,NOW+501);
 assert.equal(other.balance,before-40);
 assert.equal(player.balanceEvents.find(event=>event.cause==='售出煤炭').delta,40);
});

