import {ITEM_NAMES,PICKS} from './config.mjs';
import {normalizeOrigins,spendOrigin,recordOrigin,RECYCLE_MATERIALS} from './progression.mjs';
import {gameDurationMs} from './time.mjs';
import {CIVILIZATION_VERSION,CAMP_BUILDINGS,CAMP_RECIPES,SMELTING_RECIPES,CAMP_ORDERS,VILLAGER_OFFERS} from './civilization-data.mjs';
import {recordContribution,contributionView} from './contributions.mjs';

const fail=m=>{throw new Error(m);};
const tiers=['shallow','middle','deep','nether','end'];
const count=(s,item)=>Object.hasOwn(s.inventory||{},item)?s.inventory[item]:0;
const distance=(a,b)=>Math.abs(a.x-b.x)+Math.abs(a.y-b.y);
const foods=new Set(['bread','cooked_fish']);
const label=id=>ITEM_NAMES[id]||id;
const emptyStore=()=>({inventory:{},materialOrigins:{},foodLots:{}});
const canFit=(s,item,n)=>Number.isSafeInteger(count(s,item)+n)&&count(s,item)+n<=100_000;
function give(s,item,n,tier='shallow',producer=null){
 if(!Object.hasOwn(ITEM_NAMES,item)||!Number.isSafeInteger(n)||n<1||!canFit(s,item,n))fail('物资数量超出安全范围。');
 normalizeOrigins(s,item);s.inventory[item]=count(s,item)+n;recordOrigin(s,item,n,tier);
 if(foods.has(item)){s.foodLots??={};(s.foodLots[item]??=[]).push({producer,count:n});mergeLots(s,item);}
}
function mergeLots(s,item){
 const compact=[];
 for(const lot of s.foodLots[item]||[]){const last=compact.at(-1);if(last?.producer===lot.producer)last.count+=lot.count;else compact.push({...lot});}
 // Food is finite per stack; an adversarial alternating donation sequence must
 // not make the world metadata unbounded. Older ownership can be retired safely.
 while(compact.length>64){const first=compact.shift();compact[0]={producer:null,count:first.count+compact[0].count};}
 s.foodLots[item]=compact;
}
function take(s,item,n){
 if(count(s,item)<n)fail(`材料不足：需要 ${label(item)} ×${n}。`);
 const origins=spendOrigin(s,item,n),lots=[];
 if(foods.has(item)){
  s.foodLots??={};let left=n;
  for(const lot of s.foodLots[item]||[]){const q=Math.min(left,lot.count);if(q){lots.push({producer:lot.producer,count:q});lot.count-=q;left-=q;}}
  s.foodLots[item]=(s.foodLots[item]||[]).filter(l=>l.count>0);
  if(left)lots.push({producer:null,count:left});
 }
 s.inventory[item]-=n;return {origins,lots};
}
function transfer(from,to,item,n){
 if(!canFit(to,item,n))fail('目标仓储已满。');
 const {origins,lots}=take(from,item,n);
 normalizeOrigins(to,item);to.inventory[item]=count(to,item)+n;
 if(RECYCLE_MATERIALS[item])for(const [tier,q]of Object.entries(origins))recordOrigin(to,item,q,tier);
 if(foods.has(item)){to.foodLots??={};(to.foodLots[item]??=[]).push(...lots);mergeLots(to,item);}
}
function payMaterials(s,costs,n=1){
 for(const [id,q]of Object.entries(costs))if(count(s,id)<q*n)fail(`材料不足：需要 ${label(id)} ×${q*n}。`);
 const used={};
 for(const [id,q]of Object.entries(costs))for(const [tier,num]of Object.entries(take(s,id,q*n).origins))if(num)used[tier]=true;
 return tiers.find(t=>used[t])||'shallow';
}
const building=(camp,kind)=>camp.plots.find(t=>t.kind===kind);
const illuminated=(camp,t)=>camp.plots.some(v=>['lantern','campfire'].includes(v.kind)&&distance(t,v)<=3);
const hydrated=(camp,t)=>camp.plots.some(v=>v.kind==='pond'&&distance(t,v)<=3);
const qty=(n,max=64)=>{if(!Number.isSafeInteger(n)||n<1||n>max)fail(`数量须为 1–${max} 的整数。`);return n;};
function plotAt(camp,a){
 if(!Number.isInteger(a.x)||!Number.isInteger(a.y)||a.x<0||a.x>=8||a.y<0||a.y>=6)fail('请选择营地里的地块。');
 return camp.plots[a.y*8+a.x];
}
function creditBuildingUse(w,t,now){
 if(t?.ownerId)recordContribution(w,w.players[t.ownerId],`facility:${t.id}`,'building',2,now);
}
function sourceFor(camp,p,a){
 if(a.source!==undefined&&!['pack','stock'].includes(a.source))fail('请选择背包或公共仓库作为材料来源。');
 if(a.source==='stock'&&!building(camp,'shared_chest'))fail('先建造公共仓库，才能直接使用共享物资。');
 return a.source==='stock'?camp.stock:p;
}
export function initializeCivilization(w,now){
 w.participationVersion=CIVILIZATION_VERSION;
 w.camp={version:1,sequence:0,stock:emptyStore(),orders:{},trades:{},plots:Array.from({length:48},(_,i)=>({x:i%8,y:Math.floor(i/8),kind:'grass'}))};
 const c=w.camp;
 for(const [x,y]of [[1,2],[6,3]])Object.assign(c.plots[y*8+x],{kind:'pond',natural:true});
 for(const [x,y]of [[0,0],[7,0]])Object.assign(c.plots[y*8+x],{kind:'tree',readyAt:now,natural:true});
 Object.assign(c.plots[2*8+3],{kind:'campfire',natural:true});
 // A finite cooperative bootstrap chest. It is visible in the supplies panel
 // before the first built warehouse; withdrawing grants no contribution.
 for(const [item,n]of Object.entries({oak_log:8,dirt:12,cobblestone:16,coal:4,wheat_seeds:6}))give(c.stock,item,n,'shallow');
}
export function advanceCivilization(w,now){
 const c=w.camp;if(!c||w.status!=='active')return;
 for(const t of c.plots){
  if(t.kind==='sapling'&&now>=t.readyAt)t.kind='tree';
  const job=t.job;
  if(job&&now>=job.readyAt){
   t.buffer??=emptyStore();give(t.buffer,job.item,job.quantity,job.tier,job.ownerId);
   recordContribution(w,w.players[job.ownerId],`smelt:${job.id}`,'processing',Math.min(3,job.quantity),now);
   creditBuildingUse(w,t,now);t.job=null;
  }
  if(t.kind!=='furnace'||!t.buffer)continue;
  const hopper=c.plots.find(v=>v.kind==='hopper'&&distance(t,v)===1&&c.plots.some(chest=>chest.kind==='shared_chest'&&distance(chest,v)===1));
  if(!hopper)continue;
  const chest=c.plots.find(v=>v.kind==='shared_chest'&&distance(v,hopper)===1);
  let moved=false;
  for(const [id,n]of Object.entries(t.buffer.inventory))if(n>0&&canFit(c.stock,id,n)){transfer(t.buffer,c.stock,id,n);moved=true;}
  if(moved){creditBuildingUse(w,hopper,now);creditBuildingUse(w,chest,now);}
 }
}
function operate(w,p,a,now){
 const c=w.camp;
 if(!c)fail('此矿局沿用历史规则；请进入 V3.0.1 新矿局体验营地。');
 if(a.operation==='eat'){
  if(!foods.has(a.item))fail('只能食用面包或烤鱼。');
  if((p.provisions?.charges||0)>0)fail('上一份口粮尚未用完，请用完后再吃。');
  const receipt=take(p,a.item,1);
  p.provisions={charges:a.item==='cooked_fish'?4:3,food:a.item};
  const producer=receipt.lots[0]?.producer;
  if(producer&&producer!==p.id)recordContribution(w,w.players[producer],`meal:${p.id}:${++c.sequence}`,'supply',2,now);
  return '补给已吃下；接下来三／四次受伤减伤 25%，不会恢复或产生绿宝石。';
 }
 if(p.regionId!==w.startRegionId)fail('请先返回主世界出生矿区，再操作营地；口粮可在任意维度使用。');
 const source=sourceFor(c,p,a);
 if(a.operation==='deposit'||a.operation==='withdraw'){
  const n=qty(a.quantity??1);
  if(!Object.hasOwn(ITEM_NAMES,a.item)||Object.hasOwn(PICKS,a.item)||['bucket','shield','pearl','ender_eye'].includes(a.item))fail('此物品不能存入营地物资箱。');
  if(a.operation==='deposit'&&!building(c,'shared_chest'))fail('先建造公共仓库，再存入物资。');
  const from=a.operation==='deposit'?p:c.stock,to=a.operation==='deposit'?c.stock:p;
  transfer(from,to,a.item,n);
  return `${a.operation==='deposit'?'存入公共仓库':'领取营地物资'}：${label(a.item)} ×${n}。`;
 }
 if(a.operation==='build'){
  if(!Object.hasOwn(CAMP_BUILDINGS,a.item))fail('没有这种营地建筑。');
  const t=plotAt(c,a);if(t.kind!=='grass')fail('此地块已有设施，请选择草地。');
  payMaterials(source,CAMP_BUILDINGS[a.item].costs);
  Object.assign(t,{kind:a.item,id:`camp-${++c.sequence}`,ownerId:p.id,ownerName:p.name,builtAt:now});
  if(a.item==='sapling')t.readyAt=now+gameDurationMs(120_000);
  return `${label(a.item)}已建好；设施产生实际用途后才计入建筑贡献。`;
 }
 if(a.operation==='demolish'){
  const t=plotAt(c,a);
  if(t.ownerId!==p.id||t.natural)fail('只能拆除自己建造的设施。');
  if(t.job||Object.values(t.buffer?.inventory||{}).some(n=>n>0)||t.crop)fail('请先取走成品或收获作物，再拆除。');
  if(t.kind==='shared_chest'&&c.plots.filter(v=>v.kind==='shared_chest').length===1&&Object.values(c.stock.inventory).some(n=>n>0))fail('公共仓库还有物资，不能拆除最后一座仓库。');
  const {x,y}=t;for(const key of Object.keys(t))delete t[key];Object.assign(t,{x,y,kind:'grass'});
  return '已清理地块；拆除不返还建筑材料。';
 }
 if(a.operation==='plant'){
  const t=plotAt(c,a);if(t.kind!=='farmland'||t.crop)fail('请选择尚未播种的耕地。');
  take(source,'wheat_seeds',1);
  const fast=hydrated(c,t)&&illuminated(c,t),duration=gameDurationMs(fast?90_000:240_000);
  t.crop={id:`crop-${++c.sequence}`,ownerId:p.id,plantedAt:now,readyAt:now+duration};
  return fast?'小麦已经播种，水源与光照让它更快成熟。':'小麦已经播种；附近加水源与营灯可改善下一轮生长。';
 }
 if(a.operation==='harvest'){
  const t=plotAt(c,a),target=a.target==='stock'?c.stock:p;
  if(a.target!==undefined&&!['pack','stock'].includes(a.target))fail('收获目标无效。');
  if(a.target==='stock'&&!building(c,'shared_chest'))fail('需要公共仓库才能存放收成。');
  if(t.kind==='tree'&&now>=t.readyAt){
   give(target,'oak_log',3);give(target,'sapling',1);give(target,'fibre',1);
   recordContribution(w,p,`tree:${t.id||`${t.x}:${t.y}`}:${t.readyAt}`,'forestry',1,now);
   const {x,y}=t;for(const key of Object.keys(t))delete t[key];Object.assign(t,{x,y,kind:'grass'});
   return '获得 3 原木、1 树苗、1 植物纤维；可以重新种树。';
  }
  if(t.kind!=='farmland'||!t.crop||now<t.crop.readyAt)fail('作物还没成熟。');
  give(target,'wheat',3);give(target,'wheat_seeds',2);
  recordContribution(w,p,`harvest:${t.crop.id}`,'farming',1,now);
  // The farmer who planted also receives meaningful cooperation credit.
  if(t.crop.ownerId!==p.id)recordContribution(w,w.players[t.crop.ownerId],`grow:${t.crop.id}`,'farming',1,now);
  creditBuildingUse(w,t,now);t.crop=null;return '收获 3 小麦和 2 种子；耕地可以继续播种。';
 }
 if(a.operation==='make'){
  const r=CAMP_RECIPES.find(r=>r.id===a.recipeId);if(!r)fail('没有这个加工配方。');
  const n=qty(a.quantity??1,16),station=r.station?building(c,r.station):null;
  if(r.station&&!station)fail(`先建造${label(r.station)}。`);
  const tier=payMaterials(source,r.costs,n);give(source,r.item,r.quantity*n,tier,p.id);
  if(r.station)creditBuildingUse(w,station,now);
  return `加工完成：${label(r.item)} ×${r.quantity*n}。`;
 }
 if(a.operation==='smelt'){
  const t=plotAt(c,a),r=SMELTING_RECIPES.find(r=>r.id===a.recipeId),n=qty(a.quantity??1,8);
  if(t.kind!=='furnace'||t.job||Object.values(t.buffer?.inventory||{}).some(q=>q>0))fail('请选择空闲、已取走成品的熔炉。');
  if(!r)fail('没有这个冶炼配方。');
  const fuel=a.fuel??'coal';if(!['coal','charcoal'].includes(fuel))fail('燃料只能使用煤炭或木炭。');
  const costs={[r.input]:n};costs[fuel]=(costs[fuel]||0)+1;
  const tier=payMaterials(source,costs);
  t.job={id:`job-${++c.sequence}`,item:r.item,quantity:n,tier,ownerId:p.id,startedAt:now,readyAt:now+gameDurationMs(n*12_000)};
  return '冶炼已开始。投入材料和燃料已扣除，离开营地仍会继续。';
 }
 if(a.operation==='collect'){
  const t=plotAt(c,a);if(t.kind!=='furnace'||!t.buffer)fail('这座熔炉没有成品。');
  let n=0;for(const [id,q]of Object.entries(t.buffer.inventory))if(q>0){transfer(t.buffer,p,id,q);n+=q;}
  if(!n)fail('成品已经被取走或送入公共仓库。');
  return `已取出 ${n} 件冶炼成品。`;
 }
 if(a.operation==='repair'){
  const t=building(c,'anvil');if(!t)fail('先建造铁砧。');
  const tool=p.tools.find(t=>t.id===a.toolId);if(!tool||tool.durability<=0)fail('请选择仍在背包中的镐子。');
  if(tool.durability>=tool.maxDurability)fail('这把镐子耐久已满。');
  const material={wood_pickaxe:'oak_planks',stone_pickaxe:'stone',copper_pickaxe:'copper',iron_pickaxe:'iron',gold_pickaxe:'gold',diamond_pickaxe:'diamond',netherite_pickaxe:'netherite_ingot'}[tool.type];
  take(source,material,1);tool.durability=Math.min(tool.maxDurability,tool.durability+Math.max(1,Math.ceil(tool.maxDurability*.5)));
  creditBuildingUse(w,t,now);return '镐子已修补；附魔、最大耐久和原工具保留。';
 }
 if(a.operation==='order'||a.operation==='trade'){
  const order=a.operation==='order',definition=(order?CAMP_ORDERS:VILLAGER_OFFERS).find(o=>o.id===a.orderId);
  if(!definition)fail('没有这项委托或村民交易。');
  if(order?Object.hasOwn(c.orders,definition.id):(c.trades[definition.id]||0)>=definition.limit)fail(order?'队伍已经完成过这项委托。':'此村民本轮库存已用完。');
  const tier=payMaterials(source,definition.costs);
  for(const [id,n]of Object.entries(definition.rewards))give(source,id,n,tiers.includes(tier)?tier:'shallow');
  if(order){c.orders[definition.id]={name:p.name,at:now};recordContribution(w,p,`order:${definition.id}`,'supply',3,now);}
  else c.trades[definition.id]=(c.trades[definition.id]||0)+1;
  return `${definition.name}已完成，物资已放回所选来源。`;
 }
 if(a.operation==='fish'){
  const t=plotAt(c,a);if(t.kind!=='pond')fail('请选择营地水塘。');
  if(count(p,'fishing_rod')<1)fail('用 3 木棍和 2 植物纤维在工作台制作钓鱼竿。');
  const cast=p.fishing;
  if(cast&&cast.x===t.x&&cast.y===t.y&&now>=cast.biteAt&&now<=cast.expiresAt){
   give(p,'raw_fish',1);recordContribution(w,p,`fish:${cast.id}`,'farming',1,now);p.fishing=null;return '及时收竿，钓到一条生鱼！可放入熔炉烹饪。';
  }
  if(cast&&now<cast.biteAt)fail('浮漂还没动，请等鱼上钩后再收竿。');
  p.fishing={id:`cast-${++c.sequence}`,x:t.x,y:t.y,biteAt:now+gameDurationMs(12_000),expiresAt:now+gameDurationMs(24_000)};
  return '已抛竿；浮漂动了以后，在窗口结束前再次点击水塘收竿。';
 }
 fail('不支持的营地操作。');
}
/** Validate on an isolated draft, then commit. Failed recipes, full storage,
 * invalid coordinates and spoofed input cannot partially consume shared goods. */
export function manageCivilization(w,p,a,now){
 const draft={...w,camp:structuredClone(w.camp),players:structuredClone(w.players)};
 const result=operate(draft,draft.players[p.id],a,now);
 w.camp=draft.camp;
 for(const [id,player]of Object.entries(draft.players))Object.assign(w.players[id],player);
 return result;
}
export function civilizationView(w,p,now){
 const c=w.camp;if(!c)return null;
 return {version:CIVILIZATION_VERSION,width:8,height:6,regionId:w.startRegionId,accessible:!!p&&p.regionId===w.startRegionId,warehouse:!!building(c,'shared_chest'),stock:structuredClone(c.stock.inventory),participation:contributionView(p),provisions:structuredClone(p?.provisions||null),fishing:p?.fishing?{...p.fishing}:null,
  plots:c.plots.map(t=>({x:t.x,y:t.y,kind:t.kind,ownerName:t.ownerName||null,canDemolish:!!p&&t.ownerId===p.id&&!t.natural,hydrated:hydrated(c,t),lit:illuminated(c,t),readyAt:t.readyAt||null,crop:t.crop?{plantedAt:t.crop.plantedAt,readyAt:t.crop.readyAt}:null,job:t.job?{item:t.job.item,quantity:t.job.quantity,startedAt:t.job.startedAt,readyAt:t.job.readyAt}:null,output:structuredClone(t.buffer?.inventory||{})})),
  buildings:structuredClone(CAMP_BUILDINGS),recipes:structuredClone(CAMP_RECIPES),smelting:structuredClone(SMELTING_RECIPES),orders:CAMP_ORDERS.map(o=>({...structuredClone(o),completed:c.orders[o.id]||null})),villagers:VILLAGER_OFFERS.map(v=>({...structuredClone(v),remaining:v.limit-(c.trades[v.id]||0)}))};
}
