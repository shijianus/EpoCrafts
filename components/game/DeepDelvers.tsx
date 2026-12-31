'use client';
import { useCallback, useEffect, useMemo, useRef, useState, type CSSProperties } from 'react';
import Link from 'next/link';
import {useAudio} from '../audio/SoundProvider';
import {setExpeditionScene} from '../../lib/audio-manager';
import {gameDurationMs} from '../../game/time.mjs';
import {expeditionScene} from '../../game/audio-scene.mjs';
import {requestGameJson} from '../../lib/game-request.mjs';
import {APP_VERSION,RELEASE_NAME} from '../../lib/release';
import { Icon, Sprite, label } from './Icons';
import { Modal, Rulebook, HistoryModal } from './Overlays';
import {MinecraftTexture,MinecraftEntity} from './MinecraftVisuals';
import {playMinecraftSound,unlockMinecraftAudio,stopMinecraftSounds,setMinecraftVolumes,type MinecraftSound} from './MinecraftAudio';
import EncounterCorners from './EncounterCorners';
import {PracticeMine} from './PracticeMine';
import {MiningTileVisual,isClaimedItem} from './MiningTileVisual';
import {CreeperFuse} from './CreeperFuse';
import {WardenLock} from './WardenLock';
import {BatchCrafting} from './BatchCrafting';
import {MineSoundButton} from '../audio/MineSoundButton';
import {PickupFeed,usePickupFeed} from './PickupFeed';
import {actionPickups} from './action-pickups.mjs';
import {RecyclingSupply} from './RecyclingSupply';
import {settlementMode,settlementRewardText} from './settlement-display.mjs';
import {DEFAULT_PUBLIC_ROOM,ROOM_CODE_PATTERN,selectInitialRoom,safeRoom,validRoom} from './room-selection.mjs';
import {WorldViewport} from './WorldViewport';
import {CivilizationPanel} from './CivilizationPanel';
import {ArmorPanel} from './ArmorPanel';
import {ChestLoot} from './ChestLoot';
import {RailCart,RailCell} from './RailTraffic';
import {SceneFloor,sceneDescription,RailVisual,MinecartVisual} from './StructureScene';
import {CaveAtmosphere} from './CaveAtmosphere';
import {Backpack,Hotbar,CartPanel,heldMode,useInventoryLayout,type ItemRef} from './InventorySlots';
import {useMiningLock} from './useMiningLock';
import {WebConfinement} from './WebConfinement';
import {riskConfirmation,webSafeActions} from './risk-confirmation.mjs';
import {resolveSlot,slotKey} from './inventory-model.mjs';
import {tileLayers} from './tile-layers.mjs';

type Obj = Record<string, any>;
type Mode = 'mine'|'torch'|'scope'|'trap'|'bucket'|'ignite'|'place'|'cart'|'map'|'shield'|'inspect';
const money = (value: any) => (Number(value || 0) / 100).toFixed(2);
const asArray = (value: any): any[] => Array.isArray(value) ? value : value && typeof value === 'object' ? Object.values(value) : [];
const dimensionName = (key: string) => ({overworld:'主世界',nether:'下界',end:'末地'}[key] || '主世界');
const depthName = (depth:number,dimension?:string) => dimension==='nether'?'下界层':dimension==='end'?'末地层':depth >= 3?'深层':depth>=1?'中层':'浅层';
const biomeNames:Record<string,string>={plains:'旧日矿野',surface:'地表矿区',lush:'繁茂洞穴',lush_caves:'繁茂洞穴',dripstone:'溶洞',dripstone_caves:'溶洞',deep_dark:'深暗之域',wastes:'下界荒地',nether_wastes:'下界荒地',crimson_forest:'绯红森林',warped_forest:'诡异森林',soul_sand_valley:'灵魂沙峡谷',basalt_deltas:'玄武岩三角洲',end:'末地荒原'};
const structureNames:Record<string,string>={ancient_city:'远古城市',trial_chamber:'试炼密室',trial_chambers:'试炼密室',mineshaft:'废弃矿井',stronghold:'要塞',amethyst_geode:'紫水晶晶洞',dungeon:'地牢',trail_ruins:'古迹废墟'};
function named(value:any,names:Record<string,string>){return typeof value==='object'?(value?.name||''):names[value]||value||'';}
function clockText(ms:number){const s=Math.max(0,Math.floor(ms/1000));return [Math.floor(s/3600),Math.floor(s%3600/60),s%60].map(v=>String(v).padStart(2,'0')).join(':');}
function costsText(costs:Obj={}){return Object.entries(costs).map(([key,qty])=>`${label(key)} ×${qty}`).join(' · ');}
function costsEnough(costs:Obj,inv:Obj,balance:number){return Object.entries(costs||{}).every(([key,value])=>(key==='emerald'?balance:(inv[key]||0))>=Number(value));}
function actionName(a:Obj){return ({mine:'挖掘',torch:'放置火把',scope:'侦察',trap:'部署陷阱',bucket:'使用铁桶',map:'使用藏宝图',craft:'合成',buy:'购买',recycle:'回收方块',supply:'补充镐子',list:'上架',purchase:'交易',travel:'移动',portal:'搭建传送门',ignite:'使用打火石',enter:'进入传送门',return:'返回',enchant:'附魔',weapon:'兑换武器',attack:'攻击',dragon:'挑战末影龙',settle:'结算',shield:'装备盾牌',equip:'装备',cancel:'撤下商品',join:'加入矿局',harvest:'收获晶簇',open_end:'开启末地门'} as Obj)[a.type]||'操作';}
function privateResult(result:Obj|string){if(!result)return '已开采';if(typeof result==='string')return label(result);return ['iron','copper','gold','redstone'].includes(result?.kind)?label(result.kind):result?.name||label(result?.kind);}
function progress(value:number,total:number){return Math.min(100,Math.max(0,100*(value||0)/Math.max(1,total||1)));}

export default function DeepDelvers(){
 const [bagOpen,setBagOpen]=useState(false),[routesOpen,setRoutesOpen]=useState(false),[logsOpen,setLogsOpen]=useState(false),[practiceOpen,setPracticeOpen]=useState(false);
 const [state,setState]=useState<Obj|null>(null),[room,setRoom]=useState(DEFAULT_PUBLIC_ROOM),[roomInput,setRoomInput]=useState(DEFAULT_PUBLIC_ROOM),[name,setName]=useState('');
 const [clientReady,setClientReady]=useState(false);
 const [recentCombat,setRecentCombat]=useState<{regionId:string,kind:'monster'|'boss',until:number}|null>(null);
 const [historyOpen,setHistoryOpen]=useState(false),[historyRounds,setHistoryRounds]=useState<Obj[]>([]),[historyLoading,setHistoryLoading]=useState(false);
 const [welcome,setWelcome]=useState(true),[help,setHelp]=useState(false),[achievementsOpen,setAchievementsOpen]=useState(false),[rankOpen,setRankOpen]=useState(false),[settingsOpen,setSettingsOpen]=useState(false);
 const [tab,setTab]=useState('bag'),[marketTab,setMarketTab]=useState('supplies');
 const [selected,setSelected]=useState<Obj|null>(null),[cartId,setCartId]=useState<string|null>(null);
 const [pending,setPending]=useState<Obj|null>(null),[connection,setConnection]=useState('connecting'),[error,setError]=useState(''),[clock,setClock]=useState(Date.now()),[serverOffset,setServerOffset]=useState(0);
 const [cashPulses,setCashPulses]=useState<Obj[]>([]),[announcements,setAnnouncements]=useState<Obj[]>([]);
 const audio=useAudio();
 const sound=audio.unlocked&&!audio.muted, soundVolumes=audio.volumes;
 const pickups=usePickupFeed();
 const [chestLoot,setChestLoot]=useState<Obj|null>(null);
 const closeChest=useCallback(()=>setChestLoot(null),[]);
 const [marketSort,setMarketSort]=useState('price');
 const [marketFilter,setMarketFilter]=useState('');
 const [marketMax,setMarketMax]=useState('');
 const [confirm,setConfirm]=useState<Obj|null>(null),[toasts,setToasts]=useState<Obj[]>([]),[pulse,setPulse]=useState<Obj|null>(null),[resultOpen,setResultOpen]=useState(false);
 const [listItem,setListItem]=useState('stick'),[listQty,setListQty]=useState(1),[listPrice,setListPrice]=useState(''),[shopQty,setShopQty]=useState<Record<string,number>>({});
 const priceInitialized=useRef(false);
 const stateRef=useRef<Obj|null>(null),busyRef=useRef(false),lastVersion=useRef(-1),lastRoom=useRef(DEFAULT_PUBLIC_ROOM),lastWorld=useRef(''),lastStatus=useRef(''),retryRef=useRef<Obj|null>(null),mounted=useRef(false);
 const pollController=useRef<AbortController|null>(null),requestEpoch=useRef(0),mutationController=useRef<AbortController|null>(null);
 const self=state?.self, world=state?.world||{}, region=state?.region, inv:Obj=self?.inventory||{};
 const inventoryIdentity=self?.id?`${room}:${self.id}`:'';
 const inventoryLayout=useInventoryLayout(inventoryIdentity,self);
 const layoutBaseline=useRef({identity:'',serialized:''});
 const held=resolveSlot(inventoryLayout.slots[inventoryLayout.selected],self);
 const [railShape,setRailShape]=useState("auto");
 const holdingRail=held.item==='rail';
 const buildRailShape=railShape;
 const mode=heldMode(held.item) as Mode;
 const selectedCart=asArray(region?.carts).find(c=>c.id===cartId);
 const tiles=asArray(region?.tiles),tools=asArray(self?.tools),recipes=asArray(state?.recipes),catalog=asArray(state?.catalog),enchants=asArray(state?.enchantments),weapons=asArray(state?.weapons),market=asArray(state?.market),allRegions=asArray(state?.regions),logs=asArray(state?.logs),leaders=asArray(state?.leaderboard);
 const progression=state?.progression,recycling=state?.recycling,hasRecycling=!!recycling?.unlocked;
 const recyclableCount=asArray(recycling?.materials).reduce((total,material)=>total+(Number(material.available)||0),0);
 const endGateSurveyReady=(world.endGate?.surveyedRegions||0)>=(world.endGate?.requiredRegions||0);
 const active=!!self&&self.status==='active'&&world.status!=='ended'&&!self.settlementPending;
 const explosionEvents=asArray(state?.events||region?.explosions),neighbors=region?.neighbors||{};
 const worldRegions=asArray(state?.worldRegions).length?asArray(state?.worldRegions):region?[region]:[];
 const modalOpen=welcome||help||practiceOpen||!!confirm||historyOpen||achievementsOpen||rankOpen||settingsOpen||resultOpen||!!chestLoot;
 const selectedTool=tools.find(t=>t.id===self?.equippedToolId)||tools[0];
 const now=clock+serverOffset;
 const webSeconds=Math.max(0,Math.ceil(((self?.webUntil||0)-now)/1000));
 const {miningIntent,startStrike,finishStrike,miningLocked,fuseActive,blocksStrike,strikeInput}=useMiningLock(self?.mineReadyAt,serverOffset,explosionEvents,region?.id,pending?.type==='mine');
 const hasNether=!!(self?.weaponUnlocked??self?.netherUnlocked),hasEnd=!!(self?.enchantUnlocked??self?.endUnlocked);
 const canEnchant=hasEnd&&!!self?.canEnchant;
 const addToast=useCallback((text:string,kind='info')=>{setToasts(t=>[...t.slice(-3),{id:crypto.randomUUID(),text,kind,expires:Date.now()+6000}]);},[]);
 function toggleSound(){if(sound)audio.toggleMute();else{audio.setMuted(false);audio.play();}}
 function playSound(kind:MinecraftSound='mine',pan=0){if(sound)playMinecraftSound(kind,{material:region?.material,pan});}
 const apply=useCallback((data:Obj,whichRoom:string)=>{
  if(whichRoom!==lastRoom.current||!data.state)return;
  if(stateRef.current?._room===whichRoom&&stateRef.current?.world?.startedAt>data.state.world?.startedAt)return;
  data.state._room=whichRoom;
  const wId=data.state.world?.id||'';
  if(lastWorld.current!==wId){lastWorld.current=wId;lastVersion.current=-1;pickups.clear();}
  if(typeof data.version==='number'&&data.version<lastVersion.current)return;
  if(typeof data.version==='number')lastVersion.current=data.version;
  const prior=stateRef.current;stateRef.current=data.state;setState(data.state);setConnection('online');
  const receivedAt=Date.now(),sn=data.serverNow||data.state.world?.now;
  if(sn){setClock(receivedAt);setServerOffset(sn-receivedAt);}
  if(prior?.self&&!data.state.self){setWelcome(true);setResultOpen(false);const settled=data.state.world.previousRound?.settlements?.find((r:Obj)=>r.playerId===prior.self.id);setToasts(t=>[...t.slice(-2),{id:crypto.randomUUID(),text:`上一局已强制结算${settled?` ${money(settled.amount)} 绿宝石`:''}，记录保存在结算档案。新局已开启，请重新加入。`,kind:'success',expires:Date.now()+15000}]);}
  const status=data.state.self?.status;
  if(status&&status!=='active'&&lastStatus.current!==status)setResultOpen(true);
  lastStatus.current=status||'';
  if(prior?.self&&data.state.self&&prior.world?.id===data.state.world?.id){
   const known=new Set(asArray(prior.self.balanceEvents).map(e=>e.id)),changes=asArray(data.state.self.balanceEvents).filter(e=>!known.has(e.id));
   const delta=data.state.self.balance-prior.self.balance;
   if(changes.length)setCashPulses(p=>[...p,...changes.map(e=>({...e,expires:Date.now()+4200}))].slice(-4));
   else if(delta)setCashPulses(p=>[...p,{id:crypto.randomUUID(),delta,cause:'绿宝石',expires:Date.now()+4200}].slice(-4));
   if(delta)setPulse({value:delta,id:Date.now()});
   const noticeIds=new Set(asArray(prior.self.notices).map(n=>n.id));const fresh=asArray(data.state.self.notices).filter(n=>!noticeIds.has(n.id)&&['safe','warning'].includes(n.kind)&&!String(n.text).match(/绿宝石|结算|升级|已提交|首次击杀/));if(fresh.length)setToasts(t=>[...t.slice(-1),...fresh.slice(-2).map(n=>({...n,text:n.text,kind:'info',expires:Date.now()+4500}))]);
  }
  if(prior&&prior.world?.id===data.state.world?.id){
   const known=new Set(asArray(prior.regions).map(r=>r.id)),discovered=asArray(data.state.regions).filter(r=>!known.has(r.id));
   if(discovered.length){const next=discovered[discovered.length-1];setAnnouncements(a=>[...a.slice(-1),{id:crypto.randomUUID(),text:`矿脉延伸 · ${next.name}`,expires:Date.now()+7000}]);}
   const seen=new Set(asArray(prior.logs).map(e=>e.id));
   const publicEvent=asArray(data.state.logs).filter(e=>!seen.has(e.id)&&(['achievement','dragon','portal','world','round','end','settlement'].includes(e.kind)||e.kind==='explore'&&!String(e.text).includes('发现了浅层')&&!String(e.text).includes('发现了中层')&&!String(e.text).includes('发现了深层'))).slice(-1)[0];
   if(publicEvent)setAnnouncements(a=>[...a.slice(-1),{...publicEvent,text:String(publicEvent.text||'').replace(/[+＋−-]?\d+\.\d{2}\s*(?:绿宝石)?/g,''),expires:Date.now()+7000}]);
  }
 },[pickups.clear]);
 const poll=useCallback(async(whichRoom:string)=>{
  if(busyRef.current||pollController.current||!mounted.current)return;
  const controller=new AbortController(),epoch=requestEpoch.current;pollController.current=controller;
  try{
   const {response,data}=await requestGameJson(`/api/game?room=${encodeURIComponent(whichRoom)}`,{cache:'no-store'},{timeoutMs:10000,signal:controller.signal});
   if(controller.signal.aborted||epoch!==requestEpoch.current||whichRoom!==lastRoom.current||!mounted.current)return;
   if(!response.ok||!data.ok)throw new Error(data.error||'连接矿区失败');apply(data,whichRoom);setError('');
  }catch(e:any){if(!controller.signal.aborted&&epoch===requestEpoch.current&&whichRoom===lastRoom.current&&mounted.current){setConnection('offline');setError(e?.message||'网络连接中断，请重试。');}}
  finally{if(pollController.current===controller)pollController.current=null;}
 },[apply]);
 useEffect(()=>{
  mounted.current=true;
  const urlRoom=new URLSearchParams(window.location.search).get('room');
  let savedRoom:string|null=null,savedName='';
  try{savedRoom=localStorage.getItem('dd-room');savedName=localStorage.getItem('dd-name')||'';}catch{}
  const initial=selectInitialRoom({urlRoom,savedRoom});
  lastRoom.current=initial;setRoom(initial);setRoomInput(initial);setName(savedName);setClientReady(true);
  return()=>{mounted.current=false;requestEpoch.current++;pollController.current?.abort();pollController.current=null;mutationController.current?.abort();};
 },[]);
 useEffect(()=>{if(!clientReady)return;lastRoom.current=room;lastVersion.current=-1;void poll(room);const refresh=()=>{if(document.visibilityState==='visible'){setClock(Date.now());void poll(room);}};document.addEventListener('visibilitychange',refresh);return()=>{document.removeEventListener('visibilitychange',refresh);requestEpoch.current++;pollController.current?.abort();pollController.current=null;};},[clientReady,room,poll]);
 useEffect(()=>{const id=setInterval(()=>{const n=Date.now();setClock(n);setToasts(t=>t.filter(x=>x.expires>n));setCashPulses(t=>t.filter(x=>x.expires>n));setAnnouncements(t=>t.filter(x=>x.expires>n));},1000);return()=>clearInterval(id);},[]);
 useEffect(()=>{if(self)setWelcome(false);},[self?.id]);
 useEffect(()=>{if(tab==='magic'&&!hasNether&&!hasEnd)setTab('bag');},[tab,hasNether,hasEnd]);
 useEffect(()=>{if(bagOpen&&sound)playMinecraftSound('chest',{volume:.28});},[bagOpen]);
 useEffect(()=>{
  if(!inventoryIdentity||inventoryLayout.loadedFor!==inventoryIdentity)return;
  const serialized=JSON.stringify({slots:inventoryLayout.slots,order:inventoryLayout.order});
  if(layoutBaseline.current.identity!==inventoryIdentity){layoutBaseline.current={identity:inventoryIdentity,serialized};return;}
  if(serialized===layoutBaseline.current.serialized||!active)return;
  const timer=setTimeout(()=>{if(busyRef.current)return;layoutBaseline.current={identity:inventoryIdentity,serialized};void send({type:'configure_inventory',slots:inventoryLayout.slots,order:inventoryLayout.order});},500);
  return()=>clearTimeout(timer);
 },[inventoryIdentity,inventoryLayout.loadedFor,inventoryLayout.slots,inventoryLayout.order,pending,active]);
 useEffect(()=>{setCartId(null);},[region?.id]);
 const departure=region?.railNetwork?.nextDepartureAt;
 const scanInProgress=!!region?.railNetwork?.cart&&Object.values<Obj>(region.railNetwork.devices).some(device=>!device.spent);
 const nextFuse=explosionEvents.reduce((at,e)=>e.status==='fusing'?Math.min(at,e.explodeAt):at,Infinity);
 const nextEvent=Math.min(departure??Infinity,nextFuse);
 const pollInterval=Number.isFinite(nextFuse)?350:scanInProgress?gameDurationMs(550):asArray(region?.carts).some(c=>c.moving)?gameDurationMs(800):cartId?800:2500;
 useEffect(()=>{
  if(!clientReady)return;
  const timer=setInterval(()=>{if(document.visibilityState==='visible')void poll(room);},pollInterval);
  return()=>clearInterval(timer);
 },[clientReady,pollInterval,poll,room]);
 useEffect(()=>{
  if(!Number.isFinite(nextEvent))return;
  // Refresh at the server deadline rather than waiting for the next periodic poll.
  const timer=setTimeout(()=>{if(document.visibilityState==='visible')void poll(room);},Math.max(50,nextEvent-Date.now()-serverOffset+10));
  return()=>clearTimeout(timer);
 },[nextEvent,serverOffset,poll,room,pending]);
 useEffect(()=>{
  if(!self?.webUntil||self.webUntil<=Date.now()+serverOffset)return;
  const timer=setTimeout(()=>setClock(Date.now()),self.webUntil-Date.now()-serverOffset+1);
  return()=>clearTimeout(timer);
 },[self?.webUntil,serverOffset]);
 const heardEyes=useRef(0);
 useEffect(()=>{const count=self?.eyeContribution||0;if(count>heardEyes.current&&heardEyes.current>=0&&sound)playMinecraftSound('eye',{volume:.36});heardEyes.current=count;},[self?.eyeContribution]);
 useEffect(()=>{const onKey=(e:KeyboardEvent)=>{const el=e.target as HTMLElement;if(['INPUT','TEXTAREA','SELECT'].includes(el?.tagName)||el?.isContentEditable||e.ctrlKey||e.metaKey||e.altKey)return;if(e.key==='Escape'){setSelected(null);setConfirm(null);setBagOpen(false);setCartId(null);return;}if(modalOpen)return;if(e.key.toLowerCase()==='e'){setBagOpen(x=>!x);e.preventDefault();return;}if(/^[1-9]$/.test(e.key)){chooseSlot(Number(e.key)-1);e.preventDefault();}if(e.key.toLowerCase()==='f'&&['map','shield'].includes(mode)){useInstant(held.item);e.preventDefault();}};window.addEventListener('keydown',onKey);return()=>window.removeEventListener('keydown',onKey);},[modalOpen,inventoryLayout.slots,inventoryLayout.selected,self,room,active,sound,held.item,mode]);
 async function send(action:Obj,options:Obj={}){
  if(busyRef.current||action.type==='mine'&&blocksStrike(stateRef.current?.self?.mineReadyAt)||((stateRef.current?.self?.webUntil||0)>Date.now()+serverOffset&&!webSafeActions.has(action.type)))return;
  if(action.type==='join'&&!audio.muted)audio.play();
  if(sound)unlockMinecraftAudio();
  const before=stateRef.current;const dest=options.room||room;const requestId=options.requestId||crypto.randomUUID();const envelope={room:dest,action,requestId};
  requestEpoch.current++;pollController.current?.abort();pollController.current=null;
  const controller=new AbortController();mutationController.current=controller;
  busyRef.current=true;
  if(action.type==='mine')startStrike({regionId:before?.region?.id||'',x:action.x,y:action.y,at:Date.now(),pick:held.tool?.type||selectedTool?.type||'wood_pickaxe'});
  setPending(action);
  setError('');retryRef.current=envelope;
  try{
   const {response,data}=await requestGameJson('/api/game',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify(envelope)},{signal:controller.signal});
   if(!mounted.current)return;
   if(dest!==lastRoom.current&&action.type==='join'){lastRoom.current=dest;lastVersion.current=-1;setRoom(dest);}
   apply(data,dest);
   if(!response.ok||!data.ok){if(response.status<500&&!data.retryable)retryRef.current=null;throw new Error(data.error||`${actionName(action)}失败，请重试。`);}
   retryRef.current=null;setConnection('online');
   if(stateRef.current===data.state)pickups.add(actionPickups(before,data.state,action));
   if(data.message&&!['mine','travel','attack','dragon','buy','purchase','sell','enchant','weapon','settle','join','configure_inventory','configure_hotbar','retrieve','harvest','bucket','rail_claim'].includes(action.type))addToast(String(data.message).replace(/[+＋−-]?\d+\.\d{2}\s*绿宝石/g,''),'success');
   if(action.type==='join'){if(sound)unlockMinecraftAudio();setWelcome(false);try{localStorage.setItem('dd-name',action.name);localStorage.setItem('dd-room',dest);}catch{}}
   if(action.type==='mine'){
    const changedNoise=data.state?.region?.id===before?.region?.id&&data.state?.region?.noise>before?.region?.noise;
    const opened=asArray(data.state?.region?.tiles).find(t=>t.x===action.x&&t.y===action.y);
    if(!opened?.dug||stateRef.current!==data.state||asArray(before?.region?.tiles).some(t=>t.x===action.x&&t.y===action.y&&t.dug))finishStrike();
    const kind=opened?.revealed?.kind;
    const receipt=data.state?.self?.chestReceipt;
    if(kind==='chest'&&receipt?.at===opened?.revealed?.at&&receipt?.at!==before?.self?.chestReceipt?.at){
     setChestLoot(receipt);playSound('chest');
    }
    playSound(changedNoise?'sculk':opened?.lava&&!opened.lava.warning||kind==='lava'?'lava':kind==='water'?'water':'mine',Math.max(-.65,Math.min(.65,(action.x/9-.5)*1.3)));setSelected(null);
   }else if(action.type==='torch')playSound('torch');
   else if(action.type==='harvest')playSound('amethyst');
   else if(action.type==='open_end'||action.type==='enter')playSound('portal');
   else if(action.type==='enchant')playSound('enchant');
   else if(action.type==='bucket')playSound(before?.self?.bucketContent?'pour':'fill');
   else if(action.type==='ignite')playSound('ignite');
   else if(action.type==='place'||action.type==='obsidian'||action.type==='rail_rotate')playSound('place');
   else if(action.type==='retrieve')playSound('pickup');
   else if(action.type==='cart')playSound(['load','unload'].includes(action.mode)?'cargo':['start','reverse'].includes(action.mode)?'minecart':'place');
   else if(action.type==='rail_claim'&&data.message?.startsWith('TNT'))playSound('danger');
   else if(action.type==='rail_claim'&&data.state?.self?.chestReceipt?.source==='cart'&&data.state.self.chestReceipt.at!==before?.self?.chestReceipt?.at){setChestLoot(data.state.self.chestReceipt);playSound('chest');}
   else if(action.type==='rail_claim')addToast(data.message,'info');
   else if(['attack','dragon'].includes(action.type)){playSound('attack');setRecentCombat({regionId:data.state?.region?.id,kind:action.type==='dragon'?'boss':'monster',until:Date.now()+10000});}
   else if(!['configure_inventory','configure_hotbar'].includes(action.type))playSound('success');
   if(['portal','torch','trap','scope','bucket','travel'].includes(action.type))setSelected(null);
   if(['travel','enter','return'].includes(action.type)){if(action.type==='travel')playSound('step');setSelected(null);setCartId(null);}
   if(action.type==='settle'&&data.state?.self?.status==='settled')setResultOpen(true);
  }catch(e:any){if(!mounted.current)return;if(action.type==='mine')finishStrike();const text=e.message||'连接失败，操作状态未确认。请使用重试避免重复。';setError(text);addToast(text,'error');if(retryRef.current)setConnection('offline');}
  finally{busyRef.current=false;if(mutationController.current===controller)mutationController.current=null;if(mounted.current)setPending(null);}
 }
 function dispatch(action:Obj){
  if(!self){setWelcome(true);return;}
  if(webSeconds>0&&!webSafeActions.has(action.type)||action.type==='mine'&&blocksStrike(stateRef.current?.self?.mineReadyAt))return;
  if(self.settlementPending){addToast('等待引信熄灭。','info');return;}
  if(!active){setResultOpen(true);return;}

  const expense=action.type==='buy'?(catalog.find(i=>i.id===action.item)?.price||0)*(action.quantity||1):action.type==='purchase'?market.find(i=>i.id===action.listingId)?.total??((market.find(i=>i.id===action.listingId)?.price||0)*(market.find(i=>i.id===action.listingId)?.quantity||0)):action.type==='enchant'?enchants.find(i=>i.id===action.key)?.price:action.type==='weapon'?weapons.find(i=>i.id===action.key)?.price:action.type==='craft'?(recipes.find(i=>i.id===action.item)?.costs?.emerald||0)*(action.quantity||1):0;
  const risk=riskConfirmation(state?.warning,action,expense,self.balance);
  if(risk){setConfirm(risk);return;}
  if(action.type==='settle')setConfirm({title:'带着收获离开矿洞',body:explosionEvents.some(e=>e.status==='fusing'&&e.targetsSelf)?`当前余额 ${money(self.balance)} 绿宝石，仍有引信尚未结清。系统会先结算这次爆炸，再保存最终收益，期间冻结操作；不会提前按当前余额退出。最终结算后背包和工具清空。`:`本次 ${money(self.balance)} 绿宝石将记录到结算档案，背包、工具和本局进度清空。本局无法再次加入；可等待下一局，或加入其他房间。`,action:{...action,confirm:true},button:'确认结算',danger:false});
  else if(['dragon','attack'].includes(action.type)&&!self.levelUnlocked)setConfirm({title:'开始战斗会改变你的旅程',body:'首次击杀怪物后解锁等级，此后会遭遇更多种类的持续攻击怪物。未击杀前依然享有初始怪物规则。',action,button:action.type==='dragon'?'攻击末影龙':'确认攻击'});
  else void send(action);
 }
 function chooseSlot(index:number){
  inventoryLayout.select(index);const entry=resolveSlot(inventoryLayout.slots[index],self);
  if(entry.tool&&entry.tool.id!==self?.equippedToolId&&!busyRef.current)dispatch({type:'equip',toolId:entry.tool.id});
 }
 function holdItem(ref:ItemRef){
  const existing=inventoryLayout.slots.findIndex(s=>slotKey(s)===slotKey(ref));const index=existing>=0?existing:inventoryLayout.selected;
  if(existing<0)inventoryLayout.assign(index,ref);inventoryLayout.select(index);
  const entry=resolveSlot(ref,self);if(entry.tool&&entry.tool.id!==self?.equippedToolId)dispatch({type:'equip',toolId:entry.tool.id});
  setBagOpen(false);
 }
 function useInstant(item:string){if(webSeconds>0&&item!=='shield')return;if(item==='map')dispatch({type:'map'});else if(item==='shield')dispatch({type:'shield',mode:self?.shield?'stow':'equip'});}
 function tileClick(tile:Obj){
  if(webSeconds>0)return;
  if(!self){setWelcome(true);return;}
  setSelected(tile);
  if(!active){setResultOpen(true);return;}
  const target={x:tile.x,y:tile.y};
  const network=region?.railNetwork,k=tile.x+':'+tile.y;
  const track=network?.rails[k];
  if(track&&holdingRail){
   if(track.locked||track.anchor||track.natural&&track.kind==='powered_rail'){addToast('固定或已锁定的铁轨不能转动。','info');return;}
   const shape=buildRailShape;
   dispatch({type:'rail_rotate',shape,...target});return;
  }
  if(track&&['place','torch','trap','bucket'].includes(mode)){
   addToast('铁轨格不能放置其他物品。','info');return;
  }
  if(network&&(network.rails[k]||network.blocks[k]||network.devices[k])&&mode==='mine'){
   if(track?.locked||track?.anchor||track?.natural&&track?.kind==='powered_rail'){addToast('铁轨已锁定。','info');return;}
   dispatch({type:'retrieve',...target});return;
  }
  if(tile.cart&&mode!=='ignite'&&mode!=='bucket'&&mode!=='place'){
   setCartId(tile.cart.id);setTab('cart');setBagOpen(true);return;
  }
  if(tile.portal){
   if(tile.portal.collapsed){addToast('这座门已崩坏；下界中的矿工仍可使用回程入口。');return;}
   if(tile.portal.active){dispatch({type:'enter',portalId:tile.portal.id});return;}
   if(tile.portal.type==='end'){dispatch({type:'open_end',portalId:tile.portal.id});return;}
   if(mode==='ignite')dispatch({type:'ignite',portalId:tile.portal.id});
   else addToast('门框尚未点燃。');
   return;
  }
  if(mode==='mine'||!held.item){
   if(tile.deployment||tile.rail?.placed||tile.torch&&tile.recoverable){dispatch({type:'retrieve',...target});return;}
   if(tile.scene?.renewable){if(tile.scene.ready||tile.scene.readyAt<=now)dispatch({type:'harvest',...target});else addToast('晶簇仍在生长。');return;}
   if(tile.scene?.kind==='enchanting_table'){setTab('magic');setBagOpen(true);return;}
   if(tile.scene?.kind==='end_portal'){const gate=asArray(region?.portals).find(p=>p.type==='end');if(gate)dispatch({type:gate.active?'enter':'open_end',portalId:gate.id});return;}
   if(tile.dug||tile.scene)return;
   if(!held.item){addToast('当前没有装备镐子。');return;}
   if(!held.available||!held.tool){addToast('这把镐子已不在背包中。');return;}
   if(held.tool&&held.tool.id!==self.equippedToolId){dispatch({type:'equip',toolId:held.tool.id});return;}
   if(region?.locked){addToast('幽匿正在吞没矿区。','error');return;}
   if(tile.bedrock){addToast('基岩不可破坏，也无法在此部署工具。','error');return;}
   dispatch({type:'mine',...target});return;
  }
  if(!held.available){addToast(`${label(held.item)}已用完，打开背包合成或更换物品。`);return;}
  if(mode==='ignite'){dispatch({type:'ignite',...target});return;}
  if(mode==='place'){dispatch({type:'place',item:held.item,...(holdingRail?{shape:buildRailShape}:{}),...target});return;}
  if(mode==='cart'){dispatch({type:'cart',mode:'place',...target});return;}
  if(mode==='map'||mode==='shield'){useInstant(held.item);return;}
  dispatch({type:mode,...target,...(mode==='trap'?{tier:Number(held.item.slice(-1))||1}:{})});
 }
 function attackMonster(monster:Obj){if(!self){setWelcome(true);return;}if(!active){if(self.settlementPending){addToast('引信清算中，暂时无法操作。');return;}addToast('本次探险已结算，请等待下一局或切换矿局。');setResultOpen(true);return;}if(!self.weapon){addToast(hasNether?'需要一把武器。':'武器尚未解锁。');if(hasNether){setTab('magic');setBagOpen(true);}return;}dispatch(monster.id==='dragon'?{type:'dragon'}:{type:'attack',monsterId:monster.id});}
 async function openHistory(){setHistoryOpen(true);setHistoryLoading(true);try{const response=await fetch(`/api/history?room=${encodeURIComponent(room)}`,{cache:'no-store'});const data=await response.json() as Obj;if(!response.ok||!data.ok)throw new Error(data.error||'结算档案暂时无法读取');setHistoryRounds(asArray(data.rounds));}catch(e:any){addToast(e.message||'读取结算档案失败，请重试。','error');}finally{setHistoryLoading(false);}}
 function connectRoom(target:string){
  pickups.clear();setState(null);stateRef.current=null;lastRoom.current=target;lastVersion.current=-1;
  setRoom(target);setRoomInput(target);setSettingsOpen(false);setWelcome(true);
  try{localStorage.setItem('dd-room',target);}catch{}
 }
 function changeTab(next:string){
  if(next==='trade'&&self){const prices=catalog.filter(i=>i.system).map(i=>i.price).filter(p=>typeof p==='number'&&p>0);const minimum=state?.tradeMinimum??(prices.length?Math.min(...prices):0);if(self.balance<minimum){addToast(`身价低于最低可交易商品 ${money(minimum)} 绿宝石，暂时无法进入交易行。`,'error');return;}}
  setTab(next);setBagOpen(true);
 }
 const torchAreas=useMemo(()=>{const out:Record<string,Obj>={};const rank:Obj={green:1,yellow:2,orange:3,red:4,black:5};for(const t of tiles){if(!t.torch)continue;for(let dy=-1;dy<=1;dy++)for(let dx=-1;dx<=1;dx++){const key=`${t.x+dx},${t.y+dy}`;if(!out[key]||rank[t.torch.level]>rank[out[key].level])out[key]=t.torch;}}return out;},[region]);
 const modeLabels:Record<Mode,string>={mine:'手持镐子',torch:'放置火把',scope:'私密侦察',trap:'部署陷阱',bucket:self?.bucketContent?'倾倒流体':'收集流体',ignite:'手持打火石',place:`放置${label(held.item)}`,cart:'放下矿车',map:'使用藏宝图',shield:'盾牌装备',inspect:held.item?label(held.item):'空手'};
 const selectedInfo=selected;
 const personalAchievements=asArray(state?.achievements);
 const settlement=self?.settlement;
 const personalNotices=asArray(self?.notices);
 const personalEvents=personalNotices.filter(n=>n.kind!=='reward'||!n.text?.startsWith('挖出')).slice(-3);
 const dragon=world.dragon||{};
 const warden=asArray(region?.monsters).find(m=>m.type==='warden');
 const encounterMonsters=[...asArray(region?.monsters).filter(m=>!['creeper','warden'].includes(m.type)),...(region?.dimension==='end'&&world.endUnlocked&&!dragon.defeatedAt?[{id:'dragon',type:'dragon',name:'末影龙',hp:dragon.hp,maxHp:dragon.maxHp}]:[])];
 const ownListings=asArray(state?.ownListings);
 const filteredMarket=market.filter(offer=>(!marketFilter.trim()||label(offer.item).includes(marketFilter.trim()))&&(!marketMax||offer.price<=Number(marketMax)*100)).sort((a,b)=>
  marketSort==='high'?b.price-a.price:marketSort==='new'?b.createdAt-a.createdAt:marketSort==='old'?a.createdAt-b.createdAt:a.price-b.price||a.createdAt-b.createdAt);
 const currentCatalog=catalog.find(i=>i.id===listItem);
 const materialEntries=Object.entries(inv).filter(([key])=>!['emerald','pearl'].includes(key));
 const pickBase:Obj={wood_pickaxe:2,stone_pickaxe:4,copper_pickaxe:2,iron_pickaxe:2,gold_pickaxe:2,diamond_pickaxe:2,netherite_pickaxe:4};
 const listingInventory:Obj={...inv};for(const t of tools){if((t.rawDurability??t.durability)===pickBase[t.type]&&!Object.keys(t.enchants||{}).length)listingInventory[t.type]=(listingInventory[t.type]||0)+1;}
 const listingOptions=Object.entries(listingInventory).filter(([k,n])=>Number(n)>0&&catalog.some(c=>c.id===k));
 useEffect(()=>{if(priceInitialized.current)return;const c=catalog.find(i=>i.id===listItem);if(c){setListPrice(money(c.minPrice));priceInitialized.current=true;}},[catalog,listItem]);
 useEffect(()=>{if(listingOptions.length&&!listingOptions.some(([id])=>id===listItem)){const first=String(listingOptions[0][0]);setListItem(first);const c=catalog.find(i=>i.id===first);if(c)setListPrice(money(c.minPrice));}},[self?.id,JSON.stringify(listingOptions.map(([k])=>k))]);
 const cheapest=catalog.length?Math.min(...catalog.map(i=>i.price||Infinity)):0;
 const currentRegionPeers=leaders.filter(p=>p.regionId===region?.id&&p.status==='active');

 const combat=recentCombat&&recentCombat.regionId===region?.id&&recentCombat.until>clock?recentCombat.kind:undefined;
 const musicScene=expeditionScene({self,world,region,events:explosionEvents,combat});
 useEffect(()=>{if(!practiceOpen)setExpeditionScene(musicScene);},[musicScene,practiceOpen]);
 const visibleRegions=allRegions.filter(r=>r.dimension===region?.dimension||!region);
 const sortedRegions=[...visibleRegions].sort((a,b)=>a.depth-b.depth||a.gx-b.gx);
 function renderMiningWarnings(){
  return <>
   {self?.burn?.steps>0&&<div className="status-warning"><Sprite item="lava" size={20}/><span>余烬未熄 · {self.burn.steps} 步</span></div>}
  </>;
 }
 function renderRegionBoard(displayRegion:Obj,primary:boolean){
  const boardTiles=asArray(displayRegion.tiles),areaLights:Record<string,Obj>={},rank:Obj={green:1,yellow:2,orange:3,red:4,black:5};
  for(const t of boardTiles){if(!t.torch)continue;for(let dy=-1;dy<=1;dy++)for(let dx=-1;dx<=1;dx++){const key=`${t.x+dx},${t.y+dy}`;if(!areaLights[key]||rank[t.torch.level]>rank[areaLights[key].level])areaLights[key]=t.torch;}}
  const areaEvents=primary?explosionEvents:asArray(displayRegion.explosions);
  const railNetwork=displayRegion?.railNetwork;
  const railBlast=asArray(railNetwork?.events).slice().reverse().find(e=>e.type==='blast'&&now-e.at<gameDurationMs(2800));
  return (<div className={`board-frame mining-map-board ${mode!=='mine'?'mode-active':''} ${displayRegion?.locked?'board-locked':''}`}>
      <div className="board-topline"><span>{displayRegion?.locked?'监守者封锁':modeLabels[mode]}</span><span>{displayRegion?.size||10} × {displayRegion?.size||10} · {label(displayRegion?.material||'stone')}</span></div>
      <div className="board-with-coordinates"><div {...(primary&&mode==='mine'?strikeInput:{})} className={`mine-grid ${railNetwork?'rail-board':''}`} style={{gridTemplateColumns:`repeat(${displayRegion?.size||10},minmax(0,1fr))`,'--held-pick':primary&&mode==='mine'&&held.tool?`url(/assets/minecraft/items/${held.tool.type}.png)`:'none'} as CSSProperties} role="group" aria-label={primary?"共享矿区，点击方块开采":`${displayRegion.name}副矿区`}>
       {primary&&webSeconds>0&&active&&<WebConfinement seconds={webSeconds}/>}
       {boardTiles.length?boardTiles.map((tile:Obj,index:number)=>{
        const revealed=tile.revealed,shade=areaLights[`${tile.x},${tile.y}`];
        const isMine=primary&&miningIntent?.regionId===displayRegion.id&&miningIntent?.x===tile.x&&miningIntent?.y===tile.y;
        const preview=false;
        const isPlayer=self?.regionId===displayRegion?.id&&self.x===tile.x&&self.y===tile.y;
        const rawKind=typeof revealed==='string'?revealed:revealed?.kind;
        const tileEvent=areaEvents.find(e=>e.regionId===displayRegion?.id&&e.x===tile.x&&e.y===tile.y);
        const resultKind=rawKind==='empty'&&tileEvent?.type==='tnt'?'tnt':rawKind;
        const material=tile.bedrock?'bedrock':tile.outcrop?.kind||tile.materialOverride||displayRegion?.material||tile.material||'stone';
        const fluid=tile.lava&&!tile.lava.warning?'lava':rawKind==='water'?'water':rawKind==='lava'?'lava':null;
        const {obscured,portalBlock,block}=tileLayers(tile,railNetwork);
        const bonusPearl=revealed?.collection?.bonusPearl||revealed?.pearlDiscovery;
        const claimed=tile.dug&&!obscured&&isClaimedItem(resultKind);
        const railKey=tile.x+':'+tile.y,network=displayRegion.railNetwork;
        const track=network?.rails[railKey],lamp=network?.devices[railKey],power=network?.blocks[railKey];
        const railTitle=network?.burnedPoweredRails?.[railKey]?'烧毁的动力轨 · 用普通铁轨修复':track?(label(track.kind)+(track.locked?' · 已锁定':'')+(track.kind==='powered_rail'?' · 常亮加速 · 防爆':'')):lamp?(lamp.spent?(lamp.lit?'已检测到 TNT':'检测完成 · 安全'):'等待矿车 · 5×5 一次性检测'):power?'旧红石块 · 回收为红石粉':'';
        const title=`${tile.x+1},${tile.y+1} · ${railTitle|| (tile.portal?(tile.portal.active?'传送门':tile.portal.type==='end'?'末地门框':'黑曜石门框'):tile.torch?'已放置火把':tile.cart?'运输矿车 · 点击装卸或发车':tile.deployment?`已放置${label(tile.deployment.kind)} · 镐子点击回收`:tile.rail?'铁轨 · 可放置矿车':tile.bedrock?'基岩（不可破坏）':tile.scene?sceneDescription(tile.scene,now):tile.dug?claimed?`${privateResult(revealed)} · 已被拿走，不可再次领取`:fluid?`${label(fluid)} · 可使用铁桶`:rawKind==='web'?'蜘蛛网 · 已触发':rawKind&&rawKind!=='empty'?label(rawKind):'已挖空':label(material))}${bonusPearl?' · 额外末影珍珠已被拿走／已自动扩区':''}${tile.lava?.warning?' · 岩浆正在溢出':''}${tile.scan?` · 私密侦察：${privateResult(tile.scan)}`:''}${tile.torch?` · 火把：${({green:'绿色，安静',yellow:'黄色，留神',orange:'橙色，危险',red:'红色，极危',black:'黑色，禁地'} as Obj)[tile.torch.level]||'已照亮'}`:''}${tile.ownTrap?` · 你布置的${tile.ownTrap.name}`:''}${revealed?.trapTriggered?' · 已触发的陷阱痕迹':''}${tile.deployment?` · 放置的${label(tile.deployment.kind)}`:''}${tile.mapTarget?' · 你的藏宝图目标':''}${tile.outcrop&&!tile.dug?` · ${tile.outcrop.minTier>=5?'需要钻石镐或下界合金镐':'木镐及以上可开采'}`:''}`;
        const sceneAction=!!tile.torch?.canRetrieve||!!(network?.rails[railKey]||network?.devices[railKey]||network?.blocks[railKey])||!!tile.portal||!!tile.cart||!!tile.deployment||!!tile.rail?.placed||tile.scene?.kind==='enchanting_table'||tile.scene?.kind==='end_portal'||tile.scene?.renewable&&(tile.scene.ready||tile.scene.readyAt<=now);
        const mineDisabled=mode==='mine'&&((miningLocked&&!tile.dug)||(tile.dug&&!sceneAction)||displayRegion?.locked&&!sceneAction);
        const blocked=primary&&(!!pending||busyRef.current||webSeconds>0||!!self?.settlementPending||mineDisabled);
        return <button key={`${displayRegion?.id}-${tile.x}-${tile.y}`} className={`mine-tile ${tile.dug?'dug':'unmined'} material-${material} ${claimed?'collected-item':''} ${tile.scene?'scene-cell':''} ${tile.scene?.renewable&&(tile.scene.ready||tile.scene.readyAt<=now)?'scene-harvestable':''} ${tile.outcrop?'ore-outcrop':''} ${tile.bedrock?'bedrock':''} ${shade?`lit lit-${shade.level}`:''} ${tile.lava?.warning?'lava-warning':''} ${tile.lava&&!tile.lava.warning?'lava-active':''} ${tile.mapTarget?'map-target':''} ${tile.ownTrap?'own-trap':''} ${tile.scan?'scanned':''} ${isMine?'mining':''} ${preview?'portal-preview':''} ${preview&&(!tile.dug||tile.bedrock||tile.torch||tile.lava||tile.portal)?'invalid':''} ${isPlayer?'player-cell':''}`} onClick={()=>{
         if(primary&&!blocked&&!busyRef.current)tileClick(tile);
        }} aria-label={primary?title:`${title} · 副区域，点击驻足`} title={primary?title:`${title} · 副区域，点击驻足`} aria-disabled={!!blocked} data-x={tile.x} data-y={tile.y} data-dug={tile.dug?'true':'false'} data-interactive={sceneAction||mode!=='mine'?'true':'false'}>
         {tile.scene?<SceneFloor scene={tile.scene} rail={tile.rail} now={now} portalActive={!!tile.portal?.active}/>:<MiningTileVisual material={material} dug={!!tile.dug} resultKind={fluid||resultKind} working={isMine} pick={isMine?miningIntent?.pick:undefined} onComplete={isMine?finishStrike:undefined} bonusPearl={!!bonusPearl} sound={sound&&primary} clockOffset={tileEvent?serverOffset:undefined} obscured={obscured} historyKind={tile.revealed?.trapTriggered?.tier?`trap${tile.revealed.trapTriggered.tier}`:tile.trapTriggered?.tier?`trap${tile.trapTriggered.tier}`:undefined} explosion={tileEvent?.type==='tnt'?{id:tileEvent.id,startedAt:tileEvent.startedAt,explodeAt:tileEvent.explodeAt,outcome:tileEvent.status,resolvedAt:tileEvent.resolvedAt}:undefined}/>}
         {tile.dug&&portalBlock&&!tile.scene&&<MinecraftTexture kind={portalBlock} asBlock size="100%" className={`tile-original-texture ${portalBlock==='portal'?'portal-interior-block':'portal-frame-block'}`}/>}
         {block&&<MinecraftTexture kind={block} asBlock size="100%" className="tile-original-texture placed-obsidian"/>}
         {!tile.scene&&tile.rail&&<RailVisual rail={tile.rail}/>}
         {network&&<RailCell network={network} x={tile.x} y={tile.y} blast={railBlast} now={now}/>}
         {tile.cart&&<MinecartVisual cart={tile.cart} now={now}/>}
         {tile.portal&&tile.x===tile.portal.x+1&&tile.y===tile.portal.y+1&&<span className="tile-item-cue">{tile.portal.active?'进入':'点燃'}</span>}
         {tile.torch&&!tile.portal&&<span className={`tile-standing-torch torch-aura-${tile.torch.level}`}><MinecraftTexture kind="torch" size="100%"/></span>}
         {!tile.dug&&tile.ownTrap&&<span className="trap-marker"><MinecraftTexture kind="redstone" size={18}/></span>}
         {tile.scan&&!tile.dug&&<span className="scan-marker"><MinecraftTexture kind={tile.scan.kind} asBlock size="76%"/><i><Icon name="eye" size={9}/></i></span>}
         {tile.mapTarget&&!tile.dug&&<span className="treasure-marker"><Icon name="target" size={26}/></span>}

         {tile.lava?.warning&&<><MinecraftTexture kind="lava" asBlock animated size="100%" className="tile-original-texture tile-lava-overflow"/><span className="lava-warning-mark">溢出</span></>}

         {tile.bedrock&&<span className="bedrock-lock"><Icon name="lock" size={12}/></span>}
         {primary&&mode==='mine'&&!tile.dug&&!tile.scene&&!tile.bedrock&&held.tool&&<span className="tile-hover-pick" aria-hidden="true"/>}
        </button>;
       }):Array.from({length:100},(_,i)=><div key={i} className="tile-skeleton"/>) }
       {railNetwork?.cart&&<RailCart key={`${displayRegion.id}:${railNetwork.cart.id}`} cart={railNetwork.cart} size={displayRegion.size} offset={serverOffset} volume={sound&&primary?soundVolumes.master*soundVolumes.effects:0} disabled={!active||webSeconds>0||!!pending||!primary||!!displayRegion.locked} passThrough={mode==='ignite'} claim={cartId=>dispatch({type:'rail_claim',cartId,regionId:displayRegion.id})}/>}
      </div></div>
      {(railNetwork||primary&&displayRegion?.railConstruction&&holdingRail)&&<div className="rail-controls">
       {railNetwork&&<span role={primary?'status':undefined}>{railNetwork.freightOnly?'玩家货运线 · 铺轨后放置运输矿车':railNetwork.route?'线路接通 · 铁轨已锁定':'补齐断轨，连接入口与出口'}</span>}
       {primary&&holdingRail&&<label>铺设方向 <select value={buildRailShape} onChange={e=>setRailShape(e.target.value)}>{Object.entries({auto:'自动连接',EW:'横向',NS:'纵向',EN:'东北',NW:'西北',ES:'东南',SW:'西南'}).filter(([v])=>held.item==='rail'||['EW','NS'].includes(v)).map(([v,n])=><option key={v} value={v}>{n}</option>)}</select></label>}
      </div>}
      {primary&&<div className="rail-mining-warnings">{renderMiningWarnings()}</div>}
      <div className="board-bottomline" aria-hidden={!primary}><span>{primary&&selectedInfo?`方块 ${selectedInfo.x+1}, ${selectedInfo.y+1} · ${selectedInfo.bedrock?'基岩':selectedInfo.scene?sceneDescription(selectedInfo.scene,now):selectedInfo.dug?isClaimedItem(selectedInfo.revealed?.kind)?`${privateResult(selectedInfo.revealed)} · 已被拿走`:'已开采':label(selectedInfo.materialOverride||selectedInfo.material||displayRegion?.material)}`:''}</span><span>{displayRegion?.biome?.id==='deep_dark'?`幽匿感测 ${displayRegion.noise||0} / 8`:''}</span></div>
      {primary&&displayRegion?.locked&&warden&&<WardenLock monster={warden} armed={active&&!!self?.weapon} pending={!!pending} onAttack={()=>attackMonster(warden)} onRetreat={()=>setRoutesOpen(true)}/>}
     </div>);
 }
 return <div className={`dd-app minecraft-scene expedition-v23 dimension-${region?.dimension||'overworld'} immersion-${musicScene} ${webSeconds>0?'web-confined':''} ${miningLocked?'mining-active':''}`} data-audio-scene={musicScene} data-fuse-active={fuseActive||undefined}>
  <CaveAtmosphere region={region} sound={sound&&audio.wanted&&!practiceOpen}/>
  <header className="topbar mc-topbar">
   <Link href="/" className="brand" aria-label="深矿小队首页"><MinecraftTexture kind="iron_pickaxe" size={30}/><span>深矿小队</span></Link>
   <button className={`mc-region-button ${routesOpen?'selected':''}`} onClick={()=>setRoutesOpen(x=>!x)} aria-expanded={routesOpen}><MinecraftTexture kind={region?.material||'stone'} asBlock size={25}/><span><b>{region?.name||'矿区连接中'}</b><small>{dimensionName(region?.dimension)} · {`${region?.stratum==='middle'?'中层':region?.stratum==='deep'?'深层':depthName(region?.depth||0,region?.dimension)} · 第 ${(region?.depth||0)+1} 层`}</small></span><Icon name="down" size={14}/></button>
   <div className="mc-treasury"><MinecraftTexture kind="emerald" size={26}/><strong className={pulse?.value<0?'wallet-hurt':''} key={pulse?.id||'wallet'}>{self?money(self.balance):'0.00'}</strong><div className="wallet-deltas" aria-live="polite">{cashPulses.map(e=><span key={e.id} className={e.delta>0?'gain':'loss'}><b>{e.delta>0?'+':''}{money(e.delta)}</b><small>{e.cause||'绿宝石'}</small></span>)}</div></div>
   <div className="mc-countdown" title="本局剩余时间"><MinecraftTexture kind="clock" size={23}/><span>{world.endsAt?clockText(world.endsAt-now):'--:--:--'}</span></div>
   <button className="mc-button settle-button" onClick={()=>self?dispatch({type:'settle'}):setWelcome(true)} disabled={!!pending}>{self&&self.status!=='active'?'查看结算':'结算离场'}</button>
   {state?.camp&&<button className="civilization-entry" onClick={()=>changeTab('camp')}><Sprite item="sapling" size={21}/><span>地表营地</span></button>}
   <nav className="top-actions" aria-label="游戏菜单"><Link className="mc-practice-link" href="/" title="远征首页"><Icon name="pick" size={16}/><span>远征首页</span></Link><MineSoundButton/><button className="icon-button" onClick={()=>setHelp(true)} aria-label="探险手册" title="探险手册"><Icon name="book"/></button><button className="icon-button" onClick={()=>setSettingsOpen(true)} aria-label="矿局与菜单" title="矿局与菜单"><Icon name="settings"/></button></nav>
  </header>
  {routesOpen&&<aside className="mc-route-popover" aria-label="区域路线"><div className="mc-popover-title"><span>区域路线</span><button onClick={()=>setRoutesOpen(false)} aria-label="关闭区域路线"><Icon name="close" size={17}/></button></div><div className="regions-list">{sortedRegions.map((r:Obj)=><button key={r.id} className={`region-entry ${r.id===region?.id?'current':''}`} onClick={()=>{dispatch({type:'travel',regionId:r.id});setRoutesOpen(false);}} disabled={!!pending||r.id===region?.id}><MinecraftTexture kind={r.material||'stone'} asBlock size={30}/><span><b>{r.name}</b><small>{r.stratum==='middle'?'中层':r.stratum==='deep'?'深层':depthName(r.depth,r.dimension)} · {r.gx}, {r.gy}</small></span>{r.locked?<Icon name="lock" size={15}/>:r.id===region?.id?<span className="you-mark">所在</span>:<Icon name="up" size={15}/>}</button>)}</div>{self?.canReturn&&<button className="mc-button full" onClick={()=>dispatch({type:'return'})} disabled={!!pending}>从入口返回主世界</button>}<div className="mc-route-status"><span>已发现 {allRegions.length} 区</span><span>{dimensionName(region?.dimension)}</span></div></aside>}
  <main className={`game-shell mc-stage ${bagOpen?'drawer-is-open':''} ${encounterMonsters.length?'has-encounters':''}`}>
   {world.endGate&&!world.endGate.opened&&(world.netherUnlocked||region?.structure?.id==='stronghold')&&<div className="end-eye-progress" role="status" title={`全队收集 ${world.endGate.eyes||0} / ${world.endGate.required||12}；你贡献 ${self?.eyeContribution||0} 颗。${world.endGate.requiredRegions?`下界矿区勘探 ${world.endGate.surveyedRegions||0} / ${world.endGate.requiredRegions}。`:''}完成后，在要塞门房共同开启末地。`}><MinecraftTexture kind="ender_eye" size={26}/><div><b>末地门 <span>{world.endGate.eyes||0} / 12</span></b><span className="end-eye-sockets">{Array.from({length:12},(_,i)=><i key={i} className={i<(world.endGate.eyes||0)?'filled':''}/>)}</span>{world.endGate.requiredRegions>0&&<small className="end-survey-count">下界勘探 {world.endGate.surveyedRegions||0} / {world.endGate.requiredRegions} 区</small>}</div></div>}
   {state?.frontier&&self&&active&&<div className="frontier-panel"><div><b>{state.frontier.emergency?'应急开路 · 免费':'工程开拓'}</b><p>{state.frontier.reason} {Object.entries(state.frontier.costs||{}).map(([id,n])=>`${label(id)} ×${n}`).join(' · ')}</p></div>{state.frontier.directions.map((d:Obj)=><button key={d.id} disabled={!!pending||webSeconds>0||!d.available||!Object.entries(state.frontier.costs||{}).every(([id,n])=>(inv[id]||0)>=Number(n))} onClick={()=>dispatch({type:'excavate',direction:d.id})}>{d.label}</button>)}</div>}
   {state?.camp&&region?.dimension==='nether'&&active&&<div className="frontier-panel"><div><b>猪布林的黄金交易</b><p>一金锭换下界物资，每四次必得交易末影珍珠。击败烈焰人取得烈焰粉，合成末影之眼。</p></div><button disabled={!!pending||!(inv.gold>0)} onClick={()=>dispatch({type:'barter'})}>交换 · 1 金锭</button><button disabled={!!pending||!(inv.ender_pearl>0&&inv.blaze_powder>0)||world.endGate?.eyes>=12} onClick={()=>dispatch({type:'contribute_eye'})}>珍珠＋烈焰粉 → 末影之眼</button></div>}

   {self&&!state?.camp&&<div className="frontier-panel"><div><b>此房间保留历史远征规则</b><p>V3.0.1 的共享营地与多元贡献在新矿局开放。</p></div><a href="/play?room=v301-public">进入新版公共矿局</a></div>}
   <div className="mc-world-strip"><span className="mc-status-light"><i className={connection==='online'?'online':'offline'}/>{connection==='online'?`${world.playersOnline||0} 人在线`:connection==='connecting'?'正在连接':'连接中断'}</span><button onClick={()=>setSettingsOpen(true)}>{room===DEFAULT_PUBLIC_ROOM?'新版公共矿局':room==='world'?'旧版公共矿局':room}</button><span>{named(region?.biome,biomeNames)}</span>{region?.structure&&<span className="mc-structure-label">{named(region.structure,structureNames)}</span>}<button className="mc-rank-link" onClick={()=>setRankOpen(true)}><Icon name="trophy" size={13}/>排行</button></div>
   {chestLoot&&!miningIntent&&<ChestLoot receipt={{items:chestLoot.items,emeralds:chestLoot.emeralds}} close={closeChest}/>}
  {state?.world&&world.economyVersion!=='2.7.1'&&<div className="legacy-room-notice" role="status"><span>本矿局保留旧版规则</span><Link href={`/play?room=${DEFAULT_PUBLIC_ROOM}`} onClick={event=>{if(pending){event.preventDefault();return;}connectRoom(DEFAULT_PUBLIC_ROOM);}}>前往 V2.7.1 公共矿局<Icon name="arrow" size={13}/></Link></div>}
   {connection==='offline'&&<div className="network-banner" role="alert"><Icon name="warning"/>{error||'矿区暂时失去连接，已暂停操作同步。'}<button onClick={()=>retryRef.current?void send(retryRef.current.action,{room:retryRef.current.room,requestId:retryRef.current.requestId}):void poll(room)}>重试连接</button></div>}
   <div className="game-columns mc-scene-columns">
    <section className="mine-column">
     {world.endUnlocked&&!dragon.defeatedAt&&<div className="dragon-banner"><Icon name="sword" size={20}/><div><strong>末影龙 · {Math.round((dragon.multiplier||.5)*100)}% 阶段</strong><span>{dragon.hp||0} / {dragon.maxHp||0} HP{dragon.rewardPenalty?` · 新收益 −${Math.round(dragon.rewardPenalty*100)}%`:''}</span></div><button onClick={()=>dispatch({type:'dragon'})} disabled={!!pending||region?.dimension!=='end'||!self?.weapon}>{region?.dimension==='end'?'迎战':'前往末地'}</button></div>}
     {dragon.defeatedAt&&<div className="postdragon-banner"><Icon name="trophy" size={18}/><span>末影龙已被击败！固定矿图收尾：{world.postDragonDug||0} / {world.postDragonTarget||0} 格，每镐享固定奖励。</span></div>}
     <WorldViewport region={region} regions={worldRegions} disabled={!!pending||!!self?.settlementPending||webSeconds>0} paused={modalOpen||routesOpen||pending?.type==='mine'||webSeconds>0} miningIntent={miningIntent} discoveryEvents={asArray(state?.regionDiscoveries)} discoveryWorldKey={`${room}:${world.id||''}`} discoveryWorldId={world.id||''} serverNow={now} sound={sound} onActivate={r=>dispatch({type:'travel',regionId:r.id})} renderRegion={renderRegionBoard}/>
     <Hotbar self={self} layout={inventoryLayout} onSelect={chooseSlot} onBag={()=>setBagOpen(x=>!x)} onUse={()=>useInstant(held.item)} disabled={!!pending||!active} bagOpen={bagOpen} mode={mode} webLocked={webSeconds>0} hint="" showHelp={false}/>
     {asArray(region?.portals).length>0&&<section className="portal-panel panel"><div className="section-heading"><span><Icon name="portal" size={16}/>区域传送门</span></div>{asArray(region?.portals).map((p:Obj)=><div className="portal-row" key={p.id}><Icon name="portal" size={26}/><div><b>{p.type==='end'?'末地传送门':'共用下界门'}</b><small>{p.collapsed?'已崩坏，仍可从下界返程':p.type==='end'?(p.active?'永久开放':`末影之眼 ${world.endGate?.eyes||0} / ${world.endGate?.required||12}${world.endGate?.requiredRegions?` · 勘探 ${world.endGate.surveyedRegions||0}/${world.endGate.requiredRegions} 区`:''}`):`${p.width}×${p.height} · ${p.uses||0}/${p.capacity||4} 人已穿越`}</small></div>{!p.collapsed&&(!p.active?<button onClick={()=>dispatch({type:p.type==='end'?'open_end':'ignite',portalId:p.id})} disabled={!!pending||(p.type==='end'?(world.endGate?.eyes||0)<(world.endGate?.required||12)||!endGateSurveyReady:!inv.flint)}>{p.type==='end'?endGateSurveyReady?'嵌入末影之眼':'需要继续勘探':'点燃'}</button>:<button onClick={()=>dispatch({type:'enter',portalId:p.id})} disabled={!!pending||p.alreadyUsed}>{p.alreadyUsed?'已使用':'进入'}</button>)}</div>)}</section>}
     {self?.canReturn&&<button className="return-world" onClick={()=>dispatch({type:'return'})} disabled={!!pending}><Icon name="up" size={18}/>沿入口返回主世界</button>}
     {logsOpen&&<section className="journal panel"><div className="section-heading"><span>矿洞记录</span><button onClick={()=>setLogsOpen(false)}>收起</button></div><div className="journal-entries">{personalEvents.map((n:Obj)=><div key={n.id} className={`journal-row ${n.kind}`}><span>仅你</span><span>{n.text}</span></div>)}{[...logs].reverse().slice(0,8).map((entry:Obj,i:number)=><div className={`journal-row ${entry.kind||''}`} key={entry.id||i}><time>{entry.at?new Date(entry.at).toLocaleTimeString('zh-CN',{hour:'2-digit',minute:'2-digit',hour12:false}):'—'}</time><span>{entry.text}</span></div>)}</div></section>}
    </section>
    {bagOpen&&<aside className={`inventory-column mc-inventory-drawer ${tab==='camp'?'is-civilization':''}`} aria-label="物资与工作台"><div className="mc-drawer-heading"><span><Sprite item="chest" size={23}/>物资与工作台</span><button onClick={()=>setBagOpen(false)} aria-label="收起背包"><Icon name="close" size={19}/></button></div>
     <section className="panel inventory-panel"><div className="inventory-header"><div className="miner-ident"><span className="miner-icon"><Sprite item="miner" size={28}/></span><span><b>{self?.name||'等待出发的矿工'}</b><small>{self?(active?'探险进行中':'本次探险已结算'):'加入矿局，打开背包与工作台'}</small></span></div><span className="level-badge">{self?.levelUnlocked?`LV.${self.level||0}`:'新矿工'}</span></div>
      <div className="inventory-tabs" role="tablist" aria-label="物资与交易">{[['bag','bag','背包'],...(state?.camp?[['camp','grid','营地']]:[]),['craft','craft','合成'],['armor','shield','防具'],...(hasRecycling?[['recycle','refresh','回收']]:[]),['trade','trade','交易'],...(cartId?[['cart','grid','货箱']]:[])].map(([id,icon,title])=><button key={id} role="tab" aria-selected={tab===id} onClick={()=>changeTab(id)} className={tab===id?'active':''}><Icon name={icon} size={16}/>{title}</button>)}</div>
      <div className="inventory-body" role="tabpanel">
       {tab==='bag'&&<><Backpack self={self||{}} layout={inventoryLayout} onHold={holdItem} onUse={useInstant} webLocked={webSeconds>0} disabled={!!pending||!active}/>
        {hasRecycling&&<button className="recycling-entry" onClick={()=>changeTab('recycle')}><Sprite item="stone" size={27}/><span><b>普通方块可以补充镐子</b><small>{recyclableCount>0?`背包内有 ${recyclableCount} 块可回收物资`:'查看已有补给券与当地的镐子'}</small></span><Icon name="arrow" size={17}/></button>}
        {self?.mapTarget&&<div className="private-note"><Icon name="map" size={18}/><div><b>藏宝图已标记 · 仅你可见</b><p>目标区域 {self.mapTarget.regionId}，方块 {self.mapTarget.x+1}, {self.mapTarget.y+1}。被别人抢先挖开则失效。</p></div></div>}
       </>}
       {tab==='cart'&&(selectedCart?<CartPanel cart={selectedCart} inventory={inv} onAction={dispatch} onClose={()=>setTab('bag')} disabled={!!pending||!active}/>:<div className="empty-state"><Sprite item="minecart" size={38}/><p>没有打开的矿车货箱。</p><button onClick={()=>setTab('bag')}>回到背包</button></div>)}
       {tab==='craft'&&<><div className="section-heading compact"><span>工作台</span><span className="small-tag">随探索解锁</span></div><div className="recipe-progress-summary"><span>已学会 {progression?.unlockedRecipeCount??recipes.length} 项配方</span>{progression?.lockedRecipeCount>0&&<span><Icon name="lock" size={13}/>{progression.lockedRecipeCount} 项待发现</span>}</div><BatchCrafting recipes={recipes} inventory={self?.craftingInventory||inv} balance={self?.balance||0} disabled={!!pending||!active} onCraft={(item,quantity)=>dispatch({type:'craft',item,quantity})}/></>}
       {tab==='camp'&&state?.camp&&<CivilizationPanel camp={state.camp} self={self} now={now} disabled={!!pending||!active||webSeconds>0} dimension={region?.dimension} onAction={dispatch} onTravel={()=>dispatch(region?.dimension==='overworld'?{type:'travel',regionId:state.camp.regionId}:{type:'return'})}/>}
       {tab==='armor'&&<ArmorPanel pieces={asArray(self?.armor)} inventory={inv} disabled={!!pending||!active} act={dispatch}/>}
       {tab==='recycle'&&<RecyclingSupply recycling={recycling} preferredTier={region?.dimension==='overworld'?(region?.stratum||'shallow'):region?.dimension} disabled={!!pending||!active} onAction={dispatch} onNavigate={changeTab}/>}
       {tab==='trade'&&<><div className="market-subtabs"><button className={marketTab==='supplies'?'active':''} onClick={()=>setMarketTab('supplies')}>矿工补给</button><button className={marketTab==='players'?'active':''} onClick={()=>setMarketTab('players')}>玩家交易 <b>{market.length}</b></button></div>
        {marketTab==='supplies'?<><p className="section-intro">系统按最高限价出售，可在玩家交易中比较价格。</p><div className="shop-list">{catalog.filter((item:Obj)=>item.system).map((item:Obj)=><div className="shop-card" key={item.id}><div className="shop-row"><Sprite item={item.id} size={28}/><div><b>{item.name||label(item.id)}</b><small>{item.description||'矿洞补给'}</small></div><strong><Sprite item="emerald" size={12}/>{money(item.price)}</strong></div><div className="shop-actions"><label>数量 <input aria-label={`${item.name||label(item.id)}购买数量`} type="number" min="1" max="50" value={shopQty[item.id]||1} onChange={e=>setShopQty({...shopQty,[item.id]:Math.max(1,Math.min(50,Number(e.target.value)||1))})}/></label><button onClick={()=>dispatch({type:'buy',item:item.id,quantity:shopQty[item.id]||1})} disabled={!!pending}>购买 · {money((item.price||0)*(shopQty[item.id]||1))}</button></div></div>)}</div></>:<><div className="market-filters">
          <label>物品<input value={marketFilter} onChange={event=>setMarketFilter(event.target.value)} placeholder="按名称筛选"/></label>
          <label>最高单价<input type="number" min="0" step="0.01" value={marketMax} onChange={event=>setMarketMax(event.target.value)} /></label>
          <label>排序<select value={marketSort} onChange={event=>setMarketSort(event.target.value)}><option value="price">单价从低到高</option><option value="high">单价从高到低</option><option value="new">最新上架</option><option value="old">最早上架</option></select></label>
         </div><div className="listings">{filteredMarket.length?filteredMarket.map(listing=><div className="listing" key={listing.id}><Sprite item={listing.item} size={25}/><div><b>{label(listing.item)} <span>×{listing.quantity}</span></b><small>单价 {money(listing.price)} · 共 {money(listing.total)} 绿宝石</small></div><button onClick={()=>dispatch({type:'purchase',listingId:listing.id})} disabled={!!pending}>购买</button></div>):<p className="section-intro">没有符合条件的玩家挂单。</p>}</div>
         {ownListings.length>0&&<details className="own-listings"><summary>我的挂单 · {ownListings.length}</summary>{ownListings.map(listing=><div className="listing" key={listing.id}><div><b>{label(listing.item)} ×{listing.quantity}</b><small>单价 {money(listing.price)}</small></div><button disabled={!!pending} onClick={()=>dispatch({type:'cancel',listingId:listing.id})}>撤下</button></div>)}</details>}<form className="listing-form" onSubmit={e=>{e.preventDefault();dispatch({type:'list',item:listItem,quantity:listQty,price:Math.round(Number(listPrice)*100)});}}><h3>上架我的物资</h3><label>选择物品<select value={listItem} onChange={e=>{setListItem(e.target.value);const c=catalog.find(x=>x.id===e.target.value);if(c)setListPrice(money(c.minPrice||c.price));}}>{listingOptions.map(([key,count])=><option key={key} value={key}>{label(key)} · 持有 {String(count)}</option>)}{!listingOptions.length&&<option value="stick">木棍</option>}</select></label><div className="form-two-columns"><label>数量<input type="number" min="1" max={Math.min(100,listingInventory[listItem]||1)} value={listQty} onChange={e=>setListQty(Math.max(1,Math.min(100,Number(e.target.value)||1)))}/></label><label>单价 / 绿宝石<input type="number" min="0.01" step="0.01" value={listPrice} onChange={e=>{priceInitialized.current=true;setListPrice(e.target.value);}}/></label></div><p>每件限价 {money(currentCatalog?.minPrice)}—{money(currentCatalog?.maxPrice)}；本单总价 {money(Math.round(Number(listPrice)*100)*listQty)}。</p><button className="primary full" type="submit" disabled={!!pending||!self}><Icon name="trade" size={16}/>确认上架</button></form></>}
       </>}
       {tab==='magic'&&(hasNether||hasEnd)&&<>
        {hasEnd&&<><div className="section-heading compact"><span>附魔台</span><span className="small-tag">末地探索者</span></div><p className="section-intro">消耗青金石与绿宝石购买附魔书。镐子附魔应用于当前装备。</p><p className={`enchant-location ${canEnchant?'available':'locked'}`}><MinecraftTexture kind="enchanting_table" size={24}/>{canEnchant?(self?.enchantLocation||'公共附魔台已连接'):'前往要塞图书馆或末地公共附魔台'}</p><div className="recipe-list">{enchants.map((item:Obj)=><div className="enchant-card" key={item.id}><div><Icon name="spark" size={18}/><b>{item.name}</b>{self?.enchants?.[item.id]&&<span className="small-tag">已获得</span>}</div><p>{item.description}</p><div className="enchant-footer"><span>{costsText(item.costs)}{item.price?` · ${money(item.price)} 绿宝石`:''}</span><button onClick={()=>dispatch({type:'enchant',key:item.id,toolId:selectedTool?.id})} disabled={!!pending||!active||!canEnchant}>购买</button></div></div>)}</div></>}
        {hasNether&&<><div className="section-heading compact weapons-heading"><span>武器兑换</span><span className="subtle">下界探索者</span></div>{weapons.map((item:Obj)=><div className="enchant-card" key={item.id}><div><Icon name="sword" size={18}/><b>{item.name}</b></div><p>{item.description}</p><div className="enchant-footer"><span>{costsText(item.costs)}{item.price?` · ${money(item.price)} 绿宝石`:''}</span><button onClick={()=>dispatch({type:'weapon',key:item.id})} disabled={!!pending||!active}>兑换</button></div></div>)}</>}
       </>}
      </div>
      {(hasNether||hasEnd)&&<button className={`enchant-tab ${tab==='magic'?'selected':''}`} onClick={()=>setTab(tab==='magic'?'bag':'magic')}><Icon name={hasEnd?'spark':'sword'} size={17}/><span>{hasEnd?'附魔与武器':'武器兑换'}</span><span className="small-tag">已解锁</span></button>}
     </section>
    </aside>}
   </div>
   <PickupFeed entries={pickups.entries}/>
   <div className="mc-scene-controls"><button onClick={()=>setLogsOpen(x=>!x)}><Icon name="book" size={14}/>记录</button><button onClick={()=>setAchievementsOpen(true)}><Icon name="trophy" size={14}/>成就</button><button onClick={()=>void openHistory()}>结算档案</button><a href="/downloads/deep-delvers-source.zip" download>源码</a></div>
   <button className={`mc-drawer-toggle ${bagOpen?'is-open':''}`} onClick={()=>setBagOpen(x=>!x)} aria-expanded={bagOpen}><MinecraftTexture kind="chest" size={29}/><span>{bagOpen?'收起物资':'背包 / 合成 / 交易'}</span><kbd>E</kbd></button>
  </main>
  <EncounterCorners sound={sound} monsters={encounterMonsters} armed={active&&!!self?.weapon} pending={pending?.type==='attack'?pending.monsterId:pending?.type==='dragon'?'dragon':null} onAttack={attackMonster} onRetreat={()=>setRoutesOpen(true)}/>
  <div className="fuse-event-lanes">{(['left','right'] as const).map((side,index)=><div className={`fuse-event-lane fuse-lane-${side}`} key={side}>{explosionEvents.filter(e=>e.type==='creeper').filter((_,i)=>i%2===index).map((event:Obj)=><CreeperFuse key={event.id} id={event.id} kind={event.type} startedAt={event.startedAt} explodeAt={event.explodeAt} outcome={event.status} resolvedAt={event.resolvedAt} now={Date.now()+serverOffset} side={side} armed={!!self?.weapon} disabled={!!pending||!active} hp={event.hp} maxHp={event.maxHp} targetsSelf={event.targetsSelf} lossSelf={event.lossSelf} sound={sound} onFuseEnd={()=>void poll(room)} onAttack={()=>{if(active&&self?.weapon)void send({type:'attack',targetId:event.id});}}/>)}</div>)}</div>
  {self?.settlementPending&&<div className="settlement-pending" role="status"><Icon name="clock" size={17}/><span>引信清算中 · {self.settlementPending.reason}。{Math.max(0,Math.ceil((self.settlementPending.readyAt-now)/1000))}s</span></div>}
  <div className="public-announcements" aria-live="polite">{announcements.slice(-1).map(a=><div key={a.id}><MinecraftTexture kind="pearl" size={18}/><span>{a.text}</span></div>)}</div>
  <div className="toast-stack personal-notices" aria-live="polite">{toasts.map(t=><div className={`toast ${t.kind}`} key={t.id}><Icon name={t.kind==='error'?'warning':t.kind==='success'?'check':t.kind==='mine'?'pick':'info'} size={18}/><span>{t.text}</span><button onClick={()=>setToasts(old=>old.filter(x=>x.id!==t.id))} aria-label="关闭提示"><Icon name="close" size={14}/></button></div>)}</div>
  {world.previousRound&&!self&&<div className="round-notice"><Icon name="flag" size={17}/><span>新局已开启，上一局已自动结算。</span><button onClick={()=>void openHistory()}>查看档案</button></div>}
  {welcome&&!self&&<Modal title="进入共享矿洞" onClose={()=>setWelcome(false)} className="welcome-modal"><div className="welcome-mining-tools"><MinecraftTexture kind="stone" asBlock size={54}/><MinecraftTexture kind="wood_pickaxe" size={62}/><MinecraftTexture kind="torch" size={45}/></div><h2>进入共享矿洞</h2><button className="mc-button full welcome-practice" onClick={()=>{setWelcome(false);setPracticeOpen(true);}}><MinecraftTexture kind="iron_pickaxe" size={23}/>v{APP_VERSION} 操作练习</button><form onSubmit={e=>{e.preventDefault();const target=safeRoom(roomInput);if(!validRoom(target)){addToast('房间代码为 3—24 位英文、数字或短横线。','error');return;}void send({type:'join',name:name.trim()},{room:target});}}><label>矿工昵称<input autoFocus placeholder="2—16 个字符" minLength={2} maxLength={16} required value={name} onChange={e=>setName(e.target.value)} autoComplete="nickname"/></label><label>矿局代码<span className="label-hint">与朋友输入相同代码即可同场</span><input value={roomInput} onChange={e=>setRoomInput(safeRoom(e.target.value))} minLength={3} maxLength={24} required pattern={ROOM_CODE_PATTERN}/></label>{error&&<p className="form-error">{error}</p>}<button className="primary full start-button" disabled={!!pending||connection==='connecting'} type="submit"><Icon name="pick" size={20}/>{pending?'正在进入矿洞…':'准备好了，开始下矿'}</button></form><button className="welcome-spectate" onClick={()=>setWelcome(false)}>先看看这座矿洞</button></Modal>}
  {historyOpen&&<HistoryModal rounds={historyRounds} world={world} self={self} room={room} loading={historyLoading} onRetry={()=>void openHistory()} onClose={()=>setHistoryOpen(false)}/>}
  {help&&<Rulebook state={state} onClose={()=>setHelp(false)} onPractice={()=>{setHelp(false);setPracticeOpen(true);}}/>}
  {practiceOpen&&<PracticeMine onClose={()=>setPracticeOpen(false)}/>}
  {confirm&&active&&<Modal title={confirm.title} onClose={()=>setConfirm(null)} className={`confirm-modal ${confirm.cancel?'risk-modal':''}`}><div className={`modal-symbol ${confirm.danger?'danger':''}`}><Icon name={confirm.danger?'warning':confirm.action.type==='portal'?'portal':confirm.action.type==='settle'?'gem':'compass'} size={30}/></div><h2>{confirm.title}</h2><p>{confirm.body}</p><div className="modal-actions"><button className="secondary" data-modal-initial-focus onClick={()=>setConfirm(null)}>{confirm.cancel||'再想一下'}</button><button className={confirm.danger?'danger-button':'primary'} onClick={()=>{const action=confirm.action;setConfirm(null);void send(action);}}>{confirm.button||'确认'}</button></div></Modal>}
  {achievementsOpen&&<Modal title="矿洞成就" onClose={()=>setAchievementsOpen(false)} className="achievements-modal"><span className="eyebrow">FIRST FOOTPRINTS</span><h2>把名字留在矿洞里。</h2><p>本局首个达成者，获得额外的绿宝石奖励。</p><div className="achievements-grid">{personalAchievements.length?personalAchievements.map((a:Obj,i:number)=><div className={`achievement-card ${a.awarded?'claimed':''}`} key={a.id||i}><Icon name={a.id?.includes('dragon')?'sword':a.id?.includes('level')?'spark':a.id?.includes('deep')?'pick':'trophy'} size={28}/><h3>{a.name||a.title}</h3><p>{a.description}</p><strong><Sprite item="emerald" size={15}/>{money(a.reward||a.amount)}</strong><small>{a.awarded?.playerName||'等待第一位探索者'}</small></div>):<div className="empty-state"><Icon name="trophy" size={32}/><p>连接矿局后显示成就。</p></div>}</div></Modal>}
  {rankOpen&&<Modal title="本局排行榜" onClose={()=>setRankOpen(false)} className="ranking-modal"><span className="eyebrow">THE EMERALD LEDGER</span><h2>每一颗绿宝石，都算数。</h2><p>{leaders.length} 位矿工参与 · {world.playersOnline||0} 人在线</p><button className="text-button history-open" onClick={()=>{setRankOpen(false);void openHistory();}}><Icon name="book" size={16}/>查看结算档案</button><div className="full-rankings"><div className="full-rank-head"><span>排名 / 矿工</span><span>等级</span><span>状态</span><span>绿宝石</span></div>{leaders.map((p:Obj,i:number)=><div className={`full-rank-row ${p.id===self?.id?'is-you':''}`} key={p.id}><span><b>{String(i+1).padStart(2,'0')}</b>{p.name}{p.id===self?.id&&<i>你</i>}</span><span>LV.{p.level||0}</span><span>{p.status==='active'?'探险中':'已结算'}</span><strong>{money(p.balance)}</strong></div>)}</div></Modal>}
  {settingsOpen&&<Modal title="矿局与设置" onClose={()=>setSettingsOpen(false)} className="settings-modal"><span className="eyebrow">EXPEDITION SETTINGS</span><h2>矿局与设置</h2><div className="settings-row"><span>应用版本</span><Link href="/versions" onClick={()=>setSettingsOpen(false)}>v{APP_VERSION} · {RELEASE_NAME}</Link></div><div className="settings-row"><span>当前房间</span><b>{room}</b></div><div className="settings-row"><span>本局编号</span><small>{world.id||'连接中'}</small></div><div className="settings-row"><span>沉浸声音</span><button className="secondary" onClick={toggleSound}>{sound?'已开启':'已关闭'}</button></div><div className="sound-mixer" aria-label="音量设置">{([['master','总音量'],['music','音乐'],['ambient','环境声'],['effects','动作音效']] as const).map(([key,title])=><label key={key}><span>{title}</span><input type="range" min="0" max="100" value={Math.round(soundVolumes[key]*100)} onChange={e=>audio.setVolume(key,Number(e.target.value)/100)} aria-label={title}/><output>{Math.round(soundVolumes[key]*100)}%</output></label>)}</div><p className="section-intro">新版公共矿局代码为 {DEFAULT_PUBLIC_ROOM}。朋友使用同一房间代码即可一起探索。切换房间不会提前结算原房间中的角色，原房间的倒计时仍会继续。</p><form onSubmit={e=>{e.preventDefault();const r=safeRoom(roomInput);if(r.length<3)return;connectRoom(r);}}><label>前往其他矿局<input value={roomInput} onChange={e=>setRoomInput(safeRoom(e.target.value))} minLength={3} maxLength={24} pattern={ROOM_CODE_PATTERN} required/></label><button className="primary full" type="submit">连接此矿局</button></form><button className="text-button full history-open" onClick={()=>{setSettingsOpen(false);void openHistory();}}><Icon name="book" size={17}/>本矿局结算档案</button><a className="download-card" href="/downloads/deep-delvers-source.zip" download><span><b>下载完整源代码</b><small>前端 · 服务端 · 规则 · 自动测试</small></span></a></Modal>}
  {resultOpen&&!miningIntent&&<Modal title="探险结算" onClose={()=>setResultOpen(false)} className="result-modal"><div className="result-crest"><Sprite item="emerald" size={48}/></div><span className="eyebrow">YOUR EXPEDITION, REMEMBERED</span><h2>这一趟，值得。</h2><p>{settlement?.reason||self?.settlementReason||world.endReason||'你的探险已结算。收益已记录，本局物资清空。'}</p><div className="settlement-amount"><span>绿宝石结算</span><strong>{money(settlement?.amount??settlement?.balance??self?.settledBalance??self?.balance)}</strong></div><div className="settlement-reward"><span>{settlementMode(settlement,world)==='fixed_1_to_1'?'钻石奖励 · V2.7.1':'奖励值 · 历史规则'}</span><strong>{settlementRewardText(settlement,world)}</strong><small>{settlement?.monthlyPassEligible?'已达到 200 的兑换门槛；实际兑换服务尚未接入。':settlementMode(settlement,world)==='fixed_1_to_1'?'有效开采至少 10 格；本局结束后按绿宝石 1:1 核定钻石奖励，200 钻石达到兑换门槛。':'此局沿用创建时的历史结算规则，奖励值在全局结束后统一核定。'}</small></div><div className="settlement-stats"><div><b>{self?.mined||settlement?.mined||0}</b><span>开采方块</span></div><div><b>{settlement?.level??self?.level??0}</b><span>矿工等级</span></div></div><p className="section-intro">奖励记入结算档案。本局工具与背包归零；等待新局，或去另一座矿区重新启程。</p><button className="primary full" onClick={()=>{setResultOpen(false);setSettingsOpen(true);}}>选择新的矿局</button><button className="text-button full" onClick={()=>{setResultOpen(false);void openHistory();}}>查看结算档案</button></Modal>}
 </div>;
}
