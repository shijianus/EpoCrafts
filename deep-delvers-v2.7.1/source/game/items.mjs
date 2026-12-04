/** Compatibility exports share one current catalogue. Migrated carts retain
 * their historical movement interval independently in transport.mjs. */
export {PLACEABLE_ITEMS,CART_CARGO_ITEMS as CARGO_ITEMS,CART_CAPACITY,CART_STEP_MS} from './config.mjs';
export const DEFAULT_HOTBAR = Object.freeze([
  'wood_pickaxe', 'torch', 'obsidian', 'flint', 'bucket', 'scope', 'trap1', 'map', null,
]);
