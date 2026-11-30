# Handoff — `introtrim` (`~/hos-build/work-introtrim`)

**Date:** 2026-11-29 (CT)  
**Tree:** `~/hos-build/work-introtrim` (copied from `~/hos-build/work-nopin`; `work-nopin` untouched)  
**Scope:** Presentation/timing-only patch trimming 0.5s off the tail of the cold-launch intro so the total intro runs `3.0s → 2.5s`, with the fade-in and opening untouched and the fade back to black completing at `2.5s` before landing on Now (or the one-time first-run disclosure). Zero `engine/` changes, zero `store.ts` / `localStorage` changes, zero legal-disclosure copy changes.

---

## 1. What Changed

### A. Production Source & Asset

1. **`web/public/intro-3s.mp4`** *(tail trimmed 3.0s → 2.5s; filename intentionally kept)*
   - Trimmed the last `0.5s` off the tail via `ffmpeg -i web/public/intro-3s.mp4 -t 2.5 -c:v libx264 -crf 30 -preset medium -pix_fmt yuv420p -an -movflags +faststart`.
   - Kept the head identical (SSIM `0.9844`, PSNR `41.12 dB` vs original first 2.5s): **704×1248**, **24 fps** (`24/1`), **60 frames** (down from 72), **H.264 High L3.1** (`avc1.64001f`), `yuv420p`, progressive, **muted** (1 stream, zero audio tracks), faststart (`moov` at byte 36 before `mdat`).
   - Copied automatically into `web/dist/intro-3s.mp4` by `web/build.mjs`.
   - **Filename rename-debt note:** Kept internal asset filename `intro-3s.mp4` per brief to keep the diff minimal. Confirmed safe with both `web/public/sw.js` and all pins: `web/build.mjs` stamps a fresh `CACHE = 'clock14-' + BUILD` on every deploy (evicting old caches on activate and re-precaching `ASSETS`), and `sw.js` fetch is network-first. Future cleanup can rename `intro-3s.mp4` → `intro-2.5s.mp4` (or `intro.mp4`) across `driver-ui.tsx`, `sw.js`, `public/`, and tests when convenient.

2. **`web/src/driver-ui.tsx`** *(exact timing constants & 2.5s fade-to-black scheduling)*
   - Exact timing constants:
     - `INTRO_VIDEO_SRC = './intro-3s.mp4'` *(unchanged)*
     - `INTRO_DURATION_MS = 2500` *(new; total intro end point = 2.5s)*
     - `INTRO_FADE_IN_DELAY_MS = 60` *(unchanged — fade-in and opening identical)*
     - `INTRO_FADE_IN_MS = 220` *(unchanged)*
     - `INTRO_FADE_OUT_MS = 220` *(unchanged)*
     - `INTRO_FADE_OUT_START_MS = 2280` *(new; `INTRO_DURATION_MS - INTRO_FADE_OUT_MS = 2500 - 220`, so the 220ms fade-to-black completes at exact 2500ms)*
     - `INTRO_STALL_FALLBACK_MS = 1200` *(unchanged)*
     - `INTRO_FALLBACK_HOLD_MS = 900` *(unchanged; capped against remaining time before `INTRO_FADE_OUT_START_MS` so late errors also finish by 2.5s)*
     - `INTRO_HARD_TIMEOUT_MS = 3000` *(scaled from `3500` → `3000`: preserves the exact **+500ms** safety margin over the 2.5s intro duration that `3500ms` had over 3.0s)*
   - Fade-out scheduling:
     - Added `scheduleFadeOut(elapsed)` triggered on `enterPlaying()` so `startBlackOut()` fires at `2280ms` (`INTRO_FADE_OUT_START_MS`), completing the `220ms` fade-to-black and calling `finishNow()` at `2500ms`.
     - Added `onTimeUpdate` guard on `<video>` (`v.currentTime * 1000 >= INTRO_FADE_OUT_START_MS`) alongside `onEnded={startBlackOut}` (idempotent) so video playback and wall-clock scheduling stay in lockstep.
     - Tap/click/Enter/Space/Escape skip-immediately path, `prefers-reduced-motion` bypass, and splash-webp fallback (`data-intro-fallback="1"`) behavior remain unchanged apart from respecting the 2.5s end time.

3. **`web/src/app.tsx`**
   - Re-exported `INTRO_DURATION_MS` and `INTRO_FADE_OUT_START_MS` alongside `INTRO_VIDEO_SRC`, `INTRO_FADE_IN_DELAY_MS`, `INTRO_FADE_IN_MS`, `INTRO_FADE_OUT_MS`, `INTRO_HARD_TIMEOUT_MS` for test pins.

### B. Updated Test Pins

4. **`web/test/dom/nopin.mjs`** (`NP2`)
   - Asserts exact timing constants (`INTRO_DURATION_MS === 2500`, `INTRO_FADE_IN_DELAY_MS === 60`, `INTRO_FADE_IN_MS === 220`, `INTRO_FADE_OUT_MS === 220`, `INTRO_FADE_OUT_START_MS === 2280`, `INTRO_HARD_TIMEOUT_MS === 3000`).
   - Keeps Part A (`black-in` → `playing` → `ended` → `black-out` → Now) and Part B (instant tap-to-skip to Now), and adds Part C verifying the natural scheduled 2.5s end without manual `ended` (still `playing` at ~2.15s, `black-out` at ~2.35s, unmounted on Now by ~2.58s).

5. **`web/test/dom/drivers.mjs`** (`DR1`, `DR8`)
   - Updated `DR1` label from 3s to 2.5s.
   - Updated `DR8` assertion from `INTRO_HARD_TIMEOUT_MS === 3500` to `INTRO_DURATION_MS === 2500 && INTRO_FADE_OUT_START_MS === 2280 && INTRO_HARD_TIMEOUT_MS === 3000`.

6. **`web/test/dom/driver-test-seed.mjs`** & **`web/test/dom/auditfix.mjs`**
   - Updated header comments from `3-second` / `3s` to `2.5-second` / `2.5s`.

---

## 2. Trimmed Asset (`ffprobe`), Bundle Sizes & Engine Hash

- **Trimmed intro asset (`web/public/intro-3s.mp4` & `web/dist/intro-3s.mp4`, `ffprobe`-verified):**
  - **Duration:** `2.500000s` (`duration_ts=30720`, `nb_frames=60`, `24/1` fps) — down from `3.000000s` (72 frames)
  - **Dimensions & codec:** `704×1248`, `h264` High L3.1 (`avc1.64001f`), `yuv420p`, progressive, `nb_streams=1` (muted, zero audio), `faststart` (`moov` at byte 36)
  - **Size:** **444,750 bytes** (~434.3 KiB; down **−163,384 bytes** from `nopin`'s `608,134` bytes)
- **Built `web/dist/` sizes:**
  - `web/dist/app.js`: **709,381 bytes** (`692.8kb` reported by esbuild; `+452 bytes` vs `nopin`'s `708,929` bytes)
  - `web/dist/chunk-NR6ALMJ6.js`: **17,452 bytes** (`17.0kb`)
  - `web/dist/chunk-EFKMIYNK.js`: **799 bytes**
  - `web/dist/chunk-EUO5CCTP.js`: **410 bytes**
  - `web/dist/styles.css`: **212,709 bytes** (`0` byte delta)
  - `web/dist/intro-3s.mp4`: **444,750 bytes** (`−163,384 bytes`)
  - `web/dist/sw.js`: **1,917 bytes**
  - **Net shipped delta (`app.js` + `styles.css` + `intro-3s.mp4`):** **−162,932 bytes**
- **Engine aggregate SHA-256** (`find engine -type f -not -path '*/node_modules/*' | sort | xargs sha256sum | sha256sum`):
  - Expected: `0949296e6d02b6ce368e33e02e194426ef2b10c58fc4afc7c191f0fc6797208d`
  - Observed: `0949296e6d02b6ce368e33e02e194426ef2b10c58fc4afc7c191f0fc6797208d` (**BYTE-IDENTICAL**)
- **Hard fences confirmed untouched:** `web/src/store.ts` untouched, `localStorage` keys unchanged (`hos-sandbox-v1`, `hos-sandbox-v1-backup`, `hos-sandbox-v1-sim`, `hos-sandbox-undo-v1`), parked profiles byte-preserved, erase behavior unchanged (M1 copy untouched), first-run disclosure unchanged, splash-webp fallback unchanged apart from respecting the 2.5s end.

---

## 3. Local Verification Matrix (Foreground, Sequential)

All 8 required local lanes ran sequentially in the foreground (browser lanes with `HOS_BROWSER=/usr/bin/chromium HOS_PLAYWRIGHT=/home/lae/.hermes/hermes-agent` against `web/dist`, clock ~15:55–16:24 CT).

| # | Lane | Command | Result | Notes |
| --- | --- | --- | --- | --- |
| 1 | **Build** | `npm run build` | **PASS** (exit 0) | `tsc --noEmit` clean; `dist/app.js` 709,381 B; `dist/styles.css` 212,709 B; `dist/intro-3s.mp4` 444,750 B |
| 2 | **Smoke (UTC)** | `TZ=UTC npm run smoke` | **PASS** (exit 0) | All sub-suites green incl. `contrast` (44/44 × 3), `drivers` (19/19), `drivers-relaunch` (9/9), `logpatch` (8/8), `nopin` (5/5) |
| 3 | **Smoke (CT)** | `TZ=America/Chicago npm run smoke` | **PASS** (exit 0) | All sub-suites green incl. `drivers` (19/19), `drivers-relaunch` (9/9), `logpatch` (8/8), `nopin` (5/5) |
| 4 | **Revisions** | `TZ=America/Chicago` bundled `test/dom/revisions.mjs` | **PASS** (**89/89**) | All pins green |
| 5 | **Gemini** | `TZ=America/Chicago` bundled `test/dom/gemini.mjs` | **PASS** (**20/20**) | All pins green |
| 6 | **Auditfix** | `TZ=America/Chicago node test/dom/auditfix.mjs` | **PASS** (**193/193**) | `AUDITFIX OK`, 0 page errors *(note: first run hit 3 transient 5s Playwright click timeouts; immediate clean rerun passed 193/193)* |
| 7 | **Polish** | `npm run polish` | **PASS** (**295/295**) | `POLISH OK` on first run, 0 page errors |
| 8 | **Layout** | `npm run layout` | **PASS** (**425/425**) | `LAYOUT OK` on first run, 0 page errors |

---

## 4. Pipeline Status

Presentation/timing-only patch — skips Opus review per pipeline. Ready for Ada's Modal gate; deploy waits for Lorico's go.
