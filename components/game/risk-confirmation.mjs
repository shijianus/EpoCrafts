export {webSafeActions} from '../../game/config.mjs';

export function riskConfirmation(warning,action,expense=0,balance=0){
 const last=action.type==='mine'&&warning?.lastPick;
 const bankrupt=action.type==='mine'&&warning?.bankruptRisk||expense>0&&balance-expense<700;
 if(!last&&!bankrupt)return null;
 const balanceText=expense>0?'本次支出后余额将低于 7 绿宝石，后续危险可能导致破产结算。':'当前余额低于 7 绿宝石，继续开采可能遭遇破产结算。';
 return {title:last?'这是最后一镐':'破产保护',body:[last?(warning?.resupplyAvailable?'挥出这一镐后，镐子将耗尽。你仍可回营地生产、合成或取得补给，再继续远征。':'挥出这一镐后，镐子将耗尽，可能立即结束本次远征并进入结算。'):'',bankrupt?balanceText:''].filter(Boolean).join(' '),action,button:last?'这就是最后一镐':expense>0?'继续支付':'继续开采',cancel:'我再想想',danger:true};
}
