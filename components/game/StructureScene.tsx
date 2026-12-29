'use client';
import {type CSSProperties} from 'react';
import {AMETHYST_REGROW_MS,CART_STEP_MS} from '../../game/config.mjs';
import {gameDurationMs} from '../../game/time.mjs';
import {MinecraftTexture} from './MinecraftVisuals';
import '../../app/structures.css';

export const STRUCTURE_GUIDE:Record<string,{name:string,material:string,depth:string,loot:string[],mobs:string[],text:string}>={
 trial_chamber:{name:'试炼密室',material:'tuff',depth:'中层 / 深层',loot:['copper_block','copper','tuff'],mobs:['breeze','bogged'],text:'铜柱划开凝灰岩长廊。铜矿与铜块富集；解锁等级后，小心旋风人与沼骸。'},
 mineshaft:{name:'废弃矿井',material:'stone',depth:'中层',loot:['coal','stick','iron'],mobs:['spider','zombie'],text:'这里盛产煤炭。补齐两侧洞口之间的断轨，矿车就会自动驶入。动力铁轨自带红石，始终通电且防爆，探测灯可在开箱前检查经过的矿车。'},
 stronghold:{name:'要塞',material:'stone_bricks',depth:'深层',loot:['lapis','iron','gold'],mobs:['enderman','skeleton'],text:'石砖走廊连接图书馆与末地门房。下界共同收集十二颗末影之眼后开启门；进入末地后，可回图书馆公共附魔。'},
 amethyst_geode:{name:'紫水晶晶洞',material:'calcite',depth:'中层 / 深层',loot:['amethyst','calcite','smooth_basalt'],mobs:[],text:`玄武岩包裹方解石与紫水晶。母岩不会被挖掉、覆盖或部署物品；成熟晶簇可收获，并在 ${AMETHYST_REGROW_MS/1000} 秒后再次长成。`},
 dungeon:{name:'地牢',material:'mossy_cobblestone',depth:'中层',loot:['iron','gold','mossy_cobblestone'],mobs:['zombie','skeleton','spider'],text:'圆石与苔石围出封闭牢室。当地的僵尸、骷髅或蜘蛛只会在个人等级系统解锁后成为威胁。'},
 trail_ruins:{name:'古迹废墟',material:'terracotta',depth:'浅层',loot:['map','scope','shield'],mobs:['zombie','spider'],text:'陶瓦残墙与古老器皿散落在浅层。普通收获常伴随功能物资；比浅层矿带危险，也值得仔细探索。'},
 ancient_city:{name:'远古城市',material:'sculk',depth:'深层',loot:['diamond','lapis','redstone'],mobs:['warden'],text:'幽匿覆盖旧城，石径穿过黑暗。挖掘积累噪声；等级解锁后可能唤醒监守者，封锁整片区域。'}
};
export function sceneDescription(scene:Record<string,any>,now=Date.now()){
 const names:Record<string,string>={rail:'运输铁轨',walkway:'木质步道',support:'木质支架',minecart:'运输矿车',trial_walkway:'试炼长廊',copper_column:'铜柱',hall:'要塞走廊',library:'图书馆',enchanting_table:'公共附魔台',end_frame:'末地门框',end_portal:'末地门房',geode_shell:'晶洞外壳',budding_amethyst:'紫水晶母岩',dungeon_wall:'地牢围墙',dungeon_core:'地牢核心',ruin_path:'遗迹残墙',ruin_pot:'古老陶罐',ancient_path:'古城石径'};
 const name=names[scene.kind]||'永久场景';
 if(scene.station==='loading'||scene.station==='unloading')return `${name} · 历史货运站台`;
 if(scene.kind==='rail'||scene.kind==='minecart')return `${name} · 补齐入口与出口间的断轨，动力轨自带红石，接通后自动通车`;
 if(scene.renewable)return `${name} · ${scene.ready||scene.readyAt<=now?'晶簇成熟，点击收获':`晶簇生长中，${Math.max(1,Math.ceil((scene.readyAt-now)/1000))} 秒`} · 不可覆盖`;
 return `${name} · ${scene.allowsTools&&!scene.decoration&&!scene.protected&&scene.kind!=='dungeon_core'?'可放火把，场景永久保留':'受保护的建筑'}`;
}

/** Architecture outside the board never blocks a mine, a tool, or a drag. */
export function StructureBackdrop({structure}:{structure?:string}){
 if(!structure||!STRUCTURE_GUIDE[structure])return null;
 const material=({mineshaft:'oak_log',trial_chamber:'copper_block',stronghold:'stone_bricks',amethyst_geode:'amethyst_block',dungeon:'mossy_cobblestone',trail_ruins:'terracotta',ancient_city:'deepslate'} as Record<string,string>)[structure];
 return <div className={`structure-backdrop architecture-${structure}`} aria-hidden="true">
  <div className="architecture-rim">{Array.from({length:16},(_,i)=><span key={i} style={{'--arch-i':i} as CSSProperties}><MinecraftTexture kind={material} asBlock size="100%"/></span>)}</div>
  {structure==='mineshaft'&&<><div className="mine-timber left"><MinecraftTexture kind="oak_log" asBlock size="100%"/></div><div className="mine-timber right"><MinecraftTexture kind="oak_log" asBlock size="100%"/></div><div className="mine-crossbeam"><MinecraftTexture kind="oak_planks" asBlock size="100%"/></div><i className="mine-lantern left"/><i className="mine-lantern right"/></>}
  {structure==='trial_chamber'&&<><i className="trial-pipe left"/><i className="trial-pipe right"/><div className="trial-crest"><MinecraftTexture kind="copper_block" asBlock size="100%"/></div><i className="trial-smoke"/></>}
  {structure==='stronghold'&&<><i className="stronghold-tower left"/><i className="stronghold-tower right"/><span className="architecture-region-sign structure-legend">图书馆 · 末地门房</span></>}
  {structure==='amethyst_geode'&&<><div className="geode-rim outer"/><div className="geode-rim inner"/>{Array.from({length:6},(_,i)=><span className="geode-spire" key={i} style={{'--spire':i} as CSSProperties}><MinecraftTexture kind="amethyst_cluster" size="100%"/></span>)}</>}
  {structure==='dungeon'&&<><i className="dungeon-bars left"/><i className="dungeon-bars right"/><span className="dungeon-chain left"/><span className="dungeon-chain right"/></>}
  {structure==='trail_ruins'&&<><i className="ruin-arch left"/><i className="ruin-arch right"/><span className="ruin-pot"><MinecraftTexture kind="decorated_pot" size="100%"/></span></>}
  {structure==='ancient_city'&&<><i className="ancient-spire left"/><i className="ancient-spire right"/><i className="ancient-aura"/></>}
 </div>;
}

/** Rail geometry comes from the same neighbour graph used by cart movement. */
export function RailVisual({rail,className=''}:{rail:Record<string,any>,className?:string}){
 const connections:string[]=rail.connections||[],pair=[...connections].sort().join('');
 const orientation=connections.length>2?'junction':({NS:'vertical',EW:'horizontal',EN:'ne',NW:'nw',ES:'se',SW:'sw'} as Record<string,string>)[pair]||rail.orientation||'horizontal';
 const corner=['ne','nw','se','sw'].includes(orientation),angle=({ne:-90,nw:180,se:0,sw:90} as Record<string,number>)[orientation]||0;
 return <span className={`rail-visual rail-${orientation} ${rail.placed?'rail-player-placed':''} ${className}`} aria-hidden="true" data-rail-shape={orientation}>
  {orientation==='junction'?<>{connections.map(d=><span className={`rail-arm rail-arm-${d}`} key={d}><MinecraftTexture kind="rail" asBlock size="100%" style={{transform:`rotate(${d==='E'||d==='W'?90:0}deg)`}}/></span>)}<i className="rail-switch-pin"/></>:<MinecraftTexture kind={corner?'rail_corner':'rail'} asBlock size="100%" style={{transform:`rotate(${corner?angle:orientation==='horizontal'?90:0}deg)`}}/>}
  {(rail.station==='loading'||rail.station==='unloading')&&<i className={`rail-station-marker station-${rail.station}`}/>}
 </span>;
}

/** The entity only animates server-confirmed movement; cargo remains authoritative. */
export function MinecartVisual({cart,now=Date.now()}:{cart:Record<string,any>,now?:number}){
 const moving=!!cart.moving,dx=Math.max(-1,Math.min(1,Number(cart.fromX??cart.x)-Number(cart.x))),dy=Math.max(-1,Math.min(1,Number(cart.fromY??cart.y)-Number(cart.y)));
 const fresh=moving&&now-Number(cart.lastMovedAt||0)<gameDurationMs(4000);
 const cargo=Object.entries(cart.cargo||{}).filter(([,n])=>Number(n)>0),angle=({N:-90,E:0,S:90,W:180} as Record<string,number>)[cart.direction]||0;
 return <span className={`minecart-visual ${moving?'cart-running':''} ${cargo.length?'cart-loaded':''}`} aria-hidden="true" data-cart-id={cart.id}>
  <span key={`${cart.id}:${cart.lastMovedAt}`} className={`minecart-movement ${fresh?'cart-gliding':''}`} style={{'--cart-dx':`${dx*100}%`,'--cart-dy':`${dy*100}%`,'--cart-step':`${cart.stepMs||CART_STEP_MS}ms`,'--cart-direction':`${angle}deg`} as CSSProperties}>
   <span className="minecart-cargo">{cargo.slice(0,3).map(([kind],i)=><MinecraftTexture key={kind} kind={kind} size="48%" style={{left:`${i*19+9}%`,top:`${i%2?1:6}%`}}/>)}</span>
   <MinecraftTexture kind="minecart" size="86%" className="minecart-body"/>
   <i className="minecart-wheel wheel-left"/><i className="minecart-wheel wheel-right"/><i className="minecart-direction"/>
   {Number(cart.load)>0&&<b className="minecart-load">{cart.load}</b>}
  </span>
 </span>;
}

/** Preserved floor beneath deployed items; renewal is authoritative server state. */
export function SceneFloor({scene,rail,cart,now=Date.now(),portalActive=false}:{scene:Record<string,any>,rail?:Record<string,any>,cart?:Record<string,any>,now?:number,portalActive?:boolean}){
 const ready=scene.ready||scene.renewable&&scene.readyAt<=now,isRail=!!rail||scene.kind==='rail'||scene.kind==='minecart';
 return <span className={`scene-floor scene-${scene.kind} ${scene.protected?'scene-protected':''} ${ready?'crystal-ready':''}`} aria-hidden="true" data-scene-kind={scene.kind}>
  <MinecraftTexture kind={scene.floor||'stone'} asBlock size="100%" className="scene-ground"/>
  {isRail&&<RailVisual rail={rail||scene}/>}
  {scene.decoration&&scene.decoration!=='rail'&&scene.decoration!=='minecart'&&scene.kind!=='budding_amethyst'&&<MinecraftTexture kind={scene.decoration} asBlock={!['enchanting_table','decorated_pot'].includes(scene.decoration)} size="100%" className="scene-decoration"/>}
  {(cart||scene.decoration==='minecart')&&<MinecartVisual cart={cart||{id:'tour-cart',x:0,y:0,direction:'E'}} now={now}/>}
  {scene.kind==='budding_amethyst'&&<><MinecraftTexture kind="budding_amethyst" asBlock size="100%" className="scene-mother-rock"/><MinecraftTexture kind="amethyst_cluster" size="70%" className={`scene-crystal ${ready?'grown':'growing'}`}/>{ready&&<i className="crystal-glint"/>}</>}
  {scene.kind==='end_portal'&&<span className={`scene-end-well ${portalActive?'active':''}`}>{portalActive&&<MinecraftTexture kind="portal" asBlock animated size="100%"/>}<i/><i/><i/></span>}
  {scene.kind==='enchanting_table'&&<i className="scene-enchant-glow"/>}
 </span>;
}
