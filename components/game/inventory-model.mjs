import {ITEM_NAMES,PICKS} from '../../game/config.mjs';

/** Client layout contains references only. Inventory, uses and transfers stay authoritative. */
export const SLOT_COUNT=9;
export const defaultSlots=()=>[
 {kind:'pick',id:'equipped'}, {kind:'item',id:'torch'}, {kind:'item',id:'bucket'},
 {kind:'item',id:'obsidian'}, {kind:'item',id:'flint'}, {kind:'item',id:'rail'},
 {kind:'item',id:'minecart'}, {kind:'item',id:'scope'}, {kind:'item',id:'map'}
];
export function slotKey(ref){return ref?`${ref.kind}:${ref.id}`:'';}
export function validRef(ref){
 if(!ref||typeof ref.id!=='string'||ref.id.length===0||ref.id.length>=160)return false;
 if(ref.kind==='item')return Object.hasOwn(ITEM_NAMES,ref.id);
 return ref.kind==='tool'||ref.kind==='pick'&&ref.id==='equipped';
}
export function normalizeSlots(raw){
 if(!Array.isArray(raw))return defaultSlots();
 const seen=new Set();return Array.from({length:SLOT_COUNT},(_,i)=>{
  const ref=raw[i];if(!validRef(ref)||seen.has(slotKey(ref)))return null;
  seen.add(slotKey(ref));return {kind:ref.kind,id:ref.id,...(ref.kind==='tool'&&typeof ref.item==='string'&&Object.hasOwn(PICKS,ref.item)?{item:ref.item}:{})};
 });
}
/** Upgrade the earlier v2.5 string bindings without changing a player's items. */
export function migrateLegacySlots(raw){
 if(!Array.isArray(raw)||raw.length!==SLOT_COUNT)return defaultSlots();
 return normalizeSlots(raw.map(value=>{
  if(value==='pick:auto')return {kind:'pick',id:'equipped'};
  if(typeof value!=='string')return null;
  const colon=value.indexOf(':');if(colon<1)return null;
  return {kind:value.slice(0,colon),id:value.slice(colon+1)};
 }));
}
export function assignSlot(raw,index,ref){
 const slots=normalizeSlots(raw);if(!Number.isInteger(index)||index<0||index>=SLOT_COUNT)return slots;
 if(!ref){slots[index]=null;return slots;}if(!validRef(ref))return slots;
 const old=slots.findIndex(s=>slotKey(s)===slotKey(ref));
 if(old>=0&&old!==index)slots[old]=slots[index];slots[index]={kind:ref.kind,id:ref.id,...(ref.kind==='tool'&&typeof ref.item==='string'&&Object.hasOwn(PICKS,ref.item)?{item:ref.item}:{})};
 return slots;
}
export function swapSlots(raw,from,to){const s=normalizeSlots(raw);if([from,to].every(i=>Number.isInteger(i)&&i>=0&&i<SLOT_COUNT))[s[from],s[to]]=[s[to],s[from]];return s;}
export function moveBagItem(order,from,to){const keys=[...new Set(order)];const a=keys.indexOf(from),b=keys.indexOf(to);if(a<0||b<0)return keys;[keys[a],keys[b]]=[keys[b],keys[a]];return keys;}
function ownCount(object,key){
 const value=object&&Object.hasOwn(object,key)?object[key]:0;
 return Number.isSafeInteger(value)&&value>0?value:0;
}
export function resolveSlot(ref,self){
 if(!validRef(ref))return {item:'',count:0,available:false,ref:null,tool:null};
 const tools=Array.isArray(self?.tools)?self.tools:[];
 if(ref.kind==='pick'||ref.kind==='tool'){
  const t=ref.kind==='pick'?(tools.find(t=>t.id===self?.equippedToolId)||tools[0]):tools.find(t=>t.id===ref.id);
  const item=typeof t?.type==='string'&&Object.hasOwn(PICKS,t.type)?t.type:typeof ref.item==='string'&&Object.hasOwn(PICKS,ref.item)?ref.item:'wood_pickaxe';
  return {item,count:ownCount(t,'durability'),available:!!t,ref,tool:t||null};
 }
 const count=Math.min(Number.MAX_SAFE_INTEGER,ownCount(self?.inventory,ref.id)+(ref.id==='shield'?ownCount(self,'shield'):0));
 return {item:ref.id,icon:ref.id==='bucket'&&self?.bucketContent?`${self.bucketContent}_bucket`:ref.id,count,available:count>0,ref,tool:null};
}

/** Preserve earlier server-saved item-type slots using concrete owned tools. */
export function migrateServerSlots(raw,self={}){
 if(!Array.isArray(raw)||raw.length!==SLOT_COUNT)return defaultSlots();
 const usedTools=new Set();
 return normalizeSlots(raw.map(item=>{
  if(item===null)return null;
  if(typeof item!=='string')return validRef(item)?item:null;
  if(Object.hasOwn(PICKS,item)){
   const tool=(self.tools||[]).find(t=>t.type===item&&!usedTools.has(t.id));
   if(tool){usedTools.add(tool.id);return {kind:'tool',id:tool.id,item};}
   return {kind:'tool',id:`legacy-missing:${item}`,item};
  }
  return {kind:'item',id:item};
 }));
}
export function migrateServerOrder(raw,self={}){
 if(!Array.isArray(raw))return [];
 return [...new Set(raw.filter(item=>typeof item==='string'&&Object.hasOwn(ITEM_NAMES,item)).flatMap(item=>Object.hasOwn(PICKS,item)?(self.tools||[]).filter(t=>t.type===item).map(t=>`tool:${t.id}`):[`item:${item}`]))];
}

export function normalizeOrder(raw){
 if(!Array.isArray(raw))return [];
 return [...new Set(raw.filter(key=>{if(typeof key!=='string'||key.length>165)return false;const at=key.indexOf(':');return at>0&&validRef({kind:key.slice(0,at),id:key.slice(at+1)});}))].slice(0,2048);
}
