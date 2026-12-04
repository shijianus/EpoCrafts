'use client';
import {useEffect,useRef,useState} from 'react';
import {createWorld,join,act,tick,view,generateRegion} from '../../game/engine.mjs';
import {STRUCTURES} from '../../game/config.mjs';
import {MinecraftTexture} from './MinecraftVisuals';
import {SceneFloor,MinecartLayer} from './StructureScene';
import {CartCargoPanel} from './Inventory';
import {playMinecraftSound} from './MinecraftAudio';
import '../../app/inventory.css';
import '../../app/expedition-lessons.css';

type Obj=Record<string,any>;
const project=view as unknown as (world:any,player:string,now:number)=>Obj;
function createWorkshop(){
 const now=Date.now(),world:Obj=createWorld({id:'cargo-workshop',seed:252511,now});
 join(world,{id:'trainee',name:'练习矿工'},now);
 const player=world.players.trainee;
 const region=(generateRegion as any)(world,{dimension:'overworld',gx:0,gy:1,depth:1,forceStratum:'middle',forceStructure:STRUCTURES.find(s=>s.id==='mineshaft')},now);
 player.regionId=region.id;player.inventory={...player.inventory,coal:12,stone:24,iron:6};region.nextSpawnAt=now+86400000;
 return world;
}
/** Runs the production cargo reducer and clock in an isolated browser world. */
export function CargoPractice({sound}:{sound:boolean}){
 const live=useRef<Obj|null>(null);if(!live.current)live.current=createWorkshop();
 const [state,setState]=useState<Obj>(()=>project(live.current,'trainee',Date.now()));
 const [message,setMessage]=useState('先装入煤炭或石头，再发车。观察矿车拐弯，到站停好后取回货物。');
 const [loaded,setLoaded]=useState(false),[travelled,setTravelled]=useState(false),[unloaded,setUnloaded]=useState(false);
 const origin=useRef<string|null>(null),cart=state.region.carts?.[0];
 useEffect(()=>{const timer=window.setInterval(()=>{if(document.visibilityState==='hidden')return;const now=Date.now();tick(live.current,now);setState(project(live.current,'trainee',now));},200);return()=>window.clearInterval(timer);},[]);
 useEffect(()=>{if(!cart)return;const here=`${cart.x}:${cart.y}`;if(!origin.current)origin.current=here;if(loaded&&here!==origin.current)setTravelled(true);},[cart?.x,cart?.y,loaded]);
 function perform(action:Obj){
  const world=structuredClone(live.current),now=Date.now();
  try{const text=act(world,'trainee',action,now);live.current=world;setState(project(world,'trainee',now));setMessage(String(text||'操作完成。'));if(action.type==='load_cart')setLoaded(true);if(action.type==='unload_cart'&&travelled)setUnloaded(true);if(sound)playMinecraftSound('minecart');}
  catch(error){setMessage(error instanceof Error?error.message:'检查矿车位置和材料数量后重试。');}
 }
 return <div className="practice-layout cart-practice expedition-lesson"><div className="practice-scene">
  <div className="practice-scene-heading"><span>真实装卸 · 连通弯轨</span><span>背包煤炭 {state.self.inventory.coal||0} · 石头 {state.self.inventory.stone||0}</span></div>
  <div className="practice-grid cart-practice-grid cargo-workshop-board" role="group" aria-label="矿车运输练习矿区">
   {state.region.tiles.map((tile:Obj)=><div className="practice-tile" key={`${tile.x}:${tile.y}`} title={tile.scene?'轨道与矿井场景':'石头矿体'}>{tile.scene?<SceneFloor scene={tile.scene} cart={null} now={state.world.now}/>:<MinecraftTexture kind={tile.material} asBlock size="100%"/>}</div>)}
   <MinecartLayer carts={state.region.carts||[]} now={state.world.now} size={10}/>
  </div>
  <div className="cargo-progress"><span className={loaded?'complete':''}>已装货</span><span className={travelled?'complete':''}>已运输</span><span className={unloaded?'complete':''}>已卸货</span></div>
  <p className="inventory-practice-message" role="status">{message}</p>
  <div className="practice-real-rule"><b>车上物资来自你的背包</b><p>装车扣除库存，到站卸货原数返还；最多装 64 件。轨道上的位置由正式游戏相同的规则推进。环线也会在下一站停靠；途中可以暂停，回到车站再装卸。每位矿工只能取回自己装入的货物。</p></div>
  {unloaded&&<p className="practice-complete">你已经完成装货、发车、运输和卸货。背包与货箱的总材料数量保持不变。</p>}
  <p className="guide-muted">练习在当前页面内运行，不影响正式矿局的资产。</p>
 </div><aside className="cart-practice-controls"><CartCargoPanel cart={cart} self={state.self} onAction={perform}/></aside></div>;
}
