# REVIEW — `nopin` (Clock 14 / HOS Sandbox)

**Verdict: SHIP**

**Reviewer:** Opus (independent, read-only). **Date:** 2026-11-29.
**Patch:** `~/hos-build/work-nopin`. **Baseline:** `~/hos-build/work-slidepatch`.
No code in either tree was edited. All probes ran in `/tmp/nopin-probe` and in a scratch copy at `/tmp/nopin-build`.

I found no blockers. Migration is lossless. I seeded storage with a real two-driver envelope written by the baseline app, and the parked profile stayed byte-identical under every write path, including `eraseAll`. Nothing leaks through exports or diagnostics. The intro always lands, even when the video hangs. Gate removal is complete, and the disclosure is unchanged. One finding (M1) needs an owner decision about the Erase copy. Fixing it is cheap, but it does not block shipping.

---

## What I verified

| Area | Method | Result |
|---|---|---|
| Parked-profile byte preservation | **Probe.** I used the **baseline** store (`registerDriver` ×2, with real PIN and recovery hashes, unicode notes, undo) to write a genuine old-format envelope. I then booted the **nopin** store on it and ran `setState` → `renameActiveDriver` → the eraseAll patch → `dismissIosInstallNote` → `syncActiveUndoRaw` → sim on/off → `reloadVaultFromStorage` → `setState`. After each step I checked that the parked profile's original JSON substring is still present verbatim and that it re-serializes identically. | **BYTE-IDENTICAL after every step, in all 6 variants:** recorded `activeId`; Alpha active; `activeId:null`; `activeId` pointing at a missing profile; `stayUnlocked:true` plus an unknown vault field; primary save corrupt so boot falls back to backup. |
| Active-profile selection | Probe (same variants) | Recorded `activeId` is honored. If it is null or missing, the first profile in `order` is used. |
| Active profile keeps its PIN/recovery fields on disk | Probe | Yes: `pin` and `recovery` (2 items) are kept, along with the extra keys. |
| Export leak | Probe: regex on `exportState()` output for salt, hash, `__drivers`, recovery, and the other driver's notes | No leak. `exportState` (`store.ts:2804`) builds its object field by field and `State` never carries `__drivers` (`parseSavedObj` strips it, `store.ts:511`). |
| Bug-report diagnostics | Read `buildDiagnosticsSnapshot` (`app.tsx:422`) and `bugReportMailtoHref` (`app.tsx:476`). NP5 and DR19 pin the 14-key allowlist. | Unchanged. Builds from `State` only and never reads storage. |
| Share/print paths | Read. `shareVerdictText` (`app.tsx:368`) shares only the verdict sentence. The print path renders `LogSummaryReport` from the active `State`. | No vault access. No code outside `store.ts` reads `hos-sandbox-v1`. |
| Intro: stuck-black paths | **Probe** (synthetic DOM, mocked `HTMLVideoElement.play`) | `play()` never settles: fallback at 1211 ms, gone at 2382 ms. `play()` rejects: fallback right away, gone at 1166 ms. `play()` throws: gone at 1171 ms. `play()` resolves but the video never ends (mid-play stall): hard timeout, gone at 3549 ms. In every case the disclosure modal showed next on first run. **No stuck path.** |
| Intro: tap-skip, reduced motion, `?go=` | Read the code and ran the real-Chromium `auditfix` lane in the scratch copy | 193/193 pass, including real-Chromium reduced-motion + `?go=load` (no `<video>`) and `?go=stopped` after tap-skip. Sheets are suppressed until the disclosure is acknowledged (`visibleSheet` requires `s.disclaimerAcked`, `app.tsx:13428`), so a shortcut cannot get past the disclosure. |
| Disclosure unchanged | md5 of `CLOCK14_DISCLAIMER_TEXT` and of the whole `DisclosureModal` function, both trees | Identical (`6ca834ee…`, `23c816a7…`). Still gated by persisted `disclaimerAcked`, so it shows once. |
| Gate removal | grep of `src/` for PIN, recovery, unlock, stay-unlocked, switch/add driver | Only the storage types (`drivers.ts:13-23`, `DriverProfile.pin/recovery`) and comments remain. No reachable PIN, picker or recovery code. Rename (`store.ts:973`) needs no PIN. |
| Engine hash | `find engine … \| sha256sum` | `0949296e6d02b6ce368e33e02e194426ef2b10c58fc4afc7c191f0fc6797208d`, matches. |
| `dist` matches source | Rebuilt in scratch copy (`npm run build`, tsc clean) and diffed `app.js` after normalizing the build stamp and chunk hashes | Identical. `app.js` 708,929 B, `styles.css` 212,709 B. The only file added to dist is `intro-3s.mp4`. |
| Video asset | ffprobe plus an MP4 box walk | H.264 High, yuv420p, 704×1248, 3.000 s, video stream only, `moov` before `mdat` (faststart). 608,134 B; public and dist sha256 match. Plays on iOS. |
| ELD / record-of-duty copy | grep for "logbook of record", ELD-compliant, "is an ELD", etc. | Nothing found. The only match is the disclaimer's "does not replace your record of duty status". |
| Suites I ran (scratch copy, `TZ=America/Chicago`) | | `nopin` 5/5, `drivers` 19/19, `drivers-relaunch` 9/9, `auditfix` 193/193. I did **not** re-run polish, layout, revisions, gemini or the full smoke; for those I am relying on the handoff. |

---

## Findings, by severity

### M1 — Owner decision needed. "Erase all data" leaves hidden driver profiles and PIN/recovery hashes on the phone, and the copy says otherwise
- **Where:** `web/src/app.tsx:12854` (button "Erase all data"), `:12945` (sheet title "Erase everything on this phone?"), `:12924-12927` (`eraseAll` only patches the active `State`).
- **What happens:** `eraseAll` clears the active driver's log. Every parked profile stays in `hos-sandbox-v1` and in `-backup`: name, full logs, undo, and the salted PIN hash plus recovery-answer hashes. The active profile's own `pin` and `recovery` stay too. The probe confirmed parked profiles are byte-identical and the active PIN is still present after the eraseAll patch. The same thing happened in the baseline, but there the other drivers were visible in the picker. Now they are invisible, and there is **no UI path at all** to remove them.
- **Why it matters:** A driver who erases before handing the phone over believes everything is gone. A 4-digit PIN is only 10,000 candidates, so even with 2048 rounds of SHA-256 anyone who can read storage (devtools, a device backup) recovers it offline in well under a second. People often reuse PINs.
- **Not a lossless-migration bug.** The owner explicitly mandated byte preservation, so the code is behaving as specified. The issue is the copy.
- **Fix options (owner picks):**
  - (a) **Copy only, no logic change. Recommended for this patch.** Change the title to "Erase your log on this phone?" and the button to "Erase my log". Optionally add one line: "Profiles from earlier versions of the app are kept, hidden, until a future update."
  - (b) Defer purging to the future multi-driver patch, and add a note to that brief.
  - (c) If the owner prefers privacy over preservation, eraseAll could also clear `__drivers` and the backup. That reverses the preservation decision, so it needs an explicit owner sign-off.
- **Verification:** Probe-verified (data retained). Severity is reasoned.

### L1 — Confirm with owner: the intro plays on every cold launch, including home-screen shortcuts
- **Where:** `web/src/app.tsx:13180-13181` (`introDone` starts `false` on every mount unless reduced motion is on); pinned by DR4, DRR1 and DRR7.
- The brief says "first run = 3-second teaser intro". The patch plays it on **every** cold launch, and it also holds `?go=stopped` ("I stopped") behind it for up to 3.5 s unless the driver taps.
- If the owner meant first run only, gate `showIntro` on `!s.disclaimerAcked`, or on a new additive flag in the vault. If the owner meant every launch, consider skipping the intro when `readGo()` returns a shortcut: shortcuts are quick actions.
- **Verification:** Reasoned (behavior read from code and the pins).

### L2 — The vault envelope is rewritten in a way that is not purely additive
- **Where:** `web/src/store.ts:826-832` rebuilds the vault as `{v, activeId, order, profiles, iosInstallNoteDismissed?}`.
- On the first persist this drops `stayUnlocked` (intended, pinned by DR12 and DRR9), `lastUnlockedId`, and any other unknown vault-level key. The probe confirmed a `futureField` was dropped. `order` is also re-normalized: duplicates and invalid ids are removed, and the active id is put first if it was missing. Profiles themselves are untouched.
- The baseline sanitizer dropped the same things, so there is no regression. But the brief says "persisted changes additive-only".
- **Fix if strict additive-only is wanted:** `const { stayUnlocked: _s, ...vaultRest } = rawVault; const v = { ...vaultRest, v: 1, activeId, order, profiles }`. Removing `stayUnlocked` should stay, since keeping it would contradict DRR9.
- **Verification:** Probe-verified.

### L3 — On boot, the active driver's data now comes from `profile.data` instead of the top-level save
- **Where:** `web/src/store.ts:783` (`activeState = isObj(pRaw.data) ? parseSavedObj(pRaw.data) : topState`).
- The baseline did the reverse: it treated the top-level save as the freshest write and copied it into `profiles[activeId].data` (removed lines in the old `bootFromStorage`).
- For anything the baseline wrote the two are always identical: baseline `setState`, `dismissIosInstallNote`, `activateDriverProfile` and `removeDriverProfile` all update both in the same `setItem`. So this causes no data loss today.
- **Defensive suggestion:** when `pickedRecordedActive`, prefer `topState`, matching baseline semantics. If the two ever diverge, the current code would silently roll the active driver back to an older snapshot.
- **Verification:** Reasoned. I traced every baseline write path; the probe with real baseline output matched.

### L4 — Test gap: no test exercises the intro's hard timeout, `play()` rejection, or stall fallback
- **Where:** `web/test/dom/drivers.mjs:405-424`. The DR8 title claims "hard timeout (~3.5s) guarantees Now even when video stalls silently", but the assertion only checks `A.INTRO_HARD_TIMEOUT_MS === 3500`, which is vacuous for behavior. NP2 and NP4 run where `video.play` is undefined, so they go through the "synthetic DOM" branch (`driver-ui.tsx:160-163`), which real browsers never take.
- The behavior is correct (see my probe above). It is just not pinned.
- **Fix:** add a pin that patches `play` and `pause` onto the `<video>` node before mount. Covers: (i) `play()` never settles, so it must be gone within 3.6 s; (ii) `play()` rejects, so it goes to `data-intro-phase="fallback"` and is gone within about 1.3 s; (iii) `play()` resolves but no `ended` arrives, so it is gone within 3.6 s. My working probe is at `/tmp/nopin-probe/intro-probe.mjs` (it patches the shim's Node `appendChild`/`insertBefore` to attach `play`/`pause` to video nodes).
- **Related nit:** the NP3, DR3 and DR16 fixtures are hand-built. Consider adding one fixture **generated by the baseline store** (my `/tmp/nopin-probe/gen-old.mjs` approach), so the migration test exercises real old output, not a hand-built approximation of it.
- **Verification:** Read, then probe-verified that the behavior itself is correct.

---

## Non-blocking nits

1. **The hard timeout can clip the natural fade-out on slower devices.** It starts at mount (`driver-ui.tsx:141`), but the 3.0 s video only starts once `play()` resolves (typically 100–400 ms on a phone). The natural end plus the 220 ms fade comes to about 3.3–3.6 s, so some launches get an abrupt cut at 3.5 s instead of a fade. Cosmetic. Either arm the hard timeout relative to first `playing` with a 3.5 s ceiling from mount on the stall path, or raise it to about 3.8 s.
2. **SW and Range requests** (`web/public/sw.js:12-18`). Chrome fetches media with `Range`, the server returns 206, `r.ok` is true, and `cache.put` rejects on partial responses, giving an unhandled rejection in the SW on each such launch. Guard with `r.status === 200`. Offline on iOS, `caches.match` returns the full 200 for a Range request and Safari may refuse it, which sends the intro to the splash-art fallback (bounded at about 1.1 s). Benign; the handoff already notes it.
3. **Install time.** `addAll` is all-or-nothing, and the mp4 adds 608 KB to the precache. On a flaky truck-stop connection a first-visit SW install is a bit more likely to fail and retry. Acceptable.
4. **Keyboard skip** (`Enter`/`Space`/`Escape`, `driver-ui.tsx:183`) only works once the intro element has focus, and nothing focuses it. Add `autoFocus`, or focus it from the ref in the effect.
5. **Bug-report disclosure** "No PIN, no account info." (`app.tsx:12831`) now mentions something the user never sees. It is still accurate, and DR19 pins it. Leave it unless the owner wants it reworded.
6. **Export defaults.** `exportState` and `downloadExport` now include `driverName: "Driver"` and produce the filename `clock14-driver-YYYY-MM-DD.json` by default. This is intentional and pinned in smoke.mjs, just noting the behavior change.
7. **What "byte-preserved" rests on.** It relies on `JSON.parse` followed by `JSON.stringify` reproducing the original text. That holds for anything the app wrote (it always wrote with `JSON.stringify`). It would not hold for hand-edited storage: `1.0`, `é` escapes, duplicate keys, or integer-like keys out of order. Not a real-world concern, but the handoff should say "byte-identical for app-written data".
8. **Test hooks in the production bundle.** `setDriverGateBypassForTest`, `setIntroBypassForTest` and `reloadVaultFromStorage` are re-exported from `app.tsx`. Harmless.

---

## Summary for the builder
- Nothing blocks SHIP.
- If the owner agrees, apply the **M1 copy change (option a)** before deploy. It is two strings and needs no logic change.
- Raise **L1** (intro on every launch, and shortcuts) with the owner.
- **L2–L4** and the nits can go in a follow-up patch. The most useful of them is the L4 behavioral intro pin.
