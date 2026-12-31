import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import ts from 'typescript';
import * as config from '../game/config.mjs';
import * as time from '../game/time.mjs';

const CRACK_MS=30,ORE_MS=107,BURST_MS=73,STRIKE_MS=330;

// Exercise the real tile and lock on a controlled clock, including time spent waiting for HTTP.
function compile(file){
 const source=readFileSync(new URL(`../components/game/${file}`,import.meta.url),'utf8');
 const {outputText}=ts.transpileModule(source,{compilerOptions:{module:ts.ModuleKind.CommonJS,target:ts.ScriptTarget.ES2022,jsx:ts.JsxEmit.ReactJSX}});
 return new Function('require','exports','requestAnimationFrame','cancelAnimationFrame','performance',outputText);
}
const visual=compile('MiningTileVisual.tsx'),lock=compile('useMiningLock.ts');
function mount(t){
 t.mock.timers.enable({apis:['Date','setTimeout'],now:1000});
 const slots=[],effects=[];
 let cursor=0,dirty=false,board,tile,neighbor;
 const react={
  memo:fn=>fn,
  useState(initial){const i=cursor++;if(!(i in slots))slots[i]=initial;return [slots[i],v=>{if(!Object.is(v,slots[i])){dirty=true;slots[i]=v;}}];},
  useRef(current){return slots[cursor++]??={current};},
  useCallback(fn,deps){
   const i=cursor++,previous=slots[i];
   if(previous&&deps.every((d,j)=>Object.is(d,previous.deps[j])))return previous.fn;
   slots[i]={fn,deps};return fn;
  },
  useEffect(fn,deps){
   const i=cursor++,previous=slots[i];
   if(previous&&deps.every((d,j)=>Object.is(d,previous.deps[j])))return;
   effects.push(()=>{previous?.cleanup?.();slots[i]={deps,cleanup:fn()};});
  },
 };
 react.useLayoutEffect=react.useEffect;
 const paints=new Map(),css=new Map(),motion={currentTime:null};
 let request=0,loading=false,writes=0;
 const surface={style:{setProperty(name,value){writes++;css.set(name,value);},removeProperty:name=>css.delete(name)},querySelector:()=>loading,getElementsByTagName:()=>[],getAnimations:()=>[motion]};
 const schedule=fn=>{paints.set(++request,fn);return request;};
 const jsx=(type,props)=>{if(props.ref)props.ref.current=surface;return {type,props};};
 const api={},imports={react,'../../game/config.mjs':config,'../../game/time.mjs':time,'react/jsx-runtime':{jsx,jsxs:jsx},'./MiningTileVisual':api,'./MinecraftVisuals':{preloadBlockTextures:async()=>{}},'./MinecraftAudio':{},'../../app/mining-fx.css':{}};
 for(const load of [visual,lock])load(name=>imports[name],api,schedule,id=>paints.delete(id));
 const props={material:'stone',dug:false,resultKind:'iron'},other={...props,resultKind:'gold'};
 const strike={regionId:'r',x:4,y:4,at:1000,pick:'wood_pickaxe'};
 let readyAt=0,pending=false,events=[];
 function cell(data,x){
  const intent=board.miningIntent?.x===x?board.miningIntent:null;
  return api.MiningTileVisual({...data,working:!!intent,pick:intent?.pick,onComplete:intent?board.finishStrike:undefined});
 }
 function render(){
  do{
   cursor=0;dirty=false;
   board=api.useMiningLock(readyAt,0,events,'r',pending);
   tile=cell(props,4);neighbor=cell(other,5);
   for(const effect of effects.splice(0))effect();
  }while(dirty);
 }
 function find(node,cls){
  if(Array.isArray(node))return node.flatMap(child=>find(child,cls));
  if(!node?.props)return [];
  return [...(node.props.className?.split(' ').includes(cls)?[node.props]:[]),...find(node.props.children,cls)];
 }
 function paint(){
  const callbacks=Array.from(paints.values());paints.clear();
  for(const fn of callbacks)fn(Date.now());
  render();
 }
 render();
 return {
  get locked(){return board.blocksStrike();},get stage(){return tile.props['data-mining-stage'];},get input(){return board.strikeInput;},
  get playState(){return css.get('--mining-play');},get motionTime(){return motion.currentTime;},get styleWrites(){return writes;},get pending(){return paints.size;},
  loading(value){loading=value;},
  parts:cls=>find(tile,cls),otherParts:cls=>find(neighbor,cls),
  get otherStage(){return neighbor.props['data-mining-stage'];},get active(){return board.miningIntent?.x;},
  start(){board.startStrike(strike);assert.ok(board.blocksStrike());pending=true;render();paint();},
  practice(){board.startStrike(strike);board.startStrike({...strike,x:5});props.dug=true;readyAt=Date.now()+config.MINING_MS;render();paint();},
  tryWhileCooling(){board.startStrike({...strike,x:5});render();assert.equal(board.miningIntent,null);},
  secondPress(){board.startStrike({...strike,x:5,pick:'iron_pickaxe'});render();assert.equal(board.miningIntent.x,4);},
  next(){assert.ok(!board.blocksStrike());board.startStrike({...strike,x:5,at:Date.now(),pick:'iron_pickaxe'});pending=true;render();paint();},
  receive(until=Date.now()+config.MINING_MS){pending=false;readyAt=until;(board.miningIntent?.x===5?other:props).dug=true;render();},
  events(value){events=value;render();},
  reject(lostRace=false){pending=false;if(lostRace)props.dug=true;board.finishStrike();render();},
  stall(ms){t.mock.timers.tick(ms);render();},
  tick(ms){paint();while(ms>0){const dt=Math.min(10,ms);t.mock.timers.tick(dt);paint();ms-=dt;}},
 };
}

for(const receipt of ['immediate','mid-swing','late'])test(`one strike: four cracks, ore, nine fragments, claim (${receipt})`,t=>{
 const mine=mount(t);
 mine.start();
 if(receipt==='immediate')mine.receive();
 const cracks=['crack_4','crack_6','crack_7','crack_8'];
 for(let i=0;i<4;i++){
  assert.equal(mine.stage,'cracking');assert.equal(mine.locked,true);
  assert.deepEqual(mine.parts('mining-cracks').map(layer=>layer.kind),[cracks[i]],'only the current full-strength crack is present');
  assert.equal(mine.parts('pick-swing').length,1);
  assert.equal(mine.parts('pick-swing')[0].children.props.kind,'wood_pickaxe');
  mine.tick(CRACK_MS-1);
  if(i===1&&receipt==='mid-swing')mine.receive();
  assert.equal(mine.stage,'cracking');
  assert.equal(mine.parts('mining-cracks')[0].kind,cracks[i]);
  mine.tick(1);
 }
 assert.equal(mine.parts('pick-swing').length,0);
 if(receipt==='late'){
  mine.tick(3000);assert.equal(mine.stage,'cracked');assert.equal(mine.locked,true);
  assert.equal(mine.parts('mining-cracks')[0].kind,'crack_8');mine.receive(1000+config.MINING_MS);
 }
 assert.equal(mine.parts('mining-revealed')[0].kind,'iron');
 mine.tick(ORE_MS-1);assert.equal(mine.stage,'ore');assert.equal(mine.locked,false);
 mine.tick(1);assert.equal(mine.stage,'shattering');
 assert.equal(mine.parts('mining-shatter-base')[0].kind,'iron');
 assert.equal(mine.parts('mining-cracks')[0].kind,'crack_9');
 mine.tick(CRACK_MS-1);assert.equal(mine.parts('mining-fragment').length,0);
 mine.tick(1);assert.equal(mine.parts('mining-cracks').length,0);
 assert.equal(mine.parts('mining-fragment').length,9);
 assert.ok(mine.parts('mining-fragment').every(piece=>piece.children.props.kind==='iron'));
 mine.tick(BURST_MS-1);assert.equal(mine.locked,false);
 const target={closest:()=>target};
 mine.input.onPointerDownCapture({target,isPrimary:true,button:0,pointerId:1});
 mine.tick(1);assert.equal(mine.stage,'claimed');assert.equal(mine.locked,false);
 let blocked=false;
 mine.input.onClickCapture({target,nativeEvent:{pointerId:1},detail:1,stopPropagation(){blocked=true;}});
 assert.equal(blocked,false,'a finishing animation cannot swallow a fresh press');
 mine.tick(2000);assert.equal(mine.stage,'claimed');assert.equal(mine.parts('pick-swing').length,0);
});

for(const hz of [30,60,120,144])test(`native motion at ${hz} Hz: every crack is painted, no per-frame style changes or accumulated delay`,t=>{
 const mine=mount(t),seen=new Map();
 mine.start();mine.receive();
 let now=0;
 for(let i=0;i<=hz*2&&mine.stage!=='claimed';i++){
  const next=Math.round(i*1000/hz);
  mine.stall(next-now);mine.tick(0);now=next;
  const phase=mine.parts('mining-cracks')[0]?.kind||mine.stage;
  if(!seen.has(phase))seen.set(phase,now);
 }
 assert.deepEqual([...seen.keys()],['crack_4','crack_6','crack_7','crack_8','ore','crack_9','shattering','claimed']);
 const targets=[0,30,60,90,120,227,257,STRIKE_MS];
 for(const [i,at] of [...seen.values()].entries())assert.ok(at>=targets[i]&&at<=targets[i]+Math.ceil(1000/hz),`phase ${i} at ${at}ms`);
 assert.equal(mine.styleWrites,1,'only the initial paint gate is set');assert.equal(mine.motionTime,null);assert.equal(mine.pending,0);
});

test('another target or a held key cannot take the pick, and a later cooldown still wins',t=>{
 const mine=mount(t);
 mine.start();mine.secondPress();mine.receive(4000);
 assert.equal(mine.parts('pick-swing')[0].children.props.kind,'wood_pickaxe');
 for(const key of ['Enter',' ']){
  let blocked=false;
  mine.input.onKeyDownCapture({key,repeat:false,target:{closest:()=>({})},preventDefault(){blocked=true;}});
  assert.ok(blocked);
 }
 mine.tick(STRIKE_MS);
 assert.equal(mine.stage,'claimed');assert.equal(mine.locked,true);
 mine.tryWhileCooling();
 let blocked=false;
 mine.input.onClickCapture({target:{closest:()=>({})},detail:0,stopPropagation(){blocked=true;}});
 assert.ok(blocked,'a keyboard click during cooldown cannot arm a second strike');
 mine.tick(3000-STRIKE_MS-1);assert.equal(mine.locked,true);
 mine.tick(1);assert.equal(mine.locked,false);
 assert.equal(mine.parts('pick-swing').length,0);
});

for(const mode of ['live','practice'])test(`${mode}: a second click at the server deadline need not wait for the first tile`,t=>{
 const mine=mount(t);
 if(mode==='live'){mine.start();mine.receive();}else mine.practice();
 assert.equal(mine.active,4);
 mine.tick(config.MINING_MS-1);assert.ok(mine.locked);mine.secondPress();
 mine.tick(1);assert.equal(mine.locked,false);
 mine.next();assert.equal(mine.active,5);
 assert.equal(mine.parts('pick-swing').length,0);
 assert.equal(mine.otherParts('pick-swing')[0].children.props.kind,'iron_pickaxe');
 mine.tick(4*CRACK_MS-config.MINING_MS);assert.equal(mine.stage,'ore');
 mine.tick(ORE_MS+CRACK_MS);assert.equal(mine.parts('mining-fragment').length,9);
 assert.equal(mine.otherStage,'cracked');
 mine.tick(BURST_MS);assert.equal(mine.stage,'claimed');
 assert.equal(mine.active,5);assert.ok(mine.locked,'the first burst cannot release the second request');
 mine.receive();assert.equal(mine.otherStage,'ore');
 mine.tick(ORE_MS+CRACK_MS+BURST_MS);
 assert.equal(mine.otherStage,'claimed');assert.equal(mine.locked,false);assert.equal(mine.pending,0);
});

test('the next click can start during reveal and both receipts complete independently',t=>{
 const mine=mount(t);mine.start();mine.receive();mine.tick(160);
 assert.equal(mine.stage,'ore');mine.next();mine.receive();
 mine.tick(STRIKE_MS-160-1);
 assert.equal(mine.stage,'shattering');assert.equal(mine.otherStage,'ore');
 mine.tick(1);assert.equal(mine.stage,'claimed');assert.equal(mine.active,5);
 mine.tick(160);assert.equal(mine.otherStage,'claimed');assert.equal(mine.active,undefined);
});

test('only a personal pending fuse blocks input after the ordinary cooldown',t=>{
 const mine=mount(t);mine.start();mine.receive();
 mine.events([{status:'fusing',targetsSelf:true}]);mine.tick(STRIKE_MS+1);
 assert.ok(mine.locked);mine.tryWhileCooling();
 mine.events([{status:'exploded',targetsSelf:true},{status:'fusing',targetsSelf:false}]);
 assert.equal(mine.locked,false);assert.equal(mine.otherStage,'covered');mine.next();
});

test('a lost race shows the other miner’s receipt without playing a local reveal',t=>{
 const mine=mount(t);mine.start();mine.tick(90);mine.reject(true);
 assert.equal(mine.stage,'claimed');assert.equal(mine.locked,false);assert.equal(mine.pending,0);
});

test('rejected strike cancels its timer and releases the original cell',t=>{
 const mine=mount(t);mine.start();mine.tick(90);mine.reject();mine.tick(2000);
 assert.equal(mine.stage,'covered');assert.equal(mine.locked,false);
 mine.start();assert.equal(mine.parts('mining-cracks')[0].kind,'crack_4');
});

test('public receipts do not play a second mining action',t=>{
 const mine=mount(t);mine.receive(0);
 assert.equal(mine.stage,'claimed');assert.equal(mine.locked,false);
 assert.equal(mine.parts('mining-cracks').length,0);
 mine.tick(360);assert.equal(mine.stage,'claimed');
});

test('a pointer press is single-use and tied to the cell and pointer that started it',t=>{
 const mine=mount(t),a={closest:()=>a},b={closest:()=>b};
 const down=(target,pointerId,isPrimary=true)=>mine.input.onPointerDownCapture({target,pointerId,isPrimary,button:0});
 function allowed(target,pointerId){
  let ok=true;
  mine.input.onClickCapture({target,detail:1,nativeEvent:{pointerId},stopPropagation(){ok=false;}});
  return ok;
 }
 down(a,1);down(b,2,false);
 assert.equal(allowed(b,2),false);assert.equal(allowed(a,2),false);
 assert.equal(allowed(a,1),true);assert.equal(allowed(a,1),false);
 down(b,3);mine.input.onPointerCancelCapture({pointerId:3});assert.equal(allowed(b,3),false);
 down(a,4);assert.equal(allowed(b,4),false);
 down(a,5);mine.start();mine.receive();down(b,6);
 mine.tick(STRIKE_MS);
 assert.equal(allowed(a,5),false);assert.equal(allowed(b,6),false);
 down(b,7);assert.equal(allowed(b,7),true);
});

test('an unpainted receipt and stalled frames cannot skip the swing or the break',t=>{
 const mine=mount(t);mine.start();mine.receive();
 mine.stall(1800);
 assert.equal(mine.parts('mining-cracks')[0].kind,'crack_4');
 mine.tick(0);
 for(const [index,kind] of ['crack_4','crack_6','crack_7','crack_8'].entries()){
  assert.equal(mine.parts('mining-cracks')[0].kind,kind);
  mine.stall(500);mine.tick(0);
  assert.equal(mine.motionTime,(index+1)*CRACK_MS);
  assert.equal(mine.locked,false,'a stalled renderer cannot extend the cooldown');
 }
 assert.equal(mine.stage,'ore');mine.tick(ORE_MS);
 assert.equal(mine.parts('mining-cracks')[0].kind,'crack_9');
 mine.stall(1300);mine.tick(0);
 assert.equal(mine.parts('mining-fragment').length,9);
 mine.stall(1200);mine.tick(0);
 assert.equal(mine.parts('mining-fragment').length,9);assert.equal(mine.motionTime,40);
 mine.tick(BURST_MS-40);assert.equal(mine.stage,'claimed');assert.equal(mine.pending,0);
});

test('cold textures do not consume crack time and a failed load cannot strand the pick',t=>{
 const mine=mount(t);mine.loading(true);mine.start();mine.receive();mine.tick(400);
 assert.equal(mine.playState,'paused');assert.equal(mine.parts('mining-cracks')[0].kind,'crack_4');
 mine.loading(false);mine.tick(0);assert.equal(mine.playState,'paused');
 mine.tick(CRACK_MS-1);assert.equal(mine.playState,undefined);assert.equal(mine.parts('mining-cracks')[0].kind,'crack_4');
 mine.tick(1);assert.equal(mine.parts('mining-cracks')[0].kind,'crack_6');
 mine.loading(true);mine.tick(2000);assert.equal(mine.stage,'claimed');assert.equal(mine.locked,false);
 assert.equal(mine.pending,0);
});
