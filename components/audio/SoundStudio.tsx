'use client';
import {useState} from 'react';
import {useAudio,useAudioProgress} from './SoundProvider';
import {AudioIcon} from './AudioIcon';
import {AudioMixer} from './AudioMixer';
import {OfficialMinecraftMusic} from './OfficialMinecraftMusic';
import {AUDIO_CREDITS,AUDIO_SCENES,C418_BETA_SOURCE,C418_BETA_TRACKS,CC0_URL,LEGACY_SOUNDTRACK,SOUNDTRACK,TRACK_BY_ID,formatAudioTime,type SoundtrackTrack} from '@/lib/audio-catalogue';
import '@/app/soundtrack.css';

const art:Record<string,string>={trail:'items/book_normal.png',mineshaft:'items/coal.png',trial:'items/iron_sword.png',stronghold:'items/book_normal.png',geode:'items/amethyst_shard.png',dungeon:'items/coal.png',ancient:'items/ender_eye.png',deep:'items/coal.png',lush:'items/amethyst_shard.png',dripstone:'items/quartz.png',nether:'items/netherite_scrap.png',warped:'items/ender_eye.png',crimson:'items/redstone_dust.png',soul:'items/quartz.png',basalt:'items/coal.png',end:'items/ender_eye.png',camp:'blocks/torch_on.png',cave:'items/amethyst_shard.png',battle:'items/iron_sword.png',boss:'items/ender_eye.png',journey:'items/book_normal.png'};
function TrackArt({track,large=false,playing=false}:{track:SoundtrackTrack;large?:boolean;playing?:boolean}){
  return <div className={`sound-cover sound-cover--${track.color}${large?' sound-cover--large':''}`} data-playing={playing} aria-hidden="true">
    <span className="sound-cover-arch"/><span className="sound-cover-glow"/>
    <img src={`/assets/minecraft/${track.artwork||art[track.id]||'items/book_normal.png'}`} alt="" width={large?76:34} height={large?76:34}/>
    {large&&<><span className="sound-cover-embers"><i/><i/><i/><i/></span><span className="sound-cover-caption">DEEP DELVERS<br/><b>THE SOUND OF EXPLORATION</b></span></>}
  </div>;
}

export default function SoundStudio(){
  const controls=useAudio(),progress=useAudioProgress(),audio={...controls,...progress},track=TRACK_BY_ID[audio.error&&audio.activeTrackId?audio.activeTrackId:audio.trackId],scene=AUDIO_SCENES[audio.scene];
  const [collection,setCollection]=useState<'c418-beta'|'legacy'|'all'>('c418-beta');
  const [query,setQuery]=useState('');
  const collectionTracks=collection==='c418-beta'?C418_BETA_TRACKS:collection==='legacy'?LEGACY_SOUNDTRACK:SOUNDTRACK;
  const search=query.trim().toLocaleLowerCase();
  const visibleTracks=collectionTracks.filter(item=>`${item.title} ${item.originalTitle} ${item.artist} ${item.mood}`.toLocaleLowerCase().includes(search));
  const totalMinutes=Math.floor(SOUNDTRACK.reduce((sum,item)=>sum+item.duration,0)/60);
  const audiblyPlaying=audio.playing&&!audio.muted&&audio.volumes.master>0&&audio.volumes.music>0;
  const status=audio.seeking?'正在定位播放位置…':audio.status==='loading'?'正在准备音乐…':audio.status==='background'?'离开标签页，已自动暂停':!audio.unlocked?'准备好，就点一下播放':audio.muted?'当前已静音':audio.playing?'正在播放完整版':'已暂停，随时继续';
  return <div className="sound-studio">
    <header className="sound-studio-intro">
      <div><span className="sound-kicker"><AudioIcon name="headphones" size={15}/> SOUNDS OF THE DEEP</span><h1>深处，自有回声<span>矿洞声景室</span></h1><p>让炉火、石壁与远处的脚步，成为远征的一部分。<br className="sound-desktop-break"/>戴上耳机，听一首完整的旅途配乐。</p></div>
      <div className="sound-library-stats"><div><strong>{String(SOUNDTRACK.length).padStart(2,'0')}</strong><span>完整曲目</span></div><i/><div><strong>{totalMinutes}<span>分</span></strong><span>完整区域配乐</span></div></div>
    </header>

    <OfficialMinecraftMusic/>

    <div className="sound-studio-grid">
      <section className="sound-player" aria-label="完整音乐播放器">
        <div className="sound-player-art"><TrackArt track={track} large playing={audiblyPlaying}/><span className="sound-player-stamp">FULL TRACK · {track.collection==='c418-beta'?'C418':track.original?'ORIGINAL':'CC0'}</span></div>
        <div className="sound-player-body">
          <div className="sound-player-eyebrow"><span className="sound-kicker">NOW LISTENING</span><span className="sound-mode-pill">{audio.mode==='scene'?'跟随场景':'自由聆听'}</span></div>
          <h2>{track.title}</h2><p className="sound-original-title">{track.originalTitle} <span> / </span> {track.artist}</p><p className="sound-track-description">{track.description}</p>
          <div className="sound-seek"><label className="sound-sr-only" htmlFor="soundtrack-seek">播放进度</label><input id="soundtrack-seek" type="range" min="0" max={Math.max(1,audio.duration)} step=".1" value={Math.min(audio.currentTime,audio.duration)} disabled={!audio.unlocked||audio.status==='loading'||!!audio.error} aria-valuetext={`${formatAudioTime(audio.currentTime)}，共${formatAudioTime(audio.duration)}`} onChange={event=>audio.seek(Number(event.target.value))}/><div><span>{formatAudioTime(audio.currentTime)}</span><span>{formatAudioTime(audio.duration)}</span></div></div>
          <div className="sound-transport">
            <button className={`sound-icon-button${audio.mode==='scene'||audio.repeat?' is-active':''}`} disabled={audio.mode==='scene'} onClick={()=>audio.setRepeat(!audio.repeat)} aria-label={audio.mode==='scene'?'场景模式固定单曲循环':audio.repeat?'关闭单曲循环':'开启单曲循环'} aria-pressed={audio.mode==='scene'||audio.repeat}><AudioIcon name="repeat" size={19}/></button>
            <div className="sound-transport-center"><button className="sound-icon-button" onClick={audio.previous} aria-label="上一首"><AudioIcon name="previous" size={21}/></button><button className="sound-main-play" onClick={audio.status==='error'?audio.retry:audio.playing?audio.pause:audio.play} aria-label={audio.status==='error'?'重试播放':audio.playing?'暂停音乐':'播放完整音乐'}><AudioIcon name={audio.status==='error'?'retry':audio.playing?'pause':'play'} size={25}/></button><button className="sound-icon-button" onClick={audio.next} aria-label="下一首"><AudioIcon name="next" size={21}/></button></div>
            <button className="sound-icon-button" onClick={audio.toggleMute} aria-pressed={audio.muted} aria-label={audio.muted?'取消静音':'静音'}><AudioIcon name={audio.muted?'mute':'volume'} size={20}/></button>
          </div>
          <p className="sound-player-status" role="status"><span className="sound-level-bars" data-playing={audiblyPlaying} aria-hidden="true"><i/><i/><i/><i/></span>{status}</p>
          {audio.error&&<p className="sound-error" role="alert">{audio.error}<button onClick={audio.retry}>重新载入</button></p>}
        </div>
      </section>

      <section id="music-library" className="sound-track-library" aria-labelledby="sound-library-title">
        <header className="sound-section-heading"><div><span className="sound-kicker">THE EXPEDITION COLLECTION</span><h2 id="sound-library-title">每一程，都有自己的声音</h2></div><AudioIcon name="disc" size={23}/></header>
        <div className="sound-collection-filters" role="group" aria-label="筛选音乐合集">
          <button type="button" aria-pressed={collection==='c418-beta'} onClick={()=>setCollection('c418-beta')}>C418 原声 <span>30</span></button>
          <button type="button" aria-pressed={collection==='legacy'} onClick={()=>setCollection('legacy')}>原有配乐 <span>21</span></button>
          <button type="button" aria-pressed={collection==='all'} onClick={()=>setCollection('all')}>全部 <span>51</span></button>
        </div>
        <label className="sound-library-search"><span>查找曲目或地形</span><input type="search" value={query} onChange={event=>setQuery(event.target.value)} placeholder="例如 Aria Math、末地、矿井"/></label>
        <div className="sound-track-list" aria-label="完整曲目列表">
          {visibleTracks.map((item)=>{const selected=item.id===audio.trackId;return <button key={item.id} className={`sound-track-row${selected?' is-selected':''}`} onClick={()=>selected&&audio.playing?audio.pause():audio.selectTrack(item.id)} aria-label={`${selected&&audio.playing?'暂停':'播放'} ${item.title}，${item.artist}`} aria-pressed={selected&&audio.playing}>
            <span className="sound-track-number">{String(item.albumTrack||LEGACY_SOUNDTRACK.findIndex(t=>t.id===item.id)+1).padStart(2,'0')}</span><TrackArt track={item}/><span className="sound-track-copy"><b>{item.title}</b><small>{item.mood}</small></span><span className="sound-track-length">{formatAudioTime(item.duration)}</span><span className="sound-track-play"><AudioIcon name={selected&&audio.playing?'pause':'play'} size={17}/></span>
          </button>;})}
          {visibleTracks.length===0&&<p className="sound-empty-search" role="status">没有找到这首曲目。试试曲名、作者或区域名称。<button type="button" onClick={()=>{setQuery('');setCollection('all');}}>显示全部曲目</button></p>}
        </div>
        <p className="sound-library-count" aria-live="polite">{collection==='c418-beta'?'Volume Beta · 专辑原始顺序':collection==='legacy'?'16 首原创配乐与 5 首 CC0 作品':'全部完整录音'} · 显示 {visibleTracks.length} 首</p>
        <div className="sound-scene-card"><div className="sound-scene-emblem"><AudioIcon name="auto" size={22}/></div><div><h3>让声音跟随远征</h3><p>每个遗迹与特殊地形都有固定主曲。<br/>仅怪物交战切换战斗曲，2.8 秒平滑衔接。</p></div><button className={audio.mode==='scene'?'is-active':''} onClick={audio.followScene} aria-pressed={audio.mode==='scene'}>{audio.mode==='scene'?'已启用':'开启'}</button></div>
        <p className="sound-current-scene">当前场景 <b>{scene.label}</b><span>{audio.mode==='manual'?'自由聆听时保留你选中的曲目。':scene.detail}</span></p>
      </section>
    </div>

    <section className="sound-mixing-desk" aria-labelledby="sound-mixer-title"><div><span className="sound-kicker">MAKE IT YOURS</span><h2 id="sound-mixer-title">调到你喜欢的层次</h2><p>音乐留出空间，环境声轻轻铺底。<br/>音量设置会在这台设备上记住。</p><button className="sound-soft-button" onClick={()=>audio.setVolumes({master:.85,music:.62,ambient:.42,effects:1})}>恢复推荐混音</button></div><AudioMixer/>
      {audio.ambientError&&<p className="sound-error" role="status">{audio.ambientError}<button onClick={audio.retry}>重试环境声</button></p>}
    </section>

    <section className="sound-credits" aria-labelledby="sound-credits-title"><header><span className="sound-kicker">WITH THANKS</span><h2 id="sound-credits-title">给每一位创作者，留一个位置</h2><p>30 首 Volume Beta 原版录音由 C418 创作；保留 16 首本项目原创配乐与 5 首来自 OpenGameArt 的 CC0 作品。</p></header>
      <div className="sound-c418-credit"><div><b>C418 · Minecraft — Volume Beta</b><p>30 首完整录音，保留专辑曲名、作者与原始音频。原声著作权归 C418 及相关权利人；原声与下方 CC0 素材分别标注。</p></div><a href={C418_BETA_SOURCE} target="_blank" rel="noopener noreferrer">官方专辑页<AudioIcon name="link" size={15}/></a><a href="/assets/soundtrack/c418-beta/manifest.json" target="_blank" rel="noreferrer">曲目与来源清单</a></div>
      <div className="sound-credit-grid">{LEGACY_SOUNDTRACK.map(item=><a href={item.source} key={item.id} target="_blank" rel="noreferrer"><span><b>{item.originalTitle}</b><small>{item.artist}</small></span><AudioIcon name="link" size={15}/></a>)}</div>
      <div className="sound-ambient-credits">{AUDIO_CREDITS.map(item=><a key={item.title} href={item.source} target="_blank" rel="noreferrer"><span>{item.use}</span>{item.title}<small>{item.artist}</small></a>)}</div>
      <footer><span>所有曲目完整播放，环境声独立混音。</span><a href={CC0_URL} target="_blank" rel="noreferrer">原有 CC0 素材许可</a><a href="/assets/soundtrack/credits.json" target="_blank" rel="noreferrer">全部素材清单</a></footer>
    </section>
  </div>;
}
