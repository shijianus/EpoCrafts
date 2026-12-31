import test from 'node:test';
import assert from 'node:assert/strict';
import {testDatabase} from './d1-fixture.mjs';
import {handleGameRequest} from '../game/http.mjs';
const NOW=1_800_000_000_000,ORIGIN='https://game.example';
async function request(db,{cookie='',action,requestId=crypto.randomUUID(),now=NOW}={}){
 const response=await handleGameRequest(new Request(ORIGIN+'/api/game?room=camp-v301',{method:action?'POST':'GET',headers:{...(cookie?{cookie}:{}),...(action?{'content-type':'application/json',origin:ORIGIN}:{})},...(action?{body:JSON.stringify({room:'camp-v301',action,requestId})}:{})}),{DB:db},{now});
 return {status:response.status,data:await response.json(),cookie:response.headers.get('set-cookie')?.split(';')[0]||cookie};
}
async function player(db,name){const guest=await request(db);return request(db,{cookie:guest.cookie,action:{type:'join',name}});}

test('two real sessions racing the finite camp stock cannot duplicate a shared stack',async()=>{
 const db=testDatabase();try{
  const a=await player(db,'营地农夫'),b=await player(db,'营地工匠');
  const results=await Promise.all([a,b].map(p=>request(db,{cookie:p.cookie,action:{type:'camp',operation:'withdraw',item:'oak_log',quantity:8}})));
  assert.equal(results.filter(r=>r.status===200).length,1);assert.equal(results.filter(r=>r.status===400).length,1);
  const states=await Promise.all([a,b].map(p=>request(db,{cookie:p.cookie})));
  assert.equal(states.reduce((n,r)=>n+(r.data.state.self.inventory.oak_log||0),0),8);
  for(const r of states)assert.equal(r.data.state.camp.stock.oak_log,0);
 }finally{db.close();}
});

test('camp retry receipts and request-content matching protect shared inventory',async()=>{
 const db=testDatabase();try{
  const p=await player(db,'幂等营地'),id=crypto.randomUUID(),action={type:'camp',operation:'withdraw',item:'oak_log',quantity:3};
  const a=await request(db,{cookie:p.cookie,action,requestId:id}),b=await request(db,{cookie:p.cookie,action,requestId:id});
  assert.equal(a.status,200);assert.equal(b.status,200);assert.equal(b.data.state.self.inventory.oak_log,3);assert.equal(b.data.state.camp.stock.oak_log,5);
  const altered=await request(db,{cookie:p.cookie,action:{...action,quantity:4},requestId:id});assert.equal(altered.status,409);
  const forged=await request(db,{cookie:p.cookie,action:{type:'camp',operation:'grant_contribution',score:100,playerId:p.data.state.self.id}});assert.equal(forged.status,400);
  const state=await request(db,{cookie:p.cookie});assert.equal(state.data.state.camp.participation.score,0);
 }finally{db.close();}
});
