import test from 'node:test';
import assert from 'node:assert/strict';
import {createWorld,join,act,view,migrateWorld} from './helpers/legacy-engine.mjs';
import {CATALOG,WORLD_SCHEMA_VERSION} from '../game/config.mjs';
import {DEFAULT_HOTBAR} from '../game/items.mjs';

// Unique interaction regressions from the concurrently deployed v2.5 client.
// The portal dimensions, mixing, transport motion and retry matrix remain in
// mechanics-v25, gameplay-v25 and transport-compat-v252 rather than duplicated.
const NOW=Date.UTC(2026,10,23,20),copy=structuredClone;
function fixture(){
 const w=createWorld({id:'interaction-v252',seed:252,now:NOW}),p=join(w,{id:'alice',name:'矿工甲'},NOW),r=w.regions[p.regionId];
 p.balance=100000;r.monsters=[];r.nextSpawnAt=NOW+1e9;r.lavaFields=[];r.pearlCount=5;
 for(const t of r.tiles)Object.assign(t,{dug:true,bedrock:false,scene:null,torch:null,lava:null,portal:null,deployment:null,outcome:null,secondaryTnt:null,bonusItems:[],revealed:{kind:'iron',amount:222,quantity:2,collection:{claimed:true,rewardAmount:222,rewardKind:'iron',rewardQuantity:2}}});
 return {w,p,r};
}
test('legacy string hotbar, backpack order and current exact tool references persist without changing physical inventory',()=>{
 const f=fixture(),before=copy(f.p.inventory),tools=copy(f.p.tools),slots=['obsidian','diamond_pickaxe',null,'bucket','flint','trap2','torch','map','coal'];
 assert.deepEqual(view(f.w,f.p.id,NOW).self.hotbar,DEFAULT_HOTBAR);
 act(f.w,f.p.id,{type:'configure_hotbar',slots},NOW+1);
 act(f.w,f.p.id,{type:'configure_inventory',items:['coal','diamond_pickaxe','obsidian']},NOW+2);
 let self=view(copy(f.w),f.p.id,NOW+2).self;assert.deepEqual(self.hotbar,slots);assert.equal(self.hotbarConfigured,true);assert.deepEqual(self.inventoryOrder,['coal','diamond_pickaxe','obsidian']);
 const exact={kind:'tool',id:f.p.tools[3].id,item:'wood_pickaxe'},refs=[exact,{kind:'pick',id:'equipped'},{kind:'item',id:'torch'},null,null,null,null,null,null],order=['tool:'+exact.id,'item:torch','pick:equipped'];
 f.p.webUntil=NOW+10000;act(f.w,f.p.id,{type:'configure_inventory',slots:refs,order},NOW+3);
 self=view(copy(f.w),f.p.id,NOW+3).self;assert.deepEqual(self.inventoryLayout,{version:1,slots:refs,order});assert.equal(f.p.webUntil,NOW+10000);
 assert.deepEqual(f.p.inventory,before);assert.deepEqual(f.p.tools,tools);
 const layout=copy(f.p.inventoryLayout);
 for(const action of [
  {type:'configure_hotbar',slots:slots.map((v,i)=>i===0?'__proto__':v)},
  {type:'configure_inventory',slots:[...refs,null],order},
  {type:'configure_inventory',slots:refs.map((v,i)=>i===3?exact:v),order},
  {type:'configure_inventory',slots:refs,order:['item:coal','item:coal']},
  {type:'configure_inventory',slots:refs,order:['item:__proto__']},
  {type:'configure_inventory',slots:refs.map((v,i)=>i===0?{kind:'tool',id:'x'.repeat(160)}:v),order},
  {type:'configure_inventory',slots:refs.map((v,i)=>i===0?{kind:'tool',id:exact.id,item:'torch'}:v),order}
 ])assert.throws(()=>act(f.w,f.p.id,action,NOW+4));
 assert.deepEqual(f.p.inventoryLayout,layout);assert.deepEqual(f.p.inventory,before);
 act(f.w,f.p.id,{type:'reorder_inventory',items:['obsidian','coal']},NOW+5);assert.equal(f.p.inventoryLayout,null);assert.deepEqual(f.p.inventoryOrder,['obsidian','coal']);
 act(f.w,f.p.id,{type:'configure_inventory',slots:refs,order},NOW+6);act(f.w,f.p.id,{type:'configure_hotbar',slots},NOW+7);assert.equal(f.p.inventoryLayout,null);assert.deepEqual(f.p.hotbar,slots);
 const opaque=[{kind:'tool',id:'constructor',item:'wood_pickaxe'},null,null,null,null,null,null,null,null],longOrder=Array.from({length:150},(_,i)=>'tool:reserved-'+i);
 act(f.w,f.p.id,{type:'configure_inventory',slots:opaque,order:longOrder},NOW+8);assert.deepEqual(view(f.w,f.p.id,NOW+8).self.inventoryLayout.slots,opaque);assert.equal(f.p.inventoryLayout.order.length,150);assert.deepEqual(f.p.inventory,before);
});
test('null legacy stacks and malformed preferences repair once while preserving paid mining history and balances',()=>{
 const f=fixture(),receipt=copy(f.r.tiles[11].revealed),balance=f.p.balance;f.w.schemaVersion=8;f.p.inventory=null;f.p.hotbar=null;delete f.p.hotbarConfigured;f.p.inventoryOrder=[null,'coal','coal','__proto__'];
 assert.equal(migrateWorld(f.w,NOW+1),true);assert.equal(f.w.schemaVersion,WORLD_SCHEMA_VERSION);assert.deepEqual(f.p.inventory,{});assert.deepEqual(f.p.hotbar,DEFAULT_HOTBAR);assert.deepEqual(f.p.inventoryOrder,['coal']);assert.equal(f.p.hotbarConfigured,false);assert.equal(f.p.balance,balance);assert.deepEqual(f.r.tiles[11].revealed,receipt);
 const after=copy(f.w);assert.equal(migrateWorld(f.w,NOW+2),false);assert.deepEqual(f.w,after);
});
test('legacy item use and recovery return only owned blocks or torches once without replaying a mining receipt',()=>{
 const f=fixture(),t=f.r.tiles[33],receipt=copy(t.revealed),tools=copy(f.p.tools),before=f.p.balance;f.p.inventory.stone=2;
 const bob=join(f.w,{id:'bob',name:'矿工乙'},NOW);
 act(f.w,f.p.id,{type:'use_item',item:'stone',x:3,y:3},NOW+10);assert.equal(f.p.inventory.stone,1);assert.ok(view(f.w,f.p.id,NOW+10).region.tiles[33].recoverable);
 assert.throws(()=>act(f.w,bob.id,{type:'recover',x:3,y:3},NOW+11),/自己/);
 act(f.w,f.p.id,{type:'use_item',item:'wood_pickaxe',toolId:f.p.tools[0].id,x:3,y:3},NOW+12);assert.equal(f.p.inventory.stone,2);assert.equal(t.deployment,null);
 const torches=f.p.inventory.torch;act(f.w,f.p.id,{type:'use_item',item:'torch',x:3,y:3},NOW+13);assert.equal(f.p.inventory.torch,torches-1);assert.ok(view(f.w,f.p.id,NOW+13).region.tiles[33].torch.canRetrieve);
 assert.throws(()=>act(f.w,bob.id,{type:'recover',x:3,y:3},NOW+14),/自己/);
 act(f.w,f.p.id,{type:'recover',x:3,y:3},NOW+15);assert.equal(t.torch,null);assert.equal(f.p.inventory.torch,torches);
 assert.throws(()=>act(f.w,f.p.id,{type:'recover',x:3,y:3},NOW+16),/没有/);
 t.torch={level:'green',placedAt:NOW};assert.equal(view(f.w,f.p.id,NOW+17).region.tiles[33].torch.canRetrieve,false);assert.throws(()=>act(f.w,f.p.id,{type:'recover',x:3,y:3},NOW+17),/归属明确/);
 t.torch.ownerName=f.p.name;act(f.w,f.p.id,{type:'recover',x:3,y:3},NOW+18);assert.equal(f.p.inventory.torch,torches+1);
 assert.equal(f.p.balance,before);assert.equal(f.p.mined,0);assert.deepEqual(f.p.tools,tools);assert.deepEqual(t.revealed,receipt);
});
test('a filled bucket cannot enter empty-container escrow, while a second empty bucket trades without losing either content',()=>{
 const f=fixture(),bob=join(f.w,{id:'bob',name:'矿工乙'},NOW),price=CATALOG.find(v=>v.id==='bucket').price;f.p.inventory.bucket=1;f.p.bucketContent='water';bob.balance=100000;
 assert.throws(()=>act(f.w,f.p.id,{type:'list',item:'bucket',quantity:1,price},NOW+10),/装有液体/);assert.equal(f.p.inventory.bucket,1);assert.equal(f.p.bucketContent,'water');assert.equal(f.w.market.length,0);
 f.p.inventory.bucket=2;act(f.w,f.p.id,{type:'list',item:'bucket',quantity:1,price},NOW+11);assert.equal(f.p.inventory.bucket,1);assert.equal(f.p.bucketContent,'water');
 act(f.w,bob.id,{type:'purchase',listingId:f.w.market[0].id},NOW+12);assert.equal(bob.inventory.bucket,1);assert.equal(bob.bucketContent,null);assert.equal(f.p.bucketContent,'water');
 act(f.w,f.p.id,{type:'use_item',item:'bucket',mode:'collect',x:2,y:2},NOW+13);assert.equal(f.p.bucketContent,null);assert.equal(f.r.tiles[22].revealed.kind,'water');
 act(f.w,f.p.id,{type:'use_item',item:'bucket',mode:'pour',x:2,y:2},NOW+14);assert.equal(f.p.bucketContent,'water');assert.equal(f.r.tiles[22].revealed.kind,'empty');
});
test('legacy selected-item portal actions and coordinate entry complete the same ordinary obsidian round trip',()=>{
 const f=fixture();f.p.inventory.obsidian=10;f.p.inventory.flint=1;
 for(let y=1;y<5;y++)for(let x=1;x<4;x++)if(x===1||x===3||y===1||y===4)act(f.w,f.p.id,{type:'use_item',item:'obsidian',x,y},NOW+1);
 act(f.w,f.p.id,{type:'use_item',item:'flint',x:2,y:2},NOW+2);assert.equal(f.r.portals.length,1);assert.equal(f.p.inventory.flint,0);
 act(f.w,f.p.id,{type:'enter',x:2,y:2},NOW+3);assert.equal(f.w.regions[f.p.regionId].dimension,'nether');act(f.w,f.p.id,{type:'return'},NOW+4);assert.equal(f.p.regionId,f.r.id);
 assert.throws(()=>act(f.w,f.p.id,{type:'enter',x:2,y:2},NOW+5),/一次往返/);
});
