/** Reproducible production-engine agent. Decisions receive only public view()
 * data. The ordinary simulation never reads unopened tile outcomes, adds cash,
 * replenishes durability or awards free inventory. Frontier scenarios explicitly
 * supply a previously explored route; they are not solo-progression runs.
 */
import {createWorld,join,act,tick,view,generateRegion} from '../../game/engine.mjs';
import {PICKS,BIOMES,ACHIEVEMENTS,START_BALANCE} from '../../game/config.mjs';
import {economyLayerKey,ECONOMY_POLICY,finalizeRewardPoints,LAYER_BENCHMARK_MINES} from '../../game/economy.mjs';

export const SIMULATION_TIME=Date.UTC(2026,11,3,10);
export const LAYERS=['shallow','middle','deep','nether','end'];
const key=tile=>`${tile.x}:${tile.y}`;
const available=tile=>!tile.dug&&!tile.bedrock&&!tile.scene;
const covered=(center,tile)=>Math.abs(center.x-tile.x)<=1&&Math.abs(center.y-tile.y)<=1;
const dangerous=tile=>!!tile.lava||tile.scan?.kind==='lava'||tile.scan?.kind==='tnt'||tile.scan?.secondaryTnt||tile.scan?.trap;
const layerOf=region=>economyLayerKey(region);
const tierOf=region=>region.dimension==='nether'?3:region.dimension==='end'||region.stratum==='deep'?2:region.stratum==='middle'?1:0;
const costOf=(tool,region)=>region.dimension==='overworld'&&region.stratum==='shallow'?1:tool.type==='stone_pickaxe'?4:['wood_pickaxe','copper_pickaxe'].includes(tool.type)?2:region.dimension==='nether'&&tool.type==='iron_pickaxe'?2:1;
const canUse=(tool,region,tile)=>tool.rawDurability>=costOf(tool,region)&&(tile?.outcrop?PICKS[tool.type].tier>=tile.outcrop.minTier:PICKS[tool.type].tier>=tierOf(region));
export const publicEndGateReady=gate=>!!gate&&(!!gate.opened||(gate.eyes||0)>=(gate.required||12)&&(gate.surveyedRegions||0)>=(gate.requiredRegions||0));
const rawInventory=state=>state.self?.inventory||{};
const rawTools=state=>state.self?.tools||[];

function randomGenerator(seed){let value=seed>>>0;return()=>{value=(Math.imul(value,1664525)+1013904223)>>>0;return value/4294967296;};}

/** Knowledge is based on the player's actual torch placements. Store only public
 * colour, neighbours visible at placement, and disclosed scan/reveal fields.
 */
export function rememberTorches(region,knowledge){
 for(const tile of region.tiles){
  if(!tile.torch)continue;
  const id=`${region.id}:${key(tile)}:${tile.torch.placedAt}`;
  if(knowledge.has(id))continue;
  const upper={green:0,yellow:2,orange:4,red:6,black:8}[tile.torch.level]??8;
  const lower={green:0,yellow:1,orange:3,red:5,black:7}[tile.torch.level]??0;
  knowledge.set(id,{regionId:region.id,upper,lower,cells:region.tiles.filter(other=>available(other)&&covered(tile,other)).map(key)});
 }
}

function publicRiskAssessments(region,knowledge){
 rememberTorches(region,knowledge);
 const byKey=new Map(region.tiles.map(tile=>[key(tile),tile]));
 const constraints=[...knowledge.values()].filter(observation=>observation.regionId===region.id).map(observation=>{
  const members=observation.cells.map(id=>byKey.get(id)).filter(Boolean),revealedTnt=members.filter(other=>other.dug&&(other.revealed?.eventType==='tnt'||other.revealed?.historicalEvent==='tnt')).length;
  const remaining=members.filter(available).length,upper=Math.max(0,observation.upper-revealedTnt);
  return {cells:new Set(observation.cells),safe:upper===0,upper:remaining?Math.min(1,upper/remaining):0,lower:remaining?Math.max(0,(observation.lower||0)-revealedTnt)/remaining:0};
 });
 const assessments=new Map();
 for(const tile of region.tiles.filter(available)){
  let risk=.36,lowerRisk=0,proof=false;
  for(const constraint of constraints){
   if(!constraint.cells.has(key(tile)))continue;
   lowerRisk=Math.max(lowerRisk,constraint.lower);
   if(constraint.safe)proof=true;
   risk=Math.min(risk,constraint.upper);
  }
  if(tile.scan&&!dangerous(tile))proof=true;
  risk=proof?0:Math.max(risk,lowerRisk);
  assessments.set(key(tile),{risk,proof,highRisk:!proof&&risk>=.5});
 }
 return assessments;
}

export function choosePublicCell(state,{strategy='screened',knowledge=new Map(),random=Math.random,prefer=[]}={}){
 const region=state.region,tools=rawTools(state);
 let cells=region.tiles.filter(tile=>available(tile)&&tools.some(tool=>canUse(tool,region,tile)));
 if(strategy==='blind')return cells.length?cells[Math.floor(random()*cells.length)]:null;
 const assessments=publicRiskAssessments(region,knowledge);
 cells=cells.filter(tile=>!dangerous(tile)&&!assessments.get(key(tile))?.highRisk);
 if(!cells.length)return null;
 const preference=new Set(prefer.map(key)),scores=[];
 for(const tile of cells){
  const {risk,proof}=assessments.get(key(tile));
  const frontier=region.tiles.filter(other=>other.dug&&covered(tile,other)).length;
  scores.push({tile,score:(proof?-10:risk*10)+(preference.size&&!preference.has(key(tile))?30:0)-(tile.outcrop?.kind==='ancient_debris'?.2:tile.outcrop?.kind?1:0)-frontier*.015+random()*.01});
 }
 scores.sort((a,b)=>a.score-b.score);return scores[0].tile;
}

function torchAnchor(state,knowledge){
 const region=state.region,unknown=region.tiles.filter(available),observed=new Set([...knowledge.values()].filter(observation=>observation.regionId===region.id).flatMap(observation=>observation.cells));
 const anchors=region.tiles.filter(tile=>tile.dug&&!tile.bedrock&&!tile.portal&&!tile.torch&&!tile.deployment&&!tile.lava&&!tile.scene&& !['water','lava','swamp','chest'].includes(tile.revealed?.kind));
 return anchors.map(tile=>({tile,score:unknown.filter(other=>covered(tile,other)).reduce((sum,other)=>sum+(observed.has(key(other))?.05:1),0)})).filter(entry=>entry.score>=1).sort((a,b)=>b.score-a.score)[0]?.tile;
}

function prepareFrontier(world,layer,now,sample){
 if(layer==='shallow')return;
 // Other players' explored geography is a fixture. No claim is made that this
 // miner paid their portal costs or collected their End eyes. All of this
 // miner's subsequent tools, shields, crafting and purchases are charged.
 const depth=layer==='middle'?1:3,dimension=['nether','end'].includes(layer)?layer:'overworld';
 for(let gy=1;gy<=depth;gy++)generateRegion(world,{gx:0,gy,depth:gy,forceStructure:false,forceStratum:gy<3?'middle':'deep',...(gy===depth&&dimension==='overworld'?{forceBiome:BIOMES[layer][sample%BIOMES[layer].length]}:{})},now);
 if(dimension==='overworld'){
  const selected=Object.values(world.regions).find(region=>region.dimension==='overworld'&&region.gx===0&&region.gy===depth);
  return selected.id;
 }
 const region=generateRegion(world,{dimension,gx:0,gy:0,depth:3,forceStructure:false,forceBiome:BIOMES[layer][sample%BIOMES[layer].length]},now);
 // A public, already built entry mirrors joining a team that unlocked it.
 const entrance=Object.values(world.regions).find(candidate=>candidate.dimension==='overworld'&&candidate.gy===3&&candidate.gx===0);
 const portal={id:'shared-frontier-entry',type:dimension==='end'?'end':'nether',x:0,y:0,width:3,height:4,active:true,collapsed:false,uses:0,capacity:4,targetRegionId:region.id,ownerId:'shared-builders',ownerName:'先遣隊',visitors:[],obsidian:10,createdAt:now};
 entrance.portals.push(portal);world.netherUnlocked=true;
 if(dimension==='end'){world.endUnlocked=true;world.endRegionId=region.id;world.endGate.opened=true;world.endGate.legacy=true;}
 return entrance.id;
}

export function runMiner({seed=271,sample=0,targetLayer='shallow',strategy='screened',mode='solo',opportunities=LAYER_BENCHMARK_MINES[targetLayer],maxActions=12000,maxMines=900,sharedWorld=null,playerId='miner',startTime=SIMULATION_TIME,finalize=true,settleOnFinish=true}={}){
 const world=sharedWorld||createWorld({id:`v271-${mode}-${targetLayer}-${sample}`,seed,now:startTime});
 world.economyPolicyVersion='2.7.1';
 if(mode==='frontier')for(const achievement of ACHIEVEMENTS)world.firsts[achievement.id]='shared-frontier-builders';
 const entranceId=mode==='frontier'?prepareFrontier(world,targetLayer,SIMULATION_TIME,sample):null;
 const player=join(world,{id:playerId,name:`${strategy==='blind'?'盲挖':'排查'}測試${playerId}`.slice(0,16)},startTime);
 let pendingFrontier=entranceId,now=startTime,state=view(world,player.id,now),actions=0,opened=0,layerOpened=0,expenses=0,torchPlacements=0,scopeUses=0,purchasedTools=0,craftedTools=0,recycledTools=0,recycledBlocks=0;
 const random=randomGenerator(seed^0xaabbccdd),knowledge=new Map(),actionCounts={},errors=[],regionCounts={},reached=new Set(['shallow']);
 const refresh=()=>state=view(world,player.id,now);
 const perform=(action,{quiet=false}={})=>{
  if(actions>=maxActions||state.self?.status!=='active')return false;
  now=Math.max(now+100,(state.self?.webUntil||0)+100);player.lastSeen=now;
  const before=state.self.balance;
  try{act(world,player.id,action,now);actions++;actionCounts[action.type]=(actionCounts[action.type]||0)+1;refresh();if(['buy','weapon','enchant'].includes(action.type))expenses+=Math.max(0,before-state.self.balance);return true;}
  catch(error){if(!quiet&&errors.length<8)errors.push({type:action.type,message:error.message});refresh();return false;}
 };
 const hasRecipe=item=>state.recipes?.find(recipe=>recipe.id===item&&recipe.unlocked!==false);
 const canCraft=item=>{const recipe=hasRecipe(item);return !!recipe&&Object.entries(recipe.costs).every(([id,count])=>PICKS[id]?rawTools(state).filter(tool=>tool.type===id).length>=count:(rawInventory(state)[id]||0)>=count);};
 const craft=item=>canCraft(item)&&perform({type:'craft',item,quantity:1},{quiet:true});
 const activeTool=()=>rawTools(state).find(tool=>tool.id===state.self.equippedToolId);
 const ensureTool=()=>{
  const region=state.region,assessment=strategy==='screened'?publicRiskAssessments(region,knowledge):null,usableCells=region.tiles.filter(tile=>available(tile)&&(strategy==='blind'||!dangerous(tile)&&!assessment.get(key(tile))?.highRisk)),candidates=rawTools(state).filter(tool=>usableCells.some(tile=>canUse(tool,region,tile)));
  const needsReserve=world.refinedExpedition&&rawTools(state).length===1&&candidates.length===1&&
   candidates[0].rawDurability<=costOf(candidates[0],region);
  if(candidates.length&&!needsReserve){
   const current=activeTool();if(current&&candidates.some(tool=>tool.id===current.id))return true;
   candidates.sort((a,b)=>PICKS[a.type].tier-PICKS[b.type].tier);return perform({type:'equip',toolId:candidates[0].id});
  }
  const preferred=region.dimension==='nether'?['diamond_pickaxe','gold_pickaxe','iron_pickaxe','wood_pickaxe']:region.dimension==='end'||region.stratum==='deep'?['iron_pickaxe','copper_pickaxe','diamond_pickaxe']:region.stratum==='middle'?['iron_pickaxe','copper_pickaxe','stone_pickaxe']:['stone_pickaxe','wood_pickaxe','iron_pickaxe','copper_pickaxe'];
  const usableType=type=>usableCells.some(tile=>canUse({type,rawDurability:PICKS[type].durability},region,tile));
  const recycling=state.recycling||state.self?.recycling;
  if(recycling){
   for(const material of recycling.materials||[])if(material.available>0&&perform({type:'recycle',item:material.item,tier:material.tier,quantity:material.available},{quiet:true}))recycledBlocks+=material.available;
   const refreshed=state.recycling||state.self?.recycling;
   const offers=(refreshed?.offers||[]).filter(offer=>preferred.includes(offer.item)&&usableType(offer.item)&&offer.unlocked!==false&&offer.available>0&&offer.affordable!==false);
   for(const offer of offers)if(perform({type:'supply',offerId:offer.id,quantity:1},{quiet:true})){recycledTools++;return true;}
  }
  for(const type of preferred.filter(usableType))if(craft(type)){craftedTools++;return true;}
  const products=(state.catalog||[]).filter(product=>product.system&&preferred.includes(product.id)&&usableType(product.id)&&product.price<state.self.balance).sort((a,b)=>(a.price/Math.max(1,PICKS[a.id].durability/costOf({type:a.id},region)))-(b.price/Math.max(1,PICKS[b.id].durability/costOf({type:b.id},region))));
  for(const product of products)if(perform({type:'buy',item:product.id,quantity:1},{quiet:true})){purchasedTools++;return true;}
  return false;
 };
 const protectFuse=()=>{
  if(!state.events?.some(event=>event.status==='fusing'&&event.targetsSelf))return;
  if(state.self.shield>0)return;
  if(!(rawInventory(state).shield>0))craft('shield');
  if(rawInventory(state).shield>0)perform({type:'shield',quantity:1},{quiet:true});
 };
 const scout=()=>{
  if(strategy!=='screened')return;
  const anchor=torchAnchor(state,knowledge);if(!anchor)return;
  if(!(rawInventory(state).torch>0)){
   const previous=state.region.tiles.find(tile=>tile.torch?.canRetrieve);
   if(previous)perform({type:'retrieve',x:previous.x,y:previous.y},{quiet:true});
   else craft('torch');
  }
  if(rawInventory(state).torch>0&&perform({type:'torch',x:anchor.x,y:anchor.y},{quiet:true})){torchPlacements++;rememberTorches(state.region,knowledge);}
 };
 const waterWork=()=>{
  if(strategy!=='screened')return;
  const waters=state.region.tiles.filter(tile=>tile.dug&&tile.revealed?.kind==='water'&&!tile.lava&&!tile.portal&&!tile.scene&&!tile.torch&&!tile.deployment);
  const lavas=state.region.tiles.filter(tile=>tile.lava&&!tile.scene&&!tile.portal&&!tile.torch&&!tile.deployment).sort((a,b)=>Number(b.dug)-Number(a.dug));
  if(!waters.length&&!lavas.length)return;
  if(!(rawInventory(state).bucket>0))craft('bucket');
  if(!(rawInventory(state).bucket>0))return;
  if(!state.self.bucketContent&&waters.length)perform({type:'bucket',x:waters[0].x,y:waters[0].y},{quiet:true});
  if(state.self.bucketContent==='water'&&lavas.length)perform({type:'bucket',x:lavas[0].x,y:lavas[0].y},{quiet:true});
  if(state.self.bucketContent==='water'&&state.self.burn){const empty=state.region.tiles.find(tile=>tile.dug&&!tile.bedrock&&!tile.scene&&!tile.lava&&!tile.portal&&!tile.torch&&!tile.deployment&&!['water','lava','swamp','chest'].includes(tile.revealed?.kind));if(empty)perform({type:'bucket',x:empty.x,y:empty.y},{quiet:true});}
 };
 const chooseRegion=({leaveCurrent=false}={})=>{
  const current=state.region,goalIndex=LAYERS.indexOf(targetLayer),currentDimension=current.dimension;
  const canPrepare=region=>tierOf(region)<2||rawTools(state).some(tool=>PICKS[tool.type].tier>=tierOf(region))||['iron_pickaxe','copper_pickaxe','diamond_pickaxe'].some(item=>PICKS[item].tier>=tierOf(region)&&canCraft(item));
  const possibleTypes=Object.keys(PICKS).filter(item=>canCraft(item)||(state.catalog||[]).some(product=>product.system&&product.id===item&&product.price<state.self.balance));
  const possibilities=state.worldRegions.filter(region=>{
   if(region.dimension!==currentDimension||region.locked||!canPrepare(region)||leaveCurrent&&region.id===current.id)return false;
   if(strategy==='blind')return region.tiles.some(tile=>available(tile));
   const assessments=publicRiskAssessments(region,knowledge);
   return region.tiles.some(tile=>available(tile)&&!dangerous(tile)&&!assessments.get(key(tile))?.highRisk&&(rawTools(state).some(tool=>canUse(tool,region,tile))||possibleTypes.some(type=>canUse({type,rawDurability:PICKS[type].durability},region,tile))));
  });
  const score=region=>{
   const rank=LAYERS.indexOf(layerOf(region)),atGoal=rank===goalIndex;
   if(currentDimension==='overworld'&&rank>Math.min(2,goalIndex))return -1e6;
   if(mode==='frontier'&&!(strategy==='screened'&&pendingFrontier)&&layerOf(region)!==targetLayer&&region.id!==current.id)return -1e6;
   return (atGoal?100:rank*25)+(region.pearlCount===0?10:0)-region.dug*.02+(region.id===current.id?3:0);
  };
  possibilities.sort((a,b)=>score(b)-score(a));
  const best=possibilities[0];
  if(best&&best.id!==current.id&&score(best)>-1e5)return perform({type:'travel',regionId:best.id},{quiet:true});
  return false;
 };
 const portalWork=()=>{
  if(LAYERS.indexOf(targetLayer)<3||state.region.dimension!=='overworld')return null;
  if(targetLayer==='end'&&publicEndGateReady(state.world.endGate)){
   if(!rawTools(state).some(tool=>PICKS[tool.type].tier>=2)){for(const item of ['iron_pickaxe','copper_pickaxe'])if(craft(item)){craftedTools++;break;}}
   if(!rawTools(state).some(tool=>PICKS[tool.type].tier>=2))return null;
   const stronghold=state.worldRegions.find(region=>region.structure?.id==='stronghold'&&region.portals.some(portal=>portal.type==='end'));
   if(stronghold){if(stronghold.id!==state.region.id)perform({type:'travel',regionId:stronghold.id},{quiet:true});const portal=state.region.portals.find(portal=>portal.type==='end');if(portal&&!portal.active)perform({type:'open_end',portalId:portal.id},{quiet:true});const ready=state.region.portals.find(portal=>portal.type==='end'&&portal.active);if(ready&&perform({type:'enter',portalId:ready.id},{quiet:true}))return [];}
  }
  const existing=state.worldRegions.find(region=>region.portals.some(portal=>portal.type==='nether'&&portal.active&&!portal.alreadyUsed&&!portal.collapsed));
  if(existing){if(!rawTools(state).some(tool=>PICKS[tool.type].tier>=3)){if(craft('iron_pickaxe'))craftedTools++;else return null;}if(existing.id!==state.region.id)perform({type:'travel',regionId:existing.id},{quiet:true});const portal=state.region.portals.find(portal=>portal.type==='nether'&&portal.active&&!portal.alreadyUsed&&!portal.collapsed);if(portal&&perform({type:'enter',portalId:portal.id},{quiet:true}))return [];}
  if(state.region.depth<3||(rawInventory(state).obsidian||0)<10)return null;
  if(!(rawInventory(state).flint>0))craft('flint');
  if(!(rawInventory(state).flint>0))return null;
  const region=state.region,rectangles=[];
  for(let y=0;y<=region.size-4;y++)for(let x=0;x<=region.size-3;x++){
   const cells=region.tiles.filter(tile=>tile.x>=x&&tile.x<x+3&&tile.y>=y&&tile.y<y+4);
   if(cells.some(tile=>tile.bedrock||tile.scene||tile.portal||tile.lava||tile.deployment||tile.cart||['water','lava','swamp','chest'].includes(tile.revealed?.kind)))continue;
   rectangles.push({x,y,cells,missing:cells.filter(tile=>!tile.dug).length});
  }
  rectangles.sort((a,b)=>a.missing-b.missing);const rectangle=rectangles[0];if(!rectangle)return null;
  if(rectangle.missing)return rectangle.cells.filter(available);
  for(const tile of rectangle.cells)if(tile.torch?.canRetrieve)perform({type:'retrieve',x:tile.x,y:tile.y},{quiet:true});
  if(perform({type:'portal',x:rectangle.x,y:rectangle.y,width:3,height:4},{quiet:true})){
   const portal=state.region.portals.find(portal=>portal.type==='nether'&&!portal.active);
   if(portal&&perform({type:'ignite',portalId:portal.id},{quiet:true}))perform({type:'enter',portalId:portal.id},{quiet:true});
  }
  return [];
 };
 if(entranceId){
  if(['deep','nether','end'].includes(targetLayer)){const middle=state.worldRegions.find(region=>region.dimension==='overworld'&&region.depth===1);if(middle)perform({type:'travel',regionId:middle.id});}
  else {perform({type:'travel',regionId:entranceId});pendingFrontier=null;}
 }
 while(state.self.status==='active'&&actions<maxActions&&opened<maxMines){
  if(pendingFrontier){
   const needed=targetLayer==='nether'?3:2;
   const ready=()=>rawTools(state).filter(tool=>PICKS[tool.type].tier>=needed).reduce((total,tool)=>total+tool.rawDurability,0)>=6;
   if(!ready()){for(const type of ['iron_pickaxe','copper_pickaxe'])if(PICKS[type].tier>=needed&&craft(type)){craftedTools++;break;}}
   if(ready()){perform({type:'travel',regionId:pendingFrontier});if(['nether','end'].includes(targetLayer))perform({type:'enter',portalId:'shared-frontier-entry'});pendingFrontier=null;}
  }
  const currentLayer=layerOf(state.region);reached.add(currentLayer);
  if(layerOpened>=opportunities)break;
  if(mode==='solo'){
   if(state.region.dimension==='nether'&&targetLayer==='end'&&publicEndGateReady(state.world.endGate)){perform({type:'return'},{quiet:true});continue;}
   const beforeRegion=state.region.id,preferredCells=portalWork();
   if(beforeRegion!==state.region.id)continue;
   if(!preferredCells?.length)chooseRegion();
  }
  if(mode==='frontier'&&strategy==='screened'&&!pendingFrontier)chooseRegion();
  if(!ensureTool())break;
  waterWork();scout();
  if(strategy==='screened'&&state.self.shield<1&&(rawInventory(state).iron||0)>=4&&(rawInventory(state).stick||0)>=3)craft('shield');
  if(strategy==='screened'&&state.self.canEnchant){for(const id of ['blast_guard','lava_guard','fire_resistance','fortune']){const enchant=state.enchantments?.find(item=>item.id===id);if(enchant&&!state.self.enchants[id]&&state.self.balance>enchant.price+2000&&Object.entries(enchant.costs).every(([item,n])=>(rawInventory(state)[item]||0)>=n))perform({type:'enchant',key:id},{quiet:true});}}
  let preferred=[];
  const regionBeforePortal=state.region.id;
  if(mode==='solo')preferred=portalWork()||[];
  if(regionBeforePortal!==state.region.id)continue;
  let cell=choosePublicCell(state,{strategy,knowledge,random,prefer:preferred});
  if(!cell){if(chooseRegion({leaveCurrent:strategy==='screened'}))continue;break;}
  const tool=rawTools(state).filter(tool=>canUse(tool,state.region,cell)).sort((a,b)=>PICKS[a.type].tier-PICKS[b.type].tier)[0];
  if(tool&&tool.id!==state.self.equippedToolId)perform({type:'equip',toolId:tool.id});
  if(strategy==='screened'){
   for(let attempt=0;attempt<3&&cell&&!cell.scan;attempt++){
    if(!(rawInventory(state).scope>0))craft('scope');
    if(!(rawInventory(state).scope>0)||!perform({type:'scope',x:cell.x,y:cell.y},{quiet:true}))break;
    scopeUses++;cell=choosePublicCell(state,{strategy,knowledge,random,prefer:preferred});
   }
   if(!cell)continue;
  }
  const finalTool=rawTools(state).filter(tool=>canUse(tool,state.region,cell)).sort((a,b)=>PICKS[a.type].tier-PICKS[b.type].tier)[0];
  if(finalTool&&finalTool.id!==state.self.equippedToolId)perform({type:'equip',toolId:finalTool.id});
  now=Math.max(now+600,state.self.mineReadyAt||0,(state.self.webUntil||0)+100);player.lastSeen=now;
  const regionId=state.region.id,atLayer=layerOf(state.region);
  if(!perform({type:'mine',x:cell.x,y:cell.y,confirm:true}))break;
  opened++;regionCounts[regionId]=(regionCounts[regionId]||0)+1;if(atLayer===targetLayer)layerOpened++;
  protectFuse();now+=3100;player.lastSeen=now;tick(world,now);refresh();
 }
 if(settleOnFinish&&state.self.status==='active')perform({type:'settle',confirm:true});
 now+=5000;tick(world,now);if(finalize)finalizeRewardPoints(world,now);refresh();
 const record=player.settlement,final=record?.amount??player.balance,points=record?.rewardPoints??(record?.mined>=ECONOMY_POLICY.minMined?final:0);
 return {seed,strategy,mode,targetLayer,opportunities,startingBalance:START_BALANCE,opened,layerOpened,reached:[...reached],final,points,completed:layerOpened>=opportunities,bankrupt:final===0,thresholdReached:points>=ECONOMY_POLICY.monthlyPassThreshold,totalEarned:player.totalEarned,totalLost:player.totalLost,expenses,actions,actionCounts,endedAt:now,minutes:(now-startTime)/60000,torchPlacements,scopeUses,craftedTools,purchasedTools,recycledTools,recycledBlocks,regionsMined:Object.keys(regionCounts).length,netherEyes:world.endGate?.eyes||0,errors};
}

/** A sequence of real recruits shares discovered routes, constructed portals and
 * contributed eyes. No ghost builder or prefunded route is supplied. Every
 * contributor has a separate normal wallet and finite starter equipment; previous
 * settlements remain part of the team accounting, including bankrupt attempts.
 */
export function runSharedExpedition({seed=271,sample=0,recruits=4,strategy='screened',opportunities=LAYER_BENCHMARK_MINES.end,maxMines=900}={}){
 const world=createWorld({id:`v271-shared-${sample}`,seed,now:SIMULATION_TIME});
 const runs=[];let startTime=SIMULATION_TIME;
 for(let index=0;index<recruits;index++){
  const assigned=strategy==='mixed'?(index%2?'screened':'blind'):strategy;
  const result=runMiner({seed:seed+index*3571,sample,targetLayer:'end',strategy:assigned,mode:'solo',opportunities,maxMines,sharedWorld:world,playerId:`recruit-${index}`,startTime,finalize:false});
  runs.push(result);startTime=result.endedAt+1000;
 }
 tick(world,world.endsAt+1);
 return {seed,sample,strategy,recruits,reachedNether:runs.filter(run=>run.reached.includes('nether')).length,reachedEnd:runs.filter(run=>run.reached.includes('end')).length,completeEnd:runs.filter(run=>run.completed).length,netherEyes:world.endGate?.eyes||0,endGateOpened:!!world.endGate?.opened,endRegions:Object.values(world.regions).filter(region=>region.dimension==='end').length,portalsBuilt:Object.values(world.regions).reduce((total,region)=>total+region.portals.filter(portal=>portal.type==='nether').length,0),totalMined:runs.reduce((total,run)=>total+run.opened,0),totalStartingBalance:runs.reduce((total,run)=>total+run.startingBalance,0),totalEarned:runs.reduce((total,run)=>total+run.totalEarned,0),totalLost:runs.reduce((total,run)=>total+run.totalLost,0),totalCashEquipmentCost:runs.reduce((total,run)=>total+run.expenses,0),totalSettlement:world.settlements.reduce((total,record)=>total+record.amount,0),settlements:world.settlements,runs};
}
