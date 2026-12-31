import {GAME_SPEED,gameDurationMs} from './time.mjs';

/** Shared mine railway state and timestamped motion. */
export const DIR={N:[0,-1],E:[1,0],S:[0,1],W:[-1,0]};
export const OPP={N:'S',E:'W',S:'N',W:'E'};
export const SHAPES=['EW','NS','EN','NW','ES','SW'];
export const POLICY=Object.freeze({departureDelay:gameDurationMs(850),headway:gameDurationMs(12000),scanRadius:2,blastRadius:1,normalSpeed:1.3,curveSpeed:1.15,poweredSpeed:2.65,accel:2.2,brake:3.0,coastDeceleration:.022});
export const RECIPES=Object.freeze({rail:{cost:{iron:6,stick:1},qty:16},detector:{cost:{redstone:4,iron:1,glowstone:1},qty:1}});
export const INITIAL_INVENTORY={rail:24,powered_rail:6,detector:4,torch:4,stone:6,iron:12,gold:12,stick:6,redstone:27,glowstone:2};
export const key=(x,y)=>`${x}:${y}`;
const inside=(s,x,y)=>Number.isInteger(x)&&Number.isInteger(y)&&x>=0&&x<s.size&&y>=0&&y<s.size;
const fail=(msg)=>{throw new Error(msg)};
const validShape=(shape,kind)=>SHAPES.includes(shape)&&(kind!=='powered_rail'||['EW','NS'].includes(shape));
const point=(x,y)=>({x,y});
const step=(x,y,d)=>point(x+DIR[d][0],y+DIR[d][1]);
const dir=(a,b)=>Object.keys(DIR).find(d=>a.x+DIR[d][0]===b.x&&a.y+DIR[d][1]===b.y);
const distance=(a,b)=>Math.max(Math.abs(a.x-b.x),Math.abs(a.y-b.y));
const norm=(a,b)=>Math.hypot(a.x-b.x,a.y-b.y);
export function defaultRailLayout(size=10){
 if(![9,10,11].includes(size))fail('Unsupported mine region size');
 const path=[];
 const waypoints=[[0,2],[3,2],[3,size-3],[size-2,size-3],[size-2,4],[size-1,4],[size-1,size-3]];
 for(const [x,y]of waypoints){
  if(!path.length){path.push(point(x,y));continue;}
  let p=path.at(-1);while(p.x!==x||p.y!==y){p=point(p.x+Math.sign(x-p.x),p.y+Math.sign(y-p.y));path.push(p);}
 }
 return {path,gaps:[point(2,2),point(3,4),point(size-3,size-3)]};
}
export function createRailState(size=10){
 const {path,gaps}=defaultRailLayout(size);
 const entry={x:0,y:2,out:'W'},exit={x:size-1,y:size-3,out:'E'},rails={},devices={},blocks={};
 // Real gaps, not a closed pre-generated loop. Players can solve the suggested
 // switchback or build their own route. Exterior anchors are fixed; damage may destroy them.
 // Keep the marked final gap on a straight rail. The adjacent switchback
 // creates broad, readable detector overlap for players to plan around.
 const holes=new Set(gaps.map(p=>key(p.x,p.y)));
 path.forEach((p,i)=>{if(holes.has(key(p.x,p.y)))return;const a=i?dir(p,path[i-1]):entry.out,b=i<path.length-1?dir(p,path[i+1]):exit.out;rails[key(p.x,p.y)]={...p,kind:'rail',shape:[a,b].sort().join(''),natural:true,locked:false,anchor:i===0||i===path.length-1,ownerId:null};});
 return {version:2,size,entry,exit,rails,devices,blocks,route:null,routeRevision:0,dispatchCount:0,nextDepartureAt:null,cart:null,events:[],sequence:0,lastTime:0};
}
export function findRoute(s){
 const seen=new Set(),path=[];let x=s.entry.x,y=s.entry.y,incoming=s.entry.out;
 while(inside(s,x,y)){
  const k=key(x,y),r=s.rails[k];if(!r||seen.has(k)||!validShape(r.shape,r.kind)||!r.shape.includes(incoming))return null;
  seen.add(k);const outgoing=[...r.shape].find(d=>d!==incoming);path.push({x,y,incoming,outgoing,kind:r.kind});
  const n=step(x,y,outgoing);
  if(!inside(s,n.x,n.y))return x===s.exit.x&&y===s.exit.y&&outgoing===s.exit.out&&path.length>=3?path:null;
  x=n.x;y=n.y;incoming=OPP[outgoing];
 }
 return null;
}
// The power source belongs to the rail bed, never a neighbouring build cell.
export function isPowered(_s,rail){return rail?.kind==='powered_rail';}
export function inferRailShape(s,x,y){
 const current=s.rails[key(x,y)];
 const open=Object.keys(DIR).filter(direction=>{
  const neighbor=step(x,y,direction);
  const rail=s.rails[key(neighbor.x,neighbor.y)];
  return rail&&(rail.shape.includes(OPP[direction])||rail.auto&&!rail.locked);
 });
 const gate=anchorAt(s,x,y);
 if(gate)open.push(gate.out);
 const choices=SHAPES.filter(shape=>(!gate||shape.includes(gate.out))&&(current?.kind!=='powered_rail'||['EW','NS'].includes(shape)));
 const score=shape=>{
  const connections=[...shape].filter(d=>open.includes(d)).length;
  const straight=shape==='EW'||shape==='NS';
  return connections*10+(connections===1&&straight?3:0)+(shape===current?.shape?1:0);
 };
 return choices.reduce((best,shape)=>score(shape)>score(best)?shape:best);
}
function connectNearbyRails(s,x,y){
 const nearby=[{x,y},...Object.keys(DIR).map(d=>step(x,y,d))];
 // The placed piece and its neighbours can change shape. Fixed scenery and
 // manual choices retain their two ports, so touching tracks never make a crossing.
 for(let pass=0;pass<2;pass++)for(const position of nearby){
  const rail=s.rails[key(position.x,position.y)];
  if(rail?.auto&&!rail.locked)rail.shape=inferRailShape(s,rail.x,rail.y);
 }
}
export function inScanRange(device,tile){return distance(device,tile)<=POLICY.scanRadius;}
export function assertCellFree(s,x,y,canPlace=()=>true){
 if(!inside(s,x,y))fail('超出礦區邊界');const k=key(x,y);
 if(s.rails[k])fail('鐵軌格不可放置任何方塊、火把或紅石裝置');
 if(s.devices[k]||s.blocks[k]||!canPlace(x,y))fail('此格已被佔用或不適合施工');
 return k;
}
function event(s,type,now,fields={}){const v={id:++s.sequence,type,at:now,...fields};s.events.push(v);if(s.events.length>80)s.events.splice(0,s.events.length-80);return v;}
function count(p,item){return Number.isSafeInteger(p.inventory[item])&&p.inventory[item]>=0?p.inventory[item]:0;}
function take(p,item,n){if(count(p,item)<n)fail('材料不足');p.inventory[item]=count(p,item)-n;}
function give(p,item,n){if(!Number.isSafeInteger(count(p,item)+n))fail('物品數量超限');p.inventory[item]=count(p,item)+n;}
function checkTime(s,now){if(!Number.isFinite(now)||now<0)fail('Invalid server time');return Math.max(now,s.lastTime);}
export function refreshRoute(s,now){
 if(s.freightOnly){s.route=null;s.nextDepartureAt=null;return;}
 const route=findRoute(s),same=JSON.stringify(route)===JSON.stringify(s.route);if(same)return;
 s.route=route;s.routeRevision++;
 if(route){for(const q of route)s.rails[key(q.x,q.y)].locked=true;
  if(!s.cart)s.nextDepartureAt=now+POLICY.departureDelay;
  event(s,'route-ready',now,{length:route.length});
 }else{s.nextDepartureAt=null;event(s,'route-broken',now);}
}
function edge(p,d){const [dx,dy]=DIR[d];return point(p.x+.5+dx*.5,p.y+.5+dy*.5);}
function pathPiece(p,u){const a=edge(p,p.incoming),b=edge(p,p.outgoing);if(OPP[p.incoming]===p.outgoing)return point(a.x+(b.x-a.x)*u,a.y+(b.y-a.y)*u);
 // Quarter circle, tangent matches both straight rails, never cuts the outside of the turn.
 const corner=point(a.x+b.x-(p.x+.5),a.y+b.y-(p.y+.5));const start=Math.atan2(a.y-corner.y,a.x-corner.x),end=Math.atan2(b.y-corner.y,b.x-corner.x);let delta=end-start;while(delta>Math.PI)delta-=2*Math.PI;while(delta< -Math.PI)delta+=2*Math.PI;return point(corner.x+.5*Math.cos(start+u*delta),corner.y+.5*Math.sin(start+u*delta));}
/** Dense arc-length samples with acceleration/braking envelope. Absolute timing
 * is created once on the authority, and all clients interpolate that same path. */
export function makeTrajectory(s,route,startedAt,resume=null){
 const samples=[],segments=[];const add=(p,limit)=>{if(!samples.length||norm(p,samples.at(-1))>1e-8)samples.push({...p,limit});else samples.at(-1).limit=Math.min(samples.at(-1).limit,limit);};
 const first=edge(route[0],route[0].incoming),last=edge(route.at(-1),route.at(-1).outgoing),[ix,iy]=DIR[s.entry.out],[ox,oy]=DIR[s.exit.out];
 for(let j=0;j<=20;j++){const f=1.2*(1-j/20);add(point(first.x+ix*f,first.y+iy*f),POLICY.normalSpeed);}
 for(const p of route){
  const startIndex=samples.length-1,powered=isPowered(s,s.rails[key(p.x,p.y)]),curved=OPP[p.incoming]!==p.outgoing;
  const limit=powered?POLICY.poweredSpeed:curved?POLICY.curveSpeed:Infinity;
  for(let j=0;j<=24;j++)add(pathPiece(p,j/24),limit);
  segments.push({x:p.x,y:p.y,startIndex,endIndex:samples.length-1,powered,braking:false});
 }
 for(let j=1;j<=20;j++){const f=1.2*j/20;add(point(last.x+ox*f,last.y+oy*f),POLICY.normalSpeed);}
 let travelled=0;
 for(let i=0;i<samples.length;i++){
  if(i)travelled+=norm(samples[i],samples[i-1]);
  samples[i].distance=travelled;
 }
 // Keep path distances stable across re-plans, including a stopped cart. A
 // power change starts at its exact interpolated position and velocity.
 let firstIndex=0;
 if(resume){
  if(Number.isFinite(resume.distance)){
   firstIndex=samples.findIndex(p=>p.distance>=resume.distance);
   if(firstIndex<0)firstIndex=samples.length-1;
   const end=samples[firstIndex],start=samples[Math.max(0,firstIndex-1)];
   const u=end.distance===start.distance?0:(resume.distance-start.distance)/(end.distance-start.distance);
   samples[firstIndex]={...end,x:start.x+(end.x-start.x)*u,y:start.y+(end.y-start.y)*u,distance:resume.distance};
  }else{
   firstIndex=samples.reduce((best,p,i)=>norm(p,resume)<norm(samples[best],resume)?i:best,0);
  }
 }
 const driving=new Set();
 for(const segment of segments){
  for(let i=segment.startIndex+1;i<=segment.endIndex;i++){
   if(segment.powered)driving.add(i);
  }
 }
 const v=samples.map(p=>p.limit);v[firstIndex]=resume?Math.max(0,resume.speed):.62;
 let lastIndex=samples.length-1,stalled=false;
 for(let i=1;i<v.length;i++){
  if(i<=firstIndex)continue;
  const length=norm(samples[i],samples[i-1]);
  const acceleration=driving.has(i)||i<segments[0].startIndex?POLICY.accel:-POLICY.coastDeceleration;
  const energy=v[i-1]**2+2*acceleration*length;
  if(energy<=0&&acceleration<0){
   const stopDistance=v[i-1]**2/(-2*acceleration),u=length?stopDistance/length:0;
   const a=samples[i-1],b=samples[i];
   samples[i]={...b,x:a.x+(b.x-a.x)*u,y:a.y+(b.y-a.y)*u,distance:a.distance+stopDistance};
   v[i]=0;lastIndex=i;stalled=true;break;
  }
  v[i]=Math.min(v[i],Math.sqrt(Math.max(0,energy)));
 }
 if(!stalled)v[lastIndex]=Math.min(v[lastIndex],.62);
 for(let i=lastIndex-1;i>firstIndex;i--)v[i]=Math.min(v[i],Math.sqrt(v[i+1]**2+2*POLICY.brake*norm(samples[i+1],samples[i])));
 let ms=0;const frames=[];
 for(let i=firstIndex;i<=lastIndex;i++){
  const p=samples[i],prev=samples[Math.max(firstIndex,i-1)],next=samples[Math.min(lastIndex,i+1)];
  // Scale travel time, not velocity or braking distance, so the same rails stay passable.
  if(i>firstIndex){const duration=2000*norm(p,prev)/(v[i]+v[i-1]);if(!Number.isFinite(duration)||duration<=0)continue;ms+=duration/GAME_SPEED;}
  frames.push({x:+p.x.toFixed(6),y:+p.y.toFixed(6),distance:p.distance,t:ms,angle:Math.atan2(next.y-prev.y,next.x-prev.x),speed:+v[i].toFixed(4)});
 }
 const timeAt=index=>{
  const d=samples[Math.max(firstIndex,Math.min(lastIndex,index))].distance;
  return startedAt+(frames.find(f=>f.distance>=d-1e-8)||frames.at(-1)).t;
 };
 return {startedAt,endsAt:startedAt+frames.at(-1).t,stalled,frames,segments:segments.filter(p=>p.endIndex>=firstIndex&&p.startIndex<lastIndex).map(({startIndex,endIndex,...p})=>({...p,startAt:timeAt(startIndex),endAt:timeAt(endIndex)}))};
}
export function sampleCart(cart,now){
 if(!cart)return null;const f=cart.trajectory.frames,t=Math.max(0,Math.min(f.at(-1).t,now-cart.trajectory.startedAt));let lo=0,hi=f.length-1;while(hi-lo>1){const mid=(lo+hi)>>1;if(f[mid].t<=t)lo=mid;else hi=mid;}const a=f[lo],b=f[hi],u=b.t===a.t?0:(t-a.t)/(b.t-a.t);let da=b.angle-a.angle;while(da>Math.PI)da-=Math.PI*2;while(da< -Math.PI)da+=Math.PI*2;return {x:a.x+(b.x-a.x)*u,y:a.y+(b.y-a.y)*u,distance:a.distance+(b.distance-a.distance)*u,angle:a.angle+da*u,speed:a.speed+(b.speed-a.speed)*u};
}
export function upgradeRailPower(s,now){
 if(!s||s.powerVersion===1)return;
 if(s.cart&&s.route){
  const position=sampleCart(s.cart,now);
  s.cart.trajectory=makeTrajectory(s,s.route,now,position);
 }
 s.powerVersion=1;
}
export function rollCargo(random){
 const roll=random();
 return roll<.10?'empty':roll<.15?'reward':'tnt';
}
// Integer hundredths. A top payout is 1 in 10,000 rewards, not per cart.
export function rollHaul(random){
 const count=(low,high)=>low+Math.floor(random()*(high-low+1));
 const pick=items=>items[count(0,items.length-1)];
 const tier=random();
 if(tier<.52){
  const id=pick(['coal','stick','rail','iron','torch','copper']);
  return {items:{[id]:count(1,3)},emeralds:0};
 }
 if(tier<.86)return {items:{[pick(['rail','torch','coal'])]:count(2,7),[pick(['iron','copper','lapis'])]:count(1,4)},emeralds:count(50,450)};
 if(tier<.99)return {items:{[pick(['gold','amethyst','iron'])]:count(1,4),[pick(['scope','shield','detector','map'])]:1},emeralds:count(500,1800)};
 return {items:{gold:count(3,7),rail:count(8,16),[pick(['detector','map','scope'])]:count(1,2)},emeralds:tier>=.9999?5000:count(2000,4999)};
}
export function depart(s,now,random){
 const cargo=rollCargo(random),trajectory=makeTrajectory(s,s.route,now);
 s.cart={id:`cart-${++s.dispatchCount}`,appearance:cargo==='empty'?'empty':'chest',cargo,claimed:false,trajectory};
 if(cargo==='reward')s.cart.haul=rollHaul(random);
 s.nextDepartureAt=null;
 event(s,'depart',now,{cartId:s.cart.id,appearance:s.cart.appearance});
}
function scan(s,cart,now){
 for(const device of Object.values(s.devices)){
  if(device.spent)continue;
  const hit=cart.trajectory.segments.find(q=>q.endAt>device.placedAt&&q.startAt<=now&&inScanRange(device,q));
  if(!hit)continue;
  device.spent=true;device.lit=!cart.claimed&&cart.cargo==='tnt';device.cartId=cart.id;device.checkedAt=Math.max(hit.startAt,device.placedAt);
  event(s,'scan',device.checkedAt,{x:device.x,y:device.y,cartId:cart.id,lit:device.lit});
 }
}
// Finish any trip in progress before opening the next departure. After a long
// idle period, start the next trip at the current tick so players can see it.
export function advanceRail(s,now,random=Math.random){
 now=checkTime(s,now);
 if(s.cart){
  const end=s.cart.trajectory.endsAt;
  scan(s,s.cart,Math.min(now,end));
  if(now>=end&&!s.cart.trajectory.stalled){
   event(s,'exit',end,{cartId:s.cart.id,claimed:s.cart.claimed});
   s.cart=null;s.nextDepartureAt=s.route?end+POLICY.headway:null;
  }
 }
 if(!s.cart&&s.route&&s.nextDepartureAt!==null&&now>=s.nextDepartureAt)depart(s,now,random);
 s.lastTime=now;
}
export function damageRails(s,cx,cy,now){
 const destroyed=[];for(const [id,rail]of Object.entries(s.rails))if(rail.kind==='rail'&&distance(rail,{x:cx,y:cy})<=POLICY.blastRadius){destroyed.push({x:rail.x,y:rail.y});delete s.rails[id];}
 if(destroyed.length){refreshRoute(s,now);if(!s.route)s.cart=null;}
 return destroyed;
}
function buildKind(a){return ['rail','powered_rail','detector','torch','stone'].includes(a.item);}
function anchorAt(s,x,y){return [s.entry,s.exit].find(p=>p.x===x&&p.y===y);}
export function applyRailAction(s,p,a,now,{random=Math.random,canPlace=()=>true,onPenalty=null,onReward=null}={}){
 now=checkTime(s,now);advanceRail(s,now,random);
 if(!p||!p.id||!p.inventory)fail('玩家未加入礦局');
 if(p.health!==undefined&&p.health<=0)fail('本局已退出');
 const x=a.x,y=a.y,k=key(x,y),r=s.rails[k],actor={playerId:p.id,playerName:p.name};
 switch(a.type){
 case 'place':{if(!buildKind(a))fail('不能放置該物品');assertCellFree(s,x,y,canPlace);const rail=['rail','powered_rail'].includes(a.item),anchor=anchorAt(s,x,y);
  const fixture=a.item==='rail'?s.burnedPoweredRails?.[k]:null;
  const shape=fixture?.shape||(a.shape==='auto'||!a.shape?inferRailShape(s,x,y):a.shape);
  if(anchor&&!rail)fail('入口或出口缺口只可鋪設鐵軌');if(rail&&(!validShape(shape,a.item)||anchor&&!shape.includes(anchor.out)))fail('軌道形狀與出入口不相容');
  if(s.burnedPoweredRails?.[k]&&!fixture)fail('这个固定接点需要用一节普通铁轨修复动力轨。');
  take(p,a.item,1);if(rail){s.rails[k]=fixture?{...fixture,locked:false}:{x,y,kind:a.item,shape,auto:!a.shape||a.shape==='auto',ownerId:p.id,natural:false,anchor:!!anchor,locked:false};if(fixture)delete s.burnedPoweredRails[k];connectNearbyRails(s,x,y);refreshRoute(s,now);}else if(a.item==='detector'){s.devices[k]={x,y,ownerId:p.id,placedAt:now,spent:false,lit:false,cartId:null};if(s.cart)scan(s,s.cart,now);}else {s.blocks[k]={x,y,kind:a.item,ownerId:p.id};}event(s,'place',now,{x,y,item:a.item,...actor});return fixture?'动力铁轨已修复。':'已放置';}
 case 'rotate':{if(!r)fail('沒有鐵軌');if(r.kind==='powered_rail'&&r.natural||r.locked||r.anchor)fail('連通後的鐵軌與固定接點不可轉動');if(!r.natural&&r.ownerId!==p.id)fail('只能轉動自己的鐵軌');const shape=a.shape==='auto'?inferRailShape(s,x,y):a.shape;if(!validShape(shape,r.kind))fail('紅石鐵軌只能為直軌');r.shape=shape;r.auto=a.shape==='auto';connectNearbyRails(s,x,y);refreshRoute(s,now);return '已調整方向';}
 case 'remove':{if(!inside(s,x,y))fail('超出礦區');if(r){if(r.kind==='powered_rail'&&r.natural||r.locked||r.anchor)fail('固定或已連通的鐵軌不可拆除');if(!r.natural&&r.ownerId!==p.id)fail('只能拆除自己的鐵軌');if(!r.natural)give(p,r.kind,1);delete s.rails[k];connectNearbyRails(s,x,y);refreshRoute(s,now);return '已拆除未連通軌道';}
  const device=s.devices[k];if(device){if(device.ownerId!==p.id)fail('只能拆除自己的裝置');if(device.spent)fail('已檢測的紅石燈永久保留本次記錄，不可回收');give(p,'detector',1);delete s.devices[k];return '已回收未使用的檢測器';}
  const block=s.blocks[k];if(!block||block.ownerId!==p.id)fail('沒有可回收物品');if(block.kind==='redstone_block')give(p,'redstone',9);else give(p,block.kind,1);delete s.blocks[k];return '已回收方塊';}
 case 'burn': {
  if(!inside(s,x,y)||!r)fail('这里没有可点燃的铁轨。');
  if(!count(p,'flint'))fail('背包里没有打火石。');
  take(p,'flint',1);
  if(r.kind==='powered_rail')(s.burnedPoweredRails??={})[k]=r;
  delete s.rails[k];
  const onRoute=s.route?.some(tile=>tile.x===x&&tile.y===y);
  if(onRoute)s.cart=null;
  refreshRoute(s,now);
  event(s,'burn',now,{x,y,trackKind:r.kind,...actor});
  return onRoute?'铁轨已烧毁，线路停运。补上缺口后会重新发车。':'铁轨已烧毁。';
 }
 case 'craft':{const recipe=RECIPES[a.item];if(!Object.hasOwn(RECIPES,a.item)||!recipe)fail('配方不存在');for(const [item,n]of Object.entries(recipe.cost))if(count(p,item)<n)fail('材料不足');if(!Number.isSafeInteger(count(p,a.item)+recipe.qty))fail('物品數量超限');for(const [item,n]of Object.entries(recipe.cost))take(p,item,n);give(p,a.item,recipe.qty);return `已合成 ${recipe.qty} 件`;}
 case 'claim':{const c=s.cart;if(!c||c.id!==a.cartId||c.claimed)fail('礦車已離開或已被領取');const pos=sampleCart(c,now),cx=Math.floor(pos.x),cy=Math.floor(pos.y);if(!inside(s,cx,cy))fail('礦車尚未入場或已離場');
  // Only the authoritative trajectory determines blast origin, never request x/y.
  const cargo=c.cargo,haul=cargo==='reward'?(c.haul||rollHaul(random)):null;
  if(haul)for(const [item,n]of Object.entries(haul.items))if(!Number.isSafeInteger(count(p,item)+n))fail('物品數量超限');
  c.claimed=true;c.cargo='empty';c.appearance='empty';
  if(cargo==='tnt'){
   const destroyed=damageRails(s,cx,cy,now);
   s.cart=null;s.nextDepartureAt=s.route?now+POLICY.headway:null;
   // No diamond payout. Host integration must use its existing, capped TNT policy.
   if(onPenalty)onPenalty({player:p,x:cx,y:cy,cartId:c.id,now});else if(p.health!==undefined)p.health=Math.max(0,p.health-6);
   event(s,'blast',now,{cartId:c.id,x:cx,y:cy,destroyed,...actor});
   return destroyed.length?`TNT！爆點周圍有 ${destroyed.length} 節普通鐵軌被炸壞`:'TNT！附近的鐵軌完好';
  }
  if(haul){
   for(const [item,n]of Object.entries(haul.items))give(p,item,n);
   onReward?.(haul);
  }
  event(s,'claim',now,{cartId:c.id,result:cargo,items:haul?.items||{},emeralds:haul?.emeralds||0,...actor});
  return haul?'宝箱已领取':'空矿车，没有奖励';}
 default:fail('未知操作');
 }
}
export function publicRail(s){return {version:s.version,freightOnly:!!s.freightOnly,size:s.size,entry:s.entry,exit:s.exit,rails:s.rails,burnedPoweredRails:s.burnedPoweredRails||{},blocks:s.blocks,devices:s.devices,route:s.route,routeRevision:s.routeRevision,dispatchCount:s.dispatchCount,nextDepartureAt:s.nextDepartureAt,cart:s.cart?{id:s.cart.id,appearance:s.cart.appearance,claimed:s.cart.claimed,trajectory:s.cart.trajectory}:null,events:s.events};}
