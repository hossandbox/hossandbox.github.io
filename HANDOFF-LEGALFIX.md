# HANDOFF — Clock 14 LEGALFIX Build (Neon Lane)

**Date:** 2026-12-03  
**Tree:** `~/hos-build/work-legalfix`  
**Builder:** Neon (Antigravity)  
**Status:** **ALL VERIFICATION SUITES GREEN (0 FAILURES)** · Engine byte-identical · Handoff complete

---

## ⚠ OPEN ENGINE-BOUNDARY QUESTIONS FOR OWNER (Hard Constraint: `engine/` Untouched)

Per the hard constraint, `engine/` was kept **100% byte-identical** (`0949296e6d02b6ce368e33e02e194426ef2b10c58fc4afc7c191f0fc6797208d`). Everything reachable outside `engine/` was implemented and verified; two engine-level residuals remain for a future engine-authorized pass:

1. **F-01 — Adverse Driving + 16-Hour Big Day Stacking (`engine/src/shift.ts:253–258`):**
   - **Fixed outside `engine/`:**
     - `web/src/app.tsx:1598–1613` (`toggleException`): toggling Adverse ON automatically clears 16-Hour on the same shift, and toggling 16-Hour ON automatically clears Adverse — drivers can no longer create a stacked state via the UI.
     - `web/src/app.tsx:4261–4267` (`ExceptionsSheet`): if a legacy/imported save already carries both keys on the same shift, an explicit warning banner (`data-exceptions-stack-warn="1"`) tells the driver they do not stack past 16h, no carrier can authorize an 18h window, and to turn one off; the footnote also states do-not-stack.
     - `web/src/legal.ts:268–343, 848–864`: `previewExceptionClock` strips the opposite shift key before computing previews so "Can I Legally Use It?" never previews an 18h window; `stackWarning` and YES explanations state the 16h federal cap and that no carrier can authorize 18h.
     - `web/src/motel.ts:333–356`: strips Adverse when evaluating the 16-hour Big Day so Motel never projects an 18h window.
   - **Remaining inside `engine/` (skipped per hard constraint):** `engine/src/shift.ts:253–258` (`shiftLimits`) still adds `+120` for `adverse` and `+120` for `sixteen` independently (`14h + 2h + 2h = 18h`). If a **legacy or imported JSON save** already has *both* `adverseShifts` and `sixteenHourShifts` set for the current shift (or if `evaluate()` is called directly with both keys active on one shift), `engine/src/shift.ts` will still return an 18h window to Now/Timeline/planners until the driver toggles one off in `ExceptionsSheet`.
   - **Owner decision needed:** In the next engine-authorized patch, cap `window` at `16h` (`960` min) inside `engine/src/shift.ts:253–258` (and/or deduplicate overlapping shift keys in `sanitizeConfig`).

2. **F-07 — Short-Haul 30-Minute Break Exemption Past Hour 14 (`engine/src/shift.ts`):**
   - **Fixed outside `engine/`:**
     - Conditional copy updated in all three surfaces (`web/src/app.tsx:13301`, `web/src/motel.ts:607`, `web/src/rollout.ts:487`), stating the daily 150-air-mile / 14h-release conditions and citing `§395.3(a)(3)(ii)` alongside `§395.1(e)`.
     - Motel behavior updated (`web/src/motel.ts:355, 398`): Big Day evaluation runs with `shortHaul: false` and sets `shortHaulExempt = !!cfg.shortHaul && !bigDayApplied`, so Motel does not suppress the mandatory 30-minute break when a 16-hour Big Day is applied.
   - **Remaining inside `engine/` (skipped per hard constraint):** On the live shift (Now / Timeline / WhySheet / engine-backed planners), `engine/src/shift.ts` still suppresses the 30-minute break (`breakRemaining = Infinity`) whenever `config.shortHaul === true`, even if `sixteenHourShifts` is toggled ON for the shift or elapsed window passes 14h.
   - **Owner decision needed:** In the next engine-authorized patch, end the `shortHaul` break suppression inside `engine/src/shift.ts` whenever the shift uses `sixteenHourShifts` or exceeds 14 hours.

---

## 1. Engine Aggregate SHA-256 Confirmation

Command (`computeEngineAggregateSha256` from `web/test/dom/startup.mjs` / `find engine -type f -not -path '*/node_modules/*' | sort | xargs sha256sum | sha256sum`):

| Checkpoint | Aggregate SHA-256 | Match |
| --- | --- | --- |
| Expected | `0949296e6d02b6ce368e33e02e194426ef2b10c58fc4afc7c191f0fc6797208d` | — |
| Before verification | `0949296e6d02b6ce368e33e02e194426ef2b10c58fc4afc7c191f0fc6797208d` | **BYTE-IDENTICAL** |
| After verification | `0949296e6d02b6ce368e33e02e194426ef2b10c58fc4afc7c191f0fc6797208d` | **BYTE-IDENTICAL** |

---

## 2. Per-Item Disposition — All 22 Consolidated Fixes (§4.1) & Items 2–6

### 2.1 Item 1 — The 22 Consolidated Legal/Copy Fixes (`AUDIT-COMPARISON.md §4.1`)

| # | Severity | Audit ID(s) | Status | Files & Lines Touched | Summary of Change |
| --- | --- | --- | --- | --- | --- |
| 1 | CRITICAL | Argon F-01 (Opus #1, #13) | **Partially done (all non-engine done; engine cap flagged above)** | `web/src/app.tsx:1598–1613, 4261–4267`; `web/src/legal.ts:268–343, 848–864`; `web/src/motel.ts:333–356` | Made `toggleException` mutually exclusive on the same shift; added stacking warning banner + do-not-stack footnote in `ExceptionsSheet`; stripped opposite exception in `legal.ts` preview and `motel.ts` Big Day evaluation; replaced stacking copy with federal 16h cap & no-carrier-authority wording. `engine/src/shift.ts:253–258` untouched per hard constraint. |
| 2 | HIGH | Argon F-02 (Opus #5, #9) | **Done** | `web/src/legal.ts:527–529, 577–584` | Rewrote PC Q1 ("relieved from work after loading or unloading and forced off the shipper/receiver lot (or told to move by a safety official)") & detail; headline → "Allowed under FMCSA guidance — VERIFY CARRIER POLICY before using PC."; standing reminder adds "Select PC on your ELD before moving". |
| 3 | HIGH | Argon F-03 (Opus #4) | **Done** | `web/src/legal.ts:446, 477–499` | Added Question 3 (`id: 'causation'`) checking whether the run could safely finish within normal 11/14 limits without the unexpected delay; attributed 30-min break non-qualifying rule to `FMCSA 2020 HOS FAQ Q11` (`legal.ts:446`). |
| 4 | HIGH | Argon F-04 (Opus #3) | **Done** | `web/src/app.tsx:4267` | Replaced `ExceptionsSheet` footnote with post-2020 driver/rest/dispatch knowledge test + "use only the time you need" + full §395.1(o) conditions (10h off, 5 prior home-terminal releases, release within 16h, once per 7 days) + do-not-stack sentence. |
| 5 | HIGH | Argon F-05 (Opus #12) | **Done** | `web/src/legal.ts:670–682, 713–724, 740–742` | Restored "released from duty" in Q1/Q3, 10 straight/consecutive hours off in Q3 & detail, §395.1(e)(2) non-CDL ineligibility in Q3 detail & YES explanation, and loss of §395.1(e)(1) log/30-min-break exemption past hour 14 in YES explanation. |
| 6 | HIGH | Argon F-06 (Opus #7) | **Done** | `web/src/plain-rules.ts:149–150` | Updated Plain Rules #11 (`sixteen-hour`) `watch` ("Non-CDL short-haul drivers can’t use this exception. Going past hour 14 ends your short-haul timecard and 30-minute break exemption for that day, and your cycle still applies.") and `cite` (added `395.1(e)(1)–(2)`, `395.8`). |
| 7 | HIGH | Argon F-07 (Opus #2, #21) | **Partially done (copy + Motel done; live-shift engine suppression flagged above)** | `web/src/app.tsx:13301`; `web/src/motel.ts:355, 398, 607`; `web/src/rollout.ts:487` | Updated all three copy surfaces with daily 150-air-mile / 14h-release conditions and `§395.3(a)(3)(ii)` + `§395.1(e)` cites; Motel enforces the 30-min break when Big Day is applied (`shortHaul: false` and `shortHaulExempt = !!cfg.shortHaul && !bigDayApplied`). Live-shift `engine/src/shift.ts` global `shortHaul` suppression untouched per hard constraint. |
| 8 | HIGH | Argon F-08 (C3) | **Done** | `web/src/levers.ts:206` | Replaced hard-coded `7h` in Lever L3 rule sentence with dynamic `${p ? dur(Math.max(420, 600 - p.duration)) : 'at least 7h'} straight in the berth (totaling 10h)`. |
| 9 | HIGH | Argon F-09 (Opus #10) | **Done** | `web/src/legal.ts:610–611, 631–632, 641–658` | Reattributed Yard Move definition to FMCSA yard-move guidance with citation `49 CFR §395.28(a) (ELD category) · FMCSA yard-move guidance`; set `verifyCarrierPolicy: true`, `verdictLabel: 'YES — VERIFY CARRIER POLICY'`, `tone: 'warn'`, `sign: 'warn'`; added `carrierPolicyWarning` and "Select Yard Move on your ELD BEFORE moving" standing reminder. |
| 10 | HIGH | Argon F-10 (C6) | **Done** | `web/src/plain-rules.ts:108–111` | Updated Plain Rules #8 (`yard-move`): `how` → "before you move", `watch` adds public truck stops / fuel islands, `cite` → `49 CFR § 395.28(a)(1)(ii), (a)(2) · FMCSA yard-move guidance` (removed erroneous `§ 395.2`). |
| 11 | HIGH | Argon F-12 | **Done** | `web/src/app.tsx:10122–10123` | Fixed quick-jump chip tree IDs: `'ym'` → `'yard'`, `'bigday'` → `'sixteen'`. |
| 12 | MEDIUM | Argon F-15 (Opus #11) | **Done** | `web/src/motel.ts:46–47` | Replaced `MOTEL_BIG_DAY_WARNING` to require 10h straight off before starting, returning and being released at normal reporting location on previous 5 duty tours and within 16h today, once in 7 days (or after a 34h restart), driving stays 11h. |
| 13 | MEDIUM | Opus #16 | **Done** | `web/src/legal.ts:552, 567` | Removed unsourced "top/leading CVSA/roadside citation" statistics from PC Q2 detail and NO `effectNote`; adopted Opus #16 wording ("stop at the FIRST reasonable safe spot — bypassing closer open parking isn't PC" / "Misused PC can be cited as a false log."). |
| 14 | MEDIUM | Argon F-16 (C5) | **Done** | `web/src/app.tsx:5276–5279` | Replaced `SUB_HINT.PC` (adds "relieved of work", personal use only, 2018 guidance, carrier restriction) and `SUB_HINT.YM` (restricted yard off public roads, FMCSA guidance, carrier ELD enablement under §395.28). |
| 15 | MEDIUM | Argon F-17 (C4) | **Done** | `web/src/app.tsx:5308` | Replaced `breakHint` off-duty line: "Off duty means relieved of all duty and responsibility for the truck and load, and free to use the time as you choose (FMCSA guidance) — a paid break can still be off duty." |
| 16 | MEDIUM | Argon F-18 | **Done** | `web/src/app.tsx:6777, 6779, 6808, 6967` | Added "totaling at least 10 hours" to split-plan caveat (`app.tsx:6967`) and "straight" to 7h sleeper berth lines (`app.tsx:6777, 6779, 6808`). |
| 17 | MEDIUM | Argon F-19 | **Done** | `web/src/app.tsx:4218, 4248` | Updated `WhySheet` 14-hour row to anchor-based wording during an active split (`since ${clock(sh.anchor)} (end of your first paired rest)`), and updated footer cite to `Rules: 49 CFR Part 395. Your ELD is your official record.`. |
| 18 | MEDIUM | Argon F-21 (C8) | **Done** | `web/src/plain-rules.ts:221` | Updated Plain Rules #17 (`paper-logs`): clarifies FMCSA guidance looks to engine model year — pre-2000 engines are exempt, while a 2000-or-newer engine requires an ELD. |
| 19 | MEDIUM | Argon F-13 | **Done** | `web/src/app.tsx:307–309, 13285` | Added Settings → Rules scope line (`data-rules-scope="1"`, `app.tsx:13285`) and inline `TimeZoneField` note (`data-tz-scope-note="1"`, `app.tsx:307–309`) whenever an Alaska, Hawaii, or Canadian home-terminal zone is selected. |
| 20 | LOW | Argon F-22 (Opus #15) | **Done** | `web/src/eldguides.ts:625` | Updated generic ELD guide display claim: "Every FMCSA-registered ELD must be able to show your 24-hour log for today and the past 7 days; most also show your HOS clocks." |
| 21 | LOW | Argon F-23 (C2 / Opus #6) | **Done** | `web/src/legal.ts:64, 396` | Changed Safe Haven terminology from "Class" to "Division 1.1–1.3 / Division 1.1, 1.2, or 1.3 explosives" and included the compatible "for any load" tightening. |
| 22 | LOW | Argon F-24 (C7) | **Done** | `web/src/plain-rules.ts:79, 84` | Added "adverse" / "unusual" qualifiers to Plain Rules #6 (`adverse`) answer and added non-qualifying examples ("Routine rush hour, forecasted weather, detention, or a known backup before dispatch don’t qualify.") to `watch`. |

### 2.2 Items 2–6 & Exclusions

| Item | Status | Files & Lines Touched | Details |
| --- | --- | --- | --- |
| **Item 2 — F-01 Owner Ruling** | **Partially done (all non-engine done; engine flagged at top)** | `web/src/app.tsx:1598–1613, 4261–4267`; `web/src/legal.ts:268–343, 848–864`; `web/src/motel.ts:333–356` | Mutual-exclusion toggle + warning banner + 16h preview cap + do-not-stack/no-carrier-authority copy across all non-engine surfaces. `engine/src/shift.ts:253–258` untouched per hard constraint. |
| **Item 3 — FLAG-01 Owner Ruling (UPS removal)** | **Done** | `web/src/eldguides.ts:623, 625` | Removed `'ups'` from generic ELD aliases (`:623`) and `"UPS, "` from generic guide notice (`:625`). Kept `FedEx`, `Walmart`, `JB Hunt` untouched as instructed. Zero `"UPS"` mentions remain in user-facing copy. |
| **Item 4 — Approved Disclosure & Terms (Verbatim)** | **Done** | `web/src/driver-ui.tsx:12–120`; `web/src/app.tsx:12591, 13377–13380`; `web/src/plain-rules-ui.tsx:17`; `web/src/legal.ts:24–25`; `web/public/styles.css:4149–4154` | **Section A** (`CLOCK14_DISCLOSURE_PARAGRAPHS` / `DisclosureModal`, `driver-ui.tsx:12–60`): verbatim heading `"Before you start"`, 5 paragraphs, single `"Understood"` button, existing once-on-first-run mechanics preserved.<br>**Section B** (`TermsOfUse`, `driver-ui.tsx:63–120`): verbatim Terms of Use rendered in Settings → About (`app.tsx:13377–13380`); old `CLOCK14_DISCLAIMER_TEXT` paragraph and duplicate `data-scope-line="1"` removed; `.terms-of-use` styling added (`styles.css:4149–4154`). Bracketed release placeholders (`[Insert Release Date]` and `[Insert Publisher's Governing State Before Release]`) preserved verbatim for pre-release substitution.<br>**Section C:** C.1 Plain Rules header (`plain-rules-ui.tsx:17`), C.2 `LEGAL_ADVISORY_LINE` (`legal.ts:24–25`), C.3 LoadCheckTab verdict line (`app.tsx:12591`, `data-load-estimate-note="1"`), all verbatim. |
| **Item 5 — Icon Background Recolor** | **Done** | `web/public/icon-192.png`, `web/public/icon-512.png`, `web/public/icon-maskable-512.png` (and rebuilt into `web/dist/`) | Sampled exact splash/manifest navy `#06112e` (`web/public/manifest.webmanifest:9–10`, `web/public/index.html:65`). Recolored bright-blue outer background to `#06112e` on all three PNG icon assets while preserving truck/clock artwork. Verified corner RGB `#06112e` on all 3 icons in both `web/public/` and `web/dist/`. |
| **Item 6 — Header Pill Overlap Fix** | **Done (reproduced & proven)** | `web/public/styles.css:1168–1170` | See Section 3 below for full reproduction + proof table across `412×915` and `360×640` at `1.0×`–`2.0×` font scales. |
| **Excluded — Argon F-11 (`BUG_REPORT_EMAIL`)** | **Untouched (per brief)** | `web/src/app.tsx:408` | Left `BUG_REPORT_EMAIL` mailto completely untouched until replacement account exists. |
| **Standing Fences** | **Verified** | All touched files | 4 allowed `localStorage` keys unchanged (`ST3`/`NP5`); zero new `input[type=time]` (shared `ClockPick` only); zero owner/employer names in user-facing copy; trial/pricing stub untouched (`price` 19/19); `intro-3s.mp4` byte-identical (`444,750 B`). |

---

## 3. Item 6 — Header Pill Overlap Reproduction & Proof

### Reproduction (Real Chromium, `412×915`, `On Duty · 1h 58m`, `00:20` clock)
The pre-fix `@media (max-width: 380px)` single-line ellipsis rule did not apply at `412px`, leaving `.top-row > .pill` with `display: inline-flex; white-space: normal; overflow: visible; line-height: 1.25;`. When Android text scaling enlarges header font sizes at `412×915`:
- `1.0×` (`14px`): `pillRect` = `129.4 × 40px` (normal).
- `1.3×` (`18.2px`): pill wrapped to 5 lines, ballooning to **`93px`** tall.
- `1.5×` (`21px`): pill narrowed to `89.5px` wide × **`107px`** tall.
- `1.75×` (`24.5px`): pill narrowed to `l:12..r:81.6` (`69.6 × 124.5px`), `clockRect.left = 89.6px`, and unclipped pill text reached **`rawTextRight = 99.9px`**, directly colliding into the clock by **`+10.3px`** (`collidesClock: true`).

### Fix (`web/public/styles.css:1168–1170`)
Promoted single-line ellipsis clipping for `.top-row > .pill` to apply at **all viewport widths** (not just `<=380px`):
```css
/* Field report 2026-12-03: keep the header status pill strictly one line and clipped with ellipsis at all widths so enlarged Android font scaling can never collide with the clock. */
.top-row > .pill { display: block; white-space: nowrap; overflow: hidden; text-overflow: ellipsis; line-height: 38px; max-width: 100%; }
.top-row > .pill::before { display: inline-block; vertical-align: middle; margin: -2px 8px 0 0; }
```

### Proof on Shipped `web/dist/` (Real Chromium, `412×915` & `360×640`, `1.0×`–`2.0×`)

| Viewport | Font Scale | Status | `pillRect` (`l..r`, `w×h`) | `clockRect.l` | Pill→Right Gap | Collides Clock? | Doc X Overflow |
| --- | --- | --- | --- | --- | --- | --- | --- |
| `412×915` | `1.0×` (`14px`) | On Duty · 1h 58m | `12..141.4` (`129.4×40`) | `149.4` | `8.0px` | **No** | `0` |
| `412×915` | `1.25×` (`17.5px`) | On Duty · 1h 58m | `12..121.5` (`109.5×40`) | `129.5` | `8.0px` | **No** | `0` |
| `412×915` | `1.35×` (`18.9px`) | On Duty · 1h 58m | `12..113.5` (`101.5×40`) | `121.5` | `8.0px` | **No** | `0` |
| `412×915` | `1.5×` (`21px`) | On Duty · 1h 58m | `12..101.5` (`89.5×40`) | `109.5` | `8.0px` | **No** | `0` |
| `412×915` | `1.75×` (`24.5px`) | On Duty · 1h 58m | `12..81.6` (`69.6×40`) | `89.6` | `8.0px` | **No** | `0` |
| `412×915` | `2.0×` (`28px`) | On Duty · 1h 58m | `12..61.7` (`49.7×40`) | `69.7` | `8.0px` | **No** | `0` |
| `412×915` | `1.5×` (`21px`) | Off Duty (PC) · 10h 15m | `12..101.5` (`89.5×40`) | `109.5` | `8.0px` | **No** | `0` |
| `412×915` | `1.5×` (`21px`) | On Duty (YM) · 1h 45m | `12..101.5` (`89.5×40`) | `109.5` | `8.0px` | **No** | `0` |
| `360×640` | `1.0×` (`14px`) | On Duty · 1h 58m | `12..89.4` (`77.4×42`) | `97.4` | `8.0px` | **No** | `0` |
| `360×640` | `1.25×` (`17.5px`) | On Duty · 1h 58m | `12..69.5` (`57.5×42`) | `77.5` | `8.0px` | **No** | `0` |
| `360×640` | `1.35×` (`18.9px`) | On Duty · 1h 58m | `12..61.5` (`49.5×42`) | `69.5` | `8.0px` | **No** | `0` |
| `360×640` | `1.5×` (`21px`) | On Duty · 1h 58m | `12..49.5` (`37.5×42`) | `57.5` | `8.0px` | **No** | `0` |
| `360×640` | `1.75×` (`24.5px`) | On Duty · 1h 58m | `12..38.0` (`26.0×42`) | `46.0` | `8.0px` | **No** | `0` |
| `360×640` | `2.0×` (`28px`) | On Duty · 1h 58m | `12..38.0` (`26.0×42`) | `46.0` | `8.0px` | **No** | `0` |
| `360×640` | `1.5×` (`21px`) | Off Duty (PC) · 10h 15m | `12..49.5` (`37.5×42`) | `57.5` | `8.0px` | **No** | `0` |
| `360×640` | `1.5×` (`21px`) | On Duty (YM) · 1h 45m | `12..49.5` (`37.5×42`) | `57.5` | `8.0px` | **No** | `0` |

---

## 4. Full Local Verification Matrix (Sequential, Foreground)

All suites ran sequentially in the foreground against `~/hos-build/work-legalfix/web` (browser suites with `HOS_BROWSER=/usr/bin/chromium HOS_PLAYWRIGHT=/home/lae/.hermes/hermes-agent` against `web/dist/`):

| # | Suite | Command | Result | Pass / Fail Counts |
| --- | --- | --- | --- | --- |
| 1 | **Build** | `npm run build` | **PASS** (exit 0) | `tsc --noEmit` clean; `dist/app.js` 776,919 B (`758.7kb`); `dist/styles.css` 235,585 B; `dist/index.html` 174,486 B; `dist/intro-3s.mp4` 444,750 B |
| 2 | **Smoke (UTC)** | `TZ=UTC npm run smoke` | **PASS** (exit 0) | `typecheck` OK · `contrast` 44/44 × 3 themes (day/night/wind-down) · `nightlight` OK · `ocr-bundle` OK (2 passes) · `smoke.mjs` OK · **all 25 DOM suites pass (0 fail):** `yesback` OK, `c1flush` 6/6, `adjuststart` 39/39, `scrub` 30/30, `c3` 46/46, `c3relaunch` 3/3, `logedit` 37/37, `cascade` 16/16, `rescue` 11/11, `stack` 15/15, `motel` 13/13, `legal` 15/15, `flip` 12/12, `miles` 11/11, `carrierday` 9/9, `myweek` 20/20, `drivers` 23/23, `drivers-relaunch` 9/9, `logpatch` 8/8, `nopin` 5/5, `landscape` 7/7, **`startup` 6/6**, `eldcopy` 3/3, **`price` 19/19**, `planclean` 5/5 |
| 3 | **Smoke (America/Chicago)** | `TZ=America/Chicago npm run smoke` | **PASS** (exit 0) | `typecheck` OK · `contrast` 44/44 × 3 themes · `nightlight` OK · `ocr-bundle` OK · `smoke.mjs` OK · **all 25 DOM suites pass (0 fail):** identical counts to UTC above (`startup` 6/6, `price` 19/19, `legal` 15/15, `motel` 13/13, `planclean` 5/5, etc.) |
| 4 | **Auditfix (Chromium)** | `TZ=America/Chicago node test/dom/auditfix.mjs` | **PASS** (exit 0) | **194 pass, 0 fail** (`AUDITFIX OK`) |
| 5 | **Polish (Chromium)** | `npm run polish` | **PASS** (exit 0) | **295 pass, 0 fail** (`POLISH OK`) |
| 6 | **Layout (Chromium)** | `npm run layout` | **PASS** (exit 0) | **468 pass, 0 fail** (`LAYOUT OK`) |
| 7 | **Revisions** | `TZ=America/Chicago` esbuild (`--platform=node`) + `node dist-test/dom-revisions.mjs` | **PASS** (exit 0) | **89 pass, 0 fail** (`revisions: 89/89 pins pass`) |
| 8 | **Gemini** | `TZ=America/Chicago` esbuild (`--platform=node`) + `node dist-test/dom-gemini.mjs` | **PASS** (exit 0) | **20 pass, 0 fail** (`gemini lane: 20/20 pass`) |

*(Note: during verification, `TMPDIR` was set inside the workspace to avoid `/tmp` EDQUOT in `drivers-relaunch` and Chromium's 108-byte Unix socket limit; no source or test logic was altered for this.)*

---

## 5. Test Pins Updated and Why

All test pin updates were strictly to match the owner-approved legalfix copy and behavior changes (no weakened assertions, no engine pin changes):

| Test File | Pins Updated & Reason |
| --- | --- |
| `web/test/smoke.mjs` | Updated startup modal button assertions to single `"Understood"` button and Section A/B verbatim disclosure & Terms of Use checks (`Clock 14 — Terms of Use`, `data-terms-of-use="1"`); updated `breakHint` off-duty assertion for Fix #15 (`relieved of all duty and responsibility for the truck and load`, `a paid break can still be off duty`). |
| `web/test/plain-rules-cases.mjs` | Changed `detention` unique-search test keyword from `'detention'` to `'layover'` because Fix #22 added `"detention"` as a non-qualifying example in Plain Rules #6 (`adverse`), making `'detention'` match both `#6` and `#20`. |
| `web/test/dom/legal.mjs` | Updated Adverse tree path to answer the new Q3 causation question (Fix #3); updated PC headline assertion to `"Allowed under FMCSA guidance"` (Fix #2); updated Yard Move assertions for `verifyCarrierPolicy: true` / warn-tone YES / FMCSA guidance attribution (Fix #9); updated 16-Hour Q1/Q3/stacking preview assertions to 16h cap & do-not-stack copy (Fixes #1, #5); updated Safe Haven assertion to `"Division 1.1, 1.2, or 1.3 explosives"` (Fix #21). |
| `web/test/dom/motel.mjs` | Updated Motel Big Day / short-haul break assertions for Fixes #7 and #12 (conditional short-haul break exemption citing `§395.3(a)(3)(ii)`, enforcing break when Big Day is applied, and updated `MOTEL_BIG_DAY_WARNING`). |
| `web/test/dom/revisions.mjs` | Updated `D1`–`D2` disclosure pins to verify Section A modal (`"Before you start"`, single `"Understood"` button) and Section B Terms of Use in Settings → About (`data-terms-of-use="1"`). |
| `web/test/dom/auditfix.mjs` | Updated first-run disclosure modal check and click selector for single `"Understood"` button and Section A copy. |
| `web/test/dom/drivers.mjs` | Updated `DR2` and relaunch disclosure button selectors from old wording to `"Understood"` / `"Before you start"`. |
| `web/test/dom/landscape.mjs` | Updated first-run walkthrough disclosure button selector to exact `"Understood"`. |
| `web/test/dom/nopin.mjs` | Updated `NP1` fresh-install disclosure heading/body/button assertions (`"Before you start"`, `"It is not an ELD"`, `"Understood"`). |
| `web/test/dom/startup.mjs` | Updated `ST2` fresh-install disclosure button selector to exact `"Understood"`. |
| `web/test/dom/adjuststart.mjs` | Updated helper/copy expectations impacted by legalfix text updates. |
| `web/test/dom/logedit.mjs` | Updated status-picker sub-hint / break-hint assertions for Fixes #14 and #15. |
