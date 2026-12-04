import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import vm from 'node:vm';
import ts from 'typescript';

const source=readFileSync(new URL('../components/game/MinecraftAudio.ts',import.meta.url),'utf8');
const compiled=ts.transpileModule(source,{compilerOptions:{target:ts.ScriptTarget.ES2022,module:ts.ModuleKind.CommonJS}}).outputText;
function harness({webAudio=true}={}){
 const sources=[],gains=[],timers=new Map(),fetches=[],contexts=[];let timerId=0,now=1000;
 class Param{constructor(value=0){this.value=value;}setTargetAtTime(v){this.value=v;}setValueAtTime(v){this.value=v;}linearRampToValueAtTime(v){this.value=v;}exponentialRampToValueAtTime(v){this.value=v;}cancelScheduledValues(){}}
 class Node{connect(){}disconnect(){}}
 class Gain extends Node{constructor(){super();this.gain=new Param();gains.push(this);}}
 class Source extends Node{constructor(){super();this.playbackRate=new Param(1);this.frequency=new Param();this.started=false;this.stopped=false;sources.push(this);}start(){this.started=true;}stop(){this.stopped=true;this.onended?.();}}
 class Context{constructor(){this.state='running';this.sampleRate=100;this.currentTime=0;this.destination=new Node();contexts.push(this);}createGain(){return new Gain();}createBufferSource(){return new Source();}createOscillator(){return new Source();}createBuffer(){return{getChannelData:()=>new Float32Array(300)};}createBiquadFilter(){return Object.assign(new Node(),{frequency:new Param(),Q:new Param()});}createStereoPanner(){return Object.assign(new Node(),{pan:new Param()});}decodeAudioData(){return Promise.resolve({});}resume(){return Promise.resolve();}}
 const clips=[];class Clip{constructor(src){this.src=src;this.paused=true;this.volume=1;clips.push(this);}cloneNode(){return new Clip(this.src);}play(){this.paused=false;return Promise.resolve();}pause(){this.paused=true;}}
 const sandbox={exports:{},window:webAudio?{AudioContext:Context}:{},Audio:Clip,navigator:{userActivation:{isActive:false}},document:{visibilityState:'visible'},performance:{now:()=>now++},fetch:async path=>{fetches.push(path);return{ok:true,arrayBuffer:async()=>new ArrayBuffer(4)};},setTimeout:fn=>{const id=++timerId;timers.set(id,fn);return id;},clearTimeout:id=>timers.delete(id),Float32Array,ArrayBuffer,Math,JSON,Set,Map,Number,Promise};
 vm.createContext(sandbox);new vm.Script(compiled).runInContext(sandbox);
 return{api:sandbox.exports,sandbox,sources,gains,timers,fetches,contexts,clips,advance:()=>{now+=100;}};
}
const profile={regionId:'mine-1',dimension:'overworld',biome:'stone_caves',structure:'mineshaft'};
const drain=async()=>{for(let i=0;i<12;i++)await Promise.resolve();};

test('saved sound preferences cannot start ambience or effects before a player gesture',()=>{
 const h=harness();h.api.setMinecraftAmbience(profile);h.api.playMinecraftSound('mine');
 assert.equal(h.contexts.length,0);assert.equal(h.sources.length,0);assert.equal(h.fetches.length,0);assert.equal(h.timers.size,0);
 h.api.unlockMinecraftAudio();assert.equal(h.contexts.length,1);assert.equal(h.sources.filter(s=>s.started&&!s.stopped).length,1);assert.equal(h.timers.size,1);
});

test('polling the same region does not multiply ambience voices or timers; changing regions retires old voices',()=>{
 const h=harness();h.api.unlockMinecraftAudio();h.api.setMinecraftAmbience(profile);
 for(let i=0;i<100;i++)h.api.setMinecraftAmbience({...profile});
 assert.equal(h.sources.length,1);assert.equal(h.timers.size,1);
 h.api.setMinecraftAmbience({...profile,regionId:'geode-2',structure:'amethyst_geode'});
 assert.equal(h.sources[0].stopped,true);assert.equal(h.sources.filter(s=>s.started&&!s.stopped).length,1);assert.equal(h.timers.size,1);
 h.api.setMinecraftAmbience(null);
 assert.equal(h.sources.filter(s=>s.started&&!s.stopped).length,0);assert.equal(h.timers.size,0);
});

test('muting invalidates pending sample loads and stops every loop including End resonances',async()=>{
 const h=harness();h.api.unlockMinecraftAudio();h.api.setMinecraftAmbience({regionId:'end-1',dimension:'end'});
 assert.equal(h.sources.filter(s=>s.started&&!s.stopped).length,3);
 h.api.playMinecraftSound('portal');h.api.stopMinecraftSounds();await drain();
 assert.equal(h.sources.filter(s=>s.started&&!s.stopped).length,0);assert.equal(h.timers.size,0);
});

test('master, environment and effects volumes remain independent and clamp malformed values',()=>{
 const h=harness();h.api.setMinecraftVolumes({master:.4,ambient:.2,effects:.8});h.api.unlockMinecraftAudio();
 assert.deepEqual(h.gains.slice(0,3).map(n=>n.gain.value),[.4,.8,.2]);
 h.api.setMinecraftVolumes({master:4,ambient:-1,effects:NaN});
 assert.deepEqual(h.gains.slice(0,3).map(n=>n.gain.value),[1,0,0]);
});

test('a hidden page cannot restart its soundscape until it is visible again',()=>{
 const h=harness();h.api.unlockMinecraftAudio();h.sandbox.document.visibilityState='hidden';h.api.setMinecraftAmbience(profile);
 assert.equal(h.sources.length,0);assert.equal(h.timers.size,0);
 h.sandbox.document.visibilityState='visible';h.api.setMinecraftAmbience(profile);
 assert.equal(h.sources.length,1);assert.equal(h.timers.size,1);
});


test('a region change cancels its pending ambient samples without cancelling a deliberate action cue',async()=>{
 const h=harness();h.api.unlockMinecraftAudio();h.api.setMinecraftAmbience(profile);
 h.api.playMinecraftSound('water',{bus:'ambient'});h.api.playMinecraftSound('chest');
 h.api.setMinecraftAmbience({...profile,regionId:'next-region'});await drain();
 const playing=h.sources.filter(s=>s.started&&!s.stopped);
 assert.equal(playing.filter(s=>s.loop).length,1);
 assert.equal(playing.filter(s=>!s.loop).length,1,'only the deliberate chest action survives');
 assert.equal(h.fetches.length,2);assert.equal(h.clips.length,0);
});

test('scene cleanup cannot silence a newer scene and ambient slider mute releases its timer',()=>{
 const h=harness(),oldCleanup=h.api.startMinecraftAmbience('mine',81);h.api.unlockMinecraftAudio();
 const newCleanup=h.api.startMinecraftAmbience('geode',91);oldCleanup();
 assert.equal(h.sources.filter(s=>s.started&&!s.stopped).length,1);assert.equal(h.timers.size,1);
 h.api.setMinecraftVolumes({ambient:0});assert.equal(h.sources.filter(s=>s.started&&!s.stopped).length,0);assert.equal(h.timers.size,0);
 h.api.setMinecraftVolumes({ambient:.4});assert.equal(h.sources.filter(s=>s.started&&!s.stopped).length,1);assert.equal(h.timers.size,1);
 h.api.setMinecraftVolume(.3);assert.deepEqual(h.gains.slice(0,3).map(n=>n.gain.value),[.3,1,.4]);
 newCleanup();assert.equal(h.sources.filter(s=>s.started&&!s.stopped).length,0);assert.equal(h.timers.size,0);
});

test('burst actions have a bounded voice count in Web Audio and HTMLAudio fallback',async()=>{
 for(const webAudio of [true,false]){
  const h=harness({webAudio});h.api.unlockMinecraftAudio();
  for(let i=0;i<24;i++){h.advance();h.api.playMinecraftSound('mine');await drain();}
  const live=webAudio?h.sources.filter(s=>s.started&&!s.stopped):h.clips.filter(c=>!c.paused);
  assert.equal(live.length,12,'older overlapping actions are retired');
  h.api.stopMinecraftSounds();assert.equal((webAudio?h.sources.filter(s=>s.started&&!s.stopped):h.clips.filter(c=>!c.paused)).length,0);
 }
});

test('fallback honours the effects mixer and never starts ambient clips',()=>{
 const h=harness({webAudio:false});h.api.unlockMinecraftAudio();h.api.setMinecraftVolumes({master:.5,ambient:.9,effects:.4});
 h.api.playMinecraftSound('water',{bus:'ambient',volume:.8});assert.equal(h.clips.length,0);
 h.api.playMinecraftSound('mine',{volume:.8});assert.ok(Math.abs(h.clips[0].volume-.16)<1e-9);
 h.api.setMinecraftVolumes({effects:.2});assert.ok(Math.abs(h.clips[0].volume-.08)<1e-9);
 h.sandbox.document.visibilityState='hidden';h.api.playMinecraftSound('chest');assert.equal(h.clips.length,1);
});

test('new fluid, ignition and cargo cues stay gesture gated and do not fetch placeholder assets',()=>{
 const h=harness();for(const kind of ['ignite','fill','pour','cargo'])h.api.playMinecraftSound(kind);
 assert.equal(h.contexts.length,0);assert.equal(h.sources.length,0);
 h.sandbox.navigator.userActivation.isActive=true;
 for(const kind of ['ignite','fill','pour','cargo'])h.api.playMinecraftSound(kind);
 assert.equal(h.sources.filter(s=>s.started).length,4);assert.equal(h.fetches.length,0);
});
