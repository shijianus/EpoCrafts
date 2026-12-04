'use client';
import {useCallback,useEffect,useMemo,useRef,useState,type CSSProperties,type ReactNode} from 'react';
import {MinecraftTexture} from './MinecraftVisuals';
import {Icon} from './Icons';
import {StructureBackdrop} from './StructureScene';
import {regionPoint as point,snapRegion,miningNeighbour} from './world-camera.mjs';
type Region=Record<string,any>;
type Point={x:number,y:number};
type Intent={regionId:string,x:number,y:number,at:number};
type Gesture={x:number,y:number,camera:Point,moved:boolean,lastAt:number,last:Point,velocity:Point};

/** Continuous public world; only the server-selected region accepts mining. */
export function WorldViewport({region,regions,disabled=false,paused=false,miningIntent,onActivate,renderRegion}:{region?:Region,regions:Region[],disabled?:boolean,paused?:boolean,miningIntent?:Intent|null,onActivate:(region:Region)=>void,renderRegion:(region:Region,primary:boolean)=>ReactNode}){
 const viewport=useRef<HTMLDivElement>(null),timer=useRef<ReturnType<typeof setTimeout>|null>(null),stepRef=useRef(540),stateRef=useRef({regions,region,disabled,paused,onActivate});
 stateRef.current={regions,region,disabled,paused,onActivate};
 const [size,setSize]=useState(480),[camera,setCamera]=useState<Point>({x:0,y:0}),[dragging,setDragging]=useState(false),[snapping,setSnapping]=useState(false),[expanded,setExpanded]=useState(false),[miningHint,setMiningHint]=useState<Region|null>(null);
 const cameraRef=useRef(camera),gesture=useRef<Gesture|null>(null),suppressUntil=useRef(0),requested=useRef(''),queued=useRef<Region|null>(null),dimension=useRef(''),initial=useRef(false),previousRegion=useRef(''),priorMine=useRef<Intent|null>(null),wheelOrigin=useRef<Point|null>(null),wheelLast=useRef({at:0,velocity:{x:0,y:0}});
 const sameWorld=useMemo(()=>regions.filter(r=>!region||r.dimension===region.dimension),[regions,region?.dimension]);
 const setView=useCallback((value:Point,animate=false)=>{cameraRef.current=value;setSnapping(animate);setCamera(value);},[]);
 const boundedView=useCallback((value:Point)=>{const s=stateRef.current,list=s.regions.filter(r=>r.dimension===s.region?.dimension).map(point);return {x:Math.max(Math.min(0,...list.map(p=>p.x))-.4,Math.min(Math.max(0,...list.map(p=>p.x))+.4,value.x)),y:Math.max(Math.min(0,...list.map(p=>p.y))-.4,Math.min(Math.max(0,...list.map(p=>p.y))+.4,value.y))};},[]);
 useEffect(()=>{const el=viewport.current;if(!el)return;const resize=()=>{const w=el.clientWidth,h=el.clientHeight;const next=Math.max(140,Math.min(570,h-118,w<620?w-64:w*.65));setSize(next);stepRef.current=next+66;};resize();const observer=new ResizeObserver(resize);observer.observe(el);return()=>observer.disconnect();},[]);
 useEffect(()=>{if(!region)return;const dim=region.dimension||'overworld';if(!initial.current||dimension.current!==dim){setView(point(region));initial.current=true;dimension.current=dim;requested.current='';queued.current=null;setMiningHint(null);}else if(previousRegion.current!==region.id){setView(point(region),true);requested.current='';queued.current=null;setMiningHint(null);}previousRegion.current=region.id;},[region?.id,region?.dimension,setView]);
 const activate=useCallback((target:Region)=>{const s=stateRef.current;if(!target||s.paused)return;if(target.id===s.region?.id){queued.current=null;return;}if(s.disabled){queued.current=target;return;}if(requested.current===target.id)return;requested.current=target.id;queued.current=null;s.onActivate(target);},[]);
 useEffect(()=>{if(!disabled&&!paused){requested.current='';const target=queued.current;if(target)activate(target);}},[disabled,paused,activate]);
 const focus=useCallback((target:Region)=>{if(!target||stateRef.current.paused)return;if(timer.current)clearTimeout(timer.current);wheelOrigin.current=null;setMiningHint(null);setView(point(target),true);activate(target);},[setView,activate]);
 const settle=useCallback((origin:Point,velocity:Point)=>{const s=stateRef.current;if(s.paused)return;const target=snapRegion(s.regions.filter(r=>r.dimension===s.region?.dimension),cameraRef.current,origin,velocity);if(target)focus(target);},[focus]);
 const finishWheel=useCallback(()=>{if(timer.current)clearTimeout(timer.current);timer.current=setTimeout(()=>{const origin=wheelOrigin.current||cameraRef.current;wheelOrigin.current=null;settle(origin,wheelLast.current.velocity);},180);},[settle]);
 useEffect(()=>{const el=viewport.current;if(!el)return;const wheel=(e:WheelEvent)=>{if(stateRef.current.paused||e.target instanceof HTMLElement&&e.target.closest('.world-minimap,.world-camera-tools'))return;e.preventDefault();if(!wheelOrigin.current)wheelOrigin.current=cameraRef.current;const factor=e.deltaMode===1?18:e.deltaMode===2?el.clientHeight:1,dx=(e.shiftKey?e.deltaY:e.deltaX)*factor/stepRef.current,dy=(e.shiftKey?0:e.deltaY)*factor/stepRef.current,at=performance.now(),dt=Math.max(.016,Math.min(.1,(at-wheelLast.current.at)/1000));wheelLast.current={at,velocity:{x:dx/dt,y:dy/dt}};setMiningHint(null);setView(boundedView({x:cameraRef.current.x+dx,y:cameraRef.current.y+dy}));finishWheel();};el.addEventListener('wheel',wheel,{passive:false});return()=>{el.removeEventListener('wheel',wheel);if(timer.current)clearTimeout(timer.current);};},[finishWheel,setView,boundedView]);
 useEffect(()=>{if(!miningIntent)return;setMiningHint(miningNeighbour(sameWorld,region,miningIntent,priorMine.current));priorMine.current=miningIntent;},[miningIntent?.at]);
 const step=size+66;
 return <div className={`world-viewport ${dragging?'is-dragging':''} ${snapping?'is-snapping':''}`} ref={viewport} aria-label="连续矿区地图" data-active-region={region?.id} data-camera-x={camera.x.toFixed(3)} data-camera-y={camera.y.toFixed(3)} data-snapping={snapping?'true':'false'}
  onPointerDown={e=>{if(paused||e.button!==0||e.target instanceof HTMLElement&&e.target.closest('.world-minimap,.world-camera-tools,.warden-lock-content'))return;if(timer.current)clearTimeout(timer.current);wheelOrigin.current=null;setSnapping(false);const at=performance.now();gesture.current={x:e.clientX,y:e.clientY,camera:cameraRef.current,moved:false,lastAt:at,last:cameraRef.current,velocity:{x:0,y:0}};}}
  onPointerMove={e=>{const g=gesture.current;if(!g)return;const dx=e.clientX-g.x,dy=e.clientY-g.y;if(Math.hypot(dx,dy)>7){g.moved=true;suppressUntil.current=performance.now()+400;setDragging(true);setMiningHint(null);if(!e.currentTarget.hasPointerCapture(e.pointerId))e.currentTarget.setPointerCapture(e.pointerId);const next=boundedView({x:g.camera.x-dx/step,y:g.camera.y-dy/step}),at=performance.now(),dt=Math.max(.016,(at-g.lastAt)/1000);g.velocity={x:(next.x-g.last.x)/dt,y:(next.y-g.last.y)/dt};g.last=next;g.lastAt=at;setView(next);}}}
  onPointerUp={e=>{const g=gesture.current;if(g?.moved){e.preventDefault();suppressUntil.current=performance.now()+250;settle(g.camera,performance.now()-g.lastAt>140?{x:0,y:0}:g.velocity);}gesture.current=null;setDragging(false);if(e.currentTarget.hasPointerCapture(e.pointerId))e.currentTarget.releasePointerCapture(e.pointerId);}}
  onPointerCancel={()=>{const g=gesture.current;gesture.current=null;setDragging(false);if(g?.moved)settle(g.camera,{x:0,y:0});}}
  onClickCapture={e=>{if(performance.now()<suppressUntil.current){e.stopPropagation();e.preventDefault();return;}const el=e.target instanceof Element?e.target.closest('[data-region-id]'):null;if(el&&el.getAttribute('data-primary')==='false'){const target=sameWorld.find(r=>r.id===el.getAttribute('data-region-id'));if(target){e.stopPropagation();e.preventDefault();focus(target);}}}}>
  <div className="world-depth-haze" aria-hidden="true"/>
  <div className="world-camera" style={{'--region-size':`${size}px`,'--region-step':`${step}px`,transform:`translate(calc(50% - ${camera.x*step}px), calc(50% - ${camera.y*step}px))`} as CSSProperties}>
   {sameWorld.map(r=>{const p=point(r),primary=r.id===region?.id;return <section key={r.id} data-region-id={r.id} data-primary={primary?'true':'false'} className={`world-region terrain-${r.material||'stone'} biome-${r.biome?.id||'unknown'} structure-${r.structure?.id||'none'} ${primary?'is-primary':'is-secondary'} ${r.locked?'is-sealed':''}`} style={{left:p.x*step,top:p.y*step,width:size} as CSSProperties} aria-label={`${r.name||'矿区'} · ${primary?'主区域':'副区域'}`}>
    <div className="region-strata" aria-hidden="true">{Array.from({length:20},(_,i)=><i key={i} style={{'--rock-i':i,'--rock-turn':`${(i%3-1)*5}deg`} as CSSProperties}><MinecraftTexture kind={r.material||'stone'} asBlock size="100%"/></i>)}</div>
    <StructureBackdrop structure={r.structure?.id}/><div className="region-ambient" aria-hidden="true"><i/><i/><i/><i/><i/></div>
    <div className="region-nameplate"><span>{r.structure?.name||r.name||'未知矿区'}</span><small>{primary?'正在开采':`${p.x} · ${p.y}`} {r.locked?' · 幽匿封锁':''}</small></div>
    {renderRegion(r,primary)}
    {!primary&&<button className="region-enter-tag" onClick={()=>focus(r)} disabled={disabled} aria-label={`进入${r.name||'矿区'} ${p.x},${p.y}`}>在此驻足</button>}
   </section>;})}
   {!sameWorld.length&&<div className="world-loading">正在探明矿脉…</div>}
  </div>
  <aside className={`world-minimap ${expanded?'expanded':''}`} aria-label="矿区分布小地图" onPointerDown={e=>e.stopPropagation()}>
   <button className="world-minimap-heading" onClick={()=>setExpanded(x=>!x)} aria-expanded={expanded}><Icon name="map" size={14}/><span>矿脉图</span><b>{sameWorld.length}</b></button>
   <div className="world-minimap-canvas">{regionBounds(sameWorld).map(({r,p,columns,rows,minX,minY,maxX,maxY})=>{const x=p.x-minX+(columns-(maxX-minX+1))/2,y=p.y-minY+(rows-(maxY-minY+1))/2;return <button key={r.id} className={`world-mini-region ${r.id===region?.id?'current':''} ${r.structure?'has-structure':''}`} title={`${r.structure?.name||r.name} · ${p.x}, ${p.y}${r.locked?' · 封锁':''}`} aria-label={`定位${r.name} ${p.x},${p.y}`} style={{left:`${x/columns*100}%`,top:`${y/rows*100}%`,width:`${100/columns}%`,height:`${100/rows}%`}} onClick={()=>focus(r)} disabled={disabled}><MinecraftTexture kind={r.material||'stone'} asBlock size="100%"/>{r.id===region?.id&&<i/>}{r.structure&&<em/>}</button>;})}</div>
   {expanded&&<p>拖动或滚动后自动居中。金色标记为特殊结构。</p>}
  </aside>
  <div className="world-camera-tools" onPointerDown={e=>e.stopPropagation()}><span>拖动探索 · 松手驻足</span><button onClick={()=>region&&focus(region)} title="镜头回到所在矿区" aria-label="镜头归位"><Icon name="target" size={17}/></button>{miningHint&&<button className="mining-direction-hint" onClick={()=>focus(miningHint)} disabled={disabled} title="沿刚才的开采方向探索相邻区域"><Icon name="compass" size={15}/><span>{miningHint.structure?.name||'相邻矿脉'}</span></button>}</div>
 </div>;
}
function regionBounds(regions:Region[]){const points=regions.map(point),minX=Math.min(0,...points.map(p=>p.x)),maxX=Math.max(0,...points.map(p=>p.x)),minY=Math.min(0,...points.map(p=>p.y)),maxY=Math.max(0,...points.map(p=>p.y));return regions.map((r,i)=>({r,p:points[i],minX,maxX,minY,maxY,columns:Math.max(3,maxX-minX+1),rows:Math.max(3,maxY-minY+1)}));}
