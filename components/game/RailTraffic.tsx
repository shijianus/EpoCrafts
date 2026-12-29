'use client';
import {useEffect,useRef} from 'react';
import {gameDurationMs} from '../../game/time.mjs';
import {inScanRange,isPowered,sampleCart} from '../../game/rail-network.mjs';
import {RailVisual} from './StructureScene';
import {MinecraftTexture} from './MinecraftVisuals';

type Cell={x:number,y:number};
type Gate=Cell&{out:'E'|'W'};
type Rail=Cell&{shape:string,kind:'rail'|'powered_rail'};
type Detector=Cell&{spent:boolean,lit:boolean};
type RailNetwork={
 entry:Gate,exit:Gate,rails:Partial<Record<string,Rail>>,blocks:Record<string,{kind:string}>,
 devices:Record<string,Detector>,
 burnedPoweredRails?:Record<string,Rail>,
 events?:Array<Cell&{type:string;id:number;at:number}>,
};
type RailBlast=Cell&{id:number,destroyed:Cell[]};
type ThroughCart={
 id:string,appearance:'empty'|'chest',claimed:boolean,
 trajectory:ReturnType<typeof import('../../game/rail-network.mjs').makeTrajectory>,
};

export function RailCell({network,x,y,blast,now}:{network:RailNetwork,x:number,y:number,blast?:RailBlast,now?:number}){
 const k=`${x}:${y}`,rail=network.rails[k],device=network.devices[k],block=network.blocks[k];
 const coverage=Object.values(network.devices).filter(d=>!d.spent&&inScanRange(d,{x,y})).length;
 const gate=[network.entry,network.exit].find(g=>g.x===x&&g.y===y);
 const blastCenter=blast?.x===x&&blast?.y===y;
 const blasted=blastCenter||blast?.destroyed.some(tile=>tile.x===x&&tile.y===y);
 const burned=now!==undefined&&!rail&&network.events?.findLast(event=>event.type==='burn'&&event.x===x&&event.y===y&&now-event.at<gameDurationMs(1400));
 return <>
  {gate&&<span className={`rail-mouth rail-mouth-${gate.out} ${rail?'':'rail-mouth-broken'}`} aria-hidden="true"><RailVisual rail={{connections:['E','W']}}/></span>}
  {coverage>0&&<span className={`scan-coverage ${coverage>1?'overlap':''}`} aria-hidden="true"/>}
  {rail&&(rail.kind==='powered_rail'
   ?<img className={`powered-track ${isPowered(network,rail)?'rail-energized':''}`} alt="" draggable={false} style={{rotate:rail.shape==='EW'?'90deg':undefined}} src="/assets/minecraft/blocks/rail_golden_powered.png"/>
   :<RailVisual rail={{connections:[...rail.shape]}}/>)}
  {gate&&<span className={`rail-gate rail-gate-${gate.out}`}>{gate.out==='W'?'→ 入场':'出场 →'}</span>}
  {device&&<span className={`scan-lamp ${device.lit?'alarm':''}`} aria-hidden="true">
   {device.spent&&(device.lit?'TNT':'✓')}
  </span>}
  {block&&<MinecraftTexture kind={block.kind} asBlock size="100%" className="rail-power-block"/>}
  {blasted&&<span key={blast?.id} className={`rail-blast ${blastCenter?'rail-blast-center':''}`} aria-hidden="true"/>}
  {burned&&<span key={burned.id} className="rail-burn" aria-hidden="true"><MinecraftTexture kind="fire" size="100%" asBlock/></span>}
  {!rail&&network.burnedPoweredRails?.[k]&&<span className="rail-repair-socket" title="用普通铁轨修复动力轨" aria-hidden="true"/>}
 </>;
}

export function RailCart({cart,size,offset,volume,disabled,passThrough=false,frozenAt,claim}:{cart:ThroughCart,size:number,offset:number,volume:number,disabled:boolean,passThrough?:boolean,frozenAt?:number,claim:(id:string)=>void}){
 const button=useRef<HTMLButtonElement>(null);
 const timing=useRef({offset,volume,frozenAt,passThrough});
 useEffect(()=>{timing.current={offset,volume,frozenAt,passThrough};},[offset,volume,frozenAt,passThrough]);
 const {id}=cart,{startedAt,endsAt}=cart.trajectory;
 // Polling returns a fresh copy of the same immutable trajectory.
 const trajectory=useRef(cart.trajectory);
 useEffect(()=>{trajectory.current=cart.trajectory;},[cart.trajectory]);
 useEffect(()=>{
  const el=button.current,grid=el?.parentElement;
  if(!el||!grid||grid.children.length<=size)return;
  const first=grid.children[0] as HTMLElement;
  const last=grid.children[size*size-1] as HTMLElement;
  const image=el.querySelector('img');
  const audio=new Audio('/assets/minecraft/audio/minecart-roll.ogg');
  audio.loop=true;
  let playing=false,frame=0,left=0,top=0,dx=0,dy=0;
  let lastFrame=performance.now(),clockOffset=timing.current.offset;
  const positionGrid=()=>{
   left=first.offsetLeft+first.offsetWidth/2;
   top=first.offsetTop+first.offsetHeight/2;
   dx=(last.offsetLeft-first.offsetLeft)/(size-1);
   dy=(last.offsetTop-first.offsetTop)/(size-1);
  };
  const stopAudio=()=>{if(playing){playing=false;audio.pause();}};
  const draw=(timestamp:number)=>{
   const correction=Math.max(0,timestamp-lastFrame)*.15;
   clockOffset+=Math.max(-correction,Math.min(correction,timing.current.offset-clockOffset));
   lastFrame=timestamp;
   const now=timing.current.frozenAt??(Date.now()+clockOffset);
   if(now>=endsAt&&!trajectory.current.stalled){el.hidden=true;stopAudio();return;}
   const pos=sampleCart({trajectory:trajectory.current},now);
   if(!pos)return;
   const inside=pos.x>=0&&pos.x<size&&pos.y>=0&&pos.y<size;
   el.hidden=now<startedAt;
   el.tabIndex=inside?0:-1;
   el.style.pointerEvents=inside&&!timing.current.passThrough?'':'none';
   const outside=Math.max(0,-pos.x,pos.x-size);
   el.style.opacity=String(Math.min(1,Math.max(0,(1.2-outside)/.55)));
   el.style.transform=`translate3d(${left+(pos.x-.5)*dx}px,${top+(pos.y-.5)*dy}px,0) translate(-50%,-50%)`;
   if(image){
    const alongHorizontal=Math.cos(pos.angle)**2;
    image.style.transform=`rotate(${12*Math.sin(2*pos.angle)}deg) scale(${.84+.16*alongHorizontal},${1-.08*alongHorizontal})`;
   }
   const audible=!el.hidden&&pos.speed>.02&&document.visibilityState==='visible'&&timing.current.volume>0;
   if(audible){
    audio.volume=.6*timing.current.volume*Math.min(1,Math.max(.25,pos.speed/1.3))*Math.max(.15,1-outside*.7);
    audio.playbackRate=Math.min(1.45,.8+pos.speed*.17);
    if(!playing){playing=true;void audio.play().catch(()=>{});}
   }else stopAudio();
   frame=requestAnimationFrame(draw);
  };
  positionGrid();
  const resize=new ResizeObserver(positionGrid);resize.observe(grid);
  document.addEventListener('visibilitychange',stopAudio);
  draw(lastFrame);
  return()=>{resize.disconnect();cancelAnimationFrame(frame);document.removeEventListener('visibilitychange',stopAudio);stopAudio();};
 },[id,size,startedAt,endsAt]);
 return <button ref={button} className="through-cart" style={{width:84/size+'%',pointerEvents:passThrough?'none':undefined}} hidden disabled={disabled||cart.claimed||passThrough} aria-label="打开经过的矿车" onClick={()=>claim(cart.id)}>
  <img alt="" draggable={false} src={`/assets/rail/minecart_${cart.appearance==='chest'?'chest':'normal'}.png`}/>
 </button>;
}
