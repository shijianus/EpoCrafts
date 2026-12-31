import test from 'node:test';
import assert from 'node:assert/strict';
import {createWorld,join,act,tick,view,migrateWorld} from './helpers/legacy-engine.mjs';
import {VERSION,WORLD_SCHEMA_VERSION,ORDINARY_MATERIALS} from '../game/config.mjs';
import {testDatabase} from './d1-fixture.mjs';
import {createRoom,loadRoom} from '../game/storage.mjs';
import {handleGameRequest} from '../game/http.mjs';

const NOW=Date.UTC(2026,10,22,12);
const clone=v=>JSON.parse(JSON.stringify(v));
const valid=new Set(ORDINARY_MATERIALS);

function joinExplorer(seed){
  const world=createWorld({now:NOW,seed,id:`uniform-${seed}`});
  join(world,{id:'explorer',name:'材质验收员'},NOW);
  const player=world.players.explorer;
  player.balance=1_000_000;
  player.tools=[{id:'durable-test-pick',type:'diamond_pickaxe',durability:1000,maxDurability:1000,enchants:{}}];
  player.equippedToolId=player.tools[0].id;
  return {world,player,at:NOW};
}
function assertFreshRegion(r){
  assert.equal(r.tiles.length,100);
  assert.equal(r.dug,0);
  assert.ok(r.tiles.every(t=>t.dug===!!t.scene&&t.revealed===null),'only real immutable structure floors may start open');
  assert.equal(r.total,r.tiles.filter(t=>!t.bedrock&&!t.scene).length);
  if(r.dimension!=='overworld'||r.depth<2)assert.ok(r.tiles.every(t=>!t.bedrock),'bedrock belongs only to deep overworld');
  assert.ok(r.tiles.filter(t=>!t.bedrock&&!t.scene).every(t=>t.outcome&&!['chest','creeper'].includes(t.outcome.kind)),'chests require maps and creepers are regional encounters');
}
function forcePearlDraw(world){
  const next=x=>{x^=x<<13;x^=x>>>17;x^=x<<5;return x>>>0;};
  let seed=world.rng;
  while(!(next(seed)/2**32>.35&&next(next(seed))/2**32<.03))seed=next(seed);
  world.rng=seed;
}
function expand(fixture,times){
  const {world,player}=fixture;
  for(let i=0;i<times;i++){
    const from=world.regions[player.regionId];
    // Force the scheduled first drop, while exercising the real mine -> expand ->
    // free-travel path. Other hidden cells remain generated and can be inspected.
    from.pearlCount=0;from.pearlAttempts=0;from.firstPearlAt=1;from.lavaFields=[];
    const tile=from.tiles.find(t=>!t.dug&&!t.bedrock&&!t.portal);
    tile.outcome={kind:'stick',quantity:1,amount:0};tile.secondaryTnt=null;tile.bonusItems=[];forcePearlDraw(world);
    fixture.at+=1000;
    act(world,player.id,{type:'mine',x:tile.x,y:tile.y,confirm:true},fixture.at);
    const next=tile.revealed.collection.bonusPearl;
    assert.ok(next);assert.equal(player.regionId,from.id,'pearl must never teleport');
    const destination=world.regions[next.regionId];
    assertFreshRegion(destination);
    if(next.endPortalDiscovered)assertFreshRegion(world.regions[world.endRegionId]);
    while(player.regionId!==destination.id){
      const here=world.regions[player.regionId];
      const gx=here.gx+Math.sign(destination.gx-here.gx),gy=here.gy+Math.sign(destination.gy-here.gy);
      const step=Object.values(world.regions).find(r=>r.dimension===here.dimension&&r.gx===gx&&r.gy===gy);
      assert.ok(step,'automatic extension remains connected');
      act(world,player.id,{type:'travel',regionId:step.id},++fixture.at);
    }
  }
}
function enterFirstNether(fixture){
  const {world,player}=fixture;
  if(world.regions[player.regionId].dimension==='end')act(world,player.id,{type:'return'},++fixture.at);
  // Build in the original ordinary region; immutable architecture is never cleared.
  if(player.regionId!==world.startRegionId)act(world,player.id,{type:'travel',regionId:world.startRegionId},++fixture.at);
  const r=world.regions[player.regionId];
  // A prepared cleared footprint isolates material generation from the mining economy.
  for(const t of r.tiles)if(t.x<3&&t.y<4)Object.assign(t,{dug:true,bedrock:false,material:r.material,outcome:null,torch:null,trap:null,lava:null,portal:null,revealed:{kind:'empty',amount:0}});
  player.portalUnlocked=true;player.inventory.obsidian=10;player.inventory.flint=1;
  act(world,player.id,{type:'portal',x:0,y:0,width:3,height:4},++fixture.at);
  const portal=r.portals.at(-1);
  act(world,player.id,{type:'ignite',portalId:portal.id},++fixture.at);
  act(world,player.id,{type:'enter',portalId:portal.id},++fixture.at);
  assertFreshRegion(world.regions[player.regionId]);
}
function enterFirstEnd(fixture){
  const {world,player}=fixture,r=world.regions[player.regionId];
  assert.equal(r.dimension,'nether');r.pearlCount=5;r.lavaFields=[];player.shield=1000;
  while(world.endGate.eyes<12){
    const t=r.tiles.find(t=>!t.dug&&!t.bedrock&&!t.scene);
    assert.ok(t,'one Nether region contains enough eligible excavations for all twelve eyes');
    Object.assign(t,{outcome:{kind:'stick',quantity:1,amount:0},secondaryTnt:null,bonusItems:[],lava:null});
    fixture.at+=1000;act(world,player.id,{type:'mine',x:t.x,y:t.y,confirm:true},fixture.at);
  }
  act(world,player.id,{type:'return'},++fixture.at);
  act(world,player.id,{type:'travel',regionId:world.endGate.portalRegionId},++fixture.at);
  const portal=world.regions[player.regionId].portals.find(p=>p.type==='end');
  act(world,player.id,{type:'open_end',portalId:portal.id},++fixture.at);
  act(world,player.id,{type:'enter',portalId:portal.id},++fixture.at);
  assertFreshRegion(world.regions[player.regionId]);
}
function assertRegionUniform(r){
  assert.ok(valid.has(r.material),`${r.id} has a recognized regional material`);
  const ordinary=r.tiles.filter(t=>!t.bedrock&&!t.materialOverride);
  assert.ok(ordinary.length>0);
  assert.deepEqual([...new Set(ordinary.map(t=>t.material))],[r.material],`${r.id} is one ordinary material`);
  for(const t of r.tiles.filter(t=>t.bedrock))assert.equal(t.material,'bedrock');
  if(r.biome.id==='deep_dark'||r.structure?.id==='ancient_city')assert.equal(r.material,'sculk');
}

function createLegacyFixture(seed=47){
  const f=joinExplorer(seed);expand(f,22);enterFirstNether(f);expand(f,4);
  const {world,player}=f;
  // This fixture represents the old Nether-unlocked enchanting entitlement.
  player.enchantUnlocked=true;
  world.schemaVersion=2;
  for(const r of Object.values(world.regions)){
    delete r.material;
    if(r.biome.id==='deep_dark')r.biome.materials=['sculk','stone','deepslate'];
    const oldChoices=r.id===world.startRegionId?['dirt','sand','red_sand','stone']:r.biome.materials;
    for(let i=0;i<r.tiles.length;i++){
      const t=r.tiles[i];delete t.materialOverride;
      if(!t.bedrock)t.material=oldChoices[i%oldChoices.length];
    }
  }
  const start=world.regions[world.startRegionId];
  const [opened,closed]=start.tiles.filter(t=>!t.bedrock).slice(0,2);
  opened.material='obsidian';opened.dug=true;opened.outcome=null;opened.revealed={kind:'empty',name:'已开采黑曜石',amount:0,by:'材质验收员',at:NOW+17};
  closed.material='obsidian';closed.dug=false;closed.outcome={kind:'empty',quantity:0,amount:0};closed.revealed=null;
  const history=start.tiles.find(t=>!t.bedrock&&t!==opened&&t!==closed);
  history.dug=true;history.outcome=null;history.revealed={kind:'gold',quantity:2,amount:573,by:'材质验收员',at:NOW+7};
  history.torch={count:3,level:'orange',color:'orange',placedAt:NOW+8,ownerName:'材质验收员'};
  player.balance=8127;player.inventory.stick=19;player.inventory.iron=13;player.inventory.stone=7;player.inventory.dirt=11;
  player.mined=23;player.level=3;player.xp=339;player.levelUnlocked=true;
  player.mapTarget={regionId:start.id,x:closed.x,y:closed.y,createdAt:NOW+11};
  player.scans[`${start.id}:${closed.x}:${closed.y}`]={kind:'empty',name:'矿物碎屑',at:NOW+12};
  world.market=[{id:'migration-order',item:'coal',name:'煤炭',quantity:3,price:47,sellerId:player.id,sellerName:player.name,createdAt:NOW+15,tools:null}];
  world.settlements=[{id:'migration-past',playerId:'former',name:'老矿工',amount:4639,at:NOW+16,reason:'主动提前退出',mined:91,level:4,totalEarned:7347,totalLost:2708}];
  return {...f,obsidian:[{regionId:start.id,x:opened.x,y:opened.y},{regionId:start.id,x:closed.x,y:closed.y}]};
}
function immutableProjection(world){
  const copy=clone(world);delete copy.schemaVersion;
  for(const r of Object.values(copy.regions)){
    delete r.material;
    for(const t of r.tiles){delete t.material;delete t.materialOverride;if(!t.secondaryTnt)delete t.secondaryTnt;}
  }
  return copy;
}

test('v2.5 always starts with one stone-only region across 200 world seeds',()=>{
  assert.equal(VERSION,'3.0.1');assert.equal(WORLD_SCHEMA_VERSION,11);
  for(let seed=1;seed<=200;seed++){
    const w=createWorld({now:NOW,seed,id:`start-${seed}`});
    assert.equal(w.schemaVersion,WORLD_SCHEMA_VERSION);
    const r=w.regions[w.startRegionId];assert.equal(r.material,'stone');assertRegionUniform(r);
    assertFreshRegion(r);assert.equal(r.total,100);
    const v=view(w,null,NOW);assert.equal(v.region.material,'stone');assert.equal(v.regions[0].material,'stone');
  }
});

test('real pearl and portal generation keeps every area uniform across depths, dimensions and 40 seeds',()=>{
  const observed={materials:new Set(),biomes:new Set(),dimensions:new Set(),depths:new Set()};
  let checked=0;
  for(let seed=1;seed<=40;seed++){
    const f=joinExplorer(seed);expand(f,26);enterFirstNether(f);expand(f,12);enterFirstEnd(f);
    const {world}=f;
    for(const r of Object.values(world.regions)){
      assertRegionUniform(r);checked++;
      observed.materials.add(r.material);observed.biomes.add(r.biome.id);observed.dimensions.add(r.dimension);
      if(r.dimension==='overworld')observed.depths.add(r.depth);
      const kinds=new Set(r.tiles.filter(t=>t.outcome).map(t=>t.outcome.kind));
      assert.ok(kinds.size>=3,'uniform walls retain independent hidden rewards and hazards');
    }
    const publicView=view(world,f.player.id,f.at);
    for(const summary of publicView.regions)assert.equal(summary.material,world.regions[summary.id].material);
  }
  assert.ok(checked>=1500);
  assert.deepEqual([...observed.dimensions].sort(),['end','nether','overworld']);
  assert.ok(observed.depths.has(0)&&observed.depths.has(1)&&[...observed.depths].some(d=>d>=5));
  for(const id of ['deep_dark','lush_caves','dripstone_caves','nether_wastes','crimson_forest','warped_forest','soul_sand_valley','basalt_deltas'])assert.ok(observed.biomes.has(id),`covered ${id}`);
  assert.ok(observed.materials.size>=12,'materials still vary between regions');
});

test('schema-2 migration preserves all outcomes, coordinates, economic state, progress and RNG exactly',()=>{
  const f=createLegacyFixture(),before=clone(f.world),projection=immutableProjection(f.world);
  assert.equal(migrateWorld(f.world),true);
  assert.equal(f.world.schemaVersion,WORLD_SCHEMA_VERSION);
  assert.deepEqual(immutableProjection(f.world),projection);
  assert.equal(f.world.rng,before.rng);assert.equal(f.world.sequence,before.sequence);
  assert.deepEqual(f.world.players,before.players);assert.deepEqual(f.world.market,before.market);assert.deepEqual(f.world.settlements,before.settlements);
  assert.equal(f.world.regions[f.world.startRegionId].material,'stone');
  for(const r of Object.values(f.world.regions))assertRegionUniform(r);
  for(const t of f.obsidian){
    const after=f.world.regions[t.regionId].tiles.find(v=>v.x===t.x&&v.y===t.y);
    assert.equal(after.material,'obsidian');assert.equal(after.materialOverride,'obsidian');
    const original=before.regions[t.regionId].tiles.find(v=>v.x===t.x&&v.y===t.y);
    assert.equal(after.dug,original.dug);assert.deepEqual(after.outcome,original.outcome);assert.deepEqual(after.revealed,original.revealed);
  }
  const once=clone(f.world);assert.equal(migrateWorld(f.world),false);assert.deepEqual(f.world,once);
});

test('tick and direct view both migrate old ended rounds without restarting or changing settlement money',()=>{
  const legacy=createLegacyFixture(91).world;legacy.status='ended';legacy.endedAt=NOW+40;legacy.endReason='既有结算';
  const fromTick=clone(legacy),fromView=clone(legacy),before=immutableProjection(legacy);
  tick(fromTick,NOW+50);
  const publicState=view(fromView,null,NOW+50);
  assert.equal(fromTick.schemaVersion,WORLD_SCHEMA_VERSION);assert.equal(fromView.schemaVersion,WORLD_SCHEMA_VERSION);
  assert.equal(publicState.region.material,'stone');assert.equal(publicState.world.status,'ended');assert.equal(publicState.world.endReason,'既有结算');
  assert.deepEqual(immutableProjection(fromTick),before);assert.deepEqual(immutableProjection(fromView),before);
  assert.deepEqual(fromTick,fromView);
  const once=clone(fromTick);tick(fromTick,NOW+50);view(fromTick,null,NOW+50);assert.deepEqual(fromTick,once);
});

test('new water-lava obsidian remains an explicit local exception and yields one block',()=>{
  const {world,player}=joinExplorer(9),r=world.regions[player.regionId];
  const t=r.tiles.find(t=>!t.bedrock&&!t.dug);t.outcome={kind:'lava',amount:100,burnDamage:1,burnSteps:3};t.lava={sourceId:'conversion-test',warning:true};
  r.lavaFields=[{id:'conversion-test',x:t.x,y:t.y,cells:[t.y*r.size+t.x],revealed:true,base:clone(t.outcome)}];
  player.inventory.bucket=1;player.bucketContent='water';
  act(world,player.id,{type:'bucket',mode:'pour',x:t.x,y:t.y},NOW+100);
  assert.equal(t.material,'obsidian');assert.equal(t.materialOverride,'obsidian');assertRegionUniform(r);
  const result=view(world,player.id,NOW+100).region.tiles.find(v=>v.x===t.x&&v.y===t.y);
  assert.equal(result.materialOverride,'obsidian');
  const before=player.inventory.obsidian||0;
  act(world,player.id,{type:'mine',x:t.x,y:t.y,confirm:true},NOW+1000);
  assert.equal(player.inventory.obsidian,before+1);assert.equal(r.material,'stone');
});


test('the public GET persists the schema-2 upgrade through D1 and subsequent reloads stay uniform',async()=>{
  const db=testDatabase();
  try{
    const legacy=createLegacyFixture(133).world;
    await createRoom(db,'material-migration',legacy,NOW);
    const before=await loadRoom(db,'material-migration');
    const response=await handleGameRequest(new Request('https://game.example/api/game?room=material-migration'),{DB:db},{now:NOW+1000});
    assert.equal(response.status,200);const data=await response.json();
    assert.equal(data.state.version,VERSION);assert.equal(data.state.region.material,'stone');
    const after=await loadRoom(db,'material-migration');
    assert.equal(after.world.schemaVersion,WORLD_SCHEMA_VERSION);assert.equal(after.world.id,before.world.id);
    assert.equal(after.version,before.version+1);
    assert.deepEqual(after.world.players,before.world.players);
    assert.equal(after.world.rng,before.world.rng);
    assert.deepEqual(after.world.market,before.world.market);assert.deepEqual(after.world.settlements,before.world.settlements);
    for(const r of Object.values(after.world.regions))assertRegionUniform(r);
    const left=immutableProjection(before.world),right=immutableProjection(after.world);delete left.revision;delete right.revision;assert.deepEqual(right,left);
    const second=await handleGameRequest(new Request('https://game.example/api/game?room=material-migration'),{DB:db},{now:NOW+1001});
    assert.equal(second.status,200);assert.equal((await second.json()).state.region.material,'stone');
    const reloaded=await loadRoom(db,'material-migration');assert.equal(reloaded.version,after.version);assert.deepEqual(reloaded.world,after.world);
  }finally{db.close();}
});
