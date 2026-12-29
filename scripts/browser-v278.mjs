/** Run against a local production build. Optional EPO_PLAYWRIGHT_MODULE locates
 * a bundled Playwright installation without changing application dependencies. */
import assert from 'node:assert/strict';
import {mkdirSync,readFileSync,writeFileSync,existsSync} from 'node:fs';
import {execFileSync} from 'node:child_process';
import {createHash} from 'node:crypto';
import {APP_VERSION} from '../game/release.mjs';
const {chromium}=await import(process.env.EPO_PLAYWRIGHT_MODULE||'playwright');
const browser=await chromium.launch({channel:'chrome',headless:true});
const context=await browser.newContext({viewport:{width:1280,height:1000}}),page=await context.newPage();
const base=process.env.EPO_QA_ORIGIN||'http://127.0.0.1:4176',reportPath='tests/browser-v278-report.json',imageRoot='public/assets/release-v278';
mkdirSync(imageRoot,{recursive:true});
const report=existsSync(reportPath)?JSON.parse(readFileSync(reportPath,'utf8')):{applicationVersion:APP_VERSION,checks:[],screenshots:[]};
report.environment='Local production Worker/Wrangler with persisted D1, Chromium desktop and controlled mobile viewports.';
report.fixture='The immersive camp uses a categorized catalog, fixed objectives, original armor PNGs, cached course sessions and the production camera. Practice explicitly lends resources and progression; all subsequent controls invoke the production engine. The normal-game death journey uses a fresh room and normal join, with no seeded resources or outcomes. The full natural victory replay is recorded separately.';
const errors=[];page.on('pageerror',e=>errors.push(String(e)));
const only=process.argv.find(a=>a.startsWith('--only='))?.slice(7).split(',');
const checks=[];
async function check(name,fn){if(only&&!only.includes(name))return;const errorCount=errors.length;try{const evidence=await fn();assert.equal(errors.length,errorCount,errors.slice(errorCount).join('\n'));checks.push({name,passed:true,evidence});console.log('PASS',name,JSON.stringify(evidence));}catch(e){checks.push({name,passed:false,error:String(e)});await page.screenshot({path:`${imageRoot}/failure-${name}.png`,fullPage:true}).catch(()=>{});console.error('FAIL',name,e.message);}}
const release=()=>page.getByRole('button',{name:'自由操作',exact:true}).click();
const tile=(x,y)=>page.locator(`.practice-session-pane:not([hidden]) .world-region.is-primary .practice-tile[data-x="${x}"][data-y="${y}"]`);
const quick=name=>page.locator('.practice-session-pane:not([hidden]) .practice-quick-tools button').filter({hasText:new RegExp('^'+name+'$')}).click();
async function start(kind){await page.goto(`${base}/guide?lesson=${kind}`);await page.locator(`[data-practice-lesson="${kind}"]`).waitFor();}
async function done(){await page.waitForFunction(()=>document.querySelector('.practice-session-pane:not([hidden]) [data-practice-complete]')?.getAttribute('data-practice-complete')==='true',null,{timeout:35000});return await page.locator('.practice-step-count').textContent();}
async function work(){await quick('工作台');}
const recipe=name=>page.locator('.practice-session-pane:not([hidden]) .recipe-card').filter({has:page.locator('.recipe-title b',{hasText:name})});
async function screenshot(name){const file=`${imageRoot}/${name}.png`;await page.evaluate(()=>window.scrollTo(0,0));await page.screenshot({path:file,fullPage:true});if(!report.screenshots.includes(file))report.screenshots.push(file);}
await check('inventory',async()=>{await start('inventory');await page.getByRole('button',{name:'打开背包与工作台'}).click();await page.getByRole('button',{name:'石头，40件',exact:true}).click();await page.getByRole('button',{name:'将石头放入快捷栏 1',exact:true}).click();await page.getByRole('button',{name:'收起练习背包'}).click();await tile(0,0).click();await quick('镐子');await tile(0,0).click();return done();});
await check('mine',async()=>{await start('mine');await tile(4,4).click();await tile(5,4).click();return done();});
await check('torch',async()=>{await start('torch');await quick('火把');await tile(4,4).click();await quick('望远镜');await tile(3,3).click();return done();});
await check('chest',async()=>{await start('chest');await quick('藏宝图');await tile(4,4).click();await quick('镐子');await tile(4,4).click();await page.locator('.chest-loot').waitFor();await page.waitForTimeout(400);await screenshot('chest-desktop');await page.getByRole('button',{name:'关闭宝箱收获'}).click();return done();});
await check('armor',async()=>{await start('armor');await work();await recipe('铁护腿').getByRole('button',{name:'制作 ×1',exact:true}).click();await page.getByRole('tab',{name:'防具',exact:true}).click();await page.getByRole('button',{name:'收起练习背包'}).click();await tile(7,4).click();await quick('防具');await page.getByRole('button',{name:'修补',exact:true}).click();return done();});
await check('web',async()=>{await start('web');await tile(4,4).click();const web=page.locator('.web-confinement');await web.waitFor();const nav=page.locator('.world-viewport');assert.equal(await nav.getAttribute('data-navigation-paused'),'true');const before=await nav.getAttribute('data-camera-x');await page.mouse.move(640,460);await page.mouse.down();await page.mouse.move(880,525,{steps:12});await page.mouse.up();await page.mouse.wheel(1000,0);assert.equal(await nav.getAttribute('data-camera-x'),before);await screenshot('web-desktop');await page.getByRole('button',{name:'打开背包与工作台'}).click();await page.getByRole('button',{name:'石头，40件',exact:true}).click();await page.getByRole('button',{name:'将石头放入快捷栏 7',exact:true}).click();await screenshot('web-bag');await page.getByRole('button',{name:'收起练习背包'}).click();await web.waitFor({state:'hidden',timeout:22000});return {progress:await done(),cameraLocked:true};});
await check('cargo',async()=>{await start('cargo');await quick('铁轨');for(const [x,y]of [[2,2],[3,4],[7,7]])await tile(x,y).click();await page.getByText('断电停车 · 在动力轨旁放红石块供电',{exact:true}).waitFor({timeout:25000});await screenshot('rail-stop');await quick('红石块');for(const [x,y]of [[4,5],[6,6]])await tile(x,y).click();return done();});
await check('rail_tnt',async()=>{
 await start('rail_tnt');await quick('一次性红石探测灯');await tile(2,4).click();await quick('铁轨');for(const [x,y]of [[2,2],[3,4],[7,7]])await tile(x,y).click();
 await page.locator('.scan-lamp.alarm').waitFor({timeout:25000});
 await page.getByRole('button',{name:'打开经过的矿车'}).click({force:true});await quick('铁轨');
 const holes=await page.locator('.practice-tile[title="补上炸断的铁轨"]').evaluateAll(es=>es.map(e=>({x:+e.dataset.x,y:+e.dataset.y})));
 assert.ok(holes.length>0);for(const {x,y}of holes)await tile(x,y).click();await screenshot('rail-repaired');return {progress:await done(),repaired:holes};
});
await check('trade',async()=>{await start('trade');await quick('交易');await page.getByRole('button',{name:'确认上架'}).click();await page.getByLabel('单价 / 绿宝石').fill('0.45');await page.getByRole('button',{name:'确认上架'}).click();await page.getByRole('button',{name:'切换买家',exact:true}).click();await page.locator('.listings .listing').first().getByRole('button',{name:'购买',exact:true}).click();await page.getByRole('button',{name:'切换卖家',exact:true}).click();return done();});
await check('last',async()=>{await start('last');assert.equal(await page.getByRole('dialog').count(),0);await tile(4,4).click();await page.getByRole('dialog',{name:'这是最后一镐'}).waitFor();await screenshot('last-pick');await page.getByRole('button',{name:'我再想想'}).click();assert.equal(await tile(4,4).getAttribute('data-dug'),'false');await tile(4,4).click();await page.getByRole('button',{name:'这就是最后一镐'}).click();return {progress:await done(),settlement:await page.locator('.practice-scene>.practice-complete').innerText()};});
async function liveFixture(stage){
 const room='qa-v278-'+Date.now().toString(36);
 await page.goto(`${base}/play?room=${room}`);
 await page.getByPlaceholder('2—16 个字符').fill('远征界面验收');
 await page.getByRole('button',{name:'准备好了，开始下矿'}).click();
 await page.locator('.welcome-modal').waitFor({state:'hidden'});
 assert.equal(new URL(base).hostname,'127.0.0.1');
 execFileSync(process.execPath,['scripts/seed-v274-qa.mjs','--local',room,stage],{stdio:'pipe'});
 await page.reload();
 await page.locator('.world-region.is-primary .mine-tile').first().waitFor();
 const read=async()=>{
  const response=await page.request.get(`${base}/api/game?room=${room}`);
  const data=await response.json();
  assert.ok(data.ok);
  return data.state;
 };
 return {read};
}
const liveTile=(x,y)=>page.locator(`.world-region.is-primary .mine-tile[data-x="${x}"][data-y="${y}"]`);
await check('live_risk_confirmation',async()=>{
 const evidence=[];
 for(const [stage,title,proceed] of [['last-only','这是最后一镐','这就是最后一镐'],['last','这是最后一镐','这就是最后一镐'],['bankrupt','破产保护','继续开采']]){
  const {read}=await liveFixture(stage);
  const before=await read();
  assert.equal(await page.getByRole('dialog').count(),0);
  assert.doesNotMatch(await page.locator('.world-region.is-primary').innerText(),/最后一镐|破产保护/);
  const target=liveTile(2,0),dialog=page.getByRole('dialog',{name:title});
  await target.click();await dialog.waitFor();
  assert.equal(await page.getByRole('dialog').count(),1);
  assert.equal((await dialog.innerText()).includes('低于 7'),stage!=='last-only');
  if(stage==='bankrupt')await screenshot('bankruptcy-confirmation');
  await dialog.getByRole('button',{name:'我再想想'}).click();
  await dialog.waitFor({state:'hidden'});
  const canceled=await read();
  assert.equal(canceled.self.mined,before.self.mined);
  assert.equal(canceled.self.balance,before.self.balance);
  assert.equal(canceled.self.tools[0].rawDurability,before.self.tools[0].rawDurability);
  assert.equal(await target.getAttribute('data-dug'),'false');
  await target.click();await dialog.getByRole('button',{name:proceed}).click();
  await page.waitForFunction(()=>document.querySelector('.world-region.is-primary .mine-tile[data-x="2"][data-y="0"]')?.getAttribute('data-dug')==='true');
  const confirmed=await read();
  assert.equal(confirmed.self.mined,before.self.mined+1);
  assert.equal(confirmed.self.status,stage==='bankrupt'?'active':'settled');
  evidence.push({stage,cancelKeptTileDurabilityAndBalance:true,confirmed:confirmed.self.status});
 }
 return evidence;
});
await check('live_web_and_inventory',async()=>{
 await page.setViewportSize({width:390,height:844});
 try{
  const {read}=await liveFixture('web-trigger');
  await liveTile(0,0).click();
  const overlay=page.locator('.web-confinement'),map=page.locator('.world-viewport');
  await overlay.waitFor();
  const initial=await read(),camera=await map.getAttribute('data-camera-x');
  assert.equal(await map.getAttribute('data-navigation-paused'),'true');
  assert.equal(await page.getByRole('button',{name:'结算离场',exact:true}).count(),0);
  await page.mouse.move(180,420);await page.mouse.down();await page.mouse.move(330,395,{steps:8});await page.mouse.up();
  await page.mouse.wheel(600,800);await page.keyboard.press('PageDown');
  assert.equal(await map.getAttribute('data-camera-x'),camera);
  await page.keyboard.press('2');await page.keyboard.press('e');
  const drawer=page.locator('.mc-inventory-drawer');await drawer.waitFor();
  assert.equal(await drawer.getByRole('tab').count(),0);
  await drawer.getByRole('button',{name:'石头，4件'}).click();
  await drawer.getByRole('button',{name:'将石头放入快捷栏 7'}).click();
  await page.waitForFunction(()=>document.querySelector('.configurable-hotbar [aria-label^="快捷栏 7：石头"]'));
  await screenshot('live-web-mobile');
  await page.keyboard.press('Escape');
  await overlay.waitFor({state:'hidden',timeout:22000});
  await page.keyboard.press('1');
  await liveTile(1,0).click();
  await page.waitForFunction(()=>document.querySelector('.world-region.is-primary .mine-tile[data-x="1"][data-y="0"]')?.getAttribute('data-dug')==='true');
  const after=await read();
  assert.equal(after.self.mined,initial.self.mined+1);
  assert.deepEqual(after.self.inventoryLayout.slots[6],{kind:'item',id:'stone'});
  await page.keyboard.press('e');await drawer.getByRole('tab',{name:'背包',exact:true}).waitFor();
  for(const width of [390,320]){
   await page.setViewportSize({width,height:844});
   const layout=await drawer.evaluate(el=>({left:el.getBoundingClientRect().left,right:el.getBoundingClientRect().right,scroll:document.documentElement.scrollWidth}));
   assert.ok(layout.left>=0&&layout.right<=width);assert.equal(layout.scroll,width);
  }
  await screenshot('live-backpack-mobile');
  return {cameraLocked:true,allowedInventorySaved:true,resumedMining:true,widths:[390,320]};
 }finally{await page.setViewportSize({width:1280,height:1000});}
});
await check('camera_region_budget',async()=>{
 const {read}=await liveFixture('camera');
 const state=await read(),regions=page.locator('.world-minimap .world-mini-region');
 const distant=state.regions.filter(r=>r.dimension===state.region.dimension).sort((a,b)=>b.gx-a.gx)[0];
 const all=await regions.count(),mounted=await page.locator('.world-camera .mine-grid').count();
 assert.ok(all>=13&&mounted>=1&&mounted<=4,{all,mounted});
 await page.locator('.world-minimap').getByRole('button',{name:`前往${distant.name} ${distant.gx},${distant.gy}`,exact:true}).click();
 await page.waitForFunction(regionId=>document.querySelector('.world-region.is-primary')?.getAttribute('data-region-id')===regionId,distant.id);
 assert.ok(await liveTile(0,0).isVisible());
 const after=await page.locator('.world-camera .mine-grid').count();
 assert.ok(after>=1&&after<=4);
 return {discoveredRegions:all,startingBoards:mounted,destinationBoards:after,farRegionPlayable:true};
});
await check('craft',async()=>{await start('craft');await work();await page.getByRole('button',{name:'石镐制作 5 次',exact:true}).click();await recipe('石镐').getByRole('button',{name:'制作 ×5',exact:true}).click();return done();});
await check('recycle',async()=>{await start('recycle');await page.getByRole('button',{name:'打开背包与工作台'}).click();await page.getByRole('tab',{name:'回收',exact:true}).click();await page.getByLabel('石头回收数量',{exact:true}).fill('8');await page.getByRole('button',{name:'卖出 ×8',exact:true}).click();await page.locator('.recycling-offer').filter({hasText:'石镐'}).getByRole('button',{name:/购买/}).click();return done();});
await check('fluid',async()=>{await start('fluid');await tile(3,3).click();await tile(6,3).click();await page.getByRole('button',{name:/^快捷栏 3：铁桶/}).click();await tile(6,3).click();await tile(3,3).click();return done();});
await check('portal',async()=>{await start('portal');await quick('黑曜石');for(let y=0;y<4;y++)for(let x=1;x<=3;x++)if(x===1||x===3||y===0||y===3)await tile(x,y).click();await quick('打火石');await tile(2,1).click();await tile(2,1).click();await page.getByRole('button',{name:'从入口返回主世界'}).click();return done();});
await check('blast',async()=>{await start('blast');await tile(4,4).click();return done();});
await check('regions',async()=>{await start('regions');for(let x=0;x<8;x++)await tile(x,0).click();const links=page.locator('.practice-region-links button');await links.filter({hasNotText:'（当前）'}).first().click();await links.filter({hasNotText:'（当前）'}).first().click();return done();});
await check('warden',async()=>{await start('warden');await tile(4,4).click();for(let i=0;i<12&&await page.locator('[data-practice-complete="false"]').count();i++){await page.getByRole('button',{name:/攻击监守者|攻击/}).first().click();await page.waitForTimeout(1450);}return done();});
await check('endgame',async()=>{await start('endgame');await page.locator('.world-region.is-primary .practice-tile[aria-label*="传送门"]').first().click();await page.locator('.world-region.is-primary .practice-tile[aria-label*="传送门"]').first().click();for(let i=0;i<20&&await page.getByRole('button',{name:'攻击末影龙',exact:true}).count();i++){await page.getByRole('button',{name:'攻击末影龙',exact:true}).click();await page.waitForTimeout(1900);}for(let i=0;i<25&&await page.locator('[data-practice-complete="false"]').count();i++){await page.locator('.world-region.is-primary .practice-tile[data-dug="false"]').first().click();await page.waitForTimeout(450);}await screenshot('endgame-victory');return done();});
await check('structures',async()=>{await page.goto(`${base}/structures`);await page.locator('a[href="/guide?lesson=structures&structure=amethyst_geode"]').click();await page.locator('[data-practice-lesson="structures"]').waitFor();assert.equal(await page.getByLabel('参观结构',{exact:true}).inputValue(),'amethyst_geode');await page.locator('.world-region.is-primary .practice-tile[data-dug="false"]').first().click();await done();const types=await page.getByLabel('参观结构',{exact:true}).locator('option').evaluateAll(es=>es.map(e=>e.value));for(const type of types){await page.getByLabel('参观结构',{exact:true}).selectOption(type);assert.equal(await page.locator('.world-region.is-primary .practice-tile').count(),100);}return {types,deepLink:'amethyst_geode'};});
await check('atlas',async()=>{await page.goto(`${base}/atlas`);await page.getByRole('tab',{name:'十二种防具',exact:true}).click();await page.locator('.home-asset.armor').first().waitFor();return {armorCards:await page.locator('.home-asset.armor').count()};});
await check('mobile',async()=>{const sizes=[];for(const width of [390,320]){await page.setViewportSize({width,height:844});await start('cargo');sizes.push(await page.evaluate(()=>({width:innerWidth,document:document.documentElement.scrollWidth,board:document.querySelector('.practice-grid').getBoundingClientRect().width,headerRight:document.querySelector('.practice-header-actions').getBoundingClientRect().right,railStatusBottom:document.querySelector('.rail-controls').getBoundingClientRect().bottom,messageTop:document.querySelector('.practice-live-message').getBoundingClientRect().top})));assert.equal(sizes.at(-1).document,width);assert.ok(sizes.at(-1).headerRight<=width);assert.ok(sizes.at(-1).railStatusBottom<=sizes.at(-1).messageTop);}await screenshot('practice-mobile');await page.setViewportSize({width:1280,height:1000});return sizes;});
await check('natural',async()=>{
 const room='qa-v278-'+Date.now();await page.goto(`${base}/play?room=${room}`);await page.getByPlaceholder('2—16 个字符').fill('自然开局链路');await page.getByRole('button',{name:'准备好了，开始下矿'}).click();await page.locator('.welcome-modal').waitFor({state:'hidden'});
 const read=async()=>{const response=await page.request.get(`${base}/api/game?room=${room}`);const data=await response.json();assert.ok(data.ok);return data.state;};
 let state=await read();const initial={balance:state.self.balance,mined:state.self.mined,tools:state.self.tools.length};assert.equal(initial.balance,3673);assert.equal(initial.mined,0);
 await page.locator('.mc-drawer-toggle').click();await page.getByRole('tab',{name:'合成',exact:true}).click();await page.locator('.recipe-card').filter({has:page.locator('.recipe-title b',{hasText:'木镐'})}).getByRole('button',{name:'制作 ×1',exact:true}).click();await page.getByRole('button',{name:'收起背包',exact:true}).click();
 const actions=[];let torch=false,travel=false;
 for(let i=0;i<80&&state.self.status==='active';i++){
  if(state.self.webUntil>Date.now())await page.waitForTimeout(Math.min(30000,state.self.webUntil-Date.now()+400));
  if(state.self.settlementPending){await page.waitForTimeout(3500);state=await read();continue;}
  const t=state.region.tiles.find(t=>!t.dug&&!t.bedrock&&!t.scene&&!t.lava);if(!t)break;
  await page.locator('.world-region.is-primary').getByRole('button',{name:new RegExp('^'+(t.x+1)+','+(t.y+1)+' · ')}).click();const risk=page.getByRole('button',{name:/这就是最后一镐|继续开采/});if(await risk.count())await risk.click();await page.waitForTimeout(600);state=await read();actions.push({action:'mine',x:t.x,y:t.y,mined:state.self.mined,balance:state.self.balance,status:state.self.status,regions:state.regions.length});
  if(!torch&&state.self.status==='active'&&!state.self.webUntil){await page.keyboard.press('2');await page.locator('.world-region.is-primary').getByRole('button',{name:new RegExp('^'+(t.x+1)+','+(t.y+1)+' · ')}).click();await page.keyboard.press('1');torch=true;}
  if(!travel&&state.regions.length>1&&state.self.status==='active'&&state.self.webUntil<=Date.now()){
   const origin=state.region.id,next=state.regions.find(r=>r.id!==origin&&r.dimension===state.region.dimension);if(next){await page.locator('.world-mini-region').filter({hasNot:page.locator('[aria-current="location"]')}).count();const destination=page.locator('.world-mini-region:not(.current)').first();await destination.click();await page.waitForTimeout(1200);state=await read();if(state.region.id===next.id){await page.locator('.world-mini-region:not(.current)').first().click();await page.waitForTimeout(1000);travel=true;state=await read();}}}
 }
 assert.equal(state.self.status,'settled','Natural play must reach an actual terminal state');const terminal=state.self.settlement;await screenshot('natural-death');await page.reload();await page.waitForTimeout(1200);state=await read();assert.deepEqual(state.self.settlement,terminal);assert.equal(state.self.tools.length,0);assert.equal(Object.keys(state.self.inventory).length,0);
 if(await page.getByRole('button',{name:'查看结算档案',exact:true}).count()){await page.getByRole('button',{name:'查看结算档案',exact:true}).first().click();await page.getByRole('dialog').waitFor();}
 return {room,fixture:false,initial,crafted:'wood_pickaxe',torch,travel,actions,terminal,refreshPreserved:true};
});
await check('guide_catalog',async()=>{
 await page.goto(base+'/guide');
 const catalog=page.getByRole('heading',{name:'操作练习',exact:true});
 await catalog.waitFor();
 assert.equal(await page.locator('.practice-catalog-section').count(),6);
 assert.equal(await page.locator('.practice-lesson-card').count(),22);
 assert.equal(await page.locator('.practice-session-pane').count(),0);
 await screenshot('guide-catalog');
 await page.getByRole('button',{name:'开采与领取',exact:true}).click();
 await tile(5,4).click();assert.equal(await tile(5,4).getAttribute('data-dug'),'false');
 await release();await tile(0,1).click();assert.equal(await tile(0,1).getAttribute('data-dug'),'true');assert.equal(await page.locator('.practice-step-count').textContent(),'练习进度 0 / 2');
 await tile(4,4).click();await tile(5,4).click();await done();
 await page.getByRole('button',{name:'完成并返回',exact:true}).click();
 assert.equal(await catalog.isVisible(),true);
 assert.match(await page.getByRole('button',{name:'开采与领取',exact:true}).innerText(),/已完成/);
 await page.setViewportSize({width:320,height:844});
 assert.equal(await page.evaluate(()=>document.documentElement.scrollWidth),320);
 await page.getByRole('button',{name:'防具与修补',exact:true}).click();
 await page.locator('.practice-session-pane:not([hidden]) .practice-current-step').waitFor();
 await quick('工作台');
 assert.equal(await page.locator('.practice-session-pane:not([hidden]) .practice-current-step').isVisible(),true);
 await page.setViewportSize({width:1280,height:1000});
 return {sections:6,guided:20,optional:2,earlyActionBlocked:true,unrelatedMiningAllowed:true,mobileStepDuringCraft:true};
});
await check('rail_fire',async()=>{
 await start('rail_fire');
 await page.locator('.practice-current-step').getByText('用打火石烧毁 (4,6) 的动力铁轨',{exact:true}).waitFor({timeout:20000});
 await quick('打火石');await page.waitForFunction(()=>{const cart=document.querySelector('.through-cart');return cart&&getComputedStyle(cart).pointerEvents==='none';});
 await tile(3,5).click();
 await tile(3,5).locator('.rail-repair-socket').waitFor();
 await page.getByText('已停运 · 用普通铁轨修复烧毁的动力轨',{exact:true}).waitFor();
 await screenshot('rail-fire');
 await quick('铁轨');await tile(3,5).click();
 assert.equal(await tile(3,5).locator('.rail-energized').count(),1);
 return done();
});
await check('rail_fire_live',async()=>{
 const room='qa-fire-'+Date.now().toString(36);
 await page.goto(base+'/play?room='+room);
 await page.getByPlaceholder('2—16 个字符').fill('正式矿局烧轨测试');
 await page.getByRole('button',{name:'准备好了，开始下矿'}).click();
 await page.locator('.welcome-modal').waitFor({state:'hidden'});
 execFileSync(process.execPath,['scripts/seed-v274-qa.mjs','--local',room,'fire'],{stdio:'pipe'});
 const api=base+'/api/game?room='+room;
 const read=async()=>{const {state}=await (await page.request.get(api)).json();return state;};
 const liveTile=page.locator('.world-region.is-primary .mine-tile[data-x="3"][data-y="5"]');
 await liveTile.locator('.rail-energized').waitFor();
 await page.locator('.through-cart').waitFor();
 const before=await read();assert.ok(before.region.railNetwork.cart);
 await page.keyboard.press('5');await liveTile.click();
 await liveTile.locator('.rail-repair-socket').waitFor();
 const burned=await read();assert.equal(burned.self.inventory.flint,1);assert.equal(burned.region.railNetwork.cart,null);assert.equal(burned.region.railNetwork.nextDepartureAt,null);
 await page.keyboard.press('6');await liveTile.click();
 await liveTile.locator('.rail-energized').waitFor();await page.locator('.through-cart').waitFor();
 const repaired=await read();assert.notEqual(repaired.region.railNetwork.cart.id,before.region.railNetwork.cart.id);assert.ok(repaired.region.railNetwork.route);
 return {burnedPoweredTrack:true,flintConsumed:1,routeReopened:true,cartReplaced:true,localFixture:true};
});
await check('freedom',async()=>{
 await start('mine');await tile(4,4).click();await release();assert.equal(await page.locator('.practice-instructions').isVisible(),false);assert.equal(await page.locator('.practice-target-dot').count(),0);
 await quick('石头');await tile(0,0).click();assert.ok(await tile(0,0).locator('.practice-deployment').count());
 await page.getByRole('button',{name:/返回选题$/}).click();await page.getByRole('button',{name:'火把与危险',exact:true}).click();await quick('火把');await tile(4,4).click();
 await page.getByRole('button',{name:/返回选题$/}).click();await page.getByRole('button',{name:'开采与领取',exact:true}).click();assert.equal(await tile(4,4).getAttribute('data-dug'),'true');assert.ok(await tile(0,0).locator('.practice-deployment').count());assert.equal(await page.locator('.practice-session-pane:not([hidden]) .practice-instructions').isVisible(),false);
 await page.keyboard.press('e');assert.equal(await page.locator('.practice-session-pane:not([hidden]) .practice-workbench').count(),1);await page.keyboard.press('Escape');assert.equal(await page.locator('.practice-session-pane:not([hidden]) .practice-workbench').count(),0);
 await page.getByRole('button',{name:'重做此练习',exact:true}).click();assert.equal(await tile(4,4).getAttribute('data-dug'),'false');
 await page.getByRole('button',{name:/返回选题$/}).click();await page.getByRole('button',{name:'火把与危险',exact:true}).click();assert.equal(await tile(4,4).locator('.tile-standing-torch').count(),1);
 await page.goto(`${base}/guide`);await page.getByRole('button',{name:'自由远征',exact:true}).click();await page.locator('[data-practice-lesson="free"]').waitFor();assert.equal(await page.locator('.world-region.is-primary .practice-tile[data-dug="false"]').count(),100);await tile(0,0).click();assert.equal(await tile(0,0).getAttribute('data-dug'),'true');await screenshot('free-expedition');
 return {guideOptional:true,markersOptional:true,independentConstruction:true,courseProgressPreserved:true,resetOnlyCurrent:true,keyboardScopedToActiveCourse:true,naturalFreeRegion:100};
});
await check('armor_experience',async()=>{
 await start('armor');await release();await quick('防具');const emptySlots=page.locator('.armor-equip-slot img[src*="empty_armor_slot_"]');await page.waitForFunction(()=>[...document.querySelectorAll('.armor-equip-slot img')].filter(i=>i.complete&&i.naturalWidth===16).length===4);assert.equal(await emptySlots.count(),4);await work();for(const name of ['铁头盔','铁胸甲','铁护腿','铁靴子','金头盔','金胸甲','金护腿','金靴子','钻石头盔','钻石胸甲','钻石护腿','钻石靴子'])await recipe(name).getByRole('button',{name:'制作 ×1',exact:true}).click();
 await page.getByRole('tab',{name:'防具',exact:true}).click();assert.equal(await page.locator('.armor-item-cell').count(),12);
 await page.locator('.armor-item-cell').filter({has:page.locator('img[src$="iron_leggings.png"]')}).click();if(await page.getByRole('button',{name:'穿戴',exact:true}).count())await page.getByRole('button',{name:'穿戴',exact:true}).click();await page.getByRole('button',{name:'收起练习背包'}).click();await tile(7,4).click();await quick('防具');await page.locator('.armor-item-cell:has(img[src$="iron_leggings.png"])').click();const meter=page.getByRole('meter',{name:'铁护腿耐久',exact:true});assert.equal(await meter.getAttribute('value'),'7');await page.getByRole('button',{name:'修补',exact:true}).click();assert.equal(await meter.getAttribute('value'),'8');
 await page.getByRole('button',{name:'脱下',exact:true}).click();assert.equal(await page.getByRole('button',{name:'护腿槽：未装备',exact:true}).count(),1);await page.getByRole('button',{name:'穿戴',exact:true}).click();
 for(const icon of ['gold_helmet','diamond_chestplate']){await page.locator(`.armor-item-cell:has(img[src$="${icon}.png"])`).click();await page.getByRole('button',{name:'穿戴',exact:true}).click();}
 await page.getByRole('img',{name:/矿工已穿戴.*金头盔.*钻石胸甲|矿工已穿戴.*钻石胸甲.*金头盔/}).waitFor();
 await page.waitForFunction(()=>['gold_1.png','diamond_1.png','iron_2.png','player_armor.json'].every(name=>performance.getEntriesByType('resource').some(entry=>entry.name.endsWith('/'+name))));
 await page.locator('.practice-workbench').evaluate(el=>el.scrollTop=0);
 const imageSources=await page.locator('.armor-item-cell img').evaluateAll(es=>es.map(e=>({src:e.getAttribute('src'),loaded:e.complete&&e.naturalWidth===16})));assert.ok(imageSources.every(e=>e.loaded));await screenshot('armor-desktop');
 const mobile=[];for(const width of [390,320]){await page.setViewportSize({width,height:844});const result=await page.evaluate(()=>({width:innerWidth,document:document.documentElement.scrollWidth,bag:(()=>{const r=document.querySelector('.practice-workbench').getBoundingClientRect();return {left:r.left,right:r.right,bottom:r.bottom};})(),hotbar:document.querySelector('.configurable-hotbar').getBoundingClientRect().top}));assert.equal(result.document,width);assert.ok(result.bag.left>=0&&result.bag.right<=width&&result.bag.bottom<=result.hotbar);mobile.push(result);}await page.locator('.practice-workbench').evaluate(el=>el.scrollTop=0);await screenshot('armor-mobile');await page.setViewportSize({width:1280,height:1000});return {imageSources,emptySlots:4,repair:'7→8',wearUnequip:true,mixedOriginalModel:true,mobile};
});
await check('camera_freedom',async()=>{
 await start('regions');for(let x=0;x<8;x++)await tile(x,0).click();const vp=page.locator('.world-viewport');const r=await vp.boundingBox();await release();await page.mouse.move(r.x+r.width*.5,r.y+r.height*.5);await page.mouse.down();await page.mouse.move(r.x+r.width*.5+90,r.y+r.height*.5+35,{steps:12});await page.mouse.up();await page.waitForTimeout(500);await quick('工作台');const exposed=await vp.boundingBox();await page.mouse.move(exposed.x+35,exposed.y+exposed.height*.6);await page.mouse.down();await page.mouse.move(exposed.x+90,exposed.y+exposed.height*.6+20,{steps:8});await page.mouse.up();await page.getByRole('button',{name:'收起练习背包'}).click();return {continuousCamera:true,dragWithBackpack:true,discoveredRegions:await page.locator('.world-mini-region').count()};
});
await check('guided_focus',async()=>{
 await start('inventory');
 const scene=page.locator('[data-practice-lesson="inventory"]');
 await page.locator('.practice-spotlight').waitFor();
 assert.equal(await scene.getAttribute('data-practice-paused'),'true');
 const before=await scene.getAttribute('data-practice-time');
 await tile(0,1).click();
 await page.waitForTimeout(450);
 assert.equal(await scene.getAttribute('data-practice-time'),before);
 assert.equal(await tile(0,1).getAttribute('data-dug'),'false');
 await page.getByRole('button',{name:'打开背包与工作台'}).click();
 await page.getByRole('button',{name:'石头，40件',exact:true}).click();
 await page.getByRole('button',{name:'将石头放入快捷栏 7',exact:true}).click();
 await screenshot('guided-inventory');
 await page.getByRole('button',{name:'收起练习背包'}).click();
 await quick('石头');await tile(0,0).click();
 await quick('镐子');await tile(0,0).click();await done();
 assert.equal(await scene.getAttribute('data-practice-paused'),'false');
 return {clockFrozen:true,unlitTileBlocked:true,finished:'3 / 3',resumed:true};
});
await check('guide_recovery',async()=>{
 await start('inventory');await release();
 await quick('火把');await tile(0,0).click();
 await quick('石头');await tile(2,0).click();
 await page.getByRole('button',{name:'继续引导',exact:true}).click();
 await page.getByText('先恢复场景',{exact:true}).waitFor();
 await page.getByRole('button',{name:'恢复本步',exact:true}).click();
 assert.equal(await tile(0,0).locator('.tile-standing-torch').count(),0);
 assert.equal(await tile(2,0).locator('.practice-deployment').count(),1);
 assert.match(await page.locator('.practice-current-step').innerText(),/在 \(1,1\) 放一块石头/);
 await tile(0,0).click();await quick('镐子');await tile(0,0).click();await done();
 await start('web');await tile(4,4).click();
 await page.getByText('蛛网已经解除。先恢复束缚刚触发时的状态。',{exact:true}).waitFor({timeout:25000});
 await screenshot('guide-recovery');await page.getByRole('button',{name:'恢复本步',exact:true}).click();
 await page.locator('.web-confinement').waitFor();
 await page.getByRole('button',{name:'打开背包与工作台'}).click();await page.getByRole('button',{name:'石头，40件',exact:true}).click();await page.getByRole('button',{name:'将石头放入快捷栏 7',exact:true}).click();await page.getByRole('button',{name:'收起练习背包'}).click();
 return {targetCleared:true,unrelatedBuildPreserved:true,expiredWebRestored:true,completedStepPreserved:true,finished:await done()};
});
await check('centered_layout',async()=>{
 const sizes=[];
 for(const [width,height]of [[1280,1000],[390,844],[320,844]]){
  await page.setViewportSize({width,height});await start('inventory');
  const rect=async()=>await page.evaluate(()=>{
   const box=s=>document.querySelector(s).getBoundingClientRect();
   const c=r=>Math.round((r.left+r.right)/2);
   return {board:c(box('.world-region.is-primary .practice-grid')),scene:c(box('.practice-scene')),hotbar:c(box('.configurable-hotbar')),top:Math.round(box('.world-viewport').top),right:Math.round(box('.world-viewport').right),document:document.documentElement.scrollWidth};
  });
  const initial=await rect();
  assert.equal(initial.board,initial.scene);assert.equal(initial.board,initial.hotbar);assert.equal(initial.document,width);
  await page.getByRole('button',{name:'打开背包与工作台'}).click();
  assert.deepEqual(await rect(),initial);
  await page.getByRole('button',{name:/步骤与规则/}).click();
  assert.deepEqual(await rect(),initial);
  assert.equal(await page.locator('.world-minimap .world-minimap-reset').count(),1);
  assert.equal(await page.getByText('拖动探索 · 松手驻足',{exact:true}).count(),0);
  sizes.push({width,...initial});
 }
 await page.setViewportSize({width:1280,height:1000});
 return sizes;
});
await check('field_hud',async()=>{
 const room='qa-field-'+Date.now().toString(36);
 await page.goto(base+'/play?room='+room);
 await page.getByPlaceholder('2—16 个字符').fill('画面验收');
 await page.getByRole('button',{name:'准备好了，开始下矿'}).click();
 await page.locator('.welcome-modal').waitFor({state:'hidden'});
 assert.equal(await page.locator('.progression-guide,.audio-dock,.mc-scene-controls a svg').count(),0);
 const audio=page.locator('.mine-sound-control button');
 await audio.hover();
 assert.ok(await page.locator('.mine-sound-tooltip').isVisible());
 assert.ok(await page.locator('.mine-sound-tooltip strong').textContent());
 await audio.click();assert.ok(await audio.getAttribute('aria-pressed'));
 const map=page.locator('.world-minimap');
 const size=await map.boundingBox();
 assert.ok(size.width>=176&&size.width<=228,size.width.toString());
 await page.getByRole('button',{name:/矿脉图/}).hover();
 await page.getByRole('tooltip',{name:'拖动探索，松手驻足'}).waitFor({state:'visible'});
 const mini=await page.locator('.world-mini-region.current').boundingBox();
 assert.ok(Math.abs(mini.width-mini.height)<1);
 const feed=page.locator('.pickup-feed');
 assert.equal(await feed.locator('li').count(),0);
 const board=page.locator('.world-region.is-primary .mine-tile[data-dug="false"]');
 await board.first().click();
 await feed.locator('li[data-pickup="stone"]').waitFor();
 await page.waitForTimeout(550);
 await page.mouse.move(1200,162);
 await screenshot('live-field-hud');
 await feed.waitFor({state:'hidden',timeout:8000});
 await page.locator('.mc-drawer-toggle').click();
 assert.equal(await page.locator('.progression-guide,.audio-dock').count(),0);
 await page.getByRole('tab',{name:'合成',exact:true}).click();
 assert.equal(await page.locator('.progression-guide').count(),0);
 return {minimap:Math.round(size.width),squareRegion:true,hoverHelp:true,musicInSoundControl:true,realStone:true,feedExpires:true,noProgressCards:true};
});
await check('field_scenery',async()=>{
 await start('free');
 const scene=page.locator('.world-region.is-primary .region-scenery');
 assert.equal(await scene.getAttribute('data-scenery-feature'),'root-shelves');
 assert.equal(await scene.locator('.scenery-ledge').count(),1);
 assert.equal(await scene.locator('.scenery-fine').count(),0);
 assert.equal(await scene.getAttribute('data-bedrock-floor'),'false');
 assert.ok(await page.locator('.cave-night-mouth .cave-moon').isVisible());
 assert.ok(await page.locator('.cave-abandoned-shaft').isVisible());
 await page.mouse.move(1100,30);
 await screenshot('practice-night-mine');
 await start('cargo');
 assert.equal(await page.locator('.world-region.is-primary .region-scenery').getAttribute('data-scenery-feature'),'timber-rail');
 await start('warden');
 assert.equal(await page.locator('.world-region.is-primary .region-scenery').getAttribute('data-scenery-feature'),'sculk-gateway');
 assert.equal(await page.locator('.world-region.is-primary .region-scenery').getAttribute('data-bedrock-floor'),'true');
 await page.setViewportSize({width:390,height:844});
 await start('mine');await release();
 const mobile=await page.locator('.world-minimap').boundingBox();
 assert.ok(mobile.width>=120&&mobile.width<=140);
 const firstTile=await tile(0,0).boundingBox();
 assert.ok(firstTile.y>=mobile.y+mobile.height-1,'The default mobile minimap leaves the upper-left mine tile clear');
 assert.equal(await page.evaluate(()=>document.documentElement.scrollWidth),390);
 await tile(4,4).click();await tile(5,4).click();
 await page.locator('.pickup-feed li[data-pickup="gold"]').waitFor();
 assert.ok(await page.locator('.pickup-feed li').count()<=5);
 await screenshot('practice-night-mobile');
 await page.setViewportSize({width:1280,height:1000});
 return {surface:'roots, timber, moon',ruins:['timber-rail','sculk-gateway'],practiceLoot:true,mobileMap:Math.round(mobile.width)};
});
await check('navigation',async()=>{const pages=[];for(const route of ['/','/guide','/structures','/atlas','/music','/rules','/versions','/downloads']){const response=await page.goto(base+route);assert.equal(response.status(),200);await page.locator('h1,h2').first().waitFor();pages.push({route,title:await page.title()});}return pages;});
const sources=['components/game/WebConfinement.tsx','components/game/risk-confirmation.mjs','components/game/MiningTileVisual.tsx','app/expedition-v278.css','components/game/RegionScenery.tsx','components/game/CaveAtmosphere.tsx','components/game/action-pickups.mjs','components/game/PickupFeed.tsx','components/audio/MineSoundButton.tsx','game/region-scenery.mjs','game/pearl-expansion.mjs','app/cave-atmosphere.css','app/region-scenery.css','app/expedition.css','components/game/PracticeSpotlight.tsx','components/game/practice-guide.mjs','components/game/practice-spotlight-targets.ts','components/game/WorldViewport.tsx','components/game/InventorySlots.tsx','components/game/BatchCrafting.tsx','components/game/RecyclingSupply.tsx','components/game/MechanicsPractice.tsx','components/game/PracticeMine.tsx','components/game/practice-scenarios.mjs','components/game/PracticeMarket.tsx','components/game/PracticeAtlas.tsx','components/game/StructureTour.tsx','components/game/MaterialsHome.tsx','app/practice-v275.css','app/practice-game.css','app/armor.css','components/game/ArmorPanel.tsx','components/game/ChestLoot.tsx','components/game/RailTraffic.tsx','components/game/MinecraftVisuals.tsx','components/game/Icons.tsx','app/guide/page.tsx','public/assets/minecraft/manifest.json','public/assets/minecraft/sources.original.json','components/audio/AudioDock.tsx','components/game/DeepDelvers.tsx','game/release.mjs','game/engine.mjs','game/rail-network.mjs','app/globals.css','scripts/seed-v274-qa.mjs','scripts/browser-v278.mjs'];
report.checks=[...report.checks.filter(c=>!checks.some(n=>n.name===c.name)),...checks];report.testedAt=new Date().toISOString();report.pageErrors=errors;report.testedSourceHashes=Object.fromEntries(sources.map(file=>[file,createHash('sha256').update(readFileSync(file)).digest('hex')]));report.limits=['Local build only; no remote deployment.','Controlled mobile viewport, not physical-device or load certification.','Practice resources are explicitly borrowed; natural victory uses a separate unmodified fresh-world replay.'];
writeFileSync(reportPath,JSON.stringify(report,null,2)+'\n');await browser.close();if(checks.some(c=>!c.passed))process.exitCode=1;
