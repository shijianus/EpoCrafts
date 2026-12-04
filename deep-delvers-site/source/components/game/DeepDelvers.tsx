'use client';
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { Icon, Sprite, label } from './Icons';
import { Modal, Rulebook, HistoryModal } from './Overlays';
import {MinecraftTexture,MinecraftEntity} from './MinecraftVisuals';
import {playMinecraftSound,unlockMinecraftAudio,stopMinecraftSounds,startMinecraftAmbience,setMinecraftVolumes,type MinecraftSound} from './MinecraftAudio';
import EncounterCorners from './EncounterCorners';
import {PracticeMine} from './PracticeMine';
import {MiningTileVisual,isClaimedItem} from './MiningTileVisual';
import {CreeperFuse} from './CreeperFuse';
import {WardenLock} from './WardenLock';
import {BatchCrafting} from './BatchCrafting';
import {WorldViewport} from './WorldViewport';
import {SceneFloor,sceneDescription,MinecartLayer} from './StructureScene';
import {BiomeAtmosphere} from './BiomeAtmosphere';
import {HotbarSlots,InventoryGrid,CartCargoPanel,INITIAL_HOTBAR,itemCount,itemTitle,itemHint} from './Inventory';
import {CARGO_ITEMS} from '../../game/items.mjs';
import '../../app/expedition.css';
import '../../app/inventory.css';

type Obj = Record<string, any>;
const money = (value: any) => (Number(value || 0) / 100).toFixed(2);
const asArray = (value: any): any[] => Array.isArray(value) ? value : value && typeof value === 'object' ? Object.values(value) : [];
const dimensionName = (key: string) => ({overworld:'主世界',nether:'下界',end:'末地'}[key] || '主世界');
const depthName = (depth:number,dimension?:string) => dimension==='nether'?'下界层':dimension==='end'?'末地层':depth >= 2?'深层':depth===1?'中层':'浅层';
const biomeNames:Record<string,string>={plains:'旧日矿野',surface:'地表矿区',lush:'繁茂洞穴',lush_caves:'繁茂洞穴',dripstone:'溶洞',dripstone_caves:'溶洞',deep_dark:'深暗之域',wastes:'下界荒地',nether_wastes:'下界荒地',crimson_forest:'绯红森林',warped_forest:'诡异森林',soul_sand_valley:'灵魂沙峡谷',basalt_deltas:'玄武岩三角洲',end:'末地荒原'};
const structureNames:Record<string,string>={ancient_city:'远古城市',trial_chamber:'试炼密室',trial_chambers:'试炼密室',mineshaft:'废弃矿井',stronghold:'要塞',amethyst_geode:'紫水晶晶洞',dungeon:'地牢',trail_ruins:'古迹废墟'};
function named(value:any,names:Record<string,string>){return typeof value==='object'?(value?.name||''):names[value]||value||'';}
function clockText(ms:number){const s=Math.max(0,Math.floor(ms/1000));return [Math.floor(s/3600),Math.floor(s%3600/60),s%60].map(v=>String(v).padStart(2,'0')).join(':');}
function safeRoom(value:string){return value.toLowerCase().replace(/[^a-z0-9-]/g,'').slice(0,24);}
function costsText(costs:Obj={}){return Object.entries(costs).map(([key,qty])=>`${label(key)} ×${qty}`).join(' · ');}
function costsEnough(costs:Obj,inv:Obj,balance:number){return Object.entries(costs||{}).every(([key,value])=>(key==='emerald'?balance:(inv[key]||0))>=Number(value));}
function actionName(a:Obj){return ({mine:'挖掘',torch:'放置火把',scope:'侦察',trap:'部署陷阱',bucket:'使用铁桶',map:'使用藏宝图',craft:'合成',buy:'购买',list:'上架',purchase:'交易',travel:'移动',portal:'搭建传送门',ignite:'点燃传送门',enter:'进入传送门',return:'返回',enchant:'附魔',weapon:'兑换武器',attack:'攻击',dragon:'挑战末影龙',settle:'结算',shield:'装备盾牌',equip:'装备',cancel:'撤下商品',join:'加入矿局',harvest:'收获晶簇',open_end:'开启末地门',configure_hotbar:'配置快捷栏',configure_inventory:'整理背包',use_item:'使用物品',load_cart:'装载矿车',unload_cart:'卸下货物',move_cart:'移动矿车'} as Obj)[a.type]||'操作';}
function privateResult(result:Obj|string){if(!result)return '已开采';if(typeof result==='string')return label(result);return ['iron','copper','gold','redstone'].includes(result?.kind)?label(result.kind):result?.name||label(result?.kind);}
function progress(value:number,total:number){return Math.min(100,Math.max(0,100*(value||0)/Math.max(1,total||1)));}

export default function DeepDelvers(){
 const [toolHover,setToolHover]=useState<string|null>(null);
 const [soundVolumes,setSoundVolumes]=useState({master:.85,ambient:.55,effects:1}),[audioLoaded,setAudioLoaded]=useState(false);
 const legacyHotbarAttempt=useRef('');
 const [miningIntent,setMiningIntent]=useState<{regionId:string,x:number,y:number,at:number}|null>(null);
 const [bagOpen,setBagOpen]=useState(false),[routesOpen,setRoutesOpen]=useState(false),[logsOpen,setLogsOpen]=useState(false),[practiceOpen,setPracticeOpen]=useState(false);
 const [state,setState]=useState<Obj|null>(null),[room,setRoom]=useState('world'),[roomInput,setRoomInput]=useState('world'),[name,setName]=useState('');
 const [historyOpen,setHistoryOpen]=useState(false),[historyRounds,setHistoryRounds]=useState<Obj[]>([]),[historyLoading,setHistoryLoading]=useState(false);
 const [welcome,setWelcome]=useState(true),[help,setHelp]=useState(false),[achievementsOpen,setAchievementsOpen]=useState(false),[rankOpen,setRankOpen]=useState(false),[settingsOpen,setSettingsOpen]=useState(false);
 const [tab,setTab]=useState('bag'),[marketTab,setMarketTab]=useState('supplies');
 const [activeSlot,setActiveSlot]=useState(0),[looseHand,setLooseHand]=useState<string|null>(null),[showHandHelp,setShowHandHelp]=useState(false),[selectedCartId,setSelectedCartId]=useState<string|null>(null);
 const [hover,setHover]=useState<Obj|null>(null),[selected,setSelected]=useState<Obj|null>(null);
 const [pending,setPending]=useState<Obj|null>(null),[connection,setConnection]=useState('connecting'),[error,setError]=useState(''),[clock,setClock]=useState(Date.now()),[serverOffset,setServerOffset]=useState(0);
 const [cashPulses,setCashPulses]=useState<Obj[]>([]),[announcements,setAnnouncements]=useState<Obj[]>([]);
 const [sound,setSound]=useState(false),[confirm,setConfirm]=useState<Obj|null>(null),[toasts,setToasts]=useState<Obj[]>([]),[pulse,setPulse]=useState<Obj|null>(null),[resultOpen,setResultOpen]=useState(false);
 const [listItem,setListItem]=useState('stick'),[listQty,setListQty]=useState(1),[listPrice,setListPrice]=useState(''),[shopQty,setShopQty]=useState<Record<string,number>>({});
 const priceInitialized=useRef(false);
 const stateRef=useRef<Obj|null>(null),busyRef=useRef(false),lastVersion=useRef(-1),lastRoom=useRef('world'),lastWorld=useRef(''),lastStatus=useRef(''),retryRef=useRef<Obj|null>(null),mounted=useRef(false),mineCursor=useRef<HTMLDivElement|null>(null);
 const self=state?.self, world=state?.world||{}, region=state?.region, inv:Obj=self?.inventory||{};
 const tiles=asArray(region?.tiles),tools=asArray(self?.tools),recipes=asArray(state?.recipes),catalog=asArray(state?.catalog),enchants=asArray(state?.enchantments),weapons=asArray(state?.weapons),market=asArray(state?.market),allRegions=asArray(state?.regions),logs=asArray(state?.logs),leaders=asArray(state?.leaderboard);
 const active=!!self&&self.status==='active'&&world.status!=='ended'&&!self.settlementPending;
 const explosionEvents=asArray(state?.events||region?.explosions),neighbors=region?.neighbors||{};
 const worldRegions=asArray(state?.worldRegions).length?asArray(state?.worldRegions):region?[region]:[];
 const modalOpen=welcome||help||practiceOpen||!!confirm||historyOpen||achievementsOpen||rankOpen||settingsOpen||resultOpen;
 const hotbar:(string|null)[]=Array.isArray(self?.hotbar)&&self.hotbar.length===9?self.hotbar:[...INITIAL_HOTBAR];
 const heldItem=activeSlot>=0?hotbar[activeSlot]:looseHand;
 const mode=heldItem?.endsWith('_pickaxe')?'mine':heldItem||'hand';
 const selectedTool=tools.find(t=>t.type===heldItem&&t.id===self?.equippedToolId)||tools.find(t=>t.type===heldItem)||tools.find(t=>t.id===self?.equippedToolId)||tools[0];
 const carts=asArray(region?.carts),selectedCart=carts.find(c=>c.id===selectedCartId);
 const heldTitle=itemTitle(self,heldItem);
 const audibleWater=tiles.some(t=>t.fluid==='water'||t.revealed?.kind==='water'),audibleLava=tiles.some(t=>!!t.lava||t.revealed?.kind==='lava');
 const now=clock+serverOffset;
 const webSeconds=Math.max(0,Math.ceil(((self?.webUntil||0)-now)/1000));
 const hasNether=!!(self?.weaponUnlocked??self?.netherUnlocked),hasEnd=!!(self?.enchantUnlocked??self?.endUnlocked);
 const canEnchant=hasEnd&&!!self?.canEnchant;
 const addToast=useCallback((text:string,kind='info')=>{setToasts(t=>[...t.slice(-3),{id:crypto.randomUUID(),text,kind,expires:Date.now()+6000}]);},[]);
 function playSound(kind:MinecraftSound='mine'){if(sound)playMinecraftSound(kind,{material:region?.material});}
 const apply=useCallback((data:Obj,whichRoom:string)=>{
  if(whichRoom!==lastRoom.current||!data.state)return;
  if(stateRef.current?._room===whichRoom&&stateRef.current?.world?.startedAt>data.state.world?.startedAt)return;
  data.state._room=whichRoom;
  const wId=data.state.world?.id||'';
  if(lastWorld.current!==wId){lastWorld.current=wId;lastVersion.current=-1;}
  if(typeof data.version==='number'&&data.version<lastVersion.current)return;
  if(typeof data.version==='number')lastVersion.current=data.version;
  const prior=stateRef.current;stateRef.current=data.state;setState(data.state);setConnection('online');
  if(data.state.self&&(!prior?.self||prior.self.id!==data.state.self.id||prior.world?.id!==wId)){const player=data.state.self,slots=player.hotbar||INITIAL_HOTBAR,first=slots[0];if(first?.endsWith('_pickaxe')&&!player.tools?.some((t:Obj)=>t.type===first)){const carried=player.tools?.find((t:Obj)=>t.id===player.equippedToolId&&t.usable)||player.tools?.find((t:Obj)=>t.usable)||player.tools?.[0];if(carried){const index=slots.indexOf(carried.type);setActiveSlot(index);setLooseHand(index<0?carried.type:null);}}}
  const sn=data.serverNow||data.state.world?.now;if(sn)setServerOffset(sn-Date.now());
  if(prior?.self&&!data.state.self){setWelcome(true);setResultOpen(false);setActiveSlot(0);setLooseHand(null);const settled=data.state.world.previousRound?.settlements?.find((r:Obj)=>r.playerId===prior.self.id);setToasts(t=>[...t.slice(-2),{id:crypto.randomUUID(),text:`上一局已强制结算${settled?` ${money(settled.amount)} 绿宝石`:''}，记录保存在结算档案。新局已开启，请重新加入。`,kind:'success',expires:Date.now()+15000}]);}
  const status=data.state.self?.status;
  if(status&&status!=='active'&&lastStatus.current!==status)setResultOpen(true);
  lastStatus.current=status||'';
  if(prior?.self&&data.state.self&&prior.world?.id===data.state.world?.id){
   const known=new Set(asArray(prior.self.balanceEvents).map(e=>e.id)),changes=asArray(data.state.self.balanceEvents).filter(e=>!known.has(e.id));
   const delta=data.state.self.balance-prior.self.balance;
   if(changes.length)setCashPulses(p=>[...p,...changes.map(e=>({...e,expires:Date.now()+4200}))].slice(-4));
   else if(delta)setCashPulses(p=>[...p,{id:crypto.randomUUID(),delta,cause:'绿宝石',expires:Date.now()+4200}].slice(-4));
   if(delta)setPulse({value:delta,id:Date.now()});
   const noticeIds=new Set(asArray(prior.self.notices).map(n=>n.id));const fresh=asArray(data.state.self.notices).filter(n=>!noticeIds.has(n.id)&&['safe','loot','warning'].includes(n.kind)&&!String(n.text).match(/绿宝石|结算|升级|已提交|首次击杀/));if(fresh.length)setToasts(t=>[...t.slice(-1),...fresh.slice(-2).map(n=>({...n,text:n.text,kind:'info',expires:Date.now()+4500}))]);
  }
  if(prior&&prior.world?.id===data.state.world?.id){
   const known=new Set(asArray(prior.regions).map(r=>r.id)),discovered=asArray(data.state.regions).filter(r=>!known.has(r.id));
   if(discovered.length){const next=discovered[discovered.length-1];setAnnouncements(a=>[...a.slice(-1),{id:crypto.randomUUID(),text:`矿脉延伸 · ${next.name}`,expires:Date.now()+7000}]);}
   const seen=new Set(asArray(prior.logs).map(e=>e.id));
   const publicEvent=asArray(data.state.logs).filter(e=>!seen.has(e.id)&&(['achievement','dragon','portal','world','round','end','settlement'].includes(e.kind)||e.kind==='explore'&&!String(e.text).includes('发现了浅层')&&!String(e.text).includes('发现了中层')&&!String(e.text).includes('发现了深层'))).slice(-1)[0];
   if(publicEvent)setAnnouncements(a=>[...a.slice(-1),{...publicEvent,text:String(publicEvent.text||'').replace(/[+＋−-]?\d+\.\d{2}\s*(?:绿宝石)?/g,''),expires:Date.now()+7000}]);
  }
 },[]);
 const poll=useCallback(async(whichRoom:string)=>{
  if(busyRef.current)return;
  try{const response=await fetch(`/api/game?room=${encodeURIComponent(whichRoom)}`,{cache:'no-store'});const data=await response.json() as Obj;if(!response.ok||!data.ok)throw new Error(data.error||'连接矿区失败');apply(data,whichRoom);setError('');}catch(e:any){if(whichRoom===lastRoom.current){setConnection('offline');setError(e?.message||'网络连接中断，请重试。');}}
 },[apply]);
 useEffect(()=>{mounted.current=true;try{const q=new URLSearchParams(window.location.search).get('room');const saved=safeRoom(q||localStorage.getItem('dd-room')||'world');const valid=saved.length>=3?saved:'world';lastRoom.current=valid;setRoom(valid);setRoomInput(valid);setName(localStorage.getItem('dd-name')||'');setSound(localStorage.getItem('dd-sound')!=='0');}catch{}return()=>{mounted.current=false;};},[]);
 useEffect(()=>{try{const audio=JSON.parse(localStorage.getItem('dd-audio-volumes')||'null');if(audio&&typeof audio==='object'){const values={master:.85,ambient:.55,effects:1};for(const key of ['master','ambient','effects'] as const)if(typeof audio[key]==='number'&&Number.isFinite(audio[key]))values[key]=Math.max(0,Math.min(1,audio[key]));setSoundVolumes(values);setMinecraftVolumes(values);}}catch{}setAudioLoaded(true);},[]);
 useEffect(()=>{setMinecraftVolumes(soundVolumes);if(audioLoaded)try{localStorage.setItem('dd-audio-volumes',JSON.stringify(soundVolumes));}catch{}},[soundVolumes,audioLoaded]);
 useEffect(()=>{
  if(!active||!self||self.hotbarConfigured||pending||busyRef.current)return;
  const key=`dd-hotbar-import-v251:${room}:${world.id}:${self.id}`;
  if(legacyHotbarAttempt.current===key)return;
  try{
   if(localStorage.getItem(key)==='1')return;
   const saved=JSON.parse(localStorage.getItem('dd-hotbar-v25')||'null');
   if(!Array.isArray(saved)||saved.length!==9)return;
   const known=new Set([...CARGO_ITEMS,...INITIAL_HOTBAR,'shield','trap2','trap3',...tools.map(t=>t.type),...catalog.map(i=>i.id),...recipes.map(i=>i.id)]);
   const slots=saved.map((binding:unknown)=>{if(typeof binding!=='string')return null;const item=binding==='pick:auto'?(tools.find(t=>t.id===self.equippedToolId)?.type||tools.find(t=>t.usable)?.type||'wood_pickaxe'):binding.startsWith('tool:')?tools.find(t=>t.id===binding.slice(5))?.type:binding.startsWith('item:')?binding.slice(5):null;return item&&known.has(item)?item:null;});
   legacyHotbarAttempt.current=key;
   void send({type:'configure_hotbar',slots}).then(ok=>{if(ok)try{localStorage.setItem(key,'1');}catch{}});
  }catch{}
 },[active,self?.id,self?.hotbarConfigured,world.id,room,pending]);
 useEffect(()=>{lastRoom.current=room;lastVersion.current=-1;void poll(room);const id=setInterval(()=>{if(document.visibilityState!=='hidden')void poll(room);},2500);const refresh=()=>{if(document.visibilityState==='visible')void poll(room);};document.addEventListener('visibilitychange',refresh);return()=>{clearInterval(id);document.removeEventListener('visibilitychange',refresh);};},[room,poll]);
 useEffect(()=>{const id=setInterval(()=>{const n=Date.now();setClock(n);setToasts(t=>t.filter(x=>x.expires>n));setCashPulses(t=>t.filter(x=>x.expires>n));setAnnouncements(t=>t.filter(x=>x.expires>n));},1000);return()=>clearInterval(id);},[]);
 useEffect(()=>{if(self)setWelcome(false);},[self?.id]);
 useEffect(()=>{if(bagOpen&&sound)playMinecraftSound('chest',{volume:.28});},[bagOpen]);
 useEffect(()=>{if(!region?.id||!sound||!self)return;return startMinecraftAmbience({biome:region.biome?.id,structure:region.structure?.id,dimension:region.dimension,depth:region.depth,regionId:region.id,movingCart:carts.some(c=>c.moving),water:audibleWater,lava:audibleLava,locked:!!region.locked});},[region?.id,sound,self?.id,carts.some(c=>c.moving),audibleWater,audibleLava,region?.locked]);
 useEffect(()=>{if(!carts.some(c=>c.moving))return;const timer=setInterval(()=>{if(document.visibilityState!=='hidden')void poll(room);},650);return()=>clearInterval(timer);},[room,poll,carts.some(c=>c.moving)]);
 const heardEyes=useRef(0);
 useEffect(()=>{const count=self?.eyeContribution||0;if(count>heardEyes.current&&heardEyes.current>=0&&sound)playMinecraftSound('eye',{volume:.36});heardEyes.current=count;},[self?.eyeContribution]);
 useEffect(()=>{if(!explosionEvents.some(e=>e.status==='fusing'))return;const timer=setInterval(()=>{if(document.visibilityState!=='hidden')void poll(room);},350);return()=>clearInterval(timer);},[room,poll,explosionEvents.filter(e=>e.status==='fusing').map(e=>e.id).join(',')]);
 useEffect(()=>{const onKey=(e:KeyboardEvent)=>{const el=e.target as HTMLElement;if(['INPUT','TEXTAREA','SELECT'].includes(el?.tagName)||el?.isContentEditable)return;if(e.key==='Escape'){setSelected(null);setShowHandHelp(false);if(bagOpen)setBagOpen(false);else if(!modalOpen){const i=hotbar.findIndex(item=>item?.endsWith('_pickaxe'));setActiveSlot(i);setLooseHand(i<0?selectedTool?.type||null:null);}return;}if(modalOpen)return;if(e.key.toLowerCase()==='e'){setBagOpen(x=>!x);e.preventDefault();return;}if(/^[1-9]$/.test(e.key)){chooseSlot(Number(e.key)-1);e.preventDefault();}if(e.key.toLowerCase()==='f'&&['map','shield'].includes(heldItem||'')){dispatch({type:heldItem==='map'?'map':'shield',...(heldItem==='shield'?{mode:'equip'}:{})});e.preventDefault();}};window.addEventListener('keydown',onKey);return()=>window.removeEventListener('keydown',onKey);},[modalOpen,bagOpen,JSON.stringify(hotbar),heldItem,selectedTool?.type]);
 function chooseSlot(index:number){setActiveSlot(index);setLooseHand(null);setShowHandHelp(!!hotbar[index]&&!hotbar[index]?.endsWith('_pickaxe'));if(sound)unlockMinecraftAudio();}
 function holdItem(item:string){const i=hotbar.indexOf(item);setActiveSlot(i);setLooseHand(i<0?item:null);setShowHandHelp(!item.endsWith('_pickaxe'));setBagOpen(false);}
 function assignHotbar(item:string,index:number,source?:number){const slots=[...hotbar];const origin=typeof source==='number'?source:slots.indexOf(item);if(origin===index)return;if(origin>=0)slots[origin]=slots[index];slots[index]=item;dispatch({type:'configure_hotbar',slots});}
 function clearHotbar(index:number){const slots=[...hotbar];slots[index]=null;dispatch({type:'configure_hotbar',slots});}
 function openCart(cart:Obj){setSelectedCartId(cart.id);setTab('cart');setBagOpen(true);}

 async function send(action:Obj,options:Obj={}){
  if(busyRef.current)return;
  if(sound)unlockMinecraftAudio();
  const before=stateRef.current;const dest=options.room||room;const requestId=options.requestId||crypto.randomUUID();const envelope={room:dest,action,requestId};
  busyRef.current=true;setPending(action);setError('');retryRef.current=envelope;
  try{
   const response=await fetch('/api/game',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify(envelope)});
   const data=await response.json() as Obj;if(dest!==lastRoom.current&&action.type==='join'){lastRoom.current=dest;lastVersion.current=-1;setRoom(dest);}
   apply(data,dest);
   if(!response.ok||!data.ok){if(data.code==='CONFIRM_REQUIRED'){retryRef.current=null;setConfirm({title:'开采风险已发生变化',body:data.error,action:{...action,confirm:true},button:'确认继续开采',danger:true});return;}if(response.status<500&&!data.retryable)retryRef.current=null;throw new Error(data.error||`${actionName(action)}失败，请重试。`);}
   retryRef.current=null;setConnection('online');if(data.message&&!(action.type==='use_item'&&action.item?.endsWith('_pickaxe'))&&!['mine','travel','attack','dragon','buy','purchase','sell','enchant','weapon','settle','configure_hotbar','configure_inventory'].includes(action.type))addToast(String(data.message).replace(/[+＋−-]?\d+\.\d{2}\s*绿宝石/g,''),'success');
   if(action.type==='join'){if(sound)unlockMinecraftAudio();setWelcome(false);try{localStorage.setItem('dd-name',action.name);localStorage.setItem('dd-room',dest);}catch{}}
   if(action.type==='mine'||action.type==='use_item'&&action.item?.endsWith('_pickaxe')&&!before?.region?.tiles?.find((t:Obj)=>t.x===action.x&&t.y===action.y)?.dug){
    setMiningIntent({regionId:data.state?.region?.id,x:action.x,y:action.y,at:Date.now()});
    const changedNoise=data.state?.region?.id===before?.region?.id&&data.state?.region?.noise>before?.region?.noise;
    const opened=asArray(data.state?.region?.tiles).find(t=>t.x===action.x&&t.y===action.y);
    const kind=opened?.revealed?.kind;
    playSound(changedNoise?'sculk':opened?.lava&&!opened.lava.warning||kind==='lava'?'lava':kind==='water'?'water':'mine');setSelected(null);
   }else if(action.type==='torch'||action.type==='use_item'&&action.item==='torch')playSound('torch');
   else if(action.type==='harvest')playSound('amethyst');
   else if(['open_end','enter','ignite','return'].includes(action.type)||action.type==='use_item'&&action.item==='flint')playSound('portal');
   else if(action.type==='enchant')playSound('enchant');
   else if(action.type==='bucket'||action.type==='use_item'&&action.item==='bucket')playSound((before?.self?.bucketContent||data.state?.self?.bucketContent)==='lava'?'lava':'water');
   else if(['attack','dragon'].includes(action.type))playSound('attack');
   else playSound('success');
   if(['portal','torch','trap','scope','bucket','travel'].includes(action.type))setSelected(null);
   if(['travel','enter','return'].includes(action.type)){setHover(null);setSelectedCartId(null);if(tab==='cart')setTab('bag');}
   if(action.type==='use_item'&&action.item?.endsWith('_pickaxe')&&data.state?.self?.status==='active'&&!data.state.self.tools.some((t:Obj)=>t.type===action.item)){const next=data.state.self.tools.find((t:Obj)=>t.usable)||data.state.self.tools[0];if(next){const nextSlot=(data.state.self.hotbar||hotbar).indexOf(next.type);setActiveSlot(nextSlot);setLooseHand(nextSlot<0?next.type:null);}}
   if(action.type==='settle'&&data.state?.self?.status==='settled')setResultOpen(true);
   return true;
  }catch(e:any){const text=e.message||'连接失败，操作状态未确认。请使用重试避免重复。';setError(text);addToast(text,'error');if(retryRef.current)setConnection('offline');return false;}
  finally{busyRef.current=false;setPending(null);}
 }
 function dispatch(action:Obj){
  if(!self){setWelcome(true);return;}
  if(self.settlementPending){addToast('等待引信熄灭。','info');return;}
  if(!active){setResultOpen(true);return;}
  
  if((action.type==='mine'||action.type==='use_item'&&action.item?.endsWith('_pickaxe')&&!tiles.find(t=>t.x===action.x&&t.y===action.y)?.dug)&&(state?.warning?.lastPick||state?.warning?.bankruptRisk)){
   setConfirm({title:state?.warning?.lastPick?'这可能是最后一镐':'这次开采可能导致破产',body:state?.warning?.message||'镐子耗尽或绿宝石余额降到 0.00 时，会自动结算并结束本次探险。你可以现在安全结算。',action:{...action,confirm:true},button:'确认继续开采',danger:true});return;
  }
  const expense=action.type==='buy'?(catalog.find(i=>i.id===action.item)?.price||0)*(action.quantity||1):action.type==='purchase'?market.find(i=>i.id===action.listingId)?.total??((market.find(i=>i.id===action.listingId)?.price||0)*(market.find(i=>i.id===action.listingId)?.quantity||0)):action.type==='enchant'?enchants.find(i=>i.id===action.key)?.price:action.type==='weapon'?weapons.find(i=>i.id===action.key)?.price:action.type==='craft'?(recipes.find(i=>i.id===action.item)?.costs?.emerald||0)*(action.quantity||1):0;
  if(expense>0&&expense===self.balance){setConfirm({title:'这笔花费将触发自动结算',body:`将花费 ${money(expense)} 绿宝石，余额恰好降至 0.00。系统会立即结算，并清空包括本次获得物品在内的所有工具与背包。请确认是否仍要继续。`,action,button:'确认花费并结算',danger:true});return;}
  if(action.type==='settle')setConfirm({title:'带着收获离开矿洞',body:explosionEvents.some(e=>e.status==='fusing'&&e.targetsSelf)?`当前余额 ${money(self.balance)} 绿宝石，仍有引信尚未结清。系统会先结算这次爆炸，再保存最终收益，期间冻结操作；不会提前按当前余额退出。最终结算后背包和工具清空。`:`本次 ${money(self.balance)} 绿宝石将记录到结算档案，背包、工具和本局进度清空。本局无法再次加入；可等待下一局，或加入其他房间。`,action:{...action,confirm:true},button:'确认结算',danger:false});
  else if(['dragon','attack'].includes(action.type)&&!self.levelUnlocked)setConfirm({title:'开始战斗会改变你的旅程',body:'首次击杀怪物后解锁等级，此后会遭遇更多种类的持续攻击怪物。未击杀前依然享有初始怪物规则。',action,button:action.type==='dragon'?'攻击末影龙':'确认攻击'});
  else void send(action);
 }
 function tileClick(tile:Obj){
  if(!self){setWelcome(true);return;}setSelected(tile);
  if(!active){setResultOpen(true);return;}
  const target={x:tile.x,y:tile.y};
  if(tile.cart){openCart(tile.cart);return;}
  if(tile.portal?.collapsed){addToast('这座门已达到通行人数并崩坏。已进入下界的矿工仍可从入口返程。');return;}
  if(tile.portal?.active&&!tile.portal.collapsed){dispatch({type:'enter',portalId:tile.portal.id});return;}
  if(tile.portal?.type==='end'){dispatch({type:tile.portal.active?'enter':'open_end',portalId:tile.portal.id});return;}
  if(tile.portal&&!tile.portal.active&&heldItem!=='flint'){if(inv.flint){holdItem('flint');addToast('打火石已拿在手上，再点击门框或门内点火。');}else addToast('门框已就绪，用 3 煤炭合成打火石后点燃。');return;}
  if(mode==='mine'||mode==='hand'){
   if(tile.deployment||tile.torch){if(heldItem?.endsWith('_pickaxe'))dispatch({type:'use_item',item:heldItem,...target});else addToast('拿一把镐子，点击自己放下的物品即可收回。');return;}
   if(tile.scene?.renewable){if(tile.scene.ready||tile.scene.readyAt<=now)dispatch({type:'harvest',...target});else addToast('晶簇仍在生长。');return;}
   if(tile.scene?.kind==='enchanting_table'){setTab('magic');setBagOpen(true);return;}
   if(tile.scene?.kind==='end_portal'){const gate=asArray(region?.portals).find(p=>p.type==='end');if(gate)dispatch({type:gate.active?'enter':'open_end',portalId:gate.id});return;}
   if(tile.dug||tile.scene)return;
   if(mode==='hand'){addToast('先从快捷栏或背包拿起镐子。');return;}
   if(region?.locked){addToast('幽匿正在吞没矿区。','error');return;}
   if(tile.bedrock){addToast('基岩不可破坏，也无法在此部署工具。','error');return;}
  }
  if(!heldItem)return;
  if(heldItem==='map'){dispatch({type:'map'});return;}
  if(heldItem==='shield'){dispatch({type:'shield',mode:'equip'});return;}
  dispatch({type:'use_item',item:heldItem,...target});
 }

 function attackMonster(monster:Obj){if(!self){setWelcome(true);return;}if(!active){if(self.settlementPending){addToast('引信清算中，暂时无法操作。');return;}addToast('本次探险已结算，请等待下一局或切换矿局。');setResultOpen(true);return;}if(!self.weapon){addToast(hasNether?'需要一把武器。':'先进入下界，取得武器资格。');if(hasNether){setTab('magic');setBagOpen(true);}return;}dispatch(monster.id==='dragon'?{type:'dragon'}:{type:'attack',monsterId:monster.id});}
 async function openHistory(){setHistoryOpen(true);setHistoryLoading(true);try{const response=await fetch(`/api/history?room=${encodeURIComponent(room)}`,{cache:'no-store'});const data=await response.json() as Obj;if(!response.ok||!data.ok)throw new Error(data.error||'结算档案暂时无法读取');setHistoryRounds(asArray(data.rounds));}catch(e:any){addToast(e.message||'读取结算档案失败，请重试。','error');}finally{setHistoryLoading(false);}}
 function changeTab(next:string){
  if(next==='trade'&&self){const prices=catalog.filter(i=>i.system).map(i=>i.price).filter(p=>typeof p==='number'&&p>0);const minimum=state?.tradeMinimum??(prices.length?Math.min(...prices):0);if(self.balance<minimum){addToast(`身价低于最低可交易商品 ${money(minimum)} 绿宝石，暂时无法进入交易行。`,'error');return;}}
  setTab(next);setBagOpen(true);
 }
 const torchAreas=useMemo(()=>{const out:Record<string,Obj>={};const rank:Obj={green:1,yellow:2,orange:3,red:4,black:5};for(const t of tiles){if(!t.torch)continue;for(let dy=-1;dy<=1;dy++)for(let dx=-1;dx<=1;dx++){const key=`${t.x+dx},${t.y+dy}`;if(!out[key]||rank[t.torch.level]>rank[out[key].level])out[key]=t.torch;}}return out;},[region]);
 const modeTitle=mode==='mine'?'开采 · '+heldTitle:heldTitle;
 const selectedInfo=hover||selected;
 const personalAchievements=asArray(state?.achievements);
 const settlement=self?.settlement;
 const personalNotices=asArray(self?.notices);
 const personalEvents=personalNotices.filter(n=>n.kind!=='reward'||!n.text?.startsWith('挖出')).slice(-3);
 const dragon=world.dragon||{};
 const warden=asArray(region?.monsters).find(m=>m.type==='warden');
 const encounterMonsters=[...asArray(region?.monsters).filter(m=>!['creeper','warden'].includes(m.type)),...(region?.dimension==='end'&&world.endUnlocked&&!dragon.defeatedAt?[{id:'dragon',type:'dragon',name:'末影龙',hp:dragon.hp,maxHp:dragon.maxHp}]:[])];
 const currentCatalog=catalog.find(i=>i.id===listItem);
 const materialEntries=Object.entries(inv).filter(([key])=>!['emerald','pearl'].includes(key));
 const pickBase:Obj={wood_pickaxe:2,stone_pickaxe:4,copper_pickaxe:2,iron_pickaxe:2,gold_pickaxe:2,diamond_pickaxe:2,netherite_pickaxe:4};
 const listingInventory:Obj={...inv};for(const t of tools){if((t.rawDurability??t.durability)===pickBase[t.type]&&!Object.keys(t.enchants||{}).length)listingInventory[t.type]=(listingInventory[t.type]||0)+1;}
 const listingOptions=Object.entries(listingInventory).filter(([k,n])=>Number(n)>0&&catalog.some(c=>c.id===k));
 useEffect(()=>{if(priceInitialized.current)return;const c=catalog.find(i=>i.id===listItem);if(c){setListPrice(money(c.price??c.minPrice));priceInitialized.current=true;}},[catalog,listItem]);
 useEffect(()=>{if(listingOptions.length&&!listingOptions.some(([id])=>id===listItem)){const first=String(listingOptions[0][0]);setListItem(first);const c=catalog.find(i=>i.id===first);if(c)setListPrice(money(c.minPrice));}},[self?.id,JSON.stringify(listingOptions.map(([k])=>k))]);
 const cheapest=catalog.length?Math.min(...catalog.map(i=>i.price||Infinity)):0;
 const currentRegionPeers=leaders.filter(p=>p.regionId===region?.id&&p.status==='active');
 const visibleRegions=allRegions.filter(r=>r.dimension===region?.dimension||!region);
 const sortedRegions=[...visibleRegions].sort((a,b)=>a.depth-b.depth||a.gx-b.gx);
 function renderRegionBoard(displayRegion:Obj,primary:boolean){
  const boardTiles=asArray(displayRegion.tiles),areaLights:Record<string,Obj>={},rank:Obj={green:1,yellow:2,orange:3,red:4,black:5};
  for(const t of boardTiles){if(!t.torch)continue;for(let dy=-1;dy<=1;dy++)for(let dx=-1;dx<=1;dx++){const key=`${t.x+dx},${t.y+dy}`;if(!areaLights[key]||rank[t.torch.level]>rank[areaLights[key].level])areaLights[key]=t.torch;}}
  const areaEvents=primary?explosionEvents:asArray(displayRegion.explosions);
  return (<div className={`board-frame ${mode!=='mine'?'mode-active':''} ${displayRegion?.locked?'board-locked':''}`} ref={primary?mineCursor:undefined}>
      <div className="board-topline"><span>{displayRegion?.locked?'监守者封锁':modeTitle}</span><span>{displayRegion?.size||10} × {displayRegion?.size||10} · {label(displayRegion?.material||'stone')}</span></div>
      <div className="board-with-coordinates"><div className="mine-grid" style={{gridTemplateColumns:`repeat(${displayRegion?.size||10},minmax(0,1fr))`}} role="group" aria-label={primary?"共享矿区，点击方块开采":`${displayRegion.name}副矿区`} onMouseLeave={()=>setHover(null)}>
       {boardTiles.length?boardTiles.map((tile:Obj,index:number)=>{
        const revealed=tile.revealed,shade=areaLights[`${tile.x},${tile.y}`],isMine=primary&&(pending?.type==='mine'||pending?.type==='use_item'&&pending.item?.endsWith('_pickaxe'))&&pending?.x===tile.x&&pending?.y===tile.y&&!tile.dug;
        const isPlayer=self?.regionId===displayRegion?.id&&self.x===tile.x&&self.y===tile.y;
        const rawKind=typeof revealed==='string'?revealed:revealed?.kind;
        const tileEvent=areaEvents.find(e=>e.regionId===displayRegion?.id&&e.x===tile.x&&e.y===tile.y);
        const resultKind=rawKind==='empty'&&tileEvent?.type==='tnt'?'tnt':rawKind;
        const material=tile.bedrock?'bedrock':tile.outcrop?.kind||tile.materialOverride||displayRegion?.material||tile.material||'stone';
        const fluid=tile.lava&&!tile.lava.warning?'lava':rawKind==='water'?'water':rawKind==='lava'?'lava':null;
        const portalFrame=tile.portal&&(tile.x===tile.portal.x||tile.y===tile.portal.y||tile.x===tile.portal.x+tile.portal.width-1||tile.y===tile.portal.y+tile.portal.height-1);
        const bonusPearl=revealed?.collection?.bonusPearl||revealed?.pearlDiscovery;
        const claimed=tile.dug&&isClaimedItem(resultKind);
        const title=`${tile.x+1},${tile.y+1} · ${tile.portal?(tile.portal.active?'传送门':tile.portal.type==='end'?'末地门框':'黑曜石门框'):tile.torch?'已放置火把':tile.deployment?`已放置${label(tile.deployment.kind)}`:tile.bedrock?'基岩（不可破坏）':tile.scene?sceneDescription(tile.scene,now):tile.dug?claimed?`${privateResult(revealed)} · 已被拿走，不可再次领取`:fluid?`${label(fluid)} · 可使用铁桶`:rawKind==='web'?'蜘蛛网 · 已触发':'已挖空':label(material)}${bonusPearl?' · 额外末影珍珠已被拿走／已自动扩区':''}${tile.lava?.warning?' · 岩浆正在溢出':''}${tile.scan?` · 私密侦察：${privateResult(tile.scan)}`:''}${tile.torch?` · 火把：${({green:'绿色，安静',yellow:'黄色，留神',orange:'橙色，危险',red:'红色，极危',black:'黑色，禁地'} as Obj)[tile.torch.level]||'已照亮'}`:''}${tile.ownTrap?` · 你布置的${tile.ownTrap.name}`:''}${revealed?.trapTriggered?' · 已触发的陷阱痕迹':''}${tile.deployment?` · 放置的${label(tile.deployment.kind)}`:''}${tile.cart?` · 运输矿车 ${tile.cart.load}/${tile.cart.capacity}，点击货箱`:''}${tile.mapTarget?' · 你的藏宝图目标':''}${tile.outcrop&&!tile.dug?` · ${tile.outcrop.minTier>=5?'需要钻石镐或下界合金镐':'木镐及以上可开采'}`:''}`;
        const sceneAction=!!tile.portal||!!tile.cart||!!tile.deployment||!!tile.torch||tile.scene?.kind==='enchanting_table'||tile.scene?.kind==='end_portal'||tile.scene?.renewable&&(tile.scene.ready||tile.scene.readyAt<=now);
        const mineDisabled=(mode==='mine'||mode==='hand')&&((tile.dug&&!sceneAction)||(displayRegion?.locked&&!sceneAction));
        const blocked=primary&&(!!pending||webSeconds>0||!!self?.settlementPending||mineDisabled);
        return <button key={`${displayRegion?.id}-${tile.x}-${tile.y}`} className={`mine-tile ${tile.dug?'dug':'unmined'} material-${material} ${claimed?'collected-item':''} ${tile.scene?'scene-cell':''} ${tile.scene?.renewable&&(tile.scene.ready||tile.scene.readyAt<=now)?'scene-harvestable':''} ${tile.outcrop?'ore-outcrop':''} ${tile.bedrock?'bedrock':''} ${shade?`lit lit-${shade.level}`:''} ${tile.lava?.warning?'lava-warning':''} ${tile.lava&&!tile.lava.warning?'lava-active':''} ${tile.mapTarget?'map-target':''} ${tile.ownTrap?'own-trap':''} ${tile.scan?'scanned':''} ${isMine?'mining':''} ${tile.portal?'portal-tile-interactive':''} ${tile.cart?'cart-tile-interactive':''} ${isPlayer?'player-cell':''}`} onMouseEnter={()=>primary&&setHover(tile)} onFocus={()=>primary&&setHover(tile)} onClick={()=>primary&&!blocked&&tileClick(tile)} aria-label={primary?title:`${title} · 副区域，点击驻足`} title={primary?title:`${title} · 副区域，点击驻足`} aria-disabled={!!blocked} data-x={tile.x} data-y={tile.y} data-dug={tile.dug?'true':'false'}>
         {tile.scene?<SceneFloor scene={tile.scene} cart={null} now={now} portalActive={!!tile.portal?.active}/>:<MiningTileVisual material={material} dug={!!tile.dug} resultKind={fluid||resultKind} working={isMine} animationKey={revealed?.at} bonusPearl={!!bonusPearl} sound={sound&&primary} clockOffset={serverOffset} obscured={!!tile.torch||!!tile.deployment||!!tile.portal&&(portalFrame||tile.portal.active)} historyKind={tile.revealed?.trapTriggered?.tier?`trap${tile.revealed.trapTriggered.tier}`:tile.trapTriggered?.tier?`trap${tile.trapTriggered.tier}`:undefined} explosion={tileEvent?.type==='tnt'?{id:tileEvent.id,startedAt:tileEvent.startedAt,explodeAt:tileEvent.explodeAt,outcome:tileEvent.status,resolvedAt:tileEvent.resolvedAt}:undefined}/>}
         {tile.dug&&tile.portal&&!tile.scene&&(portalFrame||tile.portal.active)&&<MinecraftTexture kind={portalFrame?(tile.portal.type==='end'?'end_portal_frame':'obsidian'):'portal'} asBlock size="100%" className={`tile-original-texture ${portalFrame?'portal-frame-block':'portal-interior-block'}`}/>}
         {tile.deployment&&!tile.portal&&<MinecraftTexture kind={tile.deployment.kind} asBlock size="100%" className="tile-original-texture placed-obsidian"/>}
         {tile.torch&&!tile.portal&&<span className={`tile-standing-torch torch-aura-${tile.torch.level}`}><MinecraftTexture kind="torch" size="100%"/></span>}
         {!tile.dug&&tile.ownTrap&&<span className="trap-marker"><MinecraftTexture kind="redstone" size={18}/></span>}
         {tile.scan&&!tile.dug&&<span className="scan-marker"><MinecraftTexture kind={tile.scan.kind} asBlock size="76%"/><i><Icon name="eye" size={9}/></i></span>}
         {tile.mapTarget&&!tile.dug&&<span className="treasure-marker"><Icon name="target" size={26}/></span>}
         
         {tile.lava?.warning&&<><MinecraftTexture kind="lava" asBlock animated size="100%" className="tile-original-texture tile-lava-overflow"/><span className="lava-warning-mark">溢出</span></>}
         
         {tile.bedrock&&<span className="bedrock-lock"><Icon name="lock" size={12}/></span>}
         {primary&&mode==='mine'&&!tile.dug&&!tile.scene&&!tile.bedrock&&hover?.x===tile.x&&hover?.y===tile.y&&!pending&&<span className="tile-hover-pick"><MinecraftTexture kind={selectedTool?.type||'wood_pickaxe'} size={38}/></span>}
         {isMine&&<span className="pick-swing"><Sprite item={selectedTool?.type||'wood_pickaxe'} size={36}/></span>}
        </button>;
       }):Array.from({length:100},(_,i)=><div key={i} className="tile-skeleton"/>) }
       <MinecartLayer carts={asArray(displayRegion.carts)} now={now} size={displayRegion.size||10} onCartClick={primary?openCart:undefined}/>
      </div></div>
      <div className="board-bottomline" aria-hidden={!primary}><span>{primary&&selectedInfo?`方块 ${selectedInfo.x+1}, ${selectedInfo.y+1} · ${selectedInfo.bedrock?'基岩':selectedInfo.scene?sceneDescription(selectedInfo.scene,now):selectedInfo.dug?isClaimedItem(selectedInfo.revealed?.kind)?`${privateResult(selectedInfo.revealed)} · 已被拿走`:'已开采':label(selectedInfo.materialOverride||selectedInfo.material||displayRegion?.material)}`:''}</span><span>{displayRegion?.biome?.id==='deep_dark'?`幽匿感测 ${displayRegion.noise||0} / 8`:''}</span></div>
      {primary&&displayRegion?.locked&&warden&&<WardenLock monster={warden} armed={active&&!!self?.weapon} pending={!!pending} onAttack={()=>attackMonster(warden)} onRetreat={()=>setRoutesOpen(true)}/>}
      {primary&&webSeconds>0&&<div className="web-overlay"><Icon name="lock" size={30}/><strong>被蜘蛛网禁锢</strong><span>{webSeconds} 秒后恢复行动</span></div>}
     </div>);
 }
 return <div className={`dd-app minecraft-scene expedition-v23 dimension-${region?.dimension||'overworld'}`}>
  <BiomeAtmosphere region={region}/>
  <div className="cave-atmosphere" aria-hidden="true"><div className="cave-wall cave-wall-left"/><div className="cave-wall cave-wall-right"/><div className="cave-torch cave-torch-left"><MinecraftTexture kind="torch" size={52}/></div><div className="cave-torch cave-torch-right"><MinecraftTexture kind="torch" size={52}/></div><div className="cave-vignette"/></div>
  <header className="topbar mc-topbar">
   <a href="/" className="brand" aria-label="深矿小队首页"><MinecraftTexture kind="iron_pickaxe" size={30}/><span>深矿小队</span></a>
   <button className={`mc-region-button ${routesOpen?'selected':''}`} onClick={()=>setRoutesOpen(x=>!x)} aria-expanded={routesOpen}><MinecraftTexture kind={region?.material||'stone'} asBlock size={25}/><span><b>{region?.name||'矿区连接中'}</b><small>{dimensionName(region?.dimension)} · {`${region?.stratum==='middle'?'中层':region?.stratum==='deep'?'深层':depthName(region?.depth||0,region?.dimension)} · ${region?.depth||0}`}</small></span><Icon name="down" size={14}/></button>
   <div className="mc-treasury"><MinecraftTexture kind="emerald" size={26}/><strong className={pulse?.value<0?'wallet-hurt':''} key={pulse?.id||'wallet'}>{self?money(self.balance):'0.00'}</strong><div className="wallet-deltas" aria-live="polite">{cashPulses.map(e=><span key={e.id} className={e.delta>0?'gain':'loss'}><b>{e.delta>0?'+':''}{money(e.delta)}</b><small>{e.cause||'绿宝石'}</small></span>)}</div></div>
   <div className="mc-countdown" title="本局剩余时间"><MinecraftTexture kind="clock" size={23}/><span>{world.endsAt?clockText(world.endsAt-now):'--:--:--'}</span></div>
   <button className="mc-button settle-button" onClick={()=>self?dispatch({type:'settle'}):setWelcome(true)} disabled={!!pending}>{self&&self.status!=='active'?'查看结算':'结算离场'}</button>
   <nav className="top-actions" aria-label="游戏菜单"><a className="mc-practice-link" href="/" title="素材与源码主页"><Icon name="pick" size={16}/><span>素材主页</span></a><button className="icon-button" aria-label={sound?'关闭音效':'开启音效'} title={sound?'关闭音效':'开启音效'} onClick={()=>{setSound(!sound);if(sound)stopMinecraftSounds();if(!sound){unlockMinecraftAudio();playMinecraftSound('mine');}try{localStorage.setItem('dd-sound',sound?'0':'1');}catch{}}}><Icon name={sound?'volume':'mute'}/></button><button className="icon-button" onClick={()=>setHelp(true)} aria-label="探险手册" title="探险手册"><Icon name="book"/></button><button className="icon-button" onClick={()=>setSettingsOpen(true)} aria-label="矿局与菜单" title="矿局与菜单"><Icon name="settings"/></button></nav>
  </header>
  {routesOpen&&<aside className="mc-route-popover" aria-label="区域路线"><div className="mc-popover-title"><span>区域路线</span><button onClick={()=>setRoutesOpen(false)} aria-label="关闭区域路线"><Icon name="close" size={17}/></button></div><p>矿脉已连在一起，选择一处驻足。</p><div className="regions-list">{sortedRegions.map((r:Obj)=><button key={r.id} className={`region-entry ${r.id===region?.id?'current':''}`} onClick={()=>{dispatch({type:'travel',regionId:r.id});setRoutesOpen(false);}} disabled={!!pending||r.id===region?.id}><MinecraftTexture kind={r.material||'stone'} asBlock size={30}/><span><b>{r.name}</b><small>{r.stratum==='middle'?'中层':r.stratum==='deep'?'深层':depthName(r.depth,r.dimension)} · {r.gx}, {r.gy}</small></span>{r.locked?<Icon name="lock" size={15}/>:r.id===region?.id?<span className="you-mark">所在</span>:<Icon name="up" size={15}/>}</button>)}</div>{self?.canReturn&&<button className="mc-button full" onClick={()=>dispatch({type:'return'})} disabled={!!pending}>从入口返回主世界</button>}<div className="mc-route-status"><span>已发现 {allRegions.length} 区</span><span>{dimensionName(region?.dimension)}</span></div></aside>}
  <main className={`game-shell mc-stage ${bagOpen?'drawer-is-open':''} ${encounterMonsters.length?'has-encounters':''}`}>
   {world.endGate&&!world.endGate.opened&&(world.netherUnlocked||region?.structure?.id==='stronghold')&&<div className="end-eye-progress" role="status" title={`全队收集 ${world.endGate.eyes||0} / 12；你贡献 ${self?.eyeContribution||0} 颗。下界探索后，在要塞门房共同开启末地。`}><MinecraftTexture kind="ender_eye" size={26}/><div><b>末地门 <span>{world.endGate.eyes||0} / 12</span></b><span className="end-eye-sockets">{Array.from({length:12},(_,i)=><i key={i} className={i<(world.endGate.eyes||0)?'filled':''}/>)}</span></div></div>}
   <div className="mc-world-strip"><span className="mc-status-light"><i className={connection==='online'?'online':'offline'}/>{connection==='online'?`${world.playersOnline||0} 人在线`:connection==='connecting'?'正在连接':'连接中断'}</span><button onClick={()=>setSettingsOpen(true)}>{room==='world'?'公共矿局':room}</button><span>{named(region?.biome,biomeNames)}</span>{region?.structure&&<span className="mc-structure-label">{named(region.structure,structureNames)}</span>}<button className="mc-rank-link" onClick={()=>setRankOpen(true)}><Icon name="trophy" size={13}/>排行</button></div>
   {connection==='offline'&&<div className="network-banner" role="alert"><Icon name="warning"/>{error||'矿区暂时失去连接，已暂停操作同步。'}<button onClick={()=>retryRef.current?void send(retryRef.current.action,{room:retryRef.current.room,requestId:retryRef.current.requestId}):void poll(room)}>重试连接</button></div>}
   <div className="game-columns mc-scene-columns">
    <section className="mine-column">
     {world.endUnlocked&&!dragon.defeatedAt&&<div className="dragon-banner"><Icon name="sword" size={20}/><div><strong>末影龙 · {Math.round((dragon.multiplier||.5)*100)}% 阶段</strong><span>{dragon.hp||0} / {dragon.maxHp||0} HP{dragon.rewardPenalty?` · 新收益 −${Math.round(dragon.rewardPenalty*100)}%`:''}</span></div><button onClick={()=>dispatch({type:'dragon'})} disabled={!!pending||region?.dimension!=='end'||!self?.weapon}>{region?.dimension==='end'?'迎战':'前往末地'}</button></div>}
     {dragon.defeatedAt&&<div className="postdragon-banner"><Icon name="trophy" size={18}/><span>末影龙已被击败！固定矿图收尾：{world.postDragonDug||0} / {world.postDragonTarget||0} 格，每镐享固定奖励。</span></div>}
     <WorldViewport region={region} regions={worldRegions} disabled={!!pending||!!self?.settlementPending||webSeconds>0} paused={modalOpen||routesOpen} miningIntent={miningIntent} onActivate={r=>dispatch({type:'travel',regionId:r.id})} renderRegion={renderRegionBoard}/>
     <section className="toolbelt mc-hotbar inventory-belt" aria-label="挖矿物品栏">
      <div className="held-item-bar"><span><b>{heldTitle}</b><small>{mode==='mine'&&selectedTool?`本层余 ${selectedTool.durability} 次 · 共 ${itemCount(self,heldItem)} 把`:'1–9 切换 · E 背包'}</small></span>{['map','shield'].includes(heldItem||'')?<button disabled={!!pending||!itemCount(self,heldItem)} onClick={()=>dispatch({type:heldItem==='map'?'map':'shield',...(heldItem==='shield'?{mode:'equip'}:{})})}>{heldItem==='map'?'使用藏宝图':'装备盾牌'} · F</button>:<button onClick={()=>setShowHandHelp(v=>!v)} aria-expanded={showHandHelp}>用途</button>}</div>
      {(showHandHelp||toolHover)&&<div className="tool-context" role="status"><b>{itemTitle(self,toolHover||heldItem)}</b><span>{itemHint(self,toolHover||heldItem)}</span>{(toolHover||heldItem)==='torch'&&<div className="torch-color-key">{[['green','安静'],['yellow','留神'],['orange','危险'],['red','极危'],['black','禁地']].map(([c,t])=><span key={c}><i className={c}/>{t}</span>)}</div>}<button onClick={()=>{setShowHandHelp(false);setToolHover(null);}}>收起说明</button></div>}
      <div className="inventory-belt-row"><HotbarSlots self={self} slots={hotbar} selected={activeSlot} onSelect={chooseSlot} onAssign={assignHotbar} disabled={!!pending}/><button className="inventory-bag-toggle" onClick={()=>setBagOpen(v=>!v)} aria-label="打开背包与工作台" aria-expanded={bagOpen}><kbd>E</kbd><MinecraftTexture kind="chest" size={31}/><span>背包</span></button></div>
      {self?.levelUnlocked&&<div className="mc-xp"><i style={{width:`${self.xp%100}%`}}/><b>{self.level}</b></div>}
     </section>
     {self?.burn?.steps>0&&<div className="status-warning"><Sprite item="lava" size={20}/><span>余烬未熄 · {self.burn.steps} 步</span></div>}
     {(state?.warning?.lastPick||state?.warning?.bankruptRisk)&&active&&<div className="status-warning"><Icon name="warning" size={19}/><span>{state.warning.lastPick?'最后一把镐子。': '前方风险可能耗尽绿宝石。'}</span><button onClick={()=>dispatch({type:'settle'})}>结算</button></div>}
     {asArray(region?.portals).length>0&&<section className="portal-panel panel"><div className="section-heading"><span><Icon name="portal" size={16}/>区域传送门</span></div>{asArray(region?.portals).map((p:Obj)=><div className="portal-row" key={p.id}><Icon name="portal" size={26}/><div><b>{p.type==='end'?'末地传送门':'共用下界门'}</b><small>{p.collapsed?'已崩坏，仍可从下界返程':p.type==='end'?(p.active?'永久开放':`末影之眼 ${world.endGate?.eyes||0} / 12`):`${p.width}×${p.height} · ${p.uses||0}/${p.capacity||3} 人已穿越`}</small></div>{!p.collapsed&&(!p.active?<button onClick={()=>dispatch({type:p.type==='end'?'open_end':'ignite',portalId:p.id})} disabled={!!pending||(p.type==='end'&&(world.endGate?.eyes||0)<12)}>{p.type==='end'?'嵌入末影之眼':'点燃'}</button>:<button onClick={()=>dispatch({type:'enter',portalId:p.id})} disabled={!!pending||p.alreadyUsed}>{p.alreadyUsed?'已使用':'进入'}</button>)}</div>)}</section>}
     {self?.canReturn&&<button className="return-world" onClick={()=>dispatch({type:'return'})} disabled={!!pending}><Icon name="up" size={18}/>沿入口返回主世界</button>}
     {logsOpen&&<section className="journal panel"><div className="section-heading"><span>矿洞记录</span><button onClick={()=>setLogsOpen(false)}>收起</button></div><div className="journal-entries">{personalEvents.map((n:Obj)=><div key={n.id} className={`journal-row ${n.kind}`}><span>仅你</span><span>{n.text}</span></div>)}{[...logs].reverse().slice(0,8).map((entry:Obj,i:number)=><div className={`journal-row ${entry.kind||''}`} key={entry.id||i}><time>{entry.at?new Date(entry.at).toLocaleTimeString('zh-CN',{hour:'2-digit',minute:'2-digit',hour12:false}):'—'}</time><span>{entry.text}</span></div>)}</div></section>}
    </section>
    {bagOpen&&<aside className="inventory-column mc-inventory-drawer"><div className="mc-drawer-heading"><span>物资与工作台</span><button onClick={()=>setBagOpen(false)} aria-label="收起背包"><Icon name="close" size={19}/></button></div>
     <section className="panel inventory-panel"><div className="inventory-header"><div className="miner-ident"><span className="miner-icon"><Sprite item="miner" size={28}/></span><span><b>{self?.name||'等待出发的矿工'}</b><small>{self?(active?'探险进行中':'本次探险已结算'):'加入矿局，打开背包与工作台'}</small></span></div><span className="level-badge">LV.{self?.level||0}</span></div>
      <div className="inventory-tabs" role="tablist" aria-label="物资与交易">{[['bag','bag','背包'],['craft','craft','合成'],['trade','trade','交易']].map(([id,icon,title])=><button key={id} role="tab" aria-selected={tab===id} onClick={()=>changeTab(id)} className={tab===id?'active':''}><Icon name={icon} size={16}/>{title}</button>)}</div>
      <div className="inventory-body" role="tabpanel">
       {tab==='bag'&&<><InventoryGrid self={self} slots={hotbar} selectedSlot={activeSlot} onHold={holdItem} onAssign={assignHotbar} onClear={clearHotbar} onOrder={items=>dispatch({type:'configure_inventory',items})} onAction={dispatch} disabled={!!pending||!active}/>
        {tools.length>0&&<details className="inventory-pick-details"><summary>镐子耐久 · {tools.length} 把</summary><div className="pick-list">{tools.map((tool:Obj)=><button className={tool.id===self?.equippedToolId?'equipped':''} key={tool.id} onClick={()=>{holdItem(tool.type);dispatch({type:'equip',toolId:tool.id});}} disabled={!!pending} title={`${label(tool.type)} · 本层剩余 ${tool.durability} 次`}><Sprite item={tool.type} size={26}/><small>{tool.durability}</small>{tool.id===self?.equippedToolId&&<i/>}</button>)}</div></details>}
        {carts.length>0&&<div className="cart-shortcuts">{carts.map(cart=><button key={cart.id} onClick={()=>openCart(cart)}><Sprite item="minecart" size={25}/>运输矿车 · {cart.load}/{cart.capacity}</button>)}</div>}
        <p className="inventory-hint"><a href="/guide?lesson=portal" target="_blank" rel="noreferrer">练习：逐块建门、点火与穿越</a></p>
        {self?.weapon&&<div className="equipped-weapon"><Icon name="sword" size={19}/><span>{self.weapon.name}<small>基础伤害 {self.weapon.damage}</small></span><b>已装备</b></div>}
        {self?.mapTarget&&<div className="private-note"><Icon name="map" size={18}/><div><b>藏宝图已标记 · 仅你可见</b><p>目标区域 {self.mapTarget.regionId}，方块 {self.mapTarget.x+1}, {self.mapTarget.y+1}。被别人抢先挖开则失效。</p></div></div>}
       </>}
       {tab==='cart'&&<><button className="text-button" onClick={()=>setTab('bag')}>返回背包</button><CartCargoPanel cart={selectedCart} self={self} onAction={dispatch} disabled={!!pending||!active}/></>}
       {tab==='craft'&&<><div className="section-heading compact"><span>工作台</span><span className="small-tag">批量制作</span></div><p className="section-intro">选择 1 / 5 / 10 / 最大，或输入 1–99 次。下面显示本次总成本，材料不足无法制作。</p><BatchCrafting recipes={recipes} inventory={self?.craftingInventory||inv} balance={self?.balance||0} disabled={!!pending||!active} onCraft={(item,quantity)=>dispatch({type:'craft',item,quantity})}/></>}
       {tab==='trade'&&<><div className="market-subtabs"><button className={marketTab==='supplies'?'active':''} onClick={()=>setMarketTab('supplies')}>矿工补给</button><button className={marketTab==='players'?'active':''} onClick={()=>setMarketTab('players')}>玩家交易 <b>{market.length}</b></button></div>
        {marketTab==='supplies'?<><p className="section-intro">绿宝石结算 · 系统限价补给<br/>身价低于最低可交易商品时无法进入交易行。</p><div className="shop-list">{catalog.filter((item:Obj)=>item.system).map((item:Obj)=><div className="shop-card" key={item.id}><div className="shop-row"><Sprite item={item.id} size={28}/><div><b>{item.name||label(item.id)}</b><small>{item.description||'矿洞补给'}</small></div><strong><Sprite item="emerald" size={12}/>{money(item.price)}</strong></div><div className="shop-actions"><label>数量 <input aria-label={`${item.name||label(item.id)}购买数量`} type="number" min="1" max="50" value={shopQty[item.id]||1} onChange={e=>setShopQty({...shopQty,[item.id]:Math.max(1,Math.min(50,Number(e.target.value)||1))})}/></label><button onClick={()=>dispatch({type:'buy',item:item.id,quantity:shopQty[item.id]||1})} disabled={!!pending}>购买 · {money((item.price||0)*(shopQty[item.id]||1))}</button></div></div>)}</div></>:<><div className="market-notice"><Icon name="shield" size={14}/>限价保护，物品上架即托管。</div><div className="listings">{market.length?market.map((listing:Obj)=><div className="listing" key={listing.id}><Sprite item={listing.item} size={25}/><div><b>{label(listing.item)} <span>×{listing.quantity}</span></b><small>{listing.sellerName||'矿工'} · {money(listing.price * listing.quantity)} 绿宝石</small></div><button onClick={()=>dispatch(listing.sellerId===self?.id?{type:'cancel',listingId:listing.id}:{type:'purchase',listingId:listing.id})} disabled={!!pending}>{listing.sellerId===self?.id?'撤下':'购买'}</button></div>):<div className="empty-state"><Icon name="trade" size={28}/><strong>集市还很安静</strong><p>还没有矿工出售物资。挂出多余资源，等待其他矿工成交。</p></div>}</div><form className="listing-form" onSubmit={e=>{e.preventDefault();dispatch({type:'list',item:listItem,quantity:listQty,price:Math.round(Number(listPrice)*100)});}}><h3>上架我的物资</h3><label>选择物品<select value={listItem} onChange={e=>{setListItem(e.target.value);const c=catalog.find(x=>x.id===e.target.value);if(c)setListPrice(money(c.minPrice||c.price));}}>{listingOptions.map(([key,count])=><option key={key} value={key}>{label(key)} · 持有 {String(count)}</option>)}{!listingOptions.length&&<option value="stick">木棍</option>}</select></label><div className="form-two-columns"><label>数量<input type="number" min="1" max={Math.min(100,listingInventory[listItem]||1)} value={listQty} onChange={e=>setListQty(Math.max(1,Math.min(100,Number(e.target.value)||1)))}/></label><label>单价 / 绿宝石<input type="number" min="0.01" step="0.01" value={listPrice} onChange={e=>{priceInitialized.current=true;setListPrice(e.target.value);}}/></label></div><p>每件限价 {money(currentCatalog?.minPrice)}—{money(currentCatalog?.maxPrice)}；本单总价 {money(Math.round(Number(listPrice)*100)*listQty)}。</p><button className="primary full" type="submit" disabled={!!pending||!self}><Icon name="trade" size={16}/>确认上架</button></form></>}
       </>}
       {tab==='magic'&&<><div className="section-heading compact"><span>附魔台</span><span className="small-tag">末地探索者</span></div><p className="section-intro">消耗青金石与绿宝石购买附魔书。镐子附魔应用于当前装备。</p>{hasEnd?<><p className={`enchant-location ${canEnchant?'available':'locked'}`}><MinecraftTexture kind="enchanting_table" size={24}/>{canEnchant?(self?.enchantLocation||'公共附魔台已连接'):'前往要塞图书馆或末地公共附魔台'}</p><div className="recipe-list">{enchants.map((item:Obj)=><div className="enchant-card" key={item.id}><div><Icon name="spark" size={18}/><b>{item.name}</b>{self?.enchants?.[item.id]&&<span className="small-tag">已获得</span>}</div><p>{item.description}</p><div className="enchant-footer"><span>{costsText(item.costs)}{item.price?` · ${money(item.price)} 绿宝石`:''}</span><button onClick={()=>dispatch({type:'enchant',key:item.id,toolId:selectedTool?.id})} disabled={!!pending||!canEnchant}>购买</button></div></div>)}</div></>:<div className="empty-state"><Icon name="lock" size={30}/><strong>附魔台尚未解锁</strong><p>进入末地后解锁附魔；主世界仅要塞图书馆设有公共附魔台。</p></div>}
        <div className="section-heading compact weapons-heading"><span>武器兑换</span><span className="subtle">下界探索者</span></div>{hasNether?weapons.map((item:Obj)=><div className="enchant-card" key={item.id}><div><Icon name="sword" size={18}/><b>{item.name}</b></div><p>{item.description}</p><div className="enchant-footer"><span>{costsText(item.costs)}{item.price?` · ${money(item.price)} 绿宝石`:''}</span><button onClick={()=>dispatch({type:'weapon',key:item.id})} disabled={!!pending}>兑换</button></div></div>):<p className="locked-description"><Icon name="lock" size={15}/>本人首次进入下界后，即可兑换弓箭与剑。</p>}
       </>}
      </div>
      <button className={`enchant-tab ${tab==='magic'?'selected':''}`} onClick={()=>setTab(tab==='magic'?'bag':'magic')}><Icon name="spark" size={17}/><span>附魔与武器</span>{hasNether||hasEnd?<span className="small-tag">已解锁</span>:<Icon name="lock" size={14}/>}</button>
     </section>
    </aside>}
   </div>
   <div className="mc-scene-controls"><button onClick={()=>setLogsOpen(x=>!x)}><Icon name="book" size={14}/>记录</button><button onClick={()=>setAchievementsOpen(true)}><Icon name="trophy" size={14}/>成就</button><button onClick={()=>void openHistory()}>结算档案</button><a href="/downloads/deep-delvers-source.zip" download><Icon name="download" size={14}/>源码</a></div>
   <button className={`mc-drawer-toggle ${bagOpen?'is-open':''}`} onClick={()=>setBagOpen(x=>!x)} aria-expanded={bagOpen}><MinecraftTexture kind="chest" size={29}/><span>{bagOpen?'收起物资':'背包 / 合成 / 交易'}</span><kbd>E</kbd></button>
  </main>
  <EncounterCorners sound={sound} monsters={encounterMonsters} armed={active&&!!self?.weapon} pending={pending?.type==='attack'?pending.monsterId:pending?.type==='dragon'?'dragon':null} onAttack={attackMonster} onRetreat={()=>setRoutesOpen(true)}/>
  <div className="fuse-event-lanes">{(['left','right'] as const).map((side,index)=><div className={`fuse-event-lane fuse-lane-${side}`} key={side}>{explosionEvents.filter(e=>e.type==='creeper').filter((_,i)=>i%2===index).map((event:Obj)=><CreeperFuse key={event.id} id={event.id} kind={event.type} startedAt={event.startedAt} explodeAt={event.explodeAt} outcome={event.status} resolvedAt={event.resolvedAt} now={Date.now()+serverOffset} side={side} armed={!!self?.weapon} disabled={!!pending||!active} hp={event.hp} maxHp={event.maxHp} targetsSelf={event.targetsSelf} lossSelf={event.lossSelf} sound={sound} onFuseEnd={()=>void poll(room)} onAttack={()=>{if(active&&self?.weapon)void send({type:'attack',targetId:event.id});}}/>)}</div>)}</div>
  {self?.settlementPending&&<div className="settlement-pending" role="status"><Icon name="clock" size={17}/><span>引信清算中 · {self.settlementPending.reason}。{Math.max(0,Math.ceil((self.settlementPending.readyAt-now)/1000))}s</span></div>}
  <div className="public-announcements" aria-live="polite">{announcements.slice(-1).map(a=><div key={a.id}><MinecraftTexture kind="pearl" size={18}/><span>{a.text}</span></div>)}</div>
  <div className="toast-stack personal-notices" aria-live="polite">{toasts.map(t=><div className={`toast ${t.kind}`} key={t.id}><Icon name={t.kind==='error'?'warning':t.kind==='success'?'check':t.kind==='mine'?'pick':'info'} size={18}/><span>{t.text}</span><button onClick={()=>setToasts(old=>old.filter(x=>x.id!==t.id))} aria-label="关闭提示"><Icon name="close" size={14}/></button></div>)}</div>
  {world.previousRound&&!self&&<div className="round-notice"><Icon name="flag" size={17}/><span>新局已开启，上一局已自动结算。</span><button onClick={()=>void openHistory()}>查看档案</button></div>}
  {welcome&&!self&&<Modal title="进入共享矿洞" onClose={()=>setWelcome(false)} className="welcome-modal"><div className="welcome-mining-tools"><MinecraftTexture kind="stone" asBlock size={54}/><MinecraftTexture kind="wood_pickaxe" size={62}/><MinecraftTexture kind="torch" size={45}/></div><h2>进入共享矿洞</h2><p>用镐子开采，用火把判断危险。<br/>先看原版素材、亲手试挖，再开始正式矿局。</p><button className="mc-button full welcome-practice" onClick={()=>{setWelcome(false);setPracticeOpen(true);}}><MinecraftTexture kind="iron_pickaxe" size={23}/>素材与操作练习</button><form onSubmit={e=>{e.preventDefault();const target=safeRoom(roomInput);if(!/^[a-z0-9][a-z0-9-]{2,23}$/.test(target)){addToast('房间代码为 3—24 位英文、数字或短横线。','error');return;}void send({type:'join',name:name.trim()},{room:target});}}><label>矿工昵称<input autoFocus placeholder="2—16 个字符" minLength={2} maxLength={16} required value={name} onChange={e=>setName(e.target.value)} autoComplete="nickname"/></label><label>矿局代码<span className="label-hint">与朋友输入相同代码即可同场</span><input value={roomInput} onChange={e=>setRoomInput(safeRoom(e.target.value))} minLength={3} maxLength={24} required pattern="[a-z0-9][a-z0-9-]{2,23}"/></label>{error&&<p className="form-error">{error}</p>}<button className="primary full start-button" disabled={!!pending||connection==='connecting'} type="submit"><Icon name="pick" size={20}/>{pending?'正在进入矿洞…':'准备好了，开始下矿'}</button></form><button className="welcome-spectate" onClick={()=>setWelcome(false)}>先看看这座矿洞</button><div className="welcome-note"><Icon name="info" size={13}/><span>绿宝石为游戏内计分，不涉及真实货币。</span></div></Modal>}
  {historyOpen&&<HistoryModal rounds={historyRounds} world={world} self={self} room={room} loading={historyLoading} onRetry={()=>void openHistory()} onClose={()=>setHistoryOpen(false)}/>}
  {help&&<Rulebook state={state} onClose={()=>setHelp(false)} onPractice={()=>{setHelp(false);setPracticeOpen(true);}}/>}
  {practiceOpen&&<PracticeMine onClose={()=>setPracticeOpen(false)}/>}
  {confirm&&<Modal title={confirm.title} onClose={()=>setConfirm(null)} className="confirm-modal"><div className={`modal-symbol ${confirm.danger?'danger':''}`}><Icon name={confirm.danger?'warning':confirm.action.type==='portal'?'portal':confirm.action.type==='settle'?'gem':'compass'} size={30}/></div><h2>{confirm.title}</h2><p>{confirm.body}</p><div className="modal-actions"><button className="secondary" onClick={()=>setConfirm(null)}>再想一下</button><button className={confirm.danger?'danger-button':'primary'} onClick={()=>{const action=confirm.action;setConfirm(null);void send(action);}}>{confirm.button||'确认'}</button></div>{(confirm.action.type==='mine'||confirm.action.type==='use_item'&&confirm.action.item?.endsWith('_pickaxe'))&&<button className="text-button full" onClick={()=>{setConfirm(null);dispatch({type:'settle'});}}>安全结算当前 {money(self?.balance)} 绿宝石</button>}</Modal>}
  {achievementsOpen&&<Modal title="矿洞成就" onClose={()=>setAchievementsOpen(false)} className="achievements-modal"><span className="eyebrow">FIRST FOOTPRINTS</span><h2>把名字留在矿洞里。</h2><p>本局首个达成者，获得额外的绿宝石奖励。</p><div className="achievements-grid">{personalAchievements.length?personalAchievements.map((a:Obj,i:number)=><div className={`achievement-card ${a.awarded?'claimed':''}`} key={a.id||i}><Icon name={a.id?.includes('dragon')?'sword':a.id?.includes('level')?'spark':a.id?.includes('deep')?'pick':'trophy'} size={28}/><h3>{a.name||a.title}</h3><p>{a.description}</p><strong><Sprite item="emerald" size={15}/>{money(a.reward||a.amount)}</strong><small>{a.awarded?.playerName||'等待第一位探索者'}</small></div>):<div className="empty-state"><Icon name="trophy" size={32}/><p>连接矿局后显示成就。</p></div>}</div></Modal>}
  {rankOpen&&<Modal title="本局排行榜" onClose={()=>setRankOpen(false)} className="ranking-modal"><span className="eyebrow">THE EMERALD LEDGER</span><h2>每一颗绿宝石，都算数。</h2><p>{leaders.length} 位矿工参与 · {world.playersOnline||0} 人在线</p><button className="text-button history-open" onClick={()=>{setRankOpen(false);void openHistory();}}><Icon name="book" size={16}/>查看结算档案</button><div className="full-rankings"><div className="full-rank-head"><span>排名 / 矿工</span><span>等级</span><span>状态</span><span>绿宝石</span></div>{leaders.map((p:Obj,i:number)=><div className={`full-rank-row ${p.id===self?.id?'is-you':''}`} key={p.id}><span><b>{String(i+1).padStart(2,'0')}</b>{p.name}{p.id===self?.id&&<i>你</i>}</span><span>LV.{p.level||0}</span><span>{p.status==='active'?'探险中':'已结算'}</span><strong>{money(p.balance)}</strong></div>)}</div></Modal>}
  {settingsOpen&&<Modal title="矿局与设置" onClose={()=>setSettingsOpen(false)} className="settings-modal"><span className="eyebrow">EXPEDITION SETTINGS</span><h2>矿局与设置</h2><div className="settings-row"><span>当前房间</span><b>{room}</b></div><div className="settings-row"><span>本局编号</span><small>{world.id||'连接中'}</small></div><div className="settings-row"><span>音效</span><button className="secondary" onClick={()=>{setSound(!sound);if(sound)stopMinecraftSounds();if(!sound){unlockMinecraftAudio();playMinecraftSound('mine');}try{localStorage.setItem('dd-sound',sound?'0':'1');}catch{}}}>{sound?'已开启':'已关闭'}</button></div><div className="sound-mixer" aria-label="音量设置">{([['master','总音量'],['ambient','环境声'],['effects','动作音效']] as const).map(([key,title])=><label key={key}><span>{title}</span><input type="range" min="0" max="100" value={Math.round(soundVolumes[key]*100)} onChange={e=>setSoundVolumes(old=>({...old,[key]:Number(e.target.value)/100}))} aria-label={title}/><output>{Math.round(soundVolumes[key]*100)}%</output></label>)}</div><p className="section-intro">公共矿局代码为 world。朋友使用同一房间代码即可一起探索。切换房间不会提前结算原房间中的角色，24 小时规则仍然生效。</p><form onSubmit={e=>{e.preventDefault();const r=safeRoom(roomInput);if(r.length<3)return;setState(null);stateRef.current=null;lastRoom.current=r;lastVersion.current=-1;setRoom(r);setSettingsOpen(false);setWelcome(true);try{localStorage.setItem('dd-room',r);}catch{}}}><label>前往其他矿局<input value={roomInput} onChange={e=>setRoomInput(safeRoom(e.target.value))} minLength={3} maxLength={24} pattern="[a-z0-9][a-z0-9-]{2,23}" required/></label><button className="primary full" type="submit">连接此矿局</button></form><button className="text-button full history-open" onClick={()=>{setSettingsOpen(false);void openHistory();}}><Icon name="book" size={17}/>本矿局结算档案</button><a className="download-card" href="/downloads/deep-delvers-source.zip" download><Icon name="download" size={22}/><span><b>下载完整源代码</b><small>前端 · 服务端 · 规则 · 自动测试</small></span></a></Modal>}
  {resultOpen&&<Modal title="探险结算" onClose={()=>setResultOpen(false)} className="result-modal"><div className="result-crest"><Sprite item="emerald" size={48}/></div><span className="eyebrow">YOUR EXPEDITION, REMEMBERED</span><h2>这一趟，值得。</h2><p>{settlement?.reason||self?.settlementReason||world.endReason||'你的探险已结算。收益已记录，本局物资清空。'}</p><div className="settlement-amount"><span>绿宝石结算</span><strong>{money(settlement?.amount??settlement?.balance??self?.settledBalance??self?.balance)}</strong></div><div className="settlement-reward"><span>奖励值</span><strong>{settlement?.payoutStatus==='final'?money(settlement.rewardPoints):settlement?.payoutStatus==='no_qualifying_mines'?'未达参与条件':settlement?.payoutStatus==='zero_median'?'中位数为零':'本局结束后核定'}</strong><small>{settlement?.monthlyPassEligible?'已达到 200 奖励值月卡兑换资格；兑换服务尚未接入。':'有效参与需至少开采 10 格；奖励值在全局结束后统一核定。'}</small></div><div className="settlement-stats"><div><b>{self?.mined||settlement?.mined||0}</b><span>开采方块</span></div><div><b>{settlement?.level??self?.level??0}</b><span>矿工等级</span></div></div><p className="section-intro">奖励记入结算档案。本局工具与背包归零；等待新局，或去另一座矿区重新启程。</p><button className="primary full" onClick={()=>{setResultOpen(false);setSettingsOpen(true);}}>选择新的矿局</button><button className="text-button full" onClick={()=>{setResultOpen(false);void openHistory();}}>查看结算档案</button></Modal>}
 </div>;
}
