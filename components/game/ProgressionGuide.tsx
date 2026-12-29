'use client';
import {Icon} from './Icons';

export type ProgressionTarget='mine'|'craft'|'recycle'|'routes';
export type ProgressionState={
 stageName?:string;
 unlockedRecipeCount?:number;
 lockedRecipeCount?:number;
 next?:{title:string;description:string;actionLabel?:string;target:ProgressionTarget;progress?:number;total?:number}|null;
};

/** The server supplies one next milestone. Hidden recipes and map contents never
 * need to be downloaded to explain what the miner can do next. */
export function ProgressionGuide({progression,compact=false,disabled=false,onNavigate}:{progression?:ProgressionState;compact?:boolean;disabled?:boolean;onNavigate?:(target:ProgressionTarget)=>void}){
 const next=progression?.next;
 if(!next)return null;
 const total=Number(next.total)||0,completed=Math.max(0,Math.min(total,Number(next.progress)||0));
 const Container=compact?'details':'section',Heading=compact?'summary':'div';
 return <Container className={`progression-guide ${compact?'progression-compact':''}`} aria-label="下一步探索提示">
  <Heading className="progression-heading"><Icon name="compass" size={18}/><span>下一步</span>{progression.stageName&&<small>{progression.stageName}</small>}</Heading>
  <div className="progression-content"><div><b>{next.title}</b><p>{next.description}</p></div>{next.actionLabel&&onNavigate&&<button disabled={disabled} onClick={()=>onNavigate(next.target)}>{next.actionLabel}<Icon name="arrow" size={14}/></button>}</div>
  {total>0&&<div className="progression-progress"><progress value={completed} max={total} aria-label={next.title}/><span>{completed} / {total}</span></div>}
 </Container>;
}
