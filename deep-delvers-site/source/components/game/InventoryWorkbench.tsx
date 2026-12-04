'use client';
import { useMemo, useState, type DragEvent } from 'react';
import { Icon, Sprite, label } from './Icons';

type Obj = Record<string, any>;
export type InventoryEntry = {binding:string,item:string,texture:string,name:string,count:number,category:'tool'|'supply'|'block'|'material',tool?:Obj};
export const DEFAULT_HOTBAR: (string|null)[] = ['pick:auto','item:torch','item:scope','item:bucket','item:obsidian','item:flint','item:shield','item:map',null];
export const PLACEABLE_ITEMS = new Set(['stone','dirt','sand','red_sand','terracotta','sandstone','deepslate','moss','dripstone','sculk','netherrack','soul_sand','basalt','crimson','warped','endstone','tuff','copper_block','stone_bricks','calcite','smooth_basalt','amethyst_block','cobblestone','mossy_cobblestone','obsidian','mossy_stone_bricks','oak_planks','oak_log','bookshelf']);
const SUPPLIES = new Set(['torch','bucket','flint','shield','scope','map','trap1','trap2','trap3']);
const CARGO_ITEMS = new Set([...PLACEABLE_ITEMS,'stick','coal','copper','iron','redstone','lapis','gold','diamond','amethyst','quartz','ancient_debris','netherite_scrap','netherite_ingot']);
const DRAG_TYPE = 'application/x-deep-delvers-item';

export function inventoryEntries(self:Obj|null|undefined,placeableItems?:string[]):InventoryEntry[]{
 const inv=self?.inventory||{},tools=Array.isArray(self?.tools)?self.tools:[];
 const entries:InventoryEntry[]=tools.map((tool:Obj)=>({binding:`tool:${tool.id}`,item:tool.type,texture:tool.type,name:label(tool.type),count:tool.durability,category:'tool',tool}));
 const counts={...inv,shield:(inv.shield||0)+(self?.shield||0)};
 for(const [item,raw] of Object.entries(counts)){
  const count=Number(raw);if(count<=0||['emerald','pearl'].includes(item))continue;
  entries.push({binding:`item:${item}`,item,texture:item==='bucket'&&self?.bucketContent?`${self.bucketContent}_bucket`:item,name:item==='bucket'?(self?.bucketContent?`${label(self.bucketContent)}桶`:'空铁桶'):label(item),count,category:SUPPLIES.has(item)?'supply':(placeableItems?placeableItems.includes(item):PLACEABLE_ITEMS.has(item))?'block':'material'});
 }
 return entries;
}
export function resolveInventoryEntry(binding:string|null|undefined,entries:InventoryEntry[],self:Obj|null|undefined):InventoryEntry|null{
 if(!binding)return null;
 if(binding==='pick:auto'){
  const equipped=entries.find(e=>e.tool?.id===self?.equippedToolId)||entries.find(e=>e.tool);
  return equipped?{...equipped,binding,name:equipped.name}: {binding,item:'wood_pickaxe',texture:'wood_pickaxe',name:'镐子',count:0,category:'tool'};
 }
 return entries.find(entry=>entry.binding===binding)||null;
}
export function entryDescription(entry:InventoryEntry,self:Obj|null|undefined):string{
 if(entry.tool)return `这把镐子在当前岩层还可使用 ${entry.tool.durability} 次。装备后点击尚未开采的方块。`;
 const item=entry.item;
 if(item==='obsidian')return '点击挖空的格子逐块放置。摆成宽 3–5 格、高 4–5 格的完整矩形外框，内部保持空地，再手持打火石点燃。';
 if(entry.category==='block')return '手持后点击挖空的格子放置。可以装入矿车运输；自己放置的方块可以收回。';
 const text:Record<string,string>={torch:'点击已开采空格或允许放置的轨道，记录周围 3×3 的 TNT 风险颜色。火把不会重复使用或回收。',bucket:self?.bucketContent?`桶内装着${label(self.bucketContent)}。点击目标格倾倒，倒空后会自动变为空桶。水和岩浆相遇会凝成黑曜石。`:'空桶：点击已经露出的水或岩浆接取。装满后同一操作自动变为倾倒。',flint:'手持后点击黑曜石门框或内部空格，即可识别并点燃完整下界门。成功点燃才消耗一枚。',scope:'手持后点击未开采的普通方块，私下查看其内容，使用后消耗一支。',map:'使用后为已发现的特殊结构标记一个私人藏宝格。没有合法目标时不消耗。',shield:`自动防护中 ${self?.shield||0} 面，背包中 ${self?.inventory?.shield||0} 面。装备的盾牌抵挡一次伤害，收起后不会自动消耗。`,trap1:'手持后点击未开采普通格，放置只对其他矿工生效的绊索。',trap2:'手持后点击未开采普通格，放置只对其他矿工生效的红石爆裂陷阱。',trap3:'手持后点击未开采普通格，放置只对其他矿工生效的时锁陷阱。'};
 return text[item]||'保存在背包中的真实物资。可用于工作台合成、玩家交易，或装入矿车运送。';
}
function startDrag(event:DragEvent,binding:string,slot?:number){event.dataTransfer.effectAllowed=slot===undefined?'copyMove':'move';event.dataTransfer.setData(DRAG_TYPE,JSON.stringify({binding,slot}));}
function readDrop(event:DragEvent):{binding:string,slot?:number}|null{try{const value=JSON.parse(event.dataTransfer.getData(DRAG_TYPE));return typeof value.binding==='string'?value:null;}catch{return null;}}

export function ConfigurableHotbar({slots,selectedIndex,entries,self,bagOpen,assigning,disabled,onSelect,onAssign,onClear,onOpenBag,onCancelAssign}:{slots:(string|null)[],selectedIndex:number,entries:InventoryEntry[],self?:Obj|null,bagOpen:boolean,assigning:InventoryEntry|null,disabled:boolean,onSelect:(index:number)=>void,onAssign:(index:number,binding:string,from?:number)=>void,onClear:(index:number)=>void,onOpenBag:()=>void,onCancelAssign:()=>void}){
 const [over,setOver]=useState<number|null>(null);
 return <>
  {assigning&&<div className="hotbar-assignment" role="status"><Sprite item={assigning.texture} size={22}/><span>把{assigning.name}放在哪一格？</span><button onClick={onCancelAssign}>取消</button></div>}
  <div className="tool-slots configurable-slots" aria-label="可配置快捷栏" aria-busy={disabled}>
   {slots.map((binding,index)=>{
    const entry=resolveInventoryEntry(binding,entries,self),empty=!entry||entry.count<=0;
    const name=entry?.name||(binding?.startsWith('item:')?label(binding.slice(5)):binding?'已耗尽的工具':'空槽');
    const texture=entry?.texture||(binding?.startsWith('item:')?binding.slice(5):null);
    return <button key={index} className={`tool-slot custom-slot ${index===selectedIndex?'selected':''} ${empty?'slot-unavailable':''} ${over===index?'drop-target':''} ${assigning?'assign-target':''}`} onClick={()=>assigning?onAssign(index,assigning.binding):onSelect(index)} onContextMenu={e=>{e.preventDefault();onClear(index);}} draggable={!!entry&&!empty} onDragStart={e=>binding&&startDrag(e,binding,index)} onDragOver={e=>{if(e.dataTransfer.types.includes(DRAG_TYPE)){e.preventDefault();setOver(index);}}} onDragLeave={()=>setOver(null)} onDrop={e=>{e.preventDefault();setOver(null);const value=readDrop(e);if(value)onAssign(index,value.binding,value.slot);}} title={`${index+1} · ${name}${entry?` · ${entry.category==='tool'?'剩余次数':'持有'} ${entry.count}`:''} · 可拖动调整，右键清空`} aria-label={`快捷栏 ${index+1}：${name}${entry?`，${entry.count}`:''}${assigning?'，点击放入'+assigning.name:''}`} aria-pressed={index===selectedIndex}>
     <kbd>{index+1}</kbd>{texture?<Sprite item={texture} size={32}/>:<span className="empty-slot-mark">＋</span>}{binding&&<b>{entry?.count||0}</b>}<span>{name}</span>
     {entry?.tool&&<i className="slot-durability"><i style={{width:`${Math.max(0,Math.min(100,entry.tool.durability/Math.max(1,entry.tool.maxDurability||1)*100))}%`}}/></i>}
    </button>;
   })}
   <button className={`tool-slot bag-slot ${bagOpen?'selected':''}`} onClick={onOpenBag} aria-label="打开背包与工作台" title="E · 背包与工作台"><kbd>E</kbd><Sprite item="chest" size={31}/><span>背包</span></button>
  </div>
 </>;
}

export function InventoryWorkbench({self,entries,slots,selectedIndex,disabled,onUse,onAssign,onStartAssign,onClear,onAction,onCraft}:{self?:Obj|null,entries:InventoryEntry[],slots:(string|null)[],selectedIndex:number,disabled:boolean,onUse:(binding:string)=>void,onAssign:(index:number,binding:string)=>void,onStartAssign:(entry:InventoryEntry)=>void,onClear:(index:number)=>void,onAction:(action:Obj)=>void,onCraft:()=>void}){
 const [filter,setFilter]=useState('all'),[query,setQuery]=useState(''),[selectedBinding,setSelectedBinding]=useState<string|null>(null);
 const selected=entries.find(e=>e.binding===selectedBinding)||resolveInventoryEntry(slots[selectedIndex],entries,self)||entries[0];
 const filtered=useMemo(()=>entries.filter(e=>(filter==='all'||e.category===filter)&&(e.name+e.item).toLowerCase().includes(query.trim().toLowerCase())),[entries,filter,query]);
 return <div className="inventory-workbench">
  <div className="pack-summary"><div><b>随身背包</b><span>{entries.length} 组物品 · 自动拾取</span></div><span className="shield-summary"><Sprite item="shield" size={21}/>{self?.shield||0} 面防护</span></div>
  <label className="pack-search"><Icon name="eye" size={16}/><input aria-label="搜索背包物品" placeholder="寻找物品…" value={query} onChange={e=>setQuery(e.target.value)}/></label>
  <div className="pack-filters" aria-label="背包分类">{[['all','全部'],['tool','工具'],['supply','道具'],['block','建材'],['material','材料']].map(([key,name])=><button key={key} onClick={()=>setFilter(key)} aria-pressed={filter===key}>{name}</button>)}</div>
  <p className="pack-instruction">点击查看与使用 · 拖到快捷栏配置</p>
  <div className="pack-grid" aria-label="背包物品">
   {filtered.map(entry=><button key={entry.binding} className={`pack-cell ${selected?.binding===entry.binding?'focused':''} ${entry.tool?.id===self?.equippedToolId?'equipped':''}`} onClick={()=>setSelectedBinding(entry.binding)} onDoubleClick={()=>!disabled&&onUse(entry.binding)} draggable onDragStart={e=>startDrag(e,entry.binding)} aria-label={`${entry.name}，${entry.category==='tool'?'剩余耐久':'数量'} ${entry.count}${entry.tool?.id===self?.equippedToolId?'，已装备':''}`} aria-pressed={selected?.binding===entry.binding} title={`${entry.name} ×${entry.count} · 点击查看 / 拖入快捷栏`}><Sprite item={entry.texture} size={32}/><b>{entry.count}</b>{entry.tool&&<i className="pack-tool-mark"/>}</button>)}
   {Array.from({length:Math.max(0,18-filtered.length)},(_,i)=><span className="pack-cell pack-empty" aria-hidden="true" key={`empty-${i}`}/>)}
  </div>
  {!filtered.length&&<p className="pack-empty-note">{query?'没有找到这件物品。':'这个分类还没有物品。'}</p>}
  {selected&&<section className="pack-item-detail" aria-label={`${selected.name}详情`}><div className="pack-item-heading"><Sprite item={selected.texture} size={40}/><div><h3>{selected.name}</h3><span>{selected.tool?`这把镐子剩余 ${selected.count} 次`:`持有 ${selected.count} 件`}{selected.tool?.id===self?.equippedToolId?' · 已装备':''}</span></div></div><p>{entryDescription(selected,self)}</p>
   <div className="pack-item-actions"><button className="pack-use" disabled={disabled} onClick={()=>onUse(selected.binding)}>{selected.tool?'装备并手持':selected.category==='material'?'手持查看':'手持使用'}</button><button onClick={()=>onStartAssign(selected)}>放入快捷栏</button>{selected.item==='shield'&&<button disabled={disabled||!(self?.inventory?.shield||self?.shield)} onClick={()=>onAction({type:'shield',mode:self?.shield?'stow':'equip'})}>{self?.shield?'收回盾牌':'装备防护'}</button>}{selected.item==='map'&&<button disabled={disabled} onClick={()=>onAction({type:'map'})}>使用藏宝图</button>}{selected.category==='material'&&<button onClick={onCraft}>打开工作台</button>}</div>
   <div className="pack-slot-assign"><span>放入位置</span><div>{slots.map((binding,index)=><button key={index} onClick={()=>onAssign(index,selected.binding)} title={`将${selected.name}放入快捷栏 ${index+1}`} aria-label={`将${selected.name}放入快捷栏 ${index+1}`} aria-pressed={binding===selected.binding}>{index+1}</button>)}</div></div>
  </section>}
  <div className="pack-config-footer"><span>快捷栏只改变摆放顺序</span><button onClick={()=>onClear(selectedIndex)}>清空第 {selectedIndex+1} 格</button></div>
 </div>;
}

export function MinecartInventory({cart,self,disabled,onAction,onClose,cargoItems}:{cart:Obj,self:Obj,disabled:boolean,cargoItems?:string[],onAction:(action:Obj)=>void,onClose?:()=>void}){
 const [loadItem,setLoadItem]=useState(''),[quantity,setQuantity]=useState(1);
 const candidates=Object.entries(self.inventory||{}).filter(([id,n])=>(cargoItems?cargoItems.includes(id):CARGO_ITEMS.has(id))&&Number(n)>0),cargo=Object.entries(cart.cargo||{}).filter(([,n])=>Number(n)>0);
 const actualItem=candidates.some(([id])=>id===loadItem)?loadItem:candidates[0]?.[0]||'';
 const used=cargo.reduce((sum,[,n])=>sum+Number(n),0),own=!cart.cargoOwnerId||cart.cargoOwnerId===self.id;
 const maxLoad=Math.max(0,Math.min(Number(self.inventory?.[actualItem]||0),(cart.capacity||64)-used));
 return <section className="minecart-inventory" aria-label="运输矿车"><div className="pack-summary"><div><b>运输矿车</b><span>{cart.moving?'沿铁轨行驶中':'已停车'} · {used} / {cart.capacity||64}</span></div>{onClose&&<button onClick={onClose} aria-label="关闭矿车"><Icon name="close" size={18}/></button>}</div><div className="cart-heading"><Sprite item="minecart" size={65}/><div><b>位置 {cart.x+1}, {cart.y+1}</b><span>{cart.cargoOwnerName?`货主：${cart.cargoOwnerName}`:'空车，可装载基础物资'}</span></div></div><p>装载后发车，矿车会沿连通铁轨转弯。停车后在当前位置取回货物。</p><div className="pack-item-actions"><button disabled={disabled||!own} onClick={()=>onAction({type:'cart',cartId:cart.id,mode:cart.moving?'stop':'start'})}>{cart.moving?'停车':'发车'}</button>{!cart.moving&&<button disabled={disabled||!own} onClick={()=>onAction({type:'cart',cartId:cart.id,mode:'start',direction:-1})}>反向发车</button>}</div>
  {cart.moving?<p className="cart-status">正在运输，停车后即可装卸。</p>:own?<><label className="cart-load-label">从背包装载<select aria-label="装载物资" value={actualItem} onChange={e=>setLoadItem(e.target.value)} disabled={!candidates.length}>{candidates.length?candidates.map(([id,n])=><option key={id} value={id}>{label(id)} ×{String(n)}</option>):<option value="">没有可运输的物资</option>}</select></label><div className="cart-load-controls"><input aria-label="装载数量" type="number" min="1" max={Math.max(1,maxLoad)} value={Math.min(quantity,Math.max(1,maxLoad))} onChange={e=>setQuantity(Math.max(1,Math.min(maxLoad||1,Math.floor(Number(e.target.value)||1))))}/><button disabled={disabled||!maxLoad} onClick={()=>onAction({type:'cart',cartId:cart.id,mode:'load',item:actualItem,quantity:Math.min(quantity,maxLoad)})}>装入矿车</button></div></>:<p className="cart-status">货物归 {cart.cargoOwnerName||'其他矿工'} 所有；由货主操作与卸货。</p>}
  <div className="cart-cargo"><h3>车厢物资</h3>{cargo.length?cargo.map(([item,count])=><div key={item}><Sprite item={item} size={26}/><span>{label(item)} <b>×{String(count)}</b></span><button disabled={disabled||cart.moving||!own} onClick={()=>onAction({type:'cart',cartId:cart.id,mode:'unload',item,quantity:Number(count)})}>全部取回</button></div>):<p>车厢是空的。</p>}</div>
 </section>;
}
