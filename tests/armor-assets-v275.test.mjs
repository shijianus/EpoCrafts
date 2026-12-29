import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {createHash} from 'node:crypto';
import {ARMOR,ARMOR_SLOTS} from '../game/armor.mjs';
const manifest=JSON.parse(readFileSync('public/assets/minecraft/manifest.json','utf8'));
test('every armor item and empty equipment slot uses a registered unmodified Mojang source PNG',()=>{
 for(const id of [...Object.keys(ARMOR),...ARMOR_SLOTS.map(s=>'empty_armor_slot_'+s.id)]){
  const mapping=manifest.gameTextures[id];assert.ok(mapping,id);const entry=manifest.files.find(f=>f.url===mapping.url);assert.ok(entry,id);assert.match(entry.sourceUrl,/Mojang\/bedrock-samples\/[a-f0-9]{40}\/resource_pack\/textures\/items\//);assert.equal(entry.processing,'none; original upstream bytes');
  const bytes=readFileSync('public'+entry.url);assert.equal(bytes.length,entry.bytes);assert.equal(createHash('sha256').update(bytes).digest('hex'),entry.sha256);
  assert.equal(bytes.readUInt32BE(16),16);assert.equal(bytes.readUInt32BE(20),16);
 }
});
test('the equipped preview has the official player geometry and all original material layers',()=>{
 const paths=['models/entity/player_armor.json',...['iron','gold','diamond'].flatMap(material=>[1,2].map(layer=>`entity/armor/${material}_${layer}.png`))];
 for(const path of paths){
  const entry=manifest.files.find(file=>file.path===path);assert.ok(entry,path);
  const bytes=readFileSync(`public/assets/minecraft/${path}`);
  assert.equal(entry.processing,'none; original upstream bytes');
  assert.equal(createHash('sha256').update(bytes).digest('hex'),entry.sha256);
 }
 const geometry=JSON.parse(readFileSync('public/assets/minecraft/'+paths[0],'utf8'));
 for(const {id}of ARMOR_SLOTS)assert.ok(geometry[`geometry.player.armor.${id}:geometry.player.armor${id==='leggings'?2:1}`],id);
});
