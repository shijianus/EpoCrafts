'use client';
import {useEffect,useRef,useState} from 'react';
import Link from 'next/link';
import {usePathname} from 'next/navigation';
import {AUDIO_SCENES,TRACK_BY_ID} from '@/lib/audio-catalogue';
import {useAudio} from './SoundProvider';
import {AudioMixer} from './AudioMixer';
import {AudioIcon} from './AudioIcon';

export function AudioDock(){
  const audio=useAudio(),pathname=usePathname(),[open,setOpen]=useState(false),ref=useRef<HTMLDivElement>(null);
  const track=TRACK_BY_ID[audio.error&&audio.activeTrackId?audio.activeTrackId:audio.trackId];
  useEffect(()=>{if(!open)return;const close=(event:PointerEvent)=>{if(ref.current&&!ref.current.contains(event.target as Node))setOpen(false);};const escape=(event:KeyboardEvent)=>{if(event.key==='Escape')setOpen(false);};document.addEventListener('pointerdown',close);document.addEventListener('keydown',escape);return()=>{document.removeEventListener('pointerdown',close);document.removeEventListener('keydown',escape);};},[open]);
  const status=audio.status==='error'?'载入失败':audio.status==='loading'?'正在载入':audio.status==='background'?'已随标签页暂停':!audio.unlocked?'点击开启沉浸声景':audio.muted?'声音已静音':audio.playing?AUDIO_SCENES[audio.scene].label:'声景已暂停';
  if(pathname==='/play')return null;
  return <div ref={ref} className={`audio-dock${open?' audio-dock--open':''}${pathname==='/guide'?' audio-dock--practice':''}`} data-playing={audio.playing&&!audio.muted}>
    {open&&<section className="audio-dock-panel" aria-label="声景混音器">
      <header><div><span className="sound-kicker">SOUNDS OF THE DEEP</span><h2>听见矿洞的层次</h2></div><button className="sound-icon-button" aria-label="收起混音器" onClick={()=>setOpen(false)}><AudioIcon name="close"/></button></header>
      <AudioMixer compact/>
      <div className="audio-dock-panel-actions"><button className={audio.mode==='scene'?'is-active':''} onClick={audio.followScene} aria-pressed={audio.mode==='scene'}><AudioIcon name="auto" size={15}/>跟随场景</button><Link href="/music" onClick={()=>setOpen(false)}>完整音乐库</Link></div>
      {(audio.error||audio.ambientError)&&<p className="sound-error" role="status">{audio.error||audio.ambientError}<button onClick={audio.retry}>重试</button></p>}
      <p className="audio-dock-hint">切换分页继续聆听 · 离开标签页自动暂停</p>
    </section>}
    <div className="audio-dock-bar">
      <button className="audio-dock-play" aria-label={audio.status==='error'?'重试载入音乐':audio.playing?'暂停声景':'开启沉浸声景'} onClick={audio.status==='error'?audio.retry:audio.playing?audio.pause:audio.play}>
        <AudioIcon name={audio.status==='error'?'retry':audio.playing?'pause':'play'} size={17}/>
      </button>
      <button className="audio-dock-title" onClick={()=>setOpen(!open)} aria-label="打开声景混音器" aria-expanded={open}>
        <span>{audio.unlocked?track.title:'深处，自有回声'}</span><small>{status}</small>
      </button>
      <span className="sound-level-bars" aria-hidden="true"><i/><i/><i/><i/></span>
      <button className="sound-icon-button audio-dock-mute" aria-label={audio.muted?'取消静音':'全部静音'} aria-pressed={audio.muted} onClick={audio.toggleMute}><AudioIcon name={audio.muted?'mute':'volume'} size={17}/></button>
      <button className="sound-icon-button" aria-label="调节音量" aria-expanded={open} onClick={()=>setOpen(!open)}><AudioIcon name="mix" size={17}/></button>
    </div>
  </div>;
}
