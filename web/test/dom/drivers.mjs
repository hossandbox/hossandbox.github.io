// No-PIN launch intro, lossless multi-profile migration, single-profile Settings name,
// export/bug-report privacy fence, ELD screenshot & help flows, and receptionfix pins (nopin).
// Runs with intro bypass OFF during intro tests so the real LaunchIntro lifecycle is exercised.
import './domshim.mjs';
globalThis.__reducedMotion = false;
globalThis.matchMedia = (q) => ({
  matches: /prefers-reduced-motion/.test(q) ? !!globalThis.__reducedMotion : /dark/.test(q) ? !!globalThis.__dark : false,
  addEventListener() {},
  removeEventListener() {},
});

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
globalThis.__BUILD__ = 'nopin';
globalThis.requestAnimationFrame = (cb) => { cb(0); return 1; };
globalThis.cancelAnimationFrame = () => {};
globalThis.scrollTo = () => {};
Object.defineProperty(globalThis, 'navigator', {
  value: { userAgent: 'drivers-dom-test', vibrate: () => false },
  configurable: true,
  writable: true,
});

const { render, h } = await import('preact');
const A = await import('../../src/app.tsx');
const S = await import('../../src/store.ts');
const D = await import('../../src/drivers.ts');

const { App, downloadExport, deleteEntry, currentUndo, setPrintReport, useRealClock } = A;
const {
  getState, setState, exportState, reloadVaultFromStorage,
  getActiveDriverId, getActiveDriverName, renameActiveDriver,
  setIntroBypassForTest, DEFAULT_WEEK_PLAN, DEFAULT_WEEK_LOAD, SIM_KEY,
} = S;

// Explicitly keep intro bypass OFF initially so DR1-DR12 test the real cold-launch intro.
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
  const low = type.toLowerCase();
  const matched = Object.keys(node.listeners ?? {}).filter((k) => k.toLowerCase() === low);
  for (const t of matched) {
    const ev = { type: t, target: node, currentTarget: node, preventDefault() {}, stopPropagation() {}, ...extra };
    for (const f of node.listeners[t] ?? []) f.call(node, ev);
  }
};
const setInput = async (node, val) => {
  node.value = val;
  node.attributes.value = val;
  fire(node, 'input', { target: node });
  fire(node, 'change', { target: node });
  await sleep(15);
};
const clickNode = async (node, ms = 35) => {
  if (!node) throw new Error('clickNode: null node');
  fire(node, 'click');
  await sleep(ms);
};

const ALLOWED_KEYS = new Set(['hos-sandbox-v1', 'hos-sandbox-v1-backup', 'hos-sandbox-v1-sim', 'hos-sandbox-undo-v1']);
const checkOnlyAllowedKeys = () => {
  const extra = [...mem.keys()].filter((k) => !ALLOWED_KEYS.has(k));
  return extra.length === 0 ? true : `unexpected localStorage keys: ${extra.join(', ')}`;
};

function makeFakeHash(salt, hashPrefix) {
  return {
    alg: 'sha256-2048',
    salt: salt.padEnd(32, 'a').slice(0, 32),
    hash: hashPrefix.padEnd(64, '0').slice(0, 64),
  };
}

function makeTwoProfileEnvelope({ activeId = 'drv-elena', stayUnlocked = false, extraField = 'preserve-me' } = {}) {
  const T = Math.floor(Tms / 60000);
  const marcusData = {
    ...S.INITIAL_STATE,
    disclaimerAcked: true,
    tzChosen: true,
    config: { ...S.INITIAL_STATE.config, cycle: '60/7', timeZone: 'America/New_York', dayStartHour: 4, dayStartMinute: 30 },
    segments: [
      { status: 'OFF', start: T - 900, end: T - 300, note: 'Marcus Rest', createdAt: 101 },
      { status: 'D', start: T - 300, end: T - 60, note: 'Marcus Run', createdAt: 102 },
    ],
    tentative: [],
    current: { status: 'ON', since: T - 60, note: 'Marcus Dock', createdAt: 103 },
    weekPlan: { ...DEFAULT_WEEK_PLAN, loads: [{ ...DEFAULT_WEEK_LOAD, id: 'm-1', label: 'Marcus Memphis Load', miles: 540 }] },
  };
  const elenaData = {
    ...S.INITIAL_STATE,
    disclaimerAcked: true,
    tzChosen: true,
    config: { ...S.INITIAL_STATE.config, cycle: '70/8', timeZone: 'America/Denver', dayStartHour: 0, dayStartMinute: 0 },
    segments: [
      { status: 'SB', start: T - 780, end: T - 180, note: 'Elena Rest', createdAt: 201 },
      { status: 'D', start: T - 180, end: T - 30, note: 'Elena Dallas Run', createdAt: 202 },
    ],
    tentative: [],
    current: { status: 'OFF', since: T - 30, note: 'Elena Yard', createdAt: 203 },
    weekPlan: { ...DEFAULT_WEEK_PLAN, loads: [{ ...DEFAULT_WEEK_LOAD, id: 'e-1', label: 'Elena Austin Load', miles: 410 }] },
  };
  const marcusProf = {
    id: 'drv-marcus',
    name: 'Marcus',
    createdAt: 1732620001000,
    disclaimerAckedAt: 1732620001000,
    pin: makeFakeHash('11112222333344445555666677778888', 'aaaa1111bbbb2222'),
    recovery: [
      { qId: 'first-truck', question: 'Make of your first truck?', ...makeFakeHash('12121212121212121212121212121212', 'cccc3333dddd4444') },
      { qId: 'home-city', question: 'City of your first home terminal?', ...makeFakeHash('34343434343434343434343434343434', 'eeee5555ffff6666') },
    ],
    needsSetup: false,
    migrated: false,
    data: marcusData,
    undoRaw: JSON.stringify({ label: 'Marcus stashed undo', prev: { segments: [], current: null } }),
    simRaw: JSON.stringify({ record: { segments: marcusData.segments, current: marcusData.current } }),
    customParkedTag: extraField,
  };
  const elenaProf = {
    id: 'drv-elena',
    name: 'Elena',
    createdAt: 1732620002000,
    disclaimerAckedAt: 1732620002000,
    pin: makeFakeHash('99998888777766665555444433332222', '1234567890abcdef'),
    recovery: [
      { qId: 'first-truck', question: 'Make of your first truck?', ...makeFakeHash('56565656565656565656565656565656', 'fedcba0987654321') },
      { qId: 'home-city', question: 'City of your first home terminal?', ...makeFakeHash('78787878787878787878787878787878', 'abcdef0123456789') },
    ],
    needsSetup: false,
    migrated: false,
    data: elenaData,
    undoRaw: null,
    simRaw: null,
  };
  const topState = activeId === 'drv-marcus' ? marcusData : elenaData;
  return {
    ...topState,
    __drivers: {
      v: 1,
      activeId,
      order: ['drv-marcus', 'drv-elena'],
      profiles: {
        'drv-marcus': marcusProf,
        'drv-elena': elenaProf,
      },
      ...(stayUnlocked ? { stayUnlocked: true } : {}),
    },
  };
}

const remount = async () => {
  render(null, root);
  await sleep(15);
  render(h(App, {}), root);
  await sleep(25);
};

const res = [];
const pin = async (name, fn) => {
  try {
    const out = await fn();
    res.push([out === true ? 'PASS' : 'FAIL', name, out === true ? '' : String(out)]);
  } catch (e) {
    res.push(['FAIL', name, 'threw: ' + (e && e.message ? e.message : String(e))]);
  }
};

// Mount fresh app with empty localStorage.
render(h(App, {}), root);
await sleep(15);

/* ---- DR1: Fresh launch renders 2.5s LaunchIntro (splash -> video), zero PIN/picker UI, and SW/CSS asset contract ---- */
await pin('DR1. fresh launch: navy splash crossfades into the 2.5s muted playsinline video, zero driver picker/PIN UI, and valid CSS/SW precache for intro-3s.mp4', async () => {
  const { existsSync, readFileSync } = await import('node:fs');
  const intro0 = all((n) => n.attributes?.['data-launch-intro'] === '1')[0];
  const phase0 = intro0?.attributes?.['data-intro-phase'];
  const video = all((n) => n.localName === 'video' && n.attributes?.['data-intro-video'] === '1')[0];
  const noPicker = all((n) => n.attributes?.['data-splash-screen'] === '1' || n.attributes?.['data-add-driver'] === '1' || n.attributes?.['data-pin-pad'] === '1').length === 0;
  const hasAppChrome = all((n) => n.localName === 'nav' || n.localName === 'header').length > 0;
  video.readyState = 3;
  fire(video, 'playing');
  await sleep(20);
  const phase1 = all((n) => n.attributes?.['data-launch-intro'] === '1')[0]?.attributes?.['data-intro-phase'];
  const css = readFileSync('public/styles.css', 'utf8');
  const sw = readFileSync('public/sw.js', 'utf8');
  const html = readFileSync('public/index.html', 'utf8');
  const cssOk = /\.launch-intro\s*\{[^}]*background:\s*#06112e/.test(html)
    && /\.launch-intro-fallback[\s\S]*?url\('\.\/splash-1080x1920\.webp'\)/.test(css)
    && css.includes("url('./splash-1179x2556.webp')");
  const assetsOk = existsSync('public/intro-3s.mp4') && existsSync('public/splash-1080x1920.webp') && existsSync('public/splash-1179x2556.webp');
  const swOk = sw.includes("'./intro-3s.mp4'") && sw.includes("'./splash-1080x1920.webp'") && sw.includes("'./splash-1179x2556.webp'") && /r\.ok && sameOrigin/.test(sw);
  const videoAttrsOk = !!video
    && video.attributes?.src === './intro-3s.mp4'
    && video.attributes?.muted !== undefined
    && video.attributes?.playsInline !== undefined
    && video.attributes?.autoPlay !== undefined
    && !video.attributes?.controls;
  return (!!intro0 && phase0 === 'splash' && phase1 === 'playing' && videoAttrsOk && noPicker && !hasAppChrome && cssOk && assetsOk && swOk)
    || JSON.stringify({ phase0, phase1, videoAttrsOk, noPicker, hasAppChrome, cssOk, assetsOk, swOk });
});

/* ---- DR2 (converted): Fresh install tap-skip intro -> one-time Disclosure modal -> straight to Now (no PIN, no picker, no recovery, default "Driver") ---- */
await pin('DR2. first-run flow: tapping intro skips immediately to one-time "Before you start" disclosure; accepting lands straight on Now as "Driver" with zero PIN/recovery/picker steps', async () => {
  const intro = all((n) => n.attributes?.['data-launch-intro'] === '1')[0];
  await clickNode(intro, 30);
  const introGone = all((n) => n.attributes?.['data-launch-intro'] === '1').length === 0;
  const dlg = all((n) => n.attributes?.role === 'dialog' && n.attributes?.['aria-labelledby'] === 'disclaimer-title')[0];
  const hasNotice = !!dlg && /Clock 14 is a planning aid only\. It is not an ELD/.test(dlg.textContent);
  const noPinOrRec = all((n) => n.attributes?.['data-pin-pad'] === '1' || n.attributes?.['data-rec-q'] != null || n.attributes?.['data-reg-name'] === '1').length === 0;
  const acceptBtn = all((n) => n.localName === 'button' && /Understood/.test(n.textContent), dlg)[0];
  await clickNode(acceptBtn, 250);
  const dlgGone = all((n) => n.attributes?.role === 'dialog' && n.attributes?.['aria-labelledby'] === 'disclaimer-title').length === 0;
  const onNow = all((n) => n.localName === 'section' && /\bpage-now\b/.test(n.attributes?.class ?? '') && /\bis-active\b/.test(n.attributes?.class ?? '')).length === 1;
  const nameOk = getActiveDriverName() === 'Driver';
  const ackPersisted = JSON.parse(mem.get('hos-sandbox-v1') || '{}').disclaimerAcked === true;
  const keysOk = checkOnlyAllowedKeys();
  return (introGone && hasNotice && noPinOrRec && dlgGone && onNow && nameOk && ackPersisted && keysOk === true)
    || JSON.stringify({ introGone, hasNotice, noPinOrRec, dlgGone, onNow, nameOk, ackPersisted, keysOk });
});

/* ---- DR3 (converted): Multi-profile envelope opens directly on activeId (or first profile when activeId absent) & byte-preserves parked profile ---- */
await pin('DR3. lossless 2-profile migration: opens directly on recorded activeId (or first profile if activeId missing) and keeps parked profile byte-identical', async () => {
  const env = makeTwoProfileEnvelope({ activeId: 'drv-elena' });
  const parkedBefore = JSON.stringify(env.__drivers.profiles['drv-marcus']);
  mem.clear();
  mem.set('hos-sandbox-v1', JSON.stringify(env));
  reloadVaultFromStorage();
  await remount();
  await clickNode(all((n) => n.attributes?.['data-launch-intro'] === '1')[0], 30);
  const elenaActive = getActiveDriverId() === 'drv-elena'
    && getActiveDriverName() === 'Elena'
    && getState().segments.some((x) => x.note === 'Elena Dallas Run')
    && getState().config.cycle === '70/8'
    && all((n) => n.localName === 'nav').length === 1;
  // Mutate active profile (Elena) so persistNow writes back to storage.
  setState({ mph: 63 });
  await sleep(25);
  const storedAfter = JSON.parse(mem.get('hos-sandbox-v1') || '{}');
  const parkedAfter = JSON.stringify(storedAfter.__drivers?.profiles?.['drv-marcus']);
  const bytePreserved1 = parkedAfter === parkedBefore;

  // Now test missing/null activeId -> falls back to first profile in order (Marcus), Elena byte-preserved!
  const envNoActive = makeTwoProfileEnvelope({ activeId: null });
  const elenaBefore = JSON.stringify(envNoActive.__drivers.profiles['drv-elena']);
  mem.clear();
  mem.set('hos-sandbox-v1', JSON.stringify(envNoActive));
  reloadVaultFromStorage();
  await remount();
  await clickNode(all((n) => n.attributes?.['data-launch-intro'] === '1')[0], 30);
  const marcusFallback = getActiveDriverId() === 'drv-marcus'
    && getActiveDriverName() === 'Marcus'
    && getState().segments.some((x) => x.note === 'Marcus Run')
    && getState().config.cycle === '60/7';
  setState({ mph: 58 });
  await sleep(25);
  const storedAfter2 = JSON.parse(mem.get('hos-sandbox-v1') || '{}');
  const elenaAfter = JSON.stringify(storedAfter2.__drivers?.profiles?.['drv-elena']);
  const bytePreserved2 = elenaAfter === elenaBefore;
  return (elenaActive && bytePreserved1 && marcusFallback && bytePreserved2)
    || JSON.stringify({ elenaActive, bytePreserved1, marcusFallback, bytePreserved2 });
});

/* ---- DR4 (converted): Returning launch with persisted disclosure ack skips disclosure and lands straight on Now ---- */
await pin('DR4. returning launch (disclaimerAcked=true): intro ends naturally (splash -> video -> navy -> Now) with zero disclosure popup and zero PIN gate', async () => {
  await remount();
  const intro0 = all((n) => n.attributes?.['data-launch-intro'] === '1')[0];
  const p0 = intro0?.attributes?.['data-intro-phase'];
  const vid = all((n) => n.localName === 'video' && n.attributes?.['data-intro-video'] === '1')[0];
  vid.readyState = 3;
  fire(vid, 'playing');
  await sleep(20);
  const p1 = all((n) => n.attributes?.['data-launch-intro'] === '1')[0]?.attributes?.['data-intro-phase'];
  fire(vid, 'ended');
  await sleep(25);
  const p2 = all((n) => n.attributes?.['data-launch-intro'] === '1')[0]?.attributes?.['data-intro-phase'];
  await sleep(260);
  const introGone = all((n) => n.attributes?.['data-launch-intro'] === '1').length === 0;
  const onNow = all((n) => n.localName === 'section' && /\bpage-now\b/.test(n.attributes?.class ?? '') && /\bis-active\b/.test(n.attributes?.class ?? '')).length === 1;
  const noDisc = all((n) => n.attributes?.role === 'dialog' && n.attributes?.['aria-labelledby'] === 'disclaimer-title').length === 0;
  return (p0 === 'splash' && p1 === 'playing' && p2 === 'black-out' && introGone && onNow && noDisc)
    || JSON.stringify({ p0, p1, p2, introGone, onNow, noDisc });
});

/* ---- DR5 (converted): Settings editable Driver name (no PIN required, updates pill/exports, preserves parked profiles) ---- */
await pin('DR5. Settings editable driver name: updates profile name with zero PIN required, rejects empty name, updates Settings header pill, and byte-preserves parked profiles', async () => {
  const beforeRaw = JSON.parse(mem.get('hos-sandbox-v1') || '{}');
  const elenaBefore = JSON.stringify(beforeRaw.__drivers?.profiles?.['drv-elena']);
  setState({ tab: 'settings' });
  await sleep(40);
  const setPg = () => all((n) => n.localName === 'section' && /\bpage-settings\b/.test(n.attributes?.class ?? ''))[0];
  const card = all((n) => n.attributes?.['data-driver-settings'] === '1', setPg())[0];
  const nameIn = all((n) => n.attributes?.['data-driver-name-input'] === '1', card)[0];
  const form = all((n) => n.attributes?.['data-driver-name-form'] === '1', card)[0];
  if (!card || !nameIn || !form) return 'Settings Driver card or name input missing';

  // Blank name rejected with error and name stays Marcus.
  await setInput(nameIn, '   ');
  fire(form, 'submit');
  await sleep(25);
  const errEl = all((n) => n.attributes?.['data-driver-name-err'] === '1', setPg())[0];
  if (!errEl || getActiveDriverName() !== 'Marcus') return `blank rename should fail: err=${errEl?.textContent}, name=${getActiveDriverName()}`;

  // Valid rename succeeds immediately with NO PIN.
  await setInput(nameIn, 'Marcus J.');
  fire(form, 'submit');
  await sleep(30);
  const savedEl = all((n) => n.attributes?.['data-driver-name-saved'] === '1', setPg())[0];
  const pill = all((n) => n.attributes?.['data-settings-driver-name'] === 'Marcus J.')[0];
  const afterRaw = JSON.parse(mem.get('hos-sandbox-v1') || '{}');
  const elenaAfter = JSON.stringify(afterRaw.__drivers?.profiles?.['drv-elena']);
  const noPinInputs = all((n) => n.localName === 'input' && n.attributes?.type === 'password', setPg()).length === 0;
  return (getActiveDriverName() === 'Marcus J.' && !!savedEl && !!pill && elenaAfter === elenaBefore && noPinInputs)
    || JSON.stringify({ name: getActiveDriverName(), saved: !!savedEl, pill: !!pill, parkedIntact: elenaAfter === elenaBefore, noPinInputs });
});

/* ---- DR6 (preserved): P4(b) active-profile-only export & PDF & anonymous bug-report isolation ---- */
await pin('DR6. P4(b) export & PDF isolation: JSON export, PDF worksheet, and bug-report export contain ONLY active profile data (zero parked-profile logs, vault, PIN hashes, or recovery)', async () => {
  const marcusExportRaw = exportState(getState());
  const marcusExportObj = JSON.parse(marcusExportRaw);
  const forbidden = ['elena', 'elena rest', 'elena dallas run', '"e-1"', '__drivers', 'sha256-2048', '"salt"', '"hash"', '"recovery"', '999988887777', '111122223333'];
  const leak = forbidden.find((tok) => marcusExportRaw.toLowerCase().includes(tok));
  if (marcusExportObj.driverName !== 'Marcus J.' || !marcusExportRaw.includes('Marcus Run') || !marcusExportRaw.includes('Marcus Memphis Load') || leak) {
    return `active JSON export isolation failed: driverName=${marcusExportObj.driverName}, leak=${leak}`;
  }

  // Anonymous bug-report export (exportState(s, '')) omits driverName and leaks zero parked/vault/PIN material.
  const bugRaw = exportState(getState(), '');
  const bugObj = JSON.parse(bugRaw);
  const bugLeak = [...forbidden, 'marcus j.'].find((tok) => bugRaw.toLowerCase().includes(tok));
  if ('driverName' in bugObj || bugLeak) {
    return `anonymous bug-report export leaked: hasName=${'driverName' in bugObj}, leak=${bugLeak}`;
  }

  // downloadExport filename carries active profile slug.
  const origDoc = globalThis.document;
  const origCreate = URL.createObjectURL;
  const origRevoke = URL.revokeObjectURL;
  let dlName = '';
  try {
    globalThis.document = { ...origDoc, createElement: () => ({ href: '', download: '', click() {} }) };
    URL.createObjectURL = () => 'blob:nopin-test';
    URL.revokeObjectURL = () => {};
    dlName = downloadExport(getState());
  } finally {
    globalThis.document = origDoc;
    URL.createObjectURL = origCreate;
    URL.revokeObjectURL = origRevoke;
  }
  if (!/^clock14-marcus-j-\d{4}-\d{2}-\d{2}\.json$/.test(dlName)) {
    return `downloadExport filename did not carry driver slug: ${dlName}`;
  }

  // PDF LogSummaryReport carries active name and zero parked/vault material.
  setPrintReport({ days: 7, generatedAt: Math.floor(Tms / 60000), generatedAtMs: Tms });
  await sleep(30);
  const reportEl = all((n) => /\bprint-report\b/.test(n.attributes?.class ?? ''))[0];
  const repTxt = reportEl?.textContent ?? '';
  setPrintReport(null);
  await sleep(20);
  if (!repTxt.includes('Marcus J.') || repTxt.toLowerCase().includes('elena') || repTxt.includes('sha256-2048')) {
    return `PDF report leaked or omitted active driver name: ${repTxt.slice(0, 160)}`;
  }
  return true;
});

/* ---- DR7 (converted): Active profile stashed undoRaw & simRaw restore cleanly on boot while parked profile stashes stay byte-preserved ---- */
await pin('DR7. stashed undo & sim quarantine restoration: active profile stashed undoRaw/simRaw restore on cold boot when live keys were cleared, and parked profile stashes stay byte-identical', async () => {
  const T = Math.floor(Tms / 60000);
  const env = makeTwoProfileEnvelope({ activeId: 'drv-marcus' });
  env.__drivers.profiles['drv-marcus'].data.nowOverride = T + 60;
  env.nowOverride = T + 60;
  const elenaBefore = JSON.stringify(env.__drivers.profiles['drv-elena']);
  mem.clear();
  mem.set('hos-sandbox-v1', JSON.stringify(env));
  // Live keys absent (as if upgrading from a locked drivers1 session).
  reloadVaultFromStorage();
  const restoredUndo = mem.get('hos-sandbox-undo-v1');
  const restoredSim = mem.get(SIM_KEY);
  const undoOk = !!restoredUndo && restoredUndo.includes('Marcus stashed undo');
  const simOk = !!restoredSim && restoredSim.includes('Marcus Run');
  const elenaAfter = JSON.stringify(JSON.parse(mem.get('hos-sandbox-v1') || '{}').__drivers?.profiles?.['drv-elena']);
  return (undoOk && simOk && elenaAfter === elenaBefore)
    || JSON.stringify({ undoOk, simOk, parkedIntact: elenaAfter === elenaBefore });
});

/* ---- DR8 (converted): Intro video error -> graceful splash-art fallback -> black-out -> Now; hard safety timeout never stalls ---- */
await pin('DR8. intro safety: video error falls back to splash art and lands on Now; hard timeout (3.0s, +500ms margin over 2.5s intro) guarantees Now even when video stalls silently', async () => {
  const env = makeTwoProfileEnvelope({ activeId: 'drv-elena' });
  mem.clear();
  mem.set('hos-sandbox-v1', JSON.stringify(env));
  reloadVaultFromStorage();
  await remount();
  const vid = all((n) => n.localName === 'video' && n.attributes?.['data-intro-video'] === '1')[0];
  fire(vid, 'error');
  await sleep(30);
  const fbPhase = all((n) => n.attributes?.['data-launch-intro'] === '1')[0]?.attributes?.['data-intro-phase'];
  const hasFallbackEl = all((n) => n.attributes?.['data-intro-fallback'] === '1').length === 1;
  const noVideoEl = all((n) => n.localName === 'video').length === 0;
  // Wait through fallback hold (900ms) + fade-out (220ms) -> lands on Now!
  await sleep(1250);
  const landedAfterFallback = all((n) => n.attributes?.['data-launch-intro'] === '1').length === 0
    && all((n) => n.localName === 'section' && /\bpage-now\b/.test(n.attributes?.class ?? '') && /\bis-active\b/.test(n.attributes?.class ?? '')).length === 1;
  return (fbPhase === 'fallback' && hasFallbackEl && noVideoEl && landedAfterFallback
    && A.INTRO_DURATION_MS === 2500 && A.INTRO_FADE_OUT_START_MS === 2280 && A.INTRO_HARD_TIMEOUT_MS === 3000)
    || JSON.stringify({
      fbPhase, hasFallbackEl, noVideoEl, landedAfterFallback,
      duration: A.INTRO_DURATION_MS, fadeOutStart: A.INTRO_FADE_OUT_START_MS, hardTimeout: A.INTRO_HARD_TIMEOUT_MS,
    });
});

/* ---- DR9 (converted): Keyboard skip (Enter/Space/Escape) & prefers-reduced-motion never plays video ---- */
await pin('DR9. intro keyboard skip & prefers-reduced-motion: Escape skips immediately, and reduced motion never mounts video and lands straight on Now', async () => {
  await remount();
  const intro = all((n) => n.attributes?.['data-launch-intro'] === '1')[0];
  fire(intro, 'keydown', { key: 'Escape' });
  await sleep(25);
  const escSkipped = all((n) => n.attributes?.['data-launch-intro'] === '1').length === 0
    && all((n) => n.localName === 'nav').length === 1;

  // Emulate prefers-reduced-motion: reduce -> zero <video>, lands straight on Now.
  globalThis.__reducedMotion = true;
  try {
    await remount();
    const zeroIntro = all((n) => n.attributes?.['data-launch-intro'] === '1').length === 0;
    const zeroVideo = all((n) => n.localName === 'video').length === 0;
    const onNow = all((n) => n.localName === 'section' && /\bpage-now\b/.test(n.attributes?.class ?? '') && /\bis-active\b/.test(n.attributes?.class ?? '')).length === 1;
    return (escSkipped && zeroIntro && zeroVideo && onNow)
      || JSON.stringify({ escSkipped, zeroIntro, zeroVideo, onNow });
  } finally {
    globalThis.__reducedMotion = false;
  }
});

/* ---- DR10 (converted): Legacy single-driver migration (pre-drivers1, disclaimerAcked=true) loads directly with 100% data + undo intact ---- */
await pin('DR10. legacy single-driver migration: pre-drivers1 save opens directly with zero data loss, legacy undo preserved, default name "Driver", no setup wizard, and zero new keys', async () => {
  const T = Math.floor(Tms / 60000);
  const legacySave = {
    segments: [
      { status: 'OFF', start: T - 720, end: T - 120, note: 'Legacy Rest', createdAt: 10 },
      { status: 'D', start: T - 120, end: T - 20, note: 'Legacy Drive', createdAt: 11 },
    ],
    tentative: [{ status: 'SB', start: T + 60, end: T + 480, note: 'Legacy Split', createdAt: 12 }],
    current: { status: 'ON', since: T - 20, note: 'Legacy Dock', createdAt: 13 },
    config: { cycle: '60/7', dayStartHour: 4, dayStartMinute: 30, timeZone: 'America/Denver', shortHaul: false, adverseShifts: [], sixteenHourShifts: [] },
    dayCloses: [{ dayStart: T - 1440, at: T - 900 }],
    disclaimerAcked: true,
    tzChosen: true,
    historyAcknowledged: true,
  };
  const snapNow = { segments: legacySave.segments, tentative: legacySave.tentative, current: legacySave.current, historyAcknowledged: true, dayCloses: legacySave.dayCloses };
  const legacyUndo = JSON.stringify({
    label: 'Deleted 1h Off Duty',
    before: { ...snapNow, segments: [...legacySave.segments, { status: 'OFF', start: T - 780, end: T - 720, createdAt: 9 }] },
    after: snapNow,
  });
  mem.clear();
  mem.set('hos-sandbox-v1', JSON.stringify(legacySave));
  mem.set('hos-sandbox-undo-v1', legacyUndo);
  reloadVaultFromStorage();
  await remount();
  await clickNode(all((n) => n.attributes?.['data-launch-intro'] === '1')[0], 30);
  const st = getState();
  const noDisc = all((n) => n.attributes?.role === 'dialog' && n.attributes?.['aria-labelledby'] === 'disclaimer-title').length === 0;
  const intact = getActiveDriverName() === 'Driver'
    && st.segments.length === 2
    && st.segments[1].note === 'Legacy Drive'
    && st.tentative.length === 1
    && st.current?.status === 'ON'
    && st.config.cycle === '60/7'
    && st.config.dayStartHour === 4
    && st.config.dayStartMinute === 30
    && st.config.timeZone === 'America/Denver'
    && st.dayCloses.length === 1
    && currentUndo()?.label === 'Deleted 1h Off Duty'
    && noDisc;
  const keysOk = checkOnlyAllowedKeys();
  return (intact && keysOk === true) || JSON.stringify({ intact, keysOk, active: getActiveDriverName(), segs: st.segments.length, undo: currentUndo()?.label, noDisc });
});

/* ---- DR11 (converted): Legacy save with disclaimerAcked=false shows one-time disclosure after intro (no PIN/name wizard) ---- */
await pin('DR11. legacy migration with disclaimerAcked=false: intro -> one-time disclosure modal -> Now with legacy logs preserved and zero PIN gate', async () => {
  const T = Math.floor(Tms / 60000);
  mem.clear();
  mem.set('hos-sandbox-v1', JSON.stringify({
    segments: [{ status: 'OFF', start: T - 600, end: T - 60, note: 'PreAck Rest', createdAt: 1 }],
    tentative: [],
    current: { status: 'ON', since: T - 60, createdAt: 2 },
    disclaimerAcked: false,
  }));
  reloadVaultFromStorage();
  await remount();
  await clickNode(all((n) => n.attributes?.['data-launch-intro'] === '1')[0], 30);
  const dlg = all((n) => n.attributes?.role === 'dialog' && n.attributes?.['aria-labelledby'] === 'disclaimer-title')[0];
  if (!dlg) return 'disclosure modal did not appear for legacy disclaimerAcked=false';
  await clickNode(all((n) => n.localName === 'button' && /Understood/.test(n.textContent), dlg)[0], 250);
  const st = getState();
  return (st.disclaimerAcked === true && st.segments.length === 1 && st.segments[0].note === 'PreAck Rest' && all((n) => n.attributes?.role === 'dialog').length === 0)
    || JSON.stringify({ ack: st.disclaimerAcked, segs: st.segments.length });
});

/* ---- DR12 (converted): Removed PIN / stayUnlocked / Switch / Add-driver UI absent; old stayUnlocked vault field cleaned safely ---- */
await pin('DR12. clean removal: no stayUnlocked toggle, no Switch driver, no Change PIN, no Recovery, no Add driver, no Remove driver anywhere; legacy stayUnlocked=true on disk handled cleanly', async () => {
  const env = makeTwoProfileEnvelope({ activeId: 'drv-elena', stayUnlocked: true });
  const marcusBefore = JSON.stringify(env.__drivers.profiles['drv-marcus']);
  mem.clear();
  mem.set('hos-sandbox-v1', JSON.stringify(env));
  reloadVaultFromStorage();
  setIntroBypassForTest(true);
  await remount();
  setState({ tab: 'now' });
  await sleep(30);
  const nowBad = all((n) =>
    n.attributes?.['data-driver-strip'] === '1'
    || n.attributes?.['data-switch-driver'] === '1'
    || n.attributes?.['data-add-driver'] === '1',
  );
  setState({ tab: 'settings' });
  await sleep(30);
  const setPg = all((n) => n.localName === 'section' && /\bpage-settings\b/.test(n.attributes?.class ?? ''))[0];
  const setText = setPg?.textContent ?? '';
  const setBad = all((n) =>
    n.attributes?.['data-stay-unlocked-toggle'] === '1'
    || n.attributes?.['data-switch-driver'] === '1'
    || n.attributes?.['data-change-pin-btn'] === '1'
    || n.attributes?.['data-add-driver'] === '1',
    setPg,
  );
  const forbiddenCopy = /Stay unlocked|Switch driver|Change PIN|Update recovery questions|Remove this driver|Add a driver/i.test(setText);
  const stored = JSON.parse(mem.get('hos-sandbox-v1') || '{}');
  const stayStripped = !('stayUnlocked' in (stored.__drivers || {}));
  const marcusIntact = JSON.stringify(stored.__drivers?.profiles?.['drv-marcus']) === marcusBefore;
  return (nowBad.length === 0 && setBad.length === 0 && !forbiddenCopy && stayStripped && marcusIntact)
    || JSON.stringify({ nowBad: nowBad.length, setBad: setBad.length, forbiddenCopy, stayStripped, marcusIntact });
});

/* ---- DR13: Receptionfix Scope 2 (eldpatch Item 1 updated) — ELD screenshot refresh CTA (fresh & active), staleness chip ABSENT, and Plan inline clock overrides ---- */
await pin('DR13. receptionfix Scope 2 + eldpatch Item 1: Refresh from ELD screenshot on Now (fresh & active), staleness chip absent in all states while lastEldCheckAt & drift CTA work, and Plan inline overrides', async () => {
  const T = Math.floor(Tms / 60000);
  if (typeof A.eldStalenessInfo !== 'undefined') return 'dead helper eldStalenessInfo should be removed';
  setState({ tab: 'now', segments: [], tentative: [], current: null, seededAt: null, lastEldCheckAt: null, nowOverride: T });
  await sleep(40);
  const nowPg = () => all((n) => n.localName === 'section' && /\bpage-now\b/.test(n.attributes?.class ?? ''))[0];
  const staleChips = () => all((n) => n.attributes?.['data-eld-staleness'] != null, nowPg());
  const shotFresh = all((n) => n.attributes?.['data-eld-screenshot-btn'] === '1', nowPg())[0];
  if (!shotFresh || !/Refresh from ELD screenshot/.test(shotFresh.textContent)) return 'missing Refresh from ELD screenshot in fresh state';
  if (staleChips().length !== 0) return `staleness chip must be absent in fresh state, found: ${staleChips().map((n) => n.textContent).join(', ')}`;

  await clickNode(shotFresh);
  const chooseShot = all((n) => n.attributes?.['data-eld-choose-shot'] === '1')[0];
  const fileIn = all((n) => n.localName === 'input' && n.attributes?.type === 'file' && n.attributes?.accept === 'image/*')[0];
  if (!chooseShot || !fileIn) return 'Refresh from ELD screenshot did not launch existing eldocr QuickStartSheet';
  A.openSheet(null);
  await sleep(30);

  const seed = S.applyEldSeed(getState(), { driveLeft: 480, windowLeft: 600, breakDueIn: 300, cycleLeft: 3000 }, T);
  setState(seed.patch);
  await sleep(40);
  if (getState().lastEldCheckAt !== T) return `applyEldSeed did not stamp lastEldCheckAt: ${getState().lastEldCheckAt}`;
  const shotActive = all((n) => n.attributes?.['data-eld-screenshot-btn'] === '1', nowPg())[0];
  if (!shotActive) return 'missing Refresh from ELD screenshot CTA in active state';
  if (staleChips().length !== 0) return 'staleness chip rendered in freshly-seeded state';

  for (const offset of [360, 24 * 60, 312 * 60]) {
    setState({ nowOverride: T + offset });
    await sleep(25);
    if (staleChips().length !== 0) return `staleness chip rendered at +${offset}m`;
  }
  setState({ nowOverride: T + 360 });
  await sleep(30);

  const shotPop = all((n) => n.attributes?.['data-eld-screenshot-btn'] === '1', nowPg())[0];
  await clickNode(shotPop);
  await sleep(30);
  const driftTitle = all((n) => n.localName === 'h2' && /Check against my ELD/.test(n.textContent))[0];
  const driftShotWrap = all((n) => n.attributes?.['data-drift-sheet'] === '1' && n.attributes?.['data-drift-shot-mode'] === '1')[0];
  if (!driftTitle || !driftShotWrap) return 'tapping Refresh CTA on active log did not open DriftSheet in screenshot mode';
  A.openSheet(null);
  await sleep(30);

  const segsBefore = JSON.stringify(getState().segments);
  A.openMilesPlanner(true);
  setState({ tab: 'plan' });
  await sleep(40);
  const toggleMiles = all((n) => n.attributes?.['data-clock-override-toggle'] === 'miles')[0];
  if (!toggleMiles) return 'MilesTab missing inline clock override';
  await clickNode(toggleMiles);
  const cycH = all((n) => n.attributes?.['data-co-h'] === 'cycleLeft')[0];
  const cycM = all((n) => n.attributes?.['data-co-m'] === 'cycleLeft')[0];
  await setInput(cycH, '10');
  await setInput(cycM, '0');
  fire(all((n) => n.attributes?.['data-clock-override-form'] === 'miles')[0], 'submit');
  await sleep(40);
  const activeBar = all((n) => n.attributes?.['data-clock-override'] === 'miles' && n.attributes?.['data-clock-override-active'] === '1')[0];
  const segsAfter = JSON.stringify(getState().segments);
  A.openMilesPlanner(false);
  if (!activeBar || segsBefore !== segsAfter) return 'inline clock override failed or mutated live log';
  return true;
});

/* ---- DR14: Receptionfix Scope 3 & Scope 4 — worksheet PDF, Log scratchpad, Email bug report, Scope line, persist(), backup nudge, iOS warning ---- */
await pin('DR14. receptionfix Scopes 3 & 4: worksheet PDF rename/header/filename, Log scratchpad, Email bug report, About scope line, persist(), backup nudge, iOS Safari warning', async () => {
  const T = Math.floor(Tms / 60000);
  setState({ tab: 'log', nowOverride: T, lastExportAt: null, exportNudgeDismissedAt: null });
  await sleep(40);
  const logPg = all((n) => n.localName === 'section' && /\bpage-log\b/.test(n.attributes?.class ?? ''))[0];
  const scratch = all((n) => n.attributes?.['data-log-scratchpad'] === '1', logPg)[0];
  if (!scratch || scratch.textContent.trim() !== 'Planning scratchpad — your ELD is the record.') {
    return `missing or wrong Log scratchpad line: ${scratch?.textContent}`;
  }

  setState({ tab: 'settings' });
  await sleep(40);
  const setPg = all((n) => n.localName === 'section' && /\bpage-settings\b/.test(n.attributes?.class ?? ''))[0];
  const emailBtn = all((n) => n.localName === 'a' && n.attributes?.['data-bug-email'] === '1', setPg)[0];
  const href = emailBtn?.attributes?.href ?? '';
  const emailOk = !!emailBtn
    && emailBtn.textContent.trim() === 'Email a bug report'
    && href.startsWith('mailto:clock14appsupport@gmail.com?')
    && href.includes('subject=Clock%2014%20bug%20report')
    && decodeURIComponent(href).includes('Build:')
    && decodeURIComponent(href).includes('Theme:')
    && decodeURIComponent(href).includes('Clocks:');
  if (!emailOk) return `email bug report link invalid: ${href}`;

  const termsEl = all((n) => n.attributes?.['data-terms-of-use'] === '1', setPg)[0];
  const oldScopeEl = all((n) => n.attributes?.['data-scope-line'] === '1', setPg)[0];
  const scopeOk = !!termsEl && !oldScopeEl && termsEl.textContent.includes('Scope: US interstate property-carrying drivers under federal HOS rules only. Canada, Alaska, Hawaii, oilfield, and passenger-carrying rules are not covered, and state intrastate rules can differ.');
  if (!scopeOk) return `wrong About Terms/scope block: terms=${!!termsEl} oldScope=${!!oldScopeEl}`;

  const pdfBtn = all((n) => n.localName === 'button' && /\bpdf-btn\b/.test(n.attributes?.class ?? ''), setPg)[0];
  if (pdfBtn?.textContent.trim() !== 'Planning worksheet (PDF)') return `PDF button not renamed: ${pdfBtn?.textContent}`;
  const fn = A.worksheetFilename('Alex', new Date(2026, 10, 26, 10, 0).getTime());
  if (fn !== 'clock14-worksheet-alex-20261126.pdf') return `wrong worksheet filename: ${fn}`;
  if (A.PDF_DISCLAIMER !== 'PERSONAL HOS PLANNING WORKSHEET — NOT A LEGAL RODS / NOT AN ELD') return `wrong worksheet header: ${A.PDF_DISCLAIMER}`;

  const nudge0 = all((n) => n.attributes?.['data-backup-nudge'] === '1', setPg)[0];
  if (!nudge0 || !/Back up your clocks — save a copy somewhere safe\./.test(nudge0.textContent)) return 'backup nudge missing with data + no export';
  await clickNode(all((n) => n.attributes?.['data-backup-nudge-dismiss'] === '1', setPg)[0]);
  await sleep(30);
  if (all((n) => n.attributes?.['data-backup-nudge'] === '1', setPg).length !== 0) return 'backup nudge did not dismiss';
  if (A.shouldShowBackupNudge(getState(), T + 29 * 1440)) return 'backup nudge reappeared before 30 days';
  if (!A.shouldShowBackupNudge(getState(), T + 30 * 1440)) return 'backup nudge did not reappear after 30 days';
  const origDoc = globalThis.document;
  const origCreate = URL.createObjectURL;
  const origRevoke = URL.revokeObjectURL;
  try {
    globalThis.document = { ...origDoc, createElement: () => ({ href: '', download: '', click() {} }) };
    URL.createObjectURL = () => 'blob:test';
    URL.revokeObjectURL = () => {};
    A.downloadExport(getState());
  } finally {
    globalThis.document = origDoc;
    URL.createObjectURL = origCreate;
    URL.revokeObjectURL = origRevoke;
  }
  if (A.shouldShowBackupNudge(getState(), T + 29 * 1440)) return 'backup nudge did not clear after export';
  if (!A.shouldShowBackupNudge(getState(), T + 30 * 1440)) return 'backup nudge did not reappear 30 days after export';

  let persistCalls = 0;
  const origNav = globalThis.navigator;
  A.resetPersistentStorageGuardForTest();
  Object.defineProperty(globalThis, 'navigator', {
    value: { ...origNav, storage: { persist: () => { persistCalls++; return Promise.resolve(true); } } },
    configurable: true, writable: true,
  });
  A.requestPersistentStorage();
  A.resetPersistentStorageGuardForTest();
  Object.defineProperty(globalThis, 'navigator', { value: { userAgent: 'no-storage' }, configurable: true, writable: true });
  A.requestPersistentStorage();
  Object.defineProperty(globalThis, 'navigator', { value: origNav, configurable: true, writable: true });
  if (persistCalls !== 1) return `expected persist() called once, got ${persistCalls}`;

  const iosUa = 'Mozilla/5.0 (iPhone; CPU iPhone OS 18_0 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/18.0 Mobile/15E148 Safari/604.1';
  const detBrowser = A.isIosSafariNonStandalone({ userAgent: iosUa, standalone: false }, { matchMedia: () => ({ matches: false }) });
  const detStandalone = A.isIosSafariNonStandalone({ userAgent: iosUa, standalone: true }, { matchMedia: () => ({ matches: true }) });
  const detChrome = A.isIosSafariNonStandalone({ userAgent: iosUa.replace('Version/18.0', 'CriOS/120.0'), standalone: false }, { matchMedia: () => ({ matches: false }) });
  if (!detBrowser || detStandalone || detChrome) return `iOS detection wrong: ${JSON.stringify({ detBrowser, detStandalone, detChrome })}`;
  Object.defineProperty(globalThis, 'navigator', { value: { userAgent: iosUa, standalone: false, vibrate: () => false }, configurable: true, writable: true });
  setState({ tab: 'now', iosInstallNoteDismissed: false });
  await sleep(40);
  const iosNote = all((n) => n.attributes?.['data-ios-install-note'] === '1')[0];
  if (!iosNote || !/Add Clock 14 to your Home Screen — Safari can erase web-app data after about a week\./.test(iosNote.textContent)) {
    Object.defineProperty(globalThis, 'navigator', { value: origNav, configurable: true, writable: true });
    return `iOS warning missing on Now: ${iosNote?.textContent}`;
  }
  await clickNode(all((n) => n.attributes?.['data-ios-install-dismiss'] === '1')[0]);
  await sleep(30);
  const iosGone = all((n) => n.attributes?.['data-ios-install-note'] === '1').length === 0 && A.getIosInstallNoteDismissed();
  Object.defineProperty(globalThis, 'navigator', { value: origNav, configurable: true, writable: true });
  if (!iosGone) return 'iOS warning did not persist dismissal';

  setState({ tab: 'now', nowOverride: T, lastEldCheckAt: T });
  await sleep(30);
  const impPatch = S.applyImportedState(getState(), { segments: [{ status: 'OFF', start: T - 600, end: T, createdAt: 1 }] });
  if (impPatch.lastEldCheckAt !== null) return `applyImportedState must clear lastEldCheckAt, got: ${impPatch.lastEldCheckAt}`;
  setState(impPatch);
  await sleep(40);
  const nowPg2 = all((n) => n.localName === 'section' && /\bpage-now\b/.test(n.attributes?.class ?? ''))[0];
  const staleAfterImp = all((n) => n.attributes?.['data-eld-staleness'] != null, nowPg2);
  if (staleAfterImp.length !== 0) return 'imported log unexpectedly rendered staleness chip';
  return true;
});

/* ---- DR15 (B1): Non-destructive ELD screenshot flow on populated log, override form clean, forced reseed confirm + Undo ---- */
await pin('DR15. B1: populated log Now screenshot CTA routes to DriftSheet (prefilled, log byte-unchanged), override has no reseed button, forced reseed confirms & Undo restores all rows', async () => {
  const T = Math.floor(Tms / 60000);
  const segs18 = [];
  for (let d = 6; d >= 1; d--) {
    const day0 = T - d * 1440;
    segs18.push(
      { status: 'OFF', start: day0, end: day0 + 600, note: `Rest D${d}`, createdAt: d * 10 + 1 },
      { status: 'D', start: day0 + 600, end: day0 + 900, note: `Drive D${d}`, createdAt: d * 10 + 2 },
      { status: 'ON', start: day0 + 900, end: day0 + 960, note: `Dock D${d}`, createdAt: d * 10 + 3 },
    );
  }
  const origCurrent = { status: 'OFF', since: T - 120, createdAt: 999 };
  setState({ tab: 'now', segments: segs18, tentative: [], current: origCurrent, seededAt: null, lastEldCheckAt: null, nowOverride: T });
  await sleep(40);
  const logSnapBefore = JSON.stringify({ segments: getState().segments, tentative: getState().tentative, current: getState().current });

  const nowPg = all((n) => n.localName === 'section' && /\bpage-now\b/.test(n.attributes?.class ?? ''))[0];
  const shotCta = all((n) => n.attributes?.['data-eld-screenshot-btn'] === '1', nowPg)[0];
  if (!shotCta) return 'missing Refresh from ELD screenshot CTA on populated Now';
  await clickNode(shotCta);
  await sleep(40);
  if (A.currentSheet()?.kind !== 'drift') return `populated Now CTA should open drift sheet, got: ${JSON.stringify(A.currentSheet())}`;
  const driftWrap = all((n) => n.attributes?.['data-drift-sheet'] === '1' && n.attributes?.['data-drift-shot-mode'] === '1')[0];
  if (!driftWrap) return 'DriftSheet did not open in screenshot mode';

  const fakeWords = [
    { text: 'Drive', confidence: 96, bbox: { x0: 10, y0: 10, x1: 80, y1: 30 } },
    { text: '11:00', confidence: 96, bbox: { x0: 100, y0: 10, x1: 160, y1: 30 } },
  ];
  A.setEldOcrOverrideForTest(async () => ({ auto: fakeWords, sparse: fakeWords }));
  try {
    const fileIn = all((n) => n.localName === 'input' && n.attributes?.type === 'file', driftWrap)[0];
    if (!fileIn) return 'DriftSheet screenshot mode missing file input';
    fileIn.files = [{}];
    fire(fileIn, 'change');
    await sleep(60);
    const hIn = all((n) => n.attributes?.['data-drift-h'] === '1')[0];
    const mIn = all((n) => n.attributes?.['data-drift-m'] === '1')[0];
    const hVal = hIn?.attributes?.value ?? hIn?.value;
    const mVal = mIn?.attributes?.value ?? mIn?.value;
    if (String(hVal) !== '11' || String(mVal) !== '0') {
      return `OCR did not prefill DriftSheet drive-left boxes: h=${hVal}, m=${mVal}`;
    }
    const cmpBtn = all((n) => n.attributes?.['data-drift-compare'] === '1')[0];
    await clickNode(cmpBtn);
    await sleep(40);
    const logSnapAfterCompare = JSON.stringify({ segments: getState().segments, tentative: getState().tentative, current: getState().current });
    if (logSnapAfterCompare !== logSnapBefore) return 'DriftSheet screenshot compare mutated populated log!';
    if (getState().lastEldCheckAt !== T) return `DriftSheet compare did not stamp lastEldCheckAt: ${getState().lastEldCheckAt}`;

    A.openSheet(null);
    await sleep(40);
    A.setEldOcrOverrideForTest(async () => { throw new Error('unreadable'); });
    await clickNode(shotCta);
    await sleep(40);
    const driftWrap2 = all((n) => n.attributes?.['data-drift-sheet'] === '1' && n.attributes?.['data-drift-shot-mode'] === '1')[0];
    const fileIn2 = all((n) => n.localName === 'input' && n.attributes?.type === 'file', driftWrap2)[0];
    fileIn2.files = [{}];
    fire(fileIn2, 'change');
    await sleep(60);
    const shotErr = all((n) => n.attributes?.['data-drift-shot-err'] === '1')[0];
    const cmpBtn2 = all((n) => n.attributes?.['data-drift-compare'] === '1')[0];
    if (!shotErr || !cmpBtn2 || A.currentSheet()?.kind !== 'drift') {
      return `OCR failure did not land in DriftSheet for manual entry: err=${shotErr?.textContent}`;
    }
    if (JSON.stringify({ segments: getState().segments, tentative: getState().tentative, current: getState().current }) !== logSnapBefore) {
      return 'OCR failure mutated populated log';
    }
  } finally {
    A.setEldOcrOverrideForTest(null);
    A.openSheet(null);
    await sleep(40);
  }

  A.openMilesPlanner(true);
  setState({ tab: 'plan' });
  await sleep(40);
  await clickNode(all((n) => n.attributes?.['data-clock-override-toggle'] === 'miles')[0]);
  await sleep(30);
  const coForm = all((n) => n.attributes?.['data-clock-override-form'] === 'miles')[0];
  const badCoBtns = all((n) => n.localName === 'button' && /Refresh|screenshot|reseed/i.test(n.textContent), coForm);
  A.openMilesPlanner(false);
  await sleep(30);
  if (badCoBtns.length > 0) return `InlineClockOverride still contains reseed/refresh button: ${badCoBtns.map((b) => b.textContent).join(', ')}`;

  setState({ tab: 'now' });
  await sleep(30);
  A.openSheet({ kind: 'quickstart' });
  await sleep(40);
  const setClocksBtn = all((n) => n.localName === 'button' && /Set my clocks/.test(n.textContent))[0];
  if (!setClocksBtn) return 'missing Set my clocks button in QuickStartSheet';
  await clickNode(setClocksBtn);
  await sleep(40);
  if (getState().segments.length !== 18) return `QuickStartSheet replaced log without confirmation (rows=${getState().segments.length})`;
  const replaceBox = all((n) => n.attributes?.['data-qs-replace-confirm'] === '1')[0];
  if (!replaceBox || !/This replaces your 18 logged rows/.test(replaceBox.textContent)) {
    return `missing explicit row-count confirmation: ${replaceBox?.textContent ?? 'none'}`;
  }
  await clickNode(all((n) => n.attributes?.['data-qs-replace-cancel'] === '1')[0]);
  await sleep(30);
  if (getState().segments.length !== 18) return 'Keep my log did not preserve rows';

  await clickNode(all((n) => n.localName === 'button' && /Set my clocks/.test(n.textContent))[0]);
  await sleep(30);
  await clickNode(all((n) => n.attributes?.['data-qs-replace-proceed'] === '1')[0]);
  await sleep(40);
  if (!currentUndo() || !/Replaced log from ELD clocks/.test(currentUndo().label)) {
    return `reseed did not arm undoable(): ${JSON.stringify(currentUndo())}`;
  }
  const offBtn = all((n) => n.localName === 'button' && /Off Duty/.test(n.textContent) && n.parentNode?.attributes?.class === 'big-status')[0];
  if (!offBtn) return 'missing status button on QuickStartSheet done screen';
  await clickNode(offBtn);
  await sleep(40);
  if (!currentUndo()) return 'picking status after reseed cleared the reseed Undo!';
  const undone = A.undoLast();
  await sleep(30);
  const logSnapAfterUndo = JSON.stringify({ segments: getState().segments, tentative: getState().tentative, current: getState().current });
  if (!undone || logSnapAfterUndo !== logSnapBefore) {
    return `Undo did not restore all 18 prior rows: undone=${undone}, rows=${getState().segments.length}`;
  }
  return true;
});

/* ---- DR16 (converted): Parked profile stays byte-identical across active edits, rename, eraseAll(), and cold reload ---- */
await pin('DR16. lossless multi-profile durability: parked profile stays byte-identical across active status edits, Settings rename, eraseAll(), and cold reload', async () => {
  const env = makeTwoProfileEnvelope({ activeId: 'drv-elena' });
  const parkedBefore = JSON.stringify(env.__drivers.profiles['drv-marcus']);
  mem.clear();
  mem.set('hos-sandbox-v1', JSON.stringify(env));
  reloadVaultFromStorage();
  setState({ tab: 'now', mph: 62 });
  renameActiveDriver('Elena R.');
  A.eraseAll();
  reloadVaultFromStorage();
  const afterEnv = JSON.parse(mem.get('hos-sandbox-v1') || '{}');
  const parkedAfter = JSON.stringify(afterEnv.__drivers?.profiles?.['drv-marcus']);
  const keysOk = checkOnlyAllowedKeys();
  if (parkedAfter !== parkedBefore) return 'parked profile mutated across active edits / rename / eraseAll';
  if (getActiveDriverName() !== 'Elena R.' || getState().segments.length !== 0) return 'active profile rename or eraseAll did not persist';
  if (keysOk !== true) return keysOk;
  return true;
});

/* ---- DR17 (N1): Split tool disables "Put plan on log" while custom clocks are active ---- */
await pin('DR17. N1: SplitTab disables "Put plan on log as what-if" with plain note while custom clocks are active, and re-enables when cleared', async () => {
  const T = Math.floor(Tms / 60000);
  setState({
    tab: 'split',
    nowOverride: T,
    segments: [{ status: 'OFF', start: T - 600, end: T - 180, createdAt: 1 }, { status: 'D', start: T - 180, end: T, createdAt: 2 }],
    tentative: [],
    current: { status: 'ON', since: T, createdAt: 3 },
  });
  await sleep(50);
  const splitBtn = () => all((n) => n.attributes?.['data-split-commit'] === '1')[0];
  const isDisabled = (el) => Boolean(el && (el.disabled === true || el.hasAttribute?.('disabled')));
  const noteEl = () => all((n) => n.attributes?.['data-split-override-note'] === '1')[0];
  if (!splitBtn() || isDisabled(splitBtn())) return `Split commit button should be enabled without override (found=${!!splitBtn()}, disabled=${isDisabled(splitBtn())})`;
  if (noteEl()) return 'override note should not show when custom clocks are off';

  await clickNode(all((n) => n.attributes?.['data-clock-override-toggle'] === 'split')[0]);
  await sleep(30);
  const dH = all((n) => n.attributes?.['data-co-h'] === 'driveLeft')[0];
  await setInput(dH, '5');
  fire(all((n) => n.attributes?.['data-clock-override-form'] === 'split')[0], 'submit');
  await sleep(40);
  if (!isDisabled(splitBtn())) return 'Split commit button MUST be disabled while custom clocks are active';
  if (!noteEl() || !/Custom clocks are on/.test(noteEl().textContent)) {
    return `missing plain override note in SplitTab: ${noteEl()?.textContent ?? 'none'}`;
  }
  if (getState().tentative.length !== 0) return 'SplitTab wrote tentative rows while custom clocks active';

  await clickNode(all((n) => n.attributes?.['data-clock-override-clear'] === 'split')[0]);
  await sleep(40);
  if (isDisabled(splitBtn()) || noteEl()) return `Split commit did not re-enable after clearing custom clocks (disabled=${isDisabled(splitBtn())}, note=${!!noteEl()})`;
  return true;
});

/* ---- DR18 (eldpatch Item 2): Pick-your-ELD offline help flow in both Refresh entry points ---- */
await pin('DR18. eldpatch Item 2: ELD help affordance in QuickStartSheet & DriftSheet screenshot flows, 31 documented + 4 undocumented + generic entry, split-screen clocks note, no-phone-graph honest note, generic 3-step, zero persistence/external links', async () => {
  const T = Math.floor(Tms / 60000);
  const keysBefore = Object.keys(localStorage).sort().join(',');

  setState({ tab: 'now', segments: [], tentative: [], current: null, seededAt: null, lastEldCheckAt: null, nowOverride: T });
  await sleep(40);
  const nowPg = () => all((n) => n.localName === 'section' && /\bpage-now\b/.test(n.attributes?.class ?? ''))[0];
  await clickNode(all((n) => n.attributes?.['data-eld-screenshot-btn'] === '1', nowPg())[0]);
  await sleep(40);
  const qsHelpBtn = all((n) => n.attributes?.['data-eld-help-btn'] === '1')[0];
  if (!qsHelpBtn || !/Need help finding your log screen\?/.test(qsHelpBtn.textContent)) {
    return `QuickStartSheet missing ELD help affordance: ${qsHelpBtn?.textContent}`;
  }
  await clickNode(qsHelpBtn);
  await sleep(30);
  const picker1 = all((n) => n.attributes?.['data-eld-guide-picker'] === '1')[0];
  if (!picker1) return 'QuickStartSheet help affordance did not open ELD guide picker';

  const docItems = all((n) => n.attributes?.['data-eld-kind'] === 'documented', picker1);
  const undocItems = all((n) => n.attributes?.['data-eld-kind'] === 'undocumented', picker1);
  const genItems = all((n) => n.attributes?.['data-eld-kind'] === 'generic', picker1);
  if (docItems.length !== 31 || undocItems.length !== 4 || genItems.length !== 1) {
    return `unexpected ELD counts: documented=${docItems.length}, undocumented=${undocItems.length}, generic=${genItems.length}`;
  }
  const undocIds = undocItems.map((n) => n.attributes?.['data-eld-item']).sort().join(',');
  if (undocIds !== 'anytrek,eld-mandate,lytx,netradyne') return `wrong undocumented ELD IDs: ${undocIds}`;
  for (const u of undocItems) {
    if (!/Generic steps/i.test(u.textContent)) return `undocumented ELD not labeled as generic steps: ${u.textContent}`;
  }
  if (!/Don't see your ELD\?/.test(genItems[0].textContent)) return `generic fallback label wrong: ${genItems[0].textContent}`;
  const extLinksPicker = all((n) => n.localName === 'a' && /^https?:\/\//i.test(n.attributes?.href ?? ''), picker1);
  if (extLinksPicker.length !== 0) return 'ELD picker must not contain external links';

  await clickNode(all((n) => n.attributes?.['data-eld-item'] === 'samsara')[0]);
  await sleep(30);
  const samsaraDetail = all((n) => n.attributes?.['data-eld-guide-detail'] === 'samsara')[0];
  const samsaraScreen = all((n) => n.attributes?.['data-eld-which-screen'] === '1' && n.attributes?.['data-eld-split'] === '1', samsaraDetail)[0];
  const samsaraSteps = all((n) => n.localName === 'li', samsaraDetail);
  const samsaraDay = all((n) => n.attributes?.['data-eld-switch-day'] === '1', samsaraDetail)[0];
  if (!samsaraDetail || !samsaraScreen || !/HoS/.test(samsaraScreen.textContent) || !/clocks/i.test(samsaraScreen.textContent) || samsaraSteps.length < 2) {
    return `Samsara detail missing split-screen clocks guidance: ${samsaraDetail?.textContent}`;
  }
  if (!samsaraDay || !/one day at a time/i.test(samsaraDay.textContent) || /stitch/i.test(samsaraDetail.textContent)) {
    return `Samsara day-switch note invalid: ${samsaraDay?.textContent}`;
  }
  if (all((n) => n.localName === 'a' && /^https?:\/\//i.test(n.attributes?.href ?? ''), samsaraDetail).length !== 0) {
    return 'Samsara detail contains external link';
  }

  await clickNode(all((n) => n.attributes?.['data-eld-guide-back-list'] === '1')[0]);
  await sleep(30);
  await clickNode(all((n) => n.attributes?.['data-eld-item'] === 'geotab')[0]);
  await sleep(30);
  const geotabDetail = all((n) => n.attributes?.['data-eld-guide-detail'] === 'geotab')[0];
  const geotabScreen = all((n) => n.attributes?.['data-eld-which-screen'] === '1' && n.attributes?.['data-eld-split'] === '1', geotabDetail)[0];
  if (!geotabDetail || !geotabScreen || !/HOS/.test(geotabScreen.textContent) || !/Logs tab/i.test(geotabScreen.textContent)) {
    return `Geotab detail missing split-screen clocks guidance: ${geotabDetail?.textContent}`;
  }

  await clickNode(all((n) => n.attributes?.['data-eld-guide-back-list'] === '1')[0]);
  await sleep(30);
  await clickNode(all((n) => n.attributes?.['data-eld-item'] === 'isaac')[0]);
  await sleep(30);
  const isaacDetail = all((n) => n.attributes?.['data-eld-guide-detail'] === 'isaac')[0];
  const isaacNotice = all((n) => n.attributes?.['data-eld-no-phone-graph'] === '1', isaacDetail)[0];
  if (!isaacDetail || !isaacNotice || !/no phone screenshot/i.test(isaacNotice.textContent)) {
    return `ISAAC no-phone-graph honest note missing: ${isaacNotice?.textContent}`;
  }

  await clickNode(all((n) => n.attributes?.['data-eld-guide-back-list'] === '1')[0]);
  await sleep(30);
  await clickNode(all((n) => n.attributes?.['data-eld-item'] === 'lytx')[0]);
  await sleep(30);
  const lytxDetail = all((n) => n.attributes?.['data-eld-guide-detail'] === 'lytx')[0];
  const lytxSteps = all((n) => n.localName === 'li', lytxDetail);
  if (!lytxDetail || !/Generic steps/i.test(lytxDetail.textContent) || lytxSteps.length !== 3) {
    return `Lytx undocumented page invalid: steps=${lytxSteps.length}`;
  }

  await clickNode(all((n) => n.attributes?.['data-eld-guide-back-list'] === '1')[0]);
  await sleep(30);
  await clickNode(all((n) => n.attributes?.['data-eld-item'] === 'generic')[0]);
  await sleep(30);
  const genDetail = all((n) => n.attributes?.['data-eld-guide-detail'] === 'generic')[0];
  const genSteps = all((n) => n.localName === 'li', genDetail);
  if (!genDetail || genSteps.length !== 3 || !/Park first/i.test(genSteps[0].textContent)) {
    return `Generic fallback missing 3-step pattern: steps=${genSteps.length}`;
  }

  await clickNode(all((n) => n.attributes?.['data-eld-guide-back-list'] === '1')[0]);
  await sleep(30);
  const searchIn = all((n) => n.attributes?.['data-eld-guide-search'] === '1')[0];
  await setInput(searchIn, 'Stoneridge');
  await sleep(30);
  const discNote = all((n) => n.attributes?.['data-eld-discontinued'] === '1')[0];
  if (!discNote || !/discontinued/i.test(discNote.textContent)) return 'discontinued ELD search note missing';
  await clickNode(all((n) => n.attributes?.['data-eld-guide-return'] === '1')[0]);
  await sleep(30);
  if (!all((n) => n.attributes?.['data-eld-choose-shot'] === '1')[0]) return 'Back to screenshot did not return to QuickStartSheet';
  A.openSheet(null);
  await sleep(30);

  if (Object.keys(localStorage).sort().join(',') !== keysBefore) return 'ELD guide flow added unexpected localStorage keys';
  if (/eldGuide|selectedEld|pickedEld/i.test(localStorage.getItem('hos-sandbox-v1') ?? '')) {
    return 'ELD choice was persisted into storage';
  }

  setState({
    tab: 'now',
    nowOverride: T,
    segments: [
      { status: 'OFF', start: T - 720, end: T - 120, createdAt: 1 },
      { status: 'D', start: T - 120, end: T, createdAt: 2 },
    ],
    tentative: [],
    current: { status: 'ON', since: T, createdAt: 3 },
  });
  await sleep(40);
  await clickNode(all((n) => n.attributes?.['data-eld-screenshot-btn'] === '1', nowPg())[0]);
  await sleep(40);
  const driftHelpBtn = all((n) => n.attributes?.['data-eld-help-btn'] === '1')[0];
  if (!driftHelpBtn || !/Need help finding your log screen\?/.test(driftHelpBtn.textContent)) {
    return `DriftSheet screenshot mode missing ELD help affordance: ${driftHelpBtn?.textContent}`;
  }
  await clickNode(driftHelpBtn);
  await sleep(30);
  const picker2 = all((n) => n.attributes?.['data-eld-guide-picker'] === '1')[0];
  if (!picker2) return 'DriftSheet help affordance did not open fresh ELD picker';
  await clickNode(all((n) => n.attributes?.['data-eld-guide-return'] === '1')[0]);
  await sleep(30);
  const driftBack = all((n) => n.attributes?.['data-drift-sheet'] === '1' && n.attributes?.['data-drift-shot-mode'] === '1')[0];
  A.openSheet(null);
  await sleep(30);
  if (!driftBack) return 'Back to screenshot did not return to DriftSheet';
  return true;
});

/* ---- DR19 (eldpatch Item 3): Bug report mailto diagnostics snapshot, hard privacy fence, size-guard fallback, disclosure line ---- */
await pin('DR19. eldpatch Item 3: bug report mailto carries exact allowlisted diagnostics JSON on small log with hard privacy fence, falls back under ~1800 chars on large log with export-attach line, and shows disclosure', async () => {
  const T = Math.floor(Tms / 60000);
  const vaultEnv = JSON.parse(localStorage.getItem('hos-sandbox-v1') || '{}');
  const vault = vaultEnv.__drivers;
  const profiles = vault && vault.profiles ? Object.values(vault.profiles) : [];
  if (profiles.length < 2) {
    return `precondition: expected multi-driver vault with >=2 profiles for privacy fence test, got ${profiles.length}`;
  }
  const forbiddenStrings = ['__drivers', 'profiles', 'pinHash', 'recovery', 'sha256-2048', 'stayUnlocked', '1357', '2468'];
  for (const drv of profiles) {
    if (drv.id) forbiddenStrings.push(drv.id);
    if (drv.name) forbiddenStrings.push(drv.name);
    if (drv.pin?.salt) forbiddenStrings.push(drv.pin.salt);
    if (drv.pin?.hash) forbiddenStrings.push(drv.pin.hash);
    for (const r of drv.recovery || []) {
      if (r.salt) forbiddenStrings.push(r.salt);
      if (r.hash) forbiddenStrings.push(r.hash);
    }
  }

  setState({
    tab: 'settings',
    nowOverride: T,
    seededAt: T - 300,
    lastEldCheckAt: T - 60,
    historyAcknowledged: true,
    segments: [
      { status: 'OFF', start: T - 720, end: T - 120, createdAt: 10 },
      { status: 'D', start: T - 120, end: T, createdAt: 11 },
    ],
    tentative: [{ status: 'OFF', start: T, end: T + 30, note: 'Break: 30-min break', createdAt: 12 }],
    current: { status: 'ON', since: T, createdAt: 13 },
  });
  await sleep(40);
  const setPg = all((n) => n.localName === 'section' && /\bpage-settings\b/.test(n.attributes?.class ?? ''))[0];
  const disc = all((n) => n.attributes?.['data-bug-email-disclosure'] === '1', setPg)[0];
  if (!disc || disc.textContent.trim() !== 'Sends your clock log and app state so we can diagnose the problem. No PIN, no account info.') {
    return `wrong or missing disclosure line: ${disc?.textContent}`;
  }
  const emailBtn = all((n) => n.localName === 'a' && n.attributes?.['data-bug-email'] === '1', setPg)[0];
  if (!emailBtn) return 'missing Email a bug report link';
  fire(emailBtn, 'click');
  await sleep(20);
  const hrefSmall = emailBtn.href || emailBtn.attributes?.href || '';
  if (!hrefSmall.startsWith('mailto:clock14appsupport@gmail.com?')) return `bad mailto prefix: ${hrefSmall}`;
  if (hrefSmall.length > A.BUG_REPORT_MAILTO_MAX) return `small log mailto unexpectedly exceeded ${A.BUG_REPORT_MAILTO_MAX}: len=${hrefSmall.length}`;
  const decodedSmall = decodeURIComponent(hrefSmall);
  for (const req of ['Build:', 'Date:', 'Screen: settings', 'Theme:', 'Platform:', 'Clocks:', 'State: ']) {
    if (!decodedSmall.includes(req)) return `small log mailto missing "${req}"`;
  }
  const stateMatch = decodedSmall.match(/State: (\{[^\n]+\})/);
  if (!stateMatch) return `small log mailto missing compact State JSON: ${decodedSmall}`;
  const snap = JSON.parse(stateMatch[1]);
  const expectedAllowlist = ['config', 'current', 'dayCloses', 'deviceTz', 'historyAcknowledged', 'historyBasis', 'lastEldCheckAt', 'now', 'nowOverride', 'seededAt', 'segments', 'tentative', 'tzChosen', 'v'];
  if (Object.keys(snap).sort().join(',') !== expectedAllowlist.join(',')) {
    return `diagnostics allowlist changed: got ${Object.keys(snap).sort().join(',')}`;
  }
  if (
    snap.segments?.length !== 2
    || snap.tentative?.length !== 1
    || snap.current?.status !== 'ON'
    || snap.seededAt !== T - 300
    || snap.lastEldCheckAt !== T - 60
    || !snap.config?.cycle
    || !snap.historyBasis
  ) {
    return `parsed State JSON missing diagnostic fields: ${stateMatch[1]}`;
  }
  for (const secret of forbiddenStrings) {
    if (hrefSmall.includes(secret) || decodedSmall.includes(secret)) {
      return `PRIVACY FENCE VIOLATION in small mailto: leaked "${secret}"`;
    }
  }

  const bigSegs = [];
  for (let i = 0; i < 45; i++) {
    const st = i % 3 === 0 ? 'OFF' : i % 3 === 1 ? 'D' : 'ON';
    bigSegs.push({ status: st, start: T - (45 - i) * 180, end: T - (44 - i) * 180, note: `Leg ${i + 1}`, createdAt: 100 + i });
  }
  setState({ tab: 'settings', nowOverride: T, segments: bigSegs, tentative: [], current: { status: 'OFF', since: T, createdAt: 999 } });
  await sleep(40);
  const emailBtnBig = all((n) => n.localName === 'a' && n.attributes?.['data-bug-email'] === '1', all((n) => n.localName === 'section' && /\bpage-settings\b/.test(n.attributes?.class ?? ''))[0])[0];
  const hrefBig = emailBtnBig?.attributes?.href ?? '';
  const decodedBig = decodeURIComponent(hrefBig);
  if (hrefBig.length > A.BUG_REPORT_MAILTO_MAX) {
    return `large log fallback exceeded ${A.BUG_REPORT_MAILTO_MAX} chars: len=${hrefBig.length}`;
  }
  if (decodedBig.includes('State: {')) return 'large log failed to fall back from full State JSON';
  if (!decodedBig.includes('Summary: segments=45') || !decodedBig.includes(A.BUG_REPORT_EXPORT_LINE)) {
    return `large log fallback missing summary or export-attach line: ${decodedBig}`;
  }
  for (const secret of forbiddenStrings) {
    if (hrefBig.includes(secret) || decodedBig.includes(secret)) {
      return `PRIVACY FENCE VIOLATION in fallback mailto: leaked "${secret}"`;
    }
  }

  const pIosStandalone = A.detectPlatformClass({ userAgent: 'Mozilla/5.0 (iPhone; CPU iPhone OS 18_0 like Mac OS X)', standalone: true }, { matchMedia: () => ({ matches: false }) });
  const pAndroidBrowser = A.detectPlatformClass({ userAgent: 'Mozilla/5.0 (Linux; Android 14; Pixel 8)' }, { matchMedia: () => ({ matches: false }) });
  const pDeskStandalone = A.detectPlatformClass({ userAgent: 'Mozilla/5.0 (X11; Linux x86_64)' }, { matchMedia: () => ({ matches: true }) });
  if (pIosStandalone !== 'iOS (standalone)' || pAndroidBrowser !== 'Android (browser tab)' || pDeskStandalone !== 'desktop (standalone)') {
    return `detectPlatformClass mismatch: ${JSON.stringify({ pIosStandalone, pAndroidBrowser, pDeskStandalone })}`;
  }
  return true;
});

/* ---- ELD camera: drive both native file inputs through the same reader boundary ---- */
const { readFileSync } = await import('node:fs');
const eldImage = new File([readFileSync('test/ocr-corpus/clean-dark.png')], 'clean-dark.png', { type: 'image/png' });
const unreadableEldImage = new File(['unreadable'], 'unreadable.png', { type: 'image/png' });
const eldWordRow = (label, value, y) => [...label.split(' '), value].map((word, index, row) => {
  const x = index === row.length - 1 ? 624 : 40 + index * 105;
  return { text: word, confidence: 96, bbox: { x0: x, y0: y, x1: x + 95, y1: y + 30 } };
});
const clockWords = [
  ...eldWordRow('Drive Time Left', '7:15', 143), ...eldWordRow('Shift Time Left', '9:40', 268),
  ...eldWordRow('Break Due In', '5:30', 393), ...eldWordRow('Cycle Time Left', '62:00', 518),
];
const totalsWords = [...eldWordRow('Driving', '6:00', 10), ...eldWordRow('On Duty Not Driving', '1:30', 50)];
const retakeTip = 'Hold the phone steady and straight-on, and cut the glare, then try again';
const quickRead = {
  words: clockWords,
  expected: ['7', '15', '9', '40', '5', '30', '62', '0'],
  photoError: `That photo couldn't be read. ${retakeTip} — or type the clocks.`,
  pickError: 'That screenshot couldn’t be read. Type the clocks, or try a clearer screenshot of the clocks screen.',
};
const clocksFallback = 'type the drive time left your ELD shows below and tap Compare.';
const totalsFallback = 'type the totals from your ELD Daily Log below and tap Compare.';
const screenshotMode = { mode: 'screenshot' };
const dayEnd = Math.floor(Tms / 60000) - 12 * 60;
const eldImageForms = [
  { ...quickRead, title: 'Start from my ELD clocks', pickLabel: 'Import from a screenshot', sheet: { kind: 'quickstart' } },
  { ...quickRead, title: 'Refresh from ELD screenshot', sheet: { kind: 'quickstart', ...screenshotMode } },
  {
    title: 'Check against my ELD (clocks)', sheet: { kind: 'drift', ...screenshotMode }, driftMode: 'clocks',
    words: clockWords, expected: ['7', '15'],
    photoError: `Couldn't read drive time left from that photo. ${retakeTip} — or ${clocksFallback}`,
    pickError: `That screenshot couldn't be read — ${clocksFallback}`,
    pickEmptyError: `Couldn't read drive time left from that screenshot — ${clocksFallback}`,
  },
  {
    title: 'Check against my ELD (totals)', driftMode: 'totals',
    sheet: { kind: 'drift', ...screenshotMode, day: { start: dayEnd - 1440, end: dayEnd, label: 'Yesterday', back: 1 } },
    words: totalsWords, expected: ['6', '0', '1', '30'],
    photoError: `Couldn't read Driving or On-Duty totals from that photo. ${retakeTip} — or ${totalsFallback}`,
    pickError: `That screenshot couldn't be read — ${totalsFallback}`,
    pickEmptyError: `Couldn't read Driving or On-Duty totals from that screenshot — ${totalsFallback}`,
  },
];

for (const form of eldImageForms) {
  await pin(`ELDC. ${form.title}: camera and screenshot controls reach the same read, with input-specific failure copy`, async () => {
    setState({ config: { ...getState().config, cycle: '70/8' } });
    const reads = { auto: form.words, sparse: form.words };
    for (const fromCamera of [false, true]) {
      let finishRead;
      try {
        A.openSheet(form.sheet);
        await sleep(45);
        const section = all((n) => n.attributes?.['data-eld-ocr-section'] === '1')[0];
        if (!section || section.parentNode.attributes['data-drift-mode'] !== form.driftMode) return 'wrong ELD import section';
        const byMarker = (marker) => all((n) => n.attributes?.[marker] === '1', section)[0];
        const choose = byMarker('data-eld-choose-shot');
        const take = byMarker('data-eld-take-photo');
        const camera = byMarker('data-eld-camera-input');
        const pick = all((n) => n.localName === 'input' && n.attributes?.type === 'file' && n !== camera, section)[0];
        if (choose?.localName !== 'button' || choose.textContent.trim() !== (form.pickLabel ?? 'Choose ELD screenshot')
          || take?.localName !== 'button' || take.textContent.trim() !== 'Take a photo') return 'missing or mislabeled image button';
        if (pick?.attributes.accept !== 'image/*' || pick.attributes.capture != null
          || camera?.localName !== 'input' || camera.attributes.type !== 'file' || camera.attributes.accept !== 'image/*'
          || camera.attributes.capture !== 'environment' || camera.style.cssText !== 'display:none') return 'incorrect image input attributes';

        const opened = [];
        pick.click = () => opened.push(pick);
        camera.click = () => opened.push(camera);
        fire(choose, 'click');
        fire(take, 'click');
        if (opened.length !== 2 || opened[0] !== pick || opened[1] !== camera) return 'image buttons did not open their own inputs';

        const input = fromCamera ? camera : pick;
        const submitImage = (file) => {
          input.files = [file];
          input.value = file.name;
          fire(input, 'change');
        };
        const fieldValues = () => all((n) => n.localName === 'input' && n.attributes?.type === 'number', section.parentNode)
          .map((n) => String(n.attributes.value ?? n.value));
        const filledAsExpected = () => fieldValues().join(',') === form.expected.join(',');
        const errorText = () => all((n) => /\bwarnbox\b/.test(n.attributes?.class ?? ''), section)[0]?.textContent ?? '';

        let received;
        A.setEldOcrOverrideForTest((file) => {
          received = file;
          return new Promise((resolve) => { finishRead = resolve; });
        });
        submitImage(eldImage);
        await sleep(25);
        if (received !== eldImage || input.value !== '') return 'file did not arrive intact at the reader with its input cleared';
        if (choose.getAttribute('disabled') === null || take.getAttribute('disabled') === null) return 'both image buttons must be disabled while reading';
        finishRead(reads);
        await sleep(35);
        if (!filledAsExpected() || errorText()) return `wrong fields after OCR: ${fieldValues()} (${errorText()})`;
        if (choose.getAttribute('disabled') !== null || take.getAttribute('disabled') !== null) return 'image buttons stayed disabled after reading';

        A.setEldOcrOverrideForTest(async (file) => {
          if (file !== unreadableEldImage) throw new Error('wrong test fixture');
          return { auto: [], sparse: [] };
        });
        submitImage(unreadableEldImage);
        await sleep(35);
        const emptyError = fromCamera ? form.photoError : form.pickEmptyError ?? '';
        if (errorText() !== emptyError || !filledAsExpected()) return `unexpected empty read: ${errorText()}`;

        A.setEldOcrOverrideForTest(async () => { throw new Error('unreadable'); });
        submitImage(unreadableEldImage);
        await sleep(35);
        const failedError = fromCamera ? form.photoError : form.pickError;
        if (errorText() !== failedError || !filledAsExpected()) return `unexpected failed read: ${errorText()}`;
      } finally {
        finishRead?.(reads);
        A.setEldOcrOverrideForTest(null);
        A.openSheet(null);
        await sleep(45);
      }
    }
    return true;
  });
}

let fails = 0;
for (const [status, name, info] of res) {
  if (status !== 'PASS') fails++;
  console.log(`${status} ${name}${info ? ' — ' + info : ''}`);
}
console.log(`\ndrivers: ${res.length - fails}/${res.length} pins pass`);
process.exit(fails ? 1 : 0);
