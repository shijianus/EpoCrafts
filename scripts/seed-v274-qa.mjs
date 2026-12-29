/** Explicit local fixtures for V2.7.4 browser verification. Never accepts a
 * remote database or a non-QA room; does not run unless invoked from the CLI. */
import {DatabaseSync} from 'node:sqlite';
import {readdirSync,realpathSync} from 'node:fs';
import path from 'node:path';
import assert from 'node:assert/strict';
import {loadRoom,saveRoom} from '../game/storage.mjs';
import {act,generateRegion,tick} from '../game/engine.mjs';
import {STRUCTURES} from '../game/config.mjs';

const [flag,room,stage]=process.argv.slice(2);
assert.equal(flag,'--local');assert.match(room||'',/^qa-[a-z0-9-]{1,21}$/);
const stages=['chest','web','rails','last','tnt','fire','bankrupt','last-only','camera','web-trigger','cadence','fuse'];
assert.ok(stages.includes(stage),`Use --local qa-room ${stages.join('|')}`);
const root=path.resolve(import.meta.dirname,'..'),base=realpathSync(path.join(root,'.wrangler/state/v3/d1/miniflare-D1DatabaseObject'));
const matches=[];
for(const name of readdirSync(base).filter(f=>/^[a-f0-9]{64}\.sqlite$/.test(f))){
 const file=realpathSync(path.join(base,name));assert.ok(file.startsWith(base+path.sep));
 const probe=new DatabaseSync(file,{readOnly:true});
 try{if(probe.prepare("SELECT name FROM sqlite_master WHERE name='delver_rooms'").get()&&probe.prepare('SELECT room FROM delver_rooms WHERE room=?').get(room))matches.push(file);}finally{probe.close();}
}
assert.equal(matches.length,1,'Join this QA room in the local browser first.');
const sqlite=new DatabaseSync(matches[0]);sqlite.exec('PRAGMA busy_timeout=5000');
function statement(sql,bindings=[]){return {
 bind(...args){return statement(sql,args);},
 execute(){const q=sqlite.prepare(sql);if(/^\s*(SELECT|WITH)\b/i.test(sql))return {results:q.all(...bindings),meta:{changes:0}};return {results:[],meta:{changes:Number(q.run(...bindings).changes)}};},
 async first(){return this.execute().results[0]||null;},async all(){return this.execute();},async run(){return this.execute();},
};}
const db={prepare:statement,async batch(statements){sqlite.exec('BEGIN IMMEDIATE');try{const r=statements.map(s=>s.execute());sqlite.exec('COMMIT');return r;}catch(e){sqlite.exec('ROLLBACK');throw e;}}};
try{
 for(let attempt=0;attempt<8;attempt++){
  const snapshot=await loadRoom(db,room),w=structuredClone(snapshot.world),now=Date.now();
  const players=Object.values(w.players).filter(p=>p.status==='active');assert.ok(players.length,'Join before seeding.');
  let r=w.regions[w.startRegionId];
  if(stage==='tnt'){
   r=w.regions[players[0].regionId];assert.ok(r.railNetwork?.route,'Connect the QA railway first.');
   r.railNetwork.cart=null;r.railNetwork.nextDepartureAt=now+1500;
   let found=false;
   for(let seed=274;seed<5274;seed++){
    const trial=structuredClone(w);trial.rng=seed;tick(trial,now+1500);
    if(trial.regions[r.id].railNetwork.cart?.cargo==='tnt'){w.rng=seed;found=true;break;}
   }
   assert.ok(found,'A production RNG seed must generate the TNT cart.');
  }
  if(stage==='rails'||stage==='fire'){
   r=generateRegion(w,{gx:1,gy:0,depth:1,forceStructure:STRUCTURES.find(s=>s.id==='mineshaft')},now);
   for(const [x,y]of [[2,4],[4,5],[6,6],[5,6]])Object.assign(r.tiles[y*r.size+x],{dug:true,outcome:null,secondaryTnt:null,bonusItems:[],trap:null,lava:null,revealed:null});
  }
  if(stage==='camera'){
   for(let gx=1;gx<=12;gx++)generateRegion(w,{gx,gy:0,depth:0,forceStructure:false},now);
  }
  if(stage==='cadence'){
   r.pearlCount=5;
   for(const t of r.tiles)Object.assign(t,{outcome:{kind:'iron',quantity:1,amount:100},dug:false,secondaryTnt:null,bonusItems:[],trap:null});
   // Deterministic ordinary row without a randomly seeded encounter.
   for(let i=0;i<1000;i++){
    r.layoutSeed=i+1;
    const trial=structuredClone(w);
    for(let x=0;x<10&&!trial.explosions.length;x++)act(trial,players[0].id,{type:'mine',x,y:4},now+x*2000);
    if(!trial.explosions.length)break;
   }
  }
  if(stage==='fuse'){
   r.pearlCount=5;
   for(const t of r.tiles)Object.assign(t,{outcome:{kind:'iron',quantity:1,amount:100},dug:false,secondaryTnt:null,bonusItems:[],trap:null});
   Object.assign(r.tiles[4*r.size],{outcome:{kind:'tnt'},dug:false,secondaryTnt:null,bonusItems:[],trap:null});
  }
  for(const p of players){
   p.regionId=r.id;p.webUntil=0;p.burn=null;p.settlementPending=null;p.lastMineAt=now-1000;
   if(stage==='chest'){
    p.balance=699;
    for(const material of ['iron','gold','diamond'])p.inventory[material]=32;
    p.progression.maxDepth=3;
    Object.assign(r.tiles[0],{outcome:{kind:'chest',amount:100,loot:{iron:4,gold:2,diamond:1}},secondaryTnt:{kind:'tnt'},trap:null,dug:false});
    Object.assign(r.tiles[1],{outcome:{kind:'web'},secondaryTnt:null,trap:null,dug:false});
   }
   if(stage==='web')p.webUntil=now+90000;
   if(stage==='web-trigger'){
    p.inventory.stone=4;
    Object.assign(r.tiles[0],{outcome:{kind:'web'},secondaryTnt:null,trap:null,dug:false});
    Object.assign(r.tiles[1],{outcome:{kind:'water'},secondaryTnt:null,trap:null,dug:false});
   }
   if(stage==='rails')p.balance=10000;
   if(stage==='fuse')p.balance=10000;
   if(stage==='fire')Object.assign(p.inventory,{flint:2,rail:10});
   if(['last','last-only','bankrupt'].includes(stage)){
    p.balance=stage==='last-only'?2000:699;
    p.tools=p.tools.slice(0,1);p.tools[0].durability=stage==='bankrupt'?8:1;p.equippedToolId=p.tools[0].id;
    Object.assign(r.tiles[2],{outcome:{kind:'water'},secondaryTnt:null,trap:null,dug:false});
   }
  }
  if(stage==='fire'){
   for(const [x,y]of [[2,2],[3,4],[7,7]])act(w,players[0].id,{type:'place',item:'rail',x,y},now);

  }
  r.lavaFields=[];w.explosions=[];
  for(const area of Object.values(w.regions)){area.monsters=[];area.nextSpawnAt=now+86400000;}
  const saved=await saveRoom(db,room,snapshot,w,now);if(!saved.saved)continue;
  console.log(JSON.stringify({localOnly:true,room,stage,regionId:r.id,players:players.map(p=>({id:p.id,name:p.name})),note:'Explicit test setup; actions and rewards still use the production HTTP/UI rules.'}));break;
 }
}finally{sqlite.close();}
