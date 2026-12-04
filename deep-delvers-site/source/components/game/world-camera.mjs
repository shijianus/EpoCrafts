/** Camera intent only: never reads hidden tiles or changes world state. */
export const regionPoint=r=>({x:Number(r.gx??r.x??0),y:Number(r.gy??r.depth??0)});
const distance=(a,b)=>Math.hypot(a.x-b.x,a.y-b.y);
const bounded=(v,n)=>Math.max(-n,Math.min(n,v));
export function snapRegion(regions,camera,origin=camera,velocity={x:0,y:0}){
 if(!regions.length)return null;
 const movement={x:camera.x-origin.x,y:camera.y-origin.y},travel=Math.hypot(movement.x,movement.y),speed=Math.hypot(velocity.x,velocity.y);
 const projected={x:camera.x+bounded(velocity.x*.11,.24),y:camera.y+bounded(velocity.y*.11,.24)};
 let target=regions.reduce((a,b)=>distance(regionPoint(a),projected)<=distance(regionPoint(b),projected)?a:b);
 const start=regions.reduce((a,b)=>distance(regionPoint(a),origin)<=distance(regionPoint(b),origin)?a:b);
 // Deliberate short flicks move one neighbour; tiny click drift stays put.
 if(target.id===start.id&&travel>=.1&&(travel>=.24||speed>=.75)){
  const direction=travel>.03?movement:velocity,length=Math.hypot(direction.x,direction.y),anchor=regionPoint(start);let best=null,bestScore=Infinity;
  for(const r of regions){if(r.id===start.id)continue;const p=regionPoint(r),dx=p.x-anchor.x,dy=p.y-anchor.y,d=Math.hypot(dx,dy);if(d>1.5||d<.01)continue;const alignment=(dx*direction.x+dy*direction.y)/(d*length);if(alignment<.72)continue;const score=d+(1-alignment)*2;if(score<bestScore){best=r;bestScore=score;}}
  if(best)target=best;
 }
 return target;
}
export function miningNeighbour(regions,region,intent,previous){
 if(!region||!intent||intent.regionId!==region.id)return null;
 const size=region.size||10,edge=1;let dx=intent.x<=edge?-1:intent.x>=size-1-edge?1:0,dy=intent.y<=edge?-1:intent.y>=size-1-edge?1:0;
 if(!dx&&!dy)return null;
 if(dx&&dy&&previous?.regionId===region.id){const mx=intent.x-previous.x,my=intent.y-previous.y;if(Math.abs(mx)>Math.abs(my))dy=0;else if(Math.abs(my)>Math.abs(mx))dx=0;}
 const p=regionPoint(region);let best=null,score=Infinity;
 for(const r of regions){if(r.id===region.id||r.dimension!==region.dimension)continue;const q=regionPoint(r),x=q.x-p.x,y=q.y-p.y,d=Math.hypot(x,y);if(d>1.5||d<.01)continue;const alignment=(x*dx+y*dy)/(d*Math.hypot(dx,dy));if(alignment<.7)continue;const s=d+(1-alignment);if(s<score){score=s;best=r;}}
 return best;
}
