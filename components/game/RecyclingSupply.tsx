'use client';
import {useState} from 'react';
import {Icon,Sprite,label} from './Icons';

type Balance={tier:string;label:string;credits:number};
type Material={id?:string;item:string;name?:string;available:number;creditPerUnit:number;tier:string;label?:string};
type Offer={id:string;item:string;name?:string;tier:string;cost:number;available?:boolean|number;lockedReason?:string};
export type RecyclingState={unlocked?:boolean;balances?:Balance[];materials?:Material[];offers?:Offer[]};
const count=(value:number)=>Number(value||0).toLocaleString('zh-CN',{maximumFractionDigits:2});
const quantity=(value:number,max:number)=>Math.max(1,Math.min(Math.max(1,max),Math.floor(Number(value)||1)));
const MAX_SUPPLY_QUANTITY=50;

export function RecyclingSupply({recycling,disabled=false,preferredTier,onAction,onNavigate,onSellQuantityChange}:{recycling?:RecyclingState;disabled?:boolean;preferredTier?:string;onAction:(action:Record<string,any>)=>void;onNavigate?:(target:'craft'|'trade')=>void;onSellQuantityChange?:(item:string,n:number)=>void}){
 const [selectedTier,setSelectedTier]=useState(preferredTier||''),[sellAmounts,setSellAmounts]=useState<Record<string,number>>({}),[buyAmounts,setBuyAmounts]=useState<Record<string,number>>({});
 const balances=recycling?.balances||[],materials=recycling?.materials||[],offers=recycling?.offers||[];
 const tiers=[...new Set([...balances.map(b=>b.tier),...materials.map(m=>m.tier),...offers.map(o=>o.tier)])];
 const activeTier=tiers.includes(selectedTier)?selectedTier:tiers.includes(preferredTier||'')?preferredTier!:tiers.find(t=>materials.some(m=>m.tier===t&&m.available>0))||tiers[0];
 const credit=balances.find(b=>b.tier===activeTier)?.credits||0;
 const tierName=(tier:string)=>balances.find(b=>b.tier===tier)?.label||materials.find(m=>m.tier===tier)?.label||'本地';
 const couponName=(tier:string)=>{const name=tierName(tier);return name.endsWith('券')?name:`${name}补给券`;};
 const owned=materials.filter(m=>m.tier===activeTier&&m.available>0),knownOffers=offers.filter(o=>o.tier===activeTier);
 if(!recycling?.unlocked)return <div className="empty-state recycling-empty"><Sprite item="stone" size={38}/><strong>采集普通方块后开启回收</strong><p>获得的普通方块可以出售，换取当地的镐子补给。你也可以先用现有材料合成，或使用绿宝石购买镐子。</p>{onNavigate&&<div className="recovery-options"><button onClick={()=>onNavigate('craft')}>前往合成</button><button onClick={()=>onNavigate('trade')}>交易补给</button></div>}</div>;
 return <section className="recycling-supply" aria-label="普通方块回收与镐子补给">
  <div className="recycling-title"><Sprite item="stone" size={30}/><div><h3>回收补给</h3><p>普通方块换补给券，再用券补充镐子。</p></div><Sprite item="iron_pickaxe" size={32}/></div>
  <div className="recycling-tiers" role="group" aria-label="补给券种类">{tiers.map(tier=>{const balance=balances.find(b=>b.tier===tier);return <button key={tier} className={tier===activeTier?'selected':''} aria-pressed={tier===activeTier} onClick={()=>setSelectedTier(tier)}><span>{tierName(tier)}</span><b>{count(balance?.credits||0)} <small>券</small></b></button>;})}</div>
  <p className="recycling-note"><Icon name="info" size={15}/>补给券只能购买对应岩层或维度的镐子，不能换绿宝石或结算钻石。</p>
  <div className="recycling-section-title"><b>1 · 卖出普通方块</b><span>保留需要的建筑材料</span></div>
  <div className="recycling-materials">{owned.length?owned.map(material=>{
   const key=material.id||`${material.item}:${material.tier}`,available=Math.max(0,Math.floor(material.available)),amount=quantity(sellAmounts[key]||1,available);
   const choose=(value:number)=>{
    const amount=quantity(value,available);
    setSellAmounts(old=>({...old,[key]:amount}));
    onSellQuantityChange?.(material.item,amount);
   };
   return <article className="recycling-material" data-recycle={material.item} key={key}><div className="recycling-item"><Sprite item={material.item} size={30}/><div><b>{material.name||label(material.item)}</b><small>持有 {available} · 每块 {count(material.creditPerUnit)} 券</small></div></div><div className="recycling-quantity"><div>{[1,8].map(n=><button key={n} data-quantity={n} onClick={()=>choose(n)} disabled={disabled||n>available} aria-pressed={amount===n}>{n}</button>)}<button onClick={()=>choose(available)} disabled={disabled}>全部</button></div><label>数量<input type="number" min={1} max={available} value={amount} disabled={disabled} aria-label={`${material.name||label(material.item)}回收数量`} onChange={event=>choose(Number(event.target.value))}/></label></div><div className="recycling-exchange"><span>获得 <b>{count(amount*material.creditPerUnit)}</b> {couponName(material.tier)}</span><button disabled={disabled||available<1} onClick={()=>onAction({type:'recycle',item:material.item,tier:material.tier,quantity:amount})}>卖出 ×{amount}</button></div></article>;
  }):<div className="recycling-empty"><Icon name="bag" size={24}/><p>暂时没有可兑换此类补给券的方块。</p><span>挖出的普通方块会显示在这里；矿车中的物资请先取回背包。</span></div>}</div>
  <div className="recycling-section-title"><b>2 · 购买镐子补给</b><span>持有 {count(credit)} {couponName(activeTier)}</span></div>
  <div className="recycling-offers">{knownOffers.length?knownOffers.map(offer=>{
   const affordable=offer.cost>0?Math.floor(credit/offer.cost):0;
   const capacity=typeof offer.available==='number'?Math.max(0,Math.min(affordable,offer.available,MAX_SUPPLY_QUANTITY)):Math.min(MAX_SUPPLY_QUANTITY,affordable);
   const amount=quantity(buyAmounts[offer.id]||1,MAX_SUPPLY_QUANTITY),cost=amount*offer.cost;
   const canBuy=offer.available!==false&&capacity>=amount&&!offer.lockedReason;
   const choose=(value:number)=>setBuyAmounts(old=>({...old,[offer.id]:quantity(value,MAX_SUPPLY_QUANTITY)}));
   return <article className="recycling-offer" data-supply={offer.id} key={offer.id}><div className="recycling-item"><Sprite item={offer.item} size={36}/><div><b>{offer.name||label(offer.item)}</b><small>每把 {count(offer.cost)} {couponName(offer.tier)} · 可购 {capacity} 把</small></div></div><div className="recycling-quantity"><div>{[1,5].map(n=><button key={n} disabled={disabled} aria-pressed={amount===n} onClick={()=>choose(n)}>{n}</button>)}<button disabled={disabled||capacity<1} onClick={()=>choose(capacity)}>最大</button></div><label>数量<input type="number" min={1} max={MAX_SUPPLY_QUANTITY} value={amount} disabled={disabled} aria-label={`${offer.name||label(offer.item)}补给购买数量`} onChange={event=>choose(Number(event.target.value))}/></label></div><div className="recycling-exchange"><span>使用 <b>{count(cost)}</b> 券</span><button disabled={disabled||!canBuy} onClick={()=>onAction({type:'supply',offerId:offer.id,quantity:amount})}>{canBuy?`购买 ×${amount}`:offer.lockedReason?'暂未开放':'补给券不足'}</button></div>{offer.lockedReason&&<p className="recycling-locked"><Icon name="lock" size={13}/>{offer.lockedReason}</p>}</article>;
  }):<div className="recycling-empty"><Icon name="compass" size={24}/><p>继续探索并取得当地材料，解锁这里的镐子补给。</p></div>}</div>
 </section>;
}
