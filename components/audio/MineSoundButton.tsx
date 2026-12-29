'use client';

import {AUDIO_SCENES,TRACK_BY_ID} from '@/lib/audio-catalogue';
import {useAudio} from './SoundProvider';
import {AudioIcon} from './AudioIcon';

export function MineSoundButton(){
 const audio=useAudio();
 const audible=audio.unlocked&&!audio.muted;
 const track=TRACK_BY_ID[audio.activeTrackId||audio.trackId];
 return <div className="mine-sound-control">
  <button className="icon-button" type="button" aria-label={audible?'静音':'开启声音'} aria-pressed={!audible}
   aria-describedby="mine-sound-details" onClick={()=>{if(audible)audio.toggleMute();else{audio.setMuted(false);audio.play();}}}>
   <AudioIcon name={audible?'volume':'mute'}/>
  </button>
  <div className="mine-sound-tooltip" id="mine-sound-details" role="tooltip">
   <strong>{track.title}</strong><small>{AUDIO_SCENES[audio.scene].label} · {audio.error?'载入失败':!audible?'静音':audio.playing?'播放中':'已暂停'}</small>
  </div>
 </div>;
}
