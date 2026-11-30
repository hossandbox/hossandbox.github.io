// Landscape batch verification pins (LS1–LS7):
//   LS1: Landscape wide 24-hour Log graph (760x134, 2h ruler + half-hour marks) + F7 portrait baseline geometry (label y=20,38,56,74, mark y=6).
//   LS2: N1 midnight-sheet fix — stale-day fill refused after rollover + same-carrier-day positive control (fill still lands).
//   LS3: Optional tractor mileage prompts on Drive entry & exit — skippable, supplied pair tunes MilesTab AND rendered TripTab safe-haven range text.
//   LS4: First-run walkthrough — F1 sample ends on Skip/Done & cold reload, Plan uses real eval during tour, kill-on-step-3 resets tab to 'now', existing-user migration (P2).
//   LS5: Erase-label wording fix + F6 baseline eraseAll behavior (no odometer clearing) + parked-profile byte-identity + engine/storage/diagnostics invariants.
//   LS6: F2 (exit pairing verifies activeDriveOdo.at === prevCur.since on tapStatus & endDay; adjustStartNow moves activeDriveOdo.at) + F5 (unrelated Undo preserves activeDriveOdo).
//   LS7: F3 (>80 mph & <10 mph rejected on-screen, zero sample) + F4 (mphBeforeOdo restored on Reset odometer, manual-wins rule, hide "Tuned…" row when s.mph !== cal.planningMph).
import './domshim.mjs';
globalThis.__reducedMotion = false;
globalThis.__landscape = false;
globalThis.matchMedia = (q) => ({
  matches: /prefers-reduced-motion/.test(q)
    ? !!globalThis.__reducedMotion
    : /orientation:\s*landscape/.test(q)
      ? !!globalThis.__landscape
      : /dark/.test(q)
        ? !!globalThis.__dark
        : false,
  addEventListener() {},
  removeEventListener() {},
});

import { createHash } from 'node:crypto';
import { readdirSync, readFileSync, statSync } from 'node:fs';
import { join, relative } from 'node:path';

const rawSetTimeout = globalThis.setTimeout;
let Tms = new Date('2026-11-26T18:00:00Z').getTime(); // Thu Nov 26 12:00 CST
Date.now = () => Tms;
globalThis.setTimeout = (f, ms = 0, ...a) => rawSetTimeout(f, ms > 30000 ? 10 : ms, ...a);

const mem = new Map();
globalThis.localStorage = {
  getItem: (k) => mem.get(k) ?? null,
  setItem: (k, v) => mem.set(k, String(v)),
  removeItem: (k) => mem.delete(k),
  clear: () => mem.clear(),
  get length() { return mem.size; },
  key: (i) => [...mem.keys()][i] ?? null,
};
globalThis.confirm = () => true;
globalThis.alert = (m) => { throw new Error('alert: ' + m); };
globalThis.__BUILD__ = 'landscape-test';
globalThis.requestAnimationFrame = (cb) => { cb(0); return 1; };
globalThis.cancelAnimationFrame = () => {};
globalThis.scrollTo = () => {};
Object.defineProperty(globalThis, 'navigator', {
  value: { userAgent: 'landscape-dom-test', vibrate: () => false },
  configurable: true,
  writable: true,
});

const { render, h } = await import('preact');
const A = await import('../../src/app.tsx');
const S = await import('../../src/store.ts');
const E = await import('../../../engine/src/index.ts');

const { App, setIntroBypassForTest, reloadVaultFromStorage, buildDiagnosticsSnapshot } = A;
const { getState, setState } = S;

const sleep = (ms = 40) => new Promise((r) => rawSetTimeout(r, ms));
const root = document.createElement('div');
document.body.appendChild(root);

const all = (pred, scope = root) => {
  const out = [];
  const walk = (n) => { if (pred(n)) out.push(n); n.childNodes.forEach(walk); };
  walk(scope);
  return out;
};
const has = (n, cls) => (n.attributes?.class || '').split(/\s+/).includes(cls);
const fire = (node, type, extra = {}) => {
  const want = type.toLowerCase();
  for (const k of Object.keys(node.listeners || {})) {
    if (k.toLowerCase() !== want) continue;
    const ev = { type: k, target: node, currentTarget: node, cancelable: true, preventDefault() {}, stopPropagation() {}, ...extra };
    for (const f of node.listeners[k] ?? []) f.call(node, ev);
  }
};
const clickNode = async (node, ms = 35) => {
  if (!node) throw new Error('clickNode: null node');
  fire(node, 'click');
  await sleep(ms);
};
const submitForm = async (formNode, ms = 35) => {
  if (!formNode) throw new Error('submitForm: null form');
  fire(formNode, 'submit');
  await sleep(ms);
};
const setInputVal = (node, val) => {
  if (!node) throw new Error('setInputVal: null node');
  node.value = String(val);
  fire(node, 'input', { target: node });
};
const remount = async () => {
  render(null, root);
  await sleep(15);
  render(h(App, {}), root);
  await sleep(25);
};

const EXPECTED_ENGINE_HASH = '0949296e6d02b6ce368e33e02e194426ef2b10c58fc4afc7c191f0fc6797208d';
const ALLOWED_KEYS = new Set(['hos-sandbox-v1', 'hos-sandbox-v1-backup', 'hos-sandbox-v1-sim', 'hos-sandbox-undo-v1']);

function computeEngineAggregateSha256() {
  const engineRoot = join(process.cwd(), '..', 'engine');
  const files = [];
  const walk = (dir) => {
    for (const name of readdirSync(dir)) {
      if (name === 'node_modules') continue;
      const full = join(dir, name);
      const st = statSync(full);
      if (st.isDirectory()) walk(full);
      else if (st.isFile()) files.push(full);
    }
  };
  walk(engineRoot);
  const rels = files.map((f) => 'engine/' + relative(engineRoot, f).replace(/\\/g, '/')).sort();
  const lines = rels.map((rel) => {
    const abs = join(process.cwd(), '..', rel);
    const hHex = createHash('sha256').update(readFileSync(abs)).digest('hex');
    return `${hHex}  ${rel}\n`;
  }).join('');
  return createHash('sha256').update(lines, 'utf8').digest('hex');
}

const res = [];
const pin = async (name, fn) => {
  try {
    const out = await fn();
    res.push([out === true ? 'PASS' : 'FAIL', name, out === true ? '' : String(out)]);
  } catch (e) {
    res.push(['FAIL', name, 'threw: ' + (e && e.stack ? e.stack.split('\n')[0] : String(e))]);
  }
};

const CFG = { ...S.INITIAL_STATE.config, timeZone: 'America/Chicago', dayStartHour: 0, dayStartMinute: 0 };
const T12 = Math.floor(new Date('2026-11-26T18:00:00Z').getTime() / 60000); // Thu Nov 26 12:00 CST
const day0Start = E.carrierDayStart(T12, CFG);
const day0End = E.nextCarrierDayStart(day0Start, CFG);
const day1Start = E.carrierDayStart(day0Start - 1, CFG);

/* ---- LS1: Landscape wide 24-hour Log graph + F7 portrait baseline geometry ---- */
await pin('LS1. landscape Log graph renders wide (760x134, 2h ruler & half-hour ticks) and portrait grid matches baseline geometry (label y=20,38,56,74, mark y=6)', async () => {
  setIntroBypassForTest(true);
  globalThis.__landscape = false;
  Tms = T12 * 60000;
  const driveSeg = { status: 'D', start: day0Start + 390, end: day0Start + 630, createdAt: 3 };
  setState({
    ...S.INITIAL_STATE,
    tab: 'log',
    config: CFG,
    nowOverride: T12,
    disclaimerAcked: true,
    walkthroughDone: true,
    firstRunSimple: false,
    historyAcknowledged: true,
    segments: [
      { status: 'OFF', start: day1Start + 1200, end: day0Start + 360, createdAt: 1 },
      { status: 'ON', start: day0Start + 360, end: day0Start + 390, createdAt: 2 },
      driveSeg,
    ],
    current: { status: 'ON', since: day0Start + 630, createdAt: 4 },
  });
  A.openSheet(null);
  await remount();

  const logPg = () => all((n) => n.localName === 'section' && has(n, 'page-log'))[0];
  const pSvg = all((n) => n.localName === 'svg' && has(n, 'grid'), logPg())[0];
  const pVb = pSvg?.attributes?.viewBox;
  const pWideAttr = pSvg?.attributes?.['data-grid-wide'];
  const pHours = all((n) => n.localName === 'text' && has(n, 'grid-hour'), pSvg).length;
  const pLabelYs = all((n) => n.localName === 'text' && has(n, 'grid-label'), pSvg).map((n) => String(n.attributes?.y ?? ''));

  // Open EditorSheet check step in portrait so <Grid mark={...}> renders .grid-mark and verify baseline y="6".
  A.openSheet({ kind: 'edit', seg: driveSeg, step: 'check', draft: { status: driveSeg.status, start: driveSeg.start, len: driveSeg.end - driveSeg.start } });
  await sleep(40);
  const sheetEl = all((n) => has(n, 'sheet'))[0];
  const markRect = all((n) => n.localName === 'rect' && has(n, 'grid-mark'), sheetEl)[0];
  const pMarkY = String(markRect?.attributes?.y ?? '');
  const pMarkH = String(markRect?.attributes?.height ?? '');
  A.openSheet(null);
  await sleep(30);

  // Switch to landscape and remount.
  globalThis.__landscape = true;
  await remount();
  const lSvg = all((n) => n.localName === 'svg' && has(n, 'grid'), logPg())[0];
  const lVb = lSvg?.attributes?.viewBox;
  const lWideAttr = lSvg?.attributes?.['data-grid-wide'];
  const lHours = all((n) => n.localName === 'text' && has(n, 'grid-hour'), lSvg).length;
  const lHalf = all((n) => n.localName === 'line' && has(n, 'half'), lSvg).length;
  const lLabelYs = all((n) => n.localName === 'text' && has(n, 'grid-label'), lSvg).map((n) => String(n.attributes?.y ?? ''));

  const css = readFileSync('public/styles.css', 'utf8');
  const cssScoped = css.includes('@media (orientation: landscape) and (min-width: 600px)');

  globalThis.__landscape = false;
  return (
    pVb === '0 0 360 102'
    && !pWideAttr
    && pHours === 5
    && JSON.stringify(pLabelYs) === JSON.stringify(['20', '38', '56', '74'])
    && pMarkY === '6'
    && pMarkH === '74'
    && lVb === '0 0 760 134'
    && lWideAttr === '1'
    && lHours >= 12
    && lHalf >= 23
    && JSON.stringify(lLabelYs) === JSON.stringify(['30', '54', '78', '102'])
    && cssScoped
  ) || JSON.stringify({ pVb, pWideAttr, pHours, pLabelYs, pMarkY, pMarkH, lVb, lWideAttr, lHours, lHalf, lLabelYs, cssScoped });
});

/* ---- LS2: N1 midnight-sheet fix + same-carrier-day positive control ---- */
await pin('LS2. N1 midnight-sheet fix: stale-day fill refused after rollover, while same-carrier-day fill still lands (positive control)', async () => {
  setIntroBypassForTest(true);
  const preMid = day0End - 5; // Thu 23:55 CST
  const postMid = day0End + 5; // Fri 00:05 CST (day rolled over!)
  Tms = preMid * 60000;
  setState({
    ...S.INITIAL_STATE,
    tab: 'log',
    config: CFG,
    nowOverride: preMid,
    disclaimerAcked: true,
    walkthroughDone: true,
    firstRunSimple: false,
    historyAcknowledged: true,
    segments: [
      { status: 'OFF', start: day0Start + 480, end: day0Start + 1080, createdAt: 1 }, // 08:00-18:00 (10h rest)
      { status: 'D', start: day0Start + 1080, end: day0Start + 1320, createdAt: 2 },  // 18:00-22:00 (4h driving -> 7h left)
      // unlogged gap 22:00-23:00 (60m)
    ],
    tentative: [],
    current: { status: 'ON', since: day0Start + 1380, createdAt: 3 }, // 23:00-23:55
  });
  A.openSheet(null);
  await remount();
  const snapBefore = JSON.stringify(getState().segments);

  // Part A: Open Compare sheet BEFORE midnight, run Compare BEFORE midnight, cross midnight, then attempt fill.
  const logPg = () => all((n) => n.localName === 'section' && has(n, 'page-log'))[0];
  await clickNode(all((n) => n.attributes?.['data-log-eld-compare'] === '1', logPg())[0], 40);
  setInputVal(all((n) => n.attributes?.['data-drift-h'] === '1')[0], '6');
  setInputVal(all((n) => n.attributes?.['data-drift-m'] === '1')[0], '0');
  await sleep(20);
  await clickNode(all((n) => n.attributes?.['data-drift-compare'] === '1')[0], 40);

  const fillBtn = all((n) => n.localName === 'button' && /Add the missing driving/.test(n.textContent))[0];
  if (!fillBtn) return 'pre-midnight compare did not offer Add the missing driving button';

  // Cross the carrier-day midnight boundary!
  Tms = postMid * 60000;
  setState({ nowOverride: postMid });
  await sleep(40);

  // Attempt the fill for the stale day!
  await clickNode(fillBtn, 40);
  const rolledBoxA = all((n) => n.attributes?.['data-drift-day-rolled'] === '1')[0];
  const rolledTxtA = rolledBoxA?.textContent || '';
  const segsAfterA = JSON.stringify(getState().segments);

  // Direct addDriftFill with stale dayWindow must also return null.
  const directStale = A.addDriftFill(360, preMid, { start: day0Start, end: day0End });

  // Part B: Open Compare sheet BEFORE midnight, cross midnight BEFORE clicking Compare, then click Compare.
  A.openSheet(null);
  await sleep(30);
  Tms = preMid * 60000;
  setState({ nowOverride: preMid });
  await sleep(30);
  await clickNode(all((n) => n.attributes?.['data-log-eld-compare'] === '1', logPg())[0], 40);
  Tms = postMid * 60000;
  setState({ nowOverride: postMid });
  await sleep(30);
  setInputVal(all((n) => n.attributes?.['data-drift-h'] === '1')[0], '6');
  setInputVal(all((n) => n.attributes?.['data-drift-m'] === '1')[0], '0');
  await sleep(20);
  await clickNode(all((n) => n.attributes?.['data-drift-compare'] === '1')[0], 40);
  const rolledBoxB = all((n) => n.attributes?.['data-drift-day-rolled'] === '1')[0];
  const segsAfterB = JSON.stringify(getState().segments);
  A.openSheet(null);
  await sleep(30);

  // Part C (positive control): same-carrier-day fill with custom dayStartHour: 6 still lands cleanly.
  const cfg6 = { ...CFG, dayStartHour: 6, dayStartMinute: 0 };
  const cDay0 = E.carrierDayStart(T12, cfg6); // Thu 06:00 CST
  const sameNow = cDay0 + 18 * 60; // Fri 00:00 CST — still inside Thu's 06:00-06:00 carrier day!
  Tms = sameNow * 60000;
  setState({
    ...S.INITIAL_STATE,
    tab: 'log',
    config: cfg6,
    nowOverride: sameNow,
    disclaimerAcked: true,
    walkthroughDone: true,
    firstRunSimple: false,
    historyAcknowledged: true,
    segments: [
      { status: 'OFF', start: cDay0 + 60, end: cDay0 + 660, createdAt: 1 }, // 10h rest
      { status: 'D', start: cDay0 + 660, end: cDay0 + 900, createdAt: 2 },  // 4h drive -> 7h left
      // unlogged gap +900..+960 (60m)
    ],
    tentative: [],
    current: { status: 'ON', since: cDay0 + 960, createdAt: 3 },
  });
  await remount();
  const countBeforePos = getState().segments.length;
  await clickNode(all((n) => n.attributes?.['data-log-eld-compare'] === '1', logPg())[0], 40);
  setInputVal(all((n) => n.attributes?.['data-drift-h'] === '1')[0], '6');
  setInputVal(all((n) => n.attributes?.['data-drift-m'] === '1')[0], '0');
  await sleep(20);
  await clickNode(all((n) => n.attributes?.['data-drift-compare'] === '1')[0], 40);
  const posFillBtn = all((n) => n.localName === 'button' && /Add the missing driving/.test(n.textContent))[0];
  if (posFillBtn) await clickNode(posFillBtn, 40);
  const posRolled = all((n) => n.attributes?.['data-drift-day-rolled'] === '1').length;
  const countAfterPos = getState().segments.length;
  A.openSheet(null);

  return (
    !!rolledBoxA
    && /carrier day rolled over/i.test(rolledTxtA)
    && /no driving was added/i.test(rolledTxtA)
    && segsAfterA === snapBefore
    && directStale === null
    && !!rolledBoxB
    && segsAfterB === snapBefore
    && !!posFillBtn
    && posRolled === 0
    && countAfterPos === countBeforePos + 1
  ) || JSON.stringify({ hasA: !!rolledBoxA, rolledTxtA, unchangedA: segsAfterA === snapBefore, directStale, hasB: !!rolledBoxB, unchangedB: segsAfterB === snapBefore, hasPosBtn: !!posFillBtn, posRolled, countBeforePos, countAfterPos });
});

/* ---- LS3: Optional tractor mileage prompts + rendered TripTab safe-haven text ---- */
await pin('LS3. tractor mileage prompts appear on Drive entry & exit, are skippable, and supplied pair tunes MilesTab & rendered TripTab safe-haven text', async () => {
  setIntroBypassForTest(true);
  const baseT = day0Start + 480; // 08:00 CST
  Tms = baseT * 60000;
  setState({
    ...S.INITIAL_STATE,
    tab: 'now',
    config: CFG,
    nowOverride: baseT,
    mph: 55,
    drivingView: false,
    disclaimerAcked: true,
    walkthroughDone: true,
    firstRunSimple: false,
    historyAcknowledged: true,
    speechAsked: true,
    speakAskOpen: false,
    segments: [
      { status: 'OFF', start: day1Start + 1200, end: baseT - 30, createdAt: 1 },
    ],
    current: { status: 'ON', since: baseT - 30, createdAt: 2 },
    activeDriveOdo: null,
    odometerSamples: [],
    mphBeforeOdo: null,
  });
  A.openSheet(null);
  await remount();

  // Part A: Enter Drive -> entry prompt appears, numeric input, optional wording, Skip dismisses cleanly.
  const nowPg = () => all((n) => n.localName === 'section' && has(n, 'page-now'))[0];
  const tapDock = async (label) => {
    const btn = all((n) => n.localName === 'button' && n.textContent.includes(label), all((n) => has(n, 'status-buttons'), nowPg())[0])[0];
    await clickNode(btn, 40);
  };
  await tapDock('Driving');
  const enterPrompt1 = all((n) => n.attributes?.['data-odometer-prompt'] === 'enter')[0];
  const enterInput1 = all((n) => n.attributes?.['data-odometer-input'] === '1', enterPrompt1)[0];
  const enterWordingOk = !!enterPrompt1
    && /optional/i.test(enterPrompt1.textContent)
    && /more accurate/i.test(enterPrompt1.textContent)
    && enterInput1?.attributes?.type === 'number';
  await clickNode(all((n) => n.attributes?.['data-odometer-skip'] === '1', enterPrompt1)[0], 30);
  const skippedEnterOk = all((n) => n.attributes?.['data-odometer-prompt'] != null).length === 0
    && getState().current?.status === 'D';

  // Exit Drive -> exit prompt appears, Skip dismisses cleanly, mph unchanged.
  Tms = (baseT + 30) * 60000;
  setState({ nowOverride: baseT + 30 });
  await sleep(20);
  await tapDock('Off Duty');
  const exitPrompt1 = all((n) => n.attributes?.['data-odometer-prompt'] === 'exit')[0];
  await clickNode(all((n) => n.attributes?.['data-odometer-skip'] === '1', exitPrompt1)[0], 30);
  const skippedExitOk = !!exitPrompt1
    && all((n) => n.attributes?.['data-odometer-prompt'] != null).length === 0
    && getState().current?.status === 'OFF'
    && getState().mph === 55;

  // Baseline planning mileage output in MilesTab (default 57 mph) before supplying readings.
  setState({ tab: 'plan' });
  await sleep(30);
  A.openMilesPlanner(true);
  await sleep(40);
  const milesBefore = Number(all((n) => n.attributes?.['data-miles-max'] != null)[0]?.attributes?.['data-miles-max'] || '0');
  A.openMilesPlanner(false);
  setState({ tab: 'now' });
  await sleep(30);

  // Part B: Enter Drive, supply start reading 412000, drive 120 min, exit Drive, supply end reading 412132 (66 mph!).
  const driveStart = baseT + 60;
  Tms = driveStart * 60000;
  setState({ nowOverride: driveStart });
  await sleep(20);
  await tapDock('Driving');
  const enterPrompt2 = all((n) => n.attributes?.['data-odometer-prompt'] === 'enter')[0];
  setInputVal(all((n) => n.attributes?.['data-odometer-input'] === '1', enterPrompt2)[0], '412000');
  await sleep(20);
  await submitForm(enterPrompt2, 35);
  const startSavedOk = getState().activeDriveOdo?.odo === 412000 && getState().activeDriveOdo?.at === driveStart;

  const driveEnd = driveStart + 120; // 2 hours
  Tms = driveEnd * 60000;
  setState({ nowOverride: driveEnd });
  await sleep(20);
  await tapDock('On Duty');

  // Capture rendered TripTab safe-haven text BEFORE submitting the exit odometer reading (still 55 mph).
  const readTripSafeHaven = async () => {
    setState({ tab: 'trip' });
    await sleep(40);
    const txt = all((n) => has(n, 'plan-room'))[0]?.textContent || '';
    const m = txt.match(/Range\s*(\d+)\s*mi[^@]*@\s*(\d+)\s*mph/i);
    return { txt, miles: m ? Number(m[1]) : 0, mph: m ? Number(m[2]) : 0 };
  };
  const tripBefore = await readTripSafeHaven();
  setState({ tab: 'now' });
  await sleep(35);

  const exitPrompt2 = all((n) => n.attributes?.['data-odometer-prompt'] === 'exit')[0];
  setInputVal(all((n) => n.attributes?.['data-odometer-input'] === '1', exitPrompt2)[0], '412132');
  await sleep(20);
  await submitForm(exitPrompt2, 35);
  const mphAfter = getState().mph;
  const sampleCount = (getState().odometerSamples ?? []).length;

  // Capture rendered TripTab safe-haven text AFTER calibration (now 66 mph, strictly higher rendered miles!).
  const tripAfter = await readTripSafeHaven();

  // Check planning mileage output in MilesTab after supplying readings (now tuned to 66 mph vs 57 mph baseline!).
  setState({ tab: 'plan' });
  await sleep(30);
  A.openMilesPlanner(true);
  await sleep(40);
  const milesMphInput = all((n) => n.attributes?.['data-miles-mph-input'] === '1')[0];
  const milesAfter = Number(all((n) => n.attributes?.['data-miles-max'] != null)[0]?.attributes?.['data-miles-max'] || '0');
  const milesText = all((n) => has(n, 'plan-room'))[0]?.textContent || '';
  A.openMilesPlanner(false);

  const milesMphVal = String(milesMphInput?.value ?? milesMphInput?.attributes?.value ?? '');
  return (
    enterWordingOk
    && skippedEnterOk
    && skippedExitOk
    && startSavedOk
    && sampleCount === 1
    && mphAfter === 66
    && milesMphVal === '66'
    && milesAfter > 0
    && milesAfter !== milesBefore
    && /Tuned from tractor odometer/i.test(milesText)
    && tripBefore.mph === 55
    && tripAfter.mph === 66
    && tripBefore.miles > 0
    && tripAfter.miles > tripBefore.miles
  ) || JSON.stringify({ enterWordingOk, skippedEnterOk, skippedExitOk, startSavedOk, sampleCount, mphAfter, milesMphVal, milesBefore, milesAfter, tripBefore: { miles: tripBefore.miles, mph: tripBefore.mph }, tripAfter: { miles: tripAfter.miles, mph: tripAfter.mph } });
});

/* ---- LS4: First-run walkthrough (F1 sample-off after Skip/Done + reload, Plan real eval during tour, kill-on-step-3 reset, P2 migration) ---- */
await pin('LS4. walkthrough sample ends on Skip/Done & cold reload, Plan uses real eval during tour, kill-on-step-3 resets tab to now, existing users skip tour', async () => {
  setIntroBypassForTest(false);
  Tms = T12 * 60000;

  const readSplit14Line = async () => {
    setState({ tab: 'split' });
    await sleep(40);
    const txt = all((n) => has(n, 'plan-room'))[0]?.textContent || '';
    const m = txt.match(/Your 14 ends\s+[^\n·]+/);
    return m ? m[0].trim() : '';
  };

  // Capture reference real SplitTab "Your 14 ends" text for a fresh empty log with firstRunSimple: false.
  mem.clear();
  reloadVaultFromStorage();
  setState({ ...S.INITIAL_STATE, config: CFG, nowOverride: T12, disclaimerAcked: true, walkthroughDone: true, firstRunSimple: false });
  setIntroBypassForTest(true);
  await remount();
  const realSplit14 = await readSplit14Line();
  setIntroBypassForTest(false);

  // Part A: True first run -> intro skip -> disclosure accept -> Step 1 sample active -> Plan uses REAL eval -> kill on Step 3 resets to 'now' -> Done ends sample.
  mem.clear();
  reloadVaultFromStorage();
  await remount();

  await clickNode(all((n) => n.attributes?.['data-launch-intro'] === '1')[0], 30);
  const discBtn = all((n) => n.localName === 'button' && /Understood — don't show again/.test(n.textContent))[0];
  await clickNode(discBtn, 250);

  const wt1 = all((n) => n.attributes?.['data-walkthrough'] === '1')[0];
  const step1Ok = wt1?.attributes?.['data-walkthrough-step'] === '1';
  const sampleBar = all((n) => n.attributes?.['data-sample-shift'] === '1')[0];
  const noFakeRows = getState().segments.length === 0 && getState().current === null;
  const qCard = all((n) => n.attributes?.['data-first-run-questions'] === '1')[0];
  const qCount = all((n) => n.attributes?.['data-first-run-q'] != null, qCard).length;
  const tuckedAway = all((n) => has(n, 'shift-actions-card')).length === 0 && all((n) => n.attributes?.['data-show-all-tools'] === '1').length === 1;
  const heroTxtTour = all((n) => has(n, 'hero'))[0]?.textContent || '';
  const sampleAnswerReal = /6h 00m/.test(heroTxtTour);

  // Belt-and-braces F1: while tour is STILL active, opening SplitTab shows REAL evaluation, not sample.
  const splitDuringTour = await readSplit14Line();
  setState({ tab: 'now' });
  await sleep(35);

  // Step 1 -> Step 2 -> Step 3 (tab becomes 'log')
  await clickNode(all((n) => n.attributes?.['data-walkthrough-next'] === '1')[0], 35);
  const step2Ok = all((n) => n.attributes?.['data-walkthrough'] === '1')[0]?.attributes?.['data-walkthrough-step'] === '2';
  await clickNode(all((n) => n.attributes?.['data-walkthrough-next'] === '1')[0], 40);
  const step3Ok = all((n) => n.attributes?.['data-walkthrough'] === '1')[0]?.attributes?.['data-walkthrough-step'] === '3'
    && getState().tab === 'log';

  // Tour restart glitch test: kill app on Step 3 (tab:'log' persisted) and relaunch -> Step 1 mounts and resets tab to 'now'!
  reloadVaultFromStorage();
  await remount();
  await clickNode(all((n) => n.attributes?.['data-launch-intro'] === '1')[0], 35);
  const relaunchStep1 = all((n) => n.attributes?.['data-walkthrough'] === '1')[0]?.attributes?.['data-walkthrough-step'] === '1';
  const relaunchTabNow = getState().tab === 'now';

  // Advance 1 -> 2 -> 3 and click "Start my day" (Done).
  await clickNode(all((n) => n.attributes?.['data-walkthrough-next'] === '1')[0], 35);
  await clickNode(all((n) => n.attributes?.['data-walkthrough-next'] === '1')[0], 35);
  await clickNode(all((n) => n.attributes?.['data-walkthrough-done'] === '1')[0], 40);

  const doneGone = all((n) => n.attributes?.['data-walkthrough'] === '1').length === 0
    && getState().walkthroughDone === true
    && getState().tab === 'now';
  const doneNoSampleBar = all((n) => n.attributes?.['data-sample-shift'] === '1').length === 0;
  const heroAfterDone = all((n) => has(n, 'hero'))[0]?.textContent || '';
  const doneHeroNotSample = !/6h 00m/.test(heroAfterDone);
  const doneSimpleKept = all((n) => n.attributes?.['data-first-run-questions'] === '1').length === 1;
  const splitAfterDone = await readSplit14Line();
  setState({ tab: 'now' });
  await sleep(30);

  // Cold reload after Done (with firstRunSimple still true): still no walkthrough, no sample bar, real numbers.
  reloadVaultFromStorage();
  await remount();
  await clickNode(all((n) => n.attributes?.['data-launch-intro'] === '1')[0], 35);
  const reloadAfterDoneOk = all((n) => n.attributes?.['data-walkthrough'] === '1').length === 0
    && all((n) => n.attributes?.['data-sample-shift'] === '1').length === 0
    && !/6h 00m/.test(all((n) => has(n, 'hero'))[0]?.textContent || '');

  // Tap "Show all tools" -> untucks Shift actions & Last 24 hours.
  await clickNode(all((n) => n.attributes?.['data-show-all-tools'] === '1')[0], 35);
  const untuckedOk = all((n) => has(n, 'shift-actions-card')).length === 1;

  // Part B: True first run -> one-tap Skip on Step 1 -> sample GONE immediately + after cold reload, SplitTab matches real.
  mem.clear();
  reloadVaultFromStorage();
  await remount();
  await clickNode(all((n) => n.attributes?.['data-launch-intro'] === '1')[0], 30);
  await clickNode(all((n) => n.localName === 'button' && /Understood — don't show again/.test(n.textContent))[0], 250);
  await clickNode(all((n) => n.attributes?.['data-walkthrough-skip'] === '1')[0], 35);
  const skippedGone = all((n) => n.attributes?.['data-walkthrough'] === '1').length === 0
    && getState().walkthroughDone === true;
  const skipNoSampleBar = all((n) => n.attributes?.['data-sample-shift'] === '1').length === 0;
  const skipHeroNotSample = !/6h 00m/.test(all((n) => has(n, 'hero'))[0]?.textContent || '');
  const splitAfterSkip = await readSplit14Line();
  setState({ tab: 'now' });
  await sleep(25);
  reloadVaultFromStorage();
  await remount();
  await clickNode(all((n) => n.attributes?.['data-launch-intro'] === '1')[0], 35);
  const reloadAfterSkipOk = all((n) => n.attributes?.['data-walkthrough'] === '1').length === 0
    && all((n) => n.attributes?.['data-sample-shift'] === '1').length === 0
    && !/6h 00m/.test(all((n) => has(n, 'hero'))[0]?.textContent || '');

  // Part C (P2 existing-user migration): pre-patch save with disclaimerAcked:true, no walkthroughDone/firstRunSimple -> no tour, no sample bar.
  mem.clear();
  const prePatchSave = { ...S.INITIAL_STATE, config: CFG, disclaimerAcked: true, segments: [], tentative: [], current: null };
  delete prePatchSave.walkthroughDone;
  delete prePatchSave.firstRunSimple;
  mem.set('hos-sandbox-v1', JSON.stringify(prePatchSave));
  reloadVaultFromStorage();
  await remount();
  await clickNode(all((n) => n.attributes?.['data-launch-intro'] === '1')[0], 35);
  const migrationOk = getState().walkthroughDone === true
    && getState().firstRunSimple === false
    && all((n) => n.attributes?.['data-walkthrough'] === '1').length === 0
    && all((n) => n.attributes?.['data-sample-shift'] === '1').length === 0;

  return (
    !!realSplit14
    && step1Ok
    && !!sampleBar
    && noFakeRows
    && qCount === 3
    && tuckedAway
    && sampleAnswerReal
    && splitDuringTour === realSplit14
    && step2Ok
    && step3Ok
    && relaunchStep1
    && relaunchTabNow
    && doneGone
    && doneNoSampleBar
    && doneHeroNotSample
    && doneSimpleKept
    && splitAfterDone === realSplit14
    && reloadAfterDoneOk
    && untuckedOk
    && skippedGone
    && skipNoSampleBar
    && skipHeroNotSample
    && splitAfterSkip === realSplit14
    && reloadAfterSkipOk
    && migrationOk
  ) || JSON.stringify({
    realSplit14, step1Ok, hasSampleBar: !!sampleBar, noFakeRows, qCount, tuckedAway, sampleAnswerReal,
    splitDuringTour, step2Ok, step3Ok, relaunchStep1, relaunchTabNow,
    doneGone, doneNoSampleBar, doneHeroNotSample, doneSimpleKept, splitAfterDone, reloadAfterDoneOk, untuckedOk,
    skippedGone, skipNoSampleBar, skipHeroNotSample, splitAfterSkip, reloadAfterSkipOk, migrationOk,
  });
});

/* ---- LS5: Erase-label wording fix + F6 baseline eraseAll + parked-profile untouched + engine/storage/diagnostics invariants ---- */
await pin('LS5. erase label wording updated, eraseAll matches baseline (no odometer clear), parked profile byte-identical, engine hash & storage keys intact', async () => {
  setIntroBypassForTest(true);
  const parkedProf = {
    id: 'drv-parked',
    name: 'Marcus',
    createdAt: 1732620001000,
    disclaimerAckedAt: 1732620001000,
    pin: { alg: 'SHA-256', salt: 'aaaa', hash: 'bbbb' },
    recovery: [{ qId: 'first-truck', question: 'Make?', alg: 'SHA-256', salt: 'cccc', hash: 'dddd' }],
    needsSetup: false,
    migrated: false,
    data: {
      ...S.INITIAL_STATE,
      disclaimerAcked: true,
      segments: [{ status: 'D', start: day0Start + 360, end: day0Start + 540, note: 'Marcus Load', createdAt: 99 }],
    },
    undoRaw: null,
    simRaw: null,
    customTag: 'parked-byte-exact',
  };
  const existingSample = { startOdo: 400000, endOdo: 400060, miles: 60, driveMinutes: 60, recordedAt: day0Start + 600 };
  const activeProf = {
    id: 'drv-active',
    name: 'Elena',
    createdAt: 1732620002000,
    disclaimerAckedAt: 1732620002000,
    pin: null,
    recovery: [],
    needsSetup: false,
    migrated: false,
    data: {
      ...S.INITIAL_STATE,
      disclaimerAcked: true,
      walkthroughDone: true,
      odometerSamples: [existingSample],
      segments: [{ status: 'D', start: day0Start + 420, end: day0Start + 600, createdAt: 10 }],
      current: { status: 'ON', since: day0Start + 600, createdAt: 11 },
    },
    undoRaw: null,
    simRaw: null,
  };
  const parkedBefore = JSON.stringify(parkedProf);
  mem.clear();
  mem.set('hos-sandbox-v1', JSON.stringify({
    ...activeProf.data,
    __drivers: {
      v: 1,
      activeId: 'drv-active',
      order: ['drv-active', 'drv-parked'],
      profiles: { 'drv-active': activeProf, 'drv-parked': parkedProf },
    },
  }));
  reloadVaultFromStorage();
  setState({ tab: 'settings', nowOverride: T12 });
  await remount();

  const settingsPg = all((n) => n.localName === 'section' && has(n, 'page-settings'))[0];
  const oldBtn = all((n) => n.localName === 'button' && /Erase all data/.test(n.textContent), settingsPg)[0];
  const eraseBtn = all((n) => n.localName === 'button' && has(n, 'danger') && n.textContent.trim() === 'Erase my log', settingsPg)[0];
  await clickNode(eraseBtn, 40);

  const sheet = all((n) => has(n, 'sheet'))[0];
  const sheetTitle = all((n) => n.localName === 'h2', sheet)[0]?.textContent?.trim() || '';
  const keepBtn = all((n) => n.localName === 'button' && n.textContent.trim() === 'Keep my log', sheet)[0];
  const confirmBtn = all((n) => n.localName === 'button' && has(n, 'danger') && n.textContent.trim() === 'Erase my log', sheet)[0];
  await clickNode(confirmBtn, 40);

  const stored = JSON.parse(mem.get('hos-sandbox-v1') || '{}');
  const parkedAfter = JSON.stringify(stored.__drivers?.profiles?.['drv-parked']);
  const erasedActiveOk = getState().segments.length === 0 && getState().current === null;
  const f6OdoPreserved = (getState().odometerSamples ?? []).length === 1;
  const extraKeys = [...mem.keys()].filter((k) => !ALLOWED_KEYS.has(k));
  const engineHash = computeEngineAggregateSha256();
  const diagKeys = Object.keys(buildDiagnosticsSnapshot(getState(), T12));

  return (
    !oldBtn
    && !!eraseBtn
    && sheetTitle === 'Erase your log on this phone?'
    && !!keepBtn
    && !!confirmBtn
    && erasedActiveOk
    && f6OdoPreserved
    && parkedAfter === parkedBefore
    && extraKeys.length === 0
    && engineHash === EXPECTED_ENGINE_HASH
    && diagKeys.length === 14
  ) || JSON.stringify({ hasOld: !!oldBtn, hasNew: !!eraseBtn, sheetTitle, hasKeep: !!keepBtn, hasConfirm: !!confirmBtn, erasedActiveOk, f6OdoPreserved, parkedSame: parkedAfter === parkedBefore, extraKeys, engineHash, diagKeys: diagKeys.length });
});

/* ---- LS6: F2 (exit pairing check on tapStatus & endDay; adjustStartNow moves activeDriveOdo.at) + F5 (unrelated Undo preserves activeDriveOdo) ---- */
await pin('LS6. F2 exit pairing verifies activeDriveOdo.at === prevCur.since (tapStatus & endDay), Fix start time moves activeDriveOdo.at, and F5 unrelated Undo keeps activeDriveOdo', async () => {
  setIntroBypassForTest(true);
  const t0 = day0Start + 480; // 08:00 CST
  Tms = (t0 + 60) * 60000;
  // Part A (F2 mismatch on tapStatus): activeDriveOdo.at (t0 - 120) !== current.since (t0) -> exit prompt must have startOdo: null.
  setState({
    ...S.INITIAL_STATE,
    tab: 'now',
    config: CFG,
    nowOverride: t0 + 60,
    mph: 55,
    drivingView: false,
    disclaimerAcked: true,
    walkthroughDone: true,
    firstRunSimple: false,
    historyAcknowledged: true,
    speechAsked: true,
    segments: [{ status: 'OFF', start: day1Start + 1200, end: t0, createdAt: 1 }],
    current: { status: 'D', since: t0, createdAt: 2 },
    activeDriveOdo: { odo: 410000, at: t0 - 120 },
    odometerSamples: [],
    mphBeforeOdo: null,
  });
  A.openSheet(null);
  await remount();
  A.tapStatus('ON');
  await sleep(30);
  const mismatchTapStartOdo = A.getOdoPrompt()?.phase === 'exit' ? A.getOdoPrompt().startOdo : 'bad';

  // Part B (F2 mismatch on endDay): activeDriveOdo.at !== current.since -> endDay exit prompt must have startOdo: null.
  setState({
    current: { status: 'D', since: t0, createdAt: 2 },
    activeDriveOdo: { odo: 410000, at: t0 - 120 },
    dayCloses: [],
  });
  A.endDay(t0 + 60, 'OFF');
  await sleep(30);
  const mismatchEndDayStartOdo = A.getOdoPrompt()?.phase === 'exit' ? A.getOdoPrompt().startOdo : 'bad';

  // Part C (F2 Fix the start time moves activeDriveOdo.at): adjusting current Driving start keeps pairing valid!
  const earlySeg = { status: 'ON', start: t0 - 60, end: t0, createdAt: 2 };
  Tms = (t0 + 60) * 60000;
  setState({
    ...S.INITIAL_STATE,
    tab: 'now',
    config: CFG,
    nowOverride: t0 + 60,
    mph: 55,
    drivingView: false,
    disclaimerAcked: true,
    walkthroughDone: true,
    firstRunSimple: false,
    historyAcknowledged: true,
    speechAsked: true,
    segments: [
      { status: 'OFF', start: day1Start + 1200, end: t0 - 60, createdAt: 1 },
      earlySeg,
    ],
    current: { status: 'D', since: t0, createdAt: 3 },
    activeDriveOdo: { odo: 412000, at: t0 },
    odometerSamples: [],
    mphBeforeOdo: null,
  });
  const adjErr = A.adjustStartNow(t0 - 15, false);
  const movedAt = getState().activeDriveOdo?.at;
  const movedOdo = getState().activeDriveOdo?.odo;

  // Part D (F5 unrelated Undo preserves activeDriveOdo): edit an earlier row and Undo while still Driving.
  const earlierRow = getState().segments[0];
  const editErr = A.saveEntry(earlierRow, { status: 'OFF', start: earlierRow.start, end: earlierRow.end - 5 }, t0 + 60);
  const undoEditOk = A.undoLast();
  const keptAfterUnrelatedUndo = getState().activeDriveOdo?.odo === 412000 && getState().activeDriveOdo?.at === t0 - 15;

  // Exit Drive now -> must pair with 412000 because adjustStartNow moved activeDriveOdo.at to t0 - 15!
  A.tapStatus('OFF');
  await sleep(30);
  const pairedAfterFixStart = A.getOdoPrompt()?.phase === 'exit' ? A.getOdoPrompt().startOdo : null;

  // Part E (F5 Drive-entry Undo still clears activeDriveOdo):
  Tms = (t0 + 90) * 60000;
  setState({ nowOverride: t0 + 90 });
  A.tapStatus('D');
  setState({ activeDriveOdo: { odo: 412500, at: t0 + 90 } });
  const undoEnterOk = A.undoLast();
  const clearedAfterEnterUndo = getState().activeDriveOdo === null;

  return (
    mismatchTapStartOdo === null
    && mismatchEndDayStartOdo === null
    && adjErr === null
    && movedAt === t0 - 15
    && movedOdo === 412000
    && editErr === null
    && undoEditOk === true
    && keptAfterUnrelatedUndo
    && pairedAfterFixStart === 412000
    && undoEnterOk === true
    && clearedAfterEnterUndo
  ) || JSON.stringify({ mismatchTapStartOdo, mismatchEndDayStartOdo, adjErr, movedAt, expectedAt: t0 - 15, movedOdo, editErr, undoEditOk, keptAfterUnrelatedUndo, pairedAfterFixStart, undoEnterOk, clearedAfterEnterUndo });
});

/* ---- LS7: F3 (>80 mph & <10 mph rejected on-screen) + F4 (mphBeforeOdo Reset + manual-wins + hide "Tuned…" row) ---- */
await pin('LS7. F3 rejects >80 mph & <10 mph on-screen with zero sample; F4 saves/restores mphBeforeOdo on Reset, manual-wins preserves manual mph & hides Tuned row', async () => {
  setIntroBypassForTest(true);
  const t0 = day0Start + 480; // 08:00 CST
  Tms = t0 * 60000;
  setState({
    ...S.INITIAL_STATE,
    tab: 'now',
    config: CFG,
    nowOverride: t0,
    mph: 48,
    drivingView: false,
    disclaimerAcked: true,
    walkthroughDone: true,
    firstRunSimple: false,
    historyAcknowledged: true,
    speechAsked: true,
    segments: [{ status: 'OFF', start: day1Start + 1200, end: t0 - 30, createdAt: 1 }],
    current: { status: 'ON', since: t0 - 30, createdAt: 2 },
    activeDriveOdo: null,
    odometerSamples: [],
    mphBeforeOdo: null,
  });
  A.openSheet(null);
  await remount();

  // Enter Drive, save start 412000, drive 120 min, exit Drive.
  A.tapStatus('D');
  await sleep(25);
  setState({ activeDriveOdo: { odo: 412000, at: t0 } });
  const t1 = t0 + 120;
  Tms = t1 * 60000;
  setState({ nowOverride: t1 });
  A.tapStatus('ON');
  await sleep(35);

  // F3: Submit 412190 (190 mi in 120 min = 95 mph > 80) -> MUST be rejected on-screen, zero sample, mph stays 48.
  const exitForm = () => all((n) => n.attributes?.['data-odometer-prompt'] === 'exit')[0];
  setInputVal(all((n) => n.attributes?.['data-odometer-input'] === '1', exitForm())[0], '412190');
  await sleep(15);
  await submitForm(exitForm(), 35);
  const err95Node = all((n) => n.attributes?.['data-odometer-err'] === '1', exitForm())[0];
  const err95Txt = err95Node?.textContent || '';
  const rejected95Ok = !!err95Node && /look off/i.test(err95Txt) && /not used/i.test(err95Txt)
    && (getState().odometerSamples ?? []).length === 0
    && getState().mph === 48;

  // Direct store check: 81 mph rejected, 100 mph rejected, 9 mph rejected, 80 mph accepted.
  const direct81 = S.recordOdometerPair(getState(), 1000, 1081, 60, t1);
  const direct100 = S.recordOdometerPair(getState(), 1000, 1100, 60, t1);
  const direct9 = S.recordOdometerPair(getState(), 1000, 1009, 60, t1);
  const direct80 = S.recordOdometerPair(getState(), 1000, 1080, 60, t1);

  // Now submit valid ending reading 412132 (66 mph) -> FIRST calibration sets mphBeforeOdo: 48, mph: 66!
  setInputVal(all((n) => n.attributes?.['data-odometer-input'] === '1', exitForm())[0], '412132');
  await sleep(15);
  await submitForm(exitForm(), 35);
  const firstCalOk = getState().mph === 66
    && getState().mphBeforeOdo === 48
    && (getState().odometerSamples ?? []).length === 1;

  // Open Settings -> "Tuned from tractor odometer" row is visible while s.mph === 66 === cal.planningMph.
  setState({ tab: 'settings' });
  await sleep(35);
  const calRowWhenMatching = all((n) => n.attributes?.['data-odometer-cal'] === '1').length === 1;

  // F4 manual-wins: move Settings slider manually to 52 mph -> "Tuned…" row hides!
  setState({ mph: 52 });
  await sleep(35);
  const calRowHiddenWhenManual = all((n) => n.attributes?.['data-odometer-cal'] === '1').length === 0;

  // Record a new pair while manual 52 mph is active -> sample recorded (count -> 2), manual mph (52) NOT overwritten!
  const manualPair = S.recordOdometerPair(getState(), 412132, 412192, 60, t1 + 60);
  if (!manualPair.ok) return 'manualPair unexpectedly failed: ' + manualPair.error;
  setState(manualPair.patch);
  await sleep(25);
  const manualWinsOk = manualPair.manualMphKept === true
    && getState().mph === 52
    && (getState().odometerSamples ?? []).length === 2
    && getState().mphBeforeOdo === 48
    && all((n) => n.attributes?.['data-odometer-cal'] === '1').length === 0;

  // Now set s.mph back to match cal.planningMph (63 mph: 192 mi in 180 min -> 64 mph) so Reset button is shown, and click "Reset odometer" -> restores mphBeforeOdo (48) & clears samples/mphBeforeOdo!
  const curCal = S.calibratedMphFromOdometer(getState().odometerSamples);
  setState({ mph: curCal.planningMph });
  await sleep(35);
  const resetBtn = all((n) => n.attributes?.['data-odometer-reset'] === '1')[0];
  await clickNode(resetBtn, 35);
  const resetRestoredOk = !!resetBtn
    && getState().mph === 48
    && getState().mphBeforeOdo === null
    && (getState().odometerSamples ?? []).length === 0
    && getState().activeDriveOdo === null
    && all((n) => n.attributes?.['data-odometer-cal'] === '1').length === 0;

  return (
    rejected95Ok
    && !direct81.ok
    && !direct100.ok
    && !direct9.ok
    && direct80.ok
    && firstCalOk
    && calRowWhenMatching
    && calRowHiddenWhenManual
    && manualWinsOk
    && resetRestoredOk
  ) || JSON.stringify({
    rejected95Ok, err95Txt, d81: direct81.ok, d100: direct100.ok, d9: direct9.ok, d80: direct80.ok,
    firstCalOk, calRowWhenMatching, calRowHiddenWhenManual, manualWinsOk, resetRestoredOk,
    mph: getState().mph, mphBeforeOdo: getState().mphBeforeOdo,
  });
});

let fail = 0;
for (const [s, n, d] of res) {
  console.log(`${s}  ${n}${d ? '\n      ' + d : ''}`);
  if (s === 'FAIL') fail++;
}
console.log(`\n${res.length - fail}/${res.length} landscape pins passed`);
process.exit(fail ? 1 : 0);
