'use client';
import {useState} from 'react';
import {Sprite,label} from './Icons';
// eslint-disable-next-line @typescript-eslint/no-explicit-any
type Obj=Record<string,any>;
const cash=(v:number)=>(v/100).toFixed(2);
export function PracticeMarket({state,seller,buyer,actor,onActor,command}:{state:Obj;seller:string;buyer:string;actor:string;onActor:(id:string)=>void;command:(a:Obj)=>void}){
 const [sort,setSort]=useState('price'),[filter,setFilter]=useState(''),[max,setMax]=useState(''),[price,setPrice]=useState('0.40'),[quantity,setQuantity]=useState(1);
 const offers=state.market.filter((o:Obj)=>(!filter||label(o.item).includes(filter))&&(!max||o.price<=Number(max)*100)).sort((a:Obj,b:Obj)=>sort==='new'?b.createdAt-a.createdAt:sort==='old'?a.createdAt-b.createdAt:sort==='high'?b.price-a.price:a.price-b.price||a.createdAt-b.createdAt);
 const sales=state.self.balanceEvents.filter((e:Obj)=>e.cause.startsWith('售出'));
 return <div className="practice-market"><div className="practice-role-switch" aria-label="练习交易身份"><button aria-pressed={actor===seller} data-practice-action="seller" onClick={()=>onActor(seller)}>切换卖家</button><button aria-pressed={actor===buyer} data-practice-action="buyer" onClick={()=>onActor(buyer)}>切换买家</button></div>
  <p>当前：{actor===seller?'卖家':'买家'} · {cash(state.self.balance)} 绿宝石</p>
  <form onSubmit={e=>{e.preventDefault();command({type:'list',item:'coal',quantity,price:Math.round(Number(price)*100)});}}><h4>上架煤炭（可分别设价）</h4><label>上架数量<input type="number" min="1" max="100" value={quantity} onChange={e=>setQuantity(Number(e.target.value))}/></label><label>单价 / 绿宝石<input name="price" type="number" min="0.38" max="0.88" step="0.01" value={price} onChange={e=>setPrice(e.target.value)}/></label><button type="submit" disabled={state.self.status!=='active'}>确认上架</button></form>
  <div className="market-filters"><label>物品筛选<input value={filter} onChange={e=>setFilter(e.target.value)}/></label><label>最高单价<input type="number" min="0" step="0.01" value={max} onChange={e=>setMax(e.target.value)}/></label><label>排序<select value={sort} onChange={e=>setSort(e.target.value)}><option value="price">单价从低到高</option><option value="high">单价从高到低</option><option value="new">最新上架</option><option value="old">最早上架</option></select></label></div>
  <div className="listings">{offers.map((o:Obj)=><div className="listing" key={o.id}><Sprite item={o.item} size={25}/><div><b>{label(o.item)} ×{o.quantity}</b><small>单价 {cash(o.price)} · 共 {cash(o.total)}</small></div><button onClick={()=>command({type:'purchase',listingId:o.id})}>购买</button></div>)}{!offers.length&&<p>暂无符合条件的他人挂单。</p>}</div>
  <details className="own-listings"><summary>我的挂单 · {state.ownListings.length}</summary>{state.ownListings.map((o:Obj)=><div className="listing" key={o.id}><span>{label(o.item)} ×{o.quantity} · {cash(o.price)}</span><button onClick={()=>command({type:'cancel',listingId:o.id})}>撤回</button></div>)}</details>
  {sales.length>0&&<div className="practice-sale" role="status">{sales.map((e:Obj)=><p key={e.id}>自动到账：{e.cause} +{cash(e.delta)}</p>)}</div>}
  <details><summary>系统补给 · 最高限价</summary>{state.catalog.filter((o:Obj)=>o.system).map((o:Obj)=><p key={o.id}>{o.name} · {cash(o.price)}<button onClick={()=>command({type:'buy',item:o.id,quantity:1})}>购买{o.name}</button></p>)}</details>
 </div>;
}
