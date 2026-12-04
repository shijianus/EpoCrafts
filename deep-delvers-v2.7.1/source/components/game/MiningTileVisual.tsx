'use client';
import {useEffect,useRef,useState,type CSSProperties} from 'react';
import {MinecraftTexture} from './MinecraftVisuals';
import {playMinecraftSound} from './MinecraftAudio';
import '../../app/mining-fx.css';

export type MiningStage='covered'|'cracking'|'ore'|'shattering'|'claimed';
export type MiningExplosion={id:string;startedAt:number;explodeAt:number;outcome?:string;status?:string;resolvedAt?:number};
const ORES=new Set(['coal','copper','iron','redstone','lapis','gold','diamond','emerald','amethyst','obsidian','quartz','nether_gold','ancient_debris','copper_block','amethyst_block','calcite','tuff','smooth_basalt','amethyst_cluster']);
const EMPTY=new Set(['empty','tnt','creeper','warden','zombie','skeleton','spider','enderman','ghast','blaze','dragon','pearl','map','scope','shield','bucket','trap1','trap2','trap3']);
export function isClaimedItem(kind?:string){return !!kind&&!EMPTY.has(kind)&&!['water','lava','web','portal'].includes(kind);}

/** A tile keeps its claimed receipt under later public deployments. Nothing here awards items. */
export function MiningTileVisual({material,dug,resultKind,working=false,animationKey,onStageChange,bonusPearl=false,explosion,sound=false,obscured=false,historyKind,now,clockOffset}:{material:string;dug:boolean;resultKind?:string;working?:boolean;animationKey?:string|number;onStageChange?:(stage:MiningStage)=>void;bonusPearl?:boolean;explosion?:MiningExplosion; sound?:boolean;obscured?:boolean;historyKind?:string;now?:number;clockOffset?:number}){
 const [stage,setStage]=useState<MiningStage>(dug?'claimed':'covered'),[clock,setClock]=useState(Date.now());
 const clockSync=useRef({now,offset:now===undefined?0:now-Date.now()});
 if(clockSync.current.now!==now)clockSync.current={now,offset:now===undefined?0:now-Date.now()};
 const previous=useRef({dug,key:animationKey}),started=useRef(0),timers=useRef<ReturnType<typeof setTimeout>[]>([]),callback=useRef(onStageChange),heard=useRef('');callback.current=onStageChange;
 const move=(next:MiningStage)=>{setStage(next);callback.current?.(next);};
 const clear=()=>{timers.current.forEach(clearTimeout);timers.current=[];};
 useEffect(()=>()=>clear(),[]);
 useEffect(()=>{const fresh=dug&&(!previous.current.dug||(animationKey!==undefined&&animationKey!==previous.current.key));previous.current={dug,key:animationKey};
  if(fresh){clear();move('cracking');const delay=Math.max(90,360-(started.current?performance.now()-started.current:0));timers.current=[setTimeout(()=>move('ore'),delay),setTimeout(()=>move('shattering'),delay+320),setTimeout(()=>{move('claimed');started.current=0;},delay+630)];}
  else if(!dug){clear();if(working){if(!started.current)started.current=performance.now();move('cracking');}else{started.current=0;move('covered');}}
 },[dug,working,animationKey]);
 const outcome=explosion?.outcome||explosion?.status;
 useEffect(()=>{
  if(!explosion)return;
  const current=Date.now(),offset=clockOffset??clockSync.current.offset;
  setClock(current);
  if(outcome==='fusing'){const timer=setInterval(()=>setClock(Date.now()),65);return()=>clearInterval(timer);}
  if(outcome!=='exploded'||!explosion.resolvedAt)return;
  const remaining=explosion.resolvedAt+1050-offset-current;
  if(remaining<=0)return;
  const timer=setInterval(()=>setClock(Date.now()),65);
  const stop=setTimeout(()=>{clearInterval(timer);setClock(Date.now());},remaining+1);
  return()=>{clearInterval(timer);clearTimeout(stop);};
 },[explosion?.id,outcome,explosion?.resolvedAt,clockOffset,now]);
 const time=clock+(clockOffset??clockSync.current.offset),blastAge=explosion?.resolvedAt?time-explosion.resolvedAt:99999,blasting=outcome==='exploded'&&blastAge>=-100&&blastAge<1050;
 useEffect(()=>{if(blasting&&sound&&heard.current!==explosion?.id){heard.current=explosion?.id||'';playMinecraftSound('danger',{volume:.35});}},[blasting,sound,explosion?.id]);
 const fluid=['water','lava'].includes(resultKind||''),ore=ORES.has(resultKind||'')||resultKind==='tnt',exposed=ore?resultKind!:material;
 const fuseVisible=!!explosion&&outcome==='fusing'&&['shattering','claimed'].includes(stage),trap=historyKind?.startsWith('trap')?historyKind:undefined;
 return <span className={`mining-visual mining-stage-${stage}${obscured?' mining-obscured':''}${blasting?' mining-local-blast':''}`} data-mining-stage={stage} aria-hidden="true">
  <span className="mining-cavity"/>
  {!obscured&&<>
   {(stage==='covered'||stage==='cracking')&&<MinecraftTexture kind={material} asBlock size="100%" className="mining-base"/>}
   {stage==='cracking'&&<><MinecraftTexture kind="crack_4" asBlock size="100%" className="mining-cracks crack-early"/><MinecraftTexture kind="crack_8" asBlock size="100%" className="mining-cracks crack-late"/></>}
   {stage==='ore'&&<MinecraftTexture kind={fluid?resultKind!:resultKind==='web'?'web':exposed} asBlock size="100%" className="mining-revealed"/>}
   {stage==='shattering'&&!fluid&&resultKind!=='web'&&<><MinecraftTexture kind={exposed} asBlock size="100%" className="mining-shatter-base"/><MinecraftTexture kind="crack_9" asBlock size="100%" className="mining-cracks"/>{Array.from({length:9},(_,i)=>{const x=i%3,y=Math.floor(i/3);return <span key={i} className="mining-fragment" style={{left:`${x*100/3}%`,top:`${y*100/3}%`,'--piece-x':`${(x-1)*28}px`,'--piece-y':`${(y-1)*24-8}px`,'--piece-r':`${(i%2?-1:1)*(15+i*5)}deg`} as CSSProperties}><MinecraftTexture kind={exposed} asBlock size="300%" style={{position:'absolute',left:`-${x*100}%`,top:`-${y*100}%`}}/></span>;})}</>}
   {(stage==='shattering'||stage==='claimed')&&fluid&&<MinecraftTexture kind={resultKind!} asBlock size="100%" className="mining-fluid"/>}
   {(stage==='shattering'||stage==='claimed')&&resultKind==='web'&&<MinecraftTexture kind="web" asBlock size="100%" className="mining-web"/>}
   {stage==='claimed'&&isClaimedItem(resultKind)&&<span className="mining-claimed-item"><MinecraftTexture kind={resultKind!} size="100%"/></span>}
   {stage==='claimed'&&trap&&<span className="mining-trap-memory"><MinecraftTexture kind={trap} size="100%"/></span>}
   {stage==='claimed'&&bonusPearl&&<span className="mining-discovery-spark"/>}
  </>}
  {fuseVisible&&<span className="tile-tnt-fuse" data-tile-fuse="fusing" style={{'--fuse-speed':`${Math.max(.12,(explosion!.explodeAt-time)/8000)}s`} as CSSProperties}><MinecraftTexture kind="tnt" asBlock size="100%"/><i/><span className="tile-tnt-spark"/></span>}
  {blasting&&<span className="tile-tnt-burst" key={explosion?.id} data-tile-fuse="exploded"><i className="tile-blast-core"/><i className="tile-blast-ring"/>{Array.from({length:10},(_,i)=><i key={i} className="tile-blast-particle" style={{'--blast-angle':`${i*36}deg`,'--blast-distance':`${26+(i%3)*10}px`,'--blast-delay':`${i%3*.025}s`} as CSSProperties}/>)}</span>}
 </span>;
}
