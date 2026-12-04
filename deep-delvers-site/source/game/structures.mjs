/** Seeded architecture shared by production and the field guide. Layout randomness
 * is independent from loot RNG; changing the view never rerolls mining rewards. */
function seeded(value){let state=2166136261;for(const c of String(value)){state^=c.charCodeAt(0);state=Math.imul(state,16777619);}return()=>{state^=state<<13;state^=state>>>17;state^=state<<5;return (state>>>0)/4294967296;};}
function layoutRandom(seed){let n=2166136261;for(const c of String(seed)){n^=c.charCodeAt(0);n=Math.imul(n,16777619);}return()=>{n+=0x6D2B79F5;let t=n;t=Math.imul(t^t>>>15,t|1);t^=t+Math.imul(t^t>>>7,t|61);return((t^t>>>14)>>>0)/4294967296;};}
const TRACK_OPPOSITE={N:'S',E:'W',S:'N',W:'E'};
function trackDirection(from,to){const dx=to[0]-from[0],dy=to[1]-from[1];return dx>0?'E':dx<0?'W':dy>0?'S':'N';}
function trackOrientation(connections){const has=d=>connections.includes(d);if(has('E')&&has('W'))return'horizontal';if(has('N')&&has('S'))return'vertical';return`${has('N')?'north':'south'}-${has('E')?'east':'west'}`;}
/** A single ordered path supports honest server-side travel, including corners. */
/** @param {number} size @param {string|number} seed */
export function createMinecartTrack(size=10,seed=0){
 const random=layoutRandom(seed),variant=Math.floor(random()*5),turns=Math.floor(random()*4),mirror=random()<.5;
 const patterns=[[[0,3],[3,3],[3,6],[9,6]],[[0,2],[6,2],[6,5],[2,5],[2,8],[9,8]],[[2,2],[7,2],[7,7],[2,7],[2,2]],[[1,0],[1,3],[5,3],[5,7],[9,7]],[[0,5],[3,5],[3,2],[7,2],[7,8],[9,8]]];
 const source=size<7?[[0,0],[9,0],[9,9]]:patterns[variant],loop=size>=7&&variant===2;
 const points=source.map(([x,y])=>[Math.round(x*(size-1)/9),Math.round(y*(size-1)/9)]),path=[];
 for(let i=0;i<points.length-1;i++){const [ax,ay]=points[i],[bx,by]=points[i+1],dx=Math.sign(bx-ax),dy=Math.sign(by-ay),length=Math.abs(bx-ax)+Math.abs(by-ay);for(let j=0;j<length;j++)path.push([ax+dx*j,ay+dy*j]);}
 if(!loop)path.push(points.at(-1));
 const transformed=path.map(point=>{let [x,y]=point;if(mirror)x=size-1-x;for(let i=0;i<turns;i++)[x,y]=[size-1-y,x];return[x,y];});
 return transformed.map((point,i)=>{const previous=transformed[i-1]||(loop?transformed.at(-1):null),next=transformed[i+1]||(loop?transformed[0]:null);const connections=[...(previous?[trackDirection(point,previous)]:[]),...(next?[trackDirection(point,next)]:[])];if(connections.length===1)connections.push(TRACK_OPPOSITE[connections[0]]);return{x:point[0],y:point[1],orientation:trackOrientation(connections),connections,trackIndex:i,trackLength:transformed.length,trackLoop:loop,variant};});
}

const DELTAS={N:[0,-1],E:[1,0],S:[0,1],W:[-1,0]};
const direction=(a,b)=>b.x>a.x?'E':b.x<a.x?'W':b.y>a.y?'S':'N';
function railOrientation(connections){const c=new Set(connections);if(c.has('N')&&c.has('E'))return 'north_east';if(c.has('N')&&c.has('W'))return 'north_west';if(c.has('S')&&c.has('E'))return 'south_east';if(c.has('S')&&c.has('W'))return 'south_west';return c.has('E')||c.has('W')?'horizontal':'vertical';}
/** Accept either scene cells or region.tiles. Legacy straight tracks remain usable. */
export function structureRailRoute(cells){
 const rails=cells.filter(t=>t.scene&&(t.scene.kind==='rail'||t.scene.kind==='minecart'||t.scene.decoration==='rail'));
 if(rails.length<2)return rails.map(({x,y})=>({x,y}));
 const index=t=>t.scene.railIndex??t.scene.trackIndex;
 if(rails.every(t=>Number.isInteger(index(t))))return [...rails].sort((a,b)=>index(a)-index(b)).map(({x,y})=>({x,y}));
 const byPosition=new Map(rails.map(t=>[`${t.x}:${t.y}`,t])),neighbors=t=>Object.values(DELTAS).map(([dx,dy])=>byPosition.get(`${t.x+dx}:${t.y+dy}`)).filter(Boolean);
 let current=rails.find(t=>neighbors(t).length===1)||rails[0];const route=[],seen=new Set();
 while(current&&!seen.has(`${current.x}:${current.y}`)){route.push({x:current.x,y:current.y});seen.add(`${current.x}:${current.y}`);current=neighbors(current).find(t=>!seen.has(`${t.x}:${t.y}`));}return route;
}

/** @param {string} structureId @param {number} size @param {number} now @param {string|number} seed */
export function createStructureScene(structureId,size=10,now=0,seed=0){
 const cells=new Map(),random=seeded(`${structureId}:${seed}`),pick=n=>Math.floor(random()*n),variant=pick(4),turn=pick(4),mirror=pick(2),last=size-1,mid=Math.floor(size/2)-1;
 const add=(x,y,kind,floor,decoration=null,options={})=>{if(x<0||y<0||x>=size||y>=size)return;cells.set(`${x}:${y}`,{x,y,scene:{kind,floor,...(decoration?{decoration}:{}),protected:false,allowsTools:true,...options}});};
 const path=(points,kind,floor)=>{for(let i=1;i<points.length;i++){let [x,y]=points[i-1], [tx,ty]=points[i];add(x,y,kind,floor);while(x!==tx||y!==ty){if(x!==tx)x+=Math.sign(tx-x);else y+=Math.sign(ty-y);add(x,y,kind,floor);}}};
 let railPath=[];
 if(structureId==='mineshaft'){
  const track=createMinecartTrack(size,seed),loop=!!track[0]?.trackLoop,stationIndex=loop?Math.floor(track.length/2):track.length-1;
  railPath=track.map(({x,y})=>({x,y}));
  for(const [index,t]of track.entries()){
   const {x,y,orientation,connections,trackLoop,trackLength,variant:layoutVariant}=t;
   const actualConnections=[];const previous=track[index-1]||(loop?track.at(-1):null),next=track[index+1]||(loop?track[0]:null);
   if(previous)actualConnections.push(direction(t,previous));if(next)actualConnections.push(direction(t,next));
   add(x,y,'rail','oak_planks','rail',{orientation,railIndex:index,trackIndex:index,railConnections:actualConnections,connections,trackLength,trackLoop,layoutVariant,cartTrack:true,...(index===0?{cartStart:true,cartSpawn:true,station:'loading'}:index===stationIndex?{station:'unloading'}:{})});
  }
  for(const [index,t]of railPath.entries()){if(index%3!==1)continue;for(const [dx,dy]of [[0,1],[0,-1],[1,0],[-1,0]]){const key=`${t.x+dx}:${t.y+dy}`;if(!cells.has(key)&&t.x+dx>=0&&t.y+dy>=0&&t.x+dx<size&&t.y+dy<size){add(t.x+dx,t.y+dy,index%2?'support':'walkway','oak_planks',index%2?'oak_log':null);break;}}}
  // createMinecartTrack already transforms the entire route; preserve that exact
  // seeded geometry for existing public layoutSeed references and ring tracks.
  return [...cells.values()];
 }else if(structureId==='trial_chamber'){
  const offset=mid+(variant%2);path([[offset,0],[offset,last]],'trial_walkway','tuff');path([[offset+1,0],[offset+1,last]],'trial_walkway','tuff');
  path(variant<2?[[0,2+variant],[last,2+variant]]:[[1,last-2],[last-1,last-2]],'trial_walkway',variant>1?'tuff_bricks':'tuff');
  for(const x of [1,last-1])for(const y of [1,3,6,last-1])if(!cells.has(`${x}:${y}`))add(x,y,'copper_column','tuff',variant===2?'copper_grate':'copper_block');
 }else if(structureId==='stronghold'){
  const hall=variant%2?mid+1:mid;path([[hall,0],[hall,last]],'hall','stone_bricks');path([[0,mid+1],[last,mid+1]],'hall','stone_bricks');
  const width=variant<2?4:3;for(let x=0;x<width;x++)for(let y=0;y<4;y++)add(x,y,'library',variant===2?'mossy_stone_bricks':'stone_bricks',(x===0||y===0||y===3)?'bookshelf':null);add(1+variant%2,2,'enchanting_table','stone_bricks','enchanting_table');
  if(variant>1)path([[width-1,2],[hall,2]],'hall','cracked_stone_bricks');add(1+variant%2,2,'enchanting_table','stone_bricks','enchanting_table');
  for(let x=size-4;x<size-1;x++)for(let y=size-4;y<size-1;y++)add(x,y,x===size-3&&y===size-3?'end_portal':'end_frame','stone_bricks',x===size-3&&y===size-3?null:'end_portal_frame',{protected:true,allowsTools:false});
 }else if(structureId==='amethyst_geode'){
  const corners=[[1,1],[last-1,1],[1,last-1],[last-1,last-1]];for(const [x,y]of corners){add(x,y,'geode_shell','smooth_basalt');if(variant%2)add(x===1?x+1:x-1,y,'geode_shell','calcite');}
  for(const [x,y]of [[2+pick(2),2+pick(2)],[6+pick(2),2+pick(2)],[2+pick(2),6+pick(2)],[6+pick(2),6+pick(2)]])add(Math.min(last-1,x),Math.min(last-1,y),'budding_amethyst','amethyst_block','budding_amethyst',{protected:true,allowsTools:false,renewable:true,readyAt:now,ready:true,harvests:0});
 }else if(structureId==='dungeon'){
  const left=variant%2?1:2,right=last-1-(variant===3?1:0),top=variant<2?2:1,bottom=last-2;
  for(const x of [left,right])for(let y=top;y<=bottom;y++)add(x,y,'dungeon_wall','mossy_cobblestone');
  for(const y of [top,bottom])for(let x=left+1;x<right;x++)add(x,y,'dungeon_wall',x%2?'cobblestone':'mossy_cobblestone');
  add(mid,mid,'dungeon_core','cobblestone');if(variant>1)for(let y=top+1;y<bottom-1;y++)add(right-2,y,'dungeon_wall','cobblestone');
 }else if(structureId==='trail_ruins'){
  for(const [cx,cy]of [[1,1],[6,1],[1,6],[6,6]]){const x=cx+pick(2),y=cy+pick(2);add(x,y,'ruin_pot','terracotta','decorated_pot');add(x+1,y,'ruin_path',variant===2?'terracotta_orange':'terracotta');add(x,y+1,'ruin_path',variant%2?'sandstone':'terracotta');if(pick(2))add(x+1,y+1,'ruin_path','terracotta');}
 }else if(structureId==='ancient_city'){
  const center=mid+variant%2;path([[0,center],[last,center]],'ancient_path','deepslate');path([[center,1],[center,last-1]],'ancient_path','deepslate');
  if(variant<2)path([[1,center],[1,last-2],[last-2,last-2]],'ancient_path','deepslate');else path([[last-2,1],[last-2,center],[last,center]],'ancient_path','deepslate');
 }else if(structureId==='end_altar')add(mid,mid,'enchanting_table','endstone','enchanting_table',{protected:true,allowsTools:false});
 const transform=({x,y})=>{if(mirror)x=last-x;for(let i=0;i<turn;i++)[x,y]=[last-y,x];return {x,y};};
 const transformed=[...cells.values()].map(t=>({...t,...transform(t)}));
 if(railPath.length){railPath=railPath.map(transform);const byKey=new Map(transformed.map(t=>[`${t.x}:${t.y}`,t]));for(const [index,t]of railPath.entries()){const connections=[];if(index>0)connections.push(direction(t,railPath[index-1]));if(index<railPath.length-1)connections.push(direction(t,railPath[index+1]));const scene=byKey.get(`${t.x}:${t.y}`).scene;scene.railConnections=connections;scene.orientation=railOrientation(connections);}}
 return transformed;
}

export const STRUCTURE_TOUR_IDS=['trial_chamber','mineshaft','stronghold','amethyst_geode','dungeon','trail_ruins','ancient_city'];
