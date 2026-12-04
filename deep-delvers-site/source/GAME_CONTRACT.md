# Game integration contract v2.5.1

Application/API version: **2.5.1**. Persisted world schema: **8**. This describes the production protocol; detailed player rules are in `game/RULES.md`.

## Authority and storage

The authoritative engine is `game/engine.mjs`, with definitions in `game/config.mjs`, deterministic architectural layouts in `game/structures.mjs`, and the disclosed reward policy in `game/economy.mjs`. Money and reward points use integer hundredths, displayed with two decimal places. Epoch milliseconds are supplied to the engine for deterministic checks. The browser cannot set balance, inventory, outcomes, random state or identity.

Exports are `migrateWorld`, `createWorld`, `join`, `tick`, `act`, `view`, and the source-level domain factory `generateRegion`. The factory's `forceStratum` and `forceStructure:false` options support controlled testing and calibration; they are not HTTP actions or client map controls. Mutations are synchronous and invalid actions throw user-readable errors. The HTTP/storage layer combines revision compare-and-swap, atomic D1 transactions and request IDs. Successful effects and their receipt commit together; a retry cannot pay twice, harvest twice, contribute an eye twice or create a second region.

### Schema-seven migration (including earlier schema-six repairs)

Existing rounds upgrade in place. New layouts and exposed ore apply to new regions; existing decided tiles, actual excavations, portals, Warden locks, torch snapshots, balances and frozen post-dragon targets are preserved. Regions retain their generation marker; all future cash awards follow the new public mining curve without rewriting previously collected rewards. Active players retain already obtained weapon/enchant entitlements. An existing legacy End stays accessible without demanding twelve new eyes. Creating a missing eye schedule uses an independent deterministic migration RNG rather than advancing the existing world RNG.

Old wood, stone and copper pick raw durability and maximum durability are doubled once, including picks in market escrow; converted tools carry `durabilityVersion:6`. Other existing picks are not rewritten. The migration never injects secondary TNT into already decided old tiles.

Earlier repairs remain idempotent: unused artificial arrival holes can be filled, obsolete natural chests/creepers repaired, and legacy inventory/escrow pearls automatically retired or expanded once. Legacy functional drops retain their original item as a bonus without extra cash or duplicate base material. Old unarmed shields move into the active count once; deliberately stowed shields remain stowed. Valid existing private map targets are preserved during migration. The old round is not restarted to demonstrate new structures.

## HTTP and actions

`GET /api/game?room=world` returns `{ok:true,state,serverNow,version,session}`. `POST /api/game` accepts `{room,action,requestId}` and resolves identity from an HttpOnly cookie. Room codes are 3–24 letters, digits or hyphens. Joining requires a 2–16 character name and resumes the same identity rather than refilling resources. Failure is `{ok:false,error,state?}`; success includes authoritative state.

The shorthand below omits each action's required `type` property:

- Mining/tools: `mine{x,y,confirm?}`, `harvest{x,y}`, `torch{x,y}`, `trap{x,y,tier}`, `scope{x,y}`, `map{}`, `bucket{x,y}`, `obsidian{x,y}`, `use_item{item,x,y,confirm?}`, `place{item,x,y}`, `recover{x,y}`.
- Equipment/crafting: `craft{item,quantity?}`, `equip{toolId}`, `shield{mode:'stow'|'equip',quantity?}`, `enchant{key,toolId?}`, `weapon{key}`.
- Travel/construction: `travel{regionId}`, `portal{x,y,width,height}`, `ignite{portalId}` or `ignite{x,y}`, `open_end{portalId}`, `enter{portalId}` or `enter{x,y}`, `return{}`.
- Inventory: `configure_hotbar{slots}` (exactly nine known item IDs or null); `configure_inventory{items}` (unique known item IDs).
- Transport: `load_cart{cartId,item,quantity}`, `unload_cart{cartId,item,quantity}`, `move_cart{cartId,mode:'start'|'stop'}`.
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

A new round starts with one full 10×10 shallow stone region: 100 unopened ordinary cells, no artificial central hole. Each region uses one ordinary wall material. New structure scenery is an explicit architectural exception, not a free mined reward. Bedrock appears only in ordinary deep overworld regions, never shallow/middle geology or new special structures.

| Structure ID | Band | Ordinary wall and rich contents | Architecture/function |
| --- | --- | --- | --- |
| `trail_ruins` | Shallow | Terracotta; more functional bonuses | Ruin paths and decorated pots |
| `mineshaft` | Middle | Stone; coal-rich rewards | Connected wooden walkways, rails, supports, one-cell minecart |
| `trial_chamber` | Middle/deep | Tuff; copper ingots/blocks and tuff | Trial corridors and copper columns; Breeze/Bogged pool |
| `stronghold` | Deep | Stone bricks; lapis and stone-brick rewards | Library, public enchanting table, prebuilt End room |
| `amethyst_geode` | Middle/deep | Calcite; basalt/calcite/amethyst | Basalt shell, protected renewable budding nodes; no routine monster pool |
| `dungeon` | Middle | Mossy cobblestone; cobblestone/mossy rewards | Dungeon walls/core; zombie/skeleton/spider pool |
| `ancient_city` | Deep | Sculk | Ancient paths and whole-region Warden lock |

Discovery prioritizes eligible unseen structure types before randomized repeats, without generating an initial network. Eye progression ensures a connected stronghold exists. A random deep-dark biome cannot override a non-ancient structure's required wall material.

`createStructureScene(structureId,size=10,now=0,seed=0)` in `game/structures.mjs` returns `[{x,y,scene}]`; production generation and the structure tour share it. Production passes `${world.id}:${region.id}` for stable per-region rotations, reflections and layout choices. The rail path has cardinal neighbors and `railIndex`, `connections`, `station` and directional `orientation` metadata. Public `tile.scene` contains `kind`, `floor`, optional `decoration`, `protected`, `allowsTools`, optional `orientation`, and renewable-state fields where applicable. New scene cells have `dug:true`, `collected:false`, `outcome:null`, `revealed:null`. They neither increment `region.dug` nor contribute to `region.total`.

Every scene rejects mining without consuming a pick. `allowsTools:true` permits legal torch/obsidian deployment and preserves the underlying scene. Buckets, traps and new Nether portal footprints cannot overwrite scenery. Lava generation/spread excludes scenes and exposed outcrops. Protected budding nodes reject every covering action, including torch, obsidian and bucket. Rendering a placed tool must retain the rails/supports beneath it.

`harvest{x,y}` requires a mature `budding_amethyst` node in the current unlocked region. It provides 1–3 `amethyst` and one `amethyst_cluster`, without pick wear, cash, mined count, pearl attempt or eye progress. The shared cooldown is `readyAt=now+180000`; public `ready` is calculated from server time. `harvests`, `lastHarvestedBy` and `lastHarvestedAt` describe history. Reads never harvest or restart growth. Contention and retries cannot duplicate one harvest.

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

Gold returns one stick when broken in overworld/Nether. Diamond returns two in overworld and one in Nether. **All ordinary End picks return no resources, including salvage enchantments.** Netherite returns one diamond plus two sticks in overworld or one in Nether/End; permitted salvage adds one stick. Last-pick/bankruptcy warnings and exhaustion settlement still apply; materials found on the last use cannot retroactively create a replacement pick.

## Layered rewards, maps and placement

Primary rewards use finished inventory items. Secret `secondaryTnt` can sit behind a covered ordinary reward. Mining awards that reward and functional bonuses before starting the TNT event. The revealed result keeps its original `kind`, adding `eventId`, `eventType:'tnt'` and `keepsReward:true`. The blast never replaces the earned item with a TNT-only result.

`revealed.collection` records claimed base material, primary reward, bonuses and pearl expansion metadata. `revealed.trapTriggered` preserves a spent trap receipt. Web expiry removes the effect, not its historical visual. These records cannot be claimed or triggered again.

New maps target only unmined ordinary cells in reachable, already generated special structures of the current dimension. Scene nodes, bedrock and disallowed lava coverage are excluded. No eligible target throws exactly `地图所指区域超过可探测区域` and preserves inventory. One target can be active per player. Coordinates/markers stay private. Only the map owner mining first generates a chest; a rival obtains the original outcome and invalidates the private chest. Chests never generate independently and contain only ordinary loot/cash, not functional bonuses.

`tile.deployment={kind,placedAt,ownerName}` costs one matching placeable block and preserves the lower receipt or allowed scene. Torches/portals also render above history. Existing perimeter obsidian contributes to a Nether portal's material cost; interior deployment is disallowed. A torch can visually cover deployed obsidian, but portal construction rejects torch-occupied cells and every scene cell.

The renderer progresses through ordinary cracks, ore reveal, fragments and true-color finished items on a recessed floor. Already-dug mining remains rejected. Bright webs/spent traps remain identifiable. The top deployment obscures a collected-item image while history remains available to the tooltip. Water/lava retain animated full-tile surfaces and legal bucket interactions; `self.bucketContent` selects empty/water/lava bucket graphics.

## Explosions, monsters and feedback

Events expose `{id,type,regionId,x,y,startedAt,explodeAt,status,resolvedAt,hp,maxHp,triggeredByName,targetsSelf,lossSelf}`. Types are `tnt`/`creeper`; states are `fusing`, `exploded`, `defused`. Private trigger balances, chosen percentages and target ID lists are not public. `region.explosions` contains local events; top-level `events` also retains the player's relevant liabilities after leaving.

All fuses last 3000 ms and resolve once. Direct/secondary TNT use the same accounting. Only the initiating miner loses the charge computed from the trigger-time balance and the applicable minimum; protection/shield is read at resolution. Creepers are transient events after eligible ordinary payout, never hidden tile contents or sustained attackers. A weapon can kill a creeper before the exact deadline to cancel its blast and earn a first kill. TNT is not attackable.

Leaving, closing the page, exhausting tools or requesting settlement cannot cancel liabilities. `settlementPending` freezes actions/trading until fuses resolve; final cashout uses the resulting balance. Global expiry flushes pending blasts first. Browser animations cannot credit/debit money. White flashes, fragments, camera shake and sound follow returned state; reduced-motion preferences suppress unnecessary movement.

Routine advanced monsters spawn only for present level-unlocked miners and attack eligible veterans. Structure pools replace biome pools; geodes have no routine pool. For generation-six ancient cities, sculk noise accumulates for novices, but only a level-unlocked miner's qualifying excavation at noise 8 or above awakens the Warden. Awakening locks the whole region; killing it reopens mining. Existing awakened legacy Wardens/locks are preserved. An awake Warden remains a regional danger visible to everyone, not a corner-only creeper presentation.

`self.balanceEvents` is a bounded `{id,at,delta,cause}` sequence for wallet-adjacent feedback. Personal notices go below, public notices above, critical warnings centrally. Do not repeat monetary causes as redundant toast paragraphs. Notice IDs deduplicate polls. Mechanical explanations belong in the guide rather than long monster overlays.

## Exploration, twelve eyes and personal unlocks

Overworld gy0 is shallow and gy1 middle. At gy2 middle/deep is 78%/22%; gy3 is 46%/54%; gy4 onward is deep. Middle geology favors stone. Strata are not a three-level map limit. New structure hazard budgets exceed ordinary peers; shallow/middle structures remain below the next ordinary band, and monster-bearing structures exceed geode budgets. Structure reward bonuses stay out of player-facing multiplier labels.

The first-pearl schedule remains defined over effective attempts. Eligibility falls with area count/distance; later pearls have 2.4% base chance. First End entry halves eligibility again. Expansion favors gy≤5 and |gx|≤10 but allows positive probability beyond them. Every-third downward priority applies inside the soft depth band. Pearls now only reveal geography; deep pearl counters cannot bypass the End gate.

`world.endGate` exposes `{eyes,required,netherExcavations,contributors,opened,portalRegionId,builderName}`. Contributors are `{playerId,name,eyes}`. The randomized schedule is never public. `self.eyeContribution` is the personal counter. Successful shared Nether excavations automatically contribute eyes; they never become inventory items. The first five give at least one eye, and all twelve arrive by sixty, with one scheduled discovery in each five-excavation window. This is the implemented interpretation of the conflicting first-five/all-twelve and sixty-excavation request. Harvests and failed/duplicate mines do not advance it.

The first eye ensures a connected stronghold with a prebuilt inactive End frame. `open_end{portalId}` requires that stronghold frame, global Nether visitation and twelve eyes. It creates/reuses the single End region and activates a permanent unlimited-use gate. It does not start the dragon clock. The first entrant must personally have visited Nether unless the gate is a preserved legacy gate; later players can enter the opened End without that first-entrant prerequisite. Eye contribution remains global and is not spent as inventory.

The builder achievement belongs to the largest contributor at the first opening. Ties resolve by earliest contribution time, then player ID. It is awarded once even if multiple requests open the gate concurrently. A contributor already settled still receives historical achievement attribution, but no change to their frozen raw settlement; that achievement's additional cash is zero.

Personal unlock order is **Nether → weapons, End → enchanting**. `self.weaponUnlocked` and `self.enchantUnlocked` expose entitlements. `self.canEnchant` also requires the current location to be End or an overworld stronghold; `self.enchantLocation` names the End altar or stronghold library. Unlocking somewhere does not permit enchanting everywhere. The library is the only overworld public enchanting area; the End supplies its own altar. First actual End entry starts dragon timing and unlocks enchanting, not weapons. Existing dragon stages, percentage penalties and fixed post-dragon rewards remain authoritative in `game/RULES.md`.

## Economy and settlement records

The economy module has two distinct operations. Neither changes hidden outcomes according to a player's wealth, and neither silently rewrites live balances to force a median.

**Fixed mining calibration (v2.5):** all future non-fixed cash credits, including legacy-region excavations, use `miningRewardAmount`. Positive ordinary raw cash x in emeralds maps to `1 + 9*x/(x+6)`; zero-yield hazards stay zero. Treasure maps use `12 + 8*x/(x+50)`. Fixed per-layer coefficients (approximately 1.05/1.30/1.53/1.60/1.64), structure, level and fortune then apply. Ordinary caps are 12/14/16/18/20 emeralds by shallow/middle/deep/Nether/End; treasure caps at 28. Caps precede dragon penalties so capped rewards still suffer the full disclosed penalty. Fixed post-dragon income and fixed achievements bypass this curve. Awarded receipts and archived settlements never change. Achievement amounts are separately reduced to a maximum of 48.37 emeralds.

The reproducible benchmark runs twenty actual ordinary-region excavations per sample, with 2,048 disjoint validation seeds per band. Gross median targets are 45/50/55/60/65; the measured medians are 45.20/49.405/54.04/61.40/65.45. Single-opportunity medians (including hazard zeroes) are 1.71/1.99/2.25/2.18/2.58. Positive outcomes below 0.50 have zero share in this benchmark. These are gross-cash statistics, not wallet guarantees, net profit or complete-round payouts. The report includes single p90/p95/max, positive medians and zero-yield shares; this avoids masking a long low-payout tail behind an occasional jackpot.

`scripts/calibrate-economy.mjs` also reports 1,024 realistic opening samples using the actual 36.73 wallet and twelve finite wooden picks. Unassisted twenty-opportunity play survives with a positive wallet in 93.46% of samples; bankruptcy before ten openings is 0.49%. A forty-opportunity strategy using real crafting ingredients, starting torches and visible information survives in 99.61%, with median wallet 88.825 and median consumed-material reference value 35.37. These are simulated policies, not measured human cohorts. No test supplies are injected into these opening cohorts. Fit and validation seeds stay disjoint; the economy never adapts to an individual's wallet.

**Explosion minimums:** new fuses carry `damagePolicyVersion:7`. TNT charges `max(6.00,triggerBalance*percent)`; creepers `max(4.00,triggerBalance*percent)`. The Nether creature modifier and blast protection apply afterward; shields still block a complete event. Loss is capped at available balance and settles once. Old fuses lacking the version preserve their committed legacy percentage. The public worst-case warning includes minimums and already committed liabilities. Minimums are not additional fees.

**Separate end-round reward points:** early settlement freezes raw `amount`/`balance` immediately and records `rewardPoints:null,payoutStatus:'pending_round'`. After all round liabilities and active players settle, `finalizeRewardPoints` computes independent reward points without altering archived raw emeralds or mining probabilities. Players with `mined>=10` qualify; others retain raw settlements but receive zero reward points. Qualifying nonnegative raw amounts are raised to power 0.8 and uniformly scaled so their standard median reaches 150.00 points, subject to hundredth rounding. Ranking is preserved and bankruptcy remains zero.

If the qualifying transformed median is zero, the policy uses its published fixed reference and reports `zero_median` with the actual result rather than claiming 150. With no qualifying records it reports `no_qualifying_mines`. Finalization is idempotent and updates both archived and player-linked settlement copies after database reload.

`self.rewardPolicy` exposes the policy, including `targetMedian:15000`, `monthlyPassThreshold:20000`, `minMined:10`, `curvePower:0.8`, `benchmarkOpportunities:20`, and `fulfillment:'not_connected'`. `world.rewardSettlement` exposes policy version, finalization time, status, participant counts, raw/actual/target medians, total reward points, eligibility count and fulfillment status. Final records add `rewardPoints`, `payoutStatus`, `rewardFinalizedAt`, `monthlyPassEligible` and `monthlyPassStatus`.

200.00 reward points establishes monthly-pass eligibility only. The site has no connected payment, issuance or subscription service and must not claim a pass was delivered. Each room settles independently. These virtual amounts are not actual currency.

Personal settlement clears carried possessions, tools, shields, burn/web effects, scans, map target, weapon, enchants, level and personal unlocks, including `weaponUnlocked`, `enchantUnlocked` and `eyeContribution`. Public frozen contribution history remains for builder attribution. Raw settlement history remains. At global end current balances reset to zero only after archiving; the separate reward normalization does not cause that gameplay reset.

## Routes, assets and release verification

`/` is the materials/source homepage. `/play` is the full-viewport game with no page scrollbar; inventory and modal contents can scroll internally. `/guide` contains isolated demonstrations sharing production renderers, including the shared structure layouts; demonstrations never fabricate activity in live rooms. `/rules` documents actual rules.

Original/derived resources, provenance and licenses are in `public/assets/minecraft`. The audio mixer reuses official samples with bounded voices and controlled pitch/volume/pan, requires a user gesture and respects the sound switch. Source art retains its original licensing; project code licensing does not relicense Mojang assets. Third-party UI research does not authorize transplanting unlicensed assets or source.

The source ZIP includes application code, rules, assets, audio, migrations, tests and run instructions. Acceptance JSON is generated from real test output. Regression coverage includes persistent scene mutation paths, map reachability/privacy, exact tool use/refunds, schema/escrow migration, personal unlock reset, and real HTTP/D1 contention for crystal harvesting, eye contribution and End construction. Browser QA and simulated clock coverage are distinguished from unperformed production soak/load testing.

## Contextual inventory, construction and cargo (v2.5)

`game/items.mjs` is the shared inventory affordance source: `DEFAULT_HOTBAR`, `PLACEABLE_ITEMS`, `CARGO_ITEMS`, `CART_CAPACITY=64`, `CART_STEP_MS=650`. `self.hotbar` and `self.inventoryOrder` persist independently from authoritative stack quantities. Reordering neither transfers nor duplicates materials. Pick IDs remain real instances; choosing a pick type for `use_item` selects the equipped matching instance, or another usable match. Failed operations consume no item; mining still passes all confirmations and tool-tier checks.

`use_item` dispatches by actual held item. Empty bucket collects visible water/lava and empties that source; filled bucket pours only, ignoring stale legacy UI `mode` values. Failure preserves contents. Trading may not remove the last bucket that contains fluid. Placeable building blocks cost one item, preserve lower collection history, and may be recovered by their owner with a pick without another mining reward or durability cost. `tile.recoverable` exposes ownership permission without exposing other private data. Active portal frames and protected scene nodes cannot be recovered.

Nether construction no longer has a bucket-unlock prerequisite. Click ignition accepts any frame or interior coordinate. It recognizes fully placed obsidian perimeter rectangles from 3×4 to 5×5 with cleared interiors, validates the complete footprint and flint before consuming anything, and activates the gate. Pre-existing inactive portals also accept coordinate ignition. An active portal tile is an interactive entry target even though its floor is already dug. Compatibility `portal` batch construction remains accepted, but the primary UI is direct block placement.

`region.carts` and `tile.cart` project `{id,x,y,routeIndex,direction,moving,cargo,ownCargo,capacity,load,atStation,station,route,stepMs,updatedAt,nextX,nextY,stepStartedAt,stepDurationMs}`. Shared cargo totals are public; `ownCargo` is the viewer's withdrawable portion. Loading/unloading requires a stopped endpoint station and safe positive integer amounts, with inventory/capacity/ownership checks before mutation. Start advances along the validated cardinal route; a server tick moves the cart every 650 ms and stops at the opposite endpoint. Pausing retains its current step. New loops follow their ordered connected route and stop at the next marked station; legacy continuous carts keep running until stopped manually. `loop`, `continuous`, `legacyAnywhere`, `canManage` and `canTransfer` expose the applicable controls. Loaded carts may only be moved by a cargo owner; each owner can withdraw only their own stacks. `direction:-1` starts in reverse. Clients interpolate only presentation. Personal settlement discards only that player's remaining cargo and does not transfer ownership.

Schema-eight initialization preserves both released schema-seven cart formats. Legacy `minecarts` keep their IDs, route, direction, timing, flat cargo and owner; cargo is converted into the owner-indexed representation before initialization. Existing looping/continuous carts retain those behaviors and their stopped-position loading permission. Old maps, placed objects, received rewards, balances, RNG state and settlement records are not regenerated. Clients import valid legacy local hotbar settings once, while preserving already-configured server slots. Old armed explosions retain their original policy: unmarked TNT from the prior schema-seven release receives its already-promised six-emerald minimum; unmarked creepers and older percent-only events keep that percentage policy. New events use `EXPLOSION_POLICY.version=7`. Migration is idempotent.

The guide's `AdventurePractice` runs the same production `act`/`view` functions in an isolated, in-memory world. It demonstrates configuring the hotbar and manually placing/igniting/entering/returning through a portal without any request to production game endpoints. The structure tour offers seeded layout changes and a local cargo animation. Biome ambience requires a gesture, stops with mute, pauses for hidden documents, and visual motion respects reduced-motion preferences.

Legacy clients remain compatible through `retrieve` and `cart` actions and `region.minecarts` / `tile.minecart` projections. Ambient sound has independently adjustable master, ambient and effects buses, and incorporates visible fluid, moving carts and locked-region cues without revealing hidden contents. The `/guide?lesson=cart` exercise runs real production cargo actions and ticks in an isolated world.
