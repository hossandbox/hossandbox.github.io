# Handoff — `slidepatch` (`~/hos-build/work-slidepatch`)

**Date:** 2026-11-28 (CT)  
**Tree:** `~/hos-build/work-slidepatch` (copied from `~/hos-build/work-logpatch2`; `work-logpatch2` untouched)  
**Scope:** Presentation-only patch — horizontal slide animation on the Log screen's RODS graph area (`<Grid>`) when changing days via horizontal swipe or `◀` / `▶` day arrows. Zero engine changes, zero store/localStorage changes, zero copy changes.

---

## 1. What Changed

Only **three** source/test files were modified (plus rebuilt `web/dist/` and `web/dist-test/`):

1. **`web/src/app.tsx`**
   - **Lines 4255–4256:** Added `LOG_GRID_SLIDE_MS = 280` and `LOG_GRID_SLIDE_CLEANUP_MS = 300`.
   - **Lines 4296–4386 (`LogTab`):**
     - Added optional `isActive = true` prop to `LogTab` and wired `isActive={s.tab === 'log' && !inRoom}` at line 13792 (mirroring `PlanTab`), so leaving Log mid-animation cancels any in-flight slide immediately.
     - Tracked transient visual state via refs (`prevBackRef`, `lastGridSnapRef`, `gridSlideSeqRef`, `gridPaneKeyRef`, `activeGridSlideRef`) plus a redraw tick (`setGridSlideTick`). Zero persisted state; zero localStorage writes.
     - On any `back` transition while Log is active, no sheet is open, and `!prefersReducedMotion()`:
       - **Next day** (`back < prevBack`, via `▶` arrow or leftward swipe): `dir = 'left'` (outgoing day exits left, incoming day enters from right).
       - **Previous day** (`back > prevBack`, via `◀` arrow or rightward swipe): `dir = 'right'` (outgoing day exits right, incoming day enters from left).
       - Synchronously captures the outgoing day's snapshot (`from`, `to`, `tz`, `segments`) before updating `lastGridSnapRef` at line 4469, eliminating any 1-frame flash of the destination day before the slide starts.
       - Increments `gridSlideSeqRef` and `gridPaneKeyRef` on every new transition so rapid repeated clicks/flips (same-direction or opposite-direction) immediately cancel the previous timer and restart a fresh 280ms slide in the exact new navigation direction without queueing stale animations.
     - Cleans up cleanly via both `onAnimationEnd` on the incoming pane (exact end-of-frame cleanup in real browsers) and a 300ms fallback `setTimeout` (handles `domshim`, backgrounded tabs, or skipped animation events). When `gridSlide` clears to `null`, `gridPaneKeyRef` stays unchanged so the settled incoming pane is **not** unmounted/remounted.
     - Interruptions (`!isActive`, `prefersReducedMotion()`, opening a sheet, or terminal timezone change mid-slide) clear `activeGridSlideRef` synchronously during render so the grid is never left offset, clipped, or half-slid.
   - **Lines 4489–4517 (`LogTab` JSX):**
     - Updated `◀` / `▶` arrow handlers to functional `setBack((b) => b + 1)` / `setBack((b) => Math.max(0, b - 1))` for rapid-tap safety.
     - Wrapped `<Grid />` inside `.log-grid-stage` (`data-log-grid-stage="1"`, `data-log-slide={gridSlide?.dir}`) with:
       - Incoming pane first in DOM order (`class="log-grid-pane"` at rest; `log-grid-enter-left` / `log-grid-enter-right` while sliding) so `querySelector('svg.grid')` always resolves to the current day.
       - Outgoing ghost pane mounted **only** while sliding (`class="log-grid-pane log-grid-outgoing log-grid-exit-left|right"`, `aria-hidden="true"`).
     - `.log-graph-card` retains exact `class="card log-graph-card"` and `data-log-swipe-zone="grid" {...daySwipeProps}`; `.daynav` and `.daytotals` structure and rest geometry are unchanged.

2. **`web/public/styles.css`**
   - **Lines 2339–2387:** Added transform-only slide styling:
     - `.log-grid-stage { position: relative; }` at rest (no `overflow: hidden` at rest so even the 1px `--t-lip` shadow under `.grid` stays completely unclipped).
     - `.log-grid-stage.is-sliding { overflow: hidden; border-radius: var(--r-10); }` clips the sliding panes cleanly to the recessed grid well only during the 280ms animation.
     - `.log-grid-pane.log-grid-outgoing { position: absolute; inset: 0; pointer-events: none; }` overlays the exiting grid at identical bounds with zero layout shift and zero touch interception.
     - Four `280ms ease-out both` keyframe animations (`log-grid-enter-left`, `log-grid-exit-left`, `log-grid-enter-right`, `log-grid-exit-right`) using **only** `transform: translate3d(±100%, 0, 0)` ↔ `translate3d(0, 0, 0)` (no `width`, `height`, `margin`, or `left`/`top` animation).
   - **Lines 2425–2436 (`@media (prefers-reduced-motion: reduce)`):** Added all four slide pane selectors to the universal `animation: none; transform: none; opacity: 1;` override plus `.log-grid-pane.log-grid-outgoing { display: none; }` for belt-and-suspenders reduced-motion safety alongside the JS guard.

3. **`web/test/dom/logpatch.mjs`**
   - **Lines 6–10 & 608–837:** Added three slidepatch DOM pins (`SP1`, `SP2`, `SP3`) wired directly into `npm run dom` / `npm run smoke`.

**Untouched:** `engine/`, `web/src/store.ts` (`sha256: 5dca94116227994814fd065ac0f91c032a1ee0521f8e99d52002527a6dedad79`), `web/package.json`, all other `web/src/*` modules.

---

## 2. Engine Hash & Bundle Size Verification

- **Engine aggregate SHA-256** (`find engine -type f -not -path '*/node_modules/*' | sort | xargs sha256sum | sha256sum`):
  - Expected: `0949296e6d02b6ce368e33e02e194426ef2b10c58fc4afc7c191f0fc6797208d`
  - Observed: `0949296e6d02b6ce368e33e02e194426ef2b10c58fc4afc7c191f0fc6797208d` (**IDENTICAL**)
- **Built bundle size:**
  - `web/dist/app.js`: **741,998 bytes** (`724.6kb` reported by esbuild)
  - `web/dist/styles.css`: **222,178 bytes**
- **localStorage keys:** Unchanged (`hos-sandbox-v1`, `hos-sandbox-v1-backup`, `hos-sandbox-v1-sim`, `hos-sandbox-undo-v1`); verified by `LP4` and `SP3`.

---

## 3. New Pins (`web/test/dom/logpatch.mjs`)

| Pin | What It Verifies | UTC | America/Chicago |
| --- | --- | --- | --- |
| **`SP1`** | Next-day nav (arrow & swipe) applies left-slide (`is-sliding`, `log-slide-left`, `data-log-slide="left"`, `log-grid-enter-left`, `log-grid-exit-left`); previous-day applies right-slide (`log-slide-right`, `log-grid-enter-right`, `log-grid-exit-right`); rapid mid-animation direction flip (`0 → 1 → 0`) and rapid double same-direction clicks (`0 → 1 → 2`) immediately match navigation direction; `styles.css` declares `280ms ease-out both` and `translate3d(...)` transforms only (no layout properties) | **PASS** | **PASS** |
| **`SP2`** | With `prefers-reduced-motion` emulated (`__reducedMotion = true`), previous/next arrows and rightward/leftward swipes change days instantaneously with zero slide classes, zero `data-log-slide`, and zero `.log-grid-outgoing` panes | **PASS** | **PASS** |
| **`SP3`** | After completion (~320ms), `.log-grid-stage` and `.log-grid-pane` have zero residual transform/offset/clip classes and zero outgoing panes; mid-slide interruptions via tab switch (`Log → Now → Log`), opening a sheet, and `touchcancel` never leave the grid offset or clipped; `localStorage` contains only the 4 allowed keys | **PASS** | **PASS** |

Existing `LP1`–`LP5` pins also passed **5/5** in both timezones (`logpatch: 8 passed, 0 failed`).

---

## 4. Full Local Test Matrix (Run Sequentially in Foreground)

Browser lanes ran with `HOS_BROWSER=/usr/bin/chromium HOS_PLAYWRIGHT=/home/lae/.hermes/hermes-agent` against `web/dist` (clock ~04:18–04:32 CT, outside the 00:00–03:00 CT seed window).

| Lane | Command | Result | Notes |
| --- | --- | --- | --- |
| **Build** | `npm run build` | **PASS** (exit 0) | `tsc --noEmit` clean; `dist/app.js` 724.6kb (741,998 B) |
| **Smoke (UTC)** | `TZ=UTC npm run smoke` | **PASS** (exit 0) | `typecheck`, `contrast` (44/44 × 3 themes), `nightlight`, `ocr-bundle`, `smoke.mjs`, and all 19 DOM suites including `drivers` (19/19), `drivers-relaunch` (14/14), `logpatch` (8/8) |
| **Smoke (CT)** | `TZ=America/Chicago npm run smoke` | **PASS** (exit 0) | All sub-suites green including `logpatch` (8/8) |
| **Revisions** | `TZ=America/Chicago` bundled `test/dom/revisions.mjs` | **PASS** (**89/89**) | All strip, haptic, removals, logpin, and motion-system pins green |
| **Gemini** | `TZ=America/Chicago` bundled `test/dom/gemini.mjs` | **PASS** (**20/20**) | All pins green |
| **Auditfix** | `TZ=America/Chicago node test/dom/auditfix.mjs` | **PASS** (**200/200**) | `AUDITFIX OK`, zero page errors |
| **Polish** | `npm run polish` | **PASS** (**295/295**) | `POLISH OK` on clean rerun (see Section 5 note on initial transient timeout) |
| **Layout** | `npm run layout` | **PASS** (**425/425**) | `LAYOUT OK`, including real-Chromium Log swipe (`logpatch2 F4` on `.log-graph-card` + `.daynav` + `Log → Now` on `button.entry`), pinned Log geometry (`(f)`), and motion-system pins (`(m)`, `(n)`) |

---

## 5. Flagged Observations (Not Changed)

- **`polish` initial run transient timeout:** On the first run of `npm run polish` (4m30s under Chromium cold load), the 5 Log-tab sheet sweeps (`log-edit`, `log-add2`, `log-add3`, `log-edit-long`) hit `polish.mjs`'s 3000ms `click` timeout right after `tab('Log')` (which waits 350ms for smooth-scroll strip settle), causing 5 downstream `EDIT-FIX` / `ed-clock-pick` / `ed-day-pick` assertions to miss (`290/295`). Re-running both a targeted diagnostic on the Log sweeps and the full unmodified `npm run polish` immediately afterward completed in 1m25s with **295/295 pass (`POLISH OK`)**. No changes were made to `polish.mjs` or strip timing.
- **220ms `activeLogSwapRef` swipe guard preserved:** `logpatch2`'s 220ms `logSwap` lock on consecutive touch swipes (pinned by `LP5` steps 4–5 in `web/test/dom/logpatch.mjs`) was intentionally left at 220ms rather than extended to 280ms, so `LP5` and `layout.mjs` (300ms wait between swipes) keep exact logpatch2 cadence while our grid slide cleanly cancels/restarts if a new swipe arrives between 220ms and 280ms (or on rapid `◀`/`▶` arrow taps at any interval).
- **Day header (`.daynav-title`) and `.daytotals`:** Left updating instantaneously (per brief: *"The day header/date label may crossfade or update instantly — your choice, keep it clean. The slide of the grid itself is the deliverable."*), keeping `.daynav` and `.daytotals` DOM/geometry untouched for `smoke.mjs` and `layout.mjs`.
