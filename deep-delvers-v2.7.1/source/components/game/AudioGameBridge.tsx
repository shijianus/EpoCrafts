'use client';
import {useEffect} from 'react';
import {useAudio} from '../audio/SoundProvider';
import {setMinecraftVolumes, stopMinecraftSounds, unlockMinecraftAudio} from './MinecraftAudio';

/** One shared preference source drives both full compositions and game samples. */
export default function AudioGameBridge() {
  const {volumes, muted, unlocked} = useAudio();
  useEffect(() => {
    setMinecraftVolumes({master:muted || !unlocked ? 0 : volumes.master, ambient:volumes.ambient, effects:volumes.effects});
    if(muted || !unlocked) stopMinecraftSounds();
  }, [volumes.master, volumes.ambient, volumes.effects, muted, unlocked]);
  useEffect(() => {
    const unlock=()=>unlockMinecraftAudio();
    const preferences=(event:Event)=>{const data=(event as CustomEvent).detail;if(data?.volumes)setMinecraftVolumes({master:data.muted||!data.unlocked?0:data.volumes.master,ambient:data.volumes.ambient,effects:data.volumes.effects});};
    const visibility=()=>{if(document.visibilityState==='hidden')stopMinecraftSounds();};
    window.addEventListener('deep-delvers:audio-unlock',unlock);
    window.addEventListener('deep-delvers:audio-preferences',preferences);
    document.addEventListener('visibilitychange',visibility);
    return()=>{window.removeEventListener('deep-delvers:audio-unlock',unlock);window.removeEventListener('deep-delvers:audio-preferences',preferences);document.removeEventListener('visibilitychange',visibility);stopMinecraftSounds();};
  }, []);
  return null;
}
