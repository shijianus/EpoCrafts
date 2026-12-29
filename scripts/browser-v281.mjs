/** Run against a local production build. Optional EPO_PLAYWRIGHT_MODULE locates
 * a bundled Playwright installation without changing application dependencies. */
import assert from 'node:assert/strict';
import {mkdirSync,writeFileSync} from 'node:fs';
import {execFileSync} from 'node:child_process';
import {APP_VERSION} from '../game/release.mjs';
const {chromium}=await import(process.env.EPO_PLAYWRIGHT_MODULE||'playwright');
const browser=await chromium.launch({channel:'chrome',headless:true});
const context=await browser.newContext({viewport:{width:1280,height:1000}}),page=await context.newPage();
const base=process.env.EPO_QA_ORIGIN||'http://127.0.0.1:4198',imageRoot=`.sites-runtime/release-v${APP_VERSION.replaceAll('.','')}`;
assert.equal(new URL(base).hostname,'127.0.0.1');
mkdirSync(imageRoot,{recursive:true});
const errors=[],checks=[];
page.on('pageerror',e=>errors.push(String(e)));
const tile=(x,y)=>page.locator(`.practice-session-pane:not([hidden]) .world-region.is-primary .practice-tile[data-x="${x}"][data-y="${y}"]`);
const quick=name=>page.locator('.practice-session-pane:not([hidden]) .practice-quick-tools button').filter({hasText:new RegExp('^'+name+'$')}).click();
async function start(kind){await page.goto(`${base}/guide?lesson=${kind}`);await page.locator(`[data-practice-lesson="${kind}"]`).waitFor();}
async function done(){await page.waitForFunction(()=>document.querySelector('.practice-session-pane:not([hidden]) [data-practice-complete]')?.getAttribute('data-practice-complete')==='true',null,{timeout:35000});return await page.locator('.practice-step-count').textContent();}
async function liveFixture(stage){
 const room='qa-v281-'+Date.now().toString(36);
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
async function check(name,fn){
 try{await fn();checks.push({name,passed:true});console.log('PASS',name);}
 catch(error){console.error(name,error.message.slice(0,550));checks.push({name,passed:false});await page.screenshot({path:'.sites-runtime/v281-'+name+'.png'});}
}
await check('local_web',async()=>{
 const {read}=await liveFixture('web-trigger');
 await liveTile(0,0).click();
 const overlay=page.locator('.web-confinement'),map=page.locator('.world-viewport');
 await overlay.waitFor({timeout:6000});
 const initial=await read(),camera=await map.getAttribute('data-camera-x');
 assert.equal(await map.getAttribute('data-navigation-paused'),'true');
 const grid=await page.locator('.world-region.is-primary .mine-grid').boundingBox(),box=await overlay.boundingBox();
 assert.ok(Math.abs(box.width-grid.width)<6&&Math.abs(box.height-grid.height)<6);
 await page.mouse.move(600,420);await page.mouse.down();await page.mouse.move(860,395,{steps:8});await page.mouse.up();
 await page.mouse.wheel(600,800);
 assert.equal(await map.getAttribute('data-camera-x'),camera);
 await page.keyboard.press('e');
 const drawer=page.locator('.mc-inventory-drawer');await drawer.waitFor({timeout:4000});
 for(const name of ['防具','交易','背包','合成'])await drawer.getByRole('tab',{name,exact:true}).click({timeout:3000});
 await drawer.locator('[data-recipe=wood_pickaxe] .craft-ready').click({timeout:3000});
 await page.waitForFunction(()=>document.querySelector('[data-recipe=wood_pickaxe] .craft-ready:not(:disabled)'),null,{timeout:3000});
 assert.equal((await read()).self.tools.length,initial.self.tools.length+1);
 await overlay.waitFor({timeout:1000});
 await page.screenshot({path:imageRoot+'/web.png'});
});
await check('mine',async()=>{
 await start('mine');
 await tile(4,4).click();
 assert.equal(await tile(5,4).isDisabled(),true);
 await tile(5,4).click({timeout:5500});
 assert.equal(await tile(4,4).locator('.mining-visual').getAttribute('data-mining-stage'),'claimed');
 await done();
});
await check('swamp',async()=>{
 await start('swamp');
 await tile(3,4).click();
 await page.locator('.poison-status').waitFor({timeout:4000});
 await tile(4,4).click({timeout:5000});
 await done();
 await page.locator('.poison-status').waitFor({state:'hidden',timeout:3000});
 await tile(4,4).locator('.mining-find').waitFor({timeout:2500});
 assert.equal(await tile(3,4).locator('.mining-find').count(),1);
 await page.screenshot({path:imageRoot+'/swamp.png'});
});
await check('overlay_recovery',async()=>{
 await start('web');
 await page.getByRole('button',{name:'自由操作',exact:true}).click();
 const spot=tile(4,4);
 await spot.click();
 await page.locator('.web-confinement').waitFor({timeout:3000});
 await page.locator('.web-confinement').waitFor({state:'hidden',timeout:22000});
 const web=spot.locator('.mining-web');
 await web.waitFor({timeout:2000});
 for(const [key,selector] of [['6','.mining-obscured'],['7','.scan-lamp'],['2','.tile-standing-torch'],['stone','.practice-deployment']]){
  if(key==='stone')await quick('石头');else await page.keyboard.press(key);
  await spot.click();
  await spot.locator(selector).waitFor({timeout:2000});
  assert.equal(await web.count(),0);
  await page.keyboard.press(key==='2'?'5':'1');
  await spot.click();
  await web.waitFor({timeout:2000});
 }
});
await check('cargo',async()=>{
 await start('cargo');await quick('铁轨');
 for(const [x,y]of [[2,2],[3,4],[7,7]])await tile(x,y).click();
 assert.equal(await page.locator('.world-region.is-primary .rail-energized').count(),2);
 await done();
});
const phone=await browser.newContext({viewport:{width:390,height:844},isMobile:true,hasTouch:true});
const mobile=await phone.newPage();
mobile.on('pageerror',e=>errors.push(String(e)));
await check('mobile_web',async()=>{
 await mobile.goto(base+'/guide?lesson=web');
 await mobile.getByRole('button',{name:'自由操作',exact:true}).click();
 await mobile.locator('.world-region.is-primary .practice-tile[data-x="4"][data-y="4"]').click();
 const overlay=mobile.locator('.web-confinement');
 await overlay.waitFor({timeout:5000});
 const box=await overlay.boundingBox(),grid=await mobile.locator('.world-region.is-primary .mine-grid').boundingBox();
 assert.ok(Math.abs(box.width-grid.width)<6&&Math.abs(box.height-grid.height)<6);
 assert.ok(box.x>=0&&box.x+box.width<=390);
 await mobile.screenshot({path:imageRoot+'/mobile-web.png'});
 await mobile.locator('.practice-session-pane:not([hidden]) .bag-slot').click({timeout:4000});
 await mobile.locator('.practice-session-pane:not([hidden]) .physical-backpack').waitFor({timeout:3000});
});
await check('mobile_poison',async()=>{
 await mobile.goto(base+'/guide?lesson=swamp');
 await mobile.locator('.world-region.is-primary .practice-tile[data-x="3"][data-y="4"]').click();
 await mobile.locator('.poison-status').waitFor({timeout:4000});
 await mobile.locator('.mining-find').first().waitFor({timeout:4000});
 await mobile.screenshot({path:imageRoot+'/mobile-poison.png'});
});
await check('find_atlas',async()=>{
 await page.goto(base+'/atlas');
 for(const key of ['swamp','poison_pot','pointed_dripstone','glow_berries','flowering_azalea','resonant_amethyst']){
  const button=page.locator('.home-asset').filter({hasText:key}).first();
  await button.click({timeout:4500});
  const dialog=page.locator('dialog[open]');
  await dialog.locator('img[src$="/'+key+'.svg"]').waitFor({timeout:3000});
  assert.ok((await dialog.textContent()).includes(key));
  await dialog.locator('img[src$="/'+key+'.svg"]').evaluate(img=>img.decode());
  if(key==='resonant_amethyst')await page.screenshot({path:imageRoot+'/resonance.png'});
  await page.keyboard.press('Escape');
 }
});
await browser.close();
writeFileSync(`tests/browser-v${APP_VERSION.replaceAll('.','')}-report.json`,JSON.stringify({applicationVersion:APP_VERSION,environment:'Local production build, isolated QA room and practice lessons',checks,pageErrors:errors},null,2)+'\n');
if(errors.length||checks.some(check=>!check.passed)){console.error(errors.slice(0,3));process.exitCode=1;}
