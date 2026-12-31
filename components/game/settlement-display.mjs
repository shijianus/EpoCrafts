/** Stored settlements remain authoritative, including archives from the old
 * cohort curve. Presentation must never convert old balances a second time. */
export function settlementMode(record={},round={}){
 const declared=record?.payoutMode||round?.rewardSettlement?.payoutMode||round?.payoutMode;
 if(declared==='fixed_1_to_1')return 'fixed_1_to_1';
 if(declared==='cohort_curve')return 'cohort_curve';
 return 'legacy';
}

export function settlementRewardText(record={},round={}){
 const fixed=settlementMode(record,round)==='fixed_1_to_1';
 if(record?.payoutStatus==='final'&&Number.isFinite(Number(record.rewardPoints))&&record.rewardPoints!=null){
  const value=(Number(record.rewardPoints)/100).toFixed(2);
  return `${value} ${fixed?'钻石':'奖励值'}`;
 }
 if(record?.payoutStatus==='no_qualifying_mines')return record.participationVersion==='3.0.1'?'开采与有效贡献尚未达标':'开采不足 10 格';
 if(record?.payoutStatus==='zero_median')return '旧规则 · 中位数为零';
 return fixed?'本局结束后按 1:1 核定':'旧规则 · 本局结束后核定';
}

export function settlementPolicyLabel(record={},round={}){
 return settlementMode(record,round)==='fixed_1_to_1'?'V2.7.1 · 绿宝石 / 钻石奖励固定 1:1':'历史规则 · 保留原结算记录';
}
