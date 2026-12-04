import test from 'node:test';
import assert from 'node:assert/strict';
import {ECONOMY_POLICY,finalizeRewardPoints,median,layerRewardScale,LAYER_TARGETS,LAYER_SINGLE_CAPS} from '../game/economy.mjs';

function cohort(amounts,mined=20){
 const records=amounts.map((amount,i)=>({id:'settled-'+i,playerId:'p-'+i,amount,mined}));
 return {settlements:records,players:Object.fromEntries(records.map(r=>[r.playerId,{settlement:structuredClone(r)}]))};
}
test('end-round reward points preserve raw emeralds and ordering with median 150',()=>{
 const raw=[0,5000,10000,20000,35000,50000],w=cohort(raw),result=finalizeRewardPoints(w,1000);
 assert.deepEqual(w.settlements.map(r=>r.amount),raw);
 assert.ok(Math.abs(result.actualMedian-15000)<=.5);
 assert.equal(w.settlements[0].rewardPoints,0);
 for(let i=1;i<raw.length;i++)assert.ok(w.settlements[i].rewardPoints>w.settlements[i-1].rewardPoints);
 assert.deepEqual(w.players['p-3'].settlement,w.settlements[3]);
 assert.equal(result.status,'normalized');
});
test('reward normalization is final and idempotent, never changes mining outcomes or balances',()=>{
 const w=cohort([10_000,15_000,30_000]);w.regions={secret:{tiles:[{outcome:{kind:'emerald',amount:7171},secondaryTnt:{percent:20}}]}};w.players['p-0'].balance=12345;
 const before=structuredClone(w.regions),first=structuredClone(finalizeRewardPoints(w,1234));
 assert.deepEqual(finalizeRewardPoints(w,9999),first);assert.equal(w.players['p-0'].balance,12345);assert.deepEqual(w.regions,before);
});
test('zero-median and empty cohorts are reported honestly without minting rewards for bankrupt players',()=>{
 const w=cohort([0,0,50_000]),result=finalizeRewardPoints(w,100);
 assert.equal(result.status,'zero_median');assert.equal(result.actualMedian,0);assert.equal(w.settlements[0].rewardPoints,0);assert.ok(w.settlements[2].rewardPoints>20000);
 const idle=cohort([3673,10000],0);assert.equal(finalizeRewardPoints(idle,100).status,'no_qualifying_mines');assert.ok(idle.settlements.every(r=>r.rewardPoints===0));
});
test('pass qualification is a disclosed threshold, not an automatically delivered subscription',()=>{
 const w=cohort([10000,15000,60000]);finalizeRewardPoints(w,100);
 assert.equal(w.settlements[2].monthlyPassEligible,true);assert.equal(w.settlements[2].monthlyPassStatus,'eligible_not_connected');
 assert.equal(w.rewardSettlement.fulfillment,'not_connected');assert.equal(ECONOMY_POLICY.monthlyPassThreshold,20000);
});
test('normalization reaches the median target for odd and even seeded cohorts without rank inversion',()=>{
 let state=24024;const rnd=()=>{state=(Math.imul(state,1664525)+1013904223)>>>0;return state/4294967296;};
 for(let n=1;n<=64;n++){
  const raw=Array.from({length:n},()=>Math.round(1+rnd()*1000000)),w=cohort(raw);finalizeRewardPoints(w,1);
  assert.ok(Math.abs(median(w.settlements.map(r=>r.rewardPoints))-15000)<=.5);
  const sorted=w.settlements.sort((a,b)=>a.amount-b.amount);
  for(let i=1;i<n;i++)assert.ok(sorted[i].rewardPoints>=sorted[i-1].rewardPoints);
 }
});
test('legacy coefficients remain identifiable and new layers use fixed capped calibration factors',()=>{
 assert.equal(layerRewardScale({generationVersion:5,dimension:'nether',depth:3}),2);
 assert.equal(layerRewardScale({generationVersion:5,dimension:'overworld',depth:3}),1.54);
 const amounts=['shallow','middle','deep','nether','end'].map(stratum=>layerRewardScale({generationVersion:6,dimension:['nether','end'].includes(stratum)?stratum:'overworld',stratum,depth:1}));
 assert.ok(amounts.every(n=>Number.isFinite(n)&&n>0));
 const layers=Object.keys(LAYER_TARGETS);for(let i=1;i<layers.length;i++){assert.ok(LAYER_TARGETS[layers[i]]>LAYER_TARGETS[layers[i-1]]);assert.ok(LAYER_SINGLE_CAPS[layers[i]]>LAYER_SINGLE_CAPS[layers[i-1]]);}
});
