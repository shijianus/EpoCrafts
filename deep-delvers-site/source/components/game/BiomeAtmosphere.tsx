'use client';
import {type CSSProperties} from 'react';
import '../../app/biome-atmosphere.css';

type Region=Record<string,any>;
const THEMES:Record<string,{deep:string,mid:string,accent:string,glow:string}>={
 stone:{deep:'#071214',mid:'#263b3b',accent:'#a3c9b0',glow:'#89c9b228'},
 lush:{deep:'#051916',mid:'#285243',accent:'#9cdda5',glow:'#81db9445'},
 dripstone:{deep:'#111820',mid:'#41515d',accent:'#b8cfdd',glow:'#8dbed145'},
 mineshaft:{deep:'#16150f',mid:'#58472a',accent:'#e3bb70',glow:'#dcaa5140'},
 trial:{deep:'#081b1d',mid:'#2d5752',accent:'#b9dbc5',glow:'#55c7b638'},
 stronghold:{deep:'#0c151b',mid:'#3d4353',accent:'#a7b7ca',glow:'#91a7d13a'},
 geode:{deep:'#141029',mid:'#4e3f6b',accent:'#d6b8f6',glow:'#bd8de650'},
 ancient:{deep:'#031315',mid:'#11413f',accent:'#82d0c5',glow:'#4cb8a540'},
 ruins:{deep:'#201915',mid:'#64503e',accent:'#e6bf8f',glow:'#d9a75538'},
 nether:{deep:'#210a0d',mid:'#65251c',accent:'#ffb56f',glow:'#ff652651'},
 warped:{deep:'#051e25',mid:'#175352',accent:'#9ae4d3',glow:'#4ddbc84b'},
 soul:{deep:'#16172a',mid:'#354658',accent:'#9bd7ee',glow:'#63bdda38'},
 basalt:{deep:'#14121b',mid:'#3b3034',accent:'#e7a482',glow:'#f5753945'},
 end:{deep:'#0c0b20',mid:'#28233f',accent:'#d8c5fc',glow:'#baa0ed3e'},
};
export function atmosphereTheme(region?:Region){
 if(region?.dimension==='end')return 'end';const biome=region?.biome?.id,structure=region?.structure?.id;
 if(region?.dimension==='nether')return biome==='warped_forest'?'warped':biome==='soul_sand_valley'?'soul':biome==='basalt_deltas'?'basalt':'nether';
 return ({mineshaft:'mineshaft',trial_chamber:'trial',stronghold:'stronghold',amethyst_geode:'geode',ancient_city:'ancient',trail_ruins:'ruins',dungeon:'stronghold'} as Record<string,string>)[structure]||({lush_caves:'lush',dripstone_caves:'dripstone',deep_dark:'ancient'} as Record<string,string>)[biome]||'stone';
}
/** Peripheral depth, weather and light. The board and all hit targets stay unobscured. */
export function BiomeAtmosphere({region}:{region?:Region}){
 const theme=atmosphereTheme(region),colors=THEMES[theme];let seed=0;for(const c of String(region?.id||'start'))seed=(Math.imul(seed,31)+c.charCodeAt(0))>>>0;
 const water=['lush','dripstone'].includes(theme),fire=['nether','basalt'].includes(theme),flora=['lush','warped'].includes(theme),masonry=['mineshaft','stronghold','trial','ruins'].includes(theme);
 return <div className={`biome-atmosphere atmosphere-${theme}`} data-atmosphere={theme} aria-hidden="true" style={{'--atmo-deep':colors.deep,'--atmo-mid':colors.mid,'--atmo-accent':colors.accent,'--atmo-glow':colors.glow,'--atmo-depth':Math.min(8,region?.depth||0)} as CSSProperties}>
  <div className="atmosphere-horizon"/><div className="cavern-ridge ridge-far"/><div className="cavern-ridge ridge-near"/><div className="cavern-roof"/>
  <div className="atmosphere-shafts">{[0,1,2].map(i=><i key={i} style={{'--shaft':i,'--shaft-turn':`${((seed+i*7)%19)-9}deg`} as CSSProperties}/>)}</div>
  {water&&<div className="cavern-waterfalls"><i/><i/><i/></div>}
  {fire&&<div className="cavern-lava-river"><i/><i/></div>}
  {flora&&<div className="cavern-flora">{Array.from({length:7},(_,i)=><i key={i} style={{'--flora':i} as CSSProperties}><b/><b/><b/></i>)}</div>}
  {masonry&&<div className="distant-architecture"><i/><i/><i/><i/><i/><i/></div>}
  {theme==='end'&&<div className="end-island-silhouettes"><i/><i/><i/><i/></div>}
  {theme==='geode'&&<div className="cavern-crystals"><i/><i/><i/><i/><i/><i/></div>}
  <div className="atmosphere-mist"><i/><i/></div>
  <div className="atmosphere-particles">{Array.from({length:18},(_,i)=><i key={i} style={{'--particle':i,'--particle-x':`${(seed%100+i*37)%100}%`,'--particle-y':`${(seed%67+i*23)%100}%`,'--particle-delay':`${-(i*1.8+seed%10)}s`,'--particle-time':`${11+(i*7)%16}s`} as CSSProperties}/>)}</div>
  <div className="atmosphere-vignette"/>
 </div>;
}
