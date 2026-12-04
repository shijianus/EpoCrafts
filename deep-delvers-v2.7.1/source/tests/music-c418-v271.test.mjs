import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {createHash} from 'node:crypto';
import {join,resolve} from 'node:path';
import {fileURLToPath} from 'node:url';
import vm from 'node:vm';
import ts from 'typescript';
import {regionMusicScene,expeditionScene} from '../game/audio-scene.mjs';
import {regionScenery,SCENERY_PROFILES} from '../game/region-scenery.mjs';

const scope={exports:{}};vm.createContext(scope);
new vm.Script(ts.transpileModule(readFileSync(new URL('../lib/audio-catalogue.ts',import.meta.url),'utf8'),{compilerOptions:{target:ts.ScriptTarget.ES2022,module:ts.ModuleKind.CommonJS}}).outputText).runInContext(scope);
const {SOUNDTRACK,LEGACY_SOUNDTRACK,C418_BETA_TRACKS,AUDIO_SCENES,TRACK_BY_ID}=scope.exports;
const base=new URL('../public/assets/soundtrack/c418-beta/',import.meta.url);
const manifest=JSON.parse(readFileSync(new URL('manifest.json',base),'utf8'));
// A staging override supports pre-publication verification. The normal suite
// requires every deployed asset in public/assets; missing files always fail.
const audioDirectory=process.env.C418_SOURCE_ASSET_DIR?resolve(process.env.C418_SOURCE_ASSET_DIR):fileURLToPath(base);
const credits=JSON.parse(readFileSync(new URL('../public/assets/soundtrack/credits.json',import.meta.url),'utf8'));

function fullMp3Duration(bytes){
  let offset=0,seconds=0,frames=0;
  if(bytes.subarray(0,3).toString('ascii')==='ID3'){
    assert.equal(bytes[3],3,'the supplied album uses ID3v2.3 tags');
    const size=((bytes[6]&127)<<21)|((bytes[7]&127)<<14)|((bytes[8]&127)<<7)|(bytes[9]&127);
    offset=10+size;
  }
  const bitrates=[0,32,40,48,56,64,80,96,112,128,160,192,224,256,320,0],rates=[44100,48000,32000];
  while(offset+4<=bytes.length){
    if(bytes.subarray(offset,offset+3).toString('ascii')==='TAG')break;
    const header=bytes.readUInt32BE(offset);
    assert.equal((header>>>21)&2047,2047,`invalid MP3 sync at ${offset}`);
    assert.equal((header>>>19)&3,3,'MPEG-1');assert.equal((header>>>17)&3,1,'Layer III');
    const bitrate=bitrates[(header>>>12)&15],rate=rates[(header>>>10)&3];
    assert.ok(bitrate&&rate,'valid audio bitrate and sample rate');
    const size=Math.floor(144000*bitrate/rate)+((header>>>9)&1);
    assert.ok(offset+size<=bytes.length,'complete audio frame');
    seconds+=1152/rate;frames++;offset+=size;
  }
  assert.ok(frames>2000,'a full-length recording, not a short sample');
  assert.ok(bytes.length-offset<129,'no unexpected trailing payload');
  return seconds;
}

test('all thirty original C418 recordings retain their source SHA-256, complete MP3 frames and actual durations',()=>{
  assert.equal(manifest.source.sha256,'4d3cef811bc724f337f0b9ed68f2f5bf72925ff5451424f20eecea4dd0875b1a');
  assert.equal(manifest.trackCount,30);assert.equal(C418_BETA_TRACKS.length,30);
  assert.equal(LEGACY_SOUNDTRACK.length,21);assert.equal(SOUNDTRACK.length,51);
  assert.equal(new Set(SOUNDTRACK.map(track=>track.id)).size,51);
  assert.equal(new Set(SOUNDTRACK.map(track=>track.file)).size,51);
  assert.equal(manifest.validation.fullAudioDecode,'30/30 passed');
  const byFile=new Map(C418_BETA_TRACKS.map(track=>[track.file.split('/').at(-1),track]));
  let bytesTotal=0,durationTotal=0;
  for(const record of manifest.tracks){
    const track=byFile.get(record.file);assert.ok(track,record.file);
    const bytes=readFileSync(join(audioDirectory,record.file));bytesTotal+=bytes.length;
    assert.equal(bytes.length,record.bytes);assert.ok(bytes.length<25*1024*1024);
    assert.equal(createHash('sha256').update(bytes).digest('hex'),record.sha256,`${record.file} unchanged source bytes`);
    const duration=fullMp3Duration(bytes);durationTotal+=duration;
    assert.ok(Math.abs(duration-record.durationSeconds)<.2,`${track.title}: measured ${duration}, manifest ${record.durationSeconds}`);
    assert.equal(track.duration,record.durationSeconds);assert.equal(record.completeDecode.endMarker,'end');
    assert.equal(track.artist,'C418');assert.equal(track.originalTitle,record.tags.title);
    assert.equal(record.sampleRate,44100);assert.equal(record.channels,2);assert.equal(record.codec,'mp3');
    assert.ok(readFileSync(new URL('../public/assets/minecraft/'+track.artwork,import.meta.url)).length>0,`${track.title} art exists`);
  }
  assert.equal(bytesTotal,138816620);assert.equal(bytesTotal,manifest.totalBytes);
  assert.ok(Math.abs(durationTotal-manifest.totalDurationSeconds)<2,'full 2h20m56s album, no clipped previews');
  assert.deepEqual(Array.from(C418_BETA_TRACKS,track=>track.albumTrack),Array.from({length:30},(_,i)=>i+1));
});

const geography=[
  [{},'cave','Mutation'],
  [{biome:'surface',material:'dirt'},'surface','Blind Spots'],
  [{material:'sand'},'sand','Moog City 2'],
  [{material:'red_sand'},'mesa','Strad'],
  [{stratum:'deep',material:'deepslate'},'deep','Taswell'],
  [{biome:'lush_caves'},'lush','Biome Fest'],
  [{biome:'dripstone_caves'},'dripstone','Floating Trees'],
  [{structure:{id:'trail_ruins'}},'trail_ruins','Ki'],
  [{structure:{id:'mineshaft'}},'mineshaft','Blocks'],
  [{structure:{id:'trial_chamber'}},'trial_chamber','Haunt Muskie'],
  [{structure:{id:'stronghold'}},'stronghold','Dreiton'],
  [{structure:{id:'amethyst_geode'}},'amethyst_geode','Aria Math'],
  [{structure:{id:'dungeon'}},'dungeon','Mellohi'],
  [{biome:'deep_dark'},'ancient_city','Intro'],
  [{dimension:'nether',biome:'nether_wastes'},'nether','Dead Voxel'],
  [{dimension:'nether',biome:'warped_forest'},'warped','Concrete Halls'],
  [{dimension:'nether',biome:'crimson_forest'},'crimson','Warmth'],
  [{dimension:'nether',biome:'soul_sand_valley'},'soul','Ballad of the Cats'],
  [{dimension:'nether',biome:'basalt_deltas'},'basalt','Kyoto'],
  [{dimension:'end'},'end','The End'],
];

test('all twenty rendered geographies have a distinct, fixed C418 regional recording',()=>{
  assert.deepEqual(new Set(geography.map(([,key])=>key)),new Set(Object.keys(SCENERY_PROFILES)));
  const selected=new Set();
  for(const [region,key,title]of geography){
    assert.equal(regionScenery(region).key,key);
    const scene=regionMusicScene(region),track=TRACK_BY_ID[AUDIO_SCENES[scene].track];
    assert.equal(track.collection,'c418-beta');assert.equal(track.title,title);selected.add(track.id);
    assert.equal(manifest.sceneAssignments[scene],track.id);
  }
  assert.equal(selected.size,20);
  assert.equal(TRACK_BY_ID[AUDIO_SCENES.camp.track].title,'Beginning 2');
  assert.equal(TRACK_BY_ID[AUDIO_SCENES.archive.track].title,'Alpha');
});

test('hazards and room polling keep every C418 geography fixed; only real encounters interrupt it',()=>{
  const world={status:'active',endUnlocked:true,dragon:{hp:100}},self={status:'active'};
  for(const [regionShape]of geography){
    const region={...regionShape,id:'same-area',monsters:[]},fixed=regionMusicScene(region);
    for(const hidden of ['tiles','loot','outcome','seed','rng'])Object.defineProperty(region,hidden,{get(){throw new Error(`read hidden ${hidden}`);}});
    for(const type of ['tnt','explosion','trap','creeper']){
      assert.equal(expeditionScene({world,self:{...self,hp:1,burn:{active:true}},region,events:[{type,status:'exploded',regionId:region.id}]}),fixed);
    }
    assert.equal(expeditionScene({world,self,region:{...region,locked:true,monsters:[{type:'creeper',hp:20}]}}),fixed);
    assert.equal(expeditionScene({world,self,region,combat:'monster'}),'danger');
    assert.equal(expeditionScene({world,self,region:{...region,monsters:[{type:'zombie',hp:5}]}}),'danger');
    assert.equal(expeditionScene({world,self,region:{...region,monsters:[{type:'zombie',hp:0}]}}),fixed);
  }
});

test('C418 provenance stays distinct from the preserved CC0 and project-original credits',()=>{
  assert.equal(manifest.source.type,'user_provided_purchased_album');
  assert.equal(manifest.rights.publicGameRedistributionLicenseVerified,false);
  for(const track of C418_BETA_TRACKS){
    const credit=credits.find(item=>item.file===track.file);assert.ok(credit);
    assert.equal(credit.author,'C418');assert.match(credit.license,/Copyright C418/);
    assert.ok(!credit.license.includes('CC0'));assert.ok(!track.original);
    assert.equal(credit.publicGameRedistributionLicenseVerified,false);
    assert.equal(credit.sourceUrl,track.source);assert.equal(credit.sourceUpload,'Minecraft - Volume Beta.zip');
    assert.equal(credit.sha256,manifest.tracks.find(item=>track.file.endsWith('/'+item.file)).sha256);
  }
  assert.equal(LEGACY_SOUNDTRACK.filter(track=>track.original).length,16);
  assert.equal(LEGACY_SOUNDTRACK.filter(track=>!track.original).length,5);
});
