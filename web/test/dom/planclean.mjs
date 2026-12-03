// Plan Clean verification pins (PC1–PC5):
//   PC1: Exact entry uniqueness, flagship My Week above 4 driver-job sections, exact section ordering,
//        plain-language subtitles, and dynamic 70-hour / 60-hour cycle wording.
//   PC2: Every Plan entry (My Week + 12 .plan-item tools + Plain Rules = 14 entries) opens its exact
//        tool room and returns cleanly to Plan via Back.
//   PC3: Trial/lock gating parity — exact 11 gated entries carry data-price-locked="1", exact 3 free
//        entries (split, legal, plainrules) carry no lock attribute and open freely without lock card.
//   PC4: Active trial and unlocked states — zero lock markers, compact status line, live My Week pill
//        when unlocked, zero accidental trial run consumption on hub browse.
//   PC5: First-run simple Plan view preserved (3 starter tools + Show all planning tools + Plain Rules)
//        and expands cleanly into the full 4-section Plan hub.
import './domshim.mjs';

const rawSetTimeout = globalThis.setTimeout;
const BASE = Date.UTC(2026, 10, 15, 18, 0, 0);
const DAY = 86400000;
let Tms = BASE;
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
globalThis.__BUILD__ = 'planclean-test';
globalThis.requestAnimationFrame = (cb) => { cb(0); return 1; };
globalThis.cancelAnimationFrame = () => {};
globalThis.scrollTo = () => {};

const { render, h } = await import('preact');
const A = await import('../../src/app.tsx');
const S = await import('../../src/store.ts');
const { App, setIntroBypassForTest, setLaunchNotice } = A;
const { getState, setState, INITIAL_STATE, reloadVaultFromStorage } = S;

setIntroBypassForTest(true);
setLaunchNotice(false);
A.setDriverGateBypassForTest?.(true);

const sleep = (ms = 45) => new Promise((r) => rawSetTimeout(r, ms));
const root = document.createElement('div');
document.body.appendChild(root);

const all = (pred, scope = root) => {
  const out = [];
  const walk = (n) => { if (pred(n)) out.push(n); n.childNodes.forEach(walk); };
  walk(scope);
  return out;
};
const cls = (n) => n?.attributes?.class ?? '';
const has = (n, c) => cls(n).split(/\s+/).includes(c);
const fire = (node, type, extra = {}) => {
  for (const t of [type, type[0].toUpperCase() + type.slice(1)]) {
    const ev = { type: t, target: node, currentTarget: node, preventDefault() {}, stopPropagation() {}, ...extra };
    for (const f of node.listeners[t] ?? []) f.call(node, ev);
  }
};
const closeAllPlanners = () => {
  for (const name of ['MyWeek', 'Week', 'Rollout', 'Rescue', 'Stack', 'Motel', 'Legal', 'Flip', 'Miles']) {
    A['open' + name + 'Planner'](false);
  }
  A.openSheet(null);
};

const planPage = () => all((n) => n.localName === 'section' && has(n, 'page-plan'))[0];
const planRoom = () => all((n) => n.localName === 'section' && has(n, 'plan-room'))[0];

const nowMin = Math.floor(BASE / 60000);
const seed = async (extra = {}) => {
  render(null, root);
  closeAllPlanners();
  Tms = BASE;
  mem.clear();
  reloadVaultFromStorage();
  setState({
    ...INITIAL_STATE,
    tab: 'plan',
    nowOverride: nowMin,
    disclaimerAcked: true,
    tzChosen: true,
    historyAcknowledged: true,
    walkthroughDone: true,
    firstRunSimple: false,
    drivingView: false,
    speechAsked: true,
    alertsOn: false,
    speakAskOpen: false,
    segments: [
      { status: 'OFF', start: nowMin - 900, end: nowMin - 300, createdAt: 1 },
      { status: 'D', start: nowMin - 300, end: nowMin - 60, createdAt: 2 },
    ],
    current: { status: 'ON', since: nowMin - 60, createdAt: 3 },
    ...extra,
  });
  render(h(App, {}), root);
  await sleep(60);
};

const EXPECTED_GROUPS = [
  { id: 'loads', heading: 'Loads & trips', tools: ['load', 'rollout', 'trip', 'stack'] },
  { id: 'clock', heading: 'Splits & clock fixes', tools: ['split', 'rescue', 'motel', 'flip'] },
  { id: 'cycle', heading: 'Cycle & recaps', tools: ['recap', 'week', 'miles'] },
  { id: 'rules', heading: 'Rules & exceptions', tools: ['legal', 'plainrules'] },
];
const ALL_14_TOOLS = ['myweek', ...EXPECTED_GROUPS.flatMap((g) => g.tools)];
const FREE_TOOLS = new Set(['split', 'legal', 'plainrules']);
const GATED_TOOLS = ALL_14_TOOLS.filter((t) => !FREE_TOOLS.has(t));

const res = [];
const pin = async (name, fn) => {
  try {
    const out = await fn();
    res.push([out === true ? 'PASS' : 'FAIL', name, out === true ? '' : String(out)]);
  } catch (e) {
    res.push(['FAIL', name, 'threw: ' + (e && e.message ? e.message : String(e))]);
  }
};

/* ---- PC1: Exact entry uniqueness, flagship prominence, 4 driver-job sections, dynamic cycle subtitle ---- */
await pin('PC1. Plan hub renders flagship My Week above 4 driver-job sections with all 14 entries unique and dynamic cycle copy', async () => {
  await seed({ planTrial: { firstRunAt: BASE - 2 * DAY, runs: 1, unlocked: true } });
  const pg = planPage();
  const flat = all(() => true, pg);
  const capstone = all((n) => n.localName === 'button' && n.attributes?.['data-myweek-entry'] === '1', pg);
  const groupsWrap = all((n) => has(n, 'plan-groups'), pg)[0];
  const groups = all((n) => has(n, 'plan-group'), pg);

  if (capstone.length !== 1) return `capstone count=${capstone.length}`;
  if (!groupsWrap) return 'missing .plan-groups container';
  if (flat.indexOf(capstone[0]) >= flat.indexOf(groupsWrap)) return 'My Week must sit above .plan-groups';
  if (groups.length !== 4) return `group count=${groups.length}`;

  const seenTools = [];
  for (let i = 0; i < EXPECTED_GROUPS.length; i++) {
    const want = EXPECTED_GROUPS[i];
    const g = groups[i];
    const secId = g.attributes?.['data-plan-section'];
    const head = all((n) => n.localName === 'h2' && has(n, 'plan-section-head'), g)[0]?.textContent?.trim();
    const rack = all((n) => has(n, 'plan-rack'), g)[0];
    const rackId = rack?.attributes?.['data-plan-group'];
    const btns = all((n) => n.localName === 'button' && n.attributes?.['data-plan-tool'], rack);
    const tools = btns.map((b) => b.attributes['data-plan-tool']);
    if (secId !== want.id || rackId !== want.id || head !== want.heading) {
      return `group[${i}] mismatch: sec=${secId} rack=${rackId} head=${head}`;
    }
    if (JSON.stringify(tools) !== JSON.stringify(want.tools)) {
      return `group[${i}] tools=${JSON.stringify(tools)} want=${JSON.stringify(want.tools)}`;
    }
    for (const b of btns) {
      const title = all((n) => n.localName === 'b', b)[0]?.textContent?.trim() ?? '';
      const sub = all((n) => has(n, 'small'), b)[0]?.textContent?.trim() ?? '';
      if (!title || !sub) return `missing title/sub on ${b.attributes['data-plan-tool']}`;
    }
    seenTools.push(...tools);
  }

  // Exact uniqueness across the entire Plan page: 1 capstone + 12 .plan-item + 1 plainrules = 14 unique entries
  const allPlanItems = all((n) => n.localName === 'button' && has(n, 'plan-item'), pg);
  const allToolBtns = all((n) => n.localName === 'button' && n.attributes?.['data-plan-tool'], pg);
  const uniqueTools = new Set(allToolBtns.map((b) => b.attributes['data-plan-tool']));
  if (allPlanItems.length !== 12 || allToolBtns.length !== 13 || uniqueTools.size !== 13) {
    return `uniqueness failed: planItems=${allPlanItems.length} toolBtns=${allToolBtns.length} unique=${uniqueTools.size}`;
  }
  if (JSON.stringify(seenTools) !== JSON.stringify(EXPECTED_GROUPS.flatMap((g) => g.tools))) {
    return `tool order mismatch: ${JSON.stringify(seenTools)}`;
  }

  // Dynamic 70-hour vs 60-hour cycle subtitle on Hours coming back
  const recap70 = all((n) => n.localName === 'button' && n.attributes?.['data-plan-tool'] === 'recap', pg)[0]?.textContent ?? '';
  setState({ config: { ...getState().config, cycle: '60/7' } });
  await sleep(40);
  const recap60 = all((n) => n.localName === 'button' && n.attributes?.['data-plan-tool'] === 'recap', planPage())[0]?.textContent ?? '';
  if (!/70-hour/.test(recap70) || !/60-hour/.test(recap60)) {
    return `cycle subtitle failed: 70=${recap70} 60=${recap60}`;
  }

  return true;
});

/* ---- PC2: Every single entry (all 14) opens its exact tool and Back returns cleanly to Plan ---- */
await pin('PC2. Every Plan entry (My Week + 12 tools + Plain Rules) opens its exact tool room and Back returns to Plan', async () => {
  await seed({ planTrial: { firstRunAt: BASE - 2 * DAY, runs: 1, unlocked: true } });
  for (const toolId of ALL_14_TOOLS) {
    const pg = planPage();
    const btn = toolId === 'myweek'
      ? all((n) => n.localName === 'button' && n.attributes?.['data-myweek-entry'] === '1', pg)[0]
      : all((n) => n.localName === 'button' && n.attributes?.['data-plan-tool'] === toolId, pg)[0];
    if (!btn) return `missing hub button for ${toolId}`;
    fire(btn, 'click');
    await sleep(55);
    const rm = planRoom();
    if (!has(rm, 'is-active') || rm.attributes?.['data-plan-tool'] !== toolId) {
      return `${toolId} did not open: active=${has(rm, 'is-active')} tool=${rm?.attributes?.['data-plan-tool']}`;
    }
    const backBtn = all((n) => n.localName === 'button' && (has(n, 'back') || /Back to Plan/.test(n.attributes?.['aria-label'] || '')), rm)[0];
    if (!backBtn) return `${toolId} missing Back button`;
    fire(backBtn, 'click');
    await sleep(55);
    if (has(planRoom(), 'is-active') || getState().tab !== 'plan') {
      return `${toolId} Back failed: active=${has(planRoom(), 'is-active')} tab=${getState().tab}`;
    }
  }
  return true;
});

/* ---- PC3: Gating & lock treatment preservation ---- */
await pin('PC3. When locked, exact 11 gated entries show data-price-locked="1" and exact 3 free entries open freely without lock card', async () => {
  await seed({ planTrial: { firstRunAt: BASE - 31 * DAY, runs: 10, unlocked: false } });
  const pg = planPage();
  const lockCard = all((n) => n.attributes?.['data-price-status'] === 'locked', pg);
  if (lockCard.length !== 1) return `expected 1 locked PlanPriceStatus card on hub, got ${lockCard.length}`;

  for (const toolId of GATED_TOOLS) {
    const btn = toolId === 'myweek'
      ? all((n) => n.localName === 'button' && n.attributes?.['data-myweek-entry'] === '1', pg)[0]
      : all((n) => n.localName === 'button' && n.attributes?.['data-plan-tool'] === toolId, pg)[0];
    if (!btn || btn.attributes?.['data-price-locked'] !== '1') {
      return `gated tool ${toolId} missing data-price-locked="1"`;
    }
  }

  for (const freeId of FREE_TOOLS) {
    const btn = all((n) => n.localName === 'button' && n.attributes?.['data-plan-tool'] === freeId, planPage())[0];
    if (!btn) return `missing free tool ${freeId}`;
    if (btn.attributes?.['data-price-locked'] !== undefined) {
      return `free tool ${freeId} unexpectedly has data-price-locked=${btn.attributes['data-price-locked']}`;
    }
    fire(btn, 'click');
    await sleep(55);
    const rm = planRoom();
    const roomLocked = all((n) => n.attributes?.['data-price-status'] === 'locked', rm);
    if (!has(rm, 'is-active') || rm.attributes?.['data-plan-tool'] !== freeId || roomLocked.length > 0) {
      return `free tool ${freeId} blocked when locked: active=${has(rm, 'is-active')} locked=${roomLocked.length}`;
    }
    const backBtn = all((n) => n.localName === 'button' && has(n, 'back'), rm)[0];
    fire(backBtn, 'click');
    await sleep(55);
  }

  // Tapping a gated entry while locked still renders the locked PlanPriceStatus card inside the room
  const gatedBtn = all((n) => n.localName === 'button' && n.attributes?.['data-plan-tool'] === 'rollout', planPage())[0];
  fire(gatedBtn, 'click');
  await sleep(55);
  const rm = planRoom();
  const rmLocked = all((n) => n.attributes?.['data-price-status'] === 'locked', rm);
  if (rmLocked.length === 0) return 'gated tool rollout did not show locked screen';
  const backBtn = all((n) => n.localName === 'button' && has(n, 'back'), rm)[0];
  fire(backBtn, 'click');
  await sleep(55);
  return !has(planRoom(), 'is-active') || 'Back from locked gated tool did not return to Plan';
});

/* ---- PC4: Active trial & unlocked hub states ---- */
await pin('PC4. Active trial and unlocked states render zero lock markers, compact status line, and updated My Week copy without consuming trial runs', async () => {
  await seed({ planTrial: { firstRunAt: null, runs: 0, unlocked: false } });
  const pgTrial = planPage();
  const lockedOnTrial = all((n) => n.attributes?.['data-price-locked'] === '1', pgTrial);
  const trialLine = all((n) => n.attributes?.['data-price-status'] === 'trial', pgTrial)[0]?.textContent ?? '';
  if (lockedOnTrial.length !== 0) return `trial had ${lockedOnTrial.length} locked buttons`;
  if (!/Plan trial/.test(trialLine) || !/0 of 10/.test(trialLine)) return `unexpected trial line: ${trialLine}`;
  if (getState().planTrial.runs !== 0) return `hub browse consumed runs: ${getState().planTrial.runs}`;

  await seed({ planTrial: { firstRunAt: BASE - 5 * DAY, runs: 2, unlocked: true } });
  const pgUnl = planPage();
  const lockedOnUnl = all((n) => n.attributes?.['data-price-locked'] === '1', pgUnl);
  const unlLine = all((n) => n.attributes?.['data-price-status'] === 'unlocked', pgUnl)[0]?.textContent ?? '';
  const capstone = all((n) => n.localName === 'button' && n.attributes?.['data-myweek-entry'] === '1', pgUnl)[0];
  const pill = all((n) => has(n, 'plan-capstone-pill'), capstone)[0];
  if (lockedOnUnl.length !== 0) return `unlocked had ${lockedOnUnl.length} locked buttons`;
  if (!/Plan unlocked/.test(unlLine)) return `unexpected unlocked line: ${unlLine}`;
  if (!pill || pill.attributes?.hidden !== undefined || pill.textContent.trim() !== '1–5 loads') {
    return `unlocked My Week pill wrong: ${pill?.textContent} hidden=${pill?.attributes?.hidden}`;
  }
  if (!/Chain 1–5 loads and home time into one week plan\./.test(capstone.textContent)) {
    return `unexpected My Week default copy: ${capstone.textContent}`;
  }
  return true;
});

/* ---- PC5: First-run simple view preserved & expands cleanly to the 4-section hub ---- */
await pin('PC5. First-run simple Plan view keeps its 3 starter tools + Plain Rules and expands cleanly to the 4-section hub', async () => {
  await seed({
    segments: [],
    current: null,
    historyAcknowledged: false,
    firstRunSimple: true,
    planTrial: { firstRunAt: null, runs: 0, unlocked: false },
  });
  const pg = planPage();
  const simpleRack = all((n) => n.attributes?.['data-plan-simple'] === '1', pg)[0];
  if (!simpleRack) return 'missing data-plan-simple="1" rack';
  const starterTools = all((n) => n.localName === 'button' && n.attributes?.['data-plan-tool'], simpleRack).map((b) => b.attributes['data-plan-tool']);
  const showAllBtn = all((n) => n.localName === 'button' && n.attributes?.['data-plan-show-all'] === '1', pg)[0];
  const plainRules = all((n) => n.localName === 'button' && n.attributes?.['data-plan-tool'] === 'plainrules', pg)[0];
  if (JSON.stringify(starterTools) !== JSON.stringify(['load', 'split', 'recap']) || !showAllBtn || !plainRules) {
    return `simple view mismatch: starter=${JSON.stringify(starterTools)} showAll=${!!showAllBtn} rules=${!!plainRules}`;
  }
  fire(showAllBtn, 'click');
  await sleep(60);
  const groupsAfter = all((n) => has(n, 'plan-group'), planPage());
  return (groupsAfter.length === 4 && getState().firstRunSimple === false)
    || `expand failed: groups=${groupsAfter.length} firstRunSimple=${getState().firstRunSimple}`;
});

let fails = 0;
for (const [status, name, info] of res) {
  if (status !== 'PASS') fails++;
  console.log(`${status} ${name}${info ? ' — ' + info : ''}`);
}
console.log(`\nplanclean: ${res.length - fails}/${res.length} pins pass`);
process.exit(fails ? 1 : 0);
