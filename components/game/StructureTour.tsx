'use client';
import {useSearchParams} from 'next/navigation';
import {MechanicsPractice} from './MechanicsPractice';
import {STRUCTURE_GUIDE} from './StructureScene';

/** Structure visits execute the same actions, projections and clock as lessons. */
export function StructureTour({sound=false}:{sound?:boolean}){
 const params=useSearchParams(),requested=params.get('structure')||'trial_chamber';
 const structure=STRUCTURE_GUIDE[requested]?requested:'trial_chamber';
 return <section className="structure-tour" aria-label="特殊结构实景试玩"><MechanicsPractice key={structure} kind="structures" sound={sound} initialStructure={structure}/></section>;
}
