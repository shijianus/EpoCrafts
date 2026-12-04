'use client';

export type MinecraftSound = 'mine'|'danger'|'creeper'|'water'|'lava'|'sculk'|'torch'|'success'|'attack'|'amethyst'|'crystal'|'minecart'|'trial'|'breeze'|'bogged'|'eye'|'portal'|'enchant'|'chest'|'cave'|'tuff'|'copper'|'calcite'|'debris'|'ignite'|'fill'|'pour'|'cargo'|'place'|'pickup'|'step';
export type MinecraftSoundOptions = {volume?:number;pan?:number;pitch?:number;material?:string;bus?:'effects'|'ambient'};
export type MinecraftVolumes = {master:number;ambient:number;effects:number};
export type MinecraftAmbience = {regionId:string;dimension?:string;biome?:string;structure?:string;water?:boolean;lava?:boolean;movingCart?:boolean;locked?:boolean;theme?:string;seed?:number};
type Voice = AudioBufferSourceNode|OscillatorNode;
const FILES:Partial<Record<MinecraftSound,string>>={mine:'stone-break',danger:'explosion',creeper:'creeper-fuse',water:'water',lava:'lava',sculk:'sculk-sensor',torch:'torch-place',success:'item-pickup',attack:'attack',amethyst:'amethyst-harvest',crystal:'amethyst-resonate',minecart:'minecart-roll',trial:'trial-ambient',breeze:'breeze-charge',bogged:'bogged-ambient',eye:'portal-eye',portal:'portal-open',enchant:'enchant-table',chest:'chest-open',cave:'cave-air',tuff:'tuff-break',copper:'copper-break',calcite:'calcite-break',debris:'debris-break',place:'stone-break',pickup:'item-pickup'};
const DEFAULT_VOLUME:Record<MinecraftSound,number>={mine:.32,danger:.38,creeper:.38,water:.27,lava:.22,sculk:.3,torch:.31,success:.3,attack:.34,amethyst:.31,crystal:.23,minecart:.15,trial:.17,breeze:.28,bogged:.2,eye:.31,portal:.29,enchant:.29,chest:.28,cave:.12,tuff:.3,copper:.29,calcite:.3,debris:.31,ignite:.26,fill:.22,pour:.2,cargo:.2,place:.24,pickup:.24,step:.23};
const MATERIAL_FILES:Record<string,string>={tuff:'tuff-break',tuff_bricks:'tuff-break',chiseled_tuff:'tuff-break',copper_block:'copper-break',copper_grate:'copper-break',calcite:'calcite-break',amethyst:'amethyst-harvest',amethyst_block:'amethyst-harvest',amethyst_cluster:'amethyst-harvest',ancient_debris:'debris-break',oak_planks:'torch-place',oak_log:'torch-place'};
const volumes:MinecraftVolumes={master:.85,ambient:.55,effects:1};
const buffers=new Map<string,Promise<AudioBuffer>>(),fallbacks=new Map<string,HTMLAudioElement>(),activeClips=new Map<HTMLAudioElement,{volume:number;bus:'effects'|'ambient'}>(),lastPlayed=new Map<string,number>();
const voices=new Map<Voice,()=>void>(),ambientVoices=new Set<Voice>(),continuousVoices=new Map<Voice,()=>void>();
const MAX_VOICES=12;
let context:AudioContext|null=null,master:GainNode|null=null,effects:GainNode|null=null,ambient:GainNode|null=null,resuming:Promise<void>|null=null;
let roomReverb:ConvolverNode|null=null,roomWet:GainNode|null=null;
let audioEpoch=0,gestureUnlocked=false,ambienceProfile:MinecraftAmbience|null=null,ambienceKey='',ambienceEpoch=0,ambienceOwner=0,ambienceStarted=false,ambienceTimer:ReturnType<typeof setTimeout>|null=null;
const clamp=(value:number)=>Math.max(0,Math.min(1,Number.isFinite(value)?value:0));
const visible=()=>typeof document==='undefined'||document.visibilityState!=='hidden';
const hash=(value:string)=>[...value].reduce((n,c)=>Math.imul(n^c.charCodeAt(0),16777619)>>>0,2166136261);
function audioContext(){
 if(typeof window==='undefined'||!gestureUnlocked)return null;
 if(!context){
  const Constructor=window.AudioContext||(window as unknown as {webkitAudioContext?:typeof AudioContext}).webkitAudioContext;
  if(!Constructor)return null;
  context=new Constructor();master=context.createGain();effects=context.createGain();ambient=context.createGain();
  master.gain.value=volumes.master;effects.gain.value=volumes.effects;ambient.gain.value=volumes.ambient;
  effects.connect(master);ambient.connect(master);master.connect(context.destination);
  // Short diffuse reflections keep stone actions spatial without masking warning cues.
  if(typeof context.createConvolver==='function'){
   roomReverb=context.createConvolver();roomWet=context.createGain();roomWet.gain.value=0;
   const impulse=context.createBuffer(2,Math.floor(context.sampleRate*1.35),context.sampleRate);let seed=260;
   for(let channel=0;channel<2;channel++){const data=impulse.getChannelData(channel);for(let i=0;i<data.length;i++){seed=(Math.imul(seed,1664525)+1013904223)>>>0;data[i]=((seed/4294967296)*2-1)*Math.pow(1-i/data.length,3.8)*.28;}}
   roomReverb.buffer=impulse;effects.connect(roomReverb);roomReverb.connect(roomWet);roomWet.connect(master);
  }
 }
 return context;
}
/** Stored preferences never start audio. Call this from a player click or key. */
export function unlockMinecraftAudio(){
 if(typeof window==='undefined')return false;
 gestureUnlocked=true;
 try{
  const ctx=audioContext();if(!ctx)return false;
  if(ctx.state==='suspended'){
   if(!resuming)resuming=ctx.resume().then(()=>{startAmbience();}).catch(()=>{}).finally(()=>{resuming=null;});
  }else startAmbience();
  return true;
 }catch{return false;}
}
/** Three independent saved preferences apply to samples, synthesis and fallback audio. */
export function setMinecraftVolumes(next:Partial<MinecraftVolumes>){
 for(const key of ['master','ambient','effects'] as const)if(typeof next[key]==='number')volumes[key]=clamp(next[key]!);
 if(context){master?.gain.setTargetAtTime(volumes.master,context.currentTime,.06);effects?.gain.setTargetAtTime(volumes.effects,context.currentTime,.06);ambient?.gain.setTargetAtTime(volumes.ambient,context.currentTime,.06);}
 for(const [clip,meta]of activeClips)clip.volume=clamp(meta.volume*volumes.master*volumes[meta.bus]);
 if(!volumes.master||!volumes.ambient)stopContinuous();else startAmbience();
}
/** Compatibility with the previous single slider; other bus preferences are retained. */
export function setMinecraftVolume(value:number){setMinecraftVolumes({master:value});}
const sampleUrl=(file:string)=>file.startsWith('footstep-')?`/assets/soundtrack/${file}.wav`:`/assets/minecraft/audio/${file}.ogg`;
function loadBuffer(ctx:AudioContext,file:string){
 let promise=buffers.get(file);
 if(!promise){promise=fetch(sampleUrl(file)).then(r=>{if(!r.ok)throw new Error('sound unavailable');return r.arrayBuffer();}).then(bytes=>ctx.decodeAudioData(bytes)).catch(e=>{buffers.delete(file);throw e;});buffers.set(file,promise);}
 return promise;
}
function fallback(file:string,kind:MinecraftSound,options:MinecraftSoundOptions){
 if(!gestureUnlocked||!visible()||options.bus==='ambient'||!volumes.master||!volumes.effects||typeof Audio==='undefined')return;
 const level=clamp(options.volume??DEFAULT_VOLUME[kind]);if(!level)return;
 let original=fallbacks.get(file);
 if(!original){original=new Audio(sampleUrl(file));original.preload='auto';fallbacks.set(file,original);}
 const clip=original.paused?original:original.cloneNode(true) as HTMLAudioElement,meta={volume:level,bus:'effects' as const};
 clip.volume=clamp(level*volumes.master*volumes.effects);clip.playbackRate=Math.min(1.8,Math.max(.65,options.pitch??1));clip.loop=false;clip.currentTime=0;
 activeClips.set(clip,meta);
 clip.onended=()=>{if(activeClips.get(clip)===meta)activeClips.delete(clip);};
 while(activeClips.size>MAX_VOICES){const oldest=activeClips.keys().next().value!;oldest.pause();oldest.currentTime=0;activeClips.delete(oldest);}
 void clip.play().catch(()=>{if(activeClips.get(clip)===meta)activeClips.delete(clip);});
}
function stopVoice(source:Voice,collection:Map<Voice,()=>void>){
 try{source.stop();}catch{}collection.get(source)?.();
}
function track(source:Voice,cleanup:()=>void,bus:'effects'|'ambient'='effects'){
 const release=()=>{if(!voices.delete(source))return;ambientVoices.delete(source);source.disconnect();cleanup();};
 voices.set(source,release);if(bus==='ambient')ambientVoices.add(source);source.onended=release;
 while(voices.size>MAX_VOICES)stopVoice(voices.keys().next().value!,voices);
}
function trackContinuous(source:Voice,cleanup:()=>void){
 const release=()=>{if(!continuousVoices.delete(source))return;source.disconnect();cleanup();};
 continuousVoices.set(source,release);source.onended=release;
}
function stopContinuous(){
 ambienceEpoch++;ambienceStarted=false;
 if(ambienceTimer!==null){clearTimeout(ambienceTimer);ambienceTimer=null;}
 for(const source of [...continuousVoices.keys()])stopVoice(source,continuousVoices);
 for(const source of [...ambientVoices])stopVoice(source,voices);
}
export function stopMinecraftSounds(){
 audioEpoch++;ambienceOwner++;ambienceProfile=null;ambienceKey='';stopContinuous();
 for(const source of [...voices.keys()])stopVoice(source,voices);
 for(const clip of activeClips.keys()){clip.pause();clip.currentTime=0;}activeClips.clear();
 lastPlayed.clear();
}
function output(ctx:AudioContext,level:number,options:MinecraftSoundOptions){
 const gain=ctx.createGain(),pan=ctx.createStereoPanner();gain.gain.value=clamp(level);pan.pan.value=Math.max(-.85,Math.min(.85,options.pan||0));
 gain.connect(pan);pan.connect(options.bus==='ambient'?ambient!:effects!);return {gain,pan};
}
/** Four short interaction cues supplement the unmodified original sample library. */
function synthCue(ctx:AudioContext,kind:MinecraftSound,options:MinecraftSoundOptions){
 const t=ctx.currentTime,level=clamp(options.volume??DEFAULT_VOLUME[kind]),out=output(ctx,0,options),bus=options.bus||'effects';
 const duration=kind==='ignite'?.28:kind==='pour'?.65:kind==='fill'?.4:.23;
 out.gain.gain.setValueAtTime(0,t);out.gain.gain.linearRampToValueAtTime(level,t+.014);out.gain.gain.exponentialRampToValueAtTime(.001,t+duration);
 if(kind==='ignite'||kind==='pour'){
  const noise=ctx.createBuffer(1,Math.ceil(ctx.sampleRate*duration),ctx.sampleRate),data=noise.getChannelData(0);let smooth=0;
  for(let i=0;i<data.length;i++){smooth=.72*smooth+.28*(Math.random()*2-1);data[i]=kind==='ignite'?(Math.random()*2-1)*(i%180<38?1:.2):smooth;}
  const source=ctx.createBufferSource(),filter=ctx.createBiquadFilter();source.buffer=noise;filter.type=kind==='ignite'?'highpass':'bandpass';filter.frequency.value=kind==='ignite'?3100:900;filter.Q.value=.7;
  source.connect(filter);filter.connect(out.gain);track(source,()=>{filter.disconnect();out.gain.disconnect();out.pan.disconnect();},bus);source.start(t);source.stop(t+duration);
 }else{
  const oscillator=ctx.createOscillator();oscillator.type=kind==='cargo'?'triangle':'sine';oscillator.frequency.setValueAtTime(kind==='cargo'?620:780,t);oscillator.frequency.exponentialRampToValueAtTime(kind==='cargo'?340:180,t+duration);
  oscillator.connect(out.gain);track(oscillator,()=>{out.gain.disconnect();out.pan.disconnect();},bus);oscillator.start(t);oscillator.stop(t+duration);
 }
}
/** Samples and synthesis share cancellation boundaries and independent output buses. */
export function playMinecraftSound(kind:MinecraftSound,options:MinecraftSoundOptions={}){
 if(typeof window==='undefined'||!visible())return;
 if(!gestureUnlocked&&typeof navigator!=='undefined'&&navigator.userActivation?.isActive)unlockMinecraftAudio();
 const bus=options.bus||'effects';if(!gestureUnlocked||!volumes.master||!volumes[bus]||clamp(options.volume??DEFAULT_VOLUME[kind])===0)return;
 const epoch=audioEpoch,ambientEpoch=ambienceEpoch,now=performance.now(),key=`${bus}:${kind}`;
 if(now-(lastPlayed.get(key)??-1000)<(kind==='success'?95:kind==='mine'?55:35))return;lastPlayed.set(key,now);
 const file=kind==='step'?`footstep-0${1+Math.floor(Math.random()*3)}`:(['mine','place'].includes(kind)&&options.material?MATERIAL_FILES[options.material]:undefined)||FILES[kind];
 const current=()=>epoch===audioEpoch&&visible()&&volumes.master>0&&volumes[bus]>0&&(bus!=='ambient'||ambientEpoch===ambienceEpoch);
 try{
  const ctx=audioContext();if(!ctx){if(file&&current())fallback(file,kind,options);return;}
  const play=()=>{
   if(!current()||ctx.state!=='running'||!master)return;
   if(['ignite','pour','fill','cargo'].includes(kind)){synthCue(ctx,kind,options);return;}if(!file)return;
   void loadBuffer(ctx,file).then(buffer=>{
    if(!current()||ctx.state!=='running')return;
    const source=ctx.createBufferSource();source.buffer=buffer;
    const soft=options.material&&['sand','red_sand','dirt','moss'].includes(options.material),hard=options.material&&['deepslate','obsidian','basalt'].includes(options.material);
    const base=soft?1.12:hard?.82:1,variation=kind==='mine'||kind==='attack'||kind==='step'?.94+Math.random()*.12:1;
    source.playbackRate.value=Math.max(.6,Math.min(1.8,options.pitch??base*variation));const out=output(ctx,options.volume??DEFAULT_VOLUME[kind],options);
    source.connect(out.gain);track(source,()=>{out.gain.disconnect();out.pan.disconnect();},bus);source.start();
   }).catch(()=>{if(current())fallback(file,kind,options);});
  };
  if(ctx.state==='running')play();else if(resuming)void resuming.then(play);
 }catch{if(file&&current())fallback(file,kind,options);}
}
function themeFor(profile:MinecraftAmbience){
 if(profile.theme)return profile.theme;
 if(profile.dimension==='end')return 'end';
 if(profile.dimension==='nether')return ({warped_forest:'warped',soul_sand_valley:'soul',basalt_deltas:'basalt',crimson_forest:'crimson'} as Record<string,string>)[profile.biome||'']||'nether';
 return ({mineshaft:'mine',amethyst_geode:'geode',trial_chamber:'trial',stronghold:'stronghold',ancient_city:'ancient'} as Record<string,string>)[profile.structure||'']||({lush_caves:'lush',dripstone_caves:'dripstone',deep_dark:'ancient'} as Record<string,string>)[profile.biome||'']||'cave';
}
/** One owner, one loop set and one timer. Identical polling never stacks ambience. */
export function setMinecraftAmbience(profile:MinecraftAmbience|null){
 ambienceOwner++;
 const next=profile?{regionId:profile.regionId,dimension:profile.dimension,biome:profile.biome,structure:profile.structure,water:!!profile.water,lava:!!profile.lava,movingCart:!!profile.movingCart,locked:!!profile.locked,theme:themeFor(profile),seed:profile.seed??hash(profile.regionId)}:null;
 const key=next?JSON.stringify(next):'';
 if(key!==ambienceKey){stopContinuous();ambienceProfile=next;ambienceKey=key;}
 if(!visible()){if(ambienceStarted)stopContinuous();return;}
 if(roomWet&&context)roomWet.gain.setTargetAtTime(next?(next.structure==='amethyst_geode'?.2:next.dimension==='end'?.18:.11):0,context.currentTime,.2);
 if(next)startAmbience();
}
/** Compatibility for scene components; cleanup cannot silence a newer scene owner. */
export function startMinecraftAmbience(theme:string,seed=1,profile:Partial<MinecraftAmbience>={}){
 setMinecraftAmbience({regionId:`${theme}:${seed}`,...profile,theme,seed});
 const owner=ambienceOwner;
 return()=>{if(owner===ambienceOwner)setMinecraftAmbience(null);};
}
function startAmbience(){
 if(ambienceStarted||!ambienceProfile||!gestureUnlocked||!visible()||!volumes.master||!volumes.ambient)return;
 const ctx=context;if(!ctx||ctx.state!=='running'||!ambient)return;
 const profile=ambienceProfile,theme=themeFor(profile),epoch=ambienceEpoch;ambienceStarted=true;
 let state=(profile.seed??hash(profile.regionId))>>>0||1;
 const random=()=>{state=(Math.imul(state,1664525)+1013904223)>>>0;return state/4294967296;};
 const nether=profile.dimension==='nether'||['nether','warped','crimson','basalt','soul'].includes(theme);
 const noise=ctx.createBuffer(1,ctx.sampleRate*4,ctx.sampleRate),data=noise.getChannelData(0);let slow=0;
 for(let i=0;i<data.length;i++){slow=.97*slow+.03*(random()*2-1);data[i]=slow;}
 const source=ctx.createBufferSource(),filter=ctx.createBiquadFilter(),gain=ctx.createGain();source.buffer=noise;source.loop=true;
 filter.type='lowpass';filter.frequency.value=theme==='soul'?220:theme==='warped'?900:nether?480:theme==='end'?170:theme==='lush'?1300:theme==='deep'?390:750;filter.Q.value=.7;
 gain.gain.value=0;gain.gain.setTargetAtTime(nether?.085:theme==='ancient'?.032:.055,ctx.currentTime,.8);
 source.connect(filter);filter.connect(gain);gain.connect(ambient);trackContinuous(source,()=>{filter.disconnect();gain.disconnect();});source.start();
 if(theme==='end'||profile.locked)for(const frequency of profile.locked?[42,63]:[87.3,130.8]){
  const oscillator=ctx.createOscillator(),tone=ctx.createGain();oscillator.type='sine';oscillator.frequency.value=frequency;tone.gain.value=0;tone.gain.setTargetAtTime(profile.locked?.008:.006,ctx.currentTime,1.2);
  oscillator.connect(tone);tone.connect(ambient);trackContinuous(oscillator,()=>tone.disconnect());oscillator.start();
 }
 const sounds:Record<string,MinecraftSound[]>={lush:['water','cave'],dripstone:['water','calcite','cave'],mine:['cave','torch'],geode:['crystal','crystal','cave'],trial:['trial','breeze','cave'],stronghold:['cave','enchant'],ancient:['sculk','cave'],nether:['lava','cave'],warped:['cave','crystal'],soul:['cave','sculk'],crimson:['lava','cave'],basalt:['lava','cave'],end:['crystal','cave'],cave:['cave'],deep:['cave']};
 const choices=[...(sounds[theme]||sounds.cave)];if(profile.water)choices.push('water');if(profile.lava)choices.push('lava');if(profile.locked)choices.push('sculk');
 let distantIn=1800+random()*3000,delay=profile.movingCart?600:distantIn;
 const cue=()=>{
  ambienceTimer=null;
  if(epoch!==ambienceEpoch||!ambienceProfile)return;
  if(!visible()){stopContinuous();return;}
  distantIn-=delay;
  if(distantIn<=0){const kind=choices[Math.floor(random()*choices.length)];playMinecraftSound(kind,{volume:kind==='lava'?.09:kind==='cave'?.065:.085,pan:random()*1.3-.65,pitch:.8+random()*.28,bus:'ambient'});distantIn=8500+random()*11000;}
  if(profile.movingCart)playMinecraftSound('minecart',{volume:.16,pan:random()*.8-.4,pitch:.92+random()*.08,bus:'ambient'});
  delay=profile.movingCart?Math.min(2100,distantIn):distantIn;ambienceTimer=setTimeout(cue,delay);
 };
 ambienceTimer=setTimeout(cue,delay);
}
