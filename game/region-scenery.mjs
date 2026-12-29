/** Scenery is derived only from public geography, never unrevealed tile loot. */
export const SCENERY_PROFILES = Object.freeze({
 cave: {label:'岩洞 · 石柱与地下水', texture:'stone.png', stone:'#535b59', dark:'#252d2d', light:'#9dada1', glow:'#e9bc68', feature:'rock-columns'},
 surface: {label:'浅层 · 土壤与树根', texture:'dirt.png', stone:'#775e3e', dark:'#322d22', light:'#b3a477', glow:'#a6cc7a', feature:'root-shelves'},
 sand: {label:'砂岩 · 风蚀台地', texture:'sandstone_normal.png', stone:'#ab9360', dark:'#4f4432', light:'#d8c18a', glow:'#e2b26a', feature:'sandstone-butte'},
 mesa: {label:'红砂 · 层叠岩台', texture:'hardened_clay.png', stone:'#a26042', dark:'#54372e', light:'#d29161', glow:'#e3b07b', feature:'terracotta-strata'},
 deep: {label:'深板岩 · 断层与矿脉', texture:'deepslate/deepslate.png', stone:'#4d5665', dark:'#1c2631', light:'#8f9da9', glow:'#75b6d8', feature:'fault-pillars'},
 lush: {label:'繁茂洞穴 · 藤蔓与水潭', texture:'moss_block.png', stone:'#54784c', dark:'#203b32', light:'#96b36a', glow:'#dfce73', feature:'root-pool'},
 dripstone: {label:'溶洞 · 钟乳石与滴水', texture:'dripstone_block.png', stone:'#8f7d69', dark:'#343d40', light:'#b7afa2', glow:'#87c7d2', feature:'stalactite-pool'},
 trail_ruins: {label:'古迹废墟 · 陶瓦拱门与残墙', texture:'hardened_clay.png', stone:'#9c674b', dark:'#3f302b', light:'#cf9c6a', glow:'#d4b373', feature:'pottery-arches'},
 mineshaft: {label:'废弃矿井 · 支架与运输铁轨', texture:'stone.png', stone:'#665d4c', dark:'#2d2820', light:'#a99c77', glow:'#edb355', feature:'timber-rail'},
 trial_chamber: {label:'试炼密室 · 铜柱与凝灰岩长廊', texture:'tuff_bricks.png', stone:'#57776b', dark:'#253a35', light:'#9eaf89', glow:'#f0b678', feature:'copper-arcade'},
 stronghold: {label:'要塞 · 塔楼与藏书廊', texture:'stonebrick.png', stone:'#697574', dark:'#2e3b3d', light:'#a1b0a4', glow:'#9bb4d3', feature:'library-towers'},
 amethyst_geode: {label:'紫水晶晶洞 · 方解石壳与晶簇', texture:'calcite.png', stone:'#a6a5b2', dark:'#4a405b', light:'#d7d3d5', glow:'#c3a0f0', feature:'crystal-shell'},
 dungeon: {label:'地牢 · 苔石与铁栅', texture:'cobblestone_mossy.png', stone:'#62725a', dark:'#2c392d', light:'#a2af8b', glow:'#c5ac66', feature:'barred-vault'},
 ancient_city: {label:'远古城市 · 幽匿祭门与遗塔', texture:'deepslate/deepslate.png', stone:'#34545b', dark:'#122b32', light:'#7a9b9b', glow:'#62d5ce', feature:'sculk-gateway'},
 nether: {label:'下界荒地 · 熔岩与赤岩', texture:'netherrack.png', stone:'#8b443d', dark:'#3c232b', light:'#b66a52', glow:'#ff9e41', feature:'lava-cliffs'},
 warped: {label:'诡异森林 · 菌木与扭曲藤', texture:'warped_nylium_top.png', stone:'#317c75', dark:'#16363c', light:'#68b5a4', glow:'#70e2cb', feature:'warped-fungi'},
 crimson: {label:'绯红森林 · 菌盖与垂根', texture:'crimson_nylium_top.png', stone:'#8b4254', dark:'#3f2433', light:'#c57783', glow:'#ecb17b', feature:'crimson-fungi'},
 soul: {label:'灵魂沙峡谷 · 骨架与魂火', texture:'soul_sand.png', stone:'#76665d', dark:'#30353d', light:'#b5aaa0', glow:'#75d7e4', feature:'fossil-ribs'},
 basalt: {label:'玄武岩三角洲 · 棱柱与岩浆沟', texture:'basalt_side.png', stone:'#575861', dark:'#28272e', light:'#a29a9b', glow:'#ffae60', feature:'basalt-prisms'},
 end: {label:'末地 · 浮岛与黑曜石柱', texture:'end_stone.png', stone:'#a3a17b', dark:'#403b50', light:'#e1dba6', glow:'#bb91eb', feature:'floating-islands'},
});

/** @param {any} region */
export function regionScenery(region) {
 const biome=typeof region?.biome==='string'?region.biome:region?.biome?.id;
 const structure=region?.structure?.id;
 let key='cave';
 if(region?.dimension==='end')key='end';
 else if(region?.dimension==='nether')key=({warped_forest:'warped',crimson_forest:'crimson',soul_sand_valley:'soul',basalt_deltas:'basalt'})[biome]||'nether';
 else if(structure&&Object.hasOwn(SCENERY_PROFILES,structure))key=structure;
 else if(biome==='deep_dark'||region?.material==='sculk')key='ancient_city';
 else if(biome==='swamp')key='lush';
 else if(biome==='lush_caves'||region?.material==='moss')key='lush';
 else if(biome==='dripstone_caves'||region?.material==='dripstone')key='dripstone';
 else if(region?.material==='red_sand'||region?.material==='terracotta')key='mesa';
 else if(['sand','sandstone'].includes(region?.material))key='sand';
 else if(region?.stratum==='deep'||region?.material==='deepslate')key='deep';
 else if(biome==='surface'||region?.material==='dirt'||region?.dimension==='overworld'&&region?.depth===0)key='surface';
 return {key,...SCENERY_PROFILES[key]};
}

/** Leave actual space for the geology surrounding each playable board. */
export function regionSceneStep(size) {
 const safe=Math.max(140,Number.isFinite(Number(size))?Number(size):480);
 return safe+Math.max(84,Math.round(safe*.28));
}

/** Deterministic decoration does not shimmer when a room poll updates. */
export function scenerySeed(region) {
 return [...String(region?.layoutSeed??region?.id??'arrival')].reduce((n,c)=>Math.imul(n^c.charCodeAt(0),16777619)>>>0,2166136261);
}
