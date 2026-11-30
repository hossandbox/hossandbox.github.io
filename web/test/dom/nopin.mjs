// Dedicated nopin verification pins (NP1–NP5):
//   NP1: Fresh install reaches Now with NO PIN step, NO picker, NO recovery questions (disclosure is the only gate).
//   NP2: Launch intro plays in exact order (black -> video -> black -> Now) and tap during intro lands on Now immediately.
//   NP3: Lossless two-profile migration opens expected active profile while keeping parked profile byte-identical.
//   NP4: With prefers-reduced-motion emulated, no video playback occurs and user reaches Now.
//   NP5: localStorage key invariant + engine/ aggregate SHA-256 invariant after the full flow.
import './domshim.mjs';
globalThis.__reducedMotion = false;
globalThis.matchMedia = (q) => ({
  matches: /prefers-reduced-motion/.test(q) ? !!globalThis.__reducedMotion : /dark/.test(q) ? !!globalThis.__dark : false,
  addEventListener() {},
  removeEventListener() {},
});
import { createHash } from 'node:crypto';
import { readdirSync, readFileSync, statSync } from 'node:fs';
import { join, relative } from 'node:path';

const rawSetTimeout = globalThis.setTimeout;
let Tms = new Date(2026, 10, 26, 10, 0, 0).getTime();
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
globalThis.__BUILD__ = 'nopin-test';
globalThis.requestAnimationFrame = (cb) => { cb(0); return 1; };
globalThis.cancelAnimationFrame = () => {};
globalThis.scrollTo = () => {};
Object.defineProperty(globalThis, 'navigator', {
  value: { userAgent: 'nopin-dom-test', vibrate: () => false },
  configurable: true,
  writable: true,
});

const { render, h } = await import('preact');
const A = await import('../../src/app.tsx');
const S = await import('../../src/store.ts');

const { App, setIntroBypassForTest, reloadVaultFromStorage, buildDiagnosticsSnapshot } = A;
const { getState, setState, getActiveDriverId, getActiveDriverName, renameActiveDriver } = S;

setIntroBypassForTest(false);

const sleep = (ms = 40) => new Promise((r) => rawSetTimeout(r, ms));
const root = document.createElement('div');
document.body.appendChild(root);

const all = (pred, scope = root) => {
  const out = [];
  const walk = (n) => { if (pred(n)) out.push(n); n.childNodes.forEach(walk); };
  walk(scope);
  return out;
};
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
const remount = async () => {
  render(null, root);
  await sleep(15);
  render(h(App, {}), root);
  await sleep(15);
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
    res.push(['FAIL', name, 'threw: ' + (e && e.message ? e.message : String(e))]);
  }
};

/* ---- NP1: Fresh install reaches Now with NO PIN step, NO picker, NO recovery questions anywhere ---- */
await pin('NP1. fresh install reaches Now with NO PIN step, NO picker, NO recovery questions (disclosure is the only gate) and default driver name "Driver"', async () => {
  mem.clear();
  reloadVaultFromStorage();
  await remount();

  // Intro renders first; zero picker, PIN, or recovery UI.
  const intro = all((n) => n.attributes?.['data-launch-intro'] === '1')[0];
  const badAtIntro = all((n) =>
    n.attributes?.['data-splash-screen'] === '1'
    || n.attributes?.['data-pin-pad'] === '1'
    || n.attributes?.['data-pin-screen'] === '1'
    || n.attributes?.['data-recovery-screen'] === '1'
    || n.attributes?.['data-add-driver'] === '1'
    || n.attributes?.['data-driver-list'] === '1',
  );
  if (!intro || badAtIntro.length !== 0) {
    return `fresh intro invalid: hasIntro=${!!intro}, badCount=${badAtIntro.length}`;
  }

  // Tap intro -> immediately lands on one-time "Before you start" disclosure modal.
  await clickNode(intro, 30);
  const dlg = all((n) => n.attributes?.role === 'dialog' && n.attributes?.['aria-labelledby'] === 'disclaimer-title')[0];
  if (!dlg || !/Before you start/.test(dlg.textContent) || !/It is not an ELD/.test(dlg.textContent)) {
    return 'fresh install missing one-time "Before you start" disclosure modal';
  }
  const badAtDisc = all((n) =>
    n.attributes?.['data-pin-pad'] === '1'
    || n.attributes?.['data-reg-name'] === '1'
    || n.attributes?.['data-rec-q'] != null,
  );
  if (badAtDisc.length !== 0) return 'unexpected PIN/name/recovery fields at disclosure step';

  // Accept disclosure -> lands straight on Now with default profile name "Driver".
  const acceptBtn = all((n) => n.localName === 'button' && /Understood — don't show again/.test(n.textContent), dlg)[0];
  await clickNode(acceptBtn, 250);

  const onNow = all((n) => n.localName === 'section' && /\bpage-now\b/.test(n.attributes?.class ?? '') && /\bis-active\b/.test(n.attributes?.class ?? '')).length === 1;
  const dlgGone = all((n) => n.attributes?.role === 'dialog').length === 0;
  const noSwitchOrAdd = all((n) =>
    n.attributes?.['data-driver-strip'] === '1'
    || n.attributes?.['data-switch-driver'] === '1'
    || n.attributes?.['data-add-driver'] === '1'
    || n.attributes?.['data-stay-unlocked-toggle'] === '1'
    || n.attributes?.['data-change-pin-btn'] === '1',
  ).length === 0;
  return (onNow && dlgGone && noSwitchOrAdd && getActiveDriverName() === 'Driver')
    || JSON.stringify({ onNow, dlgGone, noSwitchOrAdd, name: getActiveDriverName() });
});

/* ---- NP2: Intro plays in exact order (black -> video -> black -> Now), completes fade-to-black at 2.5s, AND tap during intro lands on Now immediately ---- */
await pin('NP2. intro sequence (black -> video -> black -> Now), 2.5s fade-to-black completion, and immediate tap-to-skip to Now', async () => {
  // Verify exact timing constants: 2.5s total intro, unchanged fade-in, fade-out completing at 2.5s, 3.0s hard timeout (+500ms margin).
  const timingConstsOk = A.INTRO_DURATION_MS === 2500
    && A.INTRO_FADE_IN_DELAY_MS === 60
    && A.INTRO_FADE_IN_MS === 220
    && A.INTRO_FADE_OUT_MS === 220
    && A.INTRO_FADE_OUT_START_MS === 2280
    && A.INTRO_HARD_TIMEOUT_MS === 3000;

  // Part A: natural sequence black-in -> playing -> black-out -> Now via video ended (on already-acked state).
  await remount();
  const intro0 = all((n) => n.attributes?.['data-launch-intro'] === '1')[0];
  const phase0 = intro0?.attributes?.['data-intro-phase'];
  const video0 = all((n) => n.localName === 'video' && n.attributes?.['data-intro-video'] === '1')[0];
  const nowBeforeEnd = all((n) => n.localName === 'section' && /\bpage-now\b/.test(n.attributes?.class ?? '')).length;
  await sleep(80);
  const phase1 = all((n) => n.attributes?.['data-launch-intro'] === '1')[0]?.attributes?.['data-intro-phase'];
  fire(video0, 'ended');
  await sleep(25);
  const phase2 = all((n) => n.attributes?.['data-launch-intro'] === '1')[0]?.attributes?.['data-intro-phase'];
  await sleep(260);
  const introAfterEnd = all((n) => n.attributes?.['data-launch-intro'] === '1').length;
  const nowAfterEnd = all((n) => n.localName === 'section' && /\bpage-now\b/.test(n.attributes?.class ?? '') && /\bis-active\b/.test(n.attributes?.class ?? '')).length;

  // Part B: tap anywhere during intro lands on Now IMMEDIATELY (within a single tick).
  await remount();
  await sleep(80); // now in 'playing'
  const introPlaying = all((n) => n.attributes?.['data-launch-intro'] === '1')[0];
  const wasPlaying = introPlaying?.attributes?.['data-intro-phase'] === 'playing';
  await clickNode(introPlaying, 20);
  const introAfterTap = all((n) => n.attributes?.['data-launch-intro'] === '1').length;
  const nowAfterTap = all((n) => n.localName === 'section' && /\bpage-now\b/.test(n.attributes?.class ?? '') && /\bis-active\b/.test(n.attributes?.class ?? '')).length;

  // Part C: scheduled 2.5s end without manual 'ended' event (still playing at ~2.15s, black-out at ~2.35s, Now by ~2.58s).
  await remount();
  await sleep(80);
  const timerPhaseStart = all((n) => n.attributes?.['data-launch-intro'] === '1')[0]?.attributes?.['data-intro-phase'];
  await sleep(2050); // ~2145ms total: still playing, fade-out has not started yet (starts at 2280ms)
  const timerPhaseMid = all((n) => n.attributes?.['data-launch-intro'] === '1')[0]?.attributes?.['data-intro-phase'];
  await sleep(200); // ~2345ms total: inside black-out fade (2280ms..2500ms)
  const timerPhaseFadeOut = all((n) => n.attributes?.['data-launch-intro'] === '1')[0]?.attributes?.['data-intro-phase'];
  await sleep(230); // ~2575ms total: fade-to-black completed at 2.5s -> landed on Now
  const introAfterTimer = all((n) => n.attributes?.['data-launch-intro'] === '1').length;
  const nowAfterTimer = all((n) => n.localName === 'section' && /\bpage-now\b/.test(n.attributes?.class ?? '') && /\bis-active\b/.test(n.attributes?.class ?? '')).length;

  return (
    timingConstsOk
    && phase0 === 'black-in'
    && nowBeforeEnd === 0
    && phase1 === 'playing'
    && phase2 === 'black-out'
    && introAfterEnd === 0
    && nowAfterEnd === 1
    && wasPlaying
    && introAfterTap === 0
    && nowAfterTap === 1
    && timerPhaseStart === 'playing'
    && timerPhaseMid === 'playing'
    && timerPhaseFadeOut === 'black-out'
    && introAfterTimer === 0
    && nowAfterTimer === 1
  ) || JSON.stringify({
    timingConstsOk, phase0, nowBeforeEnd, phase1, phase2, introAfterEnd, nowAfterEnd,
    wasPlaying, introAfterTap, nowAfterTap,
    timerPhaseStart, timerPhaseMid, timerPhaseFadeOut, introAfterTimer, nowAfterTimer,
  });
});

/* ---- NP3: Lossless 2-profile migration — opens expected active profile AND keeps other profile byte-identical ---- */
await pin('NP3. migration: two-profile envelope opens expected active profile (recorded activeId and null-activeId fallback) while parked profile remains byte-identical', async () => {
  const T = Math.floor(Tms / 60000);
  const profileA = {
    id: 'drv-alpha',
    name: 'Alpha Driver',
    createdAt: 1732620100000,
    disclaimerAckedAt: 1732620100000,
    pin: { alg: 'sha256-2048', salt: '11111111222222223333333344444444', hash: 'a'.repeat(64) },
    recovery: [
      { qId: 'first-truck', question: 'Make of your first truck?', alg: 'sha256-2048', salt: '55555555666666667777777788888888', hash: 'b'.repeat(64) },
      { qId: 'home-city', question: 'City of your first home terminal?', alg: 'sha256-2048', salt: '9999999900000000aaaaaaaabbbbbbbb', hash: 'c'.repeat(64) },
    ],
    needsSetup: false,
    migrated: false,
    data: {
      segments: [
        { status: 'OFF', start: T - 900, end: T - 300, note: 'ALPHA-REST', createdAt: 11 },
        { status: 'D', start: T - 300, end: T - 60, note: 'ALPHA-DRIVE', createdAt: 12 },
      ],
      tentative: [],
      current: { status: 'ON', since: T - 60, note: 'ALPHA-DOCK', createdAt: 13 },
      config: { cycle: '60/7', dayStartHour: 3, dayStartMinute: 15, timeZone: 'America/New_York', shortHaul: false, adverseShifts: [], sixteenHourShifts: [] },
      disclaimerAcked: true,
      tzChosen: true,
    },
    undoRaw: JSON.stringify({ label: 'Alpha undo snapshot', prev: { segments: [], current: null } }),
    simRaw: null,
    futureTag: 'keep-exact-bytes',
  };
  const profileB = {
    id: 'drv-beta',
    name: 'Beta Driver',
    createdAt: 1732620200000,
    disclaimerAckedAt: 1732620200000,
    pin: { alg: 'sha256-2048', salt: 'ccccccccddddddddeeeeeeeeffffffff', hash: 'd'.repeat(64) },
    recovery: [
      { qId: 'first-truck', question: 'Make of your first truck?', alg: 'sha256-2048', salt: '1234567890abcdef1234567890abcdef', hash: 'e'.repeat(64) },
      { qId: 'home-city', question: 'City of your first home terminal?', alg: 'sha256-2048', salt: 'fedcba0987654321fedcba0987654321', hash: 'f'.repeat(64) },
    ],
    needsSetup: false,
    migrated: false,
    data: {
      segments: [
        { status: 'SB', start: T - 780, end: T - 180, note: 'BETA-SLEEPER', createdAt: 21 },
        { status: 'D', start: T - 180, end: T - 30, note: 'BETA-DRIVE', createdAt: 22 },
      ],
      tentative: [],
      current: { status: 'OFF', since: T - 30, note: 'BETA-OFF', createdAt: 23 },
      config: { cycle: '70/8', dayStartHour: 0, dayStartMinute: 0, timeZone: 'America/Los_Angeles', shortHaul: false, adverseShifts: [], sixteenHourShifts: [] },
      disclaimerAcked: true,
      tzChosen: true,
    },
    undoRaw: null,
    simRaw: null,
  };

  // Case 1: activeId recorded as drv-beta -> opens Beta, mutates Beta -> Alpha is byte-identical.
  const alphaBytesBefore = JSON.stringify(profileA);
  const env1 = {
    ...profileB.data,
    __drivers: {
      v: 1,
      activeId: 'drv-beta',
      order: ['drv-alpha', 'drv-beta'],
      profiles: { 'drv-alpha': profileA, 'drv-beta': profileB },
    },
  };
  mem.clear();
  mem.set('hos-sandbox-v1', JSON.stringify(env1));
  reloadVaultFromStorage();
  await remount();
  await clickNode(all((n) => n.attributes?.['data-launch-intro'] === '1')[0], 30);

  const betaOpened = getActiveDriverId() === 'drv-beta'
    && getActiveDriverName() === 'Beta Driver'
    && getState().segments.some((x) => x.note === 'BETA-DRIVE')
    && !getState().segments.some((x) => x.note === 'ALPHA-DRIVE')
    && getState().config.timeZone === 'America/Los_Angeles';

  // Perform real mutations on active profile Beta (status update, mph change, rename).
  setState({ mph: 64, current: { status: 'ON', since: T, createdAt: 99 } });
  const rn = renameActiveDriver('Beta Renamed');
  const saved1 = JSON.parse(mem.get('hos-sandbox-v1') || '{}');
  const alphaBytesAfter = JSON.stringify(saved1.__drivers?.profiles?.['drv-alpha']);
  const betaPinPreserved = saved1.__drivers?.profiles?.['drv-beta']?.pin?.hash === 'd'.repeat(64);

  // Case 2: activeId absent (null) -> falls back to first profile (drv-alpha), Beta stays byte-identical.
  const betaBytesBefore = JSON.stringify(profileB);
  const env2 = {
    __drivers: {
      v: 1,
      activeId: null,
      order: ['drv-alpha', 'drv-beta'],
      profiles: { 'drv-alpha': profileA, 'drv-beta': profileB },
    },
  };
  mem.clear();
  mem.set('hos-sandbox-v1', JSON.stringify(env2));
  reloadVaultFromStorage();
  await remount();
  await clickNode(all((n) => n.attributes?.['data-launch-intro'] === '1')[0], 30);

  const alphaOpened = getActiveDriverId() === 'drv-alpha'
    && getActiveDriverName() === 'Alpha Driver'
    && getState().segments.some((x) => x.note === 'ALPHA-DRIVE')
    && getState().config.cycle === '60/7'
    && getState().config.dayStartHour === 3
    && getState().config.dayStartMinute === 15;
  setState({ mph: 57 });
  const saved2 = JSON.parse(mem.get('hos-sandbox-v1') || '{}');
  const betaBytesAfter = JSON.stringify(saved2.__drivers?.profiles?.['drv-beta']);

  return (
    betaOpened
    && rn.ok
    && alphaBytesAfter === alphaBytesBefore
    && betaPinPreserved
    && alphaOpened
    && betaBytesAfter === betaBytesBefore
  ) || JSON.stringify({
    betaOpened,
    rn,
    alphaByteIdentical: alphaBytesAfter === alphaBytesBefore,
    betaPinPreserved,
    alphaOpened,
    betaByteIdentical: betaBytesAfter === betaBytesBefore,
  });
});

/* ---- NP4: With reduced motion emulated, no video playback occurs and the user reaches Now ---- */
await pin('NP4. prefers-reduced-motion: no video element or playback occurs and user reaches Now immediately', async () => {
  globalThis.__reducedMotion = true;
  try {
    await remount();
    const introCount = all((n) => n.attributes?.['data-launch-intro'] === '1').length;
    const videoCount = all((n) => n.localName === 'video').length;
    const onNow = all((n) => n.localName === 'section' && /\bpage-now\b/.test(n.attributes?.class ?? '') && /\bis-active\b/.test(n.attributes?.class ?? '')).length === 1;
    return (introCount === 0 && videoCount === 0 && onNow)
      || JSON.stringify({ introCount, videoCount, onNow });
  } finally {
    globalThis.__reducedMotion = false;
  }
});

/* ---- NP5: localStorage key invariant + engine/ aggregate SHA-256 invariant + diagnostics allowlist invariant ---- */
await pin('NP5. invariants: only the 4 allowed localStorage keys exist, engine/ aggregate SHA-256 matches verbatim, and bug-report diagnostics allowlist is unchanged', async () => {
  const keys = [...mem.keys()];
  const extraKeys = keys.filter((k) => !ALLOWED_KEYS.has(k));
  const engineHash = computeEngineAggregateSha256();
  const snap = buildDiagnosticsSnapshot(getState(), Math.floor(Tms / 60000));
  const snapKeys = Object.keys(snap).sort().join(',');
  const expectedSnapKeys = 'config,current,dayCloses,deviceTz,historyAcknowledged,historyBasis,lastEldCheckAt,now,nowOverride,seededAt,segments,tentative,tzChosen,v';
  const snapJson = JSON.stringify(snap);
  const noPinLeak = !/sha256-2048|__drivers|recovery|salt|Beta Driver|Alpha Driver|dddddddd/.test(snapJson);
  return (
    extraKeys.length === 0
    && engineHash === EXPECTED_ENGINE_HASH
    && snapKeys === expectedSnapKeys
    && noPinLeak
  ) || JSON.stringify({ extraKeys, engineHash, expectedEngineHash: EXPECTED_ENGINE_HASH, snapKeys, noPinLeak });
});

let fails = 0;
for (const [status, name, info] of res) {
  if (status !== 'PASS') fails++;
  console.log(`${status} ${name}${info ? ' — ' + info : ''}`);
}
console.log(`\nnopin: ${res.length - fails}/${res.length} pins pass`);
process.exit(fails ? 1 : 0);
