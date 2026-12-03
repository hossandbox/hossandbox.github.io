import { planTrialStatus, sanitizePlanTrial, type PlanTrial } from './price.ts';
import { useEffect, useState } from 'preact/hooks';
import type { Segment, RulesConfig, DutyStatus, TripInput, TripPlan, TripStrategy, FullEvaluation, EvaluateOptions } from '../../engine/src/index.ts';
import { DEFAULT_CONFIG, normalize, carrierDayStart, nextCarrierDayStart, dayLabel, evaluate, minutesOf, LIMITS, planTrip, planTripAll, pruneHistory, driveAgainAt, TRIP_STRATEGIES } from '../../engine/src/index.ts';
import {
  type HashedSecret, type RecoveryItem,
  DEFAULT_DRIVER_NAME,
  sanitizeDriverName,
} from './drivers.ts';

/**
 * The live status. `createdAt` is the stamp() taken when it was tapped: overlap resolution treats the
 * live row as an entry made at that moment, so a correction typed later still wins, while a row typed
 * earlier (e.g. "off 08:00 → 22:00" before dispatch called) can no longer hide live driving
 * (stress-test round 2, §2.1).
 */
export interface OpenSegment { status: DutyStatus; since: number; note?: string; createdAt?: number }

/**
 * A day-close bookmark (patch 13): the driver tapped "End my day" and meant it. OFF duty is a
 * status; this is a deliberate close of the DAY — a label the history view prints on the day it
 * belongs to, and nothing more. `dayStart` is that carrier day (terminal zone, the same day
 * math as Recap/history) and `at` the tap moment, both epoch minutes. App-layer only: no rule
 * math reads a bookmark, ever.
 */
export interface DayClose { dayStart: number; at: number }

/** Optional tractor odometer reading captured when entering Drive status (landscape batch, additive). */
export interface ActiveDriveOdometer { odo: number; at: number }

/** Completed Drive leg odometer pair used to tune planning average speed (landscape batch, additive). */
export interface OdometerSample {
  startOdo: number;
  endOdo: number;
  miles: number;
  driveMinutes: number;
  recordedAt: number;
}

export const MAX_ODOMETER_SAMPLES = 20;
export const ODOMETER_MAX_VALUE = 9_999_999;

/**
 * Trip-tab scenario. Kept in the store (not component state) so switching tabs does not silently
 * throw away what the driver was comparing (consumer-review-2).
 */
export interface TripDraft {
  miles: number;
  pre: number;
  stopMile: number;
  stopMin: number;
  stopOff: boolean;
  /** datetime-local string; null follows the live clock */
  dep: string | null;
  /** status assumed between now and departure; 'CURRENT' = whatever the log says now */
  until: DutyStatus | 'CURRENT';
  /** which comparison is selected; null = whichever plan is fastest */
  view: 'reset10' | 'split' | 'restart34' | null;
}

export interface State {
  /** Additive Plan-only trial and single unlock; absent on legacy saves = fresh trial. */
  planTrial?: PlanTrial;
  /** Admitted Plan tool input fingerprints keyed by tool id (BUG-08: unchanged reopen skips re-charge). */
  admittedPlanRuns?: Record<string, string>;
  segments: Segment[];
  tentative: Segment[];
  current: OpenSegment | null;
  config: RulesConfig;
  mph: number;
  trip: TripDraft;
  /** Split Lab scenario — persisted so switching tabs does not rewrite the driver's plan. */
  split: SplitDraft;
  /** Recap "can I take this load?" scenario — same reason. */
  loadCheck: LoadCheckDraft;
  /** Master planner ("My Week") scenario: 1–5 upcoming loads, home-time target, and planning preferences. */
  weekPlan: WeekPlanDraft;
  /**
   * The driver has explicitly confirmed the record starts here. Until then the app keeps disclosing
   * that its picture of past duty is incomplete — tapping a status is a statement about NOW, not
   * about the days behind it.
   */
  historyAcknowledged: boolean;
  /** Log tab: show the normalized timeline instead of the entries as typed */
  logResolved: boolean;
  /** day (default, Lorico 2026-09-25 — he drives in daylight) or night; see applyTheme */
  theme: Theme;
  /**
   * The driver picked a theme by hand. Recorded so a later change of default can tell "chose night"
   * from "never touched it" — before this flag, a stored 'night' was ambiguous (round-3 item 2).
   */
  themeChosen: boolean;
  /** True once, if a legacy save (night was then the default) was moved to the new day default. */
  themeNotice: boolean;
  /**
   * Which main card Now shows (capstone C1, audit §2.6 — decision D2-A): the dial the app has
   * always had, or the Timeline (the four limits as lanes ending at their clock times, on one
   * axis). A display preference in the style of `theme`: it lives in the state object (no new
   * storage key) and is NOT exported. INITIAL_STATE says 'dial'; the first full-disclaimer
   * acknowledgement on a fresh device (no segments, no current status) flips it to 'timeline'
   * (decision C1-A, in app.tsx's acknowledgeDisclaimer), so new installs open on the Timeline
   * while existing installs keep the dial they learned. parseSaved guards it: anything that
   * is not the literal 'timeline' reads as 'dial' — the familiar surface is the careful side.
   */
  nowCard: 'dial' | 'timeline';
  /**
   * The one-time Timeline chip has been answered (capstone C1-A): an existing install on the
   * dial sees "New: your limits on a timeline — [Show me] [Keep the dial]" once, under the
   * hero; either tap — and the More → Planning switch — sets this, and it never shows again.
   * Counts only as a literal true, like disclaimerAcked: a save from before the field existed
   * reads as not asked, which is what puts the chip in front of existing installs exactly once.
   */
  nowCardAsked: boolean;
  /**
   * The driver has tapped "I understand" on the full startup disclaimer at least once (patch 7).
   * Later launches show the compact version instead; a save from before this flag existed has it
   * missing, which the merge reads as false — the full box shows once more, then compact.
   */
  disclaimerAcked: boolean;
  /**
   * When the record was seeded from the four ELD clocks (patch 8), else null. Informational —
   * the rows themselves carry the provenance (see ELD_SEED_NOTE); this just dates the seeding.
   * A save from before the field existed has it missing, which parseSaved reads as null.
   */
  seededAt: number | null;
  /**
   * Day-close bookmarks (patch 13), one per closed carrier day — the history view spans eight
   * days, so each closed day keeps its own closing time. Sanitised on load by
   * sanitizeDayCloses: a save from before the field existed, and a damaged list alike, read as
   * only their well-formed entries.
   */
  dayCloses: DayClose[];
  /**
   * The driver has confirmed the home terminal time zone. Until then the app is using the phone's
   * zone, which is wrong for a driver who installed while on the road — and a wrong zone silently
   * moves day boundaries and corrupts the recap. So it is asked for rather than assumed (round-3 item 3).
   */
  tzChosen: boolean;
  /**
   * The zone pair the driver has acknowledged on the collapsed two-zones line (patch 16,
   * decision D5-A): "device zone|terminal zone". While it differs from the pair in play the
   * line stands open; once it matches, the line stays one line. It re-opens on its own when
   * either zone changes, because it is the pair that is stored, not a bare yes.
   */
  zoneAck: string | null;
  /** simulated "now" for testing; null = wall clock */
  nowOverride: number | null;
  /**
   * Which screen is showing. 'now' is home (redesign, 2026-10-10); 'split', 'trip' and 'load' are the
   * planning screens; 'settings' is labelled "More". Navigation, not data: every
   * launch opens on 'now' (see parseSaved).
   */
  tab: 'now' | 'log' | 'plan' | 'split' | 'recap' | 'trip' | 'load' | 'settings' | 'history' | 'plainrules';
  /**
   * Where a planning screen's back button returns to: the screen the driver entered it from
   * (patch 7.1). 'load' is entered from Now (patch 7), from the Plan hub, and from Recap;
   * 'split' from the hub. Before this field the back buttons were hard-wired
   * to Plan, so a driver who came from Now landed on Plan instead (Lorico, on his Pixel, live
   * patch 7). Defaults to 'plan' — the behaviour before the field existed — and parseSaved takes
   * only the three real origins, so an old or damaged save behaves exactly as the app did before.
   */
  planReturn: 'now' | 'plan' | 'recap';
  /** Sound, vibration and notification alerts while driving (driver report 2026-10-06). Device setting: not exported. */
  alertsOn: boolean;
  /** Keep the screen on while the status is Driving, so a mounted phone keeps running its alerts. Device setting. */
  keepAwake: boolean;
  /** Show the full-screen driving view on Now while the status is Driving (redesign). Device setting. */
  drivingView: boolean;
  /**
   * "Dark driving screen at night" (patch 16, decision D1-A): between 19:00 and 07:00 on the
   * phone's own clock the driving view wears the night palette, whatever theme the rest of
   * the app is using. Device setting: not exported, like the other driving-view settings.
   */
  darkDriveAtNight: boolean;
  /**
   * "Speak driving alerts" (patch 17, M3 — decision D7-A): the driving alerts and the
   * status-tap confirmation are read aloud. Device setting: not exported. Unlike the other
   * device settings this one defaults OFF and may only ever be turned on by the driver's own
   * answer (the one-time question, or the Settings switch): D7-A is a consent gate, so a
   * save that predates the field, or a damaged one, never turns speech on by itself.
   */
  speakAlerts: boolean;
  /** The D7-A question has been asked and answered (either way). Asked once, never again. */
  speechAsked: boolean;
  /**
   * The D7-A question is on screen. Transient UI in the style of `tab`: parseSaved always
   * reads it back as closed, so a launch never reopens a question the driver walked away from.
   */
  speakAskOpen: boolean;
  /**
   * The driver's break buttons for the Log's add panel (driver report 2026-10-13: "I can't find a way to
   * add break"). A break is not a duty status: each button is a name, a length and the status the driver
   * actually logs it as. Device setting, like the alerts: not exported.
   */
  breakPresets: BreakPreset[];
  /** Epoch minute when the driver last completed an ELD drift check or ELD seed/OCR refresh (receptionfix, additive). */
  lastEldCheckAt?: number | null;
  /** Epoch minute when the driver last saved a JSON export (receptionfix, additive). */
  lastExportAt?: number | null;
  /** Epoch minute when the 30-day backup nudge in Settings was dismissed (receptionfix, additive). */
  exportNudgeDismissedAt?: number | null;
  /** One-time dismissal of the iOS Safari non-standalone home-screen reminder (receptionfix, additive). */
  iosInstallNoteDismissed?: boolean;
  /** Optional starting tractor odometer for the currently active Driving run (landscape batch, additive). */
  activeDriveOdo?: ActiveDriveOdometer | null;
  /** Completed Drive leg odometer pairs used to tune planning mileage calculations (landscape batch, additive). */
  odometerSamples?: OdometerSample[];
  /** Driver's planning mph in effect just before the first odometer calibration; restored on Reset odometer (landscape fix1, additive). */
  mphBeforeOdo?: number | null;
  /** First-run in-app walkthrough completed or skipped (landscape batch, additive). */
  walkthroughDone?: boolean;
  /** Simplified first-run home/plan view showing only clocks and three questions until expanded (landscape batch, additive). */
  firstRunSimple?: boolean;
}

const KEY = 'hos-sandbox-v1';
/** The save the current one replaced, kept by setState as the last-known-good copy (see loadSaved). */
const BACKUP_KEY = 'hos-sandbox-v1-backup';
/** The simulated clock's quarantine snapshot: the record as it stood when the simulated clock was set (patch 15; written by setState below, restored by useRealClock in app.tsx). */
export const SIM_KEY = 'hos-sandbox-v1-sim';
/** Active driver's pending undo snapshot key (same key as app.tsx's UNDO_KEY; zero new storage keys). */
const UNDO_STORAGE_KEY = 'hos-sandbox-undo-v1';
/** The browser's zone — what every `clock()` on screen renders in, which may differ from the terminal. */
export const deviceTz = Intl.DateTimeFormat().resolvedOptions().timeZone || 'America/Chicago';

export const DEFAULT_TRIP: TripDraft = {
  miles: 550, pre: 30, stopMile: 0, stopMin: 0, stopOff: false, dep: null, until: 'CURRENT', view: null,
};

/** Split Lab scenario. Kept in the store so a trip to the Log tab cannot rewrite the plan. */
export interface SplitDraft {
  b1: number; b1s: 'OFF' | 'SB';
  dwell: number;
  drive: number;
  b2: number; b2s: 'OFF' | 'SB';
}
export const DEFAULT_SPLIT: SplitDraft = { b1: 180, b1s: 'OFF', dwell: 30, drive: 300, b2: 420, b2s: 'SB' };

/** Recap "can I take this load?" scenario. */
/**
 * "Can I take this load?" (redesign 4/5: its own step-by-step screen under Plan). `leaveIn` is minutes
 * from now; until then the driver is on duty unless `waitOff` — unlogged waiting is never assumed to be
 * rest (consumer-review-2). `answered` = the steps were completed once, so the screen reopens on the
 * answer rather than the first question.
 */
/*
 * Capstone C3 (audit §3 M7, dispatch mode): `appt` is the receiver's appointment, an absolute
 * minute (epoch minutes); null or absent = "no appointment". It lives inside the existing load
 * draft (no new storage key), is sanitized like the other draft fields (a value that is not
 * null or a whole dateable minute falls back — on a damaged save, to none: the side that
 * claims nothing), and rides the export with the rest of `loadCheck`. Absent is a real state,
 * not a gap: a draft written before C3 has no key and must round-trip byte-identical (re-check
 * M8's import pin), so the key appears only once the driver answers the appointment question.
 */
export interface LoadCheckAnswers { miles: number; dwell: number; dwellOff: boolean; leaveIn: number; waitOff: boolean; appt?: number | null }
export interface LoadCheckDraft extends LoadCheckAnswers {
  answered: boolean;
  /** The published answers, retained while the driver edits the next submission. */
  admittedAnswers?: LoadCheckAnswers;
}
export const DEFAULT_LOADCHECK: LoadCheckDraft = { miles: 1200, dwell: 120, dwellOff: false, leaveIn: 0, waitOff: false, answered: false };

export function loadCheckAnswers({ answered, admittedAnswers, ...answers }: LoadCheckDraft): LoadCheckAnswers {
  return answers;
}

export function admittedLoadAnswers(draft: LoadCheckDraft): LoadCheckAnswers | null {
  return draft.answered ? draft.admittedAnswers ?? loadCheckAnswers(draft) : null;
}

export function sameLoadAnswers(a: LoadCheckAnswers, b: LoadCheckAnswers): boolean {
  return a.miles === b.miles && a.leaveIn === b.leaveIn && (!a.leaveIn || a.waitOff === b.waitOff)
    && (a.appt ?? null) === (b.appt ?? null) && a.dwell === b.dwell && a.dwellOff === b.dwellOff;
}

/** Maximum upcoming loads in My Week (compute & 3 AM readability guardrail). */
export const WEEK_MAX_LOADS = 5;

/** One upcoming load/run in My Week (G1 + G6). */
export interface WeekLoadDraft {
  id: string;
  label: string;
  distanceMode: 'miles' | 'hours';
  miles: number;
  driveMinutes: number;
  /** null = inherit state.mph */
  mph: number | null;
  hasAppt: boolean;
  /** YYYY-MM-DD in apptTimeZone (or home terminal zone when apptTimeZone is empty) */
  apptDate: string;
  /** HH:MM 24h in apptTimeZone */
  apptTime: string;
  /** IANA timezone of the facility; empty string = inherit config.timeZone */
  apptTimeZone: string;
  dockMinutes: number;
  dockOff: boolean;
  /** null = inherit weekPlan.defaultPreTripMinutes */
  preTripMinutes: number | null;
  /** null = inherit weekPlan.defaultBufferMinutes */
  bufferMinutes: number | null;
  /** Optional empty reposition miles before this load (G6, collapsed default 0). */
  deadheadMiles: number;
  /** Optional shipper/pickup dwell in minutes (G6, collapsed default 0). */
  pickupDwellMinutes: number;
  pickupDwellOff: boolean;
  /** Driver marked a past-due load done so it does not silently corrupt forward chaining. */
  done: boolean;
}

/** Home-time target in home-terminal wall time (G3). */
export interface WeekHomeTarget {
  /** YYYY-MM-DD in home-terminal time */
  date: string;
  /** HH:MM 24h in home-terminal time */
  time: string;
}

/** Master Week Planner ("My Week") persisted draft (G1, G3, G4, G6). */
export interface WeekPlanDraft {
  loads: WeekLoadDraft[];
  homeTarget: WeekHomeTarget | null;
  fillOpenNights: boolean;
  /** Usual nightly shift start, minutes from 00:00 home-terminal time (default 21:00 = 1260). */
  usualShiftStartMinutes: number;
  /** Usual nightly shift budget in minutes (default 9h 30m = 570). */
  usualShiftBudgetMinutes: number;
  /** Carrier/driver preference: allow 7/3 and 8/2 sleeper splits (G4). */
  allowSplits: boolean;
  defaultPreTripMinutes: number;
  defaultBufferMinutes: number;
  strategyView: 'recaps' | 'reset34';
}

export const WEEK_DISTANCE_MODES = ['miles', 'hours'] as const;
export const WEEK_STRATEGY_VIEWS = ['recaps', 'reset34'] as const;

export const DEFAULT_WEEK_LOAD: WeekLoadDraft = {
  id: 'load-1',
  label: '',
  distanceMode: 'miles',
  miles: 500,
  driveMinutes: 540,
  mph: null,
  hasAppt: false,
  apptDate: '',
  apptTime: '08:00',
  apptTimeZone: '',
  dockMinutes: 120,
  dockOff: false,
  preTripMinutes: null,
  bufferMinutes: null,
  deadheadMiles: 0,
  pickupDwellMinutes: 0,
  pickupDwellOff: false,
  done: false,
};

export const DEFAULT_WEEK_PLAN: WeekPlanDraft = {
  loads: [],
  homeTarget: null,
  fillOpenNights: true,
  usualShiftStartMinutes: 21 * 60,
  usualShiftBudgetMinutes: 570,
  allowSplits: true,
  defaultPreTripMinutes: 15,
  defaultBufferMinutes: 45,
  strategyView: 'recaps',
};

/** The state a fresh install starts from. Exported so the defaults are assertable, not folklore. */
/** One break button: what the driver calls it, how long it is, and how it is logged (never Driving or Sleeper). */
export interface BreakPreset { name: string; minutes: number; status: 'OFF' | 'ON' }
/** The federal one is the only default. A carrier's own breaks (a 20-minute paid break, a lunch) are the driver's to add. */
export const DEFAULT_BREAKS: BreakPreset[] = [{ name: '30-min break', minutes: 30, status: 'OFF' }];
export const MAX_BREAKS = 6;
/**
 * Break buttons read from storage or typed in Settings, made safe: a name of 1–24 characters, 5–240
 * minutes in steps of 5, Off or On only, at most six. Anything else is dropped, never guessed at.
 */
export function sanitizeBreaks(d: unknown): BreakPreset[] {
  if (!Array.isArray(d)) return DEFAULT_BREAKS.map((b) => ({ ...b }));
  const out: BreakPreset[] = [];
  for (const x of d) {
    if (out.length >= MAX_BREAKS || !x || typeof x !== 'object') continue;
    const r = x as Record<string, unknown>;
    const name = typeof r.name === 'string' ? r.name.trim().slice(0, 24) : '';
    const m = Number(r.minutes);
    if (!name || !Number.isFinite(m) || (r.status !== 'OFF' && r.status !== 'ON')) continue;
    out.push({ name, minutes: Math.min(240, Math.max(5, Math.round(m / 5) * 5)), status: r.status });
  }
  return out;
}
/** A logged row's note for a break: the name travels with the row, so renaming a button never relabels history. */
export const BREAK_NOTE = 'break:';
export const breakNote = (name: string) => `${BREAK_NOTE}${name}`;

export const INITIAL_STATE: State = {
  segments: [], tentative: [], current: null,
  config: { ...DEFAULT_CONFIG, timeZone: deviceTz },
  mph: 55, trip: { ...DEFAULT_TRIP }, split: { ...DEFAULT_SPLIT }, loadCheck: { ...DEFAULT_LOADCHECK }, weekPlan: { ...DEFAULT_WEEK_PLAN, loads: [] },
  historyAcknowledged: false, logResolved: false, theme: 'day', themeChosen: false, themeNotice: false,
  nowCard: 'dial', nowCardAsked: false,
  disclaimerAcked: false, seededAt: null, dayCloses: [],
  tzChosen: false, zoneAck: null, nowOverride: null, tab: 'now', planReturn: 'plan', alertsOn: true, keepAwake: true, drivingView: true, darkDriveAtNight: true, speakAlerts: false, speechAsked: false, speakAskOpen: false,
  breakPresets: DEFAULT_BREAKS.map((b) => ({ ...b })),
  lastEldCheckAt: null, lastExportAt: null, exportNudgeDismissedAt: null, iosInstallNoteDismissed: false,
  activeDriveOdo: null, odometerSamples: [], mphBeforeOdo: null, walkthroughDone: false, firstRunSimple: false,
  admittedPlanRuns: undefined,
};

/**
 * A config the engine can run on. An invalid zone makes Intl.DateTimeFormat throw inside evaluate(),
 * and once saved it blanked the app on every launch (bug report C2), so anything read from storage or
 * an imported file passes through here: bad fields fall back to the device zone / defaults.
 */
export function sanitizeConfig(c: Partial<RulesConfig> | null | undefined, fallback: RulesConfig = INITIAL_STATE.config): RulesConfig {
  const cfg = { ...fallback, ...(c && typeof c === 'object' ? c : {}) };
  if (typeof cfg.timeZone !== 'string' || !isValidTimeZone(cfg.timeZone)) cfg.timeZone = isValidTimeZone(fallback.timeZone) ? fallback.timeZone : deviceTz;
  if (!Number.isInteger(cfg.dayStartHour) || cfg.dayStartHour < 0 || cfg.dayStartHour > 23) cfg.dayStartHour = 0;
  if (typeof cfg.dayStartMinute !== 'number' || !Number.isInteger(cfg.dayStartMinute) || cfg.dayStartMinute < 0 || cfg.dayStartMinute > 59) cfg.dayStartMinute = 0;
  if (cfg.cycle !== '60/7' && cfg.cycle !== '70/8') cfg.cycle = '70/8';
  const nums = (v: unknown) => (Array.isArray(v) ? [...new Set(v.filter((x): x is number => Number.isFinite(x)))] : []);
  const adverse = nums(cfg.adverseShifts);
  const adverseSet = new Set(adverse);
  // F-01 / BUG-07a: Adverse Driving (§395.1(b)(1)) and 16-Hour Big Day (§395.1(o)) never stack on the
  // same shift — if a key sits in both lists, drop it from sixteenHourShifts (mirrors toggleException).
  cfg.adverseShifts = adverse;
  cfg.sixteenHourShifts = nums(cfg.sixteenHourShifts).filter((k) => !adverseSet.has(k));
  cfg.shortHaul = !!cfg.shortHaul;
  return cfg;
}

/**
 * The farthest a timestamp may sit from the epoch and still be a date. The engine turns
 * minutes into Dates, and a finite-but-undateable value (1e12 minutes is the year 1.9M)
 * throws "Invalid time value" from deep inside it — so on every path that reads stored or
 * imported data, a timestamp outside the Date range is rejected like a non-finite one
 * (break-test #8). The JavaScript Date range is ±8.64e15 ms = ±1.44e11 minutes. Spelled
 * out as a plain function here because usableSave runs at module load, before the helpers
 * further down exist.
 */
export const MAX_DATE_MIN = 144_000_000_000;
/**
 * The bound dateable actually accepts: the raw Date limit minus a 400-day margin. The
 * engine needs headroom PAST every timestamp it is handed — carrier-day and window
 * arithmetic reach days beyond the value — and a timestamp at the limit itself, though
 * a perfectly good Date, still froze every tab (break-test #8, the boundary probed
 * after the first fix round). 400 days is far beyond the ~8 days that arithmetic can
 * reach, and far inside any timestamp a real record can hold.
 */
const DATEABLE_MAX = MAX_DATE_MIN - 400 * 1440;
export function dateable(v: unknown): v is number {
  return typeof v === 'number' && Number.isFinite(v) && Math.abs(v) <= DATEABLE_MAX;
}

/** A row with its note dropped when the note is not a string (see parseSaved, break-test #7). */
function fixNoteRow(r: Segment): Segment {
  return r && r.note !== undefined && typeof r.note !== 'string' ? { ...r, note: undefined } : r;
}

/*
 * The draft sanitizers' small helpers, defined up here rather than beside them (patch 15):
 * parseSaved now runs the same sanitizers the import path applies, and parseSaved runs at
 * module load — long before the sanitizers' own home further down — so everything they
 * touch has to exist this early. They are pure and depend on nothing else in the module.
 */
const isObj = (x: unknown): x is Record<string, unknown> => typeof x === 'object' && x !== null && !Array.isArray(x);
const numIn = (v: unknown, lo: number, hi: number, fallback: number): number =>
  (typeof v === 'number' && Number.isFinite(v) ? Math.min(hi, Math.max(lo, v)) : fallback);
const boolAt = (v: unknown, fallback: boolean): boolean => (typeof v === 'boolean' ? v : fallback);
const oneOf = <T extends string>(v: unknown, allowed: readonly T[], fallback: T): T =>
  (typeof v === 'string' && (allowed as readonly string[]).includes(v) ? (v as T) : fallback);
/** Bookmarks are labels, not records: keep enough for the history window and then some. (Declared
 *  up here beside the helpers above for the same reason: sanitizeDayCloses reads it on the
 *  module-load path, loadSaved → parseSaved, so it must be initialised before that runs.) */
export const MAX_DAY_CLOSES = 40;

export function sanitizeActiveDriveOdo(raw: unknown): ActiveDriveOdometer | null {
  if (!isObj(raw)) return null;
  const odo = raw.odo;
  const at = raw.at;
  if (typeof odo !== 'number' || !Number.isFinite(odo) || odo < 0 || odo > ODOMETER_MAX_VALUE) return null;
  if (!dateable(at)) return null;
  return { odo: Math.round(odo * 10) / 10, at };
}

export function sanitizeOdometerSamples(raw: unknown): OdometerSample[] {
  if (!Array.isArray(raw)) return [];
  const out: OdometerSample[] = [];
  for (const x of raw) {
    if (!isObj(x)) continue;
    const startOdo = x.startOdo;
    const endOdo = x.endOdo;
    const driveMinutes = x.driveMinutes;
    const recordedAt = x.recordedAt;
    if (typeof startOdo !== 'number' || !Number.isFinite(startOdo) || startOdo < 0 || startOdo > ODOMETER_MAX_VALUE) continue;
    if (typeof endOdo !== 'number' || !Number.isFinite(endOdo) || endOdo <= startOdo || endOdo > ODOMETER_MAX_VALUE) continue;
    if (typeof driveMinutes !== 'number' || !Number.isFinite(driveMinutes) || driveMinutes < 1 || driveMinutes > 1440) continue;
    if (!dateable(recordedAt)) continue;
    const miles = Math.round((endOdo - startOdo) * 10) / 10;
    if (miles <= 0) continue;
    out.push({
      startOdo: Math.round(startOdo * 10) / 10,
      endOdo: Math.round(endOdo * 10) / 10,
      miles,
      driveMinutes: Math.round(driveMinutes),
      recordedAt,
    });
  }
  return out.slice(-MAX_ODOMETER_SAMPLES);
}

/** Validate a plain numeric tractor mileage reading (whole miles or tenths). */
export function parseOdometerInput(raw: string): { ok: true; value: number } | { ok: false; error: string } {
  const cleaned = raw.replace(/,/g, '').trim();
  if (!cleaned) return { ok: false, error: 'Enter your tractor odometer reading, or tap Skip.' };
  if (!/^\d+(\.\d{1})?$/.test(cleaned)) {
    return { ok: false, error: 'Use plain numbers for tractor mileage (like 412350), or tap Skip.' };
  }
  const value = Number(cleaned);
  if (!Number.isFinite(value) || value < 0 || value > ODOMETER_MAX_VALUE) {
    return { ok: false, error: 'Enter a tractor mileage reading between 0 and 9,999,999, or tap Skip.' };
  }
  return { ok: true, value };
}

/** Derive tuned real average speed from recorded Drive-leg odometer pairs. */
export function calibratedMphFromOdometer(
  samples: readonly OdometerSample[] | undefined,
): { mph: number; planningMph: number; totalMiles: number; totalMinutes: number; count: number } | null {
  if (!Array.isArray(samples) || samples.length === 0) return null;
  let totalMiles = 0;
  let totalMinutes = 0;
  let count = 0;
  for (const s of samples) {
    if (!s || !Number.isFinite(s.miles) || !Number.isFinite(s.driveMinutes) || s.miles <= 0 || s.driveMinutes < 1) continue;
    totalMiles += s.miles;
    totalMinutes += s.driveMinutes;
    count++;
  }
  if (count === 0 || totalMinutes <= 0) return null;
  const raw = (totalMiles / totalMinutes) * 60;
  const mph = Math.round(Math.min(75, Math.max(25, raw)));
  const planningMph = Math.round(Math.min(70, Math.max(40, raw)));
  return {
    mph,
    planningMph,
    totalMiles: Math.round(totalMiles * 10) / 10,
    totalMinutes: Math.round(totalMinutes),
    count,
  };
}

export const ODOMETER_MIN_RAW_MPH = 10;
export const ODOMETER_MAX_RAW_MPH = 80;

/** Record a completed Drive start/end odometer pair and tune planning speed. */
export function recordOdometerPair(
  cur: State,
  startOdo: number,
  endOdo: number,
  driveMinutes: number,
  recordedAt: number,
): { ok: true; patch: Partial<State>; sample: OdometerSample; cal: NonNullable<ReturnType<typeof calibratedMphFromOdometer>>; manualMphKept: boolean } | { ok: false; error: string } {
  if (!Number.isFinite(startOdo) || !Number.isFinite(endOdo) || endOdo <= startOdo) {
    return { ok: false, error: `Ending mileage must be higher than your starting reading (${Math.round(startOdo).toLocaleString()} mi).` };
  }
  if (!Number.isFinite(driveMinutes) || driveMinutes < 1) {
    return { ok: false, error: 'Drive was under 1 minute, so pace was not updated.' };
  }
  const miles = Math.round((endOdo - startOdo) * 10) / 10;
  const rawMph = (miles / driveMinutes) * 60;
  if (rawMph < ODOMETER_MIN_RAW_MPH || rawMph > ODOMETER_MAX_RAW_MPH) {
    return { ok: false, error: `Those readings (${miles.toLocaleString()} mi in ${Math.round(driveMinutes)} min, ~${Math.round(rawMph)} mph) look off and were not used — check the number or tap Skip.` };
  }
  const sample: OdometerSample = {
    startOdo: Math.round(startOdo * 10) / 10,
    endOdo: Math.round(endOdo * 10) / 10,
    miles,
    driveMinutes: Math.round(driveMinutes),
    recordedAt,
  };
  const prevCal = calibratedMphFromOdometer(cur.odometerSamples);
  const nextSamples = [...(cur.odometerSamples ?? []), sample].slice(-MAX_ODOMETER_SAMPLES);
  const cal = calibratedMphFromOdometer(nextSamples)!;
  // Manual-wins rule: if samples already existed and the driver moved Settings mph away from the
  // last calibrated speed, keep recording samples without overwriting their manual mph.
  const manualMphKept = prevCal !== null && cur.mph !== prevCal.planningMph;
  const patch: Partial<State> = {
    activeDriveOdo: null,
    odometerSamples: nextSamples,
    ...(prevCal === null ? { mphBeforeOdo: cur.mph } : {}),
    ...(manualMphKept ? {} : { mph: cal.planningMph }),
  };
  return {
    ok: true,
    patch,
    sample,
    cal,
    manualMphKept,
  };
}

export const SPLIT_MS = ['OFF', 'SB'] as const;
export const TRIP_UNTILS = ['OFF', 'SB', 'D', 'ON', 'CURRENT'] as const;
export const TRIP_VIEWS = ['reset10', 'split', 'restart34'] as const;

/**
 * Could this string be a save at all? parseSaved merges whatever JSON it is given, so a save that
 * parses but whose record lists are the wrong shape (a string where the segments belong) would flow
 * straight into the state and blank the app on every render, not just on load. Only a plain object
 * whose lists — when present — are lists of real rows, and whose live segment — when present — is
 * a real one, counts as usable.
 */
function usableSave(raw: string | null): raw is string {
  if (!raw) return false;
  try {
    const s: unknown = JSON.parse(raw);
    if (!s || typeof s !== 'object' || Array.isArray(s)) return false;
    const o = s as Record<string, unknown>;
    if (o.segments !== undefined && !Array.isArray(o.segments)) return false;
    if (o.tentative !== undefined && !Array.isArray(o.tentative)) return false;
    // The rows inside the lists get the same check rowProblem gives an imported file's entries:
    // each must be an object with a known duty status, finite start/end, and an end after its
    // start. parseSaved does not sanitize rows on the load path either, so without this a save
    // whose only defect is one malformed row counts as usable: the row flows straight into the
    // state, and setState rotates the save into the backup slot, evicting a genuinely good copy.
    // The optional fields (note, tentative, createdAt) are deliberately NOT checked — the import
    // path does not check them, and the rows the app itself writes carry them in varying
    // combinations. The statuses are spelled out here for the same reason as `current` below:
    // this runs at module load, before rowProblem and the STATUSES set further down exist.
    const rowOk = (x: unknown): boolean => {
      if (!x || typeof x !== 'object') return false;
      const r = x as Record<string, unknown>;
      if (r.status !== 'OFF' && r.status !== 'SB' && r.status !== 'D' && r.status !== 'ON') return false;
      if (!dateable(r.start) || !dateable(r.end)) return false;
      if ((r.end as number) <= (r.start as number)) return false;
      return true;
    };
    if (Array.isArray(o.segments) && !o.segments.every(rowOk)) return false;
    if (Array.isArray(o.tentative) && !o.tentative.every(rowOk)) return false;
    // The live segment gets the same check importProblem gives an imported file: present-and-not-null
    // means an object with a known duty status and a finite start. Nothing else sanitizes `current`
    // on the load path, so without this a save whose ONLY defect is a malformed one counts as usable:
    // it renders as a nonsense status row, and worse, setState rotates it into the backup slot,
    // evicting a genuinely good copy (Claudia's catch reviewing patch 5). The statuses are spelled
    // out here because this runs at module load, before the STATUSES set further down exists.
    if (o.current !== undefined && o.current !== null) {
      const c = o.current as Record<string, unknown>;
      if (typeof c !== 'object' || Array.isArray(c)) return false;
      if (c.status !== 'OFF' && c.status !== 'SB' && c.status !== 'D' && c.status !== 'ON') return false;
      if (!dateable(c.since)) return false;
    }
    return true;
  } catch { return false; }
}

/**
 * What a launch reads: the current save — or, when it is damaged (unparseable, or the wrong shape),
 * the last-known-good copy setState kept, so one bad write cannot blank the app or cost the driver
 * his record. Exported so tests can exercise it without a reload, like parseSaved.
 */
export function loadSaved(): State {
  try {
    const raw = localStorage.getItem(KEY);
    if (usableSave(raw)) return parseSaved(raw);
    const bak = localStorage.getItem(BACKUP_KEY);
    if (usableSave(bak)) return parseSaved(bak);
    // Neither slot is usable: start clean rather than parse a save usableSave has just
    // rejected — the merge would flow its wrong-shaped fields (a tally-shaped "segments",
    // say) straight into the state, and no path ever re-checks the shape, so the driver
    // lands on a recovery card no offered fix can clear (break-test #9).
    return INITIAL_STATE;
  } catch { return INITIAL_STATE; }
}

/** What load() does with the saved string (exported so tests can exercise it without a reload). */
export function parseSaved(raw: string | null): State {
  try {
    if (!raw) return INITIAL_STATE;
    const parsed = JSON.parse(raw);
    return parseSavedObj(parsed);
  } catch { return INITIAL_STATE; }
}

/** Pure sanitizer for an already-parsed state object; strips the `__drivers` vault envelope so State stays clean. */
function parseSavedObj(rawObj: unknown): State {
  try {
    if (!rawObj || typeof rawObj !== 'object' || Array.isArray(rawObj)) return INITIAL_STATE;
    const rawRec = rawObj as Record<string, unknown>;
    const s: Record<string, unknown> = '__drivers' in rawRec ? (() => { const c = { ...rawRec }; delete c.__drivers; return c; })() : rawRec;
    const cfgRaw = isObj(s.config) ? (s.config as Partial<RulesConfig>) : undefined;
    const merged: State = { ...INITIAL_STATE, ...(s as Partial<State>),
      config: sanitizeConfig(cfgRaw),
      ...(s.planTrial === undefined ? {} : { planTrial: sanitizePlanTrial(s.planTrial) }),
      ...(isObj(s.admittedPlanRuns)
        ? (() => {
            const clean: Record<string, string> = {};
            for (const [k, v] of Object.entries(s.admittedPlanRuns as Record<string, unknown>)) {
              if (typeof k === 'string' && typeof v === 'string') clean[k] = v;
            }
            return Object.keys(clean).length ? { admittedPlanRuns: clean } : { admittedPlanRuns: undefined };
          })()
        : { admittedPlanRuns: undefined }),
      // The drafts go through the same sanitizers the import path applies (applyImportedState):
      // this merge used to spread them raw, so a damaged save could hang the Split tab on a
      // 1e9-minute draft or print "Range NaN mi" from a string mph (break-test #6).
      trip: sanitizeTrip(s.trip, INITIAL_STATE.trip),
      split: sanitizeSplit(s.split, INITIAL_STATE.split),
      loadCheck: sanitizeLoadCheck(s.loadCheck, INITIAL_STATE.loadCheck),
      weekPlan: sanitizeWeekPlan(s.weekPlan, INITIAL_STATE.weekPlan),
      // a save from before break buttons has none: it gets the default; a damaged list is cleaned, not trusted
      breakPresets: s.breakPresets === undefined ? DEFAULT_BREAKS.map((b) => ({ ...b })) : sanitizeBreaks(s.breakPresets) };
    // A saved zone the engine cannot use was replaced by sanitizeConfig. Replacing it silently would move
    // every day boundary without a word, so ask again through the first-run zone prompt instead.
    if (typeof cfgRaw?.timeZone === 'string' && cfgRaw.timeZone !== merged.config.timeZone) merged.tzChosen = false;
    // Every launch opens on Now: the screen a driver opens the app for. The last tab is navigation, not
    // data, and reopening into a half-finished planning screen hides the clocks (redesign, 2026-10-10).
    merged.tab = 'now';
    // The planning screens' back target counts only as one of the three real origins: a save from
    // before the field existed (missing) and a damaged one (anything else) both read as 'plan',
    // which is where those buttons went before the field existed.
    if (s.planReturn !== 'now' && s.planReturn !== 'plan' && s.planReturn !== 'recap') merged.planReturn = 'plan';
    // Legacy save: night was the DEFAULT when it was written, so a stored 'night' far more often means
    // "never touched it" than "chose night" — and `themeChosen` did not exist yet to tell them apart
    // (round-3 item 2). Move it to the new day default once, and raise a notice rather than rewriting
    // the driver's screen in silence.
    if (!('themeChosen' in s) && merged.theme === 'night') {
      merged.theme = 'day';
      merged.themeNotice = true;
    }
    if (merged.theme !== 'day' && merged.theme !== 'night' && merged.theme !== 'winddown') {
      merged.theme = 'day';
    }
    // The compact disclaimer is earned by one tap on the full box, so the flag counts only as a
    // literal true: a save from before patch 7 (missing) and a damaged one (anything else) both
    // read as not acknowledged, and the full box shows once more.
    if (s.disclaimerAcked !== true) merged.disclaimerAcked = false;
    // The Now main card (capstone C1-A): only the literal 'timeline' counts. A save from
    // before the field existed (missing) and a damaged one (anything else) both read as
    // 'dial' — the surface every existing driver already knows is the careful default. A
    // save so damaged that it falls back to INITIAL_STATE is treated as a fresh device at
    // the next acknowledgement (HANDOFF-C1 judgment call 10). The
    // one-time chip's flag counts only as a literal true, like disclaimerAcked above.
    if (s.nowCard !== 'timeline') merged.nowCard = 'dial';
    if (s.nowCardAsked !== true) merged.nowCardAsked = false;
    // The dark-driving-screen switch (patch 16) counts only as a literal boolean: a save from
    // before the field existed (missing) and a damaged one (anything else) both read as the
    // default, on.
    if (typeof s.darkDriveAtNight !== 'boolean') merged.darkDriveAtNight = true;
    // Spoken alerts (patch 17, D7-A) invert that rule on purpose: speech counts only as a
    // literal boolean the driver's own answer wrote, and anything else — a save from before
    // the field existed, or a damaged one — reads as NOT asked and NOT on. A default-on
    // repair here would put words in the driver's cab that he never agreed to.
    if (typeof s.speakAlerts !== 'boolean') merged.speakAlerts = false;
    if (typeof s.speechAsked !== 'boolean') merged.speechAsked = false;
    // Consent is the pair (Verify-17 F2): an un-asked device is never "on", however the
    // toggle field was damaged — otherwise Settings would show the switch ON for a device
    // that stays silent and asks again.
    if (merged.speechAsked !== true) merged.speakAlerts = false;
    // The spoken-alerts question is a moment, not a state: a launch never reopens it.
    merged.speakAskOpen = false;
    // The two-zones acknowledgement (patch 16) is the zone pair it was given for; anything
    // that is not that string reads as never given, so the line stands open and asks again.
    if (typeof s.zoneAck !== 'string') merged.zoneAck = null;
    // The ELD seed stamp counts only as a real minute: a save from before patch 8 (missing) and
    // a damaged one (anything else) both read as never seeded.
    if (typeof s.seededAt !== 'number' || !Number.isFinite(s.seededAt)) merged.seededAt = null;
    // Additive receptionfix stamps: absent/invalid always fall back to null / false (today's behavior).
    merged.lastEldCheckAt = typeof s.lastEldCheckAt === 'number' && Number.isFinite(s.lastEldCheckAt) && dateable(s.lastEldCheckAt) ? s.lastEldCheckAt : null;
    merged.lastExportAt = typeof s.lastExportAt === 'number' && Number.isFinite(s.lastExportAt) && dateable(s.lastExportAt) ? s.lastExportAt : null;
    merged.exportNudgeDismissedAt = typeof s.exportNudgeDismissedAt === 'number' && Number.isFinite(s.exportNudgeDismissedAt) && dateable(s.exportNudgeDismissedAt) ? s.exportNudgeDismissedAt : null;
    merged.iosInstallNoteDismissed = s.iosInstallNoteDismissed === true;
    // Additive landscape-batch odometer & first-run walkthrough fields: absent/invalid always fall back cleanly.
    merged.activeDriveOdo = sanitizeActiveDriveOdo(s.activeDriveOdo);
    merged.odometerSamples = sanitizeOdometerSamples(s.odometerSamples);
    merged.mphBeforeOdo = typeof s.mphBeforeOdo === 'number' && Number.isFinite(s.mphBeforeOdo)
      ? Math.min(100, Math.max(5, s.mphBeforeOdo))
      : null;
    // Existing pre-walkthrough saves that already acknowledged the disclosure skip the first-run walkthrough.
    merged.walkthroughDone = typeof s.walkthroughDone === 'boolean' ? s.walkthroughDone : merged.disclaimerAcked === true;
    merged.firstRunSimple = s.firstRunSimple === true;
    // The day-close bookmarks (patch 13) are labels, not record — a damaged one costs the label,
    // never the log. The list is rebuilt from its well-formed entries only, the same treatment
    // the other self-sanitising fields get above; usableSave never has to reject a whole save
    // over a bookmark, because this field can be fully repaired here.
    merged.dayCloses = sanitizeDayCloses(s.dayCloses);
    // mph counts only inside the range the import path clamps to; anything else is the default
    // (break-test #6 — a string mph made every range read "Range NaN mi").
    merged.mph = typeof s.mph === 'number' && Number.isFinite(s.mph) ? Math.min(100, Math.max(5, s.mph)) : INITIAL_STATE.mph;
    // A simulated "now" counts only as a real, dateable minute: a string or an out-of-range
    // number would blank every clock behind a "now" no reset could clear (break-test #6/#8).
    merged.nowOverride = dateable(s.nowOverride) ? s.nowOverride : null;
    // Notes are deliberately unvalidated at rest, so a damaged save can carry a non-string one —
    // and segLabel calls startsWith on it, blanking the app on every launch when it sits on the
    // live status. Drop any note that is not a string (break-test #7).
    if (Array.isArray(merged.segments)) merged.segments = merged.segments.map(fixNoteRow);
    if (Array.isArray(merged.tentative)) merged.tentative = merged.tentative.map(fixNoteRow);
    if (merged.current && merged.current.note !== undefined && typeof merged.current.note !== 'string') merged.current = { ...merged.current, note: undefined };
    return merged;
  } catch { return INITIAL_STATE; }
}

/* ============================================================ Driver profile & lossless multi-profile vault (nopin) */

/** Persisted per-driver state slice (omits transient navigation / dialog flags). */
export type DriverStateData = Omit<State, 'tab' | 'speakAskOpen'>;

export interface DriverProfile {
  id: string;
  name: string;
  createdAt: number;
  disclaimerAckedAt: number | null;
  pin: HashedSecret | null;
  recovery: RecoveryItem[];
  needsSetup: boolean;
  migrated: boolean;
  data: DriverStateData;
  undoRaw: string | null;
  simRaw: string | null;
  [extra: string]: unknown;
}

export interface DriverVault {
  v: 1;
  activeId: string | null;
  order: string[];
  /** Active profile is a live DriverProfile; parked profiles stay raw/byte-preserved until multi-driver returns. */
  profiles: Record<string, DriverProfile | Record<string, unknown>>;
  /** Additive device-level one-time dismissal for iOS Safari non-standalone home-screen warning. */
  iosInstallNoteDismissed?: boolean;
}

export interface DriverSessionHooks {
  readUndoRaw: () => string | null;
  writeUndoRaw: (raw: string | null) => void;
  onSessionReset: () => void;
}

function extractDriverData(s: State): DriverStateData {
  const { tab: _tab, speakAskOpen: _speak, ...rest } = s;
  return {
    ...rest,
    segments: rest.segments.map((x) => ({ ...x })),
    tentative: rest.tentative.map((x) => ({ ...x })),
    current: rest.current ? { ...rest.current } : null,
    config: {
      ...rest.config,
      adverseShifts: [...(rest.config.adverseShifts ?? [])],
      sixteenHourShifts: [...(rest.config.sixteenHourShifts ?? [])],
    },
    trip: { ...rest.trip },
    split: { ...rest.split },
    loadCheck: { ...rest.loadCheck },
    weekPlan: {
      ...rest.weekPlan,
      loads: rest.weekPlan.loads.map((l) => ({ ...l })),
      homeTarget: rest.weekPlan.homeTarget ? { ...rest.weekPlan.homeTarget } : null,
    },
    dayCloses: rest.dayCloses.map((c) => ({ ...c })),
    breakPresets: rest.breakPresets.map((b) => ({ ...b })),
    ...(rest.admittedPlanRuns ? { admittedPlanRuns: { ...rest.admittedPlanRuns } } : {}),
  };
}

function makeDefaultProfile(
  data: DriverStateData,
  opts?: { id?: string; name?: string; migrated?: boolean; undoRaw?: string | null; simRaw?: string | null },
): DriverProfile {
  const nowTs = Date.now();
  return {
    id: opts?.id ?? 'driver-1',
    name: opts?.name ?? DEFAULT_DRIVER_NAME,
    createdAt: nowTs,
    disclaimerAckedAt: data.disclaimerAcked ? nowTs : null,
    pin: null,
    recovery: [],
    needsSetup: false,
    migrated: opts?.migrated ?? false,
    data,
    undoRaw: opts?.undoRaw ?? null,
    simRaw: opts?.simRaw ?? null,
  };
}

function makeSingleProfileVault(
  st: State,
  opts?: { id?: string; name?: string; migrated?: boolean; undoRaw?: string | null; simRaw?: string | null; iosInstallNoteDismissed?: boolean },
): DriverVault {
  const id = opts?.id ?? 'driver-1';
  const prof = makeDefaultProfile(extractDriverData(st), { ...opts, id });
  return {
    v: 1,
    activeId: id,
    order: [id],
    profiles: { [id]: prof },
    ...(opts?.iosInstallNoteDismissed === true ? { iosInstallNoteDismissed: true } : {}),
  };
}

function getActiveProfileRecord(v: DriverVault): DriverProfile | null {
  if (!v.activeId) return null;
  const p = v.profiles[v.activeId];
  return isObj(p) ? (p as DriverProfile) : null;
}

/**
 * Lossless boot from `hos-sandbox-v1` (with `hos-sandbox-v1-backup` fallback):
 *  - Multi-profile envelope: picks `activeId` (or `lastUnlockedId` if recorded), otherwise the
 *    first valid profile in `order`. Opens directly on that profile with zero PIN gate.
 *    Every OTHER profile in `__drivers.profiles` is kept untouched/byte-preserved on disk
 *    (never deleted, merged, or re-serialized through a sanitizer).
 *  - Legacy single-profile save (no `__drivers`): loads with zero change to data and default
 *    profile name `"Driver"`.
 *  - Fresh install: returns `INITIAL_STATE` with an in-memory default `"Driver"` profile
 *    (writes nothing to storage until the user acts).
 */
function bootFromStorage(): { state: State; vault: DriverVault } {
  try {
    let raw = localStorage.getItem(KEY);
    if (!usableSave(raw)) {
      const bak = localStorage.getItem(BACKUP_KEY);
      raw = usableSave(bak) ? bak : null;
    }
    if (!raw) {
      return { state: INITIAL_STATE, vault: makeSingleProfileVault(INITIAL_STATE) };
    }
    const parsed = JSON.parse(raw) as Record<string, unknown>;
    // Startup patch: Now always launches in dial mode on cold boot, even if the last session
    // ended on timeline. All other persisted fields remain untouched; in-session switching stays intact.
    const topState: State = { ...parseSavedObj(parsed), nowCard: 'dial' };

    if ('__drivers' in parsed && isObj(parsed.__drivers)) {
      const rawVault = parsed.__drivers as Record<string, unknown>;
      if (rawVault.v === 1 && isObj(rawVault.profiles)) {
        const rawProfiles = rawVault.profiles as Record<string, unknown>;
        const rawOrder = Array.isArray(rawVault.order) ? rawVault.order : Object.keys(rawProfiles);
        const order: string[] = [];
        const seen = new Set<string>();
        for (const idVal of rawOrder) {
          if (typeof idVal !== 'string' || !idVal.trim() || seen.has(idVal)) continue;
          if (!(idVal in rawProfiles)) continue;
          order.push(idVal);
          seen.add(idVal);
        }

        // Pick active profile = most recently unlocked (`activeId` / `lastUnlockedId`), else first profile.
        let activeId: string | null = null;
        let pickedRecordedActive = false;
        if (typeof rawVault.activeId === 'string' && isObj(rawProfiles[rawVault.activeId])) {
          activeId = rawVault.activeId;
          pickedRecordedActive = true;
        } else if (typeof rawVault.lastUnlockedId === 'string' && isObj(rawProfiles[rawVault.lastUnlockedId])) {
          activeId = rawVault.lastUnlockedId;
          pickedRecordedActive = true;
        } else {
          activeId =
            order.find((id) => isObj(rawProfiles[id]))
            ?? Object.keys(rawProfiles).find((id) => isObj(rawProfiles[id]))
            ?? null;
        }

        if (activeId && isObj(rawProfiles[activeId])) {
          if (!seen.has(activeId)) {
            order.unshift(activeId);
            seen.add(activeId);
          }
          // Preserve EVERY non-active profile object verbatim so JSON.stringify emits byte-identical output.
          const profiles: Record<string, DriverProfile | Record<string, unknown>> = {};
          for (const k of Object.keys(rawProfiles)) {
            if (k !== activeId) {
              profiles[k] = rawProfiles[k] as Record<string, unknown>;
            }
          }

          const pRaw = rawProfiles[activeId] as Record<string, unknown>;
          const activeState: State = { ...(isObj(pRaw.data) ? parseSavedObj(pRaw.data) : topState), planTrial: topState.planTrial, nowCard: 'dial' };
          const activeName = typeof pRaw.name === 'string' && sanitizeDriverName(pRaw.name)
            ? sanitizeDriverName(pRaw.name)
            : DEFAULT_DRIVER_NAME;

          let undoRaw: string | null = typeof pRaw.undoRaw === 'string' ? pRaw.undoRaw : null;
          let simRaw: string | null = typeof pRaw.simRaw === 'string' ? pRaw.simRaw : null;

          if (pickedRecordedActive) {
            try {
              const liveUndo = localStorage.getItem(UNDO_STORAGE_KEY);
              if (liveUndo !== null) undoRaw = liveUndo;
              else if (undoRaw !== null) localStorage.setItem(UNDO_STORAGE_KEY, undoRaw);
            } catch { /* ignore */ }
            try {
              if (activeState.nowOverride !== null) {
                const liveSim = localStorage.getItem(SIM_KEY);
                if (liveSim !== null) simRaw = liveSim;
                else if (simRaw !== null) localStorage.setItem(SIM_KEY, simRaw);
              } else {
                simRaw = null;
              }
            } catch { /* ignore */ }
          } else {
            try {
              if (undoRaw !== null) localStorage.setItem(UNDO_STORAGE_KEY, undoRaw);
            } catch { /* ignore */ }
            try {
              if (activeState.nowOverride !== null && simRaw !== null) localStorage.setItem(SIM_KEY, simRaw);
            } catch { /* ignore */ }
          }

          const activeProf: DriverProfile = {
            ...pRaw,
            id: activeId,
            name: activeName,
            createdAt: typeof pRaw.createdAt === 'number' && Number.isFinite(pRaw.createdAt) ? pRaw.createdAt : Date.now(),
            disclaimerAckedAt: typeof pRaw.disclaimerAckedAt === 'number' && Number.isFinite(pRaw.disclaimerAckedAt)
              ? pRaw.disclaimerAckedAt
              : (activeState.disclaimerAcked ? Date.now() : null),
            pin: (pRaw.pin as HashedSecret | null) ?? null,
            recovery: Array.isArray(pRaw.recovery) ? (pRaw.recovery as RecoveryItem[]) : [],
            needsSetup: pRaw.needsSetup === true,
            migrated: pRaw.migrated === true,
            data: extractDriverData(activeState),
            undoRaw,
            simRaw,
          };
          profiles[activeId] = activeProf;

          const v: DriverVault = {
            v: 1,
            activeId,
            order,
            profiles,
            ...(rawVault.iosInstallNoteDismissed === true ? { iosInstallNoteDismissed: true } : {}),
          };
          return { state: activeState, vault: v };
        }

        // Valid v1 envelope with zero profiles: open directly on default profile.
        return {
          state: topState,
          vault: makeSingleProfileVault(topState, {
            iosInstallNoteDismissed: rawVault.iosInstallNoteDismissed === true,
          }),
        };
      }
    }

    // Legacy single-driver save (no `__drivers`): load directly with zero change to data.
    let undoRaw: string | null = null;
    try { undoRaw = localStorage.getItem(UNDO_STORAGE_KEY); } catch { undoRaw = null; }
    let simRaw: string | null = null;
    try { simRaw = topState.nowOverride !== null ? localStorage.getItem(SIM_KEY) : null; } catch { simRaw = null; }
    return {
      state: topState,
      vault: makeSingleProfileVault(topState, { migrated: true, undoRaw, simRaw }),
    };
  } catch {
    return { state: INITIAL_STATE, vault: makeSingleProfileVault(INITIAL_STATE) };
  }
}

const booted = bootFromStorage();
let state: State = booted.state;
let vault: DriverVault = booted.vault;
/** Test-harness only bypass for pre-existing post-intro DOM/SSR unit suites. Never set in production. */
let introBypassForTest = false;
let sessionHooks: DriverSessionHooks | null = null;
const subs = new Set<() => void>();
const driverSubs = new Set<() => void>();

export function getState() { return state; }

export function registerSessionHooks(hooks: DriverSessionHooks) {
  sessionHooks = hooks;
}

/** Test-harness only: bypasses the 3s launch intro for post-intro unit DOM/SSR suites. Never called by app code. */
export function setIntroBypassForTest(bypass: boolean) {
  introBypassForTest = bypass;
  driverSubs.forEach((f) => f());
}

/** Compatibility alias for existing unit DOM/SSR suites that call setDriverGateBypassForTest(true). */
export const setDriverGateBypassForTest = setIntroBypassForTest;

export function isIntroBypassedForTest(): boolean {
  return introBypassForTest;
}

export function getIosInstallNoteDismissed(): boolean {
  return vault.iosInstallNoteDismissed === true || state.iosInstallNoteDismissed === true;
}

export function dismissIosInstallNote(): void {
  vault.iosInstallNoteDismissed = true;
  setState({ iosInstallNoteDismissed: true });
  notifyDrivers();
}

export function getActiveDriverId(): string {
  return vault.activeId ?? 'driver-1';
}

export function getActiveDriverName(): string {
  const prof = getActiveProfileRecord(vault);
  const clean = prof && typeof prof.name === 'string' ? sanitizeDriverName(prof.name) : '';
  return clean || DEFAULT_DRIVER_NAME;
}

export function useActiveDriver(): {
  activeId: string;
  activeName: string;
  introBypass: boolean;
} {
  const snapId = getActiveDriverId();
  const snapName = getActiveDriverName();
  const snapBypass = introBypassForTest;
  const [, force] = useState(0);
  useEffect(() => {
    const f = () => force((x) => x + 1);
    driverSubs.add(f);
    if (getActiveDriverId() !== snapId || getActiveDriverName() !== snapName || introBypassForTest !== snapBypass) {
      force((x) => x + 1);
    }
    return () => { driverSubs.delete(f); };
  }, []);
  return {
    activeId: getActiveDriverId(),
    activeName: getActiveDriverName(),
    introBypass: introBypassForTest,
  };
}

function notifyDrivers() {
  driverSubs.forEach((f) => f());
}

function trialFromSave(raw: string | null): PlanTrial | undefined {
  try {
    const value = raw && JSON.parse(raw)?.planTrial;
    return value ? sanitizePlanTrial(value) : undefined;
  } catch { return undefined; }
}

function reconcilePlanTrial(saved: PlanTrial | undefined): boolean {
  if (!saved) return false;
  const local = sanitizePlanTrial(state.planTrial);
  const firstRunAt = Math.min(local.firstRunAt ?? Infinity, saved.firstRunAt ?? Infinity);
  const merged = {
    firstRunAt: Number.isFinite(firstRunAt) ? firstRunAt : null,
    runs: Math.max(local.runs, saved.runs),
    unlocked: local.unlocked || saved.unlocked,
  };
  if (merged.firstRunAt === local.firstRunAt && merged.runs === local.runs && merged.unlocked === local.unlocked) return false;
  state = { ...state, planTrial: merged };
  return true;
}

// All primary writes share the lock so a read/merge/write cannot race another tab's completion.
// The fallback keeps ordinary saves synchronous where Web Locks are unavailable.
function withSaveLock<T>(write: () => T): T | Promise<T> {
  if (typeof StorageEvent === 'undefined' || typeof navigator === 'undefined' || !navigator.locks) return write();
  let started = false;
  return navigator.locks.request(KEY, () => {
    started = true;
    return write();
  }).catch((error: unknown) => {
    if (started) throw error;
    return write();
  });
}

function persistNow() {
  let prev: string | null = null;
  try { prev = localStorage.getItem(KEY); } catch { /* read blocked: still try primary save without rotation */ }
  const trialChanged = reconcilePlanTrial(trialFromSave(prev));
  try {
    const next = vault.order.length > 0 ? JSON.stringify({ ...state, __drivers: vault }) : JSON.stringify(state);
    if (prev && prev !== next && usableSave(prev)) {
      try { localStorage.setItem(BACKUP_KEY, prev); } catch { /* quota/blocked: still try primary save */ }
    }
    localStorage.setItem(KEY, next);
  } catch { /* storage blocked or full: keep UI in sync with in-memory state */ }
  if (trialChanged) subs.forEach((f) => f());
}

if (typeof window !== 'undefined') {
  window.addEventListener('storage', (event) => {
    if (event.key === KEY && event.storageArea === localStorage
      && reconcilePlanTrial(trialFromSave(event.newValue))) {
      subs.forEach((f) => f());
    }
  });
}

/** Recheck admission under the same lock as autosave. Save the wizard's answer or tool fingerprint with its charge. */
export function completePlanRun(
  onAdmitted: () => void,
  load?: { draft: LoadCheckDraft; answers: LoadCheckAnswers },
  toolRun?: { tool: string; fingerprint: string },
): boolean | Promise<boolean> {
  return withSaveLock(() => {
    // A queued submit cannot replace a draft that was edited, reset, or already submitted.
    if (load && state.loadCheck !== load.draft) return false;
    let trialChanged = false;
    try { trialChanged = reconcilePlanTrial(trialFromSave(localStorage.getItem(KEY))); } catch { /* storage blocked */ }
    const now = Date.now();
    const status = planTrialStatus(state.planTrial, now);
    if (status.locked) {
      if (trialChanged) subs.forEach((f) => f());
      return false;
    }
    if (load) {
      const admitted = admittedLoadAnswers(load.draft);
      if (admitted && sameLoadAnswers(admitted, load.answers)) {
        if (trialChanged) subs.forEach((f) => f());
        return true;
      }
    }
    if (toolRun && state.admittedPlanRuns?.[toolRun.tool] === toolRun.fingerprint) {
      onAdmitted();
      if (trialChanged) subs.forEach((f) => f());
      return true;
    }
    onAdmitted();
    const patch: Partial<State> | undefined = load
      ? { loadCheck: { ...load.answers, answered: true, admittedAnswers: load.answers } }
      : toolRun
        ? { admittedPlanRuns: { ...(state.admittedPlanRuns ?? {}), [toolRun.tool]: toolRun.fingerprint } }
        : undefined;
    const update = status.unlocked ? patch : {
      ...patch,
      planTrial: { firstRunAt: status.firstRunAt ?? now, runs: status.runs + 1, unlocked: false },
    };
    if (update) {
      applyState(update);
      persistNow();
    }
    subs.forEach((f) => f());
    return true;
  });
}

/** Keep the active driver profile's stashed undo synced on every live undo write so relaunches preserve pending undo. */
export function syncActiveUndoRaw(raw: string | null) {
  const prof = getActiveProfileRecord(vault);
  if (!prof) return;
  if (prof.undoRaw === raw) return;
  prof.undoRaw = raw;
  void withSaveLock(persistNow);
}

/** Re-read storage as if the app were cold-launched (resets transient UI session hooks and adopts active profile). */
export function reloadVaultFromStorage() {
  const next = bootFromStorage();
  state = next.state;
  vault = next.vault;
  const prof = getActiveProfileRecord(vault);
  sessionHooks?.onSessionReset();
  if (sessionHooks) {
    sessionHooks.writeUndoRaw(prof?.undoRaw ?? null);
  }
  subs.forEach((f) => f());
  notifyDrivers();
}

export type DriverActionResult = { ok: true; id?: string } | { ok: false; error: string };

/** Edit the active profile's display name (no PIN required; never touches parked profiles). */
export function renameActiveDriver(newName: string): DriverActionResult {
  const name = sanitizeDriverName(newName);
  if (!name) return { ok: false, error: 'Enter a driver name.' };
  let prof = getActiveProfileRecord(vault);
  if (!prof) {
    vault = makeSingleProfileVault(state, { name });
    prof = getActiveProfileRecord(vault)!;
  } else {
    prof.name = name;
  }
  void withSaveLock(persistNow);
  notifyDrivers();
  return { ok: true, id: prof.id };
}

/**
 * Snapshot the record exactly as it stands before a simulated-clock episode, so that
 * "Use real clock" can throw away everything the episode wrote (break-test #5). The
 * snapshot carries the whole editable record — rows, the live status, day closes, the
 * history acknowledgement and the config — because an episode can write any of them,
 * and the restore in useRealClock puts each back. Patch 15.2 completed the set with
 * seededAt and tzChosen, the last two fields an episode could leave behind: a seed
 * under the simulated clock set seededAt (flipping the cycle basis to "known" over
 * a record the driver never confirmed), and picking a zone set tzChosen (so a
 * driver who had never confirmed a zone was never asked again). Storage failing
 * leaves the episode unquarantined; it never blocks the write itself.
 */
function snapshotSimRecord(s: State): string | null {
  try {
    const record = {
      segments: s.segments,
      tentative: s.tentative,
      current: s.current,
      dayCloses: s.dayCloses,
      historyAcknowledged: s.historyAcknowledged,
      config: s.config,
      seededAt: s.seededAt,
      lastEldCheckAt: s.lastEldCheckAt ?? null,
      tzChosen: s.tzChosen,
      weekPlan: s.weekPlan,
      mph: s.mph,
      trip: s.trip,
      split: s.split,
      loadCheck: s.loadCheck,
      activeDriveOdo: s.activeDriveOdo ?? null,
      odometerSamples: s.odometerSamples ?? [],
      mphBeforeOdo: s.mphBeforeOdo ?? null,
    };
    const raw = JSON.stringify({ record });
    localStorage.setItem(SIM_KEY, raw);
    return raw;
  } catch {
    /* storage failing leaves the session's writes unquarantined, never blocks the write */
    return null;
  }
}

function applyState(p: Partial<State>) {
  // The simulated clock's quarantine snapshot is taken HERE, at the moment the clock
  // is set — the nowOverride null → value edge (patch 15.1). Patch 15 took it at the
  // first of four specific writes (a tap, End my day, Reopen, Start over), and every
  // other write path — a Split Lab commit, the ELD seed, a Log edit, a drift fill, a
  // Recap set, an import — wrote straight into the real record (break-test #5, holes
  // H1–H4). On the edge, ANY way the clock gets set snapshots the pre-sim record, so
  // every later write is quarantined by construction. Within an episode there is no
  // second edge — the value changing, or any other write, keeps the first snapshot,
  // which is the real record.
  let capturedSimRaw: string | null | undefined;
  if (state.nowOverride === null && p.nowOverride != null) {
    capturedSimRaw = snapshotSimRecord(state);
  }
  state = { ...state, ...p };
  const activeProf = getActiveProfileRecord(vault);
  if (activeProf) {
    activeProf.data = extractDriverData(state);
    if (state.disclaimerAcked && !activeProf.disclaimerAckedAt) {
      activeProf.disclaimerAckedAt = Date.now();
    }
    if (capturedSimRaw !== undefined) {
      activeProf.simRaw = capturedSimRaw;
    } else if (state.nowOverride === null) {
      activeProf.simRaw = null;
    }
  }
}

export function setState(patch: Partial<State> | ((s: State) => Partial<State>)) {
  applyState(typeof patch === 'function' ? patch(state) : patch);
  void withSaveLock(persistNow);
  subs.forEach((f) => f());
}

/**
 * The driver picked a theme by hand (header switch or Settings). Sets the flag that keeps an explicit
 * choice distinguishable from a default nobody ever touched, so a future default change can honour it.
 */
export function chooseTheme(t: Theme) { setState({ theme: t, themeChosen: true }); }

/** The driver confirmed where their home terminal is. Until this is set the zone is the phone's. */
export function chooseTimeZone(tz: string) { setState({ tzChosen: true, config: { ...state.config, timeZone: tz } }); }

/**
 * A status tap: close the live row at the tap and open the new one there.
 *
 * Tapping the status the driver is ALREADY in returns null (no change). It used to re-stamp the row,
 * which reset the "time in this status" pill to 0m — a driver 2h into a rest saw "Off Duty · 0m" while
 * the rest of the app still said when driving comes back. The record was never wrong (the closed row
 * and the new one are contiguous and the same status, so every clock was identical — verified across
 * the 11/14/70 clocks, the 30-min break counter and a split-sleeper pair), but the pill is the number
 * the driver watches to know when his 10 hours are up, so the tap is now a no-op. (Driver report,
 * 2026-10-04: "the pill gets reset every time off duty is tagged".)
 *
 * `note` is part of the identity on purpose: Personal conveyance and Yard move still switch, because
 * they change the note and therefore the label.
 */
export function statusTap(cur: State, status: DutyStatus, note: string | undefined, now: number): Partial<State> | null {
  if (cur.current && cur.current.status === status && (cur.current.note ?? undefined) === (note ?? undefined)) return null;
  // A tap BEFORE the open status's start would close nothing and replace the open status
  // outright — the time already spent in it silently vanished (a clock set backwards, or a
  // simulated "now" moved behind it; break-test #4). Refuse instead: a tap never discards
  // logged duty time. A tap in the very minute the status began is different — nothing has
  // elapsed yet, nothing is lost, and patch 13's day-close rule depends on it landing (a
  // mis-tap corrected at once, work begun in the close minute reopening the day).
  if (cur.current && now < cur.current.since) return null;
  const segments = [...cur.segments];
  // The closed row keeps the stamp from when it was tapped, so a correction typed while it was live
  // still wins over it after it closes.
  if (cur.current && now > cur.current.since) segments.push({ status: cur.current.status, start: cur.current.since, end: now, note: cur.current.note, createdAt: cur.current.createdAt ?? stamp() });
  return { segments, current: { status, since: now, note, createdAt: stamp() } };
}

/* ============================================================ the day-close bookmark (patch 13) */

/**
 * Rebuild the bookmark list from whatever a save carried: only plain entries whose dayStart and
 * at are both finite minutes, with the close not before its own day began, survive — one per
 * carrier day (a day closed twice keeps the latest close), oldest first, capped at the most
 * recent MAX_DAY_CLOSES. Anything else in the list is dropped, entry by entry, so a damaged
 * bookmark can never cost the driver his log.
 */
export function sanitizeDayCloses(d: unknown): DayClose[] {
  if (!Array.isArray(d)) return [];
  const byDay = new Map<number, number>();
  for (const x of d) {
    if (!x || typeof x !== 'object') continue;
    const dayStart = (x as DayClose).dayStart, at = (x as DayClose).at;
    if (!Number.isFinite(dayStart) || !Number.isFinite(at) || at < dayStart) continue;
    if (at > (byDay.get(dayStart) ?? -Infinity)) byDay.set(dayStart, at);
  }
  return [...byDay.entries()]
    .map(([dayStart, at]) => ({ dayStart, at }))
    .sort((a, b) => a.dayStart - b.dayStart)
    .slice(-MAX_DAY_CLOSES);
}

/**
 * The ONE validity rule for a bookmark, shared by the close action's idempotency test, the Now
 * screen's closed state and the history view's closing line, so the three can never disagree:
 * a bookmark is honoured only while nothing logged starts after it INSIDE its own carrier day,
 * and no Driving or On-duty time runs at or across the close either — work that begins in the
 * very minute of the close, or that straddles it, is work after it in every way that matters
 * (Verify-13 defect A1; a bookmark whose close falls outside its own carrier day — A3 — is
 * never honoured).
 * Work on a later day never reopens an earlier closed day, and what-if time — the tentative
 * list and tentative-flagged rows — never counts: planning is not activity. The rule is derived
 * from the log rather than cleared eagerly in every mutation path, so a new way of writing the
 * log cannot forget to reopen the day, and undo — which restores the log — restores the
 * bookmark's meaning with it.
 */
export function dayCloseFor(s: State, dayStart: number): DayClose | null {
  const bm = s.dayCloses.find((c) => c.dayStart === dayStart);
  if (!bm) return null;
  const dayEnd = nextCarrierDayStart(dayStart, s.config);
  if (bm.at >= dayEnd) return null;                                        // A3
  const breaks = (status: DutyStatus, start: number, end: number) =>
    (start > bm.at && start < dayEnd)                                      // existing rule
    || ((status === 'D' || status === 'ON') && start <= bm.at && end > bm.at); // A1/A2: work at/over the close
  if (s.current && breaks(s.current.status, s.current.since, Infinity)) return null;
  for (const x of s.segments) if (!x.tentative && breaks(x.status, x.start, x.end)) return null;
  return bm;
}

/** Today's bookmark, when the day stands closed: the Now screen's question. */
export function dayCloseToday(s: State, now: number): DayClose | null {
  return dayCloseFor(s, carrierDayStart(now, s.config));
}

/**
 * The "End my day" tap as one pure patch (the statusTap pattern): the open status closes at
 * the tap moment into a normal logged segment, OFF duty opens at the tap moment, and the
 * bookmark for the tap's carrier day is recorded — a single patch, so the app's undo machinery
 * restores all three together. Idempotent: a day that already stands closed returns null.
 * Re-closing a day that was reopened by later activity replaces its stale bookmark.
 */
export function dayClosePatch(cur: State, now: number): Partial<State> | null {
  const dayStart = carrierDayStart(now, cur.config);
  if (dayCloseFor(cur, dayStart)) return null;
  const tap = statusTap(cur, 'OFF', undefined, now);
  const closes = [...cur.dayCloses.filter((c) => c.dayStart !== dayStart), { dayStart, at: now }]
    .sort((a, b) => a.dayStart - b.dayStart)
    .slice(-MAX_DAY_CLOSES);
  return { ...(tap ?? {}), dayCloses: closes };
}

/**
 * "Reopen": clears today's bookmark and ONLY today's bookmark — the segment the close wrote
 * and the OFF status it opened stay exactly as they are. Null when today carries no bookmark.
 */
export function reopenDayPatch(cur: State, now: number): Partial<State> | null {
  const dayStart = carrierDayStart(now, cur.config);
  if (!cur.dayCloses.some((c) => c.dayStart === dayStart)) return null;
  return { dayCloses: cur.dayCloses.filter((c) => c.dayStart !== dayStart) };
}
export function subscribe(f: () => void): () => void {
  subs.add(f);
  return () => { subs.delete(f); };
}
export function useStore(): State {
  const snap = state;
  const [, tick] = useState(0);
  useEffect(() => {
    const unsub = subscribe(() => tick((n) => n + 1));
    if (state !== snap) tick((n) => n + 1);
    return unsub;
  }, []);
  return state;
}

/* ---------- time helpers (device-local display; engine works in epoch minutes) ---------- */
export const nowMin = () => Math.floor(Date.now() / 60000);
export function useNow(): number {
  const s = useStore();
  const [n, setN] = useState(nowMin());
  // The app works in whole minutes, so a 30s tick recomputed every planning screen twice per
  // meaningful change — and each tick re-runs planTripAll (stress-test 2.2). One minute is the
  // finest thing any readout can show, so tick at the point where the displayed value can change:
  // on the minute boundary, not 60s after mount, which lagged the wall clock by up to a minute and
  // backdated status taps (bug report C5/L3). A phone that slept also re-reads the clock on wake.
  useEffect(() => {
    let id: ReturnType<typeof setTimeout>;
    const schedule = () => { id = setTimeout(() => { setN(nowMin()); schedule(); }, 60000 - (Date.now() % 60000) + 20); };
    schedule();
    const wake = () => setN(nowMin());
    if (typeof document !== 'undefined') document.addEventListener('visibilitychange', wake);
    return () => { clearTimeout(id); if (typeof document !== 'undefined') document.removeEventListener('visibilitychange', wake); };
  }, []);
  // Any render (e.g. right after a status tap) reads the real minute, never a stale tick.
  return s.nowOverride ?? Math.max(n, nowMin());
}
export function toInput(min: number): string {
  const d = new Date(min * 60000);
  const p = (n: number) => String(n).padStart(2, '0');
  return `${d.getFullYear()}-${p(d.getMonth() + 1)}-${p(d.getDate())}T${p(d.getHours())}:${p(d.getMinutes())}`;
}
export function fromInput(s: string): number | null {
  const t = new Date(s).getTime();
  return isNaN(t) ? null : Math.floor(t / 60000);
}
const DOW = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'];
const MON = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
export function clock(min: number, withDay = true): string {
  if (!isFinite(min)) return '—';
  const d = new Date(min * 60000);
  const hm = `${String(d.getHours()).padStart(2, '0')}:${String(d.getMinutes()).padStart(2, '0')}`;
  return withDay ? `${DOW[d.getDay()]} ${hm}` : hm;
}
/** Like clock(), but with the calendar date — for plans that run past a week, where the weekday repeats. */
export function clockFull(min: number): string {
  if (!isFinite(min)) return '—';
  const d = new Date(min * 60000);
  return `${DOW[d.getDay()]} ${MON[d.getMonth()]} ${d.getDate()}, ${String(d.getHours()).padStart(2, '0')}:${String(d.getMinutes()).padStart(2, '0')}`;
}

/**
 * How the terminal's day roll (00:00 in `terminalTz`) reads on the device's clock, as "HH:MM".
 * Computed from the real offsets at `at` rather than assumed, so daylight saving is handled — the
 * LA/Chicago gap is 2 hours in summer and 2 in winter, but the US/Phoenix and UTC cases differ.
 */
export function terminalMidnightOnDevice(terminalTz: string, deviceTz: string, at: number): string {
  const offset = (tz: string) => {
    const d = new Date(at * 60000);
    const f = new Intl.DateTimeFormat('en-US', {
      timeZone: tz, hourCycle: 'h23', year: 'numeric', month: '2-digit', day: '2-digit', hour: '2-digit', minute: '2-digit', second: '2-digit',
    });
    const p: Record<string, string> = {};
    for (const part of f.formatToParts(d)) p[part.type] = part.value;
    return Math.round((Date.UTC(+p.year, +p.month - 1, +p.day, +p.hour, +p.minute, +p.second) - d.getTime()) / 60000);
  };
  const mins = (((offset(deviceTz) - offset(terminalTz)) % 1440) + 1440) % 1440;
  return `${String(Math.floor(mins / 60)).padStart(2, '0')}:${String(mins % 60).padStart(2, '0')}`;
}

/** Every IANA zone the runtime knows, for the settings picker. Falls back to the common US set. */
export const TIME_ZONES: string[] = (() => {
  try {
    const v = (Intl as unknown as { supportedValuesOf?: (k: string) => string[] }).supportedValuesOf?.('timeZone');
    if (Array.isArray(v) && v.length) return v;
  } catch { /* older runtime */ }
  return ['America/New_York', 'America/Chicago', 'America/Denver', 'America/Phoenix', 'America/Los_Angeles',
    'America/Anchorage', 'Pacific/Honolulu', 'America/Toronto', 'America/Winnipeg', 'America/Edmonton',
    'America/Vancouver', 'UTC'];
})();

/**
 * The picker's friendly names for the zones drivers actually pick between (patch 7): the value
 * saved is still the IANA name — the engine and daylight-saving rules need it — but the list can
 * lead with the words a driver uses ("Central"), not a programmer's path. Zones not listed here
 * show their IANA name, exactly as before.
 */
export const ZONE_LABELS: Record<string, string> = {
  'America/New_York': 'Eastern — New York',
  'America/Chicago': 'Central — Chicago',
  'America/Denver': 'Mountain — Denver',
  'America/Phoenix': 'Mountain, no daylight time — Phoenix',
  'America/Los_Angeles': 'Pacific — Los Angeles',
  'America/Anchorage': 'Alaska — Anchorage',
  'Pacific/Honolulu': 'Hawaii — Honolulu',
  'America/Toronto': 'Eastern — Toronto',
  'America/Winnipeg': 'Central — Winnipeg',
  'America/Edmonton': 'Mountain — Edmonton',
  'America/Vancouver': 'Pacific — Vancouver',
  'UTC': 'UTC',
};
export const zoneLabel = (z: string): string | undefined => ZONE_LABELS[z];
/** A zone's short name for one-line use ("Central", "Eastern"): the friendly label's head, or the IANA name when the zone is unlisted. */
export const zoneShort = (z: string): string => (zoneLabel(z) ?? z).split(' — ')[0];

/**
 * An invalid zone makes `Intl.DateTimeFormat` throw inside the engine, which would blank every tab.
 * Nothing may reach `config.timeZone` unless it passes this.
 */
/**
 * A zone the driver may pick: one of the listed Area/City names (any letter case), or UTC. Old short
 * names are valid to the browser but not accepted here: "EST" and "MST" never switch to daylight saving
 * time while "CST" and "PST" do, so a driver who typed "EST" for an Eastern terminal would be an hour off
 * all summer with nothing on screen to say so (re-check). Returns the canonical spelling, or null.
 */
export function listedZone(raw: string): string | null {
  const t = raw.trim();
  if (!t) return null;
  if (/^(etc\/)?utc$/i.test(t)) return 'UTC';
  const listed = TIME_ZONES.find((z) => z.toLowerCase() === t.toLowerCase());
  if (listed) return listed;
  // Older browsers list only a dozen zones, so also accept any Area/City name the browser knows (it
  // follows daylight time where that city does). Never the Etc/ offsets or a bare short name.
  if (!/^[a-z]+\/[a-z0-9_+\-/]+$/i.test(t) || /^etc\//i.test(t) || !isValidTimeZone(t)) return null;
  try { return new Intl.DateTimeFormat('en-US', { timeZone: t }).resolvedOptions().timeZone; } catch { return null; }
}
export function isValidTimeZone(tz: string): boolean {
  try { new Intl.DateTimeFormat('en-US', { timeZone: tz }); return true; } catch { return false; }
}
export function dur(min: number): string {
  if (!isFinite(min)) return '∞';
  min = Math.max(0, Math.round(min));
  const h = Math.floor(min / 60), m = min % 60;
  return h ? `${h}h ${String(m).padStart(2, '0')}m` : `${m}m`;
}
export function hrs(min: number): string { return (min / 60).toFixed(1); }

export type HistoryBasis = 'fresh' | 'incomplete' | 'known';

/**
 * How much the app actually knows about the driver's past duty.
 *
 * A current status is a statement about NOW, not about the days behind it: tapping "Driving" must
 * not turn unknown past days into confirmed zero-hour days (consumer-review-6). Only an explicit
 * acknowledgement — or a record that genuinely reaches back a full day — makes the basis 'known'.
 */
export function historyBasis(s: State, now: number): HistoryBasis {
  if (s.historyAcknowledged) return 'known';
  if (s.segments.length === 0 && s.tentative.length === 0 && !s.current) return 'fresh';
  if (s.segments.length > 0 && now - Math.min(...s.segments.map((x) => x.start)) >= 1440) return 'known';
  return 'incomplete';
}

/**
 * Basis for the CYCLE specifically.
 *
 * The daily clocks only need a shift's worth of record, but the 60/70-hour cycle is measured over the
 * whole carrier window: a driver who installs the app with 60 hours already on his cycle sees ~56h
 * available after one day of use and, under the 24-hour test above, no warning at all (stress-test
 * 2.6). Treat the cycle as known only once the record genuinely spans the window, or the driver
 * confirms.
 */
export function cycleBasis(s: State, now: number, windowDays: number): HistoryBasis {
  if (s.historyAcknowledged) return 'known';
  // A record seeded from the ELD clocks (patch 8) states the whole cycle in the driver's own
  // numbers — the seed's rows ARE that statement, synthesized across the window — so the basis
  // is known while any seeded row stands, even though the rows span less than the window on
  // the clock. Without this the seeded Load verdict claimed it "assumes you started from
  // zero", the opposite of what the driver just told it (break-test #10).
  if (s.seededAt !== null && s.segments.some((x) => x.note === ELD_SEED_NOTE)) return 'known';
  if (s.segments.length === 0 && s.tentative.length === 0 && !s.current) return 'fresh';
  if (s.segments.length > 0 && now - Math.min(...s.segments.map((x) => x.start)) >= windowDays * 1440) return 'known';
  return 'incomplete';
}

/**
 * A gap only changes an answer once it is long enough to serve as a split leg (≥2h, §395.1(g)(1)(ii)(A))
 * or to stack into a reset. Disclosing every hole would nag about the ordinary case of going off duty
 * and opening the app an hour later, which teaches the driver to ignore the warning that matters.
 */
export const MEANINGFUL_GAP_MINUTES = 120;
export function meaningfulGaps(gapsIn: { start: number; end: number }[]): { start: number; end: number }[] {
  return gapsIn.filter((g) => g.end - g.start >= MEANINGFUL_GAP_MINUTES);
}

/**
 * Monotonic entry key for a row the driver just added or edited.
 *
 * Date.now() alone can repeat inside one interaction, and a phone clock can step backwards; overlap
 * resolution only needs the ORDER to be correct, so keep a counter that never goes back.
 */
let lastStamp = 0;
export function stamp(): number {
  const t = Date.now();
  lastStamp = t > lastStamp ? t : lastStamp + 1;
  return lastStamp;
}

/**
 * Does a Recap "set" entry fit inside its carrier day? applyDayPatch() clamps at the day's end, so an
 * entry that doesn't fit must be refused up front — silently recording 1h of a 15h day understated the
 * cycle by 14h (stress-test round 2, §2.5). Day length is 23/24/25h across DST.
 */
export function dayPatchOverflow(dayStart: number, dayEnd: number, drive: number, on: number, startHour: number): number {
  const need = startHour * 60 + Math.round(on * 60) + Math.round(drive * 60) + (drive > 8 ? 30 : 0);
  return Math.max(0, need - (dayEnd - dayStart));
}

/**
 * Write a day's drive + on-duty hours as real segments, leaving the rest of the record intact.
 *
 * The original filter dropped every segment that *touched* the day — including the part of it that
 * belongs to the neighbouring day. Setting Monday therefore erased 3h of Tuesday's on-duty time and
 * handed back 3h of cycle (stress-test 2.4). Straddling rows are clipped to the day boundary now, and
 * generated rows are clamped inside the day instead of spilling past it.
 */
export function applyDayPatch(
  segments: Segment[], dayStart: number, dayEnd: number,
  drive: number, on: number, startHour: number, createdAt: number,
  liveCreatedAt?: number,
): Segment[] {
  // The generated rows are stamped BELOW the live status's own stamp whenever the caller
  // passes it: the filler that pads the rest of the day out to its end is unlogged time the
  // engine merges with the live span, and overlap resolution drops the OLDER-stamped row
  // where they collide — stamped "now", the filler won and erased live driving the driver
  // was still doing (break-test #1). An unstamped live status needs no help: allSegments
  // already treats it as the newest entry there is.
  const genStamp = liveCreatedAt !== undefined && Number.isFinite(liveCreatedAt) ? Math.min(createdAt, liveCreatedAt - 1) : createdAt;
  const kept: Segment[] = [];
  for (const x of segments) {
    if (x.end <= dayStart || x.start >= dayEnd) { kept.push(x); continue; } // outside the day
    if (x.start < dayStart) kept.push({ ...x, end: dayStart });             // keep its earlier part
    if (x.end > dayEnd) kept.push({ ...x, start: dayEnd });                 // keep its later part
  }
  const segs: Segment[] = [];
  let t = dayStart + startHour * 60;
  const add = (status: DutyStatus, minutes: number) => {
    if (minutes <= 0) return;
    const start = t;
    const end = Math.min(t + minutes, dayEnd); // a 13h day entered at 23:00 must not spill out of it
    if (end > start) segs.push({ status, start, end, note: 'recap entry', createdAt: genStamp });
    t += minutes;
  };
  // pre-trip on-duty, then driving split around a 30-min break if needed, then post-trip on-duty
  const onPre = Math.min(on, 0.5);
  add('ON', Math.round(onPre * 60));
  if (drive > 8) {
    add('D', 480);
    add('OFF', 30);
    add('D', Math.round((drive - 8) * 60));
  } else {
    add('D', Math.round(drive * 60));
  }
  add('ON', Math.round((on - onPre) * 60));
  // The rest of the day is off duty: "set" replaces the whole day, and leaving it unlogged raised the
  // "unlogged time" warning and a provisional verdict for a day the driver had just filled in (L1).
  const off = (start: number, end: number) => { if (end > start) segs.push({ status: 'OFF', start, end, note: 'recap entry', createdAt: genStamp }); };
  const workEnd = Math.min(t, dayEnd);
  if (segs.length) { off(dayStart, segs[0].start); off(workEnd, dayEnd); } else off(dayStart, dayEnd);
  return [...kept, ...segs].sort((a, b) => a.start - b.start);
}

/**
 * Apply an edit to one segment, matched by identity so every other entry keeps its reference (the
 * delete control and the undo snapshot both depend on that).
 */
export function applySegmentEdit(s: State, orig: Segment, next: Partial<Segment>): Pick<State, 'segments' | 'tentative'> {
  // An edit is a new entry: stamp it so it wins over the row it corrects rather than losing to it.
  const bump = (list: Segment[]) => list.map((x) => (x === orig ? { ...x, ...next, createdAt: stamp() } : x));
  return { segments: bump(s.segments), tentative: bump(s.tentative) };
}

/**
 * Restore a state from an exported payload (see `exportState`).
 *
 * Everything the export carries comes back — including the trip scenario, which the old inline
 * import dropped, so a backup/restore silently lost it. `nowOverride` is deliberately NOT restored:
 * a simulated clock must never come back on its own and quietly make the app lie about the time.
 */
/*
 * An imported file's DRAFTS used to be merged with no checks at all: a Split Lab draft of
 * {drive: 1e9} made the screen unresponsive for minutes and a 10,000,000-mile load produced nonsense
 * (a tester, re-check 2, R2). They are UI state, but they are consumed by real math, so each field is
 * checked the way an imported config already was: a value the controls could not have produced falls
 * back to the default (or to what is on screen), and finite numbers are clamped to the allowed range.
 * `mph`, `current` and the trip draft had the same gap. (The helpers themselves — isObj, numIn,
 * boolAt, oneOf and the allowed-value lists — live near the top of the file: since patch 15 the
 * load path runs these same sanitizers, and the load path runs at module load.)
 */
export function sanitizeSplit(d: unknown, fallback: SplitDraft): SplitDraft {
  if (!isObj(d)) return fallback;
  return {
    b1: numIn(d.b1, 0, 600, fallback.b1),
    b1s: oneOf(d.b1s, SPLIT_MS, fallback.b1s),
    dwell: numIn(d.dwell, 0, 240, fallback.dwell),
    drive: numIn(d.drive, 0, 660, fallback.drive),
    b2: numIn(d.b2, 0, 600, fallback.b2),
    b2s: oneOf(d.b2s, SPLIT_MS, fallback.b2s),
  };
}

export function sanitizeLoadCheck(d: unknown, fallback: LoadCheckDraft): LoadCheckDraft {
  if (!isObj(d)) return fallback;
  const answers = sanitizeLoadAnswers(d, fallback);
  const answered = boolAt(d.answered, fallback.answered);
  return {
    ...answers,
    answered,
    ...(answered && isObj(d.admittedAnswers) ? { admittedAnswers: sanitizeLoadAnswers(d.admittedAnswers, answers) } : {}),
  };
}

function sanitizeLoadAnswers(d: Record<string, unknown>, fallback: LoadCheckAnswers): LoadCheckAnswers {
  return {
    miles: numIn(d.miles, 1, 3000, fallback.miles),
    dwell: numIn(d.dwell, 0, 1440, fallback.dwell),
    dwellOff: boolAt(d.dwellOff, fallback.dwellOff),
    leaveIn: numIn(d.leaveIn, 0, 1440, fallback.leaveIn),
    waitOff: boolAt(d.waitOff, fallback.waitOff),
    // A draft saved or exported before appointments existed has none: absent stays absent.
    ...('appt' in d ? apptField(sanitizeAppt(d.appt, fallback.appt ?? null)) : {}),
  };
}
// A hoisted declaration, not a const arrow: loadSaved → parseSaved runs at MODULE LOAD, before a
// const further down this file is initialised (a const here threw in its TDZ and a relaunch with a
// saved appointment fell back to a blank state — caught by the c3 browser lane, run 21).
function apptField(v: number | null | undefined): { appt?: number | null } { return v === undefined ? {} : { appt: v }; }

/** The load draft's appointment (capstone C3, M7): null, or a whole dateable minute; anything else falls back. */
export function sanitizeAppt(v: unknown, fallback: number | null): number | null {
  if (v === null) return null;
  if (typeof v === 'number' && Number.isInteger(v) && dateable(v)) return v;
  return fallback !== null && Number.isInteger(fallback) && dateable(fallback) ? fallback : null;
}

export function sanitizeTrip(d: unknown, fallback: TripDraft): TripDraft {
  if (!isObj(d)) return fallback;
  // A departure string that does not parse is the same class of defect as a non-finite number.
  const dep = d.dep === null ? null : typeof d.dep === 'string' && Number.isFinite(Date.parse(d.dep)) ? d.dep : fallback.dep;
  return {
    miles: numIn(d.miles, 1, 5000, fallback.miles),
    pre: numIn(d.pre, 0, 240, fallback.pre),
    stopMile: numIn(d.stopMile, 0, 5000, fallback.stopMile),
    stopMin: numIn(d.stopMin, 0, 1440, fallback.stopMin),
    stopOff: boolAt(d.stopOff, fallback.stopOff),
    dep,
    until: oneOf(d.until, TRIP_UNTILS, fallback.until),
    view: d.view === null ? null : oneOf(d.view, TRIP_VIEWS, fallback.view ?? 'reset10'),
  };
}

/** Hoisted helpers for sanitizeWeekPlan — parseSaved runs at module load (TDZ-safe). */
function validIsoDate(v: unknown): string | null {
  if (typeof v !== 'string') return null;
  const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(v.trim());
  if (!m) return null;
  const y = Number(m[1]), mo = Number(m[2]), d = Number(m[3]);
  if (mo < 1 || mo > 12 || d < 1 || d > 31) return null;
  const check = new Date(Date.UTC(y, mo - 1, d));
  if (check.getUTCFullYear() !== y || check.getUTCMonth() !== mo - 1 || check.getUTCDate() !== d) return null;
  return `${m[1]}-${m[2]}-${m[3]}`;
}

function validWallHM(v: unknown): string | null {
  if (typeof v !== 'string') return null;
  const m = /^(\d{1,2}):(\d{2})$/.exec(v.trim());
  if (!m) return null;
  const h = Number(m[1]), mi = Number(m[2]);
  if (h < 0 || h > 23 || mi < 0 || mi > 59) return null;
  return `${String(h).padStart(2, '0')}:${String(mi).padStart(2, '0')}`;
}

function optIntIn(v: unknown, lo: number, hi: number): number | null {
  if (v === null || v === undefined) return null;
  if (typeof v !== 'number' || !Number.isFinite(v)) return null;
  return Math.round(Math.min(hi, Math.max(lo, v)));
}

function canonicalWeekTimeZone(v: unknown): string {
  if (typeof v !== 'string') return '';
  const raw = v.trim();
  if (!raw || !isValidTimeZone(raw)) return '';
  try {
    return new Intl.DateTimeFormat('en-US', { timeZone: raw }).resolvedOptions().timeZone || raw;
  } catch {
    return '';
  }
}

export function sanitizeWeekHomeTarget(v: unknown): WeekHomeTarget | null {
  if (!isObj(v)) return null;
  const date = validIsoDate(v.date);
  const time = validWallHM(v.time);
  return date && time ? { date, time } : null;
}

export function sanitizeWeekLoad(x: unknown, idx: number, usedIds: Set<string>): WeekLoadDraft | null {
  if (!isObj(x)) return null;
  const rawId = typeof x.id === 'string' ? x.id.trim().slice(0, 24) : '';
  let id = rawId || `load-${idx + 1}`;
  if (usedIds.has(id)) {
    let seq = usedIds.size + 1;
    do { id = `load-${idx + 1}-${seq++}`; } while (usedIds.has(id));
  }
  usedIds.add(id);
  const label = typeof x.label === 'string' ? x.label.trim().slice(0, 40) : '';
  const distanceMode = oneOf(x.distanceMode, WEEK_DISTANCE_MODES, DEFAULT_WEEK_LOAD.distanceMode);
  const miles = Math.round(numIn(x.miles, 1, 3000, DEFAULT_WEEK_LOAD.miles));
  const driveMinutes = Math.round(numIn(x.driveMinutes, 0, 1800, DEFAULT_WEEK_LOAD.driveMinutes));
  const mph = optIntIn(x.mph, 45, 65);
  const apptDate = validIsoDate(x.apptDate) ?? '';
  const parsedTime = validWallHM(x.apptTime);
  const apptTime = parsedTime ?? DEFAULT_WEEK_LOAD.apptTime;
  const apptTimeZone = canonicalWeekTimeZone(x.apptTimeZone);
  const hasAppt = boolAt(x.hasAppt, false) && apptDate !== '' && parsedTime !== null;
  const dockMinutes = Math.round(numIn(x.dockMinutes, 0, 720, DEFAULT_WEEK_LOAD.dockMinutes));
  const dockOff = boolAt(x.dockOff, DEFAULT_WEEK_LOAD.dockOff);
  const preTripMinutes = optIntIn(x.preTripMinutes, 0, 180);
  const bufferMinutes = optIntIn(x.bufferMinutes, 0, 240);
  const deadheadMiles = Math.round(numIn(x.deadheadMiles, 0, 1000, DEFAULT_WEEK_LOAD.deadheadMiles));
  const pickupDwellMinutes = Math.round(numIn(x.pickupDwellMinutes, 0, 480, DEFAULT_WEEK_LOAD.pickupDwellMinutes));
  const pickupDwellOff = boolAt(x.pickupDwellOff, DEFAULT_WEEK_LOAD.pickupDwellOff);
  const done = boolAt(x.done, false);
  return {
    id, label, distanceMode, miles, driveMinutes, mph,
    hasAppt, apptDate, apptTime, apptTimeZone,
    dockMinutes, dockOff, preTripMinutes, bufferMinutes,
    deadheadMiles, pickupDwellMinutes, pickupDwellOff, done,
  };
}

export function sanitizeWeekPlan(d: unknown, fallback: WeekPlanDraft = DEFAULT_WEEK_PLAN): WeekPlanDraft {
  const fb: WeekPlanDraft = {
    ...DEFAULT_WEEK_PLAN,
    ...fallback,
    loads: Array.isArray(fallback.loads) ? fallback.loads.map((l) => ({ ...l })) : [],
    homeTarget: fallback.homeTarget ? { ...fallback.homeTarget } : null,
  };
  if (!isObj(d)) return fb;
  const loads: WeekLoadDraft[] = [];
  if (Array.isArray(d.loads)) {
    const usedIds = new Set<string>();
    for (let i = 0; i < d.loads.length && loads.length < WEEK_MAX_LOADS; i++) {
      const item = sanitizeWeekLoad(d.loads[i], loads.length, usedIds);
      if (item) loads.push(item);
    }
  } else if (d.loads === undefined) {
    loads.push(...fb.loads);
  }
  const homeTarget = 'homeTarget' in d
    ? (d.homeTarget === null ? null : sanitizeWeekHomeTarget(d.homeTarget))
    : fb.homeTarget;
  return {
    loads,
    homeTarget,
    fillOpenNights: boolAt(d.fillOpenNights, fb.fillOpenNights),
    usualShiftStartMinutes: Math.round(numIn(d.usualShiftStartMinutes, 0, 1439, fb.usualShiftStartMinutes)),
    usualShiftBudgetMinutes: Math.round(numIn(d.usualShiftBudgetMinutes, 60, 840, fb.usualShiftBudgetMinutes)),
    allowSplits: boolAt(d.allowSplits, fb.allowSplits),
    defaultPreTripMinutes: Math.round(numIn(d.defaultPreTripMinutes, 0, 180, fb.defaultPreTripMinutes)),
    defaultBufferMinutes: Math.round(numIn(d.defaultBufferMinutes, 0, 240, fb.defaultBufferMinutes)),
    strategyView: oneOf(d.strategyView, WEEK_STRATEGY_VIEWS, fb.strategyView),
  };
}

const DUTY = ['OFF', 'SB', 'D', 'ON'] as const;
/** The live status, checked: a bad one is the same class as a bad segment row. */
export function sanitizeCurrent(d: unknown): State['current'] {
  if (!isObj(d)) return null;
  const status = oneOf(d.status, DUTY, 'OFF' as const);
  if (!dateable(d.since)) return null;
  const out: NonNullable<State['current']> = { status, since: d.since as number };
  if (typeof d.note === 'string') out.note = d.note;
  if (Number.isFinite(d.createdAt)) out.createdAt = d.createdAt as number;
  return out;
}

export function applyImportedState(cur: State, d: Partial<State>): Partial<State> {
  return {
    // Rows come back raw from an import, and the renderers trust their notes to be strings —
    // a non-string note in the file is dropped here, the same repair the load path makes
    // (break-test #7). (The imported `current` is already note-safe via sanitizeCurrent.)
    segments: (d.segments ?? []).map(fixNoteRow),
    tentative: (d.tentative ?? []).map(fixNoteRow),
    current: 'current' in d ? sanitizeCurrent(d.current) : cur.current,
    config: sanitizeConfig(d.config, cur.config),
    mph: numIn(d.mph, 5, 100, cur.mph),
    trip: sanitizeTrip(d.trip, cur.trip),
    // The Split Lab plan and the load question came back from a backup too (re-check M8). A backup made
    // before they were exported has neither, and then what is on screen stays rather than being reset.
    split: 'split' in d ? sanitizeSplit(d.split, cur.split) : cur.split,
    loadCheck: 'loadCheck' in d ? sanitizeLoadCheck(d.loadCheck, cur.loadCheck) : cur.loadCheck,
    weekPlan: 'weekPlan' in d ? sanitizeWeekPlan(d.weekPlan, cur.weekPlan) : cur.weekPlan,
    // N3 (receptionfix2): an imported log must not inherit "ELD-checked just now" from the prior record.
    lastEldCheckAt: null,
    admittedPlanRuns: undefined,
  };
}

/** Names of the imported drafts whose values were unusable and got replaced, for the import message. */
export function draftResets(d: unknown, cur: State): string[] {
  if (!isObj(d)) return [];
  const out: string[] = [];
  const sameSplit = (a: SplitDraft, b: SplitDraft) =>
    a.b1 === b.b1 && a.b1s === b.b1s && a.dwell === b.dwell && a.drive === b.drive && a.b2 === b.b2 && a.b2s === b.b2s;
  const sameLoad = (a: LoadCheckDraft, b: LoadCheckDraft) =>
    a.miles === b.miles && a.dwell === b.dwell && a.dwellOff === b.dwellOff && a.leaveIn === b.leaveIn && a.waitOff === b.waitOff && a.answered === b.answered && (a.appt ?? null) === (b.appt ?? null);
  if (isObj(d.split) && !sameSplit(sanitizeSplit(d.split, cur.split), { ...DEFAULT_SPLIT, ...d.split } as SplitDraft)) out.push('the Split Lab plan');
  if (isObj(d.loadCheck) && !sameLoad(sanitizeLoadCheck(d.loadCheck, cur.loadCheck), { ...DEFAULT_LOADCHECK, ...d.loadCheck } as LoadCheckDraft)) out.push('the load question');
  if (isObj(d.trip)) {
    const raw = { ...DEFAULT_TRIP, ...d.trip } as TripDraft;
    const got = sanitizeTrip(d.trip, cur.trip);
    if (raw.miles !== got.miles || raw.pre !== got.pre || raw.stopMile !== got.stopMile || raw.stopMin !== got.stopMin || raw.dep !== got.dep || raw.until !== got.until || raw.view !== got.view) out.push('the trip plan');
  }
  if ('weekPlan' in d && d.weekPlan !== undefined) {
    if (!isObj(d.weekPlan)) {
      out.push('My Week plan');
    } else {
      const got = sanitizeWeekPlan(d.weekPlan, cur.weekPlan);
      const raw = d.weekPlan;
      const badTop =
        (raw.loads !== undefined && (!Array.isArray(raw.loads) || raw.loads.length !== got.loads.length))
        || (raw.homeTarget !== undefined && raw.homeTarget !== null && (!got.homeTarget || !isObj(raw.homeTarget) || raw.homeTarget.date !== got.homeTarget.date || raw.homeTarget.time !== got.homeTarget.time))
        || (raw.fillOpenNights !== undefined && raw.fillOpenNights !== got.fillOpenNights)
        || (raw.usualShiftStartMinutes !== undefined && raw.usualShiftStartMinutes !== got.usualShiftStartMinutes)
        || (raw.usualShiftBudgetMinutes !== undefined && raw.usualShiftBudgetMinutes !== got.usualShiftBudgetMinutes)
        || (raw.allowSplits !== undefined && raw.allowSplits !== got.allowSplits)
        || (raw.defaultPreTripMinutes !== undefined && raw.defaultPreTripMinutes !== got.defaultPreTripMinutes)
        || (raw.defaultBufferMinutes !== undefined && raw.defaultBufferMinutes !== got.defaultBufferMinutes)
        || (raw.strategyView !== undefined && raw.strategyView !== got.strategyView);
      const badLoad = !badTop && Array.isArray(raw.loads) && raw.loads.some((x, i) => {
        if (!isObj(x)) return true;
        const g = got.loads[i];
        if (!g) return true;
        return (x.id !== undefined && x.id !== g.id)
          || (x.label !== undefined && x.label !== g.label)
          || (x.distanceMode !== undefined && x.distanceMode !== g.distanceMode)
          || (x.miles !== undefined && x.miles !== g.miles)
          || (x.driveMinutes !== undefined && x.driveMinutes !== g.driveMinutes)
          || (x.mph !== undefined && x.mph !== g.mph)
          || (x.hasAppt !== undefined && x.hasAppt !== g.hasAppt)
          || (x.apptDate !== undefined && x.apptDate !== g.apptDate)
          || (x.apptTime !== undefined && x.apptTime !== g.apptTime)
          || (x.apptTimeZone !== undefined && x.apptTimeZone !== g.apptTimeZone)
          || (x.dockMinutes !== undefined && x.dockMinutes !== g.dockMinutes)
          || (x.dockOff !== undefined && x.dockOff !== g.dockOff)
          || (x.preTripMinutes !== undefined && x.preTripMinutes !== g.preTripMinutes)
          || (x.bufferMinutes !== undefined && x.bufferMinutes !== g.bufferMinutes)
          || (x.deadheadMiles !== undefined && x.deadheadMiles !== g.deadheadMiles)
          || (x.pickupDwellMinutes !== undefined && x.pickupDwellMinutes !== g.pickupDwellMinutes)
          || (x.pickupDwellOff !== undefined && x.pickupDwellOff !== g.pickupDwellOff)
          || (x.done !== undefined && x.done !== g.done);
      });
      if (badTop || badLoad) out.push('My Week plan');
    }
  }
  return out;
}

const STATUSES = new Set(['OFF', 'SB', 'D', 'ON']);
const rowProblem = (x: unknown): string | null => {
  if (!x || typeof x !== 'object') return 'is not an entry';
  const r = x as Record<string, unknown>;
  if (typeof r.status !== 'string' || !STATUSES.has(r.status)) return 'has no valid duty status';
  if (!Number.isFinite(r.start) || !Number.isFinite(r.end)) return 'has no valid start/end time';
  if (!dateable(r.start) || !dateable(r.end)) return 'has a start/end time outside the range a date can hold';
  if ((r.end as number) <= (r.start as number)) return 'ends before it starts';
  return null;
};

/**
 * Check that a file is an HOS Sandbox export before it is allowed to replace anything. A JSON file
 * without a `segments` array used to import as an empty log, silently wiping the driver's record
 * (bug report C1). Returns a driver-facing reason, or null when the payload is usable.
 */
export function importProblem(d: unknown): string | null {
  if (!d || typeof d !== 'object' || Array.isArray(d)) return 'This is not a Clock 14 export (expected a JSON object).';
  const o = d as Record<string, unknown>;
  if (!Array.isArray(o.segments)) return 'This is not a Clock 14 export: it has no "segments" list.';
  if (o.tentative !== undefined && !Array.isArray(o.tentative)) return 'The "tentative" field is not a list.';
  for (const [name, list] of [['segments', o.segments], ['tentative', (o.tentative ?? []) as unknown[]]] as const) {
    for (let i = 0; i < list.length; i++) {
      const p = rowProblem(list[i]);
      if (p) return `Entry ${i + 1} in "${name}" ${p}. Nothing was imported.`;
    }
  }
  if (o.current !== undefined && o.current !== null) {
    const c = o.current as Record<string, unknown>;
    if (typeof c !== 'object' || typeof c.status !== 'string' || !STATUSES.has(c.status) || !dateable(c.since)) return 'The current status in this file is not valid. Nothing was imported.';
  }
  if (o.config !== undefined && (o.config === null || typeof o.config !== 'object')) return 'The settings in this file are not valid. Nothing was imported.';
  return null;
}

/* ---------- "Adjust current status start" (patch 19) ---------- */

/**
 * Why an adjustment of the current status's start is refused:
 *  - 'none'    there is no current status to adjust;
 *  - 'invalid' the minute is not a whole, dateable minute, or the record it would leave fails
 *              the app's own record check (importProblem, the one an imported file must pass);
 *  - 'same'    it is the start the status already has — nothing to change;
 *  - 'future'  it is now or later: a current status always keeps its start in the past (the
 *              spirit of statusTap's guard — never leave current.since >= now);
 *  - 'erase'   it is at or before the start of the status being left, which would erase that
 *              status: an edit for the Log, not a start-time correction;
 *  - 'overlap' another logged entry covers part of the time the start would move across.
 */
export type AdjustStartProblem = 'none' | 'invalid' | 'same' | 'future' | 'erase' | 'overlap';
export type AdjustStartResult =
  | { ok: true; patch: Pick<State, 'segments' | 'current' | 'dayCloses'> }
  | { ok: false; problem: AdjustStartProblem };

/**
 * The status the current one follows: the logged (not what-if) row that ends exactly where
 * the current status starts — the row a status tap closed. When more than one row ends
 * there, the one that starts latest is the status that was actually being left. Null when
 * nothing abuts the current status (it is the first thing in the record, or unlogged time
 * sits before it).
 */
export function statusBeingLeft(s: Pick<State, 'segments' | 'current'>): Segment | null {
  if (!s.current) return null;
  let prev: Segment | null = null;
  for (const x of s.segments) if (!x.tentative && x.end === s.current.since && (!prev || x.start > prev.start)) prev = x;
  return prev;
}

/**
 * Move the CURRENT (open) status's start to an exact minute (patch 19; field report: a
 * driver went On Duty on his ELD at arrival and tapped the app seven minutes late — the
 * closed rows could be edited, the open one could not, so the app overstated his driving
 * by the late minutes). The boundary between the status being left and the current one
 * moves as ONE edge: the row that ends at the current start ends at the new start instead
 * — earlier shortens it by exactly the minutes moved, later lengthens it by exactly those
 * minutes — and no other row is touched (each keeps its reference, as applySegmentEdit's
 * callers rely on). Stamps are kept: this is the same tap, corrected, so anything typed
 * over either row since still wins over it.
 *
 * Pure, in the statusTap pattern: it returns the patch for setState — so the simulated
 * clock's quarantine and the save/backup rotation apply untouched — or the reason it is
 * refused, and a refusal changes nothing. See AdjustStartProblem for the guards. A
 * day-close bookmark written by the same tap (its `at` is the old start) moves with the
 * start while it stays inside its own carrier day; any other bookmark is left for the
 * store's one validity rule (dayCloseFor) to judge, as after every other edit.
 */
export function adjustCurrentStart(cur: State, newSince: number, now: number): AdjustStartResult {
  const no = (problem: AdjustStartProblem): AdjustStartResult => ({ ok: false, problem });
  if (!cur.current) return no('none');
  if (!Number.isInteger(newSince) || !dateable(newSince)) return no('invalid');
  const since = cur.current.since;
  if (newSince === since) return no('same');
  if (newSince >= now) return no('future');
  const prev = statusBeingLeft(cur);
  if (prev && newSince <= prev.start) return no('erase');
  // Any OTHER logged row inside the stretch the start moves across is a correction the
  // driver typed there on purpose; moving the edge through it would silently change what
  // that time counts as. That is a job for the Log's editor, where the overlap is shown.
  const lo = Math.min(since, newSince), hi = Math.max(since, newSince);
  for (const x of cur.segments) if (x !== prev && !x.tentative && x.end > lo && x.start < hi) return no('overlap');
  const segments = prev ? cur.segments.map((x) => (x === prev ? { ...x, end: newSince } : x)) : cur.segments;
  const current: OpenSegment = { ...cur.current, since: newSince };
  const dayCloses = cur.dayCloses.some((c) => c.at === since && carrierDayStart(newSince, cur.config) === c.dayStart)
    ? cur.dayCloses.map((c) => (c.at === since && carrierDayStart(newSince, cur.config) === c.dayStart ? { ...c, at: newSince } : c))
    : cur.dayCloses;
  // The record this leaves must pass the same check a file must pass to be imported.
  if (importProblem({ segments, tentative: cur.tentative, current }) !== null) return no('invalid');
  return { ok: true, patch: { segments, current, dayCloses } };
}

/* ---------- Absorb, never overlap (patch L1, item 4) ---------- */

/**
 * What an edit did to a neighbouring entry it ran into. `left` is what remains of that entry
 * (none when it was taken in whole, one piece when trimmed, two when split around the edit).
 * `live` marks the open status (its `seg` is the open stretch up to now, materialised).
 */
export interface Absorbed { kind: 'removed' | 'trimmed' | 'split'; seg: Segment; left: Segment[]; live?: boolean }

/**
 * Clear [start, end) out of a list of rows: a row wholly inside is taken out, a row across one
 * edge is trimmed back to that edge, a row across both edges is split around the span. Rows
 * `keep` says to leave alone, and rows that do not meet the span, keep their reference; the
 * pieces are copies that keep their stamps, notes and labels. Pure.
 */
export function clearSpan(list: Segment[], start: number, end: number, keep: (x: Segment) => boolean): { list: Segment[]; absorbed: Absorbed[] } {
  const out: Segment[] = [];
  const absorbed: Absorbed[] = [];
  for (const x of list) {
    if (keep(x) || x.end <= start || x.start >= end) { out.push(x); continue; }
    if (x.start >= start && x.end <= end) { absorbed.push({ kind: 'removed', seg: x, left: [] }); continue; }
    if (x.start < start && x.end > end) {
      const a = { ...x, end: start }, b = { ...x, start: end };
      out.push(a, b); absorbed.push({ kind: 'split', seg: x, left: [a, b] }); continue;
    }
    const piece = x.start < start ? { ...x, end: start } : { ...x, start: end };
    out.push(piece); absorbed.push({ kind: 'trimmed', seg: x, left: [piece] });
  }
  return { list: out, absorbed };
}

/**
 * Put one entry into the record — a new one, or `orig` replaced by its corrected self — so
 * that the record never holds two entries for the same minute (field notes 2026-11-10:
 * back-filling a forgotten entry left the saved log overlapping). Whatever the entry covers
 * is ABSORBED: neighbouring rows are trimmed, split around it, or taken out (clearSpan), and
 * the open status, if the entry reaches into it, starts where the entry ends (split, when the
 * entry sits inside it). A what-if row is placed among the what-if rows only; it never touches
 * the logged record. Pure: returns the patch and the list of what was absorbed, so the panel
 * can show it and ask ONE explicit confirmation before anything is saved.
 *
 * Patch L3 (field report 2026-11-17): an edit also keeps the JOIN it moves. Absorb only ever
 * pulls a neighbour toward the entry; pulling an end EARLIER (or pushing a start LATER) opened
 * a gap the neighbour never followed into — worst case the open status, whose start stayed
 * put while the entry before it shrank (Driving edited to end 07:08, On Duty still "since
 * 07:19": eleven minutes owned by nobody). So when an edit moves a boundary the corrected
 * row shared with a neighbour that ABUTTED it, the neighbour's side of that boundary moves
 * the same way: the next row's start (or the open status's start) takes the new end, the
 * previous row's end takes the new start. One step only — the neighbour's far side never
 * moves — the moved boundary must stay inside the entry's own old span (a whole-entry move
 * hands over nothing and leaves a gap, never a neighbour stretched across other rows), and
 * a gap that was already there is not the edit's to close.
 */
export function placeEntry(s: Pick<State, 'segments' | 'tentative' | 'current'>, row: Segment, orig: Segment | null, now: number): { patch: Pick<State, 'segments' | 'tentative' | 'current'>; absorbed: Absorbed[] } {
  if (row.tentative) {
    const c = clearSpan(s.tentative, row.start, row.end, (x) => x === orig);
    const tentative = orig && c.list.includes(orig) ? c.list.map((x) => (x === orig ? row : x)) : [...c.list, row];
    return { patch: { segments: s.segments, tentative, current: s.current }, absorbed: c.absorbed };
  }
  const c = clearSpan(s.segments, row.start, row.end, (x) => x === orig || !!x.tentative);
  let segments = orig && c.list.includes(orig) ? c.list.map((x) => (x === orig ? row : x)) : [...c.list, row];
  const absorbed = c.absorbed;
  let current = s.current;
  const cur = s.current;
  // Patch L3: keep the join (see the note above). Only for an edit, only where the corrected
  // row abutted a neighbour, and only in the direction absorb does not already cover. The
  // moved boundary must also stay INSIDE the entry's own old span: the neighbour may only
  // be handed time the entry itself gave up. A boundary landing outside the old span means
  // the entry MOVED — dragging the neighbour then would stretch it across the rows in
  // between, and the saved log would hold two entries for one minute (inventing or erasing
  // logged time). A move leaves a gap, as it did before this patch.
  if (orig) {
    if (row.end < orig.end && row.end > orig.start) {
      const next = segments.find((x) => x !== row && !x.tentative && x.start === orig.end);
      if (next) segments = segments.map((x) => (x === next ? { ...x, start: row.end } : x));
      else if (cur && orig.end === cur.since && row.end < cur.since) current = { ...cur, since: row.end };
    }
    if (row.start > orig.start && row.start < orig.end) {
      const prev = segments.find((x) => x !== row && !x.tentative && x.end === orig.start);
      if (prev) segments = segments.map((x) => (x === prev ? { ...x, end: row.start } : x));
    }
  }
  if (cur && row.end > cur.since && row.start < Math.max(now, cur.since + 1)) {
    const live: Segment = { status: cur.status, start: cur.since, end: Math.max(now, cur.since), ...(cur.note ? { note: cur.note } : {}), ...(cur.createdAt !== undefined ? { createdAt: cur.createdAt } : {}) };
    const tail: Segment[] = row.end < now ? [{ ...live, start: row.end }] : [];
    if (row.start > cur.since) {
      const head: Segment = { ...live, end: row.start };
      segments.push(head);
      absorbed.push({ kind: tail.length ? 'split' : 'trimmed', seg: live, left: [head, ...tail], live: true });
    } else {
      absorbed.push({ kind: tail.length ? 'trimmed' : 'removed', seg: live, left: tail, live: true });
    }
    current = { ...cur, since: Math.max(row.end, cur.since) };
  }
  return { patch: { segments, tentative: s.tentative, current }, absorbed };
}

/**
 * "Fix the start time" with absorb (item 4b). adjustCurrentStart refuses a start at or before
 * the start of the status being left ('erase') and one that crosses another entry ('overlap')
 * — the common case it blocked is a driver who forgot to change status (went On Duty four hours
 * ago, opened the app just now). Here those two are lifted: the stretch the start moves across
 * is ABSORBED into the current status (moving earlier) or into the status being left (moving
 * later), every entry in it trimmed or taken out, and the list of what was absorbed comes back
 * for the panel's one confirmation. Every other refusal stands exactly as adjustCurrentStart
 * gives it, and a move with nothing to absorb is adjustCurrentStart's own patch. Pure.
 */
export type AbsorbStartResult =
  | { ok: true; patch: Pick<State, 'segments' | 'current' | 'dayCloses'>; absorbed: Absorbed[] }
  | { ok: false; problem: AdjustStartProblem };
export function absorbCurrentStart(cur: State, newSince: number, now: number): AbsorbStartResult {
  const plain = adjustCurrentStart(cur, newSince, now);
  if (plain.ok) return { ok: true, patch: plain.patch, absorbed: [] };
  if (plain.problem !== 'erase' && plain.problem !== 'overlap') return plain;
  const since = cur.current!.since;
  const prev = statusBeingLeft(cur);
  let segments: Segment[];
  let absorbed: Absorbed[];
  if (newSince < since) {
    ({ list: segments, absorbed } = clearSpan(cur.segments, newSince, since, (x) => !!x.tentative));
  } else {
    const c = clearSpan(cur.segments, since, newSince, (x) => !!x.tentative || x === prev);
    segments = prev ? c.list.map((x) => (x === prev ? { ...x, end: newSince } : x)) : c.list;
    absorbed = c.absorbed;
  }
  const current: OpenSegment = { ...cur.current!, since: newSince };
  const dayCloses = cur.dayCloses.some((c) => c.at === since && carrierDayStart(newSince, cur.config) === c.dayStart)
    ? cur.dayCloses.map((c) => (c.at === since && carrierDayStart(newSince, cur.config) === c.dayStart ? { ...c, at: newSince } : c))
    : cur.dayCloses;
  if (importProblem({ segments, tentative: cur.tentative, current }) !== null) return { ok: false, problem: 'invalid' };
  return { ok: true, patch: { segments, current, dayCloses }, absorbed };
}

/**
 * The open status taken back (the Log's "It never happened" on the current entry, item 1):
 * the status before it — the row that ends where it starts — becomes the open status again,
 * from that row's own start, with its own label and stamp. Null when nothing abuts it (there
 * is no status to go back to): then the panel does not offer it. Pure.
 */
export function dropCurrentPatch(s: Pick<State, 'segments' | 'current'>): Pick<State, 'segments' | 'current'> | null {
  if (!s.current) return null;
  const prev = statusBeingLeft(s);
  if (!prev) return null;
  const current: OpenSegment = { status: prev.status, since: prev.start, ...(prev.note ? { note: prev.note } : {}), ...(prev.createdAt !== undefined ? { createdAt: prev.createdAt } : {}) };
  return { segments: s.segments.filter((x) => x !== prev), current };
}

/**
 * One typed "minutes ago" box, whole minutes only — read by readEldEntry itself (an empty
 * hours box and this box as the minutes), so a fraction is refused here exactly the way
 * patch 9.2 refuses it in the drift check and the quick start: never rounded, never
 * converted. An empty box is not zero here: it is no answer yet ('empty').
 */
export type MinutesAgoRead = { ok: true; minutes: number } | { ok: false; problem: 'empty' | 'fraction' | 'junk' };
export function readMinutesAgo(text: string): MinutesAgoRead {
  if (text.trim() === '') return { ok: false, problem: 'empty' };
  const r = readEldEntry('', text);
  return r.ok ? { ok: true, minutes: r.minutes } : { ok: false, problem: r.problem };
}

/** Materialize the open segment up to `now` so the engine sees it. */
export function allSegments(s: State, now: number): Segment[] {
  const out = [...s.segments];
  // A live status saved before entries were stamped has no tap time; treat it as the newest entry.
  if (s.current && now > s.current.since) out.push({ status: s.current.status, start: s.current.since, end: now, note: s.current.note ?? 'current', createdAt: s.current.createdAt ?? Number.MAX_SAFE_INTEGER });
  return [...out, ...s.tentative];
}

/** A row's note for comparison: the live row's placeholder `current` counts as no note. */
const noteKey = (r: Segment) => (r.note === 'current' ? undefined : r.note ?? undefined);

/**
 * The resolved timeline, joined the way the LOG should show it: touching rows are joined only when
 * their LABEL matches too — same status, same note, same what-if flag.
 *
 * The engine's own merge joins on status alone and keeps the first row's note. That is right for the
 * clocks (a personal-conveyance row and a plain off-duty row are both off duty) but wrong for a list
 * that names each row by its note: "personal conveyance 06:00-06:30" followed by plain off duty showed
 * as one "Personal conveyance 06:00 → now" row, overstating PC time on the driver's own log. Personal
 * conveyance cannot be used to extend the duty day (§395.8 Q26), so an inflated PC row is exactly what
 * an auditor picks up. Rows are copied, never mutated: this is a display, not the record.
 */
export function joinDisplayRows(rows: Segment[]): Segment[] {
  const out: Segment[] = [];
  for (const s of rows) {
    const last = out[out.length - 1];
    if (last && last.status === s.status && last.end === s.start && !!last.tentative === !!s.tentative && noteKey(last) === noteKey(s)) last.end = s.end;
    else out.push({ ...s });
  }
  return out;
}

/**
 * How long the driver has been continuously in the status he is in now — the number in the header pill.
 *
 * Measured on the clocks' own timeline, so the pill and the clocks can never disagree. It used to be
 * measured from the raw tap times: a driver who tapped Off Duty at 06:00 and then added a correction
 * "drove 05:30-06:30" saw "Off Duty · 10h" at 16:00 while the same screen said "drive again at 16:30" —
 * the pill over-counted rest by exactly the correction (round-5 retest). Resolving the timeline also
 * joins the back-to-back rows an old duplicate tap left behind (driver report, 2026-10-04).
 *
 * The timeline is resolved but NOT merged: merging keeps the first row's note and would fold personal
 * conveyance into a later plain off-duty run. A row continues the run only if it has the same status and
 * the same note; the live row's placeholder note "current" counts as no note.
 */
export function currentRunStart(s: State, now: number): number {
  if (!s.current || now <= s.current.since) return now;
  const status = s.current.status, note = s.current.note ?? undefined;
  const rows = normalize(allSegments(s, now).filter((r) => !r.tentative), { merge: false });
  let i = rows.length - 1;
  // A correction that runs right up to now leaves nothing of the live status: 0m.
  if (i < 0 || rows[i].end !== now || rows[i].status !== status || noteKey(rows[i]) !== note) return now;
  let start = rows[i].start;
  for (i--; i >= 0; i--) {
    const r = rows[i];
    if (r.end !== start || r.status !== status || noteKey(r) !== note) break;
    start = r.start;
  }
  return start;
}

/** One stretch of a carrier day in the reflection view: a logged row, or `status: null` for time no entry covers. */
export interface HistoryItem { start: number; end: number; status: DutyStatus | null; note?: string }
export interface HistoryDay {
  start: number; end: number; label: string; isToday: boolean;
  items: HistoryItem[];
  totals: Record<DutyStatus, number>;
  /** Minutes inside the day that no logged row covers — shown as not logged, never as rest. */
  notLogged: number;
}

/**
 * The last 8 carrier days as the driver actually logged them (patch 7.2) — the data behind the
 * read-only "Your last 8 days" reflection view. Pure selection and arithmetic over the record:
 * nothing here writes state, and nothing here touches the engine.
 *
 * Three fences, all deliberate:
 *  - LOGGED rows only. The tentative list is never read, and a row inside `segments` that is
 *    flagged tentative is dropped too: planned time must not pose as history. The live status
 *    counts — it is logged time, materialized up to now the way allSegments does it — or today
 *    would show nothing since the driver's last status change.
 *  - Unlogged time stays unlogged. A stretch no row covers comes back as a `status: null` item,
 *    never as off duty: going quiet is not the same as resting, and a view that filled gaps with
 *    rest would invent exactly the history it claims only to reflect.
 *  - Days are CARRIER days, rolled at dayStartHour in the terminal zone via the engine's own
 *    day arithmetic — the same boundaries Recap uses — not the phone's midnight.
 *
 * Rows are resolved (overlaps settled the way the clocks settle them) and joined for display the
 * way the Log's resolved timeline joins them, so the totals here are the totals the clocks count.
 * Today is clipped at `now`: the view never shows time that has not happened yet.
 */
export function historyDays(s: State, now: number): HistoryDay[] {
  const cfg = s.config;
  const logged: Segment[] = s.segments.filter((x) => !x.tentative);
  if (s.current && now > s.current.since) {
    logged.push({ status: s.current.status, start: s.current.since, end: now, note: s.current.note, createdAt: s.current.createdAt ?? Number.MAX_SAFE_INTEGER });
  }
  const resolved = joinDisplayRows(normalize(logged, { merge: false }));
  const starts: number[] = [];
  let start = carrierDayStart(now, cfg);
  for (let i = 0; i < 8; i++) { starts.unshift(start); start = carrierDayStart(start - 1, cfg); }
  return starts.map((dayStart, i) => {
    const dayEnd = i + 1 < starts.length ? starts[i + 1] : nextCarrierDayStart(dayStart, cfg);
    const until = Math.min(dayEnd, now);
    const totals: Record<DutyStatus, number> = { OFF: 0, SB: 0, D: 0, ON: 0 };
    const items: HistoryItem[] = [];
    let cursor = dayStart;
    for (const r of resolved) {
      if (r.end <= dayStart || r.start >= until) continue;
      const a = Math.max(r.start, dayStart), b = Math.min(r.end, until);
      if (b <= a) continue;
      if (a > cursor) items.push({ start: cursor, end: a, status: null });
      items.push({ start: a, end: b, status: r.status, note: r.note });
      totals[r.status] += b - a;
      cursor = Math.max(cursor, b);
    }
    if (until > cursor) items.push({ start: cursor, end: until, status: null });
    const notLogged = items.reduce((n, x) => (x.status === null ? n + (x.end - x.start) : n), 0);
    return { start: dayStart, end: dayEnd, label: dayLabel(dayStart, cfg), isToday: i === starts.length - 1, items, totals, notLogged };
  });
}

/* ---------- "Start from my ELD clocks" (patch 8) ---------- */

/**
 * The note every row built from the four ELD clocks carries. Provenance lives on the rows, not
 * only in state, so it survives edits and exports and the estimate can be recognised wherever the
 * rows travel. `note` is the field the save validators deliberately leave unchecked (patch 5.2),
 * so seeded rows pass validation exactly like hand-typed ones, and a pre-patch-8 save — which
 * simply has no such rows — loads unchanged.
 */
export const ELD_SEED_NOTE = 'ELD clocks';

/** The four clocks, in minutes, exactly as the driver read them off the ELD's clocks screen. */
export interface EldClocks { driveLeft: number; windowLeft: number; breakDueIn: number; cycleLeft: number }

export interface EldSeed { segments: Segment[]; notes: string[]; anchor: number }

const WORK_SET = new Set(['D', 'ON']);

/** The cycle limit and window length for a config — the engine's own parameters, restated. */
export function cycleParamsOf(cfg: RulesConfig): { limit: number; windowDays: number } {
  return cfg.cycle === '60/7' ? { limit: LIMITS.CYCLE_60_7, windowDays: 7 } : { limit: LIMITS.CYCLE_70_8, windowDays: 8 };
}

/**
 * Build an ordinary record that makes the app's clocks read the four numbers the driver typed —
 * or less, never more.
 *
 * The layout, ending at `now`: a 10-hour rest (the reset the current shift counts from), then
 * inside the shift: on-duty filler for window time that was neither driving nor the break, the
 * driving done before the break — interrupted every ≤8 hours by 30 of those filler minutes,
 * since a longer unbroken stretch would itself break the 30-minute-break rule — a 30-minute
 * break, and the driving done since it. Earlier cycle
 * usage is one on-duty block ending right where that reset begins — placed as RECENTLY as the
 * numbers allow, so recap hours come back as LATE as possible, never early.
 *
 * Pessimism is the hard rule (the codebase's law for estimates: never optimistic). Each clock is
 * first clamped to its legal range; then, where the four numbers disagree among themselves, the
 * stricter reading wins and the loser comes out LOWER than typed — driving implied by the break
 * clock counts even when the drive clock denies it, and the window is stretched until it can hold
 * the driving and the break, which lowers the shift time left. Cycle time left likewise absorbs
 * the shift's own on-duty time. Every such adjustment is reported in `notes`, in driver words.
 * No split pair is ever synthesised: the only rests are the opening reset and the 30-minute
 * break, so no split answer can rest on a pair the driver never took.
 */
export function synthesizeEldSeed(input: EldClocks, cfg: RulesConfig, now: number, createdAt: number): EldSeed {
  const notes: string[] = [];
  const { limit: cycleLimit, windowDays } = cycleParamsOf(cfg);
  const clampIn = (v: number, max: number, label: string): number => {
    const r = Math.round(v);
    if (!Number.isFinite(r) || r < 0) { notes.push(`${label} can't be under zero — counted as 0m.`); return 0; }
    if (r > max) { notes.push(`${label} can't be more than ${dur(max)} — counted as ${dur(max)}.`); return max; }
    return r;
  };
  const driveLeft = clampIn(input.driveLeft, LIMITS.DRIVE, 'Drive time left');
  const windowLeft = clampIn(input.windowLeft, LIMITS.WINDOW, 'Shift time left');
  const breakDueIn = clampIn(input.breakDueIn, LIMITS.BREAK_AFTER, 'Break due in');
  const cycleLeft = clampIn(input.cycleLeft, cycleLimit, 'Cycle time left');

  // Driving used, and driving since the last break. If the break clock implies more driving
  // than the drive clock leaves room for, the break clock wins — it is the stricter reading.
  let driveUsed = LIMITS.DRIVE - driveLeft;
  const sinceBreak = LIMITS.BREAK_AFTER - breakDueIn;
  if (sinceBreak > driveUsed) {
    driveUsed = sinceBreak;
    notes.push('Your drive and break clocks disagreed — the stricter one won, so Drive time left came out lower than you typed.');
  }
  const earlyDrive = driveUsed - sinceBreak;
  const breakLen = earlyDrive > 0 ? LIMITS.BREAK_LEN : 0;
  // The driving done before the break can itself span more than 8 hours (driveUsed reaches
  // 11h when the break clock stands freshly reset). §395.3(a)(3)(ii) is met by any 30-minute
  // interruption — on-duty-not-driving counts — so that driving must be laid down in ≤8h
  // stretches separated by 30 minutes of the shift's own on-duty filler, or the seed would
  // manufacture a break violation and an invented continuous drive. The interruption minutes
  // come out of the filler, never out of the driving, so every clock total is unchanged;
  // the window stretch below must hold them alongside the driving and the break.
  const extraBreaks = earlyDrive > LIMITS.BREAK_AFTER ? Math.floor((earlyDrive - 1) / LIMITS.BREAK_AFTER) : 0;
  // Window elapsed. It must at least hold the driving, the break and those interruptions;
  // stretching it lowers the shift time left rather than granting time none of the four
  // clocks showed.
  let windowUsed = LIMITS.WINDOW - windowLeft;
  if (windowUsed < driveUsed + breakLen + extraBreaks * LIMITS.BREAK_LEN) {
    windowUsed = driveUsed + breakLen + extraBreaks * LIMITS.BREAK_LEN;
    notes.push('Your shift clock was too small to hold the driving and the break — Shift time left came out lower than you typed.');
  }

  const anchor = now - windowUsed;
  const segments: Segment[] = [];
  const push = (status: DutyStatus, a: number, b: number) => {
    if (b > a) segments.push({ status, start: a, end: b, note: ELD_SEED_NOTE, createdAt });
  };
  let t = anchor;
  const filler = windowUsed - driveUsed - breakLen;
  // The filler leads, minus the minutes held back to interrupt the pre-break driving (the
  // stretch above guarantees the filler covers them, so this never goes negative).
  const fillerLead = filler - extraBreaks * LIMITS.BREAK_LEN;
  if (fillerLead > 0) { push('ON', t, t + fillerLead); t += fillerLead; }
  let preBreak = earlyDrive;
  while (preBreak > LIMITS.BREAK_AFTER) {
    push('D', t, t + LIMITS.BREAK_AFTER); t += LIMITS.BREAK_AFTER;
    push('ON', t, t + LIMITS.BREAK_LEN); t += LIMITS.BREAK_LEN;
    preBreak -= LIMITS.BREAK_AFTER;
  }
  if (preBreak > 0) { push('D', t, t + preBreak); t += preBreak; }
  if (earlyDrive > 0) { push('OFF', t, t + LIMITS.BREAK_LEN); t += LIMITS.BREAK_LEN; }
  if (sinceBreak > 0) { push('D', t, t + sinceBreak); t += sinceBreak; }

  // Cycle: the shift just built already spends some of the cycle inside the window. Whatever
  // usage is still missing goes on duty in one block ending where the opening reset begins —
  // the most recent placement possible, so those hours drop off at the latest day they can.
  let winStart = carrierDayStart(now, cfg);
  for (let i = 1; i < windowDays; i++) winStart = carrierDayStart(winStart - 1, cfg);
  const shiftWork = minutesOf(segments, WORK_SET, winStart, now);
  const stillNeeded = (cycleLimit - cycleLeft) - shiftWork;
  if (stillNeeded < 0) notes.push("Your cycle clock shows more time left than fits with this shift's work — Cycle time left came out lower than you typed.");
  const out: Segment[] = [];
  if (stillNeeded > 0) out.push({ status: 'ON', start: anchor - LIMITS.RESET - stillNeeded, end: anchor - LIMITS.RESET, note: ELD_SEED_NOTE, createdAt });
  out.push({ status: 'OFF', start: anchor - LIMITS.RESET, end: anchor, note: ELD_SEED_NOTE, createdAt }, ...segments);
  return { segments: out, notes, anchor };
}

/**
 * Seed the state from the four ELD clocks. The DEMO state ends (the record is no longer empty),
 * and the driver lands on Now set to Off Duty: the seed describes the day up to now and invents
 * nothing after it, so the driver sets their real status with the normal controls.
 */
export function applyEldSeed(s: State, input: EldClocks, now: number): { patch: Partial<State>; notes: string[] } {
  const seed = synthesizeEldSeed(input, s.config, now, stamp());
  return {
    notes: seed.notes,
    patch: {
      segments: seed.segments, tentative: [],
      current: { status: 'OFF', since: now, createdAt: stamp() },
      seededAt: now, lastEldCheckAt: now, tab: 'now',
    },
  };
}

/**
 * Do split answers still rest on the typed-in ELD clocks? True while any seeded row stands
 * inside the ground the current shift's split math is measured over: the shift itself plus the
 * rest that opened it. Once the driver's own entries — or a reset they actually took — cover
 * that whole stretch, the estimate has firmed up and the label clears. A seeded row the driver
 * edited keeps its note and still counts: it is still the ELD's number, not a logged entry.
 */
/**
 * F-07 web-layer guard: true when the current shift has lost the §395.1(e)(1) short-haul 30-minute
 * break exemption because its effective window exceeds 14 hours (eligible 16-hour Big Day or
 * Adverse Driving) or elapsed time since shift start exceeds 14 hours (840 minutes).
 *
 * When the driver is fresh inside a ≥10h rest (`anchor === asOf && driveUsed === 0 && windowUsed === 0`),
 * `shift.shiftStart` still holds the previous shift's start, so elapsed shift time is 0 rather than
 * `asOf - shiftStart`.
 */
export function isCurrentShiftExtendedPast14(ev: FullEvaluation): boolean {
  const sh = ev.shift;
  if (sh.limits.window > LIMITS.WINDOW) return true;
  const isFresh = sh.anchor === ev.asOf && sh.driveUsed === 0 && sh.windowUsed === 0;
  if (isFresh) return false;
  // BUG-01: when the driver is currently in OFF/SB (or a trailing unlogged gap after release),
  // measure the last on-duty minute (D/ON) minus shiftStart rather than wall-clock asOf minus
  // shiftStart, so an on-time short-haul release never incurs a phantom BREAK_30 while off duty.
  const segs = ev.segments;
  const lastSeg = segs.length > 0 ? segs[segs.length - 1] : null;
  const currentlyOnDuty = lastSeg !== null && lastSeg.end >= ev.asOf && (lastSeg.status === 'D' || lastSeg.status === 'ON');
  if (currentlyOnDuty) {
    return (ev.asOf - sh.shiftStart) > LIMITS.WINDOW;
  }
  let lastOnDutyEnd: number | null = null;
  for (let i = segs.length - 1; i >= 0; i--) {
    const s = segs[i];
    if (s.end <= sh.shiftStart) break;
    if (s.status === 'D' || s.status === 'ON') {
      lastOnDutyEnd = Math.min(s.end, ev.asOf);
      break;
    }
  }
  if (lastOnDutyEnd === null) return false;
  return (lastOnDutyEnd - sh.shiftStart) > LIMITS.WINDOW;
}

/** True when the current shift is still exempt from the 30-minute break under §395.1(e)(1). */
export function isCurrentShiftShortHaulExempt(ev: FullEvaluation): boolean {
  return !!ev.config.shortHaul && !isCurrentShiftExtendedPast14(ev);
}

/**
 * Shared BUG-02 helper for planning surfaces (`planTrip`, `planTripAll`, `rescue`, `stack`,
 * `week`, `flip`, `latestLegalDeparture`, `smallestRestFix`): returns `{ ...cfg, shortHaul: false }`
 * when `cfg.shortHaul` is set but the current shift has lost the §395.1(e)(1) short-haul break
 * exemption per `evaluateLive` (Big Day, Adverse, or >14h on duty).
 */
export function plannerConfig<T extends Partial<RulesConfig>>(segs: Segment[], now: number, cfg: T, precomputedEv?: FullEvaluation): T {
  if (!cfg.shortHaul) return cfg;
  const ev = precomputedEv ?? evaluateLive(segs, { asOf: now, config: cfg });
  return isCurrentShiftShortHaulExempt(ev) ? cfg : { ...cfg, shortHaul: false };
}

/**
 * Web-layer wrapper around engine `evaluate()` closing F-07 without modifying the frozen engine:
 * when `config.shortHaul` is ON and the current shift is extended past hour 14 (16-hour Big Day,
 * Adverse Driving, or elapsed shift time > 840m), re-evaluates with `shortHaul: false` and takes
 * ONLY the current shift's break clocks (`breakRemaining`, `driveSinceBreak`, `driveNow`,
 * `binding`, `mustStopBy`) and `BREAK_30` violations inside the current shift. Past genuine
 * §395.1(e)(1) short-haul days keep their exemption and do not gain false `BREAK_30` violations.
 * Also guards against Adverse + 16-Hour stacking when differing keys map to the same shift (BUG-07a).
 */
export function evaluateLive(raw: Segment[], opts: EvaluateOptions = {}): FullEvaluation {
  let ev = evaluate(raw, opts);
  // BUG-07a evaluation-time guard: if differing keys in adverseShifts and sixteenHourShifts map to
  // the same shift, drop the conflicting sixteenHourShifts key(s) and re-evaluate so no shift stacks past 16h.
  const stackedSixteen = new Set<number>();
  for (const s of ev.shifts) {
    if (s.exceptionKeys.adverse !== null && s.exceptionKeys.sixteen !== null) {
      stackedSixteen.add(s.exceptionKeys.sixteen);
    }
  }
  if (ev.shift.exceptionKeys.adverse !== null && ev.shift.exceptionKeys.sixteen !== null) {
    stackedSixteen.add(ev.shift.exceptionKeys.sixteen);
  }
  if (stackedSixteen.size > 0) {
    const dedupedCfg: RulesConfig = {
      ...ev.config,
      sixteenHourShifts: (ev.config.sixteenHourShifts ?? []).filter((k) => !stackedSixteen.has(k)),
    };
    ev = evaluate(raw, { ...opts, config: dedupedCfg });
  }
  if (!ev.config.shortHaul || !isCurrentShiftExtendedPast14(ev)) return ev;
  const evNoSH = evaluate(raw, { ...opts, config: { ...ev.config, shortHaul: false } });
  const sh = ev.shift;
  const isFresh = sh.anchor === ev.asOf && sh.driveUsed === 0 && sh.windowUsed === 0;
  const curStart = isFresh ? ev.asOf : sh.shiftStart;
  const curEnd = isFresh ? null : sh.shiftEnd;
  const curBreakViols = evNoSH.violations.filter(
    (v) => v.kind === 'BREAK_30' && v.start >= curStart && (curEnd === null || v.start < curEnd),
  );
  const violations = curBreakViols.length
    ? [...ev.violations, ...curBreakViols].sort((a, b) => a.start - b.start)
    : ev.violations;
  const shifts = isFresh
    ? ev.shifts
    : ev.shifts.map((s) => (
        s.shiftStart === sh.shiftStart && s.shiftEnd === sh.shiftEnd
          ? { ...s, driveSinceBreak: evNoSH.shift.driveSinceBreak, breakRemaining: evNoSH.shift.breakRemaining }
          : s
      ));
  return {
    ...ev,
    shift: {
      ...sh,
      driveSinceBreak: evNoSH.shift.driveSinceBreak,
      breakRemaining: evNoSH.shift.breakRemaining,
    },
    noSplit: {
      ...ev.noSplit,
      driveSinceBreak: evNoSH.noSplit.driveSinceBreak,
      breakRemaining: evNoSH.noSplit.breakRemaining,
    },
    shifts,
    driveNow: evNoSH.driveNow,
    binding: evNoSH.binding,
    mustStopBy: evNoSH.mustStopBy,
    violations,
  };
}

export function splitEstimateActive(s: State, now: number): boolean {
  if (!s.segments.some((x) => x.note === ELD_SEED_NOTE)) return false;
  try {
    const ev = evaluateLive(allSegments(s, now), { asOf: now, config: s.config });
    const from = ev.shift.shiftStart - LIMITS.RESET;
    return s.segments.some((x) => !x.tentative && x.note === ELD_SEED_NOTE && x.end > from && x.start <= now);
  } catch { return false; }
}

/* ---------- reading the ELD boxes (patches 8 + 9, whole numbers only — patch 9.2) ---------- */

export type EldEntryRead = { ok: true; minutes: number } | { ok: false; problem: 'fraction' | 'junk' };

/**
 * Reading one hours+minutes pair off an ELD panel — the quick start's four clocks and the
 * drift check's one number share this, so the two panels can never drift apart in how they
 * read a typed clock. The boxes take WHOLE numbers only, and a fraction is refused, never
 * rounded and never converted: patches 8/9 read the boxes with `Math.round`, so "7.25"
 * hours silently became 420 (15 minutes lost — enough to turn a correct log into a
 * "missing" verdict whose back-fill wrote driving that never happened) and "0.5" became
 * 60 (30 invented). There is no safe silent reading of a fraction: rounding invents or
 * destroys minutes, and converting it (7.25 → 7h 15m) guesses that the driver meant a
 * decimal hour rather than a mistyped 7:25. So the entry is refused with the problem
 * named — 'fraction' so the panel can teach the fix (whole hours in the hours box, the
 * rest in minutes), 'junk' for anything else that is not plain digits. An empty box is
 * zero, as it has always been on these panels. The invariant the panels rely on: the
 * minutes used are exactly 60 × (whole hours entered) + (minutes entered).
 */
export function readEldEntry(hoursText: string, minutesText: string): EldEntryRead {
  const box = (t: string): number | 'fraction' | 'junk' => {
    const v = t.trim();
    if (v === '') return 0;
    if (/^\d+$/.test(v)) return Number(v);
    const n = Number(v);
    return Number.isFinite(n) && n >= 0 && v.includes('.') ? 'fraction' : 'junk';
  };
  const h = box(hoursText), m = box(minutesText);
  if (h === 'fraction' || m === 'fraction') return { ok: false, problem: 'fraction' };
  if (h === 'junk' || m === 'junk') return { ok: false, problem: 'junk' };
  return { ok: true, minutes: h * 60 + m };
}

/* ---------- "Check against my ELD" — the drift check (patch 9) ---------- */

/**
 * The note a back-filled row carries. Provenance lives on the row, like the seed's (patch 8):
 * `note` is the field the save validators deliberately leave unchecked (patch 5.2), so a filled
 * row passes validation exactly like a hand-typed one, and the Log shows where it came from.
 */
export const DRIFT_NOTE = 'Drift check';

/**
 * How far apart the ELD's number and the app's may sit and still count as agreement. Both work
 * in whole minutes, but the driver reads the ELD a moment after the app last computed, and a
 * minute or two of reading time is not drift. Past two minutes, the difference is a real gap
 * with a cause, and the check says which direction it runs.
 */
export const DRIFT_TOLERANCE_MIN = 2;

export type DriftVerdict = 'sync' | 'missing' | 'extra';
export interface DriftComparison { appLeft: number; eldLeft: number; gap: number; verdict: DriftVerdict }
/** Carrier-day window [start, end) in epoch minutes for per-day Log ELD comparisons. */
export interface DriftDayWindow { start: number; end: number }

/**
 * The logged record, materialized to `now`: the rows in `segments` that are not flagged
 * tentative, plus the live status — and NOT the tentative list. This is the one selection
 * both sides of the drift check use (the comparison reads it, the fill places into it), and
 * it is the same selection the Patch #7.2 history view makes. What-if rows are plans, not
 * record: they are never evidence about what the driver actually did.
 */
export function loggedSegments(s: State, now: number): Segment[] {
  const logged: Segment[] = s.segments.filter((x) => !x.tentative);
  if (s.current && now > s.current.since) {
    logged.push({ status: s.current.status, start: s.current.since, end: now, note: s.current.note, createdAt: s.current.createdAt ?? Number.MAX_SAFE_INTEGER });
  }
  return logged;
}

/**
 * The drift check's one comparison: the drive time left the driver read off his ELD against the
 * drive time left this app computes for the same moment — computed on the LOGGED RECORD
 * (loggedSegments), not on allSegments. The difference matters: allSegments folds in the
 * tentative list, and a what-if row whose time has gone by — a break the driver planned and
 * then drove through — otherwise inflates this number and steers the verdict. A stale plan
 * must never be able to turn a correct log into a "missing driving" verdict with a fill
 * behind it (patch 9.1; an independent verification probe wrote 30 minutes of driving that
 * never happened exactly that way). Where a stale what-if still inflates the Now screen,
 * the check can therefore disagree with the screen — deliberately: the ELD can only be
 * lined up against what was actually logged.
 *
 * When `day` is passed (Log screen Today compare), evaluation STILL reads the FULL logged
 * history up to `asOf = min(day.end, now)` — never tentative rows and never clipped at
 * `day.start`, so overnight/midnight-crossing shifts and prior rests stay intact and Today's
 * Log compare matches the Now flow identically. Only fill placement (`planDriftFill`) is fenced
 * to `[day.start, min(day.end, now)]`. Past days use `compareDayTotals` (totals-only, no fills).
 *
 * `gap` is ELD minus app. Negative is the dangerous direction: the ELD shows LESS left, so the
 * driver has driven more than the log knows, and every answer the app gives runs optimistic
 * until the missing driving is in. Positive means the app is the pessimist — something the ELD
 * credited (most often a break or an off-duty stretch) is missing from the log. That direction
 * is only ever reported, never "fixed" by taking logged driving back out (see planDriftFill).
 */
export function driftCheck(s: State, eldLeftMin: number, now: number, day?: DriftDayWindow): DriftComparison {
  const asOf = day ? Math.min(day.end, now) : now;
  const ev = evaluateLive(loggedSegments(s, asOf), { asOf, config: s.config });
  const appLeft = Math.max(0, Math.round(ev.shift.driveRemaining));
  const eldLeft = Math.max(0, Math.round(eldLeftMin));
  const gap = eldLeft - appLeft;
  const verdict: DriftVerdict = Math.abs(gap) <= DRIFT_TOLERANCE_MIN ? 'sync' : gap < 0 ? 'missing' : 'extra';
  return { appLeft, eldLeft, gap, verdict };
}

export interface DriftFillPlan { start: number; end: number; filled: number; remainder: number }

/**
 * Where a back-fill of `minutes` of missing driving can honestly go: ONE Driving block in an
 * unlogged stretch of the logged record, anchored at that stretch's end so it butts against
 * whatever the driver did next — usually the status he is in now, which is what makes "you
 * started driving earlier than you tapped" read as one run of driving.
 *
 * Which stretch: the most recent one that can hold the whole gap. If none can, the most recent
 * stretch there is fills what fits and `remainder` names the rest — the fill is never split
 * across the day and never forced. The fences, all deliberate:
 *  - Logged rows only (both unscoped Now flow and day-fenced Today flow). Tentative (what-if)
 *    rows are never read and never touched, and the fill takes only time no logged row claims
 *    in the resolved timeline — it overlaps nothing.
 *  - When `day` is provided, the full logged record is normalized first (preserving cross-day
 *    context) and only the candidate unlogged stretches are fenced strictly to
 *    [day.start, min(day.end, now)]; a fill that would fall outside the window is never offered.
 *  - Never past now, and never before the record begins: the time before the first row is the
 *    driver's stated beginning, not a hole to fill.
 *  - The fill only ever ADDS driving. Nothing here deletes, shortens or re-statusses a row, in
 *    either drift direction — a re-sync must not be a tool for erasing duty.
 * Returns null when the record has no unlogged stretch at all.
 */
export function planDriftFill(s: State, minutes: number, now: number, day?: DriftDayWindow): DriftFillPlan | null {
  const want = Math.max(0, Math.round(minutes));
  if (want <= 0) return null;
  if (day) {
    const dayStart = day.start;
    const dayEnd = Math.min(day.end, now);
    if (dayEnd <= dayStart) return null;
    const logged = loggedSegments(s, dayEnd);
    if (logged.length === 0) return null;
    const rows = normalize(logged, { merge: false });
    const stretches: { start: number; end: number }[] = [];
    let prevEnd: number | null = null;
    for (const r of rows) {
      const end = Math.min(r.start, dayEnd);
      if (prevEnd !== null && end > prevEnd) {
        const a = Math.max(prevEnd, dayStart);
        if (end > a) stretches.push({ start: a, end });
      }
      prevEnd = prevEnd === null ? r.end : Math.max(prevEnd, r.end);
    }
    if (prevEnd !== null && dayEnd > prevEnd) {
      const a = Math.max(prevEnd, dayStart);
      if (dayEnd > a) stretches.push({ start: a, end: dayEnd });
    }
    if (stretches.length === 0) return null;
    const whole = [...stretches].reverse().find((g) => g.end - g.start >= want);
    const best = whole ?? stretches[stretches.length - 1];
    const filled = Math.min(want, best.end - best.start);
    const start = best.end - filled;
    const end = best.end;
    if (filled <= 0 || start < dayStart || end > dayEnd) return null;
    return { start, end, filled, remainder: want - filled };
  }
  const logged = loggedSegments(s, now);
  if (logged.length === 0) return null;
  const rows = normalize(logged, { merge: false });
  const stretches: { start: number; end: number }[] = [];
  let prevEnd: number | null = null;
  for (const r of rows) {
    // A stretch is clipped to `now`: a logged row can be dated in the future (an import can
    // carry one — the engine warns about them rather than refusing them), and the unlogged
    // time in front of such a row runs past the present. None of that time exists yet, so
    // no fill minute may land in it (patch 9.1; an independent verification probe wrote a
    // fill at 12:10–13:00 with now at 12:00 before this clip).
    const end = Math.min(r.start, now);
    if (prevEnd !== null && end > prevEnd) stretches.push({ start: prevEnd, end });
    prevEnd = prevEnd === null ? r.end : Math.max(prevEnd, r.end);
  }
  if (prevEnd !== null && now > prevEnd) stretches.push({ start: prevEnd, end: now });
  if (stretches.length === 0) return null;
  const whole = [...stretches].reverse().find((g) => g.end - g.start >= want);
  const best = whole ?? stretches[stretches.length - 1];
  const filled = Math.min(want, best.end - best.start);
  return { start: best.end - filled, end: best.end, filled, remainder: want - filled };
}

export type DayTotalVerdict = 'sync' | 'more' | 'less';
export interface DayTotalDiff {
  appMin: number;
  eldMin: number;
  /** eldMin - appMin. Positive = ELD shows more; negative = ELD shows less. */
  diff: number;
  verdict: DayTotalVerdict;
}
export interface DayTotalsComparison {
  driving: DayTotalDiff | null;
  onDuty: DayTotalDiff | null;
  verdict: 'sync' | 'diff';
}

/**
 * Logged totals (in whole minutes) for a single carrier day [day.start, min(day.end, now)).
 * Reads LOGGED rows only (loggedSegments — never tentative what-if rows), resolved via the
 * engine's normalize() so overlapping entries are settled the exact way the clocks settle them.
 */
export function loggedDayTotals(s: State, now: number, day: DriftDayWindow): Record<DutyStatus, number> {
  const totals: Record<DutyStatus, number> = { OFF: 0, SB: 0, D: 0, ON: 0 };
  const until = Math.min(day.end, now);
  if (until <= day.start) return totals;
  const resolved = normalize(loggedSegments(s, until), { merge: false });
  for (const r of resolved) {
    if (r.end <= day.start || r.start >= until) continue;
    const a = Math.max(r.start, day.start);
    const b = Math.min(r.end, until);
    if (b > a) totals[r.status] += b - a;
  }
  return totals;
}

/**
 * Past-day ELD Daily Log totals comparison (totals-only; never offers or plans a fill).
 * Compares the ELD Daily Log's Driving and/or On-Duty totals against the app's logged totals
 * for that carrier day, using DRIFT_TOLERANCE_MIN (2m) for in-sync agreement.
 */
export function compareDayTotals(
  s: State,
  eld: { driving?: number | null; onDuty?: number | null },
  now: number,
  day: DriftDayWindow,
): DayTotalsComparison {
  const app = loggedDayTotals(s, now, day);
  const cmpOne = (appMin: number, eldMin: number | null | undefined): DayTotalDiff | null => {
    if (eldMin === null || eldMin === undefined) return null;
    const a = Math.max(0, Math.round(appMin));
    const e = Math.max(0, Math.round(eldMin));
    const diff = e - a;
    const verdict: DayTotalVerdict = Math.abs(diff) <= DRIFT_TOLERANCE_MIN ? 'sync' : diff > 0 ? 'more' : 'less';
    return { appMin: a, eldMin: e, diff, verdict };
  };
  const driving = cmpOne(app.D, eld.driving);
  const onDuty = cmpOne(app.ON, eld.onDuty);
  const verdict: 'sync' | 'diff' =
    (!driving || driving.verdict === 'sync') && (!onDuty || onDuty.verdict === 'sync') ? 'sync' : 'diff';
  return { driving, onDuty, verdict };
}

/* ---------- Patch 10: load-verdict advice + the Why counterfactual ----------
 * Display-only. Nothing here writes state or a log row: every number is produced by running the
 * EXISTING engine (planTrip / planTripAll / evaluate / driveAgainAt) on modified inputs — a later
 * departure, an added rest — never by new rule math in this file.
 */

/** The plan the verdict screen stands on: earliest arrival, ties to the simplest strategy.
 *  The same rule as app.tsx's earliestStrategy — keep the two in step. */
export function verdictPlan(both: Record<TripStrategy, TripPlan>): TripPlan {
  const key = TRIP_STRATEGIES.reduce<TripStrategy>((a, k) => (both[k].arrival < both[a].arrival ? k : a), TRIP_STRATEGIES[0]);
  return both[key];
}

/** How far past the planned departure the "leave by" search may look (12 hours). */
export const LATEST_DEPARTURE_SPAN_MIN = 720;

/**
 * Long stops a plan makes EN ROUTE: rests of 10 hours or more (a reset, a recap wait, a
 * restart) inserted between departure and the last driving minute. A rest counts as ONE
 * stop however the planner steps it: contiguous OFF/SB steps merge into a single run,
 * because a reset planned as OFF 30 + OFF 570 ("extend to a full 10") is one 10-hour
 * stop, not zero stops (checkpoint 1, D3 — counting single steps let that shape slip
 * through and the leave-by line named a departure 40 minutes too late). Non-contiguous
 * legs do NOT merge: a split's 7-hour sleeper leg separated by driving is not a
 * continuous 10-hour rest, and this count stays blind to it by definition.
 *
 * Each run is measured only over [departure, driveEnd): the pre-departure wait row is
 * a step too, but it is the driver's own wait, not a stop the trip costs him — a run
 * that is only the wait row measures zero here however long he waits — and the
 * receiver dwell sits after the wheels stop and is likewise his own plan.
 */
const longStops = (plan: TripPlan, departure: number): number => {
  let stops = 0;
  let runStart: number | null = null;
  let runEnd = 0;
  const flush = () => {
    if (runStart !== null && Math.min(runEnd, plan.driveEnd) - Math.max(runStart, departure) >= LIMITS.RESET) stops++;
    runStart = null;
  };
  for (const st of plan.steps) {
    const g = st.segment;
    if (g.status === 'OFF' || g.status === 'SB') {
      if (runStart !== null && g.start <= runEnd) { if (g.end > runEnd) runEnd = g.end; }
      else { flush(); runStart = g.start; runEnd = g.end; }
    } else flush();
  }
  flush();
  return stops;
};

/**
 * The latest minute the driver can start this load and still run it the way it is planned — or
 * null when no honest answer exists inside the search window. "The way it is planned" is the
 * only departure boundary this simulation has: the planner will complete the load from almost
 * any departure by inserting a 10-hour stop en route, so bare feasibility never turns. What
 * turns is the trip's shape. The answer is the last departure whose winning plan needs no MORE
 * ≥10-hour stops than the planned departure's plan — leave later than that and the load costs
 * an extra long stop (and arrives that much later). The search stays inside the run containing
 * the planned departure: a coarse 60-minute scan with the verdict's own winning strategy finds
 * the bracket where that run ends, and the bracket is then walked MINUTE BY MINUTE with the
 * scan oracle itself — the stop count is not monotone in departure time (a rest planned as
 * one step at one minute can be two steps at the next), so a binary search can land on the
 * wrong side of a notch (checkpoint 1, D3). The boundary is finally confirmed against the
 * full verdict computation (planTripAll), which may only pull it EARLIER, never later: if
 * the verdict's own winning plan already needs an extra stop at the scan's boundary minute,
 * the walk continues down to where the verdict agrees — the printed minute must be safe
 * under both readings of the trip's shape.
 */
export function latestLegalDeparture(segs: Segment[], input: TripInput, strategy: TripStrategy, waitStatus: DutyStatus): number | null {
  const planned = input.departure;
  // The wait between now and a later departure must be modelled, never left as a gap: the
  // engine reads unlogged time as off duty, which would hand the driver rest he may not take.
  // `waitStatus` is the status the driver said the wait will be (or, for a leave-now check, the
  // status he is in — on duty when driving or unset, the careful side that earns no rest credit).
  const waitFrom = input.untilDeparture?.from ?? planned;
  const effectiveCfg = input.config ? plannerConfig(segs, waitFrom, input.config) : input.config;
  const sim = (dep: number): TripInput => ({ ...input, ...(effectiveCfg ? { config: effectiveCfg } : {}), departure: dep, untilDeparture: { from: waitFrom, status: waitStatus, label: 'Waiting until departure' } });
  const baseStops = longStops(verdictPlan(planTripAll(segs, sim(planned))), planned);
  const quick = (dep: number) => { const p = planTrip(segs, { ...sim(dep), restStrategy: strategy }); return p.feasible && longStops(p, dep) <= baseStops; };
  const full = (dep: number) => { const p = verdictPlan(planTripAll(segs, sim(dep))); return p.feasible && longStops(p, dep) <= baseStops; };
  if (!quick(planned)) return null; // caller only asks on a Yes verdict; the scan strategy must agree there
  let lastOk = 0, firstBad = -1;
  for (let off = 60; off <= LATEST_DEPARTURE_SPAN_MIN; off += 60) {
    if (quick(planned + off)) lastOk = off; else { firstBad = off; break; }
  }
  if (firstBad === -1) return null; // still the same shape at the cap — no true "latest" inside the window to name
  // Per-minute walk of the final bracket: the first minute whose plan changes shape
  // ends the run, whatever the count does afterwards (see the header: not monotone).
  let boundary = planned + lastOk;
  for (let m = planned + lastOk + 1; m <= planned + firstBad; m++) {
    if (!quick(m)) break;
    boundary = m;
  }
  // Confirm against the verdict computation itself: the verdict's winning plan may
  // only move the boundary earlier. (It never has to move it later: the boundary is
  // defined by the planned strategy's shape, and where the verdict switches to a
  // split plan past it — a 7-hour sleeper leg this count is blind to — the printed
  // minute still names a departure that runs the load the way it was planned.)
  if (!full(boundary)) {
    let fixed = -1;
    for (let d = boundary - 1; d >= planned; d--) if (full(d)) { fixed = d; break; }
    if (fixed === -1) return null;
    boundary = fixed;
  }
  return boundary;
}

/** The most pre-departure rest the smallest-fix search may offer (10 hours). */
export const SMALLEST_FIX_CAP_MIN = 600;

/**
 * On a No verdict: the smallest added rest before departure (15-minute steps, up to 10 hours)
 * that flips the load to legal, with the winning plan at that rest — or null when no amount in
 * range flips it. The rest is modelled exactly the way the app models the wait itself: the
 * driver's stated wait stays a row in the record, and the extra rest becomes the plan's
 * untilDeparture lead (off duty, ending at the shifted departure). Every candidate is judged by
 * the full verdict computation. Rest only ever helps these clocks, so the first feasible step is
 * found by binary search; both neighbours of the answer are real verdicts, so the printed claim
 * ("this much flips it") is verified even where the monotonicity assumption is only approximate.
 */
export function smallestRestFix(segs: Segment[], input: TripInput): { minutes: number; plan: TripPlan } | null {
  const planned = input.departure;
  const hist = [...segs];
  if (input.untilDeparture && input.untilDeparture.from < planned) {
    const u = input.untilDeparture;
    hist.push({ status: u.status, start: u.from, end: planned, tentative: true, note: u.label ?? 'Until departure' });
  }
  const effectiveCfg = input.config ? plannerConfig(hist, planned, input.config) : input.config;
  const at = (r: number) => verdictPlan(planTripAll(hist, {
    ...input, ...(effectiveCfg ? { config: effectiveCfg } : {}), departure: planned + r,
    untilDeparture: { from: planned, status: 'OFF' as DutyStatus, label: 'Extra rest before departure' },
  }));
  const top = at(SMALLEST_FIX_CAP_MIN);
  if (!top.feasible) return null;
  let lo = 0, hi = SMALLEST_FIX_CAP_MIN / 15; // step indices; step hi is feasible, step 0 is the No verdict itself
  while (hi - lo > 1) { const mid = (lo + hi) >> 1; if (at(mid * 15).feasible) hi = mid; else lo = mid; }
  const plan = at(hi * 15);
  return plan.feasible ? { minutes: hi * 15, plan } : null;
}

export type WhyLever =
  | { kind: 'rest'; minutes: number; status: 'OFF' | 'SB'; stopBy: number }
  | { kind: 'recap'; at: number; dropsOff: number; available: number };

/**
 * The Why sheet's counterfactual: what single change hands the driver more driving time.
 * The lever is added rest from now (15-minute steps, up to 10 hours), judged by re-running
 * evaluate() on the logged record extended with that rest — the same construction driveAgainAt
 * uses. When the cycle binds and no rest in range changes the answer, the true lever is the
 * next recap gain-back, taken from the evaluation's own forecast. Null when nothing in range
 * changes the answer — the sheet then omits the line rather than guessing. Callers pass the
 * logged record (tentative what-if rows excluded, again driveAgainAt's convention) and the
 * evaluation computed from it.
 */
export function whyLever(segs: Segment[], config: RulesConfig, now: number, ev: FullEvaluation): WhyLever | null {
  const logged = pruneHistory(segs.filter((x) => !x.tentative), now, config);
  const evalRest = (r: number, status: 'OFF' | 'SB') =>
    evaluateLive([...logged, { status, start: now, end: now + r }], { asOf: now + r, config });
  // The payoff is DRIVING time regained, never the wall clock: any pause pushes a stop-by time
  // later minute-for-minute while the binding clock waits, so comparing stop-by times would
  // call every rest a lever. A rest only changes the answer when it hands back driving time the
  // driver does not already have — a break taken, a split paired, a reset completed, cycle
  // hours rolled off. While he cannot drive at all, the bar is the driving time the SHORTEST
  // restoring rest would give him: a longer rest must beat that, not merely restore it.
  let baseDrive: number | null = null;
  let firstStep = 1;
  let resumedBinding: string | null = null;
  if (ev.driveNow > 0) {
    baseDrive = ev.driveNow;
  } else {
    const againCfg = config.shortHaul && !isCurrentShiftShortHaulExempt(ev) ? { ...config, shortHaul: false } : config;
    const again = driveAgainAt(logged, { asOf: now, config: againCfg }, 'OFF');
    if (again !== null && again - now <= SMALLEST_FIX_CAP_MIN) {
      const resumed = evaluateLive([...logged, { status: 'OFF' as DutyStatus, start: now, end: again }], { asOf: again, config });
      if (resumed.driveNow > 0) { baseDrive = resumed.driveNow; firstStep = Math.floor((again - now) / 15) + 1; resumedBinding = resumed.binding; }
    }
  }
  if (baseDrive !== null) {
    for (let step = firstStep; step <= SMALLEST_FIX_CAP_MIN / 15; step++) {
      const r = step * 15;
      for (const status of ['SB', 'OFF'] as const) {
        const e2 = evalRest(r, status);
        if (e2.driveNow > baseDrive) return { kind: 'rest', minutes: r, status, stopBy: e2.mustStopBy };
      }
    }
  }
  // The cycle is the lever when it binds now — or when it is what binds once the shortest
  // restoring rest is taken (a dead window in front of a nearly-dead cycle: the reset is
  // already assumed in the baseline above, and only the recap moves what comes after it).
  if (ev.binding === 'CYCLE' || resumedBinding === 'CYCLE') {
    const f = ev.cycle.forecast.find((x) => x.dayStart > now && x.dropsOff > 0);
    if (f) return { kind: 'recap', at: f.dayStart, dropsOff: f.dropsOff, available: f.availableAtStart };
  }
  return null;
}

export const STATUS_LABEL: Record<DutyStatus, string> = { OFF: 'Off Duty', SB: 'Sleeper', D: 'Driving', ON: 'On Duty' };
// Sleeper has its own colour: the accent is the ice blue of the dials and links in the cab look.
export const STATUS_COLOR: Record<DutyStatus, string> = { OFF: 'var(--muted)', SB: 'var(--sb)', D: 'var(--good)', ON: 'var(--warn)' };

/**
 * 'night' is the default dark palette and needs no attribute — `:root` carries the deep-navy palette.
 * 'day' sets `data-theme="day"` on the document root.
 * 'winddown' sets `data-theme="winddown"` — a manual-only warm, dimmer night appearance for end of shift.
 * Not part of the export: this is a device preference, like `logResolved`, and a restored backup should
 * not change how your screen looks.
 */
export type Theme = 'night' | 'day' | 'winddown';

/** Does the phone itself run dark? Guarded like everything DOM here: the node harness has no window. */
export function devicePrefersDark(): boolean {
  try {
    return typeof window !== 'undefined' && typeof window.matchMedia === 'function'
      && window.matchMedia('(prefers-color-scheme: dark)').matches;
  } catch { return false; }
}

/**
 * The theme the screen actually wears (patch 7 + wind-down). A theme the driver picked by hand always wins.
 * Until then the stored value is only the old day default nobody chose, so the screen follows the
 * phone: dark phone, night palette — no more light blast in a dark cab at 3 a.m. Wind-down is manual
 * only and is never entered automatically. `prefersDark` is a parameter so the rule is testable without
 * a DOM; callers pass devicePrefersDark().
 */
export function effectiveTheme(s: Pick<State, 'theme' | 'themeChosen'>, prefersDark: boolean): Theme {
  if (s.themeChosen) return s.theme;
  return prefersDark ? 'night' : 'day';
}

export function applyTheme(t: Theme, chromeOverride?: string) {
  if (typeof document === 'undefined') return; // the node test harness has no DOM
  const root = document.documentElement;
  if (t === 'day') root.setAttribute('data-theme', 'day');
  else if (t === 'winddown') root.setAttribute('data-theme', 'winddown');
  else root.removeAttribute('data-theme');
  // Keep the browser chrome (address bar, status bar, PWA title bar) on the ACTIVE palette. Hardcoded
  // in index.html it would show a dark strip above the light app on a fresh install.
  const meta = document.querySelector('meta[name="theme-color"]');
  // The page colour of each palette (--bg in styles.css; the smoke test holds the three together).
  if (meta) meta.setAttribute('content', chromeOverride ?? (t === 'day' ? '#e4e9ee' : t === 'winddown' ? '#0e0a07' : '#06112e'));
}

/** The hour (0–23) an epoch minute falls in on the DEVICE's own clock — what "at night" means for a screen rule. */
export function deviceHour(min: number): number {
  try {
    return Number(new Intl.DateTimeFormat('en-US', { timeZone: deviceTz, hour: 'numeric', hourCycle: 'h23' }).format(new Date(min * 60000))) % 24;
  } catch { return new Date(min * 60000).getHours(); }
}
/**
 * The night window of decision D1-A (patch 16): 19:00–07:00 on the phone's own clock. While the
 * driving view is up inside that window and the setting is on, the screen wears a dark palette —
 * a light-mode phone otherwise drives all night under a lit panel (brainstorm P1b: the calm day
 * driving view measures L ≥ 0.81, lit for hours). If the driver manually chose Wind-down, keep it
 * since it is already dimmer than night.
 */
export function darkDriveAtNightApplies(s: Pick<State, 'darkDriveAtNight'>, nowMinutes: number): boolean {
  if (!s.darkDriveAtNight) return false;
  const h = deviceHour(nowMinutes);
  return h >= 19 || h < 7;
}
/** The theme the screen actually wears: the driving view's night rule sits on top of the effective theme, and only while that view is up. */
export function screenTheme(s: State, prefersDark: boolean, drivingViewUp: boolean, nowMinutes: number): Theme {
  const eff = effectiveTheme(s, prefersDark);
  if (drivingViewUp && darkDriveAtNightApplies(s, nowMinutes)) return eff === 'winddown' ? 'winddown' : 'night';
  return eff;
}
/** The zone pair the two-zones line names, device zone first: the acknowledgement stores this string (patch 16). */
export const zonePair = (s: Pick<State, 'config'>): string => `${deviceTz}|${s.config.timeZone}`;
/** Sub-statuses drivers think in. For HOS math PC is plain OFF and YM is plain ON (§395.2 / FMCSA guidance). */
export const SUB_STATUS: Record<string, string> = { PC: 'Personal conveyance', YM: 'Yard move' };
/**
 * Whether a row's label still fits its status. Personal conveyance is off duty and a yard move is on duty
 * (49 CFR 395 guidance; the ELD records them as special categories of those two), and a break is logged off
 * or on duty, never Driving or Sleeper. An edit that moves a row out of its status drops the label, or a
 * personal-conveyance row edited to Driving would read "Personal conveyance (D)". Other notes always fit.
 */
export function noteFits(note: string | undefined, status: DutyStatus): boolean {
  if (!note || typeof note !== 'string') return true;
  if (note === 'PC') return status === 'OFF';
  if (note === 'YM') return status === 'ON';
  if (note.startsWith(BREAK_NOTE)) return status === 'OFF' || status === 'ON';
  return true;
}
export function segLabel(status: DutyStatus, note?: string): string {
  // Notes are deliberately unvalidated at rest; a non-string one that slipped a path reads
  // as no note rather than throwing out of a renderer (break-test #7).
  const n = typeof note === 'string' ? note : undefined;
  if (n && n.startsWith(BREAK_NOTE) && n.length > BREAK_NOTE.length) return `${n.slice(BREAK_NOTE.length)} (${status})`;
  return n && SUB_STATUS[n] ? `${SUB_STATUS[n]} (${status})` : STATUS_LABEL[status];
}

/** Everything a bug report or backup export needs. Carries the active driver's name, never other drivers or PINs. */
export function exportState(s: State, driverName?: string): string {
  const name = driverName !== undefined ? driverName : getActiveDriverName();
  return JSON.stringify({
    v: 1,
    exported: new Date().toISOString(),
    tz: Intl.DateTimeFormat().resolvedOptions().timeZone,
    ua: navigator.userAgent,
    ...(name ? { driverName: name } : {}),
    segments: s.segments,
    tentative: s.tentative,
    current: s.current,
    config: s.config,
    mph: s.mph,
    trip: s.trip,
    split: s.split,
    loadCheck: s.loadCheck,
    weekPlan: s.weekPlan,
    nowOverride: s.nowOverride,
  });
}
