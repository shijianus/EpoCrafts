import {ITEM_NAMES} from '../../game/config.mjs';

type Coordinate={x:number;y:number};
type Stage={
 show?:string;item?:string|null;targets?:Coordinate[];recipes?:string[];piece?:{type:string;id:string};
 zombie?:boolean;local?:boolean;price?:number;index?:number;
};
type UI={
 bag:boolean;tab:string;held:string;mode:string;available:boolean;stoneSelected:boolean;actorIsSeller:boolean;
 chest:boolean;slot:number;quantity:number;web:number;miningLocked:boolean;kind:string;
};
const cell=({x,y}:Coordinate)=>`.world-region.is-primary .practice-tile[data-x="${x}"][data-y="${y}"]`;
const action=(id:string)=>`[data-practice-action="${id}"]`;
const closeBag=action('close-bag');
const bag='.configurable-hotbar .bag-slot';
const slots='.configurable-hotbar [data-slot-item]';
const stone='[data-bag-item="stone"]';
const stoneRecipe='.recipe-card[data-recipe="stone_pickaxe"]';
const material='.recycling-material[data-recycle="stone"]';
const offer='.recycling-offer[data-supply="shallow_stone"]';
const toolName=(item:string)=>item==='pick'?'镐子':ITEM_NAMES[item as keyof typeof ITEM_NAMES]||item;
const panels:Record<string,string>={bag:'背包',craft:'合成',armor:'防具',trade:'交易',recycle:'回收'};

// Keep the visible instruction, its pointer and equivalent input paths together.
export function cue(text:string,targets='',tag='',allow=''){
 return {text,targets,tag,allow};
}
export function practiceGuideCue(stage:Stage,ui:UI){
 const panel=({assign:'bag',craft:'craft','armor-craft':'craft',armor:'armor','armor-repair':'armor',list:'trade',buy:'trade',seller:'trade',recycle:'recycle',supply:'recycle'} as Record<string,string>)[stage.show||''];
 if(panel){
  if(!ui.bag){
   if(panel==='bag'||panel==='recycle')return cue('点击底部快捷栏最右侧的背包。',bag,'打开背包');
   const name=panel==='craft'?'工作台':panels[panel];
   return cue(`点击底部的「${name}」。`,action(panel),name,bag);
  }
  if(ui.tab!==panel)return cue(`点击面板顶部的「${panels[panel]}」。`,`[data-practice-tab="${panel}"]`,panels[panel]);
 }
 if(stage.show==='assign'){
  if(!ui.stoneSelected)return cue('点击背包里的「石头」。',stone,'选中石头','.bag-search :is(button,input), .bag-filter button, .bag-pagination button');
  return cue('点击底部快捷栏任意一格，放入石头。',slots,'选择一格',`.assign-slot-buttons button, .backpack-hotbar button, ${stone}`);
 }
 if(stage.show==='chest')return ui.chest?cue('查看收获后，点击宝箱右上角的「×」。','.chest-loot button','关闭宝箱'):cue('正在打开宝箱…');
 if(stage.show==='wait')return cue(ui.web?`已放好石头，等待束缚解除（${ui.web} 秒）。`:ui.kind==='rail_tnt'?'等待探测灯亮起，先不要打开矿车。':'观察轨道上的矿车，通车后自动推进。');
 if(ui.bag&&!panel){
  if(ui.kind==='inventory'&&stage.item==='stone'&&ui.slot>0)return cue(`点击底部快捷栏第 ${ui.slot} 格，拿起石头并收起背包。`,`${slots}[data-slot-item="stone"]`,'拿起石头',`${action('tool-stone')}, ${closeBag}, ${bag}`);
  return cue('点击面板右上角的「×」，收起背包。',closeBag,'收起背包',bag);
 }
 const tier='.recycling-tiers button';
 switch(stage.show){
  case 'armor-craft':return cue('任选一件护具，点击配方下的「制作」。',`.recipe-card:is(${stage.recipes?.map(id=>`[data-recipe="${id}"]`).join(',')}) .recipe-bottom button:enabled`,'制作护具');
  case 'craft':{
   const adjust=`${stoneRecipe} .craft-batch-controls :is(button,input)`;
   return ui.quantity>=5?cue(`点击石镐配方的「制作 ×${ui.quantity}」。`,`${stoneRecipe} .recipe-bottom button`,'制作石镐',adjust):cue('点击石镐配方里的「5」，选择制作次数。',`${stoneRecipe} [data-quantity="5"]`,'选择 5 次',adjust);
  }
  case 'armor':return cue('点击护具，选择「穿戴」。','.armor-actions [data-armor-action="equip"]','穿戴','.armor-item-cell, .armor-filters button');
  case 'armor-repair':{
   const piece=`[data-armor-id="${stage.piece?.id}"]`;
   return cue('选中刚受损的护具，点击「修补」。',`${piece}[aria-pressed="false"], .armor-panel:has(${piece}[aria-pressed="true"]) [data-armor-action="repair"]`,'修补护具','.armor-filters button');
  }
  case 'list':
   if(!ui.actorIsSeller)return cue('点击「切换卖家」继续上架。',action('seller'),'切换卖家');
   return stage.price?cue(`将单价改为 ${stage.price===45?'0.40':'0.45'}，再点击「确认上架」。`,'.practice-market form [name="price"], .practice-market form button','更改单价','.practice-market form input'):
    cue('保留默认单价 0.40，点击「确认上架」。','.practice-market form button','确认上架','.practice-market form input');
  case 'buy':return ui.actorIsSeller?cue('点击「切换买家」，比较两笔单价。',action('buyer'),'切换买家'):cue('比较单价，点击一笔煤炭挂单的「购买」。','.practice-market .listings button','购买','.practice-market .market-filters :is(input,select)');
  case 'seller':return cue('点击「切换卖家」，查看自动到账。',action('seller'),'切换卖家');
  case 'recycle':{
   const adjust=`${material} .recycling-quantity :is(button,input), ${tier}`;
   return ui.quantity>=8?cue(`点击石头下的「卖出 ×${ui.quantity}」。`,`${material} .recycling-exchange button`,'卖出石头',adjust):cue('在浅层石头的数量栏点击「8」。',`${material} [data-quantity="8"]`,'选择 8 块',adjust);
  }
  case 'supply':return cue('找到浅层石镐，点击「购买 ×1」。',`${offer} .recycling-exchange button`,'购买石镐',`${tier}, ${offer} .recycling-quantity :is(button,input)`);
  case 'cart':return cue('点击亮灯旁的矿车，触发车内的 TNT。','.world-region.is-primary .through-cart','打开矿车');
  case 'end-gate':return cue(stage.index===0?'点击要塞门房，开启末地之门。':'再次点击传送门，进入末地。','.world-region.is-primary [data-practice-portal="end"]','点击传送门');
  case 'return':return cue('点击「从入口返回主世界」。','.practice-return','返回主世界');
  case 'travel':return cue(stage.local?'点击矿脉图中亮起的新矿区。':'点击矿脉图中的原矿区，返回出发地。','.world-mini-region:not(.current)','前往矿区','.practice-region-links button:enabled');
  case 'fuse':return cue('点击苦力怕进行攻击，或等引信结束。','.fuse-fusing .fuse-entity','攻击');
  case 'warden':return cue('反复点击监守者，直到矿区解封。','.warden-lock-entity','攻击监守者','.warden-lock-content div button:last-child');
  case 'dragon':return cue('冷却结束后，继续点击「攻击末影龙」。','.practice-combat button','攻击末影龙');
 }
 const item=stage.item;
 const held=ui.available&&(item==='pick'?ui.mode==='mine':ui.held===item);
 if(item&&!held){
  const name=toolName(item),tool=action(`tool-${item}`);
  return ui.slot>0?cue(`点击底部快捷栏第 ${ui.slot} 格「${name}」。`,`${slots}[data-slot-item="${item}"]`,`拿起${name}`,tool):cue(`点击底部工具「${name}」。`,tool,`拿起${name}`);
 }
 if(stage.show==='map')return cue('点击快捷栏上方的「使用 · F」标记宝箱。','.held-item-label button','使用藏宝图',cell({x:4,y:4}));
 if(stage.show==='structure'&&stage.targets?.length)return cue('点击亮起的矿格开采，也可以切换遗迹。',cell(stage.targets[0]),'开采','.practice-structure-controls :is(button,select), .world-region.is-primary .practice-tile');
 const points=[...(stage.targets||[])];
 if(stage.zombie)points.push({x:7,y:4});
 if(!points.length)return cue('等待当前操作结算。');
 const {x,y}=points[0],where=`(${x+1},${y+1})`;
 const verb=stage.zombie&&!stage.targets?.length?'接近僵尸':item==='pick'?(ui.kind==='inventory'?'回收石头':'开采'):item==='bucket'?(stage.index===2?'收水':'倒水'):item==='scope'?'侦察':item==='flint'?(ui.kind==='rail_fire'?'烧轨':'点火'):item==='rail'?'铺轨':item?'放置'+toolName(item):'进入传送门';
 const text=ui.miningLocked&&item==='pick'?'正在开采，等这一格结算后再点击。':points.length===1?`点击矿格 ${where}，${verb}。`:item==='scope'||stage.show==='armor-trial'?`点击任一亮起的矿格，${verb}。`:`逐个点击亮起的矿格${verb}，还剩 ${points.length} 格。`;
 return cue(text,points.map(cell).join(', '),verb);
}
