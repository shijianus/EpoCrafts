/** Shared, public game definitions. Money is integer hundredths of an emerald. */
export const VERSION = '2.5.1';
export const WORLD_SCHEMA_VERSION = 8;
export const RULES_VERSION = '2026-11-23-v2.5.1';
export const SIZE = 10;
export const DAY = 24 * 60 * 60 * 1000;
export const HOUR = 60 * 60 * 1000;
export const ONLINE_WINDOW = 30_000;
export const START_BALANCE = 3673;
export const START_WOOD_PICKS = 12;
export const POST_DRAGON_REWARD = 137;
export const PORTAL_CAPACITY = 4;
export const EXPLOSION_FUSE_MS = 3_000;
export const EXPLOSION_DISPLAY_MS = 6_000;
export const TNT_MIN_LOSS = 600;
export const AMETHYST_REGROW_MS = 180_000;
export const END_EYES_REQUIRED = 12;
export const ITEM_NAMES = {
  stick:'木棍',coal:'煤炭',stone:'石头',copper:'铜锭',iron:'铁锭',redstone:'红石粉',lapis:'青金石',gold:'金锭',diamond:'钻石',emerald:'绿宝石',
  dirt:'泥土',sand:'沙子',red_sand:'红沙',terracotta:'陶瓦',sandstone:'砂岩',deepslate:'深板岩',moss:'苔藓块',dripstone:'滴水石',sculk:'幽匿块',netherrack:'下界岩',soul_sand:'灵魂沙',basalt:'玄武岩',crimson:'绯红菌岩',warped:'诡异菌岩',endstone:'末地石',amethyst:'紫水晶',bedrock:'基岩',
  pearl:'末影珍珠',map:'藏宝图',scope:'望远镜',shield:'盾牌',torch:'火把',bucket:'铁桶',flint:'打火石',obsidian:'黑曜石',trap1:'绊索陷阱',trap2:'红石爆裂陷阱',trap3:'时锁陷阱',
  wood_pickaxe:'木镐',stone_pickaxe:'石镐',copper_pickaxe:'铜镐',iron_pickaxe:'铁镐',gold_pickaxe:'金镐',diamond_pickaxe:'钻石镐',
  tnt:'TNT',creeper:'苦力怕',web:'蜘蛛网',lava:'岩浆',water:'水',chest:'宝箱',empty:'矿物碎屑',warden:'监守者',zombie:'僵尸',skeleton:'骷髅',spider:'蜘蛛',ghast:'恶魂',blaze:'烈焰人',enderman:'末影人',dragon:'末影龙',
  tuff:'凝灰岩',copper_block:'铜块',stone_bricks:'石砖',mossy_stone_bricks:'苔石砖',bookshelf:'书架',oak_planks:'橡木木板',oak_log:'橡木支架',rail:'铁轨',minecart:'运输矿车',calcite:'方解石',smooth_basalt:'平滑玄武岩',amethyst_block:'紫水晶块',budding_amethyst:'紫水晶母岩',amethyst_cluster:'紫水晶簇',cobblestone:'圆石',mossy_cobblestone:'苔石',end_portal_frame:'末地传送门框架',enchanting_table:'附魔台',quartz:'下界石英',nether_gold:'下界金矿石',ancient_debris:'远古残骸',netherite_scrap:'下界合金碎片',netherite_ingot:'下界合金锭',netherite_pickaxe:'下界合金镐',ender_eye:'末影之眼',breeze:'旋风人',bogged:'沼骸',gravel:'沙砾',decorated_pot:'饰纹陶罐'
};
export const PICKS = {
  wood_pickaxe:{id:'wood_pickaxe',name:'木镐',tier:0,durability:2,maxDepth:1,refund:0,nether:false},
  stone_pickaxe:{id:'stone_pickaxe',name:'石镐',tier:1,durability:4,maxDepth:1,refund:0,nether:false},
  copper_pickaxe:{id:'copper_pickaxe',name:'铜镐',tier:2,durability:2,maxDepth:999,refund:0,nether:false},
  iron_pickaxe:{id:'iron_pickaxe',name:'铁镐',tier:3,durability:2,maxDepth:999,refund:0,nether:true},
  gold_pickaxe:{id:'gold_pickaxe',name:'金镐',tier:4,durability:2,maxDepth:999,refund:1,nether:true},
  diamond_pickaxe:{id:'diamond_pickaxe',name:'钻石镐',tier:5,durability:2,maxDepth:999,refund:2,nether:true},
  netherite_pickaxe:{id:'netherite_pickaxe',name:'下界合金镐',tier:6,durability:4,maxDepth:999,refund:2,nether:true}
};
const recipe = (id,costs,description,quantity=1) => ({id,item:id,name:ITEM_NAMES[id],costs,quantity,maxQuantity:99,description});
export const RECIPES = [
  recipe('wood_pickaxe',{stick:2},'浅层挖 2 格，中层挖 1 格；可采下界石英和金矿露头。'),
  recipe('stone_pickaxe',{stone:2,stick:1},'浅层挖 4 格，中层挖 1 格；深板岩不能替代石头。'),
  recipe('copper_pickaxe',{copper:2,stick:1},'浅层挖 2 格，中层／深层挖 1 格。'),
  recipe('iron_pickaxe',{iron:2,stick:1},'主世界挖 2 格；下界挖 1 格。'),
  recipe('gold_pickaxe',{gold:2,stick:2},'挖 2 格；主世界／下界崩坏返还 1 木棍，末地不返还。'),
  recipe('diamond_pickaxe',{diamond:2,stick:2},'任意普通方块挖 2 格；主世界返 2 木棍，下界返 1 木棍，末地不返还。'),
  recipe('netherite_pickaxe',{diamond_pickaxe:1,netherite_ingot:1},'消耗一把钻石镐和 1 下界合金锭（原附魔不继承）；任意维度挖 4 格。崩坏返 1 钻石，主世界另返 2 木棍，下界／末地另返 1 木棍。'),
  recipe('netherite_scrap',{ancient_debris:1,coal:2},'冶炼远古残骸，得到 1 下界合金碎片。'),
  recipe('netherite_ingot',{netherite_scrap:4,gold:4},'4 下界合金碎片与 4 金锭合成 1 下界合金锭。'),
  recipe('torch',{stick:1,coal:2},'放在已开采空格；永久记录放置瞬间 3×3 的 TNT 风险颜色，包含矿物背后的炸药；不显示数量。'),
  recipe('trap1',{redstone:2,stick:1},'伪装普通方块，扣下一位其他玩家 2.37 绿宝石。'),
  recipe('trap2',{redstone:5,iron:1},'伪装普通方块，扣下一位其他玩家 14% 当前余额。'),
  recipe('trap3',{redstone:8,lapis:2},'伪装普通方块，冻结下一位其他玩家 20 秒。'),
  recipe('bucket',{iron:3},'空桶点击液体自动接取；满桶点击目标自动倾倒。水与岩浆相遇生成黑曜石。'),
  recipe('flint',{coal:3},'手持后点击完整黑曜石门框或内部，一次性点燃下界门。'),
  recipe('shield',{iron:2,stick:2},'获得后自动装备并抵挡一次伤害；可主动收回背包，背包中的盾牌不会自动使用。'),
  recipe('scope',{copper:3,amethyst:1},'一次性私下侦察任意普通方块的原始开奖；不会暴露给其他玩家。')
];
const baseCatalog = [
 ['stick',47],['coal',63],['stone',59],['copper',113],['iron',179],['redstone',131],['lapis',97],['gold',479],['diamond',1087],['amethyst',143],['obsidian',311],
 ['wood_pickaxe',237],['stone_pickaxe',413],['copper_pickaxe',479],['iron_pickaxe',641],['gold_pickaxe',1439],['diamond_pickaxe',2741],['netherite_pickaxe',6571],
 ['tuff',67],['copper_block',237],['calcite',83],['smooth_basalt',89],['amethyst_block',173],['amethyst_cluster',193],['stone_bricks',79],['cobblestone',61],['mossy_cobblestone',79],['quartz',127],['nether_gold',163],['ancient_debris',1799],['netherite_scrap',1937],['netherite_ingot',7931],
 ['torch',173],['shield',617],['bucket',797],['flint',229],['scope',573],['map',1147],
 ['trap1',379],['trap2',887],['trap3',1447],
 ['dirt',47],['sand',47],['red_sand',47],['terracotta',61],['sandstone',61],['deepslate',67],['moss',71],['dripstone',71],['sculk',83],['netherrack',79],['soul_sand',89],['basalt',89],['crimson',89],['warped',89],['endstone',103]
];
export const CATALOG = baseCatalog.map(([id,price]) => ({id,item:id,name:ITEM_NAMES[id],price,minPrice:Math.max(1,Math.round(price*.6)),maxPrice:Math.round(price*1.4),system:['stick','coal','stone','copper','iron','redstone','lapis','wood_pickaxe','stone_pickaxe','copper_pickaxe','iron_pickaxe','torch'].includes(id),description:PICKS[id]?RECIPES.find(x=>x.id===id).description:'所有交易单价必须在显示范围内，数量在上架时托管。'}));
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
 {id:'sword',name:'铁剑',price:1273,costs:{redstone:4},damage:34,cooldown:1400,description:'近身攻击同区怪物和末影龙；每次 34 基础伤害。'},
 {id:'bow',name:'附弦弓',price:1947,costs:{redstone:6},damage:47,cooldown:1800,description:'远程攻击同区怪物和末影龙；每次 47 基础伤害。'}
];
export const ACHIEVEMENTS = [
 {id:'first_deep',name:'深入地心',description:'本局首位进入深层矿区。',reward:839},
 {id:'first_bucket',name:'水火工程师',description:'本局首位获得铁桶。',reward:437},
 {id:'first_nether',name:'穿越烈焰',description:'本局首位进入下界。',reward:1273},
 {id:'first_end',name:'彼岸先驱',description:'本局首位进入末地。',reward:1679},
 {id:'end_gate_builder',name:'末地之门铸建者',description:'首次开启末地之门时，贡献末影之眼最多的矿工。',reward:1871},
 {id:'dragon_slayer',name:'屠龙者',description:'给予末影龙最后一击。',reward:4837},
 {id:'first_level100',name:'百级传说',description:'本局首位升到 100 级。',reward:3673},
 {id:'first_warden',name:'重返古城',description:'本局首次击杀监守者并解封古城。',reward:2139},
 {id:'first_trade',name:'矿区商人',description:'本局首笔真实玩家成交的卖家。',reward:341}
];
// These are choices between whole regions; a region chooses one material once.
export const ORDINARY_MATERIALS = ['stone','dirt','sand','red_sand','terracotta','sandstone','deepslate','moss','dripstone','sculk','netherrack','soul_sand','basalt','crimson','warped','endstone','tuff','copper_block','stone_bricks','calcite','smooth_basalt','amethyst_block','cobblestone','mossy_cobblestone'];
export const BIOMES = {
 shallow:[{id:'surface',name:'风化浅矿',materials:['dirt','dirt','sand','red_sand','stone']}],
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
 {id:'mineshaft',name:'废弃矿井',strata:['middle'],materials:['stone'],bonus:1.35,description:'连续木质支架、铁轨与运输矿车贯穿矿区；煤炭富集，轨道允许放置火把。'},
 {id:'stronghold',name:'要塞',strata:['deep'],materials:['stone_bricks'],bonus:1.6,description:'石砖建筑群，包含图书馆和末地传送门房间；图书馆是主世界唯一公共附魔地点。'},
 {id:'amethyst_geode',name:'紫水晶晶洞',strata:['middle','deep'],materials:['calcite'],bonus:1.28,description:'平滑玄武岩外壳、方解石与紫水晶块富集；保护母岩，可反复采收再生晶簇。'},
 {id:'dungeon',name:'地牢',strata:['middle'],materials:['mossy_cobblestone'],bonus:1.48,description:'圆石与苔石砌成的地牢；等级解锁后出现僵尸、骷髅或蜘蛛。'},
 {id:'trail_ruins',name:'古迹废墟',strata:['shallow'],materials:['terracotta'],bonus:1.32,description:'浅层遗址与饰纹陶罐，功能道具明显更多；危险高于普通浅矿。'}
];
// TNT/lava/web/water are absolute probabilities per new ordinary tile. Creeper is
// an independent encounter chance after an eligible ordinary reward. Neither
// creepers nor chests are contents in the normal hidden-tile generation pool.
export const BIOME_RISKS = {
 surface:{tnt:.06,oreTnt:.16,lava:.025,creeper:.045,web:.05,water:.035,monsterPool:['zombie','skeleton','spider'],spawnIntervalMs:30_000},
 stone_caves:{tnt:.075,oreTnt:.18,lava:.045,creeper:.045,web:.055,water:.03,monsterPool:['zombie','skeleton'],spawnIntervalMs:30_000},
 lush_caves:{tnt:.045,oreTnt:.13,lava:.02,creeper:.035,web:.06,water:.09,monsterPool:['spider','zombie'],spawnIntervalMs:32_000},
 dripstone_caves:{tnt:.065,oreTnt:.19,lava:.075,creeper:.04,web:.045,water:.04,monsterPool:['skeleton','spider'],spawnIntervalMs:28_000},
 deepslate:{tnt:.095,oreTnt:.22,lava:.07,creeper:.05,web:.055,water:.025,monsterPool:['zombie','skeleton','enderman'],spawnIntervalMs:26_000},
 deep_dark:{tnt:.11,oreTnt:.25,lava:.055,creeper:.035,web:.04,water:.02,monsterPool:['enderman','skeleton'],spawnIntervalMs:24_000},
 nether_wastes:{oreTnt:0.22,tnt:.055,lava:.14,creeper:0,web:.025,water:.01,monsterPool:['ghast','blaze'],spawnIntervalMs:26_000},
 crimson_forest:{oreTnt:0.2,tnt:.045,lava:.11,creeper:0,web:.04,water:.01,monsterPool:['blaze','enderman'],spawnIntervalMs:25_000},
 warped_forest:{oreTnt:0.17,tnt:.03,lava:.08,creeper:0,web:.025,water:.015,monsterPool:['enderman'],spawnIntervalMs:30_000},
 soul_sand_valley:{oreTnt:0.23,tnt:.065,lava:.12,creeper:0,web:.045,water:.005,monsterPool:['skeleton','ghast'],spawnIntervalMs:24_000},
 basalt_deltas:{oreTnt:0.26,tnt:.075,lava:.19,creeper:0,web:.015,water:.005,monsterPool:['ghast','blaze'],spawnIntervalMs:22_000},
 end_islands:{oreTnt:0.2,tnt:.035,lava:.025,creeper:0,web:.03,water:.025,monsterPool:['enderman'],spawnIntervalMs:25_000}
};
// Structure entries add to the biome's probabilities and replace its monster pool.
export const STRUCTURE_RISKS = {
 ancient_city:{tnt:.02,lava:.005,monsterPool:['enderman','skeleton'],spawnIntervalMs:20_000},
 trial_chamber:{tnt:.025,lava:.005,monsterPool:['breeze','bogged'],spawnIntervalMs:18_000},
 mineshaft:{tnt:.005,web:.04,monsterPool:['spider'],spawnIntervalMs:24_000},
 stronghold:{tnt:.015,monsterPool:['enderman','skeleton'],spawnIntervalMs:23_000},
 amethyst_geode:{tnt:.005,monsterPool:[],spawnIntervalMs:35_000},
 dungeon:{tnt:.015,web:.015,monsterPool:['zombie','skeleton','spider'],spawnIntervalMs:20_000},
 trail_ruins:{tnt:.01,web:.005,monsterPool:['zombie','spider'],spawnIntervalMs:27_000}
};
export const RULE_SUMMARY = [
 '所有余额均为虚拟绿宝石，整数分计算，显示两位小数；不会产生真实货币交易。',
 '每个区域只有一种普通基础方块；起始矿区全为石头，材质差异发生在区域之间。基岩和水火转化的黑曜石是例外。',
 '普通区域完整 100 格；特殊结构包含不可挖的连续基础场景。铁轨和支架可放火把，紫水晶母岩不可覆盖。基岩仅在深层。',
 '奖励在挖开时立即领取，每格只能开采一次；铜、铁、金直接得到成品锭。宝箱只由藏宝图在特殊结构的未开采普通格生成。',
 '浅层木镐挖 2 格、石镐 4 格、铜镐 2 格；木／石／铜在中层均挖 1 格，铜镐深层挖 1 格。下界合金镐任意维度挖 4 格。',
 '火把只以颜色记录放置时 3×3 内未开奖 TNT 的风险，包括矿物背后的炸药；不显示数量，旧颜色不重算。',
 '所有玩家共享开采结果；望远镜、藏宝图、自己布置的陷阱标记只向本人显示。',
 '首珠仍按有效开采次数保底；区域扩张、深远区域与末地开启会降低有效抽取率。首珠后基础产珠率降为 2.4%。',
 '末影之眼在下界前 5 次开采至少出现 1 颗、前 60 次共同集齐 12 颗；最多贡献者获得铸门成就。',
 '珍珠立即自动公开扩区，本人不移动、不储存；同世界已连接矿区可自由移动。深度 5 与横向 ±10 以外扩区权重显著降低，但没有硬边界。',
 '矿物背后也可能藏有 TNT，矿物照常领取；炸药在本格引爆一次后仍留下成品。苦力怕是独立的一次性爆炸事件。',
 '正向现金经公开平滑曲线计算，普通单格上限按地层为 12／14／16／18／20，藏宝箱上限 28。旧已领奖励不重算。',
 'TNT 扣引信触发余额的 14%–23%，最低 6；苦力怕 11%–19%，最低 4。先取百分比与最低额较大值，再应用保护；盾牌仍可全挡一次。',
 '下界门外框至少 3×4、最大 5×5，所有占格均须挖空；每门最多接纳 4 名不同玩家，每人一次往返。',
 '先进入下界解锁武器并共同收集 12 颗末影之眼，再开启要塞末地门；进入末地解锁附魔，主世界仅要塞图书馆可附魔。首次主动击杀才开启等级与特色怪物。',
 '本局满 24 小时结算；屠龙锁图后再挖固定总可挖方格的 5% 结算；屠龙后新加入人数超过击杀时老玩家数也结算。',
 '余额≤0、所有镐子耗尽或主动退出结算，未到点的爆炸先清算；等待期间冻结操作。其他物品归零，屠龙后每格固定奖励 1.37 绿宝石。'
];
