import assert from 'node:assert/strict';
import {execFileSync} from 'node:child_process';
import {miningDurationMs} from '../game/config.mjs';
const {chromium}=await import(process.env.EPO_PLAYWRIGHT_MODULE||'playwright');
const base=process.env.EPO_QA_ORIGIN||'http://127.0.0.1:4198';
assert.equal(new URL(base).hostname,'127.0.0.1');
const browser=await chromium.launch({channel:'chrome',headless:true});
try{
 const context=await browser.newContext({viewport:{width:1280,height:1000}});
 const page=await context.newPage(),errors=[];
 const protocol=await context.newCDPSession(page);await protocol.send('Performance.enable');
 await page.addInitScript(()=>{
  window.__miningLongTasks=[];
  new PerformanceObserver(list=>window.__miningLongTasks.push(...list.getEntries().map(e=>Math.round(e.duration))))
   .observe({type:'longtask',buffered:true});
 });
 page.on('pageerror',e=>errors.push(String(e)));
 const room='qa-mine-'+Date.now().toString(36);
 await page.goto(base+'/play?room='+room);
 await page.getByPlaceholder('2—16 个字符').fill('连续开采');
 await page.getByRole('button',{name:'准备好了，开始下矿'}).click({timeout:8000});
 await page.locator('.welcome-modal').waitFor({state:'hidden'});
 execFileSync(process.execPath,['scripts/seed-v274-qa.mjs','--local',room,'cadence']);
 await page.reload();
 const tile=x=>page.locator('.world-region.is-primary .mine-tile[data-y="4"][data-x="'+x+'"]');
 await tile(0).waitFor();
 const metricBefore=new Map((await protocol.send('Performance.getMetrics')).metrics.map(item=>[item.name,item.value]));
 const requests=[];
 const {promise:hold,resolve:release}=Promise.withResolvers();
 const {promise:secondHold,resolve:releaseSecond}=Promise.withResolvers();
 await page.route('**/api/game',async route=>{
  const request=route.request(),action=request.method()==='POST'?request.postDataJSON().action:null;
  if(action?.type==='mine'){
   requests.push(action.x);
   if(requests.length===1)await hold;
   else if(requests.length===2)await secondHold;
  }
  await route.continue();
 });
 const points=await Promise.all(Array.from({length:9},(_,x)=>tile(x).boundingBox()));
 const click=({x,y,width,height})=>page.mouse.click(x+width/2,y+height/2);
 const probe=page.evaluate(async()=>{
  const row=Array.from({length:9},(_,i)=>document.querySelector('.world-region.is-primary .mine-tile[data-y="4"][data-x="'+i+'"]'));
  const start=performance.now(),frameGaps=[],levels=[],stages=[],swings=new Set(),textures=[],durations={};
  let previous=start,lastStage='',changedAt=0,fragments=0,overlap=false,unlockedEarly=false,hover=false;
  while(performance.now()-start<15000){
   await new Promise(requestAnimationFrame);
   const frameAt=performance.now();frameGaps.push(frameAt-previous);previous=frameAt;
   for(const cell of row){const pick=cell.querySelector('.pick-swing');if(pick)swings.add(pick);}
   const visual=row[0].querySelector('[data-mining-stage]'),stage=visual.dataset.miningStage;
   if(stage!=='covered'&&stage!==stages.at(-1))stages.push(stage);
   if(stage==='covered')continue;
   const img=visual.querySelector('img.mining-cracks');
   const texture=img?.complete&&img.naturalWidth?(img.dataset.textureSource||img.currentSrc).split('/').at(-1):undefined;
   const step=[4,6,7,8].findIndex(i=>texture===`destroy_stage_${i}.png`)+1;
   const frame=stage==='cracking'?`crack-${step}`:stage==='shattering'&&img?'fracture':stage;
   if(frame!==lastStage){
    if(lastStage)durations[lastStage]=Math.round(frameAt-changedAt);
    lastStage=frame;changedAt=frameAt;
   }
   if(stage==='claimed')break;
   overlap||=!!row[1].querySelector('.pick-swing');
   if(row[0].dataset.dug==='false')unlockedEarly||=row[1].getAttribute('aria-disabled')!=='true';
   if(row.some(cell=>cell.querySelector('.pick-swing'))||row[0].dataset.dug==='false'){
    hover||=row.some(cell=>cell.querySelector('.tile-hover-pick')?.getClientRects().length);
   }
   if(stage==='cracking'||frame==='fracture'){
    const rect=img?.getBoundingClientRect(),cell=visual.getBoundingClientRect();
    const visible=img?.naturalWidth&&Number(getComputedStyle(img).opacity)===1&&rect.width>=cell.width-1&&rect.left<=cell.left+1&&rect.right>=cell.right-1;
    if(stage==='cracking'&&step&&visible&&step!==levels.at(-1)){
     levels.push(step);textures.push(texture);
    }
    if(frame==='fracture'&&(!visible||texture!=='destroy_stage_9.png'||visual.querySelector('.mining-fragment')))throw new Error('Final crack must be visible on intact ore');
   }
   if(stage==='shattering')fragments=Math.max(fragments,visual.querySelectorAll('.mining-fragment img').length);
  }
  const sortedFrames=[...frameGaps].sort((a,b)=>a-b);
  return {elapsed:Math.round(performance.now()-start),levels,textures,durations,fragments,overlap,unlockedEarly,hover,stages,swings:swings.size,opened:row.map(cell=>cell.dataset.dug==='true'),queued:document.querySelectorAll('[data-mine-queued]').length,longTasks:window.__miningLongTasks,maxFrame:Math.round(Math.max(...frameGaps)),p95Frame:Math.round(sortedFrames[Math.floor(sortedFrames.length*.95)]||0)};
 });
 // A slow response must hold the final crack, not open the block speculatively.
 try{
  for(const point of points)await click(point);
  await tile(0).locator('[data-mining-stage="cracked"]').waitFor({timeout:6000});
  assert.equal(await tile(0).getAttribute('data-dug'),'false');
  assert.equal(await tile(0).locator('.pick-swing').count(),0);
  assert.deepEqual(requests,[0]);
 }finally{release();}
 const waitForPick=x=>page.waitForFunction(x=>document.querySelector(`.world-region.is-primary .mine-tile[data-y="4"][data-x="${x}"]`)?.getAttribute('aria-disabled')==='false',x,{timeout:6000});
 // Start a real second request before the first tile finishes. Holding its
 // receipt also checks that the first tile cannot unlock a third request.
 let results;
 try{
  await waitForPick(1);
  await click(points[1]);
  results=await probe;
  await tile(1).locator('[data-mining-stage="cracked"]').waitFor({timeout:6000});
  await click(points[2]);
  assert.deepEqual(requests,[0,1]);
 }finally{releaseSecond();}
 assert.deepEqual(results.levels,[1,2,3,4]);
 assert.deepEqual(results.textures,[4,6,7,8].map(i=>`destroy_stage_${i}.png`));
 for(const step of results.levels)assert.ok(results.durations[`crack-${step}`]>=miningDurationMs(50),`Crack ${step} was skipped or too short`);
 assert.ok(results.durations.ore>=miningDurationMs(250)&&results.durations.fracture>=miningDurationMs(50)&&results.durations.shattering>=miningDurationMs(160));
 assert.ok(results.durations.fracture+results.durations.shattering>=miningDurationMs(250));
 assert.equal(results.fragments,9);
 assert.equal(results.overlap,true,'the next swing should not wait for the first burst');
 assert.equal(results.unlockedEarly,false);
 assert.equal(results.hover,false);
 assert.deepEqual(results.stages,['cracking','cracked','ore','shattering','claimed']);
 assert.equal(results.swings,2);
 assert.deepEqual(results.opened,[true,...Array(8).fill(false)]);
 for(let x=2;x<9;x++){
  await waitForPick(x);
  await tile(x).click({timeout:4000});
  await tile(x).locator('[data-mining-stage="cracking"]').waitFor({timeout:3000});
 }
 await Promise.all(points.map((_,x)=>tile(x).locator('[data-mining-stage="claimed"]').waitFor({timeout:6000})));
 assert.deepEqual(requests,[0,1,2,3,4,5,6,7,8]);
 const metricAfter=new Map((await protocol.send('Performance.getMetrics')).metrics.map(item=>[item.name,item.value]));
 const metrics={};
 for(const name of ['TaskDuration','ScriptDuration','LayoutDuration','RecalcStyleDuration','DevToolsCommandDuration','Nodes','LayoutCount','RecalcStyleCount'])
  metrics[name]=Math.round(((metricAfter.get(name)||0)-(metricBefore.get(name)||0))*1000)/1000;
 results.metrics=metrics;
 console.log(JSON.stringify(results));
 const data=await (await page.request.get(base+'/api/game?room='+room)).json();
 assert.equal(data.state.self.mined,9);
 assert.equal(data.state.self.inventory.iron,9);
 assert.equal(data.state.self.tools.length,8);
 assert.deepEqual(errors,[]);
 for(let x=0;x<9;x++)assert.equal(await tile(x).getAttribute('data-dug'),'true');
 assert.equal(results.queued,0);
 await page.screenshot({path:'.sites-runtime/cadence-v283-check.png'});
}finally{await browser.close();}
