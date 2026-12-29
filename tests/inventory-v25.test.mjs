import test from 'node:test';
import assert from 'node:assert/strict';
import {SLOT_COUNT,defaultSlots,slotKey,validRef,migrateLegacySlots,migrateServerSlots,migrateServerOrder,normalizeOrder,normalizeSlots,assignSlot,swapSlots,moveBagItem,resolveSlot} from '../components/game/inventory-model.mjs';
import {createWorld,join,act,view} from './helpers/legacy-engine.mjs';
import {PLACEABLE_ITEMS,CART_CARGO_ITEMS,ITEM_NAMES,PICKS} from '../game/config.mjs';

const copy=v=>structuredClone(v);
const keys=slots=>slots.filter(Boolean).map(slotKey).sort();
const state=()=>({inventory:{torch:4,rail:16,obsidian:10,bucket:1,shield:2,iron:8},shield:1,bucketContent:null,equippedToolId:'wood-a',tools:[{id:'wood-a',type:'wood_pickaxe',durability:2,maxDurability:2},{id:'wood-b',type:'wood_pickaxe',durability:1,maxDurability:2},{id:'iron-a',type:'iron_pickaxe',durability:2,maxDurability:2}]});

test('default slots are fresh nine-slot references and never carry quantities or tool copies',()=>{
 const a=defaultSlots(),b=defaultSlots();assert.equal(a.length,SLOT_COUNT);assert.equal(new Set(keys(a)).size,SLOT_COUNT);
 assert.notEqual(a,b);assert.notEqual(a[0],b[0]);
 for(const ref of a){assert.ok(validRef(ref));assert.deepEqual(Object.keys(ref).sort(),['id','kind']);}
 a[1].id='flint';assert.equal(b[1].id,'torch');
});

test('all slot swaps preserve every binding, leave source untouched, and are reversible',()=>{
 const original=defaultSlots();
 for(let from=0;from<9;from++)for(let to=0;to<9;to++){
  const before=copy(original),swapped=swapSlots(original,from,to);
  assert.deepEqual(keys(swapped),keys(original));assert.deepEqual(original,before);
  assert.deepEqual(swapSlots(swapped,from,to),original);
 }
 for(const [from,to]of [[-1,2],[3,9],[NaN,3],[0,1.5],['1',2]])assert.deepEqual(swapSlots(original,from,to),original);
});

test('assigning an existing hotbar binding swaps displaced references instead of losing one',()=>{
 const original=defaultSlots(),self=state(),before=copy(self),assigned=assignSlot(original,1,original[5]);
 assert.equal(slotKey(assigned[1]),'item:rail');assert.equal(slotKey(assigned[5]),'item:torch');assert.deepEqual(keys(assigned),keys(original));
 const newTool={kind:'tool',id:'iron-a',item:'iron_pickaxe'};
 const replaced=assignSlot(assigned,0,newTool);assert.equal(resolveSlot(replaced[0],self).tool.id,'iron-a');
 const cleared=assignSlot(replaced,0,null);assert.equal(cleared[0],null);
 assert.deepEqual(self,before,'putting an item on or off a shortcut cannot move or discard stock');
 assert.equal(self.tools.length,3);assert.equal(self.inventory.rail,16);
});

test('malformed saved layouts recover predictably and cannot smuggle item counts, balances or duplicate slots',()=>{
 for(const raw of [null,undefined,false,0,99,'broken',{}, {slots:[]}])assert.deepEqual(normalizeSlots(raw),defaultSlots());
 const raw=[null,4,'bad',{kind:'admin',id:'torch'},{kind:'item',id:''},{kind:'item',id:'x'.repeat(160)},{kind:'item',id:'torch',count:100000,balance:100000},{kind:'item',id:'torch'},{kind:'tool',id:'old-pick',item:{bad:1}}];
 const slots=normalizeSlots(raw);assert.equal(slots.length,9);assert.ok(slots.slice(0,6).every(s=>s===null));
 assert.deepEqual(slots[6],{kind:'item',id:'torch'});assert.equal(slots[7],null);assert.deepEqual(slots[8],{kind:'tool',id:'old-pick'});
 for(const ref of slots){const resolved=resolveSlot(ref,state());assert.equal(typeof resolved.item,'string');assert.ok(Number.isFinite(resolved.count));}
 assert.deepEqual(normalizeSlots(Array(40).fill({kind:'item',id:'rail'})).filter(Boolean),[{kind:'item',id:'rail'}]);
});

test('dragged metadata is normalized before a missing individual tool can be rendered',()=>{
 const damaged={kind:'tool',id:'missing-tool',item:{kind:'diamond_pickaxe'},durability:9999};
 const assigned=assignSlot(defaultSlots(),2,damaged);
 assert.equal(typeof resolveSlot(assigned[2],state()).item,'string','malformed optional item metadata must never reach heldMode.endsWith');
 assert.equal(Object.hasOwn(assigned[2],'durability'),false);
});

test('same-type tools keep separate references, independent durability and a deliberate equipped-tool shortcut',()=>{
 const self=state(),a=resolveSlot({kind:'tool',id:'wood-a',item:'wood_pickaxe'},self),b=resolveSlot({kind:'tool',id:'wood-b',item:'wood_pickaxe'},self);
 assert.equal(a.count,2);assert.equal(b.count,1);assert.equal(a.tool.id,'wood-a');assert.equal(b.tool.id,'wood-b');
 assert.notEqual(slotKey(a.ref),slotKey(b.ref));
 self.equippedToolId='iron-a';const dynamic=resolveSlot({kind:'pick',id:'equipped'},self);
 assert.equal(dynamic.tool.id,'iron-a');assert.equal(dynamic.item,'iron_pickaxe');assert.equal(resolveSlot(b.ref,self).tool.id,'wood-b');
});

test('a broken tool binding follows the next equipped instance',()=>{
 const now=Date.UTC(2026,10,23,20),w=createWorld({now,seed:'ui-reference',id:'ui-test'}),p=join(w,{id:'test',name:'背包矿工'},now),r=w.regions[p.regionId];
 r.pearlCount=5;r.lavaFields=[];
 for(const t of r.tiles){t.outcome={kind:'coal',amount:0,quantity:1};t.secondaryTnt=null;t.bonusItems=[];}
 const initial=view(w,p.id,now).self,old=initial.tools[0],ref={kind:'tool',id:old.id,item:old.type};
 for(let x=0;x<2;x++){w.rng=0x12345678;act(w,p.id,{type:'mine',x,y:0,confirm:true},now+1000+x*3100);}
 const next=view(w,p.id,now+2000).self,depleted=resolveSlot(ref,next),dynamic=resolveSlot({kind:'pick',id:'equipped'},next);
 assert.equal(depleted.available,true);assert.equal(depleted.tool.id,next.equippedToolId);assert.equal(depleted.count,dynamic.count);assert.equal(depleted.item,old.type);
 assert.ok(dynamic.available);assert.notEqual(dynamic.tool.id,old.id);assert.equal(next.tools.length,initial.tools.length-1);
});

test('bucket icon follows server contents and clear/rebind operations cannot create or consume fluids',()=>{
 const self=state(),ref={kind:'item',id:'bucket'};
 assert.equal(resolveSlot(ref,self).icon,'bucket');
 self.bucketContent='water';const before=copy(self);assert.equal(resolveSlot(ref,self).icon,'water_bucket');
 const slots=assignSlot(assignSlot(defaultSlots(),2,null),7,ref);assert.equal(resolveSlot(slots[7],self).count,1);assert.deepEqual(self,before);
 self.bucketContent='lava';assert.equal(resolveSlot(ref,self).icon,'lava_bucket');
 self.inventory.bucket=0;assert.equal(resolveSlot(ref,self).available,false);
});

test('backpack sorting only permutes reference keys and has no effect on authoritative stacks',()=>{
 const self=state(),before=copy(self),order=['tool:wood-a','tool:wood-b','item:iron','item:rail'];
 const moved=moveBagItem(order,'tool:wood-b','item:rail');assert.deepEqual(moved,['tool:wood-a','item:rail','item:iron','tool:wood-b']);
 assert.deepEqual(moveBagItem(moved,'tool:wood-b','item:rail'),order);assert.deepEqual(self,before);
 assert.deepEqual(moveBagItem(order,'missing','item:iron'),order);assert.deepEqual(order,['tool:wood-a','tool:wood-b','item:iron','item:rail']);
});

test('building and cargo menus share valid unique item IDs and never permit cash or equipped tools as cargo',()=>{
 assert.equal(PLACEABLE_ITEMS.length,new Set(PLACEABLE_ITEMS).size);assert.equal(CART_CARGO_ITEMS.length,new Set(CART_CARGO_ITEMS).size);
 assert.ok(PLACEABLE_ITEMS.every(id=>Object.hasOwn(ITEM_NAMES,id)));assert.ok(CART_CARGO_ITEMS.every(id=>Object.hasOwn(ITEM_NAMES,id)));
 assert.ok(PLACEABLE_ITEMS.every(id=>CART_CARGO_ITEMS.includes(id)));
 for(const id of ['emerald','bucket','water','lava','flint','shield','scope','map','minecart',...Object.keys(PICKS)])assert.ok(!CART_CARGO_ITEMS.includes(id),id);
 for(const id of ['rail','obsidian','coal','stone','iron','gold','diamond'])assert.ok(CART_CARGO_ITEMS.includes(id),id);
});


test('unknown item IDs and forged equipped aliases are rejected while opaque individual tool IDs remain valid',()=>{
 for(const id of Object.keys(ITEM_NAMES))assert.equal(validRef({kind:'item',id}),true,id);
 const invalid=[...['constructor','__proto__','toString','hasOwnProperty','unknown_resource'].map(id=>({kind:'item',id})),{kind:'pick',id:'another-alias'}];
 for(const ref of invalid){
  assert.equal(validRef(ref),false);assert.equal(normalizeSlots([ref])[0],null);
  assert.deepEqual(assignSlot(defaultSlots(),0,ref),defaultSlots());
  const resolved=resolveSlot(ref,state());assert.equal(resolved.item,'');assert.equal(resolved.count,0);assert.equal(resolved.available,false);
 }
 assert.equal(validRef({kind:'pick',id:'equipped'}),true);
 for(const id of ['pick-948','opaque:diamond/42','constructor'])assert.equal(validRef({kind:'tool',id,item:'diamond_pickaxe'}),true);
});

test('inventory counts come only from own nonnegative integer properties and never coerce malformed values',()=>{
 const inventory=Object.create({torch:9999,shield:8888});
 const self=Object.assign(Object.create({shield:7777}),{inventory,tools:[]});
 assert.equal(resolveSlot({kind:'item',id:'torch'},self).count,0);
 assert.equal(resolveSlot({kind:'item',id:'shield'},self).count,0);
 for(const value of ['6',NaN,Infinity,-2,1.5,{},()=>9]){
  inventory.torch=value;assert.equal(resolveSlot({kind:'item',id:'torch'},self).count,0);
 }
 inventory.torch=6;assert.equal(resolveSlot({kind:'item',id:'torch'},self).count,6);
 inventory.shield=2;self.shield=3;assert.equal(resolveSlot({kind:'item',id:'shield'},self).count,5);
 assert.equal(inventory.shield,2);assert.equal(self.shield,3);
});

test('dangling tool metadata cannot render prototype labels or invent ownership',()=>{
 for(const item of ['constructor','__proto__','toString','flint',{},null]){
  const ref={kind:'tool',id:'missing-tool',item},resolved=resolveSlot(ref,state());
  assert.equal(resolved.item,'wood_pickaxe');assert.equal(resolved.tool,null);assert.equal(resolved.available,false);assert.equal(resolved.count,0);
 }
 const self=state();self.tools.push({id:'constructor',type:'iron_pickaxe',durability:2,maxDurability:2});
 const resolved=resolveSlot({kind:'tool',id:'constructor',item:'iron_pickaxe'},self);
 assert.equal(resolved.available,true);assert.equal(resolved.tool.id,'constructor');assert.equal(resolved.item,'iron_pickaxe');
});


test('earlier v2.5 string hotbars migrate with placement and individual-tool identity preserved',()=>{
 const old=['pick:auto','item:flint',null,'tool:old-pick','item:obsidian','item:constructor','item:rail','item:flint','item:minecart'];
 const slots=migrateLegacySlots(old);
 assert.deepEqual(slots[0],{kind:'pick',id:'equipped'});
 assert.deepEqual(slots[1],{kind:'item',id:'flint'});
 assert.equal(slots[2],null);
 assert.deepEqual(slots[3],{kind:'tool',id:'old-pick'});
 assert.deepEqual(slots[4],{kind:'item',id:'obsidian'});
 assert.equal(slots[5],null);assert.equal(slots[7],null);
 assert.deepEqual(slots[8],{kind:'item',id:'minecart'});
 assert.deepEqual(migrateLegacySlots(null),defaultSlots());
 assert.equal(old[3],'tool:old-pick');
});


test('server-saved item layouts keep placement, choose owned tool identities and preserve missing-tool slots',()=>{
 const self={tools:[{id:'pick-a',type:'wood_pickaxe'},{id:'pick-b',type:'wood_pickaxe'}]};
 const old=['wood_pickaxe','torch','wood_pickaxe','iron_pickaxe','obsidian',null,'bucket','constructor','rail'];
 const slots=migrateServerSlots(old,self);
 assert.deepEqual(slots[0],{kind:'tool',id:'pick-a',item:'wood_pickaxe'});
 assert.deepEqual(slots[2],{kind:'tool',id:'pick-b',item:'wood_pickaxe'});
 assert.deepEqual(slots[3],{kind:'tool',id:'legacy-missing:iron_pickaxe',item:'iron_pickaxe'});
 assert.equal(resolveSlot(slots[3],self).available,false);
 assert.equal(slots[7],null);
 assert.deepEqual(migrateServerOrder(['obsidian','wood_pickaxe','torch','constructor','obsidian'],self),['item:obsidian','tool:pick-a','tool:pick-b','item:torch']);
 assert.deepEqual(self.tools,[{id:'pick-a',type:'wood_pickaxe'},{id:'pick-b',type:'wood_pickaxe'}]);
});


test('saved ordering and drag metadata match the authoritative reference-layout contract',()=>{
 assert.deepEqual(normalizeOrder(['item:torch','item:constructor','item:torch','tool:constructor','unknown:stone',{},'pick:no','pick:equipped']),['item:torch','tool:constructor','pick:equipped']);
 assert.deepEqual(normalizeSlots([{kind:'item',id:'torch',item:'lava'},{kind:'tool',id:'real-tool',item:'lava'}]).slice(0,2),[{kind:'item',id:'torch'},{kind:'tool',id:'real-tool'}]);
 assert.deepEqual(assignSlot(defaultSlots(),0,{kind:'tool',id:'real-tool',item:'constructor'})[0],{kind:'tool',id:'real-tool'});
});
