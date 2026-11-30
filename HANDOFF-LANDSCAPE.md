# Handoff — `landscape` (`~/hos-build/work-landscape`)

**Date:** 2026-11-29 (CT)  
**Tree:** `~/hos-build/work-landscape` (copied from live `~/hos-build/work-introtrim`, main `260bd6a`, gh-pages `b014795`; `work-introtrim` and `work-nopin` untouched)  
**Scope:** Logic-bearing feature & UX batch delivering all 5 confirmed items: (1) full Landscape Rework with wide 24-hour Log centerpiece, (2) N1 midnight-sheet stale-day guard on ELD compare, (3) optional tractor mileage (odometer) prompts on Drive entry & exit tuning planning mileage calculations, (4) 3-step first-run in-app walkthrough on a virtual sample shift + simplified first screen, and (5) Erase-label wording fix (`"Erase my log"` / `"Erase your log on this phone?"`). Zero `engine/` changes, zero new `localStorage` keys, zero changes to `buildDiagnosticsSnapshot` 14-key allowlist, zero new `<input type="time">`, and zero non-ELD boundary compromises.

---

## 1. What Changed Per Item

### Item 1 — Landscape Rework (`@media (orientation: landscape) and (min-width: 600px)`)
- **Portrait unchanged:** All landscape layout rules are scoped strictly inside `@media (orientation: landscape) and (min-width: 600px)` (`web/public/styles.css`), and all structural wrappers (`.now-col-main`, `.settings-grid`, `.drive-stage`) render as `display: contents` in portrait (with `.now-col-main > *, .now-col-side > *, .hero { flex-shrink: 0; }` preserving the `D1` hero-height invariant). Portrait geometry across `412×915`, `360×740`, and `360×640` is unchanged (all 425 portrait layout checks + 295 polish checks pass).
- **Wide 24-hour Log graph centerpiece (`web/src/app.tsx`, `web/public/styles.css`):**
  - Added reactive `useIsLandscape()` hook and `wide?: boolean` prop on `<Grid />`.
  - In portrait (`wide === false`), `<Grid />` keeps exact `viewBox="0 0 360 102"` and 6-hour labels (`M, 6, N, 18, M`).
  - In landscape (`wide === true`), `<Grid />` renders a panoramic `viewBox="0 0 760 134"` 24-hour RODS instrument (`data-grid-wide="1"`) with 2-hour ruler labels (`M, 2, 4, 6, 8, 10, N, 14, 16, 18, 20, 22, M`), crisp half-hour tick hairlines, and 7px duty strokes.
  - `.page.page-log > .log-pin` uses a compact 2-column header grid (`.daynav` + `.log-scratchpad-note` on row 1, full-width `.log-graph-card` centerpiece spanning row 2; `.log-pin` still begins directly with `.daynav`). The lower `.log-scroll` deck uses a 2-column grid (Entries on left, ELD compare & Violations on right). On short landscape phone viewports (`max-height: 540px`, e.g., `844×390`, `915×412`), `.page.page-log` scrolls smoothly as one cohesive deck so the wide 24-hour graph leads on open while entries remain spacious. The 280ms horizontal Log slide animation, per-day ELD compare, and swipe-to-Now keep working in both orientations.
- **Now / Plan / More / Driving reflow (`web/src/app.tsx`, `web/public/styles.css`):**
  - **Now (`page-now`):** 2-column cab cockpit grid (`.now-col-main` on left with Hero clocks/meters/levers/odometer prompt; `.now-col-side` on right with ELD refresh, Last 24h wide grid, and Shift actions) above a sleek single-row horizontal status dock (`4 statuses + PC/yard move button`).
  - **Driving View (`main.drive`):** 2-column cab glance cluster (`.drive-stage` puts Sign + Dial on left, Stop-by/reason + optional odometer entry + Undo + `"I've stopped"` on right) fitting cleanly in one landscape viewport.
  - **Plan (`page-plan`):** Balanced multi-column tool deck (3-column racks for `Right now` and `This week`, 2-up/4-up horizontal cards for `This load` and `This shift`, no stretched portrait orphan rows).
  - **More / Settings (`page-settings`):** Full-width 2-column `.settings-grid` bento layout with sticky full-width `.settings-head`.
  - **Chrome & Sheets:** Compact horizontal `.top` header and horizontal `nav.tabs` (icon + label side-by-side) reclaim vertical space; `.big-status` reflows to 4-across in landscape sheets.

### Item 2 — N1 Midnight-Sheet Fix (`web/src/app.tsx`)
- Added `dayRolled` state and `isStaleCarrierDay(refAt?)` re-check inside `DriftSheet`:
  - Re-checks the live carrier day (`carrierDayStart(liveNow, safeRulesConfig(cur.config))`) at the moment `"Add the missing driving"` is clicked (checking both `dayWindow.start` and `found.at`), and also when `Compare` is clicked on a Log day sheet left open past rollover.
  - If the carrier day has rolled over, the stale-day fill is refused and replaced with a plain on-screen explanation (`data-drift-day-rolled="1"`): *"Your carrier day rolled over. This compare sheet was opened before the new carrier day started, so no driving was added for the previous day. Close this sheet and run a fresh compare on the Log if you still want to check today — or compare the previous day's totals."*
- Belt-and-suspenders guard in `addDriftFill(eldLeftMin, now, day)`: when `day` is passed, verifies `day.start === carrierDayStart(liveNow, safeRulesConfig(curState.config))` and returns `null` if stale.

### Item 3 — Optional Tractor Mileage (Odometer) Prompts (`web/src/store.ts`, `web/src/app.tsx`, `web/public/styles.css`)
- **Additive persisted state (`web/src/store.ts`):**
  - Added optional `activeDriveOdo?: { odo: number; at: number } | null` and `odometerSamples?: OdometerSample[]` (capped at 20 most recent pairs) on `State`, sanitized in `parseSavedObj` (`sanitizeActiveDriveOdo`, `sanitizeOdometerSamples`). Zero new `localStorage` keys; `buildDiagnosticsSnapshot` 14-key allowlist untouched.
  - Exported pure helpers `parseOdometerInput()`, `calibratedMphFromOdometer()`, and `recordOdometerPair()`.
- **Non-blocking Drive entry & exit prompts (`web/src/app.tsx`):**
  - Entering Drive (`tapStatus` from non-`'D'` to `'D'`) raises an inline, non-blocking `<OdometerPrompt>` (`data-odometer-prompt="enter"`) in `DrivingView` (and `NowTab` when `drivingView` is off / `Details` peek). Status commits immediately — zero modal, zero blocking, zero interference with `.drive-undo` or `I've stopped`.
  - Exiting Drive (`tapStatus` from `'D'` to non-`'D'`, or `endDay` while Driving) raises the matching exit prompt (`data-odometer-prompt="exit"`) on `NowTab`.
  - Wording explicitly states the reading is optional and skip-anytime, and that planning tools get more accurate if used. Uses a plain numeric field (`type="number" inputMode="numeric"`, `data-odometer-input="1"`) — zero `<input type="time">`.
  - Skipping works in one tap (`data-odometer-skip="1"`) with zero nag loop; `Undo` clears any pending entry prompt cleanly.
- **Planning mileage calibration (`web/src/app.tsx`):**
  - A supplied `(startOdo, endOdo)` pair computes observed average speed across recorded Drive legs (`calibratedMphFromOdometer`), updates `s.mph` (clamped 40–70 mph for `LoadTab`, `TripTab`, `SplitTab` `safeHaven`, `MyWeekTab`, `RolloutTab`, `RescueTab`, `StackTab`, `MotelTab`, and Settings), and initializes `MilesTab` (`"Miles Left in My 70"`, 25–75 mph) with the calibrated speed plus a clear note (`"Tuned from tractor odometer (...)"`) while keeping default `57 mph` untouched whenever no odometer pairs are recorded.
  - Settings → Planning shows the active odometer calibration summary with a `"Reset odometer"` button.

### Item 4 — First-Run Walkthrough & Simplified First Screen (`web/src/driver-ui.tsx`, `web/src/store.ts`, `web/src/app.tsx`, `web/public/styles.css`)
- **Additive persisted state (`web/src/store.ts`):**
  - Added `walkthroughDone?: boolean` and `firstRunSimple?: boolean` on `State`.
  - Existing saves with `disclaimerAcked === true` default `walkthroughDone: true` and `firstRunSimple: false` in `parseSavedObj`, so returning drivers never see the first-run walkthrough.
  - On a **true first run** (`acknowledgeDisclaimer()` transitioning `disclaimerAcked: false → true` on an empty log), sets `nowCard: 'timeline', walkthroughDone: false, firstRunSimple: true`. Order preserved: 2.5s `LaunchIntro` (tap skips) → one-time `"Before you start"` `DisclosureModal` → First-run walkthrough.
- **Virtual Sample Shift (`buildSampleShift(now)` in `web/src/driver-ui.tsx`):**
  - Evaluates a realistic mid-shift scenario (10h OFF rest → 30m ON pre-trip → 4h 30m Driving → 30m OFF break → 30m Driving) through the real `evaluate()` engine without writing fake rows into `s.segments` (`historyBasis` stays `'fresh'`, zero fake log pollution). Clearly labeled `Sample shift — Example clocks — your ELD is the official record.` with a one-tap `"Use my clocks"` shortcut.
- **3-Step In-App Overlay Tour (`FirstRunWalkthrough` in `web/src/driver-ui.tsx`):**
  - Runs ON THE REAL APP SCREENS (`role="region"`, `data-walkthrough="1"`, under a minute):
    - **Step 1 of 3 (`Now`):** Your live clocks, at a glance (sample shift showing `6h 00m` driving left & binding limit; explicitly states ELD is the official record).
    - **Step 2 of 3 (`Now`):** Three questions to start with (highlights the simplified first screen; extra tools tucked away).
    - **Step 3 of 3 (`Log`):** Your 24-hour grid & ELD check (switches to the real Log tab with the sample shift plotted on the 24-hour grid).
  - One-tap `"Skip"` (`data-walkthrough-skip="1"`) at every step, plus `"Start my day"` (`data-walkthrough-done="1"`) on Step 3. Completing, skipping, logging a real status, or seeding from ELD sets `walkthroughDone: true` so it never repeats.
- **Simplified First Screen (`NowTab` & `PlanTab` while `firstRunSimple && fresh`):**
  - `NowTab` shows only the live clocks (`.hero`) + three starter questions (`data-first-run-questions="1"`: *"Why do I stop at [time]?"*, *"How do I use my real clocks?"*, *"Check a load or sleeper split?"*) + `<StatusDock />`, keeping `Last 24 hours`, `Shift actions`, and extra controls tucked behind `"Show all tools & shift actions"` (`data-show-all-tools="1"`). Respects the Declutter invariant (`NowTab` carries no direct `tab: 'load'` or `tab: 'split'` door).
  - `PlanTab` shows the three everyday planning questions (`Can I take this load?`, `Plan a sleeper split`, `Hours coming back`) with all extra planning tools tucked behind `"Show all planning tools"` (`data-plan-show-all="1"`).

### Item 5 — Erase-Label Wording Fix (`web/src/app.tsx`, `web/test/dom/auditfix.mjs`)
- Wording-only fix with zero change to `eraseAll()` logic or parked-profile preservation:
  - Settings → Data button: `"Erase all data"` → **`"Erase my log"`**
  - Confirm sheet title: `"Erase everything on this phone?"` → **`"Erase your log on this phone?"`**
  - Confirm sheet actions: `"Keep my data"` → **`"Keep my log"`**, `"Erase everything"` → **`"Erase my log"`**
- Updated `web/test/dom/auditfix.mjs` lines 478–493 to match the new wording.

---

## 2. Engine Hash Confirmation, Bundle Sizes & Invariants

- **Engine aggregate SHA-256** (`find engine -type f -not -path '*/node_modules/*' | sort | xargs sha256sum | sha256sum`):
  - Expected: `0949296e6d02b6ce368e33e02e194426ef2b10c58fc4afc7c191f0fc6797208d`
  - Observed: `0949296e6d02b6ce368e33e02e194426ef2b10c58fc4afc7c191f0fc6797208d` (**BYTE-IDENTICAL**)
- **Built `web/dist/` sizes:**
  - `web/dist/app.js`: **724,373 bytes** (`707.4kb` reported by esbuild; `+14,992 bytes` vs `introtrim`'s `709,381 bytes`)
  - `web/dist/styles.css`: **228,830 bytes** (`+16,121 bytes` vs `introtrim`'s `212,709 bytes`)
  - `web/dist/intro-3s.mp4`: **444,750 bytes** (`0` byte delta)
  - `web/dist/sw.js`: **1,917 bytes** (`0` byte delta)
  - `web/dist/chunk-NR6ALMJ6.js`: **17,452 bytes** (`0` byte delta)
  - `web/dist/chunk-EFKMIYNK.js`: **799 bytes** (`0` byte delta)
  - `web/dist/chunk-EUO5CCTP.js`: **410 bytes** (`0` byte delta)
- **localStorage keys:** Strictly unchanged (`hos-sandbox-v1`, `hos-sandbox-v1-backup`, `hos-sandbox-v1-sim`, `hos-sandbox-undo-v1`).
- **Diagnostics allowlist (`buildDiagnosticsSnapshot`):** Unchanged (exact 14 keys; verified by `DR19`, `NP5`, and `LS5`).
- **Clock-picker rule:** Zero new `<input type="time">`; odometer prompts use plain numeric `type="number" inputMode="numeric"`.
- **Non-ELD fence:** Zero copy anywhere claims the app is an ELD or logbook of record; walkthrough & sample shift copy explicitly state your ELD is the official record.

---

## 3. New Verification Pins & Results

### A. New DOM Suite — `web/test/dom/landscape.mjs` (`LS1`–`LS5`, wired into `npm run dom` / `npm run smoke`)

| Pin | What It Verifies | UTC | America/Chicago |
| --- | --- | --- | --- |
| **`LS1`** | Landscape wide 24-hour Log graph renders `viewBox="0 0 760 134"` with `data-grid-wide="1"`, `>= 12` 2-hour ruler labels, and `>= 23` half-hour ticks; portrait renders unchanged `viewBox="0 0 360 102"` with 5 labels; CSS landscape rules scoped under `@media (orientation: landscape) and (min-width: 600px)` | **PASS** | **PASS** |
| **`LS2`** | N1 midnight-sheet fix: (A) Log Compare opened before midnight (`23:55`), compared before midnight, crossed midnight (`00:05`), then attempted `"Add the missing driving"` → fill refused with `[data-drift-day-rolled="1"]` plain explanation, zero segments written, direct `addDriftFill` with stale `dayWindow` returns `null`; (B) opened before midnight, crossed midnight before clicking Compare → also refused cleanly with zero segments written | **PASS** | **PASS** |
| **`LS3`** | Tractor mileage prompts: (A) appears on Drive entry (`data-odometer-prompt="enter"`) and exit (`data-odometer-prompt="exit"`) with numeric input & optional/accuracy wording, skippable both times with zero blocking/nag and `s.mph` unchanged; (B) supplying `412000 → 412132` across a 120m Drive records 1 sample, updates `s.mph` (`55 → 66`), updates `Miles Left in My 70` (`1,853 → 2,013 mi`, input `66`, odometer note shown), and updates `safeHaven` range (`330 → 396 mi`) | **PASS** | **PASS** |
| **`LS4`** | First-run walkthrough: (A) fresh install → skip 2.5s intro → accept disclosure → Step 1 appears immediately on real `Now` with live Sample Shift (`6h 00m` driving left, 0 fake rows in `s.segments`), simplified 3-question screen with `Shift actions` tucked behind `[data-show-all-tools="1"]` → steps 1 → 2 → 3 (switches to real `Log` with sample shift plotted) → `"Start my day"` completes & persists `walkthroughDone: true` → `"Show all tools"` untucks full screen → cold reload never shows walkthrough again; (B) fresh install → 1-tap `Skip` on Step 1 dismisses immediately & never repeats after reload | **PASS** | **PASS** |
| **`LS5`** | Erase-label wording fix: Settings → Data shows `"Erase my log"` (no `"Erase all data"`), confirm sheet reads `"Erase your log on this phone?"` with `"Keep my log"` and `"Erase my log"`, confirming erases active log while leaving parked profile in `__drivers.profiles` **byte-identical**; confirms 4 allowed storage keys, exact 14-key diagnostics allowlist, and verbatim `engine/` SHA-256 | **PASS** | **PASS** |

### B. New Real-Chromium Landscape Pins — `web/test/dom/layout.mjs` (`(o)`, 10 pins across `844×390` & `1024×768`)

| Viewport | Pin | Result |
| --- | --- | --- |
| **`844×390`** (phone landscape) | Now 2-column cockpit + horizontal status dock, zero overflow | **PASS** |
| **`844×390`** (phone landscape) | Log wide 24-hour RODS centerpiece (`760×134`, `width >= 600px`, `aspect > 4:1`, `>= 12` hour ticks), day arrows cycle days, zero overflow | **PASS** |
| **`844×390`** (phone landscape) | Plan multi-column tool deck (3-across `Right now` rack), zero overflow | **PASS** |
| **`844×390`** (phone landscape) | More/Settings 2-column landscape grid, zero overflow + 0 page errors | **PASS** |
| **`1024×768`** (tablet landscape) | Now 2-column cockpit + horizontal status dock, zero overflow | **PASS** |
| **`1024×768`** (tablet landscape) | Log wide 24-hour RODS centerpiece (`760×134`, `width >= 600px`, `aspect > 4:1`, `>= 12` hour ticks), day arrows cycle days, zero overflow | **PASS** |
| **`1024×768`** (tablet landscape) | Plan multi-column tool deck (3-across `Right now` rack), zero overflow | **PASS** |
| **`1024×768`** (tablet landscape) | More/Settings 2-column landscape grid, zero overflow + 0 page errors | **PASS** |

---

## 4. Full Local Verification Matrix (Sequential, Foreground)

All 8 required local lanes ran sequentially in the foreground (browser lanes with `HOS_BROWSER=/usr/bin/chromium HOS_PLAYWRIGHT=/home/lae/.hermes/hermes-agent` against `web/dist`, clock ~19:46–20:15 CT, outside the 00:00–03:00 CT seed window). Following the 5-line CSS `flex-shrink: 0` fix caught by `D1` in `auditfix`, `contrast`, `nightlight`, `ocr-bundle`, `smoke.mjs`, `landscape`, `revisions`, `gemini`, `auditfix`, `polish`, and `layout` all verified green on the final built tree.

| # | Lane | Command | Result | Notes |
| --- | --- | --- | --- | --- |
| 1 | **Build** | `npm run build` | **PASS** (exit 0) | `tsc --noEmit` clean; `dist/app.js` 724,373 B (`707.4kb`); `dist/styles.css` 228,830 B |
| 2 | **Smoke (UTC)** | `TZ=UTC npm run smoke` | **PASS** (exit 0) | `typecheck`, `contrast` (44/44 × 3 themes), `nightlight`, `ocr-bundle`, `smoke.mjs`, and all 21 DOM suites incl. `myweek` (20/20), `drivers` (19/19), `drivers-relaunch` (9/9), `logpatch` (8/8), `nopin` (5/5), `landscape` (5/5) |
| 3 | **Smoke (CT)** | `TZ=America/Chicago npm run smoke` | **PASS** (exit 0) | All 21 DOM suites green incl. `drivers` (19/19), `drivers-relaunch` (9/9), `logpatch` (8/8), `nopin` (5/5), `landscape` (5/5) |
| 4 | **Revisions** | `TZ=America/Chicago` bundled `test/dom/revisions.mjs` | **PASS** (**89/89**) | All strip, haptic, removals, nav-gear, transitions, plan-dissolve, logpin, and motion-system pins green |
| 5 | **Gemini** | `TZ=America/Chicago` bundled `test/dom/gemini.mjs` | **PASS** (**20/20**) | All pins green |
| 6 | **Auditfix** | `TZ=America/Chicago node test/dom/auditfix.mjs` | **PASS** (**193/193**) | `AUDITFIX OK`, 0 page errors (after `D1` `flex-shrink: 0` fix on `.now-col-main > *` / `.hero`) |
| 7 | **Polish** | `npm run polish` | **PASS** (**295/295**) | `POLISH OK` on first run, 0 page errors |
| 8 | **Layout** | `npm run layout` | **PASS** (**435/435**) | `LAYOUT OK` on first run, 0 page errors (425 portrait + 10 new landscape pins) |

---

## 5. Flagged Items (Not Changed)

- **Engine math untouched (by design):** All planning mileage adjustments work cleanly in the web layer via calibrated `s.mph` / `MilesTab` `mph` passed into the existing engine functions (`planTripAll`, `safeHaven`, `evaluateMilesLeft`, etc.). No engine changes were needed or made (`engine/` SHA-256 is byte-identical).
- **Single-reading odometer exits (when entry was skipped):** If a driver skips the Drive-entry odometer prompt and only types a reading on Drive exit, the app politely acknowledges the reading without inventing a distance or mutating `s.mph`, explaining that entering both start and end readings on a drive tunes the planning pace.
- **Declutter invariant on `NowTab` preserved:** `smoke.mjs` pins that `NowTab` must never carry direct `tab: 'load'` or `tab: 'split'` doors (Nov 20 Declutter rule). Accordingly, the three starter questions on the simplified first `Now` screen open `WhySheet`, `QuickStartSheet`, and the `Plan` tab (where `PlanTab` in simplified first-run mode displays only the three core planning questions — `Can I take this load?`, `Plan a sleeper split`, `Hours coming back` — until `"Show all planning tools"` is tapped).
- **Pre-existing `intro-3s.mp4` filename:** Kept as `intro-3s.mp4` (unchanged from `introtrim`, 444,750 B, 2.500s).

---

## 6. Pipeline Status

Logic-bearing batch complete in `~/hos-build/work-landscape` (`work-introtrim` and `work-nopin` untouched). Ready for **Opus independent code review → Ada's full Modal gate (detached) → Lorico's deploy go**. Nothing pushed or deployed.
