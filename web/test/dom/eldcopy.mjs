// Dedicated eldcopy patch verification pins (EC1–EC3):
//   EC1: Item 2 — plain-language screenshot-purpose line ([data-eld-shot-purpose="1"]) is present at
//        every ELD screenshot ask point: QuickStartSheet (screenshot & manual), DriftSheet (clocks &
//        past-day totals), and EldGuideFlow (picker & detail), matching 70h/60h cycle config, stating
//        the four clocks (or day totals on past days), on-phone read, nothing uploaded, never touches ELD log.
//   EC2: Item 1 revised (Option A) — Shift Actions no longer offers a "Check against my ELD" row;
//        "Refresh from ELD screenshot" is the single Now door into DriftSheet with "Drive time left
//        on your ELD" intact, landing compare + same-day fill end-to-end (both manual entry and OCR
//        prefill); My Week's "Drift check" remains intact; in-app copy pointers redirect to Refresh.
//   EC3: Hard fences — 4 allowed localStorage keys, parked profiles byte-preserved, intro-3s.mp4
//        byte-identical (444,750 B), and engine/ aggregate SHA-256 unchanged.
import './domshim.mjs';
globalThis.__reducedMotion = false;
globalThis.matchMedia = (q) => ({
  matches: /prefers-reduced-motion/.test(q) ? !!globalThis.__reducedMotion : /dark/.test(q) ? !!globalThis.__dark : false,
  addEventListener() {},
  removeEventListener() {},
});
import { createHash } from 'node:crypto';
import { existsSync, readdirSync, readFileSync, statSync } from 'node:fs';
import { join, relative } from 'node:path';

const rawSetTimeout = globalThis.setTimeout;
// Thu Nov 26, 2026 12:00 CST (noon — safe away from midnight rollovers)
const CFG = {
  cycle: '70/8',
  shortHaul: false,
  timeZone: 'America/Chicago',
  dayStartHour: 0,
  dayStartMinute: 0,
  adverseShifts: [],
  sixteenHourShifts: [],
};
let Tms = new Date('2026-11-26T18:00:00Z').getTime(); // 12:00 CST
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
globalThis.__BUILD__ = 'eldcopy-test';
globalThis.requestAnimationFrame = (cb) => { cb(0); return 1; };
globalThis.cancelAnimationFrame = () => {};
globalThis.scrollTo = () => {};
Object.defineProperty(globalThis, 'navigator', {
  value: { userAgent: 'eldcopy-dom-test', vibrate: () => false },
  configurable: true,
  writable: true,
});

const { render, h } = await import('preact');
const E = await import('../../../engine/src/index.ts');
const A = await import('../../src/app.tsx');
const S = await import('../../src/store.ts');

const { App, setIntroBypassForTest, reloadVaultFromStorage } = A;
const { getState, setState } = S;

setIntroBypassForTest(true);

const sleep = (ms = 40) => new Promise((r) => rawSetTimeout(r, ms));
const root = document.createElement('div');
document.body.appendChild(root);

const all = (pred, scope = root) => {
  const out = [];
  const walk = (n) => { if (pred(n)) out.push(n); n.childNodes.forEach(walk); };
  walk(scope);
  return out;
};
const has = (n, cls) => new RegExp(`\\b${cls}\\b`).test(n?.attributes?.class ?? '');
const fire = (node, type, extra = {}) => {
  for (const t of [type, type[0].toUpperCase() + type.slice(1)]) {
    const ev = { type: t, target: node, currentTarget: node, preventDefault() {}, stopPropagation() {}, ...extra };
    for (const f of node.listeners[t] ?? []) f.call(node, ev);
  }
};
const clickNode = async (node, ms = 35) => {
  if (!node) throw new Error('clickNode: null node');
  fire(node, 'click');
  await sleep(ms);
};
const setInputVal = (node, val) => {
  if (!node) throw new Error('setInputVal: null node');
  node.value = val;
  if (node.attributes) node.attributes.value = val;
  fire(node, 'input');
};
const remount = async () => {
  render(null, root);
  await sleep(15);
  render(h(App, {}), root);
  await sleep(15);
};

const EXPECTED_ENGINE_HASH = '0949296e6d02b6ce368e33e02e194426ef2b10c58fc4afc7c191f0fc6797208d';
const EXPECTED_INTRO_MP4_BYTES = 444750;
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

function checkClocksPurpose(text, cycleHours = 70) {
  const want = [
    [/four clocks/i, 'four clocks'],
    [/drive time left/i, 'drive time left'],
    [/14-hour window left/i, '14-hour window left'],
    [/break due/i, 'break due'],
    [new RegExp(`${cycleHours}-hour cycle left`, 'i'), `${cycleHours}-hour cycle left`],
    [/read on this phone/i, 'read on this phone'],
    [/nothing is uploaded/i, 'nothing is uploaded'],
    [/never touches your eld log/i, 'never touches your ELD log'],
  ];
  for (const [re, label] of want) {
    if (!re.test(text)) return `missing "${label}" in "${text}"`;
  }
  return null;
}

function checkTotalsPurpose(text) {
  const want = [
    [/Driving and On-Duty totals/i, 'Driving and On-Duty totals'],
    [/read on this phone/i, 'read on this phone'],
    [/nothing is uploaded/i, 'nothing is uploaded'],
    [/never touches your eld log/i, 'never touches your ELD log'],
  ];
  for (const [re, label] of want) {
    if (!re.test(text)) return `missing "${label}" in "${text}"`;
  }
  return null;
}

const res = [];
const pin = async (name, fn) => {
  try {
    const out = await fn();
    res.push([out === true ? 'PASS' : 'FAIL', name, out === true ? '' : String(out)]);
  } catch (e) {
    res.push(['FAIL', name, e?.stack || String(e)]);
  }
};

const T12 = Math.floor(Tms / 60000);
const day0Start = E.carrierDayStart(T12, CFG);
const day1Start = day0Start - 1440;

const nowPg = () => all((n) => n.localName === 'section' && has(n, 'page-now'))[0];
const logPg = () => all((n) => n.localName === 'section' && has(n, 'page-log'))[0];

/* ---- EC1: Item 2 — screenshot purpose line at every ask point ---- */
await pin('EC1. Item 2: plain-language screenshot-purpose line present at every ask point (QuickStart, Drift clocks & totals, EldGuideFlow picker & detail, 70h & 60h)', async () => {
  // 1) Fresh log -> Now Refresh from ELD screenshot (QuickStartSheet screenshot mode)
  setState({
    ...S.INITIAL_STATE,
    tab: 'now',
    config: CFG,
    nowOverride: T12,
    disclaimerAcked: true,
    walkthroughDone: true,
    firstRunSimple: false,
    segments: [],
    tentative: [],
    current: null,
  });
  A.openSheet(null);
  await remount();

  const cta = all((n) => n.attributes?.['data-eld-screenshot-btn'] === '1', nowPg())[0];
  if (!cta || !/4 clocks/i.test(cta.textContent) || !/never touches your ELD/i.test(cta.textContent)) {
    return `Now Refresh CTA missing concise purpose subtitle: "${cta?.textContent}"`;
  }
  await clickNode(cta, 40);
  const qsPurpose = all((n) => n.attributes?.['data-eld-shot-purpose'] === '1')[0];
  if (!qsPurpose) return 'QuickStartSheet (screenshot mode) missing [data-eld-shot-purpose="1"]';
  const qsErr = checkClocksPurpose(qsPurpose.textContent, 70);
  if (qsErr) return `QuickStartSheet (screenshot mode): ${qsErr}`;

  // 2) Pick-your-ELD walkthrough from QuickStartSheet (picker + Samsara detail)
  await clickNode(all((n) => n.attributes?.['data-eld-help-btn'] === '1')[0], 30);
  const pickerPurpose = all((n) => n.attributes?.['data-eld-shot-purpose'] === '1')[0];
  if (!pickerPurpose) return 'EldGuideFlow picker (clocks) missing [data-eld-shot-purpose="1"]';
  const pickErr = checkClocksPurpose(pickerPurpose.textContent, 70);
  if (pickErr) return `EldGuideFlow picker (clocks): ${pickErr}`;

  await clickNode(all((n) => n.attributes?.['data-eld-item'] === 'samsara')[0], 30);
  const detailPurpose = all((n) => n.attributes?.['data-eld-shot-purpose'] === '1')[0];
  if (!detailPurpose) return 'EldGuideFlow detail (clocks) missing [data-eld-shot-purpose="1"]';
  const detErr = checkClocksPurpose(detailPurpose.textContent, 70);
  if (detErr) return `EldGuideFlow detail (clocks): ${detErr}`;
  A.openSheet(null);
  await sleep(30);

  // 3) QuickStartSheet non-screenshot mode ("Start from my ELD clocks")
  A.openSheet({ kind: 'quickstart' });
  await sleep(35);
  const qsManualPurpose = all((n) => n.attributes?.['data-eld-shot-purpose'] === '1')[0];
  if (!qsManualPurpose) return 'QuickStartSheet (manual mode) missing [data-eld-shot-purpose="1"]';
  const qsManErr = checkClocksPurpose(qsManualPurpose.textContent, 70);
  if (qsManErr) return `QuickStartSheet (manual mode): ${qsManErr}`;
  A.openSheet(null);
  await sleep(30);

  // 4) Populated log -> Now Refresh from ELD screenshot (DriftSheet screenshot mode)
  setState({
    tab: 'now',
    config: CFG,
    nowOverride: T12,
    historyAcknowledged: true,
    segments: [
      { status: 'OFF', start: day1Start + 900, end: day0Start + 60, createdAt: 1 },
      { status: 'D', start: day0Start + 60, end: day0Start + 300, createdAt: 2 },
    ],
    tentative: [],
    current: { status: 'ON', since: day0Start + 360, createdAt: 3 },
  });
  await sleep(40);
  await clickNode(all((n) => n.attributes?.['data-eld-screenshot-btn'] === '1', nowPg())[0], 40);
  const driftPurpose = all((n) => n.attributes?.['data-eld-shot-purpose'] === '1')[0];
  if (!driftPurpose) return 'DriftSheet (screenshot mode) missing [data-eld-shot-purpose="1"]';
  const dErr = checkClocksPurpose(driftPurpose.textContent, 70);
  if (dErr) return `DriftSheet (screenshot mode): ${dErr}`;

  await clickNode(all((n) => n.attributes?.['data-eld-help-btn'] === '1')[0], 30);
  const dPickPurpose = all((n) => n.attributes?.['data-eld-shot-purpose'] === '1')[0];
  if (!dPickPurpose) return 'DriftSheet EldGuideFlow picker missing [data-eld-shot-purpose="1"]';
  const dpErr = checkClocksPurpose(dPickPurpose.textContent, 70);
  if (dpErr) return `DriftSheet EldGuideFlow picker: ${dpErr}`;
  A.openSheet(null);
  await sleep(30);

  // 5) Log tab -> Today & Past-day Compare with ELD
  setState({ tab: 'log' });
  await sleep(40);
  await clickNode(all((n) => n.attributes?.['data-log-eld-compare'] === '1', logPg())[0], 40);
  const logTodayPurpose = all((n) => n.attributes?.['data-eld-shot-purpose'] === '1')[0];
  if (!logTodayPurpose) return 'Log Today DriftSheet missing [data-eld-shot-purpose="1"]';
  const ltErr = checkClocksPurpose(logTodayPurpose.textContent, 70);
  if (ltErr) return `Log Today DriftSheet: ${ltErr}`;
  A.openSheet(null);
  await sleep(30);

  await clickNode(all((n) => n.localName === 'button' && n.attributes?.['aria-label'] === 'Previous day', logPg())[0], 40);
  await clickNode(all((n) => n.attributes?.['data-log-eld-compare'] === '1', logPg())[0], 40);
  const pastPurpose = all((n) => n.attributes?.['data-eld-shot-purpose'] === '1')[0];
  if (!pastPurpose) return 'Log past-day DriftSheet missing [data-eld-shot-purpose="1"]';
  const ptErr = checkTotalsPurpose(pastPurpose.textContent);
  if (ptErr) return `Log past-day DriftSheet: ${ptErr}`;

  await clickNode(all((n) => n.attributes?.['data-eld-help-btn'] === '1')[0], 30);
  const pastPickPurpose = all((n) => n.attributes?.['data-eld-shot-purpose'] === '1')[0];
  if (!pastPickPurpose) return 'Log past-day EldGuideFlow picker missing [data-eld-shot-purpose="1"]';
  const ppErr = checkTotalsPurpose(pastPickPurpose.textContent);
  if (ppErr) return `Log past-day EldGuideFlow picker: ${ppErr}`;

  await clickNode(all((n) => n.attributes?.['data-eld-item'] === 'samsara')[0], 30);
  const pastDetPurpose = all((n) => n.attributes?.['data-eld-shot-purpose'] === '1')[0];
  if (!pastDetPurpose) return 'Log past-day EldGuideFlow detail missing [data-eld-shot-purpose="1"]';
  const pdErr = checkTotalsPurpose(pastDetPurpose.textContent);
  if (pdErr) return `Log past-day EldGuideFlow detail: ${pdErr}`;
  A.openSheet(null);
  await sleep(30);

  // 6) 60-hour/7-day config reflects 60-hour cycle left accurately
  setState({ tab: 'now', config: { ...CFG, cycle: '60/7' } });
  await sleep(30);
  await clickNode(all((n) => n.attributes?.['data-eld-screenshot-btn'] === '1', nowPg())[0], 40);
  const drift60 = all((n) => n.attributes?.['data-eld-shot-purpose'] === '1')[0];
  const d60Err = checkClocksPurpose(drift60?.textContent ?? '', 60);
  if (d60Err) return `60/7 DriftSheet: ${d60Err}`;
  await clickNode(all((n) => n.attributes?.['data-eld-help-btn'] === '1')[0], 30);
  const guide60 = all((n) => n.attributes?.['data-eld-shot-purpose'] === '1')[0];
  const g60Err = checkClocksPurpose(guide60?.textContent ?? '', 60);
  if (g60Err) return `60/7 EldGuideFlow: ${g60Err}`;
  A.openSheet(null);
  await sleep(30);

  return true;
});

/* ---- EC2: Item 1 revised (Option A) — Shift Actions row retired; single Refresh door + My Week + copy pointers ---- */
await pin('EC2. Item 1 revised (Option A): Shift Actions has no Check-against-my-ELD row; Refresh door opens DriftSheet with drive-left input & lands manual + OCR compare/fill; My Week Drift check & copy pointers intact', async () => {
  const baseSegments = [
    { status: 'OFF', start: day1Start + 900, end: day0Start + 60, createdAt: 1 }, // 10h rest
    { status: 'D', start: day0Start + 60, end: day0Start + 300, createdAt: 2 },   // 4h drive -> 7h left
    // unlogged gap +300..+360 (60m)
  ];

  // A) Shift Actions on populated Now no longer offers "Check against my ELD"
  setState({
    ...S.INITIAL_STATE,
    tab: 'now',
    config: CFG,
    nowOverride: T12,
    disclaimerAcked: true,
    walkthroughDone: true,
    firstRunSimple: false,
    historyAcknowledged: true,
    segments: [...baseSegments],
    tentative: [],
    current: { status: 'ON', since: day0Start + 360, createdAt: 3 },
  });
  A.openSheet(null);
  await remount();

  const shiftCard = all((n) => has(n, 'shift-actions-card'), nowPg())[0];
  if (!shiftCard) return 'missing .shift-actions-card on populated Now';
  const retiredRow = all((n) => n.localName === 'button' && /Check against my ELD/.test(n.textContent), nowPg());
  if (retiredRow.length !== 0) return `retired "Check against my ELD" row still rendered on Now (count=${retiredRow.length})`;

  // B) Populated Now -> "Refresh from ELD screenshot" opens DriftSheet with drive-time-left input, manual compare + same-day fill
  const refreshBtn = all((n) => n.attributes?.['data-eld-screenshot-btn'] === '1', nowPg())[0];
  if (!refreshBtn) return 'missing Now "Refresh from ELD screenshot" button';
  await clickNode(refreshBtn, 40);
  const driftWrapManual = all((n) => n.attributes?.['data-drift-sheet'] === '1' && n.attributes?.['data-drift-shot-mode'] === '1')[0];
  if (!driftWrapManual) return 'Populated Refresh did not open DriftSheet in screenshot mode';
  const hIn = all((n) => n.attributes?.['data-drift-h'] === '1')[0];
  const mIn = all((n) => n.attributes?.['data-drift-m'] === '1')[0];
  if (!hIn || !mIn) return 'Refresh door DriftSheet missing compare inputs [data-drift-h/m]';
  setInputVal(hIn, '6');
  setInputVal(mIn, '0');
  await sleep(20);
  await clickNode(all((n) => n.attributes?.['data-drift-compare'] === '1')[0], 40);
  const fillBtn = all((n) => n.localName === 'button' && /Add the missing driving/.test(n.textContent))[0];
  if (!fillBtn) return 'Refresh door manual compare did not offer Add the missing driving for 1h gap';
  await clickNode(fillBtn, 40);
  if (getState().segments.length !== 3) return `Refresh door manual fill did not add row: len=${getState().segments.length}`;
  A.openSheet(null);
  await sleep(30);

  // C) Populated Now -> "Refresh from ELD screenshot" (OCR prefill -> compare -> same-day fill)
  setState({
    segments: [...baseSegments],
    tentative: [],
    current: { status: 'ON', since: day0Start + 360, createdAt: 3 },
  });
  await sleep(30);
  await clickNode(all((n) => n.attributes?.['data-eld-screenshot-btn'] === '1', nowPg())[0], 40);
  const fakeWords = [
    { text: 'Drive', confidence: 96, bbox: { x0: 10, y0: 10, x1: 80, y1: 30 } },
    { text: '6:00', confidence: 96, bbox: { x0: 100, y0: 10, x1: 160, y1: 30 } },
  ];
  A.setEldOcrOverrideForTest(async () => ({ auto: fakeWords, sparse: fakeWords }));
  try {
    const driftWrap = all((n) => n.attributes?.['data-drift-sheet'] === '1' && n.attributes?.['data-drift-shot-mode'] === '1')[0];
    if (!driftWrap) return 'Populated Refresh did not open DriftSheet in screenshot mode';
    const fileIn = all((n) => n.localName === 'input' && n.attributes?.type === 'file', driftWrap)[0];
    if (!fileIn) return 'Populated Refresh missing screenshot file input';
    fileIn.files = [{}];
    fire(fileIn, 'change');
    await sleep(60);
    const hNode = all((n) => n.attributes?.['data-drift-h'] === '1')[0];
    const mNode = all((n) => n.attributes?.['data-drift-m'] === '1')[0];
    const hVal = hNode?.attributes?.value ?? hNode?.value;
    const mVal = mNode?.attributes?.value ?? mNode?.value;
    if (String(hVal) !== '6' || String(mVal) !== '0') return `OCR prefill mismatch: h=${hVal} m=${mVal}`;
    await clickNode(all((n) => n.attributes?.['data-drift-compare'] === '1')[0], 40);
    const fillBtn2 = all((n) => n.localName === 'button' && /Add the missing driving/.test(n.textContent))[0];
    if (!fillBtn2) return 'Populated Refresh compare did not offer Add the missing driving';
    await clickNode(fillBtn2, 40);
    if (getState().segments.length !== 3) return `Populated Refresh fill did not land: len=${getState().segments.length}`;
  } finally {
    A.setEldOcrOverrideForTest(null);
    A.openSheet(null);
    await sleep(30);
  }

  // D) My Week's "Drift check" entry remains intact and opens DriftSheet with drive-left inputs
  setState({ tab: 'plan', historyAcknowledged: false });
  A.openMyWeekPlanner(true);
  await sleep(40);
  const myWeekDriftBtn = all((n) => n.localName === 'button' && n.textContent.trim() === 'Drift check')[0];
  if (!myWeekDriftBtn) return 'My Week "Drift check" entry missing';
  await clickNode(myWeekDriftBtn, 40);
  const mwH = all((n) => n.attributes?.['data-drift-h'] === '1')[0];
  const mwM = all((n) => n.attributes?.['data-drift-m'] === '1')[0];
  A.openSheet(null);
  await sleep(30);
  if (!mwH || !mwM) return 'My Week Drift check did not open functional DriftSheet';

  // E) Updated in-app copy pointers redirect to "Refresh from ELD screenshot"
  const coToggle = all((n) => n.attributes?.['data-clock-override-toggle'] === 'myweek')[0];
  if (!coToggle) return 'missing My Week inline clock override toggle';
  await clickNode(coToggle, 30);
  const coForm = all((n) => n.attributes?.['data-clock-override-form'] === 'myweek')[0];
  const coText = coForm?.textContent ?? '';
  A.openMyWeekPlanner(false);
  await sleep(30);
  if (!/Now → Refresh from ELD screenshot\./.test(coText) || /Now → Check against my ELD/.test(coText)) {
    return `InlineClockOverride copy pointer not updated: "${coText}"`;
  }

  setState({ tab: 'now' });
  await sleep(30);
  A.openSheet({ kind: 'quickstart' });
  await sleep(35);
  await clickNode(all((n) => n.localName === 'button' && /Set my clocks/.test(n.textContent))[0], 35);
  const replaceBox = all((n) => n.attributes?.['data-qs-replace-confirm'] === '1')[0];
  const repText = replaceBox?.textContent ?? '';
  A.openSheet(null);
  await sleep(30);
  if (!/use Refresh from ELD screenshot instead/.test(repText) || /Check against my ELD/.test(repText)) {
    return `QuickStartSheet replace-confirm copy pointer not updated: "${repText}"`;
  }

  // F) Fresh Now -> "Refresh from ELD screenshot" still contains Drive time left input
  setState({ segments: [], tentative: [], current: null, seededAt: null, historyAcknowledged: false });
  await sleep(30);
  await clickNode(all((n) => n.attributes?.['data-eld-screenshot-btn'] === '1', nowPg())[0], 40);
  const qsDriveH = all((n) => n.localName === 'input' && n.attributes?.['aria-label'] === 'Drive time left, hours')[0];
  const qsDriveM = all((n) => n.localName === 'input' && n.attributes?.['aria-label'] === 'Drive time left, minutes')[0];
  A.openSheet(null);
  await sleep(30);
  if (!qsDriveH || !qsDriveM) return 'Fresh Refresh (QuickStartSheet) missing Drive time left hours/minutes inputs';
  return true;
});

/* ---- EC3: Hard fences ---- */
await pin('EC3. Hard fences: 4 allowed localStorage keys, parked profiles byte-preserved, intro-3s.mp4 untouched, engine/ SHA-256 unchanged', async () => {
  const parkedData = {
    ...S.INITIAL_STATE,
    disclaimerAcked: true,
    walkthroughDone: true,
    firstRunSimple: false,
    segments: [{ status: 'OFF', start: day1Start, end: day1Start + 600, note: 'Parked driver log', createdAt: 77 }],
    current: { status: 'SB', since: day1Start + 600, createdAt: 78 },
  };
  const envelope = {
    ...S.INITIAL_STATE,
    disclaimerAcked: true,
    walkthroughDone: true,
    firstRunSimple: false,
    nowOverride: T12,
    __drivers: {
      v: 1,
      activeId: 'drv-active',
      profiles: {
        'drv-active': { id: 'drv-active', name: 'Active', createdAt: 1, lastUsedAt: 2, data: { ...S.INITIAL_STATE, disclaimerAcked: true, walkthroughDone: true, firstRunSimple: false, nowOverride: T12 } },
        'drv-parked': { id: 'drv-parked', name: 'Parked', createdAt: 1, lastUsedAt: 1, data: parkedData },
      },
    },
  };
  localStorage.clear();
  localStorage.setItem('hos-sandbox-v1', JSON.stringify(envelope));
  const parkedBefore = JSON.stringify(JSON.parse(localStorage.getItem('hos-sandbox-v1')).__drivers.profiles['drv-parked']);
  reloadVaultFromStorage();
  await remount();

  // Exercise Refresh + Pick-your-ELD
  await clickNode(all((n) => n.attributes?.['data-eld-screenshot-btn'] === '1', nowPg())[0], 35);
  await clickNode(all((n) => n.attributes?.['data-eld-help-btn'] === '1')[0], 30);
  await clickNode(all((n) => n.attributes?.['data-eld-item'] === 'samsara')[0], 30);
  A.openSheet(null);
  await sleep(30);

  const parkedAfter = JSON.stringify(JSON.parse(localStorage.getItem('hos-sandbox-v1')).__drivers.profiles['drv-parked']);
  if (parkedAfter !== parkedBefore) return 'parked profile mutated during Refresh / Pick-your-ELD flow';

  const keys = [...mem.keys()];
  const badKeys = keys.filter((k) => !ALLOWED_KEYS.has(k));
  if (badKeys.length > 0) return `disallowed localStorage keys: ${badKeys.join(', ')}`;

  const pubMp4 = readFileSync(join(process.cwd(), 'public', 'intro-3s.mp4'));
  if (pubMp4.length !== EXPECTED_INTRO_MP4_BYTES) return `public/intro-3s.mp4 size mismatch: ${pubMp4.length}`;
  const distMp4Path = join(process.cwd(), 'dist', 'intro-3s.mp4');
  if (existsSync(distMp4Path)) {
    const distMp4 = readFileSync(distMp4Path);
    if (!pubMp4.equals(distMp4)) return 'dist/intro-3s.mp4 differs from public/intro-3s.mp4';
  }

  const hash = computeEngineAggregateSha256();
  if (hash !== EXPECTED_ENGINE_HASH) return `engine/ hash mismatch: ${hash}`;
  return true;
});

let failed = 0;
for (const [st, name, detail] of res) {
  console.log(`${st}  ${name}${detail ? ' — ' + detail : ''}`);
  if (st !== 'PASS') failed++;
}
console.log(`\nELDCOPY: ${res.length - failed}/${res.length} passed`);
process.exit(failed ? 1 : 0);
