'use client';
import {useCallback,useEffect,useRef,useState} from 'react';
import Link from 'next/link';
import {useSearchParams} from 'next/navigation';
import {useAudio} from '../audio/SoundProvider';
import {setExpeditionScene} from '../../lib/audio-manager';
import {APP_VERSION,GAMEPLAY_VERSION} from '../../lib/release';
import {Modal} from './Overlays';
import {Sprite} from './Icons';
import {MechanicsPractice} from './MechanicsPractice';
import {TextureAtlas} from './PracticeAtlas';
import {PRACTICE_LESSONS,PRACTICE_SECTIONS,practiceKind,practiceLesson} from './practice-scenarios.mjs';
import {STRUCTURE_GUIDE} from './StructureScene';
import '../../app/practice-v275.css';
import '../../app/practice-game.css';

export function PracticeMine(props:{onClose:()=>void;standalone?:boolean}){
 const params=useSearchParams();
 const requested=props.standalone?params.get('lesson'):null;
 const structure=params.get('structure')||'mineshaft';
 return <PracticeContent key={requested||'catalog'} {...props} requested={requested} structure={structure}/>;
}

function PracticeContent({onClose,standalone=false,requested,structure}:{onClose:()=>void;standalone?:boolean;requested:string|null;structure:string}){
 const audio=useAudio(),sound=audio.unlocked&&!audio.muted;
 const [lesson,setLesson]=useState(()=>requested?practiceKind(requested):null);
 const [visited,setVisited]=useState<string[]>(()=>lesson?[lesson]:[]);
 const [revisions,setRevisions]=useState<Record<string,number>>({});
 const [completed,setCompleted]=useState<Record<string,boolean>>({});
 const catalogTitle=useRef<HTMLHeadingElement>(null);
 const sceneTitle=useRef<HTMLHeadingElement>(null);
 const catalogRef=useRef<HTMLDivElement>(null);
 const catalogScroll=useRef(0);
 const focusOnChange=useRef(false);
 const initialStructure=STRUCTURE_GUIDE[structure]?structure:'mineshaft';
 useEffect(()=>{
  if(!lesson||lesson==='atlas')setExpeditionScene('archive');
  if(!focusOnChange.current)return;
  (lesson?sceneTitle:catalogTitle).current?.focus({preventScroll:true});
  if(!lesson&&catalogRef.current)catalogRef.current.scrollTop=catalogScroll.current;
 },[lesson]);

 function select(id:string){
  focusOnChange.current=true;
  catalogScroll.current=catalogRef.current?.scrollTop??0;
  setVisited(previous=>previous.includes(id)?previous:[...previous,id]);
  setLesson(id);
 }
 function back(){focusOnChange.current=true;setLesson(null);}
 function restart(){
  if(!lesson)return;
  setCompleted(previous=>({...previous,[lesson]:false}));
  setRevisions(previous=>({...previous,[lesson]:(previous[lesson]||0)+1}));
 }
 const onProgress=useCallback((id:string,done:boolean)=>{
  setCompleted(previous=>!!previous[id]===done?previous:{...previous,[id]:done});
 },[]);
 const content=<>
  <header className="practice-header">
   <Link href="/" className="practice-camp-brand"><span>深矿小队</span><small>练习营地 · v{APP_VERSION}</small></Link>
   {lesson&&<h2 ref={sceneTitle} tabIndex={-1}>{practiceLesson(lesson)?.title}</h2>}
   <div className="practice-header-actions">
    {lesson&&<button onClick={back}>‹ 返回选题</button>}
    <button onClick={()=>{if(!sound){audio.setMuted(false);audio.play();}else audio.toggleMute();}}>{sound?'静音':'开启声音'}</button>
    {standalone&&<Link href="/play">正式矿局 ↗</Link>}
   </div>
  </header>
  {!lesson&&<div className="practice-catalog" ref={catalogRef}><div className="practice-catalog-content">
   <section className="practice-catalog-intro">
    <h1 ref={catalogTitle} tabIndex={-1}>操作练习</h1>
    <p>选择一道题，在矿洞里按引导完成实操。本次打开的练习可返回继续。</p>
    <nav aria-label="练习分区">{PRACTICE_SECTIONS.map(section=><a key={section.id} href={'#practice-'+section.id}>{section.name}</a>)}</nav>
   </section>
   {PRACTICE_SECTIONS.map(section=><section className="practice-catalog-section" key={section.id} id={'practice-'+section.id} aria-labelledby={'practice-title-'+section.id}>
    <header><Sprite item={section.icon} size={35}/><div><h2 id={'practice-title-'+section.id}>{section.name}</h2><p>{section.description}</p></div></header>
    <div className="practice-lesson-grid">{section.lessons.map(id=>{
     const entry=PRACTICE_LESSONS.find(item=>item.id===id)!;
     const status=completed[id]?'已完成':visited.includes(id)?(id==='atlas'?'已查看':'继续'):'';
     return <button key={id} onClick={()=>select(id)} aria-label={entry.title} className="practice-lesson-card">
      <span className="practice-lesson-card-title"><b>{entry.title}</b>{status&&<small>{status}</small>}<span aria-hidden="true">›</span></span>
      <span>{entry.intro||'查看矿洞、遗迹与护具使用的原版像素素材。'}</span>
     </button>;
    })}</div>
   </section>)}
  </div></div>}
  <div className="practice-session-area" hidden={!lesson}>{visited.map(id=>
   <div key={id+'-'+(revisions[id]||0)+'-'+initialStructure} hidden={lesson!==id} className="practice-session-pane">
    {id==='atlas'?<TextureAtlas/>:<MechanicsPractice kind={id} visible={lesson===id} sound={sound&&lesson===id} initialStructure={initialStructure} onProgress={onProgress}/>}
   </div>
  )}</div>
  {lesson&&lesson!=='atlas'&&<div className="practice-bottom-actions"><span className="practice-kicker">规则 {GAMEPLAY_VERSION} · 练习物资独立 · 1–9 选物品 / E 背包 / G 引导</span><button onClick={restart}>重做此练习</button>{completed[lesson]&&<button onClick={back}>完成并返回</button>}</div>}
 </>;
 return standalone?<main id="main-content" className="practice-page practice-game-shell">{content}</main>:<Modal title="操作练习" onClose={onClose} className="practice-modal practice-game-shell">{content}</Modal>;
}
export default PracticeMine;
