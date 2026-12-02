/**
 * The phone's Back button (re-check M11). The app is one page, so without this Back left the app
 * entirely: from any tab, and even with a slide-up panel open, where every driver expects Back to close
 * the panel. On an Android home-screen install that closed the app.
 *
 * The app keeps its own entries on top of the page's history entry, mirroring what is open:
 *   - one entry while a tab other than Now is showing,
 *   - one more inside Plan's own screens (Split Lab, Trip, the load question),
 *   - one more while a panel is open.
 * Back then closes the panel, steps back to Plan, returns to Now, then leaves the app, in that order.
 *
 * Kept free of the DOM so it is tested with a fake history; app.tsx wires it to window.history.
 */

export interface HistoryLike {
  readonly state: unknown;
  pushState(data: unknown, unused: string): void;
  replaceState(data: unknown, unused: string): void;
  go(delta: number): void;
}

type Layer = 'tab' | 'sub' | 'sheet';
/** Screens reached from Plan: Back returns to Plan. */
export const PLAN_SCREENS = ['split', 'trip', 'load', 'week', 'rollout', 'rescue', 'stack', 'motel', 'legal', 'flip', 'miles', 'myweek', 'plainrules'];
/**
 * Capstone C3 (audit §3 D10-A): "Hours coming back" (tab id 'recap') now lives under Plan, so the
 * phone's Back from it lands on Plan, not Now. It keeps the ONE history entry every tab has
 * (rather than a Plan sub-screen's second one) — the existing pin "moving between tabs must not
 * pile up entries" walks Log → recap — and the Back that pops it goes to Plan instead of Now.
 * History stays out: its phone Back keeps landing on Now, as before.
 */
export const BACK_TO_PLAN = ['recap'];
const MARK = 'hos-sandbox';

export interface BackNav {
  /** Call after anything that can open or close a panel or change the tab. */
  sync(): void;
  /** Call from the window's popstate event. */
  onPop(): void;
}

export function createBackNav(
  h: HistoryLike,
  view: () => { tab: string; sheet: boolean; fromNow?: boolean },
  act: { closeSheet: () => void; goTo: (tab: 'now' | 'plan') => void },
): BackNav {
  const layers: Layer[] = [];
  /** History moves we started ourselves; their popstate events are not the driver pressing Back. */
  let ours = 0;
  /** True while stepping back over entries an earlier page load left behind. */
  let cleaning = false;

  // Entries left by an earlier page load are not ours to count — and they are not the driver's to press
  // Back through either. A reload (or an app update) leaves this app's own entries in the stack with
  // nothing open behind them, and each one swallowed a Back press before the app did anything: go
  // Now -> Log -> Plan, reload, and the first two presses did nothing at all (a tester, re-check 2,
  // R3). Every entry records how deep it sits, so a fresh load steps back over the whole run at once.
  const st = h.state as { app?: string; depth?: number } | null;
  if (st?.app === MARK) {
    cleaning = true;
    const depth = Number.isInteger(st.depth) && (st.depth as number) > 0 ? (st.depth as number) : 1;
    ours += 1; // a traversal fires ONE popstate, however many entries it crosses
    h.go(-depth);
  }

  const wanted = (): Layer[] => {
    const v = view();
    const w: Layer[] = [];
    if (v.tab !== 'now') w.push('tab');
    if (!v.fromNow && PLAN_SCREENS.includes(v.tab)) w.push('sub');
    if (v.sheet) w.push('sheet');
    return w;
  };

  const sync = () => {
    if (ours > 0) return; // a move of ours is still in flight; onPop syncs again when it lands
    const w = wanted();
    let same = 0;
    while (same < layers.length && same < w.length && layers[same] === w[same]) same++;
    if (layers.length > same) {
      // Something was closed in the app: drop our entries for it, so Back does not land on a ghost.
      const n = layers.length - same;
      layers.length = same;
      ours++;
      h.go(-n);
      return; // pushes (if any) happen after the move lands, never racing it
    }
    for (let i = same; i < w.length; i++) { h.pushState({ app: MARK, layer: w[i], depth: layers.length + 1 }, ''); layers.push(w[i]); }
  };

  const onPop = () => {
    if (ours > 0) {
      ours--;
      if (ours > 0) return; // more of our own moves still to land
      if (cleaning) {
        // Landed, but an older load may have left another of ours below: keep stepping until we are not.
        if ((h.state as { app?: string } | null)?.app === MARK) { ours++; h.go(-1); return; }
        cleaning = false;
      }
      sync();
      return;
    }
    // The driver pressed Back: one of our entries is gone. Close whatever it stood for.
    layers.pop();
    const v = view();
    if (v.sheet) act.closeSheet();
    else if (!v.fromNow && (PLAN_SCREENS.includes(v.tab) || BACK_TO_PLAN.includes(v.tab))) act.goTo('plan');
    else if (v.tab !== 'now') act.goTo('now');
    sync();
  };

  return { sync, onPop };
}
