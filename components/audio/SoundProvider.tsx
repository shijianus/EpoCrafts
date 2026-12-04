'use client';

import {createContext,useContext,useEffect,useMemo,useSyncExternalStore,type ReactNode} from 'react';
import {usePathname} from 'next/navigation';
import {enableExpeditionAudio,followExpeditionScene,getAudioServerSnapshot,getAudioSnapshot,initializeExpeditionAudio,nextSoundtrack,pauseExpeditionAudio,retryExpeditionAudio,seekSoundtrack,selectSoundtrack,setAudioMuted,setAudioVolumes,setExpeditionScene,setSoundtrackRepeat,subscribeAudio,toggleAudioMute,unlockExpeditionAudio,type AudioVolumes} from '@/lib/audio-manager';
import type {ExpeditionScene} from '@/lib/audio-catalogue';
import '@/app/soundtrack.css';

const actions={
  play:enableExpeditionAudio,pause:pauseExpeditionAudio,unlock:unlockExpeditionAudio,selectTrack:selectSoundtrack,
  seek:seekSoundtrack,setVolumes:setAudioVolumes,setVolume:(key:keyof AudioVolumes,value:number)=>setAudioVolumes({[key]:value}),
  toggleMute:toggleAudioMute,setMuted:setAudioMuted,followScene:followExpeditionScene,retry:retryExpeditionAudio,
  next:()=>nextSoundtrack(1),previous:()=>nextSoundtrack(-1),setRepeat:setSoundtrackRepeat,
};
type AudioContextValue=ReturnType<typeof getAudioSnapshot>&typeof actions&{state:ReturnType<typeof getAudioSnapshot>};
const SoundContext=createContext<AudioContextValue|null>(null);
export function SoundProvider({children}:{children:ReactNode}){
  const snapshot=useSyncExternalStore(subscribeAudio,getAudioSnapshot,getAudioServerSnapshot);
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
