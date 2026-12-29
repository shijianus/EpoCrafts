import test from 'node:test';
import assert from 'node:assert/strict';
import {createWorld, join, tick, act, view} from './helpers/legacy-engine.mjs';
import {WORLD_SCHEMA_VERSION, DAY, HOUR, EXPLOSION_FUSE_MS, WEB_MS, TIME_TRAP_MS, PICKS, RECIPES, CATALOG, ENCHANTMENTS, PORTAL_CAPACITY, POST_DRAGON_REWARD} from '../game/config.mjs';
import {LEGACY_LAYER_SINGLE_CAPS} from '../game/economy.mjs';

const NOW = Date.UTC(2026, 10, 22, 12);

function fixture(seed = 1407) {
  const world = createWorld({now:NOW, seed, id:`test-${seed}`});
  join(world, {id:'alice', name:'阿矿'}, NOW);
  const player = world.players.alice;
  const region = world.regions[player.regionId];
  const initialFirstPearlAt = region.firstPearlAt;
  player.balance = 100_000;
  region.structure = null;
  region.generationVersion = 5;
  delete region.stratum;
  region.noise = 0;
  region.pearlCount = 5;
  region.firstPearlAt = 999;
  region.pearlAttempts = 0;
  region.dug = 0;
  region.total = 100;
  for (const tile of region.tiles) {
    Object.assign(tile, {material:'dirt', bedrock:false, dug:false, outcome:{kind:'stick', quantity:4, amount:0}, revealed:null, secondaryTnt:null, bonusItems:[], torch:null, trap:null, lava:null});
  }
  equip(player, 'iron_pickaxe', 1000);
  return {world, player, region, initialFirstPearlAt};
}

function second(world, id = 'bob') {
  join(world, {id, name:id === 'bob' ? '小矿' : `矿工${id}`}, NOW);
  const p = world.players[id];
  p.balance = 100_000;
  equip(p, 'iron_pickaxe', 1000);
  return p;
}

function equip(player, type, durability = PICKS[type].durability) {
  const tool = {id:`test-${type}`, type, durability, maxDurability:durability, enchants:{}};
  player.tools = [tool];
  player.equippedToolId = tool.id;
  return tool;
}

function tileAt(region, x, y) {
  return region.tiles.find(t => t.x === x && t.y === y);
}

function visibleTile(world, id, x, y, at = NOW) {
  return view(world, id, at).region.tiles.find(t => t.x === x && t.y === y);
}

function mine(world, id, x, y, at = NOW + 1000) {
  return act(world, id, {type:'mine', x, y, confirm:true}, at);
}

function clearRectangle(region, x, y, width, height) {
  for (let yy = y; yy < y + height; yy++) {
    for (let xx = x; xx < x + width; xx++) {
      Object.assign(tileAt(region, xx, yy), {bedrock:false, dug:true, revealed:{kind:'empty'}, trap:null, torch:null, lava:null});
    }
  }
}

function allMoneyIsInteger(world) {
  for (const p of Object.values(world.players)) {
    assert.equal(Number.isInteger(p.balance), true, `${p.id} balance must be integer cents`);
    assert.ok(p.balance >= 0);
    for (const quantity of Object.values(p.inventory)) assert.ok(Number.isInteger(quantity) && quantity >= 0);
  }
}

test('world has one 24-game-hour round and joining twice does not replenish resources', () => {
  const world = createWorld({now:NOW, seed:11, id:'join-round'});
  assert.equal(world.gameHourMs, HOUR);
  assert.equal(world.endsAt - world.startedAt, DAY);
  join(world, {id:'alice', name:'阿矿'}, NOW);
  const p = world.players.alice;
  assert.ok(p.balance > 0 && Number.isInteger(p.balance));
  assert.ok(p.tools.length > 0);
  assert.ok(p.inventory.torch > 0);
  p.balance = 137;
  p.inventory.torch = 0;
  const toolCount = p.tools.length;
  join(world, {id:'alice', name:'另一个名字'}, NOW + 10);
  assert.equal(world.players.alice.balance, 137);
  assert.equal(world.players.alice.inventory.torch, 0);
  assert.equal(world.players.alice.tools.length, toolCount);
});

test('public view never serializes hidden seed, outcomes, opponent inventory or scans', () => {
  const {world, player, region} = fixture();
  const bob = second(world);
  tileAt(region, 2, 2).outcome = {kind:'emerald', amount:12345, quantity:1};
  player.inventory.scope = 1;
  act(world, player.id, {type:'scope', x:2, y:2}, NOW + 100);
  const own = view(world, player.id, NOW + 100);
  const theirs = view(world, bob.id, NOW + 100);
  const guest = view(world, null, NOW + 100);
  assert.ok(own.region.tiles.find(t => t.x === 2 && t.y === 2).scan);
  assert.ok(theirs.region.tiles.find(t => t.x === 2 && t.y === 2).scan == null);
  assert.equal(guest.self, null);
  for (const response of [own, theirs, guest]) {
    assert.equal(Object.hasOwn(response.world, 'seed'), false);
    assert.equal(Object.hasOwn(response.world, 'rng'), false);
    assert.equal(Object.hasOwn(response, 'players'), false);
    if (response.region) {
      for (const t of response.region.tiles) assert.equal(Object.hasOwn(t, 'outcome'), false);
    }
  }
  assert.equal(JSON.stringify(theirs).includes('12345'), false);
});

test('digging is shared, consumes a tool, and cannot reveal the same block twice', () => {
  const {world, player, region} = fixture();
  const bob = second(world);
  const original = player.tools[0].durability;
  mine(world, player.id, 2, 2);
  assert.equal(tileAt(region, 2, 2).dug, true);
  assert.equal(visibleTile(world, bob.id, 2, 2).dug, true);
  assert.equal(player.tools[0].durability, original - 1);
  const inventory = structuredClone(bob.inventory);
  assert.throws(() => mine(world, bob.id, 2, 2));
  assert.deepEqual(bob.inventory, inventory);
  allMoneyIsInteger(world);
});

test('bedrock and coordinates outside the board reject mining without spending a pick', () => {
  const {world, player, region} = fixture();
  const before = player.tools[0].durability;
  tileAt(region, 1, 1).bedrock = true;
  tileAt(region, 1, 1).material = 'bedrock';
  for (const [x,y] of [[1,1],[-1,0],[0,-1],[10,0],[0,10],[1.5,1]]) {
    assert.throws(() => mine(world, player.id, x, y));
  }
  assert.equal(player.tools[0].durability, before);
});

test('crafting has one recipe, consumes exact materials, and rejects insufficiency', () => {
  const {world, player} = fixture();
  assert.equal(new Set(RECIPES.map(r => r.item)).size, RECIPES.length);
  player.inventory.stone = 2;
  player.inventory.stick = 1;
  const before = player.tools.length;
  act(world, player.id, {type:'craft', item:'stone_pickaxe'}, NOW);
  assert.equal(player.inventory.stone, 0);
  assert.equal(player.inventory.stick, 0);
  assert.equal(player.tools.length, before + 1);
  assert.ok(player.tools.some(t => t.type === 'stone_pickaxe' && t.durability === PICKS.stone_pickaxe.durability));
  player.inventory.deepslate = 50;
  player.inventory.stick = 1;
  assert.throws(() => act(world, player.id, {type:'craft', item:'stone_pickaxe'}, NOW + 1), /材料|不足/);
  assert.equal(player.inventory.deepslate, 50);
  assert.equal(player.inventory.stick, 1);
});

test('only stone among the starting picks can mine middle layers, neither can mine deep layers', () => {
  for (const type of ['wood_pickaxe','stone_pickaxe']) {
    const {world, player, region} = fixture();
    equip(player, type, 10);
    region.depth = 1;
    if(type==='wood_pickaxe')assert.throws(()=>mine(world,player.id,1,1),/中层/);
    else mine(world, player.id, 1, 1);
    region.depth = 2;
    const remaining = player.tools[0].durability;
    assert.throws(() => mine(world, player.id, 2, 2));
    assert.equal(player.tools[0].durability, remaining);
  }
});

test('copper reaches deep overworld but nether requires iron or higher', () => {
  const {world, player, region} = fixture();
  equip(player, 'copper_pickaxe', 10);
  region.depth = 2;
  mine(world, player.id, 1, 1);
  region.dimension = 'nether';
  assert.throws(() => mine(world, player.id, 2, 2));
  equip(player, 'iron_pickaxe', 10);
  const before = player.tools[0].durability;
  mine(world, player.id, 2, 2, NOW + 2000);
  assert.equal(player.tools[0].durability, before - 2);
});

test('gold and diamond return the correct sticks when they break in each dimension', () => {
  for (const [dimension,type,refund] of [
    ['overworld','gold_pickaxe',1],['overworld','diamond_pickaxe',2],
    ['nether','gold_pickaxe',1],['nether','diamond_pickaxe',1]
  ]) {
    const {world, player, region} = fixture();
    region.dimension = dimension;
    equip(player, type, 1);
    player.tools.push({id:'spare',type:'iron_pickaxe',durability:2,maxDurability:2,enchants:{}});
    player.inventory.stick = 0;
    tileAt(region, 1, 1).outcome = {kind:'coal',quantity:1,amount:0};
    mine(world, player.id, 1, 1);
    assert.equal(player.inventory.stick, refund, `${dimension}/${type}`);
  }
});

test('the final pick shows one remaining strike and settles after that strike', () => {
  const {world, player, region} = fixture();
  equip(player, 'wood_pickaxe', 1);
  tileAt(region, 1, 1).outcome = {kind:'stick',quantity:10,amount:0};
  assert.equal(view(world,player.id,NOW).warning.lastPick,true);
  act(world, player.id, {type:'mine',x:1,y:1}, NOW);
  assert.equal(player.status, 'settled');
  assert.ok(player.balance > 0);
  assert.equal(player.tools.length, 0);
  assert.ok(Object.values(player.inventory).every(n => n === 0));
  assert.ok(player.settlement);
});

test('catalog has integer cents and finite bounds; insufficient system purchases are atomic', () => {
  const {world, player} = fixture();
  for (const entry of CATALOG) {
    assert.ok(Number.isInteger(entry.price));
    assert.ok(Number.isInteger(entry.minPrice));
    assert.ok(Number.isInteger(entry.maxPrice));
    assert.ok(entry.minPrice > 0 && entry.minPrice <= entry.price && entry.maxPrice >= entry.price);
  }
  const item = CATALOG.find(c => c.system && c.item === 'iron');
  player.balance = item.price - 1;
  const before = structuredClone(player.inventory);
  assert.throws(() => act(world, player.id, {type:'buy', item:'iron', quantity:1}, NOW));
  assert.equal(player.balance, item.price - 1);
  assert.deepEqual(player.inventory, before);
});

test('voluntary settlement cashes out once, clears run possessions, and cannot restart the same round', () => {
  const {world, player} = fixture();
  player.balance = 5678;
  player.inventory.diamond = 7;
  player.level = 12;
  player.xp = 678;
  player.levelUnlocked = true;
  player.netherUnlocked = true;
  player.endUnlocked = true;
  player.portalUnlocked = true;
  player.returnAnchor = {regionId:player.regionId};
  player.endReturnAnchor = {regionId:player.regionId};
  act(world, player.id, {type:'settle', confirm:true}, NOW + 10);
  assert.equal(player.status, 'settled');
  assert.equal(player.balance, 5678);
  assert.equal(player.tools.length, 0);
  assert.ok(Object.values(player.inventory).every(n => n === 0));
  assert.equal(player.level, 0);
  assert.equal(player.xp, 0);
  assert.equal(player.levelUnlocked, false);
  assert.equal(player.netherUnlocked, false);
  assert.equal(player.endUnlocked, false);
  assert.equal(player.portalUnlocked, false);
  assert.equal(player.returnAnchor, null);
  assert.equal(player.endReturnAnchor, null);
  const record = structuredClone(player.settlement);
  assert.ok(JSON.stringify(record).includes('5678'));
  act(world, player.id, {type:'settle', confirm:true}, NOW + 20);
  join(world, {id:player.id, name:'同一人'}, NOW + 30);
  assert.equal(player.status, 'settled');
  assert.deepEqual(player.settlement, record);
});

test('malicious quantities, prices, unknown tools and prototype keys never change possessions', () => {
  const {world, player} = fixture();
  player.inventory.stick = 99;
  const before = structuredClone({balance:player.balance, inventory:player.inventory, tools:player.tools});
  const actions = [
    ...[-1,0,.5,NaN,Infinity,Number.MAX_SAFE_INTEGER].map(quantity => ({type:'buy',item:'stick',quantity})),
    ...[-1,0,.5,NaN,Infinity].map(quantity => ({type:'list',item:'stick',quantity,price:47})),
    ...[-1,0,.5,NaN,Infinity,Number.MAX_SAFE_INTEGER].map(price => ({type:'list',item:'stick',quantity:1,price})),
    {type:'equip',toolId:'missing-tool'},
    ...['__proto__','constructor','prototype','toString'].flatMap(item => [
      {type:'craft',item}, {type:'buy',item,quantity:1}, {type:'list',item,quantity:1,price:47}
    ])
  ];
  for (const action of actions) {
    assert.throws(() => act(world, player.id, action, NOW + 1), `should reject ${JSON.stringify(action)}`);
    assert.deepEqual({balance:player.balance, inventory:player.inventory, tools:player.tools}, before);
  }
});

test('player listings escrow goods, enforce both wallets, and cannot be cancelled by a stranger', () => {
  const {world, player} = fixture();
  const bob = second(world);
  player.inventory.iron = 4;
  act(world, player.id, {type:'list',item:'iron',quantity:2,price:179}, NOW + 1);
  const listing = world.market.find(l => l.sellerId === player.id);
  assert.ok(listing);
  assert.equal(player.inventory.iron, 2);
  assert.throws(() => act(world, bob.id, {type:'cancel',listingId:listing.id}, NOW + 2));
  assert.ok(world.market.some(l => l.id === listing.id));
  bob.balance = 357;
  const priorIron = bob.inventory.iron || 0;
  assert.throws(() => act(world, bob.id, {type:'purchase',listingId:listing.id}, NOW + 3));
  assert.equal(bob.balance, 357);
  assert.equal(bob.inventory.iron || 0, priorIron);
  assert.ok(world.market.some(l => l.id === listing.id));
  bob.balance = 1000;
  act(world, bob.id, {type:'purchase',listingId:listing.id}, NOW + 4);
  assert.equal(bob.balance, 642);
  assert.equal(bob.inventory.iron, priorIron + 2);
  assert.equal(world.market.some(l => l.id === listing.id), false);
  const sellerMoney = player.balance;
  assert.throws(() => act(world, bob.id, {type:'purchase',listingId:listing.id}, NOW + 5));
  assert.equal(player.balance, sellerMoney);
  assert.equal(bob.balance, 642);
  assert.throws(() => act(world, player.id, {type:'list',item:'iron',quantity:3,price:179}, NOW + 6));
  assert.equal(player.inventory.iron, 2);
  allMoneyIsInteger(world);
});

test('listing cancellation returns exact escrow and settled sellers leave no active orders', () => {
  const {world, player} = fixture();
  player.inventory.coal = 10;
  act(world, player.id, {type:'list',item:'coal',quantity:4,price:63}, NOW + 1);
  const listing = world.market.find(l => l.sellerId === player.id);
  assert.equal(player.inventory.coal, 6);
  act(world, player.id, {type:'cancel',listingId:listing.id}, NOW + 2);
  assert.equal(player.inventory.coal, 10);
  assert.equal(world.market.some(l => l.id === listing.id), false);
  act(world, player.id, {type:'list',item:'coal',quantity:4,price:63}, NOW + 3);
  act(world, player.id, {type:'settle',confirm:true}, NOW + 4);
  assert.equal(world.market.some(l => l.sellerId === player.id), false);
});

for (let count = 0; count <= 8; count++) {
  test(`torch snapshots ${count} unresolved TNT cells with the correct danger color`, () => {
    const {world, player, region} = fixture();
    const bob = second(world);
    Object.assign(tileAt(region, 4, 4), {dug:true, revealed:{kind:'empty'}});
    const neighbors = region.tiles.filter(t => Math.abs(t.x - 4) <= 1 && Math.abs(t.y - 4) <= 1 && (t.x !== 4 || t.y !== 4));
    for (let i = 0; i < count; i++) neighbors[i].outcome = {kind:'tnt',percent:20};
    player.inventory.torch = 1;
    act(world, player.id, {type:'torch',x:4,y:4}, NOW);
    const ownTorch = visibleTile(world, player.id, 4, 4).torch;
    const otherTorch = visibleTile(world, bob.id, 4, 4).torch;
    const expected = count === 0 ? 'green' : count <= 2 ? 'yellow' : count <= 4 ? 'orange' : count <= 6 ? 'red' : 'black';
    assert.equal(ownTorch.count, undefined);assert.equal(tileAt(region,4,4).torch.count,count);
    assert.equal(ownTorch.color || ownTorch.level, expected);
    assert.equal(ownTorch.canRetrieve,true);
    assert.deepEqual(otherTorch,{...ownTorch,canRetrieve:false});
    assert.equal(player.inventory.torch, 0);
  });
}

test('torch excludes already revealed TNT and does not recompute after another player mines', () => {
  const {world, player, region} = fixture();
  const bob = second(world);
  Object.assign(tileAt(region, 4, 4), {dug:true,revealed:{kind:'empty'}});
  Object.assign(tileAt(region, 3, 3), {dug:true,revealed:{kind:'tnt'},outcome:{kind:'tnt',percent:20}});
  tileAt(region, 3, 4).outcome = {kind:'tnt',percent:20};
  tileAt(region, 5, 4).outcome = {kind:'web'};
  player.inventory.torch = 1;
  act(world, player.id, {type:'torch',x:4,y:4}, NOW);
  const snapshot = structuredClone(tileAt(region, 4, 4).torch);
  assert.equal(snapshot.count, 1);
  mine(world, bob.id, 3, 4, NOW + 1000);
  assert.deepEqual(tileAt(region, 4, 4).torch, snapshot);
  assert.equal(visibleTile(world, bob.id, 4, 4).torch.count, undefined);assert.equal(visibleTile(world,bob.id,4,4).torch.level,'yellow');
});

test('traps are visible only to their owner, ignore torches, and trigger only once', () => {
  const {world, player, region} = fixture();
  const bob = second(world);
  player.inventory.trap1 = 1;
  act(world, player.id, {type:'trap',x:3,y:4,tier:1}, NOW);
  assert.ok(visibleTile(world, player.id, 3, 4).ownTrap);
  assert.ok(visibleTile(world, bob.id, 3, 4).ownTrap == null);
  assert.ok(visibleTile(world, bob.id, 3, 4).trap == null);
  Object.assign(tileAt(region, 4, 4), {dug:true,revealed:{kind:'empty'}});
  player.inventory.torch = 1;
  act(world, player.id, {type:'torch',x:4,y:4}, NOW + 100);
  assert.equal(tileAt(region, 4, 4).torch.count, 0);
  const before = bob.balance;
  mine(world, bob.id, 3, 4, NOW + 1000);
  assert.equal(bob.balance, before - 237);
  assert.equal(tileAt(region, 3, 4).dug, true);
  assert.throws(() => mine(world, bob.id, 3, 4, NOW + 2000));
  assert.equal(bob.balance, before - 237);
});

test('treasure maps are private and a rival mining the target receives the original outcome', () => {
  const {world, player, region} = fixture();
  const bob = second(world);
  player.inventory.map = 1;
  region.structure={id:'trail_ruins',name:'古迹废墟',bonus:1};
  act(world, player.id, {type:'map'}, NOW);
  const target = player.mapTarget;
  assert.ok(target && target.regionId === region.id);
  const own = visibleTile(world, player.id, target.x, target.y);
  const other = visibleTile(world, bob.id, target.x, target.y);
  assert.ok(own.mapTarget);
  assert.ok(!other.mapTarget);
  const moneyBefore = bob.balance;
  const sticksBefore = bob.inventory.stick || 0;
  mine(world, bob.id, target.x, target.y, NOW + 1000);
  assert.equal(bob.balance, moneyBefore);
  assert.equal(bob.inventory.stick, sticksBefore + 4);
  assert.equal(player.mapTarget, null);
  assert.notEqual(tileAt(region, target.x, target.y).revealed.kind, 'chest');
});

test('the map owner gets a cash-and-material chest without additional functional rewards', () => {
  const {world, player, region} = fixture();
  player.inventory.map = 1;
  region.structure={id:'trail_ruins',name:'古迹废墟',bonus:1};
  act(world, player.id, {type:'map'}, NOW);
  const {x,y} = player.mapTarget;
  const functions = ['pearl','map','scope','shield','bucket','torch','flint'];
  const before = Object.fromEntries(functions.map(key => [key,player.inventory[key] || 0]));
  const moneyBefore = player.balance;
  mine(world, player.id, x, y);
  assert.equal(tileAt(region, x, y).revealed.kind, 'chest');
  assert.ok(player.balance > moneyBefore);
  assert.ok(player.balance-moneyBefore <= LEGACY_LAYER_SINGLE_CAPS.shallow);
  for (const key of functions) assert.equal(player.inventory[key] || 0, before[key], key);
  assert.equal(player.mapTarget, null);
  allMoneyIsInteger(world);
});

test('large-wallet TNT remains percentage-driven and nether does not amplify its percentage', () => {
  for (const dimension of ['overworld','nether']) {
    const {world, player, region} = fixture();
    region.dimension = dimension;
    tileAt(region, 1, 1).outcome = {kind:'tnt',percent:20};
    const message=mine(world, player.id, 1, 1);
    assert.equal(message,'引信燃起！');
    assert.equal(player.notices.at(-1).text,message);
    assert.equal(player.balance,100000,'TNT must wait for its fuse');
    tick(world,NOW+1000+EXPLOSION_FUSE_MS);
    assert.equal(player.balance, 80000);
    assert.equal(player.status, 'active');
    allMoneyIsInteger(world);
  }
});

test('one activated shield blocks one TNT blast and cannot block the next', () => {
  const {world, player, region} = fixture();
  player.inventory.shield = 1;
  act(world, player.id, {type:'shield'}, NOW);
  tileAt(region, 1, 1).outcome = {kind:'tnt',percent:20};
  tileAt(region, 2, 1).outcome = {kind:'tnt',percent:20};
  mine(world, player.id, 1, 1, NOW + 1000);
  assert.equal(player.balance, 100000);
  assert.equal(player.shield, 1);
  tick(world,NOW+1000+EXPLOSION_FUSE_MS);
  assert.equal(player.shield, 0);
  mine(world, player.id, 2, 1, NOW + 5000);
  tick(world,NOW+5000+EXPLOSION_FUSE_MS);
  assert.equal(player.balance, 80000);
});

test('web locks mining until the exact expiry and an equipped shield prevents it', () => {
  const {world, player, region} = fixture();
  const hitAt = NOW + 1000, webUntil = hitAt + WEB_MS;
  tileAt(region, 1, 1).outcome = {kind:'web'};
  mine(world, player.id, 1, 1, hitAt);
  assert.equal(player.webUntil, webUntil);
  assert.throws(() => mine(world, player.id, 2, 1, webUntil - 1), /束缚/);
  mine(world, player.id, 2, 1, webUntil);
  const trace = visibleTile(world, player.id, 1, 1, webUntil).revealed;
  assert.equal(trace.kind, 'web');
  assert.equal(trace.expired, true);
  player.inventory.shield = 1;
  act(world, player.id, {type:'shield'}, webUntil + 1000);
  tileAt(region, 3, 1).outcome = {kind:'web'};
  mine(world, player.id, 3, 1, webUntil + 2000);
  assert.equal(player.webUntil, webUntil);
  assert.equal(player.shield, 0);
});

test('a time trap blocks mining until its own deadline', () => {
  const {world, player, region} = fixture();
  const hitAt = NOW + 1000, trapUntil = hitAt + TIME_TRAP_MS;
  tileAt(region, 1, 1).trap = {tier:3, ownerId:'rival', placedAt:NOW};
  mine(world, player.id, 1, 1, hitAt);
  assert.equal(player.webUntil, trapUntil);
  assert.throws(() => mine(world, player.id, 2, 1, trapUntil - 1), /束缚/);
  mine(world, player.id, 2, 1, trapUntil);
});

test('lava has immediate loss, burns only on later excavation, and water extinguishes it', () => {
  const {world, player, region} = fixture();
  tileAt(region, 1, 1).outcome = {kind:'lava',amount:1000,burnDamage:100,burnSteps:3};
  mine(world, player.id, 1, 1, NOW + 1000);
  assert.equal(player.balance, 99000);
  assert.equal(player.burn.steps, 3);
  assert.equal(player.burn.damage, 100);
  tick(world, NOW + 5000);
  assert.equal(player.balance, 99000);
  mine(world, player.id, 7, 7, NOW + 6000);
  assert.equal(player.balance, 98900);
  assert.equal(player.burn.steps, 2);
  tileAt(region, 8, 7).outcome = {kind:'water'};
  mine(world, player.id, 8, 7, NOW + 7000);
  assert.equal(player.burn, null);
  const afterWater = player.balance;
  mine(world, player.id, 8, 8, NOW + 8000);
  assert.equal(player.balance, afterWater);
});

test('new lava resets and intensifies burning; nether lava applies 50% extra damage', () => {
  const {world, player, region} = fixture();
  tileAt(region, 1, 1).outcome = {kind:'lava',amount:1000,burnDamage:100,burnSteps:3};
  tileAt(region, 8, 8).outcome = {kind:'lava',amount:1000,burnDamage:100,burnSteps:3};
  mine(world, player.id, 1, 1, NOW + 1000);
  mine(world, player.id, 8, 8, NOW + 2000);
  assert.equal(player.burn.steps, 3);
  assert.equal(player.burn.damage, 120);
  const nether = fixture();
  nether.region.dimension = 'nether';
  tileAt(nether.region, 1, 1).outcome = {kind:'lava',amount:1000,burnDamage:100,burnSteps:3};
  mine(nether.world, nether.player.id, 1, 1, NOW + 1000);
  assert.equal(nether.player.balance, 98500);
  assert.equal(nether.player.burn.damage, 150);
});

test('legacy nether doubles a normal mining reward while all calculations remain integer cents', () => {
  for (const [dimension,expected] of [['overworld',123],['nether',246]]) {
    const {world, player, region} = fixture();
    region.dimension = dimension;
    tileAt(region, 5, 5).outcome = {kind:'lapis',quantity:1,amount:123};
    mine(world, player.id, 5, 5);
    assert.equal(player.balance, 100000 + expected);
    allMoneyIsInteger(world);
  }
});

test('lava footprint is at most three cells in overworld and five in nether, with bedrock excluded', () => {
  for (const [dimension,maximum] of [['overworld',3],['nether',5]]) {
    const {world, player, region} = fixture();
    region.dimension = dimension;
    tileAt(region, 5, 5).outcome = {kind:'lava',amount:1000,burnDamage:100,burnSteps:3};
    Object.assign(tileAt(region, 5, 4), {bedrock:true,material:'bedrock'});
    player.inventory.scope = 1;
    act(world, player.id, {type:'scope',x:5,y:5}, NOW);
    const field = region.lavaFields.find(f => f.x === 5 && f.y === 5);
    assert.ok(field);
    assert.ok(field.cells.length <= maximum);
    assert.ok(field.cells.includes(55));
    assert.equal(field.cells.includes(45), false);
    for (const index of field.cells) {
      const t = region.tiles[index];
      assert.ok(Math.abs(t.x-5)+Math.abs(t.y-5) <= 1);
    }
  }
});

test('a fresh overworld spill pays the underlying reward first; a nether-covered block pays none', () => {
  for (const dimension of ['overworld','nether']) {
    const {world, player, region} = fixture();
    region.dimension = dimension;
    tileAt(region, 5, 5).outcome = {kind:'lava',amount:1000,burnDamage:100,burnSteps:3};
    for (const [x,y] of [[5,4],[6,5],[5,6],[4,5]]) tileAt(region,x,y).outcome = {kind:'gold',quantity:1,amount:200};
    player.inventory.scope = 1;
    act(world, player.id, {type:'scope',x:5,y:5}, NOW);
    const field = region.lavaFields.find(f => f.x === 5 && f.y === 5);
    const target = region.tiles[field.cells.find(index => index !== 55)];
    const goldBefore = player.inventory.gold || 0;
    mine(world, player.id, target.x, target.y);
    if (dimension === 'overworld') {
      assert.equal(player.balance, 100200);
      assert.equal(player.inventory.gold, goldBefore + 1);
      assert.equal(target.revealed.kind, 'gold');
      assert.ok(target.lava);
    } else {
      assert.equal(player.balance, 98500);
      assert.equal(player.inventory.gold || 0, goldBefore);
      assert.equal(target.revealed.kind, 'lava');
    }
  }
});

test('first-pearl schedule preserves the stated cumulative ranges and never exceeds 23 attempts', () => {
  const counts = {five:0,ten:0,twenty:0};
  const samples = 800;
  for (let seed = 1; seed <= samples; seed++) {
    const world = createWorld({now:NOW,seed:`first-pearl-${seed}`,id:`pearl-${seed}`});
    const position = world.regions[world.startRegionId].firstPearlAt;
    assert.ok(Number.isInteger(position) && position >= 1 && position <= 23);
    if (position <= 5) counts.five++;
    if (position <= 10) counts.ten++;
    if (position <= 20) counts.twenty++;
  }
  assert.ok(Math.abs(counts.five/samples - .10) < .06, JSON.stringify(counts));
  assert.ok(Math.abs(counts.ten/samples - .40) < .07, JSON.stringify(counts));
  assert.ok(Math.abs(counts.twenty/samples - .80) < .06, JSON.stringify(counts));
});

test('the first pearl is delivered by the promised attempt and no region creates more than five', () => {
  for (const firstAt of [1,5,10,20,21,22,23]) {
    const {world, player, region} = fixture(firstAt + 100);
    region.pearlCount = 0;
    region.pearlAttempts = 0;
    region.firstPearlAt = firstAt;
    for (let n = 1; n <= 100; n++) {
      mine(world, player.id, (n-1)%10, Math.floor((n-1)/10), NOW + n*EXPLOSION_FUSE_MS);
      if (n < firstAt) assert.equal(player.pearlDiscoveries, 0);
      if (n === firstAt) assert.equal(player.pearlDiscoveries, 1);
      assert.ok(region.pearlCount <= 5);
      assert.ok(player.pearlDiscoveries <= 5);
      assert.equal(player.inventory.pearl,undefined);
      assert.equal(player.regionId,region.id);
    }
    assert.ok(region.pearlCount >= 1);
  }
});

test('end-unlock halves pearl-eligible excavations instead of bypassing the five-per-region cap', () => {
  let eligible = 0;
  const samples = 80;
  for (let seed = 1; seed <= samples; seed++) {
    const {world, player, region} = fixture(seed + 700);
    world.endUnlocked = true;
    world.dragon.unlockedAt = NOW;
    region.pearlCount = 0;
    region.pearlAttempts = 0;
    region.firstPearlAt = 999;
    for (let n = 0; n < 20; n++) mine(world,player.id,n%10,Math.floor(n/10),NOW+(n+1)*EXPLOSION_FUSE_MS);
    eligible += region.pearlAttempts;
    assert.equal(region.pearlCount, 0);
  }
  const fraction = eligible/(samples*20);
  assert.ok(fraction > .44 && fraction < .56, `observed eligible fraction=${fraction}`);
});

test('automatic pearls expand shared areas without moving the finder and every third expansion descends', () => {
  const {world,player,region}=fixture();const bob=second(world);
  for(let n=1;n<=6;n++){
    const current=world.regions[player.regionId];
    current.pearlCount=0;current.pearlAttempts=0;current.firstPearlAt=1;current.lavaFields=[];
    const t=current.tiles.find(t=>!t.bedrock&&!t.dug);t.outcome={kind:'stick',quantity:1,amount:0};t.secondaryTnt=null;t.bonusItems=[];world.rng=5676;
    const regionCount=Object.keys(world.regions).length;
    mine(world,player.id,t.x,t.y,NOW+n*1000);
    const discovered=t.revealed.collection.bonusPearl;
    const next=world.regions[discovered.regionId];
    assert.equal(player.regionId,current.id);
    assert.equal(Object.keys(world.regions).length,regionCount+1);
    assert.ok(view(world,bob.id,NOW+n*1000).regions.some(r=>r.id===next.id));
    if(n%3===0)assert.equal(next.gy,current.gy+1);
    let at=NOW+n*1000;
    while(player.regionId!==next.id){
      const here=world.regions[player.regionId];
      const step=Object.values(world.regions).find(r=>r.dimension===here.dimension&&r.gx===here.gx+Math.sign(next.gx-here.gx)&&r.gy===here.gy+Math.sign(next.gy-here.gy));
      assert.ok(step);act(world,player.id,{type:'travel',regionId:step.id},++at);
    }
  }
  assert.equal(player.inventory.pearl,undefined);
  assert.equal(player.pearlDiscoveries,6);
  assert.equal(bob.regionId,region.id);
});

test('deep pearls explore terrain without bypassing the new Nether-eye End gate', () => {
  const {world,player,region}=fixture();region.depth=2;region.gy=2;
  for(let n=1;n<=10;n++){
    const current=world.regions[player.regionId];current.stratum='deep';current.pearlCount=0;current.pearlAttempts=0;current.firstPearlAt=1;current.lavaFields=[];
    const t=current.tiles.find(t=>!t.bedrock&&!t.dug);t.outcome={kind:'stick',quantity:1,amount:0};t.secondaryTnt=null;t.bonusItems=[];world.rng=5676;
    mine(world,player.id,t.x,t.y,NOW+n*1000);assert.equal(player.regionId,current.id);
    assert.equal(world.endRegionId,null);assert.equal(world.endUnlocked,false);assert.equal(world.dragon.unlockedAt,null);
    if(n<10)act(world,player.id,{type:'travel',regionId:t.revealed.collection.bonusPearl.regionId},NOW+n*1000+1);
  }
  assert.equal(world.deepDiscoveries,10);assert.equal(world.endGate.eyes,0);
});

test('surface discoveries cannot find the End and no manual pearl action or slain-dragon drop expands a world', () => {
  const {world,player,region}=fixture();world.endThrowAt=5;
  for(let n=0;n<5;n++){
    region.pearlCount=0;region.pearlAttempts=0;region.firstPearlAt=1;
    mine(world,player.id,n,0,NOW+(n+1)*1000);
  }
  assert.equal(world.endUnlocked,false);assert.equal(world.endRegionId,null);assert.equal(world.deepDiscoveries,0);
  assert.throws(()=>act(world,player.id,{type:'pearl'},NOW+5500),/自动|手动/);
  world.dragon.defeatedAt=NOW+6000;world.postDragonTarget=100;world.oldPlayersAtDragon=10;
  const count=Object.keys(world.regions).length;
  region.pearlCount=0;region.pearlAttempts=0;region.firstPearlAt=1;
  mine(world,player.id,9,9,NOW+7000);
  assert.equal(region.pearlCount,0);assert.equal(Object.keys(world.regions).length,count);
  assert.equal(tileAt(region,9,9).revealed.collection.bonusPearl,null);
});

test('the first crafted iron bucket unlocks engineering and its global achievement only once', () => {
  const {world, player} = fixture();
  player.inventory.iron = 6;
  act(world,player.id,{type:'craft',item:'bucket'},NOW+1000);
  assert.equal(player.portalUnlocked, true);
  assert.equal(player.inventory.bucket, 1);
  assert.equal(world.firsts.first_bucket, player.id);
  const money = player.balance;
  act(world,player.id,{type:'craft',item:'bucket'},NOW+2000);
  assert.equal(player.inventory.bucket, 2);
  assert.equal(player.balance, money);
});

test('bucket water and lava produce one obsidian, never stone, and stop burning', () => {
  for (const [held,targetKind] of [['water','lava'],['lava','water']]) {
    const {world, player, region} = fixture();
    player.inventory.bucket = 1;
    player.bucketContent = held;
    player.burn = {steps:3,damage:100,stacks:1};
    const target = tileAt(region,3,3);
    Object.assign(target,{dug:true,revealed:{kind:targetKind},outcome:{kind:targetKind}});
    const stones = player.inventory.stone || 0;
    const obsidian = player.inventory.obsidian || 0;
    act(world,player.id,{type:'bucket',mode:'pour',x:3,y:3},NOW+1000);
    assert.equal(player.inventory.obsidian,obsidian+1);
    assert.equal(player.inventory.stone || 0,stones);
    assert.equal(player.bucketContent,null);
    assert.equal(player.burn,null);
    assert.equal(target.revealed.kind,'obsidian');
  }
});

test('a bucket can collect only visible liquids and cannot pour onto bedrock', () => {
  const {world,player,region} = fixture();
  player.inventory.bucket = 1;
  tileAt(region,2,2).outcome = {kind:'water'};
  assert.throws(() => act(world,player.id,{type:'bucket',mode:'collect',x:2,y:2},NOW));
  Object.assign(tileAt(region,2,2),{dug:true,revealed:{kind:'water'}});
  act(world,player.id,{type:'bucket',mode:'collect',x:2,y:2},NOW+1000);
  assert.equal(player.bucketContent,'water');
  Object.assign(tileAt(region,3,3),{bedrock:true,material:'bedrock'});
  assert.throws(() => act(world,player.id,{type:'bucket',mode:'pour',x:3,y:3},NOW+2000));
  assert.equal(player.bucketContent,'water');
});

test('all allowed portal rectangles spend their actual perimeter without a bucket prerequisite', () => {
  for (const [width,height] of [[3,4],[3,5],[4,4],[4,5],[5,4],[5,5]]) {
    const {world,player,region} = fixture();
    clearRectangle(region,1,1,width,height);
    player.inventory.obsidian = 100;
    assert.equal(player.portalUnlocked, false);
    act(world,player.id,{type:'portal',x:1,y:1,width,height},NOW+1000);
    const portal = region.portals[0];
    assert.ok(portal);
    assert.equal(portal.obsidian,2*(width+height)-4);
    assert.equal(player.inventory.obsidian,100-portal.obsidian);
    assert.equal(portal.active,false);
    assert.equal(region.tiles.filter(t => t.portal === portal.id).length,width*height);
  }
});

test('portals reject undersized, oversized, uncleared, bedrock and obstructed footprints atomically', () => {
  for (const obstacle of ['uncleared','bedrock','lava','torch','portal']) {
    const {world,player,region} = fixture();
    clearRectangle(region,1,1,3,4);
    player.portalUnlocked = true;
    player.inventory.obsidian = 100;
    const tile = tileAt(region,2,2);
    if (obstacle === 'uncleared') tile.dug = false;
    else if (obstacle === 'bedrock') tile.bedrock = true;
    else tile[obstacle] = {occupied:true};
    assert.throws(() => act(world,player.id,{type:'portal',x:1,y:1,width:3,height:4},NOW));
    assert.equal(player.inventory.obsidian,100);
    assert.equal(region.portals.length,0);
  }
  for (const [width,height] of [[2,4],[3,3],[6,4],[4,6],[3.5,4]]) {
    const {world,player,region} = fixture();
    clearRectangle(region,0,0,10,10);
    player.portalUnlocked = true;
    player.inventory.obsidian = 100;
    assert.throws(() => act(world,player.id,{type:'portal',x:1,y:1,width,height},NOW));
    assert.equal(player.inventory.obsidian,100);
  }
});

test('a nether portal must be lit and each player gets only one return trip per portal', () => {
  const {world,player,region} = fixture();
  clearRectangle(region,1,1,3,4);
  player.portalUnlocked = true;
  player.inventory.obsidian = 10;
  player.inventory.flint = 1;
  act(world,player.id,{type:'portal',x:1,y:1,width:3,height:4},NOW);
  const portal = region.portals[0];
  assert.throws(() => act(world,player.id,{type:'enter',portalId:portal.id},NOW+100));
  act(world,player.id,{type:'ignite',portalId:portal.id},NOW+200);
  assert.equal(player.inventory.flint,0);
  act(world,player.id,{type:'enter',portalId:portal.id},NOW+1000);
  assert.equal(world.regions[player.regionId].dimension,'nether');
  assert.equal(player.netherUnlocked,true);
  assert.equal(portal.uses,1);
  act(world,player.id,{type:'return'},NOW+2000);
  assert.equal(player.regionId,region.id);
  assert.throws(() => act(world,player.id,{type:'enter',portalId:portal.id},NOW+3000));
  assert.equal(portal.uses,1);
});

test('the fourth traveller collapses a nether portal, loses 70–100% obsidian, and everyone can return', () => {
  const {world,player,region} = fixture();
  const travellers = [player,second(world,'bob'),second(world,'carol'),second(world,'dave')];
  assert.equal(PORTAL_CAPACITY,4);
  clearRectangle(region,1,1,3,4);
  player.portalUnlocked = true;
  player.inventory.obsidian = 10;
  player.inventory.flint = 1;
  act(world,player.id,{type:'portal',x:1,y:1,width:3,height:4},NOW);
  const portal = region.portals[0];
  act(world,player.id,{type:'ignite',portalId:portal.id},NOW+100);
  for (let i=0;i<travellers.length;i++) {
    act(world,travellers[i].id,{type:'enter',portalId:portal.id},NOW+1000+i*1000);
    assert.equal(world.regions[travellers[i].regionId].dimension,'nether');
  }
  assert.equal(portal.uses,4);
  assert.equal(portal.collapsed,true);
  assert.equal(portal.active,false);
  assert.ok(portal.lostPercent>=70 && portal.lostPercent<=100);
  assert.equal(portal.recovered,Math.floor(10*(100-portal.lostPercent)/100));
  assert.equal(player.inventory.obsidian || 0,portal.recovered);
  assert.equal(region.tiles.some(t => t.portal === portal.id),false);
  const fifth = second(world,'erin');
  assert.throws(() => act(world,fifth.id,{type:'enter',portalId:portal.id},NOW+5000));
  for (let i=0;i<travellers.length;i++) {
    act(world,travellers[i].id,{type:'return'},NOW+6000+i*1000);
    assert.equal(travellers[i].regionId,region.id);
    assert.equal(travellers[i].returnAnchor,null);
  }
});

test('enchanting requires End unlock at a public altar, spends both currencies, and respects maximum levels', () => {
  const {world,player,region} = fixture();
  equip(player,'iron_pickaxe');
  player.inventory.lapis = 100;
  assert.throws(() => act(world,player.id,{type:'enchant',key:'unbreaking'},NOW));
  player.endUnlocked = true;region.dimension='end';
  const initialMoney = player.balance;
  const def = ENCHANTMENTS.find(e => e.id === 'unbreaking');
  act(world,player.id,{type:'enchant',key:'unbreaking'},NOW+1000);
  assert.equal(player.tools[0].durability,4);
  assert.equal(player.tools[0].maxDurability,4);
  assert.equal(player.inventory.lapis,100-def.costs.lapis);
  assert.equal(player.balance,initialMoney-def.price);
  act(world,player.id,{type:'enchant',key:'unbreaking'},NOW+2000);
  assert.equal(player.tools[0].durability,6);
  const balance = player.balance;
  assert.throws(() => act(world,player.id,{type:'enchant',key:'unbreaking'},NOW+3000));
  assert.equal(player.balance,balance);
  player.inventory.lapis = 0;
  assert.throws(() => act(world,player.id,{type:'enchant',key:'fortune'},NOW+4000));
  assert.equal(player.balance,balance);
});

test('damage-reduction and immunity enchantments apply to the promised events', () => {
  const {world,player,region} = fixture();
  player.enchants = {blast_guard:1,fire_resistance:1,web_guard:1,lava_guard:1};
  tileAt(region,1,1).outcome = {kind:'tnt',percent:20};
  mine(world,player.id,1,1,NOW+1000);
  tick(world,NOW+1000+EXPLOSION_FUSE_MS);
  assert.equal(player.balance,86000);
  tileAt(region,8,8).outcome = {kind:'lava',amount:1000,burnDamage:100,burnSteps:3};
  mine(world,player.id,8,8,NOW+5000);
  assert.equal(player.balance,85350);
  assert.equal(player.burn,null);
  tileAt(region,3,3).outcome = {kind:'web'};
  mine(world,player.id,3,3,NOW+6000);
  assert.ok(player.webUntil<=NOW+6000);
});

test('weapons unlock with a Nether visit, and the first voluntary kill enables personal leveling', () => {
  const {world,player,region} = fixture();
  player.inventory.redstone = 20;
  assert.throws(() => act(world,player.id,{type:'weapon',key:'sword'},NOW));
  player.netherUnlocked = true;
  act(world,player.id,{type:'weapon',key:'sword'},NOW+1000);
  assert.ok(player.weapon);
  assert.equal(player.levelUnlocked,false);
  region.monsters.push({id:'test-zombie',type:'zombie',name:'僵尸',hp:1,maxHp:58,x:3,y:3,nextAttackAt:NOW+99999});
  act(world,player.id,{type:'attack',monsterId:'test-zombie'},NOW+2000);
  assert.equal(player.levelUnlocked,true);
  assert.equal(player.xp,45);
  assert.equal(region.monsters.some(m => m.id === 'test-zombie'),false);
});

test('advanced monsters damage and appear to veterans while new players remain protected', () => {
  for (const [dimension,type,damage] of [['overworld','zombie',213],['nether','ghast',512]]) {
    const {world,player,region} = fixture();
    const bob = second(world);
    region.dimension = dimension;
    player.levelUnlocked = true;
    player.lastSeen = NOW+1000;
    bob.lastSeen = NOW+1000;
    region.monsters.push({id:'advanced-mob',type,name:'高级怪物',hp:100,maxHp:100,x:3,y:3,nextAttackAt:NOW+1000});
    tick(world,NOW+1000);
    assert.equal(player.balance,100000-damage);
    assert.equal(bob.balance,100000);
    assert.ok(view(world,player.id,NOW+1000).region.monsters.some(m => m.id === 'advanced-mob'));
    assert.equal(view(world,bob.id,NOW+1000).region.monsters.some(m => m.id === 'advanced-mob'),false);
  }
});

test('the eighth sculk excavation awakens the warden, locks mining, and a kill reopens the area', () => {
  const {world,player,region} = fixture();
  region.depth = 2;
  region.biome.id = 'deep_dark';
  for (let x=0;x<8;x++) {
    tileAt(region,x,0).material='sculk';
    mine(world,player.id,x,0,NOW+(x+1)*1000);
  }
  assert.equal(region.locked,true);
  const warden = region.monsters.find(m => m.type === 'warden');
  assert.ok(warden);
  assert.throws(() => mine(world,player.id,8,0,NOW+9000));
  world.endUnlocked=true;
  player.weapon={id:'sword',damage:1000,cooldown:1000,enchants:{}};
  act(world,player.id,{type:'attack',monsterId:warden.id},NOW+10000);
  assert.equal(region.locked,false);
  assert.equal(region.wardenDefeated,true);
  mine(world,player.id,8,0,NOW+11000);
  assert.equal(tileAt(region,8,0).dug,true);
});

test('legacy levels cap at 100, the first capped miner gets one achievement, and old low-value level coefficients survive', () => {
  const {world,player,region} = fixture();
  world.endUnlocked=true;
  player.weapon={id:'sword',damage:1000,cooldown:1000,enchants:{}};
  player.xp=9995;
  region.monsters.push({id:'level-cap-mob',type:'zombie',name:'僵尸',hp:1,maxHp:58,x:3,y:3,nextAttackAt:NOW+99999});
  act(world,player.id,{type:'attack',monsterId:'level-cap-mob'},NOW+1000);
  assert.equal(player.level,100);
  assert.equal(world.firsts.first_level100,player.id);
  assert.equal(world.achievements.filter(a => a.id === 'first_level100').length,1);
  tileAt(region,1,1).outcome={kind:'lapis',quantity:1,amount:123};
  const before=player.balance;
  mine(world,player.id,1,1,NOW+2000);
  assert.equal(player.balance,before+246);
});

test('dragon stages change at 0.5, 2.5, 4.5 and 8.5 game hours with online debits applied only once', () => {
  const {world,player} = fixture();
  const offline = second(world);
  world.endUnlocked = true;
  world.dragon.unlockedAt = NOW;
  for (const [hours,stage,maxHp,penalty,balance] of [
    [0,0,500,0,100000], [.5,1,1000,0,100000], [2.5,2,1500,0,100000],
    [4.5,3,2000,.5,50000], [8.5,4,3000,.6,45000]
  ]) {
    const at = NOW+hours*HOUR;
    player.lastSeen = at;
    tick(world,at);
    assert.equal(world.dragon.stage,stage);
    assert.equal(world.dragon.maxHp,maxHp);
    assert.equal(world.dragon.hp,maxHp);
    assert.equal(world.rewardPenalty,penalty);
    assert.equal(player.balance,balance);
    assert.equal(offline.balance,100000);
    tick(world,at);
    tick(world,at+1);
    assert.equal(player.balance,balance);
  }
});

test('dragon stage boundaries preserve prior damage and do not activate early', () => {
  const {world} = fixture();
  world.endUnlocked = true;
  world.dragon.unlockedAt = NOW;
  world.dragon.hp = 250;
  assert.equal(view(world, null, NOW).world.dragon.nextStageAt, NOW + .5 * HOUR);
  tick(world,NOW+.5*HOUR-1);
  assert.equal(world.dragon.stage,0);
  assert.equal(world.dragon.hp,250);
  tick(world,NOW+.5*HOUR);
  assert.equal(world.dragon.maxHp,1000);
  assert.equal(world.dragon.hp,750);
  tick(world,NOW+2.5*HOUR-1);
  assert.equal(world.dragon.stage,1);
  tick(world,NOW+2.5*HOUR);
  assert.equal(world.dragon.maxHp,1500);
  assert.equal(world.dragon.hp,1250);
});

test('saves without a game clock keep their original dragon, penalty and round deadlines', () => {
  const {world} = fixture();
  const oldHour = 3_600_000, penaltyAt = NOW + 12 * oldHour;
  delete world.gameHourMs;
  world.endsAt = NOW + 24 * oldHour;
  tick(world, NOW + 12 * HOUR);
  assert.equal(world.rewardPenalty, 0);
  world.endUnlocked = true;
  world.dragon.unlockedAt = penaltyAt - .5 * oldHour;
  tick(world, penaltyAt - 1);
  assert.equal(world.rewardPenalty, 0);
  assert.equal(world.dragon.stage, 0);
  assert.equal(view(world, null, penaltyAt - 1).world.dragon.nextStageAt, penaltyAt);
  tick(world, penaltyAt);
  assert.equal(world.status, 'active');
  assert.equal(world.rewardPenalty, .5);
  assert.equal(world.dragon.stage, 1);
  tick(world, NOW + 24 * oldHour - 1);
  assert.equal(world.status, 'active');
  tick(world, NOW + 24 * oldHour);
  assert.equal(world.status, 'ended');
});

test('the round rule at 12 game hours applies before End unlock and late unlock starts the dragon at 150%', () => {
  const {world} = fixture();
  tick(world,NOW+12*HOUR-1);
  assert.equal(world.rewardPenalty,0);
  tick(world,NOW+12*HOUR);
  assert.equal(world.rewardPenalty,.5);
  world.endUnlocked = true;
  world.dragon.unlockedAt = NOW+12*HOUR;
  tick(world,NOW+12*HOUR+1000);
  assert.equal(world.dragon.multiplier,1.5);
  assert.equal(world.dragon.hp,1500);
  assert.equal(world.dragon.maxHp,1500);
  assert.equal(world.dragon.globalTwelveHour,true);
});

test('round-age and End-age dragon scaling add correctly and the stronger reward penalty wins', () => {
  const {world,player} = fixture();
  world.endUnlocked = true;
  world.dragon.unlockedAt = NOW+10*HOUR;
  tick(world,NOW+12*HOUR);
  assert.equal(world.dragon.multiplier,2);
  assert.equal(world.dragon.maxHp,2000);
  assert.equal(world.rewardPenalty,.5);
  player.lastSeen = NOW+14.5*HOUR;
  tick(world,NOW+14.5*HOUR);
  assert.equal(world.dragon.multiplier,3);
  assert.equal(world.dragon.maxHp,3000);
  assert.equal(world.rewardPenalty,.5);
  player.lastSeen = NOW+18.5*HOUR;
  tick(world,NOW+18.5*HOUR);
  assert.equal(world.dragon.multiplier,4);
  assert.equal(world.dragon.maxHp,4000);
  assert.equal(world.rewardPenalty,.6);
});

function slayDragon(f, at=NOW+1000) {
  f.region.dimension='end';
  f.world.endUnlocked=true;
  f.world.dragon.unlockedAt=NOW;
  f.world.dragon.hp=1;
  f.player.weapon={id:'sword',damage:1000,cooldown:1000,enchants:{}};
  act(f.world,f.player.id,{type:'dragon'},at);
}

test('slaying the dragon locks the map, clears stale pearls and starts the fixed five-percent finish', () => {
  const f=fixture();
  const {world,player,region}=f;
  player.inventory.pearl=3;
  assert.throws(()=>act(world,player.id,{type:'list',item:'pearl',quantity:1,price:1841},NOW));
  slayDragon(f);
  assert.equal(world.dragon.hp,0);
  assert.ok(world.dragon.defeatedAt);
  assert.equal(world.firsts.dragon_slayer,player.id);
  assert.equal(world.postDragonTarget,5);
  assert.equal(world.postDragonDug,0);
  assert.equal(world.oldPlayersAtDragon,1);
  assert.equal(world.market.some(l=>l.item==='pearl'),false);
  assert.equal(player.inventory.pearl,undefined);
  assert.throws(()=>act(world,player.id,{type:'list',item:'pearl',quantity:1,price:1841},NOW+1500));
  const balance=player.balance;
  for(let i=0;i<5;i++) {
    tileAt(region,i,0).outcome={kind:'emerald',amount:10000,quantity:0};world.rng=0x12345678;
    mine(world,player.id,i,0,NOW+(i+2)*1000);
    assert.equal(world.postDragonDug,i+1);
    if(i<4) {
      assert.equal(world.status,'active');
      assert.equal(player.balance,balance+(i+1)*POST_DRAGON_REWARD);
      assert.equal(player.inventory.pearl,undefined);
    }
  }
  assert.equal(world.status,'ended');
  assert.equal(player.balance,0);
  assert.equal(player.settlement.amount,balance+5*POST_DRAGON_REWARD);
});

test('post-dragon join counts are distinct identities and end the round only when newcomers exceed veterans', () => {
  const f=fixture();
  slayDragon(f);
  join(f.world,{id:'bob',name:'小矿'},NOW+2000);
  assert.equal(f.world.newPlayersAfterDragon,1);
  assert.equal(f.world.status,'active');
  join(f.world,{id:'bob',name:'小矿'},NOW+2500);
  assert.equal(f.world.newPlayersAfterDragon,1);
  join(f.world,{id:'carol',name:'新矿工'},NOW+3000);
  assert.equal(f.world.newPlayersAfterDragon,2);
  assert.equal(f.world.status,'ended');
  assert.ok(Object.values(f.world.players).every(p=>p.status==='settled'&&p.balance===0));
});

test('slain dragons never regenerate when a later time stage is reached', () => {
  const f=fixture();
  slayDragon(f);
  tick(f.world,NOW+12*HOUR);
  assert.equal(f.world.dragon.hp,0);
  assert.ok(f.world.dragon.defeatedAt);
});

test('a locked post-dragon world cannot create its first new nether region through a portal', () => {
  const {world,player,region}=fixture();
  clearRectangle(region,1,1,3,4);
  player.portalUnlocked=true;
  player.inventory.obsidian=10;
  player.inventory.flint=1;
  act(world,player.id,{type:'portal',x:1,y:1,width:3,height:4},NOW);
  const portal=region.portals[0];
  act(world,player.id,{type:'ignite',portalId:portal.id},NOW+100);
  world.dragon.defeatedAt=NOW+1000;
  world.postDragonTarget=5;
  world.oldPlayersAtDragon=1;
  const regions=Object.keys(world.regions).length;
  assert.throws(()=>act(world,player.id,{type:'enter',portalId:portal.id},NOW+2000));
  assert.equal(Object.keys(world.regions).length,regions);
  assert.equal(portal.uses,0);
  assert.equal(player.regionId,region.id);
});

test('bankruptcy warnings are passive and losing the final cents automatically settles', () => {
  const {world,player,region}=fixture();
  player.balance=50;
  tileAt(region,1,1).outcome={kind:'lava',amount:1000,burnDamage:100,burnSteps:3};
  assert.equal(view(world,player.id,NOW).warning.bankruptRisk,true);
  act(world,player.id,{type:'mine',x:1,y:1},NOW+1000);
  assert.equal(player.status,'settled');
  assert.equal(player.balance,0);
  assert.equal(player.settlement.amount,0);
  assert.equal(player.tools.length,0);
  assert.ok(Object.values(player.inventory).every(n=>n===0));
});

test('water quenching a hidden lava-covered block yields exactly one obsidian on excavation', () => {
  const {world,player,region}=fixture();
  player.inventory.bucket=1;
  player.bucketContent='water';
  const target=tileAt(region,3,3);
  Object.assign(target,{dug:false,outcome:{kind:'lava',amount:1000},lava:{sourceId:'test-lava',warning:true}});
  act(world,player.id,{type:'bucket',mode:'pour',x:3,y:3},NOW+1000);
  assert.equal(target.material,'obsidian');
  const obsidian=player.inventory.obsidian||0;
  const stones=player.inventory.stone||0;
  mine(world,player.id,3,3,NOW+2000);
  assert.equal(player.inventory.obsidian,obsidian+1);
  assert.equal(player.inventory.stone||0,stones);
});

test('collecting revealed lava removes the source instead of allowing infinite lava buckets', () => {
  const {world,player,region}=fixture();
  player.inventory.bucket=1;
  Object.assign(tileAt(region,3,3),{dug:true,outcome:null,revealed:{kind:'lava'},lava:{sourceId:'once',warning:false}});
  act(world,player.id,{type:'bucket',mode:'collect',x:3,y:3},NOW+1000);
  assert.equal(player.bucketContent,'lava');
  assert.equal(tileAt(region,3,3).lava,null);
  assert.notEqual(tileAt(region,3,3).revealed.kind,'lava');
  Object.assign(tileAt(region,4,4),{dug:true,revealed:{kind:'water'}});
  act(world,player.id,{type:'bucket',mode:'pour',x:4,y:4},NOW+2000);
  assert.equal(player.bucketContent,null);
  assert.throws(()=>act(world,player.id,{type:'bucket',mode:'collect',x:3,y:3},NOW+3000));
  assert.equal(player.bucketContent,null);
});

test('hitting zero from a trap or existing burn cannot be rescued by the same block reward', () => {
  for (const mechanism of ['trap','burn']) {
    const {world,player,region}=fixture();
    player.balance=50;
    const target=tileAt(region,1,1);
    target.outcome={kind:'emerald',amount:10000,quantity:0};
    if(mechanism==='trap') target.trap={tier:1,ownerId:'another-player',placedAt:NOW};
    else player.burn={steps:3,damage:100,stacks:1};
    mine(world,player.id,1,1,NOW+1000);
    assert.equal(player.status,'settled',mechanism);
    assert.equal(player.balance,0,mechanism);
    assert.equal(player.settlement.amount,0,mechanism);
  }
});

test('expiry at 24 game hours settles every active player once', () => {
  const {world, player} = fixture();
  const bob = second(world);
  player.balance = 1234;
  bob.balance = 2345;
  tick(world, NOW + DAY - 1);
  assert.equal(world.status, 'active');
  tick(world, NOW + DAY);
  assert.equal(world.status, 'ended');
  assert.equal(player.status, 'settled');
  assert.equal(bob.status, 'settled');
  assert.equal(player.balance, 0);
  assert.equal(bob.balance, 0);
  const settled = JSON.stringify(world.settlements);
  tick(world, NOW + DAY + 100);
  assert.equal(JSON.stringify(world.settlements), settled);
});
