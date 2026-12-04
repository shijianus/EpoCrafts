import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import vm from 'node:vm';
import ts from 'typescript';
import {expeditionScene,regionMusicScene} from '../game/audio-scene.mjs';

const active={status:'active'};
const world={status:'active',endUnlocked:true,dragon:{hp:100,defeatedAt:null}};
const cave={id:'cave-a',dimension:'overworld',monsters:[],structure:null};
const scene=(overrides={})=>expeditionScene({self:active,world,region:cave,...overrides});

test('scene selection returns to camp for spectators, settled players, pending settlement and ended worlds',()=>{
  assert.equal(expeditionScene(),'camp');
  assert.equal(scene({self:null}),'camp');
  assert.equal(scene({self:{status:'settled'}}),'camp');
  assert.equal(scene({self:{status:'active',settlementPending:true}}),'camp');
  assert.equal(scene({world:{...world,status:'ended'},region:{...cave,locked:true}}),'camp');
  assert.equal(scene(),'explore');
});

test('End exploration keeps its regional theme until an actual boss attack; defeat restores the theme',()=>{
  assert.equal(scene(),'explore');
  assert.equal(scene({region:{...cave,dimension:'nether'}}),'nether');
  const end={...cave,id:'end-a',dimension:'end'};
  assert.equal(scene({region:end}),'end');
  assert.equal(scene({region:end,combat:'boss'}),'boss');
  assert.equal(scene({region:end,world:{...world,endUnlocked:false},combat:'boss'}),'end');
  assert.equal(scene({region:end,world:{...world,dragon:{hp:0,defeatedAt:123456}},combat:'boss'}),'end');
});

test('actual monsters temporarily take precedence, while a lockdown without a monster does not',()=>{
  const crystal={...cave,structure:{id:'amethyst_geode'}};
  assert.equal(scene({region:crystal}),'crystal');
  assert.equal(scene({region:{...crystal,locked:true}}),'crystal');
  assert.equal(scene({region:{...crystal,locked:true,monsters:[{type:'warden',hp:100}]}}),'boss');
  assert.equal(scene({region:{...crystal,monsters:[{type:'zombie',hp:8}]}}),'danger');
  assert.equal(scene({region:{...crystal,monsters:{a:{type:'skeleton',hp:5}}}}),'danger');
  assert.equal(scene({region:{...crystal,monsters:[{type:'zombie',hp:0},{type:'spider',hp:2,defeatedAt:1}]}}),'crystal');
  assert.equal(scene({region:{...crystal,monsters:[{type:'creeper',hp:20}]}}),'crystal');
  assert.equal(scene({region:crystal,combat:'monster'}),'danger');
});

test('TNT, creeper fuses, explosions, traps and player hazard state never replace a regional song',()=>{
  for(const structure of ['trail_ruins','mineshaft','trial_chamber','stronghold','amethyst_geode','dungeon','ancient_city']){
    const region={...cave,structure:{id:structure}},expected=scene({region});
    for(const type of ['tnt','creeper','trap','explosion'])for(const status of ['fusing','exploded','defused']){
      assert.equal(scene({region,events:[{type,status,regionId:'cave-a',targetsSelf:true}]}),expected);
    }
    assert.equal(scene({region,self:{...active,hp:1,health:1,webUntil:999999999,burn:{active:true}}}),expected);
  }
});

test('all seven structures have distinct stable scores and special biomes retain their own identity',()=>{
  const structures=['trail_ruins','mineshaft','trial_chamber','stronghold','amethyst_geode','dungeon','ancient_city'];
  assert.equal(new Set(structures.map(id=>regionMusicScene({structure:{id}}))).size,7);
  for(const id of structures){const region={id:'a',structure:{id}};assert.equal(regionMusicScene(region),regionMusicScene({...region,id:'b',noise:8,locked:true}));}
  const biomes=['nether_wastes','warped_forest','crimson_forest','soul_sand_valley','basalt_deltas'];
  assert.equal(new Set(biomes.map(id=>regionMusicScene({dimension:'nether',biome:{id}}))).size,5);
  assert.equal(regionMusicScene({biome:{id:'lush_caves'}}),'lush');
  assert.equal(regionMusicScene({biome:{id:'dripstone_caves'}}),'dripstone');
  assert.equal(regionMusicScene({stratum:'deep'}),'deep');
});

test('soundscape decisions do not read hidden ore, loot, random state or unrevealed tile outcomes',()=>{
  const region={...cave};
  for(const name of ['tiles','outcome','rng','seed','loot'])Object.defineProperty(region,name,{get(){throw new Error(`private ${name} accessed`);}});
  assert.equal(scene({region}),'explore');
});

const catalogueScope={exports:{}};
vm.createContext(catalogueScope);
new vm.Script(ts.transpileModule(readFileSync(new URL('../lib/audio-catalogue.ts',import.meta.url),'utf8'),{compilerOptions:{target:ts.ScriptTarget.ES2022,module:ts.ModuleKind.CommonJS}}).outputText).runInContext(catalogueScope);
const {LEGACY_SOUNDTRACK:SOUNDTRACK,AUDIO_SCENES}=catalogueScope.exports;
const assetBase=new URL('../public/assets/soundtrack/',import.meta.url);
const credits=JSON.parse(readFileSync(new URL('credits.json',assetBase),'utf8'));

// Parse real MPEG audio frames, rather than trusting the catalogue's duration.
// The bundled web-ready files are MPEG-1 Layer III, CBR 160 kbps / 44.1 kHz.
function mp3Duration(bytes){
  let offset=0,frames=0,seconds=0;
  if(bytes.subarray(0,3).toString('ascii')==='ID3'){
    const size=((bytes[6]&127)<<21)|((bytes[7]&127)<<14)|((bytes[8]&127)<<7)|(bytes[9]&127);
    offset=10+size+((bytes[5]&16)?10:0);
  }
  const bitrates=[0,32,40,48,56,64,80,96,112,128,160,192,224,256,320,0];
  const rates=[44100,48000,32000];
  while(offset+4<=bytes.length){
    if(bytes.subarray(offset,offset+3).toString('ascii')==='TAG')break;
    const h=bytes.readUInt32BE(offset);
    assert.equal((h>>>21)&2047,2047,`invalid MP3 frame at ${offset}`);
    assert.equal((h>>>19)&3,3,'MPEG-1 stream');
    assert.equal((h>>>17)&3,1,'Layer III stream');
    const bitrate=bitrates[(h>>>12)&15],rate=rates[(h>>>10)&3];
    assert.ok(bitrate&&rate,'valid frame bitrate and sample rate');
    const size=Math.floor(144000*bitrate/rate)+((h>>>9)&1);
    assert.ok(offset+size<=bytes.length,'complete audio frame');
    seconds+=1152/rate;frames++;offset+=size;
  }
  assert.ok(frames>100,'real multi-frame audio content');
  assert.ok(bytes.length-offset<129,'no unexplained trailing payload');
  return seconds;
}

test('all 21 preserved legacy music choices contain complete local MP3 streams with independently measured durations and source records',()=>{
  assert.equal(SOUNDTRACK.length,21);
  const files=new Set(),ids=new Set();let total=0;
  for(const track of SOUNDTRACK){
    assert.ok(!files.has(track.file)&&!ids.has(track.id),'unique tracks');files.add(track.file);ids.add(track.id);
    const bytes=readFileSync(new URL(track.file,assetBase));
    const duration=mp3Duration(bytes);total+=duration;
    assert.ok(duration>90,`${track.id} is a complete composition, not a short preview`);
    assert.ok(Math.abs(duration-track.duration)<.2,`${track.id}: file ${duration.toFixed(3)}s versus catalogue ${track.duration}s`);
    const credit=credits.find(c=>c.file===track.file);
    assert.ok(credit,`${track.id} source record`);
    assert.equal(credit.license,track.original?'Project original':'CC0 1.0');
    assert.equal(credit.sourceUrl,track.source);
    assert.ok(credit.author&&credit.originalDownloadUrl);
  }
  assert.ok(total>41*60&&total<42*60,'more than forty-one minutes of complete music');
  assert.equal(SOUNDTRACK.filter(track=>!track.original).length,5,'all five existing CC0 works retained');
  const scores=JSON.parse(readFileSync(new URL('original-scores.json',assetBase),'utf8'));
  assert.equal(scores.length,16);
  assert.equal(new Set(scores.map(score=>score.sha256)).size,16);
  for(const score of scores){assert.equal(score.bars,32);assert.ok(score.rms>.05);assert.ok(score.peak<.8);assert.ok(score.loopBoundaryDelta<.025);}
});

test('every scene resolves to a bundled track and a real long-form environmental layer',()=>{
  const ids=new Set(catalogueScope.exports.SOUNDTRACK.map(t=>t.id));
  for(const [name,value]of Object.entries(AUDIO_SCENES)){
    assert.ok(ids.has(value.track),`${name} has a real music choice`);
    assert.ok(value.ambienceGain>0&&value.ambienceGain<1);
    const file=`${value.ambience}.mp3`,credit=credits.find(c=>c.file===file);
    const duration=mp3Duration(readFileSync(new URL(file,assetBase)));
    assert.ok(credit);assert.ok(Math.abs(duration-credit.durationSeconds)<.2);
    assert.ok(duration>25,'environment layer is not a one-shot effect');
  }
});
