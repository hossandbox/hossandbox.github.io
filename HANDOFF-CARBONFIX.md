# HANDOFF — CARBONFIX Patch for Clock 14

- **Builder:** Neon
- **Workspace:** `/home/lae/hos-build/work-carbonfix` (fresh copy of live `work-legalfix`, prior `dist` stamp `2026-12-03 10:41` UTC)
- **Source of truth:** `/home/lae/hos-build/VERIFY-CARBON.md` Section 3 (`CONFIRMED-FIX-LIST`)
- **Final `web/dist` stamp:** `2026-12-03 15:36` UTC (`built 2026-12-03 15:36`)
- **Hard rules verified:**
  - `localStorage` keys untouched (`hos-sandbox-v1`, `hos-sandbox-v1-backup`, `hos-sandbox-v1-sim`, `hos-sandbox-undo-v1`); new persisted state additive-only (`State.admittedPlanRuns?: Record<string, string>`).
  - Every time-of-day entry uses shared `ClockPick` (no plain `<input type="time">` added).
  - Copy never names the owner or his employer; no officer/inspection proof mode.
  - All suites run sequentially in the foreground.

---

## 1. Two-Part Structure & Exact Files Touched

The patch is structured in two cleanly separable parts so Part B (engine) can be reverted independently without disturbing Part A (web).

### PART A — Web Fixes (`engine/` byte-identical throughout Part A)
- **Engine aggregate SHA-256 before Part A & after Part A:**
  `0949296e6d02b6ce368e33e02e194426ef2b10c58fc4afc7c191f0fc6797208d` (**BYTE-IDENTICAL**)
- **Source files touched in Part A (14 files):**
  1. `web/src/store.ts` (A1, A2, A6, A7, A8, A13)
  2. `web/src/rescue.ts` (A2)
  3. `web/src/stack.ts` (A2)
  4. `web/src/week.ts` (A2 defensive)
  5. `web/src/flip.ts` (A2 defensive)
  6. `web/src/miles.ts` (A3a, A3c)
  7. `web/src/motel.ts` (A4, A2 via Motel)
  8. `web/src/recap.ts` (A5)
  9. `web/src/price-ui.tsx` (A7, A9)
  10. `web/src/plain-rules-ui.tsx` (A11)
  11. `web/src/driver-ui.tsx` (A14)
  12. `web/src/app.tsx` (A2, A3b, A4, A7, A8, A10, A11, A13)
  13. `web/public/sw.js` (A12)
  14. `web/public/index.html` (A13)
- **Web test files touched for Part A regression pins & re-aims (3 files):**
  1. `web/test/smoke.mjs` (new CARBONFIX pins for BUG-01, BUG-02, BUG-04, BUG-05, BUG-06, BUG-07a, BUG-09; BUG-14 boot-script re-aim for navy-intro `theme-color`)
  2. `web/test/dom/price.mjs` (new pins P20 for BUG-08 and P21 for BUG-10)
  3. `web/test/dom/auditfix.mjs` (re-aimed P4 line 266 for BUG-14 `"under More"` → `"under Settings"`)

### PART B — Engine Fixes (owner-authorized; full engine protocol)
- **Engine files touched in Part B (2 files):**
  1. `engine/src/trip.ts` (B1/BUG-03, B2/BUG-07b, B3/BUG-07c, B4/BUG-02 mid-plan remainder)
  2. `engine/test/tripstrategies.test.ts` (fail-before/pass-after pins for B1, B2, B3, B4)
- **Web test files updated strictly for the post-Part-B engine aggregate hash (4 files — drop these 4 hash updates if Part B is ever reverted):**
  1. `web/test/dom/nopin.mjs:81`
  2. `web/test/dom/eldcopy.mjs:104`
  3. `web/test/dom/landscape.mjs:103`
  4. `web/test/dom/startup.mjs:85`
- **Engine aggregate SHA-256 (`find engine -type f -not -path '*/node_modules/*' | sort | xargs sha256sum | sha256sum`):**
  - **BEFORE Part B:** `0949296e6d02b6ce368e33e02e194426ef2b10c58fc4afc7c191f0fc6797208d`
  - **AFTER Part B:** `f30817428ba143aa188af081a52de7dce55f61d1e104c4d6ef378411e146163b`

---

## 2. Per-Bug Changes (`file:line`)

### Part A — Web Fixes

- **A1 / BUG-01 (`web/src/store.ts:2595-2620`)**: Updated `isCurrentShiftExtendedPast14(ev)` so that when the driver is currently in `OFF`/`SB` (or a trailing unlogged gap after release), elapsed shift duration is measured from `shiftStart` to the last on-duty (`D`/`ON`) minute (`lastOnDutyEnd - sh.shiftStart`), not `ev.asOf - sh.shiftStart`. Active `D`/`ON` segments still measure `ev.asOf - sh.shiftStart`.
- **A2 / BUG-02 (`web/src/store.ts:2633-2637, 3034-3036, 3086-3089`; `web/src/app.tsx:12362, 12476, 12754`; `web/src/rescue.ts:30, 346-365, 507-510, 703-706, 1117-1126`; `web/src/stack.ts:39, 530-550, 1534-1548`; defensive `web/src/week.ts:48, 2740-2748` and `web/src/flip.ts:35, 849-853`)**:
  - Added single shared helper `plannerConfig(segs, now, cfg, precomputedEv?)` in `store.ts` returning `{ ...cfg, shortHaul: false }` whenever `cfg.shortHaul` is set and the current shift is not short-haul-exempt per `evaluateLive`.
  - Applied across `defaultApptTime`, `LoadTab`, `TripTab`, `latestLegalDeparture`, `smallestRestFix`, `rescue` (`simulateRescue`, `evaluateSplitPairing`, `evaluateCompletingPendingLeg`, plus `evaluateLive` + `isCurrentShiftShortHaulExempt` inside `buildDrivingSegmentsWithBreak`), `stack` (`evaluateStackChain` + `buildDrivingWithBreak`), and defensively in `week.ts` (`synthesizeWeek`) and `flip.ts` (`planFlipBridges`).
- **A3 / BUG-04 (`web/src/miles.ts:284-288, 299-336, 489-555, 651-659`; `web/src/app.tsx:10913-10916, 11044-11046`)**:
  - **(a)** In `runDayByDaySimulation`, allowed shifts starting before a carrier-day boundary (including day 0) to run overnight into the next carrier day up to `min(sliceStart + shiftWindowRem, nextFrame.end, cutoffMinute)`, computing combined cycle capacity across the boundary and charging `buckets[idx]` and `buckets[idx + 1]` per carrier day while preserving the 10-hour inter-shift rest gate.
  - **(b)** Disclosed the continuous-30m-block assumption in `MilesTab` copy (both in the overhead section and under the tank summary when `!s.config.shortHaul && res.overheadMinutes >= 30`).
  - **(c)** Added `Number.isFinite` guards before `localToMinute` in `resolveCutoffMinute`, `formatCutoffHM`, and `evaluateMilesLeft` so `NaN`/`Infinity` `cutoffDow`/`cutoffHour`/`cutoffMinuteOfHour` fall back to safe defaults with zero `RangeError` throws.
- **A4 / BUG-05 (`web/src/motel.ts:18, 315-399`; `web/src/app.tsx:9525-9532`)**:
  - Kept any already-active `existingSixteenKey` in `evBase` (`evaluateLive` instead of stripping the active key), derived `bigDayRequested = input.bigDay || existingSixteenKey !== null`, and computed `shortHaulExempt = !!cfg.shortHaul && !bigDayApplied && isCurrentShiftShortHaulExempt(activeEv)`.
  - Seeded `MotelTab`'s initial `bigDay` state from `evaluateLive(...).shift.exceptionKeys.sixteen !== null` (still defaults to `false` when no 16-hr exception is active on the current shift).
- **A5 / BUG-06 (`web/src/recap.ts:465-507, 548-550`)**:
  - Enforced `shiftStart = lastShiftEnd !== null ? Math.max(wallStart, lastShiftEnd + LIMITS.RESET) : wallStart` (tracking `lastShiftEnd` across planned shifts) and clamped `plannedLeg2` / `runLeg(dayIdx + 1, Math.max(shiftStart, nextFrame.start), shiftEnd)`, ensuring `>= 600m` (10h) off-duty rest across DST spring-forward days.
- **A6 / BUG-07a (`web/src/store.ts:422-430, 2650-2667`)**:
  - `sanitizeConfig` deduplicates `adverseShifts` / `sixteenHourShifts` and drops any key present in `adverseShifts` from `sixteenHourShifts` (mirroring `toggleException`).
  - Added an evaluation-time guard in `evaluateLive`: if differing numeric keys in `adverseShifts` and `sixteenHourShifts` resolve to the same shift, strips the conflicting `sixteen` key(s) and re-evaluates so no shift stacks past 16h.
- **A7 / BUG-08 (`web/src/store.ts:65, 408, 696-704, 862, 1196-1240, 1986`; `web/src/price-ui.tsx:31-73`; `web/src/app.tsx:14474`)**:
  - Added additive `admittedPlanRuns?: Record<string, string>` to `State` (sanitized in `parseSavedObj`, cloned in `extractDriverData`, cleared in `applyImportedState` and `eraseAll`).
  - Passed `tool={displayedTool.tool}` into `PlanAccess`, read it via context in `usePlanRun`, initialized `published` from `getState().admittedPlanRuns?.[tool]`, and persisted `{ tool, fingerprint }` atomically inside `completePlanRun`. Reopening any of the 11 gated tools unchanged keeps the result visible and `runs=1`.
- **A8 / BUG-09 (`web/src/store.ts:1286-1312`; `web/src/app.tsx:1303-1312, 1361-1406, 13447, 14209`)**:
  - Added `mph`, `trip`, `split`, `loadCheck`, `activeDriveOdo`, `odometerSamples`, and `mphBeforeOdo` to `snapshotSimRecord` and restored them (sanitized) in `useRealClock` (also clearing `odoPromptNow`).
  - Reworded the Testing card (`app.tsx:13447`) and simulated-clock banner (`app.tsx:14209`) to clarify that log and draft changes are thrown away while Plan trial runs still count. Trial charging behavior under sim is intentionally unchanged (pinned by `price.mjs` P1/P11).
- **A9 / BUG-10 (`web/src/price-ui.tsx:34-46`)**:
  - In `PlanAccess`, when `locked && admittedHere` (`completed || Boolean(savedResult)`), suppressed the top locked `Back to Plan` + `PlanPriceStatus` header and rendered `<PlanPriceStatus s={s} />` below `children` instead. Result: exactly one Back button (`Plan`) above the admitted result after run #10.
- **A10 / BUG-11 (`web/src/app.tsx:840-842, 13293-13344, 13508-13540, 14385`)**:
  - **(a)** In `importJson` (`commitImport`), cleared `SIM_KEY`, cleared `odoPromptNow`, and set `nowOverride: null` as part of committing the import so "Use real clock" cannot overwrite an imported backup with a pre-sim snapshot.
  - **(b)** Replaced native `confirm()` in `importJson` with the app's own `ConfirmSheet` (`kind: 'confirm', what: 'import'`).
  - **(c)** Updated `eraseAll` to also clear `activeDriveOdo: null`, `admittedPlanRuns: undefined`, and `setOdoPrompt(null)`.
- **A11 / BUG-12 (`web/src/plain-rules-ui.tsx:9, 39`; `web/src/app.tsx:5998-6044, 9961, 10152, 14170-14184, 14483-14496`)**:
  - `fromNow` in `backNav` now evaluates `planReturn === 'now'` for `load`, `recap`, and `legal` in addition to `plainrules` and `split`. (`history` was intentionally not touched — verified FALSE in `VERIFY-CARBON.md`.)
  - `PlainRules` passes `(tool, id)` to `onTry`; `app.tsx` maps `adverse`/`personal-conveyance`/`yard-move`/`sixteen-hour` to `LegalItemId`, opens `LegalTab` preselected on that item, and preserves `planReturn` + tracks `legalReturnToPlainRules`.
  - `backNav` `goTo` honours `rolloutReturnToMyWeek`, `rescueReturnToMyWeek`, and `legalReturnToPlainRules` for hardware Back.
- **A12 / BUG-13 (`web/public/sw.js:1-66`)**:
  - Wrapped `fetch` in a 5000ms `AbortController` timeout (`fetchWithTimeout`) falling back to cache on hang.
  - Added `!r.redirected`, response-origin (`resSameOrigin`), and `contentTypeMatches` guards before `cache.put`.
  - Routed `/ocr/*` requests to a separate unversioned cache (`clock14-ocr-v1`) excluded from `activate` pruning so deploys no longer wipe offline OCR assets.
- **A13 / BUG-14 (`web/src/app.tsx:12684, 12776, 13598, 13813-13821, 14209`; `web/src/store.ts:3186-3197`; `web/public/index.html:44-57`)**:
  - Fixed all four user-visible `"More"` references to `"Settings"` (`LoadTab` speed note, `TripTab` speed note, `SpeakAskDialog`, and simulated-clock banner).
  - Kept `meta[name="theme-color"]` at `#06112e` during the navy launch intro (both in `index.html` pre-paint when `prefers-reduced-motion: reduce` is false and in `App`'s `showIntro` effect via `applyTheme(..., '#06112e')`), switching to the active theme color as soon as the intro ends.
  - Dropped the two eager `<link rel="preload" as="image" href="./splash-*.webp">` tags from `index.html` (preserving `apple-touch-startup-image` and `sw.js` offline precache).
- **A14 / BUG-15 (`web/src/driver-ui.tsx:67, 118`)**:
  - `Effective Date` → `December 3, 2026`.
  - Governing state → `Minnesota`.
  - Verified both appear in `web/dist/app.js` and zero `[Insert ...]` placeholders remain.
  - `BUG_REPORT_EMAIL` at `web/src/app.tsx:408` intentionally left unchanged (explicitly out of scope per instructions).

### Part B — Engine Fixes

- **B1 / BUG-03 (`engine/src/trip.ts:144-184`)**:
  - Computed `canPairSplit` (requires `restStrategy === 'split'`, `pendingSplitLeg !== null`, not FAQ-22 reset-as-first-leg when driving limit binds, and `lastRestLen < LIMITS.SPLIT_MIN_SHORT` so an already-opened split rest never loops or pairs with itself).
  - When `ev.binding === 'BREAK_30'` with `ev.shift.windowRemaining <= LIMITS.BREAK_LEN` and `canPairSplit`, skips the separate 30m OFF break so the `>= 7h SB` (or `>= 2h OFF`) split leg starts immediately (satisfying both §395.3(a)(3)(ii) and §395.1(g)(1)(ii)).
  - Runs `canPairSplit` before the `lastRestLen > 0` extend-to-10h top-up.
- **B2 / BUG-07b (`engine/src/trip.ts:201`)**: Changed `if (stopIdx < stops.length && ...)` to `while (stopIdx < stops.length && ...)` so multiple stops at the destination mile are all emitted.
- **B3 / BUG-07c (`engine/src/trip.ts:208, 287-295`)**: Changed `bindingName(b, ev)` to format `${ev.shift.limits.drive / 60}-hour driving limit`, `${ev.shift.limits.window / 60}-hour window`, and `${ev.cycle.limit / 60}-hour cycle` from the shift's effective limits.
- **B4 / BUG-02 mid-plan remainder (`engine/src/trip.ts:127-138`)**: Inside `planTrip`'s step loop, when `ev.config.shortHaul` is set and the active shift has crossed hour 14 (`sh.limits.window > LIMITS.WINDOW` or `!isFresh && (t - sh.shiftStart > LIMITS.WINDOW || sh.chain.length > 0)`), re-evaluates that step with `shortHaul: false` so plans crossing hour 14 mid-plan on a split enforce the 30-minute break cleanly without touching `evaluate()` or the 100k-scenario baseline.

---

## 3. Probe Before / After Evidence

All probes were run in `TZ=America/Chicago`. Before values are quoted from `/home/lae/hos-build/carbon-probes/out/*.txt`; after values are verbatim from re-running the identical scenarios against `/home/lae/hos-build/work-carbonfix`.

| Probe / Bug | Before (`work-legalfix`) | After (`work-carbonfix`) |
|---|---|---|
| **`p01` (BUG-01)** | `OFF 241m (shift+841m): ext14=true ... viols(live)=BREAK_30@510/60` | `OFF 241m (shift+841m): ext14=false ... viols(live)=0 breakRem=Infinity binding=WINDOW_14` (0 violations at 241m, 300m, 594m, 600m) |
| **`p02` / `p02b` (BUG-02, `bigday` & `adverse`)** | `planTripAll`: `arrival=+120m steps=D120 \| BREAK_30 viols=1 (120m)`<br>`rescue.roll_now`: `makesIt=true finish=+120m \| BREAK_30 viols=1 (120m)`<br>`stack`: `ALL 2 STOPS LEGAL ... \| BREAK_30 viols=1 (120m)`<br>`motel(bigDay=false)`: `shortHaulExempt=true enRouteBreakIfRollNow=0` | `planTripAll(plannerConfig)`: `arrival=+150m steps=OFF30 D120 \| BREAK_30 viols=0 nonDrive>=30m blocks=1`<br>`rescue.roll_now`: `makesIt=false finish=+150m \| BREAK_30 viols=0 nonDrive>=30m blocks=1`<br>`stack`: `finishes Mon 18:30 ... \| BREAK_30 viols=0 nonDrive>=30m blocks=3`<br>`motel(bigDay=false)`: `shortHaulExempt=false enRouteBreakIfRollNow=30` (both `bigday` & `adverse`; `none` control stays exempt) |
| **`p03b` (BUG-03 / B1)** | 3h leg / 30m left: `split: arrival=+780m [OFF30 OFF570 D180] faster=same`<br>2h leg / 30m left: `split: arrival=+780m [OFF30 OFF570 D180] faster=same`<br>3h leg / 15m left: `split: arrival=+780m [OFF30 OFF570 D180] faster=same` | 3h leg / 30m left: `split: feasible=true arrival=+600m [SB420 D180] viols=0 faster=split`<br>2h leg / 30m left: `split: feasible=true arrival=+660m [SB480 D180] viols=0 faster=split`<br>3h leg / 15m left: `split: feasible=true arrival=+600m [SB420 D180] viols=0 faster=split`<br>Control (60m left): `split: +630m [OFF30 D30 SB420 D150] viols=0 faster=split` |
| **`p04` (BUG-04a, c)** | `(a) overhead=30: maxLegalMiles=248 (Thu wall=300 drive=270 \| Fri wall=0)`<br>`(c) 5,NaN,0` & `5,8,NaN` → `THROWS RangeError: Invalid time value` | `(a) overhead=0/30/60: maxLegalMiles=605 (Thu wall=780 drive=660 \| Fri wall=0)` — matches `planTrip reset10 = 605`<br>`(c) NaN/Infinity`: zero throws (`cutoff=2220/1680/839/2220`, valid `MilesPlanResult`) |
| **`p0506` (BUG-05)** | `motel(bigDay=false)`: `status=passed sign=stop verdict="CUTOFF PASSED" cutoff=-75m windowLimit=840` | `motel(bigDay=false)`: `status=ready sign=go verdict="CAN MAKE IT BACK" cutoff=45m from now windowLimit=960 headline="Must roll by 21:00 — 45m of wait left"` (both `shortHaul=false` and `true`) |
| **`p0506` (BUG-06)** | `2027-03-13 06:00 -> 20:00 gapToNext=540 <-- <10h OFF`; `21:00 start gapToNext=540` | `2027-03-13 06:00 -> 20:00 gapToNext=600`, `Sun Mar 14 07:00 -> 21:00 gapToNext=600`; `21:00 start`: `Sun Mar 14 22:00 -> Mon 12:00`, every `gapToNext=600` |
| **`p07` (BUG-07a, b, c)** | `(a) adverse=[29934000] sixteen=[29934000]`, `window limit 1080`<br>`(b) steps: Drive 110 mi \| Receiver A \| warnings: []`<br>`(c) ... (14-hour window) ... (11-hour driving limit)` | `(a) adverse=[29934000] sixteen=[]`, `window limit 960 drive limit 780` (same for differing keys `T0` vs `T0+15`)<br>`(b) steps: Drive 110 mi \| Receiver A \| Receiver B \| warnings: []`<br>`(c) ... (16-hour window) ... (13-hour driving limit)` |
| **`p08` (BUG-08)** | 10 of 11 gated tools: `reopened unchanged: visible=false runBtn=enabled \| after re-run: runs=2` | All 11 gated tools: `reopened unchanged: visible=true runBtn=disabled:Plan ready` (`none` for `load`) `\| after re-run: runs=1` |
| **`p0911` (BUG-09, BUG-11c)** | `mph=61 (was 55) trip.miles=777 (was 500) split.drive=123 loadCheck.miles=999 mphBeforeOdo=55 activeDriveOdo={...}` | `mph=55 (was 55) trip.miles=500 (was 500) split.drive=180 (was 180) loadCheck.miles=400 (was 400) mphBeforeOdo=null activeDriveOdo=null odometerSamples=[]`<br>`after eraseAll: activeDriveOdo=null odoPromptNow=null` |
| **`p10b` (BUG-10)** | `before #10: locked=true back-like buttons=2: [back\|] "Back to Plan" ; [back\|] "Plan"` + `"Unlock Plan"` above result | `before #10: locked=true visibleResult=true back-like buttons=1: [back\|] "Plan"` (upsell rendered below result) |
| **`p12` (BUG-12)** | `after click: tab=plan planReturn=plan`, `headings: ["Can I Legally Use It?"]`, `legal back: Plan` → lands on `plan` | `after click: tab=plan planReturn=now legalOpen=true`, `headings: ["Personal Conveyance (PC)"]`, `mentions Personal conveyance: true \| mentions Adverse: false`, 1st Back (`All checks`) → `planReturn=now`, 2nd Back (`Plain Rules`) → `tab=plainrules planReturn=now` |

---

## 4. Engine Verification Protocol Results

1. **Fail-before / pass-after pins (`engine/test/tripstrategies.test.ts`):**
   - **Before editing `engine/src/trip.ts`:** `108 pass, 4 fail` — exact expected failures on B1 (`780 !== 600`), B2 (`Receiver B` dropped), B3 (`14-hour window` / `11-hour driving limit` under Adverse), and B4 (missing 30-min break after mid-plan split past hour 14).
   - **After editing `engine/src/trip.ts`:** `112 pass, 0 fail` (`cd engine && npm test`, 0 failures).
2. **100,000-scenario sweep (`node engine/test/carrier-day-sweep.ts`):**
   - `PASS 1 (baseline vs new dayStartMinute=0/absent): 100000 scenarios (50000 explicit 0, 50000 omitted), mismatches=0, elapsed=459.19s`
   - `PASS 2 (dayStartMinute 1..59 consistency): 25000 scenarios, 0 failures, dayLengths={23h:1220, 24h:190062, 25h:1292}, dstGapResolutions=50, elapsed=59.78s`
3. **Engine aggregate SHA-256:**
   - Before: `0949296e6d02b6ce368e33e02e194426ef2b10c58fc4afc7c191f0fc6797208d`
   - After: `f30817428ba143aa188af081a52de7dce55f61d1e104c4d6ef378411e146163b`

---

## 5. Full Local Suite Results (Sequential, Foreground)

Browser suites ran against `web/dist` with `HOS_BROWSER=/usr/bin/chromium`, `HOS_PLAYWRIGHT=/home/lae/.hermes/hermes-agent`, and a workspace-local `TMPDIR` (avoiding the pre-existing `/tmp` disk quota).

| Suite | `TZ=America/Chicago` | `TZ=UTC` | Notes |
|---|---|---|---|
| `engine` (`npm test`) | **112/112 PASS** | — | TZ-independent; +4 new B1–B4 pins |
| `engine` 100k sweep | **100k + 25k PASS** (0 mismatches) | — | Compares against `work-stackfix3` baseline |
| `web` `npm run build` | **PASS** (`2026-12-03 15:36` UTC) | **PASS** | `tsc --noEmit` + `build.mjs` clean |
| `web` `npm run smoke` (`typecheck`, `contrast`, `nightlight`, `ocr-bundle`, `smoke.mjs`, all 25 `dom` suites incl. `price` 21/21, `drivers-relaunch` 9/9, `landscape` 7/7, `startup` 6/6, `eldcopy` 3/3, `planclean` 5/5) | **PASS (0 fail)** | **PASS (0 fail)** | Includes new CARBONFIX pins in `smoke.mjs` and `price.mjs` (P20, P21) |
| `auditfix` (Chromium) | **194/194 PASS** (`AUDITFIX OK`) | N/A (lane exits 2 by design unless `TZ=America/Chicago`, `auditfix.mjs:21`) | P4 line 266 re-aimed for BUG-14 `"under Settings"` |
| `polish` (Chromium) | **295/295 PASS** (`POLISH OK`) | **295/295 PASS** (`POLISH OK`) | 0 failures in both TZs |
| `layout` (Chromium) | **468/468 PASS** (`LAYOUT OK`) | **468/468 PASS** (`LAYOUT OK`) | 0 failures in both TZs |
| `revisions` (DOM) | **89/89 PASS** | **88/89** (pre-existing `W2` fixture) | See §6 below |
| `gemini` (DOM) | **20/20 PASS** | **20/20 PASS** | 0 failures in both TZs |

---

## 6. Remaining Items & Notes (Stated Plainly)

1. **`BUG_REPORT_EMAIL` (`web/src/app.tsx:408`)**: Intentionally untouched per instructions — the dedicated support account does not exist yet and is tracked separately.
2. **`revisions.mjs` `W2` under `TZ=UTC`**: Passes `89/89` in `TZ=America/Chicago`, fails 1 pin (`W2`) in `TZ=UTC` (`88/89`) due to a pre-existing local-time fixture (`new Date(2026, 10, 10, 14, 14, 5)` at `revisions.mjs:17` evaluates as `08:14 CST` when host TZ is `UTC`, placing part of the day's 9h driving segment in the future). Unrelated to CARBONFIX.
3. **`auditfix.mjs` under `TZ=UTC`**: `auditfix.mjs:21` explicitly exits with code 2 when `TZ !== 'America/Chicago'` because its seeded dates compare Chicago wall-clock strings. Passed `194/194` in `TZ=America/Chicago`.
4. **`applyImportedState` vs `importJson` (`BUG-11a`)**: `web/test/smoke.mjs:474` pins that `applyImportedState()` itself does not overwrite `cur.nowOverride` with an imported payload's `nowOverride`. The BUG-11a fix therefore clears `SIM_KEY` and sets `nowOverride: null` in `importJson` (`commitImport` in `web/src/app.tsx:13293-13314`), preserving `smoke.mjs:474` while guaranteeing no real user backup import can be overwritten by a pre-sim snapshot.
5. **Part B rollback note**: If the owner ever chooses to drop Part B, revert `engine/src/trip.ts`, `engine/test/tripstrategies.test.ts`, and the 4 `EXPECTED_ENGINE_HASH` constants in `web/test/dom/{nopin,eldcopy,landscape,startup}.mjs` back to `0949296e6d02b6ce368e33e02e194426ef2b10c58fc4afc7c191f0fc6797208d`, then rebuild `web/dist`. All Part A web fixes remain intact and independent.
