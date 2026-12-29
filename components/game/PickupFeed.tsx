'use client';

import {useCallback,useEffect,useState} from 'react';
import {MAX_PICKUPS,PICKUP_DURATION} from './action-pickups.mjs';
import {Sprite,label} from './Icons';

type Pickup={item:string;amount:number};
type Entry=Pickup&{id:string;expires:number};
export function usePickupFeed(){
 const [entries,setEntries]=useState<Entry[]>([]);
 const add=useCallback((items:Pickup[])=>{
  if(!items.length)return;
  const now=Date.now();
  const batch=items.map((item,index)=>({...item,id:crypto.randomUUID(),expires:now+PICKUP_DURATION+index*180}));
  setEntries(previous=>[...previous.filter(entry=>entry.expires>now),...batch].slice(-MAX_PICKUPS));
 },[]);
 const clear=useCallback(()=>setEntries([]),[]);
 useEffect(()=>{
  if(!entries.length)return;
  const timer=setTimeout(()=>setEntries(previous=>previous.filter(entry=>entry.expires>Date.now())),
   Math.max(0,Math.min(...entries.map(entry=>entry.expires))-Date.now()));
  return ()=>clearTimeout(timer);
 },[entries]);
 return {entries,add,clear};
}

export function PickupFeed({entries}:{entries:Entry[]}){
 return <ul role="log" aria-label="刚刚收集" className="pickup-feed">{entries.map(({id,item,amount},index)=>
  <li key={id} data-pickup={item} style={{animationDuration:`${PICKUP_DURATION+index*180}ms`}}>
   <Sprite item={item} size={23}/><span>{label(item)}</span><b>×{item==='emerald'?(amount/100).toFixed(2):amount}</b>
  </li>)}</ul>;
}
