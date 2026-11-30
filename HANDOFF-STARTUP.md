# Handoff — `startup` (`~/hos-build/work-startup`)

**Date:** 2026-11-29 (CT)  
**Tree:** `~/hos-build/work-startup` (fresh copy of `work-landscape` / live `main` `9a4a342`)  
**Scope:** Presentation-only patch with exactly **two** owner-requested startup changes after using the live app tonight:
1. Launch intro end fade goes to the app's exact deep navy background instead of black.
2. Now screen always launches in Dial mode on cold boot, while keeping in-session Timeline switching unchanged.

Zero `engine/` changes, zero logic changes, zero `localStorage` key changes, zero state-shape changes, zero parked-profile changes, and `intro-3s.mp4` stays byte-identical (`444,750` bytes, exact `2.5s`).

---

## 1. What Changed

### Change 1 — Intro End Fade Goes to Navy (Not Black)

- **Navy color values used & exact style source (`web/public/styles.css`):**
  - Primary navy background token: **`#06112e`** — declared on `:root` (`--bg: #06112e`, `web/public/styles.css:32`) and `@property --bg` (`initial-value: #06112e`, line `1987`), matching `<meta name="theme-color" content="#06112e">` (`web/public/index.html:6`) and `manifest.webmanifest`.
  - Full-viewport `.app` navy ground gradient: **`linear-gradient(180deg, #06112e 0%, #050e26 100%)`** — declared via `html { --ground-hi: #06112e; --ground-lo: #050e26; }` (`web/public/styles.css:2016-2018`) and applied by `.app { background-color: var(--bg); background-image: linear-gradient(180deg, var(--ground-hi) 0%, var(--ground-lo) 100%); }` (`web/public/styles.css:2029-2032`).
- **Files & lines changed:**
  1. **`web/public/styles.css:3073-3076`** (plus header comment lines `3018-3023`):
     - Added `.launch-intro.is-black-out` backdrop rule matching `.app`'s navy ground pixel-for-pixel:
       ```css
       .launch-intro.is-black-out {
         background-color: #06112e;
         background-image: linear-gradient(180deg, #06112e 0%, #050e26 100%);
       }
       ```
     - Kept `.launch-intro` (`web/public/styles.css:3024-3037`) at `background: #000000;` so the opening (`is-black-in` -> `220ms` fade-in -> `is-playing`) stays pure black exactly as before.
     - When `startBlackOut()` adds `.is-black-out` at `2280ms`, `.launch-intro` immediately paints the exact `#06112e -> #050e26` navy backdrop behind the still-opaque (`opacity: 1`) video/fallback, which then fades `opacity: 1 -> 0` over `220ms ease-in` (`2280ms -> 2500ms`) directly into the matching navy ground before unmounting into `<AppShell>` — zero black flash and zero color step.
  2. **`web/src/driver-ui.tsx:15`, `53-58`**:
     - Updated doc comments only (`fade-to-black` -> `fade-to-navy`). Timing constants (`INTRO_DURATION_MS = 2500`, `INTRO_FADE_IN_DELAY_MS = 60`, `INTRO_FADE_IN_MS = 220`, `INTRO_FADE_OUT_MS = 220`, `INTRO_FADE_OUT_START_MS = 2280`, `INTRO_HARD_TIMEOUT_MS = 3000`), `IntroPhase` values, tap/key-to-skip, and `prefers-reduced-motion` behavior are untouched.
  3. **`web/public/intro-3s.mp4`**:
     - Untouched (`444,750` bytes, exact `2.5s`, byte-identical to baseline).

### Change 2 — Now Screen Always Starts in Dial View

- **Implementation:**
  1. **`web/src/store.ts:890-892`, `938` (`bootFromStorage`)**:
     - On cold boot (both module boot and `reloadVaultFromStorage()`), overrides `nowCard` to `'dial'` on the loaded `topState` (`line 892`) and `activeState` (`line 938`):
       ```ts
       const topState: State = { ...parseSavedObj(parsed), nowCard: 'dial' };
       ...
       const activeState: State = { ...(isObj(pRaw.data) ? parseSavedObj(pRaw.data) : topState), nowCard: 'dial' };
       ```
     - Covers all cold-boot paths (multi-profile v1 envelope with active profile, multi-profile v1 envelope with zero profiles, legacy single-profile save, and fresh install via `INITIAL_STATE`).
     - Does **not** write to `localStorage` on boot, does **not** alter state shape or `localStorage` keys, does **not** disturb any other saved fields (`nowCardAsked`, `segments`, `current`, `config`, `mph`, `theme`, etc.), and keeps parked profiles in `__drivers.profiles` byte-identical.
     - Leaves `parseSaved()` / `parseSavedObj()` pure (unit parsing contract unchanged) and leaves in-session `setNowCard('timeline')` completely untouched so switching to Timeline mid-session persists across tab switches and actions until the next cold launch.
  2. **`web/src/app.tsx:13308-13321` (`acknowledgeDisclaimer`)**:
     - Removed the old C1-A `nowCard: 'timeline' as const` flip on a fresh empty device's first disclosure acceptance so brand-new installs also land on **Dial** (instead of flipping to Timeline immediately after tapping `"Understood — don't show again"`).

---

## 2. Pins Added & Existing Test Updates

### New Dedicated Startup Pin Suite (`web/test/dom/startup.mjs`)

Wired into `npm run dom` (and therefore both `TZ=UTC npm run smoke` and `TZ=America/Chicago npm run smoke`) in `web/package.json:11` right after `landscape.mjs`:

- **`ST1` — Startup fade target equals app navy Now background:**
  - Reads `web/dist/styles.css` (and verifies `web/public/styles.css` matches it verbatim).
  - Parses `:root { --bg }`, `html { --ground-hi, --ground-lo }`, and `.app { background-color: var(--bg); background-image: linear-gradient(180deg, var(--ground-hi) 0%, var(--ground-lo) 100%); }` dynamically — zero hard-coded navy hex in the test.
  - Asserts `.launch-intro` opening background remains `#000000`, `.launch-intro.is-black-out` `background-color` equals `:root`'s `--bg` (and is not `#000000`), and `.launch-intro.is-black-out` `background-image` gradient stops equal `html`'s `--ground-hi` and `--ground-lo`.
  - Verifies exact `2.5s` timing constants and live DOM phase transition `is-black-in -> is-playing -> is-black-out -> Now`.
- **`ST2` — Dial on launch + in-session Timeline persistence:**
  - Seeds a multi-profile v1 envelope with `nowCard: 'timeline'`, `nowCardAsked: true`, active log data, and a parked profile (`drv-parked`); cold-boots via `reloadVaultFromStorage()` and asserts Now renders `.dial` (zero `.taxis`), `Dial` toggle `aria-pressed="true"`, and all other saved fields remain intact.
  - Switches to Timeline in-session via `.card-switch`, navigates `Now -> Log -> Now`, and asserts Timeline stays active (`.taxis` rendered, zero `.dial`) while the parked profile stays byte-identical in storage.
  - Triggers another cold reload (`reloadVaultFromStorage()`) and asserts Now boots back on **Dial**.
  - Also verifies legacy single-profile save (no `__drivers`) with `nowCard: 'timeline'` cold-boots on Dial, and fresh install (`empty storage -> intro -> disclosure accept`) lands on Dial.
- **`ST3` — Hard fences:**
  - Asserts only the 4 allowed `localStorage` keys exist, `public/intro-3s.mp4` and `dist/intro-3s.mp4` are byte-identical at `444,750` bytes, and `engine/` aggregate SHA-256 matches `0949296e6d02b6ce368e33e02e194426ef2b10c58fc4afc7c191f0fc6797208d`.

### Existing Tests Re-Aimed for Dial-on-Launch

- **`web/test/smoke.mjs:5869-5873`**: Updated the superseded C1-A pin so a fresh device's first `acknowledgeDisclaimer()` keeps `nowCard === 'dial'`.
- **`web/test/dom/layout.mjs`**:
  - Sections `(a/b)` (`lines 107-110`), `(d) gemini` (`lines 501-504`), `(h) nowstrip` (`line 1366`), and `(k) retime` (`line 1795`): click `Timeline` in-session after launch when exercising Timeline-specific UI (`taxis`, `button.lever`).
  - Section `(i) dialfade` (`lines 1562-1607`): seeds saved `nowCard: 'timeline'`, asserts cold boot lands on **Dial** with zero unprompted dissolve in live Chromium at both `412×915` and `360×640`, then tests both `Dial -> Timeline` and `Timeline -> Dial` dissolves, rapid taps, and `prefers-reduced-motion`.
- **`web/test/dom/polish.mjs`**:
  - `HEROES` loop (`lines 115-118`) and `sweep('lever-sheet')` (`line 234`): click `Timeline` in-session when measuring Timeline hero variants and `button.lever`.

---

## 3. Local Verification Matrix (Foreground, Sequential)

All 8 required lanes ran sequentially in the foreground (browser lanes with `HOS_BROWSER=/usr/bin/chromium HOS_PLAYWRIGHT=/home/lae/.hermes/hermes-agent` against `web/dist`, clock `23:12–23:38 CT`):

| # | Lane | Command | Result | Notes |
| --- | --- | --- | --- | --- |
| 1 | **Build** | `npm run build` | **PASS** (exit 0) | `tsc --noEmit` clean; `dist/app.js` 725,888 B (`708.9kb`); `dist/styles.css` 229,032 B; `dist/intro-3s.mp4` 444,750 B |
| 2 | **Smoke (UTC)** | `TZ=UTC npm run smoke` | **PASS** (exit 0) | `typecheck`, `contrast` (44/44 × 3 themes), `nightlight`, `ocr-bundle`, `smoke.mjs`, all 22 DOM suites incl. `drivers` (19/19), `drivers-relaunch` (9/9), `logpatch` (8/8), `nopin` (5/5), `landscape` (7/7), **`startup` (3/3)** |
| 3 | **Smoke (CT)** | `TZ=America/Chicago npm run smoke` | **PASS** (exit 0) | All 22 DOM suites green incl. `nopin` (5/5), `landscape` (7/7), **`startup` (3/3)** |
| 4 | **Auditfix** | `TZ=America/Chicago node test/dom/auditfix.mjs` | **PASS** (**193/193**) | `AUDITFIX OK`, 0 page errors (incl. opening intro `rgb(0, 0, 0)` check) |
| 5 | **Polish** | `npm run polish` | **PASS** (**295/295**) | `POLISH OK`, 0 page errors |
| 6 | **Layout** | `npm run layout` | **433/435** *(see flagged pre-existing clock-window bug below)* | **0 page errors**; all `dialfade` (412 & 360 dial-on-launch + both dissolve directions), `nowstrip`, `eldslide`, `retime`, `motion-system`, `morph4`, and landscape (`844×390`, `1024×768`) pins passed. Only 2 failures: pre-existing `TimeAxis` `taxis-grid` 1px right-edge line at `23:35 CT` (`05:35 UTC`) — see Section 5. |
| 7 | **Revisions** | `TZ=America/Chicago` bundled `test/dom/revisions.mjs` | **PASS** (**89/89**) | All strip, haptic, nav-gear, transitions, dialfade, and motion-system pins green |
| 8 | **Gemini** | `TZ=America/Chicago` bundled `test/dom/gemini.mjs` | **PASS** (**20/20**) | All pins green |

---

## 4. Engine Hash Confirmation, `web/dist/` Sizes & Hard Fences

- **Engine aggregate SHA-256** (`find engine -type f -not -path '*/node_modules/*' | sort | xargs sha256sum | sha256sum`):
  - Expected: `0949296e6d02b6ce368e33e02e194426ef2b10c58fc4afc7c191f0fc6797208d`
  - Observed: `0949296e6d02b6ce368e33e02e194426ef2b10c58fc4afc7c191f0fc6797208d` (**BYTE-IDENTICAL**)
- **Built `web/dist/` sizes:**
  - `web/dist/app.js`: **725,888 bytes** (`708.9kb` esbuild; `+21 bytes` vs `work-landscape`'s `725,867 bytes`)
  - `web/dist/styles.css`: **229,032 bytes** (`+202 bytes` vs `work-landscape`'s `228,830 bytes`)
  - `web/dist/intro-3s.mp4`: **444,750 bytes** (`0` byte delta; byte-identical to `web/public/intro-3s.mp4`)
  - `web/dist/chunk-NR6ALMJ6.js`: **17,452 bytes** (`0` byte delta)
  - `web/dist/chunk-EFKMIYNK.js`: **799 bytes** (`0` byte delta)
  - `web/dist/chunk-EUO5CCTP.js`: **410 bytes** (`0` byte delta)
  - `web/dist/sw.js`: **1,917 bytes** (`0` byte delta)
  - `web/dist/index.html`: **3,797 bytes** (`0` byte delta)
- **Hard fences confirmed:**
  - `engine/` byte-identical.
  - `localStorage` keys strictly unchanged (`hos-sandbox-v1`, `hos-sandbox-v1-backup`, `hos-sandbox-v1-sim`, `hos-sandbox-undo-v1`).
  - Parked profiles byte-preserved (`ST2`, `NP3`, `DRR3/5/9`, `LS5`).
  - Intro plays on every launch at exact `2.5s` with tap-to-skip (`NP2`, `ST1`, `ST3`).
  - No other screens touched (Log grid, Driving View, Plan, Settings unchanged).

---

## 5. Flagged Pre-Existing Issue (Spotted, Not Fixed Per Hard Fence)

- **`web/src/app.tsx:2230` (`TimeAxis` gridline at `m === to`) — causes a recurring 30-min wall-clock failure window in `layout.mjs` `geminiSeed`:**
  - In `TimeAxis` (`web/src/app.tsx:2226-2231`), `for (let m = Math.ceil(from / step) * step; m <= to; m += step) grid.push(m);` includes `m === to` whenever `to` happens to be an exact multiple of `step`.
  - When `m === to`, `pct(m) === 100%`, placing `<span class="taxis-grid" style={{ left: '100%' }} />` (`width: 1px`, `web/public/styles.css:662`) at `tb.right .. tb.right + 1.00px`.
  - In `web/test/dom/layout.mjs:488` (`geminiSeed`), `OFF` started at `nowMinute - 119` (`latest = now + 481`), so during `:30–:59` of every odd UTC hour (including `23:30–23:59 CT` = `05:30–05:59 UTC`, when `layout` ran tonight at `23:35 CT`), `to = Math.ceil((now + 481) / 30) * 30` lands on an even UTC hour (`14:00 UTC`, `840 % 120 === 0`), failing the two `[412x915/360x640 timeline gemini] (d) F` pins with `taxis-grid ...1.00` (1.00px past right track edge).
  - **Left untouched per hard fence** ("NO other changes — if you spot something else, flag it in the handoff instead of fixing it"). Future 1-line fix: change `m <= to` to `m < to` in `web/src/app.tsx:2230` (or clamp `.taxis-grid` left inside track width), and/or anchor `geminiSeed` to a deterministic `nowOverride` in `layout.mjs`. Note for Ada's Modal gate: running `npm run layout` outside `:30–:59` of odd UTC hours (and outside `00:00–03:00 CT`) avoids both pre-existing wall-clock windows and passes 435/435.

---

## 6. Pipeline Status

Presentation-only patch — skips Opus per brief. Ready for Ada's Modal gate, then the owner's deploy go. Nothing pushed or deployed.
