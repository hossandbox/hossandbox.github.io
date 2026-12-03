# HANDOFF — CARBONFIXFIX (Clock 14 carbonfix Fix Round)

- **Builder:** Neon
- **Tree edited in place:** `/home/lae/hos-build/work-carbonfix`
- **Baseline for reverted behavior:** `/home/lae/hos-build/work-legalfix`
- **Trigger:** Opus review (`REVIEW-CARBONFIX-OPUS.md`, Part A FIX-FIRST finding) — revert the two out-of-spec defensive `plannerConfig` hunks in `web/src/week.ts` and `web/src/flip.ts` (and their unused `plannerConfig` imports).
- **Final `web/dist` build stamp:** `built 2026-12-03 19:49` (UTC)
- **Engine aggregate SHA-256 (`find engine -type f -not -path '*/node_modules/*' | sort | xargs sha256sum | sha256sum`):**
  `f30817428ba143aa188af081a52de7dce55f61d1e104c4d6ef378411e146163b` (**UNTOUCHED**)
- **Suite pins re-aimed:** None — 0 pins failed after the revert.
- **Hard rules:** Unchanged and intact (localStorage keys untouched, additive-only persisted state, shared `ClockPick`, no owner/employer names, `BUG_REPORT_EMAIL` unchanged).

---

## 1. Exact Diff of the Revert

Only two source files were edited: `web/src/week.ts` and `web/src/flip.ts`. After the revert, `diff -u` against `/home/lae/hos-build/work-legalfix` confirmed both files are **byte-identical** to `work-legalfix`.

All confirmed `plannerConfig` call sites remain intact (`web/src/store.ts:2633, 3034, 3086`, `web/src/app.tsx:12357, 12473, 12748`, `web/src/rescue.ts:508, 703, 1121`, `web/src/stack.ts:1545`, plus `web/src/motel.ts`).

### `web/src/week.ts` (lines 45–50, 2737–2749 pre-revert → lines 45–49, 2736–2747 post-revert)

```diff
--- a/web/src/week.ts
+++ b/web/src/week.ts
@@ -45,7 +45,6 @@ import {
   dur,
   isValidTimeZone,
   meaningfulGaps,
-  plannerConfig,
   zoneShort,
   type HistoryBasis,
   type WeekHomeTarget,
@@ -2737,15 +2736,14 @@ export function synthesizeWeek(input: WeekSynthesisInput): WeekSynthesisResult {
 export function synthesizeWeek(input: WeekSynthesisInput): WeekSynthesisResult {
   synthesisCallCount++;
   const { now } = input;
-  const rawConfig = safeRulesConfig(input.config);
-  const homeTz = isValidTimeZone(rawConfig.timeZone) ? rawConfig.timeZone : 'UTC';
+  const config = safeRulesConfig(input.config);
+  const homeTz = isValidTimeZone(config.timeZone) ? config.timeZone : 'UTC';
   const homeZoneName = zoneShort(homeTz);
-  const boundaryWord = dayStartWord(rawConfig);
-  const { limit: cycleLimit, windowDays: cycleWindowDays } = cycleParamsOf(rawConfig);
+  const boundaryWord = dayStartWord(config);
+  const { limit: cycleLimit, windowDays: cycleWindowDays } = cycleParamsOf(config);
   const baseMph = clampWeekMph(input.mph);
   const logged = input.segments.filter((s) => !s.tentative);
-  const prunedLogged = pruneHistory(logged, now, rawConfig);
-  const config = plannerConfig(prunedLogged, now, rawConfig);
+  const prunedLogged = pruneHistory(logged, now, config);
```

### `web/src/flip.ts` (lines 35, 849–854 pre-revert → lines 35, 849–852 post-revert)

```diff
--- a/web/src/flip.ts
+++ b/web/src/flip.ts
@@ -32,7 +32,7 @@ import {
   normalize,
   restPeriods,
 } from '../../engine/src/index.ts';
-import { isValidTimeZone, plannerConfig, zoneShort } from './store.ts';
+import { isValidTimeZone, zoneShort } from './store.ts';
 import { dayStartWord, safeRulesConfig } from './carrierday.ts';
 
 export const FLIP_STANDING_LINE =
@@ -847,9 +847,7 @@ function buildOptionC(
 /* ---------- main planner entry point ---------- */
 
 export function planFlipBridges(input: FlipInput): FlipPlanResult {
-  const rawCfg = safeRulesConfig(input.config);
-  const loggedSegs = input.segments.filter((s) => !s.tentative);
-  const cfg = plannerConfig(loggedSegs, input.now, rawCfg);
+  const cfg = safeRulesConfig(input.config);
   const homeTimeZone = isValidTimeZone(cfg.timeZone) ? cfg.timeZone : 'UTC';
   const homeZoneName = zoneShort(homeTimeZone);
   const targetHour = Math.max(0, Math.min(23, Math.trunc(input.targetHour)));
```

---

## 2. Probe `p02b` Before / After (`TZ=America/Chicago`)

### Flip option A (`SCENARIO bigday`)

- **Before revert (carbonfix pre-fix, `carbonfix-review-scratch/probes/out/p02b.txt`):**
  ```
   flip.optionA(extended): driveLeg= clocks.driveNow=480 binding=BREAK_30 | BREAK_30(after now) viols=0
  ```
- **After revert (carbonfix post-fix — matches `work-legalfix`):**
  ```
   flip.optionA(extended): driveLeg= clocks.driveNow=660 binding=DRIVE_11 | BREAK_30(after now) viols=0
  ```

### Full `p02b` (`bigday`) output after revert (all other lines unchanged vs carbonfix after-state)

```
SCENARIO bigday
stack: status=legal firstBreakIndex=null headline="ALL 2 STOPS LEGAL — finishes Mon 18:30 with 0m drive / 3h 30m left on your 16." | BREAK_30(after now) viols=0
motel(bigDay=false): status=ready cutoff=+360 shortHaulExempt=false enRouteBreakIfRollNow=30 headline="Must roll by 20:00 — 6h 00m of wait left"
motel(bigDay=true): status=ready cutoff=+360 shortHaulExempt=false enRouteBreakIfRollNow=30 headline="Must roll by 20:00 — 6h 00m of wait left"
 flip.optionA(extended): driveLeg= clocks.driveNow=660 binding=DRIVE_11 | BREAK_30(after now) viols=0
 flip.optionB: null
 flip.optionC: null
 week.recaps: rollOut=+600m arrival=+720m violations=0 legal=true | BREAK_30(after now) viols=0
 week.reset34: rollOut=+2040m arrival=+2160m violations=0 legal=true | BREAK_30(after now) viols=0
 week driveRemainingNow 180 verdict all_clear All 1 load fit with a 34-hr reset (68h 00m cycle left).
```

Also verified:
- `p02b` `adverse`: `flip.optionA(extended): driveLeg= clocks.driveNow=660 binding=DRIVE_11 | BREAK_30(after now) viols=0` (with `stack` and `motel` still enforcing the 30m break as required).
- `p02b` `none` control: `flip.optionA(extended): driveLeg= clocks.driveNow=660 binding=DRIVE_11 | BREAK_30(after now) viols=0`.
- `p02` `bigday` & `adverse`: every line unchanged from the carbonfix after-state (`planTripAll`, `latestLegalDeparture`, `rescue`, `stack`, `motel`).

---

## 3. Engine Hash & Build Stamp

- **Engine aggregate SHA-256:**
  `f30817428ba143aa188af081a52de7dce55f61d1e104c4d6ef378411e146163b`
  (Matches required `f30817428ba143aa188af081a52de7dce55f61d1e104c4d6ef378411e146163b`.)
- **Final `web/dist` build (`cd web && npm run build`):**
  `tsc -p tsconfig.json --noEmit` + `node build.mjs` passed cleanly (`dist/app.js 765.8kb`, **`built 2026-12-03 19:49`** UTC).

---

## 4. Suite Results Per Timezone (Sequential)

All suites were run sequentially after the `web/dist` rebuild. A scratch `TMPDIR` was used to avoid the pre-existing `/tmp` disk quota (`EDQUOT`) hit on `drivers-relaunch` and Chromium profiles; the temporary directory under `~/hos-build` was removed after the browser suites completed. Browser suites ran against `web/dist` with `HOS_BROWSER=/usr/bin/chromium` and `HOS_PLAYWRIGHT=/home/lae/.hermes/hermes-agent`.

| Suite | `TZ=America/Chicago` | `TZ=UTC` | Notes |
|---|---|---|---|
| `web` `npm run build` | **PASS** (`built 2026-12-03 19:49` UTC) | — | `typecheck` + `build.mjs` clean |
| `web` `npm run smoke` | **PASS (exit 0, 0 fail)** | **PASS (exit 0, 0 fail)** | `typecheck`, `contrast` (44/44 ×3), `nightlight`, `ocr-bundle`, `smoke.mjs` (`carbonfix: OK`), all 25 DOM suites (`rescue` 11/11, `stack` 15/15, `motel` 13/13, `legal` 15/15, `flip` 12/12, `miles` 11/11, `carrier-day` 9/9, `myweek` 20/20, `drivers` 23/23, `drivers-relaunch` 9/9, `nopin` 5/5, `landscape` 7/7, `startup` 6/6, `eldcopy` 3/3, `price` 21/21, `planclean` 5/5) |
| `auditfix` (Chromium) | **194/194 PASS** (`AUDITFIX OK`) | N/A (requires `TZ=America/Chicago`) | 0 failures |
| `polish` (Chromium) | **295/295 PASS** (`POLISH OK`) | — | 0 failures |
| `layout` (Chromium) | **468/468 PASS** (`LAYOUT OK`) | — | 0 failures (first attempt hit a transient 5s Playwright click timeout on `Dial and Plain Rules` Timeline button; immediate re-run passed 468/468) |
| `revisions` (DOM) | **89/89 PASS** | — | 0 failures |
| `gemini` (DOM) | **20/20 PASS** | — | 0 failures |
