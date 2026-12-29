import {ARMOR} from '../../game/armor.mjs';
import {RECIPES} from '../../game/config.mjs';
import {practiceCommand,practiceProgress,PORTAL_OUTLINE,ARMOR_TRIALS,RAIL_GAPS,BURN_TRACK} from './practice-scenarios.mjs';

const cell=([x,y],expects='ore')=>({x,y,expects});
const cells=(points,expects)=>points.map(point=>cell(point,expects));
const coords=({x,y})=>[x,y];
const portalFrame=PORTAL_OUTLINE.map(coords);
const portalFloor=[[2,1],[2,2]];
const goal=(item,targets,show)=>({item,targets,show});
const recipe=id=>RECIPES.find(r=>r.id===id);
const keys=Object.keys(ARMOR);
const target=(region,{x,y})=>region.tiles.find(t=>t.x===x&&t.y===y);
const railKey=({x,y})=>x+':'+y;
const name=(x,y)=>`(${x+1},${y+1})`;

export function currentPracticeStep(session){
 return practiceProgress(session).findIndex(step=>!step.done);
}

export function practiceGuideStage(s,index=currentPracticeStep(s),actor=s.playerId){
 const p=s.world.players[s.playerId],r=s.world.regions[s.startRegionId],n=r.railNetwork,e=s.evidence,local=s.world.players[actor].regionId===r.id;
 if(index<0)return {};
 const armor=p.armor?.filter(piece=>piece.equipped&&piece.durability>0)||[];
 const applied=armor.map(piece=>ARMOR[piece.type].slot);
 const blast=n?.events.findLast(event=>event.type==='blast');
 const gaps=(blast?.destroyed||[]).filter(q=>!n.rails[railKey(q)]).map(coords);
 const grid=(item,points,expects)=>goal(item,cells(points,expects));
 const openTile=s.state.region.tiles.find(t=>!t.dug&&!t.bedrock&&!t.scene&&!t.portal);
 const mineNext=show=>({...grid('pick',openTile?[coords(openTile)]:[]),show,offsite:true});
 const stage=({
  inventory:()=>[{...goal('stone',[],'assign'),check:[cell([0,0],'empty')]},grid('stone',[[0,0]],'empty'),grid('pick',[[0,0]],'stone')][index],
  swamp:()=>grid('pick',[index===0?[3,4]:[4,4]]),
  mine:()=>grid('pick',[index===0?[4,4]:[5,4]]),
  torch:()=>index===0?grid('torch',[[4,4]],'empty'):grid('scope',[[3,3],[4,3],[5,3]],'ore'),
  chest:()=>[goal('map',[],'map'),grid('pick',[[4,4]]),{show:'chest'}][index],
  armor:()=>[
   {show:'armor-craft',recipes:keys},
   {show:'armor'},
   {...grid('pick',applied.filter(slot=>slot!=='leggings').map(slot=>coords(ARMOR_TRIALS[slot]))),show:applied.length?'armor-trial':'armor',zombie:applied.includes('leggings')},
   {show:'armor-repair',piece:p.armor?.find(piece=>piece.id===e.armorTrialId)},
  ][index],
  web:()=>[grid('pick',[[4,4]]),{show:'assign',expired:p.webUntil<=s.now},{show:'wait'}][index],
  cargo:()=>[
   {...grid('rail',RAIL_GAPS.filter(([x,y])=>!n.rails[x+':'+y]),'empty'),tracks:RAIL_GAPS},
   {show:'wait',route:true},
   {show:'wait',route:true},
  ][index],
  rail_tnt:()=>[
   e.detectorPlaced?{...grid('rail',RAIL_GAPS.filter(([x,y])=>!n.rails[x+':'+y]),'empty'),tracks:RAIL_GAPS,detector:true}:grid('detector',[[2,4]],'empty'),
   {show:'wait',route:true,detector:true},
   {show:'cart',route:true,cart:true},
   {...grid('rail',gaps,'empty'),tracks:blast?.destroyed.map(coords)},
  ][index],
  rail_fire:()=>[
   {show:'wait',route:true},
   {...grid('flint',[coords(BURN_TRACK)],'powered'),route:true},
   grid('rail',[coords(BURN_TRACK)],'socket'),
   {show:'wait',route:true},
  ][index],
  trade:()=>[{show:'list',price:s.journal.find(a=>a.type==='list'&&a.actorId===p.id)?.price},{show:'buy'},{show:'seller'}][index],
  last:()=>({...grid('pick',[[4,4]]),lastPick:true}),
  craft:()=>({show:'craft',recipes:['stone_pickaxe'],quantity:5}),
  recycle:()=>({show:index===0?'recycle':'supply'}),
  fluid:()=>[
   grid('pick',[[3,3]]),{...grid('pick',[[6,3]]),burn:true},
   {...grid('bucket',[[6,3]],'water'),bucket:null},
   {...grid('bucket',[[3,3]],'lava'),bucket:'water'},
  ][index],
  portal:()=>[
   {...grid('obsidian',portalFrame.filter(([x,y])=>target(r,{x,y})?.deployment?.kind!=='obsidian'),'empty'),check:cells(portalFloor,'empty')},
   {...grid('flint',[[2,1]],'empty'),check:cells(portalFrame,'obsidian').concat(cell([2,2],'empty'))},
   local?grid(null,[[2,1]],'portal'):{show:'return',offsite:true},
  ][index],
  regions:()=>index===0?grid('pick',Array.from({length:8},(_,x)=>[x,0]).filter(([x])=>!target(r,{x,y:0})?.dug)):{show:'travel',offsite:true},
  blast:()=>index===0?grid('pick',[[4,4]]):{show:'fuse'},
  warden:()=>index===0?grid('pick',[[4,4]]):{show:'warden'},
  endgame:()=>index<2?{show:'end-gate'}:index===2?{show:'dragon',offsite:true}:mineNext('cleanup'),
  structures:()=>mineNext('structure'),
 }[s.kind]||(()=>({})))()||{};
 return {...stage,index,local};
}

export function practiceGuideIssue(s,stage=practiceGuideStage(s),actor=s.playerId){
 if(stage.index==null)return null;
 const p=s.world.players[s.playerId],q=s.world.players[actor],r=s.world.regions[s.startRegionId],n=r.railNetwork;
 if(p.status!=='active')return {text:'矿工已经结算。恢复到本题最近可用的进度，再继续演练。'};
 if(p.settlementPending)return null;
 if(actor===s.playerId&&!stage.local&&!stage.offsite&&s.kind!=='trade')return {text:'当前目标在原练习矿区。先回到该矿区，再继续操作。',home:true};
 if(stage.expired)return {text:'蛛网已经解除。先恢复束缚刚触发时的状态。'};
 if(stage.lastPick&&(!s.state.warning.lastPick||!s.state.warning.bankruptRisk))return {text:'最后一镐需要只剩 1 点耐久、且余额低于 7 绿宝石。'};
 if(stage.burn&&!p.burn)return {text:'灼烧已经解除。先恢复岩浆伤害，才能演练水流灭火。'};
 if(Object.hasOwn(stage,'bucket')&&(p.bucketContent||null)!==stage.bucket)return {text:'铁桶内容与本步要求不同。先恢复到取水或倒水前的状态。'};
 if(stage.route&&!n?.route)return {text:'预定线路缺轨，请先恢复本段轨道。'};
 if(stage.tracks&&stage.tracks.some(([x,y])=>n?.rails[x+':'+y]?.auto===false&&!n.rails[x+':'+y].locked))return {text:'标记处有手动改向的轨道。先恢复自动铺设的起点。'};
 if(stage.detector&&(!n?.devices['2:4']||n.devices['2:4'].spent&&!n.devices['2:4'].lit))return {text:'教学探测灯已移除或提前用掉。先恢复探测灯和来车。'};
 if(stage.cart&&(!n?.cart||n.cart.claimed||n.devices['2:4']?.cartId!==n.cart.id))return {text:'本次检测的矿车已经离开。先恢复到探测灯亮起时。'};
 if(stage.show==='armor-trial'&&stage.zombie&&!r.monsters.some(m=>m.id==='practice-zombie')&&stage.targets.length===0)return {text:'演练用僵尸已离开。先恢复怪物，再演练护腿防护。'};
 if(stage.show==='armor-repair'){
  if(!stage.piece)return {text:'刚才承受伤害的护具已经不在背包里。'};
  if(stage.piece.durability<ARMOR[stage.piece.type].durability&&!p.inventory[ARMOR[stage.piece.type].material])return {text:'缺少修补这件护具的同材质物品。'};
 }
 if((stage.show==='list'&&q.id===p.id&&!p.inventory.coal)||(stage.show==='buy'&&!s.state.ownListings?.length))return {text:'演练的煤炭或挂单已经用完。先恢复可用的交易物资。'};
 if(stage.show==='recycle'&&!s.state.recycling.materials.some(entry=>entry.item==='stone'&&entry.tier==='shallow'&&entry.available>0))return {text:'浅层石头不足。先恢复本题的回收材料。'};
 if(stage.show==='supply'&&!s.state.recycling.offers.some(offer=>offer.id==='shallow_stone'&&offer.available>=1))return {text:'浅层补给券不足。先恢复兑换前的补给券。'};
 if(stage.show==='chest'&&!p.chestReceipt)return {text:'本题的收获记录已不在。先恢复开箱后的状态。'};
 if(stage.show==='end-gate'&&!r.portals.some(portal=>portal.type==='end'))return {text:'要塞传送门已失效。先恢复本题的门房。'};
 if(stage.show==='dragon'&&(!p.weapon||p.regionId===r.id))return {text:'末影龙演练需要人在末地并持有武器。先恢复战斗准备。'};
 if(stage.show==='travel'&&!s.state.regions.some(other=>other.id!==r.id&&other.dimension===r.dimension))return {text:'扩出的相邻矿区已不在。先恢复发现珍珠前的状态。'};
 if(stage.show==='armor'&&(!p.armor?.length||!s.state.self.armor.some(piece=>piece.durability>0)))return {text:'背包里的护具已耗尽。先恢复一件可穿戴的护具。'};
 if(stage.item==='pick'&&!s.state.self.tools.some(tool=>tool.usable))return {text:'当前没有可用于此处的镐子。先恢复本步工具。'};
 if(stage.recipes&&!stage.recipes.some(id=>{
  const def=recipe(id);
  return s.state.recipes.some(entry=>entry.id===id)&&Object.entries(def.costs).every(([key,n])=>(key==='emerald'?p.balance:s.state.self.craftingInventory[key]||0)>=n*(stage.quantity||1));
 }))return {text:'当前工作台缺少本步配方或材料。先恢复演练物资。'};
 const requirements=(stage.offsite?[]:stage.targets||[]).concat(stage.check||[]);
 if(['structure','cleanup'].includes(stage.show)&&!stage.targets.length)return {text:'这里没有可开采的矿格。先恢复到有矿石的场景。'};
 if(stage.item&&stage.item!=='pick'){
  const count=['rail','obsidian'].includes(stage.item)?Math.max(1,stage.targets.length):1;
  if((p.inventory[stage.item]||0)<count)return {text:'本步所需物品不足。先恢复教学物资。'};
 }
 for(const requirement of requirements){
  const t=target(r,requirement),k=railKey(requirement);
  if(!t)return {text:`目标格 ${name(requirement.x,requirement.y)} 已不存在。`};
  const occupied=t.deployment||t.torch||n?.rails[k]||n?.devices[k]||n?.blocks[k];
  const ok=({
   ore:!t.dug&&!t.bedrock&&!t.scene&&!t.lava&&!!t.outcome,
   empty:t.dug&&!t.bedrock&&!t.portal&&!t.lava&&!occupied&&(!t.scene||t.scene.allowsTools)&&!['water','lava','chest'].includes(t.revealed?.kind),
   stone:t.deployment?.kind==='stone'&&t.deployment.ownerId===p.id,
   obsidian:t.deployment?.kind==='obsidian',
   powered:n?.rails[k]?.kind==='powered_rail',
   socket:!!n?.burnedPoweredRails?.[k]&&!occupied&&!t.torch&&!t.deployment,
   water:t.dug&&t.revealed?.kind==='water',
   lava:t.dug&&(t.lava||t.revealed?.kind==='lava'),
   portal:t.portal&&r.portals.some(entry=>entry.id===t.portal&&entry.active&&!entry.collapsed),
  })[requirement.expects];
  if(!ok)return {text:occupied?`目标格 ${name(t.x,t.y)} 已被占用。先清理目标格，再继续。`:`目标格 ${name(t.x,t.y)} 的状态已改变。先恢复本步所需场景。`,cell:requirement};
 }
 return null;
}

/** All snapshots belong to the private practice world. Attempt real retrieval before rolling back. */
export function restorePracticeGuide(s,issue,checkpoints,actor=s.playerId){
 if(issue?.cell&&['empty','socket'].includes(issue.cell.expects)){
  try{
   const next=practiceCommand(s,{...issue.cell,type:'retrieve'},s.now,actor).session;
   return {session:next,message:'已回收当前目标格的占用物。'};
  }catch{/* Fixed scenery needs a checkpoint. */}
 }
 const index=currentPracticeStep(s);
 for(const checkpoint of checkpoints.filter(entry=>entry.index<=index).sort((a,b)=>b.index-a.index)){
  if(!practiceGuideIssue(checkpoint.session,undefined,checkpoint.actor))return {...checkpoint,session:structuredClone(checkpoint.session),message:`已恢复到第 ${checkpoint.index+1} 步的可用状态。`};
 }
 return null;
}
