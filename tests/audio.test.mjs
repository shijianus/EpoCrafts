import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync,readdirSync} from 'node:fs';
import {createHash} from 'node:crypto';

const base=new URL('../public/assets/minecraft/audio/',import.meta.url);
const manifest=JSON.parse(readFileSync(new URL('manifest.json',base),'utf8'));
const hash=(algorithm,bytes)=>createHash(algorithm).update(bytes).digest('hex');
const expectedEvents={
 'stone-break':'block.stone.break',
 explosion:'entity.generic.explode',
 'creeper-fuse':'entity.creeper.primed',
 water:'block.water.ambient',
 lava:'block.lava.ambient',
 'sculk-sensor':'block.sculk_sensor.clicking',
 'torch-place':'block.wood.place',
 'item-pickup':'entity.item.pickup',
 attack:'entity.player.attack.strong',
 'amethyst-harvest':'block.amethyst_cluster.break','amethyst-resonate':'block.amethyst_block.resonate',
 'minecart-roll':'entity.minecart.riding','trial-ambient':'block.trial_spawner.ambient',
 'breeze-charge':'entity.breeze.charge','bogged-ambient':'entity.bogged.ambient',
 'portal-eye':'block.end_portal_frame.fill','portal-open':'block.end_portal.spawn',
 'enchant-table':'block.enchantment_table.use','chest-open':'block.chest.open','cave-air':'ambient.cave',
 'tuff-break':'block.tuff.break','copper-break':'block.copper.break','calcite-break':'block.calcite.break','debris-break':'block.ancient_debris.break'
};

test('audio contains the 24 selected original Java 1.21.4 event samples',()=>{
 assert.equal(manifest.edition,'Java Edition');assert.equal(manifest.gameVersion,'1.21.4');
 assert.equal(manifest.assets.length,24);
 assert.deepEqual(manifest.assets.map(a=>a.id).sort(),Object.keys(expectedEvents).sort());
 assert.deepEqual(readdirSync(base).filter(n=>n.endsWith('.ogg')).sort(),Object.keys(expectedEvents).map(id=>id+'.ogg').sort());
 for(const a of manifest.assets){assert.equal(a.soundEvent,expectedEvents[a.id]);assert.equal(a.modified,false);assert.equal(a.mimeType,'audio/ogg');}
});

test('each local OGG matches its official content-addressed SHA-1, SHA-256 and indexed size',()=>{
 for(const a of manifest.assets){
  const bytes=readFileSync(new URL(a.id+'.ogg',base));
  assert.equal(bytes.subarray(0,4).toString('ascii'),'OggS',a.id);
  assert.ok(bytes.includes(Buffer.from('vorbis')),`${a.id} is a real Vorbis audio stream`);
  assert.equal(bytes.length,a.size,a.id);assert.equal(hash('sha1',bytes),a.sha1,a.id);assert.equal(hash('sha256',bytes),a.sha256,a.id);
  assert.equal(a.sourceUrl,`https://resources.download.minecraft.net/${a.sha1.slice(0,2)}/${a.sha1}`);
  assert.ok(a.assetKey.startsWith('minecraft/sounds/')&&a.assetKey.endsWith('.ogg'));
  assert.ok(a.durationSeconds>0&&a.durationSeconds<10);
 }
 assert.ok(manifest.assets.reduce((sum,a)=>sum+a.size,0)<750_000,'only a compact selected set is bundled');
});

test('audio attribution keeps the official source chain and explains adaptations without inventing a torch event',()=>{
 assert.equal(new URL(manifest.officialVersionManifest).hostname,'piston-meta.mojang.com');
 assert.equal(new URL(manifest.versionMetadataUrl).hostname,'piston-meta.mojang.com');
 assert.equal(new URL(manifest.assetIndex.url).hostname,'piston-meta.mojang.com');
 assert.ok(manifest.assetIndex.url.includes(manifest.assetIndex.sha1));
 assert.equal(manifest.soundDefinitions.url,`https://resources.download.minecraft.net/${manifest.soundDefinitions.sha1.slice(0,2)}/${manifest.soundDefinitions.sha1}`);
 const notes=readFileSync(new URL('SOURCES.md',base),'utf8');
 assert.match(notes,/Java Edition 1\.21\.4/);assert.match(notes,/block\.wood\.place/);
 assert.match(notes,/不是 Bedrock/);assert.match(notes,/Mojang/);
 for(const a of manifest.assets){assert.ok(notes.includes(a.sourceUrl));assert.ok(notes.includes(a.sha256));}
});
