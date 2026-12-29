'use client';
import {useEffect,useRef,useState,type CSSProperties} from 'react';
import {gameDurationMs} from '../../game/time.mjs';
import {MinecraftEntity,MinecraftTexture} from './MinecraftVisuals';
import {playMinecraftSound} from './MinecraftAudio';

export type FuseOutcome='fusing'|'exploded'|'defused';
export function CreeperFuse({id,startedAt,explodeAt,outcome,resolvedAt,now,side='right',armed=false,disabled=false,onAttack,onFuseEnd,sound=false,kind='creeper',targetsSelf=true,lossSelf,hp,maxHp}: {id:string,startedAt:number,explodeAt:number,outcome:FuseOutcome,resolvedAt?:number,now?:number,side?:'left'|'right',armed?:boolean,disabled?:boolean,onAttack?:()=>void,onFuseEnd?:()=>void,sound?:boolean,kind?:'creeper'|'tnt',targetsSelf?:boolean,lossSelf?:number,hp?:number,maxHp?:number}){
 const [clock,setClock]=useState(Date.now()),offset=useRef((now??Date.now())-Date.now()),notified=useRef(false),soundState=useRef(''),resolved=useRef(0),callback=useRef(onFuseEnd);callback.current=onFuseEnd;
 useEffect(()=>{if(now!==undefined)offset.current=now-Date.now();},[now]);
 useEffect(()=>{const timer=setInterval(()=>setClock(Date.now()),40);return()=>clearInterval(timer);},[]);
 const time=clock+offset.current,elapsed=time-startedAt,remaining=Math.max(0,explodeAt-time),progress=Math.min(1,Math.max(0,elapsed/Math.max(1,explodeAt-startedAt)));
 if(outcome!=='fusing'&&!resolved.current)resolved.current=Math.max(resolvedAt||time,time-80);
 const sinceResolved=resolved.current?time-resolved.current:0;
 useEffect(()=>{if(outcome==='fusing'&&remaining<=0&&!notified.current){notified.current=true;callback.current?.();}},[outcome,remaining]);
 useEffect(()=>{if(!sound||soundState.current===outcome)return;soundState.current=outcome;if(outcome==='fusing'&&kind==='creeper')playMinecraftSound('creeper');if(outcome==='exploded')playMinecraftSound('danger');if(outcome==='defused')playMinecraftSound('success');},[outcome,sound,kind]);
 // Seek only on mount: CSS advances the flash between clock updates.
 const fuseDelay=useRef(-Math.min(elapsed,explodeAt-startedAt));
 if(outcome!=='fusing'&&sinceResolved>=gameDurationMs(outcome==='exploded'?1150:650))return null;
 return <aside className={`fuse-event fuse-${side} fuse-${outcome} fuse-kind-${kind}`} data-event-id={id} role="status" aria-live="polite" style={{'--fuse-scale':1+progress*.28,'--fuse-delay':`${fuseDelay.current}ms`} as CSSProperties}>
  {outcome==='fusing'?<><div className="fuse-event-heading"><b>{kind==='creeper'?'嘶——':'TNT'}</b><strong>{(remaining/1000).toFixed(1)}</strong></div><button type="button" className="fuse-entity" onClick={onAttack} disabled={disabled||!armed||kind!=='creeper'} aria-label={kind==='creeper'&&armed?'在爆炸前攻击苦力怕':'苦力怕正在膨胀'} title={kind==='creeper'&&armed?'攻击苦力怕':undefined}>{kind==='creeper'?<MinecraftEntity type="creeper" width={140} height={165} hitKey={hp}/>:<MinecraftTexture kind="tnt" asBlock size={92}/>}</button><div className="fuse-countdown" aria-hidden="true"><i style={{width:`${progress*100}%`}}/></div>{kind==='creeper'&&hp!==undefined&&armed&&<div className="fuse-target-health" role="meter" aria-label="苦力怕生命" aria-valuenow={hp} aria-valuemax={maxHp}><i style={{width:`${Math.max(0,hp/Math.max(1,maxHp||34)*100)}%`}}/></div>}</>:outcome==='defused'?<div className="fuse-defused"><MinecraftTexture kind="redstone" size={28}/><b>寂静。</b></div>:<div className="fuse-explosion" aria-label={`${kind==='creeper'?'苦力怕':'TNT'}爆炸`}><i className="explosion-shock"/><i className="explosion-core"/>{Array.from({length:12},(_,i)=><i key={i} className="explosion-smoke" style={{'--smoke-x':`${Math.cos(i*Math.PI/6)*(46+i%3*17)}px`,'--smoke-y':`${Math.sin(i*Math.PI/6)*(50+i%4*14)-15}px`,'--smoke-delay':`${i%3*35}ms`} as CSSProperties}/>)}</div>}
 </aside>;
}
