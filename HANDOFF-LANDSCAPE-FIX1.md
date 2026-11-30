# Handoff — `landscape` Fix Round 1 (`~/hos-build/work-landscape`)

**Date:** 2026-11-29 (CT)  
**Tree:** `~/hos-build/work-landscape` (same tree; baseline `~/hos-build/work-introtrim` untouched)  
**Scope:** Strictly addresses Opus's FIX-FIRST findings **F1–F7**, the tour-restart tab reset, and all requested regression pin upgrades from `~/hos-build/REVIEW-LANDSCAPE.md`. Zero scope creep, zero `engine/` changes, zero new `localStorage` keys, zero changes to `buildDiagnosticsSnapshot` 14-key allowlist, zero parked-profile changes.

**Files touched in Fix Round 1:**
- `web/src/app.tsx`
- `web/src/store.ts`
- `web/src/driver-ui.tsx`
- `web/test/dom/landscape.mjs`

---

## 1. Changes Per Finding (F1–F7 + Tour Restart)

### F1 (BLOCKING) — Sample shift no longer leaks past the walkthrough or into Plan tools
- **`web/src/app.tsx:13761-13773`**:
  - Gated `sampleShiftActive` on the tour being active:
    ```ts
    const sampleShiftActive = !!(s.disclaimerAcked && s.firstRunSimple && s.walkthroughDone !== true && freshNow);
    ```
  - The simplified first screen (`NowTab` & `PlanTab`) remains keyed on `firstRunSimple && fresh`; only the virtual sample evaluation stops once `walkthroughDone === true` (after Skip or Done, and across cold reloads).
  - Split evaluation cleanly into `realResult` (`evaluate(allSegments(s, now), ...)`) and `result` (which returns `realResult` directly whenever `sampleSegments === null`, so normal runtime executes `evaluate()` only once).
- **Belt-and-braces Plan room real evaluation (`web/src/app.tsx:13942`, `14113`, `14151-14153`, `14207`, `14218-14222`)**:
  - Defined `const planEv = realEv ?? ev;` and passed `planEv` to `page-plan` (`Notices`, `PlanTab`), the `plan-room` (`Notices`, `SplitTab`, `RecapTab`, `TripTab`, `LoadTab`), and `SplitBlockSheet`, so even while the walkthrough is open (step-2 live question opening Plan), Plan tools always render real evaluation numbers rather than sample numbers.
- **Verified (`LS4`)**: After Skip, after Done ("Start my day"), and after cold reload: zero `[data-sample-shift]`, hero does not read sample `6h 00m`, and `SplitTab` `"Your 14 ends"` matches the `firstRunSimple: false` real evaluation.

### F2 — Exit pairing verifies the start reading belongs to the stint being closed + Fix the start time tracks `activeDriveOdo.at`
- **`web/src/app.tsx:1238` (`tapStatus`)** and **`web/src/app.tsx:4506` (`endDay`)**:
  - Added Opus's one-line ownership check at both exit sites:
    ```ts
    const prevStartOdo = cur.activeDriveOdo && prevCur && cur.activeDriveOdo.at === prevCur.since ? cur.activeDriveOdo.odo : null;
    ```
    (and matching `prev.activeDriveOdo && prevCur && prev.activeDriveOdo.at === prevCur.since ? prev.activeDriveOdo.odo : null` in `endDay`).
  - Any mismatch (e.g., imported Driving stint with an older saved start reading) cleanly falls back to `startOdo: null` (exit-only path — nothing invented).
- **`web/src/app.tsx:1430-1460` (`adjustStartNow` — "Fix the start time")**:
  - When adjusting the start of the current Driving stint (both `absorb` and non-`absorb` branches), moves `activeDriveOdo.at` to `newSince` whenever `c.current?.status === 'D' && c.activeDriveOdo && c.activeDriveOdo.at === c.current.since`, keeping pairing valid for the same stint. Also updates an open `enter`-phase `odoPromptNow.startedAt` to `newSince` if the entry prompt is still open.
- **Verified (`LS6`)**: Mismatched `activeDriveOdo.at` yields `startOdo: null` on both `tapStatus` and `endDay`; `adjustStartNow` moves `activeDriveOdo.at` to `newSince` and subsequent exit pairs cleanly.

### F3 — Plausibility window tightened to 10–80 mph raw with explicit on-screen rejection
- **`web/src/store.ts:526-527`, `545-547`**:
  - Extracted single-line constants `ODOMETER_MIN_RAW_MPH = 10` and `ODOMETER_MAX_RAW_MPH = 80` (easy 1-line owner tweak later).
  - Any pair with `rawMph < 10 || rawMph > 80` returns `{ ok: false, error: 'Those readings (... mi in ... min, ~... mph) look off and were not used — check the number or tap Skip.' }`.
  - No silent acceptance, no sample added to `odometerSamples`, no `s.mph` mutation; `OdometerPrompt` displays the error inline in `[data-odometer-err="1"]`.
- **Verified (`LS7`)**: 95 mph via UI form shows `[data-odometer-err="1"]` ("look off" / "not used"), records 0 samples, leaves `s.mph` untouched; direct checks reject 81, 100, and 9 mph while accepting 80 mph.

### F4 — `mphBeforeOdo` restore on Reset + Manual-wins rule + hide `"Tuned…"` row when manual differs
- **`web/src/store.ts:204`, `384`, `739-741`**:
  - Added additive optional persisted field `mphBeforeOdo?: number | null` on `State` (default `null`, sanitized in `parseSavedObj` to `[5, 100]` or `null`, zero new storage keys, diagnostics allowlist untouched).
- **`web/src/store.ts:555-573` (`recordOdometerPair`)**:
  - Captures `prevCal = calibratedMphFromOdometer(cur.odometerSamples)` before appending the new sample.
  - On the **first** calibration (`prevCal === null`), records `mphBeforeOdo: cur.mph` (the mph in effect just before first calibration) and sets `mph: cal.planningMph`.
  - **Manual-wins rule:** When prior samples exist (`prevCal !== null`) and `cur.mph !== prevCal.planningMph` (driver moved the Settings slider after calibrating), the new pair is still recorded in `odometerSamples`, `activeDriveOdo` is cleared, and `mph` is NOT overwritten (`manualMphKept: true`).
- **`web/src/app.tsx:1158-1162` (`OdometerPrompt` notice)**:
  - Reports honest notice text when `res.manualMphKept` is true (*"Logged X mi in Y — keeping your manual Z mph setting."*).
- **`web/src/app.tsx:13142-13160` (`SettingsTab` Planning card)**:
  - Hides the `"Tuned from tractor odometer"` row whenever `!odoCal || s.mph !== odoCal.planningMph`. Hiding does not break layout (the row already returned `null` whenever `odoCal === null`).
  - `"Reset odometer"` button (`data-odometer-reset="1"`) clears `odometerSamples: []`, `activeDriveOdo: null`, `mphBeforeOdo: null`, and restores `mph` from `cur.mphBeforeOdo` when finite.
- **Verified (`LS7`)**: Manual `48 mph` → first pair sets `mphBeforeOdo: 48`, `mph: 66` → Settings shows row → moving slider to `52` hides row → next pair records sample #2 without overwriting `52` → matching slider + clicking `"Reset odometer"` restores `mph: 48` and clears `odometerSamples`, `activeDriveOdo`, and `mphBeforeOdo`.

### F5 — Unrelated Undo no longer wipes a saved start reading
- **`web/src/app.tsx:4389-4391` (`undoLast`)**:
  - Implemented Opus's fix:
    ```ts
    const curOdo = getState().activeDriveOdo ?? null;
    const keepOdo = u.before.current?.status === 'D' && curOdo !== null && curOdo.at === u.before.current.since;
    setState({ ...u.before, activeDriveOdo: keepOdo ? curOdo : null });
    ```
  - Restoring a state that is still the same Driving stint preserves `activeDriveOdo`; undoing a Drive-entry tap (or switching stints) clears it to `null`.
- **Verified (`LS6`)**: Editing an earlier row and calling `undoLast()` while Driving keeps `activeDriveOdo` intact; undoing a Drive-entry tap clears `activeDriveOdo`.

### F6 — M1 reverted to strictly wording-only (`eraseAll` matches baseline verbatim)
- **`web/src/app.tsx:13275-13278` (`eraseAll`)**:
  - Removed the `setOdoPrompt(null)`, `setOdoNotice(null)`, `activeDriveOdo: null`, and `odometerSamples: []` additions so `eraseAll()` matches `work-introtrim` (`app.tsx:12925-12928`) verbatim:
    ```ts
    export function eraseAll() {
      try { localStorage.removeItem(SIM_KEY); } catch { /* ignore */ }
      setState((cur) => ({ segments: [], tentative: [], current: null, nowOverride: null, historyAcknowledged: false, seededAt: null, lastEldCheckAt: null, dayCloses: [], config: { ...cur.config, adverseShifts: [], sixteenHourShifts: [] } }));
    }
    ```
  - Kept the updated M1 copy (`"Erase my log"`, `"Erase your log on this phone?"`, `"Keep my log"`).
- **Verified (`LS5`)**: Confirms wording, parked-profile byte-identity, and that `eraseAll()` leaves `odometerSamples` intact.

### F7 — Portrait grid geometry reverted to baseline; portrait `.now-col-side` flex change explicitly documented
- **F7(a) Reverted portrait `<Grid />` geometry (`web/src/app.tsx:4283`, `4292`)**:
  - Row label `y`: `y={wide ? topY + i * rowH + rowH / 2 + 4 : 12 + i * rowH + 8}` → portrait uses exact baseline `20, 38, 56, 74` (wide keeps `30, 54, 78, 102`).
  - `grid-mark` rect `y`: `y={wide ? topY - 4 : 6}` → portrait uses exact baseline `6` with height `74` (wide keeps `topY - 4 = 10`).
- **F7(b) Intentional portrait `.now-col-side` flex rule kept (`web/public/styles.css:3347-3356`)**:
  - **Record correction:** Portrait rendering is NOT 100% pixel-identical to `work-introtrim` — it retains **one intentional portrait change**: `.now-col-side` uses `display: flex; flex-direction: column; gap: var(--s-12);` with `.now-col-main > *, .now-col-side > *, .hero { flex-shrink: 0; }`.
  - **Why kept:** In baseline at `360×640`, the `"Refresh from ELD screenshot"` button on Now was clipped vertically (`"…read on this phone, never"` with `"uploaded."` cut off). Keeping `.now-col-side` as a non-shrinking flex column fixes that real text clip at `360×640` (and preserves `D1` hero height) without breaking any portrait layout or polish invariant.
- **Verified (`LS1`)**: Asserts portrait `.grid-label` `y` attributes are `['20', '38', '56', '74']` and portrait `.grid-mark` `y="6"`, `height="74"` (via `EditorSheet` check step).

### Tour Restart — Reset tab to `'now'` on Step-1 mount
- **`web/src/driver-ui.tsx:375`, `381`, `388-390`** and **`web/src/app.tsx:14236-14238`**:
  - Added `onMountStep1?: () => void` to `FirstRunWalkthrough`; on mount, when `cur.step === 1`, calls `onMountStep1()` which resets `tab: 'now'` if `getState().tab !== 'now'`.
  - Fixes the kill-on-step-3 relaunch glitch where persisted `tab: 'log'` previously rendered the step-1 card over the Log tab.
- **Verified (`LS4`)**: Advances to Step 3 (`tab === 'log'`), simulates cold reload, and confirms Step 1 mounts with `tab === 'now'`.

---

## 2. Upgraded Regression Pin Suite (`web/test/dom/landscape.mjs`, `LS1`–`LS7`)

| Pin | Coverage Added / Verified | UTC | America/Chicago |
| --- | --- | --- | --- |
| **`LS1`** | Wide landscape 24h grid (`760×134`, `data-grid-wide="1"`, `>=12` labels, `>=23` half-hour ticks) + **F7 portrait baseline geometry** (`.grid-label` `y=['20','38','56','74']`, `.grid-mark` `y='6'`, `height='74'`) | **PASS** | **PASS** |
| **`LS2`** | N1 stale-day refusal (Part A pre-midnight compare + post-midnight fill; Part B post-midnight compare) + **same-carrier-day positive control** (Part C with `dayStartHour: 6`, fill lands cleanly) | **PASS** | **PASS** |
| **`LS3`** | Entry/exit odometer prompts (skippable, numeric, wording), supplied pair tunes `s.mph: 55→66`, `MilesTab` updates, AND **rendered `TripTab` safe-haven text** updates (`Range ... mi @ 55 mph` → higher `Range ... mi @ 66 mph`) | **PASS** | **PASS** |
| **`LS4`** | **F1** sample gone after Skip, after Done, and after cold reload (no `[data-sample-shift]`, hero ≠ `6h 00m`, `SplitTab` `"Your 14 ends"` matches `firstRunSimple: false`), Plan uses real eval during tour, **kill-on-step-3 relaunch** resets `tab` to `'now'`, and **existing-user migration (P2)** (`disclaimerAcked: true` pre-patch save → no tour, no sample bar) | **PASS** | **PASS** |
| **`LS5`** | M1 erase wording (`"Erase my log"` / `"Erase your log on this phone?"`), **F6 baseline `eraseAll()`** preserves `odometerSamples`, parked-profile byte-identity, 4 allowed storage keys, 14-key diagnostics allowlist, verbatim `engine/` SHA-256 | **PASS** | **PASS** |
| **`LS6`** | **F2** `activeDriveOdo.at === prevCur.since` verification on `tapStatus` & `endDay` (mismatches fall back to exit-only) + `adjustStartNow` moves `activeDriveOdo.at` to `newSince`; **F5** unrelated `saveEntry` Undo preserves `activeDriveOdo` while Drive-entry Undo clears it | **PASS** | **PASS** |
| **`LS7`** | **F3** rejects >80 mph (95/81/100) & <10 mph (9) with inline `[data-odometer-err="1"]` explanation ("look off" / "not used") and 0 samples; **F4** saves `mphBeforeOdo` on first calibration, hides `[data-odometer-cal="1"]` when manual `s.mph` differs, manual-wins records sample without overwriting `s.mph`, and `"Reset odometer"` restores `mphBeforeOdo` & clears samples | **PASS** | **PASS** |

---

## 3. Full Local Verification Matrix (Sequential, Foreground)

All 8 lanes ran sequentially after the final edit and build (browser lanes with `HOS_BROWSER=/usr/bin/chromium HOS_PLAYWRIGHT=/home/lae/.hermes/hermes-agent` against `web/dist`, clock ~20:48–21:13 CT, outside the 00:00–03:00 CT seed window).

| # | Lane | Command | Result | Notes |
| --- | --- | --- | --- | --- |
| 1 | **Build** | `npm run build` | **PASS** (exit 0) | `tsc --noEmit` clean; `dist/app.js` 725,867 B (`708.9kb`); `dist/styles.css` 228,830 B |
| 2 | **Smoke (UTC)** | `TZ=UTC npm run smoke` | **PASS** (exit 0) | `typecheck`, `contrast` (44/44 × 3 themes), `nightlight`, `ocr-bundle`, `smoke.mjs`, all 21 DOM suites incl. `drivers` (19/19), `drivers-relaunch` (9/9), `logpatch` (8/8), `nopin` (5/5), `landscape` (**7/7**) |
| 3 | **Smoke (CT)** | `TZ=America/Chicago npm run smoke` | **PASS** (exit 0) | All 21 DOM suites green incl. `drivers` (19/19), `drivers-relaunch` (9/9), `logpatch` (8/8), `nopin` (5/5), `landscape` (**7/7**) |
| 4 | **Revisions** | `TZ=America/Chicago` bundled `test/dom/revisions.mjs` | **PASS** (**89/89**) | All strip, haptic, removals, nav-gear, transitions, plan-dissolve, logpin, and motion-system pins green |
| 5 | **Gemini** | `TZ=America/Chicago` bundled `test/dom/gemini.mjs` | **PASS** (**20/20**) | All pins green |
| 6 | **Auditfix** | `TZ=America/Chicago node test/dom/auditfix.mjs` | **PASS** (**193/193**) | `AUDITFIX OK`, 0 page errors |
| 7 | **Polish** | `npm run polish` | **PASS** (**295/295**) | `POLISH OK`, 0 page errors |
| 8 | **Layout** | `npm run layout` | **PASS** (**435/435**) | `LAYOUT OK`, 0 page errors (425 portrait + 10 landscape pins) |

---

## 4. Engine Hash Confirmation, `web/dist/` Sizes & Hard Fences

- **Engine aggregate SHA-256** (`find engine -type f -not -path '*/node_modules/*' | sort | xargs sha256sum | sha256sum`):
  - Expected: `0949296e6d02b6ce368e33e02e194426ef2b10c58fc4afc7c191f0fc6797208d`
  - Observed: `0949296e6d02b6ce368e33e02e194426ef2b10c58fc4afc7c191f0fc6797208d` (**BYTE-IDENTICAL**)
- **Built `web/dist/` sizes:**
  - `web/dist/app.js`: **725,867 bytes** (`708.9kb` esbuild; `+1,494 bytes` vs landscape round 0's `724,373 bytes`)
  - `web/dist/styles.css`: **228,830 bytes** (`0` byte delta vs round 0)
  - `web/dist/intro-3s.mp4`: **444,750 bytes** (`0` byte delta; 2.5s intro every launch)
  - `web/dist/sw.js`: **1,917 bytes** (`0` byte delta)
  - `web/dist/chunk-NR6ALMJ6.js`: **17,452 bytes** (`0` byte delta)
  - `web/dist/chunk-EFKMIYNK.js`: **799 bytes** (`0` byte delta)
  - `web/dist/chunk-EUO5CCTP.js`: **410 bytes** (`0` byte delta)
- **Hard fences verified:**
  - `localStorage` keys strictly unchanged (`hos-sandbox-v1`, `hos-sandbox-v1-backup`, `hos-sandbox-v1-sim`, `hos-sandbox-undo-v1`).
  - New state field (`mphBeforeOdo?: number | null`) is additive-optional only; `buildDiagnosticsSnapshot` 14-key allowlist untouched.
  - Parked profiles in `__drivers.profiles` remain byte-identical across erase and reload (`LS5`, `DRR3/5/9`).
  - Intro remains 2.5s on every launch (`NP2`).
  - No copy claims ELD/logbook-of-record status.

---

## 5. Flagged / Intentionally Left As-Is (Per Brief)

- **F4 — Hiding `"Tuned from tractor odometer"` row:** Hiding the row when `s.mph !== cal.planningMph` did not break layout in Settings (in either portrait or landscape), so no rewording fallback was needed. Note: when the driver manually moves the Settings slider away from `cal.planningMph`, `"Reset odometer"` hides along with that row (returning if the slider is moved back to `cal.planningMph`, or if owner later wants a separate reset control while manual speed is active).
- **F5 — Exit-then-undo case:** Left as-is per brief — when a driver exits Driving, `tapStatus`/`endDay` consumes `activeDriveOdo` (`null`), so undoing the exit tap afterwards returns to Driving without restoring the already-consumed start reading. No distance is invented.
- **F6 — Odometer clearing on Erase:** Reverted per brief so M1 is strictly wording-only and `eraseAll()` matches baseline verbatim. Owner can request odometer clearing on Erase as a separate change with matching confirm-sheet copy later.
- **F7 — Portrait `.now-col-side` flex change:** Explicitly kept per brief because it fixes a pre-existing vertical clip on the Now `"Refresh from ELD screenshot"` button at `360×640`; portrait `<Grid />` geometry (`grid-label` y and `grid-mark` y) is fully reverted to baseline.

---

## 6. Pipeline Status

Fix Round 1 complete and verified green across all 8 sequential local lanes in `~/hos-build/work-landscape`. Ready for **Opus spot-re-review** against `~/hos-build/REVIEW-LANDSCAPE.md`. Nothing pushed or deployed.
