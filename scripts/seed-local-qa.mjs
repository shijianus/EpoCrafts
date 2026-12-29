/** Reproducible browser QA fixtures. This script can only open local SQLite
 * beneath this checkout's .wrangler state and only changes a qa-* room that
 * already contains a browser-created player. The explicit --remote-pearl mode
 * creates a second local HTTP session for shared-event verification; its cookie
 * stays in memory. No mode accepts remote/database arguments or changes
 * production rules or schema.
 *
 * Run: node scripts/seed-local-qa.mjs --local --room qa-v271-visual
 */
import assert from 'node:assert/strict';
import {DatabaseSync} from 'node:sqlite';
import {existsSync,mkdirSync,readdirSync,realpathSync,writeFileSync} from 'node:fs';
import path from 'node:path';
import {fileURLToPath,pathToFileURL} from 'node:url';
import {act,generateRegion,tick,view} from '../game/engine.mjs';
import {BIOMES,STRUCTURES} from '../game/config.mjs';
import {loadRoom,saveRoom} from '../game/storage.mjs';
import {handleGameRequest} from '../game/http.mjs';
import {PROGRESSION_VERSION,isProgressionWorld,pearlPacing} from '../game/progression.mjs';

const FIXTURE_ID='deep-delvers-browser-qa-v271-1';
const root=path.resolve(path.dirname(fileURLToPath(import.meta.url)),'..');
const DAY=86_400_000;

export function buildQaFixture(world,now=Date.now()-1000){
 if(world.qaFixture?.id===FIXTURE_ID)return world.qaFixture;
 assert.equal(world.status,'active','The QA room must still be active.');
 assert.equal(world.economyPolicyVersion,PROGRESSION_VERSION,'Create a fresh V2.7.1 qa-* room; this fixture never upgrades a legacy round.');
 const players=Object.values(world.players).filter(p=>p.status==='active');
 assert.ok(players.length,'Join the qa-* room in the browser before seeding.');
 const lead=players[0],start=world.regions[world.startRegionId];
 const baseX=Math.max(0,...Object.values(world.regions).filter(r=>r.dimension==='overworld').map(r=>r.gx))+1;
 const added=[];
 const generated=(options)=>{const r=generateRegion(world,options,now);r.nextSpawnAt=now+DAY;added.push(r);return r;};
 // Fill a continuous corridor from the existing start to the fixture area.
 for(let x=1;x<baseX;x++)if(!Object.values(world.regions).some(r=>r.dimension==='overworld'&&r.gx===x&&r.gy===0))generated({gx:x,gy:0,forceStratum:'shallow',forceStructure:false,forceMaterial:'stone'});
 const plan=[
  ['trail_ruins',baseX,0,'shallow'],['mineshaft',baseX,1,'middle'],
  ['trial_chamber',baseX+1,1,'middle'],['dungeon',baseX,2,'middle'],
  ['amethyst_geode',baseX+1,2,'middle'],['stronghold',baseX+2,3,'deep'],
  ['ancient_city',baseX+3,3,'deep'],
 ];
 const structures=Object.fromEntries(plan.map(([id,gx,gy,stratum])=>{
  const r=generated({gx,gy,depth:gy,forceStratum:stratum,forceStructure:STRUCTURES.find(s=>s.id===id)});return [id,r];
 }));
 // The fourth-layer worksite joins the middle-layer corridor to the deep
 // structures. Never turn the actual first-layer starting region into a deep one.
 const worksite=generated({gx:baseX,gy:3,depth:3,forceStructure:false,forceBiome:BIOMES.deep.find(b=>b.id==='deepslate')});
 for(const [id,gx,gy] of [['lush_caves',baseX+1,3],['dripstone_caves',baseX+1,4],['deepslate',baseX+2,4]])generated({gx,gy,depth:gy,forceStructure:false,forceBiome:BIOMES.deep.find(b=>b.id===id)});
 const nether=BIOMES.nether.map((biome,index)=>Object.values(world.regions).find(r=>r.dimension==='nether'&&r.gx===index&&r.gy===0)||generated({dimension:'nether',gx:index,gy:0,depth:2,forceStructure:false,forceBiome:biome}));
 const items=['stick','coal','stone','copper','iron','gold','diamond','redstone','lapis','torch','obsidian','flint','bucket','scope','map','trap1','trap2','trap3','rail','minecart','oak_planks','netherite_ingot','calcite','amethyst_block','amethyst','cobblestone','stone_bricks','tuff'];
 for(const p of players){
  p.balance=Math.max(p.balance,1_000_000);p.webUntil=0;p.burn=null;p.settlementPending=null;
  p.netherUnlocked=true;p.weaponUnlocked=true;p.levelUnlocked=true;
  // Explicit local-only QA history enables the genuine discovery-gated recipes.
  // The production engine still decides which recipes this history unlocks.
  p.progression=p.progression||{known:{},recipes:{},maxDepth:0,lavaFound:false};
  p.progression.maxDepth=Math.max(p.progression.maxDepth||0,3);
  for(const item of items)p.inventory[item]=Math.max(p.inventory[item]||0,64);
  act(world,p.id,{type:'craft',item:'diamond_pickaxe',quantity:16},now+1);
  act(world,p.id,{type:'craft',item:'netherite_pickaxe',quantity:12},now+2);
  const tool=p.tools.find(t=>t.type==='netherite_pickaxe');act(world,p.id,{type:'equip',toolId:tool.id},now+3);
  act(world,p.id,{type:'weapon',key:'sword'},now+4);
 }
 const original={regionId:lead.regionId,x:lead.x,y:lead.y,levelUnlocked:lead.levelUnlocked};
 // Use the real monster spawn path, then postpone automatic reinforcements.
 const arena=structures.trial_chamber;lead.regionId=arena.id;lead.levelUnlocked=true;lead.lastSeen=now;
 arena.nextSpawnAt=now;tick(world,now+10);arena.nextSpawnAt=now+DAY;
 const monster=arena.monsters[0];assert.ok(monster,'The production trial encounter must spawn.');
 Object.assign(lead,original);
 // Clear a fourth-layer worksite and build/light through production actions,
 // retaining the geology gate and normal one-round-trip/capacity contract.
 const clearing={x:6,y:5,width:3,height:4};
 for(const tile of worksite.tiles){
  if(tile.x>=clearing.x&&tile.x<clearing.x+clearing.width&&tile.y>=clearing.y&&tile.y<clearing.y+clearing.height)Object.assign(tile,{dug:true,bedrock:false,scene:null,portal:null,torch:null,lava:null,deployment:null,trap:null,outcome:null,secondaryTnt:null,bonusItems:[],revealed:{kind:'empty',name:'QA 传送门测试空地'}});
 }
 worksite.lavaFields=[];worksite.total=worksite.tiles.filter(t=>!t.bedrock&&!t.scene).length;worksite.dug=worksite.tiles.filter(t=>t.dug&&!t.bedrock&&!t.scene).length;
 start.nextSpawnAt=now+DAY;lead.regionId=start.id;lead.x=4;lead.y=4;
 act(world,lead.id,{type:'travel',regionId:worksite.id},now+19);
 act(world,lead.id,{type:'portal',...clearing},now+20);
 const portal=worksite.portals.at(-1);act(world,lead.id,{type:'ignite',portalId:portal.id},now+21);portal.targetRegionId=nether[0].id;
 world.netherUnlocked=true;world.endGate.eyes=12;
 // Staged gate progress belongs only to this qa-* fixture. It is deliberately
 // not presented as a natural 166–238-mine expedition or an earned eye receipt.
 world.endGate.netherExcavations=Math.max(world.endGate.netherExcavations||0,world.endGate.schedule.at(-1));
 world.endGate.surveyedRegions=[...new Set([...(world.endGate.surveyedRegions||[]),...nether.slice(0,3).map(r=>r.id)])];
 world.endGate.contributors={[lead.id]:{playerId:lead.id,name:lead.name,eyes:12,firstAt:now}};
 lead.eyeContribution=Math.max(lead.eyeContribution||0,12);
 const stronghold=structures.stronghold,endPortal=stronghold.portals.find(p=>p.type==='end');
 lead.regionId=stronghold.id;act(world,lead.id,{type:'open_end',portalId:endPortal.id},now+22);
 const end=world.regions[endPortal.targetRegionId];end.nextSpawnAt=now+DAY;
 Object.assign(lead,original);
 const available=start.tiles.filter(t=>!t.dug&&!t.scene&&!t.bedrock&&!t.portal);
 assert.ok(available.length>=2,'The starting area needs two unmined cells.');
 const [tnt,safe]=available;
 for(const t of [tnt,safe])Object.assign(t,{lava:null,trap:null,torch:null,outcrop:null,secondaryTnt:null,bonusItems:[]});
 tnt.outcome={kind:'tnt',percent:18};safe.outcome={kind:'coal',quantity:3,amount:133};
 start.total=start.tiles.filter(t=>!t.bedrock&&!t.scene).length;start.dug=start.tiles.filter(t=>t.dug&&!t.bedrock&&!t.scene).length;
 const coordinate=t=>({x:t.x,y:t.y,column:t.x+1,row:t.y+1});
 const result={id:FIXTURE_ID,seededAt:now,localOnly:true,startRegionId:start.id,players:players.map(p=>({id:p.id,name:p.name})),regions:[...added,end].map(r=>({id:r.id,name:r.name,dimension:r.dimension,gx:r.gx,gy:r.gy,depth:r.depth,stratum:r.stratum,structure:r.structure?.id||null,biome:r.biome.id})),tnt:coordinate(tnt),safeMine:coordinate(safe),netherPortal:{id:portal.id,regionId:worksite.id,...clearing,click:{x:7,y:6,column:8,row:7},target:nether[0].id},endPortal:{id:endPortal.id,regionId:stronghold.id,x:endPortal.x,y:endPortal.y,target:end.id},combat:{regionId:arena.id,monsterId:monster.id,name:monster.name,hp:monster.hp},stagedProgress:{localOnly:true,maxDepth:3,netherVisited:true,eyes:12,netherExcavations:world.endGate.netherExcavations,surveyedNetherRegionIds:[...world.endGate.surveyedRegions]},note:'仅限本地 QA 的测试夹具：补足物资、预设地形/危机，并模拟已到第4层/下界、12眼与3个下界矿区调查。操作仍经过生产规则与 HTTP/D1；这些物资和进度不是自然游玩所得。'};
 world.qaFixture=result;return result;
}

export function validateQaFixture(world,fixture,now=Date.now()){
 const copy=structuredClone(world),p=copy.players[fixture.players[0].id];
 assert.equal(copy.regions[fixture.startRegionId].depth,0);assert.equal(copy.regions[fixture.startRegionId].stratum,'shallow');
 assert.ok(copy.regions[fixture.netherPortal.regionId].depth>=3,'The construction site must be at layer four or below.');
 assert.notEqual(fixture.netherPortal.regionId,fixture.startRegionId);
 p.regionId=fixture.startRegionId;p.webUntil=0;p.lastSeen=now;
 for(const r of fixture.regions.filter(r=>r.dimension==='overworld'))act(copy,p.id,{type:'travel',regionId:r.id},now+100);
 act(copy,p.id,{type:'travel',regionId:fixture.netherPortal.regionId},now+101);
 act(copy,p.id,{type:'enter',portalId:fixture.netherPortal.id},now+102);assert.equal(copy.regions[p.regionId].dimension,'nether');
 assert.equal(p.returnAnchor.regionId,fixture.netherPortal.regionId);
 act(copy,p.id,{type:'return'},now+103);assert.equal(p.regionId,fixture.netherPortal.regionId);
 act(copy,p.id,{type:'travel',regionId:fixture.endPortal.regionId},now+104);
 act(copy,p.id,{type:'enter',portalId:fixture.endPortal.id},now+105);assert.equal(copy.regions[p.regionId].dimension,'end');
 act(copy,p.id,{type:'return'},now+106);assert.equal(p.regionId,fixture.endPortal.regionId);
 act(copy,p.id,{type:'travel',regionId:fixture.startRegionId},now+107);
 act(copy,p.id,{type:'mine',x:fixture.tnt.x,y:fixture.tnt.y,confirm:true},now+500);
 assert.ok(view(copy,p.id,now+501).events.some(e=>e.type==='tnt'&&e.status==='fusing'));
 tick(copy,now+3501);assert.ok(copy.explosions.some(e=>e.type==='tnt'&&e.status==='exploded'));
 return true;
}

export function refreshQaCombat(world,now=Date.now()){
 const fixture=world.qaFixture;assert.equal(fixture?.id,FIXTURE_ID,'Seed this QA room first.');
 const players=Object.values(world.players).filter(p=>p.status==='active');assert.ok(players.length,'An active browser player is required.');
 const p=players[0],arena=world.regions[fixture.combat.regionId],original={regionId:p.regionId,x:p.x,y:p.y};
 assert.equal(arena.structure?.id,'trial_chamber');
 // Public state intentionally hides regular monsters from novice players. The
 // fixture must unlock levels to expose the same legitimate combat UI.
 for(const player of players)player.levelUnlocked=true;
 arena.monsters=[];arena.nextSpawnAt=now;p.regionId=arena.id;p.lastSeen=now;
 tick(world,now+1);arena.nextSpawnAt=now+DAY;
 const monster=arena.monsters[0];assert.ok(monster);
 // QA-only quiet window: allow ten minutes to inspect and attack manually.
 monster.nextAttackAt=now+600_000;
 Object.assign(p,original);
 fixture.combat={regionId:arena.id,monsterId:monster.id,name:monster.name,hp:monster.hp,manualAttackWindowUntil:monster.nextAttackAt};
 fixture.combatRefreshedAt=now;
 return fixture;
}

/** Deterministic fixture preparation only. The later click still passes through
 * the production HTTP handler, mining rule, payout, expansion and CAS write. */
export function prepareQaPearl(world,playerId=null,now=Date.now()){
 assert.equal(world.status,'active','The local QA round must be active.');
 assert.ok(!world.dragon.defeatedAt,'Pearls cannot expand a post-dragon world.');
 const p=playerId?world.players[playerId]:Object.values(world.players).find(p=>p.status==='active'&&!p.qaRemoteActor);
 assert.ok(p&&p.status==='active','An active browser player is required.');
 const r=world.regions[p.regionId];assert.ok(r&&(isProgressionWorld(world)||r.dimension!=='end'),'Legacy rooms require an overworld or Nether region.');
 assert.ok(!r.locked,'Leave the Warden-locked region before preparing this test.');
 const tile=r.tiles.find(t=>!t.dug&&!t.scene&&!t.bedrock&&!t.portal&&!t.deployment&&!t.torch);
 assert.ok(tile,'This region needs an unmined ordinary tile.');
 Object.assign(tile,{outcome:{kind:'iron',quantity:2,amount:137},revealed:null,trap:null,lava:null,secondaryTnt:null,bonusItems:[],outcrop:null});
 Object.assign(r,{pearlCount:0,pearlAttempts:world.refinedExpedition?7:0,firstPearlAt:world.refinedExpedition?8:1,lavaFields:[]});
 // New pacing can stretch even firstAt=1 after the End opens or the map grows.
 // Stage the final eligible attempt; the next real mine still awards the pearl.
 if(isProgressionWorld(world)&&!world.refinedExpedition)r.pearlAttempts=Math.max(0,pearlPacing(world,r).firstAt-1);
 p.balance=Math.max(p.balance,100000);p.webUntil=0;p.burn=null;p.lastMineAt=now-1000;p.settlementPending=null;
 let tool=p.tools.find(t=>t.type==='diamond_pickaxe'&&t.durability>=5);
 if(!tool){tool={id:`qa-pearl-pick-${p.id}-${now}`,type:'diamond_pickaxe',durability:100,maxDurability:100,durabilityVersion:6,enchants:{}};p.tools.push(tool);}
 p.equippedToolId=tool.id;
 // Keep ambient spawns from consuming RNG between preparation and the click.
 // This is explicitly local fixture state, never a gameplay or server override.
 for(const area of Object.values(world.regions)){area.nextSpawnAt=now+DAY;for(const mob of area.monsters||[])mob.nextAttackAt=now+DAY;}
 let prepared=false;
 for(let seed=271;seed<5271;seed++){
  const trial=structuredClone(world);trial.rng=seed;
  try{act(trial,p.id,{type:'mine',x:tile.x,y:tile.y,confirm:true},now+1000);}catch{continue;}
  if(trial.regionDiscoveries?.some(e=>e.startedAt===now+1000&&e.actor.id===p.id&&e.source.regionId===r.id&&e.source.x===tile.x&&e.source.y===tile.y)){world.rng=seed;prepared=true;break;}
 }
 assert.ok(prepared,'The actual mining rule must produce a pearl for this fixture.');
 return {localOnly:true,playerId:p.id,playerName:p.name,regionId:r.id,regionName:r.name,x:tile.x,y:tile.y,column:tile.x+1,row:tile.y+1,toolId:tool.id,note:'Select the equipped diamond pickaxe and mine this tile through the real game UI.'};
}

async function localHttp(db,room,{cookie='',action=null,requestId=crypto.randomUUID()}={}){
 const origin='https://local-qa.invalid';
 const response=await handleGameRequest(new Request(`${origin}/api/game?room=${encodeURIComponent(room)}`,{method:action?'POST':'GET',headers:{...(cookie?{cookie}:{}),...(action?{'content-type':'application/json',origin}:{})},...(action?{body:JSON.stringify({room,action,requestId})}:{})}),{DB:db});
 const data=await response.json();assert.equal(response.status,200,data.error||'Local HTTP request failed');assert.equal(data.ok,true,data.error);
 return {data,cookie:response.headers.get('set-cookie')?.split(';')[0]||cookie};
}
async function remoteQaPearl(db,room){
 const before=await loadRoom(db,room);assert.ok(before&&Object.values(before.world.players).some(p=>p.status==='active'&&!p.qaRemoteActor),'A browser-created active local player is required.');
 let name='远端验收矿工';for(let suffix=2;Object.values(before.world.players).some(p=>p.name===name);suffix++)name=`远端验收矿工${suffix}`;
 const guest=await localHttp(db,room),joined=await localHttp(db,room,{cookie:guest.cookie,action:{type:'join',name}}),actorId=joined.data.state.self.id;
 let fixture=null;
 for(let attempt=0;attempt<8;attempt++){
  const snapshot=await loadRoom(db,room),world=structuredClone(snapshot.world);world.players[actorId].qaRemoteActor=true;
  const prepared=prepareQaPearl(world,actorId);if(!(await saveRoom(db,room,snapshot,world,Date.now())).saved)continue;fixture=prepared;break;
 }
 assert.ok(fixture,'The local room kept changing while preparing the remote actor.');
 // The short lead-in lets browser QA observe its normal polling path without
 // exposing a session cookie or injecting app state into the browser.
 console.log(JSON.stringify({room,localOnly:true,phase:'ready',willMineAfterMs:8000,actorName:fixture.playerName,source:{regionId:fixture.regionId,x:fixture.x,y:fixture.y}}));
 await new Promise(resolve=>setTimeout(resolve,8000));
 const mined=await localHttp(db,room,{cookie:guest.cookie,action:{type:'mine',x:fixture.x,y:fixture.y,confirm:true}});
 const event=mined.data.state.regionDiscoveries.find(e=>e.actor.id===actorId&&e.source.regionId===fixture.regionId&&e.source.x===fixture.x&&e.source.y===fixture.y);
 assert.ok(event,'The remote production HTTP action must create a public pearl event.');
 console.log(JSON.stringify({room,localOnly:true,phase:'complete',event},null,2));
}

function localAdapter(sqlite){
 const statement=(sql,bindings=[])=>({
  bind(...args){return statement(sql,args);},
  execute(){const query=sqlite.prepare(sql);if(/^\s*(SELECT|WITH)\b/i.test(sql))return {results:query.all(...bindings),success:true,meta:{changes:0}};const r=query.run(...bindings);return {results:[],success:true,meta:{changes:Number(r.changes)}};},
  async first(){return this.execute().results[0]||null;},async all(){return this.execute();},async run(){return this.execute();},
 });
 return {prepare:statement,async batch(statements){sqlite.exec('BEGIN IMMEDIATE');try{const r=statements.map(s=>s.execute());sqlite.exec('COMMIT');return r;}catch(error){sqlite.exec('ROLLBACK');throw error;}}};
}

async function main(){
 const args=process.argv.slice(2);
 if(![3,4].includes(args.length)||args[0]!=='--local'||args[1]!=='--room'||!/^qa-[a-z0-9-]{1,21}$/.test(args[2])||args.length===4&&!['--refresh-combat','--prepare-pearl','--remote-pearl'].includes(args[3]))throw new Error('Only local QA rooms are allowed: node scripts/seed-local-qa.mjs --local --room qa-v271-visual [--refresh-combat|--prepare-pearl|--remote-pearl]');
 const refreshCombat=args[3]==='--refresh-combat',preparePearl=args[3]==='--prepare-pearl',remotePearl=args[3]==='--remote-pearl';
 const room=args[2],base=path.join(root,'.wrangler/state/v3/d1/miniflare-D1DatabaseObject');
 assert.ok(existsSync(base),'Initialize the local preview database first.');
 const matches=[];
 for(const filename of readdirSync(base).filter(f=>/^[a-f0-9]{64}\.sqlite$/.test(f))){
  const file=realpathSync(path.join(base,filename));assert.ok(file.startsWith(realpathSync(base)+path.sep),'The database must stay inside local .wrangler state.');
  const probe=new DatabaseSync(file,{readOnly:true});try{if(probe.prepare("SELECT name FROM sqlite_master WHERE name='delver_rooms'").get()&&probe.prepare('SELECT room FROM delver_rooms WHERE room=?').get(room))matches.push(file);}finally{probe.close();}
 }
 assert.equal(matches.length,1,'Join the named QA room in the browser first; exactly one local database must contain it.');
 const sqlite=new DatabaseSync(matches[0]);sqlite.exec('PRAGMA busy_timeout=5000');const db=localAdapter(sqlite);
 try{
  if(remotePearl){await remoteQaPearl(db,room);return;}
  for(let attempt=0;attempt<8;attempt++){
   const snapshot=await loadRoom(db,room);assert.ok(snapshot,'The browser must create the room first.');
   if(snapshot.world.qaFixture?.id===FIXTURE_ID&&!refreshCombat&&!preparePearl){console.log(JSON.stringify({room,alreadySeeded:true,fixture:snapshot.world.qaFixture},null,2));return;}
   const world=structuredClone(snapshot.world),fixture=preparePearl?prepareQaPearl(world):refreshCombat?refreshQaCombat(world):buildQaFixture(world);if(!refreshCombat&&!preparePearl)validateQaFixture(world,fixture);
   const result=await saveRoom(db,room,snapshot,world,Date.now());if(!result.saved)continue;
   const output=path.join(root,'.sites-runtime');mkdirSync(output,{recursive:true});
   writeFileSync(path.join(output,`${room}-${preparePearl?'pearl':'fixture'}.json`),JSON.stringify({room,version:result.version,fixture},null,2)+'\n');
   console.log(JSON.stringify({room,seeded:true,version:result.version,fixture},null,2));return;
  }
  throw new Error('The local QA room kept changing; stop clicking and rerun.');
 }finally{sqlite.close();}
}
if(process.argv[1]&&import.meta.url===pathToFileURL(path.resolve(process.argv[1])).href)await main();
