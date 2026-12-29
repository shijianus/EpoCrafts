'use client';
import {useCallback,useEffect,useId,useLayoutEffect,useMemo,useRef,useState,type CSSProperties,type ReactNode} from 'react';
import {createPortal} from 'react-dom';
import {RegionScenery} from './RegionScenery';
import {MinecraftTexture} from './MinecraftVisuals';
import {Icon} from './Icons';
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
export function WorldViewport({region,regions,disabled=false,paused=false,miningIntent,discoveryEvents=[],discoveryWorldKey='',discoveryWorldId='',serverNow=Date.now(),sound=false,onActivate,renderRegion,minimapHost}:{minimapHost?:HTMLElement|null,region?:Region,regions:Region[],disabled?:boolean,paused?:boolean,miningIntent?:Intent|null,discoveryEvents?:Region[],discoveryWorldKey?:string,discoveryWorldId?:string,serverNow?:number,sound?:boolean,onActivate:(region:Region)=>void,renderRegion:(region:Region,primary:boolean)=>ReactNode}){
 const mapHelpId=useId();
 const discoveries=usePearlDiscoveries({events:discoveryEvents,worldKey:discoveryWorldKey,worldId:discoveryWorldId,serverNow});
 const discoveryByRegion=new Map(discoveries.map(d=>[d.event.target.regionId,d]));
 const viewport=useRef<HTMLDivElement>(null),cameraElement=useRef<HTMLDivElement>(null);
 const timer=useRef<ReturnType<typeof setTimeout>|null>(null),fadeTimer=useRef<ReturnType<typeof setTimeout>|null>(null),frame=useRef<number|null>(null);
 const stepRef=useRef(regionSceneStep(480)),stateRef=useRef({regions,region,disabled,paused,onActivate});
 stateRef.current={regions,region,disabled,paused,onActivate};
 const [size,setSize]=useState(480),[camera,setCamera]=useState<Point>({x:0,y:0}),[dragging,setDragging]=useState(false),[snapping,setSnapping]=useState(false),[expanded,setExpanded]=useState(false),[miningHint,setMiningHint]=useState<Region|null>(null);
 const [displayed,setDisplayed]=useState<Scene>({region,regions}),[fadePhase,setFadePhase]=useState(''),[destinationLabel,setDestinationLabel]=useState('');
 const [nearbyRegionIds,setNearbyRegionIds]=useState<Set<string>>(()=>new Set());
 const cameraRef=useRef(camera),gesture=useRef<Gesture|null>(null),suppressUntil=useRef(0),requested=useRef(''),queued=useRef(''),dimension=useRef(''),initial=useRef(false),previousRegion=useRef(''),priorMine=useRef<Intent|null>(null),wheelOrigin=useRef<Point|null>(null),wheelLast=useRef({at:0,velocity:{x:0,y:0}});
 const reducedMotion=useRef(false),activeMotion=useRef(false),motionTarget=useRef(''),sceneAtCover=useRef<Scene|null>(null),fadePhaseRef=useRef('');
 // Avoid replaying stale, unmined cells while a new receipt is rendered.
 const current=displayed.region?.id===region?.id;
 const displayedRegion=current?region:displayed.region;
 const shownRegions=current?regions:displayed.regions;
 const sameWorld=useMemo(()=>shownRegions.filter(r=>!displayedRegion||(r.dimension||'overworld')===(displayedRegion.dimension||'overworld')),[shownRegions,displayedRegion]);
 const regionIds=sameWorld.map(r=>r.id).join('|');
 useLayoutEffect(()=>{
  if(!viewport.current||!cameraElement.current)return;
  // Keep each region's position and map link, and only mount its tiles near the camera.
  const observer=new IntersectionObserver(entries=>{
   setNearbyRegionIds(previous=>{
    const next=new Set(previous);
    for(const entry of entries){
     const id=(entry.target as HTMLElement).dataset.regionId!;
     if(entry.isIntersecting)next.add(id);else next.delete(id);
    }
    return next.size===previous.size&&[...next].every(id=>previous.has(id))?previous:next;
   });
  },{root:viewport.current,rootMargin:'35%'});
  for(const element of cameraElement.current.querySelectorAll(':scope > [data-region-id]'))observer.observe(element);
  return()=>observer.disconnect();
 },[regionIds]);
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
  if(paused){
   queued.current='';requested.current='';clearGesture();
   // A strike freezes the view where the pick landed, including while the receipt arrives.
   if(miningIntent)cancelMotion();
   else if(stateRef.current.region)moveTo(stateRef.current.region,{scene:stateRef.current,animate:false});
   return;
  }
  if(finished){
   const s=stateRef.current,oldRequest=requested.current,target=cameraDestination(s.regions,queued.current,s.region?.dimension||'overworld');requested.current='';queued.current='';
   if(target&&target.id!==s.region?.id)activate(target);
   else if(oldRequest&&oldRequest!==s.region?.id&&s.region)moveTo(s.region,{scene:s});
  }
 },[disabled,paused,miningIntent,activate,cancelMotion,moveTo,clearGesture]);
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
   if(stateRef.current.paused){if(el.closest('.web-confined'))e.preventDefault();return;}
   if(fadePhaseRef.current||e.target instanceof HTMLElement&&e.target.closest('.world-minimap'))return;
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
 const placeMinimap=(map:ReactNode)=>minimapHost?createPortal(map,minimapHost):map;
 const controlsDisabled=disabled||paused||(displayedRegion?.dimension||'overworld')!==(region?.dimension||'overworld');

 return <div className={`world-viewport ${dragging?'is-dragging':''} ${snapping?'is-snapping':''}`} ref={viewport} aria-label="连续矿区地图" data-active-region={region?.id} data-camera-x={cameraRef.current.x.toFixed(3)} data-camera-y={cameraRef.current.y.toFixed(3)} data-snapping={snapping?'true':'false'} data-transition={fadePhase||'none'} data-navigation-paused={paused?'true':'false'} data-navigation-blocked={disabled?'true':'false'} data-travel-request={requested.current||undefined} aria-busy={snapping}
  onPointerDown={e=>{if(paused||fadePhaseRef.current||!e.isPrimary||e.button!==0||e.target instanceof HTMLElement&&e.target.closest('.world-minimap,.warden-lock-content'))return;if(timer.current)clearTimeout(timer.current);wheelOrigin.current=null;const interrupted=activeMotion.current;cancelMotion();const at=performance.now();if(interrupted)suppressUntil.current=at+250;gesture.current={pointerId:e.pointerId,x:e.clientX,y:e.clientY,camera:{...cameraRef.current},moved:false,lastAt:at,last:{...cameraRef.current},velocity:{x:0,y:0}};}}
  onPointerMove={e=>{const g=gesture.current;if(paused||!g||g.pointerId!==e.pointerId)return;const dx=e.clientX-g.x,dy=e.clientY-g.y;if(Math.hypot(dx,dy)>7){g.moved=true;suppressUntil.current=performance.now()+400;setDragging(true);setMiningHint(null);if(!e.currentTarget.hasPointerCapture(e.pointerId))e.currentTarget.setPointerCapture(e.pointerId);const next=boundedView({x:g.camera.x-dx/step,y:g.camera.y-dy/step}),at=performance.now(),dt=Math.max(.016,(at-g.lastAt)/1000);g.velocity={x:(next.x-g.last.x)/dt,y:(next.y-g.last.y)/dt};g.last=next;g.lastAt=at;setView(next);}}}
  onPointerUp={e=>{const g=gesture.current;if(g?.moved){e.preventDefault();suppressUntil.current=performance.now()+250;settle(g.camera,performance.now()-g.lastAt>140?{x:0,y:0}:g.velocity);}gesture.current=null;setDragging(false);if(e.currentTarget.hasPointerCapture(e.pointerId))e.currentTarget.releasePointerCapture(e.pointerId);}}
  onPointerCancel={()=>{const g=gesture.current;gesture.current=null;setDragging(false);if(g?.moved)settle(g.camera,{x:0,y:0});}}
  onClickCapture={e=>{const control=e.target instanceof Element&&!!e.target.closest('.world-minimap');if(control)return;if(cameraClickBlocked({moving:activeMotion.current,now:performance.now(),suppressUntil:suppressUntil.current})){e.stopPropagation();e.preventDefault();return;}const el=e.target instanceof Element?e.target.closest('[data-region-id]'):null;if(el&&el.getAttribute('data-primary')==='false'){const target=sameWorld.find(r=>r.id===el.getAttribute('data-region-id'));if(target){e.stopPropagation();e.preventDefault();focus(target);}}}}>
  <div className="world-depth-haze" aria-hidden="true"/>
  <div className="world-camera" ref={cameraElement} style={{'--region-size':`${size}px`,'--region-step':`${step}px`,transform:`translate(calc(50% - ${cameraRef.current.x*step}px), calc(50% - ${cameraRef.current.y*step}px))`} as CSSProperties}>
   {sameWorld.map(r=>{const p=point(r),primary=r.id===displayedRegion?.id,discovery=discoveryByRegion.get(r.id),forming=!!discovery&&['emerge','flight'].includes(discovery.phase)&&!primary;return <section key={r.id} data-region-id={r.id} data-primary={primary?'true':'false'} data-discovery-id={discovery?.event.id} data-discovery-phase={discovery?.phase} aria-hidden={forming||undefined} className={`world-region terrain-${r.material||'stone'} biome-${r.biome?.id||'unknown'} structure-${r.structure?.id||'none'} ${primary?'is-primary':'is-secondary'} ${r.locked?'is-sealed':''} ${forming?'pearl-region-pending':discovery?.phase==='reveal'?'pearl-region-revealing':''}`} style={{left:p.x*step,top:p.y*step,width:size,height:size} as CSSProperties} aria-label={`${r.name||'矿区'} · ${primary?'主区域':'副区域'}`}>
    {(primary||nearbyRegionIds.has(r.id))&&<>
    <RegionScenery region={r}/>
    <div className="mining-map-surface" aria-hidden="true"><MinecraftTexture kind={r.material||'stone'} asBlock size="100%"/></div>
    <div className="region-nameplate mining-map-name"><span>{r.structure?.name||r.name||'未知矿区'}</span><small>{primary?'正在开采':`${p.x} · ${p.y}`} {r.locked?' · 幽匿封锁':''}</small></div>
    {renderRegion(r,primary)}
    {!primary&&<button className="region-enter-tag" onClick={()=>focus(r)} disabled={controlsDisabled||forming} aria-label={`进入${r.name||'矿区'} ${p.x},${p.y}`}>在此驻足</button>}
    </>}
   </section>;})}
   {!sameWorld.length&&<div className="world-loading">正在探明矿脉…</div>}
   <PearlWorldFlights deliveries={discoveries} size={size} step={step} dimension={displayedRegion?.dimension||'overworld'}/>
  </div>
  <div className={`world-transition-veil ${fadePhase}`} aria-hidden="true"/>{snapping&&<div className="world-transit-label" role="status">前往 {destinationLabel}</div>}
  <PearlDiscoveryNotices deliveries={discoveries} sound={sound}/>
  {placeMinimap(<aside className={`world-minimap ${expanded?'expanded':''}`} aria-label="矿区分布小地图" onPointerDown={e=>{clearGesture();e.stopPropagation();}} onPointerUp={e=>e.stopPropagation()} onPointerCancel={e=>e.stopPropagation()} onClick={e=>e.stopPropagation()}>
   <div className="world-minimap-toolbar">
    <button type="button" className="world-minimap-heading" onClick={()=>setExpanded(value=>!value)} aria-expanded={expanded} aria-describedby={mapHelpId}><Icon name="map" size={15}/><span>矿脉图</span><b>{sameWorld.length}</b></button>
    <button type="button" className="world-minimap-reset" onClick={()=>region&&focus(region)} disabled={controlsDisabled} title="镜头回到所在矿区" aria-label="镜头归位"><Icon name="target" size={15}/></button>
   </div>
   <div className="world-minimap-canvas">{regionBounds(sameWorld).map(({r,dx,dy,columns,rows})=>{
    const discovery=discoveryByRegion.get(r.id),forming=!!discovery&&['emerge','flight'].includes(discovery.phase);
    const unit=`min(calc(100cqw / ${columns}), calc(var(--minimap-height) / ${rows}))`;
    return <button type="button" key={r.id} data-discovery-id={discovery?.event.id} data-discovery-phase={discovery?.phase}
     className={`world-mini-region ${r.id===region?.id?'current':''} ${r.structure?'has-structure':''} ${discovery?forming?'pearl-mini-pending':'pearl-mini-arrived':''}`}
     title={`${r.structure?.name||r.name} · ${r.gx}, ${r.gy}${r.locked?' · 封锁':''}`}
     aria-label={`前往${r.name} ${r.gx},${r.gy}`} aria-current={r.id===region?.id?'location':undefined}
     style={{left:`calc(50% + ${dx} * ${unit})`,top:`calc(50% + ${dy} * ${unit})`,width:unit,height:unit}}
     onClick={()=>{suppressUntil.current=0;focus(r);}} disabled={controlsDisabled}>
     <MinecraftTexture kind={r.material||'stone'} asBlock size="100%"/>{r.id===region?.id&&<i/>}{r.structure&&<em/>}
    </button>;
   })}</div>
   {miningHint&&<button type="button" className="mining-direction-hint" onClick={()=>focus(miningHint)} disabled={controlsDisabled} title={miningHint.name}><Icon name="compass" size={13}/><span>{miningHint.structure?.name||'相邻矿脉'}</span></button>}
   <span role="tooltip" id={mapHelpId} className="world-minimap-tooltip">拖动探索，松手驻足</span>
  </aside>)}
 </div>;
}
function regionBounds(regions:Region[]){
 if(!regions.length)return [];
 const points=regions.map(point);
 const minX=Math.min(...points.map(p=>p.x)),maxX=Math.max(...points.map(p=>p.x));
 const minY=Math.min(...points.map(p=>p.y)),maxY=Math.max(...points.map(p=>p.y));
 const columns=Math.max(3,maxX-minX+1),rows=Math.max(3,maxY-minY+1);
 return regions.map((r,i)=>({r,columns,rows,dx:points[i].x-(minX+maxX)/2,dy:points[i].y-(minY+maxY)/2}));
}
