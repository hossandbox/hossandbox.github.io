# Handoff — `nopin` (`~/hos-build/work-nopin`)

**Date:** 2026-11-29 (CT)  
**Tree:** `~/hos-build/work-nopin` (copied from `~/hos-build/work-slidepatch`; `work-slidepatch` untouched)  
**Scope:** Logic-bearing app-entry & driver-identity patch removing the driver account / PIN gate, replacing the startup splash gate with a 3-second teaser intro video, preserving multi-profile storage losslessly (byte-preserving parked profiles), and keeping a single editable driver name in Settings (default `"Driver"`). Zero `engine/` changes, zero `localStorage` key changes, zero legal-disclosure copy changes.

---

## 1. What Changed

### A. Production Source & Assets

1. **`web/public/intro-3s.mp4`** *(new asset)*
   - Copied verbatim from `~/hos-build/intro-3s.mp4` (`608,134` bytes, 704×1248, 3.000s, zero audio track).
   - Copied into `web/dist/intro-3s.mp4` automatically by `web/build.mjs`.

2. **`web/public/sw.js`**
   - Added `'./intro-3s.mp4'` to the `ASSETS` install precache list so the intro video is precached and available offline alongside `splash-1080x1920.webp`, `splash-1179x2556.webp`, icons, and fonts.
   - Kept the PWA manifest and all install splash assets (`splash-1080x1920.webp`, `splash-1179x2556.webp`, `icon-*.png`) untouched.

3. **`web/server.mjs`**
   - Added `'.mp4': 'video/mp4'` to `TYPES` so local serving delivers `intro-3s.mp4` with the proper MIME type.

4. **`web/src/drivers.ts`**
   - Removed unused PIN/recovery runtime (`sha256Hex`, `createHashedSecret`, `verifyHashedSecret`, `createRecoveryItem`, `verifyRecoveryAnswers`, `REMINDER_QUESTIONS`, `MIN_RECOVERY_QUESTIONS`, `isValidPin`, `generateSalt`, `makeDriverId`).
   - Kept `DEFAULT_DRIVER_NAME = 'Driver'`, `MAX_DRIVER_NAME_LEN = 32`, `sanitizeDriverName`, `driverInitials`, `driverFileSlug`, and storage-compatibility types (`HASH_ALG`, `HashedSecret`, `RecoveryItem`) so existing multi-profile vault envelopes remain cleanly typed.

5. **`web/src/store.ts`** *(Lossless Migration & Gate Removal)*
   - **Removed** all PIN/lock/cooldown/multi-driver-UI/stayUnlocked runtime: `unlockedDriverId`, `isDriverGateOpen`, `getUnlockedDriverId`, `pendingAutoUnlockId`, `STAY_UNLOCKED_SPLASH_MS`, `computePendingAutoUnlock`, `getStayUnlocked`, `isStayUnlockedEffective`, `getPendingAutoUnlockId`, `completeAutoUnlock`, `setStayUnlocked`, `authCooldowns`, `AUTH_COOLDOWN_*`, `formatCooldownWait`, `getPinCooldownRemainingMs`, `getRecoveryCooldownRemainingMs`, `lockDriverSession`, `registerDriver`, `completeLegacyDriverSetup`, `unlockDriverWithPin`, `checkDriverRecoveryAnswers`, `resetDriverPinWithRecovery`, `changeDriverPin`, `updateDriverRecovery`, `removeDriverProfile`, `getDriverSummaries`.
   - **Lossless `bootFromStorage()`**:
     - **Storage keys unchanged:** `hos-sandbox-v1`, `hos-sandbox-v1-backup`, `hos-sandbox-v1-sim`, `hos-sandbox-undo-v1`.
     - **Multi-profile envelope (`__drivers.v === 1`):** Selects the active profile from recorded `activeId` (falling back to `lastUnlockedId` if present, otherwise the first valid profile in `order` / `profiles`), loads `parseSavedObj(pRaw.data)` directly (no PIN, no picker, no setup wizard), and restores stashed `undoRaw` / `simRaw` if live keys were cleared on a prior lock.
     - **Byte-preserved parked profiles:** Every non-active profile (`id !== activeId`) is kept as the **exact raw object** parsed from `hos-sandbox-v1` — never passed through `parseSavedObj` / `extractDriverData`, never reordered, never merged, never stripped, and never mutated by active-profile `setState`, `renameActiveDriver`, or `eraseAll`. Serializing back via `persistNow()` emits byte-identical JSON for every parked profile (including its `pin` hash, `recovery` items, logs, `undoRaw`, `simRaw`, and any extra fields).
     - **Active profile preservation:** Active profile's existing fields (including `pin`, `recovery`, `createdAt`, `disclaimerAckedAt`) stay preserved on disk while only `.data`, `.name`, `.undoRaw`, `.simRaw`, and `.disclaimerAckedAt` (on first disclosure ack) update in place. Obsolete vault-level `stayUnlocked` is not written back.
     - **Legacy single-profile save (no `__drivers`):** Loads `topState` directly with zero data changes, restores live undo/sim, and defaults profile name to `"Driver"`.
     - **Fresh install (empty storage):** Initializes `INITIAL_STATE` with an in-memory default `"Driver"` profile without writing to `localStorage` until the user interacts.
   - **Editable single-profile name:** Added `getActiveDriverId()`, `getActiveDriverName()` (defaults to `"Driver"`), `useActiveDriver()`, and `renameActiveDriver(newName)` (no PIN required; rejects blank names; never checks against or leaks parked profile names; never mutates parked profiles).
   - **Pre-subscribe tearing fix in `useStore()` and `useActiveDriver()`:** Re-checks current snapshot inside `useEffect` right after subscribing (`if (state !== snap) tick(...)`), preventing a missed re-render if a fast tap (e.g., tapping the Disclosure button right as the intro unmounts) mutates state between render and effect mount.
   - **Test-harness compatibility:** Exported `setIntroBypassForTest(bypass)` (and kept `setDriverGateBypassForTest` as an alias) solely for pre-existing headless DOM/SSR unit suites so they do not wait 3.5s on the intro animation; never called by app code.

6. **`web/src/driver-ui.tsx`** *(Launch Intro & Simplified Settings Driver Card)*
   - Kept `CLOCK14_DISCLAIMER_TEXT` and `DisclosureModal` ("Before you start") **verbatim** — this remains the app's one-time non-ELD legal fence on first run.
   - Removed `StartupSplash` (driver picker, PIN keypad, 4-step registration wizard, legacy upgrade wizard, Forgot-PIN recovery, Stay unlocked checkbox), `PinKeypad`, `RecoveryEditor`, and `ActiveDriverStrip`.
   - Added **`LaunchIntro`**:
     - Sequence: pure `#000000` BLACK screen (`phase="black-in"`, video `opacity: 0`) → quick fade IN (`60ms` delay, `220ms ease-out`) to `<video src="./intro-3s.mp4" muted playsInline autoPlay preload="auto" controls={false} disablePictureInPicture disableRemotePlayback>` → on video `ended` (~3.0s) quick fade back to BLACK (`phase="black-out"`, `220ms ease-in`) → unmounts and shows Now (or `DisclosureModal` if `!disclaimerAcked`).
     - **Tap-to-skip:** Clicking/tapping anywhere on `.launch-intro` (or pressing `Enter` / `Space` / `Escape`) cancels all timers, pauses the video, and lands immediately on Now (or `DisclosureModal` on true first run). Uses `onClick` so there is zero ghost-click bleed-through onto underlying buttons.
     - **Safety & fallback:** Hard safety timeout (`INTRO_HARD_TIMEOUT_MS = 3500ms`) guarantees landing on Now even if the video stalls or autoplay hangs. On video `error`, rejected `play()` promise, or `1200ms` startup stall, falls back gracefully to `.launch-intro-fallback` (existing `splash-*.webp` art) for `900ms` then fades out cleanly to Now (still bounded by the 3500ms hard timeout).
     - **`prefers-reduced-motion: reduce`:** Checked before mounting `LaunchIntro` (and belt-and-suspenders inside `LaunchIntro`), so no `<video>` element is ever mounted and the user goes straight to Now.
   - Simplified **`DriverSettingsCard`** in More/Settings:
     - Shows avatar initials, current profile name (default `"Driver"`), and a direct editable `"Driver name"` input + `"Save name"` button — no PIN required, no Switch driver, no Stay unlocked, no Change PIN, no Recovery questions, no Remove driver, and no Add a driver affordance anywhere.

7. **`web/src/app.tsx`**
   - Wired `LaunchIntro` into `App()` with `useActiveDriver()`.
   - Preserved home-screen shortcuts (`?go=load`, `?go=stopped`, `?go=recap`): captured on mount, URL cleaned immediately, held in `pendingGoRef` while `showIntro` is true, and applied via `applyGo(go)` as soon as the intro ends or is tapped to skip (or immediately under `prefers-reduced-motion`).
   - Removed `<ActiveDriverStrip>` from `NowTab` and removed `lockDriverSession` / `stayUnlocked` props from `AppShell` and `SettingsTab`.
   - Kept Settings header pill (`data-settings-driver-name`), JSON export (`exportState` / `downloadExport`), PDF planning worksheet (`worksheetFilename` / `LogSummaryReport`), and bug reports (`buildDiagnosticsSnapshot` / `bugReportMailtoHref` / `reportBug`) intact with **zero** changes to the bug-report diagnostics allowlist and **zero** leakage of PIN/recovery/parked-profile material.

8. **`web/public/styles.css`**
   - Replaced obsolete `.splash-app`, `.driver-tile`, `.pin-*`, `.driver-strip`, `.stay-pill`, and `.splash-stay-card` rules with `.launch-intro`, `.launch-intro-video` (`object-fit: cover` on portrait `max-aspect-ratio: 3/4`, `object-fit: contain` over `#000` on wider viewports), `.launch-intro-fallback` (existing `splash-*.webp`), fade transitions, reduced-motion resets, and `.driver-name-form`.

---

## 2. Engine Hash, Bundle Size & Asset Weight

- **Engine aggregate SHA-256** (`find engine -type f -not -path '*/node_modules/*' | sort | xargs sha256sum | sha256sum`):
  - Expected: `0949296e6d02b6ce368e33e02e194426ef2b10c58fc4afc7c191f0fc6797208d`
  - Observed: `0949296e6d02b6ce368e33e02e194426ef2b10c58fc4afc7c191f0fc6797208d` (**IDENTICAL**)
- **Built bundle size:**
  - `web/dist/app.js`: **708,929 bytes** (`692.3kb` reported by esbuild; down **−33,069 bytes** from `slidepatch`'s `741,998 bytes` / `724.6kb`)
  - `web/dist/styles.css`: **212,709 bytes** (down **−9,469 bytes** from `slidepatch`'s `222,178 bytes`)
- **Total added asset weight:**
  - `web/public/intro-3s.mp4` (shipped to `web/dist/intro-3s.mp4`): **608,134 bytes** (~593.9 KiB)
  - Net shipped delta (`dist/app.js` + `dist/styles.css` + `dist/intro-3s.mp4`): **+565,596 bytes**
- **localStorage keys:** Strictly unchanged (`hos-sandbox-v1`, `hos-sandbox-v1-backup`, `hos-sandbox-v1-sim`, `hos-sandbox-undo-v1`).

---

## 3. New `NP1`–`NP5` Pins (`web/test/dom/nopin.mjs`, wired into `npm run dom` / `npm run smoke`)

| Pin | What It Verifies | UTC | America/Chicago |
| --- | --- | --- | --- |
| **`NP1`** | Fresh install reaches Now with NO PIN step, NO driver picker, NO recovery questions anywhere in the flow; `"Before you start"` non-ELD disclosure modal is the only gate; lands on Now with default name `"Driver"` and zero Switch/Add/Stay-unlocked/Change-PIN affordances | **PASS** | **PASS** |
| **`NP2`** | Intro plays in exact order (`black-in` → `playing` with muted/playsinline/autoplay/no-controls `./intro-3s.mp4` → `black-out` → Now on video end) AND tapping anywhere during the intro lands on Now immediately | **PASS** | **PASS** |
| **`NP3`** | Lossless 2-profile migration: seeds two profiles with distinct logs, PIN hashes, recovery items, `undoRaw`, and custom fields; opens on recorded `activeId` (Beta), mutates & renames Beta, confirms Alpha's stored JSON in `__drivers.profiles` is **byte-identical**; also tests `activeId: null` fallback to first profile (Alpha) while Beta stays **byte-identical** | **PASS** | **PASS** |
| **`NP4`** | With `prefers-reduced-motion: reduce` emulated, zero `<video>` element or playback occurs and user reaches Now immediately | **PASS** | **PASS** |
| **`NP5`** | After the full flow, only the 4 allowed `localStorage` keys exist, `engine/` aggregate SHA-256 matches `0949296e6d02b6ce368e33e02e194426ef2b10c58fc4afc7c191f0fc6797208d`, and `buildDiagnosticsSnapshot` has the exact unchanged 14-key allowlist with zero PIN/recovery/name/vault leakage | **PASS** | **PASS** |

---

## 4. Converted Legacy Pins (Exact Mapping — Zero Coverage Dropped)

| File | Old Pin(s) | Converted To |
| --- | --- | --- |
| `web/test/smoke.mjs` | `geminifix2` `(f)` `downloadExport(S.getState())` expected `clock14-YYYY-MM-DD.json` (when empty vault returned `""`) | Expects `clock14-driver-YYYY-MM-DD.json` (reflecting default profile name `"Driver"`) **and** additionally pins anonymous `downloadExport(S.getState(), '') === clock14-YYYY-MM-DD.json` |
| `web/test/dom/driver-test-seed.mjs` | `unlockSplashInBrowser(page)` tapped driver tile & 4-digit PIN keypad | Replaced with `skipIntroInBrowser(page)` (aliased as `unlockSplashInBrowser` for `polish.mjs`, `layout.mjs`, `lebrowser.mjs`, `auditfix.mjs`) tapping `[data-launch-intro="1"]`; `wrapDriverSeed` still builds a real v1 vault with PIN/recovery hashes so browser lanes exercise lossless vault boot |
| `web/test/dom/drivers.mjs` | `DR1` (artwork splash + empty prompt + Add a driver) | Fresh launch renders `LaunchIntro` (`black-in` → `playing` muted/playsinline/autoplay `./intro-3s.mp4`), zero picker/PIN/Add-driver UI, CSS + SW precache contract for `./intro-3s.mp4` & `./splash-*.webp` |
| `web/test/dom/drivers.mjs` | `DR2` (registration disclosure + PIN + recovery + secret scan) | First-run tap-skip intro → one-time `"Before you start"` disclosure → Now as `"Driver"`, zero PIN/recovery/picker steps, allowed-keys invariant |
| `web/test/dom/drivers.mjs` | `DR3` (1 & 2+ driver splash + cross-driver salt scan) | Lossless 2-profile migration: opens directly on recorded `activeId`, falls back to first profile when `activeId` is null, keeps parked profile byte-identical |
| `web/test/dom/drivers.mjs` | `DR4` (wrong PIN / right PIN / no recurring disclosure) | Returning launch (`disclaimerAcked=true`): natural intro lifecycle (`black-in` → `playing` → `black-out` → Now) with zero disclosure popup and zero PIN gate |
| `web/test/dom/drivers.mjs` | `DR5` (Forgot-PIN recovery) | Settings `DriverSettingsCard` editable name: updates name without PIN, rejects blank name, updates Settings header pill, byte-preserves parked profile |
| `web/test/dom/drivers.mjs` | `DR6` (per-driver separation + P4(b) export isolation) | **Preserved** P4(b) export/PDF/bug-report isolation against a 2-profile vault (active JSON, `downloadExport` slug, PDF worksheet, anonymous `exportState(s, '')` — zero parked logs/vault/PIN/recovery) |
| `web/test/dom/drivers.mjs` | `DR7` (P3 stashed undo/sim across new-driver registration) | Active profile's stashed `undoRaw` & `simRaw` restore on cold boot when live keys were cleared, while parked profile stashes remain byte-identical |
| `web/test/dom/drivers.mjs` | `DR8` (PIN cooldown) | Intro safety: video `error` triggers splash-art fallback (`data-intro-fallback="1"`) → lands on Now; verifies `INTRO_HARD_TIMEOUT_MS === 3500` |
| `web/test/dom/drivers.mjs` | `DR9` (recovery cooldown) | Keyboard skip (`Escape`) exits intro immediately; `prefers-reduced-motion: reduce` mounts zero `<video>` and lands straight on Now |
| `web/test/dom/drivers.mjs` | `DR10` (legacy single-driver migration + guided PIN setup) | Pre-`drivers1` save (`disclaimerAcked=true`) opens directly with 100% logs, rules, dayCloses, legacy undo, default `"Driver"`, zero setup wizard, zero new storage keys |
| `web/test/dom/drivers.mjs` | `DR11` (legacy `disclaimerAcked=false` during guided setup) | Pre-`drivers1` save (`disclaimerAcked=false`) goes intro → one-time disclosure modal → Now with legacy logs intact and zero PIN gate |
| `web/test/dom/drivers.mjs` | `DR12` (`stayUnlocked` toggle in registration & Settings) | Verifies complete absence of Stay unlocked, Switch driver, Change PIN, Update recovery, Remove driver, Add driver across Now & Settings; old `stayUnlocked: true` on disk opens cleanly, strips `stayUnlocked`, preserves parked profile |
| `web/test/dom/drivers.mjs` | `DR16` (B2 store-level `stayUnlocked` refusal + N2 shared PIN cooldown) | Lossless durability: parked profile stays byte-identical across active status edits, rename, `eraseAll()`, and `reloadVaultFromStorage()` |
| `web/test/dom/drivers.mjs` | `DR13`, `DR14`, `DR15`, `DR17`, `DR18`, `DR19` | **Preserved verbatim** (ELD screenshot/drift/reseed, PDF/scratchpad/bug-email/backup-nudge/iOS note, SplitTab custom clocks, Pick-your-ELD offline guide, Bug-report mailto privacy fence + strict 14-key diagnostics allowlist check against 2-profile vault with PIN/recovery hashes) |
| `web/test/dom/drivers-relaunch.mjs` | `DRR1`–`DRR14` (2-process splash lock / `stayUnlocked` / B2 re-arm pins) | Converted to `DRR1`–`DRR9` true two-process cold relaunches: `DRR1` fresh→returning intro/disclosure/rename, `DRR2` P1 Undo survival, `DRR3` 2-profile migration with recorded `activeId` + parked byte-identity, `DRR4` P2 sim-clock quarantine survival, `DRR5` 2-profile `activeId: null` fallback + parked byte-identity, `DRR6` legacy pre-`drivers1` save + undo, `DRR7` `?go=load` & `?go=stopped` after intro skip, `DRR8` `prefers-reduced-motion` direct boot & `?go=load`, `DRR9` legacy `stayUnlocked: true` cleanup + parked byte-identity |
| `web/test/dom/auditfix.mjs` | Multi-driver splash/PIN/recovery/4-driver Splashart sections (lines 520–1067) | Converted to real-Chromium `nopin` sections: fresh launch black intro + muted/playsinline `intro-3s.mp4` (`video/mp4`) → tap-skip → one-time disclosure (412×915 & 360×740) → Now as `"Driver"` → reload without recurring disclosure → Settings rename without PIN & zero legacy PIN/multi-driver controls → C1 read-aloud timing → P1 Undo across hard reload → P2 sim quarantine across hard reload → legacy pre-`drivers1` browser migration → 2-profile lossless migration across `night`/`day`/`winddown` at 360×640 → real-Chromium `reducedMotion: 'reduce'` + `?go=load` → real-Chromium `?go=stopped` after intro skip |
| `web/test/dom/polish.mjs`, `layout.mjs`, `lebrowser.mjs`, `auditfix.mjs` | Static test server `TYPES` maps | Added `'.mp4': 'video/mp4'` |

---

## 5. Full Local Test Matrix Results (Run Sequentially in Foreground)

All lanes ran sequentially in the foreground (browser lanes with `HOS_BROWSER=/usr/bin/chromium HOS_PLAYWRIGHT=/home/lae/.hermes/hermes-agent` against `web/dist`, clock ~13:15–13:55 CT, outside the 00:00–03:00 CT seed window). Zero failures and zero flake reruns needed.

| # | Lane | Command | Result | Notes |
| --- | --- | --- | --- | --- |
| 1 | **Build** | `npm run build` | **PASS** (exit 0) | `tsc --noEmit` clean; `dist/app.js` 692.3kb (708,929 B); `dist/styles.css` 212,709 B; `dist/intro-3s.mp4` 608,134 B |
| 2 | **Smoke (UTC)** | `TZ=UTC npm run smoke` | **PASS** (exit 0) | `typecheck`, `contrast` (44/44 × 3 themes), `nightlight`, `ocr-bundle`, `smoke.mjs`, and all 20 DOM suites incl. `myweek` (20/20), `drivers` (19/19), `drivers-relaunch` (9/9), `logpatch` (8/8), `nopin` (5/5) |
| 3 | **Smoke (CT)** | `TZ=America/Chicago npm run smoke` | **PASS** (exit 0) | All sub-suites green incl. `drivers` (19/19), `drivers-relaunch` (9/9), `logpatch` (8/8), `nopin` (5/5) |
| 4 | **Revisions** | `TZ=America/Chicago` bundled `test/dom/revisions.mjs` | **PASS** (**89/89**) | All strip, haptic, removals, nav-gear, transitions, plan-dissolve, logpin, and motion-system pins green |
| 5 | **Gemini** | `TZ=America/Chicago` bundled `test/dom/gemini.mjs` | **PASS** (**20/20**) | All pins green |
| 6 | **Auditfix** | `TZ=America/Chicago node test/dom/auditfix.mjs` | **PASS** (**193/193**) | `AUDITFIX OK`, zero page errors |
| 7 | **Polish** | `npm run polish` | **PASS** (**295/295**) | `POLISH OK` on first run, zero page errors |
| 8 | **Layout** | `npm run layout` | **PASS** (**425/425**) | `LAYOUT OK`, zero page errors (incl. slidepatch Log swipe & motion-system pins) |

---

## 6. Flagged Observations (Not Changed)

- **Bug-report email disclosure copy (`data-bug-email-disclosure`):** Kept verbatim (`"Sends your clock log and app state so we can diagnose the problem. No PIN, no account info."`). It remains strictly accurate (no PIN or account info is sent, and `buildDiagnosticsSnapshot` is unchanged) and preserves `DR19`.
- **Parked profiles on `eraseAll()`:** `eraseAll()` in Settings → Data clears the active profile's logs/drafts/current status while leaving parked multi-driver profiles in `__drivers.profiles` byte-preserved, matching the lossless migration contract ("not deleted, not merged, not rewritten"). If a future patch re-enables multi-driver, those parked profiles remain intact.
- **PWA install splash images (`splash-1080x1920.webp`, `splash-1179x2556.webp`):** Retained in `web/public/`, `index.html`, and `sw.js` per spec ("The PWA manifest / install splash assets stay as they are") and also reused as the graceful fallback frame for `.launch-intro-fallback` if `intro-3s.mp4` ever fails to load or autoplay is blocked.
- **Service worker `Range` request behavior offline:** `sw.js` precaches `./intro-3s.mp4` via `caches.open(CACHE).then((c) => c.addAll(ASSETS))` and serves cached responses on offline fallback like all other public assets. Left `sw.js`'s fetch handler untouched to keep the SW diff minimal and preserve `c3.mjs` `M14f`; if iOS Safari offline video playback ever demands a `206 Partial Content` range synthesizer from the SW cache, the `.launch-intro-fallback` + `3500ms` hard timeout ensures the app still opens cleanly without ever stalling.
