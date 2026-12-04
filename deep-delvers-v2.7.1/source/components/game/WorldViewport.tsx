'use client';
import {useCallback,useEffect,useLayoutEffect,useMemo,useRef,useState,type CSSProperties,type ReactNode} from 'react';
import {MinecraftTexture} from './MinecraftVisuals';
import {Icon} from './Icons';
import {RegionScenery} from './RegionScenery';
import {usePearlDiscoveries,PearlWorldFlights,PearlDiscoveryNotices} from './PearlDiscoveryFlight';
import {regionSceneStep} from '../../game/region-scenery.mjs';
import {regionPoint as point,snapRegion,miningNeighbour,cameraTransition,cameraFrame,cameraDestination,cameraClickBlocked} from './world-camera.mjs';
import '../../app/world-transitions.css';
type Region=Record<string,any>;
type Point={x:number,y:number};
type Scene={region?:Region,regions:Region[]};
type Intent={regionId:string,x:number,y:number,at:number};
type Gesture={pointerId:number,x:number,y:number,camera:Point,moved:boolean,lastAt:number,last:Point,velocity:Point};

/** Continuous public world; only the server-selected region accepts mining.
 * The camera reference always stores the visible position. Frame painting avoids
 * rerendering every mine tile during motion, and interruption never jumps ahead.
 */
export function WorldViewport({region,regions,disabled=false,paused=false,miningIntent,discoveryEvents=[],discoveryWorldKey='',discoveryWorldId='',serverNow=Date.now(),sound=false,onActivate,renderRegion}:{region?:Region,regions:Region[],disabled?:boolean,paused?:boolean,miningIntent?:Intent|null,discoveryEvents?:Region[],discoveryWorldKey?:string,discoveryWorldId?:string,serverNow?:number,sound?:boolean,onActivate:(region:Region)=>void,renderRegion:(region:Region,primary:boolean)=>ReactNode}){
 const discoveries=usePearlDiscoveries({events:discoveryEvents,worldKey:discoveryWorldKey,worldId:discoveryWorldId,serverNow});
 const discoveryByRegion=new Map(discoveries.map(d=>[d.event.target.regionId,d]));
 const viewport=useRef<HTMLDivElement>(null),cameraElement=useRef<HTMLDivElement>(null);
 const timer=useRef<ReturnType<typeof setTimeout>|null>(null),fadeTimer=useRef<ReturnType<typeof setTimeout>|null>(null),frame=useRef<number|null>(null);
 const stepRef=useRef(regionSceneStep(480)),stateRef=useRef({regions,region,disabled,paused,onActivate});
 stateRef.current={regions,region,disabled,paused,onActivate};
 const [size,setSize]=useState(480),[camera,setCamera]=useState<Point>({x:0,y:0}),[dragging,setDragging]=useState(false),[snapping,setSnapping]=useState(false),[expanded,setExpanded]=useState(false),[miningHint,setMiningHint]=useState<Region|null>(null);
 const [displayed,setDisplayed]=useState<Scene>({region,regions}),[fadePhase,setFadePhase]=useState(''),[destinationLabel,setDestinationLabel]=useState('');
 const cameraRef=useRef(camera),gesture=useRef<Gesture|null>(null),suppressUntil=useRef(0),requested=useRef(''),queued=useRef(''),dimension=useRef(''),initial=useRef(false),previousRegion=useRef(''),priorMine=useRef<Intent|null>(null),wheelOrigin=useRef<Point|null>(null),wheelLast=useRef({at:0,velocity:{x:0,y:0}});
 const reducedMotion=useRef(false),activeMotion=useRef(false),motionTarget=useRef(''),sceneAtCover=useRef<Scene|null>(null),fadePhaseRef=useRef('');
 const displayedRegion=displayed.region;
 const sameWorld=useMemo(()=>displayed.regions.filter(r=>!displayedRegion||(r.dimension||'overworld')===(displayedRegion.dimension||'overworld')),[displayed]);
 const commitScene=useCallback((scene:Scene)=>setDisplayed(scene),[]);
 const paintView=useCallback((value:Point)=>{
  cameraRef.current={x:value.x,y:value.y};
  if(cameraElement.current)cameraElement.current.style.transform=`translate(calc(50% - ${value.x*stepRef.current}px), calc(50% - ${value.y*stepRef.current}px))`;
  if(viewport.current){viewport.current.dataset.cameraX=value.x.toFixed(3);viewport.current.dataset.cameraY=value.y.toFixed(3);}
 },[]);
 const changeFade=useCallback((value:string)=>{fadePhaseRef.current=value;setFadePhase(value);},[]);
 const cancelMotion=useCallback(()=>{
  if(frame.current!==null)cancelAnimationFrame(frame.current);
  if(fadeTimer.current)clearTimeout(fadeTimer.current);
  frame.current=null;fadeTimer.current=null;activeMotion.current=false;
  if(sceneAtCover.current){commitScene(sceneAtCover.current);sceneAtCover.current=null;}
  changeFade('');setSnapping(false);
 },[changeFade,commitScene]);
 const moveTo=useCallback((target:Region,{scene,dimensionChanged=false,animate=true}:{scene?:Scene,dimensionChanged?:boolean,animate?:boolean}={})=>{
  cancelMotion();
  const from={...cameraRef.current},to=point(target),plan=cameraTransition(from,to,{dimensionChanged,reducedMotion:reducedMotion.current||!animate});
  motionTarget.current=target.id;setDestinationLabel(target.structure?.name||target.name||'矿区');
  if(plan.kind==='instant'){
   if(scene)commitScene(scene);paintView(to);setCamera(to);return;
  }
  activeMotion.current=true;setSnapping(true);
  if(plan.kind==='fade'){
   sceneAtCover.current=scene||null;changeFade('cover');
   fadeTimer.current=setTimeout(()=>{
    if(sceneAtCover.current){commitScene(sceneAtCover.current);sceneAtCover.current=null;}
    paintView(to);setCamera(to);changeFade('reveal');
    fadeTimer.current=setTimeout(()=>{fadeTimer.current=null;changeFade('');activeMotion.current=false;setSnapping(false);},plan.duration-(plan.coverDuration||0));
   },plan.coverDuration||0);
   return;
  }
  if(scene)commitScene(scene);
  const start=performance.now();
  const tick=(now:number)=>{
   const next=cameraFrame(from,to,start,plan.duration,now);paintView(next);
   if(next.done){frame.current=null;activeMotion.current=false;setCamera(to);setSnapping(false);}
   else frame.current=requestAnimationFrame(tick);
  };
  frame.current=requestAnimationFrame(tick);
 },[cancelMotion,changeFade,commitScene,paintView]);
 const setView=useCallback((value:Point)=>{paintView(value);},[paintView]);
 const boundedView=useCallback((value:Point)=>{
  const s=stateRef.current,list=s.regions.filter(r=>(r.dimension||'overworld')===(s.region?.dimension||'overworld')).map(point);
  return {x:Math.max(Math.min(0,...list.map(p=>p.x))-.4,Math.min(Math.max(0,...list.map(p=>p.x))+.4,value.x)),y:Math.max(Math.min(0,...list.map(p=>p.y))-.4,Math.min(Math.max(0,...list.map(p=>p.y))+.4,value.y))};
 },[]);
 const clearGesture=useCallback(()=>{
  const g=gesture.current;
  if(g&&viewport.current?.hasPointerCapture(g.pointerId))viewport.current.releasePointerCapture(g.pointerId);
  gesture.current=null;setDragging(false);wheelOrigin.current=null;wheelLast.current={at:0,velocity:{x:0,y:0}};
  if(timer.current)clearTimeout(timer.current);timer.current=null;
 },[]);
 useLayoutEffect(()=>{
  const preference=window.matchMedia('(prefers-reduced-motion: reduce)');
  const update=()=>{reducedMotion.current=preference.matches;if(preference.matches&&activeMotion.current){const target=cameraDestination(stateRef.current.regions,motionTarget.current,stateRef.current.region?.dimension||'overworld')||stateRef.current.region;if(target)moveTo(target,{scene:stateRef.current,animate:false});}};
  update();preference.addEventListener('change',update);return()=>preference.removeEventListener('change',update);
 },[moveTo]);
 useLayoutEffect(()=>{
  const el=viewport.current;if(!el)return;
  const resize=()=>{const w=el.clientWidth,h=el.clientHeight;const next=Math.max(140,Math.min(570,(h-32)/1.33334,w<620?(w-20)/1.33334:w*.65));stepRef.current=regionSceneStep(next);setSize(next);paintView(cameraRef.current);};
  resize();const observer=new ResizeObserver(resize);observer.observe(el);return()=>observer.disconnect();
 },[paintView]);
 useLayoutEffect(()=>{
  if(!region){cancelMotion();commitScene({region,regions});initial.current=false;return;}
  const dim=region.dimension||'overworld',scene={region,regions};
  if(!initial.current){moveTo(region,{scene,animate:false});initial.current=true;dimension.current=dim;previousRegion.current=region.id;requested.current='';queued.current='';return;}
  if(previousRegion.current!==region.id||dimension.current!==dim){
   const changedDimension=dimension.current!==dim;
   clearGesture();setMiningHint(null);priorMine.current=null;requested.current='';
   if(changedDimension||!cameraDestination(regions,queued.current,dim))queued.current='';
   if(!changedDimension&&activeMotion.current&&motionTarget.current===region.id){
    if(fadePhaseRef.current==='cover')sceneAtCover.current=scene;else commitScene(scene);
   }else if(!changedDimension&&queued.current&&queued.current!==region.id){commitScene(scene);}
   else moveTo(region,{scene,dimensionChanged:changedDimension});
   previousRegion.current=region.id;dimension.current=dim;
  }else if(sceneAtCover.current){sceneAtCover.current=scene;}
  else commitScene(scene);
 },[region,regions,moveTo,cancelMotion,commitScene,clearGesture]);
 const activate=useCallback((target:Region)=>{
  const s=stateRef.current,next=cameraDestination(s.regions,target?.id,s.region?.dimension||'overworld');
  if(!next||s.paused)return;
  if(next.id===s.region?.id){queued.current='';return;}
  if(s.disabled){queued.current=next.id;return;}
  requested.current=next.id;queued.current='';s.onActivate(next);
 },[]);
 const wasDisabled=useRef(disabled);
 useEffect(()=>{
  const finished=wasDisabled.current&&!disabled;wasDisabled.current=disabled;
  if(paused){queued.current='';requested.current='';clearGesture();if(stateRef.current.region)moveTo(stateRef.current.region,{scene:stateRef.current});return;}
  if(finished){
   const s=stateRef.current,oldRequest=requested.current,target=cameraDestination(s.regions,queued.current,s.region?.dimension||'overworld');requested.current='';queued.current='';
   if(target&&target.id!==s.region?.id)activate(target);
   else if(oldRequest&&oldRequest!==s.region?.id&&s.region)moveTo(s.region,{scene:s});
  }
 },[disabled,paused,activate,moveTo,clearGesture]);
 const focus=useCallback((target:Region)=>{
  const s=stateRef.current,next=cameraDestination(s.regions,target?.id,s.region?.dimension||'overworld');
  if(!next||s.paused)return;
  clearGesture();setMiningHint(null);moveTo(next);activate(next);
 },[clearGesture,moveTo,activate]);
 const settle=useCallback((origin:Point,velocity:Point)=>{
  const s=stateRef.current;if(s.paused)return;
  const target=snapRegion(s.regions.filter(r=>(r.dimension||'overworld')===(s.region?.dimension||'overworld')),cameraRef.current,origin,velocity);if(target)focus(target);
 },[focus]);
 const finishWheel=useCallback(()=>{
  if(timer.current)clearTimeout(timer.current);
  timer.current=setTimeout(()=>{timer.current=null;const origin=wheelOrigin.current||cameraRef.current;wheelOrigin.current=null;settle(origin,wheelLast.current.velocity);},180);
 },[settle]);
 useEffect(()=>{
  const el=viewport.current;if(!el)return;
  const wheel=(e:WheelEvent)=>{
   if(stateRef.current.paused||fadePhaseRef.current||e.target instanceof HTMLElement&&e.target.closest('.world-minimap,.world-camera-tools'))return;
   e.preventDefault();cancelMotion();
   if(!wheelOrigin.current)wheelOrigin.current={...cameraRef.current};
   const factor=e.deltaMode===1?18:e.deltaMode===2?el.clientHeight:1,dx=(e.shiftKey?e.deltaY:e.deltaX)*factor/stepRef.current,dy=(e.shiftKey?0:e.deltaY)*factor/stepRef.current,at=performance.now(),dt=Math.max(.016,Math.min(.1,(at-wheelLast.current.at)/1000));
   wheelLast.current={at,velocity:{x:dx/dt,y:dy/dt}};setMiningHint(null);setView(boundedView({x:cameraRef.current.x+dx,y:cameraRef.current.y+dy}));finishWheel();
  };
  el.addEventListener('wheel',wheel,{passive:false});return()=>el.removeEventListener('wheel',wheel);
 },[finishWheel,setView,boundedView,cancelMotion]);
 useEffect(()=>{if(!miningIntent)return;setMiningHint(miningNeighbour(regions,region,miningIntent,priorMine.current));priorMine.current=miningIntent;},[miningIntent?.at]);
 useEffect(()=>()=>{if(timer.current)clearTimeout(timer.current);if(fadeTimer.current)clearTimeout(fadeTimer.current);if(frame.current!==null)cancelAnimationFrame(frame.current);},[]);
 const step=regionSceneStep(size);
 const controlsDisabled=disabled||paused||(displayedRegion?.dimension||'overworld')!==(region?.dimension||'overworld');

 return <div className={`world-viewport ${dragging?'is-dragging':''} ${snapping?'is-snapping':''}`} ref={viewport} aria-label="连续矿区地图" data-active-region={region?.id} data-camera-x={cameraRef.current.x.toFixed(3)} data-camera-y={cameraRef.current.y.toFixed(3)} data-snapping={snapping?'true':'false'} data-transition={fadePhase||'none'} data-navigation-paused={paused?'true':'false'} data-navigation-blocked={disabled?'true':'false'} data-travel-request={requested.current||undefined} aria-busy={snapping}
  onPointerDown={e=>{if(paused||fadePhaseRef.current||!e.isPrimary||e.button!==0||e.target instanceof HTMLElement&&e.target.closest('.world-minimap,.world-camera-tools,.warden-lock-content'))return;if(timer.current)clearTimeout(timer.current);wheelOrigin.current=null;const interrupted=activeMotion.current;cancelMotion();const at=performance.now();if(interrupted)suppressUntil.current=at+250;gesture.current={pointerId:e.pointerId,x:e.clientX,y:e.clientY,camera:{...cameraRef.current},moved:false,lastAt:at,last:{...cameraRef.current},velocity:{x:0,y:0}};}}
  onPointerMove={e=>{const g=gesture.current;if(!g||g.pointerId!==e.pointerId)return;const dx=e.clientX-g.x,dy=e.clientY-g.y;if(Math.hypot(dx,dy)>7){g.moved=true;suppressUntil.current=performance.now()+400;setDragging(true);setMiningHint(null);if(!e.currentTarget.hasPointerCapture(e.pointerId))e.currentTarget.setPointerCapture(e.pointerId);const next=boundedView({x:g.camera.x-dx/step,y:g.camera.y-dy/step}),at=performance.now(),dt=Math.max(.016,(at-g.lastAt)/1000);g.velocity={x:(next.x-g.last.x)/dt,y:(next.y-g.last.y)/dt};g.last=next;g.lastAt=at;setView(next);}}}
  onPointerUp={e=>{const g=gesture.current;if(g?.moved){e.preventDefault();suppressUntil.current=performance.now()+250;settle(g.camera,performance.now()-g.lastAt>140?{x:0,y:0}:g.velocity);}gesture.current=null;setDragging(false);if(e.currentTarget.hasPointerCapture(e.pointerId))e.currentTarget.releasePointerCapture(e.pointerId);}}
  onPointerCancel={()=>{const g=gesture.current;gesture.current=null;setDragging(false);if(g?.moved)settle(g.camera,{x:0,y:0});}}
  onClickCapture={e=>{const control=e.target instanceof Element&&!!e.target.closest('.world-minimap,.world-camera-tools');if(control)return;if(cameraClickBlocked({moving:activeMotion.current,now:performance.now(),suppressUntil:suppressUntil.current})){e.stopPropagation();e.preventDefault();return;}const el=e.target instanceof Element?e.target.closest('[data-region-id]'):null;if(el&&el.getAttribute('data-primary')==='false'){const target=sameWorld.find(r=>r.id===el.getAttribute('data-region-id'));if(target){e.stopPropagation();e.preventDefault();focus(target);}}}}>
  <div className="world-depth-haze" aria-hidden="true"/>
  <div className="world-camera" ref={cameraElement} style={{'--region-size':`${size}px`,'--region-step':`${step}px`,transform:`translate(calc(50% - ${cameraRef.current.x*step}px), calc(50% - ${cameraRef.current.y*step}px))`} as CSSProperties}>
   {sameWorld.map(r=>{const p=point(r),primary=r.id===displayedRegion?.id,discovery=discoveryByRegion.get(r.id),forming=!!discovery&&['emerge','flight'].includes(discovery.phase)&&!primary;return <section key={r.id} data-region-id={r.id} data-primary={primary?'true':'false'} data-discovery-id={discovery?.event.id} data-discovery-phase={discovery?.phase} aria-hidden={forming||undefined} className={`world-region terrain-${r.material||'stone'} biome-${r.biome?.id||'unknown'} structure-${r.structure?.id||'none'} ${primary?'is-primary':'is-secondary'} ${r.locked?'is-sealed':''} ${forming?'pearl-region-pending':discovery?.phase==='reveal'?'pearl-region-revealing':''}`} style={{left:p.x*step,top:p.y*step,width:size} as CSSProperties} aria-label={`${r.name||'矿区'} · ${primary?'主区域':'副区域'}`}>
    <div className="region-strata" aria-hidden="true">{Array.from({length:20},(_,i)=><i key={i} style={{'--rock-i':i,'--rock-turn':`${(i%3-1)*5}deg`} as CSSProperties}><MinecraftTexture kind={r.material||'stone'} asBlock size="100%"/></i>)}</div>
    <RegionScenery region={r}/><div className="region-ambient" aria-hidden="true"><i/><i/><i/><i/><i/></div>
    <div className="region-nameplate"><span>{r.structure?.name||r.name||'未知矿区'}</span><small>{primary?'正在开采':`${p.x} · ${p.y}`} {r.locked?' · 幽匿封锁':''}</small></div>
    {renderRegion(r,primary)}
    {!primary&&<button className="region-enter-tag" onClick={()=>focus(r)} disabled={disabled||forming} aria-label={`进入${r.name||'矿区'} ${p.x},${p.y}`}>在此驻足</button>}
   </section>;})}
   {!sameWorld.length&&<div className="world-loading">正在探明矿脉…</div>}
   <PearlWorldFlights deliveries={discoveries} size={size} step={step} dimension={displayedRegion?.dimension||'overworld'}/>
  </div>
  <div className={`world-transition-veil ${fadePhase}`} aria-hidden="true"/>{snapping&&<div className="world-transit-label" role="status">前往 {destinationLabel}</div>}
  <PearlDiscoveryNotices deliveries={discoveries} sound={sound}/>
  <aside className={`world-minimap ${expanded?'expanded':''}`} aria-label="矿区分布小地图" onPointerDown={e=>{clearGesture();e.stopPropagation();}} onPointerUp={e=>e.stopPropagation()} onPointerCancel={e=>e.stopPropagation()} onClick={e=>e.stopPropagation()}>
   <button type="button" className="world-minimap-heading" onClick={()=>setExpanded(x=>!x)} aria-expanded={expanded}><Icon name="map" size={14}/><span>矿脉图</span><b>{sameWorld.length}</b></button>
   <div className="world-minimap-canvas">{regionBounds(sameWorld).map(({r,p,columns,rows,minX,minY,maxX,maxY})=>{const x=p.x-minX+(columns-(maxX-minX+1))/2,y=p.y-minY+(rows-(maxY-minY+1))/2,discovery=discoveryByRegion.get(r.id),forming=!!discovery&&['emerge','flight'].includes(discovery.phase);return <button type="button" key={r.id} data-discovery-id={discovery?.event.id} data-discovery-phase={discovery?.phase} className={`world-mini-region ${r.id===region?.id?'current':''} ${r.structure?'has-structure':''} ${discovery?forming?'pearl-mini-pending':'pearl-mini-arrived':''}`} title={`前往${r.structure?.name||r.name} · ${p.x}, ${p.y}${r.locked?' · 封锁':''}`} aria-label={`前往${r.name} ${p.x},${p.y}`} aria-current={r.id===region?.id?'location':undefined} style={{left:`${x/columns*100}%`,top:`${y/rows*100}%`,width:`${100/columns}%`,height:`${100/rows}%`}} onClick={()=>{suppressUntil.current=0;focus(r);}} disabled={controlsDisabled}><MinecraftTexture kind={r.material||'stone'} asBlock size="100%"/>{r.id===region?.id&&<i/>}{r.structure&&<em/>}</button>;})}</div>
   {expanded&&<p>点击矿区直接前往。拖动或滚动后自动居中；金色标记为特殊结构。</p>}
  </aside>
  <div className="world-camera-tools" onPointerDown={e=>{clearGesture();e.stopPropagation();}} onPointerUp={e=>e.stopPropagation()} onPointerCancel={e=>e.stopPropagation()} onClick={e=>e.stopPropagation()}><span>拖动探索 · 松手驻足</span><button type="button" onClick={()=>region&&focus(region)} disabled={controlsDisabled} title="镜头回到所在矿区" aria-label="镜头归位"><Icon name="target" size={17}/></button>{miningHint&&<button type="button" className="mining-direction-hint" onClick={()=>focus(miningHint)} disabled={controlsDisabled} title="沿刚才的开采方向探索相邻区域"><Icon name="compass" size={15}/><span>{miningHint.structure?.name||'相邻矿脉'}</span></button>}</div>
 </div>;
}
function regionBounds(regions:Region[]){const points=regions.map(point),minX=Math.min(0,...points.map(p=>p.x)),maxX=Math.max(0,...points.map(p=>p.x)),minY=Math.min(0,...points.map(p=>p.y)),maxY=Math.max(0,...points.map(p=>p.y));return regions.map((r,i)=>({r,p:points[i],minX,maxX,minY,maxY,columns:Math.max(3,maxX-minX+1),rows:Math.max(3,maxY-minY+1)}));}
