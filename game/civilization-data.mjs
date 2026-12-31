/** Original lightweight survival rules. Timings use the authoritative world clock. */
export const CIVILIZATION_VERSION='3.0.1';
export const CONTRIBUTION_REQUIRED=10;
export const CAMP_NAMES={crafting_table:'工作台',shared_chest:'公共仓库',furnace:'熔炉',campfire:'营火',anvil:'铁砧',farmland:'耕地',sapling:'橡树苗',lantern:'营灯',hopper:'漏斗',wheat_seeds:'小麦种子',wheat:'小麦',bread:'面包',charcoal:'木炭',glass:'玻璃',fibre:'植物纤维',fishing_rod:'钓鱼竿',raw_fish:'生鱼',cooked_fish:'烤鱼',polished_deepslate:'磨制深板岩',ender_pearl:'交易末影珍珠',blaze_powder:'烈焰粉'};
export const CAMP_SYMBOLS={crafting_table:'🛠',shared_chest:'📦',furnace:'♨',campfire:'🔥',anvil:'⚒',farmland:'▤',sapling:'🌱',lantern:'🏮',hopper:'▼',wheat_seeds:'🌱',wheat:'🌾',bread:'🍞',charcoal:'◈',glass:'◇',fibre:'〰',fishing_rod:'🎣',raw_fish:'🐟',cooked_fish:'🐠',polished_deepslate:'▦',ender_pearl:'●',blaze_powder:'✦',pond:'💧',tree:'🌳'};
export const CAMP_BUILDINGS={
 crafting_table:{costs:{oak_planks:4},description:'把原木、庄稼和石材加工成远征物资。'},
 shared_chest:{costs:{oak_planks:8},description:'全队共享仓储；与漏斗相邻可接收熔炉成品。'},
 furnace:{costs:{cobblestone:8},description:'燃料实际消耗，按时间烧制；每份燃料最多加工八件。'},
 campfire:{costs:{oak_log:3,stick:3,coal:1},description:'照亮附近农田，也可作为队伍的营地标记。'},
 anvil:{costs:{iron:6,stone:4},description:'用同材质修补镐子，保留原有附魔与工具身份。'},
 farmland:{costs:{dirt:2},description:'种植小麦；水源三格内且有光照时生长更快。'},
 sapling:{costs:{sapling:1},description:'长成橡树后提供原木、树苗和钓竿纤维。'},
 lantern:{costs:{iron:1,coal:1},description:'三格内照亮农田。'},
 hopper:{costs:{iron:5,redstone:2},description:'相邻熔炉 → 漏斗 → 相邻仓库，自动输送成品。'},
};
export const CAMP_RECIPES=[
 {id:'planks',item:'oak_planks',quantity:4,costs:{oak_log:1}},
 {id:'sticks',item:'stick',quantity:4,costs:{oak_planks:2}},
 {id:'compost',item:'dirt',quantity:2,costs:{moss:1}},
 {id:'cobbles',item:'cobblestone',quantity:4,costs:{stone:4}},
 {id:'bricks',item:'stone_bricks',quantity:4,costs:{stone:4},station:'crafting_table'},
 {id:'bread',item:'bread',quantity:1,costs:{wheat:3},station:'crafting_table'},
 {id:'rod',item:'fishing_rod',quantity:1,costs:{stick:3,fibre:2},station:'crafting_table'},
 {id:'torch',item:'torch',quantity:4,costs:{stick:1,charcoal:1}},
 {id:'crystal',item:'amethyst',quantity:2,costs:{amethyst_cluster:1},station:'crafting_table'},
];
export const SMELTING_RECIPES=[
 {id:'glass',item:'glass',input:'sand'},
 {id:'stone',item:'stone',input:'cobblestone'},
 {id:'charcoal',item:'charcoal',input:'oak_log'},
 {id:'cooked_fish',item:'cooked_fish',input:'raw_fish'},
 {id:'netherite_scrap',item:'netherite_scrap',input:'ancient_debris'},
 {id:'polished_deepslate',item:'polished_deepslate',input:'deepslate'},
];
export const CAMP_ORDERS=[
 {id:'bakery',name:'农夫的第一批口粮',costs:{bread:4},rewards:{iron:4,torch:4},description:'把小麦做成四份面包，支援前线。'},
 {id:'greenhouse',name:'石匠的温室计划',costs:{glass:4,stone_bricks:8},rewards:{iron:6,wheat_seeds:6},description:'冶炼玻璃、加工石砖，让建材有新用途。'},
 {id:'outpost',name:'远征站的补给箱',costs:{cooked_fish:3,charcoal:4},rewards:{redstone:8,coal:4},description:'渔获与林业一起支持铁路工程。'},
 {id:'deepworks',name:'深层公共工程',costs:{polished_deepslate:8,copper:4},rewards:{iron:8,lapis:4},description:'把深层石材用在营地建设。'},
];
export const VILLAGER_OFFERS=[
 {id:'farmer',name:'农夫',costs:{wheat:6},rewards:{iron:1},limit:6},
 {id:'toolsmith',name:'工具匠',costs:{oak_planks:12},rewards:{iron:2},limit:4},
 {id:'mason',name:'石匠',costs:{deepslate:8},rewards:{cobblestone:8},limit:4},
 {id:'cartographer',name:'制图师',costs:{amethyst:2,copper:2},rewards:{map:1},limit:2},
];
