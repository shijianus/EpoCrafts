# V2.7.1 balance validation protocol

The five design targets are **one participant’s final settlement in one round**:
50 / 80 / 120 / 160 / 200 diamond reward points for shallow, middle, deep, Nether
and End participation. They are not per-region prize pools or guaranteed
individual payouts. Monetary values in source and JSON records use integer
hundredths; the human-readable report rows use whole point units.

## Fixed production rules

| Stage | Base per-cell maximum | Maximum after all bonuses | Planned stage openings |
| --- | ---: | ---: | ---: |
| Shallow | 5 | 6 | 40 |
| Middle | 6 | 7.2 | 40 |
| Deep | 7 | 8.4 | 80 |
| Nether | 9 | 10.8 | 100 |
| End | 11 | 13.2 | 100 |

Structure, level and fortune share one combined **+20%** mining allowance. A
base award is capped before that allowance, and the delayed-dragon reduction
applies after the final cap. Rewards use fixed geological coefficients, never a
player’s balance, identity or other players’ settlement results.

For new V2.7.1 rounds, a qualifying player’s actual final virtual-emerald balance
converts **1:1** to diamond reward points. At least 10 blocks must be opened.
The 200-point threshold is fixed; another player cannot increase or reduce it.
External fulfillment remains unconnected. Previously finalized receipts and
unmarked historical worlds retain their original settlement contract. Regions
generated before version 8 retain their published mining coefficients and caps.

## Reproducible validation

Run `node scripts/balance-v271.mjs --samples=64 --solo-samples=2` for independent
seeds. Training uses a distinct seed base with `--training`; validation begins at
`11271000 + sample * 7919 + layerIndex * 3571`. The two strategies receive paired
seeds and equal assigned sample counts. Strategy, coefficients, stage budgets and
stopping rules are fixed before the independent sample is run.

The simulation calls the production `createWorld`, `join`, `act`, `tick` and
`view` functions. Decisions see only the public `view` payload. They never read
unopened tile contents. There are no infinite tools, extra shields, added cash or
free inventory. Equipment, resource recycling, torch recovery, bucket use and
fuse damage use the same production actions as the website.

The blind strategy replenishes equipment and may react to an already visible
fuse. In the established-frontier scenario it randomly mines the current region
and stops when that region has no usable mining choice or tool. The screened
strategy also proactively moves to connected viable regions. Its comparison
therefore measures the two disclosed complete behavior policies, not the isolated
causal effect of placing a torch at identical coordinates or a guarantee that
both strategies open the entire upper budget. The screened strategy additionally uses real torch colour intervals,
public lava warnings, individually obtained or crafted scopes, shields, buckets
and affordable End enchantments. Material consumption and cash purchases remain
real costs. A green torch does not guarantee immunity from every danger. The screened agent
never forces a cell whose public torch constraints imply a remaining hazard
fraction of at least one half, unless another public observation proves that
specific cell safe. It travels to a connected viable region when available and
settles when no viable choice remains; the opening budget is an upper bound.

Two scenarios are reported separately:

- **Established frontier:** the recruit joins an already explored public route
  and portal. That recruit must first gather their own usable tools and pay all
  subsequent costs. Earlier builders’ costs are not falsely attributed to them.
- **Full solo route:** the recruit starts in the natural opening region and must
  discover routes, obtain all portal materials, build and light the portal,
  contribute actual Nether excavations and enter the End through the real gate.

Deeper stages deliberately have longer activity windows, as shown in the table.
The results are therefore **not equal-time comparisons**. Every attempt ends at
the assigned stage-opening budget or earlier at bankruptcy, inability to obtain
a usable tool, no reachable viable excavation, or the disclosed 900-mine /
12000-action guard. All failed entries and unfinished attempts remain in the
report. Both all-assigned and actually-entered-stage statistics are shown so
survivor-only averages cannot hide failures.

`node scripts/shared-expedition-v271.mjs --samples=2 --recruits=4` separately
replays recruits in the same real world. Their discoveries, portals and End eyes
persist; their wallets and inventory do not transfer after settlement. Every
builder’s real expenses and every bankruptcy are included in the combined
accounting. These are sequential recruits, not a claim of a concurrent load test.
The seed base `12271000` is separate from training and stage validation.

## Reading the report

Use the observed mean, median, P10/P90, bankruptcy rate and fraction at or above
200 alongside the completion and stage-entry rates. A target in configuration
does not establish that the observed mean meets it. The report retains target
deviations rather than changing a player’s rewards to force a desired result.
Later public-test behavior may differ from these disclosed agents and budgets.

The older `calibrate-economy.mjs` and `risk-balance.mjs` scripts now explicitly
validate the historical V2.5 contract. Their shielded 20-opportunity gross-income
experiment is **not evidence for the current final-settlement targets**. Their
output paths are separate from current-policy reports.

## Correction of the initial verification agent

The first independent baseline (seed base `7271000`) sorted risk but incorrectly
continued into known red/black frontiers to exhaust its activity quota, and it
kept frontier recruits in one region even after a connected new region appeared.
That is not a faithful model of risk screening. Its complete raw results are
preserved as `balance-v271-baseline.json`, with the exact original agent source
in `tests/fixtures/v271-risk-ordering-baseline.source.txt`; no failed records were
discarded. The corrected `public-risk-avoidance-v2` policy uses the upper-budget
and travel behavior described above, keeps the blind policy unchanged, and is
validated on fresh seed bases `8271000` and `10271000`. Production reward curves
and hard caps were not changed in response to those baseline results.

## Final production calibration

New generation-8 regions use fixed aggregate encounter bands of 0.32 / 0.43 /
0.42 / 0.36 / 0.50 for shallow / middle / deep / Nether / End. Generation-7 and
earlier regions retain their historical bands unchanged. Nether's lower source
band accounts for lava covering up to four adjacent cells and 1.5× creature/lava
damage; a source probability is not the same as the fraction of safe cells. The
Nether also has its own minimum losses, mining-tier requirements and tool-use
costs (an iron pick consumes two durability there). Comparing only the numerical
band would therefore misstate the relative danger or the cost of a successful
excavation across dimensions. The
new bands never read a player wallet or identity. Mining caps, combined +20%
bonus, 1:1 settlement, progression gates and eye requirements remain unchanged.

The V2 avoidance-agent run was stopped after a tool-selection defect caused
repeated region travel: a wooden pick was counted as useful when its only
remaining outcrops were already publicly hazardous. Its completed raw rows and
exact source are retained in `balance-v271-v2-incomplete.ndjson` and
`tests/fixtures/v271-risk-avoidance-v2-incomplete.source.txt`; it is explicitly
not represented as a completed validation. The V3 agent considers only publicly
viable mining cells when replenishing a tool and checks both End-gate conditions
before returning. Those are verification-agent corrections, not added game
inventory. The final independent seed bases are 11271000 and 12271000.

The report clearly distinguishes **standardizedStageMean**, which gives equal
weight to each strategy's mean among actual stage entrants, from **mean**, which
weights actual stage entrants by their observed counts. The all-assigned means
and all failed entries remain in the strategy rows. The ±20% calibration band
uses the standardized value; it is not asserted to be a real-player population
average. All finished per-seed cases are also journalled as NDJSON during a run.

The seven training candidates and all 416 training cases are preserved in
`tests/risk-calibration-v271.json` and the exact, self-contained snapshots in
`tests/fixtures/v271-risk-training-source.tar.gz`. The public calibration summary
is `/downloads/risk-calibration-v271.json`. Extract the source archive into an
empty directory and execute a case's recorded command to reproduce that training
candidate. These training samples selected the fixed rules; only the separate
final validation reports supply the published independent measurements.
