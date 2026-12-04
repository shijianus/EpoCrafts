import test from 'node:test';
import assert from 'node:assert/strict';
import {createPracticeScenario,PORTAL_OUTLINE,CARGO_ROUTE} from '../components/game/practice-scenarios.mjs';
import {act,tick,view} from '../game/engine.mjs';
import {CART_STEP_MS,VERSION} from '../game/config.mjs';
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

test('the actual cargo lesson can bridge its missing corner and deliver all loaded stone along the advertised route',()=>{
  const {world,playerId,startRegionId}=createPracticeScenario('cargo',NOW),p=world.players[playerId],r=world.regions[startRegionId];
  const initialStone=p.inventory.stone,initialBalance=p.balance;
  const missing=CARGO_ROUTE.filter(([x,y])=>r.tiles[y*r.size+x].deployment?.kind!=='rail');assert.deepEqual(missing,[[2,1]]);
  assert.ok(p.inventory.rail>=missing.length);assert.equal(p.inventory.minecart,1);assert.ok(initialStone>=12);
  for(const [x,y]of missing)act(world,playerId,{type:'place',item:'rail',x,y},NOW+10);
  const [x,y]=CARGO_ROUTE[0];act(world,playerId,{type:'cart',mode:'place',x,y},NOW+20);const cart=r.carts[0];assert.equal(p.inventory.minecart,0);
  act(world,playerId,{type:'cart',mode:'load',cartId:cart.id,item:'stone',quantity:12},NOW+30);
  act(world,playerId,{type:'cart',mode:'start',cartId:cart.id},NOW+40);
  for(let step=1;step<CARGO_ROUTE.length;step++){
    tick(world,NOW+40+step*CART_STEP_MS);assert.deepEqual([cart.x,cart.y],CARGO_ROUTE[step],`route step ${step}`);assert.equal(cart.cargo.stone,12);
  }
  const at=NOW+40+(CARGO_ROUTE.length-1)*CART_STEP_MS;
  assert.equal(cart.moving,false);assert.equal(cart.status,'end');
  act(world,playerId,{type:'cart',mode:'unload',cartId:cart.id,item:'stone',quantity:12},at+1);
  assert.equal(p.inventory.stone,initialStone);assert.equal(p.balance,initialBalance);assert.equal(view(world,playerId,at+1).region.carts[0].load,0);
  assert.equal(p.status,'active');assert.equal(p.regionId,startRegionId);
});

test('health and gameplay responses use the same canonical version as the engine',async()=>{
  const db=testDatabase();try{
    const health=await handleGameRequest(new Request('https://practice.example/api/health'),{DB:db},{now:NOW});
    assert.equal(health.status,200);assert.equal((await health.json()).version,VERSION);
    const response=await handleGameRequest(new Request('https://practice.example/api/game?room=practice-check'),{DB:db},{now:NOW});
    assert.equal(response.status,200);const data=await response.json();assert.equal(data.state.version,VERSION);assert.equal(data.state.serverVersion,VERSION);
  }finally{db.close();}
});
