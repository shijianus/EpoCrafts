import {
  VERSION,RULES_VERSION,WORLD_SCHEMA_VERSION,ORDINARY_MATERIALS,SIZE,DAY,HOUR,ONLINE_WINDOW,START_BALANCE,START_WOOD_PICKS,
  POST_DRAGON_REWARD,PORTAL_CAPACITY,ITEM_NAMES,PICKS,RECIPES,CATALOG,MIN_TRADE_BALANCE,
  ENCHANTMENTS,WEAPONS,ACHIEVEMENTS,BIOMES,STRUCTURES,RULE_SUMMARY,
  BIOME_RISKS,STRUCTURE_RISKS,EXPLOSION_FUSE_MS,EXPLOSION_DISPLAY_MS,AMETHYST_REGROW_MS,END_EYES_REQUIRED
} from './config.mjs';
import {createStructureScene,structureRailRoute} from './structures.mjs';
import {DEFAULT_HOTBAR,PLACEABLE_ITEMS,CARGO_ITEMS,CART_CAPACITY,CART_STEP_MS} from './items.mjs';
import {layerRewardScale,finalizeRewardPoints,ECONOMY_POLICY,miningRewardAmount,explosionLossAmount,EXPLOSION_POLICY} from './economy.mjs';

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
function put(p,id,quantity=1) {
  if(!Object.hasOwn(ITEM_NAMES,id)||!Number.isSafeInteger(quantity)||quantity<1)error('无效的物品或数量。');
  const total=inv(p,id)+quantity;if(!Number.isSafeInteger(total))error('物品总量超出安全范围。');
  p.inventory[id] = total;
}
function take(p,id,quantity=1) {
  if(!Number.isSafeInteger(quantity)||quantity<1)error('数量必须为正整数。');
  if(inv(p,id)<quantity)error(`材料不足：需要 ${quantity} ${nameOf(id)}，背包只有 ${inv(p,id)}。`);
  p.inventory[id]-=quantity;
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
function addItem(w,p,id,n=1) {
  if(isPick(id))for(let i=0;i<n;i++)addTool(w,p,id);
  else if(id==='shield'){if(!Number.isSafeInteger(n)||n<1||!Number.isSafeInteger((p.shield||0)+n))error('盾牌数量无效。');p.shield=(p.shield||0)+n;}
  else put(p,id,n);
}
function firstPearlAt(w) {
  const roll=random(w);
  return roll<.1?range(w,1,5):roll<.4?range(w,6,10):roll<.8?range(w,11,20):range(w,21,23);
}
function makeEndGate(w){return {eyes:0,required:END_EYES_REQUIRED,netherExcavations:0,schedule:Array.from({length:END_EYES_REQUIRED},(_,i)=>range(w,i*5+1,i*5+5)),contributors:{},opened:false,portalRegionId:null};}
function ensureStronghold(w,now){
  let found=array(w.regions).find(r=>r.dimension==='overworld'&&r.structure?.id==='stronghold');if(found)return found;
  let origin=array(w.regions).filter(r=>r.dimension==='overworld').sort((a,b)=>b.depth-a.depth||Math.abs(a.gx)-Math.abs(b.gx))[0];
  while(origin.depth<2){const gy=origin.gy+1;origin=array(w.regions).find(r=>r.dimension==='overworld'&&r.gx===origin.gx&&r.gy===gy)||newRegion(w,{gx:origin.gx,gy,depth:gy,forceStratum:gy<2?'middle':'deep',forceStructure:false},now);}
  const occupied=new Set(array(w.regions).filter(r=>r.dimension==='overworld').map(r=>`${r.gx}:${r.gy}`));
  const candidates=[[origin.gx-1,origin.gy],[origin.gx+1,origin.gy],[origin.gx,origin.gy+1]].sort((a,b)=>(Math.max(0,a[1]-5)*10+Math.abs(a[0]))-(Math.max(0,b[1]-5)*10+Math.abs(b[0])));
  let [gx,gy]=candidates.find(([x,y])=>!occupied.has(`${x}:${y}`))||[origin.gx,origin.gy+1];while(occupied.has(`${gx}:${gy}`))gy++;
  found=newRegion(w,{gx,gy,depth:gy,forceStratum:'deep',forceStructure:STRUCTURES.find(s=>s.id==='stronghold')},now);
  log(w,'末影之眼照见了深层要塞：图书馆与末地门房已出现在公共地图。','explore',now);return found;
}
function collectEndEye(w,p,r,now){
  if(r.dimension!=='nether'||w.endGate?.opened||w.dragon.defeatedAt)return false;
  const gate=w.endGate||(w.endGate=makeEndGate(w));if(gate.eyes>=END_EYES_REQUIRED)return false;
  gate.netherExcavations++;
  if(!gate.schedule.includes(gate.netherExcavations))return false;
  gate.eyes++;p.eyeContribution=(p.eyeContribution||0)+1;
  const contribution=gate.contributors[p.id]||(gate.contributors[p.id]={playerId:p.id,name:p.name,eyes:0,firstAt:now});contribution.eyes++;
  const stronghold=ensureStronghold(w,now);gate.portalRegionId=stronghold.id;
  notice(p,'末影之眼已嵌入共用门框。','explore',now);
  if(gate.eyes===END_EYES_REQUIRED)log(w,'十二颗末影之眼已经齐备，要塞的末地之门等待开启。','explore',now);
  return true;
}
function rawReward(w,kind) {
  const ranges={stick:[3,6,13,47],coal:[2,5,19,53],copper:[2,4,43,129],iron:[2,4,73,213],redstone:[2,5,31,117],lapis:[1,3,7,39],gold:[1,2,317,783],diamond:[1,2,823,1691],emerald:[0,0,2837,7483],amethyst:[1,3,51,163],obsidian:[1,3,67,137],empty:[0,0,7,33],copper_block:[1,3,93,237],tuff:[2,4,47,137],calcite:[2,5,53,149],smooth_basalt:[1,3,61,167],amethyst_block:[1,3,137,317],amethyst_cluster:[1,2,167,337],cobblestone:[2,5,31,97],mossy_cobblestone:[1,3,47,137],stone_bricks:[2,4,67,173],quartz:[2,4,97,237],ancient_debris:[1,1,437,997]};
  if(ranges[kind]){const [a,b,c,d]=ranges[kind];return {kind,quantity:range(w,a,b),amount:range(w,c,d)};}
  if(kind==='chest')return {kind,quantity:1,amount:range(w,4517,11063),loot:{stick:range(w,10,18),coal:range(w,5,11),iron:range(w,3,7),gold:range(w,1,4),diamond:range(w,1,2),obsidian:range(w,2,5)}};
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
  if(region.generationVersion>=6){
    // Aggregate encounter bands rise with geological depth. Architectural areas
    // are harder than peers without leaping above the next ordinary stratum.
    const band=region.dimension==='nether'?.62:region.dimension==='end'?.68:stratumOf(region)==='shallow'?.32:stratumOf(region)==='middle'?.43:.54;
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
  const weights=[['stick',14],['coal',11],['copper',9],['iron',12],['redstone',7],['lapis',6],['gold',6],['diamond',deep?5:3],['emerald',3],['obsidian',1.5]];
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
  let n=random(w)*weights.reduce((s,v)=>s+v[1],0);
  for(const [kind,weight]of weights){n-=weight;if(n<0)return rawReward(w,kind);}
  return rawReward(w,'coal');
}
function extraLoot(w,region){return random(w)<(region?.structure?.id==='trail_ruins'?.52:region?.structure?.id==='stronghold'?.18:.10)?[{kind:choose(w,['shield','shield','map','scope','bucket','trap1','trap2','trap3']),quantity:1}]:[];}
function ordinaryOutcome(outcome){return outcome&&!['tnt','lava','web','water','creeper'].includes(outcome.kind);}
function makeOutcome(w,region) {
  const risk=regionRisk(region);let roll=random(w);
  for(const kind of ['tnt','lava','web','water']){roll-=risk[kind];if(roll<0)return rawReward(w,kind);}
  return normalReward(w,region);
}
function newRegion(w,{dimension='overworld',gx=0,gy=0,depth=gy,forceBiome=null,forceStructure=null,forceMaterial=null,forceStratum=null},now) {
  const stratum=forceStratum||(dimension!=='overworld'?dimension:depth===0?'shallow':depth===1?'middle':depth===2?(random(w)<.78?'middle':'deep'):depth===3?(random(w)<.46?'middle':'deep'):'deep');
  const pool=BIOMES[dimension==='nether'?'nether':dimension==='end'?'end':stratum];
  const biome=clone(forceBiome||choose(w,pool));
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
  const r={id,name:`${dimension==='overworld'?(actualStratum==='shallow'?'浅层':actualStratum==='middle'?'中层':'深层'):dimension==='nether'?'下界':'末地'} · ${structure?.name||biome.name}`,dimension,gx,gy,depth,stratum:actualStratum,size:SIZE,biome,material,structure,generationVersion:7,layoutSeed:hashSeed(`${w.id}:${id}:layout`),locked:false,noise:0,tiles:[],monsters:[],portals:[],pearlCount:0,pearlAttempts:0,firstPearlAt:firstPearlAt(w),dug:0,total:0,createdAt:now,nextSpawnAt:now+30_000};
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
  for(const {x,y,scene}of createStructureScene(structure?.id||(dimension==='end'?'end_altar':''),SIZE,now,r.layoutSeed)){
    const t=r.tiles[y*SIZE+x];if(!t.bedrock)r.total--;t.bedrock=false;t.dug=true;t.scene=scene;t.outcome=null;t.secondaryTnt=null;t.bonusItems=[];delete t.outcrop;
  }
  if(structure?.id==='stronghold'){
    const t=r.tiles.find(t=>t.scene?.kind==='end_portal');
    const portal={id:uniqueId(w,'end-frame'),type:'end',x:t.x,y:t.y,width:1,height:1,active:false,collapsed:false,uses:0,capacity:null,targetRegionId:null,ownerId:null,visitors:[],createdAt:now,requiresEyes:true};
    r.portals.push(portal);t.portal=portal.id;
  }
  initializeCarts(w,r,now);
  w.regions[id]=r;
  return r;
}
export {newRegion as generateRegion};

function knownSlotItem(item){return typeof item==='string'&&(Object.hasOwn(ITEM_NAMES,item)||WEAPONS.some(v=>v.id===item));}
function configureHotbar(p,a){
  if(!Array.isArray(a.slots)||a.slots.length!==9||a.slots.some(item=>item!==null&&!knownSlotItem(item)))error('快捷栏需要 9 个物品槽；空槽请留空。');
  p.hotbar=[...a.slots];p.hotbarConfigured=true;return '快捷栏已保存。';
}
function configureInventory(p,a){
  if(!Array.isArray(a.items)||a.items.length>128||a.items.some(item=>!knownSlotItem(item))||new Set(a.items).size!==a.items.length)error('背包排序需使用不重复的有效物品。');
  p.inventoryOrder=[...a.items];return '背包顺序已保存。';
}
function initializeCarts(w,r,now){
  if(Array.isArray(r.carts))return false;
  r.carts=[];
  const route=structureRailRoute(r.tiles);
  if(route.length<2||route.some((t,i)=>i&&Math.abs(t.x-route[i-1].x)+Math.abs(t.y-route[i-1].y)!==1))return true;
  const original=r.tiles.find(t=>t.scene?.cartStart||t.scene?.cartSpawn||t.scene?.kind==='minecart');
  // Keep saved architecture byte-for-byte intact; station and vehicle state is
  // stored independently and projected over the historical rail scene.
  const found=original?route.findIndex(t=>t.x===original.x&&t.y===original.y):0;
  const routeIndex=Math.max(0,found),point=route[routeIndex];
  const loop=!!original?.scene?.trackLoop&&Math.abs(route[0].x-route.at(-1).x)+Math.abs(route[0].y-route.at(-1).y)===1;
  r.carts.push({id:uniqueId(w,'cart'),route:clone(route),routeIndex,x:point.x,y:point.y,direction:!loop&&routeIndex===route.length-1?-1:1,moving:false,cargo:{},capacity:CART_CAPACITY,loop,continuous:false,legacyAnywhere:false,stationIndices:cartStations(route,r,loop),stepMs:CART_STEP_MS,stepStartedAt:now,updatedAt:now});
  return true;
}
function cartStations(route,r,loop){
  const marked=route.flatMap((p,i)=>r.tiles[p.y*r.size+p.x]?.scene?.station?[i]:[]);
  return marked.length>=2?marked:[0,loop?Math.floor(route.length/2):route.length-1];
}
function importLegacyCarts(w,r,now){
  const existing=Array.isArray(r.carts)?r.carts:null;
  if(Array.isArray(r.minecarts)){
    r.carts=existing||[];
    for(const old of r.minecarts){
      const route=clone(old.path||old.route||[]),routeIndex=Number.isInteger(old.index)?old.index:old.routeIndex||0;
      const stepMs=Number.isFinite(old.stepMs)&&old.stepMs>0?old.stepMs:1000;
      const cargo={};
      if(Object.keys(old.cargo||{}).length){
        // A populated remote cart always recorded its owner. Retain malformed
        // orphaned cargo under an inaccessible owner rather than dropping it.
        const owner=typeof old.cargoOwnerId==='string'?old.cargoOwnerId:`legacy-unclaimed:${old.id}`;
        cargo[owner]=clone(old.cargo);
      }
      const converted={id:old.id,route,routeIndex,x:old.x,y:old.y,fromX:old.fromX??old.x,fromY:old.fromY??old.y,direction:old.direction===-1?-1:1,moving:!!old.moving,cargo,capacity:old.capacity||CART_CAPACITY,loop:!!old.loop,continuous:true,legacyAnywhere:true,exclusiveCargo:true,stationIndices:cartStations(route,r,!!old.loop),stepMs,stepStartedAt:Number.isFinite(old.nextMoveAt)?old.nextMoveAt-stepMs:old.moveStartedAt||now,updatedAt:old.moveStartedAt||now,blocked:!!old.blocked};
      const duplicate=r.carts.find(c=>c.id===old.id);
      if(!duplicate)r.carts.push(converted);
      else if(!cartLoad(duplicate)&&cartLoad(converted))duplicate.cargo=converted.cargo;
    }
    // Public aliases are computed from this one source of truth, never a second
    // persisted asset ledger that could be spent independently after a reload.
    delete r.minecarts;
  }
  initializeCarts(w,r,now);
  for(const cart of r.carts){
    cart.loop=!!cart.loop;cart.continuous=!!cart.continuous;cart.legacyAnywhere=!!cart.legacyAnywhere;
    cart.stationIndices=cart.stationIndices||cartStations(cart.route,r,cart.loop);
    cart.stepMs=cart.stepMs||CART_STEP_MS;
  }
}
function initializeInteractions(w,now){
  if(w.interactionVersion===2)return false;
  // The concurrent schema-seven release already charged a TNT floor but had
  // no fuse-policy field. Its creepers remained percentage-only. Our earlier
  // schema-seven worlds carry interactionVersion=1 and retain legacy fuses.
  const remoteSeven=w.schemaVersion===7&&w.interactionVersion!==1;
  if(remoteSeven)for(const event of w.explosions||[])if(event.type==='tnt'&&event.status==='fusing'&&event.damagePolicyVersion===undefined)event.damagePolicyVersion=EXPLOSION_POLICY.version;
  for(const p of array(w.players)){
    if(!p.inventory||typeof p.inventory!=='object'||Array.isArray(p.inventory))p.inventory={};
    const validHotbar=Array.isArray(p.hotbar)&&p.hotbar.length===9;
    p.hotbarConfigured=p.hotbarConfigured??(w.interactionVersion===1&&validHotbar&&p.hotbar.some((item,i)=>item!==DEFAULT_HOTBAR[i]));
    if(!Array.isArray(p.hotbar)||p.hotbar.length!==9)p.hotbar=[...DEFAULT_HOTBAR];
    else p.hotbar=p.hotbar.map(item=>item===null||knownSlotItem(item)?item:null);
    p.inventoryOrder=Array.isArray(p.inventoryOrder)?[...new Set(p.inventoryOrder.filter(knownSlotItem))]:[];
  }
  for(const r of array(w.regions))importLegacyCarts(w,r,now);
  w.interactionVersion=2;return true;
}
function cartLoad(cart){return Object.values(cart.cargo||{}).reduce((n,items)=>n+Object.values(items).reduce((sum,q)=>sum+q,0),0);}
function cartAtStation(cart){return (cart.stationIndices||[0,cart.route.length-1]).includes(cart.routeIndex);}
function cartCanManage(cart,p){return !!p&&(!cartLoad(cart)||!!cart.cargo[p.id]&&Object.keys(cart.cargo[p.id]).length>0);}
function nextCartIndex(cart){
  const index=cart.routeIndex+cart.direction,count=cart.route.length;
  if(cart.loop)return (index+count)%count;
  if(cart.continuous&&(index<0||index>=count))return cart.routeIndex-cart.direction;
  return index;
}
function blockedCartCell(r,point){const t=point&&r.tiles[point.y*r.size+point.x];return !t||!!(t.deployment||t.portal||t.lava);}
function updateContinuousCart(r,cart,steps){
  const count=cart.route.length;if(count<2){cart.moving=false;return;}
  const cycle=cart.loop?count:2*(count-1),phase=cart.loop?cart.routeIndex:cart.direction>0?cart.routeIndex:cycle-cart.routeIndex;
  const increment=cart.loop?cart.direction:1;
  const at=value=>{const n=((value%cycle)+cycle)%cycle;return cart.loop?n:n<count?n:cycle-n;};
  let advance=steps;
  for(let i=1;i<=Math.min(steps,cycle);i++)if(blockedCartCell(r,cart.route[at(phase+increment*i)])){advance=i-1;cart.moving=false;cart.blocked=true;break;}
  if(advance){
    const previous=cart.route[at(phase+increment*(advance-1))],index=at(phase+increment*advance),point=cart.route[index];
    cart.fromX=previous.x;cart.fromY=previous.y;cart.routeIndex=index;cart.x=point.x;cart.y=point.y;
    if(!cart.loop)cart.direction=((phase+advance)%cycle)<count-1?1:-1;
    cart.stepStartedAt+=advance*cart.stepMs;cart.updatedAt=cart.stepStartedAt;
  }
}
function updateCarts(r,now){
  for(const cart of r.carts||[]){
    if(!cart.moving||now<=cart.stepStartedAt)continue;
    const steps=Math.floor((now-cart.stepStartedAt)/cart.stepMs);
    if(cart.continuous){updateContinuousCart(r,cart,steps);continue;}
    for(let i=0;i<Math.min(steps,cart.route.length);i++){
      const index=nextCartIndex(cart),point=cart.route[index];
      if(!point){cart.moving=false;break;}
      if(blockedCartCell(r,point)){cart.moving=false;cart.blocked=true;break;}
      cart.fromX=cart.x;cart.fromY=cart.y;cart.routeIndex=index;cart.x=point.x;cart.y=point.y;cart.stepStartedAt+=cart.stepMs;cart.updatedAt=cart.stepStartedAt;cart.blocked=false;
      if(cartAtStation(cart)){cart.moving=false;cart.arrivedAt=cart.stepStartedAt;break;}
    }
  }
}
function findCart(w,p,id){
  const r=getRegion(w,p),cart=(r.carts||[]).find(c=>c.id===id);
  if(!cart)error('当前矿区没有这辆矿车。');
  return {r,cart};
}
function transferCart(w,p,a,now,unload=false){
  const {cart}=findCart(w,p,a.cartId);
  if(cart.exclusiveCargo&&!cartCanManage(cart,p))error('矿车载有另一位矿工的物资，请由货主操作。');
  if(cart.moving||!cart.legacyAnywhere&&!cartAtStation(cart))error(cart.legacyAnywhere?'请先停稳矿车再装卸物资。':'请等矿车停靠装卸站后再搬运物资。');
  if(!CARGO_ITEMS.includes(a.item))error('矿车可以运送基础建材、矿物与冶炼材料。');
  const quantity=a.quantity??1;if(!Number.isSafeInteger(quantity)||quantity<1||quantity>CART_CAPACITY)error(`装卸数量需为 1–${CART_CAPACITY} 的整数。`);
  const own=cart.cargo[p.id]||{},available=own[a.item]||0;
  if(unload){
    if(available<quantity)error('车上没有这么多属于你的物资。');
    if(!Number.isSafeInteger(inv(p,a.item)+quantity))error('背包物品数量超出范围。');
    own[a.item]-=quantity;if(!own[a.item])delete own[a.item];if(!Object.keys(own).length)delete cart.cargo[p.id];
    put(p,a.item,quantity);
  }else{
    if(cartLoad(cart)+quantity>cart.capacity)error(`矿车最多容纳 ${cart.capacity} 件物资，请减少装载数量。`);
    if(inv(p,a.item)<quantity)error('背包中的物资不足。');
    take(p,a.item,quantity);own[a.item]=available+quantity;cart.cargo[p.id]=own;
  }
  cart.updatedAt=now;
  return `${unload?'已卸回背包':'已装入矿车'}：${nameOf(a.item)} ×${quantity}。`;
}
function moveCart(w,p,a,now){
  const {r,cart}=findCart(w,p,a.cartId),mode=a.mode||'start';
  if(!cartCanManage(cart,p))error('矿车载有其他矿工的物资，只有货主可以发车或制动。');
  if(!['start','stop'].includes(mode))error('请选择发车或停车。');
  if(a.direction!==undefined&&a.direction!==1&&a.direction!==-1)error('矿车方向必须是 1 或 -1。');
  if(mode==='stop'){cart.moving=false;cart.updatedAt=now;return cartAtStation(cart)?'矿车已在站台停稳。':'矿车已制动；继续发车即可驶向站台。';}
  if(cart.moving)return '矿车正在运行。';
  const direction=a.direction??cart.direction;
  const desired={...cart,direction:!cart.loop&&cart.routeIndex===0?1:!cart.loop&&cart.routeIndex===cart.route.length-1?-1:direction};
  const point=cart.route[nextCartIndex(desired)];if(!point)error('矿车前方没有连通轨道。');
  if(blockedCartCell(r,point))error('轨道被放置物或岩浆挡住，请先清理。');
  cart.direction=desired.direction;
  cart.moving=true;cart.blocked=false;cart.stepStartedAt=now;cart.updatedAt=now;cart.departedAt=now;
  return cartLoad(cart)?'运输矿车已发车，物资随车前往另一侧站台。':'空矿车已发车，沿轨道驶往另一侧站台。';
}
/** Idempotent live upgrade. Tile repairs use an independent RNG; already awarded
 * results, balances, inventory other than retired pearls, and player positions stay.
 * Old escrow/inventory pearls are expanded once, after the schema marker is set. */
export function migrateWorld(w,now=w.startedAt){
  const interactionsChanged=initializeInteractions(w,now);
  if((w.schemaVersion||0)>=WORLD_SCHEMA_VERSION)return interactionsChanged;
  const previous=w.schemaVersion||0;
  // Geological repairs were completed by schema six. Interaction upgrades may
  // not rewrite paid receipts, placed blocks, explored layouts or live RNG.
  if(previous>=6){w.schemaVersion=WORLD_SCHEMA_VERSION;return true;}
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
function requireActive(w,p,now){if(w.status!=='active')error('本局已结算，请等待新一局。');if(!active(p))error('你已经结算，本局不能重新入场；可观看或加入另一房间。');if(p.settlementPending)error('正在等待已触发的爆炸清算，随后自动结算。');if(p.webUntil>now)error(`被束缚中，还需 ${Math.ceil((p.webUntil-now)/1000)} 秒。`);}
function rewardMultiplier(w,p,r){
  const dimension=r.dimension==='nether'?2:1;
  const depth=r.dimension==='overworld'?1+r.depth*.16+Math.max(0,r.depth-2)*.06:1;
  const structure=r.structure?.bonus||1;
  const level=1+(p.level||0)/100;
  const fortune=p.enchants.fortune?1.15:1;
  const base=r.generationVersion>=6?layerRewardScale(r):dimension*depth;
  return base*structure*level*fortune*(1-(w.rewardPenalty||0));
}
function credit(w,p,amount,r,{fixed=false,cause='开采',kind='ordinary',now=w.startedAt}={}) {
  if(p.pendingBankruptcy)return 0;
  if(w.dragon.defeatedAt&&!fixed)return 0;
  const n=fixed?Math.max(0,Math.round(amount)):miningRewardAmount(amount,r,{kind,structureBonus:r.structure?.bonus||1,level:p.level||0,fortune:!!p.enchants.fortune,penalty:w.rewardPenalty||0});
  p.balance+=n;p.totalEarned+=n;balanceEvent(p,n,cause,now);return n;
}
function shieldBlock(p,kind,now) {
  if(p.shield>0){p.shield--;notice(p,'盾牌挡住了冲击。','safe',now);return true;}
  return false;
}
function lose(p,amount,cause='风险',now=Date.now()){const n=Math.min(p.balance,Math.max(0,Math.round(amount)));p.balance-=n;p.totalLost+=n;balanceEvent(p,-n,cause,now);if(p.balance<=0)p.pendingBankruptcy=true;return n;}
function explosion(w,p,r,percent,kind,now,baseBalance=p.balance,policyVersion=EXPLOSION_POLICY.version) {
  if(shieldBlock(p,kind,now))return 0;
  const netherMonster=(r.dimension==='nether'&&kind!=='tnt')?1.5:1;
  const protection=p.enchants.blast_guard?.7:1;
  const amount=policyVersion>=EXPLOSION_POLICY.version?explosionLossAmount(baseBalance,percent,kind,{nether:r.dimension==='nether',protected:!!p.enchants.blast_guard}):Math.max(1,Math.round(baseBalance*percent/100*netherMonster*protection));
  return lose(p,amount,nameOf(kind),now);
}
function pendingExplosions(w,p){return (w.explosions||[]).filter(e=>e.status==='fusing'&&e.targetIds.includes(p.id));}
function startExplosion(w,p,r,outcome,now){
  const event={id:uniqueId(w,'blast'),type:outcome.kind,regionId:r.id,x:p.x,y:p.y,startedAt:now,explodeAt:now+EXPLOSION_FUSE_MS,status:'fusing',resolvedAt:null,hp:outcome.kind==='creeper'?34:null,maxHp:outcome.kind==='creeper'?34:null,triggeredByName:p.name,targetIds:[p.id],baseBalances:{[p.id]:p.balance},losses:{},percent:outcome.percent||(outcome.kind==='tnt'?18:14),damagePolicyVersion:EXPLOSION_POLICY.version};
  w.explosions.push(event);
  notice(p,event.type==='creeper'?'嘶——！':'引信燃起！','danger',now);
  log(w,`${p.name} 触发了${nameOf(event.type)}，3 秒引信开始。`,'danger',now);
  return event;
}
function resolveExplosion(w,e,now,{force=false}={}){
  if(e.status!=='fusing'||(!force&&now<e.explodeAt))return false;
  // State is marked before payout; the saved state + API receipt is the once-only
  // authority, and repeated tick at the same or a later time cannot reapply loss.
  e.status='exploded';e.resolvedAt=now;e.hp=0;
  const r=w.regions[e.regionId];
  for(const id of e.targetIds){
    const p=w.players[id];if(!active(p))continue;
    const amount=explosion(w,p,r,e.percent,e.type,now,e.baseBalances[id],e.damagePolicyVersion||0);e.losses[id]=amount;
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
  const lost=lose(p,Math.round(amount*scale*guard),'岩浆',now);
  p.burn=p.enchants.fire_resistance?null:{steps:outcome.burnSteps||3,damage:Math.round((outcome.burnDamage||127)*scale),stacks};
  return {loss:lost,blocked:false};
}
function clearBurn(p,now){if(p.burn)notice(p,'水流扑灭了持续灼烧。','safe',now);p.burn=null;}
function monsterDef(type){return ({warden:{name:'监守者',hp:280,damage:947,xp:300,interval:8_000},zombie:{name:'僵尸',hp:58,damage:213,xp:45,interval:8_000},skeleton:{name:'骷髅',hp:64,damage:271,xp:55,interval:9_000},spider:{name:'蜘蛛',hp:43,damage:179,xp:35,interval:7_000},ghast:{name:'恶魂',hp:93,damage:341,xp:80,interval:9_000},blaze:{name:'烈焰人',hp:88,damage:313,xp:75,interval:8_000},enderman:{name:'末影人',hp:112,damage:397,xp:95,interval:7_000},breeze:{name:'旋风人',hp:104,damage:337,xp:85,interval:7_000},bogged:{name:'沼骸',hp:82,damage:299,xp:70,interval:8_000}})[type];}
function spawnMonster(w,r,type,x,y,now) {
  const def=monsterDef(type);const m={id:uniqueId(w,'mob'),type,name:def.name,hp:def.hp,maxHp:def.hp,x,y,lastAttackAt:now,nextAttackAt:now+def.interval};
  r.monsters.push(m);return m;
}
function award(w,p,id,now) {
  if(p.pendingBankruptcy||!active(p))return false;
  if(w.firsts[id])return false;
  const def=ACHIEVEMENTS.find(a=>a.id===id);if(!def)return false;
  w.firsts[id]=p.id;
  const amount=def.reward;p.balance+=amount;p.totalEarned+=amount;balanceEvent(p,amount,def.name,now);
  const record={...def,playerId:p.id,playerName:p.name,at:now};w.achievements.push(record);p.achievements.push(id);
  log(w,`${p.name} 达成「${def.name}」。`,'achievement',now);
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
  if(tile?.outcrop)return r.dimension==='nether'&&d.tier>=tile.outcrop.minTier;
  if(r.dimension==='nether')return d.nether||(!tile&&r.tiles.some(t=>!t.dug&&t.outcrop&&d.tier>=t.outcrop.minTier));
  return (r.dimension!=='overworld'||stratumOf(r)!=='deep'||d.tier>=2)&&(r.dimension!=='end'||d.tier>=2);
}
function consumePick(w,p,r,t,now) {
  const cost=pickCost(t,r);t.durability-=cost;
  if(t.durability<=0){
    let refund=PICKS[t.type].refund;
    if(t.type==='diamond_pickaxe'&&r.dimension==='nether')refund=1;
    if(t.type==='netherite_pickaxe'){put(p,'diamond',1);refund=r.dimension==='overworld'?2:1;}
    if(r.dimension==='end'&&t.type!=='netherite_pickaxe')refund=0;
    else refund+=(t.enchants.salvage||0);
    if(refund)put(p,'stick',refund);
    p.tools=p.tools.filter(x=>x.id!==t.id);
    p.equippedToolId=(p.tools.find(x=>toolUsable(x,r))||p.tools[0])?.id||null;
    notice(p,`${nameOf(t.type)} 已崩坏${refund?`，回收 ${refund} 根木棍`:''}。`,'warning',now);
  }
}
function returnEscrow(w,p,listing){if(listing.tools)for(const t of listing.tools)addTool(w,p,t.type,t);else addItem(w,p,listing.item,listing.quantity);}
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
  const record={id:uniqueId(w,'settlement'),playerId:p.id,name:p.name,amount:Math.max(0,p.balance),balance:Math.max(0,p.balance),at:now,reason,mined:p.mined,level:p.level,totalEarned:p.totalEarned,totalLost:p.totalLost,rewardPoints:null,payoutStatus:'pending_round'};
  w.settlements.push(record);p.settlement=record;p.status='settled';p.settledAt=now;p.settlementPending=null;
  w.market=w.market.filter(l=>l.sellerId!==p.id);
  for(const r of array(w.regions))for(const cart of r.carts||[])delete cart.cargo[p.id];
  p.inventory={};p.tools=[];p.equippedToolId=null;p.shield=0;p.burn=null;p.mapTarget=null;p.scans={};p.weapon=null;p.enchants={};p.webUntil=0;p.bucketContent=null;p.level=0;p.xp=0;p.levelUnlocked=false;p.netherUnlocked=false;p.endUnlocked=false;p.weaponUnlocked=false;p.enchantUnlocked=false;p.eyeContribution=0;p.portalUnlocked=false;p.returnAnchor=null;p.endReturnAnchor=null;p.pearlThrows=0;p.pearlDiscoveries=0;
  log(w,`${p.name} 已结算 ${money(record.amount)} 绿宝石（${reason}）。`,'settlement',now);
  return record;
}
function autoSettle(w,p,now){if(p.settlementPending)return;if(active(p)&&(p.balance<=0||p.pendingBankruptcy))settlePlayer(w,p,'绿宝石归零／破产',now);else if(active(p)&&p.tools.length===0)settlePlayer(w,p,'所有镐子耗尽',now);}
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
  if(now>=w.endsAt){endWorld(w,'24 小时限时到达',now);return;}
  if(w.dragon.defeatedAt){
    if((w.postDragonDug||0)>=w.postDragonTarget){endWorld(w,'屠龙后 5% 固定地图收尾目标完成',now);return;}
    if((w.newPlayersAfterDragon||0)>(w.oldPlayersAtDragon||0)){endWorld(w,'屠龙后新玩家人数超过老玩家人数',now);}
  }
}
export function createWorld({now=Date.now(),seed=1,id=`round-${now}`}={}) {
  const w={schemaVersion:WORLD_SCHEMA_VERSION,id,startedAt:now,endsAt:now+DAY,status:'active',endedAt:null,endReason:null,revision:0,rng:hashSeed(seed),sequence:0,players:{},regions:{},logs:[],market:[],achievements:[],firsts:{},settlements:[],explosions:[],expansionCount:0,deepThrows:0,deepDiscoveries:0,endThrowAt:0,endRegionId:null,netherUnlocked:false,endUnlocked:false,rewardPenalty:0,postDragonTarget:null,postDragonDug:0,oldPlayersAtDragon:0,newPlayersAfterDragon:0,dragon:{unlockedAt:null,defeatedAt:null,hp:500,maxHp:500,multiplier:.5,stage:0,appliedDebuffs:{},globalTwelveHour:false,lastHitAt:null}};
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
  const p={id,name:cleaned,balance:START_BALANCE,totalEarned:0,totalLost:0,regionId:w.startRegionId,x:4,y:4,inventory:{stick:6,coal:3,torch:4},hotbar:[...DEFAULT_HOTBAR],inventoryOrder:[],tools:[],equippedToolId:null,shield:0,balanceEvents:[],balanceSequence:0,noticeSequence:0,webUntil:0,burn:null,enchants:{},level:0,levelUnlocked:false,xp:0,weapon:null,netherUnlocked:false,endUnlocked:false,weaponUnlocked:false,enchantUnlocked:false,eyeContribution:0,portalUnlocked:false,status:'active',mined:0,joinedAt:now,lastSeen:now,lastActionAt:0,lastMineAt:0,lastAttackAt:0,pearlThrows:0,pearlDiscoveries:0,pearlProgress:null,mapTarget:null,scans:{},notices:[],achievements:[],settlement:null,settlementPending:null,bucketContent:null,returnAnchor:null,endReturnAnchor:null};
  for(let i=0;i<START_WOOD_PICKS;i++)addTool(w,p,'wood_pickaxe');
  w.players[id]=p;
  if(w.dragon.defeatedAt)w.newPlayersAfterDragon++;
  log(w,`${cleaned} 带着 ${START_WOOD_PICKS} 把木镐、4 支火把和 ${money(START_BALANCE)} 绿宝石加入矿区。`,'join',now);
  checkEnd(w,now);return p;
}
function initLavaFields(w,r) {
  if(r.lavaFields)return;
  r.lavaFields=[];
  for(const t of r.tiles){
    if(t.bedrock||t.outcome?.kind!=='lava')continue;
    const neighbors=[[0,-1],[1,0],[0,1],[-1,0]].map(([dx,dy])=>({x:t.x+dx,y:t.y+dy})).filter(c=>c.x>=0&&c.y>=0&&c.x<r.size&&c.y<r.size&&!r.tiles[c.y*r.size+c.x].bedrock&&!r.tiles[c.y*r.size+c.x].scene&&!r.tiles[c.y*r.size+c.x].outcrop&&!r.tiles[c.y*r.size+c.x].deployment&&!r.tiles[c.y*r.size+c.x].torch&&!r.tiles[c.y*r.size+c.x].portal);
    // A source covers itself and at most two/four cardinal neighbors, never a radius of three/five.
    const count=r.dimension==='nether'?4:2;
    const selected=[];
    while(neighbors.length&&selected.length<count)selected.push(neighbors.splice(range(w,0,neighbors.length-1),1)[0]);
    r.lavaFields.push({id:uniqueId(w,'lava'),x:t.x,y:t.y,cells:[t.y*r.size+t.x,...selected.map(c=>c.y*r.size+c.x)],revealed:false,base:clone(t.outcome)});
  }
}
function revealLavaField(r,f){f.revealed=true;for(const i of f.cells){const t=r.tiles[i];if(!t.bedrock&&!t.scene&&!t.outcrop&&!t.deployment&&!t.torch&&!t.portal)t.lava={sourceId:f.id,warning:!t.dug};}}
function removeLavaCell(r,t){const i=t.y*r.size+t.x;for(const f of r.lavaFields||[])f.cells=f.cells.filter(c=>c!==i);t.lava=null;if(t.outcome?.kind==='lava')t.outcome=rawEmpty();}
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
  const count=array(w.regions).filter(v=>v.dimension===r.dimension).length;
  return clamp(1/(1+Math.max(0,count-6)*.065+Math.max(0,r.gy-4)*.35+Math.max(0,Math.abs(r.gx)-8)*.18),.08,1)*(w.endUnlocked?.5:1);
}
function awardPearl(w,p,r,now){
  if(w.dragon.defeatedAt||r.dimension==='end'||r.pearlCount>=5)return null;
  const eligible=pearlEligibility(w,r);if(eligible<1&&random(w)>=eligible)return null;
  r.pearlAttempts++;
  const appears=r.pearlCount===0?r.pearlAttempts>=r.firstPearlAt:random(w)<.024;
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
    result.amount=credit(w,p,outcome.amount||0,r,{cause:'藏宝箱',kind:'chest',now});result.loot=clone(outcome.loot||{});
  }else if(outcome.kind==='tnt'){
    const event=startExplosion(w,p,r,outcome,now);
    result.kind='empty';result.name='已开采';result.quantity=0;result.eventId=event.id;result.eventType=event.type;
  }else if(outcome.kind==='lava'){
    result.amount=-applyLava(w,p,r,outcome,now).loss;
  }else if(outcome.kind==='web'){
    if(p.enchants.web_guard)notice(p,'蛛网行者附魔抵消了蛛网。','safe',now);
    else if(!shieldBlock(p,'web',now))p.webUntil=now+15_000;
  }else if(outcome.kind==='water')clearBurn(p,now);
  else {
    if(outcome.quantity&&outcome.kind!=='emerald'&&outcome.kind!=='empty'){addItem(w,p,outcome.kind,outcome.quantity);maybeBucket(w,p,outcome.kind,now);}
    result.amount=credit(w,p,outcome.amount||0,r,{cause:nameOf(outcome.kind),kind:outcome.kind,now});
  }
  return result;
}
function triggerTrap(w,p,r,t,now){
  if(!t.trap||t.trap.ownerId===p.id)return null;
  const trap=t.trap;t.trap=null;
  const result={tier:trap.tier,kind:`trap${trap.tier}`,name:nameOf(`trap${trap.tier}`),amount:0,blocked:false,triggeredAt:now,spent:true};
  if(shieldBlock(p,`trap${trap.tier}`,now)){result.blocked=true;return result;}
  if(trap.tier===1)result.amount=-lose(p,237,nameOf(`trap${trap.tier}`),now);
  if(trap.tier===2)result.amount=-lose(p,Math.round(p.balance*.14*(p.enchants.blast_guard?.7:1)),nameOf(`trap${trap.tier}`),now);
  if(trap.tier===3&&!p.enchants.web_guard)p.webUntil=Math.max(p.webUntil,now+20_000);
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
  const pending=pendingExplosions(w,p).reduce((sum,e)=>sum+(e.damagePolicyVersion>=EXPLOSION_POLICY.version?explosionLossAmount(e.baseBalances[p.id]||0,e.percent,e.type,{nether:w.regions[e.regionId]?.dimension==='nether',protected:!!p.enchants.blast_guard}):Math.ceil((e.baseBalances[p.id]||0)*e.percent/100*blastGuard*(e.type!=='tnt'&&w.regions[e.regionId]?.dimension==='nether'?1.5:1))),0);
  const nextBlast=explosionLossAmount(p.balance,23,'tnt',{nether:r.dimension==='nether',protected:!!p.enchants.blast_guard});
  return Math.ceil(lava+burn+Math.max(237,p.balance*.14*blastGuard)+nextBlast+pending);
}
function warnings(w,p,r){
  if(!active(p))return {};
  const t=equipped(p);const lastPick=p.tools.reduce((n,t)=>n+t.durability,0)<=1||(p.tools.length===1&&t&&t.durability<=pickCost(t,r));
  const bankruptRisk=p.balance<=worstLoss(w,p,r);
  const toolBreaking=!!t&&t.durability<=pickCost(t,r);
  return {lastPick,bankruptRisk,toolBreaking,worstLoss:worstLoss(w,p,r),message:lastPick?'这可能是最后一镐。镐子耗尽会自动结算，你可以现在退出保住余额。':bankruptRisk?'一次岩浆、陷阱或连续伤害可能使余额归零。你可以先结算。':toolBreaking?'当前镐子下次开采后会崩坏，请留意备用镐。':''};
}
function mine(w,p,a,now){
  const r=getRegion(w,p),t=getTile(r,a.x,a.y);
  if(r.locked)error('监守者封锁了这片矿区。击杀它后才能继续开采；仍可离开。');
  if(t.bedrock)error('基岩不可破坏，也不能部署工具。');
  if(t.scene)error(t.scene.renewable?'紫水晶母岩不可挖取，请采收成熟晶簇。':'这里是结构基础场景，不能挖取；可在允许的地面部署火把。');
  if(t.dug)error('这个方格已经开奖，请选择其他普通方块。');
  const tool=equipped(p);if(!tool)error('没有可用镐子。');
  if(!toolUsable(tool,r,t))error(t.outcrop?.minTier===5?'远古残骸需要钻石镐或下界合金镐。':r.dimension==='nether'?'普通下界岩需要铁镐或更高等级；木镐可采石英／金矿露头。':stratumOf(r)==='deep'||r.dimension==='end'?'深层和末地需要铜镐或更高等级。':'当前镐子剩余耐久不足以挖掘这里。');
  const warning=warnings(w,p,r);
  if((warning.lastPick||warning.bankruptRisk)&&a.confirm!==true){const e=new Error(`${warning.message} 若仍要挖掘，请确认风险后重试。`);e.code='CONFIRM_REQUIRED';throw e;}
  if(now-p.lastMineAt<300)error('挥镐稍慢一点，每次挖掘至少间隔 0.3 秒。');
  initLavaFields(w,r);
  const index=t.y*r.size+t.x;
  const field=r.lavaFields.find(f=>f.cells.includes(index));
  const wasLavaVisible=!!t.lava;
  let outcome=clone(t.outcome||rawEmpty());
  const ownMap=p.mapTarget?.regionId===r.id&&p.mapTarget.x===t.x&&p.mapTarget.y===t.y;
  const netherOverride=r.dimension==='nether'&&field;
  if(ownMap&&!netherOverride)outcome=rawReward(w,'chest');
  if(netherOverride){outcome=clone(field.base);outcome.kind='lava';revealLavaField(r,field);}
  // Burn advances only on successful new block openings, before the new outcome; water cancels immediately.
  let burnLoss=0;
  if(outcome.kind==='water')clearBurn(p,now);
  else if(p.burn&&!p.enchants.fire_resistance&&outcome.kind!=='lava'){
    burnLoss=lose(p,p.burn.damage,'灼烧',now);p.burn.steps--;
    if(p.burn.steps<=0)p.burn=null;
  }
  p.x=t.x;p.y=t.y;
  const trap=triggerTrap(w,p,r,t,now);
  const result=rewardOutcome(w,p,r,outcome,now);
  if(w.dragon.defeatedAt){
    // Post-dragon base income is guaranteed for every opened square, including hazardous ones.
    result.postDragonAmount=credit(w,p,POST_DRAGON_REWARD,r,{fixed:true,cause:'收尾开采',now});w.postDragonDug++;
  }
  if(!netherOverride&&t.material!=='bedrock')put(p,t.material,1);
  if(r.dimension==='overworld'){
    if(field&&outcome.kind==='lava')revealLavaField(r,field);
    else if(field&&wasLavaVisible){result.lavaLoss=applyLava(w,p,r,field.base,now).loss;}
    // New spills become visible only after the ordinary block pays out.
    for(const f of r.lavaFields){if(!f.revealed&&Math.abs(f.x-t.x)+Math.abs(f.y-t.y)<=1)revealLavaField(r,f);}
  }
  if(!netherOverride&&ordinaryOutcome(outcome)){
    result.bonusItems=(ownMap?[]:(t.bonusItems||[])).map(item=>({kind:item.kind,name:nameOf(item.kind),quantity:item.quantity||1}));
    for(const item of result.bonusItems){addItem(w,p,item.kind,item.quantity);maybeBucket(w,p,item.kind,now);}
    if(t.secondaryTnt){const charge=startExplosion(w,p,r,t.secondaryTnt,now);result.eventId=charge.id;result.eventType='tnt';result.keepsReward=true;}
  }
  // Creepers are an independent regional encounter after a successful ordinary
  // payout. They are never hidden tile contents and cannot be predicted by scope.
  const creeperEligible=!['tnt','lava','web'].includes(outcome.kind)&&!netherOverride&&!trap&&!result.lavaLoss&&!burnLoss&&!result.eventId;
  if(creeperEligible&&random(w)<regionRisk(r).creeper){
    const encounter=startExplosion(w,p,r,rawReward(w,'creeper'),now);
    result.encounterId=encounter.id;
  }
  t.dug=true;t.trap=null;t.revealed={...result,at:now,by:p.name,burnLoss,...(outcome.kind==='web'?{expiresAt:now+15_000}:{}),...(trap?{trapTriggered:trap}:{}),...(ownMap&&!netherOverride?{privateTreasure:true}:{})};
  // Public reveal never includes private treasure details: the opening event owns the reward.
  t.outcome=null;t.secondaryTnt=null;t.bonusItems=[];r.dug++;p.mined++;p.lastMineAt=now;
  invalidatePrivateTargets(w,r,t,p,now);
  consumePick(w,p,r,tool,now);
  const foundEye=collectEndEye(w,p,r,now);if(foundEye){t.revealed.bonusEye=true;t.revealed.bonusItems=[...(t.revealed.bonusItems||[]),{kind:'ender_eye',name:nameOf('ender_eye'),quantity:1,contributed:true}];}
  const pearl=netherOverride?null:awardPearl(w,p,r,now);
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
  autoSettle(w,p,now);checkEnd(w,now);
  return result.eventType==='tnt'?tntMessage:pearl?'裂隙延伸。':`获得${result.name}${result.quantity?' ×'+result.quantity:''}。`;
}
function placeTorch(w,p,a,now){
  const r=getRegion(w,p),t=getTile(r,a.x,a.y);
  if(t.bedrock||!t.dug)error('火把只能放在已经挖空的普通方格。');
  if(t.scene&&!t.scene.allowsTools)error('这处受保护的结构不能放置物品。');
  if(t.torch||t.lava||t.portal)error('该格已被火把、岩浆或传送门占用。');
  if(inv(p,'torch')<1)error('没有火把；1 木棍 + 2 煤炭可以合成。');
  let count=0;
  for(let dy=-1;dy<=1;dy++)for(let dx=-1;dx<=1;dx++){
    const x=t.x+dx,y=t.y+dy;if(x<0||y<0||x>=r.size||y>=r.size)continue;
    const n=r.tiles[y*r.size+x];if(!n.dug&&!n.bedrock&&(n.outcome?.kind==='tnt'||n.secondaryTnt))count++;
  }
  const level=count===0?'green':count<=2?'yellow':count<=4?'orange':count<=6?'red':'black';
  take(p,'torch',1);t.torch={count,level,color:level,placedAt:now,ownerName:p.name,ownerId:p.id};
  return `火光映出${({green:'绿色',yellow:'黄色',orange:'橙色',red:'红色',black:'黑色'})[level]}。`;
}
function placeTrap(w,p,a,now){
  const r=getRegion(w,p),t=getTile(r,a.x,a.y),tier=Number(a.tier);
  if(![1,2,3].includes(tier))error('陷阱等级必须为 1、2 或 3。');
  if(t.bedrock||t.dug)error('陷阱只能伪装在尚未开采的普通方块中。');
  if(t.trap)error('此处无法部署陷阱，请选择另一个方块。');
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
  const kind=mineLava?'lava':ownMap?'chest':t.outcome?.kind||'empty';
  const scan={kind,name:nameOf(kind),secondaryTnt:!!t.secondaryTnt,description:`${nameOf(kind)}${t.secondaryTnt?'，背后藏着 TNT':''}${t.trap?'，另有机关':''}。`,...(t.trap?{trap:{tier:t.trap.tier,name:nameOf(`trap${t.trap.tier}`)}}:{}),at:now};
  p.scans[`${r.id}:${t.x}:${t.y}`]=scan;
  return `仅你可见：${nameOf(kind)}${t.secondaryTnt?'，背后藏着 TNT':''}${t.trap?'，另有机关':''}。`;
}
function useMap(w,p,a,now){
  if(p.mapTarget)error('你已有一张生效中的藏宝图，请先开采目标。');
  if(inv(p,'map')<1)error('背包中没有藏宝图。');
  const current=getRegion(w,p);
  const reachable=reachableRegionIds(w,current);
  const options=[];
  for(const r of array(w.regions).filter(v=>reachable.has(v.id)&&v.structure)){
    initLavaFields(w,r);
    for(const t of r.tiles)if(!t.dug&&!t.bedrock&&!t.scene&&!t.lava&&!(r.dimension==='nether'&&r.lavaFields.some(f=>f.cells.includes(t.y*r.size+t.x))))options.push({r,t});
  }
  if(!options.length)error('地图所指区域超过可探测区域');
  const {r,t}=choose(w,options);take(p,'map',1);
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
  if(r.dimension==='overworld'&&stratumOf(r)==='deep')award(w,p,'first_deep',now);
}
function unlockEnd(w,p,now){
  p.endUnlocked=true;p.enchantUnlocked=true;
  if(!w.endUnlocked){w.endUnlocked=true;w.dragon.unlockedAt=now;updateDragon(w,now);log(w,'末地已开启，附魔之力苏醒；末影珍珠有效抽取概率减半。','danger',now);}
  award(w,p,'first_end',now);
}
function expandFromPearl(w,p,r,now,{legacy=false}={}){
  if(w.dragon.defeatedAt||w.status!=='active'||r.dimension==='end')return null;
  const occupied=new Set(array(w.regions).filter(n=>n.dimension===r.dimension).map(n=>`${n.gx}:${n.gy}`));
  const options=[['left',-1,0],['right',1,0],['down',0,1]].map(([dir,dx,dy])=>{
    let gx=r.gx+dx,gy=r.gy+dy;while(occupied.has(`${gx}:${gy}`)){gx+=dx;gy+=dy;}
    const pressure=Math.max(0,gy-5)*1.05+Math.max(0,Math.abs(gx)-10)*.8;
    return {dir,gx,gy,weight:Math.max(1e-9,Math.exp(-pressure))};
  });
  const downward=options[2];
  let chosen;if((w.expansionCount+1)%3===0&&downward.gy<=5)chosen=downward;
  else{let n=random(w)*options.reduce((sum,v)=>sum+v.weight,0);chosen=options.find(v=>(n-=v.weight)<0)||options[2];}
  const {dir,gx,gy}=chosen;
  const next=newRegion(w,{dimension:r.dimension,gx,gy,depth:r.dimension==='overworld'?gy:r.depth},now);
  w.expansionCount++;p.pearlDiscoveries=(p.pearlDiscoveries||0)+1;
  let portal=null;
  if(r.dimension==='overworld'&&stratumOf(r)==='deep'&&!w.endRegionId){
    w.deepDiscoveries=(w.deepDiscoveries??w.deepThrows??0)+1;w.deepThrows=w.deepDiscoveries;
    // Since v2.4 pearls reveal geography only. A Nether eye collection opens
    // the prebuilt stronghold frame, keeping the first Nether→End order real.
  }
  log(w,`${p.name} 发现了${next.name}。`,'explore',now);
  return {regionId:next.id,regionName:next.name,direction:dir,endPortalDiscovered:!!portal,...(portal?{portalId:portal.id,portalRegionId:r.id}:{})};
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
  const quantity=a.quantity===undefined?1:a.quantity;
  if(!Number.isSafeInteger(quantity)||quantity<1||quantity>99)error('合成数量必须为 1–99 的整数。');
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
  if(ids.has(p.equippedToolId))p.equippedToolId=p.tools[0]?.id||null;
  addItem(w,p,recipe.id,output);maybeBucket(w,p,recipe.id,now);
  return `已自动消耗材料，合成 ${recipe.name} ×${output}。`;
}
function tradeGate(p){if(p.balance<MIN_TRADE_BALANCE)error(`余额低于最低可交易商品 ${money(MIN_TRADE_BALANCE)}，无法进入交易行。`);}
function pay(p,amount,cause='交易',now=Date.now()){if(!Number.isSafeInteger(amount)||amount<0)error('金额必须是非负整数分。');if(p.balance<amount)error(`绿宝石不足：需要 ${money(amount)}，当前 ${money(p.balance)}。`);p.balance-=amount;balanceEvent(p,-amount,cause,now);if(p.balance<=0)p.pendingBankruptcy=true;}
function buy(w,p,a,now){
  tradeGate(p);
  const product=CATALOG.find(x=>x.id===a.item&&x.system);if(!product)error('系统不出售这个物品，请合成、探索或向玩家购买。');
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
  if(a.item==='bucket'&&p.bucketContent&&inv(p,'bucket')-1<quantity)error('装有液体的铁桶不能上架；请先倾倒内容物，或只上架空桶。');
  let tools=null;
  if(isPick(a.item)){
    const all=p.tools.filter(t=>t.type===a.item&&t.durability===PICKS[a.item].durability&&!Object.keys(t.enchants||{}).length);
    if(all.length<quantity)error('只能上架未使用、未附魔的完整镐子，数量不足。');
    if(p.tools.length<=quantity)error('不能上架自己的最后一把镐子，请先补充工具。');
    tools=all.slice(0,quantity);const ids=new Set(tools.map(t=>t.id));p.tools=p.tools.filter(t=>!ids.has(t.id));
    if(ids.has(p.equippedToolId))p.equippedToolId=p.tools[0]?.id||null;
  }else take(p,a.item,quantity);
  w.market.push({id:uniqueId(w,'listing'),item:a.item,name:product.name,quantity,price,sellerId:p.id,sellerName:p.name,createdAt:now,tools});
  return `已托管并上架 ${product.name} ×${quantity}，单价 ${money(price)}。`;
}
function purchase(w,p,a,now){
  tradeGate(p);const i=w.market.findIndex(l=>l.id===a.listingId);if(i<0)error('这笔挂单已经成交或撤回，请刷新交易行。');
  const entry=w.market[i];if(entry.sellerId===p.id)error('不能购买自己的挂单。');
  const seller=w.players[entry.sellerId];if(!active(seller)||seller.settlementPending)error('卖家已经结算或正在清算，挂单不可用。');
  if(entry.item==='pearl')error('珍珠发现后会自动扩区，不能存储或交易。');
  const total=entry.price*entry.quantity;pay(p,total,`交易${entry.name}`,now);
  seller.balance+=total;balanceEvent(seller,total,`售出${entry.name}`,now);w.market.splice(i,1);returnEscrow(w,p,entry);maybeBucket(w,p,entry.item,now);
  notice(seller,`${entry.name} ×${entry.quantity} 已售出。`,'trade',now);
  award(w,seller,'first_trade',now);
  log(w,`${p.name} 与 ${seller.name} 成交 ${entry.name} ×${entry.quantity}。`,'trade',now);
  autoSettle(w,p,now);return `成交成功，花费 ${money(total)} 绿宝石。`;
}
function cancelListing(w,p,a,now){
  const i=w.market.findIndex(l=>l.id===a.listingId&&l.sellerId===p.id);if(i<0)error('找不到你的这笔挂单。');
  returnEscrow(w,p,w.market[i]);w.market.splice(i,1);return '挂单已撤回，托管物品已归还背包。';
}
function useBucket(w,p,a,now){
  if(inv(p,'bucket')<1)error('需要铁桶：3 铁锭可合成。');
  const r=getRegion(w,p),t=getTile(r,a.x,a.y);if(t.bedrock)error('基岩不能收集液体或倒入液体。');
  if(t.scene)error('结构基础场景不能被液体覆盖。');
  if(t.portal||t.torch||t.deployment)error('传送门、火把或放置方块占用的格子不能收集或倾倒液体。');
  if(a.mode!==undefined&&!['collect','pour','auto'].includes(a.mode))error('铁桶会根据内容物自动收集或倾倒。');
  if(p.bucketContent&&!['water','lava'].includes(p.bucketContent))error('铁桶内容物无效。');
  const collection=t.revealed?.collection?{collection:clone(t.revealed.collection)}:{};
  const lava=!!t.lava||(t.dug&&t.revealed?.kind==='lava');
  const water=t.dug&&t.revealed?.kind==='water';
  // The held contents determine the verb. Legacy mode switches cannot make a
  // full bucket collect again or make an empty bucket discard a liquid.
  if(!p.bucketContent){
    if(!lava&&!water)error('只能收集已经可见的水或岩浆。');
    initLavaFields(w,r);
    p.bucketContent=lava?'lava':'water';if(lava){removeLavaCell(r,t);if(t.dug&&t.revealed?.kind==='lava')t.revealed={kind:'empty',name:'已收取岩浆',amount:0,at:now,by:p.name,...collection};}
    else {t.revealed={kind:'empty',name:'已收取水',amount:0,at:now,by:p.name,...collection};if(t.outcome?.kind==='water')t.outcome=rawEmpty();}
    return `铁桶已装入${lava?'岩浆':'水'}。`;
  }
  if(!t.dug&&!t.lava)error('只能向已挖空方格或可见岩浆倾倒。');
  initLavaFields(w,r);
  const fluid=p.bucketContent;
  if((fluid==='water'&&lava)||(fluid==='lava'&&water)){
    p.bucketContent=null;removeLavaCell(r,t);
    if(t.dug){put(p,'obsidian',1);t.revealed={kind:'obsidian',name:'黑曜石',quantity:1,amount:0,at:now,by:p.name,...collection};}
    else {t.material='obsidian';t.materialOverride='obsidian';t.outcome={kind:'empty',quantity:0,amount:0};invalidatePrivateTargets(w,r,t,p,now);}
    clearBurn(p,now);return '水与岩浆生成了黑曜石；没有生成石头。';
  }
  p.bucketContent=null;
  if(fluid==='water'){removeLavaCell(r,t);t.revealed={kind:'water',name:'水',quantity:1,amount:0,at:now,by:p.name,...collection};clearBurn(p,now);return '已倒出水，持续灼烧立即终止。';}
  if(lava)return '已将桶内岩浆倒回岩浆池，铁桶现在是空的。';
  const base={kind:'lava',amount:1273,burnDamage:127,burnSteps:3};
  const neighborIndices=[[0,-1],[1,0],[0,1],[-1,0]].map(([dx,dy])=>({x:t.x+dx,y:t.y+dy})).filter(c=>c.x>=0&&c.y>=0&&c.x<r.size&&c.y<r.size&&!r.tiles[c.y*r.size+c.x].bedrock&&!r.tiles[c.y*r.size+c.x].portal&&!r.tiles[c.y*r.size+c.x].scene&&!r.tiles[c.y*r.size+c.x].outcrop&&!r.tiles[c.y*r.size+c.x].deployment&&!r.tiles[c.y*r.size+c.x].torch).slice(0,r.dimension==='nether'?4:2).map(c=>c.y*r.size+c.x);
  const field={id:uniqueId(w,'lava'),x:t.x,y:t.y,cells:[t.y*r.size+t.x,...neighborIndices],revealed:true,base};r.lavaFields.push(field);revealLavaField(r,field);
  t.revealed={kind:'lava',name:'岩浆',amount:0,at:now,by:p.name,...collection};return '已倒出岩浆，流体覆盖格已公开标记。';
}
function placeBlock(w,p,a,now){
  const item=a.item||'obsidian';if(!PLACEABLE_ITEMS.includes(item))error('请选择可以摆放的建筑方块。');
  const r=getRegion(w,p),t=getTile(r,a.x,a.y);
  if(t.bedrock||!t.dug)error('先挖空这块地面。');
  if(t.scene&&!t.scene.allowsTools)error('这处受保护的结构不能放置物品。');
  if(t.portal||t.lava||t.torch||t.deployment||t.revealed?.kind==='water')error('这里已有部署物或液体，请先清理。');
  if((r.carts||[]).some(c=>c.x===t.x&&c.y===t.y))error('矿车占用了这格轨道，请等它驶离。');
  take(p,item,1);t.deployment={kind:item,placedAt:now,ownerName:p.name,ownerId:p.id};
  return `${nameOf(item)}已就位。`;
}
function placeObsidian(w,p,a,now){return placeBlock(w,p,{...a,item:'obsidian'},now);}
function recoverPlacement(w,p,a,now){
  const r=getRegion(w,p),t=getTile(r,a.x,a.y);
  if(t.portal)error('已组成传送门的门框不能拆回背包。');
  const placed=t.torch||t.deployment;if(!placed)error('这里没有可以收回的放置物。');
  if(placed.ownerId?placed.ownerId!==p.id:placed.ownerName!==p.name)error('只能收回自己放置的物品。');
  const item=t.torch?'torch':t.deployment.kind;
  put(p,item,1);if(t.torch)t.torch=null;else t.deployment=null;
  return `已将${nameOf(item)}收回背包。`;
}
function useItem(w,p,a,now){
  const item=a.item;if(!knownSlotItem(item))error('请先在快捷栏选中物品。');
  if(isPick(item)){
    const r=getRegion(w,p),t=getTile(r,a.x,a.y);
    const tool=p.tools.find(tool=>tool.id===p.equippedToolId&&tool.type===item&&toolUsable(tool,r,t))||p.tools.find(tool=>tool.type===item&&toolUsable(tool,r,t))||p.tools.find(tool=>tool.type===item);
    if(!tool)error(`背包里没有${nameOf(item)}。`);
    if(t.dug&&(t.deployment||t.torch))return recoverPlacement(w,p,a,now);
    p.equippedToolId=tool.id;return mine(w,p,a,now);
  }
  if(PLACEABLE_ITEMS.includes(item))return placeBlock(w,p,a,now);
  if(item==='torch')return placeTorch(w,p,a,now);
  if(item==='bucket')return useBucket(w,p,a,now);
  if(item==='flint')return ignite(w,p,a,now);
  if(item==='scope')return scope(w,p,a,now);
  if(item==='map')return useMap(w,p,a,now);
  if(/^trap[123]$/.test(item))return placeTrap(w,p,{...a,tier:Number(item.slice(-1))},now);
  if(item==='shield'){
    if(inv(p,'shield')<1)error('背包里没有盾牌；已装备的盾牌可从副手槽收回。');
    take(p,'shield',1);p.shield++;return '盾牌已装备到副手。';
  }
  if(WEAPONS.some(v=>v.id===item)){
    if(p.weapon?.id!==item)error('尚未装备这件武器。');
    return a.monsterId?attack(w,p,a,now):error('请点击怪物以使用武器。');
  }
  error(`${nameOf(item)}是材料，可在工作台合成、放入矿车运输或在交易行使用。`);
}
function buildPortal(w,p,a,now){
  const r=getRegion(w,p);if(r.dimension!=='overworld')error('自建下界传送门必须位于主世界。');
  if(w.dragon.defeatedAt&&!array(w.regions).some(v=>v.dimension==='nether'))error('屠龙后地图已锁定，不能首次生成下界区域。');
  const width=Number(a.width),height=Number(a.height),x=Number(a.x),y=Number(a.y);
  if(!Number.isInteger(width)||!Number.isInteger(height)||width<3||height<4||width>5||height>5)error('传送门外框宽 3–5 格、高 4–5 格，最小 3×4，最大 5×5。');
  const cells=[];
  for(let dy=0;dy<height;dy++)for(let dx=0;dx<width;dx++){
    const t=getTile(r,x+dx,y+dy);if(t.bedrock||!t.dug||t.lava||t.revealed?.kind==='water'||t.portal||t.torch||t.scene)error('整块矩形区域必须已经挖空，并且没有基岩、液体、火把、基础场景或其他传送门。');cells.push(t);
  }
  const perimeter=2*(width+height)-4;
  const frame=cells.filter(t=>t.x===x||t.x===x+width-1||t.y===y||t.y===y+height-1);
  if(cells.some(t=>t.deployment&&!frame.includes(t)))error('门内空间需保持挖空，黑曜石只能放在门框。');
  if(frame.some(t=>t.deployment&&t.deployment.kind!=='obsidian'))error('门框必须使用黑曜石，请先收回其他方块。');
  const placed=frame.filter(t=>t.deployment?.kind==='obsidian').length,amount=perimeter-placed;
  if(inv(p,'obsidian')<amount)error(`黑曜石不足：门框还需要 ${amount} 块。`);
  if(amount)take(p,'obsidian',amount);
  const portal={id:uniqueId(w,'portal'),type:'nether',x,y,width,height,active:false,collapsed:false,uses:0,capacity:PORTAL_CAPACITY,ownerId:p.id,ownerName:p.name,obsidian:perimeter,visitors:[],createdAt:now,targetRegionId:null};
  r.portals.push(portal);for(const t of cells){t.portal=portal.id;t.deployment=null;}p.portalUnlocked=true;
  return `已建造 ${width}×${height} 下界门，消耗 ${amount} 黑曜石。请使用打火石激活。`;
}
function findPortal(w,p,id){const r=getRegion(w,p),portal=r.portals.find(t=>t.id===id);if(!portal)error('当前矿区没有这座传送门。');return {r,portal};}
function openEndGate(w,p,a,now){
  const {r,portal}=findPortal(w,p,a.portalId);
  if(portal.type!=='end'||r.structure?.id!=='stronghold')error('需要在要塞末地门房开启预建门框。');
  if(portal.active)return '这座永久末地入口已经开启。';
  const gate=w.endGate;
  if(!w.netherUnlocked||!gate||gate.eyes<END_EYES_REQUIRED)error(`末地门还需要下界探索收集末影之眼：${gate?.eyes||0}/${END_EYES_REQUIRED}。`);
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
  else {
    const selected=getTile(r,a.x,a.y);
    portal=r.portals.find(v=>v.id===selected.portal)||r.portals.find(v=>!v.collapsed&&a.x>=v.x&&a.x<v.x+v.width&&a.y>=v.y&&a.y<v.y+v.height);
  }
  if(portal){
    if(portal.type!=='nether'||portal.collapsed)error('这座门不能点燃。');
    if(portal.active)return '传送门已经激活，点击门内区域即可进入下界。';
  }
  if(inv(p,'flint')<1)error('没有打火石：3 煤炭可在工作台合成。');
  if(!portal){
    if(r.dimension!=='overworld')error('请在主世界搭建并点燃下界门。');
    const frame=findObsidianFrame(r,a.x,a.y);
    if(!frame)error('门框尚未闭合：请用黑曜石摆成外宽 3–5 格、高 4–5 格的矩形，并挖空内部。');
    buildPortal(w,p,frame,now);portal=r.portals[r.portals.length-1];
  }
  take(p,'flint',1);portal.active=true;portal.activatedAt=now;log(w,`${p.name} 点燃了一座共用下界门，可接纳 ${PORTAL_CAPACITY} 名矿工。`,'explore',now);
  return '传送门已激活，点击门内区域即可进入下界。';
}
function findObsidianFrame(r,selectedX,selectedY){
  // Search around the actual clicked block or portal interior. Recognition is
  // independent of player position, layout controls and the bucket achievement.
  for(let height=4;height<=5;height++)for(let width=3;width<=5;width++){
    for(let y=Math.max(0,selectedY-height+1);y<=Math.min(selectedY,r.size-height);y++)for(let x=Math.max(0,selectedX-width+1);x<=Math.min(selectedX,r.size-width);x++){
      let valid=true;
      for(let dy=0;dy<height&&valid;dy++)for(let dx=0;dx<width;dx++){
        const t=r.tiles[(y+dy)*r.size+x+dx],edge=dx===0||dy===0||dx===width-1||dy===height-1;
        if(t.bedrock||!t.dug||t.scene||t.lava||t.torch||t.portal||t.revealed?.kind==='water'||(edge?t.deployment?.kind!=='obsidian':!!t.deployment)){valid=false;break;}
      }
      if(valid)return {x,y,width,height};
    }
  }
  return null;
}
function enterPortal(w,p,a,now){
  const id=a.portalId||getTile(getRegion(w,p),a.x,a.y).portal;
  const {r,portal}=findPortal(w,p,id);if(!portal.active||portal.collapsed)error('传送门未激活或已经崩坏。');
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
  if(p.level>previous)notice(p,`提升到 ${p.level} 级，新开采奖励加成 ${p.level}%。`,'reward',now);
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
  const d=w.dragon,twelve=now-w.startedAt>=12*HOUR;
  if(twelve)w.rewardPenalty=Math.max(w.rewardPenalty,.5);
  d.globalTwelveHour=twelve;
  if(!d.unlockedAt||d.defeatedAt)return;
  const elapsed=now-d.unlockedAt;
  const stage=elapsed>=8.5*HOUR?4:elapsed>=4.5*HOUR?3:elapsed>=2.5*HOUR?2:elapsed>=.5*HOUR?1:0;
  const base=[.5,1,1.5,2,3][stage],multiplier=base+(twelve?1:0),newMax=Math.round(1000*multiplier);
  if(newMax>d.maxHp)d.hp+=newMax-d.maxHp;
  d.maxHp=newMax;d.hp=Math.min(d.hp,newMax);d.multiplier=multiplier;d.stage=stage;d.globalTwelveHour=twelve;
  const penalties=[{key:'fourHalf',at:d.unlockedAt+4.5*HOUR,loss:.5},{key:'eightHalf',at:d.unlockedAt+8.5*HOUR,loss:.1}];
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
  if(w.status!=='active')return;
  if(now>=w.endsAt){checkEnd(w,now);return;}
  for(const event of w.explosions)resolveExplosion(w,event,now);
  finishPendingSettlements(w,now);
  for(const p of array(w.players))autoSettle(w,p,now);
  if(w.explosions.some(e=>e.status!=='fusing'&&now-e.resolvedAt>EXPLOSION_DISPLAY_MS))w.explosions=w.explosions.filter(e=>e.status==='fusing'||now-e.resolvedAt<=EXPLOSION_DISPLAY_MS);
  updateDragon(w,now);
  for(const r of array(w.regions)){
    updateCarts(r,now);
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
      const def=monsterDef(m.type);m.lastAttackAt=now;m.nextAttackAt=now+def.interval;
      for(const p of targets){
        let amount=0;
        if(!shieldBlock(p,m.type,now))amount=lose(p,Math.round(def.damage*(r.dimension==='nether'?1.5:1)),m.name,now);
        notice(p,`${m.name}袭来！`,'danger',now);autoSettle(w,p,now);
      }
    }
  }
  checkEnd(w,now);
}
export function act(w,playerId,action,now=Date.now()){
  tick(w,now);const p=getPlayer(w,playerId);
  if(!action||typeof action.type!=='string')error('缺少有效操作。');
  // Cash out is always available while immobilised, because it is the player's risk exit.
  if(action.type==='settle'){
    if(!active(p))return '你已经结算。';if(action.confirm!==true)error('请确认提前结算；背包和装备会清空。');
    if(p.settlementPending)return '已经提交结算，等待已触发爆炸清算后自动完成。';
    const r=settlePlayer(w,p,'主动提前退出',now);return r?`已结算 ${money(r.amount)} 绿宝石。`:'已提交结算；已触发的爆炸到点清算后自动完成，不能通过退出取消。';
  }
  if(action.type==='configure_hotbar')return configureHotbar(p,action);
  if(action.type==='configure_inventory')return configureInventory(p,action);
  requireActive(w,p,now);p.lastSeen=now;
  let message;
  switch(action.type){
    case 'use_item':message=useItem(w,p,action,now);break;
    case 'place':message=placeBlock(w,p,action,now);break;
    case 'retrieve':case 'recover':message=recoverPlacement(w,p,action,now);break;
    case 'load_cart':message=transferCart(w,p,action,now);break;
    case 'unload_cart':message=transferCart(w,p,action,now,true);break;
    case 'move_cart':message=moveCart(w,p,action,now);break;
    case 'cart':{
      const mode=action.mode||action.operation;
      if(mode==='load'||mode==='unload')message=transferCart(w,p,action,now,mode==='unload');
      else if(mode==='start'||mode==='stop')message=moveCart(w,p,{...action,mode},now);
      else error('请选择装货、卸货、发车或停车。');
      break;
    }
    case 'mine':message=mine(w,p,action,now);break;
    case 'torch':message=placeTorch(w,p,action,now);break;
    case 'trap':message=placeTrap(w,p,action,now);break;
    case 'scope':message=scope(w,p,action,now);break;
    case 'map':message=useMap(w,p,action,now);break;
    case 'harvest':message=harvest(w,p,action,now);break;
    case 'pearl':error('珍珠发现后已自动开辟公开新区，不再存储或手动投掷。请免费点击相邻区域移动。');break;
    case 'travel':message=travel(w,p,action,now);break;
    case 'craft':message=craft(w,p,action,now);break;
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
function safePortal(portal,p){return {requiresEyes:!!portal.requiresEyes,id:portal.id,type:portal.type,x:portal.x,y:portal.y,width:portal.width,height:portal.height,offGrid:!!portal.offGrid,active:portal.active,collapsed:portal.collapsed,uses:portal.uses,capacity:portal.capacity,ownerName:portal.ownerName||null,alreadyUsed:!!p&&portal.type==='nether'&&portal.visitors.includes(p.id),lostPercent:portal.lostPercent??null,recovered:portal.recovered??null};}
function safeCart(cart,r,p,w){
  const cargo={};for(const items of Object.values(cart.cargo||{}))for(const [item,n]of Object.entries(items))cargo[item]=(cargo[item]||0)+n;
  const next=cart.moving?cart.route[nextCartIndex(cart)]:null;
  const owners=Object.keys(cart.cargo||{}),cargoOwnerId=owners.length===1?owners[0]:null,atStation=cartAtStation(cart),load=cartLoad(cart),stepMs=cart.stepMs||CART_STEP_MS;
  const station=r.tiles[cart.y*r.size+cart.x]?.scene?.station||(atStation?(cart.routeIndex===(cart.stationIndices||[0])[0]?'loading':'unloading'):null);
  return {id:cart.id,x:cart.x,y:cart.y,fromX:cart.fromX??cart.x,fromY:cart.fromY??cart.y,routeIndex:cart.routeIndex,index:cart.routeIndex,direction:cart.direction,moving:!!cart.moving,blocked:!!cart.blocked,cargo,ownCargo:p?clone(cart.cargo[p.id]||{}):{},cargoOwnerId,cargoOwnerName:w.players[cargoOwnerId]?.name||null,canManage:cartCanManage(cart,p),capacity:cart.capacity,load,cargoCount:load,atStation,station,stationIndices:clone(cart.stationIndices||[0,cart.route.length-1]),loop:!!cart.loop,continuous:!!cart.continuous,legacyAnywhere:!!cart.legacyAnywhere,canTransfer:!cart.moving&&(atStation||!!cart.legacyAnywhere),route:clone(cart.route),trackLength:cart.route.length,stepMs,stepDurationMs:stepMs,stepStartedAt:cart.stepStartedAt,moveStartedAt:cart.stepStartedAt,nextMoveAt:cart.moving?cart.stepStartedAt+stepMs:null,updatedAt:cart.updatedAt,nextX:next?.x??cart.x,nextY:next?.y??cart.y,orientation:r.tiles[cart.y*r.size+cart.x]?.scene?.orientation||'horizontal'};
}
function safeMonster(m){return {id:m.id,type:m.type,name:m.name,hp:m.hp,maxHp:m.maxHp,x:m.x,y:m.y,nextAttackAt:m.nextAttackAt};}
function safeRevealed(revealed,now){
  const result=clone(revealed);
  if(['creeper','tnt'].includes(result.kind)){result.historicalEvent=result.kind;result.kind='empty';result.name='已炸空';}
  if(result.kind==='web'&&result.expiresAt<=now){result.expired=true;result.name='蜘蛛网残迹';}
  return result;
}
function safeExplosion(e,p){return {id:e.id,type:e.type,regionId:e.regionId,x:e.x,y:e.y,startedAt:e.startedAt,explodeAt:e.explodeAt,status:e.status,resolvedAt:e.resolvedAt,hp:e.hp,maxHp:e.maxHp,triggeredByName:e.triggeredByName,targetsSelf:!!p&&e.targetIds.includes(p.id),lossSelf:p&&Object.hasOwn(e.losses,p.id)?e.losses[p.id]:null};}
function safeStructure(s){if(!s)return null;return {id:s.id,name:s.name,description:s.description,materials:clone(s.materials||[])};}
function safeRisk(r){const risk=regionRisk(r);delete risk.rewardMultiplier;return {...risk,creeperIsAdditional:true,maxActiveMonsters:4,legacyGeneration:(r.generationVersion||0)<6};}
function safeRegionSummary(v,r){return {id:v.id,name:v.name,dimension:v.dimension,depth:v.depth,stratum:stratumOf(v),gx:v.gx,gy:v.gy,biome:clone(v.biome),material:v.material,structure:safeStructure(v.structure),dug:v.dug,total:v.total,locked:v.locked,adjacent:r.dimension===v.dimension&&Math.abs(r.gx-v.gx)+Math.abs(r.gy-v.gy)===1};}
function safeDragon(w,now){
  const d=w.dragon;
  const times=d.unlockedAt?[.5,2.5,4.5,8.5].map(h=>d.unlockedAt+h*HOUR).filter(t=>t>now):[];
  if(w.startedAt+12*HOUR>now)times.push(w.startedAt+12*HOUR);
  return {unlockedAt:d.unlockedAt,defeatedAt:d.defeatedAt,hp:d.hp,maxHp:d.maxHp,stage:d.stage,multiplier:d.multiplier,rewardPenalty:w.rewardPenalty,nextStageAt:times.length?Math.min(...times):null,globalTwelveHour:d.globalTwelveHour,slayerName:d.slayerName||null};
}
function safeRegion(w,r,p,now){
  const mobs=r.monsters.filter(m=>m.type!=='creeper'&&(!p||p.levelUnlocked||m.type==='warden'));
  const visibleEvents=(w.explosions||[]).filter(e=>e.regionId===r.id&&(e.status==='fusing'||now-e.resolvedAt<=EXPLOSION_DISPLAY_MS)).map(e=>safeExplosion(e,p));
  const summaries=array(w.regions).map(v=>safeRegionSummary(v,r));
  const neighbors=Object.fromEntries([['left',-1,0],['right',1,0],['up',0,-1],['down',0,1]].map(([key,dx,dy])=>[key,summaries.find(v=>v.dimension===r.dimension&&v.gx===r.gx+dx&&v.gy===r.gy+dy)||null]));
  const carts=(r.carts||[]).map(cart=>safeCart(cart,r,p,w));
  return {id:r.id,name:r.name,dimension:r.dimension,depth:r.depth,stratum:stratumOf(r),gx:r.gx,gy:r.gy,size:r.size,layoutSeed:r.layoutSeed??hashSeed(`${w.id}:${r.id}:layout`),biome:clone(r.biome),material:r.material,structure:safeStructure(r.structure),locked:r.locked,noise:r.noise,pearlAttempts:r.pearlAttempts,pearlCount:r.pearlCount,dug:r.dug,total:r.total,risk:safeRisk(r),neighbors,explosions:visibleEvents,portals:r.portals.map(portal=>safePortal(portal,p)),carts,minecarts:carts,monsters:mobs.map(safeMonster),tiles:r.tiles.map(t=>{
    const o={x:t.x,y:t.y,material:t.material,dug:t.dug,collected:!!t.dug&&!t.scene,bedrock:t.bedrock};
    if(t.materialOverride)o.materialOverride=t.materialOverride;
    if(t.scene)o.scene={...clone(t.scene),...(t.scene.kind==='minecart'?{kind:'rail',decoration:'rail'}:{}),...(t.scene.renewable?{ready:now>=t.scene.readyAt}:{})};
    if(t.outcrop)o.outcrop=clone(t.outcrop);
    if(t.dug&&t.revealed)o.revealed=safeRevealed(t.revealed,now);
    if(t.torch)o.torch={level:t.torch.level,color:t.torch.level,placedAt:t.torch.placedAt,ownerName:t.torch.ownerName};
    if(t.deployment)o.deployment={...clone(t.deployment),recoverableBySelf:!!p&&(t.deployment.ownerId?t.deployment.ownerId===p.id:t.deployment.ownerName===p.name)};
    const placed=t.torch||t.deployment;if(placed&&p)o.recoverable=placed.ownerId?placed.ownerId===p.id:placed.ownerName===p.name;
    const cart=carts.find(c=>c.x===t.x&&c.y===t.y);if(cart){o.cart=cart;o.minecart=cart;}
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
    id:p.id,name:p.name,balance:p.balance,regionId:p.regionId,x:p.x,y:p.y,inventory:clone(p.inventory),hotbar:clone(p.hotbar||DEFAULT_HOTBAR),hotbarConfigured:!!p.hotbarConfigured,inventoryOrder:clone(p.inventoryOrder||[]),craftingInventory,eyeContribution:p.eyeContribution||0,weaponUnlocked:!!(p.weaponUnlocked||p.netherUnlocked),enchantUnlocked:!!(p.enchantUnlocked||p.endUnlocked),canEnchant,enchantLocation:r.dimension==='end'?'末地祭坛':r.structure?.id==='stronghold'?'要塞图书馆':null,rewardPolicy:clone(ECONOMY_POLICY),tools:p.tools.map(t=>({...clone(t),durability:Math.floor(t.durability/pickCost(t,r)),maxDurability:Math.floor(t.maxDurability/pickCost(t,r)),rawDurability:t.durability,usable:toolUsable(t,r)})),equippedToolId:p.equippedToolId,shield:p.shield,shieldStored:inv(p,'shield'),balanceEvents:clone(p.balanceEvents||[]),webUntil:p.webUntil,burn:clone(p.burn),enchants:clone(p.enchants),level:p.level,levelUnlocked:p.levelUnlocked,xp:p.xp,weapon:clone(p.weapon),netherUnlocked:p.netherUnlocked,endUnlocked:p.endUnlocked,portalUnlocked:p.portalUnlocked,status:p.status,mined:p.mined,pearlDiscoveries:p.pearlDiscoveries||0,pearlProgress:{attempts:r.pearlAttempts,count:r.pearlCount,cap:5,maxFirst:23,halved:w.endUnlocked,eligibilityRate:pearlEligibility(w,r),subsequentRate:.024,softDepth:5,softWidth:10,deepDiscoveries:w.deepDiscoveries||0},mapTarget:clone(p.mapTarget),scans:clone(p.scans),notices:clone(p.notices),settlement:clone(p.settlement),settlementPending:clone(p.settlementPending||null),bucketContent:p.bucketContent,canReturn:!!(r.dimension==='nether'?p.returnAnchor:r.dimension==='end'?p.endReturnAnchor:false),achievements:clone(p.achievements),lastSeen:p.lastSeen,totalEarned:p.totalEarned,totalLost:p.totalLost
  }:null;
  return {
    version:VERSION,rulesVersion:RULES_VERSION,
    world:{id:w.id,status:w.status,startedAt:w.startedAt,endsAt:w.endsAt,now,endedAt:w.endedAt,dug:dugBlocks(w),total:totalBlocks(w),playersOnline:array(w.players).filter(p=>online(p,now)).length,playerCount:array(w.players).length,dragon:safeDragon(w,now),endGate:w.endGate?{eyes:w.endGate.eyes,required:END_EYES_REQUIRED,netherExcavations:w.endGate.netherExcavations,contributors:Object.values(w.endGate.contributors).map(c=>({playerId:c.playerId,name:c.name,eyes:c.eyes})).sort((a,b)=>b.eyes-a.eyes),opened:w.endGate.opened,portalRegionId:w.endGate.portalRegionId,builderName:w.endGate.builderName||null}:null,rewardSettlement:clone(w.rewardSettlement||null),endDiscovered:!!w.endRegionId,endUnlocked:w.endUnlocked,netherUnlocked:w.netherUnlocked,postDragonTarget:w.postDragonTarget,postDragonDug:w.postDragonDug,rewardMultiplier:1-(w.rewardPenalty||0),endReason:w.endReason,achievements:clone(w.achievements),settlements:clone(w.settlements),winners:clone(w.winners||[]),deepDiscoveries:w.deepDiscoveries||0,expansionCount:w.expansionCount,newPlayersAfterDragon:w.newPlayersAfterDragon,oldPlayersAtDragon:w.oldPlayersAtDragon},
    self,region,worldRegions,events:visibleEvents,placeableItems:[...PLACEABLE_ITEMS],cartMaterials:[...CARGO_ITEMS],
    regions:summaries,
    leaderboard:array(w.players).map(v=>({id:v.id,name:v.name,balance:v.status==='settled'?v.settlement?.amount||0:v.balance,level:v.level,status:v.status,regionId:v.regionId,online:online(v,now)})).sort((a,b)=>b.balance-a.balance),
    market:w.market.map(l=>({id:l.id,item:l.item,name:l.name,quantity:l.quantity,price:l.price,total:l.price*l.quantity,sellerId:l.sellerId,sellerName:l.sellerName,createdAt:l.createdAt})),
    logs:clone(w.logs.slice(-40)),recipes:clone(RECIPES),catalog:clone(CATALOG),enchantments:clone(ENCHANTMENTS),weapons:clone(WEAPONS),achievements:ACHIEVEMENTS.map(a=>({...clone(a),awarded:w.achievements.find(b=>a.id===b.id)||null})),warning:p?warnings(w,p,r):{},ruleSummary:clone(RULE_SUMMARY),tradeMinimum:MIN_TRADE_BALANCE
  };
}
