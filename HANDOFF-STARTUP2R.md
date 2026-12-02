# Clock 14 STARTUP2R rebase handoff

Working tree `~/hos-build/work-startup2r`. The staged tree matched `work-loadstyle` before edits, excluding `node_modules` and `.git`. The three reference trees were read-only throughout.

## Launch behavior

The production HTML paints the manifest’s deep navy `#06112e` and the existing maskable app icon at the original startup2 size of 128 CSS px, centered before `app.js` loads. The inline video starts preloading under the static icon and survives Preact mount. The icon holds while the video is loading. Playback with `readyState >= 3` triggers the 220 ms opacity crossfade. The 220 ms fade to the existing Now navy gradient starts at 2.28 seconds into the 2.5-second clip. A returning session cold-opens on the Now dial. A fresh session still sees the original disclosure before reaching the dial.

## Files changed versus LOADSTYLE

| File | Change and merge |
|---|---|
| `web/build.mjs` | Embeds the existing maskable PNG bytes in the production HTML. |
| `web/public/index.html` | Adds the inline navy icon frame and preloading video before the app bundle. |
| `web/public/styles.css` | Applied the startup2 changes only in the launch section. The inline frame supplies the first-paint geometry. The stylesheet adds the 220 ms video opacity transition and hides the icon during the existing fade to navy. The LOADSTYLE question, result, and shared-card rules remain intact. |
| `web/src/app.tsx` | Removed the obsolete fixed-delay constant from the startup import and re-export. The LOADSTYLE form and result markup, including the Plan back button, stays exactly as shipped. |
| `web/src/driver-ui.tsx` | Reuses the inline shell and video, reveals video on playable playback, and schedules the existing end fade from playback start. |
| `web/test/dom/auditfix.mjs` | Applied startup2’s updated fresh-launch pin and new first-paint pin in the launch section. Kept the separate LOADSTYLE A6 appointment and dwell heading pins exactly. |
| `web/test/dom/drivers.mjs` | Ported DR1 and DR4 exactly from startup2. They drive playable media and check the splash, video, and returning-user sequence. |
| `web/test/dom/nopin.mjs` | Ported NP2 exactly from startup2. It checks readiness-driven sequencing, the scheduled fade, the watchdog setting, and tap-to-skip. |
| `web/test/dom/startup.mjs` | Ported ST1 and ST4–ST6 exactly from startup2. They cover manifest navy, embedded icon bytes, the playback readiness gate and crossfade, and natural completion on the Now dial. |

The three overlapping files were merged in separate source sections with no conflicting edits. An independent three-way comparison matched each merged file byte for byte. The six other files match startup2 byte for byte. The original recursive diff also found generated output. The production build and test commands regenerated that output from the combined tree.

The regenerated production files that differ from LOADSTYLE are `web/dist/app.js`, `app.js.map`, `index.html`, `styles.css`, and `sw.js`. Under `web/dist-test/`, the changed outputs are `smoke.mjs` and the 25 bundles named `dom-{adjuststart,c1flush,c3,carrierday,cascade,drivers-relaunch,drivers,eldcopy,flip,gemini,landscape,legal,logedit,logpatch,miles,motel,myweek,nopin,price,rescue,revisions,scrub,stack,startup,yesback}.mjs`. The built stylesheet matches the source stylesheet, and the production source map contains the merged app and driver sources.

## Suite results

All required commands ran sequentially in the foreground in the order below. Browser suites used `/usr/bin/chromium`. Every command exited 0.

| Suite | Time zone | Result |
|---|---|---|
| Build | America/Chicago | PASS, TypeScript and production bundle |
| Smoke | UTC | 86/86 source checks, 366/366 DOM pins including startup 6/6 and price 18/18, contrast 44/44 in each of three themes, Nightlight 1/1, OCR 2/2 |
| Smoke | America/Chicago | 86/86 source checks, 366/366 DOM pins including startup 6/6 and price 18/18, contrast 44/44 in each of three themes, Nightlight 1/1, OCR 2/2 |
| Auditfix | America/Chicago | 194/194 |
| Polish | America/Chicago | 295/295 |
| Layout | America/Chicago | 446/446 |
| Revisions | America/Chicago | 89/89 |
| Gemini | America/Chicago | 20/20 |
| Price | America/Chicago | 18/18 |
| Startup | America/Chicago | 6/6 |

Both reference trees and the combined tree have a byte-identical 446-pin layout suite. The three new startup2 startup pins run in smoke and standalone startup. The additional Chromium first-paint pin runs in auditfix, where it passed alongside the LOADSTYLE appointment and dwell heading checks.

A focused Chromium run held the bundle and media response independently. It verified that the centered navy icon frame stayed in place with media at `readyState = 0`, sampled intermediate opacity during both fades, and reached the Now dial after normal playback. The video reported 2.5 seconds, and the first sampled end-fade frame was at 2.292 seconds into the clip. An installed PWA’s OS-to-page transition on a physical Pixel, including the native mask and system bars, remains unverified.

A second Chromium check passed at 320×640, 360×640, 412×915, and 740×360. It exercised the four load questions, both time pickers, the shared result cards, on-time and late appointments, and the Change action. It verified the visible Plan label on the first question and the result, then used the result’s Plan button to return to the Plan tool list.

## Scope and integrity

- **Changes beyond presentation and its verification** — none. First-run disclosure, stored state shape, and trial counting were preserved. `store.ts` and `price-ui.tsx` compare byte for byte with LOADSTYLE, and the only `app.tsx` edits are the two startup constant lists. Startup’s storage pin passed with the same four keys, `hos-sandbox-v1`, `hos-sandbox-v1-backup`, `hos-sandbox-v1-sim`, and `hos-sandbox-undo-v1`.
- **LOADSTYLE fully intact** — yes. The shared question and result cards, Plan back button, and LOADSTYLE-specific pins survived the rebase. The full layout suite passed with its original assertions.
- **Binary assets** — SHA-256 manifests for the 24 asset files across `web/public` and `web/dist` match the staged baseline. `intro-3s.mp4` is 444,750 bytes and `ffprobe` reports 2.500000 seconds.

Both engine checks executed the `computeEngineAggregateSha256()` routine from `web/test/dom/startup.mjs`.

| Check | Engine aggregate SHA-256 |
|---|---|
| Before edits | `0949296e6d02b6ce368e33e02e194426ef2b10c58fc4afc7c191f0fc6797208d` |
| After suites and focused browser checks | `0949296e6d02b6ce368e33e02e194426ef2b10c58fc4afc7c191f0fc6797208d` |

Full suite logs, the recursive diff against LOADSTYLE, and the first-paint capture are in `/tmp/clock14-startup2r.91n6IT/`.
