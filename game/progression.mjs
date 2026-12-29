import {RECIPES,CATALOG,ITEM_NAMES,PICKS,RAIL_SUPPLIES} from './config.mjs';
import {ARMOR} from './armor.mjs';

export const PROGRESSION_VERSION='2.7.1';
export const isProgressionWorld=w=>w.economyPolicyVersion===PROGRESSION_VERSION;
export const layerStratum=depth=>depth===0?'shallow':depth<=2?'middle':'deep';
const diamondItems=new Set(['diamond','diamond_pickaxe','netherite_pickaxe']);
export function diamondAccess(w,p,id){
  return !diamondItems.has(id)||!isProgressionWorld(w)||(p?.progression?.maxDepth||0)>=3||!!p?.netherUnlocked||!!p?.endUnlocked;
}
export function geologyRules(w){return {lavaMinLayer:w.firstNetherPortalBuiltAt?2:3,obsidianMinLayer:w.firstNetherPortalBuiltAt?3:4};}
export function permitsGeology(w,r,kind){
  if(kind==='diamond')return r.dimension!=='overworld'||r.depth>=3;
  if(!isProgressionWorld(w)||r.dimension!=='overworld')return true;
  const key=kind==='lava'?'lavaMinLayer':'obsidianMinLayer';
  return r.depth+1>=geologyRules(w)[key];
}

/** A soft area budget, never a wall. Count participating miners, not refreshes
 * or spectators; departed miners no longer increase future expansion pressure. */
export function expansionBudget(w){
  const participants=Math.max(1,Object.values(w.players||{}).filter(p=>p.status==='active').length);
  const groups=Math.floor((participants-1)/4);
  return {participants,recommendedDepth:5+groups,recommendedWidth:6+groups*2,recommendedRegions:(5+groups)*(6+groups*2)};
}
export function pearlPacing(w,r){
  const b=expansionBudget(w);
  const peers=Object.values(w.regions||{}).filter(v=>v.dimension===r.dimension);
  const xs=peers.map(v=>v.gx),ys=peers.map(v=>v.gy);
  const width=Math.max(...xs,0)-Math.min(...xs,0)+1,depth=Math.max(...ys,0)+1;
  const pressure=Math.max(0,peers.length/b.recommendedRegions-1)*.9+
    Math.max(0,width/b.recommendedWidth-1)*1.1+Math.max(0,depth/b.recommendedDepth-1)*1.25;
  const factor=(1+pressure)*(w.endUnlocked?2:1);
  const ceiling=Math.max(23,Math.floor((r.total||100)*.9));
  return {...b,factor,firstAt:Math.min(ceiling,Math.ceil((r.firstPearlAt||23)*factor)),maxFirst:Math.min(ceiling,Math.ceil(23*factor)),subsequentRate:.024/factor,eligibilityRate:1/factor};
}

const tiers=['shallow','middle','deep','nether','end'];
const labels={shallow:'浅层补给券',middle:'中层补给券',deep:'深层补给券',nether:'下界补给券',end:'末地补给券'};
const materialGroups={
  shallow:['stone','dirt','sand','red_sand','terracotta','sandstone'],
  middle:['moss','dripstone','tuff','copper_block','cobblestone','mossy_cobblestone','calcite','smooth_basalt','amethyst_block'],
  deep:['deepslate','sculk','stone_bricks'],
  nether:['netherrack','soul_sand','basalt','crimson','warped'],
  end:['endstone'],
};
export const RECYCLE_MATERIALS=Object.freeze(Object.fromEntries(Object.entries(materialGroups).flatMap(([tier,items])=>items.map(item=>[item,{tier,creditPerUnit:1}]))));
/** Physical stacks stay interoperable with crafting and carts. Origin counts
 * sum to the stack, and never get upgraded merely by moving to another layer.
 * Legacy/imported/traded quantities without a receipt use the material's
 * conservative fallback tier; untracked withdrawals retire higher tiers first. */
export function normalizeOrigins(p,item){
  const definition=RECYCLE_MATERIALS[item];if(!definition)return null;
  p.materialOrigins=p.materialOrigins||{};
  const ledger=p.materialOrigins[item]||(p.materialOrigins[item]={});
  for(const tier of Object.keys(ledger))if(!tiers.includes(tier)||!Number.isSafeInteger(ledger[tier])||ledger[tier]<0)delete ledger[tier];
  const quantity=Math.max(0,p.inventory?.[item]||0),sum=tiers.reduce((n,t)=>n+(ledger[t]||0),0);
  if(sum<quantity)ledger[definition.tier]=(ledger[definition.tier]||0)+quantity-sum;
  if(sum>quantity){let remove=sum-quantity;for(const tier of [...tiers].reverse()){const n=Math.min(remove,ledger[tier]||0);ledger[tier]=(ledger[tier]||0)-n;remove-=n;}}
  return ledger;
}
export function recordOrigin(p,item,quantity,tier){
  if(!RECYCLE_MATERIALS[item])return;
  const ledger=p.materialOrigins?.[item]||{};
  const source=tiers.includes(tier)?tier:RECYCLE_MATERIALS[item].tier;
  ledger[source]=(ledger[source]||0)+quantity;
  p.materialOrigins=p.materialOrigins||{};p.materialOrigins[item]=ledger;
}
export function spendOrigin(p,item,quantity,selectedTier=null){
  const ledger=normalizeOrigins(p,item);if(!ledger)return {};
  const used={};let remaining=quantity;
  for(const tier of selectedTier?[selectedTier]:tiers){const n=Math.min(remaining,ledger[tier]||0);if(n){used[tier]=n;ledger[tier]-=n;remaining-=n;}}
  return used;
}
export const SUPPLY_OFFERS=Object.freeze([
  {id:'shallow_wood',tier:'shallow',item:'wood_pickaxe',cost:3},
  {id:'shallow_stone',tier:'shallow',item:'stone_pickaxe',cost:6},
  {id:'middle_copper',tier:'middle',item:'copper_pickaxe',cost:3},
  {id:'middle_iron',tier:'middle',item:'iron_pickaxe',cost:5},
  {id:'deep_iron',tier:'deep',item:'iron_pickaxe',cost:4},
  {id:'deep_diamond',tier:'deep',item:'diamond_pickaxe',cost:7},
  {id:'nether_iron',tier:'nether',item:'iron_pickaxe',cost:3},
  {id:'nether_gold',tier:'nether',item:'gold_pickaxe',cost:4},
  {id:'nether_diamond',tier:'nether',item:'diamond_pickaxe',cost:5},
  {id:'end_diamond',tier:'end',item:'diamond_pickaxe',cost:5},
  {id:'end_netherite',tier:'end',item:'netherite_pickaxe',cost:8},
]);

/** Knowledge is only derived from owned items and personally reached locations.
 * Neither this function nor the public guide inspects hidden tile outcomes. */
export function updateProgression(w,p){
  if(!isProgressionWorld(w)||!p||p.status!=='active')return;
  const s=p.progression||(p.progression={known:{},recipes:{},maxDepth:0,lavaFound:false});
  s.known=s.known||{};s.recipes=s.recipes||{};
  p.supplyCredits=p.supplyCredits||Object.fromEntries(tiers.map(t=>[t,0]));
  for(const [item,n] of Object.entries(p.inventory||{}))if(n>0)s.known[item]=true;
  for(const item of Object.keys(RECYCLE_MATERIALS))normalizeOrigins(p,item);
  const r=w.regions[p.regionId];
  if(r?.dimension==='overworld')s.maxDepth=Math.max(s.maxDepth||0,r.depth);
  const has=item=>!!s.known[item],middle=s.maxDepth>=1,deep=s.maxDepth>=3,nether=!!p.netherUnlocked;
  const rules={
    wood_pickaxe:true,stone_pickaxe:true,torch:true,
    copper_pickaxe:middle&&has('copper'),iron_pickaxe:middle&&has('iron'),
    gold_pickaxe:deep&&has('gold'),diamond_pickaxe:diamondAccess(w,p,'diamond')&&has('diamond'),
    netherite_scrap:nether&&has('ancient_debris'),netherite_ingot:nether&&has('netherite_scrap'),
    netherite_pickaxe:nether&&has('netherite_ingot'),
    bucket:middle&&has('iron'),shield:middle&&has('iron'),
    scope:middle&&has('amethyst')&&has('copper'),
    flint:!!s.lavaFound||nether,
    trap1:middle&&has('redstone'),trap2:deep&&has('redstone')&&has('iron'),
    trap3:nether&&has('lapis'),rail:middle&&has('iron')&&p.mined>=8,
    minecart:middle&&has('iron')&&p.mined>=12,oak_planks:p.mined>=4,
  };
  for(const [id,ready]of Object.entries(rules))if(ready)s.recipes[id]=true;
  for(const piece of Object.values(ARMOR))if(has(piece.material)&&(piece.material==='iron'?middle:deep)||has(piece.material)&&nether)s.recipes[piece.id]=true;
}
export function recipeUnlocked(w,p,id){
 if(!diamondAccess(w,p,id))return false;
 const armor=ARMOR[id];
 if(armor)return !!p&&(!!p.progression?.known?.[armor.material]||(p.inventory?.[armor.material]||0)>0)&&
  (Math.max(p.progression?.maxDepth||0,w.regions[p.regionId]?.depth||0)>=(armor.material==='iron'?1:3)||!!p.netherUnlocked||!!p.endUnlocked);
 return !isProgressionWorld(w)||!!p?.progression?.recipes?.[id];
}
export function productUnlocked(w,p,id){
  if(!diamondAccess(w,p,id))return false;
  if(!isProgressionWorld(w))return true;
  if(RAIL_SUPPLIES.includes(id))return true;
  if(RECIPES.some(r=>r.id===id))return recipeUnlocked(w,p,id);
  return ['stick','coal','stone'].includes(id)||!!p?.progression?.known?.[id];
}
function tierUnlocked(p,tier){
  if(tier==='end')return !!p.endUnlocked;
  if(tier==='nether')return !!p.netherUnlocked;
  return tier==='shallow'||(p.progression?.maxDepth||0)>=(tier==='middle'?1:3);
}
export function availableSupplyOffers(w,p){
  if(!isProgressionWorld(w)||!p)return [];
  return SUPPLY_OFFERS.filter(o=>tierUnlocked(p,o.tier)&&recipeUnlocked(w,p,o.item));
}
export function recyclingView(w,p){
  if(!isProgressionWorld(w)||!p)return {unlocked:false,balances:[],materials:[],offers:[]};
  const materials=Object.entries(RECYCLE_MATERIALS).flatMap(([item,d])=>tiers.filter(tier=>(p.materialOrigins?.[item]?.[tier]||0)>0).map(tier=>({id:`${item}:${tier}`,item,name:ITEM_NAMES[item],available:p.materialOrigins[item][tier],creditPerUnit:d.creditPerUnit,tier,label:labels[tier]})));
  const balances=tiers.filter(t=>tierUnlocked(p,t)||p.supplyCredits?.[t]>0).map(t=>({tier:t,label:labels[t],credits:p.supplyCredits?.[t]||0}));
  const offers=availableSupplyOffers(w,p).map(o=>({...o,name:ITEM_NAMES[o.item],label:labels[o.tier],available:Math.floor((p.supplyCredits?.[o.tier]||0)/o.cost)}));
  return {unlocked:!!p.progression?.recycled||materials.length>0||balances.some(b=>b.credits>0),balances,materials,offers};
}
export function canRecoverTool(w,p){
  if(!isProgressionWorld(w))return false;
  const supplies={...p.supplyCredits};
  for(const [id,d]of Object.entries(RECYCLE_MATERIALS))for(const [tier,n]of Object.entries(p.materialOrigins?.[id]||{}))supplies[tier]=(supplies[tier]||0)+n*d.creditPerUnit;
  if(availableSupplyOffers(w,p).some(o=>(supplies[o.tier]||0)>=o.cost))return true;
  if(RECIPES.some(r=>PICKS[r.id]&&recipeUnlocked(w,p,r.id)&&Object.entries(r.costs).every(([id,n])=>PICKS[id]?p.tools.filter(t=>t.type===id).length>=n:(p.inventory[id]||0)>=n)))return true;
  return CATALOG.some(c=>c.system&&PICKS[c.id]&&productUnlocked(w,p,c.id)&&p.balance>c.price);
}
export function progressionView(w,p){
  if(!isProgressionWorld(w)||!p)return null;
  const s=p.progression||{},recycling=recyclingView(w,p),count=RECIPES.filter(r=>recipeUnlocked(w,p,r.id)).length;
  let next;
  if(!p.tools.length&&canRecoverTool(w,p))next={title:'补上一把镐，再出发',description:'普通方块可以回收成补给券；也可用矿石合成或在交易行购买。',actionLabel:'回收与补给',target:'recycle'};
  else if(p.mined<3)next={title:'开采你的第一片矿层',description:'点击未开采方块。发现的材料会自动进入背包；火把可以帮助排查附近风险。',target:'mine',progress:p.mined,total:3};
  else if(!s.usedTorch)next={title:'先用火把排查',description:'把火把放在挖空处，观察附近颜色，再决定下一镐。绿色仍不能排除所有怪物事件。',target:'mine'};
  else if(!s.recycled&&recycling.unlocked)next={title:'让普通方块继续发挥作用',description:'把石头、泥土等换成对应补给券，再兑换镐子。补给券不会增加结算钻石。',actionLabel:'打开回收',target:'recycle'};
  else if((s.maxDepth||0)<1)next={title:'寻找通向中层的裂隙',description:'开采时发现末影珍珠会自动扩出新区。第2–3层为中层，点击已连接矿区即可前往。',target:'routes'};
  else if(!s.lavaFound&&!p.netherUnlocked)next={title:'深入第3层，认识岩浆',description:'首次下界门建成前，岩浆从第3层出现；亲手发现后解锁打火石配方。先备好铁桶。',target:'routes'};
  else if((s.maxDepth||0)<3&&!p.netherUnlocked)next={title:'前往第4层收集黑曜石',description:'首次门框需要10块黑曜石。水只能收取一次；在深层用水与岩浆接触也能制成黑曜石。',target:'routes'};
  else if(!p.netherUnlocked)next={title:'点亮第一座下界门',description:'在深层挖出3×4空地，以10块黑曜石围框，并用打火石点燃。备好铁镐再进入。',target:'craft'};
  else if(!p.endUnlocked)next={title:'完成下界远征',description:'共同收集12颗末影之眼，并实际开采3个不同下界矿区，再去要塞开启末地之门。',target:'routes',progress:w.endGate?.eyes||0,total:12};
  else next={title:'用观察为远征收尾',description:'末地可解锁附魔。继续排查风险、准备战斗，或主动结算保住本局收获。',target:'mine'};
  return {stageName:p.endUnlocked?'末地远征':p.netherUnlocked?'下界远征':(s.maxDepth||0)>=3?'深层探索':(s.maxDepth||0)>=1?'中层探索':'初入矿山',unlockedRecipeCount:count,lockedRecipeCount:RECIPES.length-count,next};
}
