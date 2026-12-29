import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import vm from 'node:vm';
import ts from 'typescript';

const compile=name=>ts.transpileModule(readFileSync(new URL(`../lib/${name}.ts`,import.meta.url),'utf8'),{compilerOptions:{target:ts.ScriptTarget.ES2022,module:ts.ModuleKind.CommonJS}}).outputText;
const catalogueCode=compile('audio-catalogue'),managerCode=compile('audio-manager');
const drain=async()=>{for(let i=0;i<12;i++)await Promise.resolve();};

function harness({deferred=false,delayedSeek=false,nativeUnseekable=false,deferredFetch=false,fetchStatus=200,fetchType="audio/mpeg",stored={}}={}){
  const clips=[],frames=new Map(),documentEvents=new Map(),events=[],storage=new Map(Object.entries(stored)),fetches=[],blobUrls=new Set(),revokedUrls=[],timers=new Map();
  let now=1000,nextFrame=0,nextTimer=0;
  const catScope={exports:{}};vm.createContext(catScope);new vm.Script(catalogueCode).runInContext(catScope);
  const catalogue=catScope.exports;
  class Clip{
    constructor(){this.src='';this.paused=true;this.volume=1;this._currentTime=0;this.seekRequest=null;this.seeking=false;this.loop=false;this.playCalls=0;this.duration=NaN;this.events=new Map();this.pending=[];clips.push(this);}
    get seekable(){return nativeUnseekable?{length:1,start:()=>0,end:()=>this.src.startsWith("blob:")?this.duration:0}:undefined;}
    get currentTime(){return this._currentTime;}
    set currentTime(value){if(nativeUnseekable&&!this.src.startsWith("blob:")&&value>0){this._currentTime=0;return;}if(delayedSeek&&this.src&&Number.isFinite(this.duration)){this.seekRequest=value;this.seeking=true;}else this._currentTime=value;}
    completeSeek(value=this.seekRequest){if(value!==null)this._currentTime=value;this.seekRequest=null;this.seeking=false;this.emit('seeked');this.emit('timeupdate');}
    addEventListener(name,fn){if(!this.events.has(name))this.events.set(name,new Set());this.events.get(name).add(fn);}
    removeEventListener(name,fn){this.events.get(name)?.delete(fn);}
    emit(name){for(const fn of [...(this.events.get(name)||[])])fn();}
    play(){
      this.playCalls++;this.paused=false;
      this.duration=this.src.startsWith('blob:')?catalogue.TRACK_BY_ID[catalogue.AUDIO_SCENES.crystal.track].duration:catalogue.SOUNDTRACK.find(t=>this.src.endsWith(t.file))?.duration||(this.src.includes('fireplace')?29.31:214.23);
      if(!deferred)return Promise.resolve();
      return new Promise((resolve,reject)=>this.pending.push({resolve,reject}));
    }
    pause(){this.paused=true;}
    removeAttribute(name){if(name==='src')this.src='';}
    load(){if(!this.src){this.paused=true;this.currentTime=0;this.duration=NaN;}else if(this.src.startsWith('blob:')){this.duration=catalogue.TRACK_BY_ID[catalogue.AUDIO_SCENES.crystal.track].duration;this.emit('loadedmetadata');this.emit('canplay');}}
    resolve(){for(const p of this.pending.splice(0))p.resolve();}
    reject(error=new Error('network failed')){for(const p of this.pending.splice(0))p.reject(error);}
  }
  const document={visibilityState:'visible',addEventListener(name,fn){if(!documentEvents.has(name))documentEvents.set(name,new Set());documentEvents.get(name).add(fn);},removeEventListener(name,fn){documentEvents.get(name)?.delete(fn);}};
  const sandbox={exports:{},require(name){assert.equal(name,'./audio-catalogue');return catalogue;},Audio:Clip,window:{dispatchEvent(event){events.push(event);}},document,localStorage:{getItem:key=>storage.get(key)??null,setItem:(key,value)=>storage.set(key,String(value))},CustomEvent:class{constructor(type,options={}){this.type=type;this.detail=options.detail;}},DOMException,AbortController,Blob,URL:{createObjectURL(){const url=`blob:audio-${blobUrls.size+revokedUrls.length+1}`;blobUrls.add(url);return url;},revokeObjectURL(url){blobUrls.delete(url);revokedUrls.push(url);}},fetch(url,{signal}={}){
      const response={ok:fetchStatus>=200&&fetchStatus<300,status:fetchStatus,headers:{get:key=>key==='content-type'?fetchType:key==='content-length'?'64':null},arrayBuffer:async()=>new ArrayBuffer(64)};
      const request={url,signal,resolve:null,reject:null};fetches.push(request);
      if(!deferredFetch)return Promise.resolve(response);
      return new Promise((resolve,reject)=>{request.resolve=()=>resolve(response);request.reject=reject;signal?.addEventListener('abort',()=>reject(new DOMException('Aborted','AbortError')),{once:true});});
    },performance:{now:()=>now},requestAnimationFrame:fn=>{const id=++nextFrame;frames.set(id,fn);return id;},cancelAnimationFrame:id=>frames.delete(id),setTimeout(fn,ms){const id=++nextTimer,native=setTimeout(()=>{timers.delete(id);fn();},ms);timers.set(id,{fn,ms,native});return id;},clearTimeout(id){const timer=timers.get(id);if(timer){clearTimeout(timer.native);timers.delete(id);}},Math,JSON,Number,Map,Set,Promise};
  vm.createContext(sandbox);new vm.Script(managerCode).runInContext(sandbox);
  return {
    api:sandbox.exports,catalogue,clips,frames,events,storage,fetches,blobUrls,revokedUrls,
    resolveFetches(){for(const request of fetches)request.resolve?.();},
    fireTimeout(ms){const entry=[...timers].find(([,timer])=>timer.ms===ms);assert.ok(entry,`a ${ms}ms timeout exists`);const [id,timer]=entry;clearTimeout(timer.native);timers.delete(id);timer.fn();},
    visible(value){document.visibilityState=value?'visible':'hidden';for(const fn of [...(documentEvents.get('visibilitychange')||[])])fn();},
    frame(ms=3000){now+=ms;const callbacks=[...frames.entries()];for(const [id,fn]of callbacks){frames.delete(id);fn(now);}},
    resolveAll(){for(const clip of clips)clip.resolve();},
    live(){return clips.filter(c=>c.src&&!c.paused);},
    audible(){return clips.filter(c=>c.src&&!c.paused&&c.volume>0);},
    music(){return clips.filter(c=>c.src&&!c.paused&&!/fireplace|forgotten-tombs/.test(c.src));},
  };
}
async function start(h){h.api.enableExpeditionAudio();h.resolveAll();await drain();h.frame();}

test('restored preferences and scene changes never autoplay or create media before the play gesture',()=>{
  const h=harness({stored:{'dd-audio-volumes':JSON.stringify({master:.4,ambient:.2,effects:.8}),'dd-sound':'1'}});
  h.api.initializeExpeditionAudio();h.api.setExpeditionScene('explore');h.api.setAudioVolumes({music:.5});
  assert.equal(h.clips.length,0);assert.equal(h.frames.size,0);
  const state=h.api.getAudioSnapshot();assert.equal(state.unlocked,false);assert.equal(state.wanted,false);assert.equal(state.status,'locked');
  assert.equal(state.volumes.master,.4);assert.equal(state.volumes.ambient,.2);assert.equal(state.volumes.effects,.8);
});

test('SFX unlock creates no music, explicit Play clears saved mute, and automatic resume or advance preserves later mute',async()=>{
  const h=harness({stored:{'dd-sound':'0'}});
  h.api.unlockExpeditionAudio();
  let state=h.api.getAudioSnapshot();
  assert.equal(state.unlocked,true);assert.equal(state.wanted,false);assert.equal(state.playing,false);
  assert.equal(state.muted,true);assert.equal(h.clips.length,0);
  assert.ok(h.events.some(event=>event.type==='deep-delvers:audio-preferences'&&event.detail.unlocked&&event.detail.muted));
  await start(h);
  assert.equal(h.api.getAudioSnapshot().muted,false);assert.equal(h.audible().length,2);
  h.api.setAudioMuted(true);h.visible(false);h.visible(true);await drain();h.frame();
  h.api.setExpeditionScene('explore');await drain();h.frame();
  assert.equal(h.api.getAudioSnapshot().muted,true);assert.equal(h.audible().length,0);
  h.api.setSoundtrackRepeat(false);h.music()[0].emit('ended');await drain();h.frame();
  state=h.api.getAudioSnapshot();assert.equal(state.trackId,h.catalogue.AUDIO_SCENES.explore.track);assert.equal(state.mode,'scene');assert.equal(state.muted,true);assert.equal(h.audible().length,0);
});

test('polling the same scene never restarts its music or multiplies players',async()=>{
  const h=harness();h.api.setExpeditionScene('explore');await start(h);
  assert.equal(h.live().length,2);const before=h.clips.length,calls=h.clips.map(c=>c.playCalls);
  for(let i=0;i<100;i++)h.api.setExpeditionScene('explore');
  await drain();assert.equal(h.clips.length,before);assert.deepEqual(h.clips.map(c=>c.playCalls),calls);
  assert.equal(h.frames.size,0);assert.equal(h.api.getAudioSnapshot().trackId,h.catalogue.AUDIO_SCENES.explore.track);
});

test('rapid scene changes dispose superseded loads and finish with one music and one ambience player',async()=>{
  const h=harness({deferred:true});await start(h);
  h.api.setExpeditionScene('explore');const obsolete=h.clips.filter(c=>c.src.endsWith(h.catalogue.TRACK_BY_ID[h.catalogue.AUDIO_SCENES.explore.track].file));assert.equal(obsolete.length,1);
  h.api.setExpeditionScene('boss');h.api.setExpeditionScene('danger');
  h.resolveAll();await drain();h.frame();
  assert.equal(h.api.getAudioSnapshot().trackId,'battle');assert.equal(h.api.getAudioSnapshot().status,'playing');
  assert.equal(h.live().length,2);assert.equal(h.music().length,1);assert.match(h.music()[0].src,/battle-theme-a\.mp3$/);
  assert.ok(obsolete.every(c=>c.paused&&!c.src));assert.equal(h.frames.size,0);
});

test('pausing while media readiness is pending prevents late success from resurrecting playback',async()=>{
  const h=harness({deferred:true});h.api.enableExpeditionAudio();assert.equal(h.clips.length,2);
  h.api.pauseExpeditionAudio();h.resolveAll();await drain();h.frame();
  assert.equal(h.live().length,0);assert.equal(h.frames.size,0);
  const state=h.api.getAudioSnapshot();assert.equal(state.wanted,false);assert.equal(state.playing,false);assert.equal(state.status,'paused');
});

test('resuming an already loaded track cannot override a later pause when its play promise settles',async()=>{
  const h=harness({deferred:true});await start(h);const initialCount=h.clips.length;
  h.api.pauseExpeditionAudio();h.api.enableExpeditionAudio();
  assert.equal(h.clips.length,initialCount,'resume reuses loaded media');
  assert.ok(h.clips.every(c=>c.playCalls===2));
  h.api.pauseExpeditionAudio();h.resolveAll();await drain();
  assert.equal(h.live().length,0);assert.equal(h.api.getAudioSnapshot().wanted,false);
  assert.equal(h.api.getAudioSnapshot().playing,false);assert.equal(h.api.getAudioSnapshot().status,'paused');
});

test('hiding during a pending transition cancels it and returning resumes only the requested scene',async()=>{
  const h=harness({deferred:true});await start(h);h.api.setExpeditionScene('boss');
  h.visible(false);h.resolveAll();await drain();h.frame();
  assert.equal(h.live().length,0);assert.equal(h.api.getAudioSnapshot().status,'background');
  assert.equal(h.api.getAudioSnapshot().wanted,true);
  h.visible(true);h.resolveAll();await drain();h.frame();
  assert.equal(h.live().length,2);assert.match(h.music()[0].src,/epic-boss-battle\.mp3$/);
  h.api.pauseExpeditionAudio();h.visible(false);h.visible(true);await drain();
  assert.equal(h.live().length,0);assert.equal(h.api.getAudioSnapshot().wanted,false);
});

test('mute applied during pending loads remains silent after success, with independent music and ambience volumes',async()=>{
  const h=harness({deferred:true});h.api.enableExpeditionAudio();h.api.setAudioMuted(true);h.resolveAll();await drain();h.frame();
  assert.equal(h.api.getAudioSnapshot().muted,true);assert.equal(h.audible().length,0);
  h.api.setAudioVolumes({master:.4,music:.3,ambient:.2,effects:.9});h.api.setAudioMuted(false);
  const music=h.music()[0],ambient=h.live().find(c=>c.src.includes('fireplace'));
  assert.ok(Math.abs(music.volume-.12)<1e-9);assert.ok(Math.abs(ambient.volume-.4*.2*h.catalogue.AUDIO_SCENES.camp.ambienceGain)<1e-9);
  h.api.setAudioVolumes({music:0});assert.equal(music.volume,0);assert.ok(ambient.volume>0);
  h.api.setAudioVolumes({master:NaN});assert.equal(h.audible().length,0);
});

test('a failed music load produces a recoverable error and retry cannot revive disposed old decks',async()=>{
  const h=harness({deferred:true});h.api.enableExpeditionAudio();const first=[...h.clips];
  first[0].reject();await drain();h.resolveAll();await drain();
  assert.equal(h.api.getAudioSnapshot().status,'error');assert.ok(h.api.getAudioSnapshot().error);assert.equal(h.live().length,0);
  h.api.retryExpeditionAudio();h.resolveAll();await drain();h.frame();
  assert.equal(h.api.getAudioSnapshot().status,'playing');assert.equal(h.api.getAudioSnapshot().error,null);assert.equal(h.live().length,2);
  assert.ok(first.every(c=>c.paused&&!c.src));
  first[0].emit('error');assert.equal(h.api.getAudioSnapshot().status,'playing');
});

test('manual full-track listening stays selected across scene changes until automatic mode is restored',async()=>{
  const h=harness();await start(h);h.api.selectSoundtrack('boss');await drain();h.frame();
  h.api.setExpeditionScene('explore');await drain();h.frame();
  assert.equal(h.api.getAudioSnapshot().mode,'manual');assert.equal(h.api.getAudioSnapshot().trackId,'boss');
  assert.match(h.music()[0].src,/epic-boss-battle\.mp3$/);
  h.api.followExpeditionScene();await drain();h.frame();
  assert.equal(h.api.getAudioSnapshot().mode,'scene');assert.equal(h.api.getAudioSnapshot().trackId,h.catalogue.AUDIO_SCENES.explore.track);assert.equal(h.live().length,2);
});

test('full-track seek clamps to its real duration and disabling repeat advances on completion',async()=>{
  const h=harness();await start(h);h.api.selectSoundtrack('camp');await drain();h.frame();h.api.seekSoundtrack(9999);
  assert.ok(Math.abs(h.api.getAudioSnapshot().currentTime-105.41)<1e-9);
  h.api.seekSoundtrack(-10);assert.equal(h.api.getAudioSnapshot().currentTime,0);
  h.api.setSoundtrackRepeat(false);const first=h.music()[0];assert.equal(first.loop,false);
  first.emit('ended');await drain();h.frame();
  assert.equal(h.api.getAudioSnapshot().trackId,'cave');assert.equal(h.music().length,1);assert.equal(first.src,'');
});


test('scene mode always loops its fixed regional song, including restored repeat-off preferences',async()=>{
  const h=harness({stored:{'dd-soundscape-v260':JSON.stringify({repeat:false})}});
  h.api.setExpeditionScene('trail_ruins');await start(h);
  const song=h.music()[0];assert.equal(song.loop,true);assert.equal(h.api.getAudioSnapshot().repeat,false);
  song.emit('ended');await drain();h.frame();
  assert.equal(h.api.getAudioSnapshot().trackId,h.catalogue.AUDIO_SCENES.trail_ruins.track);assert.equal(h.music().length,1);
  h.api.selectSoundtrack('trail');await drain();h.frame();const manual=h.music()[0];assert.equal(manual.loop,false);
  manual.emit('ended');await drain();h.frame();assert.equal(h.api.getAudioSnapshot().trackId,'mineshaft');
});

test('incoming load is prepared silently while the previous region keeps playing',async()=>{
  const h=harness({deferred:true});h.api.setExpeditionScene('mineshaft');await start(h);
  const before=h.music()[0],level=before.volume;before.currentTime=37;
  h.api.setExpeditionScene('trial_chamber');
  assert.equal(before.paused,false);assert.equal(before.volume,level);assert.equal(h.api.getAudioSnapshot().status,'loading');
  const next=h.music().find(c=>c!==before);assert.ok(next);assert.equal(next.volume,0);assert.equal(next.preload,'auto');
  h.resolveAll();await drain();h.frame(1400);
  const energy=before.volume**2+next.volume**2;assert.ok(Math.abs(energy-level**2)<1e-8,'equal-power midpoint has no volume hole');
  h.frame(1400);assert.equal(before.src,'');assert.equal(h.music().length,1);assert.equal(h.api.getAudioSnapshot().trackId,h.catalogue.AUDIO_SCENES.trial_chamber.track);
});

test('reversing direction during a crossfade reuses both loaded tracks without discontinuity',async()=>{
  const h=harness();h.api.setExpeditionScene('mineshaft');await start(h);
  h.api.setExpeditionScene('trial_chamber');await drain();h.frame(900);
  const before=h.music().map(c=>[c,c.volume]),count=h.clips.length;
  h.api.setExpeditionScene('mineshaft');await drain();h.frame(0);
  assert.equal(h.clips.length,count);
  for(const [clip,level]of before)assert.ok(Math.abs(clip.volume-level)<1e-8,'retarget preserves instantaneous gain');
  h.frame();assert.equal(h.music().length,1);assert.ok(h.music()[0].src.endsWith(h.catalogue.TRACK_BY_ID[h.catalogue.AUDIO_SCENES.mineshaft.track].file));
});

test('a third region waits for the current fade and rapid retargets stay bounded',async()=>{
  const h=harness();h.api.setExpeditionScene('mineshaft');await start(h);
  h.api.setExpeditionScene('trial_chamber');await drain();h.frame(600);
  const original=h.music().find(c=>c.src.endsWith(h.catalogue.TRACK_BY_ID[h.catalogue.AUDIO_SCENES.mineshaft.track].file)),level=original.volume;
  h.api.setExpeditionScene('stronghold');await drain();
  assert.equal(original.volume,level,'request does not chop off the outgoing voice');assert.equal(h.music().length,3);
  for(const scene of ['lush','deep','crystal','ancient_city','dungeon']){h.api.setExpeditionScene(scene);await drain();assert.ok(h.music().length<=3);}
  h.frame();h.frame();assert.equal(h.music().length,1);assert.ok(h.music()[0].src.endsWith(h.catalogue.TRACK_BY_ID[h.catalogue.AUDIO_SCENES.dungeon.track].file));
});

test('new-track network failure preserves the outgoing music and retry transitions successfully',async()=>{
  const h=harness({deferred:true});h.api.setExpeditionScene('crystal');await start(h);
  const region=h.music()[0];region.currentTime=24;
  h.api.setExpeditionScene('stronghold');const pending=h.music().find(c=>c!==region);pending.reject();await drain();
  assert.equal(region.paused,false);assert.ok(region.volume>0);assert.equal(h.api.getAudioSnapshot().activeTrackId,h.catalogue.AUDIO_SCENES.crystal.track);assert.ok(h.api.getAudioSnapshot().error);
  h.api.retryExpeditionAudio();h.resolveAll();await drain();h.frame();
  assert.equal(h.api.getAudioSnapshot().activeTrackId,h.catalogue.AUDIO_SCENES.stronghold.track);assert.equal(h.api.getAudioSnapshot().error,null);assert.equal(h.music().length,1);
});

test('returning from a monster encounter resumes the regional composition instead of its intro',async()=>{
  const h=harness();h.api.setExpeditionScene('mineshaft');await start(h);
  h.music()[0].currentTime=38.25;
  h.api.setExpeditionScene('danger');await drain();h.frame();assert.equal(h.api.getAudioSnapshot().trackId,'battle');
  h.api.setExpeditionScene('mineshaft');await drain();h.frame();
  assert.equal(h.music().length,1);assert.equal(h.music()[0].currentTime,38.25);assert.equal(h.api.getAudioSnapshot().currentTime,38.25);
});

test('retrying an environmental failure leaves healthy music and its playback position intact',async()=>{
  const h=harness();h.api.setExpeditionScene('lush');await start(h);
  const music=h.music()[0],calls=music.playCalls;music.currentTime=47;
  const environment=h.live().find(c=>c.src.includes('forgotten-tombs'));environment.emit('error');
  assert.ok(h.api.getAudioSnapshot().ambientError);assert.equal(h.api.getAudioSnapshot().error,null);
  h.api.retryExpeditionAudio();await drain();h.frame();
  assert.equal(h.music()[0],music);assert.equal(music.playCalls,calls);assert.equal(music.currentTime,47);
  assert.equal(h.api.getAudioSnapshot().ambientError,null);assert.equal(h.live().length,2);
});

test('route provider clears stale combat on reference pages and preserves live game/guide ownership',()=>{
  const h=harness(),effects=[];let pathname='/structures';
  const code=ts.transpileModule(readFileSync(new URL('../components/audio/SoundProvider.tsx',import.meta.url),'utf8'),{compilerOptions:{target:ts.ScriptTarget.ES2022,module:ts.ModuleKind.CommonJS,jsx:ts.JsxEmit.ReactJSX}}).outputText;
  const react={createContext:()=>({Provider:'provider'}),useContext:()=>null,useEffect:fn=>effects.push(fn),useMemo:fn=>fn(),useRef:current=>({current}),useSyncExternalStore:(_subscribe,getSnapshot)=>getSnapshot()};
  const scope={exports:{},require(name){
    if(name==='react')return react;
    if(name==='react/jsx-runtime')return {jsx:(type,props)=>({type,props})};
    if(name==='next/navigation')return {usePathname:()=>pathname};
    if(name==='@/lib/audio-manager')return h.api;
    if(name==='@/app/soundtrack.css')return {};
    throw new Error(`Unexpected dependency: ${name}`);
  }};
  vm.createContext(scope);new vm.Script(code).runInContext(scope);
  const visit=path=>{pathname=path;scope.exports.SoundProvider({children:null});for(const effect of effects.splice(0))effect();};
  for(const path of ['/structures','/atlas','/rules','/versions','/downloads','/music']){
    h.api.setExpeditionScene('boss');visit(path);assert.equal(h.api.getAudioSnapshot().scene,'archive',path);
  }
  h.api.setExpeditionScene('danger');visit('/');assert.equal(h.api.getAudioSnapshot().scene,'camp');
  for(const path of ['/play','/guide']){
    h.api.setExpeditionScene('stronghold');visit(path);assert.equal(h.api.getAudioSnapshot().scene,'stronghold',`${path} keeps its component-owned scene`);
  }
  assert.equal(h.clips.length,0,'route navigation alone never unlocks or starts audio');
});


test('asynchronous native seek retains the requested slider position until media confirms it',async()=>{
  const h=harness({delayedSeek:true});h.api.setExpeditionScene('crystal');await start(h);h.api.pauseExpeditionAudio();
  const song=h.clips.find(c=>c.src.endsWith(h.catalogue.TRACK_BY_ID[h.catalogue.AUDIO_SCENES.crystal.track].file));
  h.api.seekSoundtrack(35);
  assert.equal(song.currentTime,0,'native getter still returns its previous position during async seek');
  assert.equal(h.api.getAudioSnapshot().currentTime,35,'controlled slider reflects the request, not stale media time');
  assert.equal(h.api.getAudioSnapshot().seeking,true);song.emit('timeupdate');
  assert.equal(h.api.getAudioSnapshot().currentTime,35,'stale timeupdate cannot reset the thumb');
  song.completeSeek();
  assert.equal(song.currentTime,35);assert.equal(song.paused,true);assert.equal(h.api.getAudioSnapshot().currentTime,35);assert.equal(h.api.getAudioSnapshot().seeking,false);
  h.api.enableExpeditionAudio();await drain();assert.equal(song.currentTime,35);assert.equal(song.paused,false);
  h.api.pauseExpeditionAudio();
});

test('a later scrub supersedes an earlier pending seek and preserves the newest target across pause',async()=>{
  const h=harness({delayedSeek:true});await start(h);const song=h.music()[0];
  h.api.seekSoundtrack(20);h.api.seekSoundtrack(63);song.completeSeek(20);
  assert.equal(h.api.getAudioSnapshot().currentTime,63);assert.equal(song.seekRequest,63,'stale seek completion reapplies latest target');
  h.api.pauseExpeditionAudio();song.completeSeek();
  assert.equal(h.api.getAudioSnapshot().currentTime,63);assert.equal(h.api.getAudioSnapshot().seeking,false);assert.equal(song.paused,true);
});

test('seeking before metadata is ready waits for the actual media duration',async()=>{
  const h=harness({delayedSeek:true});await start(h);const song=h.music()[0];
  song.duration=NaN;h.api.seekSoundtrack(50);assert.equal(h.api.getAudioSnapshot().currentTime,50);assert.equal(song.seekRequest,null);
  song.duration=h.catalogue.TRACK_BY_ID[h.api.getAudioSnapshot().trackId].duration;song.emit('loadedmetadata');
  assert.equal(song.seekRequest,50);song.completeSeek();assert.equal(h.api.getAudioSnapshot().currentTime,50);h.api.pauseExpeditionAudio();
});


test('a non-seekable static host uses a real Blob-backed position while preserving pause and resume',async()=>{
  const h=harness({nativeUnseekable:true});h.api.setExpeditionScene('crystal');await start(h);h.api.pauseExpeditionAudio();
  const previous=h.clips.find(c=>c.src.endsWith(h.catalogue.TRACK_BY_ID[h.catalogue.AUDIO_SCENES.crystal.track].file));
  h.api.seekSoundtrack(45);await drain();
  const replacement=h.clips.find(c=>c.src.startsWith('blob:'));
  assert.ok(replacement);assert.equal(replacement.currentTime,45);assert.equal(replacement.paused,true);
  assert.equal(h.api.getAudioSnapshot().currentTime,45);assert.equal(h.api.getAudioSnapshot().seeking,false);assert.equal(previous.src,'');
  h.api.enableExpeditionAudio();await drain();h.frame();assert.equal(replacement.paused,false);assert.equal(replacement.currentTime,45);
  h.api.setExpeditionScene('camp');await drain();h.frame();assert.equal(h.blobUrls.size,0);assert.equal(h.revokedUrls.length,1);
});

test('Blob preparation keeps the audible deck intact, reuses its fetch and honours a pause before completion',async()=>{
  const h=harness({nativeUnseekable:true,deferredFetch:true});h.api.setExpeditionScene('crystal');await start(h);
  const previous=h.music()[0],gain=previous.volume;
  h.api.seekSoundtrack(30);h.api.seekSoundtrack(49);
  assert.equal(h.fetches.length,1);assert.equal(previous.paused,false);assert.equal(previous.volume,gain);assert.equal(previous.currentTime,0);
  h.api.pauseExpeditionAudio();h.resolveFetches();await drain();
  const replacement=h.clips.find(c=>c.src.startsWith('blob:'));
  assert.equal(replacement.currentTime,49);assert.equal(replacement.paused,true);assert.equal(h.api.getAudioSnapshot().wanted,false);assert.equal(h.api.getAudioSnapshot().seeking,false);
  h.api.setExpeditionScene('camp');assert.equal(h.blobUrls.size,0);
});

test('returning-region offsets are prepared in a Blob before the previous song starts fading',async()=>{
  const h=harness({nativeUnseekable:true,deferredFetch:true});h.api.setExpeditionScene('crystal');await start(h);
  h.music()[0]._currentTime=38.25;h.api.setExpeditionScene('danger');await drain();h.frame();
  const battle=h.music()[0],gain=battle.volume;
  h.api.setExpeditionScene('crystal');await drain();
  assert.equal(h.fetches.length,1);assert.equal(battle.volume,gain);assert.equal(battle.paused,false);assert.equal(h.api.getAudioSnapshot().status,'loading');
  h.resolveFetches();await drain();h.frame();
  assert.equal(h.music().length,1);assert.ok(h.music()[0].src.startsWith('blob:'));assert.equal(h.music()[0].currentTime,38.25);assert.equal(h.api.getAudioSnapshot().seeking,false);
  h.api.pauseExpeditionAudio();h.api.setExpeditionScene('camp');assert.equal(h.blobUrls.size,0);
});

test('leaving a track aborts its obsolete Blob download and never revives it',async()=>{
  const h=harness({nativeUnseekable:true,deferredFetch:true});h.api.setExpeditionScene('crystal');await start(h);
  h.api.seekSoundtrack(45);h.api.setExpeditionScene('danger');await drain();h.frame();
  assert.equal(h.fetches[0].signal.aborted,true);h.resolveFetches();await drain();
  assert.equal(h.blobUrls.size,0);assert.equal(h.api.getAudioSnapshot().trackId,'battle');assert.equal(h.music().length,1);h.api.pauseExpeditionAudio();
});

test('bad status or MIME on the Blob fallback preserves the original and exposes a recoverable seek error',async()=>{
  for(const options of [{fetchStatus:503},{fetchType:'text/html'}]){
    const h=harness({nativeUnseekable:true,...options});h.api.setExpeditionScene('crystal');await start(h);const original=h.music()[0];
    h.api.seekSoundtrack(45);await drain();
    assert.equal(original.paused,false);assert.ok(original.volume>0);assert.ok(h.api.getAudioSnapshot().error);assert.equal(h.api.getAudioSnapshot().seeking,false);assert.equal(h.blobUrls.size,0);h.api.pauseExpeditionAudio();
  }
});


test('Blob fetch timeout aborts the request after fifteen seconds and keeps the original playable',async()=>{
  const h=harness({nativeUnseekable:true,deferredFetch:true});h.api.setExpeditionScene('crystal');await start(h);const original=h.music()[0];
  h.api.seekSoundtrack(45);h.fireTimeout(15000);await drain();
  assert.equal(h.fetches[0].signal.aborted,true);assert.equal(original.paused,false);assert.ok(original.volume>0);
  assert.match(h.api.getAudioSnapshot().error,/超时/);assert.equal(h.api.getAudioSnapshot().seeking,false);assert.equal(h.blobUrls.size,0);h.api.pauseExpeditionAudio();
});

test('completing a Blob preparation while hidden cannot start playback and visible resume keeps the offset',async()=>{
  const h=harness({nativeUnseekable:true,deferredFetch:true});h.api.setExpeditionScene('crystal');await start(h);
  h.api.seekSoundtrack(45);h.visible(false);h.resolveFetches();await drain();
  const replacement=h.clips.find(c=>c.src.startsWith('blob:'));
  assert.equal(replacement.currentTime,45);assert.equal(replacement.paused,true);assert.equal(h.api.getAudioSnapshot().status,'background');assert.equal(h.live().length,0);
  h.visible(true);await drain();h.frame();assert.equal(replacement.currentTime,45);assert.equal(replacement.paused,false);assert.equal(h.api.getAudioSnapshot().status,'playing');
  h.api.pauseExpeditionAudio();h.api.setExpeditionScene('camp');assert.equal(h.blobUrls.size,0);
});


test('initial camp uses its C418 track and real album duration before any route effect',async()=>{
  const h=harness(),initial=h.api.getAudioSnapshot();
  assert.equal(initial.trackId,'c418-beta-beginning-2');
  assert.equal(initial.duration,h.catalogue.TRACK_BY_ID[initial.trackId].duration);
  assert.equal(h.clips.length,0);await start(h);
  assert.ok(h.music()[0].src.endsWith('c418-beta/c418-beta-beginning-2.mp3'));
  assert.equal(h.music()[0].loop,true);h.api.pauseExpeditionAudio();
});

test('all thirty C418 tracks are playable choices in the shared manager without multiplying media',async()=>{
  const h=harness();await start(h);
  for(const track of h.catalogue.C418_BETA_TRACKS){
    h.api.selectSoundtrack(track.id);await drain();h.frame();
    const state=h.api.getAudioSnapshot();
    assert.equal(state.trackId,track.id);assert.equal(state.mode,'manual');
    assert.equal(state.duration,track.duration);assert.equal(h.music().length,1);
    assert.ok(h.music()[0].src.endsWith(track.file));
    h.api.seekSoundtrack(track.duration-12);
    assert.ok(Math.abs(h.api.getAudioSnapshot().currentTime-(track.duration-12))<.01);
  }
  h.api.followExpeditionScene();await drain();h.frame();
  assert.equal(h.api.getAudioSnapshot().trackId,h.catalogue.AUDIO_SCENES.camp.track);
  h.api.pauseExpeditionAudio();assert.equal(h.live().length,0);
});
