import {APP_VERSION as VERSION} from './release.mjs';
import {gameDurationMs} from './time.mjs';
import {finds} from './finds.mjs';
import {ARMOR} from './armor.mjs';
import {CAMP_NAMES} from './civilization-data.mjs';
/** Shared, public game definitions. Money is integer hundredths of an emerald. */
export {APP_VERSION as VERSION} from './release.mjs';
export const WORLD_SCHEMA_VERSION = 11;
export const RULES_VERSION = '2026-12-15-v'+VERSION;
const MINING_SPEED = 1.5;
export const miningDurationMs = baseMs=>gameDurationMs(baseMs / MINING_SPEED);
export const MINING_MS = miningDurationMs(330);
export const webSafeActions=new Set(['equip','armor_equip','armor_repair','shield','configure_inventory','configure_hotbar','reorder_inventory','craft','buy','list','purchase','cancel','recycle','supply','enchant','weapon']);
export const SIZE = 10;
// Game hours and days are expressed in elapsed wall-clock milliseconds.
export const HOUR = gameDurationMs(60 * 60 * 1000);
export const DAY = 24 * HOUR;
export const NEXT_ROUND_MS = gameDurationMs(15_000);
export const ONLINE_WINDOW = 30_000;
export const START_BALANCE = 3673;
export const START_WOOD_PICKS = 12;
export const POST_DRAGON_REWARD = 137;
export const PORTAL_CAPACITY = 4;
export const EXPLOSION_FUSE_MS = gameDurationMs(3_000);
export const EXPLOSION_DISPLAY_MS = gameDurationMs(6_000);
export const WEB_MS = gameDurationMs(15_000);
export const TIME_TRAP_MS = gameDurationMs(20_000);
export const AMETHYST_REGROW_MS = gameDurationMs(180_000);
export const CART_CAPACITY = 64;
export const CART_STEP_MS = gameDurationMs(1200);
export const END_EYES_REQUIRED = 12;
export const ITEM_NAMES = {
  ...CAMP_NAMES,
  ...Object.fromEntries(Object.values(ARMOR).map(piece=>[piece.id,piece.name])),
  ...finds,
  stick:'木棍',coal:'煤炭',stone:'石头',copper:'铜锭',iron:'铁锭',redstone:'红石粉',lapis:'青金石',gold:'金锭',diamond:'钻石',emerald:'绿宝石',
  dirt:'泥土',sand:'沙子',red_sand:'红沙',terracotta:'陶瓦',sandstone:'砂岩',deepslate:'深板岩',moss:'苔藓块',dripstone:'滴水石',sculk:'幽匿块',netherrack:'下界岩',soul_sand:'灵魂沙',basalt:'玄武岩',crimson:'绯红菌岩',warped:'诡异菌岩',endstone:'末地石',amethyst:'紫水晶',bedrock:'基岩',
  pearl:'末影珍珠',map:'藏宝图',scope:'望远镜',shield:'盾牌',torch:'火把',bucket:'铁桶',flint:'打火石',obsidian:'黑曜石',trap1:'绊索陷阱',trap2:'红石爆裂陷阱',trap3:'时锁陷阱',
  wood_pickaxe:'木镐',stone_pickaxe:'石镐',copper_pickaxe:'铜镐',iron_pickaxe:'铁镐',gold_pickaxe:'金镐',diamond_pickaxe:'钻石镐',
  tnt:'TNT',creeper:'苦力怕',web:'蜘蛛网',lava:'岩浆',water:'水',chest:'宝箱',empty:'矿物碎屑',warden:'监守者',zombie:'僵尸',skeleton:'骷髅',spider:'蜘蛛',ghast:'恶魂',blaze:'烈焰人',enderman:'末影人',dragon:'末影龙',
  tuff:'凝灰岩',copper_block:'铜块',stone_bricks:'石砖',mossy_stone_bricks:'苔石砖',bookshelf:'书架',oak_planks:'橡木木板',oak_log:'橡木原木',powered_rail:'动力铁轨',redstone_block:'红石块',detector:'一次性红石探测灯',rail:'铁轨',minecart:'运输矿车',calcite:'方解石',smooth_basalt:'平滑玄武岩',amethyst_block:'紫水晶块',budding_amethyst:'紫水晶母岩',amethyst_cluster:'紫水晶簇',cobblestone:'圆石',mossy_cobblestone:'苔石',end_portal_frame:'末地传送门框架',enchanting_table:'附魔台',quartz:'下界石英',nether_gold:'下界金矿石',ancient_debris:'远古残骸',netherite_scrap:'下界合金碎片',netherite_ingot:'下界合金锭',netherite_pickaxe:'下界合金镐',ender_eye:'末影之眼',breeze:'旋风人',bogged:'沼骸',gravel:'沙砾',decorated_pot:'饰纹陶罐'
};
export const PICKS = {
  wood_pickaxe:{id:'wood_pickaxe',name:'木镐',tier:0,durability:2,maxDepth:0,refund:0,nether:false},
  stone_pickaxe:{id:'stone_pickaxe',name:'石镐',tier:1,durability:4,maxDepth:1,refund:0,nether:false},
  copper_pickaxe:{id:'copper_pickaxe',name:'铜镐',tier:2,durability:2,maxDepth:999,refund:0,nether:false},
  iron_pickaxe:{id:'iron_pickaxe',name:'铁镐',tier:3,durability:2,maxDepth:999,refund:0,nether:true},
  gold_pickaxe:{id:'gold_pickaxe',name:'金镐',tier:4,durability:2,maxDepth:999,refund:1,nether:true},
  diamond_pickaxe:{id:'diamond_pickaxe',name:'钻石镐',tier:5,durability:2,maxDepth:999,refund:2,nether:true},
  netherite_pickaxe:{id:'netherite_pickaxe',name:'下界合金镐',tier:6,durability:4,maxDepth:999,refund:2,nether:true}
};
const recipe = (id,costs,description,quantity=1) => ({id,item:id,name:ITEM_NAMES[id],costs,quantity,maxQuantity:99,description});
export const RECIPES = [
  recipe('wood_pickaxe',{stick:2},'仅能挖浅层 2 格，也可采下界石英和金矿露头。'),
  recipe('stone_pickaxe',{stone:2,stick:1},'浅层挖 4 格，中层挖 1 格；深板岩不能替代石头。'),
  recipe('copper_pickaxe',{copper:2,stick:1},'浅层挖 2 格，中层／深层挖 1 格。'),
  recipe('iron_pickaxe',{iron:2,stick:1},'主世界挖 2 格；下界挖 1 格。'),
  recipe('gold_pickaxe',{gold:2,stick:2},'挖 2 格；主世界／下界崩坏返还 1 木棍，末地不返还。'),
  recipe('diamond_pickaxe',{diamond:2,stick:2},'任意普通方块挖 2 格；主世界返 2 木棍，下界返 1 木棍，末地不返还。'),
  recipe('netherite_pickaxe',{diamond_pickaxe:1,netherite_ingot:1},'消耗一把钻石镐和 1 下界合金锭（原附魔不继承）；任意维度挖 4 格。崩坏返 1 钻石，主世界另返 2 木棍，下界／末地另返 1 木棍。'),
  recipe('netherite_scrap',{ancient_debris:1,coal:2},'冶炼远古残骸，得到 1 下界合金碎片。'),
  recipe('netherite_ingot',{netherite_scrap:4,gold:4},'4 下界合金碎片与 4 金锭合成 1 下界合金锭。'),
  recipe('torch',{stick:1,coal:2},'放在已开采空格；记录放置瞬间 3×3 的 TNT、苦力怕与玩家陷阱风险颜色；不显示数量，不探测普通怪物。'),
  recipe('trap1',{redstone:2,stick:1},'伪装普通方块，扣下一位其他玩家 2.37 绿宝石。'),
  recipe('trap2',{redstone:5,iron:1},'伪装普通方块，扣下一位其他玩家 14% 当前余额。'),
  recipe('trap3',{redstone:8,lapis:2},`伪装普通方块，冻结下一位其他玩家 ${TIME_TRAP_MS/1000} 秒。`),
  recipe('bucket',{iron:3},'空桶点击液体取水或岩浆，满桶点击目标倾倒；水火接触生成黑曜石。'),
  recipe('rail',{iron:6,stick:1},'得到 16 节铁轨；选定直线或弯道方向后铺在已挖空的地面。',16),
  recipe('minecart',{iron:5},'放在铁轨上；可装卸最多 64 件基础物资，沿连通轨道运送。'),
  recipe('oak_planks',{stick:2},'得到 4 块橡木木板；像普通方块一样摆放或回收。',4),
  recipe('flint',{coal:3},'点击逐格摆成的黑曜石门框或已有门框点燃；成功激活才消耗。'),
  recipe('shield',{iron:2,stick:2},'获得后自动装备并抵挡一次伤害；可主动收回背包，背包中的盾牌不会自动使用。'),
  recipe('scope',{copper:3,amethyst:1},'一次性私下侦察任意普通方块的原始开奖；不会暴露给其他玩家。'),
  ...Object.values(ARMOR).map(piece=>recipe(piece.id,{[piece.material]:piece.cost},piece.description)),
];
const baseCatalog = [
 ['stick',47],['coal',63],['stone',59],['copper',113],['iron',179],['redstone',131],['lapis',97],['gold',479],['diamond',1087],['amethyst',143],['obsidian',311],
 ['wood_pickaxe',237],['stone_pickaxe',413],['copper_pickaxe',479],['iron_pickaxe',641],['gold_pickaxe',1439],['diamond_pickaxe',2741],['netherite_pickaxe',6571],
 ['tuff',67],['copper_block',237],['calcite',83],['smooth_basalt',89],['amethyst_block',173],['amethyst_cluster',193],['stone_bricks',79],['cobblestone',61],['mossy_cobblestone',79],['quartz',127],['nether_gold',163],['ancient_debris',1799],['netherite_scrap',1937],['netherite_ingot',7931],
 ['detector',299],['rail',89],['minecart',947],['oak_planks',49],['oak_log',97],
 ['torch',173],['shield',617],['bucket',797],['flint',229],['scope',573],['map',1147],
 ['trap1',379],['trap2',887],['trap3',1447],
 ['dirt',47],['sand',47],['red_sand',47],['terracotta',61],['sandstone',61],['deepslate',67],['moss',71],['dripstone',71],['sculk',83],['netherrack',79],['soul_sand',89],['basalt',89],['crimson',89],['warped',89],['endstone',103]
];
export const RAIL_SUPPLIES = ['rail','detector'];
export const CATALOG = baseCatalog.map(([id,base]) => {
 const maxPrice=Math.round(base*1.4),system=[...RAIL_SUPPLIES,'stick','coal','stone','copper','iron','redstone','lapis','wood_pickaxe','stone_pickaxe','copper_pickaxe','iron_pickaxe','torch'].includes(id);
 return {id,item:id,name:ITEM_NAMES[id],price:system?maxPrice:base,minPrice:Math.max(1,Math.round(base*.6)),maxPrice,system,description:PICKS[id]?RECIPES.find(x=>x.id===id).description:'挂单按所设单价出售。'};
});
export const MIN_TRADE_BALANCE = Math.min(...CATALOG.map(x=>x.minPrice));
export const ENCHANTMENTS = [
 {id:'unbreaking',name:'耐久',costs:{lapis:4},price:1237,maxLevel:2,target:'tool',description:'指定镐子增加 2 次当前地质的开采耐久；最多 2 级。跨层按实际耐久换算。'},
 {id:'salvage',name:'回收',costs:{lapis:3},price:819,maxLevel:1,target:'tool',description:'指定镐子崩坏时额外返还 1 根木棍；末地仅下界合金镐可以返还。'},
 {id:'blast_guard',name:'爆炸保护',costs:{lapis:4},price:1331,maxLevel:1,target:'player',description:'TNT、苦力怕、爆裂陷阱伤害降低 30%。'},
 {id:'fire_resistance',name:'火焰抗性',costs:{lapis:5},price:1743,maxLevel:1,target:'player',description:'免疫岩浆后续灼烧；仍承受接触岩浆的即时扣款。'},
 {id:'lava_guard',name:'熔岩护佑',costs:{lapis:4},price:1479,maxLevel:1,target:'player',description:'接触岩浆的即时扣款降低 35%。'},
 {id:'web_guard',name:'蛛网行者',costs:{lapis:3},price:967,maxLevel:1,target:'player',description:'免疫蜘蛛网和时锁陷阱的冻结。'},
 {id:'fortune',name:'时运',costs:{lapis:6},price:2137,maxLevel:1,target:'player',description:'新的开采奖励增加 15%，不影响固定收尾奖励。'},
 {id:'sharpness',name:'锋利',costs:{lapis:5},price:1879,maxLevel:2,target:'weapon',description:'武器伤害每级增加 25%；须先进入下界兑换武器，再进入末地解锁附魔。'}
];
export const WEAPONS = [
 {id:'sword',name:'铁剑',price:1273,costs:{redstone:4},damage:34,cooldown:gameDurationMs(1400),description:'近身攻击同区怪物和末影龙；每次 34 基础伤害。'},
 {id:'bow',name:'附弦弓',price:1947,costs:{redstone:6},damage:47,cooldown:gameDurationMs(1800),description:'远程攻击同区怪物和末影龙；每次 47 基础伤害。'}
];
export const ACHIEVEMENTS = [
 {id:'first_deep',name:'深入地心',description:'本局首位进入深层矿区。',reward:673},
 {id:'first_bucket',name:'水火工程师',description:'本局首位获得铁桶。',reward:337},
 {id:'first_nether',name:'穿越烈焰',description:'本局首位进入下界。',reward:1237},
 {id:'first_end',name:'彼岸先驱',description:'本局首位进入末地。',reward:1637},
 {id:'end_gate_builder',name:'末地之门铸建者',description:'首次开启末地之门时，贡献末影之眼最多的矿工。',reward:1437},
 {id:'dragon_slayer',name:'屠龙者',description:'给予末影龙最后一击。',reward:2973},
 {id:'first_level100',name:'百级传说',description:'本局首位升到 100 级。',reward:2473},
 {id:'first_warden',name:'重返古城',description:'本局首次击杀监守者并解封古城。',reward:1837},
 {id:'first_trade',name:'矿区商人',description:'本局首笔真实玩家成交的卖家。',reward:437}
];
// These are choices between whole regions; a region chooses one material once.
export const ORDINARY_MATERIALS = ['stone','dirt','sand','red_sand','terracotta','sandstone','deepslate','moss','dripstone','sculk','netherrack','soul_sand','basalt','crimson','warped','endstone','tuff','copper_block','stone_bricks','calcite','smooth_basalt','amethyst_block','cobblestone','mossy_cobblestone'];
export const PLACEABLE_ITEMS = [...new Set([...ORDINARY_MATERIALS,'obsidian','copper_block','stone_bricks','mossy_stone_bricks','bookshelf','calcite','smooth_basalt','amethyst_block','cobblestone','mossy_cobblestone','oak_planks','oak_log','rail','detector'])];
export const CART_CARGO_ITEMS = [...new Set([...PLACEABLE_ITEMS,'stick','coal','copper','iron','redstone','lapis','gold','diamond','amethyst','amethyst_cluster','quartz','nether_gold','ancient_debris','netherite_scrap','netherite_ingot'])];
export const BIOMES = {
 shallow:[{id:'swamp',name:'睡莲雾沼',materials:['dirt','moss']},{id:'surface',name:'风化浅矿',materials:['dirt','dirt','sand','red_sand','stone']}],
 middle:[{id:'stone_caves',name:'岩石矿带',materials:['stone','stone','stone','stone','stone','terracotta','sandstone']},{id:'lush_caves',name:'繁茂洞穴',materials:['stone','stone','stone','moss','dirt']},{id:'dripstone_caves',name:'溶洞',materials:['stone','stone','stone','dripstone','sandstone']},{id:'deep_dark',name:'深暗之域',materials:['sculk']}],
 deep:[{id:'deepslate',name:'深板岩矿层',materials:['deepslate']},{id:'lush_caves',name:'深层繁茂洞穴',materials:['deepslate','moss']},{id:'dripstone_caves',name:'深层溶洞',materials:['deepslate','dripstone']},{id:'deep_dark',name:'深暗之域',materials:['sculk']}],
 nether:[{id:'nether_wastes',name:'下界荒地',materials:['netherrack']},{id:'crimson_forest',name:'绯红森林',materials:['crimson','netherrack']},{id:'warped_forest',name:'诡异森林',materials:['warped','netherrack']},{id:'soul_sand_valley',name:'灵魂沙峡谷',materials:['soul_sand','netherrack']},{id:'basalt_deltas',name:'玄武岩三角洲',materials:['basalt','netherrack']}],
 end:[{id:'end_islands',name:'末地荒岛',materials:['endstone']}]
};
// More intermediate rock shelves let miners develop before deep geology.
BIOMES.middle=[BIOMES.middle[0],BIOMES.middle[0],BIOMES.middle[0],BIOMES.middle[1],BIOMES.middle[2]];
export const STRUCTURES = [
 {id:'ancient_city',name:'远古城市',strata:['deep'],materials:['sculk'],bonus:1.65,description:'幽匿街区与古城遗迹；噪声累积后，已解锁等级的矿工继续开采会唤醒监守者，封锁整片区域。'},
 {id:'trial_chamber',name:'试炼密室',strata:['middle','deep'],materials:['tuff'],bonus:1.55,description:'凝灰岩与铜制厅堂；铜块和铜锭富集，等级解锁后遭遇旋风人与沼骸。'},
 {id:'mineshaft',name:'废弃矿井',strata:['middle'],materials:['stone'],bonus:1.35,description:'煤炭富集。两侧场外轨道各有出入口，补齐断轨后矿车会自动进场。'},
 {id:'stronghold',name:'要塞',strata:['deep'],materials:['stone_bricks'],bonus:1.6,description:'石砖建筑群，包含图书馆和末地传送门房间；图书馆是主世界唯一公共附魔地点。'},
 {id:'amethyst_geode',name:'紫水晶晶洞',strata:['middle','deep'],materials:['calcite'],bonus:1.28,description:'平滑玄武岩外壳、方解石与紫水晶块富集；保护母岩，可反复采收再生晶簇。'},
 {id:'dungeon',name:'地牢',strata:['middle'],materials:['mossy_cobblestone'],bonus:1.48,description:'圆石与苔石砌成的地牢；等级解锁后出现僵尸、骷髅或蜘蛛。'},
 {id:'trail_ruins',name:'古迹废墟',strata:['shallow'],materials:['terracotta'],bonus:1.32,description:'浅层遗址与饰纹陶罐，功能道具明显更多；危险高于普通浅矿。'}
];
// TNT/lava/web/water are absolute probabilities per new ordinary tile. Creeper is
// an independent encounter chance after an eligible ordinary reward. Neither
// creepers nor chests are contents in the normal hidden-tile generation pool.
export const BIOME_RISKS = {
 swamp:{tnt:.045,oreTnt:.13,lava:0,creeper:.03,web:.05,water:.06,monsterPool:['bogged','spider'],spawnIntervalMs:gameDurationMs(33000)},
 surface:{tnt:.06,oreTnt:.16,lava:.025,creeper:.045,web:.05,water:.035,monsterPool:['zombie','skeleton','spider'],spawnIntervalMs:gameDurationMs(30_000)},
 stone_caves:{tnt:.075,oreTnt:.18,lava:.045,creeper:.045,web:.055,water:.03,monsterPool:['zombie','skeleton'],spawnIntervalMs:gameDurationMs(30_000)},
 lush_caves:{tnt:.045,oreTnt:.13,lava:.02,creeper:.035,web:.06,water:.09,monsterPool:['spider','zombie'],spawnIntervalMs:gameDurationMs(32_000)},
 dripstone_caves:{tnt:.065,oreTnt:.19,lava:.075,creeper:.04,web:.045,water:.04,monsterPool:['skeleton','spider'],spawnIntervalMs:gameDurationMs(28_000)},
 deepslate:{tnt:.095,oreTnt:.22,lava:.07,creeper:.05,web:.055,water:.025,monsterPool:['zombie','skeleton','enderman'],spawnIntervalMs:gameDurationMs(26_000)},
 deep_dark:{tnt:.11,oreTnt:.25,lava:.055,creeper:.035,web:.04,water:.02,monsterPool:['enderman','skeleton'],spawnIntervalMs:gameDurationMs(24_000)},
 nether_wastes:{oreTnt:0.22,tnt:.055,lava:.14,creeper:0,web:.025,water:.01,monsterPool:['ghast','blaze'],spawnIntervalMs:gameDurationMs(26_000)},
 crimson_forest:{oreTnt:0.2,tnt:.045,lava:.11,creeper:0,web:.04,water:.01,monsterPool:['blaze','enderman'],spawnIntervalMs:gameDurationMs(25_000)},
 warped_forest:{oreTnt:0.17,tnt:.03,lava:.08,creeper:0,web:.025,water:.015,monsterPool:['enderman'],spawnIntervalMs:gameDurationMs(30_000)},
 soul_sand_valley:{oreTnt:0.23,tnt:.065,lava:.12,creeper:0,web:.045,water:.005,monsterPool:['skeleton','ghast'],spawnIntervalMs:gameDurationMs(24_000)},
 basalt_deltas:{oreTnt:0.26,tnt:.075,lava:.19,creeper:0,web:.015,water:.005,monsterPool:['ghast','blaze'],spawnIntervalMs:gameDurationMs(22_000)},
 end_islands:{oreTnt:0.2,tnt:.035,lava:.025,creeper:0,web:.03,water:.025,monsterPool:['enderman'],spawnIntervalMs:gameDurationMs(25_000)}
};
// Structure entries add to the biome's probabilities and replace its monster pool.
export const STRUCTURE_RISKS = {
 ancient_city:{tnt:.02,lava:.005,monsterPool:['enderman','skeleton'],spawnIntervalMs:gameDurationMs(20_000)},
 trial_chamber:{tnt:.025,lava:.005,monsterPool:['breeze','bogged'],spawnIntervalMs:gameDurationMs(18_000)},
 mineshaft:{tnt:.005,web:.04,monsterPool:['spider'],spawnIntervalMs:gameDurationMs(24_000)},
 stronghold:{tnt:.015,monsterPool:['enderman','skeleton'],spawnIntervalMs:gameDurationMs(23_000)},
 amethyst_geode:{tnt:.005,monsterPool:[],spawnIntervalMs:gameDurationMs(35_000)},
 dungeon:{tnt:.015,web:.015,monsterPool:['zombie','skeleton','spider'],spawnIntervalMs:gameDurationMs(20_000)},
 trail_ruins:{tnt:.01,web:.005,monsterPool:['zombie','spider'],spawnIntervalMs:gameDurationMs(27_000)}
};
export const RULE_SUMMARY = [
 '蛛网仅锁定矿图。背包、合成、防具、回收与交易可用。当前格结算后可继续开采，有引信时等引信结清。',
 '木镐仅挖浅层与下界露头。崩坏先补同级，再逐级向上，最后从木镐开始兜底。主世界第四层起可获得钻石并解锁钻石镐。',
 '毒罐立即损毁随机一把镐，接下来两次成功开采各额外损毁一把。睡莲沼泽能解毒灭火，发光浆果会照出邻格危险，滴水石锥会多磨损一次镐。杜鹃花丛补充木棍与火把，紫水晶共鸣能催熟晶簇。',
 '动力轨内置红石且抗爆。矿车 85% 为 TNT、10% 空车、5% 随机物资，最高 50 绿宝石。普通挖格连遇九次 TNT 后下一格免 TNT，矿车无保底。',
 '局内余额为虚拟绿宝石；V2.7.1新局以固定1:1转为结算钻石奖励。V3.0.1新局开采10格或累计10点有效贡献即可纳入奖励核定；200钻石为兑换资格线，演示未连接外部兑换服务。',
 '第1层为浅层、第2–3层为中层、第4层及以下为深层。单个矿区沿用原格数；四人以内建议5层×6列，每增加4名参与矿工推荐深度加1、宽度加2。',
 '推荐范围不是边界；外围首颗末影珍珠需要更多有效开采，之后2.4%基础出现率也随范围降低。人数增加会放宽推荐范围。',
 '普通方块可以回收为对应层级或维度的补给券，购买已解锁镐子；补给券不可兑换绿宝石或钻石。V3.0.1新局工具耗尽后仍可经营营地与补给；历史矿局仅在无可用补给时结算。',
 '初始仅显示木镐、石镐和火把配方。发现材料并进入相应矿层后解锁更多配方；首次挖到岩浆或进入下界后解锁打火石。',
 '首座下界门框建成前，岩浆只从第3层出现、黑曜石从第4层出现；建成后新区域分别放宽至第2层和第3层。原有矿格不会重掷。',
 '铁桶收取可见水或岩浆后，该格液体消失；每桶只能装一份液体，水火接触在允许的矿层生成一块黑曜石。',
 '每个区域只有一种普通基础方块，基岩与水火转化的黑曜石除外。奖励在挖开时自动领取，每格只能领取一次。',
 '火把以颜色记录放置时3×3内未开奖TNT风险，包括矿物背后的炸药；不显示数量，旧颜色不重算。绿色不能排除独立苦力怕等事件。',
 '浅／中／深／下界／末地单格基础奖励上限为5／6／7／9／11；结构、等级与时运全部加成合计至多20%，加成后上限6／7.2／8.4／10.8／13.2。天然绿宝石矿另有稀有大奖，单格总计最多25。',
 'TNT取触发余额14%–23%与分层底扣6／7.50／9／10.50／12中的较高值；爆炸保护再减30%，盾牌可挡一次。退出不能取消已触发的爆炸。',
 '下界门最小3×4、最大5×5；最小门需10块黑曜石，四角完整。每门最多接纳4名不同玩家，每人一次往返。',
 'V3.0.1可用交易珍珠与烈焰粉合成末影之眼；原有下界开采首颗在第12–18次发现，以后每14–20次一颗；集齐12颗并实际开采3个不同下界矿区后才能开启要塞末地门。',
 '进入下界解锁武器，进入末地解锁附魔。附魔只能在末地或要塞图书馆进行；首次主动击杀才开启个人等级。',
 '各地形固定一首区域原声，普通陷阱、爆炸与低余额不换曲；真实交战可短暂进入战斗音乐，结束后续播地区原声。',
 '本局满24游戏小时、屠龙后完成固定5%收尾目标、或屠龙后新玩家超过老玩家时结束。主动退出、余额归零、且无补给的工具耗尽也可结算。',
 '已开启的旧版矿局沿用原进度及结算政策，不重置资产或矿格；新一局自动采用V2.7.1。'
];
