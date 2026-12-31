import {
  VERSION,RULES_VERSION,MINING_MS,webSafeActions,WORLD_SCHEMA_VERSION,ORDINARY_MATERIALS,SIZE,DAY,HOUR,ONLINE_WINDOW,START_BALANCE,START_WOOD_PICKS,
  POST_DRAGON_REWARD,PORTAL_CAPACITY,ITEM_NAMES,PICKS,RECIPES,CATALOG,MIN_TRADE_BALANCE,RAIL_SUPPLIES,
  ENCHANTMENTS,WEAPONS,ACHIEVEMENTS,BIOMES,STRUCTURES,RULE_SUMMARY,
  BIOME_RISKS,STRUCTURE_RISKS,EXPLOSION_FUSE_MS,EXPLOSION_DISPLAY_MS,WEB_MS,TIME_TRAP_MS,AMETHYST_REGROW_MS,END_EYES_REQUIRED,PLACEABLE_ITEMS,CART_CARGO_ITEMS
} from './config.mjs';
import {gameDurationMs} from './time.mjs';
import {createStructureScene} from './structures.mjs';
import {miningCredit,explosionCharge,finalizeRewardPoints,ECONOMY_POLICY,LEGACY_REWARD_POLICY,EXPLOSION_POLICY} from './economy.mjs';
import {damageRails,createRailState,upgradeRailPower} from './rail-network.mjs';
import {pearlSchedule,pearlChance,expansionDestination,pearlFrontExhausted} from './pearl-expansion.mjs';
import {ARMOR,useArmor} from './armor.mjs';
import {finds} from './finds.mjs';
import {diamondAccess} from './progression.mjs';
import {mineshaftFloorPlan,freeFloor,railOverlay,prepareRailCommand,advanceHostRail,safeHostRail,installPoweredRails} from './rail-host.mjs';
import {isRail,cartAt,railView,ensureTransport,advanceCarts,safeCart,safeLegacyCart,manageCart,settleCartCargo} from './transport.mjs';
import {initializeInventoryState,configureHotbar,configureInventory} from './inventory-state.mjs';
import {recordPearlDiscovery,pruneRegionDiscoveries,publicRegionDiscoveries} from './region-discoveries.mjs';
import {PROGRESSION_VERSION,isProgressionWorld,layerStratum,geologyRules,permitsGeology,expansionBudget,pearlPacing,updateProgression,recipeUnlocked,productUnlocked,availableSupplyOffers,RECYCLE_MATERIALS,normalizeOrigins,recordOrigin,spendOrigin,recyclingView,progressionView,canRecoverTool} from './progression.mjs';

import {initializeCivilization,advanceCivilization,manageCivilization,civilizationView} from './civilization.mjs';
import {recordContribution,contributionView} from './contributions.mjs';

const clone = value => value == null ? value : JSON.parse(JSON.stringify(value));
const nameOf = id => Object.hasOwn(ITEM_NAMES,id) ? ITEM_NAMES[id] : String(id);
const isPick = id => typeof id==='string' && Object.hasOwn(PICKS,id);
const money = cents => (Math.max(0,cents)/100).toFixed(2);
const clamp = (n,lo,hi) => Math.max(lo,Math.min(hi,n));
const error = message => { throw new Error(message); };
const active = p => p && p.status === 'active';
const online = (p,now) => active(p) && !p.settlementPending && now-(p.lastSeen||p.joinedAt) <= ONLINE_WINDOW;
const array = obj => Object.values(obj || {});
const inv = (p,id) => Object.hasOwn(p.inventory,id) ? p.inventory[id] : 0;
const uniqueId = (w,prefix) => `${prefix}-${++w.sequence}`;
function random(w) {
  let x = w.rng >>> 0;
  x ^= x << 13; x ^= x >>> 17; x ^= x << 5;
  w.rng = x >>> 0;
  return w.rng / 4294967296;
}
const range = (w,min,max) => min + Math.floor(random(w)*(max-min+1));
const choose = (w,items) => items[Math.floor(random(w)*items.length)];
function hashSeed(value) {
  let n = 2166136261;
  for (const c of String(value)) { n ^= c.charCodeAt(0); n = Math.imul(n,16777619); }
  return (n>>>0) || 374761393;
}
function log(w,text,kind='info',now=Date.now()) {
  w.logs.push({id:uniqueId(w,'log'),at:now,text,kind});
  if (w.logs.length>100) w.logs.splice(0,w.logs.length-100);
}
function notice(p,text,kind='info',now=Date.now()) {
  p.noticeSequence=(p.noticeSequence||0)+1;
  p.notices.push({id:`n-${p.noticeSequence}`,at:now,text,kind,channel:kind==='danger'?'warning':'personal'});
  if(p.notices.length>12)p.notices.shift();
}
function balanceEvent(p,delta,cause,now){
  if(!delta)return;
  p.balanceEvents=p.balanceEvents||[];p.balanceSequence=(p.balanceSequence||0)+1;
  p.balanceEvents.push({id:`cash-${p.balanceSequence}`,at:now,delta,cause});
  if(p.balanceEvents.length>40)p.balanceEvents.splice(0,p.balanceEvents.length-40);
}
function stratumOf(r){return r.stratum||(r.depth===0?'shallow':r.depth===1?'middle':'deep');}
function put(p,id,quantity=1,originTier=null) {
  if(!Object.hasOwn(ITEM_NAMES,id)||!Number.isSafeInteger(quantity)||quantity<1)error('无效的物品或数量。');
  const total=inv(p,id)+quantity;if(!Number.isSafeInteger(total))error('物品总量超出安全范围。');
  if(p.progression){normalizeOrigins(p,id);recordOrigin(p,id,quantity,originTier??(p.survivalVersion==='3.0.1'?'shallow':null));}
  p.inventory[id] = total;
}
function take(p,id,quantity=1) {
  if(!Number.isSafeInteger(quantity)||quantity<1)error('数量必须为正整数。');
  if(inv(p,id)<quantity)error(`材料不足：需要 ${quantity} ${nameOf(id)}，背包只有 ${inv(p,id)}。`);
  const origins=p.progression?spendOrigin(p,id,quantity):{};
  p.inventory[id]-=quantity;return origins;
}
function costsReady(p,costs) {
  return Object.entries(costs||{}).every(([key,n])=>inv(p,key)>=n);
}
function takeCosts(p,costs) {
  for(const [key,n]of Object.entries(costs||{}))if(inv(p,key)<n)error(`材料不足：需要 ${n} ${nameOf(key)}，背包只有 ${inv(p,key)}。`);
  for(const [key,n]of Object.entries(costs||{}))take(p,key,n);
}
function addTool(w,p,type,tool=null) {
  if(!isPick(type))error('不存在的镐子。');const def=PICKS[type];
  const entry=tool || {id:uniqueId(w,'pick'),type,durability:def.durability,maxDurability:def.durability,durabilityVersion:6,enchants:{}};
  p.tools.push(entry);
  if(!p.equippedToolId || !p.tools.some(t=>t.id===p.equippedToolId))p.equippedToolId=entry.id;
  return entry;
}
function addItem(w,p,id,n=1,originTier=null) {
  if(isPick(id))for(let i=0;i<n;i++)addTool(w,p,id);
  else if(Object.hasOwn(ARMOR,id)){
    const definition=ARMOR[id],armor=p.armor??=([]);
    for(let i=0;i<n;i++){
      const equipped=!armor.some(piece=>piece.equipped&&ARMOR[piece.type].slot===definition.slot);
      armor.push({id:uniqueId(w,'armor'),type:id,durability:definition.durability,equipped});
    }
  }
  else if(id==='shield'){if(!Number.isSafeInteger(n)||n<1||!Number.isSafeInteger((p.shield||0)+n))error('盾牌数量无效。');p.shield=(p.shield||0)+n;}
  else put(p,id,n,originTier);
}
function firstPearlAt(w) {
  if(!w.refinedExpedition)return historicalFirstPearlAt(w);
  const roll=random(w);
  return range(w,8,roll<.7?13:17);
}
function historicalFirstPearlAt(w) {
  const roll=random(w);
  return roll<.1?range(w,1,5):roll<.4?range(w,6,10):roll<.8?range(w,11,20):range(w,21,23);
}
function makeEndGate(w){
  let cursor=0;
  const schedule=Array.from({length:END_EYES_REQUIRED},(_,i)=>isProgressionWorld(w)?(cursor+=range(w,i===0?12:14,i===0?18:20)):range(w,i*5+1,i*5+5));
  return {eyes:0,required:END_EYES_REQUIRED,netherExcavations:0,schedule,surveyedRegions:[],contributors:{},opened:false,portalRegionId:null};
}
function ensureStronghold(w,now){
  let found=array(w.regions).find(r=>r.dimension==='overworld'&&r.structure?.id==='stronghold');if(found)return found;
  let origin=array(w.regions).filter(r=>r.dimension==='overworld').sort((a,b)=>b.depth-a.depth||Math.abs(a.gx)-Math.abs(b.gx))[0];
  const minimumDepth=isProgressionWorld(w)?3:2;
  while(origin.depth<minimumDepth){const gy=origin.gy+1;origin=array(w.regions).find(r=>r.dimension==='overworld'&&r.gx===origin.gx&&r.gy===gy)||newRegion(w,{gx:origin.gx,gy,depth:gy,forceStratum:gy<minimumDepth?'middle':'deep',forceStructure:false},now);}
  const occupied=new Set(array(w.regions).filter(r=>r.dimension==='overworld').map(r=>`${r.gx}:${r.gy}`));
  const candidates=[[origin.gx-1,origin.gy],[origin.gx+1,origin.gy],[origin.gx,origin.gy+1]].sort((a,b)=>(Math.max(0,a[1]-5)*10+Math.abs(a[0]))-(Math.max(0,b[1]-5)*10+Math.abs(b[0])));
  let [gx,gy]=candidates.find(([x,y])=>!occupied.has(`${x}:${y}`))||[origin.gx,origin.gy+1];while(occupied.has(`${gx}:${gy}`))gy++;
  found=newRegion(w,{gx,gy,depth:gy,forceStratum:'deep',forceStructure:STRUCTURES.find(s=>s.id==='stronghold')},now);
  log(w,'末影之眼照见了深层要塞：图书馆与末地门房已出现在公共地图。','explore',now);return found;
}
function collectEndEye(w,p,r,now){
  if(r.dimension!=='nether'||w.endGate?.opened||w.dragon.defeatedAt)return false;
  const gate=w.endGate||(w.endGate=makeEndGate(w));
  gate.surveyedRegions=gate.surveyedRegions||[];if(!gate.surveyedRegions.includes(r.id))gate.surveyedRegions.push(r.id);
  if(gate.eyes>=END_EYES_REQUIRED)return false;
  gate.netherExcavations++;
  if(!gate.schedule.includes(gate.netherExcavations))return false;
  gate.eyes++;recordContribution(w,p,`eye:${gate.eyes}`,'exploration',2,now);p.eyeContribution=(p.eyeContribution||0)+1;
  const contribution=gate.contributors[p.id]||(gate.contributors[p.id]={playerId:p.id,name:p.name,eyes:0,firstAt:now});contribution.eyes++;
  const stronghold=ensureStronghold(w,now);gate.portalRegionId=stronghold.id;
  notice(p,'末影之眼已嵌入共用门框。','explore',now);
  if(gate.eyes===END_EYES_REQUIRED)log(w,'十二颗末影之眼已经齐备，要塞的末地之门等待开启。','explore',now);
  return true;
}
function rawReward(w,kind,region=null) {
  const ranges={stick:[3,6,13,47],coal:[2,5,19,53],copper:[2,4,43,129],iron:[2,4,73,213],redstone:[2,5,31,117],lapis:[1,3,7,39],gold:[1,2,317,783],diamond:[1,2,823,1691],emerald:[0,0,2837,7483],amethyst:[1,3,51,163],obsidian:[1,3,67,137],empty:[0,0,7,33],copper_block:[1,3,93,237],tuff:[2,4,47,137],calcite:[2,5,53,149],smooth_basalt:[1,3,61,167],amethyst_block:[1,3,137,317],amethyst_cluster:[1,2,167,337],cobblestone:[2,5,31,97],mossy_cobblestone:[1,3,47,137],stone_bricks:[2,4,67,173],quartz:[2,4,97,237],ancient_debris:[1,1,437,997]};
  if(ranges[kind]){const [a,b,c,d]=ranges[kind];return {kind,quantity:kind==='obsidian'&&isProgressionWorld(w)?1:range(w,a,b),amount:range(w,c,d)};}
  if(kind==='chest')return {kind,quantity:1,amount:range(w,4517,11063),loot:{stick:range(w,10,18),coal:range(w,5,11),iron:range(w,3,7),gold:range(w,1,4),...(region&&permitsGeology(w,region,'diamond')?{diamond:range(w,1,2)}:{}),...(!isProgressionWorld(w)||region&&permitsGeology(w,region,'obsidian')?{obsidian:range(w,isProgressionWorld(w)?1:2,isProgressionWorld(w)?2:5)}:{})}};
  if(kind==='lava')return {kind,amount:range(w,837,1691),burnDamage:range(w,97,157),burnSteps:3};
  if(kind==='tnt')return {kind,percent:range(w,14,23)};
  if(kind==='creeper')return {kind,percent:range(w,11,19)};
  return {kind,quantity:1,amount:0};
}
function regionRisk(region){
  const base=BIOME_RISKS[region.biome?.id]||BIOME_RISKS.surface;
  const extra=STRUCTURE_RISKS[region.structure?.id]||{};
  const risk={};
  const depth=Math.max(0,region.dimension==='overworld'?region.depth:0);
  for(const key of ['tnt','oreTnt','lava','creeper','web','water']){
    const scale=key==='water'?1:1+Math.min(depth,12)*(key==='oreTnt'?.10:.075);
    risk[key]=Math.round(clamp(((base[key]||0)+(extra[key]||0))*scale,0,key==='oreTnt'?.52:.24)*100000)/100000;
  }
  if(region.geology&&region.dimension==='overworld'&&region.depth+1<region.geology.lavaMinLayer)risk.lava=0;
  if(region.generationVersion>=6){
    // Aggregate encounter bands rise with geological depth. Architectural areas
    // are harder than peers without leaping above the next ordinary stratum.
    const generation8Bands={shallow:.32,middle:.43,deep:.42,nether:.36,end:.50};
    const band=region.generationVersion>=8?generation8Bands[region.dimension==='overworld'?stratumOf(region):region.dimension]:(region.dimension==='nether'?.62:region.dimension==='end'?.68:stratumOf(region)==='shallow'?.32:stratumOf(region)==='middle'?.43:.54);
    const hasCreatures=(extra.monsterPool||base.monsterPool||[]).length>0;
    const target=band+(region.structure?(hasCreatures?.075:.04):0)+Math.min(.025,Math.max(0,depth-4)*.004);
    const keys=['tnt','oreTnt','lava','creeper','web'];
    const hazard=f=>{const direct=(risk.tnt+risk.lava+risk.web)*f;return direct+(1-direct)*(1-(1-risk.oreTnt*f)*(1-risk.creeper*f));};
    let lo=0,hi=2.4;for(let i=0;i<24;i++){const mid=(lo+hi)/2;if(hazard(mid)>target)hi=mid;else lo=mid;}
    for(const key of keys)risk[key]=Math.round(clamp(risk[key]*(lo+hi)/2,0,.48)*100000)/100000;
  }
  risk.rewardMultiplier=region.dimension==='overworld'?Math.round((1+depth*.16+Math.max(0,depth-2)*.06)*100)/100:region.dimension==='nether'?2:1;
  risk.monsterPool=[...(extra.monsterPool||base.monsterPool)];
  risk.spawnIntervalMs=extra.spawnIntervalMs||base.spawnIntervalMs;
  return risk;
}
function normalReward(w,region){
  const deep=stratumOf(region)==='deep', nether=region.dimension==='nether';
  const weights=[['stick',14],['coal',11],['copper',9],['iron',12],['redstone',7],['lapis',6],['gold',6],['diamond',deep?5:3],['emerald',3],...(permitsGeology(w,region,'obsidian')?[['obsidian',isProgressionWorld(w)?4.5:1.5]]:[])];
  if(region.biome.id==='lush_caves')weights.push(['stick',8],['coal',3]);
  if(region.biome.id==='dripstone_caves')weights.push(['iron',6]);
  if(region.biome.id==='deep_dark')weights.push(['lapis',5],['diamond',4]);
  if(region.structure?.id==='mineshaft')weights.push(['coal',64],['stick',14]);
  if(region.structure?.id==='amethyst_geode')weights.push(['amethyst',28],['amethyst_block',28],['calcite',24],['smooth_basalt',18]);
  if(region.structure?.id==='trial_chamber')weights.push(['copper',32],['copper_block',40],['tuff',26]);
  if(region.structure?.id==='dungeon')weights.push(['cobblestone',20],['mossy_cobblestone',20]);
  if(region.structure?.id==='stronghold')weights.push(['stone_bricks',16],['lapis',18]);
  if(['stronghold','dungeon','trail_ruins','ancient_city'].includes(region.structure?.id))weights.push(['gold',8],['diamond',5]);
  if(nether)weights.push(['gold',12],['redstone',6]);
  if(!permitsGeology(w,region,'diamond')){
    for(const entry of weights)if(entry[0]==='diamond')entry[1]=0;
  }
  let n=random(w)*weights.reduce((s,v)=>s+v[1],0);
  for(const [kind,weight]of weights){n-=weight;if(n<0){
    const reward=rawReward(w,kind);
    if(kind==='emerald'&&random(w)<.02)reward.jackpot=true;
    return reward;
  }}
  return rawReward(w,'coal');
}
function extraLoot(w,region){
  const pool=['shield','shield','shield','shield','scope','scope','scope','map','trap1',
    ...(region.depth>=1?['trap2']:[]),...(permitsGeology(w,region,'lava')?['bucket']:[]),...(region.dimension==='nether'?['trap3']:[])];
  return random(w)<(region?.structure?.id==='trail_ruins'?.52:region?.structure?.id==='stronghold'?.24:.16)?[{kind:choose(w,pool),quantity:1}]:[];
}
function ordinaryOutcome(outcome){return outcome&&!Object.hasOwn(finds,outcome.kind)&&!['tnt','lava','web','water','creeper'].includes(outcome.kind);}
function explosiveTile(r,t){
  if(t.outcome?.kind==='chest'||t.treasure)return null;
  if(t.outcome?.kind==='tnt'||t.secondaryTnt)return 'tnt';
  if(t.outcome?.kind==='creeper')return 'creeper';
  if(t.trap)return 'trap';
  if(!ordinaryOutcome(t.outcome))return null;
  const roll=random({rng:hashSeed(`${r.layoutSeed||r.id}:creeper:${t.x}:${t.y}`)});
  return roll<regionRisk(r).creeper?'creeper':null;
}
function makeOutcome(w,region) {
  const risk=regionRisk(region);let roll=random(w);
  for(const kind of ['tnt','lava','web','water']){roll-=risk[kind];if(roll<0)return rawReward(w,kind);}
  if(region.dimension==='overworld'){
    const biome=region.biome.id;
    if(biome==='swamp'&&roll<.14)return {kind:'swamp'};
    if(biome==='lush_caves'&&roll<.08)return {kind:'glow_berries'};
    if(biome==='dripstone_caves'&&roll<.06)return {kind:'pointed_dripstone'};
    if(w.refinedExpedition){
      if(['swamp','lush_caves'].includes(biome)&&roll>=.14&&roll<.175)return {kind:'flowering_azalea'};
      if(region.structure?.id==='amethyst_geode'&&roll>=.18&&roll<.215)return {kind:'resonant_amethyst'};
    }
    if((biome==='swamp'||['dungeon','trail_ruins','trial_chamber'].includes(region.structure?.id))&&roll>.34&&roll<.365)
      return {kind:'poison_pot'};
  }
  return normalReward(w,region);
}
function newRegion(w,{dimension='overworld',gx=0,gy=0,depth=gy,forceBiome=null,forceStructure=null,forceMaterial=null,forceStratum=null},now) {
  const stratum=forceStratum||(dimension!=='overworld'?dimension:isProgressionWorld(w)?layerStratum(depth):depth===0?'shallow':depth===1?'middle':depth===2?(random(w)<.78?'middle':'deep'):depth===3?(random(w)<.46?'middle':'deep'):'deep');
  const pool=BIOMES[dimension==='nether'?'nether':dimension==='end'?'end':stratum];
  const biome=clone(forceBiome||choose(w,!Object.keys(w.regions).length&&stratum==='shallow'?pool.filter(b=>b.id==='surface'):pool));
  let structure=forceStructure?clone(forceStructure):null;
  if(!structure&&forceStructure!==false&&dimension==='overworld'&&Object.keys(w.regions).length){
    const order=['trail_ruins','mineshaft','trial_chamber','amethyst_geode','dungeon','stronghold','ancient_city'];
    const options=order.map(id=>STRUCTURES.find(s=>s.id===id)).filter(s=>s.strata.includes(stratum));
    const unseen=options.filter(s=>!array(w.regions).some(r=>r.structure?.id===s.id));
    if(unseen.length)structure=clone(unseen[0]);
    else if(random(w)<.44)structure=clone(choose(w,options));
  }
  if(structure?.id==='ancient_city'){biome.id='deep_dark';biome.name='深暗之域';biome.materials=['sculk'];}
  else if(structure&&biome.id==='deep_dark'){biome.id='deepslate';biome.name='深板岩矿层';biome.materials=['deepslate'];}
  const material=biome.id==='deep_dark'?'sculk':forceMaterial||choose(w,structure?.materials||biome.materials);
  const id=uniqueId(w,dimension==='overworld'?'r':dimension==='nether'?'n':'e');
  const actualStratum=biome.id==='deep_dark'&&depth>=2||structure?.strata?.length===1&&structure.strata[0]==='deep'?'deep':stratum;
  const r={id,name:`${dimension==='overworld'?(actualStratum==='shallow'?'浅层':actualStratum==='middle'?'中层':'深层'):dimension==='nether'?'下界':'末地'} · ${structure?.name||biome.name}`,dimension,gx,gy,depth,stratum:actualStratum,size:SIZE,biome,material,structure,generationVersion:7,layoutSeed:hashSeed(`${w.id}:${id}:layout-v7`),locked:false,noise:0,tiles:[],monsters:[],portals:[],pearlCount:0,pearlAttempts:0,firstPearlAt:firstPearlAt(w),dug:0,total:0,createdAt:now};
  if(isProgressionWorld(w)){r.generationVersion=8;r.geology=geologyRules(w);}
  r.nextSpawnAt=now+regionRisk(r).spawnIntervalMs;
  for(let y=0;y<SIZE;y++)for(let x=0;x<SIZE;x++){
    const bedrock=dimension==='overworld'&&depth>=2&&actualStratum==='deep'&&!structure&&random(w)<.07;
    const tile={x,y,material:bedrock?'bedrock':material,bedrock,dug:false,outcome:null,revealed:null,torch:null,trap:null,lava:null};
    if(!bedrock){
      tile.outcome=makeOutcome(w,r);
      if(dimension==='nether'){
        const exposed=random(w);const kind=exposed<.14?'quartz':exposed<.24?'nether_gold':exposed<.285?'ancient_debris':null;
        if(kind){tile.outcrop={kind,minTier:kind==='ancient_debris'?5:0};tile.outcome=rawReward(w,kind==='nether_gold'?'gold':kind);}
      }
      if(ordinaryOutcome(tile.outcome)){tile.secondaryTnt=random(w)<regionRisk(r).oreTnt?rawReward(w,'tnt'):null;tile.bonusItems=extraLoot(w,r);}r.total++;
    }
    r.tiles.push(tile);
  }
  const shaft=isProgressionWorld(w)&&structure?.id==='mineshaft'?mineshaftFloorPlan(SIZE):null;
  if(shaft)r.railNetwork=shaft.railNetwork;
  for(const {x,y,scene}of shaft?.cells??createStructureScene(structure?.id||(dimension==='end'?'end_altar':''),SIZE,now,r.layoutSeed)){
    const t=r.tiles[y*SIZE+x];if(!t.bedrock)r.total--;t.bedrock=false;t.dug=true;t.scene=scene;t.outcome=null;t.secondaryTnt=null;t.bonusItems=[];delete t.outcrop;
  }
  if(structure?.id==='stronghold'){
    const t=r.tiles.find(t=>t.scene?.kind==='end_portal');
    const portal={id:uniqueId(w,'end-frame'),type:'end',x:t.x,y:t.y,width:1,height:1,active:false,collapsed:false,uses:0,capacity:null,targetRegionId:null,ownerId:null,visitors:[],createdAt:now,requiresEyes:true};
    r.portals.push(portal);t.portal=portal.id;
  }
  ensureTransport(r,now);
  w.regions[id]=r;
  return r;
}
export {newRegion as generateRegion};
/** Idempotent live upgrade. Tile repairs use an independent RNG; already awarded
 * results, balances, inventory other than retired pearls, and player positions stay.
 * Old escrow/inventory pearls are expanded once, after the schema marker is set. */
export function migrateWorld(w,now=w.startedAt){
  if((w.schemaVersion||0)>=WORLD_SCHEMA_VERSION)return false;
  const previous=w.schemaVersion||0;
  const ownTransport=array(w.regions).some(r=>r.transportVersion>=1);
  // Preserve the committed fuse policy across both concurrently deployed builds.
  for(const e of w.explosions||[])if(e.type==='tnt'&&e.status==='fusing'&&e.damagePolicyVersion===undefined){
    if(previous>=7&&ownTransport)e.damagePolicyVersion=EXPLOSION_POLICY.version;
    else if(previous===7&&w.interactionVersion!==1)e.damagePolicyVersion=7;
  }
  for(const p of array(w.players))initializeInventoryState(p);
  // Never re-roll a paid cell or touch an existing wallet during a geology upgrade.
  for(const r of array(w.regions)){
    upgradeRailPower(r.railNetwork,now);
    if(permitsGeology(w,r,'diamond'))continue;
    for(const t of r.tiles){
      if(t.dug)continue;
      if(t.outcome?.kind==='diamond'){
        t.outcome=rawReward({rng:hashSeed(`${w.id}:${r.id}:${t.x}:${t.y}:iron`)},'iron');
        for(const p of array(w.players))delete p.scans?.[`${r.id}:${t.x}:${t.y}`];
      }
      if(t.outcome?.loot)delete t.outcome.loot.diamond;
      if(t.bonusItems)t.bonusItems=t.bonusItems.filter(b=>b.kind!=='diamond');
    }
  }
  for(const l of w.market||[])if(l.item==='redstone_block'&&active(w.players[l.sellerId]))put(w.players[l.sellerId],'redstone',9*l.quantity);
  w.market=(w.market||[]).filter(l=>l.item!=='redstone_block');
  for(const p of array(w.players))if(inv(p,'redstone_block')>0){
    put(p,'redstone',inv(p,'redstone_block')*9);delete p.inventory.redstone_block;
  }
  // Schema nine reconciles both schema-eight builds. No geology, paid receipt,
  // wallet, portal visit or inventory quantity is regenerated by this upgrade.
  if(previous>=6){for(const r of array(w.regions))ensureTransport(r,now);w.schemaVersion=WORLD_SCHEMA_VERSION;return true;}
  const ordinary=new Set(ORDINARY_MATERIALS);
  for(const r of array(w.regions)){
    let material;
    if(r.id===w.startRegionId)material='stone';
    else if(r.biome?.id==='deep_dark'||r.structure?.id==='ancient_city')material='sculk';
    else if(ordinary.has(r.material))material=r.material;
    else {
      const choices=[...new Set((r.biome?.materials||[]).filter(id=>ordinary.has(id)))];
      if(!choices.length)choices.push(r.dimension==='nether'?'netherrack':r.dimension==='end'?'endstone':r.depth>=2?'deepslate':'stone');
      const counts=Object.fromEntries(choices.map(id=>[id,0]));
      for(const t of r.tiles)if(!t.bedrock&&Object.hasOwn(counts,t.material))counts[t.material]++;
      // A stable mode minimizes visual changes; ties retain the biome's first choice.
      material=choices.reduce((best,id)=>counts[id]>counts[best]?id:best,choices[0]);
    }
    r.material=material;
    const local={rng:hashSeed(`${w.id}:${r.id}:schema4-repair`)};
    const changedScans=new Set();let newlyMineable=0;
    for(const t of r.tiles){
      const oldArrival=t.dug&&t.revealed?.kind==='empty'&&t.revealed.name==='抵达空地'&&!t.revealed.by&&!t.revealed.amount&&!t.revealed.quantity&&!t.revealed.collection?.claimed&&!t.outcome&&!t.torch&&!t.trap&&!t.portal&&!t.lava&&!t.materialOverride&&t.material!=='obsidian'&&!(r.lavaFields||[]).some(f=>f.cells.includes(t.y*r.size+t.x))&&!(r.portals||[]).some(p=>t.x>=p.x&&t.x<p.x+p.width&&t.y>=p.y&&t.y<p.y+p.height);
      if(oldArrival){t.dug=false;t.revealed=null;t.outcome=normalReward(local,r);newlyMineable++;}
      if(t.bedrock&&!(r.dimension==='overworld'&&r.depth>=2)){
        t.bedrock=false;t.material=material;
        if(!t.dug){t.outcome=normalReward(local,r);changedScans.add(`${r.id}:${t.x}:${t.y}`);newlyMineable++;}
      }
      if(!t.dug&&['chest','creeper'].includes(t.outcome?.kind)){
        t.outcome=normalReward(local,r);changedScans.add(`${r.id}:${t.x}:${t.y}`);
      }
      if(t.bedrock)continue;
      if(t.material==='obsidian'||t.materialOverride==='obsidian'){
        t.material='obsidian';t.materialOverride='obsidian';
      }else t.material=material;
    }
    for(const p of array(w.players))for(const key of changedScans)delete p.scans?.[key];
    r.monsters=(r.monsters||[]).filter(m=>m.type!=='creeper');
    r.total=Number.isSafeInteger(r.total)?r.total+newlyMineable:r.tiles.filter(t=>!t.bedrock).length;
    // The old counter never counted the artificial arrival square. Keep genuine
    // mining counters and the dragon's already-frozen finish target verbatim.
    r.generationVersion=r.generationVersion||Math.min(previous,3);
    r.stratum=r.stratum||stratumOf(r);
    if(previous<5){
      for(const t of r.tiles){
        if(t.dug||t.bedrock)continue;
        if(['scope','map','shield','bucket','trap1','trap2','trap3'].includes(t.outcome?.kind)){
          const bonus={kind:t.outcome.kind,quantity:t.outcome.quantity||1};t.outcome={kind:t.material||r.material,quantity:0,amount:0};t.bonusItems=[...(t.bonusItems||[]),bonus];
          for(const p of array(w.players))delete p.scans?.[`${r.id}:${t.x}:${t.y}`];
        }
        if(ordinaryOutcome(t.outcome)&&t.secondaryTnt===undefined){
          // Never hide new charges beneath a legacy torch or an already decided outcome.
          t.secondaryTnt=null;
        }
      }
    }
  }
  w.explosions=w.explosions||[];
  w.deepDiscoveries=w.deepDiscoveries??w.deepThrows??0;
  const retired=new Map();
  for(const p of array(w.players)){
    const count=Number.isSafeInteger(inv(p,'pearl'))?Math.max(0,inv(p,'pearl')):0;
    if(count)retired.set(p.id,count);
    delete p.inventory.pearl;
    if(previous<5){p.shield=(p.shield||0)+inv(p,'shield');delete p.inventory.shield;p.balanceEvents=p.balanceEvents||[];p.balanceSequence=p.balanceSequence||0;p.noticeSequence=p.noticeSequence??p.notices?.length??0;}
    if(previous<6){
      p.weaponUnlocked=active(p)&&!!(p.netherUnlocked||w.endUnlocked||p.weapon);
      p.enchantUnlocked=active(p)&&!!(p.netherUnlocked||p.endUnlocked||Object.keys(p.enchants||{}).length);
      p.eyeContribution=p.eyeContribution||0;
      for(const t of p.tools||[])if(t.durabilityVersion!==6&&['wood_pickaxe','stone_pickaxe','copper_pickaxe'].includes(t.type)){t.durability*=2;t.maxDurability*=2;t.durabilityVersion=6;}
    }
  }
  if(previous<6){
    for(const entry of w.market||[])for(const t of entry.tools||[])if(t.durabilityVersion!==6&&['wood_pickaxe','stone_pickaxe','copper_pickaxe'].includes(t.type)){t.durability*=2;t.maxDurability*=2;t.durabilityVersion=6;}
    w.endGate=w.endGate||makeEndGate({rng:hashSeed(`${w.id}:end-eye-migration`)});
    if(w.endRegionId){w.endGate.eyes=END_EYES_REQUIRED;w.endGate.opened=true;w.endGate.legacy=true;}
  }
  for(const entry of w.market||[])if(entry.item==='pearl'&&Number.isSafeInteger(entry.quantity)&&entry.quantity>0)retired.set(entry.sellerId,(retired.get(entry.sellerId)||0)+entry.quantity);
  w.market=(w.market||[]).filter(entry=>entry.item!=='pearl');
  for(const r of array(w.regions))ensureTransport(r,now);
  w.schemaVersion=WORLD_SCHEMA_VERSION;
  // Marking the schema before expansion also prevents accidental re-entry from
  // a view/tick during an API retry; the whole snapshot commits under server CAS.
  for(const [id,count]of retired){
    const p=w.players[id];if(!p)continue;
    if(w.status==='active'&&!w.dragon.defeatedAt&&active(p)){
      const source=w.regions[p.regionId]?.dimension==='end'?(w.regions[p.endReturnAnchor?.regionId]||w.regions[w.startRegionId]):w.regions[p.regionId]||w.regions[w.startRegionId];
      for(let i=0;i<count;i++)expandFromPearl(w,p,source,now,{legacy:true});
      notice(p,`升级已将 ${count} 颗旧背包／托管珍珠自动用于公开扩区；你的所在位置和其他资产未改变。`,'explore',now);
    }else notice(p,`本局已锁图或结算，${count} 颗旧珍珠已退役；其他资产与结算记录保持。`,'info',now);
  }
  return true;
}
function getTile(r,x,y){if(!Number.isInteger(x)||!Number.isInteger(y)||x<0||y<0||x>=r.size||y>=r.size)error('请选择矿区内的方格。');return r.tiles[y*r.size+x];}
function getPlayer(w,id){const p=w.players[id];if(!p)error('请先输入矿工名加入本局。');return p;}
function getRegion(w,p){const r=w.regions[p.regionId];if(!r)error('矿区不存在。');return r;}
function requireActive(w,p,now,action){if(w.status!=='active')error('本局已结算，请等待新一局。');if(!active(p))error('你已经结算，本局不能重新入场；可观看或加入另一房间。');if(p.settlementPending)error('正在等待已触发的爆炸清算，随后自动结算。');if(p.webUntil>now&&!webSafeActions.has(action))error(`被束缚中，还需 ${Math.ceil((p.webUntil-now)/1000)} 秒。`);}
function credit(w,p,amount,r,{fixed=false,cause='开采',now=w.startedAt}={}) {
  if(p.pendingBankruptcy)return 0;
  if(w.dragon.defeatedAt&&!fixed)return 0;
  const n=fixed?Math.max(0,Math.round(amount)):miningCredit(amount,r,{level:p.level,fortune:!!p.enchants.fortune,rewardPenalty:w.rewardPenalty});
  p.balance+=n;p.totalEarned+=n;balanceEvent(p,n,cause,now);return n;
}
function shieldBlock(p,kind,now) {
  if(p.shield>0){p.shield--;notice(p,'盾牌挡住了冲击。','safe',now);return true;}
  return false;
}
function lose(p,amount,cause='风险',now=Date.now()){if(p.provisions?.charges>0&&amount>0){amount=Math.ceil(amount*.75);p.provisions.charges--;}const n=Math.min(p.balance,Math.max(0,Math.round(amount)));p.balance-=n;p.totalLost+=n;balanceEvent(p,-n,cause,now);if(p.balance<=0)p.pendingBankruptcy=true;return n;}
function explosion(w,p,r,percent,kind,now,baseBalance=p.balance,damagePolicyVersion=EXPLOSION_POLICY.version) {
  if(shieldBlock(p,kind,now))return 0;
  const damage=explosionCharge({baseBalance,percent,kind,region:r,blastGuard:!!p.enchants.blast_guard,damagePolicyVersion});
  return lose(p,useArmor(p,'chestplate',damage,{immunity:true}),nameOf(kind),now);
}
function pendingExplosions(w,p){return (w.explosions||[]).filter(e=>e.status==='fusing'&&e.targetIds.includes(p.id));}
function startExplosion(w,p,r,outcome,now){
  const event={id:uniqueId(w,'blast'),type:outcome.kind,regionId:r.id,x:p.x,y:p.y,startedAt:now,explodeAt:now+EXPLOSION_FUSE_MS,status:'fusing',resolvedAt:null,hp:outcome.kind==='creeper'?34:null,maxHp:outcome.kind==='creeper'?34:null,triggeredByName:p.name,targetIds:[p.id],baseBalances:{[p.id]:p.balance},losses:{},percent:outcome.percent||(outcome.kind==='tnt'?18:14),damagePolicyVersion:EXPLOSION_POLICY.version};
  w.explosions.push(event);
  notice(p,event.type==='creeper'?'嘶——！':'引信燃起！','danger',now);
  log(w,`${p.name} 触发了${nameOf(event.type)}，${EXPLOSION_FUSE_MS/1000} 秒引信开始。`,'danger',now);
  return event;
}
function resolveExplosion(w,e,now,{force=false}={}){
  if(e.status!=='fusing'||(!force&&now<e.explodeAt))return false;
  // State is marked before payout; the saved state + API receipt is the once-only
  // authority, and repeated tick at the same or a later time cannot reapply loss.
  e.status='exploded';e.resolvedAt=now;e.hp=0;
  const r=w.regions[e.regionId];
  if(e.type==='tnt'&&r?.railNetwork)damageRails(r.railNetwork,e.x,e.y,now);
  for(const id of e.targetIds){
    const p=w.players[id];if(!active(p))continue;
    const amount=explosion(w,p,r,e.percent,e.type,now,e.baseBalances[id],e.damagePolicyVersion??0);e.losses[id]=amount;
    if(amount)notice(p,'爆炸！','danger',now);
  }
  const t=r?.tiles[e.y*r.size+e.x];
  if(t?.revealed?.eventId===e.id){if(!t.revealed.keepsReward){t.revealed.kind='empty';t.revealed.name='已炸空';}t.revealed.explodedAt=now;t.revealed.historicalEvent='tnt';t.revealed.explosionLoss=Object.values(e.losses).reduce((n,v)=>n+v,0);}
  return true;
}
function finishPendingSettlements(w,now){
  for(const p of array(w.players))if(active(p)&&p.settlementPending&&!pendingExplosions(w,p).length)settlePlayer(w,p,p.settlementPending.reason,now,{force:true});
}
function applyLava(w,p,r,outcome,now) {
  if(shieldBlock(p,'lava',now))return {loss:0,blocked:true};
  const stacks=p.burn?(p.burn.stacks||1)+1:1;
  const scale=(r.dimension==='nether'?1.5:1)*Math.pow(1.2,stacks-1);
  const guard=p.enchants.lava_guard?.65:1;
  const amount=outcome.amount||range(w,837,1691);
  const damage=useArmor(p,'boots',Math.round(amount*scale*guard),{immunity:true});
  const lost=lose(p,damage,'岩浆',now);
  p.burn=p.enchants.fire_resistance?null:{steps:outcome.burnSteps||3,damage:Math.round((outcome.burnDamage||127)*scale),stacks};
  return {loss:lost,blocked:false};
}
function clearBurn(p,now){if(p.burn)notice(p,'水流扑灭了持续灼烧。','safe',now);p.burn=null;}
function monsterDef(type){return ({warden:{name:'监守者',hp:280,damage:947,xp:300,interval:8_000},zombie:{name:'僵尸',hp:58,damage:213,xp:45,interval:8_000},skeleton:{name:'骷髅',hp:64,damage:271,xp:55,interval:9_000},spider:{name:'蜘蛛',hp:43,damage:179,xp:35,interval:7_000},ghast:{name:'恶魂',hp:93,damage:341,xp:80,interval:9_000},blaze:{name:'烈焰人',hp:88,damage:313,xp:75,interval:8_000},enderman:{name:'末影人',hp:112,damage:397,xp:95,interval:7_000},breeze:{name:'旋风人',hp:104,damage:337,xp:85,interval:7_000},bogged:{name:'沼骸',hp:82,damage:299,xp:70,interval:8_000}})[type];}
function spawnMonster(w,r,type,x,y,now) {
  const def=monsterDef(type);const m={id:uniqueId(w,'mob'),type,name:def.name,hp:def.hp,maxHp:def.hp,x,y,lastAttackAt:now,nextAttackAt:now+gameDurationMs(def.interval)};
  r.monsters.push(m);return m;
}
function award(w,p,id,now) {
  if(p.pendingBankruptcy||!active(p))return false;
  if(w.firsts[id])return false;
  const def=ACHIEVEMENTS.find(a=>a.id===id);if(!def)return false;
  w.firsts[id]=p.id;
  const amount=def.reward;p.balance+=amount;p.totalEarned+=amount;balanceEvent(p,amount,def.name,now);
  const record={...def,playerId:p.id,playerName:p.name,at:now};w.achievements.push(record);p.achievements.push(id);
  if(id!=='first_trade')log(w,`${p.name} 达成「${def.name}」。`,'achievement',now);
  return true;
}
function maybeBucket(w,p,id,now){if(id==='bucket'){p.portalUnlocked=true;award(w,p,'first_bucket',now);}}
function equipped(p){return p.tools.find(t=>t.id===p.equippedToolId)||p.tools.find(t=>t.durability>0);}
function pickCost(t,r){
  if(r.dimension==='overworld'&&stratumOf(r)==='shallow')return 1;
  if(t.type==='stone_pickaxe')return 4;
  if(['wood_pickaxe','copper_pickaxe'].includes(t.type))return 2;
  return r.dimension==='nether'&&t.type==='iron_pickaxe'?2:1;
}
function toolUsable(t,r,tile=null){
  const d=PICKS[t.type];if(!d||t.durability<pickCost(t,r))return false;
  if(r.dimension==='overworld'&&stratumOf(r)==='middle'&&d.tier<1)return false;
  if(tile?.outcrop)return r.dimension==='nether'&&d.tier>=tile.outcrop.minTier;
  if(r.dimension==='nether')return d.nether||(!tile&&r.tiles.some(t=>!t.dug&&t.outcrop&&d.tier>=t.outcrop.minTier));
  return (r.dimension!=='overworld'||stratumOf(r)!=='deep'||d.tier>=2)&&(r.dimension!=='end'||d.tier>=2);
}
// Continue from the last hand-selected tier. A missing tier is skipped, never
// an excuse to reorder the backpack or discard a tool usable on another floor.
function refillPick(p,r,type){
  const tier=PICKS[type].tier,tiers=Object.keys(PICKS).length;
  const rank=t=>(PICKS[t.type].tier-tier+tiers)%tiers;
  const best=tools=>tools.reduce((a,b)=>!a||rank(b)<rank(a)?b:a,null);
  const remaining=p.tools.filter(t=>t.durability>0);
  const next=best(remaining.filter(t=>toolUsable(t,r)))||best(remaining);
  p.equippedToolId=next?.id||null;
}
function consumePick(w,p,r,t,now) {
  const cost=pickCost(t,r);t.durability-=cost;
  if(t.durability<=0){
    let refund=PICKS[t.type].refund;
    if(t.type==='diamond_pickaxe'&&r.dimension==='nether')refund=1;
    if(t.type==='netherite_pickaxe'){put(p,'diamond',1);refund=r.dimension==='overworld'?2:1;}
    if(r.dimension==='end'&&t.type!=='netherite_pickaxe')refund=0;
    else refund+=(t.enchants.salvage||0);
    if(t.supplierId)recordContribution(w,w.players[t.supplierId],`supplied-tool:${t.tradeReceipt}`,'supply',2,now);
    if(refund)put(p,'stick',refund);
    p.tools=p.tools.filter(x=>x.id!==t.id);
    refillPick(p,r,t.type);
    notice(p,`${nameOf(t.type)} 已崩坏${refund?`，回收 ${refund} 根木棍`:''}。`,'warning',now);
  }
}
function returnEscrow(w,p,listing){if(listing.tools)for(const t of listing.tools)addTool(w,p,t.type,t);else if(Object.values(listing.origins||{}).some(n=>n>0)){for(const [tier,n]of Object.entries(listing.origins))if(n>0)addItem(w,p,listing.item,n,tier);}else addItem(w,p,listing.item,listing.quantity,'shallow');}
function settlePlayer(w,p,reason,now,{force=false}={}) {
  if(!active(p))return p.settlement;
  const pending=pendingExplosions(w,p);
  if(!force&&pending.length){
    const readyAt=Math.max(...pending.map(e=>e.explodeAt));
    if(!p.settlementPending)notice(p,'已提交结算，正在等待已触发的爆炸到点清算；期间不能操作或交易。','warning',now);
    p.settlementPending={reason,readyAt};
    w.market=w.market.filter(l=>l.sellerId!==p.id);
    return null;
  }
  if(p.pendingBankruptcy)p.balance=0;
  const record={id:uniqueId(w,'settlement'),economyVersion:w.economyPolicyVersion||'2.5.2',payoutMode:isProgressionWorld(w)?'fixed_1_to_1':'cohort_curve',playerId:p.id,name:p.name,amount:Math.max(0,p.balance),balance:Math.max(0,p.balance),at:now,reason,mined:p.mined,participationVersion:w.participationVersion||null,contribution:contributionView(p),level:p.level,totalEarned:p.totalEarned,totalLost:p.totalLost,rewardPoints:null,payoutStatus:'pending_round'};
  w.settlements.push(record);p.settlement=record;p.status='settled';p.settledAt=now;p.settlementPending=null;
  w.market=w.market.filter(l=>l.sellerId!==p.id);
  p.inventory={};p.tools=[];p.armor=[];p.chestReceipt=null;p.supplyCredits={};p.equippedToolId=null;p.shield=0;p.burn=null;p.mapTarget=null;p.scans={};p.weapon=null;p.enchants={};p.webUntil=0;p.poisonSteps=0;delete p.poisonTicks;p.mineReadyAt=0;p.tntStreak=0;p.bucketContent=null;p.provisions=null;p.fishing=null;p.foodLots={};p.level=0;p.xp=0;p.levelUnlocked=false;p.netherUnlocked=false;p.endUnlocked=false;p.weaponUnlocked=false;p.enchantUnlocked=false;p.eyeContribution=0;p.portalUnlocked=false;p.returnAnchor=null;p.endReturnAnchor=null;p.pearlThrows=0;p.pearlDiscoveries=0;
  // A cart is a persistent world fixture. Settlement retires its owner's cargo
  // once and releases the empty, stationary vehicle instead of leaving a locked
  // obstruction or crediting either its contents or chassis to the wallet.
  for(const r of array(w.regions))for(const cart of r.carts||[])settleCartCargo(cart,p,now);
  log(w,`${p.name} 已结算 ${money(record.amount)} 绿宝石（${reason}）。`,'settlement',now);
  return record;
}
function autoSettle(w,p,now){updateProgression(w,p);if(p.settlementPending)return;if(active(p)&&(p.balance<=0||p.pendingBankruptcy))settlePlayer(w,p,'绿宝石归零／破产',now);else if(active(p)&&!w.camp&&p.tools.length===0&&!canRecoverTool(w,p))settlePlayer(w,p,'镐子耗尽且没有可用补给',now);}
function endWorld(w,reason,now) {
  if(w.status==='ended')return;
  for(const e of w.explosions||[])resolveExplosion(w,e,now,{force:true});
  for(const p of array(w.players))if(active(p))settlePlayer(w,p,reason,now,{force:true});
  finalizeRewardPoints(w,now);
  w.status='ended';w.endReason=reason;w.endedAt=now;
  w.winners=[...w.settlements].sort((a,b)=>b.amount-a.amount||a.at-b.at).slice(0,3);
  // Settlement records retain awards; balances and all active-round progress are cleared.
  for(const p of array(w.players))p.balance=0;
  log(w,`本局结束：${reason}。所有奖励已经结算。`,'settlement',now);
}
function totalBlocks(w){return array(w.regions).reduce((n,r)=>n+r.total,0);}
function dugBlocks(w){return array(w.regions).reduce((n,r)=>n+r.dug,0);}
function checkEnd(w,now){
  if(w.status!=='active')return;
  if(now>=w.endsAt){endWorld(w,'24 游戏小时限时到达',now);return;}
  if(w.dragon.defeatedAt){
    if((w.postDragonDug||0)>=w.postDragonTarget){endWorld(w,'屠龙后 5% 固定地图收尾目标完成',now);return;}
    if((w.newPlayersAfterDragon||0)>(w.oldPlayersAtDragon||0)){endWorld(w,'屠龙后新玩家人数超过老玩家人数',now);}
  }
}
export function createWorld({now=Date.now(),seed=1,id=`round-${now}`,policyVersion=PROGRESSION_VERSION,refinedExpedition=policyVersion===PROGRESSION_VERSION,civilization=policyVersion===PROGRESSION_VERSION&&refinedExpedition}={}) {
  const w={schemaVersion:WORLD_SCHEMA_VERSION,id,startedAt:now,endsAt:now+DAY,gameHourMs:HOUR,status:'active',endedAt:null,endReason:null,revision:0,rng:hashSeed(seed),sequence:0,players:{},regions:{},logs:[],market:[],achievements:[],firsts:{},settlements:[],explosions:[],expansionCount:0,deepThrows:0,deepDiscoveries:0,endThrowAt:0,endRegionId:null,netherUnlocked:false,endUnlocked:false,rewardPenalty:0,postDragonTarget:null,postDragonDug:0,oldPlayersAtDragon:0,newPlayersAfterDragon:0,dragon:{unlockedAt:null,defeatedAt:null,hp:500,maxHp:500,multiplier:.5,stage:0,appliedDebuffs:{},globalTwelveHour:false,lastHitAt:null}};
  w.refinedExpedition=refinedExpedition;
  if(civilization)initializeCivilization(w,now);
  if(policyVersion===PROGRESSION_VERSION){w.economyPolicyVersion=PROGRESSION_VERSION;w.firstNetherPortalBuiltAt=null;}
  w.endThrowAt=range(w,5,10);
  w.endGate=makeEndGate(w);
  const r=newRegion(w,{gx:0,gy:0,depth:0,forceMaterial:'stone'},now);w.startRegionId=r.id;
  log(w,'新矿区开放：带好木镐和火把，所有人共享这座矿山。','info',now);
  return w;
}
export function join(w,{id,name},now=Date.now()) {
  tick(w,now);
  if(w.status!=='active')error('本局已结算，新一局即将开放。');
  if(typeof id!=='string'||!id||id.length>160)error('无效的矿工会话。');
  if(['__proto__','constructor','prototype'].includes(id))error('无效的矿工会话。');
  if(Object.hasOwn(w.players,id))return w.players[id];
  const cleaned=String(name||'').trim().replace(/[<>\x00-\x1f]/g,'').slice(0,16);
  if(cleaned.length<2)error('矿工名字需要 2–16 个字符。');
  if(array(w.players).some(p=>p.name===cleaned))error('这个矿工名字已被使用，请换一个。');
  const p={id,name:cleaned,balance:START_BALANCE,totalEarned:0,totalLost:0,regionId:w.startRegionId,x:4,y:4,inventory:{stick:6,coal:3,torch:4},tools:[],equippedToolId:null,shield:0,balanceEvents:[],balanceSequence:0,noticeSequence:0,webUntil:0,burn:null,enchants:{},level:0,levelUnlocked:false,xp:0,weapon:null,netherUnlocked:false,endUnlocked:false,weaponUnlocked:false,enchantUnlocked:false,eyeContribution:0,portalUnlocked:false,status:'active',mined:0,joinedAt:now,lastSeen:now,lastActionAt:0,lastMineAt:0,lastAttackAt:0,pearlThrows:0,pearlDiscoveries:0,pearlProgress:null,mapTarget:null,scans:{},notices:[],achievements:[],settlement:null,settlementPending:null,bucketContent:null,returnAnchor:null,endReturnAnchor:null};
  if(w.participationVersion==='3.0.1')p.survivalVersion='3.0.1';
  initializeInventoryState(p);
  for(let i=0;i<START_WOOD_PICKS;i++)addTool(w,p,'wood_pickaxe');
  w.players[id]=p;updateProgression(w,p);
  if(w.dragon.defeatedAt)w.newPlayersAfterDragon++;
  log(w,`${cleaned} 带着 ${START_WOOD_PICKS} 把木镐、4 支火把和 ${money(START_BALANCE)} 绿宝石加入矿区。`,'join',now);
  checkEnd(w,now);return p;
}
function initLavaFields(w,r) {
  if(r.lavaFields)return;
  r.lavaFields=[];
  for(const t of r.tiles){
    if(t.bedrock||t.outcome?.kind!=='lava')continue;
    const neighbors=[[0,-1],[1,0],[0,1],[-1,0]].map(([dx,dy])=>({x:t.x+dx,y:t.y+dy})).filter(c=>c.x>=0&&c.y>=0&&c.x<r.size&&c.y<r.size&&!r.tiles[c.y*r.size+c.x].bedrock&&!r.tiles[c.y*r.size+c.x].scene&&!r.tiles[c.y*r.size+c.x].outcrop);
    // A source covers itself and at most two/four cardinal neighbors, never a radius of three/five.
    const count=r.dimension==='nether'?4:2;
    const selected=[];
    while(neighbors.length&&selected.length<count)selected.push(neighbors.splice(range(w,0,neighbors.length-1),1)[0]);
    r.lavaFields.push({id:uniqueId(w,'lava'),x:t.x,y:t.y,cells:[t.y*r.size+t.x,...selected.map(c=>c.y*r.size+c.x)],revealed:false,base:clone(t.outcome)});
  }
}
function revealLavaField(r,f){f.revealed=true;for(const i of f.cells){const t=r.tiles[i];if(!railOverlay(r,t.x,t.y)&&!t.bedrock&&!t.scene&&!t.outcrop&&!t.treasure&&!['swamp','chest'].includes(t.revealed?.kind)&&t.outcome?.kind!=='chest'&&!t.deployment&&!t.portal&&!t.torch&&!cartAt(r,t.x,t.y))t.lava={sourceId:f.id,warning:!t.dug};}}
function removeLavaCell(r,t){
  const i=t.y*r.size+t.x;
  for(const f of r.lavaFields||[]){
    if(f.x===t.x&&f.y===t.y){
      for(const index of f.cells){const cell=r.tiles[index];if(cell.lava?.sourceId===f.id)cell.lava=null;if(cell.dug&&cell.revealed?.kind==='lava')cell.revealed={...cell.revealed,kind:'empty',name:'岩浆已退去',amount:0};}
      f.cells=[];
    }else f.cells=f.cells.filter(c=>c!==i);
  }
  r.lavaFields=(r.lavaFields||[]).filter(f=>f.cells.length);
  t.lava=null;if(t.outcome?.kind==='lava')t.outcome=rawEmpty();
}
function rawEmpty(){return {kind:'empty',amount:0,quantity:0};}
function invalidatePrivateTargets(w,r,t,miner,now){
  for(const p of array(w.players)){
    if(p.mapTarget?.regionId===r.id&&p.mapTarget.x===t.x&&p.mapTarget.y===t.y){
      if(p.id!==miner.id)notice(p,`藏宝图目标已被 ${miner.name} 挖取，指引与私人宝箱已失效。`,'warning',now);
      p.mapTarget=null;
    }
    delete p.scans[`${r.id}:${t.x}:${t.y}`];
  }
}
function pearlEligibility(w,r){
  if(isProgressionWorld(w))return pearlPacing(w,r).eligibilityRate;
  const count=array(w.regions).filter(v=>v.dimension===r.dimension).length;
  return clamp(1/(1+Math.max(0,count-6)*.065+Math.max(0,r.gy-4)*.35+Math.max(0,Math.abs(r.gx)-8)*.18),.08,1)*(w.endUnlocked?.5:1);
}
function awardPearl(w,p,r,now){
  if(!w.refinedExpedition)return historicalAwardPearl(w,p,r,now);
  const {cap,attempts}=pearlSchedule(r);
  if(w.dragon.defeatedAt||(!isProgressionWorld(w)&&r.dimension==='end')||r.pearlCount>=cap)return null;
  r.pearlAttempts++;
  const ordinal=r.pearlFirstPending?0:attempts.indexOf(r.pearlAttempts);
  delete r.pearlFirstPending;
  if(ordinal<0||random(w)>=pearlChance(w,r,ordinal))return null;
  r.pearlCount++;
  const expanded=expandFromPearl(w,p,r,now);
  notice(p,'裂隙延伸，新的矿区显现。','explore',now);
  return expanded;
}
function historicalAwardPearl(w,p,r,now){
  if(w.dragon.defeatedAt||(!isProgressionWorld(w)&&r.dimension==='end')||r.pearlCount>=5)return null;
  const pacing=isProgressionWorld(w)?pearlPacing(w,r):null;
  const eligible=pearlEligibility(w,r);if(!pacing&&eligible<1&&random(w)>=eligible)return null;
  r.pearlAttempts++;
  const appears=r.pearlCount===0?r.pearlAttempts>=(pacing?.firstAt||r.firstPearlAt):random(w)<(pacing?.subsequentRate??.024);
  if(!appears)return null;
  r.pearlCount++;
  const expanded=expandFromPearl(w,p,r,now);
  notice(p,'裂隙延伸，新的矿区显现。','explore',now);
  return expanded;
}
function rewardOutcome(w,p,r,outcome,now){
  const result={kind:outcome.kind,name:nameOf(outcome.kind),quantity:outcome.quantity||0,amount:0};
  if(outcome.kind==='chest'){
    for(const [id,q]of Object.entries(outcome.loot||{}))put(p,id,q);
    result.amount=credit(w,p,outcome.amount||0,r,{cause:'藏宝箱',now});result.loot=clone(outcome.loot||{});
  }else if(outcome.kind==='tnt'){
    const event=startExplosion(w,p,r,outcome,now);
    result.kind='empty';result.name='已开采';result.quantity=0;result.eventId=event.id;result.eventType=event.type;
  }else if(outcome.kind==='lava'){
    result.amount=-applyLava(w,p,r,outcome,now).loss;
  }else if(outcome.kind==='web'){
    if(p.enchants.web_guard)notice(p,'蛛网行者附魔抵消了蛛网。','safe',now);
    else if(!shieldBlock(p,'web',now)){
      const duration=useArmor(p,'chestplate',WEB_MS,{immunity:true});
      if(duration)p.webUntil=now+duration;
    }
  }else if(outcome.kind==='water')clearBurn(p,now);
  else if(outcome.kind==='swamp'){
    clearBurn(p,now);p.poisonSteps=0;delete p.poisonTicks;
    addItem(w,p,'stick',2);result.bonusItems=[{kind:'stick',quantity:2,name:'木棍'}];
    notice(p,'睡莲净化了毒素与灼烧，捡到 2 根木棍。','safe',now);
  }else if(outcome.kind==='flowering_azalea'){
    const sticks=range(w,2,4);
    put(p,'stick',sticks);put(p,'torch',1);
    result.bonusItems=[{kind:'stick',quantity:sticks,name:'木棍'},{kind:'torch',quantity:1,name:'火把'}];
    notice(p,'杜鹃花根下藏着一束引火木。','loot',now);
  }else if(outcome.kind==='resonant_amethyst'){
    let regrown=0;
    for(const {scene} of r.tiles){
      if(scene?.kind!=='budding_amethyst'||!scene.renewable||scene.readyAt<=now)continue;
      scene.readyAt=now;scene.ready=true;regrown++;
    }
    put(p,'amethyst',1);
    result.bonusItems=[{kind:'amethyst',quantity:1,name:nameOf('amethyst')}];
    notice(p,regrown?`晶洞回响，${regrown} 处晶簇重新长成！`:'晶洞传来回声，捡到一枚紫水晶。','loot',now);
  }else if(outcome.kind==='glow_berries'){
    let count=0;
    for(const t of r.tiles){
      if(t.dug||t.bedrock||Math.max(Math.abs(t.x-p.x),Math.abs(t.y-p.y))!==1)continue;
      const kind=explosiveTile(r,t);
      if(!kind)continue;
      const label=kind==='trap'?'trap'+t.trap.tier:kind;
      p.scans[`${r.id}:${t.x}:${t.y}`]={kind:label,name:nameOf(label),description:'发光浆果照出'+nameOf(label),at:now};count++;
    }
    notice(p,`发光浆果照出邻近 ${count} 处危险，仅你可见。`,'safe',now);
  }else if(outcome.kind==='pointed_dripstone'){
    put(p,'iron',2);result.bonusItems=[{kind:'iron',quantity:2,name:'铁锭'}];
    notice(p,'滴水石锥磨损了一次镐，裂缝中露出 2 枚铁锭。','warning',now);
  }else if(outcome.kind==='poison_pot'){
    notice(p,'毒罐破裂！立即损失一把随机镐，接下来两格各额外损失一把。','danger',now);
  }else if(outcome.kind==='emerald'&&outcome.jackpot&&!w.dragon.defeatedAt){
    result.amount=credit(w,p,Math.round(2500*(1-(w.rewardPenalty||0))),r,{fixed:true,cause:'稀有绿宝石矿',now});
  }
  else {
    if(outcome.quantity&&outcome.kind!=='emerald'&&outcome.kind!=='empty'){addItem(w,p,outcome.kind,outcome.quantity,r.dimension==='overworld'?stratumOf(r):r.dimension);maybeBucket(w,p,outcome.kind,now);}
    result.amount=credit(w,p,outcome.amount||0,r,{cause:nameOf(outcome.kind),now});
  }
  return result;
}
function triggerTrap(w,p,r,t,now){
  if(!t.trap||t.trap.ownerId===p.id)return null;
  const trap=t.trap;t.trap=null;
  const result={tier:trap.tier,kind:`trap${trap.tier}`,name:nameOf(`trap${trap.tier}`),amount:0,blocked:false,triggeredAt:now,spent:true};
  if(shieldBlock(p,`trap${trap.tier}`,now)){result.blocked=true;return result;}
  if(trap.tier===1)result.amount=-lose(p,useArmor(p,'helmet',237),result.name,now);
  if(trap.tier===2)result.amount=-lose(p,useArmor(p,'helmet',Math.round(p.balance*.14*(p.enchants.blast_guard?.7:1))),result.name,now);
  if(trap.tier===3&&!p.enchants.web_guard)p.webUntil=Math.max(p.webUntil,now+useArmor(p,'helmet',TIME_TRAP_MS));
  notice(p,'机关被触发了！','danger',now);
  return result;
}
function worstLoss(w,p,r){
  const scale=(r.dimension==='nether'?1.5:1)*Math.pow(1.2,p.burn?.stacks||0);
  const lava=1691*scale*(p.enchants.lava_guard?.65:1);
  const burn=p.enchants.fire_resistance?0:(p.burn?.damage||0),blastGuard=p.enchants.blast_guard?.7:1;
  // Only public worst-case rates and already visible liabilities are used. An
  // ore can pay out while also contacting lava, triggering a trap and lighting
  // concealed TNT; a shield can block one event, never every concurrent danger.
  const pending=pendingExplosions(w,p).reduce((sum,e)=>sum+explosionCharge({baseBalance:e.baseBalances[p.id]||0,percent:e.percent,kind:e.type,region:w.regions[e.regionId],blastGuard:!!p.enchants.blast_guard,damagePolicyVersion:e.damagePolicyVersion??0}),0);
  const tnt=explosionCharge({baseBalance:p.balance,percent:23,kind:'tnt',region:r,blastGuard:!!p.enchants.blast_guard});
  return Math.ceil(lava+burn+Math.max(237,p.balance*.14*blastGuard)+tnt+pending);
}
function warnings(w,p,r){
  if(!active(p))return {};
  const t=equipped(p);
  const poisonLoss=p.poisonTicks?.[0]??Number(p.poisonSteps>0);
  const lastPick=!!t&&p.tools.length<=poisonLoss+Number(t.durability<=pickCost(t,r));
  const bankruptRisk=p.balance<700;
  const toolBreaking=!!t&&t.durability<=pickCost(t,r);
  return {lastPick,resupplyAvailable:!!w.camp||canRecoverTool(w,p),bankruptRisk,toolBreaking,worstLoss:worstLoss(w,p,r),message:lastPick?'最后一次挥镐。':bankruptRisk?'余额低于 7 绿宝石，继续开采可能破产。':''};
}
function mine(w,p,a,now,tool=equipped(p)){
  const r=getRegion(w,p),t=getTile(r,a.x,a.y);
  if(r.locked)error('监守者封锁了这片矿区。击杀它后才能继续开采；仍可离开。');
  if(t.bedrock)error('基岩不可破坏，也不能部署工具。');
  if(t.scene)error(t.scene.renewable?'紫水晶母岩不可挖取，请采收成熟晶簇。':'这里是结构基础场景，不能挖取；可在允许的地面部署火把。');
  if(t.dug)error('这个方格已经开奖，请选择其他普通方块。');
  if(!tool)error('没有可用镐子。');
  if(!toolUsable(tool,r,t))error(t.outcrop?.minTier===5?'远古残骸需要钻石镐或下界合金镐。':r.dimension==='nether'?'普通下界岩需要铁镐或更高等级；木镐可采石英／金矿露头。':stratumOf(r)==='deep'||r.dimension==='end'?'深层和末地需要铜镐或更高等级。':stratumOf(r)==='middle'&&tool.type==='wood_pickaxe'?'中层需要石镐或更高等级。':'当前镐子剩余耐久不足以挖掘这里。');
  if(now<(p.mineReadyAt||0)||pendingExplosions(w,p).length)error('上一格或引信尚未结算，请在结清后重新点击。');
  p.equippedToolId=tool.id;
  initLavaFields(w,r);
  const index=t.y*r.size+t.x;
  const field=r.lavaFields.find(f=>f.cells.includes(index));
  const wasLavaVisible=!!t.lava;
  let outcome=clone(t.outcome||rawEmpty());
  const ownMap=p.mapTarget?.regionId===r.id&&p.mapTarget.x===t.x&&p.mapTarget.y===t.y;
  if(ownMap)outcome=rawReward(w,'chest',r);
  const safeChest=ownMap||outcome.kind==='chest'||!!t.treasure;
  // Old treasure targets may still contain a stale hazard. Reserving this
  // square protects every miner; only the map owner receives the private chest.
  if(safeChest){
    t.secondaryTnt=null;t.trap=null;t.lava=null;
    if(!ordinaryOutcome(outcome))outcome=rawEmpty();
  }
  let hazard=safeChest?null:w.refinedExpedition?explosiveTile(r,t):t.secondaryTnt?'tnt':null;
  // This streak counts actual player-triggered mining fuses only. A cart
  // neither consumes nor grants the protection, even on a shared mine floor.
  if(p.tntStreak>=9&&(hazard==='tnt'||outcome.kind==='tnt')){
    if(outcome.kind==='tnt')outcome=rawEmpty();
    hazard=null;t.secondaryTnt=null;
    notice(p,'连续九格遭遇 TNT，本格已排险。','safe',now);
  }
  const netherOverride=!safeChest&&r.dimension==='nether'&&field;
  if(netherOverride){outcome=clone(field.base);outcome.kind='lava';revealLavaField(r,field);}
  // Burn advances only on successful new block openings, before the new outcome; water cancels immediately.
  let burnLoss=0;
  if(['water','swamp'].includes(outcome.kind))clearBurn(p,now);
  else if(!safeChest&&p.burn&&!p.enchants.fire_resistance&&outcome.kind!=='lava'){
    burnLoss=lose(p,useArmor(p,'boots',p.burn.damage,{immunity:true}),'灼烧',now);p.burn.steps--;
    if(p.burn.steps<=0)p.burn=null;
  }
  p.x=t.x;p.y=t.y;
  const trap=safeChest||hazard==='creeper'||hazard==='tnt'?null:triggerTrap(w,p,r,t,now);
  if(outcome.kind==='creeper')outcome=rawEmpty();
  const result=rewardOutcome(w,p,r,outcome,now);
  if(isProgressionWorld(w)&&outcome.kind==='lava')p.progression.lavaFound=true;
  if(w.dragon.defeatedAt){
    // Post-dragon base income is guaranteed for every opened square, including hazardous ones.
    result.postDragonAmount=credit(w,p,POST_DRAGON_REWARD,r,{fixed:true,cause:'收尾开采',now});w.postDragonDug++;
  }
  if(!netherOverride&&t.material!=='bedrock')put(p,t.material,1,r.dimension==='overworld'?stratumOf(r):r.dimension);
  if(r.dimension==='overworld'){
    if(field&&outcome.kind==='lava')revealLavaField(r,field);
    else if(!safeChest&&field&&wasLavaVisible){result.lavaLoss=applyLava(w,p,r,field.base,now).loss;}
    // New spills become visible only after the ordinary block pays out.
    for(const f of r.lavaFields){if(!f.revealed&&Math.abs(f.x-t.x)+Math.abs(f.y-t.y)<=1)revealLavaField(r,f);}
  }else if(isProgressionWorld(w)&&r.dimension==='nether'&&!netherOverride){
    // Scouting must provide actionable information in the Nether as well.
    // A neighbouring successful opening exposes the whole connected spill;
    // it does not cancel damage if the miner directly hits a hidden lava cell.
    for(const f of r.lavaFields){if(!f.revealed&&f.cells.some(i=>{const cell=r.tiles[i];return Math.abs(cell.x-t.x)+Math.abs(cell.y-t.y)===1;}))revealLavaField(r,f);}
  }
  if(!netherOverride&&ordinaryOutcome(outcome)){
    result.bonusItems=(ownMap?[]:(t.bonusItems||[])).map(item=>({kind:item.kind,name:nameOf(item.kind),quantity:item.quantity||1}));
    for(const item of result.bonusItems){addItem(w,p,item.kind,item.quantity);maybeBucket(w,p,item.kind,now);}
    if(hazard==='tnt'&&t.secondaryTnt){const charge=startExplosion(w,p,r,t.secondaryTnt,now);result.eventId=charge.id;result.eventType='tnt';result.keepsReward=true;}
  }
  const historicalEncounter=!w.refinedExpedition&&!['tnt','lava','web'].includes(outcome.kind)&&!trap&&!burnLoss&&!result.eventId&&!safeChest;
  if(!netherOverride&&!result.lavaLoss&&(hazard==='creeper'||historicalEncounter&&random(w)<regionRisk(r).creeper)){
    const encounter=startExplosion(w,p,r,rawReward(w,'creeper'),now);
    result.encounterId=encounter.id;
  }
  t.dug=true;t.trap=null;t.revealed={...result,at:now,by:p.name,burnLoss,...(outcome.kind==='web'?{expiresAt:now+WEB_MS}:{}),...(trap?{trapTriggered:trap}:{}),...(ownMap&&!netherOverride?{privateTreasure:true}:{})};
  // Public reveal never includes private treasure details: the opening event owns the reward.
  if(result.kind==='chest')p.chestReceipt={regionId:r.id,x:t.x,y:t.y,at:now,items:clone(result.loot),emeralds:result.amount};
  t.outcome=null;t.secondaryTnt=null;t.bonusItems=[];delete t.treasure;r.dug++;p.mined++;p.lastMineAt=now;p.mineReadyAt=now+MINING_MS;
  p.tntStreak=result.eventType==='tnt'?(p.tntStreak||0)+1:0;
  invalidatePrivateTargets(w,r,t,p,now);
  // Each pot has its own two follow-up hits, including back-to-back pots.
  const ticks=p.poisonTicks||Array(p.poisonSteps||0).fill(1);
  const poisonHits=ticks.shift()||0;
  const newPoison=outcome.kind==='poison_pot';
  if(newPoison)for(let i=0;i<2;i++)ticks[i]=(ticks[i]||0)+1;
  p.poisonSteps=ticks.length;
  if(ticks.length)p.poisonTicks=ticks;
  else delete p.poisonTicks;
  // Draw before normal wear so the pick in hand can be selected even on
  // its final strike. Each unique pick can disappear only once.
  for(let i=0;i<poisonHits+Number(newPoison)&&p.tools.length;i++){
    const lost=choose(w,p.tools);
    p.tools=p.tools.filter(t=>t!==lost);
    notice(p,`毒素腐蚀了${nameOf(lost.type)}，剩余 ${p.poisonSteps} 格。`,'danger',now);
  }
  if(!p.tools.includes(tool))refillPick(p,r,tool.type);
  else {
    if(outcome.kind==='pointed_dripstone')tool.durability-=pickCost(tool,r);
    consumePick(w,p,r,tool,now);
  }
  if(w.camp&&p.enchants.fortune&&['coal','copper','iron','redstone','lapis','gold','diamond','amethyst','quartz'].includes(outcome.kind)&&outcome.quantity>0){put(p,outcome.kind,1);result.bonusItems=[...(result.bonusItems||[]),{kind:outcome.kind,name:nameOf(outcome.kind),quantity:1}];t.revealed.bonusItems=clone(result.bonusItems);}
  const foundEye=collectEndEye(w,p,r,now);if(foundEye){t.revealed.bonusEye=true;t.revealed.bonusItems=[...(t.revealed.bonusItems||[]),{kind:'ender_eye',name:nameOf('ender_eye'),quantity:1,contributed:true}];}
  const pearl=netherOverride&&!isProgressionWorld(w)?null:awardPearl(w,p,r,now);
  t.revealed.collection={claimed:true,material:netherOverride?null:t.material,quantity:netherOverride?0:1,rewardKind:result.kind,rewardQuantity:result.quantity,rewardAmount:result.amount+(result.postDragonAmount||0),bonusPearl:pearl,bonusItems:result.bonusItems||[]};
  if(r.biome.id==='deep_dark'&&t.material==='sculk'){
    r.noise++;
    if(r.noise>=8&&(r.generationVersion<6||p.levelUnlocked)&&!r.wardenDefeated&&!r.monsters.some(m=>m.type==='warden')){
      r.locked=true;spawnMonster(w,r,'warden',4,4,now);
      log(w,`${r.name} 的幽匿尖啸唤醒了监守者，整个区域已封锁。`,'danger',now);
    }
  }
  const balanceChange=result.amount+(result.postDragonAmount||0)-(result.lavaLoss||0)-burnLoss+(trap?.amount||0);
  const detail=`${balanceChange>=0?'+':'−'}${money(Math.abs(balanceChange))}`;
  const tntMessage='引信燃起！';
  if(result.bonusItems?.length)notice(p,result.bonusItems.map(item=>`${item.name} ×${item.quantity}`).join(' · '),'loot',now);
  if(['lava','chest','emerald','diamond'].includes(outcome.kind))log(w,`${p.name} 挖出了${result.name}。`,balanceChange<0?'danger':'reward',now);
  if(w.refinedExpedition&&!p.tools.length&&p.balance>0&&!p.pendingBankruptcy)settlePlayer(w,p,'镐子耗尽',now);
  autoSettle(w,p,now);checkEnd(w,now);
  return result.eventType==='tnt'?tntMessage:pearl?'裂隙延伸。':`获得${result.name}${result.quantity?' ×'+result.quantity:''}。`;
}
function placeTorch(w,p,a,now){
  const r=getRegion(w,p),t=getTile(r,a.x,a.y);
  if(railOverlay(r,t.x,t.y)||isRail(t))error('铁轨上不能放置物品。');
  if(t.revealed?.kind==='chest')error('已开启的宝箱占用此格。');
  if(t.bedrock||!t.dug)error('火把只能放在已经挖空的普通方格。');
  if(t.scene&&!t.scene.allowsTools)error('这处受保护的结构不能放置物品。');
  if(!freeFloor(t)||cartAt(r,t.x,t.y))error('该格已被物件、液体或功能装置占用。');
  if(inv(p,'torch')<1)error('没有火把；1 木棍 + 2 煤炭可以合成。');
  let count=0;
  for(let dy=-1;dy<=1;dy++)for(let dx=-1;dx<=1;dx++){
    const x=t.x+dx,y=t.y+dy;if(x<0||y<0||x>=r.size||y>=r.size)continue;
    const n=r.tiles[y*r.size+x];if(!n.dug&&!n.bedrock&&(w.refinedExpedition?explosiveTile(r,n):n.outcome?.kind==='tnt'||n.secondaryTnt))count++;
  }
  const level=count===0?'green':count<=2?'yellow':count<=4?'orange':count<=6?'red':'black';
  take(p,'torch',1);t.torch={count,level,color:level,placedAt:now,ownerId:p.id,ownerName:p.name};
  if(isProgressionWorld(w))p.progression.usedTorch=true;
  return `火光映出${({green:'绿色',yellow:'黄色',orange:'橙色',red:'红色',black:'黑色'})[level]}。`;
}
function placeTrap(w,p,a,now){
  const r=getRegion(w,p),t=getTile(r,a.x,a.y),tier=Number(a.tier);
  if(![1,2,3].includes(tier))error('陷阱等级必须为 1、2 或 3。');
  if(railOverlay(r,t.x,t.y)||isRail(t))error('铁轨和红石装置上不能放置陷阱。');
  if(t.bedrock||t.dug)error('陷阱只能伪装在尚未开采的普通方块中。');
  if(t.trap)error('此处无法部署陷阱，请选择另一个方块。');
  if(t.treasure||t.outcome?.kind==='chest'||w.refinedExpedition&&explosiveTile(r,t))error('此处不能布置陷阱。');
  if(t.lava||r.locked)error('岩浆或封锁区域不能部署陷阱。');
  take(p,`trap${tier}`,1);t.trap={tier,ownerId:p.id,placedAt:now};
  return '陷阱部署成功；只有你能看到标记，下一名其他开采者会触发。';
}
function scope(w,p,a,now){
  const r=getRegion(w,p),t=getTile(r,a.x,a.y);
  if(t.bedrock||t.dug)error('望远镜只能侦察未挖取的普通方块。');
  take(p,'scope',1);initLavaFields(w,r);
  const mineLava=r.dimension==='nether'&&r.lavaFields.some(f=>f.cells.includes(t.y*r.size+t.x));
  const ownMap=p.mapTarget?.regionId===r.id&&p.mapTarget.x===t.x&&p.mapTarget.y===t.y;
  const safeChest=ownMap||t.treasure||t.outcome?.kind==='chest';
  const hazard=safeChest?null:w.refinedExpedition?explosiveTile(r,t):t.secondaryTnt?'tnt':null;
  const kind=ownMap?'chest':safeChest?(ordinaryOutcome(t.outcome)?t.outcome.kind:'empty'):mineLava?'lava':hazard==='creeper'?'creeper':t.outcome?.kind||'empty';
  const secondaryTnt=hazard==='tnt'&&kind!=='tnt',trap=!safeChest&&hazard!=='tnt'&&hazard!=='creeper'?t.trap:null;
  const description=`${nameOf(kind)}${secondaryTnt?'，背后藏着 TNT':''}${trap?'，另有机关':''}。`;
  const scan={kind,name:nameOf(kind),secondaryTnt,description,...(trap?{trap:{tier:trap.tier,name:nameOf(`trap${trap.tier}`)}}:{}),at:now};
  p.scans[`${r.id}:${t.x}:${t.y}`]=scan;
  return `仅你可见：${description}`;
}
function useMap(w,p,a,now){
  if(p.mapTarget)error('你已有一张生效中的藏宝图，请先开采目标。');
  if(inv(p,'map')<1)error('背包中没有藏宝图。');
  const current=getRegion(w,p);
  const reachable=reachableRegionIds(w,current);
  const options=[];
  for(const r of array(w.regions).filter(v=>reachable.has(v.id)&&v.structure)){
    initLavaFields(w,r);
    for(const t of r.tiles)if(!t.dug&&!t.bedrock&&!t.scene&&!t.lava&&!t.treasure&&!t.trap&&ordinaryOutcome(t.outcome)&&!r.lavaFields.some(f=>f.cells.includes(t.y*r.size+t.x)))options.push({r,t});
  }
  if(!options.length)error('地图所指区域超过可探测区域');
  const {r,t}=choose(w,options);take(p,'map',1);
  t.treasure=true;t.secondaryTnt=null;
  p.mapTarget={regionId:r.id,regionName:r.name,x:t.x,y:t.y,createdAt:now};
  return `仅你可见：藏宝图指向${r.name}第 ${t.x+1} 列、第 ${t.y+1} 行。若别人先挖，私人宝箱会失效。`;
}
function harvest(w,p,a,now){
  const r=getRegion(w,p),t=getTile(r,a.x,a.y),scene=t.scene;
  if(r.locked)error('这片区域仍被监守者封锁。');
  if(!scene?.renewable||scene.kind!=='budding_amethyst')error('请选择紫水晶母岩上的成熟晶簇。');
  if(now<scene.readyAt)error(`晶簇正在生长，还需 ${Math.ceil((scene.readyAt-now)/1000)} 秒。`);
  const quantity=range(w,1,3);put(p,'amethyst',quantity);put(p,'amethyst_cluster',1);
  scene.harvests=(scene.harvests||0)+1;scene.readyAt=now+AMETHYST_REGROW_MS;scene.ready=false;scene.lastHarvestedBy=p.name;scene.lastHarvestedAt=now;
  notice(p,`紫水晶 ×${quantity} · 晶簇 ×1`,'loot',now);return '晶簇已采收，母岩开始重新生长。';
}
function movePlayer(w,p,r,now){
  p.regionId=r.id;p.x=4;p.y=4;
  updateProgression(w,p);
  if(r.dimension==='overworld'&&stratumOf(r)==='deep')award(w,p,'first_deep',now);
}
function unlockEnd(w,p,now){
  p.endUnlocked=true;p.enchantUnlocked=true;
  if(!w.endUnlocked){w.endUnlocked=true;w.dragon.unlockedAt=now;updateDragon(w,now);log(w,'末地已开启，附魔之力苏醒；末影珍珠的出现概率降低。','danger',now);}
  award(w,p,'first_end',now);
}
function historicalExpansionDestination(w,r){
  const occupied=new Set(array(w.regions).filter(n=>n.dimension===r.dimension).map(n=>`${n.gx}:${n.gy}`));
  const options=[['left',-1,0],['right',1,0],['down',0,1]].map(([dir,dx,dy])=>{
    let gx=r.gx+dx,gy=r.gy+dy;while(occupied.has(`${gx}:${gy}`)){gx+=dx;gy+=dy;}
    const budget=expansionBudget(w);
    const peers=array(w.regions).filter(v=>v.dimension===r.dimension);
    const span=Math.max(gx,...peers.map(v=>v.gx))-Math.min(gx,...peers.map(v=>v.gx))+1;
    const pressure=isProgressionWorld(w)?Math.max(0,gy+1-budget.recommendedDepth)*.65+Math.max(0,span-budget.recommendedWidth)*.55:Math.max(0,gy-5)*1.05+Math.max(0,Math.abs(gx)-10)*.8;
    return {dir,gx,gy,weight:Math.max(1e-9,Math.exp(-pressure))};
  });
  const downward=options[2];
  let chosen;if((w.expansionCount+1)%3===0&&downward.gy<(isProgressionWorld(w)?expansionBudget(w).recommendedDepth:6))chosen=downward;
  else{let n=random(w)*options.reduce((sum,v)=>sum+v.weight,0);chosen=options.find(v=>(n-=v.weight)<0)||options[2];}
  return chosen;
}
function expandFromPearl(w,p,r,now,{legacy=false}={}){
  if(w.dragon.defeatedAt||w.status!=='active'||(!isProgressionWorld(w)&&r.dimension==='end'))return null;
  const {dir,gx,gy}=w.refinedExpedition
    ?expansionDestination(array(w.regions),r,()=>random(w))
    :historicalExpansionDestination(w,r);
  const next=newRegion(w,{dimension:r.dimension,gx,gy,depth:r.dimension==='overworld'?gy:r.depth},now);
  if(isProgressionWorld(w)&&r.dimension==='end')next.name=`末地 · 外岛 ${gx},${gy}`;
  w.expansionCount++;p.pearlDiscoveries=(p.pearlDiscoveries||0)+1;
  // This event is committed in the same transaction as the new region. All
  // miners receive the same source tile, trajectory and destination, including
  // clients polling a different region. Legacy inventory migration is silent.
  const discovery=legacy?null:recordPearlDiscovery(w,p,r,next,now);
  let portal=null;
  if(r.dimension==='overworld'&&stratumOf(r)==='deep'&&!w.endRegionId){
    w.deepDiscoveries=(w.deepDiscoveries??w.deepThrows??0)+1;w.deepThrows=w.deepDiscoveries;
    // Since v2.4 pearls reveal geography only. A Nether eye collection opens
    // the prebuilt stronghold frame, keeping the first Nether→End order real.
  }
  log(w,`${p.name} 发现了${next.name}。`,'explore',now);
  return {regionId:next.id,regionName:next.name,direction:dir,endPortalDiscovered:!!portal,...(discovery?{discoveryId:discovery.id}:{}),...(portal?{portalId:portal.id,portalRegionId:r.id}:{})};
}
function frontierView(w,r){
  if(!isProgressionWorld(w)||r.dimension==='end'||w.dragon.defeatedAt||w.status!=='active')return null;
  const peers=array(w.regions).filter(v=>v.dimension===r.dimension);
  const emergency=peers.every(v=>!v.tiles.some(t=>!t.dug&&!t.bedrock&&!t.scene));
  const ready=emergency||r.dug>=8;
  const costs=emergency?{}:{[r.material]:8,torch:1};
  return {emergency,ready,costs,reason:emergency?'本维度矿区已耗尽，可以免费应急开路。':ready?'选择方向，使用建材和火把开辟一片全队共享的新矿区。':'先在此区实际开采八格，再开始工程开拓。',directions:[['left',-1,0,'向左'],['right',1,0,'向右'],['down',0,1,'向下']].map(([id,dx,dy,label])=>({id,label,available:ready&&!r.locked&&!peers.some(v=>v.gx===r.gx+dx&&v.gy===r.gy+dy)}))};
}
function excavateFrontier(w,p,a,now){
  const r=getRegion(w,p),status=frontierView(w,r);
  if(!status)error('此时不能继续工程开拓。');
  const target=status.directions.find(d=>d.id===a.direction);
  if(!target?.available)error('该方向已有矿区，或开拓条件尚未满足；请移动到矿区边界。');
  if(array(w.regions).length>=1000)error('当前矿局已达到工程开拓容量。');
  takeCosts(p,status.costs);
  const [dx,dy]={left:[-1,0],right:[1,0],down:[0,1]}[a.direction];
  const gy=r.gy+dy;
  const next=newRegion(w,{dimension:r.dimension,gx:r.gx+dx,gy,depth:r.dimension==='overworld'?gy:r.depth,forceStructure:r.dimension==='overworld'?null:false},now);
  w.expansionCount++;recordContribution(w,p,`frontier:${next.id}`,'exploration',2,now);
  recordPearlDiscovery(w,p,r,next,now);
  log(w,`${p.name} ${status.emergency?'应急打通':'通过工程开拓发现'}${next.name}。`,'explore',now);
  return `${status.emergency?'免费应急开路完成':'工程开拓完成'}：${next.name}。点击相邻矿区即可前往。`;
}
function barterPiglin(w,p,a,now){
  const r=getRegion(w,p);if(!w.camp||r.dimension!=='nether')error('请在新版下界矿区与猪布林交易。');
  take(p,'gold',1);
  const table=[{quartz:3},{obsidian:1},{ender_pearl:1},{ender_pearl:2}],bundle=table[(p.barterCount||0)%table.length];
  p.barterCount=(p.barterCount||0)+1;
  for(const [id,n]of Object.entries(bundle))put(p,id,n,'nether');
  return `猪布林收下金锭，交给你${Object.entries(bundle).map(([id,n])=>`${nameOf(id)} ×${n}`).join('、')}。每四次交换必定获得交易末影珍珠。`;
}
function contributeEye(w,p,a,now){
  if(!w.camp||!p.netherUnlocked)error('先进入下界，才能合成并贡献末影之眼。');
  const gate=w.endGate;
  if(gate.opened||gate.eyes>=END_EYES_REQUIRED)error('全队末影之眼已经齐备。');
  takeCosts(p,{ender_pearl:1,blaze_powder:1});
  gate.eyes++;p.eyeContribution=(p.eyeContribution||0)+1;
  const contribution=gate.contributors[p.id]||(gate.contributors[p.id]={playerId:p.id,name:p.name,eyes:0,firstAt:now});contribution.eyes++;
  const stronghold=ensureStronghold(w,now);gate.portalRegionId=stronghold.id;
  recordContribution(w,p,`eye:${gate.eyes}`,'exploration',2,now);
  return `交易珍珠与烈焰粉已合成末影之眼并嵌入公共门框：${gate.eyes} / ${END_EYES_REQUIRED}。`;
}

function reachableRegionIds(w,from){
  const peers=array(w.regions).filter(r=>r.dimension===from.dimension),visited=new Set([from.id]),queue=[from];
  for(let i=0;i<queue.length;i++)for(const next of peers)if(!visited.has(next.id)&&Math.abs(queue[i].gx-next.gx)+Math.abs(queue[i].gy-next.gy)===1){visited.add(next.id);queue.push(next);}
  return visited;
}
function travel(w,p,a,now){
  const from=getRegion(w,p),to=w.regions[a.regionId];
  if(!to)error('目标矿区不存在。');
  if(from.id===to.id)return '你已经在这个区域。';
  if(from.dimension!==to.dimension)error('跨维度需要传送门。');
  const visited=reachableRegionIds(w,from);
  if(!visited.has(to.id))error('通往该矿区的道路尚未连通。');
  movePlayer(w,p,to,now);return `抵达${to.name}。`;
}
function craft(w,p,a,now){
  const recipe=RECIPES.find(x=>x.id===a.item);if(!recipe)error('没有这个配方。');
  updateProgression(w,p);if(!recipeUnlocked(w,p,recipe.id))error('这个配方尚未解锁，请先完成下一步探索并发现对应材料。');
  const quantity=a.quantity===undefined?1:a.quantity;
  if(!Number.isSafeInteger(quantity)||quantity<1||quantity>99)error('合成数量必须为 1–99 的整数。');
  if(Object.hasOwn(ARMOR,recipe.id)&&(p.armor?.length||0)+quantity>48)error('防具栏最多存放 48 件。');
  const output=(recipe.quantity||1)*quantity;
  const costs=Object.fromEntries(Object.entries(recipe.costs).map(([id,n])=>[id,n*quantity]));
  if(!Number.isSafeInteger(output)||Object.values(costs).some(n=>!Number.isSafeInteger(n)||n<1)||(!isPick(recipe.id)&&!Number.isSafeInteger(inv(p,recipe.id)+output)))error('合成数量超出安全范围。');
  // Validate every multiplied ingredient before taking the first one. Every tool
  // is then constructed separately so a bulk recipe never reuses an instance ID.
  const toolCosts=Object.entries(costs).filter(([id])=>isPick(id));
  const consumed=[];
  for(const [id,n]of toolCosts){const available=p.tools.filter(t=>t.type===id&&t.durability>0);if(available.length<n)error(`材料不足：需要 ${n} 把${nameOf(id)}。`);consumed.push(...available.slice(0,n));}
  const materials=Object.fromEntries(Object.entries(costs).filter(([id])=>!isPick(id)));
  if(!costsReady(p,materials))takeCosts(p,materials); // reports exact missing ingredient before any mutation
  takeCosts(p,materials);
  const ids=new Set(consumed.map(t=>t.id));p.tools=p.tools.filter(t=>!ids.has(t.id));
  const replacingHand=ids.has(p.equippedToolId);
  addItem(w,p,recipe.id,output);
  if(replacingHand)refillPick(p,getRegion(w,p),consumed[0].type);
  maybeBucket(w,p,recipe.id,now);
  return `已自动消耗材料，合成 ${recipe.name} ×${output}。`;
}
function manageArmor(p,a){
  const piece=p.armor?.find(entry=>entry.id===a.armorId);
  if(!piece)error('背包中找不到这件防具。');
  const definition=ARMOR[piece.type];
  if(a.type==='armor_repair'){
    if(piece.durability>=definition.durability)error('防具耐久已满。');
    take(p,definition.material,1);
    piece.durability=Math.min(definition.durability,piece.durability+Math.ceil(definition.durability*.4));
    return `${definition.name}已修补。`;
  }
  const equipped=!piece.equipped;
  for(const entry of p.armor)if(ARMOR[entry.type].slot===definition.slot)entry.equipped=false;
  piece.equipped=equipped;
  return equipped?`已穿戴${definition.name}。`:`已脱下${definition.name}。`;
}
function tradeGate(p){if(p.balance<MIN_TRADE_BALANCE)error(`余额低于最低可交易商品 ${money(MIN_TRADE_BALANCE)}，无法进入交易行。`);}
function recycle(w,p,a,now){
  if(!isProgressionWorld(w))error('本局沿用旧版规则；新一局将开放材料回收。');
  const material=RECYCLE_MATERIALS[a.item];if(!material)error('这个物品不属于可回收的普通方块。');
  const n=a.quantity===undefined?1:a.quantity;
  if(!Number.isSafeInteger(n)||n<1||n>9999)error('回收数量必须为1–9999的整数。');
  const ledger=normalizeOrigins(p,a.item),tiers=a.tier?[a.tier]:['shallow','middle','deep','nether','end'];
  if(a.tier&&!['shallow','middle','deep','nether','end'].includes(a.tier))error('回收来源无效。');
  if(inv(p,a.item)<n||tiers.reduce((sum,t)=>sum+(ledger?.[t]||0),0)<n)error('这个来源的可回收方块不足。');
  let rest=n;const gains={};for(const tier of tiers){const q=Math.min(rest,ledger[tier]||0);gains[tier]=q*material.creditPerUnit;rest-=q;if(!Number.isSafeInteger((p.supplyCredits[tier]||0)+gains[tier]))error('补给券数量超出安全范围。');}
  spendOrigin(p,a.item,n,a.tier||null);p.inventory[a.item]-=n;
  for(const [tier,credit]of Object.entries(gains))p.supplyCredits[tier]=(p.supplyCredits[tier]||0)+credit;
  p.progression.recycled=true;
  notice(p,`${nameOf(a.item)} ×${n} 已回收，获得 ${n*material.creditPerUnit} 张对应补给券。`,'trade',now);
  return '材料已回收。补给券可兑换镐子，不增加结算钻石。';
}
function supply(w,p,a,now){
  if(!isProgressionWorld(w))error('本局沿用旧版规则；新一局将开放回收补给。');
  const offer=availableSupplyOffers(w,p).find(o=>o.id===a.offerId);if(!offer)error('这项回收补给尚未解锁。');
  const n=a.quantity===undefined?1:a.quantity;
  if(!Number.isSafeInteger(n)||n<1||n>50)error('补给数量必须为1–50的整数。');
  const cost=offer.cost*n;if((p.supplyCredits[offer.tier]||0)<cost)error('对应补给券不足，请先回收普通方块。');
  p.supplyCredits[offer.tier]-=cost;addItem(w,p,offer.item,n);
  return `已用 ${cost} 张补给券换取 ${nameOf(offer.item)} ×${n}。`;
}
function pay(p,amount,cause='交易',now=Date.now()){if(!Number.isSafeInteger(amount)||amount<0)error('金额必须是非负整数分。');if(p.balance<amount)error(`绿宝石不足：需要 ${money(amount)}，当前 ${money(p.balance)}。`);p.balance-=amount;balanceEvent(p,-amount,cause,now);if(p.balance<=0)p.pendingBankruptcy=true;}
function buy(w,p,a,now){
  tradeGate(p);
  const product=CATALOG.find(x=>x.id===a.item&&x.system);if(!product)error('系统不出售这个物品，请合成、探索或向玩家购买。');
  updateProgression(w,p);if(!productUnlocked(w,p,product.id))error('这项补给尚未解锁，请先探索对应矿层并发现材料。');
  const quantity=Number(a.quantity??1);if(!Number.isSafeInteger(quantity)||quantity<1||quantity>50)error('购买数量需为 1–50 的整数。');
  const cost=product.price*quantity;pay(p,cost,`购买${product.name}`,now);addItem(w,p,product.id,quantity);maybeBucket(w,p,product.id,now);
  autoSettle(w,p,now);return `购买 ${product.name} ×${quantity}，花费 ${money(cost)} 绿宝石。`;
}
function listing(w,p,a,now){
  tradeGate(p);const product=CATALOG.find(x=>x.id===a.item);if(!product)error('该物品不支持交易。');
  const quantity=Number(a.quantity),price=Number(a.price);
  if(!Number.isSafeInteger(quantity)||quantity<1||quantity>100)error('上架数量需为 1–100 的整数。');
  if(!Number.isSafeInteger(price)||price<product.minPrice||price>product.maxPrice)error(`单价必须在 ${money(product.minPrice)}–${money(product.maxPrice)} 绿宝石之间。`);
  if(w.market.filter(l=>l.sellerId===p.id).length>=8)error('每人最多同时上架 8 笔商品。');
  if(w.market.length>=300)error('交易行挂单已满，请等待成交后再上架。');
  if(a.item==='bucket'&&p.bucketContent&&inv(p,'bucket')-quantity<1)error('装有液体的铁桶不能上架；请先倾倒内容物，或只上架空桶。');
  let tools=null,origins={};
  if(isPick(a.item)){
    const all=p.tools.filter(t=>t.type===a.item&&t.durability===PICKS[a.item].durability&&!Object.keys(t.enchants||{}).length);
    if(all.length<quantity)error('只能上架未使用、未附魔的完整镐子，数量不足。');
    if(p.tools.length<=quantity)error('不能上架自己的最后一把镐子，请先补充工具。');
    tools=all.slice(0,quantity);const ids=new Set(tools.map(t=>t.id));p.tools=p.tools.filter(t=>!ids.has(t.id));
    if(ids.has(p.equippedToolId))refillPick(p,getRegion(w,p),a.item);
  }else origins=take(p,a.item,quantity);
  w.market.push({id:uniqueId(w,'listing'),item:a.item,name:product.name,quantity,price,sellerId:p.id,sellerName:p.name,createdAt:now,tools,origins});
  return `已托管并上架 ${product.name} ×${quantity}，单价 ${money(price)}。`;
}
function purchase(w,p,a,now){
  tradeGate(p);const i=w.market.findIndex(l=>l.id===a.listingId);if(i<0)error('这笔挂单已经成交或撤回，请刷新交易行。');
  const entry=w.market[i];if(entry.sellerId===p.id)error('不能购买自己的挂单。');
  const seller=w.players[entry.sellerId];if(!active(seller)||seller.settlementPending)error('卖家已经结算或正在清算，挂单不可用。');
  if(entry.item==='redstone_block')error('红石块已经停止交易。');
  if(!diamondAccess(w,p,entry.item))error('到达深层后才可购买钻石及高级镐。');
  if(entry.item==='powered_rail')error('动力铁轨是矿井固定设备。');
  if(entry.item==='pearl')error('珍珠发现后会自动扩区，不能存储或交易。');
  const total=entry.price*entry.quantity;pay(p,total,`交易${entry.name}`,now);
  seller.balance+=total;balanceEvent(seller,total,`售出${entry.name}`,now);w.market.splice(i,1);returnEscrow(w,p,{...entry,tools:entry.tools?.map(t=>({...t,supplierId:seller.id,tradeReceipt:entry.id}))});maybeBucket(w,p,entry.item,now);
  notice(seller,`${entry.name} ×${entry.quantity} 已售出。`,'trade',now);
  award(w,seller,'first_trade',now);
  log(w,`交易行成交 ${entry.name} ×${entry.quantity}。`,'trade',now);
  autoSettle(w,p,now);return `成交成功，花费 ${money(total)} 绿宝石。`;
}
function cancelListing(w,p,a,now){
  const i=w.market.findIndex(l=>l.id===a.listingId&&l.sellerId===p.id);if(i<0)error('找不到你的这笔挂单。');
  returnEscrow(w,p,w.market[i]);w.market.splice(i,1);return '挂单已撤回，托管物品已归还背包。';
}
function useBucket(w,p,a,now){
  if(inv(p,'bucket')<1)error('需要铁桶：3 铁锭可合成。');
  const r=getRegion(w,p),t=getTile(r,a.x,a.y);if(t.bedrock)error('基岩不能收集液体或倒入液体。');
  if(t.scene||['chest','swamp'].includes(t.revealed?.kind))error('结构、沼泽和宝箱不能被液体覆盖。');
  if(railOverlay(r,t.x,t.y)||isRail(t)||t.deployment||t.portal||t.torch||cartAt(r,t.x,t.y))error('先移开地面上的物件；液体不能覆盖方块、铁轨、火把、矿车或传送门。');
  const collection=t.revealed?.collection?{collection:clone(t.revealed.collection)}:{};
  initLavaFields(w,r);
  const lava=!!t.lava||(t.dug&&t.revealed?.kind==='lava');
  const water=t.dug&&t.revealed?.kind==='water';
  // Contents, rather than a client-side mode toggle, decide the action. Older
  // clients may still send mode; stale UI state cannot invert the bucket.
  if(!p.bucketContent){
    if(!lava&&!water)error('只能收集已经可见的水或岩浆。');
    const source=r.lavaFields.find(f=>f.x===t.x&&f.y===t.y&&f.cells.includes(t.y*r.size+t.x));
    if(lava&&!source&&r.lavaFields.some(f=>f.id===t.lava?.sourceId))error('流动岩浆不能装桶；请找到岩浆源头。');
    p.bucketContent=lava?'lava':'water';if(lava){removeLavaCell(r,t);if(t.dug&&t.revealed?.kind==='lava')t.revealed={kind:'empty',name:'已收取岩浆',amount:0,at:now,by:p.name,...collection};}
    else t.revealed={kind:'empty',name:'已收取水',amount:0,at:now,by:p.name,...collection};
    return `铁桶已装入${lava?'岩浆':'水'}。`;
  }
  if(!t.dug&&!t.lava)error('只能向已挖空方格或可见岩浆倾倒。');
  const fluid=p.bucketContent;
  if(!['water','lava'].includes(fluid))error('铁桶内容物无效，请刷新游戏。');
  if(fluid==='water'&&water||fluid==='lava'&&lava)error('这里已有同种液体，请选择空地或另一种液体；桶中内容物保留。');
  if((fluid==='water'&&lava)||(fluid==='lava'&&water)){
    if(!permitsGeology(w,r,'obsidian'))error(`这里的岩层不能凝结黑曜石；请到第${geologyRules(w).obsidianMinLayer}层及以下，桶中液体已保留。`);
    p.bucketContent=null;removeLavaCell(r,t);
    if(t.dug){put(p,'obsidian',1);t.revealed={kind:'obsidian',name:'黑曜石',quantity:1,amount:0,at:now,by:p.name,...collection};}
    else {t.material='obsidian';t.materialOverride='obsidian';t.outcome={kind:'empty',quantity:0,amount:0};}
    clearBurn(p,now);return '水与岩浆生成了黑曜石；没有生成石头。';
  }
  if(fluid==='lava'&&!permitsGeology(w,r,'lava'))error(`岩浆施工需在第${geologyRules(w).lavaMinLayer}层及以下；桶中液体已保留。`);
  p.bucketContent=null;
  if(fluid==='water'){removeLavaCell(r,t);t.revealed={kind:'water',name:'水',quantity:1,amount:0,at:now,by:p.name,...collection};clearBurn(p,now);return '已倒出水，持续灼烧立即终止。';}
  const base={kind:'lava',amount:1273,burnDamage:127,burnSteps:3};
  const neighborIndices=[[0,-1],[1,0],[0,1],[-1,0]].map(([dx,dy])=>({x:t.x+dx,y:t.y+dy})).filter(c=>{const v=c.x>=0&&c.y>=0&&c.x<r.size&&c.y<r.size?r.tiles[c.y*r.size+c.x]:null;return v&&!v.bedrock&&!v.portal&&!v.scene&&!v.outcrop&&!v.deployment&&!v.torch&&!cartAt(r,c.x,c.y);}).slice(0,r.dimension==='nether'?4:2).map(c=>c.y*r.size+c.x);
  const field={id:uniqueId(w,'lava'),x:t.x,y:t.y,cells:[t.y*r.size+t.x,...neighborIndices],revealed:true,base};r.lavaFields.push(field);revealLavaField(r,field);
  t.revealed={kind:'lava',name:'岩浆',amount:0,at:now,by:p.name,...collection};return '已倒出岩浆，流体覆盖格已公开标记。';
}
function placeObsidian(w,p,a,now){
  return placeItem(w,p,{...a,item:'obsidian'},now);
}
function canStartRailNetwork(w,r){
  return isProgressionWorld(w)&&[9,10,11].includes(r.size)&&!r.carts?.length&&!r.tiles.some(isRail);
}
function railRandom(w,r){
  const stream={rng:hashSeed(`${w.rng}:${r.id}:${r.railNetwork.dispatchCount}`)};
  return ()=>random(stream);
}
function railCommand(w,p,r,a,now){
  const plan=prepareRailCommand(r,p,a,now,railRandom(w,r));
  for(const [id,q] of Object.entries(plan.inventoryDelta)){if(q>0)put(p,id,q);else take(p,id,-q);}
  r.railNetwork=plan.railNetwork;
  if(plan.haul){
    const amount=credit(w,p,plan.haul.emeralds,r,{fixed:true,cause:'矿车宝箱',now});
    p.chestReceipt={regionId:r.id,at:now,items:plan.haul.items,emeralds:amount,source:'cart'};
    return '宝箱已领取 · '+Object.entries(plan.haul.items).map(([id,q])=>nameOf(id)+' ×'+q).join('、')+(amount?' · '+money(amount)+' 绿宝石':'');
  }
  if(plan.penalty){explosion(w,p,r,18,'tnt',now);autoSettle(w,p,now);}
  return plan.message;
}
function placeItem(w,p,a,now){
  const region=getRegion(w,p);
  const t=getTile(region,a.x,a.y);
  if(a.item==='powered_rail')error('动力铁轨固定在矿井中，内置红石并永久通电。');
  if(a.item==='redstone_block')error('动力铁轨已内置红石，无需放置红石块。');
  if(!region.railNetwork&&RAIL_SUPPLIES.includes(a.item)&&canStartRailNetwork(w,region)){
    const network=createRailState(region.size);network.rails={};network.freightOnly=true;
    const draft={...region,railNetwork:network};
    const result=railCommand(w,p,draft,{...a,type:'place'},now);
    region.railNetwork=draft.railNetwork;return result;
  }
  if(RAIL_SUPPLIES.includes(a.item)&&(region.railNetwork||a.item!=='rail'))
    return railCommand(w,p,region,{...a,type:'place'},now);
  if(a.item==='minecart')return manageCart(w,p,region,{...a,mode:'place'},now);
  if(railOverlay(region,t.x,t.y))error('铁轨和红石装置上不能放置物品。');
  if(a.item==='torch')return placeTorch(w,p,a,now);
  if(!PLACEABLE_ITEMS.includes(a.item))error('这种物品不能当作方块放置，请查看物品说明。');
  const r=region;
  if(a.item==='obsidian'&&!permitsGeology(w,r,'obsidian'))error(`黑曜石施工需在第${geologyRules(w).obsidianMinLayer}层及以下。`);
  if(r.locked)error('监守者封锁了矿区，先解除封锁才能施工。');
  if(t.bedrock||!t.dug)error('先挖空这块地面。');
  if(t.scene&&!t.scene.allowsTools)error('这处受保护的结构不能放置物品。');
  if(!freeFloor(t)||isRail(t)||cartAt(r,t.x,t.y))error('这里已有方块、铁轨、物件或液体，请先清理。');
  const origins=take(p,a.item,1);t.deployment={origins,kind:a.item,placedAt:now,ownerId:p.id,ownerName:p.name};
  return a.item==='rail'?'铁轨已铺设，相邻轨道会自动接成直轨或弯轨。':`${nameOf(a.item)}已就位。`;
}
function retrieveItem(w,p,a,now){
  const r=getRegion(w,p),t=getTile(r,a.x,a.y);
  if(r.locked)error('监守者封锁了矿区，先解除封锁才能回收。');
  if(railOverlay(r,t.x,t.y))return railCommand(w,p,r,{type:'remove',x:t.x,y:t.y},now);
  if(t.portal)error('传送门使用中，不能把门框拆回背包。');
  if(t.torch){
    if(t.torch.ownerId?t.torch.ownerId!==p.id:!t.torch.ownerName||t.torch.ownerName!==p.name)error('只能回收自己放置、归属明确的火把。');
    put(p,'torch',1);t.torch=null;return '火把已回到背包；底层方块和开采记录保留。';
  }
  const cart=cartAt(r,t.x,t.y);if(cart)return manageCart(w,p,r,{mode:'recover',cartId:cart.id},now);
  const placed=t.deployment;
  if(!placed)error(t.scene?'天然结构不能拆取；只能回收自己放置的方块和铁轨。':'这里没有可回收的自建方块。');
  if(placed.ownerId?placed.ownerId!==p.id:placed.ownerName!==p.name)error('这件物品由其他矿工放置，只能回收自己放置的方块。');
  if(!PLACEABLE_ITEMS.includes(placed.kind))error('这件物品暂不能回收。');
  const origin=Object.keys(placed.origins||{}).find(t=>(placed.origins[t]||0)>0);put(p,placed.kind,1,origin||'shallow');t.deployment=null;
  return `${nameOf(placed.kind)}已回到背包；不会重复领取底层矿物。`;
}
function useItem(w,p,a,now){
  const item=a.item;if(typeof item!=='string'||!Object.hasOwn(ITEM_NAMES,item)&&!WEAPONS.some(v=>v.id===item))error('请先在快捷栏选中有效物品。');
  if(isPick(item)){
    const r=getRegion(w,p),t=getTile(r,a.x,a.y);
    const tool=a.toolId?p.tools.find(tool=>tool.id===a.toolId&&tool.type===item):p.tools.find(tool=>tool.id===p.equippedToolId&&tool.type===item)||p.tools.find(tool=>tool.type===item&&toolUsable(tool,r,t))||p.tools.find(tool=>tool.type===item);
    if(!tool)error(`背包里没有这把${nameOf(item)}。`);
    if(t.dug&&(t.deployment||t.torch||railOverlay(r,t.x,t.y)))return retrieveItem(w,p,a,now);
    return mine(w,p,a,now,tool);
  }
  if(PLACEABLE_ITEMS.includes(item)||item==='minecart'||item==='torch')return placeItem(w,p,a,now);
  if(item==='bucket')return useBucket(w,p,a,now);
  if(item==='flint')return ignite(w,p,a,now);
  if(item==='scope')return scope(w,p,a,now);
  if(item==='map')return useMap(w,p,a,now);
  if(/^trap[123]$/.test(item))return placeTrap(w,p,{...a,tier:Number(item.slice(-1))},now);
  if(item==='shield'){if(!Number.isSafeInteger(p.shield+1))error('盾牌数量超出安全范围。');take(p,'shield',1);p.shield++;return '盾牌已装备。';}
  if(WEAPONS.some(v=>v.id===item)){
    if(p.weapon?.id!==item)error('尚未装备这件武器。');
    return attack(w,p,a,now);
  }
  error(`${nameOf(item)}是材料，可用于合成、运输或交易。`);
}
function portalFootprint(r,x,y,width,height){
  const cells=[];
  for(let dy=0;dy<height;dy++)for(let dx=0;dx<width;dx++){
    const t=getTile(r,x+dx,y+dy);if(t.bedrock||!t.dug||t.lava||t.portal||t.torch||t.scene||cartAt(r,t.x,t.y)||['water','lava','swamp','chest'].includes(t.revealed?.kind))error('整块矩形区域必须已经挖空，并且没有基岩、液体、火把、基础场景、矿车或其他传送门。');cells.push(t);
  }
  const frame=cells.filter(t=>t.x===x||t.x===x+width-1||t.y===y||t.y===y+height-1);
  if(cells.some(t=>railOverlay(r,t.x,t.y)||isRail(t)))error('门框不能覆盖铁轨或红石设备。');
  if(cells.some(t=>t.deployment&&(!frame.includes(t)||t.deployment.kind!=='obsidian')))error('门内空间需保持挖空，门框只能使用黑曜石。');
  return {x,y,width,height,cells,frame};
}
function registerPortal(w,p,r,footprint,now){
  const {x,y,width,height,cells}=footprint,perimeter=2*(width+height)-4;
  const portal={id:uniqueId(w,'portal'),type:'nether',x,y,width,height,active:false,collapsed:false,uses:0,capacity:PORTAL_CAPACITY,ownerId:p.id,ownerName:p.name,obsidian:perimeter,visitors:[],createdAt:now,targetRegionId:null};
  r.portals.push(portal);for(const t of cells){t.portal=portal.id;t.deployment=null;}
  if(isProgressionWorld(w)&&!w.firstNetherPortalBuiltAt){w.firstNetherPortalBuiltAt=now;log(w,'首座下界门框已建成：后续新矿区从第2层允许岩浆、第3层允许黑曜石。','explore',now);}
  return portal;
}
function buildPortal(w,p,a,now){
  const r=getRegion(w,p);if(r.dimension!=='overworld')error('自建下界传送门必须位于主世界。');
  if(!permitsGeology(w,r,'obsidian'))error(`下界门需在第${geologyRules(w).obsidianMinLayer}层及以下建造。`);
  if(r.locked)error('监守者封锁了矿区，先解除封锁才能施工。');
  if(w.dragon.defeatedAt&&!array(w.regions).some(v=>v.dimension==='nether'))error('屠龙后地图已锁定，不能首次生成下界区域。');
  const width=Number(a.width),height=Number(a.height),x=Number(a.x),y=Number(a.y);
  if(!Number.isInteger(width)||!Number.isInteger(height)||width<3||height<4||width>5||height>5)error('传送门外框宽 3–5 格、高 4–5 格，最小 3×4，最大 5×5。');
  const footprint=portalFootprint(r,x,y,width,height),{frame}=footprint;
  const perimeter=2*(width+height)-4;
  const placed=frame.filter(t=>t.deployment?.kind==='obsidian').length,amount=perimeter-placed;
  if(inv(p,'obsidian')<amount)error(`黑曜石不足：门框还需要 ${amount} 块。`);
  if(amount)take(p,'obsidian',amount);
  registerPortal(w,p,r,footprint,now);
  return `已建造 ${width}×${height} 下界门，消耗 ${amount} 黑曜石。请使用打火石激活。`;
}
function findPortal(w,p,id){const r=getRegion(w,p),portal=r.portals.find(t=>t.id===id);if(!portal)error('当前矿区没有这座传送门。');return {r,portal};}
function openEndGate(w,p,a,now){
  const {r,portal}=findPortal(w,p,a.portalId);
  if(portal.type!=='end'||r.structure?.id!=='stronghold')error('需要在要塞末地门房开启预建门框。');
  if(portal.active)return '这座永久末地入口已经开启。';
  const gate=w.endGate;
  if(!w.netherUnlocked||!gate||gate.eyes<END_EYES_REQUIRED)error(`末地门还需要下界探索收集末影之眼：${gate?.eyes||0}/${END_EYES_REQUIRED}。`);
  if(isProgressionWorld(w)&&(gate.surveyedRegions?.length||0)<3)error(`请先实际开采3个不同下界矿区：${gate.surveyedRegions?.length||0}/3。`);
  if(w.dragon.defeatedAt&&!w.endRegionId)error('本局地图已经锁定。');
  const end=w.endRegionId?w.regions[w.endRegionId]:newRegion(w,{dimension:'end',gx:0,gy:0,depth:3},now);
  w.endRegionId=end.id;portal.active=true;portal.targetRegionId=end.id;portal.activatedAt=now;portal.requiresEyes=false;
  gate.portalRegionId=r.id;
  if(!gate.opened){
    gate.opened=true;gate.openedAt=now;
    const leaders=Object.values(gate.contributors).sort((a,b)=>b.eyes-a.eyes||a.firstAt-b.firstAt||a.playerId.localeCompare(b.playerId));
    const winner=leaders[0]&&w.players[leaders[0].playerId];
    if(winner){
      if(active(winner))award(w,winner,'end_gate_builder',now);
      else if(!w.firsts.end_gate_builder){const def=ACHIEVEMENTS.find(v=>v.id==='end_gate_builder');w.firsts.end_gate_builder=winner.id;winner.achievements.push(def.id);w.achievements.push({...def,reward:0,playerId:winner.id,playerName:winner.name,at:now});}
      gate.builderId=winner.id;gate.builderName=winner.name;
    }
    log(w,'要塞末地之门已铸成；第一位进入者须先完成下界远征。','achievement',now);
  }
  return '末地之门已开启。进入后解锁附魔；首次进入会启动末影龙计时。';
}
function ignite(w,p,a,now){
  const r=getRegion(w,p);let portal;
  if(a.portalId)portal=findPortal(w,p,a.portalId).portal;
  else{
    const target=getTile(r,a.x,a.y);
    if(target.torch){
      if(r.locked)error('先解除区域封锁才能操作。');
      take(p,'flint');target.torch=null;
      return '已烧毁火把，原地面恢复。';
    }
    portal=(target.portal?r.portals.find(v=>v.id===target.portal):null)||r.portals.find(v=>!v.collapsed&&a.x>=v.x&&a.x<v.x+v.width&&a.y>=v.y&&a.y<v.y+v.height);
    if(!portal){
      if(railOverlay(r,target.x,target.y)?.type==='rail')
        return railCommand(w,p,r,{type:'burn',x:target.x,y:target.y},now);
      if(isRail(target)){
        if(r.locked)error('监守者封锁了矿区，先解除封锁才能操作铁轨。');
        if(inv(p,'flint')<1)error('背包里没有打火石。');
        take(p,'flint',1);
        if(target.deployment?.kind==='rail')target.deployment=null;
        if(target.scene?.kind==='rail'||target.scene?.kind==='minecart')
          target.scene={...target.scene,kind:'walkway',allowsTools:true};
        if(target.scene?.decoration==='minecart')delete target.scene.decoration;
        const cart=cartAt(r,target.x,target.y);
        if(cart){cart.moving=false;cart.status='blocked';}
        return '铁轨已烧毁。旧货运矿车保留原有货物。';
      }
      if(r.dimension!=='overworld')error('黑曜石下界门只能在主世界点燃。');
      if(!permitsGeology(w,r,'obsidian'))error(`下界门需在第${geologyRules(w).obsidianMinLayer}层及以下建造。`);
      if(r.locked)error('监守者封锁了矿区，先解除封锁才能点燃门框。');
      if(w.dragon.defeatedAt&&!array(w.regions).some(v=>v.dimension==='nether'))error('屠龙后地图已锁定，不能首次生成下界区域。');
      let footprint;
      // Search only rectangles containing the clicked frame/interior cell. No
      // hidden tile outcomes are read; lighting an invalid frame spends nothing.
      for(let width=3;width<=5&&!footprint;width++)for(let height=4;height<=5&&!footprint;height++){
        for(let y=Math.max(0,target.y-height+1);y<=Math.min(target.y,r.size-height)&&!footprint;y++)for(let x=Math.max(0,target.x-width+1);x<=Math.min(target.x,r.size-width)&&!footprint;x++){
          let candidate;try{candidate=portalFootprint(r,x,y,width,height);}catch{continue;}
          if(candidate.frame.every(t=>t.deployment?.kind==='obsidian'))footprint=candidate;
        }
      }
      if(!footprint)error('没有完整门框：先用黑曜石围成宽 3–5 格、高 4–5 格的空心矩形（包含四角），清空中间，再点框内或框边。');
      if(inv(p,'flint')<1)error('需要一件打火石；3 煤炭可以合成。');
      portal=registerPortal(w,p,r,footprint,now);portal.handBuilt=true;p.portalUnlocked=true;
    }
  }
  if(portal.type!=='nether'||portal.collapsed)error('这座门不能点燃。');if(portal.active)error('传送门已经激活，请收起打火石后进入。');
  take(p,'flint',1);portal.active=true;portal.activatedAt=now;log(w,`${p.name} 点燃了一座共用下界门，可接纳 ${PORTAL_CAPACITY} 名矿工。`,'explore',now);
  return '传送门已激活，所有矿工都可使用剩余名额。';
}
function enterPortal(w,p,a,now){
  let portalId=a.portalId;
  if(!portalId){const r=getRegion(w,p),t=getTile(r,a.x,a.y);portalId=t.portal||r.portals.find(v=>!v.collapsed&&t.x>=v.x&&t.x<v.x+v.width&&t.y>=v.y&&t.y<v.y+v.height)?.id;}
  const {r,portal}=findPortal(w,p,portalId);if(!portal.active||portal.collapsed)error('传送门未激活或已经崩坏。');
  if(portal.type==='end'){
    if(!w.endUnlocked&&!p.netherUnlocked&&!w.endGate?.legacy)error('首位末地探险者必须先进入过下界。');
    p.endReturnAnchor={regionId:r.id,x:p.x,y:p.y};portal.uses++;
    movePlayer(w,p,w.regions[portal.targetRegionId],now);unlockEnd(w,p,now);return '已进入末地；这座永久入口可无限往返。';
  }
  if(portal.visitors.includes(p.id))error('每座下界门每人只能使用一次往返。请建造另一座门再进入。');
  if(portal.uses>=portal.capacity)error('传送名额已经耗尽。');
  let destination=portal.targetRegionId?w.regions[portal.targetRegionId]:null;
  if(!destination){
    destination=array(w.regions).find(r=>r.dimension==='nether'&&r.gx===0&&r.gy===0);
    if(!destination&&w.dragon.defeatedAt)error('屠龙后地图已锁定，不能首次生成下界区域。');
    destination=destination||newRegion(w,{dimension:'nether',gx:0,gy:0,depth:2},now);portal.targetRegionId=destination.id;
  }
  p.returnAnchor={regionId:r.id,x:p.x,y:p.y,portalId:portal.id};portal.visitors.push(p.id);portal.uses++;
  movePlayer(w,p,destination,now);p.netherUnlocked=true;p.weaponUnlocked=true;w.netherUnlocked=true;award(w,p,'first_nether',now);
  if(portal.uses>=portal.capacity){
    portal.active=false;portal.collapsed=true;portal.collapsedAt=now;portal.lostPercent=range(w,70,100);
    const remaining=Math.floor(portal.obsidian*(100-portal.lostPercent)/100);portal.recovered=remaining;
    const owner=w.players[portal.ownerId];if(remaining&&active(owner))put(owner,'obsidian',remaining);
    for(const t of r.tiles)if(t.portal===portal.id)t.portal=null;
    log(w,`下界门已达 ${portal.capacity} 人上限并崩坏，损失 ${portal.lostPercent}% 黑曜石；已入内者仍可安全返回。`,'warning',now);
  }
  return '已进入下界，武器兑换解锁。探索收集末影之眼，唤醒要塞的末地之门。';
}
function returnFromDimension(w,p,a,now){
  const r=getRegion(w,p),anchor=r.dimension==='nether'?p.returnAnchor:r.dimension==='end'?p.endReturnAnchor:null;
  if(!anchor||!w.regions[anchor.regionId])error('没有可用的跨维度回程锚点。');
  movePlayer(w,p,w.regions[anchor.regionId],now);p.x=anchor.x;p.y=anchor.y;
  if(r.dimension==='nether')p.returnAnchor=null;else p.endReturnAnchor=null;
  return r.dimension==='nether'?'已沿原入口返回主世界。再次进入需要一座你尚未使用的新门。':'已从永久末地入口返回。';
}
function enchant(w,p,a,now){
  if(!p.enchantUnlocked&&!p.endUnlocked)error('首次进入末地后才会解锁附魔。');
  const region=getRegion(w,p);
  if(region.dimension!=='end'&&!(region.dimension==='overworld'&&region.structure?.id==='stronghold'))error('附魔只能在末地祭坛或要塞图书馆进行。');
  const def=ENCHANTMENTS.find(e=>e.id===a.key);if(!def)error('不存在这本附魔书。');
  let target=p.enchants;
  let tool=null;
  if(def.target==='tool'){tool=p.tools.find(t=>t.id===(a.toolId||p.equippedToolId));if(!tool)error('请选择要附魔的镐子。');target=tool.enchants;}
  if(def.target==='weapon'){if(!p.weapon)error('先在下界解锁并兑换武器，才能进行武器附魔。');target=p.weapon.enchants;}
  if((target[def.id]||0)>=def.maxLevel)error('该附魔已经达到最高等级。');
  if(p.balance<def.price)error(`绿宝石不足：附魔需要 ${money(def.price)}。`);
  takeCosts(p,def.costs);pay(p,def.price,def.name,now);target[def.id]=(target[def.id]||0)+1;
  if(def.id==='unbreaking'){const extra=2*pickCost(tool,region);tool.durability+=extra;tool.maxDurability+=extra;}
  if(def.id==='fire_resistance')p.burn=null;
  autoSettle(w,p,now);return `已购买并应用「${def.name}」附魔书。`;
}
function buyWeapon(w,p,a,now){
  if(!p.weaponUnlocked&&!p.netherUnlocked)error('首次进入下界后，才会解锁武器兑换。');
  const def=WEAPONS.find(v=>v.id===a.key);if(!def)error('没有这个武器。');
  if(p.balance<def.price)error(`绿宝石不足：需要 ${money(def.price)}。`);
  takeCosts(p,def.costs);pay(p,def.price,def.name,now);
  p.weapon={id:def.id,key:def.id,name:def.name,damage:def.damage,cooldown:def.cooldown,enchants:{}};
  autoSettle(w,p,now);return `已兑换${def.name}；主动击杀首个怪物会解锁等级与更多怪物。`;
}
function addXp(w,p,xp,now){
  const first=!p.levelUnlocked;p.levelUnlocked=true;p.xp+=xp;
  const previous=p.level;p.level=clamp(Math.floor(p.xp/100),0,100);
  if(first)notice(p,'你完成了首次击杀，等级系统已解锁；更丰富的怪物会开始攻击你。','warning',now);
  if(p.level>previous)notice(p,`提升到 ${p.level} 级；开采加成仍受当地奖励上限约束。`,'reward',now);
  if(p.level===100)award(w,p,'first_level100',now);
}
function attackDamage(w,p){return Math.round(p.weapon.damage*(1+.25*(p.weapon.enchants.sharpness||0))*(.9+random(w)*.2));}
function attack(w,p,a,now){
  if(!p.weapon)error('先进入下界解锁并兑换武器，才能反抗怪物。');
  if(now-p.lastAttackAt<p.weapon.cooldown)error('武器正在恢复，请稍候再攻击。');
  const r=getRegion(w,p),targetId=a.targetId??a.monsterId;
  const event=(w.explosions||[]).find(e=>e.id===targetId&&e.type==='creeper'&&e.regionId===r.id&&e.status==='fusing'&&now<e.explodeAt);
  if(event){
    const hit=attackDamage(w,p);event.hp=Math.max(0,event.hp-hit);p.lastAttackAt=now;
    if(event.hp===0){
      recordContribution(w,p,`defuse:${event.id}`,'combat',2,now);
      event.status='defused';event.resolvedAt=now;addXp(w,p,35,now);
      const amount=credit(w,p,range(w,417,987),r,{cause:'击退苦力怕',now});
      const t=r.tiles[event.y*r.size+event.x];if(t?.revealed?.eventId===event.id){t.revealed.name='已开采';t.revealed.defusedAt=now;}
      for(const id of event.targetIds){const target=w.players[id];if(target)notice(target,`${p.name} 在引信结束前击败了苦力怕，本次爆炸取消。`,'safe',now);}
      log(w,`${p.name} 在引信期间击败苦力怕，阻止了这一次爆炸。`,'combat',now);
      finishPendingSettlements(w,now);
      return `击败苦力怕，取消爆炸！获得 35 经验与 ${money(amount)} 绿宝石。`;
    }
    return `击中引信中的苦力怕，造成 ${hit} 伤害，剩余 ${event.hp}/${event.maxHp}。`;
  }
  const m=r.monsters.find(m=>m.id===targetId&&m.hp>0&&m.type!=='creeper');if(!m)error('这只怪物已经被击败、引信已结束或不在当前区域。');
  const hit=attackDamage(w,p);m.hp=Math.max(0,m.hp-hit);p.lastAttackAt=now;
  if(m.hp===0){
    recordContribution(w,p,`combat:${m.id}`,'combat',2,now);
    if(w.camp&&m.type==='blaze')put(p,'blaze_powder',2);
    if(w.camp&&m.type==='enderman')put(p,'ender_pearl',1);
    r.monsters=r.monsters.filter(v=>v.id!==m.id);const def=monsterDef(m.type);addXp(w,p,def.xp,now);
    const amount=credit(w,p,m.type==='warden'?2137:range(w,417,987),r,{cause:`击败${m.name}`,now});
    if(m.type==='warden'){r.locked=false;r.wardenDefeated=true;award(w,p,'first_warden',now);}
    log(w,`${p.name} 击败了${m.name}${m.type==='warden'?'，古城矿区重新开放':''}。`,'combat',now);
    return `击败${m.name}！获得 ${def.xp} 经验与 ${money(amount)} 绿宝石。`;
  }
  return `击中${m.name}，造成 ${hit} 伤害，剩余 ${m.hp}/${m.maxHp}。`;
}
function hitDragon(w,p,a,now){
  const r=getRegion(w,p);if(r.dimension!=='end')error('需要身处末地才能攻击末影龙。');
  if(!p.weapon)error('先兑换武器才能攻击末影龙。');
  if(w.dragon.defeatedAt)error('末影龙已经被击败。');
  if(now-p.lastAttackAt<p.weapon.cooldown)error('武器正在恢复，请稍候再攻击。');
  const hit=attackDamage(w,p);w.dragon.hp=Math.max(0,w.dragon.hp-hit);p.lastAttackAt=now;w.dragon.lastHitAt=now;
  if(w.dragon.hp===0){
    w.dragon.defeatedAt=now;w.dragon.slayerId=p.id;w.dragon.slayerName=p.name;
    w.oldPlayersAtDragon=array(w.players).length;w.newPlayersAfterDragon=0;
    const remaining=totalBlocks(w)-dugBlocks(w);w.postDragonTarget=Math.min(remaining,Math.max(1,Math.ceil(totalBlocks(w)*.05)));w.postDragonDug=0;
    award(w,p,'dragon_slayer',now);addXp(w,p,1500,now);
    // Defensive cleanup of any stale legacy records; v4 never stores new pearls.
    for(const player of array(w.players))delete player.inventory.pearl;
    w.market=w.market.filter(l=>l.item!=='pearl');
    log(w,`${p.name} 击败末影龙！世界停止扩张，之后每格固定奖励 ${money(POST_DRAGON_REWARD)}，再挖 ${w.postDragonTarget} 格全员结算。`,'achievement',now);
    checkEnd(w,now);return '屠龙成功！世界锁定，进入固定奖励收尾阶段。';
  }
  // The dragon retaliates on successful hits, giving the player control over the risk.
  const retaliation=range(w,143,317)*(r.dimension==='nether'?1.5:1);
  const loss=shieldBlock(p,'dragon',now)?0:lose(p,retaliation,'末影龙',now);
  autoSettle(w,p,now);return `对末影龙造成 ${hit} 伤害；反击扣除 ${money(loss)} 绿宝石。`;
}
function updateDragon(w,now){
  // Pre-speed rounds keep their original deadlines and never incur an early penalty.
  const hour=w.gameHourMs??3_600_000;
  const d=w.dragon,twelve=now-w.startedAt>=12*hour;
  if(twelve)w.rewardPenalty=Math.max(w.rewardPenalty,.5);
  d.globalTwelveHour=twelve;
  if(!d.unlockedAt||d.defeatedAt)return;
  const elapsed=now-d.unlockedAt;
  const stage=elapsed>=8.5*hour?4:elapsed>=4.5*hour?3:elapsed>=2.5*hour?2:elapsed>=.5*hour?1:0;
  const base=[.5,1,1.5,2,3][stage],multiplier=base+(twelve?1:0),newMax=Math.round(1000*multiplier);
  if(newMax>d.maxHp)d.hp+=newMax-d.maxHp;
  d.maxHp=newMax;d.hp=Math.min(d.hp,newMax);d.multiplier=multiplier;d.stage=stage;d.globalTwelveHour=twelve;
  const penalties=[{key:'fourHalf',at:d.unlockedAt+4.5*hour,loss:.5},{key:'eightHalf',at:d.unlockedAt+8.5*hour,loss:.1}];
  for(const event of penalties){
    if(now>=event.at&&!d.appliedDebuffs[event.key]){
      d.appliedDebuffs[event.key]=true;
      for(const p of array(w.players))if(online(p,now)&&p.joinedAt<=event.at){const amount=lose(p,Math.round(p.balance*event.loss),'末影龙晋阶',now);notice(p,'末影龙的诅咒加深了！','danger',now);autoSettle(w,p,now);}
      log(w,`末影龙晋阶：在线矿工余额扣除 ${Math.round(event.loss*100)}%。`,'danger',now);
    }
  }
  if(stage>=3)w.rewardPenalty=Math.max(w.rewardPenalty,.5);
  if(stage>=4)w.rewardPenalty=Math.max(w.rewardPenalty,.6);
}
export function tick(w,now=Date.now()){
  migrateWorld(w,now);
  pruneRegionDiscoveries(w,now);
  if(w.status!=='active')return;
  if(isProgressionWorld(w)&&w.refinedExpedition===undefined){
    w.refinedExpedition=true;
    for(const r of array(w.regions)){
      if(!r.pearlCount&&r.pearlAttempts>=pearlSchedule(r).attempts[0])r.pearlFirstPending=true;
    }
  }
  if(now>=w.endsAt){checkEnd(w,now);return;}
  advanceCivilization(w,now);
  for(const event of w.explosions)resolveExplosion(w,event,now);
  finishPendingSettlements(w,now);
  for(const p of array(w.players)){
    if(p.weapon){
      const def=WEAPONS.find(weapon=>weapon.id===p.weapon.id);
      if(def)p.weapon.cooldown=def.cooldown;
    }
    autoSettle(w,p,now);
  }
  if(w.explosions.some(e=>e.status!=='fusing'&&now-e.resolvedAt>EXPLOSION_DISPLAY_MS))w.explosions=w.explosions.filter(e=>e.status==='fusing'||now-e.resolvedAt<=EXPLOSION_DISPLAY_MS);
  updateDragon(w,now);
  for(const r of array(w.regions)){
    if(r.structure?.id==='mineshaft'&&r.railNetwork&&!r.railNetwork.cart)installPoweredRails(r.railNetwork);
    if(r.railNetwork)advanceHostRail(r,now,railRandom(w,r));
    advanceCarts(r,now);
    const present=array(w.players).filter(p=>online(p,now)&&p.regionId===r.id);
    const veterans=present.filter(p=>p.levelUnlocked);
    if(veterans.length&&now>=r.nextSpawnAt&&r.monsters.length<4&&regionRisk(r).monsterPool.length){
      const risk=regionRisk(r);
      const p=choose(w,veterans);spawnMonster(w,r,choose(w,risk.monsterPool),p.x,p.y,now);r.nextSpawnAt=now+risk.spawnIntervalMs;
    }
    for(const m of r.monsters){
      if(now<m.nextAttackAt)continue;
      const targets=present.filter(p=>online(p,now)&&(m.type==='warden'||p.levelUnlocked));
      if(!targets.length)continue;
      const def=monsterDef(m.type);m.lastAttackAt=now;m.nextAttackAt=now+gameDurationMs(def.interval);
      for(const p of targets){
        let amount=0;
        if(!shieldBlock(p,m.type,now)){
          const damage=Math.round(def.damage*(r.dimension==='nether'?1.5:1));
          amount=lose(p,m.type==='warden'?damage:useArmor(p,'leggings',damage),m.name,now);
        }
        notice(p,`${m.name}袭来！`,'danger',now);autoSettle(w,p,now);
      }
    }
  }
  checkEnd(w,now);
}
export function act(w,playerId,action,now=Date.now()){
  tick(w,now);const p=getPlayer(w,playerId);
  updateProgression(w,p);
  if(!action||typeof action.type!=='string')error('缺少有效操作。');
  if(action.type==='settle'){
    if(p.webUntil>now)error(`被束缚中，还需 ${Math.ceil((p.webUntil-now)/1000)} 秒。`);
    if(!active(p))return '你已经结算。';if(action.confirm!==true)error('请确认提前结算；背包和装备会清空。');
    if(p.settlementPending)return '已经提交结算，等待已触发爆炸清算后自动完成。';
    const r=settlePlayer(w,p,'主动提前退出',now);return r?`已结算 ${money(r.amount)} 绿宝石。`:'已提交结算；已触发的爆炸到点清算后自动完成，不能通过退出取消。';
  }
  if(action.type==='configure_hotbar')return configureHotbar(p,action);
  if(action.type==='configure_inventory'||action.type==='reorder_inventory')return configureInventory(p,action);
  requireActive(w,p,now,action.type);p.lastSeen=now;
  let message;
  switch(action.type){
    case 'camp':message=manageCivilization(w,p,action,now);break;
    case 'excavate':message=excavateFrontier(w,p,action,now);break;
    case 'barter':message=barterPiglin(w,p,action,now);break;
    case 'contribute_eye':message=contributeEye(w,p,action,now);break;
    case 'use_item':message=useItem(w,p,action,now);break;
    case 'mine':message=mine(w,p,action,now);break;
    case 'torch':message=placeTorch(w,p,action,now);break;
    case 'trap':message=placeTrap(w,p,action,now);break;
    case 'scope':message=scope(w,p,action,now);break;
    case 'map':message=useMap(w,p,action,now);break;
    case 'harvest':message=harvest(w,p,action,now);break;
    case 'pearl':error('珍珠发现后已自动开辟公开新区，不再存储或手动投掷。请免费点击相邻区域移动。');break;
    case 'travel':message=travel(w,p,action,now);break;
    case 'craft':message=craft(w,p,action,now);break;
    case 'armor_equip':
    case 'armor_repair':message=manageArmor(p,action);break;
    case 'recycle':message=recycle(w,p,action,now);break;
    case 'supply':message=supply(w,p,action,now);break;
    case 'equip':{const tool=p.tools.find(t=>t.id===action.toolId);if(!tool)error('背包中没有这把镐子。');p.equippedToolId=tool.id;message=`已装备${nameOf(tool.type)}。`;break;}
    case 'shield':{
      const stow=action.mode==='stow';if(action.mode&&!['stow','equip'].includes(action.mode))error('请选择装备或收回盾牌。');
      const available=stow?p.shield:inv(p,'shield'),quantity=action.quantity===undefined?available:action.quantity;
      if(!Number.isSafeInteger(quantity)||quantity<1||quantity>available)error(stow?'没有足够的已装备盾牌。':'背包里没有足够的盾牌。');
      if(!Number.isSafeInteger((stow?inv(p,'shield'):p.shield)+quantity))error('盾牌数量超出安全范围。');
      if(stow){p.shield-=quantity;put(p,'shield',quantity);}else{take(p,'shield',quantity);p.shield+=quantity;}
      message=stow?'盾牌已收入背包。':'盾牌已装备。';break;
    }
    case 'buy':message=buy(w,p,action,now);break;
    case 'list':message=listing(w,p,action,now);break;
    case 'purchase':message=purchase(w,p,action,now);break;
    case 'cancel':message=cancelListing(w,p,action,now);break;
    case 'obsidian':message=placeObsidian(w,p,action,now);break;
    case 'place':message=placeItem(w,p,action,now);break;
    case 'retrieve':case 'recover':message=retrieveItem(w,p,action,now);break;
    case 'rail_rotate':message=railCommand(w,p,getRegion(w,p),{type:'rotate',x:action.x,y:action.y,shape:action.shape},now);break;
    case 'rail_claim':if(action.regionId!==p.regionId)error('矿车已离开当前区域。');message=railCommand(w,p,getRegion(w,p),{type:'claim',cartId:action.cartId},now);break;
    case 'cart':message=manageCart(w,p,getRegion(w,p),action,now);break;
    case 'load_cart':case 'unload_cart':message=manageCart(w,p,getRegion(w,p),{...action,mode:action.type==='load_cart'?'load':'unload'},now);break;
    case 'move_cart':message=manageCart(w,p,getRegion(w,p),{...action,mode:action.mode||'start'},now);break;
    case 'bucket':message=useBucket(w,p,action,now);break;
    case 'portal':message=buildPortal(w,p,action,now);break;
    case 'ignite':message=ignite(w,p,action,now);break;
    case 'open_end':message=openEndGate(w,p,action,now);break;
    case 'enter':message=enterPortal(w,p,action,now);break;
    case 'return':message=returnFromDimension(w,p,action,now);break;
    case 'enchant':message=enchant(w,p,action,now);break;
    case 'weapon':message=buyWeapon(w,p,action,now);break;
    case 'attack':message=attack(w,p,action,now);break;
    case 'dragon':message=hitDragon(w,p,action,now);break;
    default:error('不支持这个操作。');
  }
  p.lastActionAt=now;autoSettle(w,p,now);checkEnd(w,now);
  return message;
}
function publicAchievements(w,p){
  return w.achievements.map(record=>{
    if(record.id!=='first_trade'||record.playerId===p?.id)return clone(record);
    const {playerId,playerName,...anonymous}=record;
    return anonymous;
  });
}
function publicListing(l){
  return {id:l.id,item:l.item,name:l.name,quantity:l.quantity,price:l.price,total:l.price*l.quantity,createdAt:l.createdAt};
}
function safePortal(portal,p){return {requiresEyes:!!portal.requiresEyes,id:portal.id,type:portal.type,x:portal.x,y:portal.y,width:portal.width,height:portal.height,offGrid:!!portal.offGrid,active:portal.active,collapsed:portal.collapsed,uses:portal.uses,capacity:portal.capacity,ownerName:portal.ownerName||null,alreadyUsed:!!p&&portal.type==='nether'&&portal.visitors.includes(p.id),lostPercent:portal.lostPercent??null,recovered:portal.recovered??null};}
function safeMonster(m){return {id:m.id,type:m.type,name:m.name,hp:m.hp,maxHp:m.maxHp,x:m.x,y:m.y,nextAttackAt:m.nextAttackAt};}
function safeRevealed(revealed,now){
  const result=clone(revealed);
  delete result.loot;
  if(['creeper','tnt'].includes(result.kind)){result.historicalEvent=result.kind;result.kind='empty';result.name='已炸空';}
  if(result.kind==='web'&&result.expiresAt<=now){result.expired=true;result.name='蜘蛛网残迹';}
  return result;
}
function safeExplosion(e,p){return {id:e.id,type:e.type,regionId:e.regionId,x:e.x,y:e.y,startedAt:e.startedAt,explodeAt:e.explodeAt,status:e.status,resolvedAt:e.resolvedAt,hp:e.hp,maxHp:e.maxHp,triggeredByName:e.triggeredByName,targetsSelf:!!p&&e.targetIds.includes(p.id),lossSelf:p&&Object.hasOwn(e.losses,p.id)?e.losses[p.id]:null};}
function safeStructure(s){if(!s)return null;return {id:s.id,name:s.name,description:s.description,materials:clone(s.materials||[])};}
function safeRisk(w,r){const risk=regionRisk(r);delete risk.rewardMultiplier;return {...risk,creeperIsAdditional:!w.refinedExpedition,maxActiveMonsters:4,legacyGeneration:r.generationVersion<6};}
function safeRegionSummary(v,r){return {id:v.id,name:v.name,dimension:v.dimension,depth:v.depth,stratum:stratumOf(v),gx:v.gx,gy:v.gy,biome:clone(v.biome),material:v.material,structure:safeStructure(v.structure),dug:v.dug,total:v.total,locked:v.locked,adjacent:r.dimension===v.dimension&&Math.abs(r.gx-v.gx)+Math.abs(r.gy-v.gy)===1};}
function safeDragon(w,now){
  const d=w.dragon;
  const hour=w.gameHourMs??3_600_000;
  const times=d.unlockedAt?[.5,2.5,4.5,8.5].map(h=>d.unlockedAt+h*hour).filter(t=>t>now):[];
  if(w.startedAt+12*hour>now)times.push(w.startedAt+12*hour);
  return {unlockedAt:d.unlockedAt,defeatedAt:d.defeatedAt,hp:d.hp,maxHp:d.maxHp,stage:d.stage,multiplier:d.multiplier,rewardPenalty:w.rewardPenalty,nextStageAt:times.length?Math.min(...times):null,globalTwelveHour:d.globalTwelveHour,slayerName:d.slayerName||null};
}
function safeRegion(w,r,p,now){
  const mobs=r.monsters.filter(m=>m.type!=='creeper'&&(!p||p.levelUnlocked||m.type==='warden'));
  const visibleEvents=(w.explosions||[]).filter(e=>e.regionId===r.id&&(e.status==='fusing'||now-e.resolvedAt<=EXPLOSION_DISPLAY_MS)).map(e=>safeExplosion(e,p));
  const summaries=array(w.regions).map(v=>safeRegionSummary(v,r));
  const neighbors=Object.fromEntries([['left',-1,0],['right',1,0],['up',0,-1],['down',0,1]].map(([key,dx,dy])=>[key,summaries.find(v=>v.dimension===r.dimension&&v.gx===r.gx+dx&&v.gy===r.gy+dy)||null]));
  const peers=summaries.filter(v=>v.dimension===r.dimension);
  const bedrockFloor=r.dimension==='overworld'&&r.gy>=Math.max(...peers.map(v=>v.gy))&&pearlFrontExhausted(w,r);
  return {railNetwork:safeHostRail(r),railConstruction:!!r.railNetwork||canStartRailNetwork(w,r),bedrockFloor,id:r.id,name:r.name,dimension:r.dimension,depth:r.depth,stratum:stratumOf(r),gx:r.gx,gy:r.gy,size:r.size,biome:clone(r.biome),material:r.material,structure:safeStructure(r.structure),layoutSeed:r.layoutSeed||0,locked:r.locked,noise:r.noise,pearlAttempts:r.pearlAttempts,pearlCount:r.pearlCount,dug:r.dug,total:r.total,risk:safeRisk(w,r),neighbors,explosions:visibleEvents,portals:r.portals.map(portal=>safePortal(portal,p)),carts:(r.carts||[]).map(c=>safeCart(c,p,w.players)),minecarts:(r.carts||[]).map(c=>safeLegacyCart(c,p,w.players)),monsters:mobs.map(safeMonster),tiles:r.tiles.map(t=>{
    const o={x:t.x,y:t.y,material:t.material,dug:t.dug,collected:!!t.dug&&!t.scene,bedrock:t.bedrock};
    if(t.materialOverride)o.materialOverride=t.materialOverride;
    if(t.scene)o.scene={...clone(t.scene),...(t.scene.renewable?{ready:now>=t.scene.readyAt}:{})};
    if(t.outcrop)o.outcrop=clone(t.outcrop);
    if(t.dug&&t.revealed)o.revealed=safeRevealed(t.revealed,now);
    if(t.torch){const canRetrieve=p?.status==='active'&&!p.settlementPending&&(t.torch.ownerId?t.torch.ownerId===p.id:!!t.torch.ownerName&&t.torch.ownerName===p.name);o.torch={level:t.torch.level,color:t.torch.level,placedAt:t.torch.placedAt,ownerName:t.torch.ownerName,canRetrieve};}
    if(t.deployment){const canRetrieve=p?.status==='active'&&!p.settlementPending&&(t.deployment.ownerId?t.deployment.ownerId===p.id:t.deployment.ownerName===p.name);o.deployment={kind:t.deployment.kind,placedAt:t.deployment.placedAt,ownerName:t.deployment.ownerName,canRetrieve,recoverableBySelf:canRetrieve};}
    o.recoverable=!!(o.torch?.canRetrieve||o.deployment?.canRetrieve)&&!t.portal;
    if(isRail(t))o.rail=railView(r,t,p);
    const cart=cartAt(r,t.x,t.y);if(cart){o.cart=safeCart(cart,p,w.players);o.minecart=safeLegacyCart(cart,p,w.players);}
    if(t.lava)o.lava={warning:!!t.lava.warning};
    if(t.portal){const portal=r.portals.find(x=>x.id===t.portal);if(portal)o.portal=safePortal(portal,p);}
    if(p&&t.trap?.ownerId===p.id)o.ownTrap={tier:t.trap.tier,name:nameOf(`trap${t.trap.tier}`)};
    if(p&&p.scans[`${r.id}:${t.x}:${t.y}`])o.scan=clone(p.scans[`${r.id}:${t.x}:${t.y}`]);
    if(p?.mapTarget?.regionId===r.id&&p.mapTarget.x===t.x&&p.mapTarget.y===t.y)o.mapTarget=true;
    const monster=mobs.find(m=>m.x===t.x&&m.y===t.y);if(monster)o.monster=safeMonster(monster);
    return o;
  })};
}
export function view(w,playerId=null,now=Date.now()){
  migrateWorld(w,now);
  const p=playerId?w.players[playerId]||null:null;
  updateProgression(w,p);
  const r=w.regions[p?.regionId||w.startRegionId]||array(w.regions)[0];
  const mobs=r.monsters.filter(m=>m.type!=='creeper'&&(!p||p.levelUnlocked||m.type==='warden'));
  const visibleEvents=(w.explosions||[]).filter(e=>(e.status==='fusing'||now-e.resolvedAt<=EXPLOSION_DISPLAY_MS)&&(e.regionId===r.id||p&&e.targetIds.includes(p.id))).map(e=>safeExplosion(e,p));
  const summaries=array(w.regions).map(v=>safeRegionSummary(v,r));
  const neighbors=Object.fromEntries([['left',-1,0],['right',1,0],['up',0,-1],['down',0,1]].map(([key,dx,dy])=>[key,summaries.find(v=>v.dimension===r.dimension&&v.gx===r.gx+dx&&v.gy===r.gy+dy)||null]));
  const region=safeRegion(w,r,p,now);
  const worldRegions=array(w.regions).filter(v=>v.dimension===r.dimension).map(v=>v.id===r.id?region:safeRegion(w,v,p,now));
  const craftingInventory=p?{...clone(p.inventory)}:{};if(p)for(const t of p.tools)craftingInventory[t.type]=(craftingInventory[t.type]||0)+1;
  const canEnchant=!!p&&(p.enchantUnlocked||p.endUnlocked)&&(r.dimension==='end'||r.dimension==='overworld'&&r.structure?.id==='stronghold');
  const self=p?{
    id:p.id,name:p.name,balance:p.balance,regionId:p.regionId,x:p.x,y:p.y,inventory:clone(p.inventory),armor:clone(p.armor||[]),chestReceipt:clone(p.chestReceipt||null),hotbar:clone(p.hotbar),hotbarConfigured:!!p.hotbarConfigured,inventoryOrder:clone(p.inventoryOrder||[]),inventoryLayout:clone(p.inventoryLayout||null),craftingInventory,eyeContribution:p.eyeContribution||0,weaponUnlocked:!!(p.weaponUnlocked||p.netherUnlocked),enchantUnlocked:!!(p.enchantUnlocked||p.endUnlocked),canEnchant,enchantLocation:r.dimension==='end'?'末地祭坛':r.structure?.id==='stronghold'?'要塞图书馆':null,rewardPolicy:clone(isProgressionWorld(w)?ECONOMY_POLICY:LEGACY_REWARD_POLICY),tools:p.tools.map(t=>({...clone(t),durability:Math.floor(t.durability/pickCost(t,r)),maxDurability:Math.floor(t.maxDurability/pickCost(t,r)),rawDurability:t.durability,rawMaxDurability:t.maxDurability,usable:toolUsable(t,r)})),equippedToolId:p.equippedToolId,shield:p.shield,shieldStored:inv(p,'shield'),balanceEvents:clone(p.balanceEvents||[]),mineReadyAt:Math.max(p.mineReadyAt||0,...pendingExplosions(w,p).map(e=>e.explodeAt)),poisonSteps:p.poisonSteps||0,tntStreak:p.tntStreak||0,webUntil:p.webUntil,burn:clone(p.burn),enchants:clone(p.enchants),level:p.level,levelUnlocked:p.levelUnlocked,xp:p.xp,weapon:clone(p.weapon),netherUnlocked:p.netherUnlocked,endUnlocked:p.endUnlocked,portalUnlocked:p.portalUnlocked,status:p.status,mined:p.mined,pearlDiscoveries:p.pearlDiscoveries||0,pearlProgress:{attempts:r.pearlAttempts,count:r.pearlCount,cap:w.refinedExpedition?pearlSchedule(r).cap:5,maxFirst:w.refinedExpedition?17:isProgressionWorld(w)?pearlPacing(w,r).maxFirst:23,firstChance:w.refinedExpedition?pearlChance(w,r,0):1,halved:!w.refinedExpedition&&w.endUnlocked,eligibilityRate:w.refinedExpedition?pearlChance(w,r,0):pearlEligibility(w,r),subsequentRate:w.refinedExpedition?pearlChance(w,r,1):isProgressionWorld(w)?pearlPacing(w,r).subsequentRate:.024,thirdChance:w.refinedExpedition&&r.structure?pearlChance(w,r,2):0,deepDiscoveries:w.deepDiscoveries||0},mapTarget:clone(p.mapTarget),scans:clone(p.scans),notices:clone(p.notices),settlement:clone(p.settlement),settlementPending:clone(p.settlementPending||null),bucketContent:p.bucketContent,canReturn:!!(r.dimension==='nether'?p.returnAnchor:r.dimension==='end'?p.endReturnAnchor:false),achievements:clone(p.achievements),lastSeen:p.lastSeen,totalEarned:p.totalEarned,totalLost:p.totalLost
  }:null;
  return {
    version:VERSION,rulesVersion:RULES_VERSION,placeableItems:[...PLACEABLE_ITEMS],cartMaterials:[...CART_CARGO_ITEMS],
    world:{id:w.id,economyVersion:w.economyPolicyVersion||'2.5.2',payoutMode:isProgressionWorld(w)?'fixed_1_to_1':'cohort_curve',geology:geologyRules(w),expansionBudget:expansionBudget(w),status:w.status,startedAt:w.startedAt,endsAt:w.endsAt,now,endedAt:w.endedAt,dug:dugBlocks(w),total:totalBlocks(w),playersOnline:array(w.players).filter(p=>online(p,now)).length,playerCount:array(w.players).length,dragon:safeDragon(w,now),endGate:w.endGate?{eyes:w.endGate.eyes,required:END_EYES_REQUIRED,netherExcavations:w.endGate.netherExcavations,surveyedRegions:w.endGate.surveyedRegions?.length||0,requiredRegions:isProgressionWorld(w)?3:0,contributors:Object.values(w.endGate.contributors).map(c=>({playerId:c.playerId,name:c.name,eyes:c.eyes})).sort((a,b)=>b.eyes-a.eyes),opened:w.endGate.opened,portalRegionId:w.endGate.portalRegionId,builderName:w.endGate.builderName||null}:null,rewardSettlement:clone(w.rewardSettlement||null),endDiscovered:!!w.endRegionId,endUnlocked:w.endUnlocked,netherUnlocked:w.netherUnlocked,postDragonTarget:w.postDragonTarget,postDragonDug:w.postDragonDug,rewardMultiplier:1-(w.rewardPenalty||0),endReason:w.endReason,achievements:publicAchievements(w,p),settlements:clone(w.settlements),winners:clone(w.winners||[]),deepDiscoveries:w.deepDiscoveries||0,expansionCount:w.expansionCount,newPlayersAfterDragon:w.newPlayersAfterDragon,oldPlayersAtDragon:w.oldPlayersAtDragon},
    camp:civilizationView(w,p,now),frontier:frontierView(w,r),self,progression:progressionView(w,p),recycling:recyclingView(w,p),region,worldRegions,events:visibleEvents,regionDiscoveries:publicRegionDiscoveries(w,now),
    regions:summaries,
    leaderboard:array(w.players).map(v=>({id:v.id,name:v.name,balance:v.status==='settled'?v.settlement?.amount||0:v.balance,level:v.level,status:v.status,regionId:v.regionId,online:online(v,now)})).sort((a,b)=>b.balance-a.balance),
    market:w.market.filter(l=>l.sellerId!==p?.id&&diamondAccess(w,p,l.item)&&!['powered_rail','redstone_block'].includes(l.item)).map(publicListing).sort((a,b)=>a.price-b.price||a.createdAt-b.createdAt),
    ownListings:p?w.market.filter(l=>l.sellerId===p.id).map(publicListing):[],
    logs:clone(w.logs.slice(-40)),recipes:clone(RECIPES.filter(v=>recipeUnlocked(w,p,v.id))),catalog:clone(CATALOG.filter(v=>productUnlocked(w,p,v.id))),enchantments:clone(ENCHANTMENTS),weapons:clone(WEAPONS),achievements:ACHIEVEMENTS.map(a=>({...clone(a),awarded:publicAchievements(w,p).find(b=>a.id===b.id)||null})),warning:p?warnings(w,p,r):{},ruleSummary:clone(RULE_SUMMARY),tradeMinimum:MIN_TRADE_BALANCE
  };
}
