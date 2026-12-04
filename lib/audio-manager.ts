'use client';

import {AUDIO_ASSET_ROOT,AUDIO_SCENES,SOUNDTRACK,TRACK_BY_ID,type ExpeditionScene,type SoundtrackId} from './audio-catalogue';

export type AudioVolumes={master:number;music:number;ambient:number;effects:number};
export type AudioStatus='locked'|'paused'|'loading'|'playing'|'background'|'error';
export type AudioSnapshot={
  volumes:AudioVolumes; muted:boolean; unlocked:boolean; playing:boolean; wanted:boolean;
  status:AudioStatus; trackId:SoundtrackId; activeTrackId:SoundtrackId|null; scene:ExpeditionScene; mode:'scene'|'manual';
  currentTime:number;duration:number;seeking:boolean;error:string|null;ambientError:string|null;repeat:boolean;
};
const defaults:AudioVolumes={master:.85,music:.62,ambient:.42,effects:1};
const INITIAL:AudioSnapshot={volumes:defaults,muted:false,unlocked:false,playing:false,wanted:false,status:'locked',trackId:AUDIO_SCENES.camp.track,activeTrackId:null,scene:'camp',mode:'scene',currentTime:0,duration:TRACK_BY_ID[AUDIO_SCENES.camp.track].duration,seeking:false,error:null,ambientError:null,repeat:true};
let state:AudioSnapshot=INITIAL;
const listeners=new Set<()=>void>();
const clamp=(v:number)=>Math.max(0,Math.min(1,Number.isFinite(v)?v:0));
type Deck={key:string;file:string;audio:HTMLAudioElement;gain:GainNode|null;source:MediaElementAudioSourceNode|null;fade:number;level:number;disposed:boolean;ready:boolean;heard:boolean;timeout:ReturnType<typeof setTimeout>|null;seekTarget:number|null;seekTimer:ReturnType<typeof setTimeout>|null;seekAttempts:number;blobUrl:string|null;buffering:boolean;bufferAbort:AbortController|null;bufferPromise:Promise<void>|null;replacementOf:Deck|null;remove:()=>void};
type Lane={kind:'music'|'ambient';current:Deck|null;fading:Deck|null;pending:Deck|null;epoch:number;fadeVersion:number;frame:number|null};
const music:Lane={kind:'music',current:null,fading:null,pending:null,epoch:0,fadeVersion:0,frame:null};
const ambience:Lane={kind:'ambient',current:null,fading:null,pending:null,epoch:0,fadeVersion:0,frame:null};
const positions=new Map<string,number>();
let ctx:AudioContext|null=null,master:GainNode|null=null,musicBus:GainNode|null=null,ambientBus:GainNode|null=null;
let initialized=false,visibilityAttached=false;
const storageKey='dd-soundscape-v260';
const isVisible=()=>typeof document!=='undefined'&&document.visibilityState!=='hidden';
const shouldLoop=(lane:Lane)=>lane.kind==='ambient'||state.mode==='scene'||state.repeat;

export const getAudioSnapshot=()=>state;
export const getAudioServerSnapshot=()=>INITIAL;
export function subscribeAudio(listener:()=>void){listeners.add(listener);return()=>{listeners.delete(listener);};}
function emit(patch:Partial<AudioSnapshot>){state={...state,...patch};for(const listener of listeners)listener();}
function preferencesEvent(){if(typeof window!=='undefined')window.dispatchEvent(new CustomEvent('deep-delvers:audio-preferences',{detail:{...state.volumes,volumes:{...state.volumes},muted:state.muted,unlocked:state.unlocked}}));}
function persist(){try{localStorage.setItem(storageKey,JSON.stringify({volumes:state.volumes,muted:state.muted,repeat:state.repeat}));localStorage.setItem('dd-audio-volumes',JSON.stringify({master:state.volumes.master,ambient:state.volumes.ambient,effects:state.volumes.effects}));localStorage.setItem('dd-sound',state.muted?'0':'1');}catch{}preferencesEvent();}

/** Preferences are restored silently. Loading a page never grants audio permission. */
export function initializeExpeditionAudio(){
  if(typeof window==='undefined'||initialized)return;initialized=true;
  let volumes={...defaults},muted=false,repeat=true;
  try{
    const saved=JSON.parse(localStorage.getItem(storageKey)||'null');
    const legacy=JSON.parse(localStorage.getItem('dd-audio-volumes')||'null');
    const source=saved?.volumes||legacy;
    if(source&&typeof source==='object')for(const key of Object.keys(defaults) as (keyof AudioVolumes)[])if(Number.isFinite(source[key]))volumes[key]=clamp(source[key]);
    if(!source){const old=localStorage.getItem('dd-volume');if(old!==null&&Number.isFinite(Number(old)))volumes.master=clamp(Number(old));}
    muted=typeof saved?.muted==='boolean'?saved.muted:localStorage.getItem('dd-sound')==='0';
    if(typeof saved?.repeat==='boolean')repeat=saved.repeat;
  }catch{}
  emit({volumes,muted,repeat});preferencesEvent();
  if(!visibilityAttached){document.addEventListener('visibilitychange',onVisibility);visibilityAttached=true;}
}
function context(){
  if(ctx||!state.unlocked||typeof window==='undefined')return ctx;
  const Constructor=window.AudioContext||(window as unknown as {webkitAudioContext?:typeof AudioContext}).webkitAudioContext;
  if(!Constructor)return null;
  try{ctx=new Constructor();master=ctx.createGain();musicBus=ctx.createGain();ambientBus=ctx.createGain();musicBus.connect(master);ambientBus.connect(master);master.connect(ctx.destination);applyVolumes();return ctx;}catch{return null;}
}
function applyDeck(deck:Deck,lane:Lane){
  const gain=clamp(deck.fade*deck.level);
  if(deck.gain&&ctx)deck.gain.gain.setTargetAtTime(gain,ctx.currentTime,.018);
  else deck.audio.volume=clamp(gain*state.volumes[lane.kind]*state.volumes.master*(state.muted?0:1));
}
function applyVolumes(){
  if(ctx&&master&&musicBus&&ambientBus){const t=ctx.currentTime;master.gain.setTargetAtTime(state.muted?0:state.volumes.master,t,.04);musicBus.gain.setTargetAtTime(state.volumes.music,t,.04);ambientBus.gain.setTargetAtTime(state.volumes.ambient,t,.04);}
  for(const lane of [music,ambience])for(const deck of [lane.current,lane.fading,lane.pending])if(deck)applyDeck(deck,lane);
}
export function setAudioVolumes(next:Partial<AudioVolumes>){initializeExpeditionAudio();const volumes={...state.volumes};for(const key of Object.keys(defaults) as (keyof AudioVolumes)[])if(typeof next[key]==='number')volumes[key]=clamp(next[key]!);emit({volumes});applyVolumes();persist();}
export function setAudioMuted(muted:boolean){initializeExpeditionAudio();emit({muted});applyVolumes();persist();}
export function toggleAudioMute(){setAudioMuted(!state.muted);}

function dispose(deck:Deck|null){
  if(!deck||deck.disposed)return;
  if(deck.heard&&Number.isFinite(deck.audio.currentTime))positions.set(deck.key,deck.seekTarget??deck.audio.currentTime);
  deck.disposed=true;deck.bufferAbort?.abort();if(deck.timeout!==null)clearTimeout(deck.timeout);if(deck.seekTimer!==null)clearTimeout(deck.seekTimer);deck.timeout=null;deck.seekTimer=null;deck.remove();deck.audio.pause();deck.audio.removeAttribute('src');deck.audio.load();if(deck.blobUrl)URL.revokeObjectURL(deck.blobUrl);deck.blobUrl=null;try{deck.source?.disconnect();deck.gain?.disconnect();}catch{}
}
function cancelFrame(lane:Lane){lane.fadeVersion++;if(lane.frame!==null){cancelAnimationFrame(lane.frame);lane.frame=null;}}
function discardPending(lane:Lane){lane.epoch++;dispose(lane.pending);lane.pending=null;}
function stopLane(lane:Lane,keepCurrent=true){
  if(keepCurrent&&lane.pending?.replacementOf===lane.current)lane.pending?.audio.pause();
  else discardPending(lane);
  cancelFrame(lane);dispose(lane.fading);lane.fading=null;
  if(keepCurrent&&lane.current){lane.current.audio.pause();lane.current.fade=1;applyDeck(lane.current,lane);}
  else{dispose(lane.current);lane.current=null;}
}
function fail(lane:Lane,deck:Deck,message:string){
  if(deck.disposed||(lane.current!==deck&&lane.pending!==deck))return;
  if(lane.pending===deck&&lane.current&&!lane.current.disposed){
    if(deck.replacementOf===lane.current)clearSeek(lane.current);
    discardPending(lane);
    if(lane.kind==='music')emit({playing:!lane.current.audio.paused,status:state.wanted?'playing':'paused',seeking:false,activeTrackId:lane.current.key as SoundtrackId,currentTime:lane.current.audio.currentTime,duration:Number.isFinite(lane.current.audio.duration)?lane.current.audio.duration:state.duration,error:`${message} 原曲继续播放，可重试切换。`});
    else emit({ambientError:message});
    return;
  }
  stopLane(lane,false);
  if(lane.kind==='music'){stopLane(ambience,false);emit({playing:false,activeTrackId:null,seeking:false,status:'error',error:message});}
  else emit({ambientError:message});
}
function clearSeek(deck:Deck){if(deck.seekTimer!==null)clearTimeout(deck.seekTimer);deck.seekTimer=null;deck.seekTarget=null;}
function finishSeek(lane:Lane,deck:Deck,success:boolean){
  if(deck.disposed||deck.seekTarget===null)return;
  clearSeek(deck);
  const currentTime=Number.isFinite(deck.audio.currentTime)?deck.audio.currentTime:0;
  positions.set(deck.key,currentTime);
  if(!success){deck.bufferAbort?.abort();if(lane.pending===deck){fail(lane,deck,'音乐尚未完成定位，请等待载入后重试。');return;}}
  if(lane.kind==='music'&&lane.current===deck&&state.trackId===deck.key)emit({currentTime,seeking:false,...(!success?{error:'音乐尚未完成定位，请等待载入后重试。'}:{})});
  if(success)commitPending(lane);
}
function hasNativeSeekRange(audio:HTMLAudioElement){
  const ranges=audio.seekable;
  // Some test/fallback implementations do not expose TimeRanges.
  if(!ranges)return true;
  try{for(let i=0;i<ranges.length;i++)if(ranges.end(i)-ranges.start(i)>.05)return true;}catch{}
  return false;
}
/** Certain static proxies advertise duration but expose [0,0] as seekable even
 * after fully buffering. Use a complete same-origin Blob only for such media.
 * At most the existing bounded deck set owns buffers; disposal revokes URLs. */
function bufferForSeek(lane:Lane,deck:Deck){
  if(deck.disposed||deck.blobUrl)return;
  if(lane.pending?.replacementOf===deck){requestSeek(lane,lane.pending,deck.seekTarget??0);return;}
  if(deck.bufferPromise)return;
  if(typeof fetch==='undefined'||typeof URL.createObjectURL!=='function'){finishSeek(lane,deck,false);return;}
  const controller=new AbortController();deck.bufferAbort=controller;deck.buffering=true;
  let timedOut=false;
  const timeout=setTimeout(()=>{timedOut=true;controller.abort();},15000);
  const stillRelevant=()=>!deck.disposed&&!controller.signal.aborted&&(lane.current===deck||lane.pending===deck)&&(lane.kind!=='music'||state.trackId===deck.key);
  deck.bufferPromise=(async()=>{
    let objectUrl:string|null=null;
    try{
      const response=await fetch(AUDIO_ASSET_ROOT+deck.file,{signal:controller.signal,cache:'force-cache'});
      if(!response.ok)throw new Error('Audio download failed');
      const type=response.headers.get('content-type')||'',declared=Number(response.headers.get('content-length'));
      if(type&&!/^(audio\/|application\/octet-stream)/i.test(type))throw new Error('Unexpected audio response');
      const maxBytes=12*1024*1024;
      if(Number.isFinite(declared)&&declared>maxBytes)throw new Error('Audio file too large');
      const bytes=await response.arrayBuffer();
      if(!bytes.byteLength||bytes.byteLength>maxBytes)throw new Error('Invalid audio size');
      if(!stillRelevant())return;
      objectUrl=URL.createObjectURL(new Blob([bytes],{type:'audio/mpeg'}));
      const target=deck.seekTarget??deck.audio.currentTime;
      positions.set(deck.key,target);
      if(lane.pending===deck){
        // A returning region is still silent: prepare it in place and keep the
        // previous region audible until both Blob playback and seeking finish.
        deck.audio.pause();deck.blobUrl=objectUrl;objectUrl=null;deck.audio.src=deck.blobUrl;
        deck.seekAttempts=0;deck.ready=false;deck.buffering=false;deck.audio.load();
        if(state.wanted&&isVisible()){
          await deck.audio.play();if(!stillRelevant())return;deck.ready=true;commitPending(lane);
        }
      }else{
        // Seeking an audible current track prepares a replacement silently.
        // Never change its live source URL while a new resource is loading.
        const {deck:replacement,restore}=makeDeck(lane,deck.key,deck.file,deck.level,objectUrl);
        objectUrl=null;replacement.replacementOf=deck;lane.pending=replacement;
        replacement.timeout=setTimeout(()=>fail(lane,replacement,'音乐载入超时，请重试定位。'),15000);
        replacement.audio.load();
        if(state.wanted&&isVisible()){
          await replacement.audio.play();
          if(replacement.disposed||lane.pending!==replacement)return;
          restore();replacement.ready=true;commitPending(lane);
        }
      }
    }catch(error){
      if(deck.disposed||(!timedOut&&controller.signal.aborted))return;
      if(!timedOut&&error instanceof DOMException&&error.name==='AbortError'&&(!state.wanted||!isVisible()))return;
      if(lane.kind==='music'&&state.trackId!==deck.key)return;
      if(lane.pending?.replacementOf===deck)discardPending(lane);
      finishSeek(lane,deck,false);
      if(lane.kind==='music'&&lane.current===deck)emit({seeking:false,error:timedOut?'完整音乐载入超时，原曲仍可播放；请重试定位。':'完整音乐载入失败，原曲仍可播放；请重试定位。'});
    }finally{
      clearTimeout(timeout);if(objectUrl)URL.revokeObjectURL(objectUrl);
      if(deck.bufferAbort===controller){deck.bufferAbort=null;deck.bufferPromise=null;deck.buffering=false;}
    }
  })();
}
function applySeek(lane:Lane,deck:Deck){
  if(deck.disposed||deck.seekTarget===null||!Number.isFinite(deck.audio.duration)||deck.audio.duration<=0)return;
  const target=Math.max(0,Math.min(Math.max(0,deck.audio.duration-.1),deck.seekTarget));
  deck.seekTarget=target;
  if(target>0&&!deck.blobUrl&&!hasNativeSeekRange(deck.audio)){bufferForSeek(lane,deck);return;}
  deck.seekAttempts++;
  try{
    deck.audio.currentTime=target;
    if(!deck.audio.seeking&&Math.abs(deck.audio.currentTime-target)<.25)finishSeek(lane,deck,true);
  }catch{if(deck.audio.readyState>0)finishSeek(lane,deck,false);}
}
/** HTML media seeks asynchronously. Keep the requested position in the UI
 * until seeked confirms it; stale timeupdate events must not reset the slider. */
function requestSeek(lane:Lane,deck:Deck,seconds:number){
  if(deck.disposed)return;
  const duration=deck.audio.duration;
  const target=Number.isFinite(duration)&&duration>0?Math.max(0,Math.min(duration-.1,seconds)):Math.max(0,seconds);
  if(deck.seekTarget===target)return;
  if(deck.seekTimer!==null)clearTimeout(deck.seekTimer);
  deck.seekTarget=target;deck.seekAttempts=0;positions.set(deck.key,target);
  if(lane.kind==='music'&&lane.current===deck&&state.trackId===deck.key)emit({currentTime:target,seeking:true});
  deck.seekTimer=setTimeout(()=>finishSeek(lane,deck,false),20000);
  applySeek(lane,deck);
}
function makeDeck(lane:Lane,key:string,file:string,level:number,blobUrl:string|null=null){
  const audio=new Audio();audio.preload='auto';audio.loop=shouldLoop(lane);audio.src=blobUrl||AUDIO_ASSET_ROOT+file;
  const deck:Deck={key,file,audio,gain:null,source:null,fade:0,level,disposed:false,ready:false,heard:false,timeout:null,seekTarget:null,seekTimer:null,seekAttempts:0,blobUrl,buffering:false,bufferAbort:null,bufferPromise:null,replacementOf:null,remove:()=>{}};
  if(context()&&ctx){try{deck.source=ctx.createMediaElementSource(audio);deck.gain=ctx.createGain();deck.gain.gain.value=0;deck.source.connect(deck.gain);deck.gain.connect(lane.kind==='music'?musicBus!:ambientBus!);}catch{deck.source=null;deck.gain=null;}}
  let restored=false;
  const restore=()=>{
    if(restored||deck.disposed||!Number.isFinite(audio.duration))return;
    const saved=positions.get(key)||0;restored=true;
    if(deck.seekTarget!==null)applySeek(lane,deck);
    else if(saved>0)requestSeek(lane,deck,saved);
  };
  const update=()=>{
    restore();
    if(deck.seekTarget!==null&&!audio.seeking&&Math.abs(audio.currentTime-deck.seekTarget)<.25)finishSeek(lane,deck,true);
    if(lane.kind==='music'&&lane.current===deck&&state.trackId===deck.key&&!deck.disposed){const duration=Number.isFinite(audio.duration)?audio.duration:TRACK_BY_ID[state.trackId].duration;emit({currentTime:deck.seekTarget??audio.currentTime,duration,seeking:deck.seekTarget!==null});}
  };
  const seeked=()=>{
    if(deck.seekTarget!==null){
      if(Math.abs(audio.currentTime-deck.seekTarget)<.25)finishSeek(lane,deck,true);
      else if(deck.seekAttempts<2&&hasNativeSeekRange(audio))applySeek(lane,deck);
      else if(!deck.blobUrl)bufferForSeek(lane,deck);
      else finishSeek(lane,deck,false);
    }
    update();
  };
  const metadata=()=>{update();if(deck.seekTarget!==null&&deck.seekAttempts===0)applySeek(lane,deck);};
  const canplay=()=>{if(deck.blobUrl){if(deck.timeout!==null)clearTimeout(deck.timeout);deck.timeout=null;restore();deck.ready=true;commitPending(lane);}};
  const ended=()=>{
    if(lane.kind!=='music'||lane.current!==deck||!state.wanted)return;
    if(shouldLoop(lane)){try{audio.currentTime=0;void audio.play().catch(()=>fail(lane,deck,'浏览器暂停了声音，请点击播放继续。'));}catch{}}
    else advanceCompletedSoundtrack();
  };
  const error=()=>fail(lane,deck,lane.kind==='music'?'这首音乐暂时未能载入。':'环境声暂时未能载入，音乐仍可独立播放。');
  audio.addEventListener('timeupdate',update);audio.addEventListener('loadedmetadata',metadata);audio.addEventListener('canplay',canplay);audio.addEventListener('seeked',seeked);audio.addEventListener('ended',ended);audio.addEventListener('error',error);
  deck.remove=()=>{audio.removeEventListener('timeupdate',update);audio.removeEventListener('loadedmetadata',metadata);audio.removeEventListener('canplay',canplay);audio.removeEventListener('seeked',seeked);audio.removeEventListener('ended',ended);audio.removeEventListener('error',error);};
  applyDeck(deck,lane);return {deck,restore};
}
function reportCurrent(lane:Lane){
  const deck=lane.current;if(!deck)return;
  if(lane.kind==='music')emit({playing:true,status:lane.pending?'loading':'playing',activeTrackId:deck.key as SoundtrackId,error:null,...(deck.key===state.trackId?{currentTime:deck.seekTarget??deck.audio.currentTime,seeking:deck.seekTarget!==null,duration:Number.isFinite(deck.audio.duration)?deck.audio.duration:TRACK_BY_ID[state.trackId].duration}:{})});
  else emit({ambientError:null});
}
/** At most two audible decks plus one silent prepared deck per bus. A new load
 * never cuts an existing fade; a return to its outgoing track reverses smoothly. */
function fadeTo(lane:Lane,incoming:Deck,outgoing:Deck|null){
  cancelFrame(lane);const version=lane.fadeVersion;
  lane.current=incoming;lane.fading=outgoing;incoming.heard=true;incoming.audio.loop=shouldLoop(lane);
  const a=outgoing?.fade||0,b=incoming.fade,norm=Math.sqrt(a*a+b*b),angle=Math.atan2(b,a),start=performance.now();
  reportCurrent(lane);
  const fade=(now:number)=>{
    if(version!==lane.fadeVersion||incoming.disposed)return;
    const progress=Math.max(0,Math.min(1,(now-start)/2800));
    const eased=progress*progress*(3-2*progress);
    if(outgoing){const theta=angle+(Math.PI/2-angle)*eased,power=norm+(1-norm)*eased;incoming.fade=progress===1?1:Math.sin(theta)*power;outgoing.fade=progress===1?0:Math.cos(theta)*power;applyDeck(outgoing,lane);}
    else incoming.fade=b+(1-b)*eased;
    applyDeck(incoming,lane);
    if(progress<1)lane.frame=requestAnimationFrame(fade);
    else{lane.frame=null;dispose(outgoing);lane.fading=null;commitPending(lane);}
  };
  lane.frame=requestAnimationFrame(fade);
}
function commitPending(lane:Lane){
  const deck=lane.pending;
  if(!deck||!deck.ready||deck.disposed||deck.buffering||deck.seekTarget!==null||lane.frame!==null)return;
  const replacing=deck.replacementOf&&deck.replacementOf===lane.current;
  if(!state.wanted||!isVisible()){
    if(!replacing)return;
    const previous=lane.current!;clearSeek(previous);previous.heard=false;lane.pending=null;lane.current=deck;deck.replacementOf=null;deck.heard=true;deck.fade=1;deck.audio.pause();applyDeck(deck,lane);dispose(previous);
    if(lane.kind==='music')emit({activeTrackId:deck.key as SoundtrackId,currentTime:deck.audio.currentTime,duration:Number.isFinite(deck.audio.duration)?deck.audio.duration:state.duration,seeking:false,playing:false,status:state.wanted?'background':'paused',error:null});
    return;
  }
  if(deck.audio.paused)return;
  if(replacing){clearSeek(lane.current!);lane.current!.heard=false;}
  lane.pending=null;deck.replacementOf=null;fadeTo(lane,deck,lane.current);
}
async function switchLane(lane:Lane,key:string,file:string,level:number,force=false){
  if(!state.unlocked||!state.wanted||!isVisible())return;
  if(lane.current&&lane.current.key!==key&&lane.current.bufferAbort){lane.current.bufferAbort.abort();clearSeek(lane.current);}
  if(lane.current?.key===key&&!force){
    if(lane.pending&&lane.pending.replacementOf!==lane.current)discardPending(lane);
    const current=lane.current,epoch=lane.epoch;current.level=level;current.audio.loop=shouldLoop(lane);applyDeck(current,lane);
    const replacement=lane.pending?.replacementOf===current?lane.pending:null;
    if(replacement?.audio.paused)void replacement.audio.play().then(()=>{if(!replacement.disposed){replacement.ready=true;commitPending(lane);}}).catch(()=>{if(state.wanted&&isVisible()&&!replacement.disposed)fail(lane,replacement,'完整音乐尚未就绪，请重试定位。');});
    if(current.audio.paused){try{await current.audio.play();if(epoch!==lane.epoch||current!==lane.current||current.disposed||!state.wanted||!isVisible()){current.audio.pause();return;}reportCurrent(lane);}catch{if(epoch===lane.epoch&&current===lane.current)fail(lane,current,'浏览器暂停了声音，请点击播放继续。');}}
    else reportCurrent(lane);
    return;
  }
  if(lane.fading?.key===key&&!force){
    discardPending(lane);const incoming=lane.fading,outgoing=lane.current;incoming.level=level;fadeTo(lane,incoming,outgoing);return;
  }
  if(lane.pending?.key===key&&!force){lane.pending.level=level;lane.pending.audio.loop=shouldLoop(lane);return;}
  discardPending(lane);const epoch=lane.epoch;const {deck,restore}=makeDeck(lane,key,file,level);lane.pending=deck;
  if(lane.kind==='music')emit({status:'loading',error:null});
  deck.timeout=setTimeout(()=>{if(epoch===lane.epoch&&lane.pending===deck)fail(lane,deck,lane.kind==='music'?'音乐载入时间较长，请检查连接后重试。':'环境声载入超时，可稍后重试。');},20000);
  try{
    await deck.audio.play();
    if(deck.timeout!==null)clearTimeout(deck.timeout);deck.timeout=null;
    if(epoch!==lane.epoch||deck.disposed||!state.wanted||!isVisible()){dispose(deck);return;}
    restore();deck.ready=true;commitPending(lane);
  }catch(error){
    if(epoch!==lane.epoch||deck.disposed)return;
    const blocked=error instanceof DOMException&&error.name==='NotAllowedError';
    fail(lane,deck,blocked?'浏览器需要一次播放点击，请重试。':lane.kind==='music'?'音乐载入失败，请检查连接后重试。':'环境声载入失败，可稍后重试。');
  }
}
function syncScene(force=false){
  if(!state.wanted||!state.unlocked||!isVisible())return;
  const track=TRACK_BY_ID[state.trackId],scene=AUDIO_SCENES[state.scene];
  void switchLane(music,track.id,track.file,1,force);
  void switchLane(ambience,scene.ambience,`${scene.ambience}.mp3`,scene.ambienceGain,force);
}

/** Unlock a deliberate SFX preview without starting music or ambient media. */
export function unlockExpeditionAudio(){
  initializeExpeditionAudio();
  if(!state.unlocked){emit({unlocked:true,...(state.status==='locked'?{status:'paused' as const}:{})});if(typeof window!=='undefined')window.dispatchEvent(new CustomEvent('deep-delvers:audio-unlock'));preferencesEvent();}
}
export function enableExpeditionAudio(){
  unlockExpeditionAudio();if(state.muted)setAudioMuted(false);
  const audioContext=context();
  if(audioContext?.state==='suspended')void audioContext.resume().catch(()=>{stopLane(music);stopLane(ambience);emit({playing:false,status:'error',error:'声音未能启动，请再点一次播放。'});});
  emit({wanted:true,error:null,status:isVisible()?'loading':'background'});syncScene();
}
export function pauseExpeditionAudio(){stopLane(music);stopLane(ambience);emit({wanted:false,playing:false,status:state.unlocked?'paused':'locked'});commitPending(music);commitPending(ambience);}
export function selectSoundtrack(id:SoundtrackId){
  if(!TRACK_BY_ID[id])return;
  if(state.trackId!==id)emit({trackId:id,mode:'manual',currentTime:positions.get(id)||0,seeking:false,duration:TRACK_BY_ID[id].duration,error:null});
  else emit({mode:'manual'});
  enableExpeditionAudio();
}
export function nextSoundtrack(direction=1){const index=SOUNDTRACK.findIndex(track=>track.id===state.trackId);selectSoundtrack(SOUNDTRACK[(index+direction+SOUNDTRACK.length)%SOUNDTRACK.length].id);}
function advanceCompletedSoundtrack(){
  if(state.mode==='scene')return;
  const index=SOUNDTRACK.findIndex(track=>track.id===state.trackId),trackId=SOUNDTRACK[(index+1)%SOUNDTRACK.length].id;
  positions.set(state.trackId,0);if(music.current)music.current.heard=false;
  emit({trackId,mode:'manual',currentTime:positions.get(trackId)||0,seeking:false,duration:TRACK_BY_ID[trackId].duration,error:null});syncScene();
}
export function setExpeditionScene(scene:ExpeditionScene){
  if(!AUDIO_SCENES[scene])return;
  const trackId=state.mode==='scene'?AUDIO_SCENES[scene].track:state.trackId;
  if(state.scene===scene&&trackId===state.trackId)return;
  const changed=trackId!==state.trackId;
  emit({scene,trackId,...(changed?{currentTime:positions.get(trackId)||0,seeking:false,duration:TRACK_BY_ID[trackId].duration,error:null}:{})});
  if(changed&&!state.wanted){stopLane(music,false);emit({activeTrackId:null});}
  syncScene();
}
export function followExpeditionScene(){
  const trackId=AUDIO_SCENES[state.scene].track,changed=state.trackId!==trackId;
  emit({mode:'scene',trackId,...(changed?{currentTime:positions.get(trackId)||0,seeking:false,duration:TRACK_BY_ID[trackId].duration,error:null}:{})});
  for(const deck of [music.current,music.fading,music.pending])if(deck)deck.audio.loop=true;
  if(changed&&!state.wanted){stopLane(music,false);emit({activeTrackId:null});}syncScene();
}
export function seekSoundtrack(seconds:number){const deck=music.current;if(!deck||deck.key!==state.trackId||!Number.isFinite(seconds))return;requestSeek(music,deck,seconds);}
export function setSoundtrackRepeat(repeat:boolean){emit({repeat});for(const deck of [music.current,music.fading,music.pending])if(deck)deck.audio.loop=shouldLoop(music);persist();}
export function retryExpeditionAudio(){
  const retryMusic=!!state.error||!music.current,retryAmbient=!!state.ambientError||!ambience.current;
  emit({error:null,ambientError:null});unlockExpeditionAudio();if(state.muted)setAudioMuted(false);
  const audioContext=context();if(audioContext?.state==='suspended')void audioContext.resume().catch(()=>{emit({playing:false,status:'error',error:'声音未能启动，请再点一次播放。'});});
  emit({wanted:true});
  const track=TRACK_BY_ID[state.trackId],scene=AUDIO_SCENES[state.scene];
  void switchLane(music,track.id,track.file,1,retryMusic);
  void switchLane(ambience,scene.ambience,`${scene.ambience}.mp3`,scene.ambienceGain,retryAmbient);
}
function onVisibility(){
  if(!isVisible()){stopLane(music);stopLane(ambience);emit({playing:false,status:state.wanted?'background':state.status});commitPending(music);commitPending(ambience);}
  else if(state.wanted&&state.unlocked){if(ctx?.state==='suspended')void ctx.resume().catch(()=>{});syncScene();}
}
