'use client';
import {useEffect,useMemo,useState} from 'react';
import Link from 'next/link';
import {useSearchParams} from 'next/navigation';
import {useAudio} from '../audio/SoundProvider';
import {MinecraftEntity,MinecraftTexture} from './MinecraftVisuals';
import {MiningTileVisual} from './MiningTileVisual';
import {SceneFloor,StructureBackdrop,STRUCTURE_GUIDE,sceneDescription} from './StructureScene';
import {playMinecraftSound,startMinecraftAmbience,type MinecraftSound} from './MinecraftAudio';
import {setExpeditionScene} from '../../lib/audio-manager';
import {regionMusicScene} from '../../game/audio-scene.mjs';
import {label} from './Icons';
import {createStructureScene,STRUCTURE_TOUR_IDS} from '../../game/structures.mjs';

/** The tour uses the exact deterministic architecture factory used by the server. */
export function StructureTour({sound=false}:{sound?:boolean}){
 const audio=useAudio(),searchParams=useSearchParams();
 const [visible,setVisible]=useState(true);
 useEffect(()=>{const update=()=>setVisible(document.visibilityState!=='hidden');update();document.addEventListener('visibilitychange',update);return()=>document.removeEventListener('visibilitychange',update);},[]);
 const [structure,setStructure]=useState('trial_chamber'),[seed,setSeed]=useState(250519),[dug,setDug]=useState<Record<string,string>>({}),[torches,setTorches]=useState<string[]>([]),[harvested,setHarvested]=useState<Record<string,number>>({}),[time,setTime]=useState(0),[mode,setMode]=useState('mine'),[showMobs,setShowMobs]=useState(false),[eyes,setEyes]=useState(0),[message,setMessage]=useState('选择一处结构。完整建筑会保留，未开采的普通方块可以试挖。');
 const info=STRUCTURE_GUIDE[structure],scenes=useMemo(()=>new Map<string,Record<string,any>>(createStructureScene(structure,10,0,seed).map((t:any)=>[`${t.x},${t.y}`,t.scene])),[structure,seed]);
 useEffect(()=>{setExpeditionScene(regionMusicScene({structure:{id:structure}}));if(sound&&audio.wanted&&visible)return startMinecraftAmbience(({mineshaft:'mine',amethyst_geode:'geode',trial_chamber:'trial',ancient_city:'ancient',stronghold:'stronghold'} as Record<string,string>)[structure]||'cave',seed,{regionId:`tour:${structure}:${seed}`,structure});},[structure,seed,sound,audio.wanted,visible]);
 function cue(kind:MinecraftSound,volume=.3){if(sound)playMinecraftSound(kind,{volume,material:info.material});}
 function select(id:string,another=false){
  if(another){
   const current=JSON.stringify(createStructureScene(id,10,0,seed));let next=seed;
   // Skip equivalent transforms so this control always reveals another layout.
   for(let attempt=0;attempt<32;attempt++){next=(Math.imul(next,1664525)+1013904223)>>>0||1;if(JSON.stringify(createStructureScene(id,10,0,next))!==current)break;}
   setSeed(next);
  }
  setStructure(id);setDug({});setTorches([]);setHarvested({});setTime(0);setMode('mine');setEyes(0);setShowMobs(false);
  setMessage(another?'走进另一处同类遗迹：走廊、转角和房间重新展开。试挖、火把和收获状态已重置。':'建筑场景不会被采走。试挖普通方块，或在允许的场景格上插一支火把。');
  if(sound)playMinecraftSound(id==='mineshaft'?'minecart':id==='amethyst_geode'?'crystal':id==='trial_chamber'?'trial':'cave',{volume:.18});
 }
 const requestedStructure=searchParams.get('structure');
 useEffect(()=>{if(requestedStructure&&STRUCTURE_GUIDE[requestedStructure])select(requestedStructure);},[requestedStructure]);
 function click(x:number,y:number){const key=`${x},${y}`,scene=scenes.get(key) as Record<string,any>|undefined;
  if(mode==='torch'){if(scene&&!scene.allowsTools){setMessage('这处建筑受保护，不能覆盖或放置物品。');return;}if(!scene&&!dug[key]){setMessage('先挖开普通方块，或者把火把放在已开放的轨道与步道上。');return;}if(torches.includes(key)){setMessage('火把已经放在这里。');return;}setTorches(v=>[...v,key]);cue('torch');setMessage(scene?'火把已放置。底下的建筑与铁轨依然清晰可见。':'火把留下颜色，领取过的物品图像被上层火把覆盖。');return;}
  if(scene?.renewable){if((harvested[key]||0)>time){setMessage('母岩没有被破坏。晶簇正在重新生长，正式矿局等待 180 秒。');return;}setHarvested(v=>({...v,[key]:time+180000}));cue('amethyst');setMessage('晶簇已收获，紫水晶母岩原位保留。试玩可快进三分钟，观察下一轮生长。');return;}
  if(scene?.kind==='enchanting_table'){cue('enchant');setMessage('公共附魔台：本人进入末地后可使用。主世界仅要塞图书馆提供此服务。');return;}
  if(scene?.kind==='end_portal'){if(eyes<12){setMessage('门框等待十二颗末影之眼。正式矿局中，末影之眼只能在下界共同收集。');return;}cue('portal');setMessage('末地门已点亮。正式矿局由贡献末影之眼最多的矿工获得铸建者成就。');return;}
  if(scene){setMessage(sceneDescription(scene,time));return;}
  if(dug[key]){setMessage(`${label(dug[key])} · 已被拿走。`);return;}
  const result=info.loot[(x+y*10)%info.loot.length],ordinary=structure==='trail_ruins'?'stick':result;
  setDug(v=>({...v,[key]:ordinary}));cue('mine');setMessage(structure==='trail_ruins'?`木棍已收下，同时发现${label(result)}。功能物资不占据单独矿格。`:`${label(ordinary)}已收下。结构中的矿物分布会突出这里的特色资源。`);
 }
 return <section className="structure-tour" aria-label="特殊结构实景试玩"><nav className="structure-tour-picker" aria-label="选择特色结构">{STRUCTURE_TOUR_IDS.map((id:string)=><button key={id} aria-pressed={structure===id} onClick={()=>select(id)} aria-label={`参观${STRUCTURE_GUIDE[id].name}`}><MinecraftTexture kind={STRUCTURE_GUIDE[id].material} asBlock size={32}/><span>{STRUCTURE_GUIDE[id].name}</span></button>)}</nav><div className="structure-tour-layout"><div><div className={`structure-tour-board-wrap structure-${structure}`}><StructureBackdrop structure={structure}/><div key={`${structure}-${seed}`} className="structure-tour-board" role="group" aria-label={`${info.name}完整区域试玩`}>{Array.from({length:100},(_,i)=>{const x=i%10,y=Math.floor(i/10),key=`${x},${y}`,baseScene=scenes.get(key) as Record<string,any>|undefined,scene:Record<string,any>|undefined=baseScene?{...baseScene,...(baseScene.renewable?{readyAt:harvested[key]||0,ready:!(harvested[key]>time)}:{})}:undefined;const claimed=dug[key],torch=torches.includes(key),description=scene?sceneDescription(scene,time):claimed?`${label(claimed)} · 已被拿走`:label(info.material);return <button className={`structure-tour-cell ${scene?'scene-cell':''}`} key={key} title={description} aria-label={`${info.name} ${x+1},${y+1} · ${description}`} onClick={()=>click(x,y)} data-scene-kind={scene?.kind||'ordinary'}>{scene?<SceneFloor scene={scene} now={time} portalActive={eyes===12}/>:<MiningTileVisual material={info.material} dug={!!claimed} resultKind={claimed} obscured={torch}/>} {torch&&<span className="tile-standing-torch"><MinecraftTexture kind="torch" size="100%"/></span>}</button>;})}</div></div><div className="structure-tour-tools"><button className={mode==='mine'?'selected':''} onClick={()=>setMode('mine')}><MinecraftTexture kind="diamond_pickaxe" size={23}/>试挖 / 交互</button><button className={mode==='torch'?'selected':''} onClick={()=>setMode('torch')}><MinecraftTexture kind="torch" size={23}/>放置火把</button><button onClick={()=>select(structure)}>恢复当前结构</button><button className="tour-variant-button" onClick={()=>select(structure,true)}>另一处同类遗迹</button></div><p className="structure-tour-caption">独立试玩 · 与正式矿局共用建筑布局与素材 · 不更改正式资产</p></div><aside className="structure-tour-copy"><small>{info.depth} · SPECIAL DISCOVERY</small><h3>{info.name}</h3><p>{info.text}</p>{structure==='mineshaft'&&<Link className="tour-cargo-link" href="/guide?lesson=cargo">练习装货、弯道行驶与卸货</Link>}<div className="structure-tour-loot">{info.loot.map(id=><span key={id}><MinecraftTexture kind={id} size={25}/>{label(id)}</span>)}</div>{structure==='amethyst_geode'&&<button className="secondary tour-clock" onClick={()=>{setTime(t=>t+180000);cue('crystal');setMessage('已在独立试玩中快进 180 秒：晶簇重新成熟，母岩始终保持原位。');}}>试玩快进三分钟</button>}{structure==='stronghold'&&<><div className="tour-gate">{Array.from({length:12},(_,i)=><i className={i<eyes?'':'empty'} key={i}/>)}</div><button className="secondary tour-clock" onClick={()=>{setEyes(12);cue('eye');setMessage('试玩已补齐十二颗末影之眼。找到门房中央的暗色入口，点击查看开启效果。');}}>试玩填入十二颗末影之眼</button></>}{!!info.mobs.length&&<><button className="secondary tour-clock" aria-pressed={showMobs} onClick={()=>{setShowMobs(v=>!v);if(!showMobs)cue(structure==='trial_chamber'?'breeze':'sculk',.22);}}>{showMobs?'收起当地生物预览':'预览等级解锁后的当地生物'}</button>{showMobs&&<div className="structure-tour-mobs">{info.mobs.slice(0,3).map(type=><div key={type}><MinecraftEntity type={type} width={110} height={135}/><small>{label(type)}</small></div>)}</div>}</>}<div className="structure-tour-message" role="status">{message}</div></aside></div></section>;
}
