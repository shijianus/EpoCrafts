/** Shared item affordances. Slots reference authoritative inventory stacks;
 * moving a slot never creates, destroys, splits, or transfers an item. */
export const DEFAULT_HOTBAR = Object.freeze([
  'wood_pickaxe', 'torch', 'obsidian', 'flint', 'bucket', 'scope', 'trap1', 'map', null,
]);

export const PLACEABLE_ITEMS = Object.freeze([
  'obsidian', 'stone', 'dirt', 'sand', 'red_sand', 'terracotta', 'sandstone',
  'deepslate', 'moss', 'dripstone', 'sculk', 'netherrack', 'soul_sand', 'basalt',
  'crimson', 'warped', 'endstone', 'tuff', 'copper_block', 'stone_bricks',
  'mossy_stone_bricks', 'oak_planks', 'oak_log', 'bookshelf', 'calcite',
  'smooth_basalt', 'amethyst_block', 'cobblestone', 'mossy_cobblestone', 'gravel',
]);

export const CARGO_ITEMS = Object.freeze([...new Set([
  ...PLACEABLE_ITEMS, 'stick', 'coal', 'copper', 'iron', 'redstone', 'lapis',
  'gold', 'diamond', 'amethyst', 'amethyst_cluster', 'quartz', 'nether_gold',
  'ancient_debris', 'netherite_scrap', 'netherite_ingot',
])]);

export const CART_CAPACITY = 64;
export const CART_STEP_MS = 650;
