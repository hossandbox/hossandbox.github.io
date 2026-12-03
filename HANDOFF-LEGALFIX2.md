# HANDOFF — Clock 14 LEGALFIX Round 2 (Neon Lane)

**Date:** 2026-12-03  
**Tree:** `~/hos-build/work-legalfix` (only tree touched)  
**Builder:** Neon (Antigravity)  
**Status:** **BOTH BLOCKERS FIXED · ALL VERIFICATION SUITES GREEN (0 FAILURES)** · `engine/` byte-frozen · Ready for re-review

---

## Top-Line Flags / Skipped Items

- **Skipped / Blocked:** **None.** Both Opus FIX-FIRST blockers (Fix 1 Terms §6 ¶2 one-word deviation; Fix 2 F-07 live-shift break suppression entirely in the web layer) are implemented and verified.
- **Unchanged per brief:**
  - `engine/` is **100% byte-identical** (verified BEFORE and AFTER below).
  - F-01 behavior was **not changed** in any way (accepted by Opus as-is).
  - `localStorage` keys (`hos-sandbox-v1`, `-backup`, `-sim`, `hos-sandbox-undo-v1`) and persisted state schema are **100% unchanged** (zero new persisted fields).
  - Zero owner/employer names added; zero new `<input type="time">` controls; not deployed; not pushed to GitHub.
- **Housekeeping note (carried from Opus review D-2):** Round 1's CSS edit to `web/public/styles.css` also included `font-size:14px` on `.top .clock` (`styles.css:2796`) and removal of the redundant `@media (min-width:380px){ .top .pill{ white-space:nowrap } }` rule; neither was touched in Round 2.
- **Note on `revisions` TZ:** `revisions.mjs` `W2` is a pre-existing `America/Chicago`-anchored pin (same as Round 1: `HANDOFF-LEGALFIX.md` §4 row 7); it passes **89/89** in `TZ=America/Chicago` (and 88/89 in `TZ=UTC` solely on `W2`'s Central-vs-device-time banner wording). `smoke` (including all 25 DOM suites) and `gemini` pass **100%** in BOTH `TZ=UTC` and `TZ=America/Chicago`.

---

## 1. Engine Aggregate SHA-256 Confirmation (Byte-Frozen)

Command (`find engine -type f -not -path '*/node_modules/*' | sort | xargs sha256sum | sha256sum`, matching `computeEngineAggregateSha256` in `web/test/dom/startup.mjs`, also re-pinned by `ST3`, `NP5`, `LS5`, `EC3`):

| Checkpoint | Aggregate SHA-256 | Match |
| --- | --- | --- |
| Expected | `0949296e6d02b6ce368e33e02e194426ef2b10c58fc4afc7c191f0fc6797208d` | — |
| **BEFORE** Round 2 edits | `0949296e6d02b6ce368e33e02e194426ef2b10c58fc4afc7c191f0fc6797208d` | **BYTE-IDENTICAL** |
| **AFTER** Round 2 edits & suites | `0949296e6d02b6ce368e33e02e194426ef2b10c58fc4afc7c191f0fc6797208d` | **BYTE-IDENTICAL** |

---

## 2. Fix 1 — Terms of Use §6 ¶2 One-Word Deviation

- **File edited:** `web/src/driver-ui.tsx`, line 105 (`TermsOfUse`, §6 Limitation of Liability, second paragraph).
- **Exact change:**
  - Before: `THE TOTAL AGGREGATE LIABILITY OF THE PUBLISHER OF CLOCK 14 AND ITS DEVELOPERS, LICENSORS, OR AFFILIATES FOR ALL CLAIMS`
  - After: `THE TOTAL AGGREGATE LIABILITY OF THE PUBLISHER OF CLOCK 14 AND ITS DEVELOPERS, LICENSORS, AND AFFILIATES FOR ALL CLAIMS`
- **Untouched (verified):**
  - §6 first paragraph (`web/src/driver-ui.tsx:104`): keeps `LICENSORS, OR AFFILIATES BE LIABLE` (matches draft).
  - §5 (`web/src/driver-ui.tsx:101`): keeps `LICENSORS, AND AFFILIATES DISCLAIM` (matches draft).
- **Mechanical full-text diff vs. `DRAFT-DISCLOSURE-ARGON.md` Section B:**
  - Compared all 41 heading/paragraph/list blocks of Section B (`### Clock 14 — Terms of Use` through §10) against `<div class="terms-of-use" data-terms-of-use="1">` in `web/src/driver-ui.tsx` with markdown and JSX tags stripped.
  - **Result:** **41/41 blocks — EXACT MATCH (0 line deviations, 0 word deviations, 0 character deviations).**

---

## 3. Fix 2 — F-07 Live-Shift Break Suppression (Web-Layer Implementation)

### 3.1 Architecture & File-by-File Changes

Implemented entirely in the web layer (zero `engine/` edits), following the pattern in `web/src/motel.ts` and Opus's "Non-engine alternative" specification:

| File | Changes Made |
| --- | --- |
| `web/src/store.ts` | Added and exported three canonical helpers:<br>• `isCurrentShiftExtendedPast14(ev)`: returns `true` when `ev.shift.limits.window > LIMITS.WINDOW` (eligible 16-hour Big Day or Adverse Driving; an ineligible §395.1(o)(3) refusal stays at 840 and keeps the exemption) OR when the shift is active (not fresh inside a ≥10h rest where `anchor === asOf && driveUsed === 0 && windowUsed === 0`) and `(ev.asOf - ev.shift.shiftStart) > LIMITS.WINDOW` (840 min).<br>• `isCurrentShiftShortHaulExempt(ev)`: returns `!!ev.config.shortHaul && !isCurrentShiftExtendedPast14(ev)`.<br>• `evaluateLive(raw, opts)`: runs `evaluate(raw, opts)`; when `ev.config.shortHaul && isCurrentShiftExtendedPast14(ev)`, re-evaluates with `shortHaul: false` and copies **only** the current shift's break clocks (`shift.breakRemaining`, `shift.driveSinceBreak`, `noSplit.breakRemaining`, `noSplit.driveSinceBreak`, matching `shifts[]` entry, `driveNow`, `binding`, `mustStopBy`) and `BREAK_30` violations inside the current shift (`v.start >= curStart && (curEnd === null || v.start < curEnd)`), keeping everything else (including past genuine §395.1(e)(1) short-haul days and `ev.config.shortHaul`) from the first pass.<br>• Wired `evaluateLive` into `splitEstimateActive` (~line 2540→2612), `driftCheck` (~line 2642→2714), and `whyLever` (~line 2941→3013, plus `againCfg` with `shortHaul: false` for `driveAgainAt` when the current shift is break-enforced). |
| `web/src/app.tsx` | • Replaced live `evaluate(` calls with `evaluateLive(` across `AppShell` main evaluation (`realResult` and `result`, ~line 13935), `PlanClockOverride`, speech announcements, `editConsequences`, `previewEval` (Timeline scrubber), `QuickStartSheet`, `SplitTab`, `hoursBackDays`, `TripTab`/`LoadTab`, bug report mailto snapshot, and `welcomeCheck`.<br>• Updated `eldActualClocks` (~line 3231) to use `breakExempt = shortHaul && !isCurrentShiftExtendedPast14(evAfter)` instead of raw `!shortHaul`.<br>• Updated `useDriveAgain` (~line 1650) and `previewEval` (~line 2525) to pass `shortHaul: false` to `driveAgainAt` when `cfg.shortHaul && !isCurrentShiftShortHaulExempt(ev)` so out-of-break resumption (`RestAdvice` + `shareText`) accurately reports `+30m` instead of `0m`. |
| `web/src/legal.ts` | • Replaced all `evaluate(` calls in `previewExceptionClock` (`evRaw`, `evBefore`, `evWithoutSixteen`, `evAfter`, `evStdBefore`, `evSixteenOnly`) with `evaluateLive(`. Both 16-hour Big Day and Adverse Driving after-snapshots now enforce the 30-min break when short-haul is ON.<br>• Added a clear `bindingNote` branch when `after.binding === 'BREAK_30' && !Number.isFinite(before.breakRemaining)` explaining that extending past 14 hours ends the short-haul break exemption (`49 CFR §395.3(a)(3)(ii)`). |
| `web/src/miles.ts` | • Switched `evaluateMilesLeft` (`~line 650`) to `evaluateLive`.<br>• Replaced raw `config.shortHaul` break hard-wires (`~lines 378, 412, 480, 492–504`) with per-shift `Day0ShiftState.breakExempt` derived from `isCurrentShiftShortHaulExempt(ev)` on Day 0 (while keeping future fresh days `k >= 1` on `config.shortHaul`). |
| `web/src/rollout.ts` | • Switched `planRollout`, `verifyFreshSchedule`, and `verifyCurrentShift` to `evaluateLive`.<br>• Replaced raw `config.shortHaul` break hard-wires (`~lines 392, 397, 406, 483, 627, 644–648, 675, 774`) with `curShortHaulExempt = isCurrentShiftShortHaulExempt(evNow)` for current-shift checks, `emptyBreak`, `verifyCurrentShift`, `findEarliestLegalRollOut`, and current-shift `buildLegViews`, and `freshShortHaulExempt` for fresh-shift specs/views. |
| `web/src/levers.ts` | • Switched `computeLevers`, `leverAfter`, and `leverSplitPrefill` to `evaluateLive` and break-enforced `againCfg` for `driveAgainAt`, keeping Now's L1–L4 lever chips consistent with `evaluateLive`. |

### 3.2 Acceptance Probes (Opus Scenarios B, C, D + Edge Cases)

Fixture (matching Opus §(c)): 12h OFF, 1h ON at `T0` (`2026-12-03 06:00` America/Chicago), **9h straight Driving with no break**, `now = T0 + 10h` (`16:00`), `shortHaul: true`. (Plus a mid-shift 5h-driven countdown variant, a multi-day past-day preservation fixture, and a >14h elapsed fixture.)

| Scenario | BEFORE (`evaluate`) `breakRemaining` / `driveNow` / `binding` / `BREAK_30` | AFTER (`evaluateLive`) `breakRemaining` / `driveNow` / `binding` / `BREAK_30` | Status |
| --- | --- | --- | --- |
| **B.** Short-haul ON + 16-hr Big Day (9h driven, no break) | `Infinity` / `120m` / `DRIVE_11` / **`0`** | **`0m`** (`driveSinceBreak=540`) / **`0m`** / **`BREAK_30`** / **`1`** | **PASS** |
| **B-5h.** Short-haul ON + 16-hr Big Day (5h driven, countdown) | `Infinity` / `360m` / `DRIVE_11` / `0` | **`180m`** (`3h 00m`, `driveSinceBreak=300`) / **`180m`** / **`BREAK_30`** / `0` | **PASS** |
| **C.** Short-haul ON + Adverse (9h driven, no break) | `Infinity` / `240m` / `DRIVE_11` / **`0`** | **`0m`** (`driveSinceBreak=540`) / **`0m`** / **`BREAK_30`** / **`1`** | **PASS** |
| **D (Control).** Short-haul ON, NO exception, window ≤ 14h (9h driven) | `Infinity` / `120m` / `DRIVE_11` / `0` | **`Infinity`** / **`120m`** / **`DRIVE_11`** / **`0`** | **PASS** |
| **Multi-day.** Yesterday genuine short-haul 9h (no exception) + Today 16-hr Big Day 9h | `Infinity` / `120m` / `DRIVE_11` / `0` | **`0m`** / **`0m`** / **`BREAK_30`** / **`1`** (today only; yesterday gains **0** false violations) | **PASS** |
| **Elapsed >14h.** Short-haul ON, NO exception, elapsed 14h 15m | `Infinity` / `0m` / `WINDOW_14` / `0` | **`480m`** (after post-drive ON) / `0m` / `WINDOW_14` / **`1`** | **PASS** |

### 3.3 Verified Surfaces

All surfaces enumerated in Opus's review were probed and verified (both in standalone probe and in `web/test/smoke.mjs` SSR/unit assertions):

1. **Now (Dial & Meters):** Scenarios B & C render `30-min break` meter (`due now` at 9h; `due in 3h 00m` at 5h), `BREAK_30` binding, and `30-min break needed — you can drive again at 16:30` (`+30m`). Control D omits the break meter.
2. **Timeline:** Scenarios B & C include `BREAK_30` in `limitsLanes` and `limitsTwin` (`30-min break due ...`), and show `30-min break needed` in comeback mode at 9h. Control D omits the break lane.
3. **WhySheet:** Scenarios B & C render the `30-minute break` row (`49 CFR 395.3(a)(3)(ii)`). Control D omits it.
4. **"Can I Legally Use It?" preview (`legal.ts`):** Previewing either `sixteen` or `adverse` from Scenario D transitions `before.breakRemaining = Infinity` (`DRIVE_11`) → `after.breakRemaining = 0` at 9h / `180` at 5h (`after.binding = BREAK_30`) with explanatory `bindingNote`.
5. **Copied dispatch text (`shareText`):** Scenarios B & C output `I'm out of driving time — 30-min break due (49 CFR 395.3(a)(3)(ii)).\nI can drive again at Thu Dec 3, 16:30.` (5h variant: `I can drive 3h 00m. Stop by Thu Dec 3, 15:00.\n30-min break due in 3h 00m (49 CFR 395.3(a)(3)(ii)).`). Control D omits 30-min break.
6. **Miles planner (`miles.ts`):** 5h driven, 0 overhead, cutoff Thu 22:00 → Scenarios B & C enforce `days[0].breakOffMinutes = 30`; Control D keeps `days[0].breakOffMinutes = 0`.
7. **Rollout planner (`rollout.ts`):**
   - Tight appointment (5h driven + 4h drive, 15m slack): B & C reject (`feasible: false`, `exemptShortHaul: false`, recovery shifts appointment +15m to cover 30m break); Control D passes (`feasible: true`, `exemptShortHaul: true`).
   - 9h leg on current shift (1h driven + 9h drive, appt 18:00): B & C pass with `breakWindow.required: true`, `exemptShortHaul: false`, `rollOut: 08:30`; Control D keeps `breakWindow.required: false`, `exemptShortHaul: true`, `rollOut: 09:00`.
8. **ELD seed actual clocks (`eldActualClocks`, `app.tsx:3231`):** Scenario B-5h reports finite `breakDueIn: 180`; Control D falls back to typed input (`480`).
9. **Motel (`motel.ts`):** All 13/13 pins continue to pass in both timezones.

---

## 4. Verification Suite Results (Sequential, Foreground)

All suites ran sequentially in the foreground against `~/hos-build/work-legalfix/web` (using a short workspace `TMPDIR` removed after verification to avoid `/tmp` EDQUOT, and `HOS_BROWSER=/usr/bin/chromium HOS_PLAYWRIGHT=/home/lae/.hermes/hermes-agent` for Chromium suites):

| # | Suite | Command | Result | Exact Pass / Fail Counts |
| --- | --- | --- | --- | --- |
| 1 | **Build** | `npm --prefix web run build` | **PASS** (exit 0) | `tsc --noEmit` clean; `dist/app.js` 778,467 B (`760.2kb`), `dist/styles.css` 235,585 B, `dist/index.html` 174,486 B, `dist/intro-3s.mp4` 444,750 B |
| 2 | **Smoke (UTC)** | `TZ=UTC npm run smoke` | **PASS** (exit 0) | `typecheck` OK · `contrast` 44/44 × 3 themes (day/night/wind-down) · `nightlight` OK · `ocr-bundle` OK · `smoke.mjs` OK (incl. new Terms §6 ¶2 + `legalfix2` F-07 checks) · **all 25 DOM suites pass (0 fail):** `yesback` OK, `c1flush` OK, `adjuststart` OK, `scrub` OK, `c3` OK, `c3relaunch` OK, `logedit` OK, `cascade` OK, `rescue` 11/11, `stack` 15/15, `motel` 13/13, `legal` 15/15, `flip` 12/12, `miles` 11/11, `carrierday` 9/9, `myweek` 20/20, `drivers` 23/23, `drivers-relaunch` 9/9, `logpatch` 8/8, `nopin` 5/5, `landscape` 7/7, `startup` 6/6, `eldcopy` 3/3, `price` 19/19, `planclean` 5/5 |
| 3 | **Smoke (America/Chicago)** | `TZ=America/Chicago npm run smoke` | **PASS** (exit 0) | Identical 100% pass across `typecheck`, `contrast` (44/44 × 3), `nightlight`, `ocr-bundle`, `smoke.mjs`, and **all 25 DOM suites (0 fail)** |
| 4 | **Auditfix (Chromium)** | `TZ=America/Chicago node test/dom/auditfix.mjs` | **PASS** (exit 0) | **194 pass, 0 fail** (`AUDITFIX OK`) |
| 5 | **Polish (Chromium)** | `node test/dom/polish.mjs` | **PASS** (exit 0) | **295 pass, 0 fail** (`POLISH OK`) |
| 6 | **Layout (Chromium)** | `node test/dom/layout.mjs` | **PASS** (exit 0) | **468 pass, 0 fail** (`LAYOUT OK`) |
| 7 | **Revisions** | `esbuild test/dom/revisions.mjs` + `TZ=America/Chicago node dist-test/dom-revisions.mjs` | **PASS** (exit 0) | **89 pass, 0 fail** (`revisions: 89/89 pins pass`) |
| 8 | **Gemini** | `esbuild test/dom/gemini.mjs` + `node dist-test/dom-gemini.mjs` (both Chicago & UTC) | **PASS** (exit 0) | **20 pass, 0 fail** in `America/Chicago` AND **20 pass, 0 fail** in `UTC` (`gemini lane: 20/20 pass`) |

---

## 5. Test Pin Additions / Updates

No existing pins broke or had to be weakened. Two regression pins were **added** to lock both Round 2 fixes permanently:

| Test File | Pin Added & Reason |
| --- | --- |
| `web/test/smoke.mjs` | 1. **Terms §6 ¶2 pin (~line 6355):** Asserts Settings → About contains `LICENSORS, AND AFFILIATES FOR ALL CLAIMS`, does NOT contain `LICENSORS, OR AFFILIATES FOR ALL CLAIMS`, and retains `LICENSORS, OR AFFILIATES BE LIABLE` in §6 ¶1.<br>2. **`legalfix2` F-07 block (~lines 7470–7596):** Pins Scenarios B, C, D, and multi-day past-day preservation across `evaluateLive`, SSR Now Dial/Meters, SSR Now Timeline (both out-of-break and mid-shift limits modes), SSR WhySheet, `previewExceptionClock` (16h & Adverse), `shareText` + `driveAgainAt`, `evaluateMilesLeft`, and `planRollout` (runs in both UTC and America/Chicago). |
| `web/test/dom/revisions.mjs` | **D1 pin (~lines 665–666):** Added assertions verifying About Terms of Use contains `LICENSORS, AND AFFILIATES FOR ALL CLAIMS` and omits `LICENSORS, OR AFFILIATES FOR ALL CLAIMS` (as requested in Opus FIX-FIRST #1). |
