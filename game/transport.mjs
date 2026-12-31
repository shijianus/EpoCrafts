import {CART_CAPACITY,CART_STEP_MS,CART_CARGO_ITEMS,ITEM_NAMES} from './config.mjs';

import {spendOrigin,normalizeOrigins,recordOrigin,RECYCLE_MATERIALS} from './progression.mjs';
import {recordContribution} from './contributions.mjs';

const DIRECTIONS={N:[0,-1],E:[1,0],S:[0,1],W:[-1,0]};
const OPPOSITE={N:'S',E:'W',S:'N',W:'E'};
const fail=message=>{throw new Error(message);};
const tileAt=(r,x,y)=>Number.isInteger(x)&&Number.isInteger(y)&&x>=0&&y>=0&&x<r.size&&y<r.size?r.tiles[y*r.size+x]:null;
const count=(obj,id)=>Object.hasOwn(obj||{},id)?obj[id]:0;
const cargoLedger=cart=>cart.cargoByOwner?Object.values(cart.cargoByOwner):Array.isArray(cart.route)?Object.values(cart.cargo||{}):[cart.cargo||{}];
const total=cart=>cargoLedger(cart).reduce((sum,items)=>sum+Object.values(items).reduce((n,q)=>n+(Number.isSafeInteger(q)&&q>0?q:0),0),0);
const ownCargo=(cart,p)=>cart.cargoByOwner?(p&&Object.hasOwn(cart.cargoByOwner,p.id)?cart.cargoByOwner[p.id]:{}):p&&cart.ownerId===p.id?cart.cargo||{}:{};
const canManage=(cart,p)=>!!p&&(cart.cargoByOwner?(!total(cart)||Object.values(ownCargo(cart,p)).some(n=>n>0)):!cart.ownerId||cart.ownerId===p.id);
const canLoad=(cart,p)=>cart.cargoByOwner&&!cart.exclusiveCargo?!!p:canManage(cart,p);
const stepMs=cart=>Number.isSafeInteger(cart.legacyRoute?.stepMs)&&cart.legacyRoute.stepMs>0?cart.legacyRoute.stepMs:CART_STEP_MS;
const atStation=cart=>!cart.legacyRoute?.stationOnly||cart.legacyRoute.stationIndices.includes(pointIndex(cart.legacyRoute.path,cart));
const pointDirection=(from,to)=>!from||!to||Math.abs(to.x-from.x)+Math.abs(to.y-from.y)!==1?null:to.x>from.x?'E':to.x<from.x?'W':to.y>from.y?'S':'N';
const pointIndex=(path,point)=>path.findIndex(p=>p.x===point.x&&p.y===point.y);
function legacyNext(cart,relative=cart.legacyRoute?.direction||1){
  const route=cart.legacyRoute;if(!route?.path?.length)return null;
  const index=pointIndex(route.path,cart);if(index<0)return null;
  let next=index+relative,direction=relative;
  if(next<0||next>=route.path.length){
    if(route.loop)next=(next+route.path.length)%route.path.length;
    else if(route.continuous!==false){direction=-relative;next=index+direction;}
    else return null;
  }
  const point=route.path[next],heading=pointDirection(cart,point);
  return heading?{...point,heading,index:next,direction}:null;
}
export const isRail=(t,r=null)=>!!t&&!!t.dug&&!t.bedrock&&!t.portal&&!t.lava&&!['water','lava'].includes(t.revealed?.kind)&&(!t.deployment||t.deployment.kind==='rail')&&(r?.railNetwork?.rails?.[`${t.x}:${t.y}`]||t.deployment?.kind==='rail'||['rail','minecart'].includes(t.scene?.kind)||t.scene?.decoration==='minecart');
export const cartAt=(r,x,y)=>(r.carts||[]).find(c=>c.x===x&&c.y===y);
export function railConnections(r,t){
  if(!isRail(t,r))return [];
  const track=r.railNetwork?.rails?.[`${t.x}:${t.y}`];
  return Object.entries(DIRECTIONS).filter(([direction,d])=>{const next=tileAt(r,t.x+d[0],t.y+d[1]),other=r.railNetwork?.rails?.[`${t.x+d[0]}:${t.y+d[1]}`];return isRail(next,r)&&(!track||track.shape.includes(direction))&&(!other||other.shape.includes(OPPOSITE[direction]));}).map(([direction])=>direction);
}
export function railView(r,t,p){
  const connections=railConnections(r,t);
  const orientation=connections.length>2?'junction':connections.includes('N')&&connections.includes('E')?'ne':connections.includes('N')&&connections.includes('W')?'nw':connections.includes('S')&&connections.includes('E')?'se':connections.includes('S')&&connections.includes('W')?'sw':connections.some(d=>d==='E'||d==='W')?'horizontal':'vertical';
  return {connections,orientation,station:t.scene?.station||null,placed:t.deployment?.kind==='rail',canRetrieve:p?.status==='active'&&!p.settlementPending&&t.deployment?.kind==='rail'&&(t.deployment.ownerId?t.deployment.ownerId===p.id:t.deployment.ownerName===p.name)};
}
function newCart(id,x,y,now,owner=null){
  return {id,x,y,fromX:x,fromY:y,moving:false,direction:'E',capacity:CART_CAPACITY,cargo:{},ownerId:owner?.id||null,ownerName:owner?.name||null,createdAt:now,lastMovedAt:now,lastStepAt:now,status:'parked'};
}
/** Deployed v2.5 builds used three transport formats under two schema numbers.
 * Detect the saved shape, preserve each cargo owner and historical clock, and
 * keep exactly one authoritative cargo ledger. Even an empty vehicle array is
 * authoritative: retained scene markers cannot resurrect a recovered chassis. */
export function ensureTransport(r,now){
  const savedCarts=Array.isArray(r.carts);
  r.carts=savedCarts?r.carts:[];
  const legacy=Array.isArray(r.minecarts)?r.minecarts:null;
  if(legacy){
    for(const old of legacy){
      const path=(old.path||[]).map(p=>({x:p.x,y:p.y}));
      const route={path,index:Number.isInteger(old.index)?old.index:pointIndex(path,old),loop:!!old.loop,direction:old.direction===-1?-1:1,stepMs:old.stepMs===1000?1000:CART_STEP_MS};
      const lastMovedAt=Number.isFinite(old.moveStartedAt)?old.moveStartedAt:now;
      const cart={...newCart(old.id,old.x,old.y,now),fromX:old.fromX??old.x,fromY:old.fromY??old.y,moving:!!old.moving,ownerId:old.cargoOwnerId||(Object.keys(old.cargo||{}).length?`legacy-unclaimed:${old.id}`:null),ownerName:old.cargoOwnerName||null,cargo:{...old.cargo},createdAt:old.createdAt??r.createdAt??now,lastMovedAt,lastStepAt:Number.isFinite(old.nextMoveAt)?old.nextMoveAt-route.stepMs:lastMovedAt,status:old.blocked?'blocked':old.moving?'moving':'parked',legacyRoute:route};
      cart.direction=legacyNext(cart)?.heading||pointDirection({x:cart.fromX,y:cart.fromY},cart)||'E';
      const existing=r.carts.findIndex(c=>c.id===old.id);
      if(existing<0)r.carts.push(cart);else if(!total(r.carts[existing])&&total(cart))r.carts[existing]=cart;
    }
    delete r.minecarts;
  }
  for(let i=0;i<r.carts.length;i++){
    const old=r.carts[i];if(!Array.isArray(old.route))continue;
    const path=old.route.map(p=>({x:p.x,y:p.y})),index=pointIndex(path,old);
    const stations=Array.isArray(old.stationIndices)?[...old.stationIndices]:[0,old.loop?Math.floor(path.length/2):path.length-1];
    const route={path,index:index<0?old.routeIndex||0:index,loop:!!old.loop,direction:old.direction===-1?-1:1,stepMs:Number.isSafeInteger(old.stepMs)&&old.stepMs>0?old.stepMs:650,continuous:!!old.continuous,stationOnly:!old.legacyAnywhere,stationIndices:stations};
    const cargoByOwner=Object.fromEntries(Object.entries(old.cargo||{}).map(([owner,items])=>[owner,{...items}]));
    const lastStepAt=Number.isFinite(old.stepStartedAt)?old.stepStartedAt:now;
    const cart={...newCart(old.id,old.x,old.y,now),fromX:old.fromX??old.x,fromY:old.fromY??old.y,moving:!!old.moving,cargoByOwner,exclusiveCargo:!!old.exclusiveCargo,createdAt:old.createdAt??r.createdAt??now,lastMovedAt:Number.isFinite(old.updatedAt)?old.updatedAt:lastStepAt,lastStepAt,status:old.blocked?'blocked':old.moving?'moving':'parked',legacyRoute:route};
    cart.direction=legacyNext(cart)?.heading||pointDirection({x:cart.fromX,y:cart.fromY},cart)||'E';
    r.carts[i]=cart;
  }
  for(const t of r.tiles){
    if(t.scene?.kind!=='minecart'&&t.scene?.decoration!=='minecart'&&!t.scene?.cartSpawn&&!t.scene?.cartStart)continue;
    const id=`natural-cart-${r.id}-${t.x}-${t.y}`;
    if(!legacy&&!savedCarts&&!r.carts.some(c=>c.id===id))r.carts.push(newCart(id,t.x,t.y,now));
    t.scene.kind='rail';if(t.scene.decoration==='minecart')delete t.scene.decoration;delete t.scene.cartSpawn;delete t.scene.cartStart;
  }
  r.transportVersion=3;
}
export function advanceCarts(r,now){
  ensureTransport(r,now);
  for(const cart of r.carts){
    if(!cart.moving)continue;
    const interval=stepMs(cart),steps=Math.min(400,Math.max(0,Math.floor((now-cart.lastStepAt)/interval)));
    for(let step=0;step<steps&&cart.moving;step++){
      cart.lastStepAt+=interval;
      const options=railConnections(r,tileAt(r,cart.x,cart.y));
      const legacyStep=cart.legacyRoute?legacyNext(cart):null;
      const next=cart.legacyRoute?(legacyStep&&options.includes(legacyStep.heading)?legacyStep.heading:null):options.includes(cart.direction)?cart.direction:options.find(d=>d!==OPPOSITE[cart.direction]);
      if(!next){cart.moving=false;cart.status=cart.legacyRoute?'blocked':'end';break;}
      const [dx,dy]=DIRECTIONS[next],x=cart.x+dx,y=cart.y+dy;
      if(cartAt(r,x,y)){cart.moving=false;cart.status='blocked';break;}
      if(total(cart)>0)cart.freightSteps=(cart.freightSteps||0)+1;
      cart.fromX=cart.x;cart.fromY=cart.y;cart.x=x;cart.y=y;cart.direction=next;cart.lastMovedAt=cart.lastStepAt;cart.status='moving';
      if(legacyStep){cart.legacyRoute.index=legacyStep.index;cart.legacyRoute.direction=legacyStep.direction;}
      if(cart.legacyRoute?.continuous===false&&cart.legacyRoute.stationIndices?.includes(cart.legacyRoute.index)){cart.moving=false;cart.status='station';}
      const onward=railConnections(r,tileAt(r,x,y)).filter(d=>d!==OPPOSITE[next]);
      if(!cart.legacyRoute&&!onward.length){cart.moving=false;cart.status='end';}
    }
    // A bounded catch-up keeps an idle room inexpensive without accelerating
    // a train when the same poll or action is retried at one server timestamp.
    if(cart.moving&&steps===400)cart.lastStepAt=now;
  }
}
export function safeCart(cart,p,players={}){
  const cargo={};for(const items of cargoLedger(cart))for(const [item,q]of Object.entries(items))if(Number.isSafeInteger(q)&&q>0)cargo[item]=(cargo[item]||0)+q;
  const owners=cart.cargoByOwner?Object.keys(cart.cargoByOwner).filter(id=>Object.values(cart.cargoByOwner[id]).some(q=>q>0)):cart.ownerId?[cart.ownerId]:[];
  const ownerId=owners.length===1?owners[0]:null,ownerName=cart.cargoByOwner?players[ownerId]?.name||null:cart.ownerName||null,available=p?.status==='active'&&!p.settlementPending;
  const next=cart.moving?legacyNext(cart):null,route=cart.legacyRoute;
  return {id:cart.id,x:cart.x,y:cart.y,fromX:cart.fromX,fromY:cart.fromY,moving:!!cart.moving,direction:cart.direction,capacity:CART_CAPACITY,load:total(cart),cargo,ownCargo:{...ownCargo(cart,p)},ownerName,cargoOwnerId:ownerId,cargoOwnerName:ownerName,canManage:!!available&&canManage(cart,p),canLoad:!!available&&canLoad(cart,p),canTransfer:!cart.moving&&atStation(cart),atStation:atStation(cart),routeIndex:route?.index??null,index:route?.index??null,stationIndices:route?.stationIndices?[...route.stationIndices]:[],loop:!!route?.loop,continuous:route?.continuous!==false,legacyAnywhere:!route?.stationOnly,lastMovedAt:cart.lastMovedAt,status:cart.status||'parked',stepMs:stepMs(cart),stepDurationMs:stepMs(cart),stepStartedAt:cart.lastStepAt,nextX:next?.x??cart.x,nextY:next?.y??cart.y};
}
/** Public aliases keep an already-open v2.5 client usable after deployment;
 * there remains only one authoritative cart and one copy of its inventory. */
export function safeLegacyCart(cart,p,players){
  const current=safeCart(cart,p,players);
  return {...current,direction:cart.legacyRoute?.direction||1,cargoCount:current.load,moveStartedAt:cart.lastMovedAt,nextMoveAt:cart.moving?cart.lastStepAt+stepMs(cart):null,trackLength:cart.legacyRoute?.path?.length||0,blocked:cart.status==='blocked'};
}
export function settleCartCargo(cart,p,now){
  if(cart.cargoByOwner){
    if(!Object.hasOwn(cart.cargoByOwner,p.id))return;
    delete cart.cargoByOwner[p.id];
    if(total(cart))return;
  }else if(cart.ownerId===p.id)cart.cargo={};else return;
  cart.moving=false;cart.status='parked';cart.ownerId=null;cart.ownerName=null;cart.lastStepAt=now;
}
export function manageCart(w,p,r,a,now){
  a={...a,mode:a.mode??a.operation};
  if(r.locked)fail('监守者封锁了矿区，先解除封锁才能操作矿车。');
  ensureTransport(r,now);
  if(a.mode==='place'){
    const t=tileAt(r,a.x,a.y);
    if(!isRail(t,r))fail('请把矿车放在已经铺好的铁轨上。');
    if(r.railNetwork?.rails?.[`${a.x}:${a.y}`]?.natural)fail('遗迹正线保留自动来车；请另铺自己的货运支线。');
    if(t.lava||t.portal||cartAt(r,a.x,a.y))fail('该段铁轨已有矿车或障碍物。');
    if(count(p.inventory,'minecart')<1)fail('背包没有矿车；5 铁锭可以合成一辆。');
    const cart=newCart(`cart-${++w.sequence}`,a.x,a.y,now,p),options=railConnections(r,t);
    cart.direction=options.includes('E')?'E':options.includes('S')?'S':options[0]||'E';
    p.inventory.minecart--;r.carts.push(cart);
    return '矿车已放上铁轨。装入基础物资后即可发车。';
  }
  const cart=r.carts.find(c=>c.id===a.cartId);if(!cart)fail('当前矿区找不到这辆矿车。');
  if(a.mode==='load'?!canLoad(cart,p):!canManage(cart,p))fail('这辆矿车载有其他矿工的物资，请由货主操作。');
  if(['load','unload','recover'].includes(a.mode)&&cart.moving)fail('请先停靠矿车，再装卸或回收。');
  if(a.mode==='load'||a.mode==='unload'){
    if(!atStation(cart))fail('请等矿车停靠装卸站后再搬运物资。');
    const item=a.item,n=a.quantity===undefined?1:a.quantity;
    if(!CART_CARGO_ITEMS.includes(item))fail('矿车只能运输基础物资，不能装入装备、液体桶或绿宝石。');
    if(!Number.isSafeInteger(n)||n<1||n>CART_CAPACITY)fail(`装卸数量须为 1–${CART_CAPACITY} 的整数。`);
    const cargo=cart.cargoByOwner?ownCargo(cart,p):cart.cargo;
    if(a.mode==='load'){
      if(total(cart)+n>CART_CAPACITY)fail(`矿车最多装 ${CART_CAPACITY} 件物资，当前还可装 ${CART_CAPACITY-total(cart)} 件。`);
      if(count(p.inventory,item)<n)fail(`背包没有足够的${ITEM_NAMES[item]}。`);
      const origins=spendOrigin(p,item,n);cart.cargoOrigins??={};const owner=cart.cargoOrigins[p.id]??={};const ledger=owner[item]??={};for(const [tier,q]of Object.entries(origins))ledger[tier]=(ledger[tier]||0)+q;
      p.inventory[item]-=n;cargo[item]=count(cargo,item)+n;
      if(cart.cargoByOwner)cart.cargoByOwner[p.id]=cargo;
    }else{
      if(count(cargo,item)<n)fail('矿车里没有足够的属于你的该物资。');
      if(!Number.isSafeInteger(count(p.inventory,item)+n))fail('背包物品总量超出安全范围。');
      normalizeOrigins(p,item);let left=n;const ledger=cart.cargoOrigins?.[p.id]?.[item]||{};for(const tier of ['shallow','middle','deep','nether','end']){const q=Math.min(left,ledger[tier]||0);if(q){recordOrigin(p,item,q,tier);ledger[tier]-=q;left-=q;}}if(left&&RECYCLE_MATERIALS[item])recordOrigin(p,item,left,'shallow');
      cargo[item]-=n;if(!cargo[item])delete cargo[item];p.inventory[item]=count(p.inventory,item)+n;
      if(n>=4&&(cart.freightSteps||0)>=2)recordContribution(w,p,`delivery:${cart.id}:${item}`,'logistics',2,now);
      if(cart.cargoByOwner&&!Object.keys(cargo).length)delete cart.cargoByOwner[p.id];
    }
    if(!cart.cargoByOwner){cart.ownerId=p.id;cart.ownerName=p.name;}
    return `${a.mode==='load'?'装入':'取回'}${ITEM_NAMES[item]} ×${n}；矿车载重 ${total(cart)}/${CART_CAPACITY}。`;
  }
  if(a.mode==='recover'){
    if(total(cart))fail('请先卸下所有物资，再回收矿车。');
    if(!Number.isSafeInteger(count(p.inventory,'minecart')+1))fail('背包物品总量超出安全范围。');
    p.inventory.minecart=count(p.inventory,'minecart')+1;r.carts.splice(r.carts.indexOf(cart),1);
    return '矿车已回到背包，铁轨保留。';
  }
  if(a.mode==='stop'){cart.moving=false;cart.status='parked';cart.lastStepAt=now;return '矿车已停靠，可以装卸物资。';}
  if(a.mode==='start'||a.mode==='reverse'){
    if(a.mode==='start'&&cart.moving&&a.direction===undefined)return '矿车已经在沿轨道运行。';
    const options=railConnections(r,tileAt(r,cart.x,cart.y));
    let desired=a.mode==='reverse'?OPPOSITE[cart.direction]:a.direction;
    if(cart.legacyRoute?.continuous===false){
      const route=cart.legacyRoute,index=pointIndex(route.path,cart);
      let relative=desired===1||desired===-1?desired:route.direction;
      if(!route.loop&&index===0)relative=1;else if(!route.loop&&index===route.path.length-1)relative=-1;
      if(desired===undefined||desired===1||desired===-1)desired=legacyNext(cart,relative)?.heading;
      if(!desired)fail('矿车前方没有连通轨道。');
    }
    if(desired===1||desired===-1)desired=cart.legacyRoute?legacyNext(cart,desired)?.heading:(desired===1?cart.direction:OPPOSITE[cart.direction]);
    if(desired!==undefined&&!Object.hasOwn(DIRECTIONS,desired))fail('矿车方向须为 N、E、S 或 W。');
    if(desired&&!options.includes(desired))fail('这个方向没有相连铁轨或轨道被挡住，请先清理或铺设铁轨。');
    if(!options.length)fail('孤立铁轨不能发车，请至少连接下一段铁轨。');
    if(cart.legacyRoute&&desired){
      const forward=legacyNext(cart,1),reverse=legacyNext(cart,-1);
      if(forward?.heading===desired)cart.legacyRoute.direction=forward.direction;
      else if(reverse?.heading===desired)cart.legacyRoute.direction=reverse.direction;
      else delete cart.legacyRoute;
    }
    cart.direction=desired||(options.includes(cart.direction)?cart.direction:options[0]);
    if(!cart.cargoByOwner){cart.ownerId=p.id;cart.ownerName=p.name;}
    cart.moving=true;cart.status='moving';cart.lastStepAt=now;
    return a.mode==='reverse'?'矿车已调头出发。':'矿车已出发，会沿弯轨行驶并在轨道尽头停靠。';
  }
  fail('请选择放车、发车、停靠、调头、装货、卸货或回收。');
}
