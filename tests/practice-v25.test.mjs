import test from 'node:test';
import assert from 'node:assert/strict';
import {createPracticeScenario,PORTAL_OUTLINE} from '../components/game/practice-scenarios.mjs';
import {act,view} from '../game/engine.mjs';
import {VERSION} from '../game/config.mjs';
import {handleGameRequest} from '../game/http.mjs';
import {testDatabase} from './d1-fixture.mjs';

const NOW=Date.UTC(2026,10,23,18);

test('the actual portal lesson supplies exactly enough obsidian and flint to build, ignite, enter and return',()=>{
  const {world,playerId,startRegionId}=createPracticeScenario('portal',NOW),p=world.players[playerId],r=world.regions[startRegionId];
  assert.equal(PORTAL_OUTLINE.length,10);assert.equal(p.inventory.obsidian,10);assert.equal(p.inventory.flint,1);assert.equal(p.portalUnlocked,false);
  for(const {x,y}of PORTAL_OUTLINE)act(world,playerId,{type:'place',item:'obsidian',x,y},NOW+10);
  assert.equal(p.inventory.obsidian,0);assert.equal(r.portals.length,0);
  act(world,playerId,{type:'ignite',x:2,y:1},NOW+20);
  const portal=r.portals[0];assert.equal(portal.active,true);assert.equal(portal.obsidian,10);assert.equal(p.inventory.flint,0);
  act(world,playerId,{type:'enter',portalId:portal.id},NOW+30);
  const nether=view(world,playerId,NOW+30);assert.equal(nether.region.dimension,'nether');assert.equal(nether.self.canReturn,true);assert.equal(nether.self.weaponUnlocked,true);
  act(world,playerId,{type:'return'},NOW+40);
  assert.equal(p.regionId,startRegionId);assert.equal(view(world,playerId,NOW+40).self.canReturn,false);assert.equal(p.status,'active');
});

test('health and gameplay responses use the same canonical version as the engine',async()=>{
  const db=testDatabase();try{
    const health=await handleGameRequest(new Request('https://practice.example/api/health'),{DB:db},{now:NOW});
    assert.equal(health.status,200);assert.equal((await health.json()).version,VERSION);
    const response=await handleGameRequest(new Request('https://practice.example/api/game?room=practice-check'),{DB:db},{now:NOW});
    assert.equal(response.status,200);const data=await response.json();assert.equal(data.state.version,VERSION);assert.equal(data.state.serverVersion,VERSION);
  }finally{db.close();}
});
