'use client';
import {useEffect,useRef,useState} from 'react';
import {createWorld,join,act,view} from '../../game/engine.mjs';
import {MinecraftTexture} from './MinecraftVisuals';
import {Sprite,label} from './Icons';
import {InventoryGrid,HotbarSlots,INITIAL_HOTBAR,itemTitle,itemHint} from './Inventory';
import {playMinecraftSound} from './MinecraftAudio';
import '../../app/inventory.css';

type Obj=Record<string,any>;
const projectView=view as unknown as (world:any,playerId:string,now:number)=>any;
const FRAME=new Set(['1:0','2:0','3:0','1:1','3:1','1:2','3:2','1:3','2:3','3:3']);
function makePractice(){
 const now=Date.now(),w:Obj=createWorld({now,seed:2507,id:'local-workshop'});
 join(w,{id:'trainee',name:'练习矿工'},now);
 const p=w.players.trainee,r=w.regions[p.regionId];
 p.balance=3673;p.inventory={...p.inventory,obsidian:14,flint:2,bucket:1,torch:4,stone:12,iron:6,coal:6,scope:1};
 p.hotbar=[...INITIAL_HOTBAR];p.shield=0;
 for(const t of r.tiles)if(t.x<5&&t.y<5){t.dug=true;t.outcome=null;t.secondaryTnt=null;t.bonusItems=[];t.revealed={kind:'empty',name:'练习空地',amount:0,at:now};}
 r.nextSpawnAt=now+86400000;
 return w;
}
/** The workshop runs the production reducer against an isolated in-memory world. */
export function AdventurePractice({kind,sound}:{kind:'inventory'|'portal',sound:boolean}){
 const worldRef=useRef<Obj|null>(null);if(!worldRef.current)worldRef.current=makePractice();
 const [snapshot,setSnapshot]=useState<Obj>(()=>projectView(worldRef.current,'trainee',Date.now())),[slot,setSlot]=useState(kind==='portal'?2:0),[loose,setLoose]=useState<string|null>(null),[message,setMessage]=useState(kind==='portal'?'拿起黑曜石，点击描边的十个空格逐块搭门。放错了可拿镐子收回，再重新摆放。':'点击背包物品，再点下面的快捷栏格子；也可以直接拖动。配置后，点击快捷栏或“拿在手上”使用物品。'),[arranged,setArranged]=useState(false),[entered,setEntered]=useState(false),[bagOpen,setBagOpen]=useState(kind==='inventory');
 const self=snapshot.self,region=snapshot.region,slots:(string|null)[]=self.hotbar||[...INITIAL_HOTBAR],held=slot>=0?slots[slot]:loose;
 function perform(action:Obj){try{const message=act(worldRef.current,'trainee',action,Date.now());setSnapshot(projectView(worldRef.current,'trainee',Date.now()));setMessage(String(message||'操作完成。'));if(action.type==='configure_hotbar'||action.type==='configure_inventory')setArranged(true);if(action.type==='use_item'&&action.item==='flint')setMessage('传送门已经点燃。直接点击紫色门面或黑曜石门框进入下界，无需切换手持物品。');if(action.type==='enter'){setEntered(true);setMessage('点火与穿越成功！你已到达下界，武器兑换已解锁。正式局可以继续收集末影之眼，并从入口返回。');}if(sound)playMinecraftSound(action.type==='enter'||action.item==='flint'?'portal':action.item==='torch'?'torch':'success');}catch(error){setSnapshot(projectView(worldRef.current,'trainee',Date.now()));setMessage(error instanceof Error?error.message:'请检查目标格和手持物品。');}}
 function assign(item:string,index:number,source?:number){const next=[...slots],old=source??next.indexOf(item);if(old===index)return;if(old>=0)next[old]=next[index];next[index]=item;perform({type:'configure_hotbar',slots:next});}
 function hold(item:string){const i=slots.indexOf(item);setSlot(i);setLoose(i<0?item:null);setMessage(itemHint(self,item));if(kind==='inventory')setBagOpen(false);}
 function clear(index:number){const next=[...slots];next[index]=null;perform({type:'configure_hotbar',slots:next});}
 function tileClick(tile:Obj){if(tile.portal?.active){perform({type:'enter',portalId:tile.portal.id});return;}if(!held){setMessage('先从快捷栏拿起黑曜石或打火石。');return;}perform({type:'use_item',item:held,x:tile.x,y:tile.y,confirm:true});}
 useEffect(()=>{const onKey=(event:KeyboardEvent)=>{if((event.target as HTMLElement)?.closest('input,select,textarea'))return;if(/^[1-9]$/.test(event.key)){const index=Number(event.key)-1;setSlot(index);setLoose(null);setMessage(itemHint(self,slots[index]));event.preventDefault();}else if(kind==='inventory'&&event.key.toLowerCase()==='e'){setBagOpen(value=>!value);event.preventDefault();}};window.addEventListener('keydown',onKey);return()=>window.removeEventListener('keydown',onKey);},[self,slots,kind]);
 const built=region.tiles.filter((t:Obj)=>FRAME.has(`${t.x}:${t.y}`)&&(t.deployment?.kind==='obsidian'||t.portal)).length;
 const inNether=region.dimension==='nether';
 return <div className={`practice-layout adventure-practice ${kind==='inventory'?'inventory-workshop':''}`}><div className="practice-scene">
  <div className="practice-scene-heading"><span>独立练习 · {kind==='inventory'?'真实背包操作':inNether?'下界已抵达':'3×4 黑曜石门'}</span><span><Sprite item={kind==='inventory'?'chest':'obsidian'} size={24}/>{kind==='portal'&&!inNether?`${built} / 10 块`:''}</span></div>
  {kind==='inventory'&&bagOpen?<InventoryGrid self={self} slots={slots} selectedSlot={slot} onHold={hold} onAssign={assign} onClear={clear} onOrder={items=>perform({type:'configure_inventory',items})} onAction={perform}/>:inNether?<div className="practice-nether-arrival"><MinecraftTexture kind="portal" animated size={100}/><h3>穿越成功 · 下界</h3><p>黑曜石框架识别、打火石点火、下界创建与传送，均已通过与正式游戏相同的规则执行。</p><button className="primary" onClick={()=>perform({type:'return'})}>从入口返回主世界</button></div>:<div className="practice-grid portal-workshop-grid" role="group" aria-label={kind==='portal'?'下界门逐块搭建练习':'背包物品使用练习'}>{region.tiles.filter((t:Obj)=>t.x<5&&t.y<5).map((tile:Obj)=>{const portal=tile.portal,frame=portal&&(tile.x===portal.x||tile.y===portal.y||tile.x===portal.x+portal.width-1||tile.y===portal.y+portal.height-1),occupied=!!tile.deployment||!!portal;return <button key={`${tile.x}:${tile.y}`} className={`practice-tile open ${kind==='portal'&&FRAME.has(`${tile.x}:${tile.y}`)&&!occupied?'frame-guide':''} ${portal?.active?'portal-ready':''}`} aria-label={`${kind==='portal'?'建门格':'练习格'} ${tile.x+1},${tile.y+1} · ${portal?.active?'已激活，点击进入':tile.deployment?label(tile.deployment.kind):kind==='portal'&&FRAME.has(`${tile.x}:${tile.y}`)?'门框位置':'空地'}`} onClick={()=>tileClick(tile)}>{tile.deployment?<MinecraftTexture kind={tile.deployment.kind} asBlock size="100%"/>:portal&&(frame||portal.active)?<MinecraftTexture kind={frame?'obsidian':'portal'} asBlock animated size="100%"/>:<MinecraftTexture kind="stone" asBlock size="100%" className="workshop-floor"/>}{kind==='portal'&&FRAME.has(`${tile.x}:${tile.y}`)&&!occupied&&<span className="frame-guide-dot">+</span>}{tile.torch&&<span className="tile-standing-torch"><MinecraftTexture kind="torch" size="100%"/></span>}</button>;})}</div>}
  {kind==='inventory'&&<button className="secondary full" onClick={()=>setBagOpen(value=>!value)}>{bagOpen?'收起背包，试着使用物品':'E · 打开背包'}</button>}
  <div className="practice-held-label"><b>手持 · {itemTitle(self,held)}</b><span>{kind==='portal'?'点选物品，再点目标格':'快捷栏与背包数量同步'}</span></div><HotbarSlots self={self} slots={slots} selected={slot} onSelect={i=>{setSlot(i);setLoose(null);setMessage(itemHint(self,slots[i]));}} onAssign={assign}/>
 </div><aside className="practice-instructions"><span className="practice-label">版本 2.5.1 · 动手学会</span><h3>{kind==='portal'?'你放下的每一块，都能成为门框':'把真正的物品放到顺手的位置'}</h3><p className="practice-live-message" role="status">{message}</p>{kind==='portal'?<ol className="workshop-steps"><li>拿起黑曜石，填满十个描边空格。</li><li>中间两格保持空着。门框不是合成按钮生成的。</li><li>拿起打火石，点击门内或任一框架方块。</li><li>紫色门面出现后，直接点击进入。</li></ol>:<ol className="workshop-steps"><li>点击一叠物品，查看它的用途和数量。</li><li>拖动到快捷栏，或选择目标格后点击放入。</li><li>拖动两个已有快捷栏格可以交换位置。</li><li>双击背包物品可直接拿在手上；整理不会消耗物资。</li></ol>}
 <div className="practice-real-rule"><b>正式矿局的规则</b><p>{kind==='portal'?'不再要求先获得铁桶才能搭门。外框宽 3–5、高 4–5，整片先挖空，内部无障碍；最小框架消耗 10 黑曜石。无效点火不会消耗打火石。每门允许 4 名不同矿工各一次往返。':'快捷栏支持 1–9 键。E 打开背包，空桶自动取液、满桶自动倾倒。放置方块、火把与点火都直接作用于地图。副手盾牌可装备或收纳。'}</p></div>{(kind==='portal'?entered:arranged)&&<p className="practice-complete">本项练习已完成。你可以继续自由尝试，或选择下一项。</p>}<p className="guide-muted">本练习仅使用当前页面的独立矿局，不影响正式游戏的物资和余额。</p></aside></div>;
}
