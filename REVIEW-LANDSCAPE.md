# REVIEW — landscape batch (Clock 14 / HOS Sandbox)

**Verdict: FIX-FIRST**

One blocking finding: **F1**. After the first-run tour is skipped or finished, the virtual sample shift keeps feeding the app-wide evaluation. Planning tools then show sample-derived numbers with no label, and this survives a reload. F2–F5 are mileage-state defects. Each is small to fix, and I recommend fixing them in the same pass. F6 and F7 are scope/claim mismatches. The owner can either sign off on them or have them reverted.

Reviewer: Opus, independent, read-only (no code edited). Date: 2026-11-29.
Baseline: `~/hos-build/work-introtrim`. Patch: `~/hos-build/work-landscape`.
Changed files (`diff -rq`, excluding node_modules/dist): `web/src/{app.tsx,store.ts,driver-ui.tsx}`, `web/public/styles.css`, `web/package.json`, `web/test/dom/{auditfix.mjs,layout.mjs}`, plus the new file `web/test/dom/landscape.mjs`. `engine/` has no differences.

Probe scripts are in `/tmp/rvls/probe/`:
- `geo.mjs` / `shot.mjs`: real Chromium, baseline dist vs patch dist.
- `logic.mjs` / `logic2.mjs`: DOM shim, bundled with the repo's esbuild.

---

## Blocking

### F1 — The sample shift outlives the walkthrough and leaks into planning answers (IMPORTANT) — *probe-verified*

**Where:** `web/src/app.tsx:13736-13741`

```ts
const sampleShiftActive = !!(s.disclaimerAcked && s.firstRunSimple && freshNow);
const sampleSegments = useMemo(() => (sampleShiftActive ? buildSampleShift(now) : null), …);
… evaluate(sampleSegments ?? allSegments(s, now), …)
```

The gate is `firstRunSimple`, not `walkthroughDone`. Neither `onSkip` nor `onDone` clears `firstRunSimple` (`app.tsx:14196-14211`). Only these three things end the sample:
- a status tap,
- an ELD seed,
- tapping "Show all…".

Until one of those happens, the sample `ev` is passed to everything in the app:
- the TopBar,
- Notices,
- the Now hero,
- WhySheet ("Why do I stop at …" shows the sample time),
- PlanTab,
- SplitTab, RecapTab, TripTab, and parts of LoadTab (`ev.gaps`, `ev.cycle.windowDays`).

`firstRunSimple` is persisted, so all of this comes back after a cold reload.

**Probe (`logic2.mjs`).** Setup: fresh install → skip intro → accept disclosure → tap **Skip** on step 1. Then each tool was rendered twice from the same real state: once with `firstRunSimple: true` (the patch's state after Skip) and once with `false`.

| Tool | After Skip (sample) | Same state, sample off |
|---|---|---|
| Plan a sleeper split (on the simplified Plan) | "Your 14 ends **Thu 20:00**" | "Your 14 ends **Fri 02:00**" |
| Hours coming back (on the simplified Plan) | "70 hours: **64h 30m** left" | "**70h 00m** left" |
| Trip clock-to-parking | "Range **330 mi**, 6h 00m, hard stop **18:00**, 11-hour limit" | "Range **440 mi**, 8h 00m, hard stop **20:00**" |

Other results from the same probe:
- After Skip: `walkthroughDone true, firstRunSimple true`.
- `[data-sample-shift]` is still shown, and the hero still says "You can drive 6h 00m".
- The same is true after a cold reload (walkthrough correctly not re-shown).

The "Sample shift" label appears only on the Now bar and the Log note. The Plan tools present the sample numbers as the driver's own. This breaks the brief's requirement that the tour *opens on* a virtual sample shift and that skip is one tap. Today, skipping leaves the driver inside the sample.

**Fix.** Gate the sample on the tour being active:
```ts
const sampleShiftActive = !!(s.disclaimerAcked && s.firstRunSimple && s.walkthroughDone !== true && freshNow);
```
The simplified first screen can stay keyed on `firstRunSimple`. Only the virtual evaluation needs to stop. As belt-and-braces, consider passing the real evaluation to the Plan tool room even while the tour runs: the step-2 question "Check a load or sleeper split?" is live during the tour and opens Plan.

**Pin to add (LS4).** After Skip, and after "Start my day":
- no `[data-sample-shift]`,
- the hero does not read the sample `6h 00m`,
- the SplitTab "Your 14 ends" text equals the value with `firstRunSimple:false`.

---

## Should fix (mileage state)

### F2 — The exit pairing never checks that the start reading belongs to the stint being closed (MEDIUM) — *reasoned*

**Where:** `app.tsx:1234` (`tapStatus`) and `app.tsx:4489` (`endDay`).

```ts
const prevStartOdo = cur.activeDriveOdo?.odo ?? null;
```

`ActiveDriveOdometer.at` is stored for exactly this check (`OdometerPrompt.onSave` writes `at: prompt.startedAt`), but nothing ever reads it.

Today an entry tap always nulls `activeDriveOdo`, so the stale case needs a Driving `current` that was set *without* an entry tap. One concrete path: `applyImportedState` (`store.ts:1788`) replaces `current` but keeps `cur.activeDriveOdo`. Import a file whose `current` is D while a start reading is saved. On the next exit, the old reading is paired with the imported stint's minutes. Any result between 10 and 100 mph is accepted into `s.mph`. That is a "pair" that never happened.

**Fix (one line, both sites):**
```ts
const prevStartOdo = cur.activeDriveOdo && prevCur && cur.activeDriveOdo.at === prevCur.since ? cur.activeDriveOdo.odo : null;
```
Note: "Fix the start time" moves `since`. Then decide one of:
- also move `activeDriveOdo.at` in that path, or
- accept that an adjusted start falls back to the exit-only path. This is safe: nothing is invented.

### F3 — The plausibility window (10–100 mph) is wide enough to accept a typo that makes planning optimistic (MEDIUM) — *probe-verified*

**Where:** `store.ts:540` (`if (rawMph < 10 || rawMph > 100)`).

Probe: `recordOdometerPair(…, 1000, 1100, 60)` (100 mph) is accepted, giving planning 70 and Miles 75. A likely real typo, start 412000 → end 412190 over 2 h (95 mph), is accepted silently and pushes planning to the 70 ceiling.

Over-estimating speed is the unsafe direction: Trip/safeHaven/Load all show more reachable miles. The sample then stays in the 20-sample window. The only way to remove it is "Reset odometer", which does not undo the speed (F4).

**Fix:** tighten the upper bound to something a governed tractor can average (e.g. reject above 80 mph raw), or show a one-tap confirm above ~75. The owner should pick the number.

### F4 — Calibration silently overrides a manual Settings speed, and "Reset odometer" does not reset the speed (MEDIUM) — *probe-verified*

**Where:** `store.ts:554` (patch `mph: cal.planningMph`) and `app.tsx:13131` (Reset sets only `odometerSamples: [], activeDriveOdo: null`).

Probe:
- Manual `mph: 48` → one 35 mi / 30 min pair → `mph 70`.
- Then Reset odometer → `mph` stays **70** (INITIAL is 55).

Two more problems:
- Moving the Settings slider after calibrating leaves the row "Tuned from tractor odometer: X mph" (`app.tsx:13126-13133`) disagreeing with the slider.
- The next pair overwrites the manual value again.

**Fix:** pick one of:
- (a) Add an additive field such as `mphBeforeOdo?: number`. Set it on the first calibration and restore it on Reset.
- (b) Reset sets `mph: INITIAL_STATE.mph`, and the button copy says so.

Also hide the "Tuned…" row, or reword it, once `s.mph !== cal.planningMph`.

### F5 — Any Undo wipes a saved start reading, even one unrelated to Driving (LOW–MEDIUM) — *probe-verified*

**Where:** `app.tsx:4374`: `setState({ ...u.before, activeDriveOdo: null })`.

Probe (`logic.mjs` P3), all while still Driving:
1. Enter Driving and save start 412000.
2. One hour later, make an unrelated `saveEntry` edit to an earlier row.
3. Undo that edit.

Result: `current D`, `activeDriveOdo null`. The driver's start reading is gone, so the exit prompt falls back to "Noted … enter both".

Same outcome for: tap Off Duty by mistake → Undo → back in Driving with the reading lost.

No distance is invented. It is user-data loss.

**Fix:** keep the reading when the restored state is still the same stint:
```ts
const keep = u.before.current?.status === 'D' && getState().activeDriveOdo?.at === u.before.current.since;
setState({ ...u.before, activeDriveOdo: keep ? getState().activeDriveOdo : null });
```
For the exit-then-undo case the reading was already nulled by the tap. Either accept that, or have `tapStatus` stash the pre-tap `activeDriveOdo` in the undo label/closure.

---

## Scope / claim mismatches (owner sign-off or revert)

### F6 — M1 is not wording-only: `eraseAll` behaviour changed (LOW, brief violation) — *reasoned (diff)*

**Where:** `app.tsx:13250-13252` vs baseline. `eraseAll` now also:
- calls `setOdoPrompt(null)` and `setOdoNotice(null)`,
- sets `activeDriveOdo: null, odometerSamples: []`.

The handoff (§1 Item 5) claims "zero change to `eraseAll()` logic". The confirm sheet still says "Your settings stay", but the odometer calibration is deleted while the tuned `s.mph` survives.

Clearing these is defensible, since they are trip-derived and `current` is cleared too. Still, the brief says wording only. Either:
- revert the two additions (an orphan `activeDriveOdo` is harmless after erase, because the next entry tap nulls it), or
- get Lorico's OK, correct the handoff, and add "and your odometer readings" to the sheet copy.

Parked-profile preservation is unaffected (LS5 checks it byte-for-byte). The other strings match the brief exactly.

### F7 — Portrait rendering is not unchanged (LOW, visual) — *probe-verified (real Chromium, baseline dist vs patch dist, 412×915 and 360×640, dial and timeline, Now and Log)*

On Now, every element above the ELD button is pixel-identical. There are two differences:

1. **24h grid row labels moved down 5 viewBox units in portrait**, on both Now "Last 24 hours" and the Log grid. Label `y` changed from `20,38,56,74` to `25,43,61,79`.
   - Cause: `app.tsx:4268` uses `topY + i*rowH + rowH/2 + 4`; baseline used `12 + i*18 + 8`.
   - The `grid-mark` rect also moved: `y` 6 → 8 (`app.tsx:4277`).
   - Fix: `y={wide ? topY + i*rowH + rowH/2 + 4 : 12 + i*rowH + 8}` and mark `y={wide ? topY - 4 : 6}`.
2. **The "Refresh from ELD screenshot" button on Now grew** from 84 → 90 px (412×915) and 84 → 133 px (360×640). Everything below it shifts down by that amount.
   - Cause: `.now-col-side` is a real `display:flex` column in portrait (`styles.css`, new block right after the batch header), not `display:contents`. On top of that, `.now-col-side > * { flex-shrink: 0 }` applies.
   - Side effect: this **fixes a pre-existing clip**. In baseline at 360×640 the button's text is cut off ("…read on this phone, never" — "uploaded." hidden). Screenshots: `/tmp/rvls/probe/eld-base.png` and `eld-patch.png`.
   - This is most likely the root cause of the D1 hero-height failure the handoff mentions. The 5-line `flex-shrink:0` fix is portrait-visible by design.

Both changes are arguably improvements. They still contradict "portrait unchanged" and the handoff's claim. Either revert #1 and get owner acceptance for #2 (recommended: it fixes a real clip), or revert both. Make the call explicitly, not silently.

Coverage of this probe: Now and Log, ON-duty state, day theme. I did not diff Plan, More, or the Driving view in portrait.

---

## Verified correct

- **Engine invariant.** `find engine -type f -not -path '*/node_modules/*' | sort | xargs sha256sum | sha256sum`, run from the tree root, gives `0949296e6d02b6ce368e33e02e194426ef2b10c58fc4afc7c191f0fc6797208d`, which matches. `diff -rq` also shows `engine/` identical to baseline. *(verified)*
- **localStorage keys.** No new key anywhere in the diff. New fields are optional on `State`, sanitized in `parseSavedObj` (`store.ts:720-725`), and default cleanly when absent or invalid. The diagnostics allowlist is untouched. *(diff-verified)*
- **Existing users never see the tour.** Probe P2: a pre-patch save (`disclaimerAcked:true`, no new fields, empty log) gives `walkthroughDone true, firstRunSimple false`, with no walkthrough and no sample bar. `acknowledgeDisclaimer` only flips `firstRunSimple` on the false→true transition with an empty log (`app.tsx:13287-13295`). *(verified)*
- **The sample never writes to the real log.**
  - `buildSampleShift` is pure.
  - Its only consumers are `evaluate()` (`app.tsx:13739`) and the display path of `LogTab`.
  - On the Log: sample entries open QuickStart instead of the editor, `liveRow` and `holes` are suppressed, and the DriftSheet fresh-basis guard blocks compares.
  - `segments` stays at 0 after skip and after a reload (LS4 and P1).
  - Killing the app mid-tour persists only the flags, and the tour restarts at step 1. *(verified; the leak in F1 is read-only, not a write.)*
- **"Show all…" expansions.** One shared persisted flag. It is `false` for every returning user and is only shown while history is fresh, so there is no leak into a returning user's view. *(reasoned)*
- **Mileage maths.**
  - Clamp edges, probed: 10 mph → planning 40 / Miles 25; 39.5 → 40/40; 70.4 → 70/70; 100 → 70/75.
  - Miles Left is clamped twice (`store.ts:519`, `app.tsx:10553`), so it is always within 25–75.
  - The 20-sample cap is a rolling `slice(-20)` on both record and load.
  - The exit-only path (`app.tsx:1149-1153`) writes no state, no sample and no mph change: no invented distance.
  - Skipping both prompts writes only `activeDriveOdo: null`. `s.mph` stays as it was, and MilesTab starts at 57 when there are no samples, so planning output matches baseline.
  - Undo of a Drive-entry tap clears the pending prompt and the reading (`app.tsx:4369-4374`). *(verified / reasoned)*
- **N1 guard.**
  - It uses `carrierDayStart(liveNow, safeRulesConfig(config))`, i.e. the carrier day including the driver's day-start offset.
  - Positive control (P5): a same-day Log fill with `dayStartHour: 6` fills (2 → 3 rows).
  - `addDriftFill` has a single caller (`app.tsx:3926`). The Now-sheet path (no `dayWindow`) is guarded in the UI by `isStaleCarrierDay(at)`.
  - The past-day totals path never writes.
  - No false refusal found. *(verified)*
- **CSS scoping.** Parsed every top-level block after the "LANDSCAPE REWORK" marker. All are `@media (orientation: landscape) and (min-width: 600px)`, `… and (max-height: 540px)`, or `@media (orientation: landscape) and (min-width: 980px)`. Rules outside those blocks are styling for new components only, plus the structural wrappers covered in F7. *(verified)*
- **Copy fence.** Every new string says the ELD is the official record. None claims logbook-of-record status. *(diff-read)*

---

## Non-blocking nits

1. **Pin quality.**
   - LS1's scoping check is `css.includes('@media (orientation: landscape)…')`, which passes no matter what is outside the block.
   - LS3's `rangeBefore/rangeAfter` calls `E.safeHaven(ev, 55)` against `E.safeHaven(ev, mphAfter)`. That is a property of the engine, not proof the app reads `s.mph`. Read the app's own Trip/Split safe-haven text instead.
   - LS4 does not assert the sample is gone after skip or done (it would have caught F1). It also has no existing-user migration case: add P2.
   - LS2 has no same-day positive control: add P5.
   - The layout lane checks invariants, not geometry against baseline, which is why it missed F7.
2. **Odometer timing.** A Driving tap with "started N min ago", or a later "Fix the start time", counts drive minutes from the adjusted `since`, but the start reading was taken at tap time. That under-states mph. Minor.
3. **Tour restart tab.** If the app is killed on tour step 3, `tab:'log'` is persisted. On relaunch the step-1 card renders over the Log. Call `setState({tab:'now'})` when the tour mounts at step 1.
4. **Rollover message wording.** The `dayRolled` sheet says "run a fresh compare on the Log" even when it was opened from Now. Harmless.
5. **Desktop windows.** `useIsLandscape` and the CSS also match any desktop browser window ≥600 px wide in landscape. Confirm this is intended.
6. **Prompt timing.** The Drive-entry prompt appears at the moment the truck is about to roll (compare the C1 rule for the read-aloud question). This was the owner's decision and the prompt is non-blocking. Noted only.
