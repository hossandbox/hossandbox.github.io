// Dedicated startup patch verification pins (ST1–ST6):
//   ST1: Launch intro end-fade background equals the app's navy Now background (dynamically read from
//        built/public styles.css against :root --bg and html --ground-hi/--ground-lo, never hard-coded),
//        while opening matches the manifest navy and total duration stays 2.5s.
//   ST2: Dial on launch — saved multi-profile & legacy sessions with nowCard:'timeline' cold-boot on Dial,
//        fresh install disclosure lands on Dial, parked profiles stay byte-identical, and in-session switch
//        to Timeline persists across navigation/actions until the next cold reload.
//   ST3: Hard fences — 4 allowed localStorage keys, intro-3s.mp4 byte-identical, engine/ aggregate SHA-256.
//   ST4–ST6: Inline first paint, playback-gated crossfade, and natural completion on the Now dial.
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
let Tms = new Date(2026, 10, 29, 22, 15, 0).getTime();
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
globalThis.__BUILD__ = 'startup-test';
globalThis.requestAnimationFrame = (cb) => { cb(0); return 1; };
globalThis.cancelAnimationFrame = () => {};
globalThis.scrollTo = () => {};
Object.defineProperty(globalThis, 'navigator', {
  value: { userAgent: 'startup-dom-test', vibrate: () => false },
  configurable: true,
  writable: true,
});

const { render, h } = await import('preact');
const A = await import('../../src/app.tsx');
const S = await import('../../src/store.ts');

const { App, setIntroBypassForTest, reloadVaultFromStorage } = A;
const { getState, setState } = S;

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

function extractCssBlock(css, selectorRegex) {
  const m = css.match(selectorRegex);
  return m ? m[1] : null;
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

/* ---- ST1: Startup fade target matches app's navy Now background (read from built styles.css) ---- */
await pin('ST1. intro opens on manifest navy and ends on the app navy Now background with 2.5s timing intact', async () => {
  const pubCssPath = join(process.cwd(), 'public', 'styles.css');
  const distCssPath = join(process.cwd(), 'dist', 'styles.css');
  const cssPath = existsSync(distCssPath) ? distCssPath : pubCssPath;
  const css = readFileSync(cssPath, 'utf8');
  const pubMatchesDist = !existsSync(distCssPath) || readFileSync(pubCssPath, 'utf8') === css;

  // Read the app's ACTUAL navy theme background declarations (not hard-coded hexes).
  const rootBlock = extractCssBlock(css, /:root\s*\{([^}]+)\}/);
  const htmlGroundBlock = extractCssBlock(css, /html\s*\{([^}]*--ground-hi[^}]+)\}/);
  const appBlock = extractCssBlock(css, /\.app\s*\{([^}]*background-color:\s*var\(--bg\)[^}]+)\}/);
  const html = readFileSync('public/index.html', 'utf8');
  const manifest = JSON.parse(readFileSync('public/manifest.webmanifest', 'utf8'));
  const introOpenBlock = extractCssBlock(html, /\.launch-intro\s*\{([^}]+)\}/);
  const introFadeOutBlock = extractCssBlock(css, /\.launch-intro\.is-black-out\s*\{([^}]+)\}/);

  const nightBg = rootBlock?.match(/--bg:\s*(#[0-9a-f]{6})\s*;/i)?.[1]?.toLowerCase() ?? null;
  const groundHi = htmlGroundBlock?.match(/--ground-hi:\s*(#[0-9a-f]{6})\s*;/i)?.[1]?.toLowerCase() ?? null;
  const groundLo = htmlGroundBlock?.match(/--ground-lo:\s*(#[0-9a-f]{6})\s*;/i)?.[1]?.toLowerCase() ?? null;

  const appUsesGroundTokens = !!appBlock
    && /background-color:\s*var\(--bg\)/.test(appBlock)
    && /background-image:\s*linear-gradient\(180deg,\s*var\(--ground-hi\)\s*0%,\s*var\(--ground-lo\)\s*100%\)/.test(appBlock);

  const openBg = introOpenBlock?.match(/background:\s*(#[0-9a-f]{6})\s*;/i)?.[1]?.toLowerCase() ?? null;
  const fadeBg = introFadeOutBlock?.match(/background-color:\s*(#[0-9a-f]{6})\s*;/i)?.[1]?.toLowerCase() ?? null;
  const fadeGradMatch = introFadeOutBlock?.match(/background-image:\s*linear-gradient\(180deg,\s*(#[0-9a-f]{6})\s*0%,\s*(#[0-9a-f]{6})\s*100%\)/i);
  const fadeGradHi = fadeGradMatch?.[1]?.toLowerCase() ?? null;
  const fadeGradLo = fadeGradMatch?.[2]?.toLowerCase() ?? null;

  // Verify timing constants remain exact 2.5s (introtrim contract).
  const timingOk = A.INTRO_DURATION_MS === 2500
    && A.INTRO_FADE_IN_MS === 220
    && A.INTRO_FADE_OUT_MS === 220
    && A.INTRO_FADE_OUT_START_MS === 2280
    && A.INTRO_HARD_TIMEOUT_MS === 3000;

  // Verify runtime phase progression includes .launch-intro.is-black-out before landing on Now.
  const T = Math.floor(Tms / 60000);
  mem.clear();
  mem.set('hos-sandbox-v1', JSON.stringify({
    segments: [{ status: 'OFF', start: T - 600, end: T - 60, createdAt: 1 }],
    current: { status: 'ON', since: T - 60, createdAt: 2 },
    disclaimerAcked: true,
    historyAcknowledged: true,
    tzChosen: true,
    nowCard: 'dial',
    nowCardAsked: true,
  }));
  reloadVaultFromStorage();
  await remount();
  const introEl = all((n) => n.attributes?.['data-launch-intro'] === '1')[0];
  const openClassOk = !!introEl && has(introEl, 'launch-intro') && has(introEl, 'is-splash');
  const videoEl = all((n) => n.localName === 'video' && n.attributes?.['data-intro-video'] === '1')[0];
  videoEl.readyState = 3;
  fire(videoEl, 'playing');
  await sleep(20);
  fire(videoEl, 'ended');
  await sleep(25);
  const fadeEl = all((n) => n.attributes?.['data-launch-intro'] === '1')[0];
  const fadeClassOk = !!fadeEl && has(fadeEl, 'launch-intro') && has(fadeEl, 'is-black-out');
  await sleep(260);
  const landedNow = all((n) => n.attributes?.['data-launch-intro'] === '1').length === 0
    && all((n) => n.localName === 'section' && has(n, 'page-now') && has(n, 'is-active')).length === 1;

  return (
    pubMatchesDist
    && !!nightBg && nightBg !== '#000000'
    && !!groundHi && !!groundLo
    && appUsesGroundTokens
    && openBg === manifest.background_color
    && openBg === nightBg
    && fadeBg === nightBg
    && fadeGradHi === groundHi
    && fadeGradLo === groundLo
    && timingOk
    && openClassOk
    && fadeClassOk
    && landedNow
  ) || JSON.stringify({
    cssPath, pubMatchesDist, nightBg, groundHi, groundLo, appUsesGroundTokens,
    openBg, fadeBg, fadeGradHi, fadeGradLo, timingOk, openClassOk, fadeClassOk, landedNow,
  });
});

/* ---- ST2: Dial on launch (cold boot overrides saved timeline -> dial; in-session switch stays until reload) ---- */
await pin('ST2. dial on launch: saved timeline cold-boots on Dial, in-session Timeline switch persists until next reload, fresh install lands on Dial, parked profile untouched', async () => {
  const T = Math.floor(Tms / 60000);
  const parkedProfile = {
    id: 'drv-parked',
    name: 'Parked Driver',
    createdAt: 1732620100000,
    disclaimerAckedAt: 1732620100000,
    pin: { alg: 'sha256-2048', salt: '11111111222222223333333344444444', hash: 'a'.repeat(64) },
    recovery: [],
    needsSetup: false,
    migrated: false,
    data: {
      segments: [{ status: 'OFF', start: T - 900, end: T - 300, note: 'PARKED-KEEP', createdAt: 11 }],
      tentative: [],
      current: null,
      nowCard: 'timeline',
      nowCardAsked: true,
      disclaimerAcked: true,
    },
    undoRaw: null,
    simRaw: null,
    futureTag: 'byte-preserve-me',
  };
  const parkedBytesBefore = JSON.stringify(parkedProfile);

  const activeData = {
    segments: [
      { status: 'OFF', start: T - 900, end: T - 300, note: 'REST', createdAt: 1 },
      { status: 'D', start: T - 300, end: T - 60, note: 'DRIVE', createdAt: 2 },
    ],
    tentative: [],
    current: { status: 'ON', since: T - 60, note: 'DOCK', createdAt: 3 },
    config: { cycle: '70/8', dayStartHour: 0, dayStartMinute: 0, timeZone: 'America/Chicago', shortHaul: false, adverseShifts: [], sixteenHourShifts: [] },
    mph: 62,
    disclaimerAcked: true,
    historyAcknowledged: true,
    tzChosen: true,
    theme: 'night',
    themeChosen: true,
    nowCard: 'timeline',
    nowCardAsked: true,
    walkthroughDone: true,
    firstRunSimple: false,
  };
  const activeProfile = {
    id: 'driver-1',
    name: 'Driver',
    createdAt: 1732620200000,
    disclaimerAckedAt: 1732620200000,
    pin: null,
    recovery: [],
    needsSetup: false,
    migrated: false,
    data: activeData,
    undoRaw: null,
    simRaw: null,
  };
  const env = {
    ...activeData,
    __drivers: {
      v: 1,
      activeId: 'driver-1',
      order: ['driver-1', 'drv-parked'],
      profiles: { 'driver-1': activeProfile, 'drv-parked': parkedProfile },
    },
  };

  // Part A: Multi-profile save with nowCard:'timeline' -> cold boot MUST render Dial while preserving all other fields.
  mem.clear();
  mem.set('hos-sandbox-v1', JSON.stringify(env));
  reloadVaultFromStorage();
  await remount();
  await clickNode(all((n) => n.attributes?.['data-launch-intro'] === '1')[0], 30);

  const nowPage = () => all((n) => n.localName === 'section' && has(n, 'page-now'))[0];
  const cardBtn = (label) => all((n) => n.localName === 'button' && n.textContent.trim() === label, all((n) => has(n, 'card-switch'), nowPage())[0])[0];
  const hasDial = () => all((n) => has(n, 'dial'), nowPage()).length > 0;
  const hasTaxis = () => all((n) => has(n, 'taxis'), nowPage()).length > 0;

  const bootDialOk = getState().nowCard === 'dial'
    && hasDial()
    && !hasTaxis()
    && cardBtn('Dial')?.attributes?.['aria-pressed'] === 'true'
    && getState().nowCardAsked === true
    && getState().mph === 62
    && getState().segments.length === 2
    && getState().current?.status === 'ON'
    && getState().theme === 'night';

  // Switch to Timeline in-session -> renders Timeline and stays in Timeline across tab navigation & state updates.
  await clickNode(cardBtn('Timeline'), 40);
  const switchedTimelineOk = getState().nowCard === 'timeline'
    && !hasDial()
    && hasTaxis()
    && cardBtn('Timeline')?.attributes?.['aria-pressed'] === 'true';

  // Navigate to Log tab and back to Now in-session -> Timeline MUST remain active.
  const navTab = (label) => all((n) => n.localName === 'button' && n.textContent.includes(label), all((n) => n.localName === 'nav' && has(n, 'tabs'))[0])[0];
  await clickNode(navTab('Log'), 35);
  await clickNode(navTab('Now'), 35);
  const stayedAfterNavOk = getState().nowCard === 'timeline' && hasTaxis() && !hasDial();

  // Parked profile remains byte-identical after in-session Timeline switch and persistence.
  const savedAfterSwitch = JSON.parse(mem.get('hos-sandbox-v1') || '{}');
  const persistedTimeline = savedAfterSwitch.nowCard === 'timeline';
  const parkedByteIdentical = JSON.stringify(savedAfterSwitch.__drivers?.profiles?.['drv-parked']) === parkedBytesBefore;

  // Cold reload after leaving app on Timeline -> MUST boot back into Dial.
  reloadVaultFromStorage();
  await remount();
  await clickNode(all((n) => n.attributes?.['data-launch-intro'] === '1')[0], 30);
  const reloadBackToDialOk = getState().nowCard === 'dial'
    && hasDial()
    && !hasTaxis()
    && cardBtn('Dial')?.attributes?.['aria-pressed'] === 'true';

  // Part B: Legacy single-profile save (no __drivers) with nowCard:'timeline' -> cold boot MUST render Dial.
  mem.clear();
  mem.set('hos-sandbox-v1', JSON.stringify(activeData));
  reloadVaultFromStorage();
  await remount();
  await clickNode(all((n) => n.attributes?.['data-launch-intro'] === '1')[0], 30);
  const legacyBootDialOk = getState().nowCard === 'dial' && hasDial() && !hasTaxis();

  // Part C: Fresh install (empty storage) -> intro -> accept disclosure -> MUST land on Dial.
  mem.clear();
  reloadVaultFromStorage();
  await remount();
  await clickNode(all((n) => n.attributes?.['data-launch-intro'] === '1')[0], 30);
  const discBtn = all((n) => n.localName === 'button' && /Understood — don't show again/.test(n.textContent))[0];
  await clickNode(discBtn, 250);
  const freshInstallDialOk = getState().nowCard === 'dial' && hasDial() && !hasTaxis();

  return (
    bootDialOk
    && switchedTimelineOk
    && stayedAfterNavOk
    && persistedTimeline
    && parkedByteIdentical
    && reloadBackToDialOk
    && legacyBootDialOk
    && freshInstallDialOk
  ) || JSON.stringify({
    bootDialOk, switchedTimelineOk, stayedAfterNavOk, persistedTimeline,
    parkedByteIdentical, reloadBackToDialOk, legacyBootDialOk, freshInstallDialOk,
  });
});

/* ---- ST3: Hard fences (storage keys, intro-3s.mp4 byte-identical 444,750 B, engine/ aggregate SHA-256) ---- */
await pin('ST3. hard fences: 4 allowed storage keys, intro-3s.mp4 byte-identical (444,750 B), engine/ aggregate SHA-256 exact', async () => {
  const extraKeys = [...mem.keys()].filter((k) => !ALLOWED_KEYS.has(k));
  const pubMp4 = readFileSync(join(process.cwd(), 'public', 'intro-3s.mp4'));
  const distMp4Path = join(process.cwd(), 'dist', 'intro-3s.mp4');
  const distMp4 = existsSync(distMp4Path) ? readFileSync(distMp4Path) : pubMp4;
  const mp4Ok = pubMp4.length === EXPECTED_INTRO_MP4_BYTES
    && distMp4.length === EXPECTED_INTRO_MP4_BYTES
    && pubMp4.equals(distMp4);
  const engineHash = computeEngineAggregateSha256();
  return (
    extraKeys.length === 0
    && mp4Ok
    && engineHash === EXPECTED_ENGINE_HASH
  ) || JSON.stringify({
    extraKeys,
    pubMp4Bytes: pubMp4.length,
    distMp4Bytes: distMp4.length,
    engineHash,
    expectedEngineHash: EXPECTED_ENGINE_HASH,
  });
});

await pin('ST4. the production HTML paints the navy splash and embeds its centered manifest icon before loading app.js', async () => {
  const html = readFileSync('dist/index.html', 'utf8');
  const manifest = JSON.parse(readFileSync('dist/manifest.webmanifest', 'utf8'));
  const inline = html.match(/<style id="launch-first-paint">([\s\S]*?)<\/style>/)?.[1] ?? '';
  const overlay = extractCssBlock(inline, /\.launch-intro\s*\{([^}]+)\}/);
  const grid = extractCssBlock(inline, /\.launch-intro-splash\s*\{([^}]+)\}/);
  const icon = extractCssBlock(inline, /\.launch-intro-splash::before\s*\{([^}]+)\}/);
  const embedded = icon?.match(/data:image\/png;base64,([^']+)/)?.[1];
  const maskable = manifest.icons.find((entry) => entry.purpose === 'maskable');
  const bundle = html.indexOf('<script type="module" src="./app.js">');
  const frame = html.indexOf('<div class="launch-intro-splash"');
  const video = html.indexOf('<video class="launch-intro-video"');

  if (!(frame >= 0 && frame < video && video < bundle)) return 'splash or video markup must precede the bundle';
  if (!overlay?.includes(`background: ${manifest.background_color};`) || !/position: fixed;\s*inset: 0;/.test(overlay)) return 'wrong viewport splash ground';
  if (!grid?.includes('place-items: center;') || !icon?.includes('width: 128px;') || !icon?.includes('height: 128px;')) return 'wrong splash icon alignment or size';
  if (!embedded || !Buffer.from(embedded, 'base64').equals(readFileSync(join('dist', maskable.src)))) return 'embedded splash icon differs from the manifest icon';
  return /<video[^>]*src="\.\/intro-3s\.mp4"[^>]*preload="auto"/.test(html) || 'HTML does not immediately preload the shipped video';
});

await pin('ST5. splash holds through the old fixed delay and crossfades only once video is ready and playing', async () => {
  await remount();
  const intro = all((n) => n.attributes?.['data-launch-intro'] === '1')[0];
  const video = all((n) => n.attributes?.['data-intro-video'] === '1')[0];
  const phase = () => intro.attributes['data-intro-phase'];
  video.readyState = 2;
  await sleep(120);
  if (phase() !== 'splash') return `unready video advanced on its own: ${phase()}`;
  fire(video, 'playing');
  await sleep(20);
  if (phase() !== 'splash') return `unready video advanced on playing event: ${phase()}`;
  video.readyState = 3;
  fire(video, 'canplay');
  await sleep(20);
  if (phase() !== 'splash') return `ready video advanced before playback: ${phase()}`;
  fire(video, 'playing');
  await sleep(20);
  if (phase() !== 'playing') return `playable video failed to advance: ${phase()}`;
  const css = readFileSync('dist/styles.css', 'utf8');
  return (/\.launch-intro-video\s*\{[^}]*transition:\s*opacity 220ms ease-out/.test(css)
    && /\.launch-intro\.is-playing \.launch-intro-video[^{}]*\{\s*opacity:\s*1/.test(css)) || 'playing phase must trigger the 220ms opacity transition';
});

await pin('ST6. natural intro completion opens the Now dial with a saved Timeline preference', async () => {
  mem.clear();
  mem.set('hos-sandbox-v1', JSON.stringify({ disclaimerAcked: true, nowCard: 'timeline', nowCardAsked: true }));
  reloadVaultFromStorage();
  await remount();
  const video = all((n) => n.attributes?.['data-intro-video'] === '1')[0];
  video.readyState = 3;
  fire(video, 'playing');
  await sleep(20);
  fire(video, 'ended');
  await sleep(265);
  const now = all((n) => n.localName === 'section' && has(n, 'page-now') && has(n, 'is-active'))[0];
  return (all((n) => n.attributes?.['data-launch-intro'] === '1').length === 0
    && now && getState().nowCard === 'dial'
    && all((n) => has(n, 'dial'), now).length > 0
    && all((n) => has(n, 'taxis'), now).length === 0) || 'natural completion did not land on the Now dial';
});

let fails = 0;
for (const [status, name, info] of res) {
  if (status !== 'PASS') fails++;
  console.log(`${status} ${name}${info ? ' — ' + info : ''}`);
}
console.log(`\nstartup: ${res.length - fails}/${res.length} pins pass`);
process.exit(fails ? 1 : 0);
