import {ITEM_NAMES,PICKS,WEAPONS} from './config.mjs';
import {DEFAULT_HOTBAR} from './items.mjs';

const fail=message=>{throw new Error(message);};
const knownItem=id=>typeof id==='string'&&(Object.hasOwn(ITEM_NAMES,id)||WEAPONS.some(w=>w.id===id));
const validId=id=>typeof id==='string'&&id.length>0&&id.length<160;
function reference(ref){
  if(!ref||typeof ref!=='object'||Array.isArray(ref)||!validId(ref.id))return null;
  if(ref.kind==='pick'&&ref.id!=='equipped'||!['pick','item','tool'].includes(ref.kind))return null;
  if(ref.kind==='item'&&!Object.hasOwn(ITEM_NAMES,ref.id))return null;
  if(ref.item!==undefined&&(typeof ref.item!=='string'||!Object.hasOwn(PICKS,ref.item)))return null;
  return {kind:ref.kind,id:ref.id,...(ref.item!==undefined?{item:ref.item}:{})};
}
function orderKey(key){
  if(typeof key!=='string'||key.length>165)return false;
  const at=key.indexOf(':');if(at<1)return false;
  return !!reference({kind:key.slice(0,at),id:key.slice(at+1)});
}
function layout(slots,order){
  if(!Array.isArray(slots)||slots.length!==9)fail('快捷栏需要 9 个物品槽。');
  const seen=new Set(),clean=slots.map(ref=>{
    if(ref===null)return null;
    const value=reference(ref);if(!value)fail('快捷栏包含无效的物品或工具引用。');
    const key=`${value.kind}:${value.id}`;if(seen.has(key))fail('快捷栏不能重复配置同一个物品或工具。');seen.add(key);return value;
  });
  if(!Array.isArray(order)||order.length>2048||order.some(key=>!orderKey(key))||new Set(order).size!==order.length)fail('背包排序需使用不重复的有效物品或工具引用。');
  return {version:1,slots:clean,order:[...order]};
}
/** Preferences never own quantities. Retain opaque tool IDs, including a worn
 * out tool's placeholder, while actual equip/use actions still verify ownership. */
export function initializeInventoryState(p){
  if(!p.inventory||typeof p.inventory!=='object'||Array.isArray(p.inventory))p.inventory={};
  const validHotbar=Array.isArray(p.hotbar)&&p.hotbar.length===9;
  p.hotbarConfigured=p.hotbarConfigured??(validHotbar&&p.hotbar.some((v,i)=>v!==DEFAULT_HOTBAR[i]));
  p.hotbar=validHotbar?p.hotbar.map(v=>v===null||knownItem(v)?v:null):[...DEFAULT_HOTBAR];
  p.inventoryOrder=Array.isArray(p.inventoryOrder)?[...new Set(p.inventoryOrder.filter(knownItem))].slice(0,128):[];
  if(p.inventoryLayout){try{p.inventoryLayout=layout(p.inventoryLayout.slots,p.inventoryLayout.order);}catch{p.inventoryLayout=null;}}
}
export function configureHotbar(p,a){
  if(!Array.isArray(a.slots)||a.slots.length!==9||a.slots.some(v=>v!==null&&!knownItem(v)))fail('快捷栏需要 9 个有效物品槽；空槽请留空。');
  p.hotbar=[...a.slots];p.hotbarConfigured=true;p.inventoryLayout=null;
  return '快捷栏已保存。';
}
export function configureInventory(p,a){
  if(a.slots!==undefined){
    const next=layout(a.slots,a.order);
    const itemOf=ref=>!ref?null:ref.kind==='item'?ref.id:ref.kind==='pick'?(p.tools||[]).find(t=>t.id===p.equippedToolId)?.type||'wood_pickaxe':(p.tools||[]).find(t=>t.id===ref.id)?.type||ref.item||null;
    p.inventoryLayout=next;p.hotbar=next.slots.map(itemOf);p.hotbarConfigured=true;
    p.inventoryOrder=[...new Set(next.order.map(key=>{const at=key.indexOf(':');return itemOf({kind:key.slice(0,at),id:key.slice(at+1)});}).filter(knownItem))];
    return '背包与快捷栏布局已保存。';
  }
  const items=a.items??a.order;
  if(!Array.isArray(items)||items.length>128||items.some(v=>!knownItem(v))||new Set(items).size!==items.length)fail('背包排序需使用不重复的有效物品。');
  p.inventoryOrder=[...items];p.inventoryLayout=null;return '背包顺序已保存。';
}
