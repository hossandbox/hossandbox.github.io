# Clock 14 ELD camera handoff

## ELD screenshot spots

| Component and sheet | Existing read handler | Camera coverage |
| --- | --- | --- |
| `QuickStartSheet` — **Refresh from ELD screenshot** and **Start from my ELD clocks** | `importShot` | **Take a photo** is next to the existing picker in both modes. The two modes share one file-input site. |
| `DriftSheet` — **Check against my ELD**, past-day totals (`data-drift-mode="totals"`) | `importDriftShot` | **Take a photo** is next to the existing picker for the selected day’s Daily Log. |
| `DriftSheet` — **Check against my ELD**, live clocks (`data-drift-mode="clocks"`) | `importDriftShot` | **Take a photo** is next to the existing picker for the Now and Log Today routes. |

These were the three ELD file-input sites. The ELD help picker and guide details show instructions and return to the existing sheet. The other file input is the JSON import in Settings.

## Camera behavior

The two buttons use their own hidden file inputs. The camera input uses `type="file"`, `accept="image/*"` and `capture="environment"`. Both inputs clear their value after selection and pass the original `File` to the same sheet handler and on-device OCR. The source flag only selects failure copy. Both buttons disable while the reader is busy. Quick Start fills the four clocks, live Drift prefills drive time left, and past-day Drift prefills Driving and On-Duty totals. The existing privacy wording still applies to both paths. Clock 14 reads the image on the device, discards it, and sends no image data anywhere.

- **Android Chrome.** The screenshot button opens the image picker. The camera button requests direct capture from the outward-facing camera. Chrome normally opens the native camera when available. Android and its camera app control the lens and fallback, and some image choosers also expose a camera option. [HTML Media Capture specification](https://www.w3.org/TR/html-media-capture/#the-capture-attribute), [Chromium’s Android file-picker implementation](https://github.com/chromium/chromium/blob/main/ui/android/java/src/org/chromium/ui/base/SelectFileDialog.java#L3237-L3260)
- **iOS Safari.** The camera button normally goes directly to the native rear-facing camera. The screenshot button opens the standard chooser, which can offer **Photo Library**, **Take Photo**, and **Choose Files**. The two paths partly overlap because the chooser can also capture a photo. Using iOS’s **Take Photo** from the screenshot picker still follows the picker’s failure-copy path. [WebKit’s iOS file-picker implementation](https://github.com/WebKit/WebKit/blob/main/Source/WebKit/UIProcess/ios/forms/WKFileUploadPanel.mm)
- **Desktop.** Browsers that ignore `capture` typically open an image file picker from either button, so the native behavior can be the same. Clock 14 keeps the two clearly labeled buttons on all platforms as requested. [MDN browser compatibility data](https://github.com/mdn/browser-compat-data/blob/main/html/elements/input.json)

## Exact camera failure copy

- **Quick Start, both modes.** “That photo couldn't be read. Hold the phone steady and straight-on, and cut the glare, then try again — or type the clocks.”
- **Drift, past-day totals.** “Couldn't read Driving or On-Duty totals from that photo. Hold the phone steady and straight-on, and cut the glare, then try again — or type the totals from your ELD Daily Log below and tap Compare.”
- **Drift, live clocks.** “Couldn't read drive time left from that photo. Hold the phone steady and straight-on, and cut the glare, then try again — or type the drive time left your ELD shows below and tap Compare.”

The messages cover OCR errors and empty reads. Quick Start keeps its per-clock diagnostics and also shows the photo tip when no clock could be filled. The pick-path failure wording is byte-identical, including the separate Drift messages for empty reads and reader errors.

## Copy and files

- `work-eldcamera/web/src/app.tsx` adds the camera inputs, buttons, and photo failure wording. The two Quick Start introductions mention taking a photo of the clocks screen. Drift totals mentions taking a photo of the selected day’s Daily Log. The dated and undated Drift clocks introductions mention taking a photo of the live clocks. In the three import sections, the busy screenshot-button label reads “Reading image…” so it fits either input. The idle picker labels, sheet titles and `data-eld-shot-purpose` text are unchanged.
- `work-eldcamera/web/test/dom/drivers.mjs` adds four behavioral pins for both Quick Start modes and both Drift modes. They click both buttons, verify the capture attributes and input clearing, feed the same fixture `File` through both inputs, and check the filled fields, busy state, and exact camera and screenshot failure text. The four clock values come from the existing `clean-dark.png` corpus case. The totals case uses deterministic Daily Log OCR words at the same existing test hook.
- `work-eldcamera/web/test/smoke.mjs` adds a structural pin that checks each camera and picker input directly calls `importShot` or `importDriftShot` as appropriate. Every spot has behavioral coverage as well. No existing pin was edited or removed.
- `HANDOFF-ELDCAMERA.md` is this handoff.

Only the camera path, listed copy and pins changed. OCR, compare and seed behavior, storage shape and keys, navigation, engine, trial counting, pricing, Plain Rules, and binary assets are unchanged. The temporary mutations removed the Quick Start camera button, removed `capture="environment"` from past-day totals, and bypassed the shared reader on Drift clocks. Each made its corresponding DOM pin fail before the source was restored.

## Verification

The requested suites ran sequentially in the foreground from `work-eldcamera/web`.

| Suite | Final result |
| --- | --- |
| Build | Pass, exit 0. Typecheck and production bundle passed. |
| Smoke (`TZ=UTC`) | Pass, exit 0. **371/371 DOM pins**, **97/97 source checks**. |
| Smoke (`TZ=America/Chicago`) | Pass, exit 0. **371/371 DOM pins**, **97/97 source checks**. |
| Auditfix | Pass, **194/194**. |
| Polish | Pass, **295/295**. |
| Layout | Pass, **466/466** with the layout test processes’ clock advanced one hour. |
| Revisions | Pass, **89/89**. |
| Gemini | Pass, **20/20**. |
| Price | Pass, **19/19**. |
| Startup | Pass, **6/6**. |

Both smoke runs passed 132/132 contrast pairs, nightlight, both OCR bundle checks, and all 10 Plain Rules source checks. Each ran the four new camera DOM pins and the new shared-handler source check. An initial UTC attempt stopped at the command wrapper’s time limit. The completed UTC rerun’s full output and npm exit log confirm its result.

The first two layout runs each passed 464/466. The two failures were the existing Timeline grid-end checks at 412×915 and 360×640. The same failures are recorded in prior baseline runs. At those times a gridline lands one pixel past the right edge when the final tick coincides with the end of the axis. The third run used a one-hour wall-clock offset scoped to the layout process and its Chromium children. It ran the full, unmodified suite and kept the system clock and monotonic timers untouched.

A separate check of the built app in Chromium confirmed the two buttons share a row without overlap at 360×640 and 412×915 in all three sections. Chromium supplied the existing `clean-dark.png` image through each button’s file chooser and used the actual Tesseract worker. Both paths filled the same four clocks in Quick Start and the same 7h 15m in live Drift. Past-day totals has behavioral coverage through the deterministic DOM OCR fixture. Platform behavior above is based on browser implementations. Native launch was not tested on physical phones.

## Engine aggregate SHA-256

| When | Hash |
| --- | --- |
| Before changes | `0949296e6d02b6ce368e33e02e194426ef2b10c58fc4afc7c191f0fc6797208d` |
| After verification | `0949296e6d02b6ce368e33e02e194426ef2b10c58fc4afc7c191f0fc6797208d` |

Both were computed with `computeEngineAggregateSha256` from `web/test/dom/startup.mjs`. The staged generated directories were restored after testing.
