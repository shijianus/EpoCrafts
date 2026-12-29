export function pearlSchedule(region){
 const cap=region.structure?3:2;
 return {
  cap,
  attempts:[Math.max(8,Math.min(17,region.firstPearlAt||13)),Math.round(region.total*.45),Math.round(region.total*.72)].slice(0,cap),
 };
}

export function pearlChance(world,region,ordinal){
 const reduction=world.endUnlocked?20:world.netherUnlocked?10:0;
 const depth=Math.max(0,region.dimension&&region.dimension!=='overworld'?region.gy||0:region.depth||0);
 const base=[100,80,40][ordinal];
 return Math.max(0,(ordinal===0?base:Math.max(10,base*.2**depth))-reduction)/100;
}

// Only project a floor when this front can no longer discover more regions.
// Temporary sideways preference and soft exploration budgets never seal a front.
export function pearlFrontExhausted(world,region,legacyCap=5){
 if(world.dragon?.defeatedAt||world.status!=='active')return true;
 const available=region.total-region.dug;
 if(available<=0)return true;
 if(!world.refinedExpedition)return region.pearlCount>=legacyCap;
 const {cap,attempts}=pearlSchedule(region);
 if(region.pearlCount>=cap)return true;
 if(region.pearlFirstPending&&pearlChance(world,region,0)>0)return false;
 const made=region.pearlAttempts||0;
 return !attempts.some((at,ordinal)=>at>made&&at<=made+available&&pearlChance(world,region,ordinal)>0);
}

export function expansionDestination(regions,origin,random){
 const peers=regions.filter(r=>r.dimension===origin.dimension);
 const occupied=new Set(peers.map(r=>`${r.gx}:${r.gy}`));
 const {gx,gy}=origin;
 const sides=[{gx:gx-1,gy,dir:'left'},{gx:gx+1,gy,dir:'right'}].filter(p=>!occupied.has(`${p.gx}:${p.gy}`));
 const down={gx,gy:gy+1,dir:'down'};
 const hasDown=occupied.has(`${gx}:${gy+1}`);
 // A newly descended column must open its current layer before descending
 // again. This is derived from shared geography, so it also covers old saves.
 const verticalFrontier=occupied.has(`${gx}:${gy-1}`)&&sides.length===2;
 if(sides.length&&(verticalFrontier||hasDown||random()<.7))return sides[Math.floor(random()*sides.length)];
 if(!hasDown)return down;
 const row=peers.filter(r=>r.gy===gy).map(r=>r.gx);
 return random()<.5
  ?{gx:Math.min(...row)-1,gy,dir:'left'}
  :{gx:Math.max(...row)+1,gy,dir:'right'};
}
