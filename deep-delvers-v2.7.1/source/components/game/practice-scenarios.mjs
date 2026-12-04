import {createWorld,join,act,view} from '../../game/engine.mjs';
import {geologyRules} from '../../game/progression.mjs';

export const PORTAL_OUTLINE=Array.from({length:12},(_,i)=>({x:1+i%3,y:Math.floor(i/3)})).filter(({x,y})=>x===1||x===3||y===0||y===3);
export const CARGO_ROUTE=[[0,1],[1,1],[2,1],[2,2],[2,3],[3,3],[4,3]];
/** A private in-memory teaching world; it never reads or writes the game API. */
export function createPracticeScenario(kind,now=Date.now()){
 const world=createWorld({now,seed:250519,id:`practice-${kind}-${now}`});
 join(world,{id:'practice-miner',name:'练习矿工'},now);
 const p=world.players['practice-miner'],r=world.regions[p.regionId];
 if(kind==='portal')Object.assign(r,{depth:3,gy:3,stratum:'deep',material:'deepslate',name:'深层搭门工地',geology:geologyRules(world)});
 r.monsters=[];r.nextSpawnAt=now+3600000;r.lavaFields=[];r.pearlCount=5;r.portals=[];r.carts=[];r.structure=null;
 for(const t of r.tiles)Object.assign(t,{dug:true,collected:false,bedrock:false,scene:null,portal:null,torch:null,trap:null,rail:null,cart:null,lava:null,deployment:null,secondaryTnt:null,bonusItems:[],outcrop:null,outcome:null,revealed:{kind:'empty',amount:0,name:'练习空地',at:now}});
 p.inventory={obsidian:10,flint:1,rail:12,minecart:1,stone:24,coal:8,iron:8,stick:8,torch:4,bucket:1};
 p.shield=0;p.balance=3673;p.portalUnlocked=false;
 if(kind==='cargo'){
  // Leave the corner open: the player completes the link with one real rail.
  for(const [x,y] of CARGO_ROUTE)if(!(x===2&&y===1))act(world,p.id,{type:'place',item:'rail',x,y},now);
 }
 return {world,playerId:p.id,startRegionId:r.id,state:view(world,p.id,now)};
}
