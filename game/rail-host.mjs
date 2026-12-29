import {createRailState,defaultRailLayout,applyRailAction,advanceRail,publicRail,key} from './rail-network.mjs';
/** Return explicit new-region floor cells. Avoid legacy automatic junctions,
 * legacy natural cart spawns, and any ore reward for the pre-dug floor. */
export function mineshaftFloorPlan(size){
 const railNetwork=createRailState(size),cells=[];const seen=new Set();
 const push=(x,y,kind)=>{const k=key(x,y);if(seen.has(k))return;seen.add(k);cells.push({x,y,scene:{kind,floor:'oak_planks',protected:false,allowsTools:true},dug:true,loot:false});};
 for(const {x,y}of defaultRailLayout(size).path)push(x,y,'walkway');
 installPoweredRails(railNetwork);
 return {railNetwork,cells};
}
export function installPoweredRails(network){
 if(network.version>=3)return;
 for(const id of ['3:5',key(network.size-4,network.size-3)]){
  const rail=network.rails[id];
  if(!rail?.natural||!['NS','EW'].includes(rail.shape))continue;
  rail.kind='powered_rail';
  const point=network.route?.find(tile=>key(tile.x,tile.y)===id);
  if(point)point.kind=rail.kind;
 }
 network.version=3;
}
export function railOverlay(region,x,y){
 const s=region.railNetwork;if(!s)return null;
 const k=key(x,y);
 if(s.rails[k])return {type:'rail',value:s.rails[k]};
 if(s.devices[k])return {type:'detector',value:s.devices[k]};
 if(s.blocks[k])return {type:'block',value:s.blocks[k]};
 const gate=[s.entry,s.exit].find(p=>p.x===x&&p.y===y);
 return gate?{type:'gate',value:gate}:null;
}
export function freeFloor(t){
 const scene=t.scene;
 return !t.deployment&&!t.torch&&!t.portal&&!t.lava&&!t.trap&&
  !['water','lava','swamp','chest'].includes(t.revealed?.kind)&&
  (!scene||scene.allowsTools&&!scene.protected&&!scene.renewable&&!scene.decoration&&
   ['walkway','trial_walkway','hall','library','geode_shell','dungeon_wall','ruin_path','ancient_path'].includes(scene.kind));
}
export function hostTileFree(region,x,y){if(!Number.isInteger(x)||!Number.isInteger(y)||x<0||y<0||x>=region.size||y>=region.size||region.locked)return false;const t=region.tiles?.[y*region.size+x];return !!t&&t.dug&&!t.bedrock&&freeFloor(t);}
/** Copy-before-commit. Use host's existing authoritative player/region, RNG,
 * inventory mutation functions, and damage policy; never take p from client. */
export function prepareRailCommand(region,player,action,now,random){
 if(!region.railNetwork)throw new Error('此礦區未啟用新版鐵道');if(region.locked||player.status!=='active'||player.settlementPending)throw new Error('此時不能操作鐵道');if(typeof random!=='function')throw new Error('必須傳入服務端 RNG');
 const railNetwork=structuredClone(region.railNetwork),actor={id:player.id,name:player.name,inventory:structuredClone(player.inventory)};let penalty=null,haul=null;
 const message=applyRailAction(railNetwork,actor,action,now,{random,canPlace:(x,y)=>hostTileFree(region,x,y),onReward:reward=>{haul=reward;},onPenalty:e=>{penalty={x:e.x,y:e.y,cartId:e.cartId,now:e.now,playerId:player.id};}});
 const delta=Object.fromEntries([...new Set([...Object.keys(player.inventory),...Object.keys(actor.inventory)])].map(k=>[k,(actor.inventory[k]||0)-(player.inventory[k]||0)]).filter(([,v])=>v!==0));
 return {railNetwork,inventoryDelta:delta,penalty,haul,message};
}
export function advanceHostRail(region,now,random){if(region.railNetwork&&(region.railNetwork.cart||region.railNetwork.nextDepartureAt!==null)){if(typeof random!=='function')throw new Error('需要服務端 RNG');advanceRail(region.railNetwork,now,random);}}
export function safeHostRail(region){return region.railNetwork?publicRail(region.railNetwork):null;}
