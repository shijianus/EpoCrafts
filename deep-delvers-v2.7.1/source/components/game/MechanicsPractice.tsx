'use client';
import {useEffect,useRef,useState} from 'react';
import {act,tick,view} from '../../game/engine.mjs';
import {createPracticeScenario,PORTAL_OUTLINE,CARGO_ROUTE} from './practice-scenarios.mjs';
import {Sprite,label} from './Icons';
import {MinecraftTexture} from './MinecraftVisuals';
import {RailVisual,MinecartVisual} from './StructureScene';
import {Backpack,Hotbar,CartPanel,heldMode,itemInstruction,useInventoryLayout,type ItemRef} from './InventorySlots';
import {resolveSlot,slotKey} from './inventory-model.mjs';
import {playMinecraftSound,type MinecraftSound} from './MinecraftAudio';
type Obj=Record<string,any>;

export function MechanicsPractice({kind,sound=false}:{kind:'portal'|'cargo'|'inventory';sound?:boolean}){
 const scenario=useRef<ReturnType<typeof createPracticeScenario>|null>(null);
 if(!scenario.current)scenario.current=createPracticeScenario(kind);
 const [state,setState]=useState<Obj>(scenario.current.state),[message,setMessage]=useState(kind==='portal'?'在虚线位置逐块放好 10 块黑曜石，再拿打火石点框内空格。':kind==='cargo'?'先在描边的缺口补一格铁轨；再把矿车放在左侧起点。':'点击背包里的物品，用下方数字分配快捷位；也可以直接拖动交换。'),[bagOpen,setBagOpen]=useState(kind==='inventory'),[cartId,setCartId]=useState<string|null>(null),[delivered,setDelivered]=useState(false),[travelled,setTravelled]=useState(false);
 const layout=useInventoryLayout('');
 const initialLayout=useRef(JSON.stringify(layout.slots));
 const self=state.self||{},region=state.region||{},held=resolveSlot(layout.slots[layout.selected],self),mode=heldMode(held.item);
 const cart=(region.carts||[]).find((c:Obj)=>c.id===cartId),portal=(region.portals||[]).find((p:Obj)=>p.type==='nether');
 useEffect(()=>{layout.select(kind==='portal'?3:kind==='cargo'?5:0);},[kind]);
 useEffect(()=>{const timer=setInterval(()=>{const s=scenario.current!;tick(s.world,Date.now());setState(view(s.world,s.playerId,Date.now()));},350);return()=>clearInterval(timer);},[]);
 useEffect(()=>{if((region.carts||[]).some((c:Obj)=>c.x===4&&c.y===3&&c.load>0))setTravelled(true);},[region.carts]);
 function command(action:Obj){
  const s=scenario.current!;
  try{
   const copy=structuredClone(s.world),text=act(copy,s.playerId,action,Date.now());s.world=copy;
   const next=view(copy,s.playerId,Date.now());setState(next);setMessage(String(text||'操作完成。'));
   if(action.type==='cart'&&action.mode==='place'){const added=next.region.carts.find((c:Obj)=>c.x===action.x&&c.y===action.y);if(added)setCartId(added.id);}
   if(action.type==='cart'&&action.mode==='unload'&&travelled)setDelivered(true);
   if(action.type==='return')setMessage('已从下界安全返回主世界。逐格搭门、点燃、进入和返回都已完成。');
   if(sound){const cue:MinecraftSound=action.type==='ignite'?'ignite':['enter','return'].includes(action.type)?'portal':action.type==='cart'&&['load','unload'].includes(action.mode)?'cargo':action.type==='bucket'?(self.bucketContent?'pour':'fill'):action.type==='retrieve'?'pickup':'place';playMinecraftSound(cue);}
  }catch(error){setMessage(error instanceof Error?error.message:'这一步不能执行，物品没有消耗。');}
 }
 function choose(index:number){layout.select(index);const entry=resolveSlot(layout.slots[index],self);if(entry.tool&&entry.tool.id!==self.equippedToolId)command({type:'equip',toolId:entry.tool.id});}
 function hold(ref:ItemRef){const old=layout.slots.findIndex(r=>slotKey(r)===slotKey(ref)),index=old>=0?old:layout.selected;if(old<0)layout.assign(index,ref);layout.select(index);const entry=resolveSlot(ref,self);if(entry.tool)command({type:'equip',toolId:entry.tool.id});setBagOpen(false);setMessage(`已拿起${label(entry.item)}。${itemInstruction(entry.item,self)}`);}
 function click(tile:Obj){
  const target={x:tile.x,y:tile.y};
  if(tile.portal?.active){command({type:'enter',portalId:tile.portal.id});return;}
  if(tile.cart){setCartId(tile.cart.id);setMessage('货箱已打开。装入石头、沿轨发车，抵达另一端后停车卸货。');return;}
  if(region.dimension==='nether'){setMessage('已抵达下界。点击“从入口返回”完成往返练习。');return;}
  if(mode==='ignite'){command({type:'ignite',...target});return;}
  if(mode==='cart'){command({type:'cart',mode:'place',...target});return;}
  if(mode==='place'){command({type:'place',item:held.item,...target});return;}
  if(mode==='mine'&&(tile.deployment||tile.rail?.placed||tile.torch&&tile.recoverable)){command({type:'retrieve',...target});return;}
  if(mode==='torch'){command({type:'torch',...target});return;}
  setMessage('拿起黑曜石、铁轨、矿车或火把再点空地；放错的自建方块可用镐子回收。');
 }
 useEffect(()=>{const onKey=(e:KeyboardEvent)=>{if(['INPUT','SELECT','TEXTAREA'].includes((e.target as HTMLElement)?.tagName)||e.ctrlKey||e.metaKey)return;if(/^[1-9]$/.test(e.key)){choose(Number(e.key)-1);e.preventDefault();}if(e.key.toLowerCase()==='e'){setBagOpen(v=>!v);e.preventDefault();}};window.addEventListener('keydown',onKey);return()=>window.removeEventListener('keydown',onKey);},[layout.slots,self.equippedToolId]);
 const frameCount=region.dimension==='nether'?10:PORTAL_OUTLINE.filter(({x,y})=>{const t=region.tiles?.find((v:Obj)=>v.x===x&&v.y===y);return t?.deployment?.kind==='obsidian'||t?.portal;}).length;
 const returned=!!self.netherUnlocked&&region.id===scenario.current.startRegionId;
 const inventoryChanged=JSON.stringify(layout.slots)!==initialLayout.current||layout.order.length>0;
 const done=kind==='portal'?returned:kind==='cargo'?delivered:inventoryChanged;
 return <div className={`practice-layout mechanics-practice mechanics-${kind}`}><div className="practice-scene"><div className="practice-scene-heading"><span>{region.dimension==='nether'?'已进入下界':kind==='portal'?`第 ${(region.depth||0)+1} 层 · 深层搭门工地`:'独立操作练习 · 5×5'}</span><span><Sprite item="emerald" size={20}/><b>{(self.balance/100).toFixed(2)}</b></span></div>
  {kind!=='inventory'||!bagOpen?<div className="practice-grid mechanics-grid" aria-label={kind==='portal'?'黑曜石门搭建练习':'轨道运输练习'}>{(region.tiles||[]).filter((t:Obj)=>t.x<5&&t.y<5).map((tile:Obj)=>{
   const frame=kind==='portal'&&region.dimension!=='nether'&&PORTAL_OUTLINE.some(v=>v.x===tile.x&&v.y===tile.y),corner=kind==='cargo'&&tile.x===2&&tile.y===1&&!tile.rail;
   const pf=tile.portal&&(tile.x===tile.portal.x||tile.y===tile.portal.y||tile.x===tile.portal.x+tile.portal.width-1||tile.y===tile.portal.y+tile.portal.height-1);
   return <button key={`${region.id}-${tile.x}-${tile.y}`} className={`practice-tile ${tile.dug?'dug':''} ${frame&&!tile.deployment&&!tile.portal||corner?'target':''}`} onClick={()=>click(tile)} aria-label={`练习方块 ${tile.x+1},${tile.y+1} · ${tile.portal?.active?'已激活传送门':tile.deployment?label(tile.deployment.kind):tile.cart?'矿车':tile.rail?'铁轨':tile.torch?'已放置火把':frame?'门框位置':corner?'缺失的弯道':'空地'}`}><MinecraftTexture kind={tile.portal?(pf?'obsidian':tile.portal.active?'portal':'stone'):(tile.deployment?.kind!=='rail'?tile.deployment?.kind:null)||region.material||'stone'} asBlock size="100%" animated={tile.portal?.active}/>{tile.dug&&!tile.deployment&&!tile.portal&&<span className="practice-empty-floor"/>}{tile.rail&&<RailVisual rail={tile.rail}/>} {tile.cart&&<MinecartVisual cart={tile.cart}/>} {tile.torch&&<span className="tile-standing-torch"><Sprite item="torch" size={44}/></span>}{frame&&!tile.deployment&&!tile.portal&&<span className="practice-frame-guide">黑曜石</span>}{corner&&<span className="practice-frame-guide">补弯道</span>}{kind==='cargo'&&tile.x===0&&tile.y===1&&!tile.cart&&<span className="practice-frame-guide">起点</span>}{kind==='cargo'&&tile.x===4&&tile.y===3&&!tile.cart&&<span className="practice-frame-guide">卸货点</span>}</button>;
  })}</div>:<Backpack self={self} layout={layout} onHold={hold} onUse={item=>command({type:item==='shield'?'shield':'map',...(item==='shield'?{mode:self.shield?'stow':'equip'}:{})})}/>}
  <Hotbar self={self} layout={layout} onSelect={choose} onBag={()=>setBagOpen(v=>!v)} onUse={()=>{}} bagOpen={bagOpen} mode={mode} hint={itemInstruction(held.item,self)}/>
  {kind==='inventory'&&!bagOpen&&<button className="secondary full" onClick={()=>setBagOpen(true)}>打开背包继续编排</button>}
  {self.canReturn&&<button className="primary full practice-return" onClick={()=>command({type:'return'})}>从入口返回主世界</button>}
  {kind!=='inventory'&&bagOpen&&<Backpack self={self} layout={layout} onHold={hold} onUse={()=>{}}/>}
 </div><aside className="practice-instructions"><span className="practice-label">和正式矿局相同的操作</span><h3>{kind==='portal'?'亲手点亮一座地狱门':kind==='cargo'?'让物资经过一个弯道':'把背包变成你的工具台'}</h3><p className="practice-live-message" role="status">{message}</p>
  {kind==='portal'?<ol className="practice-objectives"><li className={frameCount===10?'done':''}>拿黑曜石，填好 10 格门框 <b>{frameCount}/10</b></li><li className={portal?.active||self.netherUnlocked?'done':''}>拿打火石，点门框或内部点燃</li><li className={self.netherUnlocked?'done':''}>点击紫色传送门，进入下界</li><li className={returned?'done':''}>使用回程入口返回主世界</li></ol>:kind==='cargo'?<><ol className="practice-objectives"><li className={region.tiles?.find((t:Obj)=>t.x===2&&t.y===1)?.rail?'done':''}>补上拐角处的铁轨</li><li className={cart?'done':''}>把矿车放在左侧起点，装入石头</li><li className={travelled?'done':''}>发车，观察矿车经过弯道</li><li className={delivered?'done':''}>在另一端停靠并取回物资</li></ol>{cart&&<CartPanel cart={cart} inventory={self.inventory} onAction={command} onClose={()=>setCartId(null)}/>}</>:<><p>拖动背包格子交换位置；拖到快捷栏即可配置。也可以点一个物品，再点“放到快捷栏”中的数字。双击或点“拿在手上”立即选取。</p><p>切换到地图后可以试着放一块石头、插一根火把。快捷位清空只收起引用，物品还在背包。</p></>}
  <div className="practice-real-rule"><b>正式矿局的规则</b><p>{kind==='portal'?'首次搭门需要抵达第 4 层或更深处。本练习位于第 4 层，并提供 10 块黑曜石与 1 个打火石。完整门框最小 3×4，最多 5×5；内部留空，方块逐个消耗，点燃成功才消耗打火石。门最多供 4 人各往返一次；回程入口始终保留。':kind==='cargo'?'矿车总容量 64 件，运输基础材料。停靠时装卸；发车后每 1.2 秒前进一格，按真实相连轨道拐弯，轨端或前车会使它停止。岔路可选方向；自己摆错的空轨可回收。':'快捷栏有 9 个可自由配置的格子，数字 1–9 对应当前排列。道具和数量来自背包；镐子保留独立耐久。打开背包不会阻止你拖动露出的地图。'}</p></div>
  {done&&<p className="practice-complete">已完成！可以重做，或继续下一项练习。</p>}
 </aside></div>;
}
