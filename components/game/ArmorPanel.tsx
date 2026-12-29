'use client';
import {useState} from 'react';
import {ARMOR,ARMOR_SLOTS} from '../../game/armor.mjs';
import {Sprite} from './Icons';
import {MinecraftEntity} from './MinecraftVisuals';
import '../../app/armor.css';

type Piece={id:string;type:string;durability:number;equipped:boolean};
type Action={type:'armor_equip'|'armor_repair';armorId:string};
const materials:Record<string,string>={iron:'铁',gold:'金',diamond:'钻石'};
export function ArmorPanel({pieces,inventory,disabled,act}:{pieces:Piece[];inventory:Record<string,number>;disabled:boolean;act:(action:Action)=>void}){
 const [selectedId,setSelectedId]=useState(''),[filter,setFilter]=useState('all');
 const visible=pieces.filter(p=>filter==='all'||ARMOR[p.type]?.material===filter);
 const selected=visible.find(p=>p.id===selectedId)||visible.at(-1),def=selected&&ARMOR[selected.type];
 const equipped=pieces.filter(p=>p.equipped&&p.durability>0);
 const worn=Object.fromEntries(equipped.map(piece=>[ARMOR[piece.type].slot,piece.type]));
 return <section className="armor-panel armor-inventory" aria-label="护具装备栏">
  <div className="armor-equipment"><div className="armor-slot-column">{ARMOR_SLOTS.map(slot=>{
   const piece=pieces.find(p=>p.equipped&&ARMOR[p.type]?.slot===slot.id);
   return <button key={slot.id} className={`armor-equip-slot ${piece?'occupied':''}`} onClick={()=>{setFilter('all');if(piece)setSelectedId(piece.id);}} title={piece?`${ARMOR[piece.type].name} · ${piece.durability} / ${ARMOR[piece.type].durability}`:slot.description} aria-label={`${slot.name}槽：${piece?ARMOR[piece.type].name:'未装备'}`}>
    {piece?<Sprite item={piece.type} size={38}/>:<img src={`/assets/minecraft/items/empty_armor_slot_${slot.id}.png`} alt="" draggable={false}/>}
    <span>{slot.name}</span>{piece&&<i className="armor-durability"><em style={{width:`${100*piece.durability/ARMOR[piece.type].durability}%`}}/></i>}
   </button>;
  })}</div><div className="armor-character"><MinecraftEntity type="steve" width={116} height={186} armor={worn} label={equipped.length?`矿工已穿戴${equipped.map(piece=>ARMOR[piece.type].name).join('、')}`:'矿工装备预览'}/><b>装备 {equipped.length} / 4</b></div><div className="armor-protection">{ARMOR_SLOTS.map(slot=>{const piece=equipped.find(p=>ARMOR[p.type].slot===slot.id);return <div key={slot.id}><b>{slot.name}</b><span>{piece?(ARMOR[piece.type].material==='diamond'&&['chestplate','boots'].includes(slot.id)?'完全防护':`${Math.round(ARMOR[piece.type].protection*100)}% 防护`):'未防护'}</span><small>{slot.description}</small></div>;})}</div></div>
  <div className="armor-collection-heading"><b>我的护具 · {pieces.length}</b><span>点击选择，随时换装</span></div>
  <div className="armor-filters" aria-label="护具材质筛选">{Object.entries({all:'全部',...materials}).map(([id,name])=><button key={id} aria-pressed={filter===id} onClick={()=>setFilter(id)}>{name}</button>)}</div>
  <div className="armor-item-grid" aria-label="拥有的护具">{visible.map(piece=><button key={piece.id} data-armor-id={piece.id} className={`armor-item-cell ${selected?.id===piece.id?'selected':''}`} aria-label={`${ARMOR[piece.type].name}，耐久 ${piece.durability}，${piece.equipped?'已穿戴':'未穿戴'}`} aria-pressed={selected?.id===piece.id} onClick={()=>setSelectedId(piece.id)}><Sprite item={piece.type} size={38}/>{piece.equipped&&<b className="armor-worn">✓</b>}<i className="armor-durability"><em style={{width:`${100*piece.durability/ARMOR[piece.type].durability}%`}}/></i></button>)}</div>
  {selected&&def?<div className="armor-item-details"><Sprite item={selected.type} size={52}/><div><h4>{def.name}<small>{selected.equipped?'已穿戴':'在背包中'}</small></h4><p>{def.description} · {def.material==='diamond'&&['chestplate','boots'].includes(def.slot)?'完全防护':`减轻 ${Math.round(def.protection*100)}%`}</p><div className="armor-durability-line"><meter min={0} max={def.durability} value={selected.durability} aria-label={`${def.name}耐久`}/><span>{selected.durability} / {def.durability}</span></div></div><div className="armor-actions"><button data-armor-action="equip" disabled={disabled||selected.durability<=0&&!selected.equipped} onClick={()=>act({type:'armor_equip',armorId:selected.id})}>{selected.equipped?'脱下':selected.durability<=0?'已损坏':'穿戴'}</button><button data-armor-action="repair" title={`消耗 1 ${materials[def.material]}，恢复最多 ${Math.ceil(def.durability*.4)} 耐久`} disabled={disabled||selected.durability>=def.durability||!inventory[def.material]} onClick={()=>act({type:'armor_repair',armorId:selected.id})}>修补</button></div><p className="armor-repair-cost"><Sprite item={def.material} size={18}/>修补消耗 1 {materials[def.material]} · 持有 {inventory[def.material]||0}</p></div>:<p className="section-intro">{pieces.length?`还没有${materials[filter]}制护具。`:'在工作台制作护具，即可在这里穿戴。'}</p>}
 </section>;
}
