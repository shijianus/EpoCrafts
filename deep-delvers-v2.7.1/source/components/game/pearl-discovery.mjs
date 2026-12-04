import {DISCOVERY_RETENTION_MS,PEARL_LIFT_MS,PEARL_IMPACT_MS,PEARL_REVEAL_MS} from '../../game/region-discoveries.mjs';
export {PEARL_LIFT_MS,PEARL_IMPACT_MS,PEARL_REVEAL_MS};
export const PEARL_NOTICE_MS=3500;
export const PEARL_FULL_REPLAY_MS=12_000;
const dimensions=new Set(['overworld','nether','end']);

/** Reject malformed delivery data before it can enter CSS positions/timers. */
export function validDiscovery(event,worldId,now){
  if(!event||event.type!=='pearl'||typeof event.id!=='string'||!event.id||event.worldId!==worldId||!Number.isFinite(event.startedAt))return false;
  if(event.startedAt>now+10_000||now-event.startedAt>DISCOVERY_RETENTION_MS)return false;
  if(!event.actor||typeof event.actor.name!=='string')return false;
  for(const point of [event.source,event.target])if(!point||typeof point.regionId!=='string'||!point.regionId||typeof point.name!=='string'||!dimensions.has(point.dimension)||!Number.isSafeInteger(point.gx)||!Number.isSafeInteger(point.gy))return false;
  const s=event.source;
  return s.dimension===event.target.dimension&&s.regionId!==event.target.regionId&&Number.isInteger(s.size)&&s.size>=1&&s.size<=100&&Number.isInteger(s.x)&&Number.isInteger(s.y)&&s.x>=0&&s.x<s.size&&s.y>=0&&s.y<s.size;
}

/** A first snapshot establishes a baseline instead of replaying old throws on
 * join/reload. Subsequent polls may replay a complete fresh flight even when
 * the normal 2.5-second poll arrived after the server's nominal landing time.
 * Retained events older than 12 seconds become a short arrival announcement.
 */
export function receiveDiscoveries(previous,incoming,{worldKey='',worldId='',now=Date.now(),reducedMotion=false}={}){
  const valid=(Array.isArray(incoming)?incoming:[]).filter(e=>validDiscovery(e,worldId,now)).sort((a,b)=>a.startedAt-b.startedAt||a.id.localeCompare(b.id));
  if(!previous||previous.worldKey!==worldKey)return {worldKey,seen:valid.map(e=>e.id),deliveries:[],reset:true};
  const seen=new Set(previous.seen||[]),deliveries=[];
  for(const event of valid){if(seen.has(event.id))continue;seen.add(event.id);deliveries.push({event,mode:reducedMotion||now-event.startedAt>PEARL_FULL_REPLAY_MS?'arrival':'flight'});}
  return {worldKey,seen:[...seen].slice(-512),deliveries,reset:false};
}

export function pearlPhase(elapsed,mode='flight'){
  if(mode==='arrival')return elapsed<PEARL_REVEAL_MS?'reveal':elapsed<PEARL_REVEAL_MS+PEARL_NOTICE_MS?'arrived':'done';
  return elapsed<PEARL_LIFT_MS?'emerge':elapsed<PEARL_IMPACT_MS?'flight':elapsed<PEARL_IMPACT_MS+PEARL_REVEAL_MS?'reveal':elapsed<PEARL_IMPACT_MS+PEARL_REVEAL_MS+PEARL_NOTICE_MS?'arrived':'done';
}

/** Same camera coordinate space as WorldViewport. No hardcoded region gutter;
 * resizing or the richer terrain scenery cannot displace the throw origin. */
export function pearlWorldPath(event,size,step){
  const s=event.source,t=event.target;
  const from={x:s.gx*step-size/2+(s.x+.5)*size/s.size,y:s.gy*step-size/2+(s.y+.5)*size/s.size};
  const target={x:t.gx*step,y:t.gy*step};
  const lift=Math.max(28,Math.min(62,size*.15));
  return {from,lift:{x:from.x,y:from.y-lift},mid:{x:(from.x+target.x)/2,y:Math.min(from.y,target.y)-Math.min(size*.5,180)},target};
}
