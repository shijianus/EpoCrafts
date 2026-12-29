import test from 'node:test';
import assert from 'node:assert/strict';
import {createWorld,join,act,tick,view,migrateWorld,generateRegion} from './helpers/legacy-engine.mjs';
import {STRUCTURES,PICKS,BIOMES,AMETHYST_REGROW_MS,DAY,WORLD_SCHEMA_VERSION} from '../game/config.mjs';
import {createStructureScene} from '../game/structures.mjs';
import {layerRewardScale} from '../game/economy.mjs';
import {testDatabase} from './d1-fixture.mjs';
import {loadRoom,saveRoom} from '../game/storage.mjs';
import {handleGameRequest} from '../game/http.mjs';
const NOW=Date.UTC(2026,10,23,12),copy=structuredClone;
const definition=id=>STRUCTURES.find(s=>s.id===id);
function equip(p,type='diamond_pickaxe',durability=PICKS[type].durability){const t={id:`tool-${type}`,type,durability,maxDurability:durability,enchants:{},durabilityVersion:6};p.tools=[t,{id:'spare',type:'iron_pickaxe',durability:2,maxDurability:2,enchants:{},durabilityVersion:6}];p.equippedToolId=t.id;return t;}
function fixture(seed=2401){const w=createWorld({now:NOW,seed,id:`v24-${seed}`});const p=join(w,{id:'alice',name:'深矿阿矿'},NOW);p.balance=1_000_000;p.shield=1000;equip(p,'diamond_pickaxe',1000);return {w,p,r:w.regions[p.regionId]};}
function region(f,id,{dimension='overworld',stratum=definition(id)?.strata[0]||'middle',depth=stratum==='shallow'?0:stratum==='middle'?1:2,gx=1,gy=depth}={}){return generateRegion(f.w,{dimension,gx,gy,depth,forceStratum:stratum,forceStructure:id?definition(id):false},NOW);}
function safe(r){r.pearlCount=5;r.lavaFields=[];r.monsters=[];r.nextSpawnAt=NOW+DAY;for(const t of r.tiles)if(!t.dug&&!t.bedrock){t.outcome={kind:'stick',quantity:1,amount:0};t.secondaryTnt=null;t.bonusItems=[];}return r;}
function dig(f,r,t,at=NOW+1000){f.p.regionId=r.id;return act(f.w,f.p.id,{type:'mine',x:t.x,y:t.y,confirm:true},at);}
const ordinary=r=>r.tiles.filter(t=>!t.dug&&!t.bedrock&&!t.scene);
const hazard=r=>{const direct=r.tnt+r.lava+r.web;return direct+(1-direct)*(1-(1-r.oreTnt)*(1-r.creeper));};

test('all seven structures have real immutable architectural floors matching their geological bands',()=>{
 const f=fixture();assert.equal(Object.keys(f.w.regions).length,1);assert.equal(f.r.tiles.filter(t=>!t.dug).length,100);
 for(const def of STRUCTURES){const r=region(f,def.id);assert.equal(r.material,def.materials[0]);assert.equal(r.structure.id,def.id);assert.ok(def.strata.includes(r.stratum));assert.equal(r.tiles.length,100);assert.equal(r.dug,0);assert.equal(r.total,r.tiles.filter(t=>!t.bedrock&&!t.scene).length);
 const layout=createStructureScene(def.id,10,NOW,r.layoutSeed);assert.ok(layout.length>=8);for(const s of layout){const t=r.tiles[s.y*10+s.x],expected=copy(s.scene);if(expected.kind==='minecart'||expected.decoration==='minecart'){expected.kind='rail';delete expected.decoration;assert.ok(r.carts.some(c=>c.x===s.x&&c.y===s.y));}assert.deepEqual(t.scene,expected);assert.equal(t.dug,true);assert.equal(t.outcome,null);assert.equal(t.revealed,null);}
 const publicRegion=view(f.w,null,NOW).worldRegions.find(v=>v.id===r.id);assert.equal(Object.hasOwn(publicRegion.structure,'bonus'),false);assert.equal(Object.hasOwn(publicRegion.risk,'rewardMultiplier'),false);
 }
});

test('structure discovery cadence exposes new architectural types at matching depths without adding arrival holes',()=>{
 const f=fixture();const shallow=region(f,null,{stratum:'shallow',depth:0});assert.equal(shallow.structure,null);
 const seen=new Set();for(let i=0;i<4;i++){const r=generateRegion(f.w,{gx:i+2,gy:1,depth:1,forceStratum:'middle'},NOW);seen.add(r.structure.id);}
 for(const id of ['mineshaft','trial_chamber','amethyst_geode','dungeon'])assert.ok(seen.has(id));
 const trail=generateRegion(f.w,{gx:2,gy:0,depth:0},NOW);assert.equal(trail.structure.id,'trail_ruins');
});

test('trial chambers enrich copper and tuff, mines enrich coal, geodes enrich calcite basalt and amethyst',()=>{
 const totals={};for(const id of ['trial_chamber','mineshaft','amethyst_geode']){let rich=0,n=0;const keys=id==='trial_chamber'?['copper','copper_block','tuff']:id==='mineshaft'?['coal']:['amethyst','amethyst_block','calcite','smooth_basalt'];
 for(let seed=1;seed<=40;seed++){const f=fixture(seed),r=region(f,id);for(const t of ordinary(r)){if(['tnt','lava','web','water','poison_pot','swamp','pointed_dripstone','glow_berries'].includes(t.outcome.kind))continue;n++;if(keys.includes(t.outcome.kind))rich++;}}
 totals[id]=rich/n;assert.ok(rich/n>(id==='mineshaft'?.35:.45),`${id}: ${rich/n}`);
 }assert.ok(totals.amethyst_geode>.5);
});

test('special structures are more hazardous than plain peers and remain below the next ordinary layer',()=>{
 for(const stratum of ['shallow','middle','deep']){const f=fixture();const plain=region(f,null,{stratum}),base=hazard(view(f.w,null,NOW).worldRegions.find(r=>r.id===plain.id).risk);
 const next=stratum==='shallow'?'middle':'deep',n=region(f,null,{stratum:next,gx:9});const nextBudget=hazard(view(f.w,null,NOW).worldRegions.find(r=>r.id===n.id).risk);
 for(const def of STRUCTURES.filter(s=>s.strata.includes(stratum))){const r=region(f,def.id,{stratum,gx:2});const risk=view(f.w,null,NOW).worldRegions.find(v=>v.id===r.id).risk;const value=hazard(risk);assert.ok(value>base,def.id);if(stratum!=='deep')assert.ok(value<nextBudget,`${def.id} must stay below ${next}`);}
 }
 const f=fixture(),geode=region(f,'amethyst_geode'),trial=region(f,'trial_chamber');const regions=view(f.w,null,NOW).worldRegions;assert.ok(hazard(regions.find(r=>r.id===trial.id).risk)>hazard(regions.find(r=>r.id===geode.id).risk));
});

test('trail ruins yield functional extras substantially more often without generating independent chests',()=>{
 let bonus=0,eligible=0;for(let seed=1;seed<=40;seed++){const f=fixture(seed),r=region(f,'trail_ruins');for(const t of ordinary(r)){assert.notEqual(t.outcome.kind,'chest');if(!['tnt','lava','web','water','poison_pot','swamp','pointed_dripstone','glow_berries'].includes(t.outcome.kind)){eligible++;if(t.bonusItems.length)bonus++;}}}assert.ok(bonus/eligible>.45&&bonus/eligible<.59);
});

test('maps retain inventory when no discovered structure can be detected, and target only its ordinary cells',()=>{
 const f=fixture();f.p.inventory.map=2;const before=copy(f.p.inventory);assert.throws(()=>act(f.w,f.p.id,{type:'map'},NOW+10),/地图所指区域超过可探测区域/);assert.deepEqual(f.p.inventory,before);
 region(f,'trail_ruins',{gx:20,gy:0,stratum:'shallow'});region(f,'mineshaft',{dimension:'nether',stratum:'nether',gx:0,gy:0});
 assert.throws(()=>act(f.w,f.p.id,{type:'map'},NOW+15),/地图所指区域超过可探测区域/);assert.deepEqual(f.p.inventory,before);
 region(f,null,{stratum:'middle',gx:0,gy:1});const r=region(f,'mineshaft');act(f.w,f.p.id,{type:'map'},NOW+20);assert.equal(f.p.mapTarget.regionId,r.id);assert.equal(f.p.inventory.map,1);const t=r.tiles[f.p.mapTarget.y*10+f.p.mapTarget.x];assert.ok(!t.scene&&!t.dug);assert.ok(!view(f.w,null,NOW).worldRegions.find(v=>v.id===r.id).tiles.some(t=>t.mapTarget));
 safe(r);dig(f,r,t);assert.equal(t.revealed.kind,'chest');assert.equal(f.p.mapTarget,null);
});

test('rail and support scenery cannot be mined and survives torch placement, liquid spread and portal rejection',()=>{
 const f=fixture(),r=safe(region(f,'mineshaft'));f.p.regionId=r.id;const t=r.tiles.find(t=>t.scene?.kind==='rail'),before=copy(t.scene),tool=copy(f.p.tools);assert.throws(()=>dig(f,r,t),/基础场景/);assert.deepEqual(f.p.tools,tool);
 f.p.inventory.torch=2;assert.throws(()=>act(f.w,f.p.id,{type:'torch',x:t.x,y:t.y},NOW+1100),/铁轨/);assert.deepEqual(t.scene,before);assert.ok(!t.torch);
 f.p.inventory.bucket=1;f.p.bucketContent='lava';assert.throws(()=>act(f.w,f.p.id,{type:'bucket',mode:'pour',x:t.x,y:t.y},NOW+1200),/不能被液体覆盖/);assert.equal(f.p.bucketContent,'lava');
 f.p.portalUnlocked=true;f.p.inventory.obsidian=100;assert.throws(()=>act(f.w,f.p.id,{type:'portal',x:0,y:3,width:3,height:4},NOW+1300));assert.deepEqual(t.scene,before);
 const source=r.tiles.find(x=>!x.scene&&x.y===3);source.outcome={kind:'lava',amount:100,burnDamage:10,burnSteps:2};delete r.lavaFields;dig(f,r,source,NOW+2000);for(const floor of r.tiles.filter(t=>t.scene)){assert.equal(floor.lava,null);assert.ok(!r.lavaFields.some(field=>field.cells.includes(floor.y*10+floor.x)));}
});

test('budding amethyst rejects all covering actions and regrows a single shared harvest every three minutes',()=>{
 const f=fixture(),r=region(f,'amethyst_geode');f.p.regionId=r.id;f.p.inventory={torch:2,obsidian:50,bucket:1,trap1:1};f.p.bucketContent='water';const t=r.tiles.find(t=>t.scene?.renewable),before=copy(t.scene);
 for(const a of [{type:'mine',confirm:true},{type:'torch'},{type:'obsidian'},{type:'bucket',mode:'pour'},{type:'trap',tier:1}])assert.throws(()=>act(f.w,f.p.id,{...a,x:t.x,y:t.y},NOW+10));assert.deepEqual(t.scene,before);
 act(f.w,f.p.id,{type:'harvest',x:t.x,y:t.y},NOW+100);const n=f.p.inventory.amethyst,balance=f.p.balance;assert.ok(n>=1&&n<=3);assert.equal(f.p.inventory.amethyst_cluster,1);assert.throws(()=>act(f.w,f.p.id,{type:'harvest',x:t.x,y:t.y},NOW+101),/正在生长/);assert.equal(f.p.inventory.amethyst,n);
 assert.equal(view(f.w,f.p.id,NOW+100+AMETHYST_REGROW_MS).region.tiles[t.y*10+t.x].scene.ready,true);
 act(f.w,f.p.id,{type:'harvest',x:t.x,y:t.y},NOW+100+AMETHYST_REGROW_MS);assert.equal(f.p.inventory.amethyst_cluster,2);assert.equal(f.p.balance,balance);assert.equal(t.scene.harvests,2);assert.ok(t.scene.protected);
});

test('wood stone and copper picks have exact new shallow and middle capacities',()=>{
 for(const [type,stratum,uses]of [['wood_pickaxe','shallow',2],['stone_pickaxe','shallow',4],['stone_pickaxe','middle',1],['copper_pickaxe','shallow',2],['copper_pickaxe','middle',1],['copper_pickaxe','deep',1]]){const f=fixture();const r=safe(region(f,null,{stratum}));const t=equip(f.p,type);assert.equal(view({...f.w,players:{...f.w.players,alice:{...f.p,regionId:r.id}}},'alice',NOW).self.tools[0].durability,uses);
 for(let i=0;i<uses;i++)dig(f,r,ordinary(r)[0],NOW+1000+i*1000);assert.ok(!f.p.tools.some(p=>p.id===t.id),`${type}/${stratum}`);}
});

test('netherite upgrades consume a real diamond pick and alloy, remain atomic, mine four times and refund per dimension',()=>{
 for(const dimension of ['overworld','nether','end']){const f=fixture(),r=safe(region(f,null,{dimension,stratum:dimension==='overworld'?'deep':dimension}));const old=equip(f.p,'diamond_pickaxe',1);f.p.inventory.netherite_ingot=1;act(f.w,f.p.id,{type:'craft',item:'netherite_pickaxe'},NOW+10);assert.ok(!f.p.tools.some(t=>t.id===old.id));assert.equal(f.p.inventory.netherite_ingot,0);const n=f.p.tools.find(t=>t.type==='netherite_pickaxe');f.p.equippedToolId=n.id;const initialStick=f.p.inventory.stick||0,diamond=f.p.inventory.diamond||0;
 for(let i=0;i<4;i++)dig(f,r,ordinary(r).find(t=>!t.outcrop),NOW+1000+i*1000);assert.ok(!f.p.tools.some(t=>t.id===n.id));assert.equal(f.p.inventory.diamond,diamond+1);assert.equal(f.p.inventory.stick,initialStick+4+(dimension==='overworld'?2:1));}
 const f=fixture();f.p.inventory.netherite_ingot=1;const before=copy(f.p);assert.throws(()=>act(f.w,f.p.id,{type:'craft',item:'netherite_pickaxe',quantity:2},NOW+1),/材料不足/);assert.deepEqual(f.p.inventory,before.inventory);assert.deepEqual(f.p.tools,before.tools);
});

test('all ordinary End picks return no resource including salvage enchantments',()=>{
 for(const type of ['copper_pickaxe','iron_pickaxe','gold_pickaxe','diamond_pickaxe']){const f=fixture(),r=safe(region(f,null,{dimension:'end',stratum:'end'}));const t=equip(f.p,type);t.enchants.salvage=1;const count=view({...f.w,players:{...f.w.players,alice:{...f.p,regionId:r.id}}},'alice',NOW).self.tools[0].durability,sticks=f.p.inventory.stick;
 for(let i=0;i<count;i++)dig(f,r,ordinary(r)[0],NOW+1000+i*1000);assert.equal(f.p.inventory.stick,sticks+count);assert.equal(f.p.inventory.diamond,undefined);}
});

test('Nether exposed quartz and gold allow wooden picks while ancient debris requires diamond or netherite',()=>{
 const f=fixture();let r;for(let i=0;i<20;i++){r=region(f,null,{dimension:'nether',stratum:'nether',gx:i});if(['quartz','nether_gold','ancient_debris'].every(k=>r.tiles.some(t=>t.outcrop?.kind===k)))break;}
 const [q,g,d]=['quartz','nether_gold','ancient_debris'].map(k=>r.tiles.find(t=>t.outcrop?.kind===k));assert.ok(q&&g&&d);r.pearlCount=5;r.lavaFields=[];for(const t of r.tiles)t.secondaryTnt=null;
 f.p.regionId=r.id;equip(f.p,'wood_pickaxe');const before=copy(f.p.tools);assert.throws(()=>dig(f,r,d),/钻石镐/);assert.deepEqual(f.p.tools,before);assert.equal(d.dug,false);
 dig(f,r,q,NOW+1000);assert.equal(q.revealed.kind,'quartz');equip(f.p,'gold_pickaxe');dig(f,r,g,NOW+2000);assert.equal(g.revealed.kind,'gold');
 equip(f.p,'iron_pickaxe');assert.throws(()=>dig(f,r,d,NOW+3000),/钻石镐/);equip(f.p,'diamond_pickaxe');dig(f,r,d,NOW+4000);assert.equal(d.revealed.kind,'ancient_debris');
 assert.equal(view(f.w,f.p.id,NOW+4000).region.tiles.find(t=>t.x===d.x&&t.y===d.y).outcrop.minTier,5);
});

test('twelve Nether eyes finish within sixty shared excavations and first five guarantee a discovery',()=>{
 for(let seed=1;seed<=20;seed++){const f=fixture(seed),r=safe(region(f,null,{dimension:'nether',stratum:'nether'}));f.p.netherUnlocked=true;f.w.netherUnlocked=true;const bob=join(f.w,{id:'bob',name:'另一矿工'},NOW);bob.balance=1_000_000;bob.shield=1000;equip(bob,'diamond_pickaxe',1000);bob.netherUnlocked=true;
 for(let i=0;i<60;i++){const p=i<40?f.p:bob;p.regionId=r.id;const t=ordinary(r)[0];act(f.w,p.id,{type:'mine',x:t.x,y:t.y,confirm:true},NOW+(i+1)*1000);if(i===4)assert.ok(f.w.endGate.eyes>=1);}
 assert.equal(f.w.endGate.eyes,12);assert.ok(f.w.endGate.netherExcavations<=60);assert.equal(f.w.endRegionId,null);assert.equal(f.w.endUnlocked,false);assert.ok(f.w.regions[f.w.endGate.portalRegionId].structure.id==='stronghold');assert.equal((f.p.eyeContribution||0)+(bob.eyeContribution||0),12);
 const snapshot=view(f.w,f.p.id,NOW+30000);assert.equal(snapshot.world.endGate.schedule,undefined);assert.equal(f.p.inventory.ender_eye,undefined);
 }
});

test('End portal requires Nether eyes, credits top contributor, enforces first visitor order and stays reusable',()=>{
 const f=fixture(),r=region(f,'stronghold',{stratum:'deep'});f.p.regionId=r.id;const portal=r.portals[0];assert.ok(!portal.active);assert.throws(()=>act(f.w,f.p.id,{type:'open_end',portalId:portal.id},NOW+1),/末影之眼/);
 f.w.netherUnlocked=true;f.w.endGate.eyes=12;f.w.endGate.contributors={alice:{playerId:f.p.id,name:f.p.name,eyes:8,firstAt:NOW},bob:{playerId:'bob',name:'另一矿工',eyes:4,firstAt:NOW+1}};
 const bob=join(f.w,{id:'bob',name:'另一矿工'},NOW);bob.regionId=r.id;act(f.w,bob.id,{type:'open_end',portalId:portal.id},NOW+10);assert.equal(f.w.firsts.end_gate_builder,f.p.id);assert.equal(f.w.endGate.builderName,f.p.name);assert.equal(f.w.dragon.unlockedAt,null);
 assert.throws(()=>act(f.w,bob.id,{type:'enter',portalId:portal.id},NOW+20),/先进入过下界/);f.p.netherUnlocked=true;act(f.w,f.p.id,{type:'enter',portalId:portal.id},NOW+30);assert.equal(f.p.enchantUnlocked,true);assert.equal(f.w.dragon.unlockedAt,NOW+30);assert.equal(view(f.w,f.p.id,NOW+30).self.canEnchant,true);
 for(let i=0;i<3;i++){act(f.w,f.p.id,{type:'return'},NOW+40+i*20);act(f.w,f.p.id,{type:'enter',portalId:portal.id},NOW+50+i*20);}assert.equal(portal.collapsed,false);assert.equal(f.w.achievements.filter(a=>a.id==='end_gate_builder').length,1);
 act(f.w,bob.id,{type:'enter',portalId:portal.id},NOW+200);assert.equal(bob.endUnlocked,true);
});

test('weapons unlock in Nether, enchanting unlocks in End and is restricted to the two public locations',()=>{
 const f=fixture();f.p.inventory.redstone=99;f.p.inventory.lapis=99;assert.throws(()=>act(f.w,f.p.id,{type:'weapon',key:'sword'},NOW+1),/下界/);f.p.netherUnlocked=true;act(f.w,f.p.id,{type:'weapon',key:'sword'},NOW+2);assert.ok(f.p.weapon);assert.throws(()=>act(f.w,f.p.id,{type:'enchant',key:'fortune'},NOW+3),/末地/);
 f.p.endUnlocked=true;assert.throws(()=>act(f.w,f.p.id,{type:'enchant',key:'fortune'},NOW+4),/要塞图书馆/);const r=region(f,'stronghold',{stratum:'deep'});f.p.regionId=r.id;act(f.w,f.p.id,{type:'enchant',key:'fortune'},NOW+5);assert.equal(f.p.enchants.fortune,1);assert.equal(view(f.w,f.p.id,NOW+5).self.canEnchant,true);
});

test('trial chamber creatures are Breeze or Bogged and remain absent for novices; geodes have no combat spawns',()=>{
 const f=fixture(),trial=region(f,'trial_chamber');f.p.regionId=trial.id;f.p.lastSeen=NOW+30000;tick(f.w,NOW+30000);assert.equal(trial.monsters.length,0);f.p.levelUnlocked=true;tick(f.w,NOW+30001);assert.equal(trial.monsters.length,1);assert.ok(['breeze','bogged'].includes(trial.monsters[0].type));
 const geode=region(f,'amethyst_geode');f.p.regionId=geode.id;f.p.lastSeen=NOW+60000;tick(f.w,NOW+60000);assert.equal(geode.monsters.length,0);
});

test('new ancient cities accumulate noise for novices but only a level-unlocked excavation wakes and locks the Warden',()=>{
 const f=fixture(),r=safe(region(f,'ancient_city',{stratum:'deep'}));
 for(let i=0;i<8;i++)dig(f,r,ordinary(r)[0],NOW+1000+i*1000);
 assert.equal(r.noise,8);assert.equal(r.locked,false);assert.equal(r.monsters.length,0);
 f.p.levelUnlocked=true;dig(f,r,ordinary(r)[0],NOW+9000);assert.equal(r.locked,true);assert.equal(r.monsters[0].type,'warden');
 const mined=f.p.mined,before=copy(f.p.tools);assert.throws(()=>dig(f,r,ordinary(r)[0],NOW+10000),/封锁/);assert.equal(f.p.mined,mined);assert.deepEqual(f.p.tools,before);
 f.p.weapon={damage:10000,cooldown:1,enchants:{}};act(f.w,f.p.id,{type:'attack',targetId:r.monsters[0].id},NOW+11000);assert.equal(r.locked,false);assert.equal(r.wardenDefeated,true);
});

test('special structure geology never inherits incompatible random deep-dark walls',()=>{
 for(let seed=1;seed<=35;seed++)for(const id of ['stronghold','amethyst_geode','trial_chamber']){const f=fixture(seed),r=region(f,id,{stratum:'deep'});assert.equal(r.material,definition(id).materials[0]);assert.notEqual(r.biome.id,'deep_dark');assert.ok(ordinary(r).every(t=>t.material===r.material));}
});

test('schema six migration preserves decided tiles, active portals, original balances and old pick wear ratios',()=>{
 const f=fixture();f.w.schemaVersion=5;f.r.generationVersion=5;equip(f.p,'wood_pickaxe',1);f.p.tools[0].durabilityVersion=5;f.p.tools[0].maxDurability=1;f.p.netherUnlocked=true;const tiles=copy(f.r.tiles),balance=f.p.balance,rng=f.w.rng;
 assert.equal(migrateWorld(f.w,NOW+1),true);assert.deepEqual(f.r.tiles,tiles);assert.equal(f.p.balance,balance);assert.equal(f.w.rng,rng);assert.equal(f.p.tools[0].durability,2);assert.equal(f.p.enchantUnlocked,true);assert.equal(f.p.weaponUnlocked,true);assert.equal(f.w.schemaVersion,WORLD_SCHEMA_VERSION);const after=copy(f.w);assert.equal(migrateWorld(f.w,NOW+2),false);assert.deepEqual(f.w,after);
});

test('schema six converts old escrow pick wear exactly once and returns the same strengthened tool',()=>{
 const f=fixture();f.w.schemaVersion=5;f.w.market=[{id:'legacy-escrow',sellerId:f.p.id,item:'stone_pickaxe',quantity:1,price:300,tools:[{id:'escrow-stone',type:'stone_pickaxe',durability:2,maxDurability:2,enchants:{}}]}];
 migrateWorld(f.w,NOW+1);const tool=f.w.market[0].tools[0];assert.equal(tool.durability,4);assert.equal(tool.maxDurability,4);assert.equal(tool.durabilityVersion,6);assert.equal(migrateWorld(f.w,NOW+2),false);assert.equal(tool.durability,4);
 act(f.w,f.p.id,{type:'cancel',listingId:'legacy-escrow'},NOW+3);assert.equal(f.w.market.length,0);assert.equal(f.p.tools.find(t=>t.id==='escrow-stone').durability,4);
});

test('settlement clears every new personal unlock and eye counter while retaining public contributions and archived reward',()=>{
 const f=fixture();Object.assign(f.p,{weaponUnlocked:true,enchantUnlocked:true,netherUnlocked:true,endUnlocked:true,eyeContribution:7});f.w.endGate.contributors[f.p.id]={playerId:f.p.id,name:f.p.name,eyes:7,firstAt:NOW};const balance=f.p.balance;
 act(f.w,f.p.id,{type:'settle',confirm:true},NOW+1);for(const key of ['weaponUnlocked','enchantUnlocked','netherUnlocked','endUnlocked'])assert.equal(f.p[key],false);assert.equal(f.p.eyeContribution,0);assert.equal(f.w.endGate.contributors[f.p.id].eyes,7);assert.equal(f.p.settlement.amount,balance);assert.equal(f.p.settlement.rewardPoints,null);assert.equal(f.p.settlement.payoutStatus,'pending_round');
});

async function request(db,{cookie='',action,now=NOW,requestId=crypto.randomUUID()}={}){const req=new Request('https://game.example/api/game?room=v24-harvest',{method:action?'POST':'GET',headers:{...(cookie?{cookie}:{}),...(action?{'content-type':'application/json',origin:'https://game.example'}:{})},...(action?{body:JSON.stringify({room:'v24-harvest',requestId,action})}:{})});const res=await handleGameRequest(req,{DB:db},{now});return {status:res.status,data:await res.json(),cookie:res.headers.get('set-cookie')?.split(';')[0]||cookie};}

test('two real HTTP sessions cannot double-harvest one crystal and request retries keep its regrowth clock',async()=>{
 const db=await testDatabase();try{const sessions=[];for(const name of ['晶矿阿矿','晶矿小矿']){const guest=await request(db),j=await request(db,{cookie:guest.cookie,action:{type:'join',name}});sessions.push({cookie:guest.cookie,id:j.data.state.self.id});}
 const snap=await loadRoom(db,'v24-harvest'),w=copy(snap.world),r=generateRegion(w,{gx:1,gy:1,depth:1,forceStratum:'middle',forceStructure:definition('amethyst_geode')},NOW),t=r.tiles.find(t=>t.scene?.renewable);for(const s of sessions)w.players[s.id].regionId=r.id;assert.equal((await saveRoom(db,'v24-harvest',snap,w,NOW)).saved,true);
 const ids=['harvest-alice','harvest-bob'],responses=await Promise.all(sessions.map((s,i)=>request(db,{cookie:s.cookie,action:{type:'harvest',x:t.x,y:t.y},requestId:ids[i],now:NOW+1000})));assert.equal(responses.filter(r=>r.status===200).length,1);const winner=responses.findIndex(r=>r.status===200);const after=(await loadRoom(db,'v24-harvest')).world;assert.equal(Object.values(after.players).reduce((n,p)=>n+(p.inventory.amethyst_cluster||0),0),1);
 const retry=await request(db,{cookie:sessions[winner].cookie,action:{type:'harvest',x:t.x,y:t.y},requestId:ids[winner],now:NOW+2000});assert.equal(retry.status,200);const final=(await loadRoom(db,'v24-harvest')).world;assert.equal(final.regions[r.id].tiles[t.y*10+t.x].scene.readyAt,NOW+1000+AMETHYST_REGROW_MS);assert.equal(Object.values(final.players).reduce((n,p)=>n+(p.inventory.amethyst_cluster||0),0),1);
 }finally{db.close();}
});

test('real HTTP contention contributes an Eye once and simultaneous End construction creates one permanent gate and builder award',async()=>{
 const db=await testDatabase();try{
  const sessions=[];for(const name of ['造门甲','造门乙']){const guest=await request(db),j=await request(db,{cookie:guest.cookie,action:{type:'join',name}});sessions.push({cookie:guest.cookie,id:j.data.state.self.id});}
  const initial=await loadRoom(db,'v24-harvest'),w=copy(initial.world),r=safe(generateRegion(w,{dimension:'nether',gx:0,gy:0,depth:2,forceStructure:false},NOW));w.netherUnlocked=true;w.endGate.schedule[0]=1;
  for(const s of sessions){const p=w.players[s.id];Object.assign(p,{regionId:r.id,netherUnlocked:true,weaponUnlocked:true,shield:1000,balance:100000});equip(p,'diamond_pickaxe',100);}
  const t=ordinary(r).find(t=>!t.outcrop);assert.equal((await saveRoom(db,'v24-harvest',initial,w,NOW)).saved,true);
  const action={type:'mine',x:t.x,y:t.y,confirm:true},ids=['eye-race-a','eye-race-b'];
  const responses=await Promise.all(sessions.map((s,i)=>request(db,{cookie:s.cookie,action,requestId:ids[i],now:NOW+1000})));assert.deepEqual(responses.map(r=>r.status).sort(),[200,400]);
  const winner=responses.findIndex(r=>r.status===200);assert.equal((await request(db,{cookie:sessions[winner].cookie,action,requestId:ids[winner],now:NOW+2000})).status,200);
  const beforeGate=await loadRoom(db,'v24-harvest'),live=copy(beforeGate.world);assert.equal(live.endGate.eyes,1);assert.equal(live.endGate.netherExcavations,1);assert.equal(Object.values(live.endGate.contributors).reduce((n,p)=>n+p.eyes,0),1);
  const stronghold=live.regions[live.endGate.portalRegionId],portal=stronghold.portals.find(p=>p.type==='end');live.endGate.eyes=12;live.endGate.contributors={};
  live.endGate.surveyedRegions=[r.id,...[1,2].map(gx=>generateRegion(live,{dimension:'nether',gx,gy:0,depth:2,forceStructure:false},NOW).id)]; // The HTTP contention fixture is a current round with completed exploration.
  for(const [i,s]of sessions.entries()){const p=live.players[s.id];p.regionId=stronghold.id;live.endGate.contributors[s.id]={playerId:s.id,name:p.name,eyes:6,firstAt:NOW+i};}
  assert.equal((await saveRoom(db,'v24-harvest',beforeGate,live,NOW+2100)).saved,true);
  const opened=await Promise.all(sessions.map((s,i)=>request(db,{cookie:s.cookie,action:{type:'open_end',portalId:portal.id},requestId:`end-gate-${i}`,now:NOW+3000})));assert.ok(opened.every(r=>r.status===200));
  const final=(await loadRoom(db,'v24-harvest')).world;assert.equal(Object.values(final.regions).filter(r=>r.dimension==='end').length,1);assert.equal(final.achievements.filter(a=>a.id==='end_gate_builder').length,1);assert.equal(final.firsts.end_gate_builder,sessions[0].id);assert.equal(final.endUnlocked,false);assert.equal(final.dragon.unlockedAt,null);
 }finally{db.close();}
});
