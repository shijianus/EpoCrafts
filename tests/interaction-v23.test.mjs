import {miningCredit} from '../game/economy.mjs';
import test from 'node:test';
import assert from 'node:assert/strict';
import {createWorld,join,act,tick,view,migrateWorld} from './helpers/legacy-engine.mjs';
import {WORLD_SCHEMA_VERSION,BIOME_RISKS,EXPLOSION_FUSE_MS,WEB_MS} from '../game/config.mjs';
import {testDatabase} from './d1-fixture.mjs';
import {handleGameRequest} from '../game/http.mjs';
import {loadRoom,saveRoom} from '../game/storage.mjs';

const NOW=Date.UTC(2026,10,23,5),ORIGIN='https://game.example';
const clone=v=>structuredClone(v);
function fixture(seed=2203){
 const w=createWorld({now:NOW,seed,id:`layered-${seed}`});join(w,{id:'a',name:'矿工甲'},NOW);
 const p=w.players.a,r=w.regions[p.regionId];p.balance=100_000;p.tools=[{id:'durable',type:'diamond_pickaxe',durability:1000,maxDurability:1000,enchants:{}}];p.equippedToolId='durable';
 Object.assign(r,{generationVersion:5,stratum:'shallow',structure:null,pearlCount:5,lavaFields:[],monsters:[],nextSpawnAt:NOW+1e9});
 for(const t of r.tiles)Object.assign(t,{dug:false,bedrock:false,material:'stone',outcome:{kind:'iron',quantity:2,amount:137},revealed:null,secondaryTnt:null,bonusItems:[],torch:null,trap:null,lava:null,deployment:null});
 return {w,p,r};
}
const MINE_AT=NOW+1000;
function mine(f,x=0,y=0,at=MINE_AT){f.w.rng=0x12345678;return act(f.w,f.p.id,{type:'mine',x,y,confirm:true},at);}
function addRegion(f,id,gx,gy,dimension='overworld'){const r=clone(f.r);Object.assign(r,{id,gx,gy,depth:Math.max(0,gy),dimension,monsters:[],portals:[],lavaFields:[]});f.w.regions[id]=r;return r;}
function clear(r,x,y){const t=r.tiles[y*10+x];Object.assign(t,{dug:true,outcome:null,secondaryTnt:null,revealed:{kind:'iron',name:'铁锭',quantity:2,amount:137,by:'矿工甲',at:NOW,collection:{claimed:true,rewardKind:'iron',rewardQuantity:2}}});return t;}

test('ore-backed TNT pays the ore first, explodes exactly once in its tile, and preserves the collected item',()=>{
 const f=fixture(),t=f.r.tiles[0];join(f.w,{id:'b',name:'矿工乙'},NOW);const b=f.w.players.b;
 t.secondaryTnt={kind:'tnt',percent:20};const before=f.p.balance,other=b.balance,reward=miningCredit(137,f.r);mine(f);
 assert.equal(f.p.balance,before+reward);assert.equal(f.p.inventory.iron,2);assert.equal(t.revealed.kind,'iron');assert.equal(t.revealed.keepsReward,true);
 assert.equal(f.w.explosions.length,1);const e=f.w.explosions[0];assert.equal(e.type,'tnt');assert.equal(e.x,0);assert.equal(e.y,0);
 const explodeAt=MINE_AT+EXPLOSION_FUSE_MS;assert.equal(e.explodeAt,explodeAt);
 tick(f.w,explodeAt-1);assert.equal(f.p.balance,before+reward);tick(f.w,explodeAt);
 const after=before+reward-Math.round((before+reward)*.2);assert.equal(f.p.balance,after);assert.equal(b.balance,other);assert.equal(t.revealed.kind,'iron');assert.equal(t.revealed.collection.rewardQuantity,2);
 assert.equal(t.revealed.explodedAt,explodeAt);tick(f.w,explodeAt+2000);assert.equal(f.p.balance,after);
 assert.deepEqual(f.p.balanceEvents.map(e=>[e.delta,e.cause]),[[reward,'铁锭'],[-Math.round((before+reward)*.2),'TNT']]);
 assert.throws(()=>mine(f,0,0,NOW+7000),/已经开奖/);
});

test('torch detects concealed secondary TNT but the public API exposes only a permanent color snapshot',()=>{
 const f=fixture();clear(f.r,4,4);f.r.tiles[3*10+3].secondaryTnt={kind:'tnt',percent:20};f.r.tiles[3*10+4].outcome={kind:'tnt',percent:20};
 const response=act(f.w,f.p.id,{type:'torch',x:4,y:4},NOW+100);assert.equal(response,'火光映出黄色。');
 assert.equal(f.r.tiles[44].torch.count,2);const torch=view(f.w,f.p.id,NOW+100).region.tiles[44].torch;
 assert.equal(torch.level,'yellow');assert.equal(Object.hasOwn(torch,'count'),false);assert.doesNotMatch(response,/\d/);
 mine(f,3,3,NOW+1000);assert.deepEqual(view(f.w,f.p.id,NOW+1000).region.tiles[44].torch,torch);
 assert.equal(view(f.w,null,NOW+1000).worldRegions[0].tiles[44].torch.count,undefined);
});

test('scouting alone can privately reveal the TNT behind a reward and does not expose it to the world preview',()=>{
 const f=fixture();join(f.w,{id:'b',name:'矿工乙'},NOW);f.r.tiles[11].secondaryTnt={kind:'tnt',percent:23};f.p.inventory.scope=1;
 act(f.w,f.p.id,{type:'scope',x:1,y:1},NOW+100);
 const own=view(f.w,f.p.id,NOW+100),other=view(f.w,'b',NOW+100);
 assert.equal(own.region.tiles[11].scan.kind,'iron');assert.equal(own.region.tiles[11].scan.secondaryTnt,true);
 assert.equal(other.region.tiles[11].scan,undefined);assert.equal(other.worldRegions[0].tiles[11].secondaryTnt,undefined);
});

test('a used web and triggered player trap remain public spent traces without repeating their penalty',()=>{
 const f=fixture(),webUntil=MINE_AT+WEB_MS;f.r.tiles[0].outcome={kind:'web'};mine(f);assert.equal(f.p.webUntil,webUntil);
 const web=view(f.w,f.p.id,webUntil).region.tiles[0].revealed;assert.equal(web.kind,'web');assert.equal(web.expired,true);
 f.r.tiles[1].trap={tier:1,ownerId:'rival',placedAt:NOW};const before=f.p.balance;mine(f,1,0,webUntil);
 const receipt=view(f.w,f.p.id,webUntil).region.tiles[1].revealed;assert.equal(receipt.trapTriggered.kind,'trap1');assert.equal(receipt.trapTriggered.spent,true);assert.equal(f.p.balance,before-237+miningCredit(137,f.r));
 tick(f.w,webUntil+3000);assert.equal(f.p.balance,before-237+miningCredit(137,f.r));assert.equal(f.r.tiles[1].trap,null);
});

test('all discovered same-world regions are preloaded with redacted tiles and connected distant travel is free',()=>{
 const f=fixture();const east=addRegion(f,'east',1,0),southeast=addRegion(f,'southeast',1,1);addRegion(f,'sealed',9,9);addRegion(f,'nether',0,0,'nether');
 east.tiles[7].outcome={kind:'emerald',amount:987654,quantity:0};east.tiles[7].secondaryTnt={kind:'tnt',percent:23};east.tiles[7].trap={tier:3,ownerId:'hidden-owner',placedAt:NOW};
 const state=view(f.w,f.p.id,NOW);assert.equal(state.worldRegions.length,4);assert.ok(state.worldRegions.every(r=>r.tiles.length===100&&r.dimension==='overworld'));
 assert.doesNotMatch(JSON.stringify(state),/987654|hidden-owner|"outcome"|"secondaryTnt"|"baseBalances"|"targetIds"|"rng"/);
 const before=f.p.balance;act(f.w,f.p.id,{type:'travel',regionId:southeast.id},NOW+100);assert.equal(f.p.regionId,southeast.id);assert.equal(f.p.balance,before);
 mine(f,0,0,NOW+1000);assert.equal(southeast.tiles[0].dug,true);assert.equal(f.r.tiles[0].dug,false);
 assert.throws(()=>act(f.w,f.p.id,{type:'travel',regionId:'sealed'},NOW+2000),/连通/);assert.throws(()=>act(f.w,f.p.id,{type:'travel',regionId:'nether'},NOW+2000),/传送门/);
});

test('functional discoveries accompany real ordinary rewards rather than replacing their tile',()=>{
 const f=fixture();f.r.tiles[0].bonusItems=[{kind:'bucket',quantity:1},{kind:'shield',quantity:2},{kind:'trap2',quantity:1}];mine(f);
 const result=f.r.tiles[0].revealed;assert.equal(result.kind,'iron');assert.equal(f.p.inventory.iron,2);assert.equal(f.p.inventory.bucket,1);assert.equal(f.p.shield,2);assert.equal(f.p.inventory.shield,undefined);assert.equal(f.p.inventory.trap2,1);assert.equal(f.p.portalUnlocked,true);
 assert.deepEqual(result.collection.bonusItems.map(v=>v.kind),['bucket','shield','trap2']);
 for(let seed=0;seed<100;seed++){const w=createWorld({now:NOW,seed});for(const t of w.regions[w.startRegionId].tiles)assert.ok(!['pearl','map','scope','bucket','shield','trap1','trap2','trap3'].includes(t.outcome.kind));}
});

test('shield acquisitions arm immediately while deliberately stowed shields stay in the bag after damage',()=>{
 const f=fixture();f.p.inventory.iron=8;f.p.inventory.stick=8;act(f.w,f.p.id,{type:'craft',item:'shield',quantity:3},NOW+10);
 assert.equal(f.p.shield,3);assert.equal(f.p.inventory.shield,undefined);
 act(f.w,f.p.id,{type:'shield',mode:'stow',quantity:2},NOW+20);assert.equal(f.p.shield,1);assert.equal(f.p.inventory.shield,2);
 f.r.tiles[0].secondaryTnt={kind:'tnt',percent:20};mine(f);tick(f.w,MINE_AT+EXPLOSION_FUSE_MS);assert.equal(f.p.shield,0);assert.equal(f.p.inventory.shield,2);
 const before=f.p.balance,secondAt=NOW+5000;f.r.tiles[1].secondaryTnt={kind:'tnt',percent:20};mine(f,1,0,secondAt);tick(f.w,secondAt+EXPLOSION_FUSE_MS);assert.ok(f.p.balance<before);assert.equal(f.p.inventory.shield,2);
 act(f.w,f.p.id,{type:'shield',mode:'equip',quantity:1},NOW+8010);assert.equal(f.p.shield,1);assert.equal(f.p.inventory.shield,1);
 act(f.w,f.p.id,{type:'craft',item:'shield'},NOW+8020);assert.equal(f.p.shield,2);assert.equal(f.p.inventory.shield,1);
 const state=view(f.w,f.p.id,NOW+8020).self;assert.equal(state.shieldStored,1);assert.equal(state.shield,2);
});

test('a private mapped chest contains only ordinary loot even when the source tile had functional bonuses',()=>{
 const f=fixture();f.p.mapTarget={regionId:f.r.id,x:0,y:0};f.r.tiles[0].bonusItems=[{kind:'shield',quantity:2}];mine(f);
 assert.equal(f.r.tiles[0].revealed.kind,'chest');assert.deepEqual(f.r.tiles[0].revealed.bonusItems,[]);assert.equal(f.p.shield,0);
});

test('deployed obsidian and torches cover a retained collection record and prebuilt portal frames are not charged twice',()=>{
 const f=fixture();f.p.portalUnlocked=true;f.p.inventory.obsidian=10;
 for(let y=0;y<4;y++)for(let x=0;x<3;x++)clear(f.r,x,y);
 const receipt=clone(f.r.tiles[0].revealed);
 for(const [x,y]of [[0,0],[1,0],[2,0]])act(f.w,f.p.id,{type:'obsidian',x,y},NOW+100);
 assert.equal(f.p.inventory.obsidian,7);assert.equal(view(f.w,f.p.id,NOW+100).region.tiles[0].deployment.kind,'obsidian');assert.deepEqual(f.r.tiles[0].revealed,receipt);
 act(f.w,f.p.id,{type:'portal',x:0,y:0,width:3,height:4},NOW+200);assert.equal(f.p.inventory.obsidian,0);assert.equal(f.r.portals[0].obsidian,10);assert.equal(f.r.tiles[0].deployment,null);assert.deepEqual(f.r.tiles[0].revealed,receipt);
 const floor=clear(f.r,5,5),under=clone(floor.revealed);act(f.w,f.p.id,{type:'torch',x:5,y:5},NOW+300);assert.deepEqual(floor.revealed,under);assert.ok(floor.torch);
});

test('depth reward and hazard profiles rise while middle geology can continue below the first level',()=>{
 const f=fixture(),shallow=view(f.w,f.p.id,NOW).region.risk;
 f.r.depth=3;f.r.gy=3;f.r.stratum='middle';const middle=view(f.w,f.p.id,NOW).region.risk;
 assert.ok(middle.tnt>shallow.tnt&&middle.oreTnt>shallow.oreTnt);
 assert.equal(Object.hasOwn(middle,'rewardMultiplier'),false);
 f.p.tools=[{id:'wood',type:'wood_pickaxe',durability:10,maxDurability:10,enchants:{}}];f.p.equippedToolId='wood';assert.throws(()=>mine(f),/中层/);f.p.tools[0].type='stone_pickaxe';mine(f);assert.equal(f.r.tiles[0].dug,true);
 f.r.stratum='deep';assert.throws(()=>mine(f,1,0,NOW+2000),/深层/);
});

test('soft exploration pressure lowers pearl eligibility and permits expansion beyond depth five and width ten',()=>{
 let deep=false,wide=false,middleAtTwo=false,deepAtTwo=false;
 for(let seed=1;seed<=20;seed++){
  const f=fixture(seed);f.w.schemaVersion=4;f.p.inventory.pearl=60;migrateWorld(f.w,NOW+100);
  const regions=Object.values(f.w.regions);deep ||= regions.some(r=>r.dimension==='overworld'&&r.gy>5);wide ||= regions.some(r=>Math.abs(r.gx)>10);
  middleAtTwo ||= regions.some(r=>r.gy===2&&r.stratum==='middle');deepAtTwo ||= regions.some(r=>r.gy===2&&r.stratum==='deep');
  assert.equal(f.w.expansionCount,60);assert.equal(f.p.regionId,f.r.id);assert.equal(f.p.inventory.pearl,undefined);assert.ok(view(f.w,f.p.id,NOW+100).self.pearlProgress.eligibilityRate<1);
 }
 assert.equal(deep,true);assert.equal(wide,true);assert.equal(middleAtTwo,true);assert.equal(deepAtTwo,true);
});

test('surface secondary TNT matches its configured conditional frequency and raises total meaningful hazard density',()=>{
 let ordinary=0,charges=0,direct=0,total=0;
 for(let seed=1;seed<=200;seed++){const w=createWorld({now:NOW,seed:`v23-density-${seed}`});for(const t of w.regions[w.startRegionId].tiles){total++;if(['tnt','web','lava'].includes(t.outcome.kind))direct++;if(!['tnt','web','lava','water'].includes(t.outcome.kind)){ordinary++;if(t.secondaryTnt)charges++;}}}
 assert.ok(Math.abs(charges/ordinary-BIOME_RISKS.surface.oreTnt)<.012);assert.ok((direct+charges)/total>.23);assert.ok((direct+charges)/total<.33);
});

test('schema-five migration preserves old torch knowledge, scopes and money, moves old functional drops without extra value, and is idempotent',()=>{
 const f=fixture();f.w.schemaVersion=4;for(const t of f.r.tiles)delete t.secondaryTnt;
 clear(f.r,4,4);f.r.tiles[44].torch={count:0,level:'green',color:'green',placedAt:NOW,ownerName:f.p.name};
 f.p.scans[`${f.r.id}:3:3`]={kind:'iron',name:'铁锭',at:NOW};f.r.tiles[0].outcome={kind:'shield',quantity:1,amount:0};f.p.inventory.shield=2;f.p.shield=1;
 const balance=f.p.balance,rng=f.w.rng,scan=clone(f.p.scans[`${f.r.id}:3:3`]);migrateWorld(f.w,NOW+100);
 assert.equal(f.w.schemaVersion,WORLD_SCHEMA_VERSION);assert.equal(f.p.balance,balance);assert.equal(f.w.rng,rng);assert.equal(f.p.shield,3);assert.equal(f.p.inventory.shield,undefined);
 assert.ok(f.r.tiles.every(t=>!t.secondaryTnt));assert.equal(f.r.tiles[44].torch.count,0);assert.deepEqual(f.p.scans[`${f.r.id}:3:3`],scan);
 assert.deepEqual(f.r.tiles[0].outcome,{kind:'stone',quantity:0,amount:0});assert.deepEqual(f.r.tiles[0].bonusItems,[{kind:'shield',quantity:1}]);
 const saved=clone(f.w);assert.equal(migrateWorld(f.w,NOW+200),false);assert.deepEqual(f.w,saved);
});

async function request(db,{action,cookie='',requestId=crypto.randomUUID(),now=NOW}={}){
 const r=await handleGameRequest(new Request(`${ORIGIN}/api/game?room=v23-race`,{method:action?'POST':'GET',headers:{...(cookie?{cookie}:{}),...(action?{'content-type':'application/json',origin:ORIGIN}:{})},...(action?{body:JSON.stringify({room:'v23-race',action,requestId})}:{})}),{DB:db},{now});return {status:r.status,data:await r.json(),cookie:r.headers.get('set-cookie')?.split(';')[0]||cookie};
}
test('HTTP retry and two-player contention award a stacked TNT ore exactly once and keep its fuse after reload',async()=>{
 const db=testDatabase();try{
  const a=await request(db),b=await request(db);await request(db,{cookie:a.cookie,action:{type:'join',name:'采矿甲'}});await request(db,{cookie:b.cookie,action:{type:'join',name:'采矿乙'}});
  const snapshot=await loadRoom(db,'v23-race'),w=clone(snapshot.world),r=w.regions[w.startRegionId];r.lavaFields=[];r.pearlCount=5;
  Object.assign(r.tiles[0],{outcome:{kind:'iron',quantity:2,amount:137},secondaryTnt:{kind:'tnt',percent:20},bonusItems:[],dug:false,bedrock:false});w.rng=0x12345678;
  assert.equal((await saveRoom(db,'v23-race',snapshot,w,NOW)).saved,true);
  const action={type:'mine',x:0,y:0,confirm:true};const results=await Promise.all([request(db,{cookie:a.cookie,action,requestId:'alpha-dig-v23',now:MINE_AT}),request(db,{cookie:b.cookie,action,requestId:'bravo-dig-v23',now:MINE_AT})]);
  const winner=results.find(v=>v.status===200),loser=results.find(v=>v.status!==200);assert.ok(winner&&loser);assert.equal(winner.data.state.region.tiles[0].revealed.kind,'iron');assert.equal(winner.data.state.events.filter(e=>e.type==='tnt').length,1);
  const explodeAt=MINE_AT+EXPLOSION_FUSE_MS;
  const i=results.indexOf(winner),cookie=i===0?a.cookie:b.cookie,requestId=i===0?'alpha-dig-v23':'bravo-dig-v23';const retry=await request(db,{cookie,action,requestId,now:explodeAt-1});assert.equal(retry.status,200);assert.equal(retry.data.repeated,true);
  assert.equal(retry.data.state.self.balance,winner.data.state.self.balance);
  const after=await request(db,{cookie,now:explodeAt}),again=await request(db,{cookie,now:explodeAt+1000});assert.equal(after.data.state.self.balance,again.data.state.self.balance);assert.equal(after.data.state.region.tiles[0].revealed.kind,'iron');assert.equal(after.data.state.self.balanceEvents.filter(e=>e.cause==='TNT').length,1);
 }finally{db.close();}
});


test('bankruptcy hint uses the seven emerald threshold while public risk estimates include fuses',()=>{
 const f=fixture();f.p.balance=2500;f.p.burn={steps:2,damage:127,stacks:1};
 const before=view(f.w,f.p.id,NOW).warning;assert.equal(before.bankruptRisk,false);assert.ok(before.worstLoss>=1691*1.2+127+2500*.14+2500*.23);
 const copyBefore=clone(before);for(const t of f.r.tiles){t.outcome={kind:'water'};t.secondaryTnt=null;}assert.deepEqual(view(f.w,f.p.id,NOW).warning,copyBefore);
 f.p.burn=null;f.r.tiles[0].outcome={kind:'iron',quantity:2,amount:137};f.r.tiles[0].secondaryTnt={kind:'tnt',percent:20};mine(f);
 const event=f.w.explosions[0],withFuse=view(f.w,f.p.id,NOW+1000).warning;event.status='defused';const noFuse=view(f.w,f.p.id,NOW+1000).warning;
 assert.ok(withFuse.worstLoss-noFuse.worstLoss>=Math.floor(event.baseBalances.a*.2));
});
