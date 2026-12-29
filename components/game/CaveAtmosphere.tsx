'use client';
import {useEffect,useMemo,useState,type CSSProperties} from 'react';
import {MinecraftTexture} from './MinecraftVisuals';
import {setMinecraftVolume,startMinecraftAmbience,stopMinecraftSounds} from './MinecraftAudio';
import {regionScenery} from '../../game/region-scenery.mjs';

type Region=Record<string,any>;
const hash=(value:string)=>[...value].reduce((n,c)=>Math.imul(n^c.charCodeAt(0),16777619)>>>0,2166136261);
function themeFor(region?:Region){
 const key=regionScenery(region).key;
 return ({mineshaft:'mine',amethyst_geode:'geode',trial_chamber:'trial',ancient_city:'ancient',trail_ruins:'trail'} as Record<string,string>)[key]||key;
}
const THEMES:Record<string,{material:string,light:string,shadow:string,particle:string}>={
 cave:{material:'stone',light:'#b9ac7b',shadow:'#111919',particle:'#d6cf9d'},
 surface:{material:'dirt',light:'#c1b187',shadow:'#262820',particle:'#e0d7ac'},
 sand:{material:'sandstone',light:'#d2b374',shadow:'#29261d',particle:'#ebdcb5'},
 mesa:{material:'terracotta',light:'#d2986b',shadow:'#34241f',particle:'#e9bc92'},
 trail:{material:'terracotta',light:'#c8a076',shadow:'#302a21',particle:'#f0cea0'},
 dungeon:{material:'mossy_cobblestone',light:'#a6b783',shadow:'#1a271f',particle:'#d1d6a0'},
 deep:{material:'deepslate',light:'#7d9ab6',shadow:'#080e18',particle:'#aec3d0'},
 mine:{material:'oak_planks',light:'#ca934b',shadow:'#20170f',particle:'#f4cb83'},
 lush:{material:'moss',light:'#86bf84',shadow:'#09271e',particle:'#b5ecc0'},
 dripstone:{material:'dripstone',light:'#a0bcd1',shadow:'#122029',particle:'#c1e4ef'},
 geode:{material:'amethyst_block',light:'#b28dec',shadow:'#241c3a',particle:'#ebc7ff'},
 trial:{material:'tuff',light:'#75c2af',shadow:'#112c26',particle:'#b5ecd7'},
 stronghold:{material:'stone_bricks',light:'#8ca5c0',shadow:'#141f30',particle:'#b8c0e3'},
 ancient:{material:'sculk',light:'#55b6b8',shadow:'#031e25',particle:'#77e9e1'},
 nether:{material:'netherrack',light:'#ef8b51',shadow:'#3b1418',particle:'#ffc768'},
 warped:{material:'warped',light:'#58d3ba',shadow:'#062b2c',particle:'#8af0d6'},
 crimson:{material:'crimson',light:'#ee8098',shadow:'#381221',particle:'#ffa1ad'},
 soul:{material:'soul_sand',light:'#70bbc8',shadow:'#122129',particle:'#aac9d2'},
 basalt:{material:'basalt',light:'#c38970',shadow:'#16151f',particle:'#b8b2bb'},
 end:{material:'endstone',light:'#c69ee4',shadow:'#17112b',particle:'#d2a2ff'}
};

/** Visible depth layers and a soundscape follow the actual explored region.
 * Decoration cannot intercept board or camera input. */
export function CaveAtmosphere({region,sound=false,volume}:{region?:Region,sound?:boolean,volume?:number}){
 const theme=themeFor(region),seed=hash(String(region?.layoutSeed||region?.id||'arrival')),palette=THEMES[theme],scenery=regionScenery(region);
 const [visible,setVisible]=useState(true);
 const tiles=Array.isArray(region?.tiles)?region.tiles:[],carts=Array.isArray(region?.carts)?region.carts:[];
 const water=tiles.some((tile:Region)=>tile.revealed?.kind==='water'||tile.fluid==='water'||tile.fluid?.kind==='water');
 const lava=tiles.some((tile:Region)=>!!tile.lava||tile.revealed?.kind==='lava'||tile.fluid==='lava'||tile.fluid?.kind==='lava');
 const movingCart=carts.some((cart:Region)=>cart.moving);
 const overworld=region?.dimension==='overworld';
 const surface=overworld&&region?.depth===0;
 const vein=region?.stratum==='deep'?'redstone':'iron';
 useEffect(()=>{const update=()=>{const showing=document.visibilityState!=='hidden';setVisible(showing);if(!showing)stopMinecraftSounds();};update();document.addEventListener('visibilitychange',update);return()=>document.removeEventListener('visibilitychange',update);},[]);
 useEffect(()=>{if(volume!==undefined)setMinecraftVolume(volume);},[volume]);
 useEffect(()=>{
  if(!sound||!visible||!region?.id)return;
  return startMinecraftAmbience(theme,seed,{regionId:region.id,dimension:region.dimension,biome:region.biome?.id,structure:region.structure?.id,water,lava,movingCart,locked:!!region.locked});
 },[theme,seed,sound,visible,region?.id,region?.dimension,region?.biome?.id,region?.structure?.id,region?.locked,water,lava,movingCart]);
 const details=useMemo(()=>Array.from({length:18},(_,i)=>{const n=hash(`${seed}:${i}`);return {left:n%100,top:(n>>>8)%100,delay:-((n>>>12)%100)/7,duration:14+(n>>>18)%20,scale:.7+(n%11)/10};}),[seed]);
 return <div className={`cave-atmosphere cave-atmosphere-v25 cave-theme-${theme} ${visible?'':'atmosphere-paused'}`} aria-hidden="true" style={{'--cave-light':palette.light,'--cave-shadow':palette.shadow,'--cave-particle':palette.particle,'--cave-offset':`${seed%70}%`,'--cave-rock-texture':`url("/assets/minecraft/blocks/${scenery.texture}")`} as CSSProperties}>
  {surface&&<div className="cave-night-mouth"><span className="cave-moon"/>{details.slice(0,14).map((d,i)=><i key={i} style={{left:d.left+'%',top:d.top+'%'}}/>)}</div>}
  <div className="cave-distance"><i/><i/><i/></div>
  <div className="cave-lit-haze"/>
  <div className="cave-light-shafts"><i/><i/><i/></div>
  <div className="cave-ridge cave-ridge-left"/>
  <div className="cave-ridge cave-ridge-right"/>
  <div className="cave-ceiling">{Array.from({length:9},(_,i)=><i key={i} style={{left:`${i*12+(seed+i)%6}%`,height:`${40+(seed*(i+3)%85)}px`,width:`${22+(seed+i*7)%31}px`} as CSSProperties}/>)}</div>
  {overworld&&<div className="cave-excavation" data-stratum={region?.stratum}>
   <div className="cave-strata-wall left"/><div className="cave-strata-wall right"/>
   <div className="cave-abandoned-shaft"><i/><i/><i/><span><MinecraftTexture kind="torch" size="100%"/></span></div>
   <div className="cave-work-ledge"><MinecraftTexture kind="chest" size="100%"/><MinecraftTexture kind="iron_pickaxe" size="100%"/><i/></div>
   <div className="cave-exposed-vein">{[0,1,2,3].map(i=><MinecraftTexture kind={i===2?'coal':vein} asBlock size="100%" key={i}/>)}</div>
  </div>}
  {theme==='lush'&&<div className="atmosphere-vines">{Array.from({length:8},(_,i)=><i key={i} style={{left:`${i<4?i*5:100-(i-3)*5}%`,height:`${100+(seed+i*41)%190}px`}}/>)}</div>}
  {theme==='geode'&&<div className="atmosphere-crystals">{Array.from({length:6},(_,i)=><MinecraftTexture key={i} kind="amethyst_cluster" size={80+(i%3)*24} style={{left:i%2?undefined:`${3+i*2}%`,right:i%2?`${3+(i-1)*2}%`:undefined,bottom:`${12+(i%3)*22}%`,transform:`rotate(${i%2?-1:1}deg)`}}/>)}</div>}
  {['nether','crimson','basalt'].includes(theme)&&<><div className="atmosphere-lava-fall left"/><div className="atmosphere-lava-fall right"/><div className="atmosphere-lava-bed"/></>}
  {theme==='end'&&<div className="atmosphere-end-islands"><i/><i/><i/></div>}
  <div className="atmosphere-particles">{details.map((d,i)=><i key={i} style={{left:`${d.left}%`,top:`${d.top}%`,animationDelay:`${d.delay}s`,animationDuration:`${d.duration}s`,'--particle-scale':d.scale} as CSSProperties}/>)}</div>
  {(water||theme==='dripstone'||theme==='lush')&&<div className="atmosphere-drops">{details.slice(0,7).map((d,i)=><i key={i} style={{left:`${i%2?82+d.left*.15:d.left*.16}%`,animationDelay:`${d.delay}s`,animationDuration:`${3+i*.8}s`}}/>)}</div>}
  <div className="cave-ground-fog"/>
  <div className="cave-vignette"/>
 </div>;
}
