'use client';
import {useCallback,useEffect,useMemo,useRef,useState} from 'react';
import {createPracticeScenario,practiceCommand,advancePractice,practiceView,practiceProgress,practiceLesson,recordPracticeObservation,PORTAL_OUTLINE,ARMOR_TRIALS} from './practice-scenarios.mjs';
import {gameDurationMs} from '../../game/time.mjs';
import {ARMOR} from '../../game/armor.mjs';
import {practiceGuideStage,practiceGuideIssue,restorePracticeGuide} from './practice-guide.mjs';
import {cue,practiceGuideCue} from './practice-spotlight-targets';
import {useMiningLock} from './useMiningLock';
import {WebConfinement} from './WebConfinement';
import {tileLayers} from './tile-layers.mjs';
import {Modal} from './Overlays';
import {riskConfirmation,webSafeActions} from './risk-confirmation.mjs';
import {PracticeSpotlight} from './PracticeSpotlight';
import {Sprite,label,Icon} from './Icons';
import {MinecraftTexture} from './MinecraftVisuals';
import {MiningTileVisual} from './MiningTileVisual';
import {Backpack,Hotbar,heldMode,itemInstruction,type ItemRef} from './InventorySlots';
import {assignSlot,defaultSlots,refillSlots,resolveSlot,slotKey,swapSlots} from './inventory-model.mjs';
import {SceneFloor,sceneDescription,STRUCTURE_GUIDE} from './StructureScene';
import {RailCart,RailCell} from './RailTraffic';
import {BatchCrafting} from './BatchCrafting';
import {ArmorPanel} from './ArmorPanel';
import {ChestLoot} from './ChestLoot';
import {PickupFeed,usePickupFeed} from './PickupFeed';
import {actionPickups} from './action-pickups.mjs';
import {CreeperFuse} from './CreeperFuse';
import EncounterCorners from './EncounterCorners';
import {CaveAtmosphere} from './CaveAtmosphere';
import {WardenLock} from './WardenLock';
import {PracticeMarket} from './PracticeMarket';
import {WorldViewport} from './WorldViewport';
import {RecyclingSupply} from './RecyclingSupply';
import {playMinecraftSound,type MinecraftSound} from './MinecraftAudio';
import {setExpeditionScene} from '../../lib/audio-manager';
import {regionMusicScene} from '../../game/audio-scene.mjs';
import '../../app/practice-v275.css';
import '../../app/practice-game.css';

// Saved game projections contain item-dependent keys and encounter shapes.
// eslint-disable-next-line @typescript-eslint/no-explicit-any
type Obj=Record<string,any>;
type Session=ReturnType<typeof createPracticeScenario>;
const cash=(v:number)=>(v/100).toFixed(2);
const initialSlots=()=>defaultSlots().map(ref=>ref?.id==='minecart'?{kind:'item',id:'detector'}:ref) as ItemRef[];
const assignedSlots=(slots:ItemRef[],index:number,ref:ItemRef)=>assignSlot(slots,index,ref) as ItemRef[];

type PracticeProps={kind:string;sound?:boolean;initialStructure?:string;visible?:boolean;onProgress?:(kind:string,complete:boolean)=>void};
export function MechanicsPractice(props:PracticeProps){
 const [ready,setReady]=useState(false);
 useEffect(()=>{const frame=requestAnimationFrame(()=>setReady(true));return()=>cancelAnimationFrame(frame);},[]);
 return ready?<PracticeSession {...props}/>:<p role="status">正在准备独立练习…</p>;
}
function PracticeSession({kind,sound=false,initialStructure='mineshaft',visible=true,onProgress}:PracticeProps){
 const [session,setSession]=useState<Session>(()=>createPracticeScenario(kind,Date.now(),{structure:initialStructure}));
 const current=useRef(session),lesson=practiceLesson(kind)!;
 const [actor,setActor]=useState(session.playerId),[message,setMessage]=useState(lesson.intro),[error,setError]=useState(false);
 const [bag,setBag]=useState(false),[tab,setTab]=useState('bag'),[players,setPlayers]=useState(false);
 const [slots,setSlots]=useState<ItemRef[]>(initialSlots),[selected,setSelected]=useState(0),[order,setOrder]=useState<string[]>([]);
 const [railShape,setRailShape]=useState('auto'),[structure,setStructure]=useState(initialStructure),[seed,setSeed]=useState(275519);
 const pickups=usePickupFeed();
 const [chest,setChest]=useState<Obj|null>(null);
 const [confirm,setConfirm]=useState<ReturnType<typeof riskConfirmation>>(null);
 const [clockOffset,setClockOffset]=useState(0),[guide,setGuide]=useState(kind!=='free'),[details,setDetails]=useState(false),[stoneSelected,setStoneSelected]=useState(false);
 const workbench=useRef<HTMLElement>(null),root=useRef<HTMLDivElement>(null);
 const checkpoints=useRef<Array<{index:number;session:Session;actor:string;slots:ItemRef[];order:string[]}>>([]);
 const practiceTimeOffset=useRef(0);
 const closeChest=useCallback(()=>{setChest(null);commit(recordPracticeObservation(current.current,'chest_receipt'));},[]);
 const state:Obj=useMemo(()=>actor===session.playerId?(session as Session & {state:Obj}).state:practiceView(session,actor),[session,actor]),self=state.self,region=state.region,now=session.now;
 const active=self.status==='active'&&!self.settlementPending,web=Math.max(0,Math.ceil((self.webUntil-now)/1000));
 const held=resolveSlot(slots[selected],self),mode=heldMode(held.item),network=region.railNetwork;
 useEffect(()=>setSlots(s=>refillSlots(s,selected,self)),[self.tools,self.equippedToolId,selected]);
 const steps=practiceProgress(session),complete=steps.length>0&&steps.every(s=>s.done);
 const nextIndex=steps.findIndex(s=>!s.done),nextStep=steps[nextIndex];
 const [minimapHost,setMinimapHost]=useState<HTMLDivElement|null>(null);
 const [quantity,setQuantity]=useState(1),[reminder,setReminder]=useState(0);
 const {miningIntent,startStrike,finishStrike,miningLocked,fuseActive,blocksStrike,strikeInput}=useMiningLock(self.mineReadyAt,clockOffset,state.events,region.id);
 const stage=practiceGuideStage(session,nextIndex,actor);
 const problem=practiceGuideIssue(session,stage,actor);
 const guiding=guide&&!!nextStep,issue=guiding?problem:null;
 const assignStone=guiding&&stage.show==='assign'&&bag&&tab==='bag'&&stoneSelected;
 const webStep=web>0&&kind==='web'&&guiding&&nextIndex===1?(!bag?'open':stoneSelected?'assign':'select'):undefined;
 const slot=slots.findIndex(ref=>stage.item==='pick'?ref?.kind==='pick':ref?.id===stage.item)+1;
 const restoreLabel=issue&&'home' in issue?'返回练习地点':'恢复本步';
 const instruction=!guiding?cue(''):issue?cue(`点击「${restoreLabel}」后继续。`,'[data-practice-action="restore"]',restoreLabel):practiceGuideCue(stage,{
  bag,tab,held:held.item,mode,available:held.available,stoneSelected,actorIsSeller:actor===session.playerId,chest:!!chest,
  slot,quantity,kind,web,miningLocked,
 });
 const spotlightTargets=visible&&!confirm&&!self.settlementPending?instruction.targets:'';
 const allowed=[spotlightTargets,instruction.allow].filter(Boolean).join(', ');
 const paused=!!confirm||!!spotlightTargets&&(!!issue||!web&&!fuseActive&&!['travel','fuse','warden','dragon','cleanup','structure'].includes(stage.show||''));
 useEffect(()=>{
  if(!visible||!nextStep||problem||self.settlementPending||checkpoints.current.some(checkpoint=>checkpoint.index===nextIndex))return;
  checkpoints.current.push({index:nextIndex,session,actor,slots,order});
 },[visible,nextIndex,problem,self.settlementPending,session,actor,slots,order,nextStep]);
 const remind=useCallback(()=>setReminder(value=>value+1),[]);
 function toggleGuide(){
  setGuide(!guide);setDetails(false);setPlayers(false);setError(false);setReminder(0);
  if(!guide){setRailShape('auto');setBag(false);setStoneSelected(false);}
  setMessage(guide?'已退出教程，可以自由操作。练习进度已保留。':'已继续引导，请按任务提示操作。');
 }
 const trials=kind==='armor'?Object.entries(ARMOR_TRIALS).filter(([slot])=>self.armor.some((piece:Obj)=>piece.equipped&&piece.durability>0&&ARMOR[piece.type].slot===slot)).map(([,target])=>target):[];
 useEffect(()=>onProgress?.(kind,complete),[kind,complete,onProgress]);
 const musicScene=regionMusicScene(region);
 useEffect(()=>{if(visible)setExpeditionScene(musicScene);},[musicScene,visible]);
 const layout={slots,selected,order,loadedFor:'practice',setOrder,select:setSelected,
  assign:(i:number,r:ItemRef)=>{
   setSlots(s=>assignedSlots(s,i,r));
   if(r){setMessage(`已将${label(resolveSlot(r,self).item)}放入快捷栏第 ${i+1} 格。`);setError(false);}
  },swap:(a:number,b:number)=>setSlots(s=>swapSlots(s,a,b) as ItemRef[]),
  clear:(i:number)=>setSlots(s=>assignedSlots(s,i,null)),reset:()=>setSlots(initialSlots())};
 function commit(s:Session){current.current=s;setSession(s);}
 useEffect(()=>{
  if(visible&&bag&&tab==='armor'&&kind==='armor'&&!Object.hasOwn(current.current.evidence,'armorWorn')){
   const next=recordPracticeObservation(current.current,'armor_panel');
   if(Object.hasOwn(next.evidence,'armorWorn')){current.current=next;setSession(next);}
  }
 },[visible,bag,tab,kind,steps[0]?.done]);
 function command(action:Obj,confirmed=false){
  const original=current.current;
  if(web&&!webSafeActions.has(action.type)||action.type==='mine'&&blocksStrike((original.world.players as Record<string,Obj>)[actor]?.mineReadyAt))return;
  const risk=riskConfirmation(state.warning,action);
  if(risk&&!confirmed){setConfirm(risk);return;}
  try{
   const before=confirmed&&kind==='last'?recordPracticeObservation(original,'last_warning'):original;
   const actual=Date.now();
   const currentTime=paused?before.now:Math.max(before.now,actual+practiceTimeOffset.current);
   const at=Math.max(currentTime,action.type==='mine'?self.mineReadyAt||0:before.now+gameDurationMs(400));
   const next=practiceCommand(before,action,at,actor,guiding);
   practiceTimeOffset.current=next.session.now-actual;
   setClockOffset(practiceTimeOffset.current);
   commit(next.session);
   const after=actor===next.session.playerId?next.session.state:practiceView(next.session,actor);
   pickups.add(actionPickups(state,after,action));
   if(action.type==='mine')startStrike({regionId:region.id,x:action.x,y:action.y,at:next.session.now,pick:held.tool?.type||'wood_pickaxe'});
   setMessage(next.message);setError(false);
   const receipt=(next.session.world.players as Record<string,Obj>)[actor].chestReceipt;
   const fresh=receipt&&receipt.at!==(before.world.players as Record<string,Obj>)[actor].chestReceipt?.at;
   if(fresh)setChest(receipt);
   if(sound){const cue:MinecraftSound=fresh?'chest':action.type==='mine'?'mine':action.type==='craft'?'success':action.type==='torch'?'torch':action.type==='scope'?'success':action.type==='attack'?'attack':action.type==='ignite'?'ignite':['enter','return'].includes(action.type)?'portal':'place';playMinecraftSound(cue);}
  }catch(e){setError(true);setMessage(e instanceof Error?e.message:'这一步无法执行。');}
 }
 useEffect(()=>{
  if(!visible||paused)return;
  practiceTimeOffset.current=current.current.now-Date.now();
  setClockOffset(practiceTimeOffset.current);
 },[visible,paused]);
 useEffect(()=>{
  if(!visible||paused)return;
  // Idle lessons need only a clock tick. Wake up on the actual gameplay deadline
  // for a fuse, weapon, web, or departure instead of redrawing every frame.
  const player=(session.world.players as Record<string,Obj>)[actor];
  const next=Math.min(now+(network?.cart?gameDurationMs(500):1000),
   ...[self.webUntil,player.lastAttackAt+self.weapon?.cooldown,network?.nextDepartureAt,
    ...state.events.filter((e:Obj)=>e.status==='fusing').map((e:Obj)=>e.explodeAt),
    ...region.monsters.map((m:Obj)=>m.nextAttackAt)].filter(at=>at>now));
  const timer=setTimeout(()=>{
   const s=current.current;
   const at=Math.max(Date.now()+practiceTimeOffset.current,s.now);
   if(at>s.now)commit(advancePractice(s,at));
  },Math.max(1,next-Date.now()-practiceTimeOffset.current));
  return()=>clearTimeout(timer);
 },[visible,paused,session,actor,now,self,network,region,state.events]);
 useEffect(()=>{if(bag&&workbench.current)workbench.current.scrollTop=0;},[bag,tab]);
 const lastLayout=useRef(JSON.stringify({actor,slots,order}));
 useEffect(()=>{const key=JSON.stringify({actor,slots,order});if(key===lastLayout.current)return;lastLayout.current=key;
  if((current.current.world.players as Record<string,Obj>)[actor].status!=='active')return;
  try{const s=practiceCommand(current.current,{type:'configure_inventory',slots,order},current.current.now,actor).session;current.current=s;setSession(s);}
  catch(e){setError(true);setMessage(e instanceof Error?e.message:'快捷栏暂时无法更新。');}
 },[slots,order,actor]);
 function choose(index:number){
  if(assignStone){layout.assign(index,{kind:'item',id:'stone'});return;}
  setSelected(index);
  const entry=resolveSlot(slots[index],self);
  if(guiding&&bag)setBag(false);
  setMessage(entry.item?`已拿起${label(entry.icon||entry.item)}。`:`快捷栏第 ${index+1} 格是空的。`);setError(false);
  if(entry.tool&&entry.tool.id!==self.equippedToolId)command({type:'equip',toolId:entry.tool.id});
 }
 function hold(ref:ItemRef){
  const existing=slots.findIndex(slot=>slotKey(slot)===slotKey(ref));
  const empty=slots.findIndex(slot=>!slot);
  const index=existing>=0?existing:empty>=0?empty:selected===0?8:selected;if(existing<0)setSlots(s=>assignedSlots(s,index,ref));setSelected(index);const entry=resolveSlot(ref,self);if(entry.tool&&entry.tool.id!==self.equippedToolId)command({type:'equip',toolId:entry.tool.id});setBag(false);setMessage(`已拿起${label(entry.item)}。`);}
 function instant(item:string){if(web&&item!=='shield')return;if(item==='map')command({type:'map'});else if(item==='shield')command({type:'shield',mode:self.shield?'stow':'equip'});}
 function openPanel(panel:string){
  if(!bag||tab!==panel){setQuantity(1);setStoneSelected(false);}
  setTab(panel);setBag(true);
 }
 function restore(){
  if(!issue)return;
  if('home' in issue&&issue.home){
   const home=state.regions.find((r:Obj)=>r.id===session.startRegionId&&r.dimension===region.dimension&&Math.abs(r.gx-region.gx)+Math.abs(r.gy-region.gy)===1);
   if(home){command({type:'travel',regionId:home.id});return;}
   if(self.canReturn){command({type:'return'});return;}
  }
  const result=restorePracticeGuide(current.current,issue,checkpoints.current,actor);
  if(!result){rebuild();setMessage('已还原本题的初始场景。');return;}
  if('actor' in result&&result.actor){
   checkpoints.current=checkpoints.current.filter(checkpoint=>checkpoint.index<=result.index!);
   setActor(result.actor);setSlots(result.slots as ItemRef[]);setOrder(result.order as string[]);setSelected(0);
   lastLayout.current=JSON.stringify({actor:result.actor,slots:result.slots,order:result.order});
   const receipt=result.session.world.players[result.actor].chestReceipt;
   setChest(result.session.kind==='chest'&&practiceProgress(result.session)[2]&&!practiceProgress(result.session)[2].done?receipt:null);
   setBag(false);setTab('bag');setStoneSelected(false);setPlayers(false);practiceTimeOffset.current=result.session.now-Date.now();
  }
  finishStrike();pickups.clear();commit(result.session);setError(false);setMessage(result.message);
 }
 function takeItem(item:string){hold(item==='pick'?{kind:'pick',id:'equipped'}:{kind:'item',id:item});}
 function switchActor(id:string){setActor(id);setSlots(initialSlots());setSelected(0);commit(recordPracticeObservation(current.current,id===session.playerId?'sale':'peer'));setMessage(id===session.playerId?'已切回卖家，可查看自动到账与我的挂单。':'已切换买家，只能看到其他人的匿名挂单。');}
 function showPlayers(){setBag(false);setPlayers(v=>!v);commit(recordPracticeObservation(current.current,'peer'));}
 function click(tile:Obj){
  const target={x:tile.x,y:tile.y},k=`${tile.x}:${tile.y}`,track=network?.rails[k];
  if(kind==='armor'&&region.monsters.some((m:Obj)=>m.id==='practice-zombie'&&m.x===tile.x&&m.y===tile.y)){command({type:'approach_zombie'});return;}
  if(tile.portal?.active){command({type:'enter',portalId:tile.portal.id});return;}
  if(tile.portal?.type==='end'){command({type:'open_end',portalId:tile.portal.id});return;}
  if(tile.portal&&mode==='ignite'){command({type:'ignite',...target});return;}
  if(track&&held.item==='rail'){command({type:'rail_rotate',shape:railShape,...target});return;}
  if(mode==='mine'){
   if(network&&(track||network.blocks[k]||network.devices[k])){command({type:'retrieve',...target});return;}
   if(tile.deployment||tile.torch){command({type:'retrieve',...target});return;}
   if(tile.scene?.renewable){command({type:'harvest',...target});return;}
   if(tile.scene?.kind==='enchanting_table'){setTab('enchant');setBag(true);return;}if(tile.dug||tile.scene)return;
   command({type:'mine',...target});return;
  }
  if(mode==='map'||mode==='shield'){instant(held.item);return;}
  if(mode==='place'){command({type:'place',item:held.item,...(held.item==='rail'?{shape:railShape}:{}),...target});return;}
  if(['torch','scope','bucket','ignite'].includes(mode)){command({type:mode,...target});return;}
  if(mode==='trap'){command({type:'trap',tier:Number(held.item.slice(-1)),...target});return;}
  setMessage('从背包或练习工具中拿起镐子和道具，再点击方格使用。');
 }
 useEffect(()=>{
  function onKey(e:KeyboardEvent){
   if(!visible||e.defaultPrevented||confirm||e.ctrlKey||e.metaKey||e.altKey)return;
   const key=e.key.toLowerCase();
   if(key==='escape'){
    if(details)setDetails(false);
    else if(guiding)toggleGuide();
    else{setBag(false);setPlayers(false);}
    e.preventDefault();return;
   }
   if(['INPUT','SELECT','TEXTAREA'].includes((e.target as HTMLElement)?.tagName))return;
   if(key==='g'){setDetails(v=>!v);e.preventDefault();return;}
   if(details||!(/^[1-9]$/.test(key)||key==='e'||key==='f'))return;
   e.preventDefault();
   const button=key==='e'?root.current?.querySelector('.bag-slot'):key==='f'?root.current?.querySelector('.held-item-label button'):root.current?.querySelectorAll('.configurable-hotbar .physical-slot')[Number(key)-1];
   if(spotlightTargets&&!button?.matches(allowed)){remind();return;}
   setReminder(0);
   if(key==='e'){if(bag)setBag(false);else openPanel('bag');}
   else if(key==='f')instant(held.item);
   else choose(Number(key)-1);
  }
  window.addEventListener('keydown',onKey);return()=>window.removeEventListener('keydown',onKey);
 });
 const quick=kind==='cargo'||kind==='rail_tnt'?['rail','detector','pick']:kind==='rail_fire'?['flint','rail','pick']:kind==='structures'&&network?['rail','detector','pick','torch']:kind==='portal'?['obsidian','flint','pick']:kind==='torch'?['torch','scope','pick']:kind==='chest'?['map','pick']:kind==='fluid'?['pick','bucket']:['pick','torch','stone'];
 const blast=network?.events.slice().reverse().find((e:Obj)=>e.type==='blast'&&now-e.at<gameDurationMs(2800));
 const repair=kind==='rail_tnt'?network?.events.slice().reverse().find((e:Obj)=>e.type==='blast'):null;
 function rebuild(next={seed,structure}){finishStrike();const s=createPracticeScenario(kind,Date.now(),next);checkpoints.current=[];pickups.clear();practiceTimeOffset.current=s.now-Date.now();commit(s);setActor(s.playerId);setSlots(initialSlots());setSelected(0);setMessage(lesson.intro);setError(false);setChest(null);setPlayers(false);lastLayout.current=JSON.stringify({actor:s.playerId,slots:initialSlots(),order});}
 function renderRegion(region:Obj,primary:boolean){
  const network=region.railNetwork,lights:Record<string,string>={};
  for(const tile of region.tiles)if(tile.torch)for(let dy=-1;dy<=1;dy++)for(let dx=-1;dx<=1;dx++)lights[`${tile.x+dx}:${tile.y+dy}`]=tile.torch.level;
  return (
   <div className="practice-board-wrap"><div {...(primary&&mode==='mine'?strikeInput:{})} className={`practice-grid mechanics-grid mine-grid ${network?'rail-board':''}`} style={{gridTemplateColumns:`repeat(${region.size},minmax(0,1fr))`}} aria-label="当前规则练习矿区">
    {visible&&primary&&web>0&&active&&<WebConfinement seconds={web}/>}
    {region.tiles.map((tile:Obj)=>{
     const k=`${tile.x}:${tile.y}`,broken=region.id===session.startRegionId&&repair?.destroyed.some((t:Obj)=>t.x===tile.x&&t.y===tile.y)&&!network?.rails[k];
     const zombie=kind==='armor'&&region.monsters.some((m:Obj)=>m.id==='practice-zombie'&&m.x===tile.x&&m.y===tile.y);
     const socket=network?.burnedPoweredRails?.[k];
     const {obscured,portalBlock,block}=tileLayers(tile,network);
     const marked=guiding&&primary&&!issue&&(stage.targets?.some((point:Obj)=>point.x===tile.x&&point.y===tile.y)||stage.zombie&&zombie);
     const target=marked&&(broken?{text:'补上炸断的铁轨'}:kind==='armor'?trials.find((t:Obj)=>t.x===tile.x&&t.y===tile.y):session.targets.find(t=>t.x===tile.x&&t.y===tile.y)||{text:instruction.tag});
     const isMine=primary&&miningIntent?.regionId===region.id&&miningIntent?.x===tile.x&&miningIntent?.y===tile.y;
     const result=tile.revealed?.kind,fluid=tile.lava?'lava':['water','lava'].includes(result)?result:null;
     const event=state.events.find((e:Obj)=>e.regionId===region.id&&e.x===tile.x&&e.y===tile.y&&e.type==='tnt');
     const frame=guide&&region.id===session.startRegionId&&kind==='portal'&&region.dimension==='overworld'&&PORTAL_OUTLINE.some(q=>q.x===tile.x&&q.y===tile.y);
     const title=zombie?'僵尸 · 接近以触发攻击':socket?'烧毁的动力轨 · 用普通铁轨修复':tile.mapTarget?'藏宝图目标':tile.scan?`侦察：${tile.scan.description}`:network?.rails[k]?label(network.rails[k].kind):network?.devices[k]?(network.devices[k].lit?'检测到 TNT':network.devices[k].spent?'已检测：安全':'一次性探测灯'):tile.portal?'传送门':tile.scene?sceneDescription(tile.scene,now):tile.torch?'火把':tile.dug?(result==='chest'?'已打开的宝箱':result?label(result):'空地'):target?.text||'待开采';
     return <button key={`${region.id}-${k}`} className={`practice-tile ${isMine?'mining':''} ${tile.dug?'dug':''} ${target?'target':''} ${lights[k]?`lit lit-${lights[k]}`:''}`} data-x={tile.x} data-y={tile.y} data-dug={tile.dug} disabled={!active||primary&&(web>0||isMine||miningLocked&&mode==='mine'&&!tile.dug)} onClick={()=>primary&&click(tile)} aria-label={`练习方块 ${tile.x+1},${tile.y+1} · ${title}`} title={target?.text||title} data-scene-kind={tile.scene?.kind||'ordinary'} data-practice-portal={tile.portal?.type}>
      {tile.scene?<SceneFloor scene={tile.scene} now={now} rail={tile.rail} portalActive={tile.portal?.active}/>:<MiningTileVisual material={tile.materialOverride||region.material} dug={tile.dug} resultKind={fluid||result} working={isMine} pick={isMine?miningIntent?.pick:undefined} onComplete={isMine?finishStrike:undefined} sound={sound} now={event?now:undefined} obscured={obscured} explosion={event?{...event,outcome:event.status}:undefined}/>}
      {(block||portalBlock&&!tile.scene)&&<MinecraftTexture kind={block||portalBlock} asBlock size="100%" className="practice-deployment"/>}
      {network&&<RailCell network={network} x={tile.x} y={tile.y} blast={blast} now={now}/>}
      {zombie&&<span className="practice-zombie"><Sprite item="rotten_flesh" size={24}/><small>僵尸</small></span>}
      {tile.torch&&<span className="tile-standing-torch"><Sprite item="torch" size={30}/></span>}
      {tile.scan&&!tile.dug&&<span className="practice-scan"><Sprite item={tile.scan.kind} size={24}/></span>}
      {tile.mapTarget&&!tile.dug&&<span className="practice-frame-guide">藏宝点</span>}
      {frame&&!tile.portal&&!tile.deployment&&<span className="practice-frame-guide">黑曜石</span>}
      {target&&<span className="practice-target-dot" aria-hidden="true"/>}
     </button>;
    })}
    {network?.cart&&<RailCart cart={network.cart} size={region.size} offset={clockOffset} frozenAt={paused||!visible?now:undefined} volume={sound&&primary&&!paused ? .25 : 0} disabled={!active||web>0||!primary} passThrough={mode==='ignite'} claim={cartId=>command({type:'rail_claim',regionId:region.id,cartId})}/>}
   </div>
   {primary&&region.locked&&region.monsters.some((m:Obj)=>m.type==='warden')&&<WardenLock monster={region.monsters.find((m:Obj)=>m.type==='warden')} armed={!!self.weapon} onAttack={()=>command({type:'attack',monsterId:region.monsters.find((m:Obj)=>m.type==='warden').id})} onRetreat={retreat}/>}
   </div>
  );
 }
 function retreat(){
  const next=state.regions.find((candidate:Obj)=>candidate.dimension===region.dimension&&(Math.abs(candidate.gx-region.gx)+Math.abs(candidate.gy-region.gy)===1));
  if(next){command({type:'travel',regionId:next.id});return;}
  if(self.canReturn){command({type:'return'});return;}
  setMessage('小地图上暂时没有相邻矿区可供撤离。');
 }
 return <div ref={root} onClick={()=>setReminder(0)} className={`practice-layout mechanics-practice practice-v275 ${miningIntent?'mining-active':''} mechanics-${kind} ${bag?'practice-bag-open':''} ${guiding?'practice-guide-open':''} ${steps.length?'practice-guided':''} ${network?'practice-with-rail':''} ${web>0?'web-confined':''}`} data-practice-lesson={kind} data-practice-complete={complete} data-practice-paused={paused} data-practice-time={now} data-web-step={webStep}>
  {visible&&<CaveAtmosphere region={region} sound={sound}/>}
  <div className="practice-scene"><div className="practice-scene-heading"><span>{region.name} · {region.size}×{region.size}</span><span><Sprite item="emerald" size={20}/><b>{cash(self.balance)}</b></span></div>
   <div className="practice-map-stack">
    <div className="practice-map-host" ref={setMinimapHost}/>
    <section className="practice-task-area" aria-label="练习任务">
     <div className="practice-current-step" aria-live="polite" aria-atomic="true">
      <small className="practice-step-count"><i aria-hidden="true"/>{steps.length?`练习进度 ${steps.filter(step=>step.done).length} / ${steps.length}`:'自由远征'}{!guiding&&!complete&&steps.length>0&&<span>自由操作</span>}</small>
      <strong>{complete?'练习完成':issue?'先恢复场景':nextStep?.text||'从当前矿区自由探索'}</strong>
      {issue&&<span>{issue.text}</span>}
      {guiding&&<span className="practice-next-click">{instruction.text}</span>}
      {complete&&<span>可以继续探索，或点击「完成并返回」。</span>}
     </div>
     {issue&&<button data-guide-control className="practice-restore" data-practice-action="restore" onClick={restore}>{restoreLabel}</button>}
     <div className="practice-hud-actions">
      {steps.length>0&&!complete&&<button data-guide-control data-guide-release title={guide?'切换为自由操作 · Esc':'回到当前步骤'} onClick={toggleGuide}>{guide?'退出教程':'继续引导'}</button>}
      <button data-guide-control onClick={()=>setDetails(!details)} aria-expanded={details} aria-controls={`practice-steps-${kind}`}><Icon name="book" size={14}/>步骤与规则</button>
     </div>
    </section>
   </div>
   {details&&<section className="practice-instructions" id={`practice-steps-${kind}`} aria-label="步骤与规则">
    <header><h3>{lesson.title}</h3><button aria-label="关闭步骤与规则" data-guide-control onClick={()=>setDetails(false)}>×</button></header>
    <p>{lesson.intro}</p>
    {steps.length>0&&<ol className="practice-objectives">{steps.map((step,i)=><li key={i} className={step.done?'done':''} aria-current={i===nextIndex?'step':undefined} data-done={step.done}>{step.done?'✓ ':''}{step.text}{i===nextIndex&&step.hint&&<small>{step.hint}</small>}</li>)}</ol>}
    <div className="practice-real-rule"><b>正式矿局的规则</b><p>{lesson.rule}</p></div>
   </section>}
   {kind==='structures'&&<div className="practice-structure-controls"><label>参观结构<select aria-label="参观结构" value={structure} onChange={e=>{setStructure(e.target.value);rebuild({seed,structure:e.target.value});}}>{Object.entries(STRUCTURE_GUIDE).map(([id,s])=><option key={id} value={id}>{s.name}</option>)}</select></label><button onClick={()=>{setSeed(v=>v+1);rebuild({structure,seed:seed+1});}}>换一处布局</button></div>}
   <WorldViewport minimapHost={minimapHost} region={region} regions={state.worldRegions} serverNow={now} paused={!visible||paused||!!miningIntent||web>0} disabled={!active||web>0} discoveryEvents={state.regionDiscoveries} discoveryWorldKey={state.world.id} discoveryWorldId={state.world.id} miningIntent={miningIntent} sound={sound} onActivate={next=>command({type:'travel',regionId:next.id})} renderRegion={renderRegion}/>
   {self.status==='settled'&&<p className="practice-complete">已结算 · {self.settlement.reason} · {cash(self.settlement.amount)} 绿宝石</p>}
   <PickupFeed entries={pickups.entries}/>
   <div className="practice-bottom-hud">
    {network&&<div className="rail-controls" role="status"><span>{Object.keys(network.burnedPoweredRails||{}).length?'已停运 · 用普通铁轨修复烧毁的动力轨':network.route?'线路接通 · 等待矿车进场与离场':'补齐断轨，连接入口与出口'}</span><label>铺设方向<select aria-label="铺设方向" value={railShape} onChange={e=>setRailShape(e.target.value)}>{Object.entries({auto:'自动连接',EW:'横向',NS:'纵向',EN:'东北',NW:'西北',ES:'东南',SW:'西南'}).map(([id,name])=><option key={id} value={id}>{name}</option>)}</select></label></div>}
    <p key={reminder} className={`practice-live-message ${reminder&&spotlightTargets?'practice-missed':error?'practice-error':''}`} role="status">{reminder&&spotlightTargets?`请先${instruction.text} 想自由操作？点击「退出教程」。`:message}</p><Hotbar self={self} layout={layout} onSelect={choose} onBag={()=>bag?setBag(false):openPanel('bag')} onUse={()=>instant(held.item)} bagOpen={bag} disabled={!active} mode={mode} webLocked={web>0} showHelp={!web} hint={itemInstruction(held.item,self)}/>
   <div className="practice-quick-tools" aria-label="练习工具">{quick.map(item=><button key={item} disabled={!active} onClick={()=>takeItem(item)} data-practice-action={`tool-${item}`} aria-pressed={item==='pick'?mode==='mine':held.item===item}><Sprite item={item==='pick'?self.tools.find((t:Obj)=>t.id===self.equippedToolId)?.type||'wood_pickaxe':item} size={23}/>{item==='pick'?'镐子':label(item)}</button>)}<button data-practice-action="craft" onClick={()=>openPanel('craft')}>工作台</button><button data-practice-action="armor" onClick={()=>openPanel('armor')}>防具</button><button data-practice-action="trade" onClick={()=>openPanel('trade')}>交易</button><button data-practice-action="players" onClick={showPlayers}>查看玩家</button><button disabled={!active} onClick={()=>command({type:'settle',confirm:true})}>结算离场</button></div>
   </div>
   {self.canReturn&&<button className="primary full practice-return" onClick={()=>command({type:'return'})}>从入口返回主世界</button>}
   {state.world.dragon.defeatedAt&&<div className="practice-combat"><b>屠龙成功 · 收尾 {state.world.postDragonDug} / {state.world.postDragonTarget}</b></div>}
   {!state.world.dragon.defeatedAt&&region.dimension==='end'&&<div className="practice-combat"><b>末影龙 {state.world.dragon.hp} / {state.world.dragon.maxHp}</b><button className="primary" disabled={!active||!self.weapon||now-((session.world.players as Record<string,Obj>)[actor].lastAttackAt||0)<self.weapon.cooldown} onClick={()=>command({type:'dragon'})}>攻击末影龙</button></div>}
   {state.regions.length>1&&<div className="practice-region-links">{state.regions.filter((r:Obj)=>r.dimension===region.dimension).map((r:Obj)=><button key={r.id} disabled={r.id===region.id||web>0} onClick={()=>command({type:'travel',regionId:r.id})}>{r.name} · {r.gx},{r.gy}{r.id===region.id?'（当前）':''}</button>)}</div>}
  </div>
   {players&&!bag&&<section className="practice-players practice-players-panel" aria-label="练习玩家情况"><button onClick={()=>setPlayers(false)} aria-label="收起玩家情况">×</button><h4>同一练习世界的玩家</h4>{state.leaderboard.map((p:Obj)=><p key={p.id}>{p.name} · {p.status==='active'?'探险中':'已结算'} · {cash(p.balance)}</p>)}</section>}
   {bag&&<section ref={workbench} className="practice-workbench" aria-label="练习背包与工作台">
    <header className="practice-workbench-heading"><span><Sprite item="chest" size={23}/>物资与工作台</span><button onClick={()=>setBag(false)} aria-label="收起练习背包" data-practice-action="close-bag"><Icon name="close" size={17}/></button></header>
    <nav className="inventory-tabs" role="tablist" aria-label="练习物资面板">{[['bag','背包'],['craft','合成'],['armor','防具'],['recycle','回收'],['trade','交易'],['enchant','武器 / 附魔']].map(([id,title])=><button key={id} data-practice-tab={id} role="tab" aria-selected={tab===id} onClick={()=>openPanel(id)}>{title}</button>)}</nav>
    {tab==='bag'&&<Backpack self={self} layout={layout} onHold={hold} onUse={instant} webLocked={web>0} disabled={!active} assignSelected={assignStone} onSelectItem={item=>{setStoneSelected(item==='stone');setMessage(`已选中${label(item)}。`);setError(false);}}/>}
    {tab==='craft'&&<BatchCrafting recipes={state.recipes} inventory={self.craftingInventory} balance={self.balance} disabled={!active} onQuantityChange={(id,n,max)=>{if(id==='stone_pickaxe')setQuantity(n<=max?n:0);}} onCraft={(item,quantity)=>command({type:'craft',item,quantity})}/>}
    {tab==='armor'&&<ArmorPanel pieces={self.armor} inventory={self.inventory} disabled={!active} act={command}/>}
    {tab==='recycle'&&<RecyclingSupply recycling={state.recycling} disabled={!active} onAction={command} onSellQuantityChange={(item,n)=>{if(item==='stone')setQuantity(n);}} onNavigate={openPanel}/>}
    {tab==='enchant'&&<div className="practice-enchant"><p>{self.weapon?`当前武器 · ${self.weapon.name}`:self.weaponUnlocked?'可兑换武器。':'进入下界后解锁武器兑换。'}</p>{self.weaponUnlocked&&state.weapons.map((w:Obj)=><button key={w.id} disabled={!active||self.weapon?.id===w.id} onClick={()=>command({type:'weapon',key:w.id})}>兑换{w.name} · {cash(w.price)}</button>)}<p>{self.canEnchant?'为当前装备选择附魔。':'进入末地后，可在末地祭坛或要塞图书馆附魔。'}</p>{self.canEnchant&&state.enchantments.map((e:Obj)=><button key={e.id} disabled={!active} onClick={()=>command({type:'enchant',key:e.id})}>{e.name} · {cash(e.price)}</button>)}</div>}
    {tab==='trade'&&<PracticeMarket state={state} seller={session.playerId} buyer={session.peerId} actor={actor} onActor={switchActor} command={command}/>}
   </section>}
  {visible&&<aside className="practice-feedback">
   {state.events.filter((e:Obj)=>e.type==='creeper'&&e.regionId===region.id).map((event:Obj)=><CreeperFuse key={event.id} id={event.id} startedAt={event.startedAt} explodeAt={event.explodeAt} resolvedAt={event.resolvedAt} hp={event.hp} maxHp={event.maxHp} kind="creeper" now={now} outcome={event.status} sound={sound} armed={!!self.weapon} disabled={!active} onAttack={()=>command({type:'attack',targetId:event.id})}/>)}
   {!bag&&<EncounterCorners monsters={region.monsters} armed={active&&!!self.weapon} sound={sound} onAttack={monster=>command({type:'attack',monsterId:monster.id})} onRetreat={retreat}/>}
  </aside>}
  {confirm&&active&&<Modal title={confirm.title} onClose={()=>setConfirm(null)} className="confirm-modal risk-modal"><div className="modal-symbol danger"><Icon name="warning" size={30}/></div><h2>{confirm.title}</h2><p>{confirm.body}</p><div className="modal-actions"><button className="secondary" data-modal-initial-focus onClick={()=>setConfirm(null)}>{confirm.cancel}</button><button className="danger-button" onClick={()=>{const action=confirm.action;setConfirm(null);command(action,true);}}>{confirm.button}</button></div></Modal>}
  {spotlightTargets&&<PracticeSpotlight root={root} targets={spotlightTargets} allow={instruction.allow} tag={instruction.tag} reminder={reminder} onMiss={remind}/>}
  {chest&&!miningIntent&&<ChestLoot receipt={{items:chest.items,emeralds:chest.emeralds}} close={closeChest} autoClose={kind!=='chest'}/>}
 </div>;
}
