'use client';
import {useEffect,useRef,type RefObject} from 'react';
import {MousePointerClick} from 'lucide-react';

type Props={root:RefObject<HTMLDivElement|null>;targets:string;allow:string;tag:string;reminder:number;onMiss:()=>void};

/** Mark the actual controls; the marker never receives or synthesizes a click. */
export function PracticeSpotlight({root,targets,allow,tag,reminder,onMiss}:Props){
 const marker=useRef<HTMLDivElement>(null);
 useEffect(()=>{
  const scope=root.current,layer=marker.current;
  if(!scope||!layer)return;
  const selector=[targets,allow,'[data-guide-control]','.world-minimap-heading','.practice-instructions'].filter(Boolean).join(', ');
  const permitted=(node:EventTarget|null)=>node instanceof Element&&!!node.closest(selector);
  const block=(event:Event)=>{
   if(permitted(event.target)||event instanceof SubmitEvent&&permitted(event.submitter))return;
   if(event.type==='click'||event.type==='contextmenu'||event.type==='submit')onMiss();
   event.preventDefault();event.stopImmediatePropagation();
  };
  const events=['pointerdown','click','dblclick','contextmenu','submit','dragstart','drop'] as const;
  for(const name of events)scope.addEventListener(name,block,true);
  let frame=0,marked:HTMLElement[]=[],first:HTMLElement|undefined;
  function update(){
   const elements=Array.from(scope!.querySelectorAll<HTMLElement>(targets)).filter(el=>!el.matches(':disabled,[hidden]')&&el.getClientRects().length);
   for(const el of marked)if(!elements.includes(el))el.removeAttribute('data-guide-target');
   for(const el of elements)if(!marked.includes(el))el.setAttribute('data-guide-target','');
   marked=elements;
   const target=elements[0];
   layer!.hidden=true;
   if(!target)return;
   const panel=target.closest<HTMLElement>('.practice-workbench');
   const viewport=panel||target.closest<HTMLElement>('.world-viewport')||scope!;
   const bounds=viewport.getBoundingClientRect();
   const tabs=panel?.querySelector('.inventory-tabs');
   const top=tabs&&!tabs.contains(target)&&!target.closest('.practice-workbench-heading')?tabs.getBoundingClientRect().bottom:bounds.top;
   let rect=target.getBoundingClientRect();
   if(first!==target){
    first=target;
    if(panel&&(rect.top<top+8||rect.bottom>bounds.bottom-8)){
     panel.scrollTop+=rect.top-top-Math.max(12,(bounds.bottom-top-rect.height)/2);
     rect=target.getBoundingClientRect();
    }
    if(!scope!.contains(document.activeElement)||!permitted(document.activeElement))target.focus({preventScroll:true});
   }
   if(rect.bottom<=top||rect.top>=bounds.bottom||rect.right<=bounds.left||rect.left>=bounds.right)return;
   const box=scope!.getBoundingClientRect();
   layer!.hidden=false;
   const x=Math.min(box.width-layer!.offsetWidth-5,Math.max(5,rect.left-box.left+(rect.width-layer!.offsetWidth)/2));
   const below=rect.top-box.top<layer!.offsetHeight+12;
   layer!.classList.toggle('below',below);
   layer!.style.left=`${x}px`;
   layer!.style.top=`${(below?rect.bottom+10:rect.top-layer!.offsetHeight-10)-box.top}px`;
  }
  const schedule=()=>{cancelAnimationFrame(frame);frame=requestAnimationFrame(update);};
  const resize=new ResizeObserver(schedule);
  resize.observe(scope);
  for(const el of scope.querySelectorAll('.practice-workbench,.world-viewport,.practice-bottom-hud,.practice-map-stack'))resize.observe(el);
  const changes=new MutationObserver(records=>{if(records.some(record=>record.target!==layer))schedule();});
  changes.observe(scope,{childList:true,subtree:true,attributes:true,attributeFilter:['disabled','hidden','aria-pressed','data-primary','data-snapping']});
  scope.addEventListener('scroll',schedule,true);
  scope.addEventListener('transitionend',schedule);
  schedule();
  return()=>{
   cancelAnimationFrame(frame);resize.disconnect();changes.disconnect();
   for(const el of marked)el.removeAttribute('data-guide-target');
   for(const name of events)scope.removeEventListener(name,block,true);
   scope.removeEventListener('scroll',schedule,true);
   scope.removeEventListener('transitionend',schedule);
  };
 },[root,targets,allow,reminder,onMiss]);
 return <div ref={marker} className="practice-spotlight" aria-hidden="true" hidden><MousePointerClick size={16}/>{tag}</div>;
}
