# Handoff — `eldcopy` (`~/hos-build/work-eldcopy`)

**Date:** 2026-11-30 (CT)  
**Tree:** `~/hos-build/work-eldcopy` (fresh copy of `~/hos-build/work-startup` via `cp -a`)  
**Scope:** Two-item patch from the owner's voice call (Sun Nov 29, 2026):
1. **Item 1 — STOPPED & FLAGGED (left in place per brief stop rule):** `"Drive time left on your ELD"` in the `"Check against my ELD"` pop-up (`DriftSheet`) is **not** a display duplicate or override — it is the **sole compare input** to `driftCheck()` / `addDriftFill()`, with **no other stored or passed ELD drive-left source** anywhere in `State` or `localStorage`. Left untouched instead of improvising (full consumer analysis in Section 1).
2. **Item 2 — SHIPPED:** Added a concise plain-language screenshot-purpose line (`[data-eld-shot-purpose="1"]`) at every ELD screenshot ask point (Refresh from ELD screenshot on fresh & populated logs, Log Today & past-day Compare, and the Pick-your-ELD walkthrough picker & detail views), matching the app's voice and standing official-record fence.

Zero `engine/` changes, zero `localStorage` key changes, zero new persisted state, zero parked-profile changes, zero CSS changes, and `intro-3s.mp4` stays byte-identical (`444,750` bytes, `2.5s`, fading to navy).

---

## 1. Item 1 — STOPPED & FLAGGED (Consumer Analysis)

### Brief Stop Condition Triggered
> *"In the handoff, state precisely what consumed the removed field's value in the old code (display only? an override input? a compare input?) and prove the compare path is unchanged for a driver who used Refresh. If you find the field actually FEEDS the compare in a way that has no other source, STOP that item, leave the field in place, and flag it in the handoff instead of improvising."*

### Exact Consumer Analysis
- **Component & lines:** `DriftSheet` in `web/src/app.tsx:3587-4014`.
  - Component-local state: `const [txt, setTxt] = useState<[string, string]>(['', '']);` (`web/src/app.tsx:3594`).
  - Inputs: `"Drive time left on your ELD"` hours/minutes boxes (`data-drift-h="1"` and `data-drift-m="1"`, `web/src/app.tsx:4002-4011`).
  - **What consumes `txt`:** It is a **compare input — and the sole input** to `compare()` (`web/src/app.tsx:3868-3890`):
    1. `compare()` reads `[hs, ms] = txt`. If both are blank, it immediately aborts with `setErr('Type the drive time left your ELD shows — hours and minutes.')` (`line 3874`).
    2. It parses `const r = readEldEntry(hs, ms)` (`line 3878`), takes `const eld = r.minutes` (`line 3885`), and passes `eld` directly to `driftCheck(getState(), eld, now, dayWindow)` (`line 3887`, implemented in `web/src/store.ts:2529-2537`).
    3. When `verdict === 'missing'`, clicking `"Add the missing driving"` passes that exact `eld` value into `addDriftFill(eld, at, dayWindow)` (`web/src/app.tsx:3945`, `4480-4493`).
  - It is **not** display-only and **not** an override input.

### Proof That No Other Source Feeds the Compare
1. **`State` (`web/src/store.ts:120-209`) stores zero ELD clock values:**
   - The only ELD-related fields on `State` are epoch-minute timestamps `seededAt?: number | null` and `lastEldCheckAt?: number | null`, plus the app's own `segments`. Neither stores the ELD's drive-time-left number.
2. **Fresh-log Refresh (`QuickStartSheet`, `web/src/app.tsx:3233-3576`) does not feed `DriftSheet`:**
   - `QuickStartSheet` takes 4 clocks (from OCR, voice, or typing), synthesizes estimated `segments` via `applyEldSeed(cur, clocks, now)` (`web/src/store.ts:2407-2417`), sets `seededAt: now` and `lastEldCheckAt: now`, and discards `clocks` on unmount.
3. **Populated-log Refresh (`Now` → `"Refresh from ELD screenshot"`, `web/src/app.tsx:3018-3033`) IS `DriftSheet` itself:**
   - When `historyBasis(s, now) !== 'fresh'`, `"Refresh from ELD screenshot"` calls `openMorphSheet({ kind: 'drift', mode: 'screenshot' }, e.currentTarget)` (`line 3024`).
   - Inside `DriftSheet` (`isShotMode === true`), `importDriftShot()` (`lines 3636-3694`) runs OCR and writes the read drive time into the **same component-local `txt` state** (`setTxt(...)` at `line 3679`) backing `data-drift-h="1"` / `data-drift-m="1"` so the driver can verify/correct it (or type it manually if OCR fails) before tapping `Compare`. When `DriftSheet` closes, `txt` is discarded.
4. **Shift Actions `"Check against my ELD"` (`web/src/app.tsx:3050-3056`) and My Week `"Drift check"` (`web/src/app.tsx:11395`) open the exact same `DriftSheet` with `mode: undefined` (`isShotMode === false`):**
   - Because `isShotMode` is `false`, the screenshot uploader (`data-eld-ocr-section="1"`) is **not rendered** (`line 3974`).
   - `"Drive time left on your ELD"` (`data-drift-h="1"` / `data-drift-m="1"`) is therefore the **only input control in the entire pop-up**. Removing it leaves a blank sheet with a `Compare` button that can never succeed (`txt` is permanently `['', '']`).
   - (Additionally, `web/test/smoke.mjs:3267` explicitly pins `/Drive time left on your ELD/` on the non-screenshot `DriftSheet`, and `DR13`, `LP1`, `LP2`, `LS2` exercise `data-drift-h`/`data-drift-m` on `DriftSheet`.)

### Why the Driver Sees It in Two Places (and Options for Owner Follow-Up)
On a populated log, `Now` currently has **two** front-door buttons that both open `DriftSheet` (`title="Check against my ELD"`):
- Top of side column: **`Refresh from ELD screenshot`** → `DriftSheet` with `mode: 'screenshot'` (screenshot picker + `"Drive time left on your ELD"` + `Compare`).
- Inside Shift Actions card: **`Check against my ELD`** → `DriftSheet` with `mode: undefined` (only `"Drive time left on your ELD"` + `Compare`).

**Recommended owner decision for a follow-up patch (not improvised here):**
- **Option A (cleanest, zero new state):** Retire the duplicate `"Check against my ELD"` row inside Shift Actions (or make it open `mode: 'screenshot'` / point to the single `"Refresh from ELD screenshot"` entry), since on a populated log `"Refresh from ELD screenshot"` **already** opens `DriftSheet` with both screenshot OCR and manual `"Drive time left on your ELD"` entry + compare + fill.
- **Option B:** If the owner wants Shift Actions `"Check against my ELD"` to stay as a separate manual-only shortcut while keeping Refresh screenshot-only, the input field must remain on the Check pop-up because there is no other source for the ELD's current drive time left.

---

## 2. Item 2 — What Changed (File & Line References)

Added plain-language screenshot-purpose copy (`[data-eld-shot-purpose="1"]`) at every point where the app asks for an ELD screenshot, using trucker vocabulary up front, plain explanation right after, adapting cycle hours dynamically (`70-hour` on 70/8, `60-hour` on 60/7), preserving the standing fence (`Your ELD is the official record`), and keeping all existing test pins intact (including `smoke.mjs:4582`'s `read on this phone and thrown away`).

### `web/src/app.tsx`
1. **`web/src/app.tsx:3030` (`Now` → `"Refresh from ELD screenshot"` front-door button subtitle):**
   - Changed from `"Snap your ELD clocks screen — read on this phone, never uploaded."`
   - To: `"Reads your 4 clocks on this phone — nothing uploaded, never touches your ELD."`
2. **`web/src/app.tsx:3427` (`QuickStartSheet` → `<EldGuideFlow>`):**
   - Passed `cycleHours={cyc.limit / 60}` so the walkthrough names the active cycle (`70-hour` or `60-hour`).
3. **`web/src/app.tsx:3505` (`QuickStartSheet` screenshot-mode intro line):**
   - Updated to: `"Your ELD is the official record — pick a screenshot of your ELD clocks screen to fill the four clocks below so you can check and apply them."` (avoids repeating privacy phrasing across adjacent paragraphs and reinforces the standing fence at the top of the sheet).
4. **`web/src/app.tsx:3523-3525` (`QuickStartSheet` screenshot ask point inside `data-eld-ocr-section="1"`):**
   - Added `<p class="muted small" data-eld-shot-purpose="1">`:
     > **Only to read your four clocks** — drive time left, 14-hour window left, break due, and `{cyc.limit / 60}`-hour cycle left. It is read on this phone and thrown away — nothing is uploaded, and it never touches your ELD log.
5. **`web/src/app.tsx:3592, 3616, 3669` (`DriftSheet`):**
   - Lifted `const cyc = cycleParamsOf(s.config);` to the top of `DriftSheet` and passed `cycleHours={cyc.limit / 60}` to `<EldGuideFlow>`.
6. **`web/src/app.tsx:3808-3810` (`DriftSheet` past-day totals mode screenshot ask point inside `data-eld-ocr-section="1"`):**
   - Added `<p class="muted small" data-eld-shot-purpose="1">` with totals-honest framing:
     > **Only to read that day's Driving and On-Duty totals** — it is read on this phone and thrown away, nothing is uploaded, and it never touches your ELD log.
7. **`web/src/app.tsx:3995-3997` (`DriftSheet` live clocks mode screenshot ask point — populated Now Refresh & Log Today Compare — inside `data-eld-ocr-section="1"`):**
   - Added `<p class="muted small" data-eld-shot-purpose="1">`:
     > **Only to read your four clocks** — drive time left, 14-hour window left, break due, and `{cyc.limit / 60}`-hour cycle left. It is read on this phone and thrown away — nothing is uploaded, and it never touches your ELD log.

### `web/src/eldguides-ui.tsx`
1. **`web/src/eldguides-ui.tsx:15-25` (`EldGuideFlow` props):**
   - Added optional `cycleHours = 70` prop (no persistence, no external links).
2. **`web/src/eldguides-ui.tsx:68-72` (Picked-ELD detail view, inside `.eld-guide-screen-note` under `"Which screen to screenshot"`):**
   - Added `<p class="muted small" data-eld-shot-purpose="1">`:
     - Clocks mode: `Only to read your four clocks (drive time left, 14-hour window left, break due, ${cycleHours}-hour cycle left) — read on this phone, nothing is uploaded, and it never touches your ELD log.`
     - Past-day totals mode: `Only to read that day's Driving and On-Duty totals — read on this phone, nothing is uploaded, and it never touches your ELD log.`
3. **`web/src/eldguides-ui.tsx:121-125` (ELD picker list view, right under the opening intro paragraph):**
   - Added `<p class="muted small" data-eld-shot-purpose="1">`:
     - Clocks mode: `Why a screenshot? Only to read your four clocks — drive time left, 14-hour window left, break due, and ${cycleHours}-hour cycle left. Read on this phone, nothing is uploaded, and it never touches your ELD log.`
     - Past-day totals mode: `Why a screenshot? Only to read that day's Driving and On-Duty totals — read on this phone, nothing is uploaded, and it never touches your ELD log.`

---

## 3. Pins Added

### New Dedicated Suite (`web/test/dom/eldcopy.mjs`)
Wired into `npm run dom` (and therefore both `TZ=UTC npm run smoke` and `TZ=America/Chicago npm run smoke`) in `web/package.json:11` immediately after `startup.mjs`:

- **`EC1` — Item 2 screenshot-purpose copy at every ask point:**
  - Verifies Now `"Refresh from ELD screenshot"` CTA subtitle, `QuickStartSheet` (screenshot mode & manual mode), `DriftSheet` (populated Now Refresh, Log Today compare, and Log past-day totals compare), and `EldGuideFlow` (picker & Samsara detail in both clocks and totals modes) all render `[data-eld-shot-purpose="1"]` with the exact required plain-language disclosures (four clocks or past-day totals, on-phone read, nothing uploaded, never touches ELD log), and verifies `60/7` cycle renders `60-hour cycle left`.
- **`EC2` — Item 1 STOP consumer-proof & compare/fill regression:**
  - Confirms Shift Actions `"Check against my ELD"` (`DriftSheet` non-screenshot mode) retains `[data-drift-h="1"]` / `[data-drift-m="1"]`, compares cleanly, and lands `"Add the missing driving"` on a same-day unlogged gap; confirms populated Now `"Refresh from ELD screenshot"` (`DriftSheet` screenshot mode) prefills via OCR, compares, and lands the same-day fill; confirms fresh Now Refresh (`QuickStartSheet`) still carries `"Drive time left"`. (Existing `LS2` / N1 stale-day guard and `LP1`–`LP4` pins remain green.)
- **`EC3` — Hard fences:**
  - Confirms only the 4 allowed `localStorage` keys exist, parked profiles in `__drivers.profiles` remain byte-identical across Refresh / Pick-your-ELD flows, `public/intro-3s.mp4` and `dist/intro-3s.mp4` are byte-identical (`444,750` B), and `engine/` aggregate SHA-256 matches `0949296e6d02b6ce368e33e02e194426ef2b10c58fc4afc7c191f0fc6797208d`.

---

## 4. Local Verification Matrix (Foreground, Sequential)

All 8 lanes ran sequentially in the foreground against `~/hos-build/work-eldcopy/web` (browser lanes with `HOS_BROWSER=/usr/bin/chromium HOS_PLAYWRIGHT=/home/lae/.hermes/hermes-agent`, wall-clock window `01:21–01:55 CST` on `2026-11-30`):

| # | Lane | Wall-Clock (CT) | Command | Result | Notes |
| --- | --- | --- | --- | --- | --- |
| 1 | **Build** | `01:21:14 CST` | `npm run build` | **PASS** (exit 0) | `tsc --noEmit` clean; `dist/app.js` `727,276` B (`710.2kb`); `dist/styles.css` `229,032` B; `dist/intro-3s.mp4` `444,750` B |
| 2 | **Smoke (UTC)** | `01:30:26–01:38:37 CST` | `TZ=UTC npm run smoke` | **PASS** (exit 0) | `typecheck`, `contrast` (44/44 × 3 themes), `nightlight`, `ocr-bundle`, `smoke.mjs`, all 23 DOM suites incl. `drivers` (19/19), `drivers-relaunch` (9/9), `logpatch` (8/8), `nopin` (5/5), `landscape` (7/7 incl. `LS2` N1 guard), `startup` (3/3), **`eldcopy` (3/3)** |
| 3 | **Smoke (CT)** | `01:38:47–01:46:40 CST` | `TZ=America/Chicago npm run smoke` | **PASS** (exit 0) | All 23 DOM suites green incl. `landscape` (7/7), `startup` (3/3), **`eldcopy` (3/3)** |
| 4 | **Auditfix** | `01:47:13–01:49:29 CST` | `TZ=America/Chicago node test/dom/auditfix.mjs` | **PASS** (**193/193**) | `AUDITFIX OK`, 0 page errors |
| 5 | **Polish** | `01:49:54–01:51:09 CST` | `npm run polish` | **PASS** (**295/295**) | `POLISH OK`, 0 page errors |
| 6 | **Layout** | `01:51:37–01:53:45 CST` | `npm run layout` | **KNOWN `00:00–03:00 CT` WINDOW SIGNATURE** (exit 1) | Hit the exact known pre-existing `00:00–03:00 CT` seed window failure at **`01:51:37 CST`**: `page.waitForSelector: Timeout 5000ms exceeded — waiting for locator('section.page-log.is-active button.entry:not(.live)') to be visible` at `test/dom/layout.mjs:1943:14`. Not chased per brief; Ada's gate + baseline control will arbitrate. |
| 7 | **Revisions** | `01:53:56–01:54:49 CST` | `TZ=America/Chicago` bundled `test/dom/revisions.mjs` | **PASS** (**89/89**) | All strip, haptic, nav-gear, transitions, dialfade, morph4, and motion-system pins green |
| 8 | **Gemini** | `01:54:56–01:55:00 CST` | `TZ=America/Chicago` bundled `test/dom/gemini.mjs` | **PASS** (**20/20**) | All pins green |

---

## 5. Engine Hash Confirmation, `web/dist/` Sizes & Hard Fences

- **Engine aggregate SHA-256** (`find engine -type f -not -path '*/node_modules/*' | sort | xargs sha256sum | sha256sum`):
  - Expected: `0949296e6d02b6ce368e33e02e194426ef2b10c58fc4afc7c191f0fc6797208d`
  - Observed: `0949296e6d02b6ce368e33e02e194426ef2b10c58fc4afc7c191f0fc6797208d` (**BYTE-IDENTICAL**)
- **Built `web/dist/` sizes (vs `work-startup` baseline):**
  - `web/dist/app.js`: **727,276 bytes** (`710.2kb` esbuild; `+1,388 bytes` vs `work-startup`'s `725,888 bytes`)
  - `web/dist/styles.css`: **229,032 bytes** (`0` byte delta)
  - `web/dist/intro-3s.mp4`: **444,750 bytes** (`0` byte delta; byte-identical to `web/public/intro-3s.mp4`)
  - `web/dist/chunk-NR6ALMJ6.js`: **17,452 bytes** (`0` byte delta)
  - `web/dist/chunk-EFKMIYNK.js`: **799 bytes** (`0` byte delta)
  - `web/dist/chunk-EUO5CCTP.js`: **410 bytes** (`0` byte delta)
  - `web/dist/sw.js`: **1,917 bytes** (`0` byte delta)
  - `web/dist/index.html`: **3,797 bytes** (`0` byte delta)
- **Hard fences confirmed:**
  - `engine/` byte-identical.
  - `localStorage` keys strictly unchanged (`hos-sandbox-v1`, `hos-sandbox-v1-backup`, `hos-sandbox-v1-sim`, `hos-sandbox-undo-v1`); zero new persisted state.
  - Parked profiles byte-preserved (`EC3`, `ST2`, `NP3`, `DRR3/5/9`, `LS5`).
  - Intro plays `2.5s` on every launch fading to navy (`ST1`, `ST3`, `NP2`).
  - Now cold-opens in Dial (`ST2`).
  - Diff strictly scoped to `web/src/app.tsx`, `web/src/eldguides-ui.tsx`, `web/test/dom/eldcopy.mjs`, `web/package.json`, and rebuilt `web/dist/` — zero unrelated cleanup.

---

## 6. Summary of Flagged / Stopped Items

1. **Item 1 — STOPPED & LEFT IN PLACE:** `"Drive time left on your ELD"` in `DriftSheet` (`web/src/app.tsx:4002-4011`) is the sole input feeding `compare()` → `driftCheck()` → `addDriftFill()`, with no other ELD drive-left source stored anywhere in `State`. Left untouched per brief stop rule; see Section 1 for full proof and owner options (e.g., retiring/consolidating the duplicate Shift Actions `"Check against my ELD"` button since populated-log `"Refresh from ELD screenshot"` already opens the same `DriftSheet`).
2. **`layout.mjs` `00:00–03:00 CT` time-window failure:** Encountered at `01:51:37 CST` with the exact known `waitForSelector` timeout signature at `web/test/dom/layout.mjs:1943:14`; left untouched per brief for Ada's gate + baseline control.
