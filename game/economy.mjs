/** V2.7.1 economy. All values use integer hundredths; one settled virtual
 * emerald converts to one diamond reward point in a new V2.7.1 world.
 * Published curves never read a wallet, player identity or settlement cohort.
 * Targets describe one player's final round settlement, not a promised payout.
 * Already paid tile receipts, finalized rounds and old fuse policies are stable.
 */
export const LAYER_TARGETS = Object.freeze({shallow:5000,middle:8000,deep:12000,nether:16000,end:20000});
export const LEGACY_LAYER_TARGETS=Object.freeze({shallow:5000,middle:6000,deep:7000,nether:8000,end:9000});
export const LEGACY_LAYER_SINGLE_CAPS=Object.freeze({shallow:1200,middle:1400,deep:1600,nether:1800,end:2000});
export const LEGACY_LAYER_REWARD_SCALES=Object.freeze({shallow:2.64640038,middle:3.67759491,deep:4.56111111,nether:4.84569535,end:5.24899784});
export const LAYER_BENCHMARK_MINES=Object.freeze({shallow:40,middle:40,deep:80,nether:100,end:100});
export const LAYER_BASE_CAPS = Object.freeze({shallow:500,middle:600,deep:700,nether:900,end:1100});
export const MAX_TOTAL_MINING_BONUS = 1.2;
export const LAYER_SINGLE_CAPS = Object.freeze(Object.fromEntries(Object.entries(LAYER_BASE_CAPS).map(([layer,cap])=>[layer,Math.round(cap*MAX_TOTAL_MINING_BONUS)])));
export const TNT_MINIMUMS = Object.freeze({shallow:600,middle:750,deep:900,nether:1050,end:1200});
// A fuse keeps the policy it committed at ignition. Version 7 was the published
// flat-TNT policy; version 8 keeps its historical fixed per-layer floors.
export const EXPLOSION_POLICY = Object.freeze({version:8,tntMinimums:TNT_MINIMUMS,creeperMinimum:400,netherCreatureMultiplier:1.5,protectionMultiplier:.7});
// These are fixed geological coefficients. Calibrate against complete seeded
// player routes, then validate using different seeds; never fit a live player.
export const LAYER_REWARD_SCALES = Object.freeze({shallow:1.85,middle:4,deep:8.5,nether:10,end:12});
export const LEGACY_REWARD_POLICY = Object.freeze({version:'2.5.2',targetMedian:15000,minMined:10,curvePower:.8,monthlyPassThreshold:20000,fulfillment:'not_connected'});
export const ECONOMY_POLICY = Object.freeze({
  version:'2.7.1',miningPolicyVersion:'2.7.1',monthlyPassThreshold:20000,
  minMined:10,benchmarkOpportunities:40,benchmarkOpportunitiesByStage:LAYER_BENCHMARK_MINES,targetSettlementMeans:LAYER_TARGETS,
  fulfillment:'not_connected',
  benchmark:'One player, one complete round, measured at the deepest stage reached; include real hazard losses and equipment costs. Layer targets are design means, not guaranteed individual awards. Separate controlled-risk reports must disclose supplied equipment and excluded progression costs.',
  settlement:{method:'fixed_conversion',numerator:1,denominator:1,rewardUnit:'diamond',walletUnit:'virtual_emerald',legacyWorlds:'retain_published_contract'},
  mining:{curve:'square-root',layerTargets:LAYER_TARGETS,baseRewardCaps:LAYER_BASE_CAPS,singleRewardCaps:LAYER_SINGLE_CAPS,maxLevelBonus:.2,maxCombinedBonus:.2},
  tnt:{minimums:TNT_MINIMUMS,percentRange:[14,23],protectionMultiplier:.7,rule:'max(minimum,trigger_balance*percent), then protection and remaining-balance cap'},
  explosion:EXPLOSION_POLICY,
});

export function economyLayerKey(region) {
  if(region?.dimension==='nether'||region?.dimension==='end')return region.dimension;
  return region?.stratum||((region?.depth||0)===0?'shallow':region?.depth===1?'middle':'deep');
}
export function layerRewardScale(region) {
  if(region?.generationVersion && region.generationVersion<6){
    return region.dimension==='nether'?2:region.dimension==='overworld'?1+region.depth*.16+Math.max(0,region.depth-2)*.06:1;
  }
  const scales=region?.generationVersion>0&&region.generationVersion<8?LEGACY_LAYER_REWARD_SCALES:LAYER_REWARD_SCALES;
  return scales[economyLayerKey(region)]||1;
}
/** This source-level helper also makes the offline calibration reproducible.
 * The client never supplies amount, scale, bonuses or a target cash payout.
 * Square-root compression narrows rare reward spikes while preserving ordering.
 * The base is capped before bonuses. Structure, level and fortune share a single
 * +20% allowance, and the final hard cap includes every one of those bonuses.
 */
export function rewardAtScale(amount,region,scale,{level=0,fortune=false,rewardPenalty=0}={}) {
  if(!Number.isFinite(amount)||amount<=0)return 0;
  const layer=economyLayerKey(region),baseCap=LAYER_BASE_CAPS[layer]||LAYER_BASE_CAPS.shallow;
  const historical=region?.generationVersion>0&&region.generationVersion<8;
  const caps=historical?LEGACY_LAYER_SINGLE_CAPS:LAYER_SINGLE_CAPS,cap=caps[layer]||caps.shallow;
  if(!Number.isFinite(scale)||scale<=0)return 0;
  const legacy=region?.generationVersion>0&&region.generationVersion<6;
  const base=legacy?amount:Math.sqrt(amount*100);
  const structure=legacy?(region?.structure?.bonus||1):Math.min(1.2,1+Math.max(0,(region?.structure?.bonus||1)-1)*.3);
  const levelBonus=1+Math.min(100,Math.max(0,Number(level)||0))*(legacy?.01:.002);
  const fortuneBonus=fortune?1.15:1;
  const penalty=Math.min(1,Math.max(0,Number(rewardPenalty)||0));
  // The delayed-dragon penalty applies after the cap, so a capped jackpot cannot
  // silently escape a public 50% or 60% reward reduction.
  if(historical)return Math.max(0,Math.round(Math.min(cap,base*scale*structure*levelBonus*fortuneBonus)*(1-penalty)));
  const cappedBase=Math.min(baseCap,base*scale);
  const combinedBonus=Math.min(MAX_TOTAL_MINING_BONUS,structure*levelBonus*fortuneBonus);
  return Math.max(0,Math.round(Math.min(cap,cappedBase*combinedBonus)*(1-penalty)));
}
export function miningCredit(amount,region,options={}) {
  return rewardAtScale(amount,region,layerRewardScale(region),options);
}
/** Return damage before clamping to the player's *remaining* wallet. The caller
 * owns shields and balance deduction, so a shield is consumed exactly once.
 * baseBalance is the wallet frozen when the fuse starts, never the later wallet.
 */
export function explosionCharge({baseBalance=0,percent=0,kind='tnt',region,blastGuard=false,damagePolicyVersion=EXPLOSION_POLICY.version}={}) {
  const balance=Number.isFinite(Number(baseBalance))?Math.max(0,Number(baseBalance)):0;
  const rate=Number.isFinite(Number(percent))?Math.max(0,Number(percent))/100:0;
  // Unversioned legacy fuses retain percentage-only damage. A version-7 fuse
  // retains its original flat 6 TNT floor even after travel or a server upgrade.
  const minimum=damagePolicyVersion>=8
    ?(kind==='tnt'?(TNT_MINIMUMS[economyLayerKey(region)]||TNT_MINIMUMS.shallow):kind==='creeper'?EXPLOSION_POLICY.creeperMinimum:0)
    :damagePolicyVersion>=7?(kind==='tnt'?600:kind==='creeper'?400:0):0;
  const dimension=region?.dimension==='nether'&&kind!=='tnt'?EXPLOSION_POLICY.netherCreatureMultiplier:1;
  return Math.max(1,Math.round(Math.max(minimum,balance*rate)*dimension*(blastGuard?EXPLOSION_POLICY.protectionMultiplier:1)));
}
export function median(values) {
  if(!values.length)return null;
  const ordered=[...values].sort((a,b)=>a-b),mid=Math.floor(ordered.length/2);
  return ordered.length%2?ordered[mid]:(ordered[mid-1]+ordered[mid])/2;
}

/** Current worlds settle independently of who else joined or left the room.
 * Historical worlds without an explicit policy marker retain their published
 * cohort contract. This does not rewrite finalized records or old balances.
 */
export function finalizeRewardPoints(world,now) {
  if(world.rewardSettlement?.finalizedAt!=null)return world.rewardSettlement;
  if(world.economyPolicyVersion!==ECONOMY_POLICY.version)return finalizeLegacyRewardPoints(world,now);
  const records=world.settlements||[];
  const qualifies=record=>Number.isSafeInteger(record.mined)&&record.mined>=ECONOMY_POLICY.minMined||world.participationVersion==='3.0.1'&&record.participationVersion==='3.0.1'&&Number.isSafeInteger(record.contribution?.score)&&record.contribution.score>=10;
  const score=record=>Number.isSafeInteger(record.amount)?Math.max(0,record.amount):0;
  const qualifying=records.filter(qualifies);
  for(const record of records){
    const eligible=qualifies(record);
    record.rewardPoints=eligible?score(record):0;
    record.rewardPolicyVersion=ECONOMY_POLICY.version;
    record.rewardMethod='fixed_conversion';
    record.payoutMode='fixed_1_to_1';
    record.rewardUnit='diamond';
    record.payoutStatus=eligible?'final':'no_qualifying_mines';
    record.rewardFinalizedAt=now;
    record.monthlyPassEligible=record.rewardPoints>=ECONOMY_POLICY.monthlyPassThreshold;
    record.monthlyPassStatus=record.monthlyPassEligible?'eligible_not_connected':'below_threshold';
    const player=world.players?.[record.playerId];
    if(player?.settlement?.id===record.id)Object.assign(player.settlement,record);
  }
  world.rewardSettlement={
    policyVersion:ECONOMY_POLICY.version,finalizedAt:now,status:qualifying.length?'fixed_conversion':'no_qualifying_mines',
    method:'fixed_conversion',payoutMode:'fixed_1_to_1',rewardUnit:'diamond',conversion:{numerator:1,denominator:1},
    targetSettlementMeans:LAYER_TARGETS,monthlyPassThreshold:ECONOMY_POLICY.monthlyPassThreshold,minMined:ECONOMY_POLICY.minMined,
    participants:records.length,qualifyingParticipants:qualifying.length,
    rawMedian:median(qualifying.map(score)),actualMedian:median(qualifying.map(record=>record.rewardPoints)),
    actualMean:qualifying.length?qualifying.reduce((sum,record)=>sum+record.rewardPoints,0)/qualifying.length:null,
    totalRewardPoints:records.reduce((sum,record)=>sum+record.rewardPoints,0),
    eligibleMonthlyPasses:records.filter(record=>record.monthlyPassEligible).length,
    fulfillment:ECONOMY_POLICY.fulfillment,
  };
  return world.rewardSettlement;
}
/** Retained only for rounds created before the fixed-conversion contract. */
function finalizeLegacyRewardPoints(world,now) {
  const policy=LEGACY_REWARD_POLICY,records=world.settlements||[];
  const qualifying=records.filter(r=>Number.isSafeInteger(r.mined)&&r.mined>=policy.minMined);
  const score=r=>Number.isSafeInteger(r.amount)?Math.max(0,r.amount):0;
  const transformed=qualifying.map(r=>Math.pow(score(r),policy.curvePower));
  const transformedMedian=median(transformed);
  const status=!qualifying.length?'no_qualifying_mines':transformedMedian>0?'normalized':'zero_median';
  const denominator=transformedMedian>0?transformedMedian:Math.pow(policy.targetMedian,policy.curvePower);
  const ids=new Set(qualifying.map(r=>r.id));
  for(const record of records){
    const eligible=ids.has(record.id);
    record.rewardPoints=eligible?Math.round(policy.targetMedian*Math.pow(score(record),policy.curvePower)/denominator):0;
    record.payoutMode='cohort_curve';
    record.payoutStatus=eligible?'final':'no_qualifying_mines';
    record.rewardFinalizedAt=now;
    record.monthlyPassEligible=record.rewardPoints>=policy.monthlyPassThreshold;
    record.monthlyPassStatus=record.monthlyPassEligible?'eligible_not_connected':'below_threshold';
    const p=world.players?.[record.playerId];
    if(p?.settlement?.id===record.id)Object.assign(p.settlement,record);
  }
  world.rewardSettlement={
    policyVersion:policy.version,finalizedAt:now,status,payoutMode:'cohort_curve',
    targetMedian:policy.targetMedian,monthlyPassThreshold:policy.monthlyPassThreshold,
    minMined:policy.minMined,curvePower:policy.curvePower,
    participants:records.length,qualifyingParticipants:qualifying.length,
    rawMedian:median(qualifying.map(score)),actualMedian:median(qualifying.map(r=>r.rewardPoints)),
    totalRewardPoints:records.reduce((n,r)=>n+r.rewardPoints,0),
    eligibleMonthlyPasses:records.filter(r=>r.monthlyPassEligible).length,
    fulfillment:policy.fulfillment,
  };
  return world.rewardSettlement;
}
