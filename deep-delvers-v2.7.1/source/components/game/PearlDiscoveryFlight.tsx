'use client';
import {useEffect,useLayoutEffect,useRef,useState,type CSSProperties} from 'react';
import {MinecraftTexture} from './MinecraftVisuals';
import {playMinecraftSound} from './MinecraftAudio';
import {receiveDiscoveries,pearlWorldPath,PEARL_LIFT_MS,PEARL_IMPACT_MS,PEARL_REVEAL_MS,PEARL_NOTICE_MS} from './pearl-discovery.mjs';
import '../../app/pearl-discovery.css';

type Obj=Record<string,any>;
export type PearlDelivery={event:Obj;mode:'flight'|'arrival';phase:'emerge'|'flight'|'reveal'|'arrived'};
type Feed={worldKey:string;seen:string[]};

/** Live events belong to the world, not to one mounted tile. Room switches,
 * unmounts and repeated polling cleanly cancel/reuse their timers. */
export function usePearlDiscoveries({events,worldKey,worldId,serverNow}:{events:Obj[];worldKey:string;worldId:string;serverNow:number}){
 const feed=useRef<Feed|null>(null),timers=useRef<ReturnType<typeof setTimeout>[]>([]),reduced=useRef(false);
 const [deliveries,setDeliveries]=useState<PearlDelivery[]>([]);
 useLayoutEffect(()=>{
  const media=window.matchMedia('(prefers-reduced-motion: reduce)');
  const update=()=>{reduced.current=media.matches;if(media.matches)setDeliveries(previous=>previous.map(d=>({...d,mode:'arrival',phase:d.phase==='arrived'?'arrived':'reveal'})));};
  update();media.addEventListener('change',update);return()=>media.removeEventListener('change',update);
 },[]);
 useLayoutEffect(()=>{
  const next=receiveDiscoveries(feed.current,events,{worldKey,worldId,now:serverNow,reducedMotion:reduced.current});feed.current=next;
  if(next.reset){timers.current.forEach(clearTimeout);timers.current=[];setDeliveries([]);}
  if(!next.deliveries.length)return;
  const received=next.deliveries.map(d=>({...d,phase:d.mode==='flight'?'emerge':'reveal'})) as PearlDelivery[];
  setDeliveries(previous=>[...previous,...received].slice(-8));
  for(const delivery of received){
   const id=delivery.event.id;
   const phase=(nextPhase:PearlDelivery['phase'])=>setDeliveries(previous=>previous.map(d=>d.event.id===id?{...d,phase:nextPhase}:d));
   const after=(ms:number,fn:()=>void)=>{const timer=setTimeout(()=>{timers.current=timers.current.filter(t=>t!==timer);fn();},ms);timers.current.push(timer);};
   if(delivery.mode==='flight'){after(PEARL_LIFT_MS,()=>phase('flight'));after(PEARL_IMPACT_MS,()=>phase('reveal'));}
   const landing=delivery.mode==='flight'?PEARL_IMPACT_MS:0;
   after(landing+PEARL_REVEAL_MS,()=>phase('arrived'));
   after(landing+PEARL_REVEAL_MS+PEARL_NOTICE_MS,()=>setDeliveries(previous=>previous.filter(d=>d.event.id!==id)));
  }
 },[events,worldKey,worldId,serverNow]);
 useEffect(()=>()=>{timers.current.forEach(clearTimeout);timers.current=[];},[]);
 return deliveries;
}

export function PearlWorldFlights({deliveries,size,step,dimension}:{deliveries:PearlDelivery[];size:number;step:number;dimension:string}){
 return <div className="pearl-world-flights" aria-hidden="true">{deliveries.filter(d=>d.mode==='flight'&&d.event.source.dimension===dimension&&d.phase!=='arrived').map(d=>{
  const path=pearlWorldPath(d.event,size,step);
  const variables={'--pearl-x0':`${path.from.x}px`,'--pearl-y0':`${path.from.y}px`,'--pearl-xl':`${path.lift.x}px`,'--pearl-yl':`${path.lift.y}px`,'--pearl-xm':`${path.mid.x}px`,'--pearl-ym':`${path.mid.y}px`,'--pearl-x1':`${path.target.x}px`,'--pearl-y1':`${path.target.y}px`} as CSSProperties;
  return <div key={d.event.id} className={`pearl-world-flight phase-${d.phase}`} style={variables} data-pearl-flight={d.event.id} data-source-region={d.event.source.regionId} data-source-tile={`${d.event.source.x},${d.event.source.y}`} data-target-region={d.event.target.regionId} data-phase={d.phase}>
   <span className="pearl-lift-ripple"/><span className="pearl-projectile"><span className="pearl-projectile-tail"/><MinecraftTexture kind="pearl" size={30}/><i/><i/><i/></span><span className="pearl-impact"><i/><i/><i/></span>
  </div>;
 })}</div>;
}

/** Small shared witness view makes off-screen/different-dimension discoveries
 * visible without hijacking another player's camera or blocking a mine tile. */
export function PearlDiscoveryNotices({deliveries,sound}:{deliveries:PearlDelivery[];sound:boolean}){
 return <>{deliveries.map(d=><PearlDiscoverySound key={d.event.id} delivery={d} sound={sound}/>)}<div className="pearl-discovery-notices" aria-live="polite" aria-atomic="true">{deliveries.slice(-1).map(d=><PearlNotice key={d.event.id} delivery={d}/>)}</div></>;
}

function PearlDiscoverySound({delivery,sound}:{delivery:PearlDelivery;sound:boolean}){
 const {event,mode}=delivery,enabled=useRef(sound);enabled.current=sound;
 useEffect(()=>{
  const play=(kind:'pickup'|'eye'|'portal',volume:number)=>{if(enabled.current)playMinecraftSound(kind,{volume,pan:Math.max(-.5,Math.min(.5,(event.target.gx-event.source.gx)*.3))});};
  const timers:ReturnType<typeof setTimeout>[]=[];
  if(mode==='flight'){
   play('pickup',.2);
   timers.push(setTimeout(()=>play('eye',.27),PEARL_LIFT_MS));
   timers.push(setTimeout(()=>play('portal',.2),PEARL_IMPACT_MS));
  }else play('portal',.16);
  return()=>timers.forEach(clearTimeout);
 },[event.id,mode]);
 return null;
}
function PearlNotice({delivery}:{delivery:PearlDelivery}){
 const {event,phase,mode}=delivery;
 const arrived=phase==='reveal'||phase==='arrived';
 const dim=({overworld:'主世界',nether:'下界',end:'末地'} as Record<string,string>)[event.target.dimension];
 return <div className={`pearl-discovery-notice phase-${phase} mode-${mode}`} role="status" data-discovery-id={event.id} data-source-region={event.source.regionId} data-target-region={event.target.regionId} data-phase={phase} data-delivery-mode={mode}>
  <div className="pearl-witness-path" aria-hidden="true"><span className="pearl-witness-origin"><MinecraftTexture kind={event.source.material||'stone'} asBlock size="100%"/></span><span className="pearl-witness-spark"><MinecraftTexture kind="pearl" size={22}/></span><span className="pearl-witness-destination">{Array.from({length:9},(_,i)=><MinecraftTexture key={i} kind={event.target.material||'stone'} asBlock size="100%"/>)}</span><i/></div>
  <div className="pearl-witness-copy"><b>{phase==='emerge'?'末影珍珠出土':phase==='flight'?'珍珠正在开辟矿脉':'新区域已显现'}</b><span>{event.actor.name} · {arrived?event.target.name:'抛出末影珍珠'}</span><small>{dim} · {event.target.gx}, {event.target.gy} · 全矿局共享</small></div>
 </div>;
}
