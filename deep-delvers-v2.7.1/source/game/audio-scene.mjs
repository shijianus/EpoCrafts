import {regionScenery} from './region-scenery.mjs';

/** The regional score shares the visual scenery's public geography. A trap,
 * depleted tile or new player entering the same area cannot change its theme.
 * @param {any} region
 * @returns {import('../lib/audio-catalogue').ExpeditionScene}
 */
export function regionMusicScene(region) {
  const {key}=regionScenery(region);
  if(key==='cave')return 'explore';
  if(key==='amethyst_geode')return 'crystal';
  return /** @type {import('../lib/audio-catalogue').ExpeditionScene} */ (key);
}

/** Sound follows public encounter state only; hidden loot is never inspected.
 * The caller may report a short-lived successful player attack. Ordinary TNT,
 * creeper fuses, traps, webs, low health and lockdown alone never select music.
 * @param {{self?: any, world?: any, region?: any, events?: any[], combat?: 'monster'|'boss'|null}} input
 * @returns {import('../lib/audio-catalogue').ExpeditionScene}
 */
export function expeditionScene({self, world, region, combat=null}={}) {
  if (!self || self.status !== 'active' || self.settlementPending || world?.status === 'ended') return 'camp';
  const monsters = Array.isArray(region?.monsters) ? region.monsters : Object.values(region?.monsters || {});
  const alive = monsters.filter(m => m && (typeof m.hp !== 'number' || m.hp > 0) && !m.defeatedAt);
  const dragonAlive = region?.dimension === 'end' && world?.endUnlocked && world?.dragon?.hp !== 0 && !world?.dragon?.defeatedAt;
  if (alive.some(m => m.type === 'warden') || (combat === 'boss' && dragonAlive)) return 'boss';
  if (combat === 'monster' || alive.some(m => m.type !== 'creeper' && m.type !== 'warden')) return 'danger';
  return regionMusicScene(region);
}
