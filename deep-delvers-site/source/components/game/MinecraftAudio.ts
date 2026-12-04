'use client';

export type MinecraftSound = 'mine'|'danger'|'creeper'|'water'|'lava'|'sculk'|'torch'|'success'|'attack'|'amethyst'|'crystal'|'minecart'|'trial'|'breeze'|'bogged'|'eye'|'portal'|'enchant'|'chest'|'cave'|'tuff'|'copper'|'calcite'|'debris';
export type MinecraftSoundOptions = {volume?:number;pan?:number;pitch?:number;material?:string;bus?:'effects'|'ambient'};
export type MinecraftVolumes = {master:number;ambient:number;effects:number};
export type MinecraftAmbience = {regionId:string;dimension?:string;biome?:string;structure?:string;water?:boolean;lava?:boolean;movingCart?:boolean;locked?:boolean;depth?:number};
const FILES:Record<MinecraftSound,string>={mine:'stone-break',danger:'explosion',creeper:'creeper-fuse',water:'water',lava:'lava',sculk:'sculk-sensor',torch:'torch-place',success:'item-pickup',attack:'attack',amethyst:'amethyst-harvest',crystal:'amethyst-resonate',minecart:'minecart-roll',trial:'trial-ambient',breeze:'breeze-charge',bogged:'bogged-ambient',eye:'portal-eye',portal:'portal-open',enchant:'enchant-table',chest:'chest-open',cave:'cave-air',tuff:'tuff-break',copper:'copper-break',calcite:'calcite-break',debris:'debris-break'};
const DEFAULT_VOLUME:Record<MinecraftSound,number>={mine:.32,danger:.38,creeper:.38,water:.27,lava:.22,sculk:.3,torch:.31,success:.3,attack:.34,amethyst:.31,crystal:.23,minecart:.15,trial:.17,breeze:.28,bogged:.2,eye:.31,portal:.29,enchant:.29,chest:.28,cave:.12,tuff:.3,copper:.29,calcite:.3,debris:.31};
const MATERIAL_FILES:Record<string,string>={tuff:'tuff-break',tuff_bricks:'tuff-break',chiseled_tuff:'tuff-break',copper_block:'copper-break',copper_grate:'copper-break',calcite:'calcite-break',amethyst:'amethyst-harvest',amethyst_block:'amethyst-harvest',amethyst_cluster:'amethyst-harvest',ancient_debris:'debris-break',oak_planks:'torch-place',oak_log:'torch-place'};
const buffers=new Map<string,Promise<AudioBuffer>>(),fallbacks=new Map<string,HTMLAudioElement>(),fallbackVoices=new Map<HTMLAudioElement,{volume:number;bus:'effects'|'ambient'}>(),lastPlayed=new Map<string,number>();
const volumes:MinecraftVolumes={master:.85,ambient:.55,effects:1};
let context:AudioContext|null=null,master:GainNode|null=null,effects:GainNode|null=null,ambient:GainNode|null=null,audioEpoch=0,gestureUnlocked=false;
const voices=new Set<AudioBufferSourceNode>(),ambientVoices=new Set<AudioBufferSourceNode>();
let ambienceProfile:MinecraftAmbience|null=null,ambienceKey='',ambienceEpoch=0,ambienceTimer:ReturnType<typeof setTimeout>|null=null,ambienceStarted=false;
const continuousVoices=new Set<AudioBufferSourceNode|OscillatorNode>();
const continuousGains=new Set<GainNode>();
type AmbientProfile={bed?:MinecraftSound;bedVolume:number;cutoff:number;wind:number;cues:MinecraftSound[];gap:[number,number]};
const AMBIENCE_PROFILES:Record<string,AmbientProfile>={
 stone:{bedVolume:0,cutoff:520,wind:.025,cues:['cave'],gap:[16000,27000]},
 lush_caves:{bed:'water',bedVolume:.035,cutoff:1250,wind:.012,cues:['water','cave'],gap:[9000,18000]},
 dripstone_caves:{bed:'water',bedVolume:.025,cutoff:850,wind:.02,cues:['water','calcite','cave'],gap:[8500,17000]},
 deep_dark:{bedVolume:0,cutoff:280,wind:.018,cues:['sculk','cave'],gap:[12000,23000]},
 mineshaft:{bedVolume:0,cutoff:410,wind:.024,cues:['cave','torch','mine'],gap:[9000,17500]},
 trial_chamber:{bedVolume:0,cutoff:720,wind:.017,cues:['trial','copper','cave'],gap:[8500,14500]},
 stronghold:{bedVolume:0,cutoff:340,wind:.026,cues:['cave','enchant'],gap:[15000,26000]},
 amethyst_geode:{bedVolume:0,cutoff:670,wind:.012,cues:['crystal','crystal','amethyst'],gap:[6500,13500]},
 ancient_city:{bedVolume:0,cutoff:240,wind:.02,cues:['sculk','cave'],gap:[12000,21000]},
 dungeon:{bedVolume:0,cutoff:350,wind:.024,cues:['cave','mine'],gap:[14000,24000]},
 trail_ruins:{bedVolume:0,cutoff:950,wind:.032,cues:['cave','torch'],gap:[14000,24000]},
 nether:{bed:'lava',bedVolume:.06,cutoff:260,wind:.025,cues:['lava','cave'],gap:[8000,16000]},
 warped_forest:{bedVolume:0,cutoff:580,wind:.03,cues:['crystal','cave','trial'],gap:[13000,22000]},
 soul_sand_valley:{bedVolume:0,cutoff:430,wind:.047,cues:['cave','sculk'],gap:[14000,24000]},
 basalt_deltas:{bed:'lava',bedVolume:.045,cutoff:210,wind:.038,cues:['lava','debris','cave'],gap:[8500,16500]},
 end:{bedVolume:0,cutoff:380,wind:.018,cues:['crystal','cave','enchant'],gap:[15000,26000]},
};

const clamp=(n:number)=>Math.max(0,Math.min(1,Number.isFinite(n)?n:0));
function audioContext(){
 if(typeof window==='undefined')return null;
 if(!context){const Constructor=window.AudioContext||(window as unknown as {webkitAudioContext?:typeof AudioContext}).webkitAudioContext;if(!Constructor)return null;context=new Constructor();master=context.createGain();effects=context.createGain();ambient=context.createGain();master.gain.value=volumes.master;effects.gain.value=volumes.effects;ambient.gain.value=volumes.ambient;effects.connect(master);ambient.connect(master);master.connect(context.destination);}
 return context;
}
/** Only explicit player gestures can unlock sound; stored preferences never autoplay. */
export function unlockMinecraftAudio(){
 try{gestureUnlocked=true;const ctx=audioContext();if(!ctx)return false;
  if(ctx.state==='suspended')void ctx.resume().then(()=>startAmbience()).catch(()=>{});else startAmbience();return true;
 }catch{return false;}
}
export function setMinecraftVolumes(next:Partial<MinecraftVolumes>){
 for(const key of ['master','ambient','effects'] as const)if(typeof next[key]==='number')volumes[key]=clamp(next[key]!);
 const ctx=context;if(ctx){master?.gain.setTargetAtTime(volumes.master,ctx.currentTime,.08);ambient?.gain.setTargetAtTime(volumes.ambient,ctx.currentTime,.08);effects?.gain.setTargetAtTime(volumes.effects,ctx.currentTime,.08);}
 for(const [clip,meta]of fallbackVoices)clip.volume=clamp(meta.volume*volumes.master*volumes[meta.bus]);
}
function loadBuffer(ctx:AudioContext,file:string){let promise=buffers.get(file);if(!promise){promise=fetch('/assets/minecraft/audio/'+file+'.ogg').then(r=>{if(!r.ok)throw new Error('sound unavailable');return r.arrayBuffer();}).then(bytes=>ctx.decodeAudioData(bytes)).catch(e=>{buffers.delete(file);throw e;});buffers.set(file,promise);}return promise;}
function fallback(file:string,kind:MinecraftSound,options:MinecraftSoundOptions){
 if(!gestureUnlocked||options.bus==='ambient')return;
 let original=fallbacks.get(file);if(!original){original=new Audio('/assets/minecraft/audio/'+file+'.ogg');original.preload='auto';fallbacks.set(file,original);}
 const clip=original.paused?original:original.cloneNode(true) as HTMLAudioElement,bus=options.bus||'effects',volume=clamp(options.volume??DEFAULT_VOLUME[kind]);
 clip.volume=clamp(volume*volumes.master*volumes[bus]);clip.playbackRate=Math.min(1.8,Math.max(.65,options.pitch??1));clip.loop=false;clip.currentTime=0;fallbackVoices.set(clip,{volume,bus});clip.onended=()=>{fallbackVoices.delete(clip);};
 if(fallbackVoices.size>12){const first=fallbackVoices.keys().next().value;if(first&&first!==clip){first.pause();fallbackVoices.delete(first);}}
 void clip.play().catch(()=>{fallbackVoices.delete(clip);});
}
function stopContinuous(fade=false){
 ambienceEpoch++;ambienceStarted=false;if(ambienceTimer!==null){clearTimeout(ambienceTimer);ambienceTimer=null;}
 const ctx=context;
 if(fade&&ctx)for(const gain of continuousGains){gain.gain.cancelScheduledValues(ctx.currentTime);gain.gain.setTargetAtTime(0,ctx.currentTime,.15);}
 for(const source of continuousVoices){try{source.stop(fade&&ctx?ctx.currentTime+.65:0);}catch{}}
 continuousVoices.clear();continuousGains.clear();
 for(const source of ambientVoices){try{source.stop();}catch{}}ambientVoices.clear();
}
export function stopMinecraftSounds(){
 audioEpoch++;ambienceOwner=null;ambienceProfile=null;ambienceKey='';stopContinuous();
 for(const source of voices){try{source.stop();}catch{}}voices.clear();
 for(const source of fallbackVoices.keys()){source.pause();source.currentTime=0;}fallbackVoices.clear();
}
/** One ambience owner, one timer: region changes cross-fade; mute/unmount stops everything. */
export function setMinecraftAmbience(profile:MinecraftAmbience|null){
 const key=profile?JSON.stringify(profile):'';if(key===ambienceKey){if(profile)startAmbience();return;}
 stopContinuous(!!profile);ambienceProfile=profile;ambienceKey=key;if(profile)startAmbience();
}
function startAmbience(){
 if(ambienceStarted||!ambienceProfile||!gestureUnlocked||typeof document!=='undefined'&&document.visibilityState==='hidden')return;
 const ctx=context;if(!ctx||ctx.state!=='running'||!ambient)return;
 const profile=ambienceProfile,epoch=ambienceEpoch;ambienceStarted=true;
 const theme=profile.dimension==='end'?'end':profile.dimension==='nether'?(AMBIENCE_PROFILES[profile.biome||'']?profile.biome!:'nether'):AMBIENCE_PROFILES[profile.structure||'']?profile.structure!:profile.biome||'stone',mix=AMBIENCE_PROFILES[theme]||AMBIENCE_PROFILES.stone;
 // Subtle filtered air and low resonances join the original sample library.
 const noise=ctx.createBuffer(1,ctx.sampleRate*3,ctx.sampleRate),data=noise.getChannelData(0);let last=0;
 for(let i=0;i<data.length;i++){last=(last+(Math.random()*2-1)*.025)/1.025;data[i]=last*3.5;}
 const source=ctx.createBufferSource(),filter=ctx.createBiquadFilter(),gain=ctx.createGain();source.buffer=noise;source.loop=true;filter.type='lowpass';filter.frequency.value=mix.cutoff;filter.Q.value=.7;gain.gain.value=0;gain.gain.setTargetAtTime(mix.wind,ctx.currentTime,.8);source.connect(filter);filter.connect(gain);gain.connect(ambient);continuousVoices.add(source);continuousGains.add(gain);source.onended=()=>{continuousVoices.delete(source);continuousGains.delete(gain);source.disconnect();filter.disconnect();gain.disconnect();};source.start();
 const bed=mix.bed||(profile.lava?'lava':profile.water?'water':undefined),bedVolume=mix.bed?mix.bedVolume:.025;
 if(bed)void loadBuffer(ctx,FILES[bed]).then(buffer=>{if(epoch!==ambienceEpoch||!ambient)return;const bedSource=ctx.createBufferSource(),bedFilter=ctx.createBiquadFilter(),bedGain=ctx.createGain();bedSource.buffer=buffer;bedSource.loop=true;bedSource.playbackRate.value=.92;bedFilter.type='lowpass';bedFilter.frequency.value=1500;bedGain.gain.value=0;bedGain.gain.setTargetAtTime(bedVolume,ctx.currentTime,1.1);bedSource.connect(bedFilter);bedFilter.connect(bedGain);bedGain.connect(ambient);continuousVoices.add(bedSource);continuousGains.add(bedGain);bedSource.onended=()=>{continuousVoices.delete(bedSource);continuousGains.delete(bedGain);bedSource.disconnect();bedFilter.disconnect();bedGain.disconnect();};bedSource.start();}).catch(()=>{});
 if(profile.dimension==='end'||profile.locked){for(const frequency of profile.locked?[42,63]:[87.3,130.8]){const oscillator=ctx.createOscillator(),tone=ctx.createGain();oscillator.type='sine';oscillator.frequency.value=frequency;tone.gain.value=0;tone.gain.setTargetAtTime(profile.locked?.008:.006,ctx.currentTime,1.2);oscillator.connect(tone);tone.connect(ambient);continuousVoices.add(oscillator);continuousGains.add(tone);oscillator.onended=()=>{continuousVoices.delete(oscillator);continuousGains.delete(tone);oscillator.disconnect();tone.disconnect();};oscillator.start();}}
 let pulse=0;
 const schedule=()=>{
  if(epoch!==ambienceEpoch||!ambienceProfile)return;
  const choices:{kind:MinecraftSound;volume:number;pitch?:number}[]=mix.cues.map(kind=>({kind,volume:kind==='cave'?.055:kind==='crystal'?.18:kind==='trial'?.14:.07,pitch:.8+Math.random()*.35}));
  if(profile.water)choices.push({kind:'water',volume:.12,pitch:.85+Math.random()*.3});
  if(profile.lava)choices.push({kind:'lava',volume:.14,pitch:.83+Math.random()*.17});
  if(profile.locked)choices.push({kind:'sculk',volume:.08,pitch:.72});
  const cue=choices[pulse%choices.length];playMinecraftSound(cue.kind,{...cue,pan:Math.sin(pulse*1.71)*.7,bus:'ambient'});
  if(profile.movingCart)playMinecraftSound('minecart',{volume:.19,pitch:.86+(pulse%3)*.06,pan:Math.sin(pulse)*.45,bus:'ambient'});
  pulse++;ambienceTimer=setTimeout(schedule,profile.movingCart?1700+Math.random()*350:mix.gap[0]+Math.random()*(mix.gap[1]-mix.gap[0]));
 };
 ambienceTimer=setTimeout(schedule,500);
}
/** Sample playback, spatial position, per-hit variation, separate controllable buses. */
export function playMinecraftSound(kind:MinecraftSound,options:MinecraftSoundOptions={}){
 if(typeof window==='undefined')return;
 // Tutorial controls also call this directly inside a gesture.
 if(!gestureUnlocked&&typeof navigator!=='undefined'&&navigator.userActivation?.isActive)unlockMinecraftAudio();
 if(!gestureUnlocked)return;
 const file=(kind==='mine'&&options.material?MATERIAL_FILES[options.material]:undefined)||FILES[kind];if(!file)return;
 const epoch=audioEpoch,ambientEpoch=ambienceEpoch,now=performance.now(),key=(options.bus||'effects')+':'+kind;if(now-(lastPlayed.get(key)||-1000)<(kind==='success'?95:kind==='mine'?55:35))return;lastPlayed.set(key,now);
 try{const ctx=audioContext();if(!ctx){fallback(file,kind,options);return;}
 void loadBuffer(ctx,file).then(buffer=>{
  if(epoch!==audioEpoch||ctx.state!=='running'||!master||options.bus==='ambient'&&ambientEpoch!==ambienceEpoch)return;
  const source=ctx.createBufferSource();source.buffer=buffer;
  const soft=options.material&&['sand','red_sand','dirt','moss'].includes(options.material),hard=options.material&&['deepslate','obsidian','basalt'].includes(options.material);
  const base=soft?1.12:hard?.82:1,variation=kind==='mine'||kind==='attack'?.94+Math.random()*.12:1;
  source.playbackRate.value=Math.max(.6,Math.min(1.8,options.pitch??base*variation));const gain=ctx.createGain();gain.gain.value=clamp(options.volume??DEFAULT_VOLUME[kind]);const pan=ctx.createStereoPanner();pan.pan.value=Math.max(-.85,Math.min(.85,options.pan||0));source.connect(gain);gain.connect(pan);pan.connect(options.bus==='ambient'?ambient!:effects!);voices.add(source);if(options.bus==='ambient')ambientVoices.add(source);
  source.onended=()=>{voices.delete(source);ambientVoices.delete(source);source.disconnect();gain.disconnect();pan.disconnect();};
  if(voices.size>12){const oldest=voices.values().next().value;if(oldest&&oldest!==source){try{oldest.stop();}catch{}}}source.start();
 }).catch(()=>{if(epoch===audioEpoch)fallback(file,kind,options);});}catch{fallback(file,kind,options);}
}


let ambienceOwner:symbol|null=null;
/** Effect-friendly lifecycle used by the game. The setter above also remains
 * available for the previously published WorldAtmosphere component. */
export function startMinecraftAmbience(profile:MinecraftAmbience){
 if(typeof window==='undefined')return()=>{};
 const owner=Symbol('ambience');ambienceOwner=owner;
 const update=()=>{if(ambienceOwner!==owner)return;setMinecraftAmbience(typeof document!=='undefined'&&document.visibilityState==='hidden'?null:profile);};
 update();if(typeof document!=='undefined')document.addEventListener?.('visibilitychange',update);
 return()=>{if(typeof document!=='undefined')document.removeEventListener?.('visibilitychange',update);if(ambienceOwner===owner){ambienceOwner=null;setMinecraftAmbience(null);}};
}
