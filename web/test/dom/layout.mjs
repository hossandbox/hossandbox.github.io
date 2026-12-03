// Patch 19, Part B — the phone-layout lane (a REAL browser: layout cannot be read from the
// DOM shim the other lanes use). Field report, Pixel, 2026-11-10: while a tab's content
// scrolled, the header and the status dock / tab bar rode up and down with the browser's own
// chrome, and a sideways drag shifted the whole screen.
//
// What this lane asserts, at 412x915 and 360x640, on Now / Log / Split / More:
//   (a) no horizontal overflow — the document's scrollWidth never exceeds its clientWidth,
//       the shell's neither, no element OF THE SCREEN IN VIEW reaches past the viewport's
//       right or left edge, and a programmatic sideways scroll moves nothing but the
//       panel strip (which is supposed to move — see below);
//   (b) the document itself never scrolls (that scroll is what makes a phone browser hide
//       and show its chrome and drag the fixed panels with it): the shell's COMPUTED
//       height is the viewport's, the active strip page is the vertical scroller, and
//       the header (top slot), the tab bar (bottom slot) and — on Now — the status dock
//       sit at the same pixels before and after the content is scrolled.
//
// Panel strip (2026-11-18): the four panels now sit side by side in a scroll-snap strip
// (The Daily Number's mechanism), each page its own vertical scroller. Patch 19's
// sideways invariants are re-aimed, not dropped: elements on the strip's OTHER pages
// are supposed to sit outside the viewport (the strip clips them), so the side-edge
// scan reads the active page and the shell chrome only; a sideways scroll may move
// the strip — never the document, the shell or the visual viewport; and "the content
// scrolled" now means the ACTIVE PAGE scrolled under the panels. The sideways probe
// restores the strip's seat inside the same task, before the app's own settle timer
// (120ms) can read the probe offset as a page change.
// The stable-unit rule itself (.app { height: 100vh; height: 100dvh }) is pinned in SOURCE by
// the smoke suite; this lane checks what the browser computed from it.
//
// usage: node test/dom/layout.mjs [--root dist] [--json out.json]
// The browser is not a package dependency: point HOS_BROWSER at a Chrome / Chrome Headless
// Shell binary and HOS_PLAYWRIGHT at a directory whose node_modules holds playwright-core.
// A missing browser is a FAILURE of this lane (exit 2), never a silent pass.
import { createServer } from 'node:http';
import { readFileSync, writeFileSync, statSync, existsSync } from 'node:fs';
import { join, normalize, extname, resolve } from 'node:path';
import { createRequire } from 'node:module';
import { wrapDriverSeed, unlockSplashInBrowser } from './driver-test-seed.mjs';
import { newPlainRules } from '../plain-rules-cases.mjs';

const arg = (k, d) => { const i = process.argv.indexOf(k); return i < 0 ? d : process.argv[i + 1]; };
const ROOT = resolve(arg('--root', 'dist')) + '/';
const PW = process.env.HOS_PLAYWRIGHT || '/home/hatch/workspace/hos-patch/p18-scratch/';
const CHROME = process.env.HOS_BROWSER || '/home/hatch/workspace/hos-patch/p18-scratch/chrome-headless-shell-linux64/chrome-headless-shell';
let chromium;
try { ({ chromium } = createRequire(PW.endsWith('/') ? PW : PW + '/')('playwright-core')); } catch (e) { console.log(`LAYOUT LANE CANNOT RUN: playwright-core not found under ${PW} (${e.code || e.message})`); process.exit(2); }
if (!existsSync(CHROME)) { console.log(`LAYOUT LANE CANNOT RUN: no browser at ${CHROME}`); process.exit(2); }
if (!existsSync(join(ROOT, 'app.js'))) { console.log(`LAYOUT LANE CANNOT RUN: no built app under ${ROOT} (run npm run build first)`); process.exit(2); }

const TYPES = { '.html': 'text/html; charset=utf-8', '.js': 'text/javascript', '.css': 'text/css', '.json': 'application/json', '.webmanifest': 'application/manifest+json', '.svg': 'image/svg+xml', '.png': 'image/png', '.webp': 'image/webp', '.mp4': 'video/mp4', '.map': 'application/json', '.woff2': 'font/woff2' };
const server = createServer((req, res) => {
  let p = decodeURIComponent(new URL(req.url, 'http://x').pathname);
  if (p === '/') p = '/index.html';
  const file = normalize(join(ROOT, p));
  if (!file.startsWith(ROOT) || !existsSync(file) || !statSync(file).isFile()) { res.writeHead(404); return res.end('not found'); }
  res.writeHead(200, { 'content-type': TYPES[extname(file)] || 'application/octet-stream', 'cache-control': 'no-cache' });
  res.end(readFileSync(file));
});
await new Promise((r) => server.listen(0, '127.0.0.1', r));
const ORIGIN = `http://localhost:${server.address().port}`;

// A real working day behind an On-duty status (so Now shows the dock, not the driving view),
// long enough that every main tab has more content than one screen.
const nowMinute = Math.floor(Date.now() / 60000);
const t0 = nowMinute - 60 * 30;
const seedRecord = (nowCard) => ({
  segments: [
    { status: 'OFF', start: t0 - 600, end: t0, createdAt: 1 },
    { status: 'ON', start: t0, end: t0 + 30, createdAt: 2 },
    { status: 'D', start: t0 + 30, end: t0 + 330, createdAt: 3 },
    { status: 'OFF', start: t0 + 330, end: t0 + 360, note: 'break:30-min break', createdAt: 4 },
    { status: 'D', start: t0 + 360, end: t0 + 600, createdAt: 5 },
    { status: 'ON', start: t0 + 600, end: t0 + 630, note: 'YM', createdAt: 6 },
    { status: 'SB', start: t0 + 630, end: t0 + 1230, createdAt: 7 },
    { status: 'OFF', start: t0 + 1230, end: t0 + 1260, note: 'PC', createdAt: 8 },
    { status: 'ON', start: t0 + 1260, end: t0 + 1290, createdAt: 9 },
    { status: 'D', start: t0 + 1290, end: t0 + 1560, createdAt: 10 },
    { status: 'OFF', start: t0 + 1560, end: t0 + 1600, createdAt: 11 },
    { status: 'D', start: t0 + 1600, end: nowMinute - 20, createdAt: 12 },
  ],
  current: { status: 'ON', since: nowMinute - 20, createdAt: 13 },
  historyAcknowledged: true, disclaimerAcked: true, tzChosen: true, themeChosen: true, theme: 'day', nowCard, nowCardAsked: true,
});

const SIZES = [[412, 915], [360, 640]];
const TABS = ['Now', 'Log', 'Split', 'More'];
// Re-aimed (2026-11-25 navy finish, Lorico): the tab bar's text, muted text, icon and lamp are read from the design TOKENS in the
// shipped styles.css (the contrast.mjs pattern), not literal RGB, so a palette change moves the pin with it.
const tokCss = readFileSync(join(ROOT, 'styles.css'), 'utf8');
const tokens = (sel) => { const i = tokCss.indexOf(sel); if (i < 0) throw new Error(`no "${sel}" block in styles.css`); const o = tokCss.indexOf('{', i), c = tokCss.indexOf('}', o); const out = {}; for (const m of tokCss.slice(o + 1, c).matchAll(/(--[\w-]+)\s*:\s*([^;]+);/g)) out[m[1]] = m[2].trim(); return out; };
const tokRgb = (hex) => { const h = hex.replace('#', ''); return `rgb(${parseInt(h.slice(0, 2), 16)}, ${parseInt(h.slice(2, 4), 16)}, ${parseInt(h.slice(4, 6), 16)})`; };
const NIGHT = tokens(':root {'), DAY = tokens(':root[data-theme="day"]');
const res = []; const ok = (name, cond, info = '') => { res.push({ pass: !!cond, name, info }); };
const report = [];

const browser = await chromium.launch({ executablePath: CHROME, headless: true, args: ['--no-sandbox'] });
for (const [W, H] of SIZES) {
  for (const nowCard of ['dial', 'timeline']) {
    const ctx = await browser.newContext({ viewport: { width: W, height: H }, isMobile: true, hasTouch: true, deviceScaleFactor: 2, serviceWorkers: 'block' });
    await ctx.addInitScript((save) => { try { localStorage.setItem('hos-sandbox-v1', save); } catch { /* ignore */ } }, wrapDriverSeed(seedRecord(nowCard)));
    const page = await ctx.newPage();
    const errors = []; page.on('pageerror', (e) => errors.push(String(e)));
    await page.goto(ORIGIN + '/', { waitUntil: 'load' });
    await page.waitForSelector('#root *');
    await unlockSplashInBrowser(page);
    await page.waitForTimeout(200);
    const ack = page.getByRole('button', { name: /^(I understand|Understood|Got it|OK|Continue)/ });
    if (await ack.count()) await ack.first().click();
    if (nowCard === 'timeline') {
      await page.click('section.page-now .card-switch button:has-text("Timeline")');
      await page.waitForTimeout(250);
    }
    await page.evaluate(() => document.fonts && document.fonts.ready);
    for (const tab of TABS) {
      // DOM clicks, not pointer clicks: on a build whose layout is broken a panel can sit over
      // the tab bar, and the lane must still reach every tab to report it.
      const tap = (sel, text) => page.evaluate(([q, t]) => { const b = [...document.querySelectorAll(q)].find((x) => x.textContent.includes(t)); if (!b) throw new Error('no ' + q + ' with ' + t); b.click(); }, [sel, text]);
      if (tab === 'Split') { await tap('nav.tabs button', 'Plan'); await page.waitForTimeout(100); await tap('main button', 'Plan a sleeper split'); }
      else if (tab === 'More') { await page.evaluate(() => { const b = document.querySelector('header.top button[aria-label="Settings"]'); if (!b) throw new Error('no Settings gear button'); b.click(); }); }
      else await tap('nav.tabs button', tab);
      await page.waitForTimeout(300);
      // a tab tap now ANIMATES the strip to the page (smooth scroll): measure at rest,
      // not mid-flight — wait for the strip to seat on the active page's snap point (when active page is in the strip).
      await page.waitForFunction(() => { const m = document.querySelector('main'), p = document.querySelector('.page.is-active'); return !m || !p || !m.contains(p) || Math.abs(m.scrollLeft - p.offsetLeft) <= 1; }, null, { timeout: 2000 }).catch(() => {});
      const m = await page.evaluate(async () => {
        const de = document.documentElement, body = document.body;
        const app = document.querySelector('.app'), header = document.querySelector('header.top'), nav = document.querySelector('nav.tabs'), dock = document.querySelector('.dock'), main = document.querySelector('main');
        const page = document.querySelector('.page.is-active');
        const inStrip = !!(main && page && main.contains(page));
        const inSettings = !!(app && app.classList.contains('in-settings'));
        const rect = (el) => { if (!el) return null; const r = el.getBoundingClientRect(); return { top: Math.round(r.top * 100) / 100, bottom: Math.round(r.bottom * 100) / 100, left: Math.round(r.left * 100) / 100, right: Math.round(r.right * 100) / 100 }; };
        const vw = de.clientWidth, vh = window.innerHeight, innerW = window.innerWidth;
        // every element of the screen in view reaching past the viewport's side edges
        // (screen-reader-only clips excluded; the strip's other pages are supposed to
        // sit outside the viewport, clipped by the strip — they are not this screen)
        const wide = [];
        for (const el of document.querySelectorAll('body *')) {
          const pg = el.closest('.page');
          if (pg && pg !== page) continue;
          if (inSettings && (el.closest('header.top') || el.closest('nav.tabs') || el.closest('main.pages'))) continue;
          // the page frame itself is the strip's own box: Chromium seats a snap up to
          // a pixel off the exact point, which is the strip working, not overflow —
          // the page's CONTENTS are still scanned below.
          if (el.classList.contains('page')) continue;
          const r = el.getBoundingClientRect();
          if (r.width === 0 || r.height === 0) continue;
          if (r.right > vw + 0.5 || r.left < -0.5) {
            const cs = getComputedStyle(el);
            if (cs.position === 'absolute' && el.classList.contains('vh')) continue;
            wide.push(`${el.tagName.toLowerCase()}.${String(el.className && el.className.baseVal !== undefined ? el.className.baseVal : el.className).replace(/\s+/g, '.')} [${Math.round(r.left * 10) / 10}..${Math.round(r.right * 10) / 10}]`);
          }
        }
        // the scroller: whichever of document / shell actually has overflow to scroll
        const docScrollable = de.scrollHeight - de.clientHeight;
        const before = { header: rect(header), nav: rect(nav), dock: rect(dock), page: rect(page) };
        const chromeHidden = inSettings ? {
          hdrVis: header ? getComputedStyle(header).visibility : null,
          hdrOp: header ? getComputedStyle(header).opacity : null,
          hdrInert: !!header && (header.inert || header.hasAttribute('inert')),
          navVis: nav ? getComputedStyle(nav).visibility : null,
          navOp: nav ? getComputedStyle(nav).opacity : null,
          navInert: !!nav && (nav.inert || nav.hasAttribute('inert')),
          roomVis: page ? getComputedStyle(page).visibility : null,
          roomOp: page ? getComputedStyle(page).opacity : null,
        } : null;
        // Re-aimed (2026-11-20 logpin): on Log the vertical scroller is .log-scroll inside non-scrolling .page-log; other pages scroll on .page.
        const isLog = !!(page && page.classList.contains('page-log'));
        const scroller = isLog ? (page.querySelector('.log-scroll') || page) : page;
        // try to scroll everything, both axes, the way a thumb would. The strip itself
        // may move sideways — that is its job — so its seat is restored in the same
        // task, before the app's settle timer can read the probe as a page change.
        const stripPrev = main ? main.scrollLeft : 0;
        window.scrollTo(200, 100000);
        if (app) { app.scrollTop = 100000; app.scrollLeft = 200; }
        if (page) page.scrollTop = 100000;
        if (scroller && scroller !== page) scroller.scrollTop = 100000;
        if (main && inStrip) { main.scrollLeft = 200; }
        const stripMoved = main ? main.scrollLeft : null;
        if (main) main.scrollLeft = inStrip ? page.offsetLeft : stripPrev;
        await new Promise((r) => requestAnimationFrame(() => requestAnimationFrame(r)));
        const after = { header: rect(header), nav: rect(nav), dock: rect(dock), page: rect(page) };
        const moved = { winX: window.scrollX, winY: window.scrollY, appX: app ? app.scrollLeft : null, appY: app ? app.scrollTop : null, pageY: page ? page.scrollTop : null, scrollerY: scroller ? scroller.scrollTop : null, stripMoved, vvX: window.visualViewport ? window.visualViewport.offsetLeft + window.visualViewport.pageLeft : 0 };
        const out = {
          vw, vh, innerW, docScrollW: de.scrollWidth, docClientW: de.clientWidth, bodyScrollW: body.scrollWidth,
          appScrollW: app ? app.scrollWidth : null, appClientW: app ? app.clientWidth : null,
          appScrollH: app ? app.scrollHeight : null, appClientH: app ? app.clientHeight : null,
          appComputedH: app ? getComputedStyle(app).height : null, appOverflowY: app ? getComputedStyle(app).overflowY : null,
          pageScrollH: page ? page.scrollHeight : null, pageClientH: page ? page.clientHeight : null, pageOverflowY: page ? getComputedStyle(page).overflowY : null,
          scrollerScrollH: scroller ? scroller.scrollHeight : null, scrollerClientH: scroller ? scroller.clientHeight : null, scrollerOverflowY: scroller ? getComputedStyle(scroller).overflowY : null,
          isLog, inSettings, chromeHidden,
          docScrollable, wide: wide.slice(0, 12), wideCount: wide.length, before, after, moved,
          slots: { header: !!header && header.parentElement === app, nav: !!nav && nav.parentElement === app, dockInMain: !dock || (!!main && main.contains(dock)), mainInApp: !!main && main.parentElement === app },
        };
        window.scrollTo(0, 0); if (app) { app.scrollTop = 0; app.scrollLeft = 0; } if (page) page.scrollTop = 0; if (scroller && scroller !== page) scroller.scrollTop = 0; if (main) main.scrollLeft = inStrip ? page.offsetLeft : stripPrev;
        return out;
      });
      const tag = `[${W}x${H} ${nowCard} ${tab}]`;
      report.push({ size: `${W}x${H}`, nowCard, tab, ...m });
      // (a) no horizontal overflow
      ok(`${tag} (a) document scrollWidth <= clientWidth`, m.docScrollW <= m.docClientW && m.bodyScrollW <= m.docClientW, `doc ${m.docScrollW}/${m.docClientW}, body ${m.bodyScrollW}`);
      ok(`${tag} (a) the page is not zoomed out to fit something wider (innerWidth == ${W})`, m.innerW === W && m.vw === W, `innerWidth ${m.innerW}, clientWidth ${m.vw}`);
      ok(`${tag} (a) shell scrollWidth <= clientWidth`, m.appScrollW !== null && m.appScrollW <= m.appClientW, `shell ${m.appScrollW}/${m.appClientW}`);
      ok(`${tag} (a) no element reaches past the viewport's side edges`, m.wideCount === 0, m.wide.join(' ; '));
      ok(`${tag} (a) a sideways scroll moves nothing but the strip`, m.moved.winX === 0 && m.moved.appX === 0 && m.moved.vvX === 0, JSON.stringify(m.moved));
      // (b) shell slots + stable height
      ok(`${tag} (b) header, main and tab bar are the shell's own children`, m.slots.header && m.slots.nav && m.slots.mainInApp && m.slots.dockInMain, JSON.stringify(m.slots));
      ok(`${tag} (b) shell computed height == viewport height`, m.appComputedH === `${m.vh}px`, `computed ${m.appComputedH}, viewport ${m.vh}px`);
      // Re-aimed (2026-11-20 logpin): on Log .page-log has overflow-y:hidden and .log-scroll is the overflow-y:auto scroller; other pages keep overflow-y:auto on .page.
      ok(`${tag} (b) the document itself cannot scroll (active screen scroller is overflow-y auto)`, m.docScrollable <= 0 && m.moved.winY === 0 && (m.appOverflowY === 'auto' || m.appOverflowY === 'scroll') && m.scrollerOverflowY === 'auto' && (!m.isLog || (m.pageOverflowY === 'hidden' && m.moved.pageY === 0)), `doc overflow ${m.docScrollable}px, window.scrollY ${m.moved.winY}, shell ${m.appOverflowY}, page ${m.pageOverflowY}, scroller ${m.scrollerOverflowY}, pageY ${m.moved.pageY}`);
      ok(`${tag} (b) the content really scrolled under the panels`, m.scrollerScrollH > m.scrollerClientH ? m.moved.scrollerY > 0 : true, `scroller ${m.scrollerScrollH}/${m.scrollerClientH}, scrolled ${m.moved.scrollerY}`);
      const same = (a, b) => (!a && !b) || (a && b && a.top === b.top && a.bottom === b.bottom && a.left === b.left && a.right === b.right);
      // The dock is sticky INSIDE the scroller: at a fractional scroll offset the browser reports it a
      // fraction of a pixel off its slot, so for the dock "stays put" means within 1px; the header
      // and the tab bar are held to the exact pixel.
      const near = (a, b) => a && b && Math.abs(a.top - b.top) < 1 && Math.abs(a.bottom - b.bottom) < 1 && a.left === b.left && a.right === b.right;
      // Re-aimed (2026-11-21 transitions, Lorico): Settings is its own full-viewport room with main-app header & bottom bar hidden.
      if (tab === 'More') {
        ok(`${tag} (b) Settings room fills the viewport and hides main-app header & bottom bar`,
          m.inSettings && m.chromeHidden && m.chromeHidden.hdrVis === 'hidden' && m.chromeHidden.hdrOp === '0' && m.chromeHidden.hdrInert
          && m.chromeHidden.navVis === 'hidden' && m.chromeHidden.navOp === '0' && m.chromeHidden.navInert
          && m.chromeHidden.roomVis === 'visible' && m.chromeHidden.roomOp === '1'
          && m.before.page && m.before.page.top === 0 && m.before.page.bottom === m.vh,
          JSON.stringify({ chromeHidden: m.chromeHidden, page: m.before.page, vh: m.vh }));
      } else {
        ok(`${tag} (b) header stays at the top edge while content scrolls`, m.before.header && m.before.header.top === 0 && same(m.before.header, m.after.header), `${JSON.stringify(m.before.header)} → ${JSON.stringify(m.after.header)}`);
        ok(`${tag} (b) tab bar stays at the bottom edge while content scrolls`, m.before.nav && m.before.nav.bottom === m.vh && same(m.before.nav, m.after.nav), `${JSON.stringify(m.before.nav)} → ${JSON.stringify(m.after.nav)} (viewport ${m.vh})`);
      }
      if (tab === 'Now') {
        ok(`${tag} (b) status dock sits on the tab bar and stays put while content scrolls`, m.after.dock && m.after.nav && Math.abs(m.after.dock.bottom - m.after.nav.top) <= 1 && m.after.dock.left === 0 && m.after.dock.right === m.vw && near(m.before.dock, m.after.dock), `${JSON.stringify(m.before.dock)} → ${JSON.stringify(m.after.dock)}; nav ${JSON.stringify(m.after.nav)}`);
        ok(`${tag} (b) status dock is pinned from the first frame (no scroll needed)`, m.before.dock && Math.abs(m.before.dock.bottom - m.before.nav.top) <= 1, `${JSON.stringify(m.before.dock)}; nav ${JSON.stringify(m.before.nav)}`);
      }
    }
    ok(`[${W}x${H} ${nowCard}] no page errors`, errors.length === 0, errors.join(' | '));
    await ctx.close();
  }
}
// (c) Feel round 2 (2026-11-19, Lorico's on-device report on the live strip): a horizontal
// swipe that STARTS ON PANEL CONTENT pages the strip — on every panel, from a Plan row
// button, a log entry and a settings label alike — and a settle onto a new panel gives one
// haptic click. Real touch drags through CDP (touchStart, 20 touchMoves, touchEnd): the
// browser's own gesture detector and compositor scroll latching decide, as under a finger.
// The cause was `.page { overscroll-behavior: none }`: each page is a vertical scroller, it
// latched the sideways gesture and, with overscroll-behavior-x none, would not hand it up
// to the strip (diagnosis: test/dom/diag-swipe-touch.mjs, HANDOFF-FEEL.md).
for (const [W, H] of SIZES) {
  const ctx = await browser.newContext({ viewport: { width: W, height: H }, isMobile: true, hasTouch: true, deviceScaleFactor: 2, serviceWorkers: 'block' });
  await ctx.addInitScript((save) => {
    try { localStorage.setItem('hos-sandbox-v1', save); } catch { /* ignore */ }
    window.__vib = [];
    Object.defineProperty(Navigator.prototype, 'vibrate', { configurable: true, value: function (p) { const m = document.querySelector('main.pages'); window.__vib.push({ p, t: performance.now(), sl: m ? m.scrollLeft : -1, w: m ? m.clientWidth : 0 }); return true; } });
  }, wrapDriverSeed(seedRecord('dial')));
  const page = await ctx.newPage();
  const errors = []; page.on('pageerror', (e) => errors.push(String(e)));
  await page.goto(ORIGIN + '/', { waitUntil: 'load' });
  await page.waitForSelector('#root *');
  await unlockSplashInBrowser(page);
  await page.waitForTimeout(200);
  const ack = page.getByRole('button', { name: /^(I understand|Got it|OK|Continue)/ });
  if (await ack.count()) await ack.first().click();
  await page.evaluate(() => document.fonts && document.fonts.ready);
  const cdp = await ctx.newCDPSession(page);
  const drag = async (x, y, dx, dy) => {
    const N = 20;
    await cdp.send('Input.dispatchTouchEvent', { type: 'touchStart', touchPoints: [{ x, y }] });
    for (let i = 1; i <= N; i++) { await cdp.send('Input.dispatchTouchEvent', { type: 'touchMove', touchPoints: [{ x: x + dx * i / N, y: y + dy * i / N }] }); await new Promise((r) => setTimeout(r, 10)); }
    await cdp.send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] });
  };
  const seated = () => page.waitForFunction(() => { const m = document.querySelector('main.pages'), p = document.querySelector('.page.is-active'); return m && p && Math.abs(m.scrollLeft - p.offsetLeft) <= 1; }, null, { timeout: 2500 }).then(() => true, () => false);
  // Re-aimed (2026-11-20 logpin): Log's vertical scroll lives on .log-scroll inside non-scrolling .page-log.
  const st = () => page.evaluate(() => {
    const pg = document.querySelector('.page.is-active');
    const sc = pg && pg.classList.contains('page-log') ? (pg.querySelector('.log-scroll') || pg) : pg;
    return { active: pg?.className.match(/page-(\w+)/)?.[1], bar: document.querySelector('nav.tabs button.on')?.textContent.trim(), vib: window.__vib.length, top: sc?.scrollTop, pageTop: pg?.scrollTop };
  });
  // the first element matching `sel` on the active page whose centre is on screen, between
  // the header/pinned top and the tab bar / dock / pinned footer: where a finger on that content would land
  const spot = (sel) => page.evaluate((q) => {
    const pg = document.querySelector('.page.is-active');
    const hb = Math.max(document.querySelector('header.top')?.getBoundingClientRect().bottom ?? 0, pg.querySelector('.log-pin')?.getBoundingClientRect().bottom ?? 0);
    const dock = pg.querySelector('.dock'), foot = pg.querySelector('.log-foot'), nav = document.querySelector('nav.tabs');
    const lim = Math.min(nav.getBoundingClientRect().top, dock ? dock.getBoundingClientRect().top : Infinity, foot ? foot.getBoundingClientRect().top : Infinity);
    for (const el of pg.querySelectorAll(q)) {
      const r = el.getBoundingClientRect(); const x = Math.round(r.left + r.width / 2), y = Math.round(r.top + r.height / 2);
      if (r.width && r.height && y > hb + 8 && y < lim - 8) {
        const hit = document.elementFromPoint(x, y);
        if (hit && pg.contains(hit) && hit !== pg) return { x, y, hit: `${hit.tagName.toLowerCase()}${hit.className && typeof hit.className === 'string' ? '.' + hit.className.split(' ')[0] : ''}`, inControl: !!hit.closest('button, a, input, select, textarea, label') };
      }
    }
    return null;
  }, sel);
  const tag = `[${W}x${H} swipe]`;
  const css = await page.evaluate(() => { const c = getComputedStyle(document.querySelector('.page')); return `${c.overscrollBehaviorX}/${c.overscrollBehaviorY}`; });
  ok(`${tag} (c) a page hands sideways overscroll up to the strip (overscroll-behavior x auto), and keeps vertical closed (y none)`, css === 'auto/none', css);
  await seated();
  // Logpatch2 (F4): day-cycling swipe lives on the pinned day/graph area (.daynav + .log-graph-card),
  // while the rest of the Log page (.log-scroll entries + .log-foot) preserves strip paging Log → Now.
  // Prove BOTH gestures from the Log screen in real Chromium: day-cycling on .log-graph-card/.daynav
  // AND strip paging Log → Now starting right on a Log entry (button.entry).
  const spotRaw = (sel) => page.evaluate((q) => {
    const pg = document.querySelector('.page.is-active');
    for (const el of pg.querySelectorAll(q)) {
      const r = el.getBoundingClientRect();
      if (r.width && r.height) return { x: Math.round(r.left + r.width / 2), y: Math.round(r.top + r.height / 2), hit: `${el.tagName.toLowerCase()}.${String(el.className || '').split(' ')[0]}`, inControl: !!el.closest('button, a, input, select, textarea, label') };
    }
    return null;
  }, sel);
  // [from-panel, content selector, dx, expected panel, label]
  const legs = [
    ['now', '.hero, .card, section', -1, 'log', 'Now content'],
    ['log', 'button.entry', 1, 'now', 'a Log entry (button)'],
    ['now', '.hero, .card, section', 1, 'plan', 'Now content, rightward'],
    ['plan', 'button.plan-item b, button.plan-item', -1, 'now', 'a Plan row (button)'],
  ];
  for (const [from, sel, dir, want, label] of legs) {
    const b = await st();
    if (b.active !== from) { ok(`${tag} (c) leg setup on ${from}`, false, `active ${b.active}`); break; }
    if (from === 'log') {
      // Prove F4 day-cycling in real Chromium: rightward swipe on .log-graph-card cycles to previous day
      // (stays on Log, 0 strip haptics), leftward swipe on .daynav returns to Today (stays on Log).
      const dayTitle = () => page.evaluate(() => document.querySelector('.page-log .daynav-title')?.textContent?.trim() || '');
      const t0 = await dayTitle();
      const atGraph = await spotRaw('.log-graph-card');
      if (atGraph) { await drag(atGraph.x, atGraph.y, Math.round(W * 0.45), 4); await page.waitForTimeout(300); }
      const t1 = await dayTitle();
      const s1 = await st();
      ok(`${tag} (c) logpatch2 F4: rightward swipe on Log graph card cycles to previous day and stays on Log`,
        s1.active === 'log' && t1 !== t0 && s1.vib === b.vib, `active=${s1.active} day "${t0}"→"${t1}" vib +${s1.vib - b.vib}`);
      const atDaynav = await spotRaw('.daynav-title');
      if (atDaynav) { await drag(atDaynav.x, atDaynav.y, -Math.round(W * 0.45), 4); await page.waitForTimeout(300); }
      const t2 = await dayTitle();
      const s2 = await st();
      ok(`${tag} (c) logpatch2 F4: leftward swipe on Log daynav returns to Today and stays on Log`,
        s2.active === 'log' && t2 === t0 && s2.vib === b.vib, `active=${s2.active} day "${t1}"→"${t2}" vib +${s2.vib - b.vib}`);
    }
    const at = await spot(sel);
    if (!at) { ok(`${tag} (c) a swipe starting on ${label} pages ${from} → ${want}`, false, `no on-screen ${sel}`); break; }
    await drag(at.x, at.y, dir * Math.round(W * 0.7), 0);
    await page.waitForTimeout(400); await seated(); await page.waitForTimeout(250);
    const a = await st();
    ok(`${tag} (c) a swipe starting on ${label} pages ${from} → ${want}`, a.active === want && a.bar === { now: 'Now', plan: 'Plan', log: 'Log' }[want], `start on ${at.hit} (in a control: ${at.inControl}) → active ${a.active}, bar ${a.bar}`);
    ok(`${tag} (c) …and its settle gives exactly one haptic click`, a.vib - b.vib === 1, `vibrate calls +${a.vib - b.vib}`);
  }
  // Re-aimed (2026-11-20 nowplain): leftward diagonal swipe from Now pages to Log (index 2).
  // a slightly diagonal swipe (thumbs are not rulers) still pages
  {
    const b = await st(); const at = await spot('.hero, .card, section');
    if (at) { await drag(at.x, at.y, -Math.round(W * 0.7), 40); await page.waitForTimeout(400); await seated(); await page.waitForTimeout(250); }
    const a = await st();
    ok(`${tag} (c) a slightly diagonal swipe on Now content still pages to Log`, b.active === 'now' && a.active === 'log', `${b.active} → ${a.active}`);
    // Swiping further left on Log must NOT land on Settings (Settings is not a swipe destination).
    const atLog = await spot('button.entry');
    if (atLog) { await drag(atLog.x, atLog.y, -Math.round(W * 0.7), 0); await page.waitForTimeout(350); }
    const afterEdge = await st();
    ok(`${tag} (c) swiping left past Log stays on Log (Settings is not a swipe destination)`, afterEdge.active === 'log' && afterEdge.vib === a.vib, `active=${afterEdge.active} vib +${afterEdge.vib - a.vib}`);
  }
  // vertical scrolling is untouched: a vertical drag on Log scrolls the page, never the strip
  {
    await page.evaluate(() => [...document.querySelectorAll('nav.tabs button')].find((x) => x.textContent.includes('Log')).click());
    await page.waitForTimeout(300); await seated(); await page.waitForTimeout(200);
    // Near midnight the seed record's current carrier day is nearly empty (its 30 h span sits
    // mostly in yesterday), leaving .log-scroll nothing to scroll; step back a day so the drag
    // always has a genuinely overflowing list (Ada rerun 2026-11-21 ~00:01 CT: top 0 → 0).
    const overflows = await page.evaluate(() => { const sc = document.querySelector('.page-log .log-scroll'); return !!sc && sc.scrollHeight > sc.clientHeight + 4; });
    if (!overflows) { await page.click('.page-log button[aria-label="Previous day"]'); await page.waitForTimeout(300); }
    const b = await st(); const at = await spot('button.entry');
    if (at) { await drag(at.x, at.y, 0, -300); await page.waitForTimeout(500); }
    const a = await st();
    ok(`${tag} (c) a vertical drag on Log content scrolls the page and leaves the strip on Log`, b.active === 'log' && a.active === 'log' && a.top > b.top && a.vib === b.vib, `${b.active}/${b.top} → ${a.active}/${a.top}, vibrate +${a.vib - b.vib}`);
  }
  // Re-aimed (2026-11-20 nowplain): from Log(2), Now(1) is the adjacent tab.
  // a tab-bar tap glides the strip and ticks ONCE, when it locks onto the new panel — never on
  // the tap itself (haptic timing, 2026-11-20: "The haptic feedback should happen only when the
  // screen locks into place. Both the swiping and the tapping."). A tap on the tab of the panel
  // already showing never ticks at all.
  {
    const b = await st();
    const box = await page.evaluate(() => { const r = [...document.querySelectorAll('nav.tabs button')].find((x) => x.textContent.includes('Now')).getBoundingClientRect(); return { x: r.left + r.width / 2, y: r.top + r.height / 2 }; });
    const t0 = await page.evaluate(() => performance.now());
    await page.touchscreen.tap(box.x, box.y);
    await page.waitForTimeout(500); await seated(); await page.waitForTimeout(400);
    const a = await st();
    const early = await page.evaluate((t) => window.__vib.filter((v) => v.t >= t && v.t - t <= 100).length, t0);
    const late = await page.evaluate((t) => window.__vib.filter((v) => v.t - t > 100).length, t0);
    ok(`${tag} (c) a tab-bar tap to another panel: no tick on the tap, exactly one when the strip locks on`, a.active === 'now' && early === 0 && late === 1 && a.vib - b.vib === 1, `active ${a.active}; vibrate +${a.vib - b.vib} (${early} within 100ms of the tap, ${late} after)`);
    const b2 = await st();
    await page.touchscreen.tap(box.x, box.y);
    await page.waitForTimeout(500); await seated(); await page.waitForTimeout(400);
    const a2 = await st();
    ok(`${tag} (c) a tap on the tab of the panel already showing never ticks`, a2.active === 'now' && a2.vib === b2.vib, `active ${a2.active}; vibrate +${a2.vib - b2.vib}`);
  }
  // Re-aimed (2026-11-21 transitions, Lorico): strip is 3 panels Plan(0)–Now(1)–Log(2); Settings dissolves
  // in as its own room with zero strip scrolling and 1 crisp tap tick on enter & exit.
  // Plan↔Log is 2 ticks (pass Now, lock target); Now↔Plan and Now↔Log are 1 tick at lock.
  {
    const tabBox = (label) => page.evaluate((l) => {
      const el = l === 'Settings'
        ? document.querySelector('header.top button[aria-label="Settings"]')
        : l === 'SettingsBack'
          ? document.querySelector('section.page-settings button.settings-back')
          : [...document.querySelectorAll('nav.tabs button')].find((x) => x.textContent.includes(l));
      const r = el.getBoundingClientRect();
      return { x: r.left + r.width / 2, y: r.top + r.height / 2 };
    }, label);
    const glide = async (label) => {
      const box = await tabBox(label);
      const n0 = await page.evaluate(() => window.__vib.length);
      const t0 = await page.evaluate(() => performance.now());
      await page.touchscreen.tap(box.x, box.y);
      await page.waitForTimeout(700); await seated(); await page.waitForTimeout(400);
      const got = await page.evaluate((n) => window.__vib.slice(n), n0);
      const a = await st();
      const early = got.filter((v) => v.t - t0 <= 100).length;
      return { a, got, early, t0 };
    };
    const where = (g) => g.got.map((v) => `${Math.round(v.t - g.t0)}ms@${(v.sl / (v.w || 1)).toFixed(2)}`).join(' ');
    // Now(1) → Plan(0): adjacent = 1 tick at lock
    const g1 = await glide('Plan');
    ok(`${tag} (c) amendment A (transitions): Now → Plan ticks once, at the lock`, g1.a.active === 'plan' && g1.got.length === 1 && g1.early === 0 && g1.got[0].sl / (g1.got[0].w || 1) <= 0.02, `active ${g1.a.active}; ${g1.got.length} ticks: ${where(g1)}`);
    // Plan(0) → Log(2): pass Now(1), lock Log(2) = 2 ticks
    const g2 = await glide('Log');
    const pos2 = g2.got.map((v) => v.sl / (v.w || 1));
    ok(`${tag} (c) amendment A (transitions): Plan → Log ticks 2 times (Now, lock Log), none at press`, g2.a.active === 'log' && g2.got.length === 2 && g2.early === 0 && pos2[0] >= 0.99 && pos2[0] < 1.5 && Math.abs(pos2[1] - 2) <= 0.02, `active ${g2.a.active}; ${g2.got.length} ticks, ${g2.early} early: ${where(g2)}`);
    // Log(2) → Plan(0): pass Now(1), lock Plan(0) = 2 ticks
    const g3 = await glide('Plan');
    const pos3 = g3.got.map((v) => v.sl / (v.w || 1));
    ok(`${tag} (c) amendment A (transitions): Log → Plan ticks 2 times (Now, lock Plan), none at press`, g3.a.active === 'plan' && g3.got.length === 2 && g3.early === 0 && pos3[0] <= 1.01 && pos3[0] > 0.5 && pos3[1] <= 0.02, `active ${g3.a.active}; ${g3.got.length} ticks, ${g3.early} early: ${where(g3)}`);
    await glide('Now');
    // Now(1) → Log(2): adjacent = 1 tick at lock
    const g4 = await glide('Log');
    ok(`${tag} (c) amendment A (transitions): Now → Log ticks once, at the lock`, g4.a.active === 'log' && g4.got.length === 1 && g4.early === 0 && Math.abs(g4.got[0].sl / (g4.got[0].w || 1) - 2) <= 0.02, `active ${g4.a.active}; ${g4.got.length} ticks: ${where(g4)}`);
    // Gear → Settings room dissolve (from Log): zero strip scroll, main chrome hidden, 1 tap tick
    const slBeforeGear = await page.evaluate(() => document.querySelector('main.pages').scrollLeft);
    const nGear = await page.evaluate(() => window.__vib.length);
    const gearBox = await tabBox('Settings');
    await page.touchscreen.tap(gearBox.x, gearBox.y);
    await page.waitForTimeout(350);
    const gearRes = await page.evaluate((n) => {
      const m = document.querySelector('main.pages'), h = document.querySelector('header.top'), nav = document.querySelector('nav.tabs'), sr = document.querySelector('section.page-settings');
      return {
        sl: m.scrollLeft,
        vib: window.__vib.slice(n).length,
        inSettings: document.querySelector('.app').classList.contains('in-settings'),
        hdrVis: getComputedStyle(h).visibility,
        navVis: getComputedStyle(nav).visibility,
        srVis: getComputedStyle(sr).visibility,
        srOp: getComputedStyle(sr).opacity,
        backText: sr.querySelector('button.settings-back')?.textContent?.trim() ?? '',
      };
    }, nGear);
    ok(`${tag} (c) transitions: Gear → Settings dissolves without scrolling strip (sl=${slBeforeGear}), hides chrome, 1 tap tick`,
      gearRes.sl === slBeforeGear && gearRes.vib === 1 && gearRes.inSettings && gearRes.hdrVis === 'hidden' && gearRes.navVis === 'hidden' && gearRes.srVis === 'visible' && gearRes.srOp === '1' && gearRes.backText === 'Log',
      JSON.stringify(gearRes));
    // Settings Back → Log: zero strip scroll, chrome restored, lands back on Log, 1 tap tick
    const nBack = await page.evaluate(() => window.__vib.length);
    const backBox = await tabBox('SettingsBack');
    await page.touchscreen.tap(backBox.x, backBox.y);
    await page.waitForTimeout(350);
    const backRes = await page.evaluate((n) => {
      const m = document.querySelector('main.pages'), h = document.querySelector('header.top'), nav = document.querySelector('nav.tabs'), sr = document.querySelector('section.page-settings');
      return {
        sl: m.scrollLeft,
        vib: window.__vib.slice(n).length,
        inSettings: document.querySelector('.app').classList.contains('in-settings'),
        hdrVis: getComputedStyle(h).visibility,
        navVis: getComputedStyle(nav).visibility,
        srVis: getComputedStyle(sr).visibility,
        active: document.querySelector('.page.is-active')?.className ?? '',
        bar: document.querySelector('nav.tabs button.on')?.textContent?.trim() ?? null,
      };
    }, nBack);
    ok(`${tag} (c) transitions: Settings Back dissolves back to Log without scrolling strip, restores chrome, 1 tap tick`,
      backRes.sl === slBeforeGear && backRes.vib === 1 && !backRes.inSettings && backRes.hdrVis === 'visible' && backRes.navVis === 'visible' && backRes.srVis === 'hidden' && /\bpage-log\b/.test(backRes.active) && backRes.bar === 'Log',
      JSON.stringify(backRes));
  }
  ok(`${tag} no page errors`, errors.length === 0, errors.join(' | '));
  await ctx.close();
}
// (d) Gemini round (2026-11-19): Gemini's live-site breakdown, the layout items, in Gemini's own
// state — DEMO, then one status tap: Off Duty for 1h59 with nothing behind it ("History incomplete").
//   D  the Log's live row keeps its duration on the title's line, right-aligned (it wrapped under
//      the dot: the live row had a 2-column grid for 4 children); A rides along (count = rows).
//   F  the meter's segments are whole (the tile rounds to the bar — a fixed 12px tile left a cut
//      sliver at the right end), and nothing on a Timeline axis track reaches past either end
//      (the 70-hr cap hung 1.5px out, its run-past arrow 2px).
//   E  the "History incomplete" banner holds its button inside its border on Plan, the load
//      check and More (Gemini saw it overflow on Plan; not reproduced at any size — a guard).
//   C  content scrolled into view lands clear of the fixed bars: the pages' scroll padding now
//      covers the tab bar (and on Now the status dock), so scrollIntoView / focus no longer park
//      a target behind them; and at the end of the scroll everything clears (guard).
const geminiSeed = (nowCard) => ({ segments: [], current: { status: 'OFF', since: nowMinute - 119, createdAt: 1 }, historyAcknowledged: false, disclaimerAcked: true, tzChosen: true, themeChosen: true, theme: 'day', nowCard, nowCardAsked: true });
for (const [W, H] of SIZES) {
  for (const nowCard of ['dial', 'timeline']) {
    const ctx = await browser.newContext({ viewport: { width: W, height: H }, isMobile: true, hasTouch: true, deviceScaleFactor: 2, serviceWorkers: 'block' });
    await ctx.addInitScript((save) => { try { localStorage.setItem('hos-sandbox-v1', save); } catch { /* ignore */ } }, wrapDriverSeed(geminiSeed(nowCard)));
    const page = await ctx.newPage();
    const errors = []; page.on('pageerror', (e) => errors.push(String(e)));
    await page.goto(ORIGIN + '/', { waitUntil: 'load' });
    await page.waitForSelector('#root *');
    await unlockSplashInBrowser(page);
    await page.waitForTimeout(200);
    const ack = page.getByRole('button', { name: /^(I understand|Understood|Got it|OK|Continue)/ });
    if (await ack.count()) await ack.first().click();
    if (nowCard === 'timeline') {
      await page.click('section.page-now .card-switch button:has-text("Timeline")');
      await page.waitForTimeout(250);
    }
    await page.evaluate(() => document.fonts && document.fonts.ready);
    const tag = `[${W}x${H} ${nowCard} gemini]`;
    const tap = (sel, text) => page.evaluate(([q, t]) => { const b = [...document.querySelectorAll(q)].find((x) => x.textContent.includes(t)); if (!b) throw new Error('no ' + q + ' with ' + t); b.click(); }, [sel, text]);
    const settle = async () => { await page.waitForTimeout(250); await page.waitForFunction(() => { const m = document.querySelector('main'), p = document.querySelector('.page.is-active'); return !m || !p || Math.abs(m.scrollLeft - p.offsetLeft) <= 1; }, null, { timeout: 2000 }).catch(() => {}); };
    // ---- Now
    const now = await page.evaluate(async () => {
      const two = () => new Promise((r) => requestAnimationFrame(() => requestAnimationFrame(r)));
      const pg = document.querySelector('.page.is-active');
      const dock = pg.querySelector('.dock');
      const meters = [...pg.querySelectorAll('.meter-bar')].map((b) => { const a = getComputedStyle(b, '::after'); return { repeat: a.backgroundRepeat, size: a.backgroundSize, img: a.backgroundImage.slice(0, 26) }; });
      const over = [];
      for (const t of pg.querySelectorAll('.taxis-track:not(.taxis-track-head)')) {
        const tb = t.getBoundingClientRect();
        for (const c of t.querySelectorAll('*')) { const r = c.getBoundingClientRect(); if (!r.width) continue; if (r.right - tb.right > 0.05 || tb.left - r.left > 0.05) over.push(`${c.className} ${(r.left - tb.left).toFixed(2)}..${(r.right - tb.right).toFixed(2)}`); }
      }
      const arrows = pg.querySelectorAll('.taxis-arrow').length;
      // C: scroll the Last-24h card into view at the bottom edge — the browser honours scroll-padding
      const card = [...pg.querySelectorAll('.card')].find((c) => /Last 24 hours/i.test(c.textContent));
      card.scrollIntoView({ block: 'end' }); await two();
      const intoView = { cardBottom: card.getBoundingClientRect().bottom, dockTop: dock.getBoundingClientRect().top };
      pg.scrollTop = 1e6; await two();
      const rest = [...pg.querySelectorAll('.now-rest > *')].filter((e) => !e.classList.contains('dock') && e.getBoundingClientRect().height > 0);
      const lastEl = rest[rest.length - 1];
      // B3 grouped Now's post-graph actions inside `.shift-actions-card`; verify both the card bottom and the "Exceptions this shift" button clear the dock.
      const excBtn = [...lastEl.querySelectorAll('button')].find((b) => /Exceptions this shift/.test(b.textContent));
      const atEnd = {
        lastBottom: lastEl.getBoundingClientRect().bottom,
        excBottom: excBtn ? excBtn.getBoundingClientRect().bottom : 1e9,
        hasExc: !!excBtn,
        dockTop: dock.getBoundingClientRect().top,
        lastText: lastEl.textContent.slice(0, 80),
      };
      pg.scrollTop = 0; await two();
      return { meters, over, arrows, intoView, atEnd, dockH: getComputedStyle(document.documentElement).getPropertyValue('--dock-h') };
    });
    if (nowCard === 'dial') {
      ok(`${tag} (d) F: every meter's segment tile rounds to the bar (whole segments, no cut sliver)`, now.meters.length === 4 && now.meters.every((m) => m.repeat === 'round' && /^12px/.test(m.size)), JSON.stringify(now.meters[0]));
    } else {
      ok(`${tag} (d) F: nothing on a Timeline axis track reaches past either end (cap, walls, run-past arrow)`, now.over.length === 0 && now.arrows > 0, `${now.arrows} arrow(s); ${now.over.join(' ; ')}`);
    }
    ok(`${tag} (d) C: the Last-24h card scrolled into view (block end) lands clear of the status dock`, now.intoView.cardBottom <= now.intoView.dockTop + 0.5, `card bottom ${now.intoView.cardBottom.toFixed(1)}, dock top ${now.intoView.dockTop.toFixed(1)} (--dock-h ${now.dockH})`);
    ok(`${tag} (d) C: at the end of Now's scroll the last block ("Exceptions this shift" in Shift actions) clears the dock`, now.atEnd.lastBottom <= now.atEnd.dockTop && now.atEnd.hasExc && now.atEnd.excBottom <= now.atEnd.dockTop, `${now.atEnd.lastText} bottom ${now.atEnd.lastBottom.toFixed(1)}, excBottom ${now.atEnd.excBottom.toFixed(1)}, dock top ${now.atEnd.dockTop.toFixed(1)}`);
    if (nowCard === 'dial') {
      // ---- E: the banner on Plan / the load check / More
      const banner = () => page.evaluate(() => { const pg = document.querySelector('.page.is-active'); const box = [...pg.querySelectorAll('.warnbox')].find((b) => b.textContent.includes('History incomplete')); if (!box) return null; const btn = box.querySelector('button'); const cs = getComputedStyle(box); return +(btn.getBoundingClientRect().bottom - (box.getBoundingClientRect().bottom - parseFloat(cs.borderBottomWidth))).toFixed(1); });
      await tap('nav.tabs button', 'Plan'); await settle();
      const eHub = await banner();
      await tap('.page.is-active button', 'Can I take this load?'); await settle();
      const eLoad = await banner();
      // ---- C: load check step 2 runs in the full-viewport Plan tool room (tab bar hidden/inert);
      // Next scrolled into view & at end of scroll clears the room's bottom edge cleanly.
      await tap('.page.is-active button', 'Next: when you leave'); await page.waitForTimeout(250);
      const step2 = await page.evaluate(async () => {
        const two = () => new Promise((r) => requestAnimationFrame(() => requestAnimationFrame(r)));
        const pg = document.querySelector('.page.is-active'); const nav = document.querySelector('nav.tabs'); const next = pg.querySelector('button.flow-next');
        const navCs = getComputedStyle(nav);
        next.scrollIntoView({ block: 'end' }); await two();
        const a = { bottom: next.getBoundingClientRect().bottom, vh: window.innerHeight };
        pg.scrollTop = 1e6; await two();
        const b = { bottom: next.getBoundingClientRect().bottom, vh: window.innerHeight };
        pg.scrollTop = 0; await two();
        return { a, b, head: pg.querySelector('.flow-head').textContent, inPlanTool: document.querySelector('.app')?.classList.contains('in-plan-tool'), navHidden: navCs.visibility === 'hidden' && parseFloat(navCs.opacity) === 0 && nav.inert };
      });
      ok(`${tag} (d) C: load step 2's Next scrolled into view lands clear inside the full-viewport tool room`, step2.inPlanTool && step2.navHidden && step2.a.bottom <= step2.a.vh + 0.5, `next bottom ${step2.a.bottom.toFixed(1)}, vh ${step2.a.vh}, navHidden ${step2.navHidden}`);
      ok(`${tag} (d) C: …and at the end of the scroll it clears the bottom padding cleanly`, step2.b.bottom <= step2.b.vh - 20, `next bottom ${step2.b.bottom.toFixed(1)}, vh ${step2.b.vh}`);
      // Exit Load tool room back to Plan hub (step 2 -> step 1 -> Plan) so header gear is visible
      await page.evaluate(() => { document.querySelector('.page.is-active .flow-head button')?.click(); }); await page.waitForTimeout(150);
      await page.evaluate(() => { document.querySelector('.page.is-active .flow-head button')?.click(); }); await page.waitForTimeout(300);
      await page.evaluate(() => { const b = document.querySelector('header.top button[aria-label="Settings"]'); if (!b) throw new Error('no Settings gear button'); b.click(); }); await page.waitForTimeout(300);
      const eMore = await banner();
      ok(`${tag} (d) E: the "History incomplete" button sits inside its banner on Plan, the load check and More`, [eHub, eLoad, eMore].every((x) => x !== null && x <= 0), `plan ${eHub}, load ${eLoad}, more ${eMore} (px past the inner bottom edge)`);
      // ---- D (+A): the Log's live row (exit Settings room first so bottom bar is restored)
      await page.evaluate(() => { document.querySelector('section.page-settings button.settings-back')?.click(); }); await page.waitForTimeout(300);
      await tap('nav.tabs button', 'Log'); await settle();
      const log = await page.evaluate(() => {
        const pg = document.querySelector('.page.is-active');
        const live = pg.querySelector('.entry.live'); if (!live) return null;
        const len = live.querySelector('.entry-len').getBoundingClientRect(), name = live.querySelector('b').getBoundingClientRect(), row = live.getBoundingClientRect(), ico = live.querySelector('svg').getBoundingClientRect();
        return { sameLine: len.top < name.bottom && len.bottom > name.top, rightOfTitle: len.left >= name.right, chevronLast: ico.left >= len.right && ico.right <= row.right + 0.5, lenLines: Math.round(len.height / parseFloat(getComputedStyle(live.querySelector('.entry-len')).lineHeight || '20')), title: (pg.textContent.match(/Entries on this day \(\d+\)/) || [''])[0], rows: pg.querySelectorAll('.entry').length };
      });
      ok(`${tag} (d) D: the live row's duration stays on the title's line, right of it, before the chevron`, log && log.sameLine && log.rightOfTitle && log.chevronLast, JSON.stringify(log));
      ok(`${tag} (d) A: the Log title counts the live row it draws`, log && log.title === `Entries on this day (${log.rows})` && log.rows === 1, JSON.stringify(log && { title: log.title, rows: log.rows }));
    }
    ok(`${tag} no page errors`, errors.length === 0, errors.join(' | '));
    await ctx.close();
  }
}
// (e) DESIGN-NAV + nowplain (2026-11-20): browser-verified pins for the equal-width bar
// (Plan — Now — Log — More), open-on-Now at frame 1 (R2), driving-view return (R1), Now-only
// dock & --dock-h stability, plain Now button (no tab-now class or plate), TimeHead headers
// traveling with Log/Plan, and zero overflow across both sizes & themes.
for (const [W, H] of SIZES) {
  for (const theme of ['day', 'night']) {
    const ctx = await browser.newContext({ viewport: { width: W, height: H }, isMobile: true, hasTouch: true, deviceScaleFactor: 2, serviceWorkers: 'block' });
    await ctx.addInitScript((save) => {
      try { localStorage.setItem('hos-sandbox-v1', save); } catch { /* ignore */ }
      window.__firstFrame = null;
      const obs = new MutationObserver(() => {
        const m = document.querySelector('main.pages');
        if (!m || window.__firstFrame) return;
        obs.disconnect();
        requestAnimationFrame(() => {
          const p = document.querySelector('.page.is-active');
          const np = document.querySelector('.page-now');
          window.__firstFrame = {
            sl: m.scrollLeft,
            iw: window.innerWidth,
            active: p ? p.className : null,
            nowLeft: np ? Math.round(np.getBoundingClientRect().left * 10) / 10 : null,
          };
        });
      });
      obs.observe(document, { childList: true, subtree: true });
    }, wrapDriverSeed({ ...seedRecord('dial'), theme }));
    const page = await ctx.newPage();
    const errors = []; page.on('pageerror', (e) => errors.push(String(e)));
    await page.goto(ORIGIN + '/', { waitUntil: 'load' });
    await unlockSplashInBrowser(page);
    await page.waitForSelector('main.pages');
    await page.waitForFunction(() => window.__firstFrame !== null, null, { timeout: 2000 });
    await page.evaluate(() => document.fonts && document.fonts.ready);
    await page.waitForTimeout(150);
    const tag = `[${W}x${H} ${theme} nav]`;
    const tapNav = async (label) => {
      if (label !== 'More' && label !== 'Settings') {
        const wasSettings = await page.evaluate(() => !!document.querySelector('.app.in-settings'));
        if (wasSettings) {
          await page.evaluate(() => { document.querySelector('section.page-settings button.settings-back')?.click(); });
          await page.waitForTimeout(300);
        }
      }
      await page.evaluate((l) => {
        const b = (l === 'More' || l === 'Settings')
          ? document.querySelector('header.top button[aria-label="Settings"]')
          : [...document.querySelectorAll('nav.tabs button')].find((x) => x.textContent.trim() === l);
        if (!b) throw new Error('no tab ' + l);
        b.click();
      }, label);
    };
    const settle = async () => { await page.waitForTimeout(300); await page.waitForFunction(() => { const m = document.querySelector('main.pages'), p = document.querySelector('.page.is-active'); return !m || !p || !m.contains(p) || Math.abs(m.scrollLeft - p.offsetLeft) <= 1; }, null, { timeout: 2500 }).catch(() => {}); };

    // 1 + 2. Order & Open-on-Now at the first animation frame after load (R2)
    // Re-aimed (2026-11-21 transitions + plan-dissolve, Lorico): bar & strip are both 3 panels (Plan/Now/Log); Settings & Plan tool rooms live outside main.pages; TopBar .top-right is clock → gear → theme.
    const open = await page.evaluate(() => {
      const bar = [...document.querySelectorAll('nav.tabs button')].map((b) => b.textContent.trim());
      const strip = [...document.querySelectorAll('main.pages > section.page')].map((s) => [...s.classList].find((c) => c.startsWith('page-')));
      const sr = document.querySelector('.app > section.page-settings.room.settings-room');
      const pr = document.querySelector('.app > section.page-tool.room.plan-room');
      const topRight = [...document.querySelectorAll('header.top .top-right > *')].map((el) => {
        if (el.classList.contains('clock')) return 'clock';
        if (el.getAttribute('aria-label') === 'Plain Rules') return 'book';
        if (el.getAttribute('aria-label') === 'Settings') return 'gear';
        return el.classList.contains('theme-btn') ? 'theme' : el.tagName;
      });
      return { ff: window.__firstFrame, bar, strip, hasSettingsRoom: !!sr, hasPlanRoom: !!pr, topRight };
    });
    ok(`${tag} (e) order: bar is Plan/Now/Log, strip is 3 pages (page-plan/page-now/page-log), Settings & Plan tool rooms sit outside strip, Now header is clock/book/gear/theme`,
      JSON.stringify(open.bar) === '["Plan","Now","Log"]' && JSON.stringify(open.strip) === '["page-plan","page-now","page-log"]'
      && open.hasSettingsRoom && open.hasPlanRoom && JSON.stringify(open.topRight) === '["clock","book","gear","theme"]', JSON.stringify(open));
    ok(`${tag} (e) open on Now at first animation frame (R2): scrollLeft === innerWidth and page-now visible`, open.ff && open.ff.sl === W && open.ff.iw === W && /\bpage-now\b/.test(open.ff.active || '') && Math.abs(open.ff.nowLeft) <= 1, JSON.stringify(open.ff));

    // 6. Equal-width tabs & plain Now treatment (active)
    // Re-aimed (2026-11-20 nowplain): four equal-width columns (1fr 1fr 1fr 1fr) spanning exact viewport width; Now carries no tab-now class and no ::after plate background.
    const nowStyle = await page.evaluate(() => {
      const nav = document.querySelector('nav.tabs');
      const btns = [...nav.querySelectorAll('button')];
      const nowBtns = [...nav.querySelectorAll('button.tab-now')];
      const nb = btns[1];
      const rects = btns.map((b) => { const r = b.getBoundingClientRect(); return { left: Math.round(r.left * 10) / 10, right: Math.round(r.right * 10) / 10, width: Math.round(r.width * 10) / 10, height: Math.round(r.height * 10) / 10, top: Math.round(r.top * 10) / 10 }; });
      const navR = nav.getBoundingClientRect();
      const cs = getComputedStyle(nb), aft = getComputedStyle(nb, '::after'), bef = getComputedStyle(nb, '::before');
      const svgCol = getComputedStyle(nb.querySelector('svg')).color;
      return {
        tabNowCount: nowBtns.length,
        nowHasTabNow: nb.classList.contains('tab-now'),
        on: nb.classList.contains('on'),
        widths: rects.map((r) => r.width),
        sumWidth: Math.round(rects.reduce((a, r) => a + r.width, 0) * 10) / 10,
        firstLeft: rects[0].left,
        lastRight: rects[rects.length - 1].right,
        heights: rects.map((r) => r.height),
        tops: rects.map((r) => r.top),
        navTop: Math.round(navR.top * 10) / 10,
        aftContent: aft.content,
        aftBg: aft.backgroundColor,
        befBg: bef.backgroundColor,
        bgImg: cs.backgroundImage,
        color: cs.color,
        svgCol,
      };
    });
    const T = theme === 'day' ? DAY : NIGHT;
    const wantText = tokRgb(T['--text']);
    const wantMuted = tokRgb(T['--muted']);
    const wantAccent = tokRgb(T['--ring']); // the bar's icon + lamp wear the bezel ring
    // Re-aimed (2026-11-21 nav-gear, Lorico): three equal-width columns (1fr 1fr 1fr) spanning exact viewport width.
    const maxW = Math.max(...nowStyle.widths), minW = Math.min(...nowStyle.widths);
    ok(`${tag} (e) equal-width tabs: all three measure equal width (${(W / 3).toFixed(1)}px), span [0..${W}], 60px height, nothing raised`,
      nowStyle.widths.length === 3
      && maxW - minW <= 0.5
      && Math.abs(nowStyle.sumWidth - W) <= 0.5
      && Math.abs(nowStyle.firstLeft) <= 0.5
      && Math.abs(nowStyle.lastRight - W) <= 0.5
      && nowStyle.heights.every((h) => Math.abs(h - 60) <= 1)
      && nowStyle.tops.every((t) => Math.abs(t - nowStyle.tops[0]) <= 0.5 && t >= nowStyle.navTop),
      JSON.stringify(nowStyle));
    ok(`${tag} (e) Now active button matches standard .on styling: no tab-now class, no ::after plate, standard text/accent/bar`,
      nowStyle.tabNowCount === 0 && !nowStyle.nowHasTabNow && nowStyle.on
      && nowStyle.aftContent === 'none' && nowStyle.aftBg === 'rgba(0, 0, 0, 0)'
      && nowStyle.color === wantText && nowStyle.svgCol === wantAccent && nowStyle.befBg === wantAccent
      && /linear-gradient/.test(nowStyle.bgImg),
      JSON.stringify(nowStyle));

    // 4 + 5. Dock Now-only geometry & --dock-h stability across all 4 panels, plus TimeHead & overflow
    const dockNow = await page.evaluate(() => {
      const docks = [...document.querySelectorAll('.dock')];
      const nowPg = document.querySelector('section.page-now');
      const nav = document.querySelector('nav.tabs');
      const dr = docks[0]?.getBoundingClientRect(), nr = nav.getBoundingClientRect();
      return {
        count: docks.length,
        inNow: !!nowPg && nowPg.contains(docks[0]),
        inNav: nav.contains(docks[0]),
        hasDockClasses: [...document.querySelectorAll('main.pages > section.has-dock')].map((s) => [...s.classList].find((c) => c.startsWith('page-'))),
        dockH: getComputedStyle(document.documentElement).getPropertyValue('--dock-h').trim(),
        dockBottom: dr ? Math.round(dr.bottom * 10) / 10 : null,
        navTop: Math.round(nr.top * 10) / 10,
        dockLeft: dr ? Math.round(dr.left * 10) / 10 : null,
        dockRight: dr ? Math.round(dr.right * 10) / 10 : null,
        nowInert: nowPg.inert || nowPg.hasAttribute('inert'),
        nowHidden: nowPg.getAttribute('aria-hidden'),
      };
    });
    ok(`${tag} (e) dock on Now: unique in page-now, flush on bar, full width, not inert`,
      dockNow.count === 1 && dockNow.inNow && !dockNow.inNav
      && JSON.stringify(dockNow.hasDockClasses) === '["page-now"]'
      && Math.abs(dockNow.dockBottom - dockNow.navTop) <= 1
      && dockNow.dockLeft === 0 && dockNow.dockRight === W
      && !dockNow.nowInert && dockNow.nowHidden !== 'true',
      JSON.stringify(dockNow));

    const offChecks = [];
    for (const label of ['Plan', 'Log', 'More', 'Now']) {
      await tapNav(label); await settle();
      const snap = await page.evaluate((lbl) => {
        const de = document.documentElement;
        const pg = document.querySelector('.page.is-active');
        const nowPg = document.querySelector('section.page-now');
        const dock = document.querySelector('.dock');
        const dr = dock.getBoundingClientRect();
        const navBtns = [...document.querySelectorAll('nav.tabs button')];
        const nb = navBtns[1];
        const tabClips = navBtns.filter((b) => b.scrollWidth > b.clientWidth + 0.5 || b.getBoundingClientRect().height > 61.5).map((b) => `${b.textContent.trim()}:${b.scrollWidth}/${b.clientWidth}h${b.getBoundingClientRect().height}`);
        const th = pg.querySelectorAll('p.timehead');
        const thRect = th[0]?.getBoundingClientRect() ?? null;
        const pgRect = pg.getBoundingClientRect();
        const csPg = getComputedStyle(pg);
        const nbCs = getComputedStyle(nb), nbAft = getComputedStyle(nb, '::after');
        const otherInactive = navBtns.find((b) => b !== nb && !b.classList.contains('on'));
        const otherCs = otherInactive ? getComputedStyle(otherInactive) : null;
        return {
          lbl,
          activePage: [...pg.classList].find((c) => c.startsWith('page-')),
          litBar: navBtns.find((b) => b.classList.contains('on'))?.textContent.trim() ?? null,
          docOverflow: de.scrollWidth !== window.innerWidth,
          pageOverflow: pg.scrollWidth !== pg.clientWidth,
          tabClips,
          dockH: getComputedStyle(de).getPropertyValue('--dock-h').trim(),
          scrollPadBottom: csPg.scrollPaddingBottom,
          dockRect: { left: Math.round(dr.left * 10) / 10, right: Math.round(dr.right * 10) / 10 },
          nowInert: nowPg.inert || nowPg.hasAttribute('inert'),
          nowHidden: nowPg.getAttribute('aria-hidden'),
          nowBtnOn: nb.classList.contains('on'),
          nowHasTabNow: nb.classList.contains('tab-now'),
          otherOn: navBtns.some((b) => b !== nb && b.classList.contains('on')),
          nowAftContent: nbAft.content,
          nowAftBg: nbAft.backgroundColor,
          nowBg: nbCs.backgroundColor,
          nowBgImg: nbCs.backgroundImage,
          nowColor: nbCs.color,
          otherInactiveColor: otherCs?.color ?? null,
          otherInactiveBgImg: otherCs?.backgroundImage ?? null,
          thCount: th.length,
          thText: th[0] ? th[0].textContent.replace(/\u2019/g, "'").trim() : null,
          logPinStartsDaynav: lbl === 'Log'
            ? (pg.querySelector('.log-pin')?.firstElementChild?.classList.contains('daynav') ?? false)
            : true,
          planTitleInBox: lbl === 'Plan'
            ? (() => {
                const h1 = pg.querySelector('h1.screen-title');
                const r = h1?.getBoundingClientRect();
                return !!h1 && h1.textContent.trim() === 'Plan' && r.left >= pgRect.left - 0.5 && r.right <= pgRect.right + 0.5;
              })()
            : true,
        };
      }, label);
      offChecks.push(snap);
    }
    const wantPage = { Plan: 'page-plan', Now: 'page-now', Log: 'page-log', More: 'page-settings' };
    // Re-aimed (2026-11-21 nav-gear, Lorico): Settings (gear) opens page-settings with no bottom-bar tab lit; Plan/Now/Log light only themselves.
    ok(`${tag} (e) Plan/Now/Log tabs open their screen and light only themselves; Settings gear opens page-settings with no bar tab lit`,
      offChecks.every((s) => s.activePage === wantPage[s.lbl] && (s.lbl === 'More' ? s.litBar === null : s.litBar === s.lbl)),
      JSON.stringify(offChecks.map((s) => ({ l: s.lbl, pg: s.activePage, lit: s.litBar }))));
    const offNow = offChecks.filter((s) => s.lbl !== 'Now');
    ok(`${tag} (e) dock off Now: completely outside [0, ${W}) and page-now inert + aria-hidden on Plan/Log/More`,
      offNow.every((s) => (s.dockRect.right <= 0.5 || s.dockRect.left >= W - 0.5) && s.nowInert && s.nowHidden === 'true'),
      JSON.stringify(offNow.map((s) => ({ l: s.lbl, r: s.dockRect, inert: s.nowInert, hid: s.nowHidden }))));
    // Re-aimed (2026-11-21 transitions, Lorico): Plan & Log reserve the 61px tab bar (73px scroll-padding-bottom); Settings room has no bottom bar (24px).
    ok(`${tag} (e) --dock-h unchanged off Now (${dockNow.dockH}) and strip pages scroll-padding-bottom independent (73px; Settings 24px)`,
      offNow.every((s) => s.dockH === dockNow.dockH && s.scrollPadBottom === (s.lbl === 'More' ? '24px' : '73px')),
      JSON.stringify(offNow.map((s) => ({ l: s.lbl, h: s.dockH, spb: s.scrollPadBottom }))));
    const logSnap = offChecks.find((s) => s.lbl === 'Log');
    const planSnap = offChecks.find((s) => s.lbl === 'Plan');
    const moreSnap = offChecks.find((s) => s.lbl === 'More');
    const nowSnap = offChecks.find((s) => s.lbl === 'Now');
    // Re-aimed (2026-11-20 nowplain): inactive Now button matches other inactive tabs (no tab-now, no ::after plate, --muted text, no bg).
    ok(`${tag} (e) Now inactive on Log: no tab-now, no ::after plate, matches other inactive tabs (--muted, transparent bg)`,
      !logSnap.nowBtnOn && !logSnap.nowHasTabNow && logSnap.otherOn
      && logSnap.nowAftContent === 'none' && logSnap.nowAftBg === 'rgba(0, 0, 0, 0)'
      && logSnap.nowBg === 'rgba(0, 0, 0, 0)' && logSnap.nowBgImg === 'none'
      && logSnap.nowColor === wantMuted && logSnap.nowColor === logSnap.otherInactiveColor && logSnap.nowBgImg === logSnap.otherInactiveBgImg,
      JSON.stringify({ aftC: logSnap.nowAftContent, aftBg: logSnap.nowAftBg, bg: logSnap.nowBg, bgImg: logSnap.nowBgImg, col: logSnap.nowColor, wantMuted, otherCol: logSnap.otherInactiveColor }));
    // Re-aimed (2026-11-21 removals): TimeHead eyebrows removed on Plan and Log (absent on all 4 panels); .log-pin starts with .daynav and Plan keeps h1.screen-title.
    ok(`${tag} (e) TimeHead absent on all 4 panels (Log, Plan, Now, More); .log-pin starts with .daynav and Plan keeps heading`,
      logSnap.thCount === 0 && planSnap.thCount === 0 && nowSnap.thCount === 0 && moreSnap.thCount === 0
      && logSnap.logPinStartsDaynav && planSnap.planTitleInBox,
      JSON.stringify(offChecks.map((s) => ({ l: s.lbl, n: s.thCount, pinDaynav: s.logPinStartsDaynav, planH1: s.planTitleInBox }))));
    ok(`${tag} (e) no horizontal overflow, no tab wrap/clip on any of the 4 panels`,
      offChecks.every((s) => !s.docOverflow && !s.pageOverflow && s.tabClips.length === 0),
      JSON.stringify(offChecks.map((s) => ({ l: s.lbl, doc: s.docOverflow, pg: s.pageOverflow, clips: s.tabClips }))));

    // Check Plan sub-screen (Split Lab) room dissolve + TimeHead absence
    await tapNav('Plan'); await settle();
    const slBeforeTool = await page.evaluate(() => document.querySelector('main.pages').scrollLeft);
    await page.evaluate(() => { const b = [...document.querySelectorAll('.page-plan button.plan-item')].find((x) => x.textContent.includes('Plan a sleeper split')); if (b) b.click(); });
    await page.waitForTimeout(300);
    const toolSnap = await page.evaluate(() => {
      const app = document.querySelector('.app');
      const m = document.querySelector('main.pages'), h = document.querySelector('header.top'), nav = document.querySelector('nav.tabs');
      const pr = document.querySelector('section.page-tool.room.plan-room');
      const r = pr ? pr.getBoundingClientRect() : null;
      const prCs = pr ? getComputedStyle(pr) : null;
      const hCs = getComputedStyle(h), navCs = getComputedStyle(nav);
      return {
        inRoom: app.classList.contains('in-room') && app.classList.contains('in-plan-tool'),
        sl: m.scrollLeft,
        active: pr?.classList.contains('is-active'),
        top: r ? Math.round(r.top) : -1,
        height: r ? Math.round(r.height) : -1,
        vh: window.innerHeight,
        prOp: prCs ? parseFloat(prCs.opacity) : -1,
        chromeHidden: h.inert && nav.inert && m.inert && hCs.visibility === 'hidden' && navCs.visibility === 'hidden',
        subTh: pr ? pr.querySelectorAll('p.timehead').length : -1,
        hasSplit: !!(pr && pr.textContent.includes('Break 1')),
      };
    });
    ok(`${tag} (e) Plan tool dissolve (Split Lab): full-viewport room, chrome hidden/inert, zero strip scroll, TimeHead absent`,
      toolSnap.inRoom && toolSnap.active && toolSnap.sl === slBeforeTool && toolSnap.top === 0 && Math.abs(toolSnap.height - toolSnap.vh) <= 1 && toolSnap.prOp === 1 && toolSnap.chromeHidden && toolSnap.subTh === 0 && toolSnap.hasSplit,
      JSON.stringify(toolSnap));
    // Exit Split Lab via Back button so Plan hub & main header are restored for the theme toggle check
    await page.evaluate(() => { document.querySelector('section.page-tool button.back')?.click(); });
    await page.waitForTimeout(300);
    const afterToolBack = await page.evaluate(() => ({
      inRoom: document.querySelector('.app').classList.contains('in-room'),
      sl: document.querySelector('main.pages').scrollLeft,
      hdrInert: document.querySelector('header.top').inert,
      activePlan: document.querySelector('section.page-plan').classList.contains('is-active'),
    }));
    ok(`${tag} (e) Plan tool Back dissolves cleanly to Plan hub with chrome restored and zero strip scroll`,
      !afterToolBack.inRoom && afterToolBack.sl === slBeforeTool && !afterToolBack.hdrInert && afterToolBack.activePlan,
      JSON.stringify(afterToolBack));
    // Transitions (d) + A3 Wind-down: verify theme CSS transition rule on color/background (no geometry) and 3-way theme cycle + persistence
    const themeCheck = await page.evaluate(() => {
      const appCs = getComputedStyle(document.querySelector('.app'));
      const cardCs = getComputedStyle(document.querySelector('.card'));
      const btn = [...document.querySelectorAll('header.top button.theme-btn')].find((b) => /Switch to (day|night|wind-down) theme/.test(b.getAttribute('aria-label') || ''));
      const beforeAttr = document.documentElement.getAttribute('data-theme');
      btn?.click();
      return {
        appProps: appCs.transitionProperty,
        appDurs: appCs.transitionDuration,
        cardProps: cardCs.transitionProperty,
        beforeAttr,
      };
    });
    await page.waitForTimeout(350);
    const themeAfter = await page.evaluate(() => ({
      afterAttr: document.documentElement.getAttribute('data-theme'),
      savedTheme: JSON.parse(localStorage.getItem('hos-sandbox-v1') || '{}').theme,
    }));
    // Re-aimed (navy1 A3): header button cycles Day -> Night (null) -> Wind-down ('winddown') -> Day.
    const wantAfterAttr = theme === 'day' ? null : 'winddown';
    const wantSaved = theme === 'day' ? 'night' : 'winddown';
    ok(`${tag} (e) transitions (d): theme toggle applies color/background CSS transition and flips + persists theme (${theme} -> ${wantSaved})`,
      /background-color/.test(themeCheck.appProps) && /color/.test(themeCheck.appProps)
      && /background-color/.test(themeCheck.cardProps) && /border-color/.test(themeCheck.cardProps)
      && themeAfter.afterAttr === wantAfterAttr && themeAfter.savedTheme === wantSaved,
      JSON.stringify({ themeCheck, themeAfter, wantAfterAttr, wantSaved }));
    ok(`${tag} no page errors`, errors.length === 0, errors.join(' | '));
    await ctx.close();
  }

  // 3. Return from DrivingView (R1): seeded Driving + drivingView: true, tap Details → lands on Now (scrollLeft === W) with dock visible
  {
    const ctx = await browser.newContext({ viewport: { width: W, height: H }, isMobile: true, hasTouch: true, deviceScaleFactor: 2, serviceWorkers: 'block' });
    await ctx.addInitScript((save) => {
      try { localStorage.setItem('hos-sandbox-v1', save); } catch { /* ignore */ }
      window.__vib = [];
      Object.defineProperty(Navigator.prototype, 'vibrate', { configurable: true, value: function (p) { window.__vib.push(p); return true; } });
    }, wrapDriverSeed({ ...seedRecord('dial'), current: { status: 'D', since: nowMinute - 20, createdAt: 13 }, drivingView: true, tab: 'now' }));
    const page = await ctx.newPage();
    const errors = []; page.on('pageerror', (e) => errors.push(String(e)));
    await page.goto(ORIGIN + '/', { waitUntil: 'load' });
    await unlockSplashInBrowser(page);
    await page.waitForSelector('main.drive');
    await page.waitForTimeout(150);
    await page.evaluate(() => { window.__vib.length = 0; });
    await page.click('button.drive-details');
    await page.waitForSelector('main.pages');
    // Measure right on the next rAF (before any settle timer could run) to verify instant mount placement.
    const ret = await page.evaluate(() => new Promise((r) => requestAnimationFrame(() => {
      const m = document.querySelector('main.pages');
      const nowPg = document.querySelector('section.page-now');
      const dock = document.querySelector('.dock');
      const nav = document.querySelector('nav.tabs');
      const dr = dock?.getBoundingClientRect(), nr = nav?.getBoundingClientRect();
      r({
        sl: m?.scrollLeft,
        iw: window.innerWidth,
        nowActive: !!nowPg && nowPg.classList.contains('is-active'),
        nowLeft: nowPg ? Math.round(nowPg.getBoundingClientRect().left * 10) / 10 : null,
        dockOnScreen: !!dr && !!nr && dr.left === 0 && dr.right === window.innerWidth && Math.abs(dr.bottom - nr.top) <= 1,
        bar: document.querySelector('nav.tabs button.on')?.textContent.trim(),
      });
    })));
    ok(`[${W}x${H} nav] (e) driving-view return via Details (R1): lands immediately on Now (scrollLeft === ${W}) with dock`,
      ret.sl === W && ret.nowActive && Math.abs(ret.nowLeft) <= 1 && ret.dockOnScreen && ret.bar === 'Now',
      JSON.stringify(ret));
    ok(`[${W}x${H} nav] (e) driving-view return no page errors`, errors.length === 0, errors.join(' | '));
    await ctx.close();
  }
}

// (f) logpin (2026-11-20, Lorico): pinned Log top block (daynav + graph card), scrolling list
// strictly between pinned graph and pinned bottom addbtn, day navigation updating both, Now-only
// header disclaimer with no gap on other screens, and Report a bug removed from Log (kept on More).
const longLogSeed = () => {
  // Build 12 segments inside Today's carrier day + 2 segments on Yesterday so Log overflows heavily
  // and Previous day is enabled at both 412x915 and 360x640.
  // "Now" is anchored to 20:00 on the displayed carrier day via nowOverride so the fixture is
  // identical at any wall-clock time: anchored to the real now, the 12 segments straddle
  // midnight in the small hours and the displayed day comes up nearly empty (Ada rerun
  // 2026-11-21 ~00:01 CT measured entryCount 1).
  const d = new Date(nowMinute * 60000);
  const startOfToday = Math.floor(new Date(d.getFullYear(), d.getMonth(), d.getDate(), 0, 0, 0).getTime() / 60000);
  const fakeNow = startOfToday + 1200;
  const segs = [
    { status: 'OFF', start: startOfToday - 900, end: startOfToday - 360, createdAt: 1 },
    { status: 'D', start: startOfToday - 360, end: startOfToday - 60, createdAt: 2 },
  ];
  const statuses = ['OFF', 'ON', 'D', 'OFF', 'D', 'ON', 'SB', 'OFF', 'D', 'ON', 'OFF', 'D'];
  const span = Math.max(120, fakeNow - startOfToday - 20);
  const step = Math.max(10, Math.floor(span / statuses.length));
  let cur = Math.min(startOfToday, fakeNow - step * statuses.length - 20);
  for (let i = 0; i < statuses.length; i++) {
    segs.push({ status: statuses[i], start: cur, end: cur + step, createdAt: 10 + i });
    cur += step;
  }
  return {
    segments: segs,
    current: { status: 'ON', since: cur, createdAt: 99 },
    nowOverride: fakeNow,
    historyAcknowledged: true, disclaimerAcked: true, tzChosen: true, themeChosen: true, theme: 'day', nowCard: 'dial', nowCardAsked: true,
  };
};
for (const [W, H] of SIZES) {
  const ctx = await browser.newContext({ viewport: { width: W, height: H }, isMobile: true, hasTouch: true, deviceScaleFactor: 2, serviceWorkers: 'block' });
  await ctx.addInitScript((save) => { try { localStorage.setItem('hos-sandbox-v1', save); } catch { /* ignore */ } }, wrapDriverSeed(longLogSeed()));
  const page = await ctx.newPage();
  const errors = []; page.on('pageerror', (e) => errors.push(String(e)));
  await page.goto(ORIGIN + '/', { waitUntil: 'load' });
  await unlockSplashInBrowser(page);
  await page.waitForSelector('main.pages');
  await page.evaluate(() => document.fonts && document.fonts.ready);
  await page.waitForTimeout(200);
  const tag = `[${W}x${H} logpin]`;
  const tapNav = async (label) => {
    if (label !== 'More' && label !== 'Settings') {
      const wasSettings = await page.evaluate(() => !!document.querySelector('.app.in-settings'));
      if (wasSettings) {
        await page.evaluate(() => { document.querySelector('section.page-settings button.settings-back')?.click(); });
        await page.waitForTimeout(300);
      }
    }
    await page.evaluate((l) => {
      const b = (l === 'More' || l === 'Settings')
        ? document.querySelector('header.top button[aria-label="Settings"]')
        : [...document.querySelectorAll('nav.tabs button')].find((x) => x.textContent.trim() === l);
      if (!b) throw new Error('no tab ' + l);
      b.click();
    }, label);
  };
  const settle = async () => { await page.waitForTimeout(300); await page.waitForFunction(() => { const m = document.querySelector('main.pages'), p = document.querySelector('.page.is-active'); return !m || !p || !m.contains(p) || Math.abs(m.scrollLeft - p.offsetLeft) <= 1; }, null, { timeout: 2500 }).catch(() => {}); };

  // Header disclaimer Now-only + no gap on Log, Plan, Split, More
  const hdrCheck = async (label) => {
    if (label !== 'Now') { await tapNav(label); await settle(); }
    return page.evaluate((lbl) => {
      const hdr = document.querySelector('header.top');
      const pg = document.querySelector('.page.is-active');
      const inSettings = document.querySelector('.app').classList.contains('in-settings');
      const disc = hdr.querySelector('details.disclaimer-line');
      const compact = hdr.querySelector('.compact');
      const topRow = hdr.querySelector('.top-row');
      const hr = hdr.getBoundingClientRect(), pr = pg.getBoundingClientRect(), tr = topRow.getBoundingClientRect();
      return {
        lbl,
        inSettings,
        hasDisc: !!disc,
        hasCompact: !!compact || /of driving · Stop by|drive again at/.test(hdr.textContent),
        discText: disc?.querySelector('.disclaimer-text')?.textContent?.trim() ?? null,
        discMore: disc?.querySelector('.disclaimer-more')?.textContent?.trim() ?? null,
        hdrH: Math.round(hr.height * 10) / 10,
        topRowH: Math.round(tr.height * 10) / 10,
        hdrBottom: Math.round(hr.bottom * 10) / 10,
        pgTop: Math.round(pr.top * 10) / 10,
        over: document.documentElement.scrollWidth > document.documentElement.clientWidth,
      };
    }, label);
  };
  const hNow = await hdrCheck('Now');
  const hPlan = await hdrCheck('Plan');
  const hMore = await hdrCheck('More');
  const hLog = await hdrCheck('Log');
  ok(`${tag} (f) header disclaimer ("Planning only" + Details) absent on Now/Plan/More/Log`,
    !hNow.hasDisc && !hPlan.hasDisc && !hMore.hasDisc && !hLog.hasDisc,
    JSON.stringify({ now: hNow, plan: hPlan, more: hMore, log: hLog }));
  // Re-aimed (2026-11-21 transitions, Lorico): Settings room starts at top 0 (header hidden); main panels sit flush under header with no gap.
  ok(`${tag} (f) header summary strip (.compact) absent on Plan/More/Log/Now with no empty header gap`,
    [hNow, hPlan, hMore, hLog].every((x) => !x.hasCompact)
    && [hNow, hPlan, hLog].every((x) => Math.abs(x.pgTop - x.hdrBottom) <= 1 && x.hdrH <= x.topRowH + 20 && !x.over)
    && hMore.inSettings && Math.abs(hMore.pgTop) <= 1 && !hMore.over,
    JSON.stringify([hNow, hPlan, hMore, hLog].map((x) => ({ l: x.lbl, inS: x.inSettings, compact: x.hasCompact, hdrH: x.hdrH, rowH: x.topRowH, hdrB: x.hdrBottom, pgT: x.pgTop, over: x.over }))));

  // BugButton absent on Log, present on More
  const bugCheck = await page.evaluate(() => {
    const logPg = document.querySelector('section.page-log');
    const morePg = document.querySelector('section.page-settings');
    return {
      logBug: /Report a bug \(GitHub\)/.test(logPg.textContent),
      moreBug: /Bug reports/.test(morePg.textContent) && /Report a bug \(GitHub\)/.test(morePg.textContent),
    };
  });
  ok(`${tag} (f) Log screen has no "Report a bug (GitHub)" button; More screen keeps it`, !bugCheck.logBug && bugCheck.moreBug, JSON.stringify(bugCheck));

  // Pinned graph + daynav, scrolling middle list, pinned bottom addbtn
  const geom = await page.evaluate(async () => {
    const two = () => new Promise((r) => requestAnimationFrame(() => requestAnimationFrame(r)));
    const R = (el) => { if (!el) return null; const r = el.getBoundingClientRect(); return { top: Math.round(r.top * 10) / 10, bottom: Math.round(r.bottom * 10) / 10, left: Math.round(r.left * 10) / 10, right: Math.round(r.right * 10) / 10, w: Math.round(r.width * 10) / 10, h: Math.round(r.height * 10) / 10 }; };
    const pg = document.querySelector('section.page-log');
    const pin = pg.querySelector('.log-pin');
    const daynav = pin.querySelector('.daynav');
    const graphCard = pin.querySelector('.log-graph-card');
    const svg = graphCard.querySelector('svg.grid');
    const totals = graphCard.querySelector('.daytotals');
    const scroll = pg.querySelector('.log-scroll');
    const foot = pg.querySelector('.log-foot');
    const addBtn = foot.querySelector('button.addbtn');
    const nav = document.querySelector('nav.tabs');
    const hdr = document.querySelector('header.top');
    const entries = [...scroll.querySelectorAll('button.entry')];
    const firstEntry = entries[0];
    const lastEntry = entries[entries.length - 1];

    scroll.scrollTop = 0; await two();
    const before = {
      pin: R(pin), daynav: R(daynav), graphCard: R(graphCard), svg: R(svg), totals: R(totals),
      scroll: R(scroll), foot: R(foot), addBtn: R(addBtn), nav: R(nav), hdr: R(hdr),
      firstEntry: R(firstEntry),
      pinFirstIsDaynav: pin.firstElementChild === daynav,
      labelsInsideSvg: [...svg.querySelectorAll('.grid-label, .grid-hour')].every((t) => {
        const sr = svg.getBoundingClientRect(), tr = t.getBoundingClientRect();
        return tr.left >= sr.left - 1 && tr.right <= sr.right + 1 && tr.top >= sr.top - 1 && tr.bottom <= sr.bottom + 1;
      }),
      scrollH: scroll.scrollHeight, clientH: scroll.clientHeight,
      pgOverflowY: getComputedStyle(pg).overflowY,
      scrollOverflowY: getComputedStyle(scroll).overflowY,
      scrollOverscroll: `${getComputedStyle(scroll).overscrollBehaviorX}/${getComputedStyle(scroll).overscrollBehaviorY}`,
    };

    // Scroll list to the very bottom
    pg.scrollTop = 100000;
    scroll.scrollTop = 100000;
    await two();
    const lastCard = scroll.lastElementChild;
    const after = {
      pgScrollTop: pg.scrollTop,
      scrollTop: scroll.scrollTop,
      pin: R(pin), daynav: R(daynav), graphCard: R(graphCard), svg: R(svg), totals: R(totals),
      foot: R(foot), addBtn: R(addBtn),
      lastEntry: R(lastEntry),
      lastCard: R(lastCard),
    };

    // Bring last entry into view if violations card pushed it above viewport, verify it can sit fully above addbtn
    lastEntry.scrollIntoView({ block: 'end' }); await two();
    const lastEntryIntoView = R(lastEntry);
    const ab = addBtn.getBoundingClientRect();
    const addHit = document.elementFromPoint(Math.round(ab.left + ab.width / 2), Math.round(ab.top + ab.height / 2));
    const addTappable = !!addHit && (addHit === addBtn || addBtn.contains(addHit));
    return { vw: document.documentElement.clientWidth, vh: window.innerHeight, entryCount: entries.length, before, after, lastEntryIntoView, addTappable };
  });

  const eq = (a, b) => a && b && a.top === b.top && a.bottom === b.bottom && a.left === b.left && a.right === b.right;
  ok(`${tag} (f) long log list overflows .log-scroll (${geom.entryCount} entries) while .page-log does not scroll`,
    geom.entryCount >= 10 && geom.before.scrollH > geom.before.clientH && geom.after.scrollTop > 0
    && geom.before.pgOverflowY === 'hidden' && geom.after.pgScrollTop === 0 && geom.before.scrollOverflowY === 'auto'
    && geom.before.scrollOverscroll === 'auto/none',
    JSON.stringify({ entries: geom.entryCount, scrollH: geom.before.scrollH, clientH: geom.before.clientH, scrollTop: geom.after.scrollTop, pgTop: geom.after.pgScrollTop, pgOv: geom.before.pgOverflowY, scOv: geom.before.scrollOverflowY, ob: geom.before.scrollOverscroll }));
  ok(`${tag} (f) pinned daynav + graph card bounding box is unchanged when list scrolls to bottom`,
    eq(geom.before.pin, geom.after.pin) && eq(geom.before.daynav, geom.after.daynav)
    && eq(geom.before.graphCard, geom.after.graphCard) && eq(geom.before.svg, geom.after.svg) && eq(geom.before.totals, geom.after.totals),
    JSON.stringify({ pinB: geom.before.pin, pinA: geom.after.pin, svgB: geom.before.svg, svgA: geom.after.svg }));
  ok(`${tag} (f) pinned graph starts with daynav, stays inside viewport with unclipped axis labels, no overlap and no dead gap above scroll list`,
    geom.before.pinFirstIsDaynav
    && Math.abs(geom.before.pin.top - geom.before.hdr.bottom) <= 1
    && Math.abs(geom.before.scroll.top - geom.before.pin.bottom) <= 1
    && geom.before.svg.left >= 0 && geom.before.svg.right <= geom.vw && geom.before.svg.h >= 60 && geom.before.labelsInsideSvg
    && geom.before.firstEntry.top >= geom.before.pin.bottom - 0.5,
    JSON.stringify({ pinDaynav: geom.before.pinFirstIsDaynav, hdrB: geom.before.hdr.bottom, pin: geom.before.pin, scrollT: geom.before.scroll.top, svg: geom.before.svg, labels: geom.before.labelsInsideSvg, firstEntry: geom.before.firstEntry }));
  ok(`${tag} (f) pinned bottom addbtn sits directly above tab bar, never moves on scroll, and is fully tappable`,
    eq(geom.before.foot, geom.after.foot) && eq(geom.before.addBtn, geom.after.addBtn)
    && Math.abs(geom.before.foot.bottom - geom.before.nav.top) <= 1
    && geom.before.scroll.bottom <= geom.before.foot.top + 0.5
    && geom.after.addBtn.bottom <= geom.before.nav.top + 0.5 && geom.after.addBtn.top >= geom.before.foot.top - 0.5
    && geom.addTappable,
    JSON.stringify({ foot: geom.after.foot, addBtn: geom.after.addBtn, navT: geom.before.nav.top, scrollB: geom.before.scroll.bottom, tap: geom.addTappable }));
  ok(`${tag} (f) last log entry and end of list scroll fully into view cleanly above pinned addbtn`,
    geom.after.lastCard.bottom <= geom.after.foot.top + 0.5
    && geom.lastEntryIntoView.bottom <= geom.after.foot.top + 0.5 && geom.lastEntryIntoView.top >= geom.before.pin.bottom - 0.5,
    JSON.stringify({ lastCard: geom.after.lastCard, lastEntry: geom.lastEntryIntoView, footT: geom.after.foot.top, pinB: geom.before.pin.bottom }));

  // Day navigation updates BOTH pinned graph/daynav AND list together
  const dayBefore = await page.evaluate(() => ({
    title: document.querySelector('.page-log .daynav-title')?.textContent?.trim(),
    totals: document.querySelector('.page-log .daytotals')?.textContent?.trim(),
    entriesTitle: [...document.querySelectorAll('.page-log .log-scroll h2')].find((h) => /Entries on this day/.test(h.textContent))?.textContent?.trim(),
  }));
  await page.click('.page-log button[aria-label="Previous day"]');
  await page.waitForTimeout(150);
  const dayPrev = await page.evaluate(() => ({
    title: document.querySelector('.page-log .daynav-title')?.textContent?.trim(),
    totals: document.querySelector('.page-log .daytotals')?.textContent?.trim(),
    entriesTitle: [...document.querySelectorAll('.page-log .log-scroll h2')].find((h) => /Entries on this day/.test(h.textContent))?.textContent?.trim(),
  }));
  await page.click('.page-log button[aria-label="Next day"]');
  await page.waitForTimeout(150);
  const dayBack = await page.evaluate(() => ({
    title: document.querySelector('.page-log .daynav-title')?.textContent?.trim(),
    entriesTitle: [...document.querySelectorAll('.page-log .log-scroll h2')].find((h) => /Entries on this day/.test(h.textContent))?.textContent?.trim(),
  }));
  ok(`${tag} (f) Previous/Next day updates both pinned daynav+totals and scrolled list together`,
    dayPrev.title !== dayBefore.title && dayPrev.entriesTitle !== dayBefore.entriesTitle
    && dayBack.title === dayBefore.title && dayBack.entriesTitle === dayBefore.entriesTitle,
    JSON.stringify({ dayBefore, dayPrev, dayBack }));

  // Clicking pinned addbtn opens the add sheet
  await page.click('.page-log .log-foot button.addbtn');
  await page.waitForTimeout(200);
  const addSheet = await page.evaluate(() => ({
    open: !!document.querySelector('.sheet'),
    text: document.querySelector('.sheet')?.textContent?.slice(0, 120) ?? '',
  }));
  ok(`${tag} (f) clicking pinned addbtn opens the add sheet`, addSheet.open && /Step 1 of 4/.test(addSheet.text), JSON.stringify(addSheet));
  ok(`${tag} no page errors`, errors.length === 0, errors.join(' | '));
  await ctx.close();
}

// (g) log summary PDF follow-on (2026-11-20, Lorico): More → Data Days field (default 14) +
// "Log summary (PDF)" button, validation (0 / blank / 500), 8-day & 14-day print-media output
// with Grid graphs, engine-matching totals, no-duty day handling, header+footer disclaimers,
// and unchanged normal on-screen UI.
const pdfSeed = () => {
  const d = new Date(nowMinute * 60000);
  const d0 = Math.floor(new Date(d.getFullYear(), d.getMonth(), d.getDate(), 0, 0, 0).getTime() / 60000);
  const d1 = d0 - 1440;
  const d2 = d1 - 1440; // empty no-duty day
  const d3 = d2 - 1440;
  return {
    segments: [
      { status: 'OFF', start: d3, end: d3 + 480, createdAt: 1 },
      { status: 'D', start: d3 + 480, end: d3 + 720, createdAt: 2 },
      { status: 'SB', start: d1, end: d1 + 600, createdAt: 3 },
      { status: 'ON', start: d1 + 600, end: d1 + 660, createdAt: 4 },
      { status: 'D', start: d1 + 660, end: d1 + 960, createdAt: 5 },
      { status: 'OFF', start: d0, end: d0 + 60, createdAt: 6 },
      { status: 'D', start: d0 + 60, end: d0 + 180, createdAt: 7 },
    ],
    current: { status: 'ON', since: d0 + 180, createdAt: 8 },
    nowOverride: d0 + 300, // 05:00 local -> Today: D 2h, ON 2h, OFF 1h, SB 0m
    historyAcknowledged: true, disclaimerAcked: true, tzChosen: true, themeChosen: true, theme: 'day', nowCard: 'dial', nowCardAsked: true,
    config: { cycle: '70/8', dayStartHour: 0, timeZone: Intl.DateTimeFormat().resolvedOptions().timeZone || 'America/Chicago', shortHaul: false },
  };
};
for (const [W, H] of SIZES) {
  const ctx = await browser.newContext({ viewport: { width: W, height: H }, isMobile: true, hasTouch: true, deviceScaleFactor: 2, serviceWorkers: 'block' });
  await ctx.addInitScript((save) => {
    try { localStorage.setItem('hos-sandbox-v1', save); } catch { /* ignore */ }
    window.__printCalls = 0;
    window.print = () => { window.__printCalls++; };
  }, wrapDriverSeed(pdfSeed()));
  const page = await ctx.newPage();
  const errors = []; page.on('pageerror', (e) => errors.push(String(e)));
  await page.goto(ORIGIN + '/', { waitUntil: 'load' });
  await unlockSplashInBrowser(page);
  await page.waitForSelector('main.pages');
  await page.evaluate(() => document.fonts && document.fonts.ready);
  await page.waitForTimeout(200);
  const tag = `[${W}x${H} pdf]`;
  await page.evaluate(() => { const b = document.querySelector('header.top button[aria-label="Settings"]'); if (!b) throw new Error('no Settings gear button'); b.click(); });
  await page.waitForTimeout(300);

  const init = await page.evaluate(() => {
    const more = document.querySelector('section.page-settings');
    const dataCard = [...more.querySelectorAll('section.card')].find((c) => c.querySelector('h2')?.textContent?.trim() === 'Data');
    const daysInp = dataCard?.querySelector('label.pdf-days input');
    const pdfBtn = dataCard?.querySelector('button.pdf-btn');
    return {
      hasExport: /Export JSON/.test(dataCard?.textContent ?? ''),
      daysVal: daysInp?.value ?? null,
      daysH: daysInp ? Math.round(daysInp.getBoundingClientRect().height) : 0,
      btnText: pdfBtn?.textContent?.trim() ?? null,
      btnH: pdfBtn ? Math.round(pdfBtn.getBoundingClientRect().height) : 0,
      hasReport: !!document.querySelector('.print-report'),
      over: document.documentElement.scrollWidth > document.documentElement.clientWidth,
    };
  });
  ok(`${tag} (g) More Data card has Days (default 14, >=56px) and "Planning worksheet (PDF)" with zero overflow and no report initially`,
    init.hasExport && init.daysVal === '14' && init.daysH >= 56 && init.btnText === 'Planning worksheet (PDF)' && init.btnH >= 56 && !init.hasReport && !init.over,
    JSON.stringify(init));

  // Invalid inputs: 0, blank, 500 -> visible feedback, no report, no window.print()
  const badResults = [];
  for (const val of ['0', '', '500']) {
    await page.fill('section.page-settings label.pdf-days input', val);
    await page.click('section.page-settings button.pdf-btn');
    await page.waitForTimeout(80);
    const st = await page.evaluate((v) => {
      const alert = document.querySelector('section.page-settings [role="alert"]');
      return { v, alert: alert?.textContent?.trim() ?? null, hasRep: !!document.querySelector('.print-report'), prints: window.__printCalls };
    }, val);
    badResults.push(st);
  }
  ok(`${tag} (g) invalid inputs (0, blank, 500) produce visible feedback, no report, and zero print calls`,
    badResults.every((r) => !!r.alert && !r.hasRep && r.prints === 0),
    JSON.stringify(badResults));

  // Valid 8 days: triggers window.print, stays display:none on screen, shows cleanly under @media print
  await page.fill('section.page-settings label.pdf-days input', '8');
  await page.click('section.page-settings button.pdf-btn');
  await page.waitForTimeout(150);
  const screenAfter8 = await page.evaluate(() => {
    const rep = document.querySelector('.print-report');
    const sr = document.querySelector('section.page-settings');
    return {
      prints: window.__printCalls,
      repDisplay: rep ? getComputedStyle(rep).display : null,
      settingsDisplay: sr ? getComputedStyle(sr).display : null,
      settingsVis: sr ? getComputedStyle(sr).visibility : null,
      over: document.documentElement.scrollWidth > document.documentElement.clientWidth,
    };
  });
  ok(`${tag} (g) after 8-day trigger, window.print fired and on-screen Settings room stays unchanged (.print-report display:none)`,
    screenAfter8.prints === 1 && screenAfter8.repDisplay === 'none' && screenAfter8.settingsDisplay !== 'none' && screenAfter8.settingsVis === 'visible' && !screenAfter8.over,
    JSON.stringify(screenAfter8));

  await page.emulateMedia({ media: 'print' });
  await page.waitForTimeout(80);
  const print8 = await page.evaluate(() => {
    const DISC = 'PERSONAL HOS PLANNING WORKSHEET — NOT A LEGAL RODS / NOT AN ELD';
    const rep = document.querySelector('.print-report');
    const secs = [...rep.querySelectorAll('section.pr-day')];
    const head = rep.querySelector('header.pr-head');
    const foot = rep.querySelector('footer.pr-foot');
    const cellsOf = (sec) => [...sec.querySelectorAll('.daytotals > div')].map((d) => d.textContent.trim());
    const fn = rep.getAttribute('data-worksheet-filename') || '';
    return {
      repDisplay: getComputedStyle(rep).display,
      appHeaderDisplay: getComputedStyle(document.querySelector('header.top')).display,
      appNavDisplay: getComputedStyle(document.querySelector('nav.tabs')).display,
      appMainDisplay: getComputedStyle(document.querySelector('main.pages')).display,
      appSettingsDisplay: getComputedStyle(document.querySelector('section.page-settings')).display,
      secCount: secs.length,
      svgCount: secs.filter((s) => { const g = s.querySelector('svg.grid'); return g && g.getBoundingClientRect().height > 30; }).length,
      newestFirst: secs.every((s, i) => i === 0 || Number(s.dataset.dayStart) < Number(secs[i - 1].dataset.dayStart)),
      day0Totals: cellsOf(secs[0]),
      day1Totals: cellsOf(secs[1]),
      day2NoDuty: /no-duty day/i.test(secs[2].textContent) && secs[2].querySelectorAll('li.pr-entry').length === 0,
      day3Totals: cellsOf(secs[3]),
      headOk: head.textContent.includes('Clock 14') && head.textContent.includes('Planning Worksheet') && head.textContent.includes('8 days') && head.textContent.includes('Generated') && head.textContent.includes(DISC),
      footOk: foot.textContent.includes(DISC),
      filenameOk: /^clock14-worksheet-[a-z0-9-]+-\d{8}\.pdf$/.test(fn),
    };
  });
  ok(`${tag} (g) @media print hides app chrome and shows 8-day worksheet (newest-first) with visible Grids, exact engine totals, no-duty day, worksheet filename, and header+footer disclaimers`,
    print8.repDisplay === 'block' && print8.appHeaderDisplay === 'none' && print8.appNavDisplay === 'none' && print8.appMainDisplay === 'none' && print8.appSettingsDisplay === 'none'
    && print8.secCount === 8 && print8.svgCount === 8 && print8.newestFirst
    && JSON.stringify(print8.day0Totals) === JSON.stringify(['Driving2h 00m', 'On Duty2h 00m', 'Off Duty1h 00m', 'Sleeper0m'])
    && JSON.stringify(print8.day1Totals) === JSON.stringify(['Driving5h 00m', 'On Duty1h 00m', 'Off Duty0m', 'Sleeper10h 00m'])
    && print8.day2NoDuty
    && JSON.stringify(print8.day3Totals) === JSON.stringify(['Driving4h 00m', 'On Duty0m', 'Off Duty8h 00m', 'Sleeper0m'])
    && print8.headOk && print8.footOk && print8.filenameOk,
    JSON.stringify(print8));

  // Switch back to screen, request 14 days
  await page.emulateMedia({ media: 'screen' });
  await page.waitForTimeout(80);
  await page.fill('section.page-settings label.pdf-days input', '14');
  await page.click('section.page-settings button.pdf-btn');
  await page.waitForTimeout(150);
  const count14 = await page.evaluate(() => ({
    prints: window.__printCalls,
    secCount: document.querySelectorAll('.print-report section.pr-day').length,
    repDisplay: getComputedStyle(document.querySelector('.print-report')).display,
  }));
  ok(`${tag} (g) entering 14 triggers window.print again with 14 day sections while screen remains untouched`,
    count14.prints === 2 && count14.secCount === 14 && count14.repDisplay === 'none',
    JSON.stringify(count14));
  ok(`${tag} no page errors`, errors.length === 0, errors.join(' | '));
  await ctx.close();
}

// (h) Now "comes back" strip text fit + scoped slide-up pop-up (Lorico, 2026-11-22):
//   (a) At 360x640 and 412x915, the L4 "comes back" strip (button.lever under the Now timeline)
//       renders the FULL line (time, +duration, available figure — no truncation) cleanly inside
//       its strip with zero horizontal overflow, keeping the 64px row floor.
//   (b) Tapping the strip opens LeverSheet with .sheet.slide-up (450ms cubic-bezier(0.33, 0.35, 0.25, 1)
//       slide-up entrance and 200ms ease-out slide-down exit via .is-closing before unmount), while other
//       sheet kinds (e.g. Why?) keep their current behavior (no .slide-up, no slide animation).
//   (c) Under prefers-reduced-motion: reduce, the slide animation is disabled (animationName: none)
//       and closing unmounts immediately.
const nowstripSeed = () => {
  const CD = (day, hh, m = 0) => Math.floor(new Date(2026, 10, day, hh, m).getTime() / 60000);
  const segs = [];
  for (let d = 2; d <= 8; d++) {
    segs.push(
      { status: 'ON', start: CD(d, 5), end: CD(d, 6), createdAt: d * 10 + 1 },
      { status: 'D', start: CD(d, 6), end: CD(d, 14), createdAt: d * 10 + 2 },
      { status: 'ON', start: CD(d, 14), end: CD(d, 15), createdAt: d * 10 + 3 },
      { status: 'OFF', start: CD(d, 15), end: CD(d + 1, 5), createdAt: d * 10 + 4 },
    );
  }
  return {
    segments: segs,
    current: { status: 'ON', since: CD(9, 5), createdAt: 99 },
    nowOverride: CD(9, 6, 0),
    historyAcknowledged: true, disclaimerAcked: true, tzChosen: true, themeChosen: true,
    theme: 'day', nowCard: 'timeline', nowCardAsked: true, drivingView: false,
    config: { cycle: '70/8', dayStartHour: 18, timeZone: 'America/Chicago', shortHaul: false },
  };
};
for (const [W, H] of SIZES) {
  const ctx = await browser.newContext({ viewport: { width: W, height: H }, isMobile: true, hasTouch: true, deviceScaleFactor: 2, serviceWorkers: 'block' });
  await ctx.addInitScript((save) => { try { localStorage.setItem('hos-sandbox-v1', save); } catch { /* ignore */ } }, wrapDriverSeed(nowstripSeed()));
  const page = await ctx.newPage();
  const errors = []; page.on('pageerror', (e) => errors.push(String(e)));
  await page.goto(ORIGIN + '/', { waitUntil: 'load' });
  await unlockSplashInBrowser(page);
  await page.click('section.page-now .card-switch button:has-text("Timeline")');
  await page.waitForSelector('section.page-now button.lever', { timeout: 5000 });
  await page.evaluate(() => document.fonts && document.fonts.ready);
  await page.waitForTimeout(100);
  const tag = `[${W}x${H} nowstrip]`;

  // (a) Full L4 strip fits cleanly inside button.lever with zero horizontal overflow
  const fit = await page.evaluate(() => {
    const btn = document.querySelector('section.page-now button.lever');
    const txt = btn?.querySelector('.lever-text');
    const bold = btn?.querySelector('.lever-text b');
    const svg = btn?.querySelector('svg');
    const br = btn.getBoundingClientRect();
    const tr = txt.getBoundingClientRect();
    const bor = bold.getBoundingClientRect();
    const sr = svg.getBoundingClientRect();
    const bcs = getComputedStyle(bold);
    const tcs = getComputedStyle(txt);
    const lh = parseFloat(bcs.lineHeight) || (parseFloat(bcs.fontSize) * 1.3);
    const lines = Math.round(bor.height / lh);
    return {
      text: bold.textContent.trim(),
      vw: document.documentElement.clientWidth,
      docOver: document.documentElement.scrollWidth > document.documentElement.clientWidth,
      btnW: Math.round(br.width * 10) / 10,
      btnH: Math.round(br.height * 10) / 10,
      btnLeft: Math.round(br.left * 10) / 10,
      btnRight: Math.round(br.right * 10) / 10,
      btnOverX: btn.scrollWidth > btn.clientWidth + 0.5,
      txtOverX: txt.scrollWidth > txt.clientWidth + 0.5,
      boldOverX: bold.scrollWidth > bold.clientWidth + 0.5,
      txtInsideBtn: tr.left >= br.left - 0.5 && tr.right <= br.right + 0.5,
      boldInsideTxt: bor.left >= tr.left - 0.5 && bor.right <= tr.right + 0.5,
      svgInsideBtn: sr.left >= br.left - 0.5 && sr.right <= br.right + 0.5 && sr.width >= 16,
      noEllipsis: bcs.textOverflow !== 'ellipsis' && tcs.textOverflow !== 'ellipsis',
      fontSize: bcs.fontSize,
      lines,
    };
  });
  const fullRe = /At\s+\w+\s+\d{2}:\d{2}\s+\(18:00\s+Central\),\s+\+\d+h\s+\d+m\s+comes back\s+→\s+\d+h\s+\d+m\s+available/;
  ok(`${tag} (h) full L4 "comes back" strip text fits cleanly with zero horizontal overflow and >=64px floor`,
    fullRe.test(fit.text) && !fit.docOver && !fit.btnOverX && !fit.txtOverX && !fit.boldOverX
    && fit.btnLeft >= -0.5 && fit.btnRight <= fit.vw + 0.5 && fit.btnH >= 64
    && fit.txtInsideBtn && fit.boldInsideTxt && fit.svgInsideBtn && fit.noEllipsis && fit.lines <= 2,
    JSON.stringify(fit));

  // (b) Tapping button.lever opens scoped .sheet.slide-up with 450ms cubic-bezier entrance & 200ms ease-out exit
  await page.click('section.page-now button.lever');
  await page.waitForSelector('.sheet.slide-up', { timeout: 2000 });
  const openInfo = await page.evaluate(() => {
    const wrap = document.querySelector('.sheet-wrap');
    const bd = wrap.querySelector(':scope > button.sheet-backdrop');
    const sh = document.querySelector('.sheet');
    const h2 = sh.querySelector('#sheet-title');
    const cs = getComputedStyle(sh);
    const bcs = getComputedStyle(bd);
    const hr = h2.getBoundingClientRect();
    const sr = sh.getBoundingClientRect();
    return {
      wrapSlide: wrap.classList.contains('slide-up'),
      sheetSlide: sh.classList.contains('slide-up'),
      closing: sh.classList.contains('is-closing'),
      animName: cs.animationName,
      animDur: cs.animationDuration,
      animTiming: cs.animationTimingFunction,
      bdAnimName: bcs.animationName,
      bdAnimDur: bcs.animationDuration,
      bdAnimTiming: bcs.animationTimingFunction,
      h2Fits: hr.left >= sr.left - 0.5 && hr.right <= sr.right + 0.5 && h2.scrollWidth <= h2.clientWidth + 0.5,
    };
  });
  // Re-aimed (2026-11-22 polish): unified bottom-sheet entrance 320ms cubic-bezier(0.22, 0.14, 0.45, 1); exit stays 200ms ease-out.
  ok(`${tag} (h) LeverSheet carries .sheet.slide-up with 320ms cubic-bezier(0.22, 0.14, 0.45, 1) slide-up entrance (sheet + backdrop) and fitted header`,
    openInfo.wrapSlide && openInfo.sheetSlide && !openInfo.closing
    && openInfo.animName === 'sheet-slide-up' && openInfo.animDur === '0.32s' && openInfo.animTiming === 'cubic-bezier(0.22, 0.14, 0.45, 1)'
    && openInfo.bdAnimName === 'sheet-backdrop-in' && openInfo.bdAnimDur === '0.32s' && openInfo.bdAnimTiming === 'cubic-bezier(0.22, 0.14, 0.45, 1)'
    && openInfo.h2Fits,
    JSON.stringify(openInfo));

  await page.waitForTimeout(340);
  await page.evaluate(() => {
    const btn = [...document.querySelectorAll('.sheet button')].find((b) => b.textContent.trim() === 'Close');
    btn.click();
  });
  await page.waitForTimeout(40);
  const closingInfo = await page.evaluate(() => {
    const wrap = document.querySelector('.sheet-wrap');
    const bd = wrap?.querySelector(':scope > button.sheet-backdrop');
    const sh = document.querySelector('.sheet');
    const cs = sh ? getComputedStyle(sh) : null;
    const bcs = bd ? getComputedStyle(bd) : null;
    return {
      present: !!sh,
      closing: !!sh?.classList.contains('is-closing'),
      wrapInert: !!(wrap && (wrap.inert || wrap.hasAttribute('inert'))),
      animName: cs?.animationName ?? null,
      animDur: cs?.animationDuration ?? null,
      animTiming: cs?.animationTimingFunction ?? null,
      bdAnimName: bcs?.animationName ?? null,
      bdAnimDur: bcs?.animationDuration ?? null,
      bdAnimTiming: bcs?.animationTimingFunction ?? null,
    };
  });
  await page.waitForTimeout(260);
  const unmounted = await page.evaluate(() => !document.querySelector('.sheet'));
  ok(`${tag} (h) closing LeverSheet plays 200ms ease-out slide-down exit (sheet + backdrop, .is-closing, inert) then unmounts`,
    closingInfo.present && closingInfo.closing && closingInfo.wrapInert
    && closingInfo.animName === 'sheet-slide-down' && closingInfo.animDur === '0.2s' && closingInfo.animTiming === 'ease-out'
    && closingInfo.bdAnimName === 'sheet-backdrop-out' && closingInfo.bdAnimDur === '0.2s' && closingInfo.bdAnimTiming === 'ease-out'
    && unmounted,
    JSON.stringify({ closingInfo, unmounted }));

  // Re-aimed (2026-11-22 polish): all bottom sheets (including Why?) now share the unified 320ms slide-up / 200ms slide-down motion system
  await page.evaluate(() => {
    const b = [...document.querySelectorAll('section.page-now button')].find((x) => x.textContent.includes('Why?'));
    if (!b) throw new Error('no Why? button on Now');
    b.click();
  });
  await page.waitForSelector('.sheet', { timeout: 2000 });
  const whyInfo = await page.evaluate(() => {
    const sh = document.querySelector('.sheet');
    const cs = getComputedStyle(sh);
    return {
      animName: cs.animationName,
      animDur: cs.animationDuration,
      animTiming: cs.animationTimingFunction,
    };
  });
  ok(`${tag} (h) other sheet kinds (Why?) share unified 320ms cubic-bezier(0.22, 0.14, 0.45, 1) slide-up animation`,
    whyInfo.animName === 'sheet-slide-up' && whyInfo.animDur === '0.32s' && whyInfo.animTiming === 'cubic-bezier(0.22, 0.14, 0.45, 1)',
    JSON.stringify(whyInfo));
  await page.evaluate(() => document.querySelector('.sheet button[aria-label="Close"]')?.click());
  await page.waitForTimeout(280);

  // (c) prefers-reduced-motion: reduce disables slide animation and unmounts immediately on close
  await page.emulateMedia({ reducedMotion: 'reduce' });
  await page.click('section.page-now button.lever');
  await page.waitForSelector('.sheet.slide-up', { timeout: 2000 });
  const rmOpen = await page.evaluate(() => {
    const sh = document.querySelector('.sheet.slide-up');
    const bd = document.querySelector('.sheet-wrap.slide-up > button.sheet-backdrop');
    return {
      sheetAnim: getComputedStyle(sh).animationName,
      backdropAnim: getComputedStyle(bd).animationName,
    };
  });
  await page.evaluate(() => {
    const btn = [...document.querySelectorAll('.sheet button')].find((b) => b.textContent.trim() === 'Close');
    btn.click();
  });
  await page.waitForTimeout(40);
  const rmImmediate = await page.evaluate(() => !document.querySelector('.sheet'));
  ok(`${tag} (h) prefers-reduced-motion disables slide animation and unmounts LeverSheet immediately`,
    rmOpen.sheetAnim === 'none' && rmOpen.backdropAnim === 'none' && rmImmediate,
    JSON.stringify({ rmOpen, rmImmediate }));

  ok(`${tag} no page errors`, errors.length === 0, errors.join(' | '));
  await ctx.close();
}

/* ---------- (i) dialfade (2026-11-22, Lorico): Now hero card soft dissolve (Timeline <-> Dial) ---------- */
for (const [W, H] of SIZES) {
  const ctx = await browser.newContext({ viewport: { width: W, height: H }, isMobile: true, hasTouch: true, deviceScaleFactor: 2, serviceWorkers: 'block' });
  await ctx.addInitScript((save) => { try { localStorage.setItem('hos-sandbox-v1', save); } catch { /* ignore */ } }, wrapDriverSeed(seedRecord('timeline')));
  const page = await ctx.newPage();
  const errors = []; page.on('pageerror', (e) => errors.push(String(e)));
  await page.goto(ORIGIN + '/', { waitUntil: 'load' });
  await unlockSplashInBrowser(page);
  await page.waitForSelector('section.page-now .hero .card-switch', { timeout: 5000 });
  await page.evaluate(() => document.fonts && document.fonts.ready);
  await page.waitForTimeout(100);
  const tag = `[${W}x${H} dialfade]`;

  const readHeroState = () => page.evaluate(() => {
    const hero = document.querySelector('section.page-now .hero');
    const dial = hero?.querySelector(':scope > .dial');
    const taxis = hero?.querySelector('.taxis');
    const tlHead = hero?.querySelector(':scope > .tl-head');
    const sw = hero?.querySelector(':scope > .card-switch');
    const body = dial || tlHead || hero?.querySelector(':scope > :not(.card-switch)');
    const bodyCs = body ? getComputedStyle(body) : null;
    const swCs = sw ? getComputedStyle(sw) : null;
    const pressed = [...(sw?.querySelectorAll('button') ?? [])].find((b) => b.getAttribute('aria-pressed') === 'true')?.textContent?.trim() ?? null;
    return {
      hasDissolve: !!hero?.classList.contains('now-card-dissolve'),
      hasDial: !!dial,
      hasTaxis: !!taxis,
      pressed,
      bodyAnim: bodyCs?.animationName ?? null,
      bodyDur: bodyCs?.animationDuration ?? null,
      bodyOpacity: bodyCs?.opacity ?? null,
      swAnim: swCs?.animationName ?? null,
      docOver: document.documentElement.scrollWidth > document.documentElement.clientWidth,
    };
  });

  // Initial load: startup patch cold-boots on Dial (even from saved timeline) with no unprompted dissolve animation
  const init = await readHeroState();
  ok(`${tag} (i) initial load opens on Dial (even from saved timeline) with no dissolve animation and zero horizontal overflow`,
    !init.hasDissolve && init.hasDial && !init.hasTaxis && init.pressed === 'Dial' && init.bodyAnim === 'none' && !init.docOver,
    JSON.stringify(init));

  // Pin 1a + 3a: Dial -> Timeline applies 0.2s dissolve on incoming body, keeps switch solid, lands on Timeline
  await page.click('section.page-now .card-switch button:has-text("Timeline")');
  await page.waitForTimeout(20);
  const toTlMid = await readHeroState();
  await page.waitForTimeout(260);
  const toTlDone = await readHeroState();
  ok(`${tag} (i) Dial -> Timeline applies ~0.2s now-card-dissolve on incoming card body (switch stays solid)`,
    toTlMid.hasDissolve && toTlMid.hasTaxis && !toTlMid.hasDial
    && toTlMid.bodyAnim === 'now-card-dissolve' && toTlMid.bodyDur === '0.2s'
    && toTlMid.swAnim === 'none' && !toTlMid.docOver,
    JSON.stringify(toTlMid));
  ok(`${tag} (i) Dial -> Timeline lands cleanly on Timeline view after animation completes`,
    !toTlDone.hasDissolve && toTlDone.hasTaxis && !toTlDone.hasDial
    && toTlDone.pressed === 'Timeline' && toTlDone.bodyOpacity === '1' && !toTlDone.docOver,
    JSON.stringify(toTlDone));

  // Pin 1b + 3b: Timeline -> Dial applies 0.2s dissolve on incoming body, keeps switch solid, lands on Dial
  await page.click('section.page-now .card-switch button:has-text("Dial")');
  await page.waitForTimeout(20);
  const toDialMid = await readHeroState();
  await page.waitForTimeout(260);
  const toDialDone = await readHeroState();
  ok(`${tag} (i) Timeline -> Dial applies ~0.2s now-card-dissolve on incoming card body (switch stays solid)`,
    toDialMid.hasDissolve && toDialMid.hasDial && !toDialMid.hasTaxis
    && toDialMid.bodyAnim === 'now-card-dissolve' && toDialMid.bodyDur === '0.2s'
    && toDialMid.swAnim === 'none' && !toDialMid.docOver,
    JSON.stringify(toDialMid));
  ok(`${tag} (i) Timeline -> Dial lands cleanly on Dial view after animation completes`,
    !toDialDone.hasDissolve && toDialDone.hasDial && !toDialDone.hasTaxis
    && toDialDone.pressed === 'Dial' && toDialDone.bodyOpacity === '1' && !toDialDone.docOver,
    JSON.stringify(toDialDone));

  // Rapid repeated taps do not break state or leave card stuck/hidden
  await page.click('section.page-now .card-switch button:has-text("Timeline")');
  await page.waitForTimeout(40);
  await page.click('section.page-now .card-switch button:has-text("Dial")');
  await page.waitForTimeout(40);
  await page.click('section.page-now .card-switch button:has-text("Timeline")');
  await page.waitForTimeout(40);
  await page.click('section.page-now .card-switch button:has-text("Dial")');
  await page.waitForTimeout(280);
  const afterRapid = await readHeroState();
  ok(`${tag} (i) rapid repeated taps land cleanly on Dial at opacity 1 with no stuck class or overflow`,
    !afterRapid.hasDissolve && afterRapid.hasDial && !afterRapid.hasTaxis
    && afterRapid.pressed === 'Dial' && afterRapid.bodyOpacity === '1' && !afterRapid.docOver,
    JSON.stringify(afterRapid));

  // Pin 2: Under emulateMedia reduced-motion, toggling swaps instantly with no animation in both directions
  await page.emulateMedia({ reducedMotion: 'reduce' });
  await page.click('section.page-now .card-switch button:has-text("Timeline")');
  await page.waitForTimeout(20);
  const rmToTl = await readHeroState();
  await page.click('section.page-now .card-switch button:has-text("Dial")');
  await page.waitForTimeout(20);
  const rmToDial = await readHeroState();
  ok(`${tag} (i) prefers-reduced-motion swaps Dial -> Timeline and Timeline -> Dial instantly with no animation`,
    !rmToTl.hasDissolve && rmToTl.hasTaxis && !rmToTl.hasDial && rmToTl.bodyAnim === 'none' && rmToTl.bodyOpacity === '1' && rmToTl.pressed === 'Timeline'
    && !rmToDial.hasDissolve && rmToDial.hasDial && !rmToDial.hasTaxis && rmToDial.bodyAnim === 'none' && rmToDial.bodyOpacity === '1' && rmToDial.pressed === 'Dial',
    JSON.stringify({ rmToTl, rmToDial }));

  ok(`${tag} no page errors`, errors.length === 0, errors.join(' | '));
  await ctx.close();
}

/* ---------- (j) eldslide / morph4 (2026-11-22): "Check against my ELD" DriftSheet origin-morph ---------- */
for (const [W, H] of SIZES) {
  const ctx = await browser.newContext({ viewport: { width: W, height: H }, isMobile: true, hasTouch: true, deviceScaleFactor: 2, serviceWorkers: 'block' });
  await ctx.addInitScript((save) => { try { localStorage.setItem('hos-sandbox-v1', save); } catch { /* ignore */ } }, wrapDriverSeed(seedRecord('timeline')));
  const page = await ctx.newPage();
  const errors = []; page.on('pageerror', (e) => errors.push(String(e)));
  await page.goto(ORIGIN + '/', { waitUntil: 'load' });
  await unlockSplashInBrowser(page);
  await page.waitForSelector('section.page-now button.plan-item', { timeout: 5000 });
  await page.evaluate(() => document.fonts && document.fonts.ready);
  await page.waitForTimeout(100);
  const tag = `[${W}x${H} eldslide]`;

  const clickEldBtn = async () => {
    await page.evaluate(() => {
      const b = [...document.querySelectorAll('section.page-now button.plan-item')].find((x) => x.textContent.includes('Refresh from ELD screenshot'));
      if (!b) throw new Error('no Refresh from ELD screenshot button on Now');
      b.scrollIntoView({ block: 'center' });
      b.click();
    });
    await page.waitForSelector('.sheet.morph-origin', { timeout: 2000 });
  };

  // Pin 1 (re-aimed morph4): DriftSheet opens via .morph-origin (sheet-morph-in 0.32s cubic-bezier(0.22, 0.14, 0.45, 1), NOT sheet-slide-up) with FLIP custom properties and zero overflow
  await clickEldBtn();
  const openInfo = await page.evaluate(() => {
    const wrap = document.querySelector('.sheet-wrap');
    const bd = wrap.querySelector(':scope > button.sheet-backdrop');
    const sh = document.querySelector('.sheet');
    const h2 = sh.querySelector('#sheet-title');
    const cs = getComputedStyle(sh);
    const bcs = getComputedStyle(bd);
    const hr = h2.getBoundingClientRect();
    const sr = sh.getBoundingClientRect();
    return {
      title: h2.textContent.trim(),
      wrapMorph: wrap.classList.contains('morph-origin'),
      sheetMorph: sh.classList.contains('morph-origin'),
      sheetSlide: sh.classList.contains('slide-up'),
      closing: sh.classList.contains('is-closing'),
      animName: cs.animationName,
      animDur: cs.animationDuration,
      animTiming: cs.animationTimingFunction,
      bdAnimName: bcs.animationName,
      bdAnimDur: bcs.animationDuration,
      bdAnimTiming: bcs.animationTimingFunction,
      dx: sh.style.getPropertyValue('--morph-dx'),
      dy: sh.style.getPropertyValue('--morph-dy'),
      sx: sh.style.getPropertyValue('--morph-sx'),
      sy: sh.style.getPropertyValue('--morph-sy'),
      h2Fits: hr.left >= sr.left - 0.5 && hr.right <= sr.right + 0.5 && h2.scrollWidth <= h2.clientWidth + 0.5,
      docOver: document.documentElement.scrollWidth > document.documentElement.clientWidth,
    };
  });
  ok(`${tag} (j) DriftSheet opens via .sheet.morph-origin (sheet-morph-in 320ms cubic-bezier(0.22, 0.14, 0.45, 1), NOT sheet-slide-up) with FLIP vars and zero overflow`,
    openInfo.title === 'Check against my ELD' && openInfo.wrapMorph && openInfo.sheetMorph && !openInfo.sheetSlide && !openInfo.closing
    && openInfo.animName === 'sheet-morph-in' && openInfo.animDur === '0.32s' && openInfo.animTiming === 'cubic-bezier(0.22, 0.14, 0.45, 1)'
    && openInfo.bdAnimName === 'sheet-backdrop-in' && openInfo.bdAnimDur === '0.32s' && openInfo.bdAnimTiming === 'cubic-bezier(0.22, 0.14, 0.45, 1)'
    && /^-?\d+(\.\d+)?px$/.test(openInfo.dx) && /^-?\d+(\.\d+)?px$/.test(openInfo.dy)
    && parseFloat(openInfo.sx) >= 0.84 && parseFloat(openInfo.sy) >= 0.32
    && openInfo.h2Fits && !openInfo.docOver,
    JSON.stringify(openInfo));

  // Pin 2 (re-aimed morph4): Closing via Close button, backdrop tap, and Escape plays 200ms ease-out sheet-morph-out (NOT sheet-slide-down, .is-closing, inert) then unmounts
  const verifyClose = async (label, closeAction) => {
    await page.waitForTimeout(340);
    await closeAction();
    await page.waitForTimeout(40);
    const mid = await page.evaluate(() => {
      const wrap = document.querySelector('.sheet-wrap');
      const bd = wrap?.querySelector(':scope > button.sheet-backdrop');
      const sh = document.querySelector('.sheet');
      const cs = sh ? getComputedStyle(sh) : null;
      const bcs = bd ? getComputedStyle(bd) : null;
      return {
        present: !!sh,
        closing: !!sh?.classList.contains('is-closing'),
        fallback: !!sh?.classList.contains('morph-fallback'),
        wrapInert: !!(wrap && (wrap.inert || wrap.hasAttribute('inert'))),
        animName: cs?.animationName ?? null,
        animDur: cs?.animationDuration ?? null,
        animTiming: cs?.animationTimingFunction ?? null,
        bdAnimName: bcs?.animationName ?? null,
        bdAnimDur: bcs?.animationDuration ?? null,
        bdAnimTiming: bcs?.animationTimingFunction ?? null,
      };
    });
    await page.waitForTimeout(260);
    const unmounted = await page.evaluate(() => !document.querySelector('.sheet'));
    return {
      label,
      mid,
      unmounted,
      ok: mid.present && mid.closing && !mid.fallback && mid.wrapInert
        && mid.animName === 'sheet-morph-out' && mid.animDur === '0.2s' && mid.animTiming === 'ease-out'
        && mid.bdAnimName === 'sheet-backdrop-out' && mid.bdAnimDur === '0.2s' && mid.bdAnimTiming === 'ease-out'
        && unmounted,
    };
  };
  const closeBtnRes = await verifyClose('close-btn', () => page.evaluate(() => document.querySelector('.sheet button[aria-label="Close"]')?.click()));
  await clickEldBtn();
  const backdropRes = await verifyClose('backdrop', () => page.evaluate(() => document.querySelector('.sheet-wrap > button.sheet-backdrop')?.click()));
  await clickEldBtn();
  const escapeRes = await verifyClose('escape', () => page.keyboard.press('Escape'));
  ok(`${tag} (j) closing DriftSheet (Close, backdrop, Escape) plays 200ms ease-out sheet-morph-out (sheet + backdrop, .is-closing, inert) then unmounts`,
    closeBtnRes.ok && backdropRes.ok && escapeRes.ok,
    JSON.stringify({ closeBtnRes, backdropRes, escapeRes }));

  // Unconverted sheet (Why?) keeps unified 320ms slide-up / 200ms ease-out slide-down (.is-closing, inert) then unmounts
  await page.evaluate(() => {
    const b = [...document.querySelectorAll('section.page-now button')].find((x) => x.textContent.includes('Why?'));
    if (!b) throw new Error('no Why? button on Now');
    b.click();
  });
  await page.waitForSelector('.sheet', { timeout: 2000 });
  const whyInfo = await page.evaluate(() => {
    const sh = document.querySelector('.sheet');
    const cs = getComputedStyle(sh);
    return { morph: sh.classList.contains('morph-origin'), animName: cs.animationName, animDur: cs.animationDuration, animTiming: cs.animationTimingFunction };
  });
  await page.evaluate(() => document.querySelector('.sheet button[aria-label="Close"]')?.click());
  await page.waitForTimeout(40);
  const whyMid = await page.evaluate(() => {
    const wrap = document.querySelector('.sheet-wrap');
    const sh = document.querySelector('.sheet');
    const cs = sh ? getComputedStyle(sh) : null;
    return { closing: !!sh?.classList.contains('is-closing'), inert: !!(wrap && (wrap.inert || wrap.hasAttribute('inert'))), animName: cs?.animationName ?? null, animDur: cs?.animationDuration ?? null, animTiming: cs?.animationTimingFunction ?? null };
  });
  await page.waitForTimeout(260);
  const whyUnmounted = await page.evaluate(() => !document.querySelector('.sheet'));
  ok(`${tag} (j) unconverted sheet (Why?) keeps 320ms sheet-slide-up entrance and 200ms ease-out sheet-slide-down exit then unmounts`,
    !whyInfo.morph && whyInfo.animName === 'sheet-slide-up' && whyInfo.animDur === '0.32s' && whyInfo.animTiming === 'cubic-bezier(0.22, 0.14, 0.45, 1)'
    && whyMid.closing && whyMid.inert && whyMid.animName === 'sheet-slide-down' && whyMid.animDur === '0.2s' && whyMid.animTiming === 'ease-out'
    && whyUnmounted,
    JSON.stringify({ whyInfo, whyMid, whyUnmounted }));

  // Pin 3: Under prefers-reduced-motion: reduce, DriftSheet has no morph animation and unmounts immediately on close
  await page.emulateMedia({ reducedMotion: 'reduce' });
  await clickEldBtn();
  const rmOpen = await page.evaluate(() => {
    const sh = document.querySelector('.sheet.morph-origin');
    const bd = document.querySelector('.sheet-wrap.morph-origin > button.sheet-backdrop');
    const scs = getComputedStyle(sh);
    return { sheetAnim: scs.animationName, opacity: scs.opacity, transform: scs.transform, backdropAnim: getComputedStyle(bd).animationName };
  });
  await page.evaluate(() => document.querySelector('.sheet button[aria-label="Close"]')?.click());
  await page.waitForTimeout(40);
  const rmImmediate = await page.evaluate(() => !document.querySelector('.sheet'));
  ok(`${tag} (j) prefers-reduced-motion disables morph animation and unmounts DriftSheet immediately`,
    rmOpen.sheetAnim === 'none' && rmOpen.opacity === '1' && rmOpen.transform === 'none' && rmOpen.backdropAnim === 'none' && rmImmediate,
    JSON.stringify({ rmOpen, rmImmediate }));

  ok(`${tag} no page errors`, errors.length === 0, errors.join(' | '));
  await ctx.close();
}

/* ---------- (k) retime / morph4 (2026-11-22): LeverSheet keeps 0.32s slide-up / 0.2s slide-down; DriftSheet uses 0.32s morph-in / 0.2s morph-out ---------- */
for (const [W, H] of SIZES) {
  const ctx = await browser.newContext({ viewport: { width: W, height: H }, isMobile: true, hasTouch: true, deviceScaleFactor: 2, serviceWorkers: 'block' });
  await ctx.addInitScript((save) => { try { localStorage.setItem('hos-sandbox-v1', save); } catch { /* ignore */ } }, wrapDriverSeed(nowstripSeed()));
  const page = await ctx.newPage();
  const errors = []; page.on('pageerror', (e) => errors.push(String(e)));
  await page.goto(ORIGIN + '/', { waitUntil: 'load' });
  await unlockSplashInBrowser(page);
  await page.click('section.page-now .card-switch button:has-text("Timeline")');
  await page.waitForSelector('section.page-now button.lever', { timeout: 5000 });
  await page.evaluate(() => document.fonts && document.fonts.ready);
  await page.waitForTimeout(100);
  const tag = `[${W}x${H} retime]`;

  const probeSheet = async (label, openAction, mode) => {
    const sel = mode === 'morph' ? '.sheet.morph-origin' : '.sheet.slide-up';
    const wrapSel = mode === 'morph' ? '.sheet-wrap.morph-origin' : '.sheet-wrap.slide-up';
    const expIn = mode === 'morph' ? 'sheet-morph-in' : 'sheet-slide-up';
    const expOut = mode === 'morph' ? 'sheet-morph-out' : 'sheet-slide-down';
    await openAction();
    await page.waitForSelector(sel, { timeout: 2000 });
    const enter = await page.evaluate(({ sel, wrapSel }) => {
      const sh = document.querySelector(sel);
      const bd = document.querySelector(`${wrapSel} > button.sheet-backdrop`);
      const scs = getComputedStyle(sh);
      const bcs = getComputedStyle(bd);
      return {
        sheetName: scs.animationName,
        sheetDur: scs.animationDuration,
        sheetTiming: scs.animationTimingFunction,
        bdName: bcs.animationName,
        bdDur: bcs.animationDuration,
        bdTiming: bcs.animationTimingFunction,
        docOver: document.documentElement.scrollWidth > document.documentElement.clientWidth,
      };
    }, { sel, wrapSel });
    await page.waitForTimeout(340);
    await page.evaluate(() => document.querySelector('.sheet button[aria-label="Close"]')?.click());
    await page.waitForTimeout(40);
    const exit = await page.evaluate(({ sel, wrapSel }) => {
      const sh = document.querySelector(`${sel}.is-closing`);
      const bd = document.querySelector(`${wrapSel}.is-closing > button.sheet-backdrop`);
      const scs = sh ? getComputedStyle(sh) : null;
      const bcs = bd ? getComputedStyle(bd) : null;
      return {
        sheetName: scs?.animationName ?? null,
        sheetDur: scs?.animationDuration ?? null,
        sheetTiming: scs?.animationTimingFunction ?? null,
        bdName: bcs?.animationName ?? null,
        bdDur: bcs?.animationDuration ?? null,
        bdTiming: bcs?.animationTimingFunction ?? null,
      };
    }, { sel, wrapSel });
    await page.waitForTimeout(260);
    const unmounted = await page.evaluate(() => !document.querySelector('.sheet'));
    const pass = enter.sheetName === expIn && enter.sheetDur === '0.32s' && enter.sheetTiming === 'cubic-bezier(0.22, 0.14, 0.45, 1)'
      && enter.bdName === 'sheet-backdrop-in' && enter.bdDur === '0.32s' && enter.bdTiming === 'cubic-bezier(0.22, 0.14, 0.45, 1)'
      && !enter.docOver
      && exit.sheetName === expOut && exit.sheetDur === '0.2s' && exit.sheetTiming === 'ease-out'
      && exit.bdName === 'sheet-backdrop-out' && exit.bdDur === '0.2s' && exit.bdTiming === 'ease-out'
      && unmounted;
    return { label, enter, exit, unmounted, pass };
  };

  const leverProbe = await probeSheet('LeverSheet', () => page.click('section.page-now button.lever'), 'slide');
  const driftProbe = await probeSheet('DriftSheet', () => page.evaluate(() => {
    const b = [...document.querySelectorAll('section.page-now button.plan-item')].find((x) => x.textContent.includes('Refresh from ELD screenshot'));
    if (!b) throw new Error('no Refresh from ELD screenshot button on Now');
    b.scrollIntoView({ block: 'center' });
    b.click();
  }), 'morph');
  ok(`${tag} (k) LeverSheet keeps 0.32s sheet-slide-up / 0.2s sheet-slide-down while DriftSheet uses 0.32s sheet-morph-in / 0.2s sheet-morph-out with zero overflow`,
    leverProbe.pass && driftProbe.pass && errors.length === 0,
    JSON.stringify({ leverProbe, driftProbe, errors }));
  await ctx.close();
}

/* ---------- (l) slidepark (2026-11-22, Lorico; re-aimed for unified motion system): Parked off-screen base transform on .sheet + reduced-motion reset ---------- */
{
  const css = readFileSync(join(ROOT, 'styles.css'), 'utf8');
  const startIdx = css.indexOf('SPLIT DECISION MOTION SYSTEM');
  const endIdx = css.indexOf('@page', startIdx);
  const block = startIdx >= 0 && endIdx > startIdx ? css.slice(startIdx, endIdx) : '';

  // SP1a: .sheet (carrying the sheet-slide-up animation) declares transform: translateY(100%) as its base transform
  const sheetRules = [...block.matchAll(/(?:^|[}\s])\.sheet\s*\{([^}]*)\}/g)].map((m) => m[1]);
  const animRule = sheetRules.find((body) => /\banimation\s*:\s*sheet-slide-up\b/.test(body)) || '';
  const hasParkedBase = /\btransform\s*:\s*translateY\(\s*100%\s*\)\s*;/.test(animRule);
  ok('[css] (l) SP1a: built dist/styles.css .sheet rule declares parked base transform: translateY(100%) alongside sheet-slide-up animation',
    Boolean(animRule) && hasParkedBase,
    `matched=${Boolean(animRule)} body=${JSON.stringify(animRule.trim())}`);

  // SP1b: inside @media (prefers-reduced-motion: reduce), the sheet rule sets transform: none alongside animation: none
  const rmMatch = block.match(/@media\s*\(\s*prefers-reduced-motion\s*:\s*reduce\s*\)\s*\{((?:[^{}]|\{[^}]*\})*)\}/);
  const rmBlock = rmMatch ? rmMatch[1] : '';
  const rmRuleMatch = rmBlock.match(/\.sheet,\s*\n\s*\.sheet\.is-closing[\s\S]*?\{([^}]*)\}/);
  const rmRuleBody = rmRuleMatch ? rmRuleMatch[1] : '';
  const hasRmAnimNone = /\banimation\s*:\s*none\s*;/.test(rmRuleBody);
  const hasRmTransformNone = /\btransform\s*:\s*none\s*;/.test(rmRuleBody);
  ok('[css] (l) SP1b: built dist/styles.css @media (prefers-reduced-motion: reduce) sheet rule resets transform: none alongside animation: none',
    Boolean(rmRuleBody) && hasRmAnimNone && hasRmTransformNone,
    `rmRuleBody=${JSON.stringify(rmRuleBody.trim())}`);
}

/* ---------- (m) motion-system (2026-11-22 polish): Log-entry origin morph (open/return/off-screen fallback/reduced-motion), centered modals, and Now day swap ---------- */
const motionSeed = () => {
  const base = seedRecord('timeline');
  // Ensure enough logged rows on today so .log-scroll scrolls well past the top row even on 412x915
  const extra = [];
  let cursor = nowMinute - 60 * 10;
  for (let i = 0; i < 12; i++) {
    extra.push({ status: i % 2 === 0 ? 'D' : 'ON', start: cursor, end: cursor + 35, createdAt: 100 + i });
    cursor += 35;
  }
  return {
    ...base,
    segments: [...base.segments.filter((x) => x.end <= nowMinute - 60 * 10), ...extra],
    current: { status: 'ON', since: cursor, createdAt: 200 },
  };
};
for (const [W, H] of SIZES) {
  const ctx = await browser.newContext({ viewport: { width: W, height: H }, isMobile: true, hasTouch: true, deviceScaleFactor: 2, serviceWorkers: 'block' });
  await ctx.addInitScript((save) => { try { localStorage.setItem('hos-sandbox-v1', save); } catch { /* ignore */ } }, wrapDriverSeed(motionSeed()));
  const page = await ctx.newPage();
  const errors = []; page.on('pageerror', (e) => errors.push(String(e)));
  await page.goto(ORIGIN + '/', { waitUntil: 'load' });
  await unlockSplashInBrowser(page);
  await page.waitForSelector('section.page-now.is-active', { timeout: 5000 });
  await page.evaluate(() => document.fonts && document.fonts.ready);
  await page.waitForTimeout(100);
  const tag = `[${W}x${H} motion-system]`;

  // M0: Now open-day <-> End of Day chooser <-> closed-day swap applies .day-swap-in (state-reveal, 0.2s) and stays immediately clickable
  await page.evaluate(() => {
    const b = [...document.querySelectorAll('section.page-now button')].find((x) => x.textContent.trim() === 'End my day');
    if (!b) throw new Error('missing End my day button');
    b.click();
  });
  await page.waitForTimeout(30);
  const askSwap = await page.evaluate(() => {
    const el = document.querySelector('section.page-now .endday-ask');
    const cs = el ? getComputedStyle(el) : null;
    return { present: !!el, hasCls: !!el?.classList.contains('day-swap-in'), animName: cs?.animationName ?? null, animDur: cs?.animationDuration ?? null, animTiming: cs?.animationTimingFunction ?? null };
  });
  await page.evaluate(() => {
    const b = [...document.querySelectorAll('section.page-now .endday-ask button')].find((x) => x.textContent.trim() === 'Not yet');
    b?.click();
  });
  await page.waitForTimeout(260);
  ok(`${tag} (m) M0: Now End-of-Day swap applies state-reveal (0.2s cubic-bezier(0.25, 0.1, 0.45, 1)) cleanly`,
    askSwap.present && askSwap.hasCls && askSwap.animName === 'state-reveal' && askSwap.animDur === '0.2s' && askSwap.animTiming === 'cubic-bezier(0.25, 0.1, 0.45, 1)',
    JSON.stringify(askSwap));

  // Navigate to Log via bottom bar
  await page.click('nav.tabs button:has-text("Log")');
  await page.waitForSelector('section.page-log.is-active button.entry:not(.live)', { timeout: 5000 });
  await page.waitForTimeout(180);

  // M1: Tapping a visible Log entry opens EditorSheet with .morph-origin and computed FLIP vars matching the row
  await page.click('section.page-log.is-active button.entry:not(.live)');
  await page.waitForSelector('.sheet.morph-origin', { timeout: 2000 });
  const morphOpen = await page.evaluate(() => {
    const wrap = document.querySelector('.sheet-wrap.morph-origin');
    const sh = document.querySelector('.sheet.morph-origin');
    const src = document.querySelector('section.page-log button.entry.is-morph-source');
    const cs = getComputedStyle(sh);
    return {
      hasWrap: !!wrap,
      hasSrc: !!src,
      animName: cs.animationName,
      animDur: cs.animationDuration,
      animTiming: cs.animationTimingFunction,
      dx: sh.style.getPropertyValue('--morph-dx'),
      dy: sh.style.getPropertyValue('--morph-dy'),
      sx: sh.style.getPropertyValue('--morph-sx'),
      sy: sh.style.getPropertyValue('--morph-sy'),
      docOver: document.documentElement.scrollWidth > document.documentElement.clientWidth,
    };
  });
  ok(`${tag} (m) M1: tapping a Log entry opens EditorSheet via sheet-morph-in (0.32s cubic-bezier(0.22, 0.14, 0.45, 1)) with live FLIP origin vars and zero overflow`,
    morphOpen.hasWrap && morphOpen.hasSrc
    && morphOpen.animName === 'sheet-morph-in' && morphOpen.animDur === '0.32s' && morphOpen.animTiming === 'cubic-bezier(0.22, 0.14, 0.45, 1)'
    && /^-?\d+(\.\d+)?px$/.test(morphOpen.dx) && /^-?\d+(\.\d+)?px$/.test(morphOpen.dy)
    && parseFloat(morphOpen.sx) >= 0.84 && parseFloat(morphOpen.sy) >= 0.32
    && !morphOpen.docOver,
    JSON.stringify(morphOpen));

  // M2: Closing while the tapped row is visible returns INTO that row via sheet-morph-out (0.2s ease-out)
  await page.waitForTimeout(340);
  await page.evaluate(() => document.querySelector('.sheet button[aria-label="Close"]')?.click());
  await page.waitForTimeout(40);
  const morphClose = await page.evaluate(() => {
    const sh = document.querySelector('.sheet.morph-origin.is-closing');
    const cs = sh ? getComputedStyle(sh) : null;
    return {
      present: !!sh,
      fallback: !!sh?.classList.contains('morph-fallback'),
      animName: cs?.animationName ?? null,
      animDur: cs?.animationDuration ?? null,
      animTiming: cs?.animationTimingFunction ?? null,
    };
  });
  await page.waitForTimeout(260);
  const morphUnmounted = await page.evaluate(() => !document.querySelector('.sheet'));
  ok(`${tag} (m) M2: closing EditorSheet while row is visible returns via sheet-morph-out (0.2s ease-out) then unmounts`,
    morphClose.present && !morphClose.fallback && morphClose.animName === 'sheet-morph-out' && morphClose.animDur === '0.2s' && morphClose.animTiming === 'ease-out' && morphUnmounted,
    JSON.stringify({ morphClose, morphUnmounted }));

  // M3: If the tapped row scrolls off-screen before close, closing falls back gracefully to plain sheet-slide-down
  await page.click('section.page-log.is-active button.entry:not(.live)');
  await page.waitForSelector('.sheet.morph-origin', { timeout: 2000 });
  await page.waitForTimeout(340);
  await page.evaluate(() => {
    const sc = document.querySelector('section.page-log.is-active .log-scroll');
    if (sc) sc.scrollTop = sc.scrollHeight;
  });
  await page.evaluate(() => document.querySelector('.sheet button[aria-label="Close"]')?.click());
  await page.waitForTimeout(40);
  const offscreenClose = await page.evaluate(() => {
    const sh = document.querySelector('.sheet.morph-origin.is-closing');
    const cs = sh ? getComputedStyle(sh) : null;
    return {
      present: !!sh,
      fallback: !!sh?.classList.contains('morph-fallback'),
      opacity: cs?.opacity ?? null,
      animName: cs?.animationName ?? null,
      animDur: cs?.animationDuration ?? null,
      animTiming: cs?.animationTimingFunction ?? null,
    };
  });
  await page.waitForTimeout(260);
  const fallbackUnmounted = await page.evaluate(() => !document.querySelector('.sheet'));
  ok(`${tag} (m) M3: when tapped Log row scrolls off-screen before close, EditorSheet falls back gracefully to sheet-slide-down (0.2s ease-out, opacity 1) then unmounts`,
    offscreenClose.present && offscreenClose.fallback && offscreenClose.opacity === '1' && offscreenClose.animName === 'sheet-slide-down' && offscreenClose.animDur === '0.2s' && offscreenClose.animTiming === 'ease-out' && fallbackUnmounted,
    JSON.stringify({ offscreenClose, fallbackUnmounted }));

  // M4: Reduced motion disables Log-entry morph animation and unmounts immediately on close
  await page.evaluate(() => { const sc = document.querySelector('section.page-log.is-active .log-scroll'); if (sc) sc.scrollTop = 0; });
  await page.emulateMedia({ reducedMotion: 'reduce' });
  await page.click('section.page-log.is-active button.entry:not(.live)');
  await page.waitForSelector('.sheet.morph-origin', { timeout: 2000 });
  const rmMorph = await page.evaluate(() => {
    const sh = document.querySelector('.sheet.morph-origin');
    const cs = getComputedStyle(sh);
    return { animName: cs.animationName, opacity: cs.opacity, transform: cs.transform };
  });
  await page.evaluate(() => document.querySelector('.sheet button[aria-label="Close"]')?.click());
  await page.waitForTimeout(40);
  const rmMorphUnmounted = await page.evaluate(() => !document.querySelector('.sheet'));
  ok(`${tag} (m) M4: prefers-reduced-motion disables Log-entry morph animation (opacity 1, transform none) and unmounts immediately`,
    rmMorph.animName === 'none' && rmMorph.opacity === '1' && rmMorph.transform === 'none' && rmMorphUnmounted,
    JSON.stringify({ rmMorph, rmMorphUnmounted }));

  ok(`${tag} no page errors`, errors.length === 0, errors.join(' | '));
  await ctx.close();
}

// M5: Centered modal (DisclaimerDialog) enters at 0.24s cubic-bezier(0.22, 0.14, 0.45, 1) and exits at 0.2s ease-out (.is-closing, inert), neutralized under reduced motion
{
  const ctx = await browser.newContext({ viewport: { width: 412, height: 915 }, isMobile: true, hasTouch: true, deviceScaleFactor: 2, serviceWorkers: 'block' });
  await ctx.addInitScript((save) => { try { localStorage.setItem('hos-sandbox-v1', save); } catch { /* ignore */ } }, wrapDriverSeed({ ...seedRecord('timeline'), disclaimerAcked: false }));
  const page = await ctx.newPage();
  const errors = []; page.on('pageerror', (e) => errors.push(String(e)));
  await page.goto(ORIGIN + '/', { waitUntil: 'load' });
  await unlockSplashInBrowser(page);
  await page.waitForSelector('.backdrop > .modal', { timeout: 5000 });
  const modalOpen = await page.evaluate(() => {
    const bd = document.querySelector('.backdrop');
    const m = bd?.querySelector(':scope > .modal');
    const bcs = getComputedStyle(bd);
    const mcs = getComputedStyle(m);
    return { bdAnim: bcs.animationName, bdDur: bcs.animationDuration, bdTiming: bcs.animationTimingFunction, mAnim: mcs.animationName, mDur: mcs.animationDuration, mTiming: mcs.animationTimingFunction };
  });
  await page.waitForTimeout(260);
  await page.click('.modal button.primary');
  await page.waitForTimeout(40);
  const modalClose = await page.evaluate(() => {
    const bd = document.querySelector('.backdrop.is-closing');
    const m = bd?.querySelector(':scope > .modal');
    const mcs = m ? getComputedStyle(m) : null;
    return { present: !!bd, inert: !!(bd && (bd.inert || bd.hasAttribute('inert'))), roleRemoved: bd?.getAttribute('role') === null, mAnim: mcs?.animationName ?? null, mDur: mcs?.animationDuration ?? null, mTiming: mcs?.animationTimingFunction ?? null };
  });
  await page.waitForTimeout(260);
  const modalGone = await page.evaluate(() => !document.querySelector('.backdrop'));
  ok('[412x915 motion-system] (m) M5: centered modal (DisclaimerDialog) enters at 0.24s cubic-bezier(0.22, 0.14, 0.45, 1) and closes at 0.2s ease-out (.is-closing, inert) then unmounts',
    modalOpen.bdAnim === 'modal-backdrop-in' && modalOpen.bdDur === '0.24s' && modalOpen.bdTiming === 'cubic-bezier(0.22, 0.14, 0.45, 1)'
    && modalOpen.mAnim === 'modal-enter' && modalOpen.mDur === '0.24s' && modalOpen.mTiming === 'cubic-bezier(0.22, 0.14, 0.45, 1)'
    && modalClose.present && modalClose.inert && modalClose.roleRemoved && modalClose.mAnim === 'modal-exit' && modalClose.mDur === '0.2s' && modalClose.mTiming === 'ease-out'
    && modalGone && errors.length === 0,
    JSON.stringify({ modalOpen, modalClose, modalGone, errors }));
  await ctx.close();
}

/* ---------- (n) morph4 (2026-11-22): Four converted sheets (drift, since, exceptions, status) origin-morph + fallback + unconverted slide-up ---------- */
for (const [W, H] of SIZES) {
  const ctx = await browser.newContext({ viewport: { width: W, height: H }, isMobile: true, hasTouch: true, deviceScaleFactor: 2, serviceWorkers: 'block' });
  await ctx.addInitScript((save) => { try { localStorage.setItem('hos-sandbox-v1', save); } catch { /* ignore */ } }, wrapDriverSeed(seedRecord('timeline')));
  const page = await ctx.newPage();
  const errors = []; page.on('pageerror', (e) => errors.push(String(e)));
  await page.goto(ORIGIN + '/', { waitUntil: 'load' });
  await unlockSplashInBrowser(page);
  await page.waitForSelector('section.page-now.is-active', { timeout: 5000 });
  await page.evaluate(() => document.fonts && document.fonts.ready);
  await page.waitForTimeout(100);
  const tag = `[${W}x${H} morph4]`;

  const testConvertedSheet = async (label, btnMatch, expectedHeading, closeAction) => {
    const openerRect = await page.evaluate((text) => {
      const b = [...document.querySelectorAll('section.page-now button')].find((x) => x.textContent.includes(text));
      if (!b) throw new Error(`missing button matching ${text}`);
      b.scrollIntoView({ block: 'center' });
      const r = b.getBoundingClientRect();
      b.click();
      return { left: r.left, top: r.top, width: r.width, height: r.height };
    }, btnMatch);
    await page.waitForSelector('.sheet.morph-origin', { timeout: 2000 });
    const opened = await page.evaluate(() => {
      const wrap = document.querySelector('.sheet-wrap');
      const sh = document.querySelector('.sheet');
      const bd = wrap?.querySelector(':scope > button.sheet-backdrop');
      const cs = getComputedStyle(sh);
      const bcs = getComputedStyle(bd);
      return {
        title: sh.querySelector('#sheet-title')?.textContent?.trim() ?? '',
        wrapMorph: wrap.classList.contains('morph-origin'),
        sheetMorph: sh.classList.contains('morph-origin'),
        sheetSlide: sh.classList.contains('slide-up'),
        animName: cs.animationName,
        animDur: cs.animationDuration,
        animTiming: cs.animationTimingFunction,
        bdAnimName: bcs.animationName,
        dx: sh.style.getPropertyValue('--morph-dx'),
        dy: sh.style.getPropertyValue('--morph-dy'),
        sx: sh.style.getPropertyValue('--morph-sx'),
        sy: sh.style.getPropertyValue('--morph-sy'),
        docOver: document.documentElement.scrollWidth > document.documentElement.clientWidth,
      };
    });
    await page.waitForTimeout(340);
    await closeAction();
    await page.waitForTimeout(40);
    const closed = await page.evaluate(() => {
      const wrap = document.querySelector('.sheet-wrap');
      const sh = document.querySelector('.sheet.morph-origin.is-closing');
      const bd = wrap?.querySelector(':scope > button.sheet-backdrop');
      const cs = sh ? getComputedStyle(sh) : null;
      const bcs = bd ? getComputedStyle(bd) : null;
      return {
        present: !!sh,
        fallback: !!sh?.classList.contains('morph-fallback'),
        wrapInert: !!(wrap && (wrap.inert || wrap.hasAttribute('inert'))),
        animName: cs?.animationName ?? null,
        animDur: cs?.animationDuration ?? null,
        animTiming: cs?.animationTimingFunction ?? null,
        bdAnimName: bcs?.animationName ?? null,
      };
    });
    await page.waitForTimeout(260);
    const unmounted = await page.evaluate(() => !document.querySelector('.sheet'));
    const pass = opened.title === expectedHeading && opened.wrapMorph && opened.sheetMorph && !opened.sheetSlide
      && opened.animName === 'sheet-morph-in' && opened.animDur === '0.32s' && opened.animTiming === 'cubic-bezier(0.22, 0.14, 0.45, 1)'
      && opened.bdAnimName === 'sheet-backdrop-in'
      && /^-?\d+(\.\d+)?px$/.test(opened.dx) && /^-?\d+(\.\d+)?px$/.test(opened.dy)
      && parseFloat(opened.sx) >= 0.84 && parseFloat(opened.sy) >= 0.32
      && !opened.docOver
      && closed.present && !closed.fallback && closed.wrapInert
      && closed.animName === 'sheet-morph-out' && closed.animDur === '0.2s' && closed.animTiming === 'ease-out'
      && closed.bdAnimName === 'sheet-backdrop-out'
      && unmounted;
    ok(`${tag} (n) ${label}: opens with sheet-morph-in (FLIP vars from opener, NOT sheet-slide-up) and closes via sheet-morph-out (NOT sheet-slide-down)`,
      pass,
      JSON.stringify({ openerRect, opened, closed, unmounted }));
  };

  await testConvertedSheet('DriftSheet (drift)', 'Refresh from ELD screenshot', 'Check against my ELD', () => page.evaluate(() => document.querySelector('.sheet button[aria-label="Close"]')?.click()));
  await testConvertedSheet('SinceSheet (since)', 'Fix the start time', 'Fix the start time', () => page.evaluate(() => document.querySelector('.sheet-wrap > button.sheet-backdrop')?.click()));
  await testConvertedSheet('ExceptionsSheet (exceptions)', 'Exceptions this shift', 'Exceptions this shift', () => page.evaluate(() => [...document.querySelectorAll('.sheet button')].find((b) => b.textContent.trim() === 'Done')?.click()));
  await testConvertedSheet('StatusSheet (status)', 'PC, yard move, or started earlier', 'What are you doing now?', () => page.keyboard.press('Escape'));

  // Off-screen opener close fallback: scrolling Now away while ExceptionsSheet is open STILL exits via sheet-morph-out (bottom-center fallback, NEVER sheet-slide-down)
  await page.evaluate(() => {
    const b = [...document.querySelectorAll('section.page-now button')].find((x) => x.textContent.includes('Exceptions this shift'));
    b.scrollIntoView({ block: 'center' });
    b.click();
  });
  await page.waitForSelector('.sheet.morph-origin', { timeout: 2000 });
  await page.waitForTimeout(340);
  await page.evaluate(() => {
    const pg = document.querySelector('section.page-now');
    if (pg) pg.scrollTop = 0;
  });
  await page.evaluate(() => document.querySelector('.sheet button[aria-label="Close"]')?.click());
  await page.waitForTimeout(40);
  const offscreenMorphClose = await page.evaluate(() => {
    const sh = document.querySelector('.sheet.morph-origin.is-closing');
    const cs = sh ? getComputedStyle(sh) : null;
    return {
      present: !!sh,
      fallbackCls: !!sh?.classList.contains('morph-fallback'),
      animName: cs?.animationName ?? null,
      animDur: cs?.animationDuration ?? null,
      animTiming: cs?.animationTimingFunction ?? null,
      dy: sh?.style.getPropertyValue('--morph-dy') ?? '',
    };
  });
  await page.waitForTimeout(260);
  const offscreenUnmounted = await page.evaluate(() => !document.querySelector('.sheet'));
  ok(`${tag} (n) off-screen opener close fallback still uses sheet-morph-out (0.2s ease-out, bottom-center, NEVER sheet-slide-down)`,
    offscreenMorphClose.present && !offscreenMorphClose.fallbackCls
    && offscreenMorphClose.animName === 'sheet-morph-out' && offscreenMorphClose.animDur === '0.2s' && offscreenMorphClose.animTiming === 'ease-out'
    && /^-?\d+(\.\d+)?px$/.test(offscreenMorphClose.dy)
    && offscreenUnmounted,
    JSON.stringify({ offscreenMorphClose, offscreenUnmounted }));

  // Missing opener on open (?go=stopped shortcut opens StatusSheet without a tapped button): still uses .morph-origin + sheet-morph-in (never sheet-slide-up)
  await page.goto(ORIGIN + '/?go=stopped', { waitUntil: 'load' });
  await unlockSplashInBrowser(page);
  await page.waitForSelector('.sheet.morph-origin', { timeout: 3000 });
  const shortcutOpen = await page.evaluate(() => {
    const sh = document.querySelector('.sheet');
    const cs = getComputedStyle(sh);
    return {
      title: sh.querySelector('#sheet-title')?.textContent?.trim() ?? '',
      morph: sh.classList.contains('morph-origin'),
      slide: sh.classList.contains('slide-up'),
      animName: cs.animationName,
      animDur: cs.animationDuration,
      dy: sh.style.getPropertyValue('--morph-dy'),
    };
  });
  await page.waitForTimeout(340);
  await page.evaluate(() => document.querySelector('.sheet button[aria-label="Close"]')?.click());
  await page.waitForTimeout(40);
  const shortcutClose = await page.evaluate(() => {
    const sh = document.querySelector('.sheet.morph-origin.is-closing');
    const cs = sh ? getComputedStyle(sh) : null;
    return { animName: cs?.animationName ?? null, fallbackCls: !!sh?.classList.contains('morph-fallback') };
  });
  await page.waitForTimeout(260);
  const shortcutGone = await page.evaluate(() => !document.querySelector('.sheet'));
  ok(`${tag} (n) missing-opener open (?go=stopped -> StatusSheet) falls back to bottom-center sheet-morph-in / sheet-morph-out (never sheet-slide-up/down)`,
    shortcutOpen.title === 'What are you doing now?' && shortcutOpen.morph && !shortcutOpen.slide
    && shortcutOpen.animName === 'sheet-morph-in' && shortcutOpen.animDur === '0.32s' && /^-?\d+(\.\d+)?px$/.test(shortcutOpen.dy)
    && shortcutClose.animName === 'sheet-morph-out' && !shortcutClose.fallbackCls && shortcutGone,
    JSON.stringify({ shortcutOpen, shortcutClose, shortcutGone }));

  // Reduced motion disables morph on converted sheets and unmounts immediately
  await page.emulateMedia({ reducedMotion: 'reduce' });
  await page.evaluate(() => {
    const b = [...document.querySelectorAll('section.page-now button')].find((x) => x.textContent.includes('Fix the start time'));
    b.scrollIntoView({ block: 'center' });
    b.click();
  });
  await page.waitForSelector('.sheet.morph-origin', { timeout: 2000 });
  const rmSince = await page.evaluate(() => {
    const sh = document.querySelector('.sheet.morph-origin');
    const cs = getComputedStyle(sh);
    return { animName: cs.animationName, opacity: cs.opacity, transform: cs.transform };
  });
  await page.evaluate(() => document.querySelector('.sheet button[aria-label="Close"]')?.click());
  await page.waitForTimeout(40);
  const rmSinceGone = await page.evaluate(() => !document.querySelector('.sheet'));
  ok(`${tag} (n) prefers-reduced-motion disables morph on converted sheets (SinceSheet) and unmounts immediately`,
    rmSince.animName === 'none' && rmSince.opacity === '1' && rmSince.transform === 'none' && rmSinceGone,
    JSON.stringify({ rmSince, rmSinceGone }));

  ok(`${tag} no page errors`, errors.length === 0, errors.join(' | '));
  await ctx.close();
}

/* ---------------- (o) Landscape Rework (real Chromium: 844×390 phone landscape & 1024×768 tablet landscape) ---------------- */
for (const [LW, LH] of [[844, 390], [1024, 768]]) {
  const ltag = `${LW}x${LH} landscape`;
  const ctx = await browser.newContext({ viewport: { width: LW, height: LH }, isMobile: LW < 950, hasTouch: true, deviceScaleFactor: 2, serviceWorkers: 'block' });
  await ctx.addInitScript((save) => { try { localStorage.setItem('hos-sandbox-v1', save); } catch { /* ignore */ } }, wrapDriverSeed(seedRecord('timeline')));
  const page = await ctx.newPage();
  const errors = []; page.on('pageerror', (e) => errors.push(String(e)));
  await page.goto(ORIGIN + '/', { waitUntil: 'load' });
  await page.waitForSelector('#root *');
  await unlockSplashInBrowser(page);
  await page.waitForTimeout(250);
  await page.evaluate(() => document.fonts && document.fonts.ready);

  // 1) Now tab: 2-column landscape layout, zero horizontal overflow, horizontal single-row status dock
  const nowM = await page.evaluate(() => {
    const pg = document.querySelector('section.page-now.is-active');
    const mainCol = pg?.querySelector('.now-col-main')?.getBoundingClientRect();
    const sideCol = pg?.querySelector('.now-col-side')?.getBoundingClientRect();
    const dockBtns = [...(pg?.querySelectorAll('.dock .status-buttons button') ?? [])].map((b) => b.getBoundingClientRect());
    const dockMore = pg?.querySelector('.dock button.dock-more')?.getBoundingClientRect();
    return {
      hasCols: !!mainCol && !!sideCol,
      twoCol: !!mainCol && !!sideCol && sideCol.left >= mainCol.right - 2 && Math.abs(sideCol.top - mainCol.top) < 20,
      dockRow: dockBtns.length === 4 && !!dockMore && Math.abs(dockBtns[0].top - dockMore.top) < 16,
      over: document.documentElement.scrollWidth > document.documentElement.clientWidth,
    };
  });
  ok(`${ltag} (o) Now: 2-column landscape cockpit (.now-col-main left of .now-col-side), horizontal status dock, zero overflow`,
    nowM.hasCols && nowM.twoCol && nowM.dockRow && !nowM.over, JSON.stringify(nowM));

  // 2) Log tab: wide 24-hour RODS graph centerpiece (760x134), wide width, day navigation works, zero overflow
  await page.evaluate(() => {
    const b = [...document.querySelectorAll('nav.tabs button')].find((x) => x.textContent.includes('Log'));
    b?.click();
  });
  await page.waitForTimeout(450);
  await page.waitForFunction(() => { const m = document.querySelector('main'), p = document.querySelector('.page-log.is-active'); return !!m && !!p && Math.abs(m.scrollLeft - p.offsetLeft) <= 2; }, null, { timeout: 2000 }).catch(() => {});
  const logM = await page.evaluate(() => {
    const pg = document.querySelector('section.page-log.is-active');
    const svg = pg?.querySelector('svg.grid');
    const r = svg?.getBoundingClientRect();
    const hours = svg?.querySelectorAll('text.grid-hour').length ?? 0;
    const title0 = pg?.querySelector('.daynav-title')?.textContent?.trim() ?? '';
    return {
      wideAttr: svg?.getAttribute('data-grid-wide'),
      viewBox: svg?.getAttribute('viewBox'),
      width: r ? Math.round(r.width) : 0,
      height: r ? Math.round(r.height) : 0,
      aspect: r && r.height > 0 ? +(r.width / r.height).toFixed(2) : 0,
      hours,
      title0,
      over: document.documentElement.scrollWidth > document.documentElement.clientWidth,
    };
  });
  await page.click('.page-log button[aria-label="Previous day"]');
  await page.waitForTimeout(340);
  const logPrevTitle = await page.evaluate(() => document.querySelector('section.page-log .daynav-title')?.textContent?.trim() ?? '');
  await page.click('.page-log button[aria-label="Next day"]');
  await page.waitForTimeout(340);
  ok(`${ltag} (o) Log: wide 24-hour RODS graph centerpiece (760x134, width >= 600px, aspect > 4:1, >=12 hour ticks), day arrows cycle days, zero overflow`,
    logM.wideAttr === '1' && logM.viewBox === '0 0 760 134' && logM.width >= 600 && logM.aspect > 4.0 && logM.hours >= 12 && logPrevTitle !== logM.title0 && !logM.over,
    JSON.stringify({ logM, logPrevTitle }));

  // 3) Plan tab: multi-column landscape deck (4 driver-job cards paired 2-across), zero overflow
  await page.evaluate(() => {
    const b = [...document.querySelectorAll('nav.tabs button')].find((x) => x.textContent.includes('Plan'));
    b?.click();
  });
  await page.waitForTimeout(450);
  const planM = await page.evaluate(() => {
    const pg = document.querySelector('section.page-plan.is-active');
    const groups = [...(pg?.querySelectorAll('.plan-group[data-plan-section]') ?? [])].map((el) => ({
      id: el.getAttribute('data-plan-section'),
      r: el.getBoundingClientRect(),
    }));
    const row1SideBySide = groups.length === 4
      && groups[0].id === 'loads' && groups[1].id === 'clock'
      && Math.abs(groups[0].r.top - groups[1].r.top) < 8 && groups[1].r.left > groups[0].r.right - 2;
    const row2SideBySide = groups.length === 4
      && groups[2].id === 'cycle' && groups[3].id === 'rules'
      && Math.abs(groups[2].r.top - groups[3].r.top) < 8 && groups[3].r.left > groups[2].r.right - 2;
    return { count: groups.length, row1SideBySide, row2SideBySide, over: document.documentElement.scrollWidth > document.documentElement.clientWidth };
  });
  ok(`${ltag} (o) Plan: multi-column landscape deck (2x2 driver-job cards), zero overflow`,
    planM.row1SideBySide && planM.row2SideBySide && !planM.over, JSON.stringify(planM));

  // 4) More / Settings room: 2-column bento grid, zero overflow
  await page.evaluate(() => document.querySelector('header.top button[aria-label="Settings"]')?.click());
  await page.waitForTimeout(320);
  const setM = await page.evaluate(() => {
    const pg = document.querySelector('section.page-settings.is-active');
    const cards = [...(pg?.querySelectorAll('.settings-grid > .card') ?? [])].map((el) => el.getBoundingClientRect());
    const twoAcross = cards.length >= 2 && Math.abs(cards[0].top - cards[1].top) < 8 && cards[1].left >= cards[0].right - 2;
    return { count: cards.length, twoAcross, over: document.documentElement.scrollWidth > document.documentElement.clientWidth };
  });
  ok(`${ltag} (o) More/Settings: 2-column landscape grid, zero overflow`,
    setM.twoAcross && !setM.over, JSON.stringify(setM));

  ok(`${ltag} (o) no page errors`, errors.length === 0, errors.join(' | '));
  await ctx.close();
}

/* ---------- Dial and Plain Rules on a resting, Plan-locked save ---------- */
{
  const ctx = await browser.newContext({ viewport: { width: 360, height: 640 }, isMobile: true, hasTouch: true, reducedMotion: 'reduce' });
  const now = Math.floor(Date.now() / 60000);
  const shiftStart = now - 15 * 60;
  const seed = {
    ...seedRecord('timeline'),
    segments: [
      { status: 'OFF', start: shiftStart - 600, end: shiftStart, createdAt: 1 },
      { status: 'D', start: shiftStart, end: shiftStart + 300, createdAt: 2 },
      { status: 'ON', start: shiftStart + 300, end: now - 60, createdAt: 3 },
    ],
    current: { status: 'OFF', since: now - 60, createdAt: 4 },
    planTrial: { firstRunAt: Date.now() - 31 * 86400000, runs: 10, unlocked: false },
  };
  await ctx.addInitScript((save) => {
    if (!localStorage.getItem('hos-sandbox-v1')) localStorage.setItem('hos-sandbox-v1', save);
  }, wrapDriverSeed(seed));
  const page = await ctx.newPage();
  const errors = [];
  page.on('pageerror', (e) => errors.push(String(e)));
  page.setDefaultTimeout(5000);
  try {
    await page.goto(ORIGIN + '/');
    const hero = page.locator('.page-now.is-active .hero');
    const dial = hero.locator('.dial .dial-track');
    const restLabel = hero.locator(':scope > .hero-label').filter({ hasText: 'You can drive again at' });
    await hero.waitFor();
    const dialSelected = hero.getByRole('button', { name: 'Dial', exact: true });
    ok('Dial while resting: cold launch shows the dial with an empty gauge even when Timeline was saved',
      (await dialSelected.getAttribute('aria-pressed')) === 'true' && await dial.isVisible()
      && (await hero.locator('.dial .hero-value').textContent()) === '0m'
      && await hero.locator('.dial-fill').count() === 0 && await restLabel.count() === 0);
    await hero.getByRole('button', { name: 'Timeline', exact: true }).click();
    ok('Timeline while resting: the rest card still shows its comeback time and timeline',
      await restLabel.isVisible() && await hero.locator('.taxis').isVisible() && await dial.count() === 0);
    await dialSelected.click();
    ok('Dial while resting: toggling back restores the gauge', await dial.isVisible() && await restLabel.count() === 0);

    // Production registers this worker over HTTPS. Localhost permits registering the same
    // worker on this HTTP test server, so the first reference visit can follow an offline reload.
    await page.evaluate(async () => {
      await navigator.serviceWorker.register('./sw.js');
      await navigator.serviceWorker.ready;
    });
    await page.waitForFunction(() => navigator.serviceWorker.controller !== null);
    await ctx.setOffline(true);
    await page.reload();
    const tabs = page.locator('nav.tabs');
    await tabs.getByRole('button', { name: 'Plan', exact: true }).click();
    const plan = page.locator('.page-plan.is-active');
    const lock = plan.locator('[data-price-status="locked"]');
    await lock.waitFor();
    const planEntry = plan.getByRole('button', { name: /^Plain Rules/ });
    ok('Plain Rules: listed among Plan tools with the trial exhausted and no lock marker',
      await lock.isVisible() && await planEntry.isVisible() && (await planEntry.getAttribute('data-price-locked')) === null);
    await planEntry.click();
    const rules = page.locator('.plan-room.is-active[data-plan-tool="plainrules"]');
    await rules.getByRole('heading', { name: 'Plain Rules', exact: true }).waitFor();
    await rules.getByRole('button', { name: 'Plan', exact: true }).click();
    await tabs.getByRole('button', { name: 'Now', exact: true }).click();
    await page.getByRole('button', { name: 'Plain Rules', exact: true }).click();
    await rules.getByRole('heading', { name: 'Browse by situation' }).waitFor();
    ok('Plain Rules: opens in one tap from Now after an offline reload with Plan locked',
      await rules.locator('.plain-rule').count() === 10 + newPlainRules.length
      && await rules.getByText('Plain-language guide, not legal advice. Your ELD and the official FMCSA rules govern.', { exact: true }).isVisible()
      && await rules.locator('[data-price-status="locked"]').count() === 0);

    const search = rules.getByRole('searchbox', { name: 'Search Plain Rules' });
    const titles = rules.locator('.plain-rule summary');
    await search.fill('  UnLaDeN  ');
    ok('Plain Rules: a keyword absent from the title and body finds Personal conveyance',
      (await titles.allTextContents()).join() === 'Personal conveyance'
      && !/unladen/i.test(await rules.locator('.plain-rule').textContent() ?? ''));
    await search.fill('head start');
    const bodyMatch = (await titles.allTextContents()).join() === 'Personal conveyance';
    await search.fill('the three clocks');
    ok('Plain Rules: search matches body text and titles',
      bodyMatch && (await titles.allTextContents()).join() === 'The three clocks: 11, 14, and 70');

    for (const { title, keyword } of newPlainRules) {
      await search.fill(keyword);
      const matches = await titles.allTextContents();
      const found = matches.length === 1 && matches[0] === title;
      ok(`Plain Rules: "${keyword}" finds only "${title}"`, found, matches.join(' | '));
      if (found) await titles.click();
      const entry = rules.locator('.plain-rule[open]');
      const sections = ['Short answer', 'How it works', 'Watch out', 'The rule'];
      const headings = (await entry.getByRole('heading').allTextContents()).slice(0, sections.length);
      const text = await Promise.all(sections.map(async (section) => {
        const paragraph = entry.locator(`h3:text-is("${section}") + p`);
        return await paragraph.isVisible() ? (await paragraph.innerText()).trim() : '';
      }));
      ok(`Plain Rules: all sections of "${title}" are readable offline with Plan locked`,
        found && headings.join('|') === sections.join('|') && text.every(Boolean)
        && /^49 CFR §§? \d/.test(text[3]));
    }

    await search.fill('split sleeper');
    await titles.getByText('Split sleeper: 8/2 and 7/3', { exact: true }).click();
    const opened = rules.locator('.plain-rule[open]');
    const headings = await opened.getByRole('heading').allTextContents();
    ok('Plain Rules: a locked, offline driver can read every section of the split entry in order',
      headings.join('|') === 'Short answer|How it works|Watch out|The rule|Try it'
      && await opened.getByText('Checked against the federal rules, Dec 2026.', { exact: true }).isVisible()
      && await opened.getByText('49 CFR § 395.1(g)(1)(i)(E), (ii)–(iii)', { exact: true }).isVisible()
      && await opened.getByText(/Seven in the sleeper and two off/).isVisible());
    await opened.getByRole('button', { name: 'Open Split Lab' }).click();
    const split = page.locator('.plan-room.is-active[data-plan-tool="split"]');
    await split.getByRole('heading', { name: 'Plan a sleeper split' }).waitFor();
    ok('Plain Rules: Try it opens the free Split Lab while offline', await split.locator('[data-price-status="locked"]').count() === 0);
    await split.getByRole('button', { name: 'Now', exact: true }).click();
    await page.getByRole('button', { name: 'Plain Rules', exact: true }).click();
    await rules.waitFor();
    await page.evaluate(() => history.back());
    await hero.waitFor();
    ok('Plain Rules: phone Back returns to the Now screen when opened from its book icon', await dial.isVisible());
    ok('Dial and Plain Rules: no page errors', errors.length === 0, errors.join(' | '));
  } catch (error) {
    ok('Dial and Plain Rules browser flow completes', false, String(error));
  } finally {
    await ctx.close();
  }
}

/* ---------- Plan Clean browser geometry (412x915 unlocked + 360x640 locked) ---------- */
for (const [W, H, locked] of [[412, 915, false], [360, 640, true]]) {
  const ctx = await browser.newContext({ viewport: { width: W, height: H }, isMobile: true, hasTouch: true, deviceScaleFactor: 2, serviceWorkers: 'block', reducedMotion: 'reduce' });
  const seed = {
    ...seedRecord('dial'),
    theme: 'night',
    firstRunSimple: false,
    planTrial: locked
      ? { firstRunAt: Date.now() - 31 * 86400000, runs: 10, unlocked: false }
      : { firstRunAt: Date.now() - 3 * 86400000, runs: 2, unlocked: true },
  };
  await ctx.addInitScript((save) => { localStorage.setItem('hos-sandbox-v1', save); }, wrapDriverSeed(seed));
  const page = await ctx.newPage();
  const errors = []; page.on('pageerror', (e) => errors.push(String(e)));
  try {
    await page.goto(ORIGIN + '/', { waitUntil: 'load' });
    await page.waitForSelector('#root *');
    await unlockSplashInBrowser(page);
    await page.evaluate(() => document.fonts && document.fonts.ready);
    await page.locator('nav.tabs button', { hasText: 'Plan' }).click();
    await page.waitForTimeout(350);
    const m = await page.evaluate(() => {
      const pg = document.querySelector('section.page-plan.is-active');
      const cap = pg?.querySelector('button.plan-capstone[data-myweek-entry="1"]');
      const groups = [...(pg?.querySelectorAll('.plan-group[data-plan-section]') ?? [])];
      const rows = [...(pg?.querySelectorAll('.plan-rack > button[data-plan-tool]') ?? [])];
      const capR = cap?.getBoundingClientRect();
      const firstGroupR = groups[0]?.getBoundingClientRect();
      const rowMetrics = rows.map((b) => {
        const r = b.getBoundingClientRect();
        const sub = b.querySelector('.plan-text .small');
        const subCs = sub ? getComputedStyle(sub) : null;
        return {
          tool: b.getAttribute('data-plan-tool'),
          locked: b.getAttribute('data-price-locked') === '1',
          h: Math.round(r.height),
          w: Math.round(r.width),
          clamped: subCs ? subCs.webkitLineClamp !== 'none' && subCs.webkitLineClamp !== '' && subCs.overflow === 'hidden' : false,
          overRight: r.right > document.documentElement.clientWidth + 1,
        };
      });
      const lockedCount = (pg?.querySelectorAll('[data-price-locked="1"]') ?? []).length;
      return {
        capAbove: !!capR && !!firstGroupR && capR.bottom <= firstGroupR.top + 1,
        groupIds: groups.map((g) => g.getAttribute('data-plan-section')),
        rowCount: rows.length,
        minRowH: rowMetrics.length ? Math.min(...rowMetrics.map((x) => x.h)) : 0,
        anyClamped: rowMetrics.some((x) => x.clamped),
        anyOverRight: rowMetrics.some((x) => x.overRight),
        lockedCount,
        freeUnlocked: ['split', 'legal', 'plainrules'].every((id) => !rowMetrics.find((x) => x.tool === id)?.locked),
        over: document.documentElement.scrollWidth > document.documentElement.clientWidth,
      };
    });
    const modeTag = locked ? `${W}x${H}/locked` : `${W}x${H}/unlocked`;
    const lockOk = locked ? (m.lockedCount === 11 && m.freeUnlocked) : m.lockedCount === 0;
    ok(`Plan Clean (${modeTag}): flagship My Week above 4 groups, 13 rows >=64px unclipped, gating & zero overflow`,
      m.capAbove
      && JSON.stringify(m.groupIds) === '["loads","clock","cycle","rules"]'
      && m.rowCount === 13
      && m.minRowH >= 64
      && !m.anyClamped
      && !m.anyOverRight
      && lockOk
      && !m.over
      && errors.length === 0,
      JSON.stringify({ m, errors }));
  } finally {
    await ctx.close();
  }
}

await browser.close(); server.close();
for (const r of res) console.log(`${r.pass ? 'PASS' : 'FAIL'} ${r.name}${r.pass ? '' : '  — ' + r.info}`);
const fails = res.filter((r) => !r.pass).length;
console.log(`\n${res.length - fails} pass, ${fails} fail`);
if (arg('--json')) writeFileSync(arg('--json'), JSON.stringify(report, null, 1));
console.log(fails ? 'LAYOUT FAIL' : 'LAYOUT OK');
process.exit(fails ? 1 : 0);
