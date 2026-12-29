import test from 'node:test';
import assert from 'node:assert/strict';
import {advancePractice,createPracticeScenario,practiceCommand,PRACTICE_LESSONS} from '../components/game/practice-scenarios.mjs';
import {currentPracticeStep,practiceGuideIssue,restorePracticeGuide} from '../components/game/practice-guide.mjs';

const now=1796700000000;
const scenario=kind=>createPracticeScenario(kind,now);
const region=s=>s.world.regions[s.startRegionId];
const player=s=>s.world.players[s.playerId];
const run=(s,type,props={})=>practiceCommand(s,{type,...props}).session;
const checkpoint=s=>({index:currentPracticeStep(s),session:s,actor:s.playerId});
const issue=s=>practiceGuideIssue(s);

test('every guided lesson starts with executable preconditions',()=>{
 for(const {id}of PRACTICE_LESSONS)assert.equal(issue(scenario(id)),null,id);
});

test('guide clears an occupied target without crediting the task or moving a separate construction',()=>{
 const start=scenario('inventory');
 let s=run(start,'torch',{x:0,y:0});
 s=run(s,'place',{x:2,y:0,item:'stone'});
 assert.equal(currentPracticeStep(s),0);
 assert.match(issue(s).text,/已被占用/);
 const restored=restorePracticeGuide(s,issue(s),[checkpoint(start)]).session;
 assert.equal(region(restored).tiles[0].torch,null);
 assert.equal(region(restored).tiles[2].deployment.kind,'stone');
 assert.equal(player(restored).inventory.torch,player(start).inventory.torch);
 assert.equal(currentPracticeStep(restored),0);
 assert.equal(issue(restored),null);
});

test('guide detects a missing target and restores the expected ore from the latest usable checkpoint',()=>{
 const initial=scenario('mine');
 const iron=run(initial,'mine',{x:4,y:4});
 const s=structuredClone(iron);
 region(s).tiles[45].x=-1;
 assert.match(issue(s).text,/已不存在/);
 const result=restorePracticeGuide(s,issue(s),[checkpoint(initial),checkpoint(iron)]);
 assert.equal(result.index,1);
 assert.equal(region(result.session).tiles[44].dug,true);
 assert.equal(region(result.session).tiles[45].outcome.kind,'gold');
 assert.equal(issue(result.session),null);
 assert.equal(region(s).tiles[45].x,-1);
});

test('guide restores expired web and missing item prerequisites without skipping their actions',()=>{
 const start=scenario('web'),webbed=run(start,'mine',{x:4,y:4});
 const expired=advancePractice(webbed,player(webbed).webUntil+1);
 assert.match(issue(expired).text,/蛛网已经解除/);
 const restored=restorePracticeGuide(expired,issue(expired),[checkpoint(start),checkpoint(webbed)]).session;
 assert.ok(player(restored).webUntil>restored.now);
 assert.equal(currentPracticeStep(restored),1);
 assert.equal(issue(restored),null);
 const portal=scenario('portal'),spent=run(portal,'place',{x:0,y:0,item:'obsidian'});
 assert.match(issue(spent).text,/物品不足/);
 assert.equal(player(restorePracticeGuide(spent,issue(spent),[checkpoint(portal)]).session).inventory.obsidian,10);
});
