'use client';
import {useEffect} from 'react';
import {MinecraftTexture} from './MinecraftVisuals';
import {ITEM_NAMES} from '../../game/config.mjs';

type Receipt={items:Record<string,number>,emeralds:number};
export function ChestLoot({receipt,close,autoClose=true}:{receipt:Receipt,close:()=>void;autoClose?:boolean}){
 useEffect(()=>{if(autoClose){const id=setTimeout(close,6500);return()=>clearTimeout(id);}},[receipt,close,autoClose]);
 const entries=Object.entries({...receipt.items,...(receipt.emeralds>0?{emerald:receipt.emeralds/100}:{})});
 return <aside className="chest-loot" aria-label="宝箱收获" role="status">
  <header><strong>宝箱</strong><button type="button" onClick={close} aria-label="关闭宝箱收获">×</button></header>
  <div className="chest-loot-slots">{Array.from({length:27},(_,i)=>{
   const entry=entries[i];
   const name=entry?ITEM_NAMES[entry[0] as keyof typeof ITEM_NAMES]||entry[0]:'空格';
   return <span key={i} title={name} aria-label={entry?`${name} ×${entry[1]}`:'空格'} className={entry?'chest-reward-arrival':''} style={{animationDelay:`${i*75}ms`}}>{entry&&<><MinecraftTexture kind={entry[0]} title={name} size="82%"/><b>{entry[0]==='emerald'?entry[1].toFixed(2):entry[1]}</b></>}</span>;
  })}</div>
 </aside>;
}
