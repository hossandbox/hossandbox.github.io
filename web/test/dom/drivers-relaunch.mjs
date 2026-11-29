// True two-process cold-relaunch pins for nopin (launch intro, lossless multi-profile migration,
// pending Undo, simulated-clock quarantine, legacy single-driver save, ?go= shortcuts, reduced motion).
// Every stage runs in a SEPARATE Node process with localStorage persisted to JSON on disk
// BEFORE importing store.ts / app.tsx — so module-load bootFromStorage() and restoreUndo()
// execute cold, exactly like a swipe-away relaunch on a real phone.
// (In-page reloadVaultFromStorage() is NEVER used here.)
import { execFileSync } from 'node:child_process';
import { mkdtempSync, readFileSync, writeFileSync, rmSync, existsSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';

const arg = (flag) => {
  const i = process.argv.indexOf(flag);
  return i >= 0 ? process.argv[i + 1] : null;
};

const STAGE = arg('--stage');
const FILE = arg('--file');
const SEARCH = arg('--search') ?? '';
const REDUCED = process.argv.includes('--reduced');
const SELF = fileURLToPath(import.meta.url);

/* ============================================================ Child process stage runner */
if (STAGE) {
  if (!FILE) { console.error('missing --file'); process.exit(2); }
  await import('./domshim.mjs');
  globalThis.__reducedMotion = REDUCED;
  globalThis.matchMedia = (q) => ({
    matches: /prefers-reduced-motion/.test(q) ? !!globalThis.__reducedMotion : /dark/.test(q) ? !!globalThis.__dark : false,
    addEventListener() {},
    removeEventListener() {},
  });
  if (SEARCH) {
    Object.defineProperty(globalThis, 'location', {
      value: { protocol: 'http:', search: SEARCH, href: `http://localhost/${SEARCH}`, pathname: '/' },
      configurable: true,
      writable: true,
    });
  }

  const rawSetTimeout = globalThis.setTimeout;
  const Tms = new Date(2026, 10, 26, 10, 0, 0).getTime();
  const T = Math.floor(Tms / 60000);
  Date.now = () => Tms;
  globalThis.setTimeout = (f, ms = 0, ...a) => rawSetTimeout(f, ms > 30000 ? 10 : ms, ...a);

  // Hydrate localStorage from disk BEFORE importing store.ts or app.tsx!
  const initData = existsSync(FILE) ? JSON.parse(readFileSync(FILE, 'utf8')) : {};
  const mem = new Map(Object.entries(initData));
  const flush = () => writeFileSync(FILE, JSON.stringify(Object.fromEntries(mem.entries())), 'utf8');

  globalThis.localStorage = {
    getItem: (k) => mem.get(k) ?? null,
    setItem: (k, v) => { mem.set(k, String(v)); },
    removeItem: (k) => { mem.delete(k); },
    clear: () => { mem.clear(); },
    get length() { return mem.size; },
    key: (i) => [...mem.keys()][i] ?? null,
  };
  globalThis.confirm = () => true;
  globalThis.alert = (m) => { throw new Error('alert: ' + m); };
  globalThis.__BUILD__ = 'nopin-relaunch';
  globalThis.requestAnimationFrame = (cb) => { cb(0); return 1; };
  globalThis.cancelAnimationFrame = () => {};
  globalThis.scrollTo = () => {};
  Object.defineProperty(globalThis, 'navigator', {
    value: { userAgent: 'drivers-relaunch-test', vibrate: () => false },
    configurable: true,
    writable: true,
  });

  // Cold import of Preact, app.tsx, store.ts.
  const { render, h } = await import('preact');
  const A = await import('../../src/app.tsx');
  const S = await import('../../src/store.ts');

  const { App, deleteEntry, currentUndo, undoLast, useRealClock, currentSheet } = A;
  const {
    getState, setState, getActiveDriverId, getActiveDriverName, renameActiveDriver,
    setIntroBypassForTest, SIM_KEY,
  } = S;

  setIntroBypassForTest(false);
  const sleep = (ms = 40) => new Promise((r) => rawSetTimeout(r, ms));
  const root = document.createElement('div');
  document.body.appendChild(root);
  render(h(App, {}), root);
  await sleep(20);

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
  const skipIntro = async () => {
    const intro = all((n) => n.attributes?.['data-launch-intro'] === '1')[0];
    if (intro) {
      fire(intro, 'click');
      await sleep(30);
    }
  };
  const fail = (msg) => { console.error(msg); process.exit(1); };

  if (STAGE === 'solo-a') {
    await skipIntro();
    const dlg = all((n) => n.attributes?.role === 'dialog' && n.attributes?.['aria-labelledby'] === 'disclaimer-title')[0];
    if (!dlg) fail('solo-a expected disclosure dialog on first run');
    const btn = all((n) => n.localName === 'button' && /Understood/.test(n.textContent), dlg)[0];
    fire(btn, 'click');
    await sleep(250);
    const rn = renameActiveDriver('Solo');
    if (!rn.ok) fail(`solo-a rename failed: ${JSON.stringify(rn)}`);
    flush();
  } else if (STAGE === 'solo-b') {
    const introCount = all((n) => n.attributes?.['data-launch-intro'] === '1').length;
    const noPicker = all((n) => n.attributes?.['data-splash-screen'] === '1' || n.attributes?.['data-pin-pad'] === '1').length === 0;
    if (introCount !== 1 || !noPicker) fail(`solo-b expected launch intro with zero picker/PIN: intro=${introCount}`);
    await skipIntro();
    const navCount = all((n) => n.localName === 'nav').length;
    const noDisc = all((n) => n.attributes?.role === 'dialog' && n.attributes?.['aria-labelledby'] === 'disclaimer-title').length === 0;
    if (navCount !== 1 || !noDisc || getActiveDriverName() !== 'Solo') {
      fail(`solo-b failed after intro skip: ${JSON.stringify({ navCount, noDisc, name: getActiveDriverName() })}`);
    }
  } else if (STAGE === 'undo-a') {
    await skipIntro();
    const row1 = { status: 'OFF', start: T - 720, end: T - 240, note: 'ROW-KEEP', createdAt: 1 };
    const row2 = { status: 'D', start: T - 240, end: T - 60, note: 'ROW-DELETE', createdAt: 2 };
    setState({ disclaimerAcked: true, segments: [row1, row2], tentative: [], current: { status: 'ON', since: T - 60, createdAt: 3 } });
    await sleep(20);
    deleteEntry(row2, false);
    if (!currentUndo()) fail('undo-a deleteEntry did not arm undo');
    flush();
  } else if (STAGE === 'undo-b') {
    await skipIntro();
    const segsBefore = getState().segments;
    if (segsBefore.length !== 1 || segsBefore[0].note !== 'ROW-KEEP') fail(`undo-b wrong segments before undo: ${JSON.stringify(segsBefore)}`);
    if (!currentUndo()) fail('undo-b pending undo LOST across two-process cold relaunch');
    const undone = undoLast();
    if (!undone || getState().segments.length !== 2 || !getState().segments.some((x) => x.note === 'ROW-DELETE')) {
      fail(`undo-b undoLast failed: undone=${undone}, segs=${JSON.stringify(getState().segments)}`);
    }
  } else if (STAGE === 'sim-a') {
    await skipIntro();
    const realSeg = { status: 'OFF', start: T - 720, end: T - 120, note: 'REAL-ONLY', createdAt: 1 };
    setState({ disclaimerAcked: true, segments: [realSeg], tentative: [], current: { status: 'ON', since: T - 120, createdAt: 2 } });
    await sleep(20);
    setState({ nowOverride: T + 180 });
    setState({
      segments: [...getState().segments, { status: 'D', start: T - 120, end: T + 180, note: 'SIM-GARBAGE', createdAt: 99 }],
      current: { status: 'SB', since: T + 180, createdAt: 100 },
    });
    if (!mem.get(SIM_KEY)) fail('sim-a did not create sim quarantine key');
    flush();
  } else if (STAGE === 'sim-b') {
    await skipIntro();
    if (getState().nowOverride === null || !mem.get(SIM_KEY)) fail('sim-b lost simulated clock or quarantine key across cold relaunch');
    useRealClock();
    const st = getState();
    if (st.nowOverride !== null || st.current?.status !== 'ON' || st.segments.length !== 1 || st.segments[0].note !== 'REAL-ONLY' || mem.get(SIM_KEY)) {
      fail(`sim-b useRealClock failed to discard sim writes: ${JSON.stringify({ nowOverride: st.nowOverride, cur: st.current, segs: st.segments, simKey: mem.get(SIM_KEY) })}`);
    }
  } else if (STAGE === 'multi-a') {
    // Active profile is drv-bob; parked drv-alice must stay byte-identical across edits & rename & relaunch.
    await skipIntro();
    if (getActiveDriverId() !== 'drv-bob' || getActiveDriverName() !== 'Bob') {
      fail(`multi-a expected drv-bob active, got ${getActiveDriverId()} / ${getActiveDriverName()}`);
    }
    if (!getState().segments.some((x) => x.note === 'BOB-LOG')) fail('multi-a missing BOB-LOG');
    setState({ mph: 64, current: { status: 'D', since: T - 10, createdAt: 55 } });
    renameActiveDriver('Bob K.');
    flush();
  } else if (STAGE === 'multi-b') {
    await skipIntro();
    if (getActiveDriverId() !== 'drv-bob' || getActiveDriverName() !== 'Bob K.' || getState().mph !== 64) {
      fail(`multi-b state did not persist: id=${getActiveDriverId()}, name=${getActiveDriverName()}, mph=${getState().mph}`);
    }
    const raw = JSON.parse(mem.get('hos-sandbox-v1') || '{}');
    if (raw.__drivers?.profiles?.['drv-alice']?.name !== 'Alice') fail('multi-b lost parked Alice profile');
  } else if (STAGE === 'multi-fallback') {
    await skipIntro();
    if (getActiveDriverId() !== 'drv-alice' || getActiveDriverName() !== 'Alice' || !getState().segments.some((x) => x.note === 'ALICE-LOG')) {
      fail(`multi-fallback did not open first profile Alice: id=${getActiveDriverId()}, name=${getActiveDriverName()}`);
    }
    setState({ mph: 59 });
    flush();
  } else if (STAGE === 'legacy-boot') {
    await skipIntro();
    const st = getState();
    const noDisc = all((n) => n.attributes?.role === 'dialog' && n.attributes?.['aria-labelledby'] === 'disclaimer-title').length === 0;
    if (getActiveDriverName() !== 'Driver' || st.segments.length !== 1 || st.segments[0].note !== 'LEGACY-ROW' || !noDisc) {
      fail(`legacy-boot failed: name=${getActiveDriverName()}, segs=${st.segments.length}, noDisc=${noDisc}`);
    }
    if (currentUndo()?.label !== 'Legacy undo row') {
      fail(`legacy-boot lost legacy undo: ${JSON.stringify(currentUndo())}`);
    }
  } else if (STAGE === 'go-after-intro') {
    // While intro is still active, shortcut waits behind it.
    if (all((n) => n.attributes?.['data-launch-intro'] === '1').length !== 1) fail('go-after-intro expected intro first');
    await skipIntro();
    await sleep(30);
    if (SEARCH === '?go=load') {
      if (getState().tab !== 'load') fail(`go-after-intro ?go=load landed on tab=${getState().tab}`);
    } else if (SEARCH === '?go=stopped') {
      if (currentSheet()?.kind !== 'status') fail(`go-after-intro ?go=stopped sheet=${JSON.stringify(currentSheet())}`);
    }
  } else if (STAGE === 'reduced-boot') {
    const introCount = all((n) => n.attributes?.['data-launch-intro'] === '1').length;
    const vidCount = all((n) => n.localName === 'video').length;
    const navCount = all((n) => n.localName === 'nav').length;
    if (introCount !== 0 || vidCount !== 0 || navCount !== 1) {
      fail(`reduced-boot failed: intro=${introCount}, vid=${vidCount}, nav=${navCount}`);
    }
    if (SEARCH === '?go=load' && getState().tab !== 'load') {
      fail(`reduced-boot ?go=load landed on tab=${getState().tab}`);
    }
  } else if (STAGE === 'stay-legacy-boot') {
    await skipIntro();
    if (getActiveDriverName() !== 'Bob' || all((n) => n.localName === 'nav').length !== 1) {
      fail(`stay-legacy-boot did not open directly on Bob: ${getActiveDriverName()}`);
    }
    setState({ mph: 61 });
    const raw = JSON.parse(mem.get('hos-sandbox-v1') || '{}');
    if ('stayUnlocked' in (raw.__drivers || {})) fail('stay-legacy-boot did not clean obsolete stayUnlocked field');
    flush();
  } else {
    fail(`unknown stage ${STAGE}`);
  }
  process.exit(0);
}

/* ============================================================ Parent coordinator */
const dir = mkdtempSync(join(tmpdir(), 'c14-nopin-relaunch-'));
const res = [];

function runStage(stage, file, extraArgs = []) {
  execFileSync(process.execPath, [SELF, '--stage', stage, '--file', file, ...extraArgs], {
    stdio: ['ignore', 'pipe', 'pipe'],
    encoding: 'utf8',
  });
}

function pin(name, fn) {
  try {
    fn();
    res.push(['PASS', name, '']);
  } catch (e) {
    const errOut = (e?.stderr ? String(e.stderr).trim() : '') || (e?.message || String(e));
    res.push(['FAIL', name, errOut]);
  }
}

function buildTwoProfileDisk({ activeId = 'drv-bob', stayUnlocked = false } = {}) {
  const T = Math.floor(new Date(2026, 10, 26, 10, 0, 0).getTime() / 60000);
  const aliceData = {
    segments: [{ status: 'OFF', start: T - 700, end: T - 100, note: 'ALICE-LOG', createdAt: 1 }],
    tentative: [],
    current: { status: 'ON', since: T - 100, createdAt: 2 },
    disclaimerAcked: true,
    config: { cycle: '60/7', dayStartHour: 0, dayStartMinute: 0, timeZone: 'America/Chicago', shortHaul: false, adverseShifts: [], sixteenHourShifts: [] },
  };
  const bobData = {
    segments: [{ status: 'SB', start: T - 600, end: T - 60, note: 'BOB-LOG', createdAt: 10 }],
    tentative: [],
    current: { status: 'OFF', since: T - 60, createdAt: 11 },
    disclaimerAcked: true,
    config: { cycle: '70/8', dayStartHour: 0, dayStartMinute: 0, timeZone: 'America/Denver', shortHaul: false, adverseShifts: [], sixteenHourShifts: [] },
  };
  const aliceProf = {
    id: 'drv-alice',
    name: 'Alice',
    createdAt: 1732620001000,
    disclaimerAckedAt: 1732620001000,
    pin: { alg: 'sha256-2048', salt: 'aaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa', hash: '1'.repeat(64) },
    recovery: [
      { qId: 'first-truck', question: 'Make of your first truck?', alg: 'sha256-2048', salt: 'bbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbb', hash: '2'.repeat(64) },
      { qId: 'home-city', question: 'City of your first home terminal?', alg: 'sha256-2048', salt: 'cccccccccccccccccccccccccccccccc', hash: '3'.repeat(64) },
    ],
    needsSetup: false,
    migrated: false,
    data: aliceData,
    undoRaw: JSON.stringify({ label: 'Alice undo', prev: { segments: [], current: null } }),
    simRaw: null,
  };
  const bobProf = {
    id: 'drv-bob',
    name: 'Bob',
    createdAt: 1732620002000,
    disclaimerAckedAt: 1732620002000,
    pin: { alg: 'sha256-2048', salt: 'dddddddddddddddddddddddddddddddd', hash: '4'.repeat(64) },
    recovery: [
      { qId: 'first-truck', question: 'Make of your first truck?', alg: 'sha256-2048', salt: 'eeeeeeeeeeeeeeeeeeeeeeeeeeeeeeee', hash: '5'.repeat(64) },
      { qId: 'home-city', question: 'City of your first home terminal?', alg: 'sha256-2048', salt: 'ffffffffffffffffffffffffffffffff', hash: '6'.repeat(64) },
    ],
    needsSetup: false,
    migrated: false,
    data: bobData,
    undoRaw: null,
    simRaw: null,
  };
  const top = activeId === 'drv-alice' ? aliceData : bobData;
  return {
    env: {
      ...top,
      __drivers: {
        v: 1,
        activeId,
        order: ['drv-alice', 'drv-bob'],
        profiles: { 'drv-alice': aliceProf, 'drv-bob': bobProf },
        ...(stayUnlocked ? { stayUnlocked: true } : {}),
      },
    },
    aliceRaw: JSON.stringify(aliceProf),
    bobRaw: JSON.stringify(bobProf),
  };
}

try {
  // DRR1 (converted): Fresh install -> intro -> disclosure -> rename -> cold relaunch shows intro (zero PIN/picker) -> Now directly without recurring disclosure.
  pin('DRR1. two-process cold relaunch (fresh -> returning): first run gates on disclosure only; second run shows intro (no PIN/picker) and lands straight on Now as "Solo"', () => {
    const f = join(dir, 'solo.json');
    runStage('solo-a', f);
    runStage('solo-b', f);
  });

  // DRR2 (preserved): P1 — Pending Undo survives a real two-process swipe-away relaunch.
  pin('DRR2. P1 two-process cold relaunch: pending Undo survives swipe-away close and restores deleted row', () => {
    const f = join(dir, 'undo.json');
    runStage('undo-a', f);
    runStage('undo-b', f);
  });

  // DRR3 (converted): Two-profile migration with recorded activeId -> opens on Bob, edits & renames, Alice byte-identical across 2 cold processes!
  pin('DRR3. two-process cold relaunch (2-profile migration, recorded activeId): opens on Bob and keeps parked Alice profile byte-identical across edits & reload', () => {
    const f = join(dir, 'multi-active.json');
    const { env, aliceRaw } = buildTwoProfileDisk({ activeId: 'drv-bob' });
    writeFileSync(f, JSON.stringify({ 'hos-sandbox-v1': JSON.stringify(env) }), 'utf8');
    runStage('multi-a', f);
    const diskAfterA = JSON.parse(JSON.parse(readFileSync(f, 'utf8'))['hos-sandbox-v1']);
    if (JSON.stringify(diskAfterA.__drivers?.profiles?.['drv-alice']) !== aliceRaw) {
      throw new Error('parked Alice profile was NOT byte-identical after process A');
    }
    runStage('multi-b', f);
  });

  // DRR4 (preserved): P2 — Simulated-clock quarantine survives a real two-process swipe-away relaunch.
  pin('DRR4. P2 two-process cold relaunch: simulated-clock quarantine survives swipe-away close and Use real clock discards sim writes', () => {
    const f = join(dir, 'sim.json');
    runStage('sim-a', f);
    runStage('sim-b', f);
  });

  // DRR5 (converted): Two-profile migration with missing/null activeId -> falls back to first profile (Alice), Bob byte-identical!
  pin('DRR5. two-process cold relaunch (2-profile migration, null activeId): falls back to first profile Alice and keeps parked Bob byte-identical', () => {
    const f = join(dir, 'multi-fallback.json');
    const { env, bobRaw } = buildTwoProfileDisk({ activeId: null });
    writeFileSync(f, JSON.stringify({ 'hos-sandbox-v1': JSON.stringify(env) }), 'utf8');
    runStage('multi-fallback', f);
    const diskAfter = JSON.parse(JSON.parse(readFileSync(f, 'utf8'))['hos-sandbox-v1']);
    if (JSON.stringify(diskAfter.__drivers?.profiles?.['drv-bob']) !== bobRaw) {
      throw new Error('parked Bob profile was NOT byte-identical after fallback boot');
    }
  });

  // DRR6 (converted): Legacy pre-drivers1 single-driver save opens directly with 100% logs + undo + default name "Driver".
  pin('DRR6. two-process cold relaunch (legacy pre-drivers1 save): opens directly with 100% legacy logs, legacy undo, and default name "Driver" (zero PIN/setup wizard)', () => {
    const f = join(dir, 'legacy.json');
    const T = Math.floor(new Date(2026, 10, 26, 10, 0, 0).getTime() / 60000);
    const legSegs = [{ status: 'OFF', start: T - 800, end: T - 200, note: 'LEGACY-ROW', createdAt: 1 }];
    const legCur = { status: 'ON', since: T - 200, createdAt: 2 };
    const legSnap = { segments: legSegs, tentative: [], current: legCur, historyAcknowledged: false, dayCloses: [] };
    const legacySeed = {
      'hos-sandbox-v1': JSON.stringify({
        segments: legSegs,
        tentative: [],
        current: legCur,
        disclaimerAcked: true,
      }),
      'hos-sandbox-undo-v1': JSON.stringify({
        label: 'Legacy undo row',
        before: { ...legSnap, segments: [...legSegs, { status: 'OFF', start: T - 860, end: T - 800, createdAt: 0 }] },
        after: legSnap,
      }),
    };
    writeFileSync(f, JSON.stringify(legacySeed), 'utf8');
    runStage('legacy-boot', f);
  });

  // DRR7 (converted): Home-screen shortcuts (?go=load, ?go=stopped) land on their targets after intro skip.
  pin('DRR7. two-process cold relaunch (?go=load & ?go=stopped): shortcuts wait behind intro then land straight on target after tap-skip', () => {
    const f = join(dir, 'solo.json');
    runStage('go-after-intro', f, ['--search', '?go=load']);
    runStage('go-after-intro', f, ['--search', '?go=stopped']);
  });

  // DRR8 (converted): prefers-reduced-motion cold launch skips video completely and lands straight on Now (and ?go=load target).
  pin('DRR8. two-process cold relaunch (prefers-reduced-motion): zero video playback and lands directly on Now & ?go=load target', () => {
    const f = join(dir, 'solo.json');
    runStage('reduced-boot', f, ['--reduced']);
    runStage('reduced-boot', f, ['--reduced', '--search', '?go=load']);
  });

  // DRR9 (converted): Existing vault carrying obsolete stayUnlocked: true opens directly, strips stayUnlocked, and keeps parked profile byte-identical.
  pin('DRR9. two-process cold relaunch (legacy stayUnlocked=true envelope): opens directly, strips obsolete stayUnlocked, keeps parked profile byte-identical', () => {
    const f = join(dir, 'stay-legacy.json');
    const { env, aliceRaw } = buildTwoProfileDisk({ activeId: 'drv-bob', stayUnlocked: true });
    writeFileSync(f, JSON.stringify({ 'hos-sandbox-v1': JSON.stringify(env) }), 'utf8');
    runStage('stay-legacy-boot', f);
    const diskAfter = JSON.parse(JSON.parse(readFileSync(f, 'utf8'))['hos-sandbox-v1']);
    if (JSON.stringify(diskAfter.__drivers?.profiles?.['drv-alice']) !== aliceRaw) {
      throw new Error('parked Alice profile mutated on stayUnlocked cleanup');
    }
  });
} finally {
  try { rmSync(dir, { recursive: true, force: true }); } catch { /* ignore */ }
}

let fails = 0;
for (const [status, name, info] of res) {
  if (status !== 'PASS') fails++;
  console.log(`${status} ${name}${info ? ' — ' + info : ''}`);
}
console.log(`\ndrivers-relaunch: ${res.length - fails}/${res.length} pins pass`);
if (fails) process.exit(1);
