'use client';
import {useEffect,useRef,useState,type ReactNode,type CSSProperties} from 'react';
import {MinecraftTexture} from './MinecraftVisuals';
import {Icon,label} from './Icons';
export type RegionDirection='up'|'down'|'left'|'right';
type Region={id:string,name:string,material:string,gx:number,gy:number,dimension:string,locked?:boolean};
export const DIRECTION_LABELS:Record<RegionDirection,string>={up:'上方',down:'下方',left:'左侧',right:'右侧'};
export function RegionNavigation({region,regions,neighbors,disabled=false,wheelDisabled=false,onNavigate,onBoundary,children}:{region?:Region,regions:Region[],neighbors?:Partial<Record<RegionDirection,Region|null>>,disabled?:boolean,wheelDisabled?:boolean,onNavigate:(direction:RegionDirection,target:Region)=>void,onBoundary:(direction:RegionDirection)=>void,children:ReactNode}){
 const host=useRef<HTMLDivElement|null>(null),timer=useRef<ReturnType<typeof setTimeout>|null>(null),gesture=useRef(false),lastMove=useRef(0),actions=useRef({disabled,wheelDisabled,neighbors,onNavigate,onBoundary});actions.current={disabled,wheelDisabled,neighbors,onNavigate,onBoundary};
 const [transition,setTransition]=useState<RegionDirection|null>(null),prior=useRef<Region|undefined>(region),[expanded,setExpanded]=useState(false);
 useEffect(()=>{if(prior.current&&region&&prior.current.id!==region.id&&prior.current.dimension===region.dimension){const dx=region.gx-prior.current.gx,dy=region.gy-prior.current.gy;setTransition(Math.abs(dx)>Math.abs(dy)?dx>0?'right':'left':dy>0?'down':'up');const t=setTimeout(()=>setTransition(null),340);prior.current=region;return()=>clearTimeout(t);}prior.current=region;},[region?.id]);
 useEffect(()=>{const node=host.current;if(!node)return;const wheel=(e:WheelEvent)=>{
  const a=actions.current,target=e.target as HTMLElement;
  if(a.disabled||a.wheelDisabled||e.ctrlKey||target.closest('input,select,textarea,[role="dialog"],[data-no-region-wheel]'))return;
  const horizontal=e.shiftKey||Math.abs(e.deltaX)>Math.abs(e.deltaY),amount=(e.shiftKey?(Math.abs(e.deltaX)>Math.abs(e.deltaY)?e.deltaX:e.deltaY):horizontal?e.deltaX:e.deltaY)*(e.deltaMode===1?16:e.deltaMode===2?100:1);
  if(Math.abs(amount)<2)return;e.preventDefault();
  if(timer.current)clearTimeout(timer.current);timer.current=setTimeout(()=>{gesture.current=false;},230);
  if(gesture.current||Date.now()-lastMove.current<650)return;gesture.current=true;lastMove.current=Date.now();
  const direction:RegionDirection=horizontal?(amount>0?'right':'left'):(amount>0?'down':'up'),destination=a.neighbors?.[direction];
  if(destination)a.onNavigate(direction,destination);else a.onBoundary(direction);
 };node.addEventListener('wheel',wheel,{passive:false});return()=>{node.removeEventListener('wheel',wheel);if(timer.current)clearTimeout(timer.current);};},[]);
 const map=regions.filter(r=>r.dimension===region?.dimension),xs=map.map(r=>r.gx),ys=map.map(r=>r.gy),minX=Math.min(...xs,region?.gx||0),maxX=Math.max(...xs,region?.gx||0),minY=Math.min(...ys,region?.gy||0),maxY=Math.max(...ys,region?.gy||0),columns=maxX-minX+1,rows=maxY-minY+1;
 const adjacentIds=new Set(Object.values(neighbors||{}).filter(Boolean).map(r=>r!.id));
 return <div className={`region-navigation ${transition?`region-enter-${transition}`:''}`} ref={host} aria-label="四方向区域导航">
  {(['up','right','down','left'] as RegionDirection[]).map(direction=>{const target=neighbors?.[direction];return <button key={direction} className={`region-edge region-edge-${direction} ${target?'discovered':'boundary'}`} onClick={()=>target?onNavigate(direction,target):onBoundary(direction)} disabled={disabled} aria-label={target?`${DIRECTION_LABELS[direction]}：${target.name}，免费前往`:`${DIRECTION_LABELS[direction]}尚无已发现区域`} title={target?`${target.name} · (${target.gx}, ${target.gy}) · ${label(target.material)} · 免费移动`:`${DIRECTION_LABELS[direction]}边界，挖到末影珍珠会自动开辟公开区域`}>
   {target&&<MinecraftTexture kind={target.material||'stone'} asBlock size="100%" className="edge-material"/>}<i className={`edge-arrow edge-arrow-${direction}`}><Icon name={direction==='up'?'up':direction==='down'?'down':'arrow'} size={18}/></i><span><b>{DIRECTION_LABELS[direction]}</b><small>{target?`${target.gx}, ${target.gy}`:'未发现'}</small></span>
  </button>;})}
  <div className="region-board-slide" key={region?.id}>{children}</div>
  <div className={`region-mini-map ${expanded?'expanded':''}`} data-no-region-wheel><button className="region-map-heading" onClick={()=>setExpanded(x=>!x)} title="展开或收起区域小地图"><span><Icon name="map" size={13}/>区域小地图</span><b>({region?.gx??0}, {region?.gy??0})</b><Icon name={expanded?'up':'down'} size={13}/></button><div className="region-map-canvas" style={{'--map-columns':columns,'--map-rows':rows} as CSSProperties}>{map.map(r=>{const direction=(Object.entries(neighbors||{}).find(([,n])=>n?.id===r.id)?.[0]) as RegionDirection|undefined;return <button key={r.id} className={`map-region ${r.id===region?.id?'current':''} ${r.locked?'locked':''}`} style={{left:`${(r.gx-minX)/columns*100}%`,top:`${(r.gy-minY)/rows*100}%`,width:`${100/columns}%`,height:`${100/rows}%`}} title={`${r.name} (${r.gx}, ${r.gy})${r.locked?' · 监守者封锁':''}${r.id===region?.id?' · 当前':adjacentIds.has(r.id)?' · 相邻区域，免费前往':' · 请逐区前往'}`} aria-label={`${r.name}，坐标 ${r.gx}, ${r.gy}`} disabled={disabled||!direction} onClick={()=>direction&&onNavigate(direction,r)}><MinecraftTexture kind={r.material||'stone'} asBlock size="100%"/>{r.id===region?.id&&<i/>}</button>;})}</div>{expanded&&<p>亮框是当前区，只能免费移动到相邻已发现区。滚轮上下，Shift＋滚轮左右。</p>}</div>
 </div>;
}
