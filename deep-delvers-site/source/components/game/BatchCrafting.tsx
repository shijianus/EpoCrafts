'use client';
import {useState} from 'react';
import {Sprite,label} from './Icons';
type Recipe={id:string,name?:string,description?:string,costs:Record<string,number>,quantity?:number,maxQuantity?:number};
export function craftableQuantity(recipe:Recipe,inventory:Record<string,number>,balance:number){
 return Math.max(0,Math.min(recipe.maxQuantity||99,...Object.entries(recipe.costs||{}).filter(([,n])=>n>0).map(([key,n])=>Math.floor((key==='emerald'?balance:inventory[key]||0)/n))));
}
export function BatchCrafting({recipes,inventory,balance,disabled=false,onCraft}:{recipes:Recipe[],inventory:Record<string,number>,balance:number,disabled?:boolean,onCraft:(item:string,quantity:number)=>void}){
 const [quantities,setQuantities]=useState<Record<string,number>>({});
 return <div className="recipe-list batch-crafting">{recipes.map(recipe=>{
  const quantity=quantities[recipe.id]||1,maximum=craftableQuantity(recipe,inventory,balance),limit=recipe.maxQuantity||99;
  const choose=(n:number)=>setQuantities(q=>({...q,[recipe.id]:Math.max(1,Math.min(limit,Math.floor(n)||1))}));
  return <article className="recipe-card" key={recipe.id}><div className="recipe-title"><Sprite item={recipe.id} size={28}/><div><b>{recipe.name||label(recipe.id)}</b><small>{recipe.description}</small></div></div><div className="craft-batch-controls"><div>{[1,5,10].map(n=><button key={n} className={quantity===n?'selected':''} onClick={()=>choose(n)} aria-label={`${recipe.name||label(recipe.id)}制作 ${n} 次`}>{n}</button>)}<button onClick={()=>choose(maximum)} disabled={!maximum}>最大</button></div><label>次数<input type="number" aria-label={`${recipe.name||label(recipe.id)}制作次数`} min={1} max={limit} value={quantity} onChange={e=>choose(Number(e.target.value))}/></label></div><div className="craft-batch-summary"><span>可制作 <b>{maximum}</b> 次</span><span>本次获得 <b>{quantity*(recipe.quantity||1)}</b> 件</span></div><div className="recipe-bottom"><div className="recipe-costs" aria-label="本次总成本">{Object.entries(recipe.costs||{}).map(([key,value])=>{const total=value*quantity,have=key==='emerald'?balance:inventory[key]||0;return <span key={key} className={have>=total?'enough':'missing'} title={`${label(key)}：需要 ${key==='emerald'?(total/100).toFixed(2):total}，持有 ${key==='emerald'?(have/100).toFixed(2):have}`}><Sprite item={key} size={14}/>{key==='emerald'?(total/100).toFixed(2):total}</span>;})}</div><button className={quantity<=maximum?'craft-ready':''} onClick={()=>onCraft(recipe.id,quantity)} disabled={disabled||quantity>maximum}>{quantity>maximum?'材料不足':`制作 ×${quantity}`}</button></div></article>;
 })}</div>;
}
