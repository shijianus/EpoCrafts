import {gameDurationMs} from './time.mjs';

/** Short, durable public delivery queue. Events are saved alongside the region
 * by the room CAS, so retries and competing miners cannot duplicate a throw. */
export const DISCOVERY_RETENTION_MS=60_000;
export const DISCOVERY_EVENT_LIMIT=64;
export const PEARL_LIFT_MS=gameDurationMs(600);
export const PEARL_IMPACT_MS=gameDurationMs(2000);
export const PEARL_REVEAL_MS=gameDurationMs(900);

export function pruneRegionDiscoveries(world,now){
  if(!Array.isArray(world.regionDiscoveries))return;
  const kept=world.regionDiscoveries.filter(e=>e&&Number.isFinite(e.startedAt)&&now-e.startedAt<=DISCOVERY_RETENTION_MS).slice(-DISCOVERY_EVENT_LIMIT);
  if(kept.length!==world.regionDiscoveries.length)world.regionDiscoveries=kept;
}

export function recordPearlDiscovery(world,player,source,target,now){
  pruneRegionDiscoveries(world,now);
  const id=`${world.id}:pearl:${target.id}`;
  const existing=world.regionDiscoveries?.find(e=>e.id===id);if(existing)return existing;
  const event={
    id,type:'pearl',worldId:world.id,startedAt:now,
    liftMs:PEARL_LIFT_MS,impactMs:PEARL_IMPACT_MS,revealMs:PEARL_REVEAL_MS,
    actor:{id:player.id,name:player.name},
    source:{regionId:source.id,name:source.name,dimension:source.dimension,gx:source.gx,gy:source.gy,size:source.size,x:player.x,y:player.y,material:source.material},
    target:{regionId:target.id,name:target.name,dimension:target.dimension,gx:target.gx,gy:target.gy,material:target.material,biome:target.biome?.id||null,structure:target.structure?.id||null}
  };
  world.regionDiscoveries=[...(world.regionDiscoveries||[]),event].slice(-DISCOVERY_EVENT_LIMIT);
  return event;
}

/** Explicit allowlist: public animation data never includes rewards, private
 * scans, hidden tile outcomes, or a player's inventory. */
export function publicRegionDiscoveries(world,now){
  return (world.regionDiscoveries||[]).filter(e=>e?.type==='pearl'&&e.worldId===world.id&&now-e.startedAt<=DISCOVERY_RETENTION_MS).slice(-DISCOVERY_EVENT_LIMIT).map(e=>({
    id:e.id,type:e.type,worldId:e.worldId,startedAt:e.startedAt,liftMs:PEARL_LIFT_MS,impactMs:PEARL_IMPACT_MS,revealMs:PEARL_REVEAL_MS,
    actor:{id:e.actor.id,name:e.actor.name},
    source:{regionId:e.source.regionId,name:e.source.name,dimension:e.source.dimension,gx:e.source.gx,gy:e.source.gy,size:e.source.size,x:e.source.x,y:e.source.y,material:e.source.material},
    target:{regionId:e.target.regionId,name:e.target.name,dimension:e.target.dimension,gx:e.target.gx,gy:e.target.gy,material:e.target.material,biome:e.target.biome,structure:e.target.structure}
  }));
}
