'use client';

import {createContext,useContext,useEffect,useMemo,useRef,useSyncExternalStore,type ReactNode} from 'react';
import {usePathname} from 'next/navigation';
import {enableExpeditionAudio,followExpeditionScene,getAudioServerSnapshot,getAudioSnapshot,initializeExpeditionAudio,nextSoundtrack,pauseExpeditionAudio,retryExpeditionAudio,seekSoundtrack,selectSoundtrack,setAudioMuted,setAudioVolumes,setExpeditionScene,setSoundtrackRepeat,subscribeAudio,toggleAudioMute,unlockExpeditionAudio,type AudioSnapshot,type AudioVolumes} from '@/lib/audio-manager';
import type {ExpeditionScene} from '@/lib/audio-catalogue';
import '@/app/soundtrack.css';

const actions={
  play:enableExpeditionAudio,pause:pauseExpeditionAudio,unlock:unlockExpeditionAudio,selectTrack:selectSoundtrack,
  seek:seekSoundtrack,setVolumes:setAudioVolumes,setVolume:(key:keyof AudioVolumes,value:number)=>setAudioVolumes({[key]:value}),
  toggleMute:toggleAudioMute,setMuted:setAudioMuted,followScene:followExpeditionScene,retry:retryExpeditionAudio,
  next:()=>nextSoundtrack(1),previous:()=>nextSoundtrack(-1),setRepeat:setSoundtrackRepeat,
};
type AudioContextValue=AudioSnapshot&typeof actions&{state:AudioSnapshot};
const SoundContext=createContext<AudioContextValue|null>(null);
function sameAudioControl(a:AudioSnapshot,b:AudioSnapshot){
  return a.muted===b.muted&&a.unlocked===b.unlocked&&a.playing===b.playing&&a.wanted===b.wanted&&a.status===b.status&&
    a.trackId===b.trackId&&a.activeTrackId===b.activeTrackId&&a.scene===b.scene&&a.mode===b.mode&&a.repeat===b.repeat&&
    a.error===b.error&&a.ambientError===b.ambientError&&a.volumes.master===b.volumes.master&&a.volumes.music===b.volumes.music&&
    a.volumes.ambient===b.volumes.ambient&&a.volumes.effects===b.volumes.effects;
}
export function useAudioProgress(){
  return useSyncExternalStore(subscribeAudio,getAudioSnapshot,getAudioServerSnapshot);
}
export function SoundProvider({children}:{children:ReactNode}){
  const cached=useRef<AudioSnapshot>(getAudioServerSnapshot());
  const snapshot=useSyncExternalStore(subscribeAudio,()=>{
    const next=getAudioSnapshot();
    if(!sameAudioControl(cached.current,next))cached.current=next;
    return cached.current;
  },getAudioServerSnapshot);
  const pathname=usePathname();
  useEffect(()=>{initializeExpeditionAudio();},[]);
  useEffect(()=>{
    // Only the live game and interactive guide own their audio scene.
    // The materials reference at /structures uses the quiet archive theme.
    if(pathname==='/play'||pathname==='/guide')return;
    const scene:ExpeditionScene=pathname==='/'?'camp':'archive';
    setExpeditionScene(scene);
  },[pathname]);
  const value=useMemo(()=>({...snapshot,state:snapshot,...actions}),[snapshot]);
  return <SoundContext.Provider value={value}>{children}</SoundContext.Provider>;
}
export function useAudio(){const value=useContext(SoundContext);if(!value)throw new Error('useAudio requires SoundProvider');return value;}
