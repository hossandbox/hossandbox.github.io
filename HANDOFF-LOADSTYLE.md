# Clock 14 load wizard restyle

## Scope and format

The patch was limited to presentation and the corresponding presentation test pins. The wizard still asks distance, departure, optional appointment, and receiver dwell in that order. The answer uses the existing computed values, verdict wording, appointment and dispatch blocks, four Change links, and fix-it and undo actions. Both time-entry routes use the shared `ClockPick` in `LoadTimeSheet`.

- The old header put the tool name inside a single back key. The new header uses the Plan tools’ back key and separate screen title on all four questions and the answer.
- The free-standing questions now use standard Plan cards, including the same section headings and field spacing as Plan a run. The former large mileage panel became a compact tabular readout. The shared presets and steppers remain, and the two duty-status fields use the same segmented buttons as Plan a run. The Next keys sit below the cards on the standard section gap.
- The answer uses the shared good and bad Plan card tones and the go/stop signs used by My Week and Weekly Recap. The existing arrival line is the headline, with supporting timing and fix text at the Plan body scale. The appointment uses the same card heading and verdict scale with its check or cross. The existing stat tiles align the clock readouts. Each input summary row puts its label above the value with Change alongside, so longer answers can wrap.

## Changed files

| File | Change |
|---|---|
| `work-loadstyle/web/src/app.tsx` | Load question and answer markup, shared visual components, and back-key captions |
| `work-loadstyle/web/public/styles.css` | Load-specific headers, field spacing, verdicts, appointment, dispatch, and summary rows |
| `work-loadstyle/web/test/smoke.mjs` | Distance, header, and verdict presentation pins |
| `work-loadstyle/web/test/nightlight.mjs` | Card light budget and go/stop shape checks |
| `work-loadstyle/web/test/dom/auditfix.mjs` | Appointment and dwell question title pins |
| `work-loadstyle/web/test/dom/c3.mjs` | Appointment card tone pins |
| `work-loadstyle/web/test/dom/c3browser.mjs` | Appointment question heading and appointment card tone selectors |
| `HANDOFF-LOADSTYLE.md` | This handoff |

`npm run build` regenerated the ignored `web/dist/` output. The test commands regenerated their ignored `web/dist-test/` bundles.

## Wording changes

- “Can I take this load?” moved from the back button to the screen title, with the same wording.
- On question 1 and the answer, the back key now shows “Plan,” “Now,” or “Recap,” matching the entry point. Its accessible name still reads “Back to Plan,” “Back to Now,” or “Back to Recap.”
- On questions 2–4, the back key now shows its existing accessible name, “Previous question.”

The above are the only copy changes. Capitalization applied by the shared section headings and sign is a CSS presentation change.

## Presentation pins

| Suite and pin | Change and reason |
|---|---|
| Smoke redesign 4, A6 | The fresh 550 mi default is checked in the tabular stat readout that replaced the large mileage panel. |
| Smoke patch 7.1, A6 | The reset still verifies the 550 mi default, now in the same stat readout. |
| Smoke patch 16, P1c | Checks the shared good/bad border tints and explicitly verifies the shared gradient and absence of a tone-specific fill. The old 8 px side stripes were replaced by the Plan card borders. |
| Smoke patch 16 verdict icon and patch 10(d) | The Yes fixture checks the 30 px go sign and the No fixture checks the 30 px stop sign, including each SVG shape, visible verdict wording, and card tone. The shared signs replaced the 32 px check/cross on the main verdict. The original patch 10(d) checks still run. |
| Smoke geminifix2(d), question and verdict | Both renders now require a standard labelled Plan back key immediately followed by the separate `h1.screen-title`. The old assertion required the title inside the back button. |
| Nightlight, light budget | Both outcomes use the same card surface. The pin checks both gradient stops against the original 10× cap in night and wind-down, verifies the shared gradient rule, and checks that neither tone overrides the fill. |
| Nightlight, colour-vision shape cue | Checks the distinct go and stop SVG shapes selected for the verdict. The same colour-vision simulations and distinction thresholds apply. |
| Auditfix A6, steps 3 and 4 | Checks the exact copy in the new card headings and the original step counters. The shared card style capitalizes the rendered heading. |
| C3 M7e and M7f | The late and on-time fixtures expect the shared `bad` and `good` card tones. Both still check their original appointment copy and timing. |
| C3 browser appointment question | Reads the appointment question from its card `h2`. The question text, two choices, and minimum button height are still checked. |
| C3 browser late and on-time appointment cards | Matches the exact `bad` or `good` card class. The original timing text, dispatch target height, and overflow checks remain. |

## Verification

The required suites ran in the foreground in the order below. The Chromium lanes used `/usr/bin/chromium` and the existing Playwright install from `work-price`. The first auditfix pass identified two load heading pins and had one timeout on the startup-disclaimer click. Auditfix was rerun after the two heading pins were updated. The original startup-disclaimer check passed on rerun. Layout used its original pins.

| Suite | Result |
|---|---|
| Build | PASS, TypeScript and production bundle |
| Smoke, `TZ=UTC` | 86/86 source sections, 363/363 DOM pins, contrast 44/44 in each of three themes, nightlight 1/1, OCR 2/2 |
| Smoke, `TZ=America/Chicago` | 86/86 source sections, 363/363 DOM pins, contrast 44/44 in each of three themes, nightlight 1/1, OCR 2/2 |
| Auditfix | 193/193 |
| Polish | 295/295 |
| Layout | 446/446 |
| Revisions | 89/89 |
| Gemini | 20/20 |
| Price, standalone | **18/18** |

A focused Chromium pass covered the four questions, both clock pickers, the answer, late and on-time appointments, and Change at 320×640, 360×640, 412×915, and 740×360. The load-only C3 browser checks passed 28/28 across the two standard phone sizes.

The final run logs are in `/tmp/clock14-loadstyle.2XGvsl/`. The production source map and built stylesheet match the app source and stylesheet on disk.

## Engine, storage, and trial counting

The engine check used the exact `computeEngineAggregateSha256()` routine from the startup suite. It sorts the `engine/` file paths, excluding `node_modules`, then hashes the list of file digests and paths.

| Point | Engine aggregate SHA-256 |
|---|---|
| Before edits | `0949296e6d02b6ce368e33e02e194426ef2b10c58fc4afc7c191f0fc6797208d` |
| After the required suites | `0949296e6d02b6ce368e33e02e194426ef2b10c58fc4afc7c191f0fc6797208d` |

The four-key storage assertions passed for `hos-sandbox-v1`, `hos-sandbox-v1-backup`, `hos-sandbox-v1-sim`, and `hos-sandbox-undo-v1`. The `usePlanRun`, `PlanResult`, admitted-answer handling, and run-counting call sites match the pre-edit source. The standalone price suite used its original assertions.

**Beyond presentation:** None. Product changes were limited to markup and styling, with test pin changes tied to those presentation changes.
