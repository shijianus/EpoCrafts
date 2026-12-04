/** Seeded architectural floors shared by world generation and the guided tour.
 * Scenery never awards loot. A region's seed is sampled once and persisted by the
 * authoritative engine; reading or repainting a board never changes its layout. */
export function createStructureScene(structureId,size=10,now=0,seed=0){
  const cells=new Map();
  const add=(x,y,kind,floor,decoration=null,options={})=>{if(x<0||y<0||x>=size||y>=size)return;cells.set(`${x}:${y}`,{x,y,scene:{kind,floor,...(decoration?{decoration}:{}),protected:false,allowsTools:true,...options}});};
  const mid=Math.floor(size/2)-1;
  let state=typeof seed==='number'?seed>>>0:[...String(seed)].reduce((h,c)=>Math.imul(h^c.charCodeAt(0),16777619)>>>0,2166136261);
  const varied=!!state&&size>=8;
  const random=()=>{state=(state+0x6D2B79F5)>>>0;let v=state;v=Math.imul(v^(v>>>15),v|1);v^=v+Math.imul(v^(v>>>7),v|61);return ((v^(v>>>14))>>>0)/4294967296;};
  const pick=n=>Math.floor(random()*n);
  const variant=varied?pick(5):0,rotation=varied?pick(4):0,mirror=varied&&random()>.5;
  if(structureId==='mineshaft'){
    if(!varied){
      for(let x=0;x<size;x++){add(x,mid,'rail','oak_planks','rail',{orientation:'horizontal'});add(x,mid+1,'walkway','oak_planks');}
      for(const x of [1,4,7])for(const y of [mid-2,mid+3])add(x,y,'support','oak_planks','oak_log');
      add(size-3,mid,'minecart','oak_planks','minecart',{orientation:'horizontal'});
    }else{
      const track=new Map(),rail=(x,y)=>track.set(`${x}:${y}`,[x,y]);
      const line=(x1,y1,x2,y2)=>{const dx=Math.sign(x2-x1),dy=Math.sign(y2-y1);for(let x=x1,y=y1;;x+=dx,y+=dy){rail(x,y);if(x===x2&&y===y2)break;}};
      const lo=1,hi=size-2;
      if(variant===0){ // A winding haul road, with two visibly different bends.
        line(lo,2,hi,2);line(hi,2,hi,6);line(hi,6,2,6);line(2,6,2,hi);
      }else if(variant===1){ // Closed loop and a connected loading siding.
        line(2,2,hi-1,2);line(hi-1,2,hi-1,hi-1);line(hi-1,hi-1,2,hi-1);line(2,hi-1,2,2);line(0,mid,2,mid);
      }else if(variant===2){ // A switchback across three galleries.
        line(0,1,hi-1,1);line(hi-1,1,hi-1,mid);line(hi-1,mid,2,mid);line(2,mid,2,hi-1);line(2,hi-1,size-1,hi-1);
      }else if(variant===3){ // A through line with two curved branches.
        line(0,mid,size-1,mid);line(3,mid,3,1);line(3,1,6,1);line(6,mid,6,hi);line(6,hi,hi,hi);
      }else{ // An off-centre loop with an entrance and a short turn-around.
        line(1,1,hi-1,1);line(hi-1,1,hi-1,hi-1);line(hi-1,hi-1,1,hi-1);line(1,hi-1,1,1);line(hi-1,mid,size-1,mid);
      }
      for(const [x,y]of track.values())add(x,y,'rail','oak_planks','rail');
      // Narrow platforms follow parts of the actual route instead of a fixed row.
      for(const [i,[x,y]]of [...track.values()].entries())if(i%3===0&&!track.has(`${x}:${y+1}`))add(x,y+1,'walkway','oak_planks');
      const supports=[[0,0],[size-1,0],[0,size-1],[size-1,size-1],[mid,0],[mid,size-1]];
      for(const [x,y]of supports)if(!cells.has(`${x}:${y}`))add(x,y,'support','oak_planks','oak_log');
      const points=[...track.values()],[cx,cy]=points[Math.min(points.length-1,2+pick(Math.max(1,points.length-4)))];
      add(cx,cy,'rail','oak_planks','minecart');
    }
  }else if(structureId==='trial_chamber'){
    for(let y=0;y<size;y++){add(mid,y,'trial_walkway','tuff');add(mid+1,y,'trial_walkway','tuff');}
    if(varied&&variant%2===0)for(let x=1;x<size-1;x++)add(x,variant===0?2:size-3,'trial_walkway','tuff');
    const ys=varied&&variant>2?[1,4,size-2]:[1,3,6,size-2];
    for(const x of [1,size-2])for(const y of ys)add(x,y,'copper_column','tuff','copper_block');
  }else if(structureId==='stronghold'){
    for(let y=0;y<size;y++)add(mid,y,'hall','stone_bricks');
    for(let x=0;x<size;x++)add(x,mid+1,'hall','stone_bricks');
    for(let x=0;x<4;x++)for(let y=0;y<4;y++)add(x,y,'library','stone_bricks',(x===0||y===0||y===3)?'bookshelf':null);
    add(2,2,'enchanting_table','stone_bricks','enchanting_table');
    if(varied&&variant%2)for(let x=mid+1;x<size-1;x++)add(x,2,'hall','stone_bricks');
    for(let x=size-4;x<size-1;x++)for(let y=size-4;y<size-1;y++)add(x,y,x===size-3&&y===size-3?'end_portal':'end_frame','stone_bricks',x===size-3&&y===size-3?null:'end_portal_frame',{protected:true,allowsTools:false});
  }else if(structureId==='amethyst_geode'){
    for(const [x,y]of [[1,1],[size-2,1],[1,size-2],[size-2,size-2]])add(x,y,'geode_shell','smooth_basalt');
    const nodes=varied?[[2+pick(2),2+pick(2)],[size-4,2+pick(2)],[2+pick(2),size-4],[size-4,size-4]]:[[3,3],[6,3],[3,6],[6,6]];
    if(varied)for(const [x,y]of [[mid,1],[size-2,mid],[mid+1,size-2]])add(x,y,'geode_shell','calcite');
    for(const [x,y]of nodes)add(x,y,'budding_amethyst','amethyst_block','budding_amethyst',{protected:true,allowsTools:false,renewable:true,readyAt:now,ready:true,harvests:0});
  }else if(structureId==='dungeon'){
    const left=varied&&variant%2?1:2,right=size-3,top=varied&&variant>2?1:2,bottom=size-3;
    for(const x of [left,right])for(let y=top;y<=bottom;y++)add(x,y,'dungeon_wall','mossy_cobblestone');
    for(const y of [top,bottom])for(let x=left+1;x<right;x++)add(x,y,'dungeon_wall','cobblestone');
    add(mid,mid,'dungeon_core','cobblestone');
    if(varied&&variant%2)add(right+1,mid,'hall','mossy_cobblestone');
  }else if(structureId==='trail_ruins'){
    if(varied){
      for(const [cx,cy]of [[1,1],[size-4,1],[1,size-4],[size-4,size-4]]){
        const x=cx+pick(2),y=cy+pick(2);add(x,y,'ruin_pot','terracotta','decorated_pot');
        add(x+1,y,'ruin_path','terracotta');add(x,y+1,'ruin_path','terracotta');
      }
    }else{
      for(const [x,y]of [[1,2],[2,2],[6,1],[7,1],[2,7],[3,7],[7,6],[7,7]])add(x,y,'ruin_path','terracotta');
      for(const [x,y]of [[1,1],[6,2],[2,6],[8,7]])add(x,y,'ruin_pot','terracotta','decorated_pot');
    }
  }else if(structureId==='ancient_city'){
    const street=varied?2+pick(Math.max(1,size-5)):mid;
    for(let x=0;x<size;x++)add(x,street,'ancient_path','deepslate');
    for(let y=1;y<size-1;y++)if(y!==street)add(mid,y,'ancient_path','deepslate');
    if(varied&&variant%2===0)for(let x=mid;x<size-1;x++)add(x,size-3,'ancient_path','deepslate');
  }else if(structureId==='end_altar')add(mid,mid,'enchanting_table','endstone','enchanting_table',{protected:true,allowsTools:false});
  let result=[...cells.values()];
  if(varied)result=result.map(({x,y,scene})=>{if(mirror)x=size-1-x;for(let i=0;i<rotation;i++)[x,y]=[size-1-y,x];return {x,y,scene};});
  // Geometry, rendering and cart movement share the same graph, including turns.
  const rails=new Set(result.filter(c=>c.scene.kind==='rail'||c.scene.kind==='minecart').map(c=>`${c.x}:${c.y}`));
  if(varied)for(const cell of result)if(rails.has(`${cell.x}:${cell.y}`)){
    const connections=[['N',0,-1],['E',1,0],['S',0,1],['W',-1,0]].filter(([,dx,dy])=>rails.has(`${cell.x+dx}:${cell.y+dy}`)).map(([d])=>d);
    const pair=[...connections].sort().join(''),orientation=connections.length>2?'junction':({NS:'vertical',EW:'horizontal',EN:'ne',NW:'nw',ES:'se',SW:'sw'})[pair]||(connections.includes('N')||connections.includes('S')?'vertical':'horizontal');
    cell.scene.connections=connections;cell.scene.orientation=orientation;
  }
  return result;
}

export const STRUCTURE_TOUR_IDS=['trial_chamber','mineshaft','stronghold','amethyst_geode','dungeon','trail_ruins','ancient_city'];
