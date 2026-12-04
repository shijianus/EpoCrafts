import test from 'node:test';
import assert from 'node:assert/strict';
import {createWorld,join,tick,view} from './helpers/legacy-engine.mjs';
import {BIOME_RISKS,STRUCTURE_RISKS,BIOMES,STRUCTURES} from '../game/config.mjs';

const NOW=Date.UTC(2026,10,22,12);

test('surface hazard frequencies use their published probabilities and contain no natural chest or creeper',()=>{
  const totals={tnt:0,lava:0,web:0,water:0};let samples=0;
  for(let seed=0;seed<500;seed++){
    const w=createWorld({now:NOW,seed:`risk-sample-${seed}`,id:`risk-${seed}`});
    const r=w.regions[w.startRegionId];
    for(const t of r.tiles){
      assert.ok(!t.dug&&!t.bedrock&&t.outcome);
      assert.ok(!['chest','creeper'].includes(t.outcome.kind));
      if(Object.hasOwn(totals,t.outcome.kind))totals[t.outcome.kind]++;
      samples++;
    }
  }
  assert.equal(samples,50_000);
  for(const [kind,count]of Object.entries(totals)){
    assert.ok(Math.abs(count/samples-BIOME_RISKS.surface[kind])<.006,`${kind}: observed ${count/samples}, configured ${BIOME_RISKS.surface[kind]}`);
  }
});

test('every biome and structure has a reachable real monster pool while novices remain protected',()=>{
  const biomes=[...new Map(Object.values(BIOMES).flat().map(b=>[b.id,b])).values()];
  const cases=[...biomes.map(b=>({biome:b,structure:null})),...STRUCTURES.map(s=>({biome:biomes.find(b=>b.id==='stone_caves'),structure:s}))];
  const allObserved=new Set();
  for(const entry of cases){
    const w=createWorld({now:NOW,seed:`spawn-${entry.biome.id}-${entry.structure?.id}`,id:'spawn-check'});
    join(w,{id:'veteran',name:'战斗矿工'},NOW);join(w,{id:'newcomer',name:'新手矿工'},NOW);
    const p=w.players.veteran,newcomer=w.players.newcomer,r=w.regions[w.startRegionId];
    r.biome=structuredClone(entry.biome);r.structure=structuredClone(entry.structure);
    r.dimension=BIOMES.nether.some(b=>b.id===entry.biome.id)?'nether':entry.biome.id==='end_islands'?'end':'overworld';
    r.nextSpawnAt=NOW+1;r.monsters=[];
    tick(w,NOW+1);assert.equal(r.monsters.length,0,'no veteran means no diversified spawn');
    p.levelUnlocked=true;p.balance=1_000_000;
    const base=BIOME_RISKS[r.biome.id],override=STRUCTURE_RISKS[r.structure?.id]||{};
    const expected=override.monsterPool||base.monsterPool,interval=override.spawnIntervalMs||base.spawnIntervalMs;
    const risk=view(w,p.id,NOW+1).region.risk;
    assert.deepEqual(risk.monsterPool,expected);assert.equal(risk.spawnIntervalMs,interval);
    assert.equal(risk.creeperIsAdditional,true);
    if(!expected.length){r.nextSpawnAt=NOW+2;p.lastSeen=NOW+2;tick(w,NOW+2);assert.equal(r.monsters.length,0,'peaceful geodes do not invent a monster');continue;}
    const observed=new Set();let at=NOW+2;
    for(let step=0;step<40;step++){
      r.monsters=[];r.nextSpawnAt=at;p.lastSeen=at;newcomer.lastSeen=at;
      tick(w,at);
      assert.equal(r.monsters.length,1);
      const mob=r.monsters[0];assert.ok(expected.includes(mob.type));assert.notEqual(mob.type,'creeper');
      observed.add(mob.type);allObserved.add(mob.type);
      assert.equal(r.nextSpawnAt,at+interval);
      assert.equal(view(w,newcomer.id,at).region.monsters.length,0,'advanced mob stays outside novice attack/visibility set');
      at+=interval;
    }
    assert.deepEqual([...observed].sort(),[...new Set(expected)].sort(),`${r.biome.id}/${r.structure?.id} actually produces every configured type`);
  }
  assert.deepEqual([...allObserved].sort(),['blaze','bogged','breeze','enderman','ghast','skeleton','spider','zombie']);
});

test('public aggregate risk does not reveal hidden remaining contents or trap locations',()=>{
  const w=createWorld({now:NOW,seed:99,id:'risk-privacy'});join(w,{id:'mine',name:'风险矿工'},NOW);
  const p=w.players.mine,r=w.regions[p.regionId],before=view(w,p.id,NOW).region.risk;
  for(const t of r.tiles){t.outcome={kind:'tnt',percent:22};t.trap={tier:3,ownerId:'secret-rival',placedAt:NOW};}
  const after=view(w,p.id,NOW);
  assert.deepEqual(after.region.risk,before,'risk is a generation profile, never a hidden-cell count');
  assert.ok(after.region.tiles.every(t=>!t.outcome&&!t.ownTrap&&!t.scan));
  assert.doesNotMatch(JSON.stringify(after),/secret-rival|"targetIds"|"baseBalances"|"rng"/);
});
