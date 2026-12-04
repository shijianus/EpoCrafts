'use client';
import {useMemo,useState,type DragEvent} from 'react';
import {Icon,Sprite,label} from './Icons';

type Obj=Record<string,any>;
export {DEFAULT_HOTBAR as INITIAL_HOTBAR} from '../../game/items.mjs';
import {PLACEABLE_ITEMS,CARGO_ITEMS} from '../../game/items.mjs';
const BUILDING=new Set<string>(PLACEABLE_ITEMS);
const CARGO=new Set<string>(CARGO_ITEMS);
export function itemCount(self:Obj|undefined,item:string|null){if(!item)return 0;if(item.endsWith('_pickaxe'))return (self?.tools||[]).filter((t:Obj)=>t.type===item).length;return Number(self?.inventory?.[item]||0);}
export function itemSprite(self:Obj|undefined,item:string){return item==='bucket'&&self?.bucketContent?`${self.bucketContent}_bucket`:item;}
export function itemTitle(self:Obj|undefined,item:string|null){return item?label(itemSprite(self,item)):'空手';}
export function itemHint(self:Obj|undefined,item:string|null){
 if(!item)return '选择快捷栏，或从背包拿起物品。点击矿车和传送门可以交互。';
 if(item.endsWith('_pickaxe'))return '点击未挖方块开采；点击自己放置的方块或火把可收回。';
 if(item==='bucket')return self?.bucketContent?`桶内已有${label(self.bucketContent)}，点击目标倾倒；水火相遇生成黑曜石。`:'空桶：点击已显露的水或岩浆接取。装满后自动切换为倾倒。';
 if(item==='obsidian')return '在已挖空地逐块摆放门框：外框 3×4 至 5×5，内部留空，再用打火石点燃。';
 if(item==='flint')return '点击完整黑曜石门框或门内空格点燃；点火成功才消耗打火石。';
 if(item==='torch')return '点击空地放火把；光色记录放下瞬间周围 3×3 的隐藏 TNT 风险。';
 if(item==='scope')return '点击未挖方块私密侦察；结果只有你能看见。';
 if(item.startsWith('trap'))return '点击未挖普通方块布置陷阱；下一位其他矿工开采时触发。';
 if(item==='map')return '点击“使用藏宝图”标出已发现特殊结构中的藏宝位置。';
 if(item==='shield')return '点击“装备盾牌”放入副手；防护栏里的盾牌会自动抵挡一次危险。';
 if(BUILDING.has(item))return '点击已挖空地摆放，拿镐子点击自己摆放的方块可收回。';
 return '这是合成、交易或矿车运输的材料。打开工作台查看可制作的物品。';
}
function dragPayload(e:DragEvent,item:string,slot?:number){e.dataTransfer.setData('application/x-deep-delvers-item',JSON.stringify({item,slot}));e.dataTransfer.setData('text/plain',item);e.dataTransfer.effectAllowed='move';}
function readPayload(e:DragEvent):{item:string,slot?:number}|null{try{const v=JSON.parse(e.dataTransfer.getData('application/x-deep-delvers-item'));return v&&typeof v.item==='string'?v:null;}catch{return null;}}

export function HotbarSlots({self,slots,selected,onSelect,onAssign,disabled=false,editing=false,chosenItem=null,onClear}:{self?:Obj,slots:(string|null)[],selected:number,onSelect:(i:number)=>void,onAssign:(item:string,index:number,source?:number)=>void,disabled?:boolean,editing?:boolean,chosenItem?:string|null,onClear?:(index:number)=>void}){
 const [over,setOver]=useState(-1);
 return <div className={`inventory-hotbar-slots ${editing?'is-editing':''}`} role="group" aria-label={editing?'自定义九格快捷栏':'九格快捷栏'} onPointerDown={e=>e.stopPropagation()}>{slots.map((item,index)=>{const count=itemCount(self,item),title=itemTitle(self,item);return <button key={index} className={`inventory-slot hotbar-item ${selected===index?'selected':''} ${over===index?'drop-target':''} ${item&&!count?'depleted':''}`} aria-label={editing?`快捷栏 ${index+1}：${title}${chosenItem?`，放入${label(chosenItem)}`:''}`:`快捷栏 ${index+1}：${title}，数量 ${count}`} aria-pressed={!editing&&selected===index} title={`${index+1} · ${title}${item?` ×${count}`:''}${editing?' · 点击放入选中物品；右键清空':' · 拖动更换位置'}`} disabled={disabled} draggable={!!item&&!disabled} onDragStart={e=>item&&dragPayload(e,item,index)} onDragOver={e=>{if(disabled)return;e.preventDefault();setOver(index);}} onDragLeave={()=>setOver(-1)} onDrop={e=>{e.preventDefault();setOver(-1);const p=readPayload(e);if(p)onAssign(p.item,index,p.slot);}} onContextMenu={e=>{e.preventDefault();if(editing)onClear?.(index);}} onClick={()=>editing&&chosenItem?onAssign(chosenItem,index):onSelect(index)}><kbd>{index+1}</kbd>{item?<Sprite item={itemSprite(self,item)} size={34}/>:<span className="empty-slot-mark">·</span>}{item&&<b className="stack-count">{count}</b>}<span className="slot-item-name">{item?title:'空格'}</span></button>;})}</div>;
}

export function InventoryGrid({self,slots,selectedSlot,onHold,onAssign,onClear,onOrder,onAction,disabled=false}:{self?:Obj,slots:(string|null)[],selectedSlot:number,onHold:(item:string)=>void,onAssign:(item:string,index:number,source?:number)=>void,onClear:(index:number)=>void,onOrder:(items:string[])=>void,onAction:(action:Obj)=>void,disabled?:boolean}){
 const [chosen,setChosen]=useState<string|null>(null),[query,setQuery]=useState(''),[filter,setFilter]=useState('all'),[over,setOver]=useState<string|null>(null),[editSlot,setEditSlot]=useState(selectedSlot>=0?selectedSlot:0);
 const available=useMemo(()=>{const ids=[...new Set([...Object.entries(self?.inventory||{}).filter(([id,n])=>Number(n)>0&&!['pearl','emerald'].includes(id)).map(([id])=>id),...(self?.tools||[]).map((t:Obj)=>t.type)])] as string[];const saved=self?.inventoryOrder||[];return ids.sort((a,b)=>{const ai=saved.indexOf(a),bi=saved.indexOf(b);return (ai<0?10000:ai)-(bi<0?10000:bi)||a.localeCompare(b);});},[self?.inventory,self?.tools,self?.inventoryOrder]);
 const entries=available.filter(id=>(!query||label(id).includes(query))&&(filter==='all'||filter==='blocks'&&BUILDING.has(id)||filter==='tools'&&(id.endsWith('_pickaxe')||['torch','bucket','flint','scope','map','shield','trap1','trap2','trap3'].includes(id))));
 const selected=chosen&&available.includes(chosen)?chosen:null;
 function reorder(from:string,to:string){const ids=[...available];const a=ids.indexOf(from),b=ids.indexOf(to);if(a<0||b<0||a===b)return;[ids[a],ids[b]]=[ids[b],ids[a]];onOrder(ids);}
 return <div className="game-inventory">
  <div className="inventory-search"><Icon name="bag" size={16}/><input aria-label="搜索背包物品" placeholder="搜索物品" value={query} onChange={e=>setQuery(e.target.value)}/><span>{available.length} 种</span></div>
  <div className="inventory-filters" aria-label="背包分类">{[['all','全部'],['tools','工具'],['blocks','方块']].map(([id,title])=><button key={id} className={filter===id?'selected':''} onClick={()=>setFilter(id)}>{title}</button>)}</div>
  <div className="inventory-item-grid" role="group" aria-label="物品背包，可拖动换位">{entries.map(item=><button key={item} className={`inventory-slot backpack-item ${selected===item?'selected':''} ${over===item?'drop-target':''}`} aria-label={`背包 ${label(item)}，数量 ${itemCount(self,item)}`} aria-pressed={selected===item} title={`${itemTitle(self,item)} ×${itemCount(self,item)} · 拖动换位或放入快捷栏`} disabled={disabled} draggable={!disabled} onDragStart={e=>dragPayload(e,item)} onDragOver={e=>{e.preventDefault();setOver(item);}} onDragLeave={()=>setOver(null)} onDrop={e=>{e.preventDefault();setOver(null);const data=readPayload(e);if(data)reorder(data.item,item);}} onClick={()=>setChosen(item)} onDoubleClick={()=>onHold(item)}><Sprite item={itemSprite(self,item)} size={34}/><b className="stack-count">{itemCount(self,item)}</b><span className="slot-item-name">{itemTitle(self,item)}</span></button>)}{Array.from({length:Math.max(0,Math.ceil(Math.max(18,entries.length)/6)*6-entries.length)},(_,i)=><span className="inventory-slot vacant" key={`empty-${i}`} aria-hidden="true"/>)}</div>
  {selected?<div className="inventory-selection"><div><Sprite item={itemSprite(self,selected)} size={30}/><b>{itemTitle(self,selected)}</b><span>×{itemCount(self,selected)}</span></div><p>{itemHint(self,selected)}</p><div className="inventory-selection-actions"><button className="primary" disabled={disabled} onClick={()=>onHold(selected)}>拿在手上</button>{selected==='map'||selected==='shield'?<button className="secondary" disabled={disabled} onClick={()=>onAction({type:selected==='map'?'map':'shield',...(selected==='shield'?{mode:'equip'}:{})})}>{selected==='map'?'使用藏宝图':'装备盾牌'}</button>:<button className="secondary" disabled={disabled} onClick={()=>onAssign(selected,editSlot)}>放入第 {editSlot+1} 格</button>}</div></div>:<p className="inventory-hint">点击物品查看用途，双击拿在手上。拖动物品整理背包，拖到下方快捷栏即可配置。</p>}
  <div className="section-heading compact"><span>我的快捷栏</span><span className="subtle">1–9 选择</span></div>
  <HotbarSlots self={self} slots={slots} selected={editSlot} editing chosenItem={selected} disabled={disabled} onSelect={setEditSlot} onAssign={(item,index,source)=>{setEditSlot(index);onAssign(item,index,source);}} onClear={onClear}/>
  <div className="inventory-arrange-actions"><label>目标格<select aria-label="快捷栏目标格" value={editSlot} onChange={e=>setEditSlot(Number(e.target.value))}>{slots.map((_,i)=><option value={i} key={i}>{i+1}</option>)}</select></label><button className="text-button" disabled={disabled||!slots[editSlot]} onClick={()=>onClear(editSlot)}>移出第 {editSlot+1} 格</button><button className="text-button" disabled={disabled||available.length<2} onClick={()=>onOrder([...available].sort((a,b)=>label(a).localeCompare(label(b),'zh-CN')))}>按名称整理</button></div>
  <div className="inventory-offhand"><Sprite item="shield" size={34}/><div><b>副手 · 盾牌</b><span>{self?.shield?`防护中 ×${self.shield}`:'未装备'} · 背包 {self?.inventory?.shield||0}</span></div><button className="secondary" disabled={disabled||(!self?.shield&&!self?.inventory?.shield)} onClick={()=>onAction({type:'shield',mode:self?.shield?'stow':'equip'})}>{self?.shield?'收回背包':'装备'}</button></div>
 </div>;
}

export function CartCargoPanel({cart,self,onAction,disabled=false}:{cart?:Obj,self?:Obj,onAction:(action:Obj)=>void,disabled?:boolean}){
 const [item,setItem]=useState('stone'),[quantity,setQuantity]=useState(1);
 const eligible=Object.entries(self?.inventory||{}).filter(([id,n])=>CARGO.has(id)&&Number(n)>0);
 const selected=eligible.some(([id])=>id===item)?item:String(eligible[0]?.[0]||'stone');
 if(!cart)return <p className="inventory-hint">点击轨道上的运输矿车查看货箱。</p>;
 const ready=(cart.canTransfer??(cart.atStation||cart.legacyAnywhere))&&!cart.moving&&!(cart.legacyAnywhere&&cart.canManage===false),canManage=cart.canManage!==false,remaining=Math.max(0,cart.capacity-cart.load),limit=Math.min(remaining,Number(self?.inventory?.[selected]||0));
 return <section className="cart-cargo"><div className="cart-cargo-header"><Sprite item="minecart" size={52}/><div><h3>轨道运输车</h3><p>{cart.moving?'运输中':cart.atStation?(cart.station==='loading'?'装货站':'卸货站'):'轨道中途暂停'} · {cart.load} / {cart.capacity}</p></div></div><div className="cart-progress"><i style={{width:`${(cart.routeIndex||0)/Math.max(1,(cart.route?.length||1)-1)*100}%`}}/></div><p className="inventory-hint">{cart.continuous?'矿车沿轨道持续运行，可手动停车。':cart.loop?'矿车沿环线行驶，到下一站自动停靠。':'材料随矿车到另一站，抵达后停靠。'}每人只可取回自己装入的货物；矿车运行中不能装卸。{!canManage?'这辆车的货物归其他矿工，需由货主控制行驶。':''}</p><button className="primary full" disabled={disabled||!canManage} onClick={()=>onAction({type:'move_cart',cartId:cart.id,mode:cart.moving?'stop':'start'})}>{cart.moving?'暂停矿车':cart.continuous?'沿轨道发车':cart.loop?'发车至下一站':cart.atStation?'发车至另一站':'继续运行'}</button>{!cart.moving&&<button className="secondary full" disabled={disabled||!canManage} onClick={()=>onAction({type:'move_cart',cartId:cart.id,mode:'start',direction:-1})}>反向发车</button>}
  <div className="cart-load-form"><label>装载材料<select aria-label="矿车装载材料" disabled={!ready||!eligible.length} value={selected} onChange={e=>{setItem(e.target.value);setQuantity(1);}}>{eligible.length?eligible.map(([id,n])=><option key={id} value={id}>{label(id)} ×{String(n)}</option>):<option value="stone">背包没有可运输材料</option>}</select></label><label>数量<input aria-label="矿车装载数量" type="number" min={1} max={Math.max(1,limit)} value={quantity} disabled={!ready} onChange={e=>setQuantity(Math.max(1,Math.min(64,Math.floor(Number(e.target.value)||1))))}/></label><button className="secondary" disabled={disabled||!ready||!eligible.length||quantity>limit} onClick={()=>onAction({type:'load_cart',cartId:cart.id,item:selected,quantity})}>装入矿车</button></div>
  <div className="cart-cargo-items" aria-label="矿车货物">{Object.entries(cart.cargo||{}).filter(([,n])=>Number(n)>0).map(([id,n])=><div key={id}><Sprite item={id} size={28}/><span>{label(id)}<small>共 {String(n)} · 我的 {cart.ownCargo?.[id]||0}</small></span><button className="secondary" disabled={disabled||!ready||!cart.ownCargo?.[id]} onClick={()=>onAction({type:'unload_cart',cartId:cart.id,item:id,quantity:cart.ownCargo[id]})}>取回我的</button></div>)}</div>{!cart.load&&<p className="inventory-hint">货箱为空。先在车站装入材料，再发车。</p>}
 </section>;
}
