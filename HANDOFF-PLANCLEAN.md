# Clock 14 Plan Clean handoff

## Before inventory (Plan panel as staged from `work-eldcamera`)

In `web/src/app.tsx` (`PlanTab`), the full Plan hub rendered `<h1 class="screen-title">Plan</h1>`, `<PlanPriceStatus s={s} compact />`, a flagship **My Week** button (`button.plan-capstone`, `data-myweek-entry="1"`), 12 `.plan-item` buttons split across four time-horizon `.plan-rack` grids, and a standalone **Plain Rules** `.rowbtn` under a fifth **Reference** heading (14 total entries).

| # | Section (`data-plan-group`) | Tool ID | Title | Before subtitle | Gating | Icon |
| --- | --- | --- | --- | --- | --- | --- |
| 0 | Flagship (`plan-capstone`) | `myweek` | **My Week** | Unlocked (0 loads): “Stack 1–5 upcoming loads + home time — one chained verdict, priced conflicts, and Recaps vs. 34.” / Trial or locked: “Set up your loads and home time, then run your week plan.” | Gated | `I.myweek` |
| 1 | Right now (`now`) | `legal` | **Can I Legally Use It?** | “3 AM HOS exception check — Adverse, PC, Yard Move, 16-hr Big Day, Safe Haven.” | Free forever | `I.legal` |
| 2 | Right now (`now`) | `rescue` | **Split-sleeper rescue** | “Stuck at the dock? Compare a straight 10 against 7/3 and 8/2 splits before you commit.” | Gated | `I.rescue` |
| 3 | Right now (`now`) | `motel` | **Do I Make It Back or Motel?** | “Meet-and-turn or relay wait? Exact walk-away minute to make home terminal legal.” | Gated | `I.motel` |
| 4 | This load (`load`) | `load` | **Can I take this load?** | “Four quick questions, get a yes or no.” | Gated | `I.truck` |
| 5 | This load (`load`) | `rollout` | **When to roll & PTA** | “Work backwards from a hard appointment for shutdown, roll-out, break, and dispatch PTA.” | Gated | `I.rollout` |
| 6 | This load (`load`) | `trip` | **Plan a run** | “Where you will need to rest, three ways, and where to park now.” | Gated | `I.route` |
| 7 | This load (`load`) | `stack` | **Stack my stops & loads** | “Chain 2–5 stops or back-to-back pre-plans — see where clocks break and how to rescue.” | Gated | `I.stack` |
| 8 | This shift (`shift`) | `split` | **Plan a sleeper split** | “Try the two breaks before you take them.” | Free forever | `I.bunk` |
| 9 | This shift (`shift`) | `flip` | **Flip My Clock** | “Shift your roll-out onto a 21:00, 00:01, 03:00, or custom start window — compare legal bridges.” | Gated | `I.flip` |
| 10 | This week (`week`) | `recap` | **Hours coming back** | “When your 70-hour hours return, day by day.” *(dynamic `60-hour` on 60/7)* | Gated | `I.recap` |
| 11 | This week (`week`) | `week` | **Weekly recap vs. 34** | “Compare recaps against a 34-hour reset and plan home time.” | Gated | `I.week` |
| 12 | This week (`week`) | `miles` | **Miles Left in My 70** | “Convert remaining cycle + recaps through pay-week cutoff into max legal miles.” | Gated | `I.miles` |
| 13 | Reference *(no rack)* | `plainrules` | **Plain Rules** | “Look up hours-of-service rules by situation.” | Free forever | `I.book` |

### Before styling & layout diagnosis (verified in Chromium at 412×915, 360×640, and 844×390)

1. **Broken half-sentence truncation across the 2-column grid.** In portrait, `.plan-rack` rendered 2-column square tiles (`min-height: 136px`) with `-webkit-line-clamp: 2`. Seven of the twelve subtitles were 75–95 characters long inside ~160px tiles and clipped mid-word with ellipses (`3 AM HOS exception check — Adverse, PC, Ya…`, `Stuck at the dock? Compare a straight 10…`, `Work backwards from a hard appointment for…`).
2. **Mixed geometry / orphan-row whiplash.** Odd-count groups (`Right now` and `This week`) stretched their 3rd entry full-width (`:last-child:nth-child(odd)`) as a horizontal row with a chevron, while the first two entries stayed vertical tiles without chevrons.
3. **Locked-badge collision on stretched rows.** On 360×640 with Plan locked, `.plan-item[data-price-locked="1"]::after` (`Locked · $9.99 once`) sat as a flex sibling to the right of the chevron on orphan rows, crushing **Do I Make It Back or Motel?** into four narrow lines and truncating its subtitle to `Meet-and-turn or rela…`.
4. **Flat visual hierarchy from competing neon rings.** Every one of the 12 tools carried the exact same 2px glowing `--ring` circular bezel as **My Week**, visually diluting the flagship capstone card and adding unnecessary night glare.
5. **Split mental models across time-horizon headings.** **Split-sleeper rescue** lived at the top under `Right now` while **Plan a sleeper split** sat six items down under `This shift`; **Can I Legally Use It?** sat at the top under `Right now` while **Plain Rules** sat stranded alone at the bottom under `Reference` in an unboxed `.rowbtn` without an icon container.

---

## Redesign choices and reasoning

### 1. Flagship prominence: **My Week** stays clearly primary
- **My Week** remains the sole hero card above the grouped tools because it synthesizes the other tools across 1–5 loads, home time, appointments, and recaps vs. 34.
- **How hierarchy was sharpened without adding loudness:** Instead of making **My Week** louder, the 13 individual tools were calmed down. **My Week** is now the *only* entry on the Plan screen that carries the glowing circular `--ring` bezel medallion and elevated `--ring`-bordered hero surface.
- Its default unlocked subtitle was tightened from jargon (“one chained verdict, priced conflicts, and Recaps vs. 34”) to plain driver language: **“Chain 1–5 loads and home time into one week plan.”** Active-load `weekSnap.hubSummary`, live verdict pill (`1–5 loads` / `All clear` / `Tight` / `Conflict` / `Provisional` / `Review`), and trial/locked gating copy remain intact.

### 2. Grouping by the driver's job (4 sections instead of 5)
Time horizons (`Right now` / `This shift` / `This load` / `This week` / `Reference`) forced drivers to guess whether a sleeper split or rule check belonged to “Right now” or “This shift” or “Reference”. Grouping by **the job the driver is doing** eliminates that split:

1. **Loads & trips** (`data-plan-group="loads"` — 4 tools, ordered in load-lifecycle sequence):
   - **Can I take this load?** (`load`) — “Four quick questions, get a yes or no.”
   - **When to roll & PTA** (`rollout`) — “Work back from an appointment to PTA.”
   - **Plan a run** (`trip`) — “See where to rest and park along your route.”
   - **Stack my stops & loads** (`stack`) — “Chain 2–5 stops or pre-plans before rolling.”
   - *Why:* Mirrors the real order of decisions on freight: accept/decline → reverse-engineer roll-out & PTA → plan stops/parking on the route → chain multi-stop or back-to-back pre-plans.
2. **Splits & clock fixes** (`data-plan-group="clock"` — 4 tools):
   - **Plan a sleeper split** (`split`, free) — “Test a 7/3 or 8/2 split before you take it.”
   - **Split-sleeper rescue** (`rescue`) — “Stuck at a dock? Straight 10 vs. 7/3 or 8/2.”
   - **Do I Make It Back or Motel?** (`motel`) — “Find your cutoff minute to make home legal.”
   - **Flip My Clock** (`flip`) — “Move your start window with a legal bridge.”
   - *Why:* Puts both sleeper-split tools right next to each other (proactive planning directly above reactive dock rescue), followed by the two other shift-clock rescues (turnaround cutoff and start-window flip).
3. **Cycle & recaps** (`data-plan-group="cycle"` — 3 tools):
   - **Hours coming back** (`recap`) — “When your 70-hour hours return, day by day.” *(dynamic `60-hour` on 60/7)*
   - **Weekly recap vs. 34** (`week`) — “Compare rolling recaps against a 34h reset.”
   - **Miles Left in My 70** (`miles`) — “Max legal miles left before pay-week cutoff.”
   - *Why:* Uses **Cycle & recaps** rather than “70-hour” so the section header is accurate for both 60/7 and 70/8 drivers. Progresses naturally from daily return → recap vs. 34 strategy → remaining legal miles.
4. **Rules & exceptions** (`data-plan-group="rules"` — 2 tools, both free forever):
   - **Can I Legally Use It?** (`legal`, free) — “Adverse, PC, Yard Move, 16-hr, Safe Haven.”
   - **Plain Rules** (`plainrules`, free) — “Look up HOS rules by situation.”
   - *Why:* Unites the two rules/legality entries in one obvious place instead of splitting them across the top and bottom of the page, and gives **Plain Rules** the exact same row geometry and icon well as every other tool.

### 3. Why tool titles were preserved while subtitles were tightened
- Every existing tool title matches the `<h1>` inside its opened tool room (and matches RestHero's pointer to **Hours coming back** and the PWA manifest shortcuts). Keeping the titles aligned with each tool's first screen prevents a driver from tapping one wording and landing on a different heading.
- Subtitles were rewritten to short, plain-English single sentences (31–48 characters) with **zero `line-clamp` truncation**. Every single one of the 13 rows renders its subtitle on one crisp line at 412px width (and 1–2 clean, unclipped lines at 360px). Existing pinned wording on **Can I take this load?** (“Four quick questions, get a yes or no.”) and **Hours coming back** (“When your 70-hour hours return, day by day.”) was already clear and stayed intact.

### 4. Unified grouped cards with full-width one-thumb rows
- Replaced the 2-column square tile + orphan-strip hybrid with **four unified instrument cards** (`.plan-rack`), each holding full-width CSS Grid rows (`min-height: 68px`, comfortably above both the 48px touch floor and 64px `.rowbtn` floor) separated by inset 1px hairlines aligned to the text column.
- **Benefits for a tired driver on one thumb:**
  - Single-column vertical scanning (no left-right zigzag across 2 columns).
  - Zero orphan geometry mismatches whether a group has 2, 3, or 4 entries.
  - Full-width tap targets and zero truncated text.
  - Shorter overall scroll height: **1,606px → 1,355px** at 412×915 portrait (**−251px**) and **1,138px → 801px** at 844×390 landscape (**−337px**).
- **Icon wells:** Individual tools sit in calm 42×42 recessed squircles (`--screen` background, subtle `--ring`/`--line` border, `--accent` stroke, zero outer glow) using only existing icons from `const I`. All styling uses existing Night, Day, and Wind-down design tokens exclusively.
- **Lock badge treatment:** `[data-price-locked="1"]::after` renders in grid column 2, row 2 (`grid-column: 2 / 3; grid-row: 2`) as a self-contained recessed pill (`--screen` surface, `--line` border, `--muted` text — already WCAG AA verified on `--screen` in all three themes) while the icon well and chevron span both rows (`grid-row: 1 / span 2`). Nothing ever collides with titles or chevrons, even at 360px.
- **Landscape deck:** At `@media (orientation: landscape) and (min-width: 600px)`, `.plan-groups` forms a balanced 2×2 grid (`Loads & trips` [4] beside `Splits & clock fixes` [4]; `Cycle & recaps` [3] beside `Rules & exceptions` [2]) beneath a compact full-width **My Week** card.
- **First-run simple mode:** Preserved (`data-plan-simple="1"`), automatically inheriting the clean unified card presentation for its 3 starter entries + **Show all planning tools** + **Plain Rules**.

---

## Files changed

| File | Change |
| --- | --- |
| `web/src/app.tsx` | Redesigned `PlanTab` presentation only: `.plan-head`, refined `My Week` default subtitle, 4 driver-job `.plan-group` / `.plan-rack` sections, concise unclipped plain-language subtitles, unified `.plan-icon` wrapper on `Plain Rules`. |
| `web/public/styles.css` | Added `.page-plan`-scoped Plan Clean card, row, icon-well, inset-divider, lock-pill, and 2×2 landscape deck CSS; retired old landscape `.page-plan .plan-rack` column overrides. Zero palette token changes; zero styles outside `.page-plan`. |
| `web/test/dom/planclean.mjs` | **New file:** 5 behavioral DOM pins (`PC1`–`PC5`) covering Plan Clean structure, entry uniqueness, tool opening & Back, lock/free gating parity, trial/unlocked states, and first-run simple mode. |
| `web/package.json` | Appended `planclean.mjs` to the `dom` script so it runs inside both `TZ=UTC` and `TZ=America/Chicago` smoke runs. |
| `web/test/smoke.mjs` | Added 1 structural SSR pin verifying flagship ordering, exact 4 sections, 14 unique entries, and 11 gated / 3 free SSR parity. |
| `web/test/dom/layout.mjs` | Updated 1 landscape Plan deck pin (reason below) and added 2 real-browser Plan Clean geometry/gating pins (`412x915/unlocked` and `360x640/locked`). |

**Explicit scope statement:** Nothing outside Plan-panel presentation (`PlanTab` + `.page-plan` CSS) and test pins changed. `engine/`, `web/src/store.ts`, `web/src/price.ts`, `web/src/price-ui.tsx`, `web/src/plain-rules.ts`, `web/src/plain-rules-ui.tsx`, all tool behaviors/screens/math, trial counting, navigation outside Plan, and all binary assets are completely untouched.

---

## Pins added and pins changed

### Pins added (+8 total across suites)
- **`web/test/dom/planclean.mjs` (`PC1`–`PC5`, +5 DOM pins in `npm run smoke`):**
  - `PC1`: Asserts flagship **My Week** precedes `.plan-groups`, exact 4 sections (`loads`, `clock`, `cycle`, `rules`) and exact headings, exact tool order and uniqueness across all 14 entries, non-empty subtitles, and dynamic `70-hour` / `60-hour` cycle wording on **Hours coming back**.
  - `PC2`: Clicks every single one of the 14 entries (`myweek` + 12 `.plan-item` tools + `plainrules`), confirms `.plan-room.is-active` opens the matching `data-plan-tool`, and confirms Back returns cleanly to Plan.
  - `PC3`: With trial expired (`10 runs, 31 days`), confirms exact 11 gated entries carry `data-price-locked="1"`, exact 3 free entries (`split`, `legal`, `plainrules`) carry no lock attribute and open freely with zero `[data-price-status="locked"]` card, and tapping a gated tool shows the locked screen with Back to Plan.
  - `PC4`: Verifies active trial and unlocked hub states (zero lock markers, compact status line, live `1–5 loads` pill and updated copy on unlocked **My Week**, zero trial runs consumed on hub browse).
  - `PC5`: Verifies fresh first-run simple Plan view (`data-plan-simple="1"` with `load`, `split`, `recap`, `Show all planning tools`, and `Plain Rules`) and clean expansion into the 4-section hub.
- **`web/test/smoke.mjs` (+1 SSR check, 97 → 98):**
  - `planclean (4 driver-job groups, 14 unique entries, flagship order, 11 gated / 3 free SSR parity)`.
- **`web/test/dom/layout.mjs` (+2 real-browser geometry pins, 466 → 468):**
  - `Plan Clean (412x915/unlocked)` and `Plan Clean (360x640/locked)`: Verify in real Chromium that **My Week** sits above the 4 grouped cards, all 13 grouped rows meet `>= 64px` height, zero subtitles are `-webkit-line-clamp` clipped, zero rows overflow the viewport right edge, exact 11 locked / 3 free gating parity in locked mode, zero horizontal overflow, and zero page errors.

### Existing pins changed (1 pin — forced by grouping & landscape redesign)
- **`web/test/dom/layout.mjs` — Landscape section `(o)` Plan pin** (runs at both `844x390` and `1024x768`):
  - **Before:** Queried `.plan-rack[data-plan-group="now"] > .plan-item` and asserted 3 items side-by-side in one row.
  - **After:** Queries `.plan-group[data-plan-section]` and asserts all 4 sections exist in a balanced 2×2 landscape deck (`loads` beside `clock`, `cycle` beside `rules`) with zero horizontal overflow.
  - **Reason:** The old `Right now` (`data-plan-group="now"`) 3-tile row was replaced by the four job-based card sections (`loads`, `clock`, `cycle`, `rules`) in a 2×2 landscape deck. Strength of the assertion was preserved (multi-column horizontal pairing + exact section count + zero overflow).
- No other existing pin in any suite was modified, weakened, or removed.

---

## Verification results

All suites were run sequentially in the foreground from `work-planclean/web` against the freshly built `dist/` bundle.

| Suite | Baseline (`eldcamera`) | Result (`planclean`) | Delta |
| --- | --- | --- | --- |
| Build (`npm run build`) | Pass, exit 0 | Pass, exit 0 (typecheck + bundle) | — |
| Smoke (`TZ=UTC`) | 371/371 DOM pins, 97/97 source checks | **376/376 DOM pins**, **98/98 source checks** *(132/132 contrast, nightlight, OCR bundle, 19/19 price, 6/6 startup, 5/5 planclean)* | +5 DOM, +1 source |
| Smoke (`TZ=America/Chicago`) | 371/371 DOM pins, 97/97 source checks | **376/376 DOM pins**, **98/98 source checks** *(132/132 contrast, nightlight, OCR bundle, 19/19 price, 6/6 startup, 5/5 planclean)* | +5 DOM, +1 source |
| Auditfix (`TZ=America/Chicago`) | 194/194 | **194/194** (`AUDITFIX OK`) | 0 |
| Polish | 295/295 | **295/295** (`POLISH OK`) | 0 |
| Layout | 466/466 | **468/468** (`LAYOUT OK`) | +2 browser pins |
| Revisions | 89/89 | **89/89** | 0 |
| Gemini | 20/20 | **20/20** | 0 |
| Price (standalone) | 19/19 | **19/19** | 0 |
| Startup (standalone) | 6/6 | **6/6** | 0 |

---

## Engine aggregate SHA-256

Computed using `computeEngineAggregateSha256` from `web/test/dom/startup.mjs` (and verified inside `startup.mjs` ST3):

| When | SHA-256 |
| --- | --- |
| Before changes | `0949296e6d02b6ce368e33e02e194426ef2b10c58fc4afc7c191f0fc6797208d` |
| After verification | `0949296e6d02b6ce368e33e02e194426ef2b10c58fc4afc7c191f0fc6797208d` |
