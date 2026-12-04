'use client';
import {useAudio} from './SoundProvider';
import type {AudioVolumes} from '@/lib/audio-manager';
const channels:{key:keyof AudioVolumes;label:string;detail:string}[]=[
  {key:'master',label:'总音量',detail:'所有声音'},
  {key:'music',label:'背景音乐',detail:'完整场景配乐'},
  {key:'ambient',label:'环境声',detail:'风声、炉火与洞穴'},
  {key:'effects',label:'动作音效',detail:'开采、战斗与交互'},
];
export function AudioMixer({compact=false}:{compact?:boolean}){
  const audio=useAudio();
  return <div className={`sound-mixer-v26${compact?' sound-mixer-v26--compact':''}`} aria-label="四通道音量控制">
    {channels.map(({key,label,detail})=><label className="sound-channel" key={key}>
      <span className="sound-channel-name"><b>{label}</b>{!compact&&<small>{detail}</small>}</span>
      <input type="range" min="0" max="100" step="1" aria-label={`${label}音量`} aria-valuetext={`${Math.round(audio.volumes[key]*100)}%`} value={Math.round(audio.volumes[key]*100)} onChange={event=>audio.setVolume(key,Number(event.target.value)/100)}/>
      <output>{Math.round(audio.volumes[key]*100)}<small>%</small></output>
    </label>)}
  </div>;
}
