'use client';
import {useEffect,useRef,useState} from 'react';
import {createWorld,join,act,tick,view,generateRegion} from '../../game/engine.mjs';
import {STRUCTURES} from '../../game/config.mjs';
import {MinecraftTexture} from './MinecraftVisuals';
import {SceneFloor} from './StructureScene';
import {Sprite,label} from './Icons';
import {playMinecraftSound} from './MinecraftAudio';
import {ConfigurableHotbar,InventoryWorkbench,MinecartInventory,DEFAULT_HOTBAR,inventoryEntries,resolveInventoryEntry,type InventoryEntry} from './InventoryWorkbench';
import '../../app/inventory-workbench.css';
import '../../app/expedition-lessons.css';

type Obj=Record<string,any>;
const BASE=1_800_000_000_000;
function demoWorld(mode:string){
 const w:Obj=createWorld({id:`isolated-v25-${mode}`,seed:252511,now:BASE});
 const p=join(w,{id:'practice-miner',name:'练习矿工'},BASE);
 let r=w.regions[p.regionId];
 p.tools=[{id:'practice-pick',type:'diamond_pickaxe',durability:120,maxDurability:120,enchants:{},durabilityVersion:7}];p.equippedToolId='practice-pick';
 p.inventory={obsidian:10,flint:1,torch:4,bucket:1,stone:24,coal:12,iron:6,stick:6};
 if(mode==='cart'){
  r=(generateRegion as any)(w,{dimension:'overworld',gx:0,gy:1,depth:1,forceStratum:'middle',forceStructure:STRUCTURES.find((s:Obj)=>s.id==='mineshaft')},BASE);
  p.regionId=r.id;
 }else{
  r.lavaFields=[];r.monsters=[];r.portals=[];
  for(const t of r.tiles){t.dug=true;t.bedrock=false;t.outcome=null;t.revealed={kind:'empty',name:'练习空地',amount:0,at:BASE};t.lava=null;t.secondaryTnt=null;t.bonuses=[];}
  r.dug=0;
 }
 return {world:w,now:BASE};
}
/** The same engine validates this isolated world. No HTTP, session or live room. */
function usePracticeWorld(mode:string){
 const live=useRef<Obj|null>(null);if(!live.current)live.current=demoWorld(mode);
 const project=(world:Obj,now:number):Obj=>(view as any)(world,'practice-miner',now);
 const [state,setState]=useState<Obj>(()=>project(live.current!.world,BASE));
 const [message,setMessage]=useState('');
 const [successes,setSuccesses]=useState<string[]>([]);
 function dispatch(action:Obj){
  const session=live.current!,world=structuredClone(session.world),now=session.now+400;
  try{
   const text=act(world,'practice-miner',action,now);
   live.current={world,now};setState(project(world,now));setMessage(text||'操作已完成。');setSuccesses(old=>old.includes(action.type)?old:[...old,action.type]);return true;
  }catch(error){setMessage(error instanceof Error?error.message:'这次操作无法完成。');return false;}
 }
 useEffect(()=>{
  if(mode!=='cart')return;
  const interval=window.setInterval(()=>{const session=live.current!,now=session.now+250;tick(session.world,now);session.now=now;setState(project(session.world,now));},250);
  return()=>window.clearInterval(interval);
 },[mode]);
 return {state,message,setMessage,dispatch,successes};
}

export function PortalPractice({sound}:{sound:boolean}){
 const {state,message,setMessage,dispatch}=usePracticeWorld('portal');
 const [held,setHeld]=useState('obsidian');
 const inNether=state.region.dimension==='nether',portal=state.region.portals.find((p:Obj)=>p.type==='nether');
 const count=state.self.inventory.obsidian||0;
 function use(x:number,y:number){
  if(portal?.active&&!state.region.tiles[y*10+x]?.portal){setMessage('传送门已经亮起，点击紫色门面或黑曜石门框才能穿越。');return;}
  const ok=portal?.active?dispatch({type:'enter',portalId:portal.id}):dispatch(held==='flint'?{type:'ignite',x,y}:held==='retrieve'?{type:'retrieve',x,y}:{type:'obsidian',x,y});
  if(ok&&held==='flint'&&!portal?.active)setMessage('传送门已点燃。直接点击紫色门面或黑曜石门框进入下界，无需切换手持物品。');
  if(ok&&sound)playMinecraftSound(held==='flint'||portal?.active?'portal':'mine');
 }
 return <div className="practice-layout expedition-lesson"><div className="practice-scene">
  <div className="practice-scene-heading"><span>真实规则 · 独立练习</span><span>{inNether?'下界已抵达':portal?.active?'传送门已激活':`黑曜石 ${count} / 10`}</span></div>
  {inNether?<div className="portal-arrival"><MinecraftTexture kind="portal" asBlock animated size="100%"/><div><Sprite item="flint" size={52}/><h3>你已经穿过地狱门</h3><p>武器资格已解锁，回程入口已保存。</p><button className="primary" onClick={()=>dispatch({type:'return'})}>返回主世界</button></div></div>:<div className="practice-grid portal-practice-grid" role="group" aria-label="逐格搭建传送门练习">
   {Array.from({length:25},(_,i)=>{const x=i%5+2,y=Math.floor(i/5)+1,t=state.region.tiles[y*10+x],frame=x>=3&&x<=5&&y>=1&&y<=4&&(x===3||x===5||y===1||y===4),inside=x===4&&y>=2&&y<=3;return <button key={i} aria-label={`搭门练习 ${x+1},${y+1} · ${t.portal?portal?.active?'已激活传送门，点击进入':'门框':t.deployment?'已放置黑曜石':frame?'建议门框位置':inside?'门内空地':'空地'}`} className={`practice-tile open ${frame&&!t.deployment&&!t.portal?'frame-guide':''} ${inside?'portal-interior':''}`} onClick={()=>use(x,y)}>
    {t.deployment||t.portal&&frame?<MinecraftTexture kind="obsidian" asBlock size="100%"/>:t.portal&&inside&&portal?.active?<MinecraftTexture kind="portal" asBlock animated size="100%"/>:<span className="frame-guide-label">{frame?'放置':inside?'留空':''}</span>}
   </button>;})}
  </div>}
  {!inNether&&<div className="practice-tools"><button className={held==='obsidian'?'selected':''} onClick={()=>setHeld('obsidian')}><Sprite item="obsidian" size={30}/>黑曜石 ×{count}</button><button className={held==='flint'?'selected':''} onClick={()=>setHeld('flint')}><Sprite item="flint" size={30}/>打火石 ×{state.self.inventory.flint||0}</button><button className={held==='retrieve'?'selected':''} onClick={()=>setHeld('retrieve')}>收回自己放的方块</button></div>}
 </div><aside className="practice-instructions"><span className="practice-label">搭建 · 点燃 · 穿越</span><h3>地狱门，亲手搭出来</h3><p className="practice-live-message" role="status">{message||'练习已经准备好空地、10 块黑曜石和一枚打火石。先手持黑曜石，把描边的 3×4 外框逐格摆满；中间两格留空。'}</p><ol className="lesson-steps"><li>点十个描边位置放置黑曜石，包括四角。</li><li>选打火石，点门框或中间空格。完整才点燃，失败不耗打火石。</li><li>紫色传送门亮起后直接点击进入。</li></ol><div className="practice-real-rule"><b>正式矿局也这样操作</b><p>先挖空整块门区域，再把黑曜石放进快捷栏逐格摆放。支持宽 3–5、高 4–5 的完整矩形，不需要先取得铁桶资格。门内不能放方块、火把或流体；摆错的自放方块可以收回。每座门仍遵循四人、每人一次往返的限制。</p></div>{state.self.netherUnlocked&&<p className="practice-complete">搭门、打火石点燃和进入地狱已全部完成。</p>}</aside></div>;
}

export function InventoryPractice({sound}:{sound:boolean}){
 const {state,message,setMessage,dispatch,successes}=usePracticeWorld('inventory');
 const [slots,setSlots]=useState<(string|null)[]>(DEFAULT_HOTBAR),[selectedIndex,setSelectedIndex]=useState(0),[assigning,setAssigning]=useState<InventoryEntry|null>(null),[bag,setBag]=useState(true);
 const entries=inventoryEntries(state.self),held=resolveInventoryEntry(slots[selectedIndex],entries,state.self);
 function assign(index:number,binding:string,from?:number){setSlots(old=>{const next=[...old],source=from??old.indexOf(binding);if(source>=0&&source!==index)next[source]=old[index];next[index]=binding;return next;});setSelectedIndex(index);setAssigning(null);setMessage(`已经放进快捷栏第 ${index+1} 格；背包库存没有被复制或消耗。现在点击左边空地使用。`);}
 function select(index:number){if(assigning){assign(index,assigning.binding);return;}setSelectedIndex(index);const entry=resolveInventoryEntry(slots[index],entries,state.self);if(entry?.tool)dispatch({type:'equip',toolId:entry.tool.id});}
 function clear(index:number){setSlots(old=>old.map((value,i)=>i===index?null:value));setMessage('清空的是快捷栏位置，物品仍在背包中。');}
 function hold(binding:string){const index=slots.indexOf(binding);if(index>=0)select(index);else assign(selectedIndex,binding);if(binding.startsWith('tool:'))dispatch({type:'equip',toolId:binding.slice(5)});}
 function useFloor(x:number,y:number){if(!held){setMessage('这格还没有物品，请从背包拖入或点击数字指派。');return;}const item=held.item;const action=item==='obsidian'?{type:'obsidian',x,y}:item==='torch'?{type:'torch',x,y}:item==='bucket'?{type:'bucket',x,y}:item==='flint'?{type:'ignite',x,y}:held.category==='block'?{type:'place',item,x,y}:null;if(!action){setMessage('选黑曜石、石头或火把试着放在空地。工具要用在未开采方块上，材料可以合成或运输。');return;}if(dispatch(action)&&sound)playMinecraftSound(item==='torch'?'torch':'mine');}
 useEffect(()=>{function key(e:KeyboardEvent){if((e.target as HTMLElement).closest('input,select,textarea'))return;if(/^[1-9]$/.test(e.key)){e.preventDefault();select(Number(e.key)-1);}if(e.key.toLowerCase()==='e'){e.preventDefault();setBag(v=>!v);}}window.addEventListener('keydown',key);return()=>window.removeEventListener('keydown',key);});
 return <div className="inventory-practice expedition-lesson"><div className="inventory-practice-world"><span className="practice-label">整理背包，立即动手</span><h3>你的物品，你的顺序</h3><p role="status" className="inventory-practice-message">{message||'在右边选黑曜石，点击“放入位置”中的 9，或拖到第九格。然后选择它，点击下方空地放置。'}</p><div className="practice-grid" role="group" aria-label="背包放置练习">{Array.from({length:25},(_,i)=>{const x=i%5,y=Math.floor(i/5),t=state.region.tiles[y*10+x];return <button key={i} className="practice-tile open" aria-label={`背包练习空地 ${x+1},${y+1}${t.deployment?'，已放置'+label(t.deployment.kind):t.torch?'，已有火把':''}`} onClick={()=>useFloor(x,y)}>{t.deployment?<MinecraftTexture kind={t.deployment.kind} asBlock size="100%"/>:t.torch?<Sprite item="torch" size={60}/>:null}</button>;})}</div><div className="practice-hotbar"><ConfigurableHotbar slots={slots} selectedIndex={selectedIndex} entries={entries} self={state.self} bagOpen={bag} assigning={assigning} disabled={false} onSelect={select} onAssign={assign} onClear={clear} onOpenBag={()=>setBag(v=>!v)} onCancelAssign={()=>setAssigning(null)}/></div><p className="practice-real-rule">1–9 选择 · E 打开背包 · 拖动交换 · 右键清空。触屏可选物品后点数字格。快捷栏保存位置，不创造物品。</p>{successes.some(x=>['obsidian','place','torch'].includes(x))&&<p className="practice-complete">你已从背包选择并使用了真实练习物品。放置会消耗一件库存。</p>}</div>{bag&&<div className="inventory-practice-bag"><InventoryWorkbench self={state.self} entries={entries} slots={slots} selectedIndex={selectedIndex} disabled={false} onUse={hold} onAssign={assign} onStartAssign={setAssigning} onClear={clear} onAction={dispatch} onCraft={()=>setMessage('工作台的批量操作在上方“批量合成”练习中。正式游戏可直接切到背包中的合成页。')}/></div>}</div>;
}

export function CartPractice({sound}:{sound:boolean}){
 const {state,message,dispatch}=usePracticeWorld('cart');
 const cart=state.region.minecarts?.[0];
 const [loaded,setLoaded]=useState(false),[travelled,setTravelled]=useState(false),[unloaded,setUnloaded]=useState(false);
 const origin=useRef<string|null>(null);
 useEffect(()=>{if(!cart)return;const here=`${cart.x}:${cart.y}`;if(!origin.current)origin.current=here;if(loaded&&here!==origin.current)setTravelled(true);},[cart?.x,cart?.y,loaded]);
 function action(value:Obj){if(dispatch(value)){if(value.mode==='load')setLoaded(true);if(value.mode==='unload'&&travelled)setUnloaded(true);if(sound)playMinecraftSound('minecart');}}
 return <div className="practice-layout cart-practice expedition-lesson"><div className="practice-scene"><div className="practice-scene-heading"><span>连通弯轨 · 实际装卸</span><span>{cart?.moving?'运输中':'等待发车'}</span></div><div className="practice-grid cart-practice-grid" role="group" aria-label="矿车运输练习矿区">{state.region.tiles.map((t:Obj)=><div className="practice-tile" key={`${t.x}:${t.y}`} title={t.minecart?'运输矿车':t.scene?'轨道与矿井场景':'石头矿体'}>{t.scene?<SceneFloor scene={t.scene} minecart={t.minecart||null} now={state.world.now}/>:<MinecraftTexture kind={t.material} asBlock size="100%"/>}</div>)}</div><div className="cargo-progress"><span className={loaded?'complete':''}>已装货</span><span className={travelled?'complete':''}>已运输</span><span className={unloaded?'complete':''}>已卸货</span></div><p className="inventory-practice-message" role="status">{message||'从右侧装入煤炭或石头，点击发车。观察矿车转过弯道，再停车、取回货物。'}</p><div className="practice-real-rule"><b>车厢有真正的库存</b><p>装车从背包扣除，卸货原数返还；行驶中先停车再装卸。货物随矿车沿连通轨道移动，最多 64 件，不会在旧车位留下第二份。其他矿工能看到运输过程，只有货主能操作载货车。</p></div>{unloaded&&<p className="practice-complete">已完成装货、发车、移动、停车和卸货。</p>}</div><aside className="cart-practice-controls">{cart?<MinecartInventory cart={cart} self={state.self} disabled={false} onAction={action}/>:<p>矿车正在准备中。</p>}</aside></div>;
}
