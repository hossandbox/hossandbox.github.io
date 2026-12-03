import test from 'node:test';
import assert from 'node:assert/strict';
import { planTrip, planTripAll } from '../src/index.ts';
import type { Segment } from '../src/types.ts';

/** consumer-review-3 findings 1 and 3. Times are America/Chicago (CDT, UTC-5). */
const M = (iso: string) => Math.floor(new Date(iso).getTime() / 60000);
const CFG70 = { timeZone: 'America/Chicago', cycle: '70/8' as const };
const CFG60 = { timeZone: 'America/Chicago', cycle: '60/7' as const };

// --- finding 3: compare the recap wait against a 34-hour restart -----------------------------
// Reviewer's scenario: 60/7, 3000 mi at 40 mph, off duty until a 15:00 departure.
const now = M('2026-09-23T17:00:00Z'); // Sep 23 12:00 CDT
const history: Segment[] = [
  { status: 'OFF', start: M('2026-09-23T01:00:00Z'), end: M('2026-09-23T11:00:00Z') }, // 20:00→06:00 tomorrow's reset
  { status: 'D', start: M('2026-09-23T11:00:00Z'), end: now },                          // 06:00→12:00
];
const longHaul = () => planTripAll(history, {
  departure: M('2026-09-23T20:00:00Z'), distanceMiles: 3000, mph: 40, preTripMinutes: 0,
  config: CFG60, untilDeparture: { from: now, status: 'OFF', label: 'Off duty until departure' },
});

test('trip planner: a 34-hour restart is offered as an alternative to waiting for recap', () => {
  const all = longHaul();
  const recap = all.reset10.steps.find((s) => /recap/i.test(s.reason));
  const restart = all.restart34.steps.find((s) => /34-hour restart/i.test(s.reason));
  assert.ok(recap, 'the reset plan should wait for recap hours');
  assert.ok(restart, 'the restart plan should take a 34-hour restart instead');
  assert.equal(restart.segment.end - restart.segment.start, 34 * 60, 'a restart is a full 34 consecutive hours');
  assert.equal(recap.segment.end - recap.segment.start, 47 * 60, 'the reviewer measured a 47h recap wait');
  assert.equal(
    (recap.segment.end - recap.segment.start) - (restart.segment.end - restart.segment.start),
    13 * 60,
    'the restart saves the 13 hours the review flagged',
  );
  assert.ok(all.restart34.arrival < all.reset10.arrival, 'the restart arrives sooner');
  assert.equal(all.faster, 'restart34', 'the restart is the fastest option here');
});

test('trip planner: when the cycle is not the binding limit the restart plans match the reset', () => {
  const all = planTripAll(history, {
    departure: M('2026-09-23T20:00:00Z'), distanceMiles: 300, mph: 40, preTripMinutes: 0, config: CFG60,
    untilDeparture: { from: now, status: 'OFF', label: 'Off duty until departure' },
  });
  assert.equal(all.restart34.arrival, all.reset10.arrival, 'no cycle wait means the restart plans the same itinerary');
  assert.notEqual(all.faster, 'restart34', 'a restart that is never taken cannot be the winner');
});

// --- finding 1: a stop beyond the destination -------------------------------------------------
test('trip planner: a stop past the destination is reported, not silently dropped', () => {
  const p = planTrip(history, {
    departure: now, distanceMiles: 550, mph: 55, preTripMinutes: 0, config: CFG70,
    stops: [{ atMile: 2500, minutes: 120, status: 'ON', label: 'Receiver' }],
  });
  assert.ok(!p.steps.some((s) => s.reason === 'Receiver'), 'an unreachable stop is not in the itinerary');
  assert.ok(p.warnings.some((w) => /past the 550-mile destination/.test(w)), `expected a warning, got: ${JSON.stringify(p.warnings)}`);
});

test('trip planner: a stop exactly at the destination IS in the plan', () => {
  const p = planTrip(history, {
    departure: now, distanceMiles: 550, mph: 55, preTripMinutes: 0, config: CFG70,
    stops: [{ atMile: 550, minutes: 120, status: 'ON', label: 'Receiver' }],
  });
  assert.ok(p.steps.some((s) => s.reason === 'Receiver'), 'unloading on arrival is a real stop');
  assert.equal(p.warnings.length, 0, 'and it needs no warning');
});

// --- CARBONFIX Part B engine pins (B1/BUG-03, B2/BUG-07b, B3/BUG-07c, B4/BUG-02 mid-plan) ---

test('B1 (BUG-03): split strategy pairs pending short leg immediately when BREAK_30 fires <=30m before hour 14', () => {
  // History: 12h OFF, 2.5h ON, 3h OFF (pending short leg), 8h D -> break due with 30m window left, 3h drive left.
  // Starting 7h SB immediately satisfies both the 30m break and the 7/3 split: arrival +600m (vs +780m reset10).
  const T0 = M('2026-11-30T12:00:00Z');
  const hist3h: Segment[] = [
    { status: 'OFF', start: T0 - 720, end: T0 },
    { status: 'ON', start: T0, end: T0 + 150 },
    { status: 'OFF', start: T0 + 150, end: T0 + 330 },
    { status: 'D', start: T0 + 330, end: T0 + 810 },
  ];
  const dep = T0 + 810;
  const all3 = planTripAll(hist3h, { departure: dep, distanceMiles: 165, mph: 55, config: CFG70 });
  assert.equal(all3.split.feasible, true, 'split plan must be feasible with 0 violations');
  assert.equal(all3.split.arrival - dep, 600, '7/3 split must arrive at +600m (7h SB + 3h D), not +780m');
  assert.equal(all3.reset10.arrival - dep, 780, 'reset10 arrives at +780m');
  assert.equal(all3.faster, 'split', 'split must win over reset10');

  // 2h pending short leg with 30m window left -> 8h SB immediately + 3h D = +660m (vs +780m reset10).
  const hist2h: Segment[] = [
    { status: 'OFF', start: T0 - 720, end: T0 },
    { status: 'ON', start: T0, end: T0 + 210 },
    { status: 'OFF', start: T0 + 210, end: T0 + 330 },
    { status: 'D', start: T0 + 330, end: T0 + 810 },
  ];
  const all2 = planTripAll(hist2h, { departure: dep, distanceMiles: 165, mph: 55, config: CFG70 });
  assert.equal(all2.split.feasible, true, '8/2 split plan must be feasible with 0 violations');
  assert.equal(all2.split.arrival - dep, 660, '8/2 split must arrive at +660m (8h SB + 3h D)');
  assert.equal(all2.faster, 'split', '8/2 split must win over reset10');

  // Control: 3h short leg with 60m window left -> 30m break + 30m D + 7h SB + 2.5h D = +630m.
  const histCtrl: Segment[] = [
    { status: 'OFF', start: T0 - 720, end: T0 },
    { status: 'ON', start: T0, end: T0 + 120 },
    { status: 'OFF', start: T0 + 120, end: T0 + 300 },
    { status: 'D', start: T0 + 300, end: T0 + 780 },
  ];
  const depCtrl = T0 + 780;
  const allCtrl = planTripAll(histCtrl, { departure: depCtrl, distanceMiles: 165, mph: 55, config: CFG70 });
  assert.equal(allCtrl.split.feasible, true);
  assert.equal(allCtrl.split.arrival - depCtrl, 630);
  assert.equal(allCtrl.faster, 'split');
});

test('B2 (BUG-07b): two stops at the destination mile are both included (second stop not dropped)', () => {
  const T0 = M('2026-11-30T12:00:00Z');
  const hist: Segment[] = [{ status: 'OFF', start: T0 - 720, end: T0 }];
  const p = planTrip(hist, {
    departure: T0,
    distanceMiles: 110,
    mph: 55,
    config: CFG70,
    stops: [
      { atMile: 110, minutes: 60, status: 'ON', label: 'Receiver A' },
      { atMile: 110, minutes: 45, status: 'ON', label: 'Receiver B' },
    ],
  });
  assert.ok(p.steps.some((s) => s.reason === 'Receiver A'), 'first destination stop must be present');
  assert.ok(p.steps.some((s) => s.reason === 'Receiver B'), 'second destination stop must not be dropped');
  assert.equal(p.arrival - T0, 120 + 60 + 45, 'arrival must include drive + both destination stops');
  assert.equal(p.warnings.length, 0);
});

test('B3 (BUG-07c): bindingName uses effective Adverse/16h limits instead of hardcoded 11h/14h', () => {
  const T0 = M('2026-11-30T12:00:00Z');
  const hist: Segment[] = [
    { status: 'OFF', start: T0 - 720, end: T0 },
    { status: 'ON', start: T0, end: T0 + 120 },
    { status: 'OFF', start: T0 + 120, end: T0 + 300 },
  ];
  const p = planTrip(hist, {
    departure: T0 + 300,
    distanceMiles: 1000,
    mph: 55,
    config: { ...CFG70, adverseShifts: [T0] },
    restStrategy: 'split',
  });
  const reasons = p.steps.map((s) => s.reason);
  assert.ok(reasons.some((r) => r.includes('16-hour window')), `expected 16-hour window under Adverse, got: ${reasons.join(' | ')}`);
  assert.ok(reasons.some((r) => r.includes('13-hour driving limit')), `expected 13-hour driving limit under Adverse, got: ${reasons.join(' | ')}`);
  assert.ok(!reasons.some((r) => r.includes('14-hour window')), `must not print stale 14-hour window under Adverse: ${reasons.join(' | ')}`);
  assert.ok(!reasons.some((r) => r.includes('11-hour driving limit')), `must not print stale 11-hour driving limit under Adverse: ${reasons.join(' | ')}`);
});

test('B4 (BUG-02 mid-plan): shortHaul plan that crosses hour 14 on a split enforces 30-min break', () => {
  // Short-haul driver starts 06:00, works 9h ON, takes 3h OFF (pending short leg) -> dep at shift+12h (<=14h, still exempt).
  // Trip is 11h driving (605 mi): 2h before hour 14, then 7h SB pairs with the 3h OFF (crossing hour 14 on a split),
  // leaving 9h of driving still to do -> must insert a 30-min break at 8h of post-split driving.
  const T0 = M('2026-11-30T12:00:00Z');
  const hist: Segment[] = [
    { status: 'OFF', start: T0 - 720, end: T0 },
    { status: 'ON', start: T0, end: T0 + 540 },
    { status: 'OFF', start: T0 + 540, end: T0 + 720 },
  ];
  const dep = T0 + 720; // shift+12h (<=14h, short-haul still exempt at departure)
  const p = planTrip(hist, {
    departure: dep,
    distanceMiles: 605, // 11h total driving (2h before split + 9h after 7h SB split)
    mph: 55,
    config: { ...CFG70, shortHaul: true },
    restStrategy: 'split',
  });
  const breakSteps = p.steps.filter((s) => s.reason.includes('30-minute break'));
  assert.ok(breakSteps.length >= 1, `expected 30-minute break after crossing hour 14 on split, got: ${p.steps.map((s) => s.reason).join(' | ')}`);
  assert.equal(p.feasible, true);
});
