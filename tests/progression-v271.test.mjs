import test from 'node:test';
import assert from 'node:assert/strict';
import {createServer} from 'node:http';
import {createWorld,join,act,tick,view,migrateWorld,generateRegion} from '../game/engine.mjs';
import {handleGameRequest} from '../game/http.mjs';
import {testDatabase} from './d1-fixture.mjs';
import {PROGRESSION_VERSION,isProgressionWorld,geologyRules,permitsGeology,expansionBudget,pearlPacing,availableSupplyOffers,RECYCLE_MATERIALS} from '../game/progression.mjs';
import {RECIPES,STRUCTURES,CATALOG,WORLD_SCHEMA_VERSION} from '../game/config.mjs';

const NOW=Date.UTC(2026,11,3,18);
let sequence=0;
// These tests exercise the historical 2.7.1 progression rules. Controlled
// inventories/tiles isolate one rule; no legacy policy helper is imported.
function fixture(seed=`progression-${++sequence}`){
  const w=createWorld({now:NOW,seed,id:String(seed),refinedExpedition:false}),p=join(w,{id:'miner',name:'进度矿工'},NOW);
  assert.equal(w.economyPolicyVersion,PROGRESSION_VERSION);
  const f={w,p,r:w.regions[p.regionId],at:NOW};
  f.act=(action)=>act(w,p.id,action,f.at+=action.type==='mine'?3100:400);
  return f;
}
function regionAt(f,depth,{dimension='overworld',gx=0,gy=depth,structure=false}={}){
  const r=generateRegion(f.w,{dimension,gx,gy,depth,forceStructure:structure},NOW);
  r.nextSpawnAt=NOW+1e9;return r;
}
function enterRegion(f,r){f.r=r;f.p.regionId=r.id;view(f.w,f.p.id,f.at);return r;}
function richMiner(f){
  f.p.balance=1000000;f.p.shield=10000;f.p.tools=[{id:'test-durable-pick',type:'netherite_pickaxe',durability:10000,maxDurability:10000,durabilityVersion:6,enchants:{}}];f.p.equippedToolId='test-durable-pick';
}
function clearFloor(r){
  r.lavaFields=[];r.carts=[];r.monsters=[];
  for(const t of r.tiles)Object.assign(t,{bedrock:false,dug:true,scene:null,outcrop:null,lava:null,portal:null,torch:null,trap:null,deployment:null,outcome:null,secondaryTnt:null,bonusItems:[],revealed:{kind:'empty',quantity:0,amount:0,collection:{claimed:true}}});
  r.dug=0;
}
function safeMines(r){
  r.lavaFields=[];r.monsters=[];r.nextSpawnAt=NOW+1e9;
  for(const t of r.tiles)if(!t.bedrock&&!t.scene)Object.assign(t,{dug:false,outcrop:null,lava:null,torch:null,trap:null,secondaryTnt:null,bonusItems:[],outcome:{kind:'coal',quantity:1,amount:0},revealed:null});
}
function firstPortal(f){
  const previous=f.r,r=regionAt(f,3,{gx:50});enterRegion(f,r);clearFloor(r);
  f.p.inventory.obsidian=10;f.p.inventory.flint=2;
  f.act({type:'portal',x:0,y:0,width:3,height:4});
  const portal=r.portals.find(p=>p.type==='nether');assert.ok(portal);assert.ok(f.w.firstNetherPortalBuiltAt);
  return {r,portal,previous};
}
function frameDeployments(r,{x=0,y=0,width=3,height=4}={}){
  for(let yy=y;yy<y+height;yy++)for(let xx=x;xx<x+width;xx++)if(xx===x||xx===x+width-1||yy===y||yy===y+height-1)r.tiles[yy*r.size+xx].deployment={kind:'obsidian',ownerId:'miner'};
}
function balances(f){view(f.w,f.p.id,f.at);return {balance:f.p.balance,totalEarned:f.p.totalEarned,totalLost:f.p.totalLost,inventory:structuredClone(f.p.inventory),credits:structuredClone(f.p.supplyCredits),origins:structuredClone(f.p.materialOrigins),tools:structuredClone(f.p.tools)};}
function recipes(f){return view(f.w,f.p.id,f.at).recipes.map(r=>r.id);}

test('production worlds mark V2.7.1 and assign layer 1 shallow, layers 2–3 middle, layer 4 onward deep',()=>{
  for(let seed=0;seed<18;seed++){
    const f=fixture(`layer-${seed}`);
    assert.equal(f.r.stratum,'shallow');assert.equal(f.r.depth,0);
    for(let depth=1;depth<=7;depth++){
      const r=generateRegion(f.w,{gx:seed,gy:depth,depth},NOW);
      assert.equal(r.stratum,depth<=2?'middle':'deep',`${seed}: layer ${depth+1}`);
      assert.ok(!r.structure||r.structure.strata.includes(r.stratum));
      assert.deepEqual(r.geology,{lavaMinLayer:3,obsidianMinLayer:4});
    }
    assert.deepEqual(view(f.w,f.p.id,NOW).world.expansionBudget,{participants:1,recommendedDepth:5,recommendedWidth:6,recommendedRegions:30});
  }
});

test('natural lava and obsidian respect initial and post-first-portal geology across generated regions',()=>{
  for(const rebuilt of [false,true]){
    const totals=new Map();
    for(let seed=0;seed<12;seed++){
      const f=fixture(`geology-${rebuilt}-${seed}`);
      if(rebuilt)firstPortal(f);
      const rules=geologyRules(f.w);assert.deepEqual(rules,rebuilt?{lavaMinLayer:2,obsidianMinLayer:3}:{lavaMinLayer:3,obsidianMinLayer:4});
      for(let depth=0;depth<=4;depth++){
        const r=regionAt(f,depth,{gx:seed+100}),counts={lava:0,obsidian:0};
        for(const tile of r.tiles){
          if(tile.outcome?.kind==='lava')counts.lava++;
          if(tile.outcome?.kind==='obsidian'){counts.obsidian++;assert.equal(tile.outcome.quantity,1,'natural obsidian is collected one block at a time');}
          assert.ok(tile.material!=='obsidian','ordinary region material cannot bypass geological generation');
        }
        const total=totals.get(depth)||{lava:0,obsidian:0};total.lava+=counts.lava;total.obsidian+=counts.obsidian;totals.set(depth,total);
        for(const kind of ['lava','obsidian'])if(depth+1<rules[kind==='lava'?'lavaMinLayer':'obsidianMinLayer'])assert.equal(counts[kind],0,`${kind} not permitted at layer ${depth+1}`);
      }
    }
    for(const [depth,counts]of totals)for(const kind of ['lava','obsidian']){
      const minimum=kind==='lava'?(rebuilt?2:3):(rebuilt?3:4);
      if(depth+1>=minimum)assert.ok(counts[kind]>0,`${kind} must actually be generated at eligible layer ${depth+1}`);
    }
  }
});

test('private treasure chests cannot introduce obsidian above the current minimum layer',()=>{
  for(const rebuilt of [false,true])for(let depth=0;depth<=3;depth++){
    const f=fixture(`treasure-${rebuilt}-${depth}`);richMiner(f);
    if(rebuilt)firstPortal(f);
    // Keep a genuinely connected path for the production treasure-map action.
    for(let d=1;d<depth;d++)regionAt(f,d);
    const id=depth===0?'trail_ruins':depth<=2?'mineshaft':'stronghold';
    const r=regionAt(f,depth,{gx:depth===0?1:0,structure:STRUCTURES.find(s=>s.id===id)});enterRegion(f,r);r.pearlCount=5;
    f.p.inventory.map=6;f.p.inventory.obsidian=0;
    for(let n=0;n<6;n++){
      f.act({type:'map'});const target={...f.p.mapTarget};assert.equal(target.regionId,r.id);
      f.act({type:'mine',x:target.x,y:target.y,confirm:true});
      const receipt=r.tiles[target.y*r.size+target.x].revealed;assert.equal(receipt.kind,'chest');
      const minimum=rebuilt?3:4;
      if(depth+1<minimum){assert.equal(receipt.loot.obsidian,undefined);assert.equal(f.p.inventory.obsidian,0);}
      else assert.ok(receipt.loot.obsidian>=1&&receipt.loot.obsidian<=2,'eligible chest gives only 1–2 obsidian');
    }
  }
});

test('all obsidian placement aliases reject shallow construction atomically, then permit the new minimum after a first frame',()=>{
  for(const rebuilt of [false,true])for(const type of ['obsidian','place','use_item']){
    const f=fixture(`placement-${rebuilt}-${type}`);if(rebuilt)firstPortal(f);
    const minimum=rebuilt?3:4;
    for(let layer=1;layer<=minimum;layer++){
      const r=regionAt(f,layer-1,{gx:110+layer});enterRegion(f,r);clearFloor(r);f.p.inventory.obsidian=2;
      const action={type,item:'obsidian',x:4,y:4},before=balances(f),tile=structuredClone(r.tiles[44]);
      if(layer<minimum){assert.throws(()=>f.act(action),/黑曜石施工/);assert.deepEqual(balances(f),before);assert.deepEqual(r.tiles[44],tile);}
      else {f.act(action);assert.equal(f.p.inventory.obsidian,1);assert.equal(r.tiles[44].deployment.kind,'obsidian');}
    }
  }
});

test('bucket lava pouring and both water/lava reactions obey depth gates without consuming refused liquids',()=>{
  for(const rebuilt of [false,true]){
    const f=fixture(`bucket-geology-${rebuilt}`);if(rebuilt)firstPortal(f);
    const rules=geologyRules(f.w);f.p.inventory.bucket=1;
    for(let layer=1;layer<=rules.obsidianMinLayer;layer++){
      const r=regionAt(f,layer-1,{gx:120+layer});enterRegion(f,r);clearFloor(r);f.p.bucketContent='lava';
      const before=structuredClone(r.tiles[44]);
      if(layer<rules.lavaMinLayer){assert.throws(()=>f.act({type:'bucket',x:4,y:4}),/岩浆施工/);assert.equal(f.p.bucketContent,'lava');assert.deepEqual(r.tiles[44],before);}
      else {f.act({type:'bucket',x:4,y:4});assert.equal(f.p.bucketContent,null);assert.ok(r.tiles[44].lava);}
      for(const fluid of ['water','lava']){
        clearFloor(r);f.p.inventory.obsidian=0;f.p.bucketContent=fluid;r.tiles[44].revealed={kind:fluid==='water'?'lava':'water',collection:{claimed:true}};
        const tile=structuredClone(r.tiles[44]);
        if(layer<rules.obsidianMinLayer){assert.throws(()=>f.act({type:'bucket',x:4,y:4}),/不能凝结黑曜石/);assert.equal(f.p.bucketContent,fluid);assert.equal(f.p.inventory.obsidian,0);assert.deepEqual(r.tiles[44],tile);}
        else {f.act({type:'bucket',x:4,y:4});assert.equal(f.p.bucketContent,null);assert.equal(f.p.inventory.obsidian,1);assert.equal(r.tiles[44].revealed.kind,'obsidian');}
      }
    }
  }
});

test('both blueprint and hand-built portal routes require the initial fourth layer and then allow the third',()=>{
  for(const rebuilt of [false,true])for(const route of ['blueprint','hand-built']){
    const f=fixture(`portal-${rebuilt}-${route}`);if(rebuilt)firstPortal(f);
    const minimum=rebuilt?3:4;
    for(let layer=1;layer<=minimum;layer++){
      const r=regionAt(f,layer-1,{gx:130+layer});enterRegion(f,r);clearFloor(r);f.p.inventory.obsidian=10;f.p.inventory.flint=1;
      if(route==='hand-built')frameDeployments(r);
      const before=balances(f),tiles=structuredClone(r.tiles),stamp=f.w.firstNetherPortalBuiltAt;
      const action=route==='blueprint'?{type:'portal',x:0,y:0,width:3,height:4}:{type:'ignite',x:1,y:1};
      if(layer<minimum){assert.throws(()=>f.act(action),/下界门需在第/);assert.deepEqual(balances(f),before);assert.deepEqual(r.tiles,tiles);assert.equal(r.portals.length,0);assert.equal(f.w.firstNetherPortalBuiltAt,stamp);}
      else {f.act(action);assert.equal(r.portals.length,1);assert.ok(f.w.firstNetherPortalBuiltAt);assert.equal(r.portals[0].obsidian,10);if(route==='hand-built')assert.equal(r.portals[0].active,true);}
    }
  }
});

test('a minimal first portal spends ten obsidian; missing resources cannot lower the geological gates',()=>{
  const f=fixture(),r=regionAt(f,3);enterRegion(f,r);clearFloor(r);f.p.inventory.obsidian=9;
  assert.throws(()=>f.act({type:'portal',x:0,y:0,width:3,height:4}),/还需要 10/);
  assert.equal(f.p.inventory.obsidian,9);assert.equal(f.w.firstNetherPortalBuiltAt,null);assert.equal(r.portals.length,0);
  f.p.inventory.obsidian=10;f.act({type:'portal',x:0,y:0,width:3,height:4});
  assert.equal(f.p.inventory.obsidian,0);assert.equal(r.portals[0].active,false);
  assert.deepEqual(geologyRules(f.w),{lavaMinLayer:2,obsidianMinLayer:3});
  const stamp=f.w.firstNetherPortalBuiltAt;f.p.inventory.flint=1;f.act({type:'ignite',portalId:r.portals[0].id});assert.equal(f.w.firstNetherPortalBuiltAt,stamp);
});

test('water collection removes the source, preserves its paid receipt and cannot be duplicated by a second miner',()=>{
  const f=fixture();clearFloor(f.r);f.p.inventory.bucket=1;
  const other=join(f.w,{id:'other',name:'另一矿工'},NOW);other.inventory.bucket=1;
  const source=f.r.tiles[44],receipt={claimed:true,rewardAmount:73,material:'stone',quantity:1};source.revealed={kind:'water',quantity:1,amount:73,collection:receipt};
  const balance=f.p.balance;
  f.act({type:'bucket',x:4,y:4,mode:'pour'});assert.equal(f.p.bucketContent,'water');assert.equal(source.revealed.kind,'empty');assert.deepEqual(source.revealed.collection,receipt);
  assert.throws(()=>act(f.w,other.id,{type:'bucket',x:4,y:4},f.at+1),/可见的水/);assert.equal(other.bucketContent,null);
  f.act({type:'bucket',x:5,y:4,mode:'collect'});assert.equal(f.p.bucketContent,null);assert.equal(f.r.tiles[45].revealed.kind,'water');
  assert.throws(()=>f.act({type:'bucket',x:4,y:4}),/可见的水/);
  f.act({type:'bucket',x:5,y:4});assert.equal(f.p.bucketContent,'water');assert.equal(f.r.tiles[45].revealed.kind,'empty');assert.equal(f.p.balance,balance);
});

test('only actually mining lava unlocks flint: arriving, inspecting and seeing a spill do not',()=>{
  const f=fixture('flint-lava'),r=regionAt(f,2);enterRegion(f,r);richMiner(f);r.pearlCount=5;
  const lava=r.tiles.find(t=>!t.scene&&t.outcome?.kind==='lava');assert.ok(lava,'natural third-layer lava exists in this seed');
  assert.ok(!recipes(f).includes('flint'));f.p.inventory.scope=1;
  f.act({type:'scope',x:lava.x,y:lava.y});assert.ok(!recipes(f).includes('flint'));assert.equal(f.p.progression.lavaFound,false);
  const nearby=r.tiles.find(t=>!t.scene&&!t.bedrock&&Math.abs(t.x-lava.x)+Math.abs(t.y-lava.y)===1&&t.outcome?.kind!=='lava');assert.ok(nearby);
  f.act({type:'mine',x:nearby.x,y:nearby.y,confirm:true});assert.ok(lava.lava,'nearby excavation reveals the lava spill');assert.ok(!recipes(f).includes('flint'));
  f.act({type:'mine',x:lava.x,y:lava.y,confirm:true});assert.equal(f.p.progression.lavaFound,true);assert.ok(recipes(f).includes('flint'));
  f.p.inventory.coal=3;f.act({type:'craft',item:'flint'});assert.equal(f.p.inventory.flint,1);assert.equal(f.p.inventory.coal,0);
});

test('the initial three recipes expand through personal discovery and true Nether entry; loot alone cannot unlock advanced tools',()=>{
  const f=fixture('recipes');
  assert.deepEqual(recipes(f),['wood_pickaxe','stone_pickaxe','torch']);
  Object.assign(f.p.inventory,{copper:9,iron:9,gold:9,diamond:9,ancient_debris:9,netherite_scrap:9,netherite_ingot:9,lapis:9});
  assert.deepEqual(recipes(f),['wood_pickaxe','stone_pickaxe','torch']);
  assert.throws(()=>f.act({type:'craft',item:'iron_pickaxe'}),/尚未解锁/);
  enterRegion(f,regionAt(f,1));assert.ok(recipes(f).includes('iron_pickaxe'));assert.ok(recipes(f).includes('bucket'));assert.ok(!recipes(f).includes('diamond_pickaxe'));
  enterRegion(f,regionAt(f,3));assert.ok(recipes(f).includes('diamond_pickaxe'));assert.ok(!recipes(f).includes('netherite_scrap'));assert.ok(!recipes(f).includes('flint'));
  const {portal}=firstPortal(f);f.act({type:'ignite',portalId:portal.id});f.act({type:'enter',portalId:portal.id});
  assert.equal(f.w.regions[f.p.regionId].dimension,'nether');assert.equal(f.p.progression.lavaFound,false);
  for(const id of ['flint','netherite_scrap','netherite_ingot','netherite_pickaxe'])assert.ok(recipes(f).includes(id),id);
  assert.equal(f.p.weaponUnlocked,true);assert.equal(f.p.enchantUnlocked,false);
  assert.ok(availableSupplyOffers(f.w,f.p).some(o=>o.tier==='nether'));
  assert.ok(!availableSupplyOffers(f.w,f.p).some(o=>o.tier==='end'));
});

test('recycling spends only the chosen material and creates same-tier coupons without cash, receipts or rewards',()=>{
  const f=fixture('recycle-tiers');
  const representatives={shallow:'dirt',middle:'moss',deep:'deepslate',nether:'netherrack',end:'endstone'};
  const original={balance:f.p.balance,totalEarned:f.p.totalEarned,totalLost:f.p.totalLost,mined:f.p.mined,events:structuredClone(f.p.balanceEvents)};
  for(const [tier,item]of Object.entries(representatives)){
    f.p.inventory[item]=9;f.act({type:'recycle',item,quantity:4});
    assert.equal(f.p.inventory[item],5);assert.equal(f.p.supplyCredits[tier],4);
    assert.equal(RECYCLE_MATERIALS[item].tier,tier);
  }
  assert.deepEqual({balance:f.p.balance,totalEarned:f.p.totalEarned,totalLost:f.p.totalLost,mined:f.p.mined,events:f.p.balanceEvents},original);
  assert.ok(!CATALOG.some(item=>/credit|coupon/.test(item.id)));
});

test('invalid recycling and insufficient or wrong-tier supplies preserve all assets atomically',()=>{
  const f=fixture('recycle-atomic');f.p.inventory.dirt=5;
  for(const action of [{type:'recycle',item:'dirt',quantity:6},{type:'recycle',item:'diamond',quantity:1},...[-1,0,.5,NaN,Infinity,10000,'2'].map(quantity=>({type:'recycle',item:'dirt',quantity}))]){
    const before=balances(f);assert.throws(()=>f.act(action));assert.deepEqual(balances(f),before);
  }
  f.p.supplyCredits.shallow=100;f.p.supplyCredits.middle=4;f.p.inventory.iron=2;enterRegion(f,regionAt(f,1));
  for(const action of [{type:'supply',offerId:'middle_iron',quantity:1},{type:'supply',offerId:'end_netherite',quantity:1},...[-1,0,.5,NaN,Infinity,51,'1'].map(quantity=>({type:'supply',offerId:'shallow_wood',quantity}))]){
    const before=balances(f);assert.throws(()=>f.act(action));assert.deepEqual(balances(f),before);
  }
  f.p.supplyCredits.middle=5;const cash=f.p.balance,shallow=f.p.supplyCredits.shallow,tools=f.p.tools.length;
  f.act({type:'supply',offerId:'middle_iron',quantity:1});assert.equal(f.p.supplyCredits.middle,0);assert.equal(f.p.supplyCredits.shallow,shallow);assert.equal(f.p.balance,cash);assert.equal(f.p.tools.length,tools+1);assert.equal(f.p.tools.at(-1).type,'iron_pickaxe');
  assert.equal(new Set(f.p.tools.map(tool=>tool.id)).size,f.p.tools.length);
});

test('zero tools remains playable when ordinary blocks, coupons, a recipe or affordable shop tools can recover a pick',()=>{
  for(const method of ['blocks','coupons','craft','shop']){
    const f=fixture(`zero-tools-${method}`);f.p.tools=[];f.p.equippedToolId=null;f.p.inventory={};f.p.balance=1;
    if(method==='blocks')f.p.inventory.dirt=3;
    if(method==='coupons')f.p.supplyCredits.shallow=3;
    if(method==='craft')f.p.inventory.stick=2;
    if(method==='shop')f.p.balance=CATALOG.find(offer=>offer.item==='wood_pickaxe').price+1;
    tick(f.w,f.at+=400);assert.equal(f.p.status,'active',method);assert.equal(view(f.w,f.p.id,f.at).progression.next.target,'recycle');
    if(method==='blocks')f.act({type:'recycle',item:'dirt',quantity:3});
    if(method==='blocks'||method==='coupons')f.act({type:'supply',offerId:'shallow_wood'});
    if(method==='craft')f.act({type:'craft',item:'wood_pickaxe'});
    if(method==='shop')f.act({type:'buy',item:'wood_pickaxe'});
    assert.equal(f.p.status,'active');assert.equal(f.p.tools.length,1);assert.equal(f.p.tools[0].type,'wood_pickaxe');
  }
  const f=fixture('zero-tools-no-path');f.p.tools=[];f.p.inventory={};f.p.balance=1;
  tick(f.w,NOW+400);assert.equal(f.p.status,'settled');assert.match(f.p.settlement.reason,/没有可用补给/);
});

test('the last pick can break into enough basic blocks for a real recycle-and-resupply continuation',()=>{
  const f=fixture('last-pick');safeMines(f.r);f.r.pearlCount=5;f.p.inventory={stone:2};f.p.balance=1;f.p.shield=10;
  f.p.tools=[{id:'last-pick',type:'wood_pickaxe',durability:1,maxDurability:2,enchants:{}}];f.p.equippedToolId='last-pick';
  f.act({type:'mine',x:0,y:0,confirm:true});assert.equal(f.p.tools.length,0);assert.equal(f.p.inventory.stone,3);assert.equal(f.p.status,'active');
  f.act({type:'recycle',item:'stone',quantity:3});f.act({type:'supply',offerId:'shallow_wood'});assert.equal(f.p.tools.length,1);assert.equal(f.p.status,'active');
});

test('the 5×6 recommendation expands after four active miners and excludes settled spectators from future pressure',()=>{
  const f=fixture('groups');
  for(let n=2;n<=9;n++){
    join(f.w,{id:`p${n}`,name:`矿工${n}`},NOW);
    const b=expansionBudget(f.w),group=Math.floor((n-1)/4);
    assert.equal(b.participants,n);assert.equal(b.recommendedDepth,5+group);assert.equal(b.recommendedWidth,6+group*2);assert.equal(b.recommendedRegions,b.recommendedDepth*b.recommendedWidth);
  }
  for(let n=2;n<=9;n++)f.w.players[`p${n}`].status='settled';
  assert.deepEqual(expansionBudget(f.w),{participants:1,recommendedDepth:5,recommendedWidth:6,recommendedRegions:30});
});

function occupiedGrid(f,width,depth){
  // Include the production start region; fill every position in one connected rectangle.
  for(let gy=0;gy<depth;gy++)for(let gx=0;gx<width;gx++)if(gx||gy)regionAt(f,gy,{gx,gy});
  return Object.values(f.w.regions).find(r=>r.gx===width-1&&r.gy===depth-1);
}
test('filling the recommended 5×6 area never creates a hard wall: the next guaranteed pearl opens an outside region',()=>{
  const f=fixture('soft-edge');richMiner(f);const r=occupiedGrid(f,6,5);enterRegion(f,r);safeMines(r);r.firstPearlAt=23;r.pearlAttempts=0;r.pearlCount=0;
  const before=Object.keys(f.w.regions).length;assert.equal(before,30);assert.equal(pearlPacing(f.w,r).factor,1);
  for(const t of r.tiles.filter(t=>!t.bedrock&&!t.scene).slice(0,23))f.act({type:'mine',x:t.x,y:t.y,confirm:true});
  assert.equal(r.pearlCount,1);assert.equal(Object.keys(f.w.regions).length,before+1);
  const discovery=f.w.regionDiscoveries.at(-1),created=f.w.regions[discovery.target.regionId];
  assert.ok(created.gx<0||created.gx>=6||created.gy>=5,'a new outside tile exists, not a rejected expansion');
});

test('over-budget and post-End exploration stretches the first-pearl interval but retains a reachable guarantee',()=>{
  for(const endUnlocked of [false,true]){
    const f=fixture(`over-budget-${endUnlocked}`);richMiner(f);const r=occupiedGrid(f,10,8);enterRegion(f,r);safeMines(r);r.firstPearlAt=23;r.pearlAttempts=0;r.pearlCount=0;f.w.endUnlocked=endUnlocked;
    const pacing=pearlPacing(f.w,r),eligible=r.tiles.filter(t=>!t.bedrock&&!t.scene);assert.ok(pacing.factor>1);assert.ok(pacing.firstAt>23);assert.ok(pacing.firstAt<=eligible.length);
    assert.ok(pacing.subsequentRate<.024);assert.ok(pacing.eligibilityRate<1);
    const before=Object.keys(f.w.regions).length;
    for(const t of eligible.slice(0,pacing.firstAt))f.act({type:'mine',x:t.x,y:t.y,confirm:true});
    assert.equal(r.pearlCount,1);assert.equal(r.pearlAttempts,pacing.firstAt);assert.equal(Object.keys(f.w.regions).length,before+1);
  }
});

test('End pearls reveal connected outer islands for every player and dragon victory still locks expansion',()=>{
  const f=fixture('end-outer-islands');richMiner(f);
  const r=regionAt(f,3,{dimension:'end',gx:0,gy:0});enterRegion(f,r);safeMines(r);
  f.w.endRegionId=r.id;f.w.endUnlocked=true;f.p.endUnlocked=true;r.firstPearlAt=10;r.pearlCount=0;r.pearlAttempts=0;
  join(f.w,{id:'observer',name:'外岛观察者'},f.at);
  const pacing=pearlPacing(f.w,r);assert.equal(pacing.factor,2);assert.equal(pacing.firstAt,20);
  for(const t of r.tiles.filter(t=>!t.bedrock&&!t.scene).slice(0,pacing.firstAt))f.act({type:'mine',x:t.x,y:t.y,confirm:true});
  const islands=Object.values(f.w.regions).filter(region=>region.dimension==='end');assert.equal(islands.length,2);
  const island=islands.find(region=>region.id!==r.id);assert.match(island.name,/外岛/);assert.equal(island.size,r.size);
  assert.equal(Math.abs(island.gx-r.gx)+Math.abs(island.gy-r.gy),1);
  const event=f.w.regionDiscoveries.at(-1);assert.equal(event.source.regionId,r.id);assert.equal(event.target.regionId,island.id);
  assert.ok(view(f.w,'observer',f.at).regionDiscoveries.some(discovery=>discovery.id===event.id),'a second player sees the same island discovery');
  f.act({type:'travel',regionId:island.id});assert.equal(f.p.regionId,island.id);
  safeMines(island);island.firstPearlAt=1;island.pearlCount=0;island.pearlAttempts=0;
  f.w.dragon.defeatedAt=f.at;f.w.postDragonTarget=100000;
  const count=Object.keys(f.w.regions).length;
  for(const t of island.tiles.filter(t=>!t.bedrock&&!t.scene).slice(0,3))f.act({type:'mine',x:t.x,y:t.y,confirm:true});
  assert.equal(Object.keys(f.w.regions).length,count);assert.equal(island.pearlCount,0);
});

test('twelve-eye schedules require 166–238 Nether excavations and never award an eye before 12 mines',()=>{
  for(let seed=0;seed<150;seed++){
    const f=fixture(`eyes-${seed}`),schedule=f.w.endGate.schedule;
    assert.equal(schedule.length,12);assert.ok(schedule[0]>=12&&schedule[0]<=18);assert.ok(schedule[11]>=166&&schedule[11]<=238);
    for(let i=1;i<schedule.length;i++)assert.ok(schedule[i]-schedule[i-1]>=14&&schedule[i]-schedule[i-1]<=20);
    assert.equal(f.w.endGate.eyes,0);assert.equal(f.w.endGate.netherExcavations,0);
  }
});

test('twelve eyes still require actual mining in three distinct Nether regions before the permanent End portal opens',()=>{
  let f;
  for(let seed=0;seed<100;seed++){const candidate=fixture(`three-nether-${seed}`);if(candidate.w.endGate.schedule[11]<=200){f=candidate;break;}}
  assert.ok(f);richMiner(f);const {portal}=firstPortal(f);f.act({type:'ignite',portalId:portal.id});f.act({type:'enter',portalId:portal.id});
  const first=f.w.regions[f.p.regionId],second=regionAt(f,2,{dimension:'nether',gx:1,gy:0}),third=regionAt(f,2,{dimension:'nether',gx:2,gy:0});
  for(const r of [first,second,third]){safeMines(r);r.pearlCount=5;}
  const endAt=f.w.endGate.schedule[11];let mines=0;
  for(const r of [first,second]){
    enterRegion(f,r);
    for(const t of r.tiles){if(mines>=endAt)break;f.act({type:'mine',x:t.x,y:t.y,confirm:true});mines++;if(mines<f.w.endGate.schedule[0])assert.equal(f.w.endGate.eyes,0,'actual early excavations do not award an eye');}
  }
  assert.equal(f.w.endGate.eyes,12);assert.equal(f.w.endGate.netherExcavations,endAt);assert.equal(f.p.eyeContribution,12);assert.equal(f.w.endGate.surveyedRegions.length,2);
  const stronghold=f.w.regions[f.w.endGate.portalRegionId],gate=stronghold.portals.find(p=>p.type==='end');enterRegion(f,stronghold);
  assert.throws(()=>f.act({type:'open_end',portalId:gate.id}),/实际开采3个不同下界矿区/);assert.equal(gate.active,false);assert.equal(f.w.endRegionId,null);
  enterRegion(f,third);assert.equal(f.w.endGate.surveyedRegions.length,2,'visiting a region does not count as surveying');
  f.act({type:'mine',x:0,y:0,confirm:true});assert.equal(f.w.endGate.surveyedRegions.length,3);assert.equal(f.w.endGate.eyes,12);
  enterRegion(f,stronghold);f.act({type:'open_end',portalId:gate.id});assert.equal(gate.active,true);assert.equal(f.w.endGate.opened,true);
  f.act({type:'enter',portalId:gate.id});assert.equal(f.w.regions[f.p.regionId].dimension,'end');assert.equal(f.p.endUnlocked,true);assert.equal(f.p.enchantUnlocked,true);
  f.p.inventory.netherite_ingot=1;view(f.w,f.p.id,f.at);assert.ok(availableSupplyOffers(f.w,f.p).some(o=>o.id==='end_netherite'));
});

test('existing active worlds without the policy marker retain legacy progression and paid state after migration',()=>{
  const f=fixture('legacy-marker');delete f.w.economyPolicyVersion;delete f.w.firstNetherPortalBuiltAt;
  f.w.schemaVersion=WORLD_SCHEMA_VERSION-1;f.r.generationVersion=7;delete f.r.geology;
  const state={rng:f.w.rng,balance:f.p.balance,inventory:structuredClone(f.p.inventory),tiles:structuredClone(f.r.tiles),endSchedule:[...f.w.endGate.schedule]};
  assert.equal(migrateWorld(f.w,NOW+100),true);assert.equal(isProgressionWorld(f.w),false);assert.equal(f.w.economyPolicyVersion,undefined);
  const legacyRecipes=RECIPES.filter(recipe=>!recipe.id.match(/_(helmet|chestplate|leggings|boots)$/));
  assert.deepEqual(view(f.w,f.p.id,NOW+100).recipes,legacyRecipes);
  assert.equal(view(f.w,f.p.id,NOW+100).progression,null);assert.equal(view(f.w,f.p.id,NOW+100).recycling.unlocked,false);
  assert.equal(permitsGeology(f.w,f.r,'lava'),true);assert.equal(permitsGeology(f.w,f.r,'obsidian'),true);
  assert.deepEqual({rng:f.w.rng,balance:f.p.balance,inventory:f.p.inventory,tiles:f.r.tiles,endSchedule:f.w.endGate.schedule},state);
  const before=balances(f);assert.throws(()=>f.act({type:'recycle',item:'stone',quantity:1}),/旧版规则/);assert.deepEqual(balances(f),before);
  assert.equal(migrateWorld(f.w,NOW+200),false);
});


function mineMaterial(f,depth,item,count=1){
  const r=regionAt(f,depth,{gx:200+depth});enterRegion(f,r);safeMines(r);r.pearlCount=5;
  for(const t of r.tiles.filter(t=>!t.bedrock&&!t.scene).slice(0,count)){t.material=item;f.act({type:'mine',x:t.x,y:t.y,confirm:true});}
  return r;
}
function originCounts(f,item){view(f.w,f.p.id,f.at);return Object.fromEntries(Object.entries(f.p.materialOrigins[item]||{}).filter(([,n])=>n>0));}

test('the same stone earns its actual mining-layer coupons, while carrying shallow stone downward never upgrades it',()=>{
  const f=fixture('origin-mining');richMiner(f);
  mineMaterial(f,0,'stone',3);assert.deepEqual(originCounts(f,'stone'),{shallow:3});
  const middle=regionAt(f,1);enterRegion(f,middle);assert.deepEqual(originCounts(f,'stone'),{shallow:3});
  mineMaterial(f,1,'stone',2);mineMaterial(f,3,'stone',2);
  assert.deepEqual(originCounts(f,'stone'),{shallow:3,middle:2,deep:2});
  const rows=view(f.w,f.p.id,f.at).recycling.materials.filter(row=>row.item==='stone');
  assert.deepEqual(rows.map(row=>[row.id,row.tier,row.available]),[['stone:shallow','shallow',3],['stone:middle','middle',2],['stone:deep','deep',2]]);
  const before=balances(f);
  assert.throws(()=>f.act({type:'recycle',item:'stone',tier:'end',quantity:1}),/来源的可回收方块不足/);assert.deepEqual(balances(f),before);
  assert.throws(()=>f.act({type:'recycle',item:'stone',tier:'deep',quantity:3}),/来源的可回收方块不足/);assert.deepEqual(balances(f),before);
  assert.throws(()=>f.act({type:'recycle',item:'stone',tier:'__proto__',quantity:1}),/来源无效/);assert.deepEqual(balances(f),before);
  f.act({type:'recycle',item:'stone',tier:'deep',quantity:2});
  assert.equal(f.p.supplyCredits.deep,2);assert.equal(f.p.supplyCredits.shallow,0);assert.deepEqual(originCounts(f,'stone'),{shallow:3,middle:2});
  f.act({type:'recycle',item:'stone',quantity:4});
  assert.equal(f.p.supplyCredits.shallow,3);assert.equal(f.p.supplyCredits.middle,1);assert.deepEqual(originCounts(f,'stone'),{middle:1});
  assert.equal(f.p.balance,before.balance);
});

test('unknown and shop-bought blocks use conservative origin instead of the current deep layer',()=>{
  const f=fixture('origin-import');enterRegion(f,regionAt(f,3));
  f.p.inventory.stone=3;assert.deepEqual(originCounts(f,'stone'),{shallow:3});
  f.act({type:'buy',item:'stone',quantity:2});assert.deepEqual(originCounts(f,'stone'),{shallow:5});
  assert.throws(()=>f.act({type:'recycle',item:'stone',tier:'deep',quantity:1}),/来源的可回收方块不足/);
  f.act({type:'recycle',item:'stone',quantity:5});assert.equal(f.p.supplyCredits.shallow,5);assert.equal(f.p.supplyCredits.deep,0);
});

test('crafting, placement/retrieval, escrow cancellation and cart round trips cannot mint higher-tier block coupons',()=>{
  const f=fixture('origin-transfers');richMiner(f);mineMaterial(f,0,'stone',4);const r=mineMaterial(f,3,'stone',4);
  assert.deepEqual(originCounts(f,'stone'),{shallow:4,deep:4});
  f.act({type:'craft',item:'stone_pickaxe'});assert.deepEqual(originCounts(f,'stone'),{shallow:2,deep:4});
  clearFloor(r);const beforeCash=f.p.balance;
  f.act({type:'place',item:'stone',x:4,y:4});f.act({type:'retrieve',x:4,y:4});
  assert.deepEqual(originCounts(f,'stone'),{shallow:2,deep:4});
  f.act({type:'list',item:'stone',quantity:1,price:59});f.act({type:'cancel',listingId:f.w.market[0].id});
  assert.deepEqual(originCounts(f,'stone'),{shallow:2,deep:4});
  // An existing freight line retains its saved cargo controls after upgrade.
  r.tiles[r.size].deployment={kind:'rail',ownerId:f.p.id};
  f.p.inventory.rail=2;f.p.inventory.minecart=1;f.act({type:'place',item:'rail',x:1,y:1});f.act({type:'place',item:'rail',x:2,y:1});f.act({type:'cart',mode:'place',x:1,y:1});
  const cart=r.carts[0],beforeCount=f.p.inventory.stone;
  for(let i=0;i<3;i++){
    f.act({type:'cart',mode:'load',cartId:cart.id,item:'stone',quantity:2});
    assert.equal(f.p.inventory.stone+cart.cargo.stone,beforeCount);
    f.act({type:'cart',mode:'unload',cartId:cart.id,item:'stone',quantity:2});
    assert.equal(f.p.inventory.stone,beforeCount);
    const ledger=originCounts(f,'stone');assert.ok((ledger.deep||0)<=4);assert.equal(Object.values(ledger).reduce((n,q)=>n+q,0),beforeCount);
  }
  const ledger=originCounts(f,'stone'),deep=ledger.deep||0,shallow=ledger.shallow||0;
  f.act({type:'recycle',item:'stone',quantity:beforeCount});
  assert.equal(f.p.supplyCredits.deep,deep);assert.equal(f.p.supplyCredits.shallow,shallow);assert.equal(f.p.supplyCredits.nether,0);assert.equal(f.p.supplyCredits.end,0);
  assert.equal(f.p.balance,beforeCash);
});

test('real HTTP+D1 retries and concurrent recycling/supply spend exactly once, and forged tiers cannot create credit',async()=>{
  const db=testDatabase();let origin;
  const server=createServer(async(req,res)=>{
    try{
      const chunks=[];for await(const chunk of req)chunks.push(chunk);
      const method=req.method||'GET',body=Buffer.concat(chunks).toString('utf8');
      const response=await handleGameRequest(new Request(origin+req.url,{method,headers:req.headers,...(method==='POST'?{body}:{})}),{DB:db},{now:NOW+5000});
      res.writeHead(response.status,Object.fromEntries(response.headers));res.end(await response.text());
    }catch(error){res.writeHead(500,{'content-type':'application/json'});res.end(JSON.stringify({error:error.message}));}
  });
  await new Promise(resolve=>server.listen(0,'127.0.0.1',resolve));origin=`http://127.0.0.1:${server.address().port}`;
  let cookie='';
  const request=async(action=null,requestId=crypto.randomUUID())=>{
    const response=await fetch(`${origin}/api/game?room=progression-http`,{method:action?'POST':'GET',headers:{...(cookie?{cookie}:{}),...(action?{'content-type':'application/json',origin}:{})},...(action?{body:JSON.stringify({room:'progression-http',action,requestId})}:{})});
    cookie=response.headers.get('set-cookie')?.split(';')[0]||cookie;
    return {status:response.status,data:await response.json()};
  };
  const assets=state=>({inventory:state.self.inventory,tools:state.self.tools.map(t=>({id:t.id,type:t.type,rawDurability:t.rawDurability})),balance:state.self.balance,totalEarned:state.self.totalEarned,totalLost:state.self.totalLost,credits:state.recycling.balances,materials:state.recycling.materials});
  try{
    assert.equal((await request()).status,200);
    const joined=await request({type:'join',name:'重试矿工'});assert.equal(joined.status,200,joined.data.error);assert.equal(joined.data.state.world.economyVersion,'2.7.1');
    // Obtain real stock through the production shop; never inject inventory or receipts.
    const purchased=await request({type:'buy',item:'stone',quantity:9});assert.equal(purchased.status,200,purchased.data.error);
    const normalized=(await request()).data.state,before=assets(normalized),toolCount=normalized.self.tools.length;
    assert.equal(normalized.self.inventory.stone,9);assert.equal(normalized.recycling.materials.find(row=>row.id==='stone:shallow').available,9);
    const recycle={type:'recycle',item:'stone',tier:'shallow',quantity:3},id='recycle-exactly-once';
    const repeated=await Promise.all([request(recycle,id),request(recycle,id)]);
    assert.ok(repeated.every(r=>r.status===200),JSON.stringify(repeated.map(r=>r.data.error)));
    assert.equal(repeated.filter(r=>r.data.repeated).length,1);
    const third=await request(recycle,id);assert.equal(third.status,200);assert.equal(third.data.repeated,true);
    assert.equal(third.data.state.self.inventory.stone,6);assert.equal(third.data.state.recycling.balances.find(b=>b.tier==='shallow').credits,3);
    assert.equal(third.data.state.self.balance,before.balance);assert.equal(third.data.state.self.tools.length,toolCount);
    const afterRecycle=assets((await request()).data.state);
    const forged=await request({type:'recycle',item:'stone',tier:'deep',quantity:3,materialOrigins:{stone:{deep:999}},supplyCredits:{deep:999}});
    assert.equal(forged.status,400);assert.deepEqual(assets(forged.data.state),afterRecycle);
    const collision=await request({...recycle,tier:'deep'},id);assert.equal(collision.status,409);assert.deepEqual(assets(collision.data.state),afterRecycle);
    const supply={type:'supply',offerId:'shallow_wood',quantity:1},supplyId='supply-exactly-once';
    const supplied=await Promise.all([request(supply,supplyId),request(supply,supplyId)]);
    assert.ok(supplied.every(r=>r.status===200));assert.equal(supplied.filter(r=>r.data.repeated).length,1);
    const again=await request(supply,supplyId);assert.equal(again.data.repeated,true);
    assert.equal(again.data.state.self.tools.length,toolCount+1);assert.equal(again.data.state.recycling.balances.find(b=>b.tier==='shallow').credits,0);
    // Distinct concurrent actions compete for six physical stones, then four coupons.
    const recycleRace=await Promise.all([request({...recycle,quantity:4},'recycle-race-first'),request({...recycle,quantity:4},'recycle-race-second')]);
    assert.deepEqual(recycleRace.map(r=>r.status).sort(),[200,400]);
    const supplyRace=await Promise.all([request(supply,'supply-race-first'),request(supply,'supply-race-second')]);
    assert.deepEqual(supplyRace.map(r=>r.status).sort(),[200,400]);
    const final=(await request()).data.state;
    assert.equal(final.self.inventory.stone,2);assert.equal(final.self.tools.length,toolCount+2);
    assert.equal(final.recycling.balances.find(b=>b.tier==='shallow').credits,1);
    assert.equal(final.self.balance,before.balance);assert.equal(final.self.totalEarned,before.totalEarned);assert.equal(final.self.totalLost,before.totalLost);
    assert.equal(new Set(final.self.tools.map(t=>t.id)).size,final.self.tools.length);
    for(const tier of ['middle','deep','nether','end'])assert.ok(!final.recycling.balances.some(b=>b.tier===tier&&b.credits>0));
  }finally{
    await new Promise(resolve=>{server.close(resolve);server.closeAllConnections();});db.close();
  }
});
