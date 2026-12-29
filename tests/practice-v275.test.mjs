import test from 'node:test';
import assert from 'node:assert/strict';
import {createPracticeScenario,practiceCommand,advancePractice,practiceProgress,practiceView,recordPracticeObservation,ARMOR_TRIALS,BURN_TRACK,PORTAL_OUTLINE,RAIL_GAPS,PRACTICE_LESSONS,PRACTICE_SECTIONS} from '../components/game/practice-scenarios.mjs';
import {ARMOR} from '../game/armor.mjs';
import {STRUCTURES} from '../game/config.mjs';
const NOW=1796600000000;
function lesson(kind,options){let s=createPracticeScenario(kind,NOW,options);return {
 get s(){return s;},get p(){return s.world.players[s.playerId];},get r(){return s.world.regions[s.startRegionId];},
 act(action,actor){s=practiceCommand(s,action,s.now+(action.type==='attack'?2000:action.type==='mine'?1000:400),actor).session;},
 wait(at){s=advancePractice(s,at);},observe(kind){s=recordPracticeObservation(s,kind);},
 done(){assert.ok(practiceProgress(s).every(v=>v.done),JSON.stringify(practiceProgress(s)));}
};}
test('all current lessons create a full region and remain independent across retries',()=>{
 assert.deepEqual(PRACTICE_SECTIONS.flatMap(section=>section.lessons).sort(),PRACTICE_LESSONS.map(l=>l.id).sort());
 for(const l of PRACTICE_LESSONS){const a=lesson(l.id),b=lesson(l.id);assert.equal(practiceView(a.s).region.size,10);a.p.inventory.stone=0;assert.equal(b.p.inventory.stone,40);}
});
test('free expedition retains unopened production geology and accepts actions without lesson gates',()=>{
 const f=lesson('free');assert.equal(f.r.tiles.filter(t=>!t.dug).length,100);assert.deepEqual(practiceProgress(f.s),[]);
 const tile=practiceView(f.s).region.tiles.find(t=>!t.dug&&!t.bedrock);f.act({type:'mine',x:tile.x,y:tile.y});
 assert.equal(f.p.mined,1);assert.equal(f.r.tiles[tile.y*10+tile.x].dug,true);
 f.act({type:'craft',item:'wood_pickaxe'});assert.ok(f.p.tools.length>f.s.initial.tools-1);
 f.act({type:'settle',confirm:true});if(f.p.settlementPending)f.wait(f.p.settlementPending.readyAt+1);assert.equal(f.p.status,'settled');
});
test('inventory, mining, torch and safe chest objectives execute real actions',()=>{
 let f=lesson('inventory');f.act({type:'configure_inventory',slots:[{kind:'item',id:'stone'},...Array(8).fill(null)],order:[]});f.act({type:'place',item:'stone',x:0,y:0});f.act({type:'retrieve',x:0,y:0});f.done();
 f=lesson('mine');f.act({type:'mine',x:4,y:4});f.act({type:'mine',x:5,y:4});f.done();assert.ok(f.p.inventory.gold>64);
 f=lesson('torch');f.act({type:'torch',x:4,y:4});f.act({type:'scope',x:3,y:3});f.done();assert.equal(f.r.tiles[44].torch.level,'orange');
 f=lesson('chest');assert.throws(()=>f.act({type:'mine',x:4,y:4}),/先使用藏宝图/);f.act({type:'map'});const t=f.p.mapTarget;assert.deepEqual([t.x,t.y],[4,4]);f.act({type:'mine',x:t.x,y:t.y});assert.equal(practiceProgress(f.s).at(-1).done,false);f.observe('chest_receipt');f.done();assert.equal(f.p.totalLost,0);assert.ok(Object.keys(f.p.chestReceipt.items).length);
});
test('each of twelve armor recipes is taught and protection can actually be repaired',()=>{
 for(const id of Object.keys(ARMOR)){const f=lesson('armor');assert.ok(practiceView(f.s).recipes.some(r=>r.id===id),id);f.act({type:'craft',item:id});assert.equal(f.p.armor[0].type,id);}
 for(const [slot,{x,y}]of Object.entries(ARMOR_TRIALS)){
  const f=lesson('armor'),trial=slot==='leggings'?{type:'approach_zombie'}:{type:'mine',x,y};
  assert.throws(()=>f.act(trial),/先/);
  f.act({type:'craft',item:'iron_'+slot});
  const piece=f.p.armor[0];
  if(!piece.equipped)f.act({type:'armor_equip',armorId:piece.id});
  f.observe('armor_panel');
  f.act(trial);assert.equal(f.p.armor[0].durability,7);
  assert.equal(practiceProgress(f.s).at(-1).done,false);
  if(f.p.webUntil>f.s.now)f.wait(f.p.webUntil+1);f.act({type:'armor_repair',armorId:piece.id});f.done();
 }
});
test('web freezes mining but allows inventory arrangement',()=>{
 const f=lesson('web');f.act({type:'mine',x:4,y:4});assert.throws(()=>f.act({type:'mine',x:0,y:0}),/束缚/);f.act({type:'craft',item:'wood_pickaxe'});f.act({type:'configure_inventory',slots:[{kind:'item',id:'stone'},...Array(8).fill(null)],order:[]});f.wait(f.p.webUntil+1);f.done();
});
test('automatic rail lesson records automatic power and exit without an adjacent block',()=>{
 const f=lesson('cargo');for(const [x,y]of RAIL_GAPS)f.act({type:'place',item:'rail',x,y});f.wait(f.r.railNetwork.nextDepartureAt);f.wait(f.r.railNetwork.cart.trajectory.endsAt+1);
 assert.equal(f.r.railNetwork.cart,null);f.done();
});
test('TNT lesson detects, claims once and restores the actual broken route',()=>{
 const f=lesson('rail_tnt');f.act({type:'place',item:'detector',x:2,y:4});for(const [x,y]of RAIL_GAPS)f.act({type:'place',item:'rail',x,y});f.wait(f.r.railNetwork.nextDepartureAt);
 const c=f.r.railNetwork.cart,segment=c.trajectory.segments.find(v=>v.x===3&&v.y===4);f.wait(segment.startAt+20);assert.ok(f.s.evidence.detectedTnt);
 f.act({type:'rail_claim',regionId:f.r.id,cartId:c.id});assert.ok(f.s.evidence.blast);assert.throws(()=>f.act({type:'rail_claim',regionId:f.r.id,cartId:c.id}));
 const missing=f.r.railNetwork.events.findLast(e=>e.type==='blast').destroyed;
 for(const v of missing)f.act({type:'place',item:'rail',x:v.x,y:v.y});f.done();
});
test('fire lesson verifies a real departure, burn, restart and exit of a new cart',()=>{
 const f=lesson('rail_fire'),target={type:'ignite',...BURN_TRACK};
 assert.throws(()=>f.act(target),/先等/);
 f.wait(f.r.railNetwork.nextDepartureAt);
 f.wait(f.s.now+1400);
 const first=f.r.railNetwork.cart.id;
 f.act(target);assert.equal(f.r.railNetwork.cart,null);assert.equal(f.r.railNetwork.route,null);
 f.act({type:'place',item:'rail',...BURN_TRACK});
 assert.equal(practiceProgress(f.s).at(-1).done,false);
 f.wait(f.r.railNetwork.nextDepartureAt);
 assert.notEqual(f.r.railNetwork.cart.id,first);
 f.wait(f.r.railNetwork.cart.trajectory.endsAt+1);f.done();
});
test('anonymous trade completes price comparison and credits exactly the seller',()=>{
 const f=lesson('trade');f.act({type:'list',item:'coal',quantity:1,price:40});f.act({type:'list',item:'coal',quantity:1,price:45});const buyer=practiceView(f.s,f.s.peerId);assert.equal(buyer.market.length,2);assert.equal(buyer.market[0].price,40);assert.ok(!('sellerName' in buyer.market[0]));f.act({type:'purchase',listingId:buyer.market[0].id},f.s.peerId);assert.equal(f.p.balanceEvents.filter(e=>e.cause.startsWith('售出')).reduce((n,e)=>n+e.delta,0),40);f.observe('sale');f.done();
});
test('last-pick lesson ends with a real settlement and batch craft is atomic',()=>{
 let f=lesson('last');assert.ok(practiceView(f.s).warning.lastPick);assert.throws(()=>f.act({type:'mine',x:4,y:4}),/确认/);f.observe('last_warning');f.act({type:'mine',x:4,y:4});f.done();assert.equal(f.p.settlement.reason,'镐子耗尽');
 f=lesson('craft');const before=f.p.tools.length;f.act({type:'craft',item:'stone_pickaxe',quantity:5});assert.equal(f.p.tools.length,before+5);f.done();const snapshot=structuredClone(f.s);assert.throws(()=>f.act({type:'craft',item:'stone_pickaxe',quantity:99}));assert.deepEqual(f.s,snapshot);
});
test('fluid and portal lessons can finish with production geology gates',()=>{
 let f=lesson('fluid');assert.throws(()=>f.act({type:'mine',x:6,y:3}),/先开采/);f.act({type:'mine',x:3,y:3});assert.ok(f.p.burn);f.act({type:'mine',x:6,y:3});assert.equal(f.p.burn,null);f.act({type:'bucket',x:6,y:3});f.act({type:'bucket',x:3,y:3});f.done();
 f=lesson('portal');for(const q of PORTAL_OUTLINE)f.act({type:'place',item:'obsidian',...q});f.act({type:'ignite',x:2,y:1});f.act({type:'enter',portalId:f.r.portals[0].id});assert.equal(practiceView(f.s).region.dimension,'nether');f.act({type:'return'});f.done();
});
test('creeper, pearl roundtrip and Warden lessons each have an attainable finish',()=>{
 let f=lesson('blast');f.act({type:'mine',x:4,y:4});f.wait(f.s.world.explosions[0].explodeAt+1);f.done();
 f=lesson('regions');for(let x=0;x<8;x++)f.act({type:'mine',x,y:0});assert.equal(f.r.pearlCount,1);const next=practiceView(f.s).regions.find(r=>r.id!==f.r.id);f.act({type:'travel',regionId:next.id});f.act({type:'travel',regionId:f.s.startRegionId});f.done();
 f=lesson('warden');f.act({type:'mine',x:4,y:4});assert.ok(f.r.locked);let guard=0;while(f.r.locked&&guard++<100){f.wait(f.s.now+1450);f.act({type:'attack',monsterId:f.r.monsters.find(m=>m.type==='warden').id});}f.done();assert.equal(f.p.status,'active');
});
test('every structure lesson uses the chosen real generated architecture and permits interaction',()=>{
 for(const structure of STRUCTURES){const f=lesson('structures',{structure:structure.id});assert.equal(f.r.structure.id,structure.id);const tile=f.r.tiles.find(t=>!t.dug&&!t.bedrock&&!t.scene);f.act({type:'mine',x:tile.x,y:tile.y});f.done();}
});
test('recycling lesson spends real origin stock and coupons without inventing cash',()=>{
 const f=lesson('recycle'),balance=f.p.balance;f.act({type:'recycle',item:'stone',tier:'shallow',quantity:8});f.act({type:'supply',offerId:'shallow_stone',quantity:1});f.done();assert.equal(f.p.balance,balance);assert.equal(f.p.inventory.stone,32);assert.equal(f.p.supplyCredits.shallow,2);
});
test('prepared endgame lesson opens the real gate, defeats the dragon and reaches whole-world settlement',()=>{
 const f=lesson('endgame'),portal=f.r.portals.find(p=>p.type==='end');f.act({type:'open_end',portalId:portal.id});f.act({type:'enter',portalId:portal.id});
 let count=0;while(!f.s.world.dragon.defeatedAt&&count++<30){f.wait(f.s.now+2000);f.act({type:'dragon'});}
 assert.ok(f.s.world.dragon.defeatedAt);assert.equal(f.s.world.status,'active');
 while(f.s.world.status==='active'&&count++<100){const tile=practiceView(f.s).region.tiles.find(t=>!t.dug&&!t.bedrock&&!t.scene);f.act({type:'mine',x:tile.x,y:tile.y});f.wait(f.s.now+3500);}
 f.done();assert.equal(f.p.status,'settled');assert.ok(f.s.world.postDragonDug>=f.s.world.postDragonTarget);
});
