import test from 'node:test';
import assert from 'node:assert/strict';
import {settlementMode,settlementRewardText,settlementPolicyLabel} from '../components/game/settlement-display.mjs';

test('new fixed settlements display the stored diamond reward exactly',()=>{
 const record={amount:24500,rewardPoints:19875,payoutStatus:'final',payoutMode:'fixed_1_to_1'};
 assert.equal(settlementRewardText(record),'198.75 钻石');
 assert.match(settlementPolicyLabel(record),/1:1/);
});

test('unversioned historical records are never relabeled or recalculated as diamonds',()=>{
 const record={amount:4237,rewardPoints:15000,payoutStatus:'final'};
 assert.equal(settlementMode(record),'legacy');
 assert.equal(settlementRewardText(record),'150.00 奖励值');
 assert.match(settlementPolicyLabel(record),/历史规则/);
});

test('a stored record policy takes precedence over the current world policy',()=>{
 const record={amount:6000,rewardPoints:15000,payoutStatus:'final',payoutMode:'cohort_curve'};
 assert.equal(settlementRewardText(record,{payoutMode:'fixed_1_to_1'}),'150.00 奖励值');
});

test('pending and disqualified records never show an invented conversion',()=>{
 assert.equal(settlementRewardText({amount:23000,rewardPoints:null,payoutStatus:'pending_round'},{payoutMode:'fixed_1_to_1'}),'本局结束后按 1:1 核定');
 assert.equal(settlementRewardText({amount:23000,payoutStatus:'no_qualifying_mines'},{payoutMode:'fixed_1_to_1'}),'开采不足 10 格');
});
