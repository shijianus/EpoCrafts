import {createWorld,join,act,tick,view,generateRegion} from '../../game/engine.mjs';
import {geologyRules,updateProgression} from '../../game/progression.mjs';
import {STRUCTURES,WEAPONS,EXPLOSION_FUSE_MS} from '../../game/config.mjs';
import {gameDurationMs} from '../../game/time.mjs';
import {ARMOR} from '../../game/armor.mjs';
import {sampleCart} from '../../game/rail-network.mjs';
export const PORTAL_OUTLINE=Array.from({length:12},(_,i)=>({x:1+i%3,y:Math.floor(i/3)})).filter(({x,y})=>x===1||x===3||y===0||y===3);
export const RAIL_GAPS=[[2,2],[3,4],[7,7]];
export const BURN_TRACK={x:3,y:5};
export const ARMOR_TRIALS={
 helmet:{x:2,y:4,text:'用镐子开采 (3,5)，触发玩家陷阱'},
 chestplate:{x:3,y:4,text:'用镐子开采 (4,5)，触发天然蛛网'},
 leggings:{x:7,y:4,text:'点击矿洞里的僵尸格 (8,5)，承受一次普通怪物攻击'},
 boots:{x:4,y:4,text:'用镐子开采 (5,5)，接触岩浆'},
};
const lesson=(id,title,intro,rule)=>({id,title,intro,rule});
export const PRACTICE_LESSONS=[
 lesson('free','自由远征','从完整矿区出发，自由采矿、合成、建造与探索。需要时打开引导，随时选择其它课程。','物资为练习借用；工具、风险、配方解锁和结算执行正式规则。引导与标记均可关闭，不限制行动顺序。'),
 lesson('inventory','背包与快捷栏','先点背包物品，把石头分配到快捷位，再放一块石头并用镐子取回。','快捷栏只保存物品引用。拖动、双击、数字键与正式矿局使用同一套背包组件。'),
 lesson('mine','开采与领取','拿起镐子，挖开描边的铁矿和金矿。比较材料、收益和耐久。','裂缝、显矿、碎裂后留下已领取成品；同一格不能重复领奖。'),
 lesson('torch','火把与危险','把火把放在 (5,5) 空地，观察附近三种互斥危险的合计颜色；再用望远镜侦察。','火把统计 TNT、苦力怕和玩家陷阱，保留放置瞬间的颜色。普通怪物、岩浆和蛛网不计入。'),
 lesson('chest','安全宝箱','使用藏宝图，再挖开 (5,5) 藏宝格。查看收获陈列与打开的箱子。','藏宝格排除 TNT、苦力怕、玩家陷阱和岩浆。开箱人领取收获，其他玩家可见打开的箱子。'),
 lesson('armor','防具与修补','制作并穿戴一件护具，亲自触发它能抵御的危险，再修补同一件护具。可选铁、金或钻石。','头盔减轻玩家陷阱，胸甲减轻爆炸与天然蛛网，护腿减轻普通怪物攻击，靴子减轻火焰与岩浆。每次防护消耗耐久。'),
 lesson('swamp','雾沼解毒','挖开 (4,5) 的剧毒陶罐，再挖 (5,5) 的睡莲沼泽。观察镐子和中毒提示。','陶罐会腐蚀一把随机镐，随后两格各多损失一把。睡莲沼泽在扣除额外镐之前解毒，同时灭火并送两根木棍。'),
 lesson('web','蛛网中的操作','挖 (5,5) 的蛛网。被冻结时打开背包，把石头分配到快捷栏，然后等待恢复。','蛛网仅冻结本矿区。倒计时内可合成、换装、回收与交易。'),
 lesson('cargo','矿井通车','补齐三处断轨，观察矿车驶过常亮的动力轨并从出口离场。','动力轨固定、防爆，底部自带红石。普通轨道沿途滑行，过弯减速。'),
 lesson('rail_tnt','探测与修轨','先在 (3,5) 放探测灯，再补齐三处断轨。灯亮后点击矿车，观察断轨，修复缺口。','一次性探测灯覆盖 5×5，首辆来车即消耗。TNT 破坏爆点周围 3×3 的普通铁轨，动力轨保留。'),
 lesson('rail_fire','烧毁铁轨与恢复通车','矿井已通车。先观察来车，再用打火石切断线路，最后修好缺口并等下一辆车驶出。','打火石一次烧毁一格，普通铁轨和动力铁轨均可烧毁。烧毁正线会停止发车，用普通铁轨可修复固定动力轨。'),
 lesson('trade','匿名玩家交易','卖家上架两笔不同单价的煤炭，切换买家比较并购买，再切回卖家看到账。','只显示他人的匿名挂单，默认单价从低到高；成交款自动结算给卖家。系统按最高限价出售。'),
 lesson('last','最后一镐','点 (5,5) 查看最后一镐的确认弹窗。可先选择「我再想想」，再点一次确认开采。','挥出最后一镐前需要确认。取消会保留耐久和方块。余额低于 7 绿宝石时，同一弹窗也会提示破产风险。'),
 lesson('craft','批量合成','选择 5 次或更多，一次合成一批石镐。比较材料消耗与每把独立的耐久。','每次可制作 1–99 次；材料不足则整批拒绝，不会部分扣料。配方按正式进度解锁。'),
 lesson('recycle','回收与补给','在回收面板卖出 8 块石头，再用浅层补给券兑换石镐。','普通方块按真实来源换券；券只能换对应层级的镐子，不能增加绿宝石或结算奖励。'),
 lesson('fluid','水与岩浆','挖 (4,4) 岩浆，再挖 (7,4) 水熄灭灼烧。用桶收水，再倒向已挖开的岩浆，黑曜石会直接入袋。','这里是第 4 层教学工地。空桶收取会移除水源；满桶倾倒和水火凝固均使用正式规则。'),
 lesson('portal','搭门与点火','在描边位置逐块放好 10 块黑曜石，再点燃门框、进入下界并返回。','首次搭门需第 4 层，外框最小 3×4，内部留空；成功点燃才消耗打火石。'),
 lesson('blast','苦力怕引信',`挖 (5,5) 激活 ${EXPLOSION_FUSE_MS/1000} 秒引信。用借出的铁剑攻击，或等爆炸后观察余额。`,'苦力怕与同格 TNT、玩家陷阱互斥，爆炸只结算一次；离区不会取消引信。'),
 lesson('regions','珍珠与扩区','依次挖第一排 8 格，发现首颗珍珠后前往新区，再返回。','首颗在 8–17 次开采中判定，普通区最多两颗。左右 70%、向下 30%；新下降前沿先横向展开，禁止一列连下。'),
 lesson('warden','监守者封锁','再挖一格幽匿，唤醒监守者；用借出的铁剑与护盾击败它，恢复开采。','幽匿噪声到阈值后，已解锁等级者继续开采会唤醒监守者；击杀前整区封锁，但可撤离。'),
 lesson('endgame','末地与远征收尾','教学已准备十二眼、三处下界勘探、弓与护盾。点击要塞门房开门并进入，击败末影龙后继续开采到全员结算。','正式远征须先在下界收集十二眼并开采三个区域。屠龙锁图，完成剩余收尾格数才算整局通关；死亡或工具耗尽也会结束个人远征。'),
 lesson('structures','特色结构','选择遗迹，实际开采、插火把或与设施交互。矿井采用新版自动来车。','使用正式区域生成器和操作规则。可换种子参观另一处结构；试用资源只存在于独立练习。'),
 lesson('atlas','原版素材','',''),
];
export const PRACTICE_SECTIONS=[
 {id:'basics',name:'入门操作',description:'背包、快捷栏、开采、探查与藏宝。',icon:'wood_pickaxe',lessons:['inventory','mine','torch','chest']},
 {id:'equipment',name:'装备与补给',description:'合成、换装、修补、交易和工具补给。',icon:'iron_chestplate',lessons:['craft','armor','recycle','trade','last']},
 {id:'hazards',name:'危险与求生',description:'处理蛛网、中毒、岩浆、苦力怕和监守者。',icon:'tnt',lessons:['web','swamp','fluid','blast','warden']},
 {id:'railways',name:'铁道与矿车',description:'铺轨、加速、探测货物和修复断轨。',icon:'rail',lessons:['cargo','rail_tnt','rail_fire']},
 {id:'expedition',name:'探索与通关',description:'扩区、遗迹、跨维度和末地收尾。',icon:'ender_eye',lessons:['regions','structures','portal','endgame']},
 {id:'extras',name:'自由练习与图鉴',description:'自行探索完整矿区，或查看原版素材。',icon:'map',lessons:['free','atlas']},
];
export function practiceKind(id){return ['cart','rail','railway','minecart'].includes(id)?'cargo':PRACTICE_LESSONS.some(l=>l.id===id)?id:'inventory';}
export function practiceLesson(id){return PRACTICE_LESSONS.find(l=>l.id===practiceKind(id));}
const clone=structuredClone;
// observe rebuilds the public view. Don't copy the entire map a second time.
const copySession=session=>clone({...session,state:undefined});
function clear(r,now){
 r.monsters=[];r.nextSpawnAt=now+86400000;r.lavaFields=[];r.pearlCount=3;r.portals=[];r.carts=[];
 for(const t of r.tiles)Object.assign(t,{dug:true,bedrock:false,scene:null,portal:null,torch:null,trap:null,rail:null,lava:null,deployment:null,secondaryTnt:null,bonusItems:[],outcrop:null,outcome:null,revealed:{kind:'empty',amount:0,name:'教学空地',at:now}});
 r.dug=0;r.total=100;
}
function covered(r,x,y,outcome){const t=r.tiles[y*r.size+x];Object.assign(t,{dug:false,revealed:null,outcome,secondaryTnt:null,bonusItems:[],lava:null,trap:null,scene:null});return t;}
/** Teaching fixtures borrow resources; subsequent actions and time always use
 * the production engine. No network, localStorage or production room writes. */
export function createPracticeScenario(requested,now=Date.now(),options={}){
 const kind=practiceKind(requested),world=createWorld({now,civilization:false,seed:options.seed||275519,id:`practice-${kind}-${now}`});
 const p=join(world,{id:'practice-miner',name:'练习矿工'},now),peer=join(world,{id:'practice-peer',name:'练习同伴'},now);
 let r=world.regions[p.regionId];if(kind!=='free')clear(r,now);
 p.inventory={obsidian:10,flint:1,rail:24,detector:2,stone:40,coal:12,iron:64,gold:64,diamond:64,stick:32,torch:4,bucket:1,scope:8,map:1,redstone:16,amethyst:2,copper:12};
 p.shield=0;p.portalUnlocked=false;
 const targets=[],target=(x,y,text)=>targets.push({x,y,text});
 if(['portal','fluid','armor','structures','warden'].includes(kind))Object.assign(r,{depth:3,gy:3,stratum:'deep',name:kind==='warden'?'深层 · 幽匿演练':'深层 · 练习工地',material:kind==='warden'?'sculk':'deepslate',geology:geologyRules(world)});
 if(['cargo','rail_tnt','rail_fire','structures','endgame'].includes(kind)){
  const structure=STRUCTURES.find(s=>s.id===(kind==='endgame'?'stronghold':kind==='structures'?options.structure||'mineshaft':'mineshaft'));
  r=generateRegion(world,{gx:1,gy:0,depth:structure.strata.includes('deep')?3:1,forceStructure:structure},now);
  p.regionId=peer.regionId=r.id;r.lavaFields=[];r.nextSpawnAt=now+86400000;r.pearlCount=3;
  if(['cargo','rail_tnt','rail_fire'].includes(kind)){
   for(const t of r.tiles)if(!t.scene)Object.assign(t,{dug:true,outcome:null,revealed:{kind:'empty'},secondaryTnt:null,bonusItems:[],outcrop:null,bedrock:false,trap:null,lava:null});
  }
  if(kind==='rail_fire'){
   for(const [x,y]of RAIL_GAPS)act(world,p.id,{type:'place',item:'rail',x,y},now);
   p.inventory.rail=24;p.inventory.flint=4;
   target(BURN_TRACK.x,BURN_TRACK.y,'烧轨及修复目标');
  }
  if(['cargo','rail_tnt'].includes(kind)){
   for(const [x,y]of RAIL_GAPS)target(x,y,'补齐断轨');
   if(kind==='rail_tnt')target(2,4,'先放探测灯');
   let found=false;
   for(let seed=1;seed<2000;seed++){
    const w=clone(world);w.rng=seed;
    for(const [x,y]of RAIL_GAPS)act(w,p.id,{type:'place',item:'rail',x,y},now);
    tick(w,now+gameDurationMs(1000));
    if(w.regions[r.id].railNetwork.cart.cargo===(kind==='rail_tnt'?'tnt':'reward')){world.rng=seed;found=true;break;}
   }
   if(!found)throw Error('No production rail seed for teaching');
  }
 }
 if(kind==='portal')for(const q of PORTAL_OUTLINE)target(q.x,q.y,'黑曜石门框');
 if(['mine','last','web','blast','warden'].includes(kind)){
  covered(r,4,4,{kind:kind==='web'?'web':kind==='blast'?'creeper':kind==='last'?'water':'iron',quantity:2,amount:137});target(4,4,'开采此格');
  if(kind==='mine'){covered(r,5,4,{kind:'gold',quantity:1,amount:317});target(5,4,'再挖金矿');}
 }
 if(kind==='inventory')target(0,0,'放置并回收石头');
 if(kind==='torch'){
  target(4,4,'在空地插火把');
  for(const [x,y,o]of [[3,3,{kind:'tnt',percent:18}],[4,3,{kind:'creeper',percent:14}],[5,3,{kind:'iron',quantity:1,amount:137}]]){covered(r,x,y,o);target(x,y,'用望远镜侦察');}
  r.tiles[35].trap={ownerId:peer.id,tier:1};
 }
 if(kind==='chest'){r.structure={id:'trail_ruins',name:'藏宝教学遗迹'};covered(r,4,4,{kind:'iron',quantity:1,amount:137});target(4,4,'使用藏宝图后开箱');}
 if(kind==='fluid'){
  covered(r,3,3,{kind:'lava',amount:943,burnDamage:127,burnSteps:3});target(3,3,'岩浆');
  covered(r,6,3,{kind:'water'});target(6,3,'水源');
 }
 if(kind==='armor'){
  covered(r,2,4,{kind:'iron',quantity:1,amount:137}).trap={ownerId:peer.id,tier:1};target(2,4,'头盔：玩家陷阱');
  covered(r,3,4,{kind:'web'});target(3,4,'胸甲：天然蛛网');
  covered(r,4,4,{kind:'lava',amount:943,burnDamage:127,burnSteps:3});target(4,4,'靴子：岩浆');
  covered(r,5,4,{kind:'water'});target(5,4,'水：扑灭灼烧');p.levelUnlocked=true;
  r.monsters=[{id:'practice-zombie',type:'zombie',name:'僵尸',hp:58,maxHp:58,x:7,y:4,lastAttackAt:now,nextAttackAt:now+3600000}];
 }
 if(['mine','inventory','torch','armor','web','craft','recycle','trade'].includes(kind)){
  for(const [x,y,kind,amount] of [[0,1,'stone',42],[1,1,'stone',42],[1,2,'coal',91],[0,6,'stone',42],[0,7,'coal',91],[1,7,'stone',42],[8,1,'iron',137],[9,1,'stone',42],[9,2,'stone',42],[8,7,'stone',42],[8,8,'coal',91],[9,8,'iron',137]])
   covered(r,x,y,{kind,quantity:1,amount});
 }
 if(kind==='swamp'){
  r.name='浅层 · 睡莲雾沼';r.biome={id:'swamp',name:'睡莲雾沼',materials:['moss']};r.material='moss';
  for(const tile of r.tiles)tile.material='moss';
  covered(r,3,4,{kind:'poison_pot'});target(3,4,'打破剧毒陶罐');
  covered(r,4,4,{kind:'swamp'});target(4,4,'寻找净化毒素的睡莲');
 }
 if(kind==='regions'){r.pearlCount=0;r.pearlAttempts=0;r.firstPearlAt=8;for(let x=0;x<8;x++){covered(r,x,0,{kind:'water'});target(x,0,`第 ${x+1} 次开采`);}}
 if(kind==='last'){p.tools=p.tools.slice(0,1);p.tools[0].durability=1;p.equippedToolId=p.tools[0].id;p.balance=699;}
 if(kind==='warden'){r.biome={...r.biome,id:'deep_dark'};r.material='sculk';for(const t of r.tiles)t.material='sculk';r.noise=7;p.levelUnlocked=true;p.shield=12;}
 if(kind==='endgame'){
  world.netherUnlocked=p.netherUnlocked=true;world.endGate.eyes=12;
  world.endGate.surveyedRegions=['teaching-nether-1','teaching-nether-2','teaching-nether-3'];
  p.weapon={...WEAPONS[1],enchants:{}};p.shield=30;
 }
 if(['blast','warden','structures'].includes(kind))p.weapon={...WEAPONS[0],enchants:{}};
 if(['fluid','armor','warden','structures','endgame'].includes(kind)){p.tools.push({id:'practice-diamond',type:'diamond_pickaxe',durability:100,maxDurability:100,durabilityVersion:6,enchants:{}});p.equippedToolId='practice-diamond';}
 p.progression.maxDepth=r.depth;updateProgression(world,p);
 if(kind!=='free')for(const area of Object.values(world.regions))area.nextSpawnAt=now+86400000;
 const s={world,playerId:p.id,peerId:peer.id,startRegionId:r.id,kind,now,targets,journal:[],evidence:{},initial:{balance:p.balance,tools:p.tools.length,inventory:clone(p.inventory)}};
 s.state=view(world,p.id,now);return s;
}
function observe(s){
 const r=s.world.regions[s.startRegionId],n=r.railNetwork,e=s.evidence,p=s.world.players[s.playerId];
  if(n?.events.some(v=>v.type==='depart'))e.departed=true;
 if(n?.events.some(v=>v.type==='exit'))e.exited=true;
 if(n?.events.some(v=>v.type==='blast'))e.blast=true;
 if(s.kind==='rail_fire'){
  const burn=n.events.findLast(v=>v.type==='burn'&&v.x===BURN_TRACK.x&&v.y===BURN_TRACK.y&&v.playerId===p.id);
  if(n.cart&&!burn&&sampleCart(n.cart,s.now).x>=0)e.sawOriginalCart=true;
  if(e.sawOriginalCart&&burn&&!n.route&&!n.cart)e.burnStopped=true;
  const repair=burn&&n.events.find(v=>v.type==='route-ready'&&v.id>burn.id);
  if(e.burnStopped&&repair&&n.rails[BURN_TRACK.x+':'+BURN_TRACK.y]?.kind==='powered_rail')e.fireRepaired=true;
  const departure=repair&&n.events.find(v=>v.type==='depart'&&v.id>repair.id);
  if(e.fireRepaired&&departure&&n.events.some(v=>v.type==='exit'&&v.cartId===departure.cartId))e.fireExited=true;
 }
 if(e.blast&&n.route)e.repaired=true;
 const ready=n?.events.find(v=>v.type==='route-ready');
 if(ready&&n.events.some(v=>v.type==='place'&&v.item==='detector'&&v.id<ready.id))e.detectorBeforeRoute=true;
 if(n&&Object.values(n.devices).some(v=>v.lit))e.detectedTnt=true;
 if(s.world.explosions.some(v=>v.type==='creeper'&&v.status!=='fusing'))e.encounterResolved=true;
 if(p.webUntil>s.now)e.webbed=true;if(p.netherUnlocked)e.nether=true;if(p.endUnlocked)e.endEntered=true;if(r.locked)e.locked=true;
 s.state=view(s.world,s.playerId,s.now);return s;
}
function at(action,x,y){return action.x===x&&action.y===y;}
function guideAction(s,action,p,regionId){
 const e=s.evidence,{type,x,y}=action;
 const start=regionId===s.startRegionId;
 if(s.kind==='swamp'&&start&&type==='mine'&&at(action,4,4)&&!e.poisoned)
  throw Error('先开采 (4,5) 的剧毒陶罐，再尝试解毒。');
 if(s.kind==='mine'&&start&&type==='mine'&&at(action,5,4)&&!s.evidence.ironMined)
  throw Error('先开采 (5,5) 的铁矿，再开采金矿。');
 if(s.kind==='chest'&&start&&type==='mine'&&at(action,4,4)&&!p.mapTarget&&!e.chestOpened)
  throw Error('先使用藏宝图定位宝箱，再开采这格。');
 if(s.kind==='fluid'&&start&&type==='mine'&&at(action,6,3)&&!e.lavaMined)
  throw Error('先开采 (4,4) 的岩浆，保留水源给下一步灭火。');
 if(s.kind==='armor'&&start){
  const trial=Object.entries(ARMOR_TRIALS).find(([,target])=>target.x===x&&target.y===y);
  const matchingPiece=p.armor?.find(piece=>piece.equipped&&piece.durability>0&&ARMOR[piece.type].slot===trial?.[0]);
  if(type==='mine'&&trial&&(!matchingPiece||!e.armorWorn)&&!e.armorProtected)
   throw Error('先在工作台制作这一格对应的护具，再到防具面板确认已穿戴。');
  if(type==='attack'&&action.monsterId==='practice-zombie'&&!e.armorProtected)
   throw Error('这只僵尸用于护腿演练。穿戴护腿后点击它所在的方格，体验防护。');
 }
 if(s.kind==='last'&&type==='mine'&&!e.readLastWarning)
  throw Error('先在引导中确认最后一镐的提示，再挥镐。');
 if(s.kind==='rail_fire'&&start&&type==='ignite'&&at(action,BURN_TRACK.x,BURN_TRACK.y)&&!e.sawOriginalCart)
  throw Error('先等第一辆矿车驶入，再点燃标记的动力铁轨。');
 if(s.kind==='rail_tnt'&&start&&type==='place'&&action.item==='rail'&&!e.detectorPlaced&&RAIL_GAPS.some(([gx,gy])=>at(action,gx,gy)))
  throw Error('先在 (3,5) 放一次性红石探测灯，再接通轨道。');
 if(s.kind==='rail_tnt'&&start&&type==='rail_claim'&&!e.detectedTnt)
  throw Error('先等一次性探测灯亮起，再打开经过的矿车。');
}
export function practiceCommand(session,action,now=session.now+gameDurationMs(400),actorId=session.playerId,guided=true){
 if(![session.playerId,session.peerId].includes(actorId))throw Error('请选择练习中的玩家。');
 const s=copySession(session);s.now=Math.max(s.now,now);
 const p=s.world.players[actorId],regionId=p.regionId,region=s.world.regions[regionId];
 const e=s.evidence,primary=actorId===s.playerId,start=primary&&regionId===s.startRegionId;
 if(primary&&guided)guideAction(s,action,p,regionId);
 if(action.type==='approach_zombie'){
  const zombie=s.kind==='armor'&&start&&p.status==='active'&&region.monsters.find(m=>m.id==='practice-zombie');
  const piece=(p.armor||[]).find(a=>a.equipped&&a.durability>0&&ARMOR[a.type].slot==='leggings');
  if(!zombie||!piece||!e.armorWorn)throw Error('先在防具面板确认已穿戴护腿，再接近僵尸。');
  zombie.nextAttackAt=s.now;
  tick(s.world,s.now);
  zombie.nextAttackAt=s.now+86400000;
  const old=session.world.players[actorId].armor.find(a=>a.id===piece.id);
  if(!e.armorProtected&&piece.durability<old.durability){
   e.armorTrialId=piece.id;e.armorProtected=true;
  }
  return {session:observe(s),message:piece.durability<old.durability?'护腿减轻了僵尸攻击，消耗 1 点耐久。':'僵尸发起攻击。检查护盾和护腿状态。'};
 }
 const duringWeb=start&&action.type==='configure_inventory'&&action.slots?.some(slot=>slot?.kind==='item'&&slot.id==='stone')&&p.webUntil>s.now;
 const previousBurn=p.burn,previousBucket=p.bucketContent,previousReceipt=p.chestReceipt;
 const tile=Number.isInteger(action.x)&&Number.isInteger(action.y)?region.tiles[action.y*region.size+action.x]:null;
 const recoverStone=tile?.deployment?.kind==='stone'&&e.stonePlaced;
 const beforeArmor=s.kind==='armor'?(p.armor||[]).map(piece=>({...piece})):[];
 const message=act(s.world,actorId,action,s.now);
 const {type,item}=action;
 if(start){
  if(type==='configure_inventory'&&action.slots?.some(slot=>slot?.kind==='item'&&slot.id==='stone'))e.stoneAssigned=true;
  if(type==='place'&&item==='stone'&&at(action,0,0)&&e.stoneAssigned)e.stonePlaced=true;
  if(type==='retrieve'&&at(action,0,0)&&recoverStone)e.stoneRetrieved=true;
  if(s.kind==='swamp'&&type==='mine'&&at(action,3,4)&&p.poisonSteps===2)e.poisoned=true;
  if(s.kind==='swamp'&&type==='mine'&&at(action,4,4)&&e.poisoned&&!p.poisonSteps)e.cured=true;
  if(type==='mine'&&at(action,4,4)&&s.kind==='mine')e.ironMined=true;
  if(type==='torch'&&at(action,4,4))e.torchPlaced=true;
  if(type==='scope'&&e.torchPlaced&&[[3,3],[4,3],[5,3]].some(([x,y])=>at(action,x,y)))e.scanned=true;
  if(type==='map'&&p.mapTarget)e.mapUsed=true;
  if(type==='mine'&&p.chestReceipt&&p.chestReceipt!==previousReceipt&&e.mapUsed)e.chestOpened=true;
  if(type==='place'&&item==='detector'&&at(action,2,4))e.detectorPlaced=true;
  if(s.kind==='fluid'&&type==='mine'&&at(action,3,3)&&p.burn)e.lavaMined=true;
  if(s.kind==='fluid'&&type==='mine'&&at(action,6,3)&&previousBurn&&!p.burn)e.fireExtinguished=true;
  if(s.kind==='fluid'&&type==='bucket'&&at(action,6,3)&&e.fireExtinguished&&!previousBucket&&p.bucketContent==='water')e.collectedWater=true;
  if(s.kind==='fluid'&&type==='bucket'&&at(action,3,3)&&e.collectedWater&&previousBucket==='water'&&p.inventory.obsidian>session.world.players[actorId].inventory.obsidian)e.madeObsidian=true;
  if(s.kind==='armor'&&type==='craft'&&!!ARMOR[item])e.armorCrafted=true;
  if(s.kind==='armor'&&type==='armor_equip'&&p.armor?.some(piece=>piece.id===action.armorId&&piece.equipped))e.armorWorn=true;
  if(s.kind==='armor'&&!e.armorProtected){
   const used=beforeArmor.find(old=>p.armor?.some(piece=>piece.id===old.id&&piece.durability<old.durability));
   if(used){e.armorTrialId=used.id;e.armorProtected=true;}
  }
  if(s.kind==='armor'&&type==='armor_repair'&&action.armorId===e.armorTrialId&&e.armorProtected)e.armorRepaired=true;
 }
 if(duringWeb)e.arrangedDuringWeb=true;
 s.journal.push({...clone(action),at:s.now,actorId,regionId});return {session:observe(s),message};
}
export function advancePractice(session,now){const s=copySession(session);s.now=Math.max(s.now,now);for(const p of Object.values(s.world.players))p.lastSeen=s.now;tick(s.world,s.now);return observe(s);}
export function recordPracticeObservation(session,kind){
 const s=copySession(session);
 if(kind==='sale'&&s.world.players[s.playerId].balanceEvents.some(e=>e.cause.startsWith('售出')))s.evidence.saleVerified=true;
 if(kind==='last_warning'&&s.kind==='last'&&session.state.warning.lastPick&&session.state.warning.bankruptRisk)s.evidence.readLastWarning=true;
 if(kind==='chest_receipt'&&s.kind==='chest'&&s.evidence.chestOpened)s.evidence.chestReviewed=true;
 if(kind==='armor_panel'&&s.kind==='armor'&&s.evidence.armorCrafted&&s.world.players[s.playerId].armor?.some(piece=>piece.equipped&&piece.durability>0))s.evidence.armorWorn=true;
 return observe(s);
}
export function practiceView(s,actorId=s.playerId){return view(s.world,actorId,s.now);}
export function practiceProgress(s){
 const p=s.world.players[s.playerId],r=s.world.regions[s.startRegionId],e=s.evidence,j=s.journal,n=r.railNetwork;
 const did=(type,predicate=()=>true)=>j.some(a=>a.type===type&&predicate(a)),step=(text,done,hint='')=>({text,done:!!done,hint});
 const activePieces=(p.armor||[]).filter(piece=>piece.equipped&&piece.durability>0);
 const trialPiece=p.armor?.find(piece=>piece.id===e.armorTrialId);
 switch(s.kind){
 case 'inventory':return [step('把石头放入一个快捷栏槽位',e.stoneAssigned,'在背包选中石头，再点一个快捷栏槽位。'),step('在 (1,1) 放一块石头',e.stonePlaced,'拿起石头点标记格。'),step('用镐子取回刚放的石头',e.stoneRetrieved,'切回镐子，再点同一格。')];
 case 'mine':return [step('用镐子开采 (5,5) 的铁矿',e.ironMined),step('开采 (6,5) 的金矿',r.tiles[45].dug,'比较两格留下的材料和开采收益。')];
 case 'torch':return [step('在 (5,5) 放火把',e.torchPlaced,'橙色表示周边有 3 个危险信号。'),step('拿望远镜侦察上方其中一个标记格',e.scanned,'侦察结果只对自己可见。')];
 case 'chest':return [step('拿起藏宝图并使用',e.mapUsed),step('切回镐子，开采 (5,5) 的藏宝格',e.chestOpened),step('查看收获后关闭宝箱面板',e.chestReviewed)];
 case 'armor':return [
  step('在工作台制作一件护具',e.armorCrafted,'四类护具分别应对玩家陷阱、爆炸与蛛网、普通怪物和岩浆。'),
  step('打开防具面板，确认护具已穿戴',e.armorWorn,'空槽会自动穿戴新护具。也可以在面板里换装。'),
  step('触发对应危险，消耗护具耐久',e.armorProtected,activePieces.length?activePieces.map(piece=>ARMOR_TRIALS[ARMOR[piece.type].slot].text).join('；'):'先穿戴一件护具，矿洞会标出适用的危险。'),
  step(trialPiece?`用同材质修补${ARMOR[trialPiece.type].name}`:'修补实际防护的护具',e.armorRepaired,'在防具面板选中刚受损的护具，点击修补。'),
 ];
 case 'swamp':return [step('开采 (4,5) 的剧毒陶罐',e.poisoned),step('开采 (5,5) 的睡莲沼泽解毒',e.cured,'解毒后在背包检查多出的两根木棍。')];
 case 'web':return [step('用镐子开采 (5,5) 的蛛网',e.webbed,'束缚时打开背包，将石头放入快捷栏任意槽位。'),step('束缚期间将石头放入快捷栏',e.arrangedDuringWeb),step('等待束缚解除',e.webbed&&p.webUntil<=s.now)];
 case 'cargo':return [step('用铁轨补齐三个标记缺口',!!n?.route),step('等待矿车自动进场',e.departed),step('观察矿车驶过常亮动力轨并离场',e.exited)];
 case 'rail_tnt':return [step('先放探测灯，再接通轨道',e.detectorBeforeRoute),step('观察探测灯亮起',e.detectedTnt),step('点击矿车触发 TNT 断轨',e.blast),step('修复断轨恢复通车',e.repaired)];
 case 'rail_fire':return [step('观察第一辆矿车从入口驶入',e.sawOriginalCart),step('用打火石烧毁 (4,6) 的动力铁轨',e.burnStopped,'线路断开后，正在行驶的矿车会撤下。'),step('在 (4,6) 的缺口铺一节普通铁轨',e.fireRepaired,'固定动力轨及原有供电会恢复。'),step('等待修复后发车，确认矿车驶出出口',e.fireExited)];
 case 'trade':return [step('卖家分别发布两种单价',new Set(j.filter(a=>a.type==='list').map(a=>a.price)).size>=2),step('买家购买他人挂单',did('purchase',a=>a.actorId===s.peerId)),step('切回卖家查看自动到账',e.saleVerified)];
 case 'last':return [step('点击 (5,5)，确认最后一镐的弹窗',e.readLastWarning,'余额 6.99 绿宝石，只剩 1 点镐子耐久。'),step('开采 (5,5)，体验耗尽结算',p.status==='settled'&&p.settlement?.reason==='镐子耗尽')];
 case 'craft':return [step('一次批量合成至少 5 把石镐',did('craft',a=>a.item==='stone_pickaxe'&&a.quantity>=5))];
 case 'recycle':return [step('在回收面板卖出 8 块浅层石头',j.filter(a=>a.type==='recycle'&&a.item==='stone'&&a.tier==='shallow').reduce((n,a)=>n+a.quantity,0)>=8),step('用浅层补给券兑换石镐',did('supply',a=>a.offerId==='shallow_stone'))];
 case 'fluid':return [step('开采 (4,4) 的岩浆，触发灼烧',e.lavaMined),step('开采 (7,4) 的水，扑灭灼烧',e.fireExtinguished),step('拿起空桶，在 (7,4) 收水',e.collectedWater),step('把水倒向 (4,4) 的岩浆，获得黑曜石',e.madeObsidian)];
 case 'portal':return [step('逐格放好 10 块门框',PORTAL_OUTLINE.every(q=>r.tiles[q.y*10+q.x].deployment?.kind==='obsidian'||r.tiles[q.y*10+q.x].portal)),step('成功点燃',r.portals.some(v=>v.active)),step('进入下界并返回',e.nether&&p.regionId===r.id)];
 case 'blast':return [step('开采触发苦力怕',did('mine')),step('击杀或等待一次爆炸结清',e.encounterResolved)];
 case 'regions':return [step('挖第一排 8 格发现珍珠',r.pearlCount>=1),step('前往新区再返回',did('travel',a=>a.regionId!==r.id)&&p.regionId===r.id)];
 case 'warden':return [step('第 8 格幽匿唤醒监守者',e.locked),step('击败监守者解除封锁',e.locked&&!r.locked)];
 case 'endgame':return [step('开启要塞末地之门',s.world.endGate.opened),step('进入末地',e.endEntered),step('击败末影龙并锁图',s.world.dragon.defeatedAt),step('完成屠龙后收尾并全员结算',s.world.status==='ended'&&!!s.world.dragon.defeatedAt)];
 case 'structures':return [step('完成一次真实结构交互',j.some(a=>['mine','torch','harvest','place','open_end'].includes(a.type)))];
 default:return [];
 }
}
