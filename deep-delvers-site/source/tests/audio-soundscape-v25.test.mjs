import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import vm from 'node:vm';
import ts from 'typescript';

const source=readFileSync(new URL('../components/game/MinecraftAudio.ts',import.meta.url),'utf8');
const compiled=ts.transpileModule(source,{compilerOptions:{target:ts.ScriptTarget.ES2022,module:ts.ModuleKind.CommonJS}}).outputText;
function harness(){
 const sources=[],gains=[],timers=new Map(),fetches=[],contexts=[],listeners=new Set();let timerId=0,now=1000;
 class Param{constructor(value=0){this.value=value;}setTargetAtTime(v){this.value=v;}cancelScheduledValues(){}}
 class Node{connect(){}disconnect(){}}
 class Gain extends Node{constructor(){super();this.gain=new Param();gains.push(this);}}
 class Source extends Node{constructor(){super();this.playbackRate=new Param(1);this.frequency=new Param();this.started=false;this.stopped=false;sources.push(this);}start(){this.started=true;}stop(){this.stopped=true;this.onended?.();}}
 class Context{constructor(){this.state='running';this.sampleRate=100;this.currentTime=0;this.destination=new Node();contexts.push(this);}createGain(){return new Gain();}createBufferSource(){return new Source();}createOscillator(){return new Source();}createBuffer(){return{getChannelData:()=>new Float32Array(300)};}createBiquadFilter(){return Object.assign(new Node(),{frequency:new Param(),Q:new Param()});}createStereoPanner(){return Object.assign(new Node(),{pan:new Param()});}decodeAudioData(){return Promise.resolve({});}resume(){return Promise.resolve();}}
 const sandbox={exports:{},window:{AudioContext:Context},navigator:{userActivation:{isActive:false}},document:{visibilityState:'visible',addEventListener:(name,fn)=>{if(name==='visibilitychange')listeners.add(fn);},removeEventListener:(name,fn)=>{if(name==='visibilitychange')listeners.delete(fn);}},performance:{now:()=>now++},fetch:async path=>{fetches.push(path);return{ok:true,arrayBuffer:async()=>new ArrayBuffer(4)};},setTimeout:fn=>{const id=++timerId;timers.set(id,fn);return id;},clearTimeout:id=>timers.delete(id),Float32Array,ArrayBuffer,Math,JSON,Set,Map,Number,Promise};
 vm.createContext(sandbox);new vm.Script(compiled).runInContext(sandbox);
 return{api:sandbox.exports,sandbox,sources,gains,timers,fetches,contexts,listeners};
}
const profile={regionId:'mine-1',dimension:'overworld',biome:'stone_caves',structure:'mineshaft'};
const drain=async()=>{for(let i=0;i<5;i++)await Promise.resolve();};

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


test('effect-style ambience ownership survives stale cleanup and pauses/resumes on page visibility',()=>{
 const h=harness();h.api.unlockMinecraftAudio();const first=h.api.startMinecraftAmbience(profile),second=h.api.startMinecraftAmbience({...profile,regionId:'next-region'});
 first();assert.equal(h.sources.filter(s=>s.started&&!s.stopped).length,1);assert.equal(h.timers.size,1);assert.equal(h.listeners.size,1);
 h.sandbox.document.visibilityState='hidden';for(const update of h.listeners)update();assert.equal(h.sources.filter(s=>s.started&&!s.stopped).length,0);assert.equal(h.timers.size,0);
 h.sandbox.document.visibilityState='visible';for(const update of h.listeners)update();assert.equal(h.sources.filter(s=>s.started&&!s.stopped).length,1);
 second();assert.equal(h.sources.filter(s=>s.started&&!s.stopped).length,0);assert.equal(h.timers.size,0);assert.equal(h.listeners.size,0);
});

test('mute retires a lifecycle owner so later visibility cannot restart its sounds',()=>{
 const h=harness();h.api.unlockMinecraftAudio();const cleanup=h.api.startMinecraftAmbience(profile);h.api.stopMinecraftSounds();
 for(const update of h.listeners)update();assert.equal(h.sources.filter(s=>s.started&&!s.stopped).length,0);assert.equal(h.timers.size,0);cleanup();
});
