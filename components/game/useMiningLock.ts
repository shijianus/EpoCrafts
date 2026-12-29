'use client';
import {useCallback,useEffect,useLayoutEffect,useRef,useState,type HTMLAttributes} from 'react';
import {preloadMiningTextures} from './MiningTileVisual';

type Strike={regionId:string;x:number;y:number;at:number;pick:string};

// The latest strike steers the camera and pick. A tile's reveal never owns input.
export function useMiningLock(readyAt=0,offset=0,events:readonly {status?:string;targetsSelf?:boolean}[]=[],regionId?:string,pending=false){
 const [settled,setSettled]=useState(0),[miningIntent,setMiningIntent]=useState<Strike|null>(null);
 useEffect(preloadMiningTextures,[]);
 const claiming=useRef(false);
 const press=useRef<{id:number;tile:Element}|null>(null);
 const cooling=!!readyAt&&settled!==readyAt;
 const fuseActive=events.some(event=>event.status==='fusing'&&event.targetsSelf);
 const miningLocked=pending||fuseActive||cooling;
 // Cover the gap until React commits the live request or the practice receipt.
 const startStrike=useCallback((strike:Strike)=>{
  if(claiming.current||miningLocked)return;
  press.current=null;
  claiming.current=true;
  setMiningIntent(strike);
 },[miningLocked]);
 useLayoutEffect(()=>{claiming.current=false;},[miningIntent]);
 const finishStrike=useCallback(()=>setMiningIntent(null),[]);
 useEffect(()=>()=>{press.current=null;finishStrike();},[regionId,finishStrike]);
 useEffect(()=>{
  if(!cooling)return;
  const timer=setTimeout(()=>setSettled(readyAt),Math.max(0,readyAt-Date.now()-offset));
  return()=>clearTimeout(timer);
 },[readyAt,offset,cooling]);
 const blocksStrike=(latestReadyAt=0)=>claiming.current||miningLocked||latestReadyAt>readyAt;
 // Only a fresh press on this exact cell can be released as a mine. A second
 // pointer cannot turn a press made during the previous request into a click.
 const unopened=(target:EventTarget)=>(target as Element).closest('[data-dug="false"]');
 const strikeInput:HTMLAttributes<HTMLDivElement>={
  onPointerDownCapture:event=>{
   if(!event.isPrimary||event.button!==0)return;
   const tile=unopened(event.target);
   press.current=tile&&!blocksStrike()?{id:event.pointerId,tile}:null;
  },
  onPointerCancelCapture:event=>{if(press.current?.id===event.pointerId)press.current=null;},
  onClickCapture:event=>{
   const tile=unopened(event.target);
   if(!tile)return;
   if(blocksStrike()){event.stopPropagation();return;}
   if(!event.detail)return; // Keyboard and assistive activation do not send pointerdown.
   const down=press.current,id=(event.nativeEvent as PointerEvent).pointerId;
   if(!down||down.tile!==tile||id!==undefined&&id!==down.id){event.stopPropagation();return;}
   press.current=null;
  },
  onKeyDownCapture:event=>{if((event.key==='Enter'||event.key===' ')&&(event.repeat||blocksStrike())&&unopened(event.target))event.preventDefault();},
 };
 return {miningIntent,startStrike,finishStrike,miningLocked,fuseActive,blocksStrike,strikeInput};
}
