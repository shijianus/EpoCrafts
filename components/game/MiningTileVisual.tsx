'use client';
import {memo,useEffect,useLayoutEffect,useRef,useState,type CSSProperties} from 'react';
import {MinecraftTexture,preloadBlockTextures} from './MinecraftVisuals';
import {playMinecraftSound} from './MinecraftAudio';
import {PICKS,miningDurationMs} from '../../game/config.mjs';
import {GAME_SPEED,gameDurationMs} from '../../game/time.mjs';
import '../../app/mining-fx.css';

export type MiningStage='covered'|'cracking'|'cracked'|'ore'|'shattering'|'claimed';
const CRACKS=['crack_4','crack_6','crack_7','crack_8'];
const BLAST_MS=gameDurationMs(1050);
const CRACK_MS=miningDurationMs(90),EFFECT_MS=miningDurationMs(220);
const frames:readonly {stage:MiningStage;ms:number;crack?:string}[]=[
 ...CRACKS.map(crack=>({stage:'cracking' as const,ms:CRACK_MS,crack})),
 {stage:'ore',ms:miningDurationMs(320)},
 {stage:'shattering',ms:CRACK_MS,crack:'crack_9'},
 {stage:'shattering',ms:EFFECT_MS},
];
const motion={'--strike-ms':`${CRACK_MS*CRACKS.length}ms`,'--mining-effect-ms':`${EFFECT_MS}ms`} as CSSProperties;

// CSS runs the swing and burst. Only change the tile when a visible stage ends.
function useStrikeFrame(working:boolean,dug:boolean,onComplete?:()=>void){
 const visual=useRef<HTMLSpanElement>(null);
 const clock=useRef({last:0,carry:0,loadUntil:0});
 const [step,setStep]=useState(0),[received,setReceived]=useState(false);
 // Only a receipt for our own strike can keep playing after the pick moves on.
 // A public update or a lost race goes straight to the claimed state.
 if(working&&dug&&!received)setReceived(true);
 if(!dug&&received)setReceived(false);
 const playing=working||received&&dug;
 if(!playing&&step!==0)setStep(0);
 const frame=playing?frames[step]:undefined;
 const waiting=frame?.stage==='ore'&&!dug;
 const complete=useRef(onComplete);
 useLayoutEffect(()=>{complete.current=onComplete;},[onComplete]);
 useLayoutEffect(()=>{
  const time=clock.current,tile=visual.current;
  if(!frame||waiting||!tile){
   time.last=time.carry=time.loadUntil=0;
   return;
  }
  const offset=frame.stage==='cracking'?step*CRACK_MS:0,duration=frame.ms;
  let elapsed=time.carry,raf=0,ready=false,firstPaint=step===0,paused=firstPaint;
  // Give the first crack a paint of its own, even when practice commits the
  // result, the tutorial and the entire inventory in the same click.
  if(paused)tile.style.setProperty('--mining-play','paused');
  const paint=(now:number)=>{
   if(!ready){
    if(!time.loadUntil)time.loadUntil=now+1000;
    if(now<time.loadUntil&&(tile.querySelector('.mc-texture-loading')||Array.from(tile.getElementsByTagName('img')).some(img=>!img.complete))){
     if(!paused)tile.style.setProperty('--mining-play','paused');
     paused=true;
     time.last=elapsed=0;
     raf=requestAnimationFrame(paint);return;
    }
    if(firstPaint){firstPaint=false;raf=requestAnimationFrame(paint);return;}
    ready=true;
    if(paused)tile.style.removeProperty('--mining-play');
   }
   const gap=time.last?now-time.last:0;
   time.last=now;
   elapsed+=Math.min(40,gap);
   // Re-sync after a stall, never drive CSS with a per-frame style update.
   if(gap>40||paused&&offset){
    for(const animation of tile.getAnimations({subtree:true}))animation.currentTime=offset+Math.min(elapsed,duration);
   }
   paused=false;
   if(elapsed>=duration){
    // Carry only normal display rounding, never a stall, into the next frame.
    time.carry=gap>40?0:elapsed-duration;
    setStep(step+1);
    if(step+1===frames.length)complete.current?.();
    return;
   }
   raf=requestAnimationFrame(paint);
  };
  raf=requestAnimationFrame(paint);
  return()=>{cancelAnimationFrame(raf);if(paused)tile.style.removeProperty('--mining-play');};
 },[frame,waiting,step]);
 const stage:MiningStage=waiting?'cracked':frame?.stage??(dug?'claimed':'covered');
 return {visual,stage,crack:waiting?CRACKS[CRACKS.length-1]:frame?.crack};
}
export function preloadMiningTextures(){
 void preloadBlockTextures([...CRACKS,'crack_9',...Object.keys(PICKS),...ORES]).catch(()=>{/* The tile can still load on demand. */});
}
export type MiningExplosion={id:string;startedAt:number;explodeAt:number;outcome?:string;status?:string;resolvedAt?:number};
const ORES=new Set(['coal','copper','iron','redstone','lapis','gold','diamond','emerald','amethyst','obsidian','quartz','nether_gold','ancient_debris','copper_block','amethyst_block','calcite','tuff','smooth_basalt','amethyst_cluster']);
const EMPTY=new Set(['empty','tnt','creeper','warden','zombie','skeleton','spider','enderman','ghast','blaze','dragon','pearl','map','scope','shield','bucket','trap1','trap2','trap3']);
export function isClaimedItem(kind?:string){return !!kind&&!EMPTY.has(kind)&&!['water','lava','web','portal'].includes(kind);}

/** A tile keeps its claimed receipt under later public deployments. Nothing here awards items. */
export const MiningTileVisual=memo(function MiningTileVisual({material,dug,resultKind,working=false,pick,onComplete,bonusPearl=false,explosion,sound=false,obscured=false,historyKind,now,clockOffset}:{material:string;dug:boolean;resultKind?:string;working?:boolean;pick?:string;onComplete?:()=>void;bonusPearl?:boolean;explosion?:MiningExplosion;sound?:boolean;obscured?:boolean;historyKind?:string;now?:number;clockOffset?:number}){
 const {visual,stage,crack}=useStrikeFrame(working,dug,onComplete);
 const [clock,setClock]=useState(0),heard=useRef('');
 const outcome=explosion?.outcome||explosion?.status,explosionId=explosion?.id,resolvedAt=explosion?.resolvedAt;
 useEffect(()=>{
  if(!explosionId)return;
  const current=Date.now(),offset=clockOffset??(now===undefined?0:now-current);
  const update=()=>setClock(Date.now()+offset);
  const initial=requestAnimationFrame(update);
  const remaining=outcome==='exploded'&&resolvedAt?resolvedAt+BLAST_MS-offset-current:0;
  const timer=outcome==='fusing'||remaining>0?setInterval(update,65):undefined;
  const stop=remaining>0?setTimeout(()=>{clearInterval(timer);update();},remaining+1):undefined;
  return()=>{cancelAnimationFrame(initial);clearInterval(timer);clearTimeout(stop);};
 },[explosionId,outcome,resolvedAt,clockOffset,now]);
 const time=clock||now||explosion?.startedAt||0,blastAge=explosion?.resolvedAt?time-explosion.resolvedAt:99999,blasting=outcome==='exploded'&&blastAge>=-100&&blastAge<BLAST_MS;
 useEffect(()=>{if(blasting&&sound&&heard.current!==explosion?.id){heard.current=explosion?.id||'';playMinecraftSound('danger',{volume:.35});}},[blasting,sound,explosion?.id]);
 const fluid=['water','lava'].includes(resultKind||''),ore=ORES.has(resultKind||'')||resultKind==='tnt',exposed=ore?resultKind!:material;
 const fuseVisible=!!explosion&&outcome==='fusing'&&stage==='claimed',trap=historyKind?.startsWith('trap')?historyKind:undefined;
 const cracking=stage==='cracking'||stage==='cracked';
 return <span ref={visual} className={`mining-visual mining-stage-${stage}${obscured?' mining-obscured':''}${blasting?' mining-local-blast':''}`} style={stage==='covered'||stage==='claimed'?undefined:motion} data-mining-stage={stage} data-crack={crack} aria-hidden="true">
  <span className="mining-cavity"/>
  {!obscured&&<>
   {(stage==='covered'||cracking)&&<MinecraftTexture kind={material} asBlock size="100%" className="mining-base"/>}
   {cracking&&<MinecraftTexture mining kind={crack!} asBlock size="100%" className="mining-cracks"/>}
   {stage==='ore'&&<MinecraftTexture mining kind={fluid?resultKind!:resultKind==='web'?'web':exposed} asBlock size="100%" className="mining-revealed"/>}
   {stage==='shattering'&&!fluid&&resultKind!=='web'&&(crack?<>
    <MinecraftTexture mining kind={exposed} asBlock size="100%" className="mining-shatter-base"/>
    <MinecraftTexture mining kind={crack} asBlock size="100%" className="mining-cracks"/>
   </>:Array.from({length:9},(_,i)=>{
    const x=i%3,y=Math.floor(i/3);
    return <span key={i} className="mining-fragment" style={{left:`${x*100/3}%`,top:`${y*100/3}%`,'--piece-x':`${(x-1)*28}px`,'--piece-y':`${(y-1)*24-8}px`,'--piece-r':`${(i%2?-1:1)*(15+i*5)}deg`} as CSSProperties}>
     <MinecraftTexture mining kind={exposed} asBlock size="300%" style={{position:'absolute',left:`-${x*100}%`,top:`-${y*100}%`}}/>
    </span>;
   }))}
   {(stage==='shattering'||stage==='claimed')&&fluid&&<MinecraftTexture kind={resultKind!} asBlock size="100%" className="mining-fluid"/>}
   {(stage==='shattering'||stage==='claimed')&&resultKind==='web'&&<MinecraftTexture kind="web" asBlock size="100%" className="mining-web"/>}
   {stage==='claimed'&&resultKind==='chest'&&<span className="mining-open-chest"><i/><b/></span>}
   {stage==='claimed'&&resultKind!=='chest'&&isClaimedItem(resultKind)&&<span className="mining-claimed-item"><MinecraftTexture kind={resultKind!} size="100%"/></span>}
   {stage==='claimed'&&trap&&<span className="mining-trap-memory"><MinecraftTexture kind={trap} size="100%"/></span>}
   {stage==='claimed'&&bonusPearl&&<span className="mining-discovery-spark"/>}
  </>}
  {working&&pick&&stage==='cracking'&&<span className="pick-swing"><MinecraftTexture mining kind={pick} size={36}/></span>}
  {fuseVisible&&<span className="tile-tnt-fuse" data-tile-fuse="fusing" style={{'--fuse-speed':`${Math.max(.12/GAME_SPEED,(explosion!.explodeAt-time)/8000)}s`} as CSSProperties}><MinecraftTexture kind="tnt" asBlock size="100%"/><i/><span className="tile-tnt-spark"/></span>}
  {blasting&&<span className="tile-tnt-burst" key={explosion?.id} data-tile-fuse="exploded"><i className="tile-blast-core"/><i className="tile-blast-ring"/>{Array.from({length:10},(_,i)=><i key={i} className="tile-blast-particle" style={{'--blast-angle':`${i*36}deg`,'--blast-distance':`${26+(i%3)*10}px`,'--blast-delay':`${i%3*.025/GAME_SPEED}s`} as CSSProperties}/>)}</span>}
 </span>;
});
