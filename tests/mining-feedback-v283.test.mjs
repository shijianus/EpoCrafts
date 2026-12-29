import test from 'node:test';
import assert from 'node:assert/strict';
import {createPracticeScenario,practiceCommand,advancePractice} from '../components/game/practice-scenarios.mjs';
import {MINING_MS,EXPLOSION_FUSE_MS} from '../game/config.mjs';

const now=1861000000000;
const dig=(session,x,at)=>practiceCommand(session,{type:'mine',x,y:0},at).session;

for(const fuse of [false,true]){
 test(`early clicks are discarded, not replayed after ${fuse?'a personal fuse':'a normal strike'}`,()=>{
  const start=createPracticeScenario('regions',now);
  if(fuse)start.world.regions[start.startRegionId].tiles[0].outcome={kind:'tnt',percent:14};
  const first=dig(start,0,now);
  const ready=first.state.self.mineReadyAt;
  assert.equal(ready,now+(fuse?EXPLOSION_FUSE_MS:MINING_MS));
  for(let x=1;x<8;x++)assert.throws(()=>dig(first,x,now+x),/尚未结算/);
  assert.throws(()=>dig(first,1,ready-1),/尚未结算/);
  const idle=advancePractice(first,ready+2000);
  assert.equal(idle.state.self.mined,1);
  assert.ok(idle.state.region.tiles.slice(1,8).every(tile=>!tile.dug));
  const second=dig(idle,1,idle.now);
  assert.equal(second.state.self.mined,2);
  assert.equal(second.state.region.tiles[1].dug,true);
 });
}
