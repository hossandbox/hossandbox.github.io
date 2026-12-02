# Clock 14 Plain Rules expansion fix handoff

## Copy changes

### 1. On-duty time

The sentence was added to the first `how` paragraph. It contains none of the 11 protected keywords.

**Before**

> Time at a plant, terminal, or other facility waiting for dispatch counts unless the carrier relieves you. So do inspections, fueling, servicing or repairing the truck, getting help for a breakdown, loading or unloading, watching the truck or load as part of the job, and handling shipment paperwork.

**After**

> Time at a plant, terminal, or other facility waiting for dispatch counts unless the carrier relieves you. So do inspections, fueling, servicing or repairing the truck, getting help for a breakdown, loading or unloading, watching the truck or load as part of the job, and handling shipment paperwork. Time in or on the truck counts as on-duty time too, unless you’re resting in or on it while it’s parked, resting in the sleeper berth, or riding up to 3 hours in the passenger seat of a moving property-carrying vehicle immediately before or after at least 7 consecutive hours in the berth.

### 2. Short-haul sleeper-berth restriction

**Before**

> This option can’t be combined with the other short-haul option, a sleeper split, or the 16-hour big day.

**After**

> This option can’t be combined with the other short-haul option, the sleeper-berth rules, or the 16-hour big day.

### 3. Sleeper-berth requirements

**Before**

> Those rules cover the berth’s size, access, ventilation, sleeping equipment, and restraint.

**After**

> Those rules include the berth’s size, access, ventilation, sleeping equipment, and restraint.

### 4. Agricultural Watch out

**Before**

> For a longer haul, switch to the regular hours and logging rules when you leave the exempt area. Measure from the source or qualifying delivery point, not from your terminal.

**After**

> Measure from the source, the supply distribution point, or the livestock’s final destination, not from your terminal.

### 5. ELD malfunction Watch out

Chose to delete “and transfer when able.” The existing screen-or-printout instruction already tells the driver what to show.

**Before**

> If the ELD still records correctly and can show the log, keep using it. If a transfer fails at an inspection, show the screen or printout and transfer when able. Report a transfer malfunction and follow the carrier’s and provider’s instructions for diagnostic alerts.

**After**

> If the ELD still records correctly and can show the log, keep using it. If a transfer fails at an inspection, show the screen or printout. Report a transfer malfunction and follow the carrier’s and provider’s instructions for diagnostic alerts.

### 6. ELD malfunction after the repair period

Applied the day-nine sentence immediately after the paper-log sentence in the second `how` paragraph.

**Before**

> Use paper only until it’s fixed or the repair period runs out.

**After**

> Use paper only until it’s fixed or the repair period runs out. After that, the truck needs a working ELD unless FMCSA grants more time.

## Verification

The browser build passed. The four requested suites ran in the foreground from `web`, in the order shown.

| Run | Result | Counts |
| --- | --- | --- |
| `TZ=UTC npm run smoke` | Pass, exit 0 | Contrast 132/132 across three themes, both OCR bundle passes, 96 source checks including 10 Plain Rules checks, and 367/367 DOM pins including startup 6/6 and price 19/19. Typecheck and nightlight passed. |
| `TZ=America/Chicago npm run smoke` | Pass, exit 0 | Contrast 132/132 across three themes, both OCR bundle passes, 96 source checks including 10 Plain Rules checks, and 367/367 DOM pins including startup 6/6 and price 19/19. Typecheck and nightlight passed. |
| `TZ=America/Chicago HOS_BROWSER=/usr/bin/chromium HOS_PLAYWRIGHT=~/.hermes/hermes-agent npm run layout` | Pass on first run, exit 0 | 466/466 pins, including 28/28 Plain Rules pins. The Timeline geometry pins passed. |
| Standalone price bundle and run | Pass, exit 0 | 19/19 pins. |

## Engine aggregate SHA-256

`0949296e6d02b6ce368e33e02e194426ef2b10c58fc4afc7c191f0fc6797208d`

Computed from `web` using `computeEngineAggregateSha256` from `web/test/dom/startup.mjs`. It matches the original build. No files under `engine/` were edited.

## Files changed

- `~/hos-build/work-plainrules2/web/src/plain-rules.ts` contains the six copy edits. It is the only workspace file with a content change.
- `~/hos-build/HANDOFF-PLAINRULES2-FIX.md` is this handoff.

The original generated directories were restored after verification. No test files or pins were edited. Nothing was pushed or deployed.

## Correction round

The restored `agricultural.watch` line in `web/src/plain-rules.ts` was the only workspace change in this round.

**Before**

> Measure from the source, the supply distribution point, or the livestock’s final destination, not from your terminal.

**After**

> For a longer haul, switch to the regular hours and logging rules when you leave the exempt area. Measure from the source, the supply distribution point, or the livestock's final destination, not from your terminal.

| Foreground suite | Result |
| --- | --- |
| `TZ=UTC npm run smoke` | Pass, 132/132 contrast pairs, 96 source checks including 10 Plain Rules checks, and 367/367 DOM pins including startup 6/6 and price 19/19. Typecheck, nightlight, and both OCR bundle checks passed. |
| `TZ=America/Chicago npm run smoke` | Pass, 132/132 contrast pairs, 96 source checks including 10 Plain Rules checks, and 367/367 DOM pins including startup 6/6 and price 19/19. Typecheck, nightlight, and both OCR bundle checks passed. |
| `TZ=America/Chicago HOS_BROWSER=/usr/bin/chromium HOS_PLAYWRIGHT=~/.hermes/hermes-agent npm run layout` | Pass, 466/466 pins including 28/28 Plain Rules pins. The Timeline geometry pins passed. |

The initial layout attempt exited 1 before running any pins because Chromium reported `Socket path too long`. The run with a shorter temporary path passed.

`computeEngineAggregateSha256` from `web/test/dom/startup.mjs` returned `0949296e6d02b6ce368e33e02e194426ef2b10c58fc4afc7c191f0fc6797208d`. The `engine/` files were untouched.
