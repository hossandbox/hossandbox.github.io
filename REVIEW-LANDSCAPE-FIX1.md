# REVIEW — landscape FIX ROUND 1 (Clock 14 / HOS Sandbox)

**Verdict: SHIP**

All seven original findings (F1–F7) are **CLOSED**. I verified each one in code and by probe, not from the handoff. The fix round introduced no blocking issue and no regression. One small leftover from F5 and a few nits are listed below. None of them blocks shipping.

Reviewer: Opus, independent, read-only (no code edited). Date: 2026-11-29.
Baseline: `~/hos-build/work-introtrim`. Patch: `~/hos-build/work-landscape`.
Probes are in `/tmp/rvls/probe/`:
- `logic3.mjs`: DOM shim, bundled with the repo's esbuild; output went to /tmp, not the tree.
- `geo.mjs` / `geo3.mjs`: real Chromium, baseline `web/dist` vs patch `web/dist`. The patch dist (20:48) is newer than the last source edit (20:45).

---

## Invariants

- **Engine hash.** `find engine -type f -not -path '*/node_modules/*' | sort | xargs sha256sum | sha256sum` gives `0949296e6d02b6ce368e33e02e194426ef2b10c58fc4afc7c191f0fc6797208d`, which matches. `diff -rq engine` against baseline is empty. *(verified)*
- **localStorage keys.** The `web/src` diff against baseline adds no `localStorage.*Item` call, no `_KEY` constant and no `'hos-…'` literal. `mphBeforeOdo` is an additive optional field on `State`. It is sanitized in `parseSavedObj` (`store.ts:739-741`) and defaults to `null`. Probe storage after the full run: `hos-sandbox-v1, hos-sandbox-v1-backup` only. *(verified)*
- **Typecheck.** `tsc --noEmit` exits 0.
- **Landscape suite.** I rebuilt it to /tmp and ran it myself: **7/7 under UTC and 7/7 under America/Chicago**.
- **No regression to what the original review verified.**
  - Walkthrough show-once and existing-user migration: probe P2 still gives `wd true, frs false`, with no tour and no sample bar.
  - N1 guard: LS2 passes, including the new positive control.
  - CSS scoping: `styles.css` is untouched this round. The handoff's 0-byte delta matches the dist size of 228,830 B.
  - Copy fence: the only new strings are the F3 rejection text and the F4 "keeping your manual X mph setting" notice. Neither claims record status.

---

## F1 — Sample shift leak (was BLOCKING) — **CLOSED** *(probe-verified)*

**Code.**
- `app.tsx:13762`: `sampleShiftActive = !!(s.disclaimerAcked && s.firstRunSimple && s.walkthroughDone !== true && freshNow)`.
- `realResult` is evaluated separately (`13764-13767`). `result` returns `realResult` itself when there is no sample, so normal runtime still runs a single `evaluate()`.
- `planEv = realEv ?? ev` (`13942`) is passed to:
  - the page-plan `Notices` and `PlanTab` (`14151-14153`),
  - the plan-room `Notices`, `SplitTab`, `RecapTab`, `TripTab` and `LoadTab` (`14207-14222`),
  - `SplitBlockSheet` (`14113`).
- Now, Log, TopBar and WhySheet keep the sample `ev` during the tour. That is intended.

**Probe (`logic3.mjs`), true first run.**

| Moment | Walkthrough | `[data-sample-shift]` | Hero | Tools: `firstRunSimple:true` vs `false` |
|---|---|---|---|---|
| During tour | 1 | 1 | "You can drive **6h 00m**" (sample, as designed) | Split **IDENTICAL**: "Your 14 ends Fri 02:00" both ways |
| After **Skip** | 0 | **0** | "You can drive **8h 00m**" (real) | split / recap / trip / load all **IDENTICAL**; "Your 14 ends Fri 02:00" both ways |
| Skip → **cold reload** | 0 | **0** | 8h 00m | all four **IDENTICAL** |
| After **Done** ("Start my day") | 0 | **0** | 8h 00m, `tab now` | all four **IDENTICAL** |
| Done → cold reload | 0 | **0** | 8h 00m | — |

Before the fix, the same probe gave "Thu 20:00" vs "Fri 02:00", "64h 30m" vs "70h 00m", and 330 vs 440 mi.

**The simplified first screen still works during and after the tour.** The question card and the "Show all tools" button are present (`showAll btn 1`) after Skip, after Done and after reload. `firstRunSimple` stays `true`, and only the virtual evaluation stops. Visiting a Plan tool during the tour does not end the tour (`wd false`, walkthrough still shown).

**Tour-restart nit (original nit 3) is also fixed.** `onMountStep1` resets `tab:'now'`. LS4 kills the app on step 3 and checks the relaunch.

## F2 — Exit pairing ownership — **CLOSED** *(probe-verified)*

**Code.**
- `tapStatus` (`app.tsx:1238`) and `endDay` (`4506`) both pair only when `activeDriveOdo.at === prevCur.since`.
- `adjustStartNow` moves `activeDriveOdo.at` to `newSince` inside the undoable setState (`moveOdo`, `1430-1434`) on both the plain and the absorb branch. It also re-keys an open enter-phase prompt (`1445`, `1456`).

**Probes.**
- **Imported-state path from the original finding.**
  1. Save start 412000 at T, exit.
  2. Re-plant the stale `{412000, at:T}` and `applyImportedState` a file whose `current` is D since T+140. The import keeps the stale `activeDriveOdo`, as before.
  3. Exit: the prompt shows `startOdo=null`, rendered "Planning tools get more accurate if used." with no "Started at…".
  4. Enter 412100: "Noted 412,100 mi — enter both…", **samples 0, mph 55**. Nothing was invented.
- **`endDay`, mismatched:** `startOdo=null`. Positive control with `at === since`: `startOdo=500000`.
- **"Fix the start time" with a saved reading:** `since -10`, `activeDriveOdo.at -10`. On exit, `startOdo=412000`, and the pair records 120 mi / 120 min.
- **Absorb branch:** `since -45`, `at -45`.
- **Fix the start time while the entry prompt is still open:** the prompt re-keys to `startedAt -10` and stays visible. The save lands at `-10`, and the exit pairs (`startOdo=412000`).

## F3 — Plausibility window — **CLOSED** *(probe-verified, through the real exit form)*

**Code.** `ODOMETER_MIN_RAW_MPH = 10` and `ODOMETER_MAX_RAW_MPH = 80` (`store.ts:526-527`). Out-of-window input returns `{ok:false}` before any sample is built. `OdometerPrompt` shows the error in `[data-odometer-err]` and keeps the prompt open.

| Input | Error shown | Samples | `s.mph` |
|---|---|---|---|
| 412000 → 412190 / 120 min (95 mph) | "Those readings (190 mi in 120 min, ~95 mph) look off and were not used — check the number or tap Skip." | 0 | 55 (untouched) |
| 81 mph | same form, ~81 mph | 0 | 55 |
| 9 mph | same form, ~9 mph | 0 | 55 |
| 80 mph | none, prompt closes | 1 | 70 (clamped) |
| 10 mph | none | 1 | 40 (clamped) |

## F4 — Manual speed vs calibration, and Reset — **CLOSED** *(probe-verified)*

**Original sequence.**
1. Manual 48 → first pair: `mph 70`, **`mphBeforeOdo 48`**.
2. Second pair with no manual change: `mph 65`, `mphBeforeOdo` stays 48 (it is set on first calibration only).
3. Settings shows "Tuned from tractor odometer: 65 mph (2 drives, 65 mi)".
4. Click the real **Reset odometer** button: **`mph 48`**, samples 0, `mphBeforeOdo null`, `activeDriveOdo null`, row gone.

**Manual-override sequence.**
1. mph 55 → pair: `mph 66`, `mphBeforeOdo 55`, row shown.
2. Slider to 52: the **row hides**.
3. Second pair through the real exit form: **samples 2, mph stays 52**. Notice: "Logged 70 mi in 1h 00m — keeping your manual 52 mph setting."
4. The row stays hidden.
5. After reload, `mphBeforeOdo 55` and 2 samples persist.

The row is hidden by the guard `!odoCal || s.mph !== odoCal.planningMph` (`app.tsx:13144`).

## F5 — Undo wiping the saved start reading — **CLOSED** *(probe-verified; one small leftover, see R1)*

**Code.** `app.tsx:4389-4391`. `keepOdo` is true when the restored `current` is D and `curOdo.at === u.before.current.since`.

**Probes.**
- Unrelated `saveEntry` edit, then Undo, while Driving: `current D`, reading **412000 kept**.
- Undo of the Drive-entry tap: `current ON`, `activeDriveOdo null`, prompt `none`.
- Off Duty mis-tap, then Undo: back to D, reading `null`. This is the exit-then-undo case the original review accepted, and the handoff §5 records it. Nothing is invented.

## F6 — `eraseAll` scope — **CLOSED** *(diff-verified + probe)*

- The `eraseAll` body (`app.tsx:13275-13278`) is byte-identical to baseline `app.tsx:12925-12928`.
- The remaining erase diff is strings only: "Erase my log" ×2, "Erase your log on this phone?" and "Keep my log".
- Probe: after `eraseAll()`, samples 2, `mphBeforeOdo` and `mph` are kept, and segments are 0. Erase now leaves the odometer fields alone, just as baseline's `eraseAll` leaves state it does not know about.
- LS5 checks that the parked profile is byte-identical (`JSON.stringify` before and after, `customTag:'parked-byte-exact'`).

## F7 — Portrait rendering — **CLOSED** *(real Chromium, baseline dist vs patch dist; 412×915 and 360×640; dial and timeline; Now and Log)*

**Code.** In portrait, `Grid` now gives exactly baseline values:
- label `x=2`, `y=12+i·18+8`,
- line `x2=W-4`, `y=12+i·18+9`,
- ticks `y 10→82`, hour labels `y 97`, stroke 6,
- mark `y=6`, `height=4·18+2=74`.

Wide values are unchanged (`topY 14`, `rowH 24`, mark `topY-4`).

**Probe results.**
- **Grid labels:** `labelY base=20,38,56,74 pat=20,38,56,74` in all 8 combinations.
- **Log:** 0 geometry differences in every combination. The only DOM difference is a class name (see N1).
- **Now:** the single source of difference is `button.eld-shot-cta`, which grows 84→90 px (412×915) and 84→133 px (360×640). Everything below it is a pure vertical shift; the few leftovers are ±1 px rounding of that shift. Element counts are equal (152/152, 153/153).
- This is the `.now-col-side` flex rule (`styles.css:3347-3356`) that Ada decided to keep. The handoff §F7(b) records it as the one intentional portrait change, and it fixes the 360×640 clip.

---

## Pins (item 8) — spot-check

- **LS4** is non-vacuous.
  - It captures a real reference "Your 14 ends …" from a `firstRunSimple:false` state and asserts it is non-empty.
  - It compares that reference during the tour, after Done and after Skip.
  - It asserts no `[data-sample-shift]` and no `6h 00m` hero after Skip, Done and both reloads.
  - It covers kill-on-step-3, and P2 migration with the new fields deleted from the save.
- **LS2 Part C** is a real positive control. With `dayStartHour 6` at local midnight, still inside Thu's carrier day, it asserts the fill button exists, no rolled-over box, and segments +1.
- **LS3** reads the rendered TripTab text "Range N mi @ M mph" from `.plan-room`. It asserts 55→66 mph and strictly more miles. The engine-only comparison is gone.
- **LS7** does the F3 rejection through the real exit form (`data-odometer-err`, "look off" / "not used", 0 samples, mph 48). It also checks 81/100/9 rejected and 80 accepted, plus F4 first-calibration, row hide, manual-wins and a real Reset button click.
- **LS6** covers the F2 mismatch on both sites, the adjust move, the tapStatus positive pairing after adjust, and F5 keep/clear. Gap: there is no `endDay` positive control (see N3). My probe covered it.

---

## Leftovers / new items (none blocking)

**R1 (LOW, leftover F5 case, not a regression).** Undoing a "Fix the start time" while still Driving drops the saved start reading.
- Probe: save 412000, `adjustStartNow(T-10)`, then Undo. Result: `current.since 0`, `activeDriveOdo null`.
- Cause: `moveOdo` re-keyed `at` to the new start, so `curOdo.at !== u.before.current.since` and `keepOdo` is false. In round 0 every Undo dropped the reading, and baseline has no reading at all, so nothing got worse.
- Effect: the driver loses the reading, and the next exit falls back to "Noted… enter both". Nothing is invented.
- One-line fix if wanted: in `undoLast`, also keep the reading when `u.after.current?.status === 'D' && curOdo?.at === u.after.current.since`, re-keyed to `u.before.current.since`.

**N1 (nit, no visual effect).** In portrait, the hour labels' class changes from `grid-hour` to `grid-hour major`, because portrait `labelTicks` are all major. The only `.grid-hour.major` rule is scoped `.grid-wide` (`styles.css:3361`). Chromium geometry is identical, and all five Log differences are this class name alone.

**N2 (nit, follows from Ada's F6 decision).** Erase does not dismiss an open exit-phase mileage prompt. The prompt's match rule `current?.status !== 'D'` still holds when `current` is null. Baseline had no such prompt. A reading entered there would still pair against the real pre-erase drive, so nothing is invented. Harmless.

**N3 (nit, pin).** LS6 asserts `endDay` → `startOdo null` on a mismatch, but has no `endDay` match case. A regression that always nulls on `endDay` would still pass. My probe shows the match case works (`startOdo=500000`).

**N4 (UX note, already flagged in handoff §5).** While a manual speed differs from the calibrated one, the "Reset odometer" button is hidden along with the "Tuned…" row. To clear samples, the driver must move the slider back to the exact calibrated value. This is consistent with the spec ("hide the row whenever `s.mph !== cal.planningMph`"). It is listed for the owner's awareness only.

---

**Bottom line: SHIP.** F1 is closed: the sample ends on Skip, on Done and across reloads, and Plan tools use the real evaluation even during the tour. F2–F5 behave as specified under probe. F6 is baseline-verbatim. F7's portrait grid matches baseline exactly, and the only portrait change is the documented ELD-button flex fix. The engine hash and storage keys are intact.
