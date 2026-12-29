export const MAX_PICKUPS = 5;
export const PICKUP_DURATION = 5200;

/** Use committed state and the reveal's credited amount, including when mining settles the player. */
export function actionPickups(before,after,action){
 const prior=before?.self,next=after?.self;
 if(!prior||!next||prior.id!==next.id||before.world?.id!==after.world?.id)return [];
 const mining=action.type==='mine';
 const recovery=action.type==='retrieve'||action.type==='bucket'||action.type==='harvest'||action.type==='rail_claim'||
  action.type==='cart'&&['unload','recover'].includes(action.mode);
 if(!mining&&!recovery)return [];
 const amounts=new Map();
 const add=(item,amount)=>{
  if(item&&Number.isFinite(amount)&&amount>0)amounts.set(item,(amounts.get(item)||0)+amount);
 };
 if(action.type==='rail_claim'&&next.chestReceipt?.source==='cart'&&next.chestReceipt.at!==prior.chestReceipt?.at)add('emerald',next.chestReceipt.emeralds);
 if(mining){
  if(before.region.id!==after.region.id)return [];
  const matches=tile=>tile.x===action.x&&tile.y===action.y;
  const tile=after.region.tiles.find(matches),collection=tile?.revealed?.collection;
  if(before.region.tiles.find(matches)?.dug!==false||!tile?.dug||!collection?.claimed)return [];
  add('emerald',collection.rewardAmount);
  if(collection.bonusPearl)add('pearl',1);
  const bonuses=collection.bonusItems||[];
  if(bonuses.some(item=>item.kind==='ender_eye'&&item.contributed))add('ender_eye',1);
  if(next.status!=='settled'){
   if(collection.rewardKind==='shield')add('shield',collection.rewardQuantity);
   for(const bonus of bonuses)if(bonus.kind==='shield')add('shield',bonus.quantity);
  }
  if(next.status==='settled'){
   add(collection.material,collection.quantity);
   if(!['emerald','ender_eye','pearl'].includes(collection.rewardKind))add(collection.rewardKind,collection.rewardQuantity);
   for(const bonus of collection.bonusItems||[])if(!bonus.contributed)add(bonus.kind,bonus.quantity);
   const receipt=tile.revealed.kind==='chest'&&prior.chestReceipt?.at!==next.chestReceipt?.at?next.chestReceipt:null;
   for(const [item,quantity]of Object.entries(receipt?.items||{}))add(item,quantity);
  }
 }
 for(const [item,count]of Object.entries(next.inventory||{})){
  if(!['emerald','ender_eye','pearl'].includes(item))add(item,count-(prior.inventory?.[item]||0));
 }
 const toolIds=new Set((prior.tools||[]).map(tool=>tool.id));
 for(const tool of next.tools||[])if(!toolIds.has(tool.id))add(tool.type,1);
 return [...amounts].slice(0,MAX_PICKUPS).map(([item,amount])=>({item,amount}));
}
