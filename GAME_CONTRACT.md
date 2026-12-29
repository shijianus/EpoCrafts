# Game integration contract v2.8.3

Application/API version **2.8.3**, persisted world schema **11**. Detailed player rules are in `game/RULES.md`.

Gameplay runs at 2× speed. Durations scale, not epoch timestamps, session lifetimes or network timeouts. New rounds last 24 game hours (12 real hours); existing rounds keep their stored deadline and original dragon schedule. Ordinary mining retains the additional 1.5× multiplier: a 110 ms server cooldown and a 330 ms animation. Each click targets one tile with the equipped pick in both practice and live play. The four damage frames (4, 6, 7, 8) each hold for 30 ms. A late receipt holds the last frame without a second swing. The exposed block stays for 107 ms, then fractures (9) and scatters in nine pieces over 103 ms. A fresh click can mine the next tile as soon as the receipt arrives and the server cooldown and personal fuses have cleared. Earlier clicks are discarded, never queued. Each confirmed tile finishes its own animation without blocking or cancelling another strike. Decorative cave animations pause while mining is locked.

## Current policy and compatibility

Schema 11 preserves paid receipts, replaces unopened overworld diamonds above layer four with iron, invalidates affected scans, converts retired redstone blocks in inventory or escrow to nine dust each and resumes older trains on permanently powered track. A placed historical block can be reclaimed for dust. An open mine action locks new mining by that miner through `self.mineReadyAt` and all committed fuses. Other miners retain independent turns.

`self.poisonSteps` counts remaining poisoned openings. Concurrent poison pots roll independent losses on their two subsequent openings. A swamp cures before the next tick. `self.tntStreak` counts consecutive mined TNT, with a safe tenth opening. Carts roll independently, with 85% TNT, 10% empty and 5% rewards. The rare mining and cart limits are 2,500 and 5,000 hundredths respectively.

New rounds carry `economyPolicyVersion:"2.7.1"`, and their newly generated areas use generation 8. Existing rounds without that marker retain their published geology/progression and cohort settlement contract. Schema 10 is an additive migration: it does not reset an active room, move regions, refill tools, reroll outcomes or change finalized receipts. Generation <8 retains its historical mining curve and caps.

The public world identifies `economyVersion`, `payoutMode` (`fixed_1_to_1` or `cohort_curve`), `geology` and `expansionBudget`. Newly generated production regions default to 10×10; existing saved region dimensions remain intact and are not reset. New overworld areas use depth 0 as shallow, depth 1–2 as middle and depth >=3 as deep. A 5-depth by 6-column area is a soft budget for up to four active participants; each next group of four adds one recommended depth and two columns. The regional V2.7.4 pearl schedule below governs new rounds; the former budget-based pacing remains only in explicitly historical rounds. Per-region square dimensions do not change.

`game/progression.mjs` defines server-owned knowledge, persistent recipe unlocks, material origins and supply offers. Its public projections are `progression` (one next milestone and counts) and `recycling` (balances, item-origin rows and unlocked offers). Initial recipes are wood pick, stone pick and torch. Inventory acquisition and actual visited layers/dimensions unlock later recipes; a client cannot submit knowledge, origins, credits or recipe permissions.

## Authority and storage

The authoritative engine is `game/engine.mjs`, with definitions in `game/config.mjs`, deterministic architectural layouts in `game/structures.mjs`, and the disclosed reward policy in `game/economy.mjs`. Money and reward points use integer hundredths, displayed with two decimal places. Epoch milliseconds are supplied to the engine for deterministic checks. The browser cannot set balance, inventory, outcomes, random state or identity.

Exports are `migrateWorld`, `createWorld`, `join`, `tick`, `act`, `view`, and the source-level domain factory `generateRegion`. The factory's `forceStratum` and `forceStructure:false` options support controlled testing and calibration; they are not HTTP actions or client map controls. Mutations are synchronous and invalid actions throw user-readable errors. The HTTP/storage layer combines revision compare-and-swap, atomic D1 transactions and request IDs. Successful effects and their receipt commit together; a retry cannot pay twice, harvest twice, contribute an eye twice or create a second region.

### Railway ignition

The existing `ignite` action can target an ordinary rail or powered rail by grid coordinate. Success atomically spends one flint and removes that rail. A severed active route withdraws its current automatic cart and pauses dispatch. Reopening the route schedules another cart. A burned powered rail leaves its original shape in `region.railNetwork.burnedPoweredRails`. Placing one ordinary rail there restores the powered fixture with its permanent power source. Igniting a legacy freight rail under a cart stops it and preserves its cargo.

### Schema-seven migration

The schema-seven pass initializes public transport once, converts decorative minecarts into uniquely identified moving entities, and leaves prior tile outcomes, excavations, portal records, torch snapshots, wallet balances and RNG state intact. Existing structures retain their shapes; newly generated regions receive persisted `layoutSeed` for stable structure variants. That historical schema-seven release applied its then-current cash cap to newly earned credits without rewriting past receipts. V2.7.1 preserves the published historical curves and caps for generation <8; only generation 8 uses the new caps.

### Prior schema-six migration

Existing rounds upgrade in place. New layouts and exposed ore apply to new regions; existing decided tiles, actual excavations, portals, Warden locks, torch snapshots, balances and frozen post-dragon targets are preserved. Regions retain their generation marker and legacy reward factors. Active players retain already obtained weapon/enchant entitlements. An existing legacy End stays accessible without demanding twelve new eyes. Creating a missing eye schedule uses an independent deterministic migration RNG rather than advancing the existing world RNG.

Old wood, stone and copper pick raw durability and maximum durability are doubled once, including picks in market escrow; converted tools carry `durabilityVersion:6`. Other existing picks are not rewritten. The migration never injects secondary TNT into already decided old tiles.

Earlier repairs remain idempotent: unused artificial arrival holes can be filled, obsolete natural chests/creepers repaired, and legacy inventory/escrow pearls automatically retired or expanded once. Legacy functional drops retain their original item as a bonus without extra cash or duplicate base material. Old unarmed shields move into the active count once; deliberately stowed shields remain stowed. Valid existing private map targets are preserved during migration. The old round is not restarted to demonstrate new structures.

## HTTP and actions

`GET /api/game?room=v271-public` returns `{ok:true,state,serverNow,version,session}`. The current browser public entry is `/play?room=v271-public`; an explicit `?room=world` still opens the historical room. Without an explicit room URL, the browser upgrades only an absent or saved `world` preference to `v271-public` and retains saved custom rooms. `POST /api/game` accepts `{room,action,requestId}` and resolves identity from an HttpOnly cookie. Room codes are 3–24 letters, digits or hyphens. Joining requires a 2–16 character name and resumes the same identity rather than refilling resources. Failure is `{ok:false,error,state?}`; success includes authoritative state.

The shorthand below omits each action's required `type` property:

- Mining/tools: `mine{x,y,confirm?}`, `harvest{x,y}`, `torch{x,y}`, `trap{x,y,tier}`, `scope{x,y}`, `map{}`, `bucket{x,y}` (legacy `mode` is ignored; actual contents determine collect/pour), `obsidian{x,y}`.
- Recycling: `recycle{item,quantity?,tier?}` and `supply{offerId,quantity?}`. Material rows are identified by `id:item+":"+tier`; quantity is the owned count from that origin. No price or granted credit is accepted from the client.
- Equipment/crafting: `craft{item,quantity?}`, `equip{toolId}`, `shield{mode:'stow'|'equip',quantity?}`, `enchant{key,toolId?}`, `weapon{key}`.
- Travel/construction: `travel{regionId}`, `portal{x,y,width,height}`, `ignite{portalId}` or `ignite{x,y}`, `open_end{portalId}`, `enter{portalId}`, `return{}`.
- World items include `place{item,x,y,shape?}`, `retrieve{x,y}`, `rail_rotate{x,y,shape}` and `rail_claim{regionId,cartId}`. Legacy cargo uses `cart{mode:'place',x,y}` or `cart{mode:'start'|'stop'|'reverse'|'load'|'unload'|'recover',cartId,item?,quantity?,direction?}`.
- Trading/combat: `buy{item,quantity}`, `list{item,quantity,price}`, `purchase{listingId}`, `cancel{listingId}`, `attack{monsterId}` or `attack{targetId}`, `dragon{}`, `settle{confirm:true}`.

Tile-coordinate actions apply to the current operational region. `harvest` collects a renewable crystal node, not an ordinary block. `open_end` activates a prebuilt stronghold frame; it is separate from Nether `ignite` and from portal entry.

Crafting quantity defaults to one and accepts integers 1–99. All multiplied materials, required real tool instances and output bounds are validated before deduction. Tools have independent IDs and durability. `self.craftingInventory` combines materials and actual carried tool counts for display; the server validates real tools, never a client-supplied count.

Shield quantity defaults to all available in the selected source. Armed shields are `self.shield`; stowed shields are `self.shieldStored` and `self.inventory.shield`. Newly acquired shields arm automatically. Refreshing, ticking or consuming another shield never equips a stowed shield.

Manual pearl actions are rejected. A pearl immediately creates a shared public expansion without moving its finder. It is not an escape resource, stored inventory item or separate claimed floor slot.

## Continuous map projection and input

The view includes `world`, `self`, `region`, `regions`, `worldRegions`, `events`, `leaderboard`, `market`, `logs`, public configuration and `warning`. `region` is the current operational area. `worldRegions` contains every discovered region in that dimension through the same redacted projection. `regions` retains lightweight summaries across dimensions.

Covered ordinary tiles expose base material, bedrock and this player's permitted private overlays. Intentionally visible architecture/outcrops use the contracts below. Public state never contains hidden primary outcomes, secondary TNT, world RNG, other players' scans, private trap ownership or inventory. Own scans/map targets stay private even across preloaded areas. Torch projection is `{level,color,placedAt,ownerName}`, with no exact count. Structures expose `{id,name,description,materials}` without their internal reward bonus. Public regional risk omits the internal reward multiplier; configured risk is not a count of remaining hidden hazards.

Regions have `gx,gy`, integer `depth` and separate `stratum` (`shallow`, `middle`, `deep`, `nether`, `end`). Tool eligibility and new reward calibration use geological stratum/dimension; actual depth also affects danger and expansion pressure. Only the main region accepts mining/deployment. Free travel requires a cardinally connected path of discovered regions in the same dimension. It cannot create terrain or bypass portals.

The camera displays real regional coordinates and supports drag, wheel and horizontal panning. On release it selects a region using direction, displacement and velocity, then centers it in the best available visible space. Mining near an edge can suggest a neighbor without mining that passive area. **Opening the bag/inventory does not block map dragging.** The panel handles its own controls while the exposed map remains draggable; centering accounts for the panel's occupied space. A genuine blocking confirmation/modal can still own input. A drag suppresses its subsequent mining click. Polling must not recenter a manually moved camera on each response. Panel resizing/closing never changes rewards or invents server travel.

## Structures and immutable scene cells

A new round starts with one full 10×10 shallow stone region: 100 unopened ordinary cells, no artificial central hole. Newly generated production regions default to 10×10, while older saved dimensions are preserved. Each region uses one ordinary wall material. New structure scenery is an explicit architectural exception, not a free mined reward. Bedrock appears only in ordinary deep overworld regions, never shallow/middle geology or new special structures.

| Structure ID | Band | Ordinary wall and rich contents | Architecture/function |
| --- | --- | --- | --- |
| `trail_ruins` | Shallow | Terracotta; more functional bonuses | Ruin paths and decorated pots |
| `mineshaft` | Middle | Stone with coal-rich rewards | Wooden floor and a gapped railway between two exterior approaches |
| `trial_chamber` | Middle/deep | Tuff; copper ingots/blocks and tuff | Trial corridors and copper columns; Breeze/Bogged pool |
| `stronghold` | Deep | Stone bricks; lapis and stone-brick rewards | Library, public enchanting table, prebuilt End room |
| `amethyst_geode` | Middle/deep | Calcite; basalt/calcite/amethyst | Basalt shell, protected renewable budding nodes; no routine monster pool |
| `dungeon` | Middle | Mossy cobblestone; cobblestone/mossy rewards | Dungeon walls/core; zombie/skeleton/spider pool |
| `ancient_city` | Deep | Sculk | Ancient paths and whole-region Warden lock |

Discovery prioritizes eligible unseen structure types before randomized repeats, without generating an initial network. Eye progression ensures a connected stronghold exists. A random deep-dark biome cannot override a non-ancient structure's required wall material.

`createStructureScene(structureId,size=10,now=0,seed=0)` in `game/structures.mjs` returns `[{x,y,scene}]`; production generation and the structure tour share it. Public `tile.scene` contains `kind`, `floor`, optional `decoration`, `protected`, `allowsTools`, optional `orientation`, and renewable-state fields where applicable. New scene cells have `dug:true`, `collected:false`, `outcome:null`, `revealed:null`. They neither increment `region.dug` nor contribute to `region.total`.

Every scene rejects mining without consuming a pick. `allowsTools:true` permits legal torch/obsidian deployment and preserves the underlying scene. Buckets, traps and new Nether portal footprints cannot overwrite scenery. Lava generation/spread excludes scenes and exposed outcrops. Protected budding nodes reject every covering action, including torch, obsidian and bucket. Rendering a placed tool must retain the rails/supports beneath it.

`harvest{x,y}` requires a mature `budding_amethyst` node in the current unlocked region. It provides 1–3 `amethyst` and one `amethyst_cluster`, without pick wear, cash, mined count, pearl attempt or eye progress. The shared cooldown is `readyAt=now+90000`; public `ready` is calculated from server time. `harvests`, `lastHarvestedBy` and `lastHarvestedAt` describe history. Reads never harvest or restart growth. Contention and retries cannot duplicate one harvest.

## Exposed Nether ore and tool durability

A Nether tile can expose `outcrop:{kind,minTier}`. `kind` is `quartz`, `nether_gold` or `ancient_debris`. These are intentional visible mineral exceptions over a uniform base, not disclosure of arbitrary hidden outcomes. Quartz/gold require tier 0; debris requires tier 5. The server checks the equipped tool before spending durability or revealing the tile. Wrong tools cannot obtain special ore or reroll it. Nether gold finishes as `gold` ingots. Ordinary Nether rock requires iron or higher.

| Full unenchanted pick | Shallow | Middle | Deep/End | Ordinary Nether rock | Nether quartz/gold |
| --- | ---: | ---: | ---: | ---: | ---: |
| Wood | 2 | 1 | Unavailable | Unavailable | 1 |
| Stone | 4 | 1 | Unavailable | Unavailable | 1 |
| Copper | 2 | 1 | 1 | Unavailable | 1 |
| Iron | 2 | 2 | 2 | 1 | 1 |
| Gold | 2 | 2 | 2 | 2 | 2 |
| Diamond | 2 | 2 | 2 | 2 | 2 |
| Netherite | 4 | 4 | 4 | 4 | 4 |

These are remaining uses, not multi-cell attacks: one mining action opens one cell. Only diamond/netherite mine debris. Travel never refills durability. Public tool `durability` and `maxDurability` are current-region use counts; `rawDurability` keeps underlying units, and `usable` considers local terrain and exposed outcrops.

Netherite crafting consumes one actual live diamond pick plus one `netherite_ingot` per output. A worn pick is eligible; old enchantments do not transfer. One debris plus two coal makes one `netherite_scrap`; four scrap plus four gold make an ingot. Batch preflight prevents partial tool/material consumption.

Gold returns one stick when broken in overworld/Nether. Diamond returns two in overworld and one in Nether. **All ordinary End picks return no resources, including salvage enchantments.** Netherite returns one diamond plus two sticks in overworld or one in Nether/End; permitted salvage adds one stick. Last-pick/bankruptcy warnings and exhaustion settlement still apply; V2.7.1 keeps the player active if real materials, origin-specific recycling vouchers or affordable supplies can restore a pick; no free tool is injected.

## Layered rewards, maps and placement

Primary rewards use finished inventory items. Secret `secondaryTnt` can sit behind a covered ordinary reward. Mining awards that reward and functional bonuses before starting the TNT event. The revealed result keeps its original `kind`, adding `eventId`, `eventType:'tnt'` and `keepsReward:true`. The blast never replaces the earned item with a TNT-only result.

`revealed.collection` records claimed base material, primary reward, bonuses and pearl expansion metadata. `revealed.trapTriggered` preserves a spent trap receipt. Web expiry removes the effect, not its historical visual. These records cannot be claimed or triggered again.

New maps target only unmined ordinary cells in reachable, already generated special structures of the current dimension. Scene nodes, bedrock and disallowed lava coverage are excluded. No eligible target throws exactly `地图所指区域超过可探测区域` and preserves inventory. One target can be active per player. Coordinates/markers stay private. Only the map owner mining first generates a chest; a rival obtains the original outcome and invalidates the private chest. Chests never generate independently and contain only ordinary loot/cash, not functional bonuses.

`tile.deployment={kind,placedAt,ownerName,canRetrieve}` costs one matching item from `PLACEABLE_ITEMS` and preserves the lower receipt or allowed scene. Torches/portals also render above history. Existing perimeter obsidian contributes to a Nether portal's material cost; interior deployment is disallowed. A torch can visually cover deployed obsidian, but portal construction rejects torch-occupied cells and every scene cell.

The renderer progresses through ordinary cracks, ore reveal, fragments and true-color finished items on a recessed floor. Already-dug mining remains rejected. Bright webs/spent traps remain identifiable. The top deployment obscures a collected-item image while history remains available to the tooltip. Water/lava retain animated full-tile surfaces and legal bucket interactions; `self.bucketContent` selects empty/water/lava bucket graphics.

## Explosions, monsters and feedback

Events expose `{id,type,regionId,x,y,startedAt,explodeAt,status,resolvedAt,hp,maxHp,triggeredByName,targetsSelf,lossSelf}`. Types are `tnt`/`creeper`; states are `fusing`, `exploded`, `defused`. Private trigger balances, chosen percentages and target ID lists are not public. `region.explosions` contains local events; top-level `events` also retains the player's relevant liabilities after leaving.

All fuses last 1500 ms and resolve once. Direct/secondary TNT use the same accounting. Only the initiating miner is liable. TNT charges `max(trigger-time balance × 14–23%, layer minimum)` where shallow/middle/deep/Nether/End minimums are 600/750/900/1050/1200 hundredths. The original event region remains authoritative after travel; blast protection reduces the resulting charge by 30%, then remaining balance caps it. Creepers retain their percentage rule; protection/shield is read at resolution. Creepers are transient events after eligible ordinary payout, never hidden tile contents or sustained attackers. A weapon can kill a creeper before the exact deadline to cancel its blast and earn a first kill. TNT is not attackable.

Leaving, closing the page, exhausting tools or requesting settlement cannot cancel liabilities. `settlementPending` freezes actions/trading until fuses resolve; final cashout uses the resulting balance. Global expiry flushes pending blasts first. Browser animations cannot credit/debit money. White flashes, fragments, camera shake and sound follow returned state; reduced-motion preferences suppress unnecessary movement.

Routine advanced monsters spawn only for present level-unlocked miners and attack eligible veterans. Structure pools replace biome pools; geodes have no routine pool. For generation-six ancient cities, sculk noise accumulates for novices, but only a level-unlocked miner's qualifying excavation at noise 8 or above awakens the Warden. Awakening locks the whole region; killing it reopens mining. Existing awakened legacy Wardens/locks are preserved. An awake Warden remains a regional danger visible to everyone, not a corner-only creeper presentation.

`self.balanceEvents` is a bounded `{id,at,delta,cause}` sequence for wallet-adjacent feedback. Personal notices go below, public notices above, critical warnings centrally. Do not repeat monetary causes as redundant toast paragraphs. Notice IDs deduplicate polls. Mechanical explanations belong in the guide rather than long monster overlays.

## Exploration, twelve eyes and personal unlocks

For new V2.7.1 rounds, overworld depth 0 (layer 1) is shallow, depth 1–2 (layers 2–3) is middle, and depth >=3 (layer 4 onward) is deep. Middle geology favors stone. Existing historical rounds retain their original layer-generation contract and saved strata; they are not reclassified. Strata are not a three-level map limit. New structure hazard budgets exceed ordinary peers; shallow/middle structures remain below the next ordinary band, and monster-bearing structures exceed geode budgets. Structure reward bonuses stay out of player-facing multiplier labels.

V2.7.4 progression rounds use `refinedExpedition:true`. Existing progression rounds acquire this additive marker on their first active tick. Region outcomes and paid receipts remain saved. The first regional pearl is decided once at a hidden weighted random opening from 8 through 17. Its success rate starts at 100%. Ordinary regions have two decision slots, and structures have three. The second and third decisions occur near 45% and 72% of the region's mineable area, with initial rates of 80% and 40%. Each deeper layer multiplies subsequent rates by 0.2, with a 10% floor before dimension adjustments. First Nether entry subtracts ten percentage points from every rate, and first End entry subtracts another ten. Final rates are clamped at zero. A failed decision is spent. Expansions choose a free immediate horizontal neighbour with 70% probability or one layer down with 30%. Both occupied sides force the free cell below. If all three are occupied, expansion chooses a same-row boundary. A descended frontier with no horizontal neighbours must first expand sideways before it can descend again. End islands use these coordinates until dragon defeat. Explicit historical fixtures with `refinedExpedition:false` retain their previous progression contract.

Natural chests and active treasure-map cells are safe from concealed TNT, creepers and player traps. A chest records a private `self.chestReceipt` with awarded items and emeralds. The map keeps a public opened-chest visual. Torch colours count mutually exclusive TNT, creeper and player-trap cells in the local 3×3. Ordinary monster populations do not affect that colour.

Armor pieces have persistent IDs, one equipped piece per slot, and individual durability. Helmets reduce player-trap effects, chestplates reduce natural webs and explosions, leggings reduce ordinary monster attacks, and boots reduce lava and burn damage. Each successful armor reduction spends one durability. `armor_equip{armorId}` toggles the selected piece and `armor_repair{armorId}` spends one matching material to restore 40% of maximum durability, rounded up. Iron, gold and diamond provide 35%, 55% and 75% reduction over 8, 5 and 14 uses. Diamond chestplates and boots fully prevent their applicable effects. A web locks the active map, mining, combat and settlement. Crafting, trading, recycling and equipment management remain available.

The public market excludes the requesting player's listings and seller identities. Own escrow is projected separately through `ownListings`. Each listing keeps its own advertised price and creation time. The default order is unit price ascending, then creation time. A purchase atomically transfers its actual total to the seller and the escrow to the buyer. Fixed environmental powered rails are absent from the shop and player catalogue.

`world.endGate` exposes `{eyes,required,netherExcavations,contributors,opened,portalRegionId,builderName}`. Contributors are `{playerId,name,eyes}`. The randomized schedule is never public. `self.eyeContribution` is the personal counter. Successful shared Nether excavations automatically contribute eyes; they never become inventory items. New rounds schedule the first eye after 12–18 shared Nether openings, then one every 14–20 openings: 166–238 total. Three distinct Nether regions must each have at least one successful excavation. The public gate exposes `surveyedRegions` as a count and `requiredRegions:3`, never the secret schedule. Legacy rounds retain their original schedule. Harvests and failed/duplicate mines do not advance it.

The first eye ensures a connected stronghold with a prebuilt inactive End frame. `open_end{portalId}` requires that stronghold frame, global Nether visitation, twelve eyes and (in new rounds) three actually mined Nether regions. It creates/reuses the single End region and activates a permanent unlimited-use gate. It does not start the dragon clock. The first entrant must personally have visited Nether unless the gate is a preserved legacy gate; later players can enter the opened End without that first-entrant prerequisite. Eye contribution remains global and is not spent as inventory.

The builder achievement belongs to the largest contributor at the first opening. Ties resolve by earliest contribution time, then player ID. It is awarded once even if multiple requests open the gate concurrently. A contributor already settled still receives historical achievement attribution, but no change to their frozen raw settlement; that achievement's additional cash is zero.

Personal unlock order is **Nether → weapons, End → enchanting**. `self.weaponUnlocked` and `self.enchantUnlocked` expose entitlements. `self.canEnchant` also requires the current location to be End or an overworld stronghold; `self.enchantLocation` names the End altar or stronghold library. Unlocking somewhere does not permit enchanting everywhere. The library is the only overworld public enchanting area; the End supplies its own altar. First actual End entry starts dragon timing and unlocks enchanting, not weapons. Existing dragon stages, percentage penalties and fixed post-dragon rewards remain authoritative in `game/RULES.md`.

## Economy and settlement records

The economy module has two distinct operations. Neither changes hidden outcomes according to a player's wealth, and neither silently rewrites live balances to force a median.

**Fixed mining curves:** generation 8 uses fixed geological square-root coefficients. Base caps are 5/6/7/9/11 virtual emeralds, and structure, level and fortune share one aggregate +20% budget. Final caps are 6/7.2/8.4/10.8/13.2; public dragon penalties apply afterward. Older generation curves and finalized receipts remain intact.

**Final round target:** the requested design means are 50/80/120/160/200 per player per round, not a 20-opening gross benchmark. `scripts/balance-v271.mjs` reports real production-action routes with actual tools, recipes, recycling and damage, paired blind/screened strategies, separate training and validation seeds, failure/entry rates and the probability of reaching 200. A reported target is not proof of measured attainment. Historical calibration reports are explicitly separate.

**Fixed new-round settlement:** early settlement freezes raw `amount`/`balance` and waits for already triggered fuses. At round finalization, records with at least ten successful mines convert at 1:1 into diamond reward points. Other records receive zero reward points while retaining their raw record. Bankruptcy remains zero. Other players cannot change the conversion or make a solitary participant automatically receive 150.

`self.rewardPolicy` exposes the actual round's policy. New final records and `world.rewardSettlement` carry `payoutMode:"fixed_1_to_1"`; old cohort records carry `cohort_curve` and preserve the published 0.8-power/150-median rule. Finalization is idempotent and retains already finalized records unchanged. The 200 threshold and `fulfillment:"not_connected"` are explicit.

Material origins are counted by item and geological tier. Mining records actual origin, use/crafting consumes it, and unknown or traded quantities receive a conservative material fallback. Merely moving a stack never raises its tier. Cart round trips cannot grow a higher-tier origin balance. Recycling consumes real stack units and issues only the matching nontransferable supply vouchers. Vouchers never increase cash, earnings or diamond rewards and are cleared at settlement.

200.00 reward points establishes monthly-pass eligibility only. The site has no connected payment, issuance or subscription service and must not claim a pass was delivered. Each room settles independently. These virtual amounts are not actual currency.

Personal settlement clears carried possessions, tools, shields, burn/web effects, scans, map target, weapon, enchants, level and personal unlocks, including `weaponUnlocked`, `enchantUnlocked` and `eyeContribution`. Public frozen contribution history remains for builder attribution. Raw settlement history remains. At global end current balances reset to zero only after archiving; the reward conversion does not itself cause that gameplay reset.

## Routes, assets and release verification

`/` is the materials/source homepage. `/play` is the full-viewport game with no page scrollbar; inventory and modal contents can scroll internally. `/guide` contains isolated demonstrations sharing production renderers, including the shared structure layouts; demonstrations never fabricate activity in live rooms. `/rules` documents actual rules.

Original/derived resources, provenance and licenses are in `public/assets/minecraft`. The audio mixer reuses official samples with bounded voices and controlled pitch/volume/pan, requires a user gesture and respects the sound switch. Source art retains its original licensing; project code licensing does not relicense Mojang assets. Third-party UI research does not authorize transplanting unlicensed assets or source.

The source ZIP includes application code, rules, assets, audio, migrations, tests and run instructions. Acceptance JSON is generated from real test output. Regression coverage includes persistent scene mutation paths, map reachability/privacy, exact tool use/refunds, schema/escrow migration, personal unlock reset, and real HTTP/D1 contention for crystal harvesting, eye contribution and End construction. Browser QA and simulated clock coverage are distinguished from unperformed production soak/load testing.


## Configurable inventory and physical construction

Nine configurable slots store item/tool references only. Their layout is saved in miner state, with a browser copy keyed by room and player. Assignment, swapping and clearing never transfer or duplicate inventory. Explicit tool IDs remain distinct; missing or broken references cannot silently mine with a different equipped tool. Number keys select current positions, E toggles the nonblocking backpack, and F uses map/shield. The server validates all quantities, equip actions, placement and consumption.

`place` supports the configured building blocks and rails, plus torch/minecart compatibility. `retrieve` only returns a legal player's own placement, retains lower collection receipts, and gives no cash, mining count or tool wear. Protected scenery, water/lava, occupied rails and active portals reject placement/retrieval as appropriate. `canRetrieve` and cart `canManage` are false for settled/pending players.

Coordinate `ignite` searches only complete rectangles containing the clicked frame or inner cell, with dimensions 3–5 × 4–5, including corners. Each frame cell must already contain deployed obsidian; interiors must be clear. It registers and activates atomically, spending one flint only on success. Prebuilt portals remain supported. A bucket is not a gate prerequisite. Existing four-person/one-round-trip limits remain unchanged.

A bucket with no contents collects an exposed fluid, removing that cell's source. A filled bucket always attempts to pour. Invalid or same-fluid targets retain its contents; opposite fluid creates one obsidian according to the existing collection rule. Legacy `mode` cannot invert contents or duplicate a source.

## Rail transport

In newly generated progression mineshafts, `region.railNetwork` exposes the approaches, track pieces, route, next departure, shared detectors and the live cart's timestamped trajectory. `shape` uses `EW`, `NS`, `EN`, `NW`, `ES` or `SW`. A complete route between the two exterior approaches locks the track. Straight powered rails are always energized and blast-proof, with the speed profile calculated at departure. Each detector checks the first cart within two tiles in either axis, including diagonals, and publicly records the result. The first eligible player to click an in-bounds cart resolves its cargo. The server keeps the cargo outcome private until detection or claim. TNT destroys ordinary rails within one tile in either axis of the server-side blast coordinate and interrupts departures if the route breaks.

For saved cargo tracks, `game/transport.mjs` supplies rail adjacency, stable natural-cart migration, timed movement and load/unload operations. `tile.rail` exposes cardinal `connections`, `orientation`, `placed`, `canRetrieve`. `region.carts` and `tile.cart` expose `id,x,y,fromX,fromY,moving,direction,capacity,load,cargo,ownerName,canManage,lastMovedAt,status,stepMs`.

Carts move one connected cell every 600ms. They turn along actual rails, prioritize forward on junctions, accept explicit cardinal departure directions, stop at dead ends/other carts, and never pass non-rail or fluid/portal obstructions. Tick catch-up is bounded and repeat timestamps do not advance twice. Capacity is 64 total base materials from `CART_CARGO_ITEMS`; load/unload only while stopped, with preflight quantity, ownership and current-region checks. Empty carts can be recovered exactly once. Natural empty carts are claimed on first management. At player settlement, cargo is cleared and their carts stop and become public empty carts, without refunds or renewed access for the settled miner.

Presentation uses server-time interpolation, polls more frequently only during movement/fusing, and respects reduced motion. Environment audio stops when muted/hidden or a different practice soundscape takes over. The new isolated practice worlds call the same engine without contacting production rooms.

## Compatibility with the first 2.5 deployment

Schema 8 normalizes both schema-7 cart formats without re-rolling the world. Existing cargo, ownership, coordinates, original movement timing and movement survive; old static cart markers cannot duplicate migrated carts. Legacy cart action aliases and numeric travel direction are accepted. Existing v2.5 local hotbar string bindings migrate to reference slots, preserving their order and individual tool IDs. Master, ambient and effects preferences retain the dd-audio-volumes settings. The earlier /guide?lesson=cart URL opens the cargo lesson.

Schema 9 additionally preserves route/station carts with per-owner cargo ledgers from the other schema-8 representation. Public aggregate cargo and ownCargo remain separate. configure_inventory accepts validated reference slots and reference-key order; legacy item-type configure_hotbar and configure_inventory.items inputs remain supported.

## V2.7.5 practice integration

Every practice session uses an isolated in-memory production world. Teaching fixtures lend materials, tools and exploration history; every subsequent action, projection, cooldown, reward and settlement goes through `act`, `view` and `tick`. Lessons never write to a room or persist borrowed assets. A lesson only completes on recorded production effects. Structure URLs preserve their requested type.
