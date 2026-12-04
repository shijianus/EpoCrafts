'use client';

import {AUDIO_SCENES,C418_BETA_SOURCE,C418_BETA_TRACKS,TRACK_BY_ID,type C418BetaTrackId} from '@/lib/audio-catalogue';
import {AudioIcon} from './AudioIcon';
import {useAudio} from './SoundProvider';
import '@/app/official-music.css';

const highlights: {id:C418BetaTrackId;place:string}[] = [
  {id:'c418-beta-aria-math',place:'紫晶洞'},
  {id:'c418-beta-dead-voxel',place:'下界荒地'},
  {id:'c418-beta-the-end',place:'末地浮岛'},
];

/** The purchased, user-provided recordings use the game's one audio manager.
 * There is no second iframe player competing with regional music or mute. */
export function OfficialMinecraftMusic(){
  const audio=useAudio();
  const playingC418=audio.playing&&TRACK_BY_ID[audio.activeTrackId??audio.trackId].collection==='c418-beta';
  const followRegion=()=>{audio.followScene();audio.play();};
  return <section className="official-music" aria-labelledby="official-music-title">
    <header className="official-music-heading">
      <div><span className="sound-kicker"><AudioIcon name="disc" size={16}/> MINECRAFT ORIGINAL SOUNDTRACK</span><h2 id="official-music-title">熟悉的旋律，这次陪你真正下矿</h2><p>C418 的 <strong>Minecraft — Volume Beta</strong>，{C418_BETA_TRACKS.length} 首完整原版录音已加入远征。树根、矿井、晶洞与末地，都有固定的一首；走进下一个地方，音乐轻轻接续。</p></div>
      <span className="official-music-badge">C418 · VOLUME BETA<span>30 首原声 · 完整收录</span></span>
    </header>
    <div className="official-music-integrated">
      <div className="official-music-record" data-playing={playingC418&&!audio.muted} aria-hidden="true"><div className="official-record-disc"><span/><i/></div><span className="official-record-label">VOLUME BETA<br/><b>C418 · 2013</b></span></div>
      <div className="official-music-choices">
        <div className="official-music-highlights" role="group" aria-label="试听 C418 区域原声">
          {highlights.map(({id,place})=>{const selected=audio.trackId===id,playing=selected&&audio.playing;return <button type="button" key={id} className={`official-music-album${selected?' is-selected':''}`} aria-label={`${playing?'暂停':'播放'} ${TRACK_BY_ID[id].title} 原声`} aria-pressed={playing} onClick={()=>playing?audio.pause():audio.selectTrack(id)}><span className="official-music-disc official-music-disc--beta"><AudioIcon name={playing?'pause':'play'} size={20}/></span><span><strong>{TRACK_BY_ID[id].title}</strong><small>{place} · 固定区域曲</small></span></button>;})}
        </div>
        <div className="official-music-actions"><button type="button" className="official-music-load" onClick={followRegion}><AudioIcon name="auto" size={17}/>播放当前场景原声</button><a href="#music-library">浏览全部 30 首<AudioIcon name="next" size={14}/></a></div>
        <p className="official-music-scene">当前场景：{AUDIO_SCENES[audio.scene].label}。陷阱、爆炸与受伤保留区域音乐；真正交战结束后，从原位置继续。</p>
      </div>
    </div>
    <footer className="official-music-footer"><span>统一控制播放、进度、音量与静音。切离标签页自动暂停。</span><a href={C418_BETA_SOURCE} target="_blank" rel="noopener noreferrer">C418 官方专辑页<AudioIcon name="link" size={13}/></a></footer>
  </section>;
}
