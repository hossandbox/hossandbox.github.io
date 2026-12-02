# Clock 14: PRICE build handoff (trial + $9.99 unlock)

Work tree: `/home/lae/hos-build/work-price`. Built by two lanes: Astra (Codex) did the implementation, and Opus did the finish pass on 2026-12-01.
Nothing was pushed to GitHub, nothing was deployed, and no Modal gate was run. Verification gating is Ada's step.
`/home/lae/hos-build/work-eldcopy` (the live baseline) was used only as an arbitration control. Its suites were run as-is and its source was not edited.

**The original finish pass fixed the 360×640 Plan hub regression. Section 9 records Fix Round 1. Section 10 records Fix Round 2 and the latest verification.**

---

## 1. Files changed against the live baseline (eight source files)

| File | Astra | Opus finish pass |
|---|---|---|
| `web/package.json` | price suite added to the `dom` chain (same esbuild `--define` quoting as its siblings) | — |
| `web/public/styles.css` | locked-row badge and price styles | **+2 lines**: `.price-status-line` (compact hub status) |
| `web/src/app.tsx` | `PlanAccess` gate, run buttons and result wrappers on every paid tool, hub/Settings status, load-wizard completion | **2 lines**: the Plan hub (both the simple and full variants) passes `compact` to `PlanPriceStatus` |
| `web/src/price-ui.tsx` | **new**: `PlanPriceStatus`, `PlanAccess`, `usePlanRun`, `PlanRunButton`, `PlanResult` | **`compact` prop** on `PlanPriceStatus`: one line while on trial or unlocked; the full card is unchanged when locked |
| `web/src/price.ts` | **new**: `PlanTrial` type, `sanitizePlanTrial`, `planTrialStatus`, the `PRICE-INTEGRATION` stub `requestUnlockPurchase()` | — |
| `web/src/store.ts` | optional `State.planTrial` in the existing envelope, with sanitize/load/backup/import handling | — |
| `web/test/dom/price.mjs` | **new**: price DOM suite, P1–P11 | — |
| `web/test/dom/auditfix.mjs` | Two trial publish steps added before the Recap and saved-load-answer measurements | — |

Fix Round 1 kept the Recap publication and removed the saved-load publication after fixing reentry. The original audit assertions still exercise both measurements.

`web/dist/` was rebuilt from this source by `npm run build`. It is build output, not hand-edited.
Verification scratch lives in `.price-verification/` inside the work tree. It holds logs, `run-suite.mjs`, `engine-hash.mjs`, and the diagnostic `diag/plan-hub-geom.mjs`. None of it ships.

---

## 2. Trial-state design (as built)

**Where the state lives.**
- The trial is one optional field, `State.planTrial = { firstRunAt: number|null, runs: number, unlocked: boolean }`.
- It sits inside the existing `hos-sandbox-v1` saved envelope and rides the existing backup rotation (`hos-sandbox-v1-backup`) and active-driver snapshot.
- Storage keys are untouched. The source count for each of `hos-sandbox-v1`, `hos-sandbox-v1-backup`, `hos-sandbox-v1-sim` and `hos-sandbox-undo-v1` in `store.ts` is identical to the baseline. Price P11 and startup ST3 both assert that only those four keys exist.
- `sanitizePlanTrial()` treats a missing or malformed field as a fresh trial: `firstRunAt: null, runs: 0, unlocked: false`. A legacy save therefore loads as a fresh trial with its log and drafts intact (P6). Garbage values (for example `unlocked: "true"` or `runs: "ten"`) can never grant anything (P11).
- Times are real epoch milliseconds (`Date.now()`). The HOS simulated clock never touches the trial (P11).

**What counts as a full Plan run, and why.**
- `usePlanRun()` in `web/src/price-ui.tsx` is the single completion recorder.
- Each paid tool computes its result as a hidden, inert draft. The run counts only when the driver explicitly publishes a valid computed result:
  - Live-calculating tools count at **Run plan — show my result** (`PlanRunButton`).
  - The "Can I take this load?" wizard counts at its final **Show me the answer** step (step 4, `app.tsx` `next(4)` calls `run.complete()`).
- This is the natural completion point: the plan or result has been computed and is being delivered to the driver. Earlier points would count things the brief says must not count:
  - opening a tool;
  - stepping through wizard screens;
  - editing inputs;
  - re-renders and timers;
  - backing out.
- Invalid input cannot complete a run. An unfavourable verdict ("can't make it") is still a delivered result, so it counts.
- **De-dup:** `publishedRef` holds the admitted draft fingerprint. Each live tool keys it on its inputs, independently of the current minute and computed output. The load wizard uses the existing saved `loadCheck.answered` flag to recover the same answer after reentry.
- **A genuinely new full run does count**, even with identical inputs. In the wizard, **Check another load** resets the draft and its admission so a second identical full pass is run #2 (P10).
- The first completed run sets `firstRunAt`, which starts the 30-day clock, and counts as run #1.

**How the two end conditions evaluate** (`planTrialStatus()` in `web/src/price.ts`):
```
locked = !unlocked && runs >= 10 && (now - firstRunAt) >= 30 days
```
- Both conditions are required, so the trial ends when the later of the two is reached.
  - 10+ runs before day 30 stays open (P2).
  - Day 30+ with fewer than 10 runs stays open (P3).
  - Both met locks every paid entry path, including the exact-millisecond boundary (P4).
- The result of the run that tips the trial over stays readable. The next run is blocked.

**Gating.**
- `PlanAccess` wraps every paid Plan room and entry path. When locked it shows the lock card with the $9.99 one-time offer.
- Split Lab, Can I Legally Use It?, history, and the core Now/Log screens are passed as `free`. They are never locked and never counted (P5).
- Hub rows carry `data-price-locked`, which draws a "Locked · $9.99 once" badge.
- Settings always shows the full status card:
  - on trial: "N full runs used (of 10) · N days left (of 30)";
  - when unlocked: "Plan unlocked";
  - in every state: the line saying the core app, Split Lab and Can I Legally Use It? stay free forever.

**The PRICE-INTEGRATION stub.**
- It is one function, `requestUnlockPurchase()` in `web/src/price.ts`, marked `// PRICE-INTEGRATION`.
- It returns "Checkout arrives with the app-store version. No payment was taken. Plan is still locked." and changes no state.
- The production unlock button calls only this function.
- No production path sets `unlocked: true`. The only writes are in the test suite, which drives store state directly as the brief allows (P7, P8).

---

## 3. Historical P10 finding from the finish pass

- **What the 13:52 log actually shows.** `.price-verification/price-astra-1352.log` (a copy of the original `price.log`) shows that P10 did not fail on a run count. The wizard screen had crashed with `This tab hit a bug … window.scrollTo is not a function`. The assertion that failed was "find the wizard's next button", because the crash screen replaced the wizard.
- **Where the call comes from.** It is the load wizard's step-change effect, `window.scrollTo(0, 0)`. That effect is baseline code (eldcopy `app.tsx:12274`), not price code.
- **Why it crashed.** The Node DOM shim has no `window.scrollTo`. Every other suite that drives the wizard stubs it with `globalThis.scrollTo = () => {}` (c3, drivers, landscape, eldcopy, logpatch, gemini).
- **Timeline.** The failing log was written at **13:52:03.48**. At **13:52:12.44**, nine seconds later, Astra rewrote `test/dom/price.mjs` to add that same one-line stub (`price.mjs:12`), alongside an `app.tsx` save.
  - Every later run is green: the 14:13 UTC smoke and the 14:20 Chicago smoke (11/11 price pins), my standalone repro at 14:44 (11/11), and the final pass (11/11 three times).
- **Hypothesis checked and rejected.** The working hypothesis was that the de-dup suppresses a second identical load. That is not the case: **Check another load** calls `run.reset()` before the second pass.
  - P10 is a real test of the requirement. After the first full pass it asserts `runs===1`. After **Check another load** and a second, input-identical full pass it asserts `runs===2`.
  - It also asserts `runs===0` after each of the first three wizard screens, so a partial pass does not count.
- The finish pass left both alone. Fix Round 1 added real-clock coverage to catch the separate F1 bug.

---

## 4. Layout-fail verdict: a real price-build regression, fixed in the finish pass

**The three fails** were all in `[360x640 swipe]`: the Plan-row swipe, the diagonal swipe, and the swipe past Log.

**Arbitration (same window, same command, same env).** Both trees ran `node test/dom/layout.mjs` with `HOS_BROWSER=/usr/bin/chromium HOS_PLAYWRIGHT=.price-verification/browser/ TZ=America/Chicago`:

| Run | Time (CST) | Result | Swipe checks at 360x640 |
|---|---|---|---|
| Baseline `work-eldcopy`, unmodified | 14:44:54 | 433 pass / 2 fail | **all 3 PASS** |
| `work-price` before fix | 14:47:26 | 429 pass / 5 fail | **the same 3 FAIL, same messages as Astra's run** |
| `work-price` after fix (final) | 15:12:17 | **435 pass / 0 fail** | all PASS |

- The two fails shared by baseline and price in that window were the known environmental `.taxis-grid` overshoot (`[412x915 / 360x640 timeline gemini] (d) F`). They were present in **both** trees, so they are environmental. They did not recur in the final run.
- The swipe fails occurred only in the price tree, so they are a **price regression**.

**Root cause (measured with `.price-verification/diag/plan-hub-geom.mjs`, same seed as the swipe group).**
- The price build put the full trial card on the Plan hub, above the My Week capstone. It is 274 px tall at 360 px wide.

| 360x640 | header | trial card | capstone | first `button.plan-item` | tab bar |
|---|---|---|---|---|---|
| baseline | 0–65 | — | 127–301 | **358–514** | 579–640 |
| price before fix | 0–65 | 127–401 | 413–560 | **617–773 (hidden behind tab bar)** | 579–640 |
| price after fix | 0–65 | 127–163 | 175–322 | **379–535** | 579–640 |

- The swipe test looks for a Plan row whose centre is between the header and the tab bar. With the card in place there was none, so the leg failed and `break` ended the loop.
- That left the strip on **Plan** instead of Now:
  - the diagonal-swipe check then started from Plan ("plan → now");
  - the swipe-past-Log check then started from Now ("active=now").
- Fails 2 and 3 were cascades of fail 1. The skipped haptic sub-check explains why the final total is 435 rather than 434.
- This was also a real UX problem: on a small phone, the Plan hub showed no tool at all on the first screen.

**Fix (within spec, no redesign).**
- `PlanPriceStatus` gained a `compact` prop, used only on the Plan hub. While on trial or unlocked it renders one line: "**Plan trial** · N of 10 full runs used · N of 30 days left. Details in Settings." (or "**Plan unlocked** · all Plan tools are yours.").
- When Plan is **locked**, the hub still shows the full card with the $9.99 one-time offer and unlock button. `.price-verification/price-locked-hub.png` was regenerated in the final pass and shows it.
- Settings is unchanged and always shows the full card.

---

## 5. Final verification (finish pass, 2026-12-01, all sequential, all foreground, after the fix)

**Run setup.**
- Source and `dist` match: one `npm run build` ran before every lane, and nothing changed afterwards.
- Lanes were invoked through `.price-verification/run-suite.mjs` (the tree's own `package.json` wiring).
- Logs are `.price-verification/opus-final-*.log`.
- Browser lanes ran with `HOS_BROWSER=/usr/bin/chromium` and `HOS_PLAYWRIGHT=.price-verification/browser/`.

| Lane | Env | Result |
|---|---|---|
| `npm run build` (typecheck + esbuild) | — | **OK** |
| smoke (`npm run smoke`, full chain) | `TZ=UTC` | **PASS, 0 FAIL**: typecheck OK; contrast day/night/wind-down 44/44 each; nightlight OK; ocr-bundle OK (2 passes); smoke.mjs 86/86 sections OK; then the full dom chain below |
| smoke (`npm run smoke`, full chain) | `TZ=America/Chicago` | **PASS, 0 FAIL**: identical counts to UTC |
| ↳ dom chain (both TZs) | | yesback 6/6 · c1flush 8/8 · adjuststart 39/39 · scrub 30/30 · c3 46/46 · c3relaunch 3/3 · logedit 37/37 · cascade 16/16 · rescue 11/11 · stack 15/15 · motel 13/13 · legal 15/15 · flip 12/12 · miles 11/11 · carrierday 9/9 · myweek 20/20 · drivers 19/19 · drivers-relaunch 9/9 · logpatch 8/8 · nopin 5/5 · landscape 7/7 · **startup 3/3** · eldcopy 3/3 · **price 11/11** |
| auditfix | `TZ=America/Chicago` | **193/193** |
| polish | `TZ=America/Chicago` | **295/295** |
| layout | `TZ=America/Chicago` | **435/435** (was 431/3 in Astra's run) |
| revisions | `TZ=America/Chicago` | **89/89** |
| gemini | `TZ=America/Chicago` | **20/20** |
| price (`test/dom/price.mjs`, standalone) | `TZ=America/Chicago` | **11/11**, P1–P11 all PASS, including **P6** (legacy save → fresh trial) and **P10** |
| browser price check (Astra's `browser-price.mjs`, real Chromium, 360 px) | — | **PASS** (6 checks) |

**Startup rerun (Astra's open item 4) is covered.** Startup ran inside both smoke chains against the freshly rebuilt `dist`: 3/3, with ST3 checking the four storage keys, the byte-identical intro video, and the exact engine hash.

---

## 6. Engine aggregate sha256

Method is the same as `web/test/dom/startup.mjs`, via `.price-verification/engine-hash.mjs`:
1. Recursively walk `engine/`, excluding `node_modules`.
2. Sort the `engine/`-relative paths.
3. Take the sha256 of each file and join them as `hash  path\n`.
4. Take the sha256 of that string.

| Point | Hash |
|---|---|
| Before Astra (`engine-before.txt`) | `0949296e6d02b6ce368e33e02e194426ef2b10c58fc4afc7c191f0fc6797208d` |
| After Astra / **before Opus finish pass** (`engine-before-opus.txt`) | `0949296e6d02b6ce368e33e02e194426ef2b10c58fc4afc7c191f0fc6797208d` |
| **After Opus finish pass** (`engine-after-opus.txt`) | `0949296e6d02b6ce368e33e02e194426ef2b10c58fc4afc7c191f0fc6797208d` |

All three match the required value. Startup ST3 confirmed it independently in both smoke runs.

---

## 7. Standing invariants (final state)

- **localStorage keys:** unchanged. Only the four allowed keys appear in storage (P11, ST3), and source references match the baseline.
- **Trial state:** additive and optional inside the existing envelope. A legacy save with no trial fields loads as a fresh trial with no data loss (**P6 green**).
- **No fake payment:** the purchase action goes only through `requestUnlockPurchase()`, which never grants an unlock (P7). No production code writes `unlocked: true`.
- **ClockPick:** Weekly Recap now routes **Custom shift start** and **Custom 34h reset start time** through the shared time-only ClockPick. The two fields had used standalone native time inputs since the live baseline (eldcopy lines 7238 and 7276). P11 opens Weekly Recap and changes both times through their shared controls.
  - The only `type="time"` in `web/src` is the native input inside the shared ClockPick editor. The hidden Testing simulator still has its existing combined `datetime-local` field. Fix Round 1 scoped the ClockPick conversion to the two Weekly Recap fields.
- **Copy:** new strings are plain driver language. They do not name the owner or his employer, and there is no officer or inspection mode.

---

## 8. What remains stubbed or unfinished

- **Store billing is stubbed by design.**
  - `requestUnlockPurchase()` (`web/src/price.ts`, `PRICE-INTEGRATION`) is the single seam for the future app-store integration.
  - Actual payment, receipt verification, purchase restoration, and a store-side entitlement are not implemented.
  - The web build cannot become unlocked through the UI.
- **Trial and unlock state is local to browser storage.**
  - It is not a server-backed entitlement and is not tamper-proof against someone editing localStorage.
  - Clearing site data resets the trial.
  - This is acceptable for the web build, but the store integration should own the real entitlement.
- **Not run by this lane, by instruction:** the Modal gate (Ada's step), any deploy, and any GitHub push.
- Section 10 tracks the latest verification.

---

## 9. FIX ROUND 1 — Sol lane

| Finding | Fix |
|---|---|
| F1 | Live calculation output could invalidate a published run and re-arm its charge. The ten live tools now use planning inputs as publication keys. The load wizard records the first explicit answer for each load pass and uses the saved answer flag to reopen it. The tenth load answer remains readable at lock, including after a cold reopen. **Check another load** starts a fresh pass while the trial is open. Editing details within an answered pass continues to refine that load. The other tools retain their publication within the open room. Files `web/src/app.tsx`, `web/src/price-ui.tsx`, `web/src/store.ts`, `web/test/dom/auditfix.mjs`. |
| F2 | A stale whole-envelope save could lower the count and reopen Plan. Each save merges the earliest start timestamp, highest count, and any stored unlock into the current trial. Storage events update open tabs. Web Locks serialize primary autosaves and completion transactions in supported browsers. The rest of the envelope keeps last-writer-wins behavior. File `web/src/store.ts`. |
| F3 | The duplicate tap dispatched zero handlers, the Split Lab probe skipped its action, the fixed clocks masked F1, and the time check sampled the wrong screen. P1 dispatches a registered click. P4, P9 and P10 advance the real app clock through its visibility handler. P5 runs the Split Lab example and legal wizard and inspects active Now and Log controls. P11 opens Weekly Recap and changes both custom times through ClockPick. P12 covers F2 before a storage event arrives. Files `web/test/dom/price.mjs` and `web/src/app.tsx` (the two Weekly Recap fields). |
| F4 | Added `web/test/dom/auditfix.mjs` to the source inventory and corrected the two distinct Weekly Recap field names and their status in Section 7. |

### Mutation checks

Esbuild replaced source in scratch bundles using `.price-verification/fix-round-1/mutate.mjs`. Each variant ran the full strengthened price suite and exited 1. The production build used the source on disk.

| Scratch mutation | Observed result |
|---|---|
| Removed only `publishedRef.current === fingerprint` from the completion guard in `price-ui.tsx`. | **P1 failed** with `2 !== 1` after the stale click. 11 pass / 1 fail. |
| Substituted the pre-F1 `app.tsx` and `price-ui.tsx`, retaining the fixed store and strengthened suite. | **P4 failed** with `last allowed result readable after a real-clock minute`. **P9 failed** with `myweek: result still visible after a real-clock minute`. **P10 failed** with `first answer survives a real-clock minute`. The original app also failed **P11** on the two raw recap fields. 8 pass / 4 fail. |
| Replaced Split Lab's example button handler with a no-op. | **P5 failed** with `example replaces the draft`. 11 pass / 1 fail. |
| Restored the pre-fix Weekly Recap block and its raw inputs, with a stable publication key for the scratch block. | **P11 failed** with `both custom times use ClockPick`, listing `Custom shift start time` and `Custom 34-hour reset start time`. 11 pass / 1 fail. |
| Removed only trial reconciliation from the primary autosave, leaving completion and storage-event reconciliation in place. | **P12 failed**. Log navigation wrote 9 runs and the later start timestamp over 10 runs and the earlier timestamp. 11 pass / 1 fail. |

### Final verification

Ran the build and the suites in order, with each command in the foreground. The standalone lanes used `TZ=America/Chicago`. The Chromium lanes used `HOS_BROWSER=/usr/bin/chromium` and the tree's `.price-verification/browser/` Playwright install. Logs are in `.price-verification/fix-round-1/`.

| Lane | Pass | Fail |
|---|---:|---:|
| `npm run build` | Typecheck and esbuild succeeded | 0 |
| Smoke, UTC | 86 smoke sections and 357 DOM pins. Contrast 44/44 each for day, night, and wind-down. Nightlight passed. Both OCR checks passed. | 0 |
| Smoke, America/Chicago | 86 smoke sections and 357 DOM pins. Contrast 44/44 each for day, night, and wind-down. Nightlight passed. Both OCR checks passed. | 0 |
| auditfix | 193 | 0 |
| polish | 295 | 0 |
| layout | 435 | 0 |
| revisions | 89 | 0 |
| gemini | 20 | 0 |
| standalone price | 12 | 0 |

The DOM counts are the same in both smoke runs. yesback 6 · c1flush 8 · adjuststart 39 · scrub 30 · c3 46 · c3relaunch 3 · logedit 37 · cascade 16 · rescue 11 · stack 15 · motel 13 · legal 15 · flip 12 · miles 11 · carrierday 9 · myweek 20 · drivers 19 · drivers-relaunch 9 · logpatch 8 · nopin 5 · landscape 7 · startup 3 · eldcopy 3 · price 12.

The first smoke attempt failed C3 M4e, which reads the source shape of the load answer's “Plan it” action. The lock check now surrounds that action, preserving the checked expression. The full sequence above restarted at the build.

Startup ST3 and price P11 verified the four storage keys `hos-sandbox-v1`, `hos-sandbox-v1-backup`, `hos-sandbox-v1-sim`, and `hos-sandbox-undo-v1`. The saved schema still uses optional `planTrial` in the existing envelope. P6 verified a legacy save opens at 0 runs and 30 days left with its log and draft intact. P7 verified that the checkout stub leaves Plan locked.

The additional two-tab Chromium check passed both scenarios. Two concurrent eligible publications advanced the count from 9 to 11 and both results remained readable. At day 31, the tenth publication kept its result visible, locked the second tab through a storage event, and survived that tab's Log autosave.

### Engine aggregate SHA-256

Used `.price-verification/engine-hash.mjs` from `web/`, which runs the same aggregate method as startup ST3.

| Point | SHA-256 |
|---|---|
| Before Fix Round 1 | `0949296e6d02b6ce368e33e02e194426ef2b10c58fc4afc7c191f0fc6797208d` |
| After Fix Round 1 | `0949296e6d02b6ce368e33e02e194426ef2b10c58fc4afc7c191f0fc6797208d` |

### Open items

Every requested verification lane is green. Checkout remains the intentional app-store stub. Section 7 records the original combined date-and-time field in the hidden Testing simulator. The live baseline was used as a read-only diff control. This round was local, and the Modal gate remains Ada's step.


---

## 10. FIX ROUND 2 — Sol lane

### Fixes

| Finding | Change |
|---|---|
| F5 | The published result fingerprint included `trip.view` and `weekPlan.strategyView`. Switching itineraries or weekly strategies hid the result and re-enabled Run plan. The keys now omit both fields while the selections still drive the visible result. The key audit also found My Week load tags and Stack Stops labels and appointment display mode. Those fields are omitted from the keys. Stack's appointment minute and the other calculation inputs still participate. File `web/src/app.tsx`. |
| F6 | The load wizard treated every pass after the first admitted answer as free, including passes whose answers changed. “Show me the answer” now submits the four questions to the same `completePlanRun` transaction used by the live tools. The transaction compares submitted answers with the last admitted answers. An identical submission shows the same answer without a charge. A changed or fresh submission saves the admission and increments the trial together. A queued submission also checks that its draft is still current. “Check another load” clears the admission, so another identical full pass counts. |
| F6 | The optional `loadCheck.admittedAnswers` field lives in the existing save envelope. Older answered drafts use their saved answers as the last admission. An incomplete edit keeps those admitted answers available at lock and resumes as a draft during the trial. The tenth changed answer reopens from storage. The result’s “Pick another time” and “Plan it” actions use the same completion transaction when they submit changed answers directly. “Undo” restores the previously published answer and leaves the count as recorded. Files `web/src/app.tsx`, `web/src/store.ts`, and `web/src/price-ui.tsx`. |

### Price pins and mutation checks

The six new pins in `web/test/dom/price.mjs` exercise the real App. P1–P12 are intact. P13 and P14 use the itinerary and strategy controls in a published answer and verify that the selected view is rendered, the result stays visible, and the count stays at one. P14 and P15 also cover the display-only fields found during the key audit. P16 leaves a changed 900-mile draft unfinished, reopens it, verifies that only the completed pass consumes run ten, and checks the new arrival and verdict through the next minute and a cold reopen. P17 edits and restores the original distance and explicitly selects no appointment before submitting the same answers again. P18 covers the appointment shortcut, the “Plan it” draft action, and its Undo.

Each variant below makes one exact substitution through the scratch esbuild loader and runs the full price suite. The source on disk is used for all normal suites and the production build. Logs and the mutation runner are in `.price-verification/fix-round-2/`.

| Scratch mutation | Observed failure | Pass / fail |
|---|---|---:|
| Put `trip.view` back in the Plan a run key | P13, itinerary switch hid the result | 17 / 1 |
| Put `strategyView` back in the My Week key | P14, strategy switch hid the result | 17 / 1 |
| Put the load tag back in the My Week key | P14, editing the load tag hid the result | 17 / 1 |
| Put `apptEntryMode` back in the Stack Stops key | P15, changing appointment display hid the result | 17 / 1 |
| Put the stop label back in the Stack Stops key | P15, editing the stop label hid the result | 17 / 1 |
| Saved changed answers for already answered loads without incrementing | P16, changed load stayed at 9 instead of 10. P18, changed appointment stayed at 1 instead of 2. | 16 / 2 |
| Bypassed the admitted-answer equality check | P17 and P18, submitting the same answers or appointment charged a second run (2 instead of 1). | 16 / 2 |
| Published an appointment edit directly without the gate | P18, a changed appointment stayed at 1 instead of 2. | 17 / 1 |
| Published the “Plan it” edit directly without the gate | P18, “Plan it” stayed at 2 instead of 3. | 17 / 1 |

### Final verification

Ran the lanes below in order, sequentially in the foreground. Build and both smoke lanes used the npm scripts. The standalone lanes used `TZ=America/Chicago`. Browser lanes used `HOS_BROWSER=/usr/bin/chromium` and the Playwright install under `.price-verification/browser/`. All nine lanes exited 0. The logs, runner script, and exit statuses are in `.price-verification/fix-round-2/`. The production source map matches the edited app, store and price UI sources on disk.

| Lane | Pass | Fail |
|---|---:|---:|
| `npm run build` | Typecheck and production esbuild | 0 |
| `npm run smoke` with `TZ=UTC` | 86 smoke sections and 363 DOM pins. Contrast 44/44 each for day, night, and wind-down. Nightlight 1/1. OCR 2/2. | 0 |
| `npm run smoke` with `TZ=America/Chicago` | 86 smoke sections and 363 DOM pins. Contrast 44/44 each for day, night, and wind-down. Nightlight 1/1. OCR 2/2. | 0 |
| auditfix | 193 | 0 |
| polish | 295 | 0 |
| layout | 435 | 0 |
| revisions | 89 | 0 |
| gemini | 20 | 0 |
| standalone price | 18 | 0 |

The DOM counts match in both smoke runs. yesback 6 · c1flush 8 · adjuststart 39 · scrub 30 · c3 46 · c3relaunch 3 · logedit 37 · cascade 16 · rescue 11 · stack 15 · motel 13 · legal 15 · flip 12 · miles 11 · carrierday 9 · myweek 20 · drivers 19 · drivers-relaunch 9 · logpatch 8 · nopin 5 · landscape 7 · startup 3 · eldcopy 3 · price 18.

P12 passed in each run of the price suite with the original stale-tab navigation check. Startup ST3 and price P11 verified the four storage keys. P4 and P16 verified tenth-answer readability in the load wizard. P10 verified that “Check another load” allows a fresh, identical full run to count.

### Engine aggregate SHA-256

Ran `.price-verification/engine-hash.mjs` from `web/` before source edits and after final verification. The helper uses the same method as startup ST3.

| Point | SHA-256 |
|---|---|
| Before Fix Round 2 | `0949296e6d02b6ce368e33e02e194426ef2b10c58fc4afc7c191f0fc6797208d` |
| After Fix Round 2 | `0949296e6d02b6ce368e33e02e194426ef2b10c58fc4afc7c191f0fc6797208d` |

### Open items

- **PRICE-INTEGRATION.** The one-time $9.99 offer still calls the checkout stub in `web/src/price.ts`. Store billing remains pending and the stub cannot grant the unlock.
- **F7 deferred.** The Web Locks path still queues core autosaves. This round kept autosaves and completion on the same lock to preserve F2’s stale-tab protection.
- **F8.** A live tool’s tenth result remains readable within its open room. Only the load wizard persists the admitted answer for a cold reopen.
- The hidden Testing simulator still has the combined date-and-time field recorded in Section 7. Driver-facing planning time inputs use ClockPick.
- Local build and verification only. The live baseline was left untouched. No push, deploy, or Modal gate. Ada owns the gate after review.
