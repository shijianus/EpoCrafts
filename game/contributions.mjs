import {CONTRIBUTION_REQUIRED} from './civilization-data.mjs';
const ROLES={farming:'农业',forestry:'林业',processing:'加工',building:'建筑',logistics:'物流',combat:'战斗',exploration:'探索',supply:'补给'};
/** Credit outcomes, never a placement, deposit, purchase or client-supplied score.
 * Each outcome has one stable server receipt. Category caps bound both storage
 * and reward qualification; this ledger never creates currency. */
export function recordContribution(w,p,key,role,points=1,now=Date.now()){
 if(w.participationVersion!=='3.0.1'||!p||p.status!=='active'||p.settlementPending||!Object.hasOwn(ROLES,role))return false;
 const ledger=p.contributions??={score:0,roles:{},receipts:{},recent:[]};
 if(Object.hasOwn(ledger.receipts,key)||(ledger.roles[role]||0)>=20)return false;
 const actual=Math.min(points,20-(ledger.roles[role]||0));
 ledger.receipts[key]=true;ledger.roles[role]=(ledger.roles[role]||0)+actual;ledger.score+=actual;
 ledger.recent.unshift({role,name:ROLES[role],points:actual,at:now});ledger.recent=ledger.recent.slice(0,8);
 return true;
}
export function contributionView(p){
 const score=p?.contributions?.score||0;
 return {score,required:CONTRIBUTION_REQUIRED,mined:p?.mined||0,eligible:(p?.mined||0)>=10||score>=CONTRIBUTION_REQUIRED,roles:Object.entries(p?.contributions?.roles||{}).map(([id,points])=>({id,name:ROLES[id],points})),recent:p?.contributions?.recent||[]};
}
