/** v2.5 economy. All amounts are integer hundredths, never real currency.
 * Mining odds are independent of a player's wallet and of the settlement pool.
 * Calibration factors are fixed per geological layer, not dynamically rigged.
 */
import {TNT_MIN_LOSS} from './config.mjs';
export const ECONOMY_POLICY = Object.freeze({
  version: '2.5.1', targetMedian: 15000, monthlyPassThreshold: 20000,
  minMined: 10, curvePower: .8, benchmarkOpportunities: 20,
  fulfillment: 'not_connected',
  benchmark: '20 unassisted ordinary excavation opportunities; gross mining credits, before damage, purchases and achievements',
});

export const LAYER_TARGETS = Object.freeze({shallow:4500,middle:5000,deep:5500,nether:6000,end:6500});
// Reproduced by scripts/calibrate-economy.mjs; every layer uses the same seeded
// protocol. Scaling does not alter the item/hazard selection or useful materials.
export const LAYER_REWARD_SCALES = Object.freeze({"shallow":1.04852715,"middle":1.29701664,"deep":1.530625,"nether":1.60449532,"end":1.63707143});

export const MINING_REWARD_POLICY = Object.freeze({
  version: 7,
  positiveBase: 100,
  baseRange: 900,
  curvature: 600,
  ordinaryCaps: Object.freeze({shallow:1200,middle:1400,deep:1600,nether:1800,end:2000}),
  treasureCap: 2800,
  description: 'Positive ordinary cash uses 1 + 9 × raw/(raw + 6) emeralds before fixed layer and earned bonuses. Hazard zeroes stay zero; caps apply before dragon penalties.',
});

export const EXPLOSION_POLICY = Object.freeze({version:7,tntMinimum:TNT_MIN_LOSS,creeperMinimum:400});

export function economyLayerKey(region) {
  if(region?.dimension==='nether'||region?.dimension==='end')return region.dimension;
  return region?.stratum||((region?.depth||0)===0?'shallow':region?.depth===1?'middle':'deep');
}
export function layerRewardScale(region) {
  return LAYER_REWARD_SCALES[economyLayerKey(region)]||1;
}
export function unscaledMiningReward(rawAmount,kind='ordinary') {
  if(!Number.isFinite(rawAmount)||rawAmount<=0)return 0;
  return kind==='chest'?1200+800*rawAmount/(rawAmount+5000):MINING_REWARD_POLICY.positiveBase+MINING_REWARD_POLICY.baseRange*rawAmount/(rawAmount+MINING_REWARD_POLICY.curvature);
}

/** This is a public deterministic cash curve, independent of the player's wallet.
 * Material quantities and hidden outcomes are left intact. It also applies to
 * future excavations of legacy regions; receipts already paid are never changed.
 * Caps precede the dragon penalty so a 50% penalty really halves the payout.
 */
export function miningRewardAmount(rawAmount, region, {kind='ordinary',structureBonus=1,level=0,fortune=false,penalty=0}={}) {
  const base=unscaledMiningReward(rawAmount,kind);if(!base)return 0;
  const scale=layerRewardScale(region)*Math.max(1,Math.min(1.65,structureBonus))*(1+Math.max(0,Math.min(100,level))/100)*(fortune?1.15:1);
  const cap=kind==='chest'?MINING_REWARD_POLICY.treasureCap:MINING_REWARD_POLICY.ordinaryCaps[economyLayerKey(region)]||1200;
  return Math.max(0,Math.round(Math.min(cap,base*scale)*(1-Math.max(0,Math.min(1,penalty)))));
}

/** A minimum is an alternative to the percentage, never an additional fee.
 * Full shields are handled by the engine. Blast protection reduces the selected
 * charge, including its minimum; the engine caps the loss at available balance.
 */
export function explosionLossAmount(baseBalance,percent,kind,{nether=false,protected:blastProtected=false}={}) {
  const minimum=kind==='tnt'?EXPLOSION_POLICY.tntMinimum:kind==='creeper'?EXPLOSION_POLICY.creeperMinimum:0;
  const percentage=Math.max(0,Number.isFinite(baseBalance)?baseBalance:0)*Math.max(0,Number.isFinite(percent)?percent:0)/100;
  return Math.max(1,Math.round(Math.max(minimum,percentage)*(nether&&kind!=='tnt'?1.5:1)*(blastProtected?.7:1)));
}
export function median(values) {
  if(!values.length)return null;
  const ordered=[...values].sort((a,b)=>a-b),mid=Math.floor(ordered.length/2);
  return ordered.length%2?ordered[mid]:(ordered[mid-1]+ordered[mid])/2;
}

/** Called once only after the entire room's round has settled. Early departures
 * retain raw emeralds immediately; reward points remain pending until that time.
 * A zero median cannot be normalized to 150 while bankruptcy still pays zero.
 * In that degenerate cohort use the published fixed reference, disclose the
 * resulting median, and do not falsely report that the target was reached.
 */
export function finalizeRewardPoints(world, now) {
  if(world.rewardSettlement?.finalizedAt!=null)return world.rewardSettlement;
  const records=world.settlements||[];
  const qualifying=records.filter(r=>Number.isSafeInteger(r.mined)&&r.mined>=ECONOMY_POLICY.minMined);
  const score=r=>Number.isSafeInteger(r.amount)?Math.max(0,r.amount):0;
  const transformed=qualifying.map(r=>Math.pow(score(r),ECONOMY_POLICY.curvePower));
  const transformedMedian=median(transformed);
  const status=!qualifying.length?'no_qualifying_mines':transformedMedian>0?'normalized':'zero_median';
  const denominator=transformedMedian>0?transformedMedian:Math.pow(ECONOMY_POLICY.targetMedian,ECONOMY_POLICY.curvePower);
  const ids=new Set(qualifying.map(r=>r.id));
  for(const record of records){
    const eligible=ids.has(record.id);
    record.rewardPoints=eligible?Math.round(ECONOMY_POLICY.targetMedian*Math.pow(score(record),ECONOMY_POLICY.curvePower)/denominator):0;
    record.payoutStatus=eligible?'final':'no_qualifying_mines';
    record.rewardFinalizedAt=now;
    record.monthlyPassEligible=record.rewardPoints>=ECONOMY_POLICY.monthlyPassThreshold;
    record.monthlyPassStatus=record.monthlyPassEligible?'eligible_not_connected':'below_threshold';
    const p=world.players?.[record.playerId];
    if(p?.settlement?.id===record.id)Object.assign(p.settlement,record);
  }
  world.rewardSettlement={
    policyVersion:ECONOMY_POLICY.version,finalizedAt:now,status,
    targetMedian:ECONOMY_POLICY.targetMedian,monthlyPassThreshold:ECONOMY_POLICY.monthlyPassThreshold,
    minMined:ECONOMY_POLICY.minMined,curvePower:ECONOMY_POLICY.curvePower,
    participants:records.length,qualifyingParticipants:qualifying.length,
    rawMedian:median(qualifying.map(score)),actualMedian:median(qualifying.map(r=>r.rewardPoints)),
    totalRewardPoints:records.reduce((n,r)=>n+r.rewardPoints,0),
    eligibleMonthlyPasses:records.filter(r=>r.monthlyPassEligible).length,
    fulfillment:ECONOMY_POLICY.fulfillment,
  };
  return world.rewardSettlement;
}
