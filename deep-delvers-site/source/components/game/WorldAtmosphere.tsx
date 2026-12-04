'use client';
import {useEffect,useMemo,type CSSProperties} from 'react';
import {MinecraftTexture} from './MinecraftVisuals';
import {setMinecraftAmbience,type MinecraftAmbience} from './MinecraftAudio';
import '../../app/atmosphere.css';

type Region=Record<string,any>;
function randomSequence(seed:string,count:number){let n=2166136261;for(const char of seed){n^=char.charCodeAt(0);n=Math.imul(n,16777619);}return Array.from({length:count},()=>{n=(Math.imul(n,1664525)+1013904223)>>>0;return n/4294967296;});}
function themeOf(region?:Region){
 if(region?.dimension==='end')return 'end';
 if(region?.dimension==='nether')return region.biome?.id==='warped_forest'?'warped':region.biome?.id==='soul_sand_valley'?'soul':region.biome?.id==='basalt_deltas'?'basalt':region.biome?.id==='crimson_forest'?'crimson':'nether';
 if(region?.structure?.id==='amethyst_geode')return 'geode';
 if(region?.structure?.id==='mineshaft')return 'mineshaft';
 if(region?.biome?.id==='deep_dark'||region?.structure?.id==='ancient_city')return 'sculk';
 if(region?.biome?.id==='lush_caves')return 'lush';
 if(region?.biome?.id==='dripstone_caves')return 'dripstone';
 if(region?.structure?.id==='trial_chamber')return 'trial';
 if(region?.structure?.id==='stronghold')return 'stronghold';
 return (region?.depth||0)>1?'deep':'cave';
}
/** The world background is decorative only; it neither covers input nor reveals hidden loot. */
export function WorldAtmosphere({region,sound=false}:{region?:Region;sound?:boolean}){
 const theme=themeOf(region),seed=String(region?.layoutSeed||region?.id||'cavern'),values=useMemo(()=>randomSequence(seed,100),[seed]);
 const tiles=Array.isArray(region?.tiles)?region.tiles:[],carts=Array.isArray(region?.carts)?region.carts:Array.isArray(region?.minecarts)?region.minecarts:[];
 const water=tiles.some((tile:Region)=>tile.revealed?.kind==='water'||tile.fluid==='water'),lava=tiles.some((tile:Region)=>!!tile.lava||tile.revealed?.kind==='lava'),movingCart=carts.some((cart:Region)=>cart.moving);
 useEffect(()=>{
  if(!sound||!region?.id){setMinecraftAmbience(null);return;}
  const profile:MinecraftAmbience={regionId:region.id,dimension:region.dimension,biome:region.biome?.id,structure:region.structure?.id,water,lava,movingCart,locked:!!region.locked};
  const update=()=>setMinecraftAmbience(document.visibilityState==='hidden'?null:profile);update();document.addEventListener('visibilitychange',update);
  return()=>{document.removeEventListener('visibilitychange',update);setMinecraftAmbience(null);};
 },[sound,region?.id,region?.dimension,region?.biome?.id,region?.structure?.id,region?.locked,water,lava,movingCart]);
 const material=theme==='geode'?'amethyst_block':theme==='end'?'endstone':theme==='mineshaft'?'oak_log':theme==='trial'?'tuff':theme==='stronghold'?'stone_bricks':region?.material||'stone';
 return <div className={'cave-atmosphere expedition-atmosphere atmosphere-'+theme} data-atmosphere={theme} aria-hidden="true" style={{'--cavern-shift':(values[0]*20-10)+'%'} as CSSProperties}>
  <div className="cavern-distance"><i/><i/><i/></div>
  <div className="cavern-light-shafts"><i/><i/><i/></div>
  <div className="cavern-floor"><i/><i/><i/></div>
  <div className="cavern-arches">{Array.from({length:6},(_,i)=><span key={i} style={{'--shape-x':(i<3?i*7-9:86+(i-3)*9)+'%','--shape-height':(30+values[i+1]*34)+'%','--shape-width':(8+values[i+8]*9)+'%','--shape-turn':(values[i+15]*12-6)+'deg'} as CSSProperties}><MinecraftTexture kind={material} asBlock size="100%"/></span>)}</div>
  <div className="cavern-canopy">{Array.from({length:13},(_,i)=><span key={i} style={{left:(i*8.4-2)+'%',height:(7+values[i+22]*18)+'%',width:(5+values[i+35]*7)+'%','--drip-delay':(-values[i+22]*12)+'s'} as CSSProperties}><MinecraftTexture kind={material} asBlock size="100%"/><i/></span>)}</div>
  <div className="cavern-motes">{Array.from({length:20},(_,i)=><i key={i} style={{left:(values[i+48]*100)+'%',top:(15+values[i+28]*78)+'%',width:(2+Math.floor(values[i+58]*3))+'px',height:(2+Math.floor(values[i+58]*3))+'px','--mote-time':(9+values[i+64]*13)+'s','--mote-delay':(-values[i+69]*22)+'s','--mote-drift':(values[i+30]*70-35)+'px'} as CSSProperties}/>)}</div>
  <div className="cavern-mist"><i/><i/></div>
  {!['end','sculk','soul','warped'].includes(theme)&&<><div className="cavern-lantern cavern-lantern-left"><MinecraftTexture kind="torch" size="100%"/><i/></div><div className="cavern-lantern cavern-lantern-right"><MinecraftTexture kind="torch" size="100%"/><i/></div></>}
  <div className="cavern-vignette"/>
 </div>;
}
