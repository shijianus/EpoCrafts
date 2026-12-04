'use client';
import {useEffect,useRef,useState,type CSSProperties} from 'react';
import {MinecraftTexture} from './MinecraftVisuals';
import '../../app/structures.css';

export const STRUCTURE_GUIDE:Record<string,{name:string,material:string,depth:string,loot:string[],mobs:string[],text:string}>={
 trial_chamber:{name:'试炼密室',material:'tuff',depth:'中层 / 深层',loot:['copper_block','copper','tuff'],mobs:['breeze','bogged'],text:'铜柱划开凝灰岩长廊。铜矿与铜块富集；解锁等级后，小心旋风人与沼骸。'},
 mineshaft:{name:'废弃矿井',material:'stone',depth:'中层',loot:['coal','stick','iron'],mobs:['spider','zombie'],text:'运输铁轨有折线与环线，矿井拥有不同路线。在装卸站装入石头、木棍、煤炭等基础物资，新矿车会沿真实轨道前进，在下一座站台自动停靠；自己的货物可以原样取回。'},
 stronghold:{name:'要塞',material:'stone_bricks',depth:'深层',loot:['lapis','iron','gold'],mobs:['enderman','skeleton'],text:'石砖走廊连接图书馆与末地门房。下界共同收集十二颗末影之眼后开启门；进入末地后，可回图书馆公共附魔。'},
 amethyst_geode:{name:'紫水晶晶洞',material:'calcite',depth:'中层 / 深层',loot:['amethyst','calcite','smooth_basalt'],mobs:[],text:'玄武岩包裹方解石与紫水晶。母岩不会被挖掉、覆盖或部署物品；成熟晶簇可收获，并在三分钟后再次长成。'},
 dungeon:{name:'地牢',material:'mossy_cobblestone',depth:'中层',loot:['iron','gold','diamond'],mobs:['zombie','skeleton','spider'],text:'圆石与苔石围出封闭牢室。当地的僵尸、骷髅或蜘蛛只会在个人等级系统解锁后成为威胁。'},
 trail_ruins:{name:'古迹废墟',material:'terracotta',depth:'浅层',loot:['map','scope','shield'],mobs:['zombie','spider'],text:'陶瓦残墙与古老器皿散落在浅层。普通收获常伴随功能物资；比浅层矿带危险，也值得仔细探索。'},
 ancient_city:{name:'远古城市',material:'sculk',depth:'深层',loot:['diamond','lapis','redstone'],mobs:['warden'],text:'幽匿覆盖旧城，石径穿过黑暗。挖掘积累噪声；等级解锁后可能唤醒监守者，封锁整片区域。'}
};
export function sceneDescription(scene:Record<string,any>,now=Date.now()){
 const names:Record<string,string>={rail:'运输铁轨',walkway:'木质步道',support:'木质支架',minecart:'运输矿车',trial_walkway:'试炼长廊',copper_column:'铜柱',hall:'要塞走廊',library:'图书馆',enchanting_table:'公共附魔台',end_frame:'末地门框',end_portal:'末地门房',geode_shell:'晶洞外壳',budding_amethyst:'紫水晶母岩',dungeon_wall:'地牢围墙',dungeon_core:'地牢核心',ruin_path:'遗迹残墙',ruin_pot:'古老陶罐',ancient_path:'古城石径'};
 const name=names[scene.kind]||'永久场景';
 if((scene.kind==='rail'||scene.kind==='minecart')&&!scene.station)return `${name} · ${/[-_]/.test(String(scene.orientation||''))?'弯道':scene.orientation==='vertical'?'纵向轨道':'横向轨道'}${scene.trackLoop?' · 环线':''} · 可放火把，轨道保留`;
 if(scene.station)return `${name} · ${scene.station==='loading'?'装货站':'卸货站'} · 停车后装卸基础物资`;
 if(scene.renewable)return `${name} · ${scene.ready||scene.readyAt<=now?'晶簇成熟，点击收获':`晶簇生长中，${Math.max(1,Math.ceil((scene.readyAt-now)/1000))} 秒`} · 不可覆盖`;
 return `${name} · ${scene.allowsTools?'可放火把，场景永久保留':'受保护的建筑'}`;
}

/** Architecture outside the board never blocks a mine, a tool, or a drag. */
export function StructureBackdrop({structure}:{structure?:string}){
 if(!structure||!STRUCTURE_GUIDE[structure])return null;
 const material=({mineshaft:'oak_log',trial_chamber:'copper_block',stronghold:'stone_bricks',amethyst_geode:'amethyst_block',dungeon:'mossy_cobblestone',trail_ruins:'terracotta',ancient_city:'deepslate'} as Record<string,string>)[structure];
 return <div className={`structure-backdrop architecture-${structure}`} aria-hidden="true">
  <div className="architecture-rim">{Array.from({length:16},(_,i)=><span key={i} style={{'--arch-i':i} as CSSProperties}><MinecraftTexture kind={material} asBlock size="100%"/></span>)}</div>
  {structure==='mineshaft'&&<><div className="mine-timber left"><MinecraftTexture kind="oak_log" asBlock size="100%"/></div><div className="mine-timber right"><MinecraftTexture kind="oak_log" asBlock size="100%"/></div><div className="mine-crossbeam"><MinecraftTexture kind="oak_planks" asBlock size="100%"/></div><i className="mine-lantern left"/><i className="mine-lantern right"/></>}
  {structure==='trial_chamber'&&<><i className="trial-pipe left"/><i className="trial-pipe right"/><div className="trial-crest"><MinecraftTexture kind="copper_block" asBlock size="100%"/></div><i className="trial-smoke"/></>}
  {structure==='stronghold'&&<><i className="stronghold-tower left"/><i className="stronghold-tower right"/><span className="architecture-region-sign library-sign">图书馆</span><span className="architecture-region-sign portal-sign">末地门房</span></>}
  {structure==='amethyst_geode'&&<><div className="geode-rim outer"/><div className="geode-rim inner"/>{Array.from({length:6},(_,i)=><span className="geode-spire" key={i} style={{'--spire':i} as CSSProperties}><MinecraftTexture kind="amethyst_cluster" size="100%"/></span>)}</>}
  {structure==='dungeon'&&<><i className="dungeon-bars left"/><i className="dungeon-bars right"/><span className="dungeon-chain left"/><span className="dungeon-chain right"/></>}
  {structure==='trail_ruins'&&<><i className="ruin-arch left"/><i className="ruin-arch right"/><span className="ruin-pot"><MinecraftTexture kind="decorated_pot" size="100%"/></span></>}
  {structure==='ancient_city'&&<><i className="ancient-spire left"/><i className="ancient-spire right"/><i className="ancient-aura"/></>}
 </div>;
}

/** Preserved floor beneath deployed items; renewal is authoritative server state. */
export function SceneFloor({scene,now=Date.now(),portalActive=false,cart,minecart}:{scene:Record<string,any>,now?:number,portalActive?:boolean,cart?:Record<string,any>|null,minecart?:Record<string,any>|null}){
 const ready=scene.ready||scene.renewable&&scene.readyAt<=now,rail=scene.kind==='rail'||scene.kind==='minecart',orientation=String(scene.orientation||'horizontal').replaceAll('-','_'),corner=orientation.includes('_'),angle=({south_east:0,south_west:90,north_west:180,north_east:270} as Record<string,number>)[orientation]||0;
 const assigned=cart!==undefined?cart:minecart;const visibleCart=assigned===undefined?(scene.cartStart||scene.cartSpawn||scene.kind==='minecart'?{moving:false}:null):assigned;
 return <span className={`scene-floor scene-${scene.kind} ${scene.protected?'scene-protected':''} ${ready?'crystal-ready':''}`} aria-hidden="true" data-scene-kind={scene.kind}>
  <MinecraftTexture kind={scene.floor||'stone'} asBlock size="100%" className="scene-ground"/>
  {rail&&<MinecraftTexture kind={corner?'rail_corner':scene.station?'powered_rail':'rail'} asBlock size="100%" className={`scene-rail ${!corner&&orientation==='horizontal'?'horizontal':''}`} style={corner?{transform:`rotate(${angle}deg)`}:undefined}/>}
  {scene.station&&<i className={`rail-station-marker station-${scene.station}`}/>}
  {minecart&&cart===undefined?<MinecartVisual key={minecart.id+':'+minecart.moveStartedAt} cart={minecart} now={now}/>:visibleCart&&<span className={`scene-cart ${visibleCart.moving?'is-moving':''}`}><MinecraftTexture kind="minecart" size="100%"/></span>}
  {scene.decoration&&scene.decoration!=='rail'&&scene.decoration!=='minecart'&&scene.kind!=='budding_amethyst'&&<MinecraftTexture kind={scene.decoration} asBlock={!['minecart','enchanting_table','decorated_pot'].includes(scene.decoration)} size="100%" className="scene-decoration"/>}
  {scene.kind==='budding_amethyst'&&<><MinecraftTexture kind="budding_amethyst" asBlock size="100%" className="scene-mother-rock"/><MinecraftTexture kind="amethyst_cluster" size="70%" className={`scene-crystal ${ready?'grown':'growing'}`}/>{ready&&<i className="crystal-glint"/>}</>}
  {scene.kind==='end_portal'&&<span className={`scene-end-well ${portalActive?'active':''}`}>{portalActive&&<MinecraftTexture kind="portal" asBlock animated size="100%"/>}<i/><i/><i/></span>}
  {scene.kind==='enchanting_table'&&<i className="scene-enchant-glow"/>}
 </span>;
}

/** Interpolation is visual only. Server positions and inventory remain authoritative. */
export function MinecartLayer({carts,now=Date.now(),onCartClick,size=10}:{carts:Record<string,any>[],now?:number,onCartClick?:(cart:Record<string,any>)=>void,size?:number}){
 const [clock,setClock]=useState(Date.now()),clockSync=useRef({now,offset:now-Date.now()});if(clockSync.current.now!==now)clockSync.current={now,offset:now-Date.now()};
 const moving=carts.some(c=>c.moving),[reduceMotion,setReduceMotion]=useState(false);
 useEffect(()=>{const preference=window.matchMedia('(prefers-reduced-motion: reduce)'),update=()=>setReduceMotion(preference.matches);update();preference.addEventListener?.('change',update);return()=>preference.removeEventListener?.('change',update);},[]);
 useEffect(()=>{if(!moving||reduceMotion)return;const timer=setInterval(()=>setClock(Date.now()),50);return()=>clearInterval(timer);},[moving,reduceMotion]);
 return <div className="minecart-layer" aria-label="运输矿车">{carts.map(cart=>{
  const route=cart.route||[],current=route[cart.routeIndex]||cart,next=route[cart.routeIndex+(cart.direction||1)]||current;
  const nextX=cart.nextX??next.x,nextY=cart.nextY??next.y,progress=cart.moving&&!reduceMotion?Math.max(0,Math.min(.98,((moving?clock:Date.now())+clockSync.current.offset-(cart.stepStartedAt??cart.updatedAt??now))/(cart.stepDurationMs||cart.stepMs||650))):0;
  const x=cart.x+(nextX-cart.x)*progress,y=cart.y+(nextY-cart.y)*progress,load=cart.load??Object.values(cart.cargo||{}).reduce((sum:number,n:any)=>sum+(typeof n==='number'?n:0),0),cargo=Object.keys(cart.cargo||{}).find(k=>cart.cargo[k]>0);
  return <button key={cart.id} type="button" className={`moving-minecart ${cart.moving?'rolling':'parked'} ${load?'has-cargo':''}`} style={{left:`${(x+.5)/size*100}%`,top:`${(y+.5)/size*100}%`,width:`${100/size}%`,height:`${100/size}%`} as CSSProperties} onPointerDown={e=>e.stopPropagation()} onClick={e=>{e.stopPropagation();onCartClick?.(cart);}} aria-label={`运输矿车 · ${cart.moving?'行驶中':cart.atStation?'装卸站':'已停车'} · 货物 ${load}/${cart.capacity||64}`} title={`运输矿车 · ${cart.moving?'沿轨道行驶':'点击装卸货物'} · ${load}/${cart.capacity||64}`}>
   {cargo&&<span className="cart-cargo"><MinecraftTexture kind={cargo} size="100%"/></span>}<MinecraftTexture kind="minecart" size="100%" className="cart-body"/>{load>0&&<b className="cart-load">{load}</b>}{cart.moving&&<i className="cart-sparks"/>}
  </button>;
 })}</div>;
}

/** Only a server-projected cart is drawn here; animation never moves inventory. */
export function MinecartVisual({cart,now=Date.now()}:{cart:Record<string,any>,now?:number}){
 const cargo=Object.entries(cart.cargo||{}) as [string,number][],count=Number(cart.cargoCount??cargo.reduce((sum,[,qty])=>sum+Number(qty),0));
 const frame=useRef({id:cart.id,at:cart.moveStartedAt,age:Math.max(0,now-Number(cart.moveStartedAt||now))});
 if(frame.current.id!==cart.id||frame.current.at!==cart.moveStartedAt)frame.current={id:cart.id,at:cart.moveStartedAt,age:Math.max(0,now-Number(cart.moveStartedAt||now))};
 const dx=Number(cart.fromX??cart.x)-Number(cart.x),dy=Number(cart.fromY??cart.y)-Number(cart.y),age=frame.current.age;
 const moving=cart.moving&&age<Number(cart.stepMs||1000)&&(dx!==0||dy!==0);
 return <span className={`scene-minecart-motion ${moving?'is-moving':''} ${count?'is-loaded':''}`} data-minecart={cart.id} data-cart-moving={cart.moving?'true':'false'} style={{'--cart-from-x':`${dx*100}%`,'--cart-from-y':`${dy*100}%`,'--cart-step':`${Number(cart.stepMs||1000)}ms`,'--cart-delay':`${-age}ms`} as CSSProperties}>
  <span className="scene-cart-body"><MinecraftTexture kind="minecart" size="100%"/>{count>0&&<><span className="scene-cart-cargo"><MinecraftTexture kind={cargo[0]?.[0]||'coal'} size="100%"/></span><b>{count}</b></>}{cart.moving&&<i className="scene-cart-wheels"/>}</span>
 </span>;
}
