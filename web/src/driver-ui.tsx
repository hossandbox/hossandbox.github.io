import { useEffect, useRef, useState } from 'preact/hooks';
import type { Segment } from '../../engine/src/index.ts';
import {
  DEFAULT_DRIVER_NAME,
  MAX_DRIVER_NAME_LEN,
  driverInitials,
  sanitizeDriverName,
} from './drivers.ts';
import { renameActiveDriver } from './store.ts';

/** Verbatim non-ELD disclaimer shared by Startup Disclosure and Settings → About. */
export const CLOCK14_DISCLAIMER_TEXT =
  "Clock 14 — HOS What-If Planner. It is not an ELD, is not FMCSA-registered, and does not replace your record of duty status. Your official log and your carrier's ELD govern. Rules: 49 CFR 395.1(b)(1), (g), (o), 395.3; FMCSA HOS FAQ (Nov 2020). Property-carrying, US interstate drivers only — no passenger, Canada, Alaska or oilfield rules.";

/** Launch intro timing constants (introtrim/startup: 2.5s total; fade-to-navy completes at 2.5s). */
export const INTRO_VIDEO_SRC = './intro-3s.mp4';
export const INTRO_DURATION_MS = 2500;
export const INTRO_FADE_IN_DELAY_MS = 60;
export const INTRO_FADE_IN_MS = 220;
export const INTRO_FADE_OUT_MS = 220;
export const INTRO_FADE_OUT_START_MS = INTRO_DURATION_MS - INTRO_FADE_OUT_MS;
export const INTRO_STALL_FALLBACK_MS = 1200;
export const INTRO_FALLBACK_HOLD_MS = 900;
export const INTRO_HARD_TIMEOUT_MS = 3000;

export type IntroPhase = 'black-in' | 'playing' | 'fallback' | 'black-out';

const introPrefersReducedMotion = (): boolean =>
  typeof window !== 'undefined'
  && typeof window.matchMedia === 'function'
  && window.matchMedia('(prefers-reduced-motion: reduce)').matches;

/** One-time legal disclosure modal ("Before you start") — the app's non-ELD legal fence. */
export function DisclosureModal({ onAccept, closing = false }: { onAccept: () => void; closing?: boolean }) {
  return (
    <div
      class={`backdrop${closing ? ' is-closing' : ''}`}
      role={closing ? undefined : 'dialog'}
      aria-modal={closing ? undefined : 'true'}
      aria-labelledby={closing ? undefined : 'disclaimer-title'}
      inert={closing || undefined}
      aria-hidden={closing || undefined}
    >
      <div class="modal">
        <h2 id="disclaimer-title">Before you start</h2>
        <p class="small">{CLOCK14_DISCLAIMER_TEXT}</p>
        <button type="button" class="primary" onClick={onAccept}>Understood — don't show again</button>
      </div>
    </div>
  );
}

/**
 * Full-screen 2.5-second cold-launch teaser intro (introtrim/startup).
 * Sequence: BLACK → quick fade IN → muted playsinline autoplay video → quick fade to deep NAVY completing at 2.5s → Now.
 * Tap anywhere skips immediately. Hard 3.0s safety timeout (+500ms margin) guarantees the user never stalls on black;
 * video error or blocked autoplay falls back gracefully to static splash art; reduced motion skips video.
 */
export function LaunchIntro({ onDone }: { onDone: () => void }) {
  const reduced = introPrefersReducedMotion();
  const [phase, setPhase] = useState<IntroPhase>('black-in');
  const [failed, setFailed] = useState(false);

  const videoRef = useRef<HTMLVideoElement | null>(null);
  const phaseRef = useRef<IntroPhase>('black-in');
  const doneRef = useRef(false);
  const mountedAtRef = useRef<number>(Date.now());
  const onDoneRef = useRef(onDone);
  onDoneRef.current = onDone;

  const timersRef = useRef<{
    fadeIn: ReturnType<typeof setTimeout> | null;
    stall: ReturnType<typeof setTimeout> | null;
    fadeOut: ReturnType<typeof setTimeout> | null;
    done: ReturnType<typeof setTimeout> | null;
    hard: ReturnType<typeof setTimeout> | null;
  }>({ fadeIn: null, stall: null, fadeOut: null, done: null, hard: null });

  const clearAllTimers = () => {
    const t = timersRef.current;
    if (t.fadeIn !== null) { clearTimeout(t.fadeIn); t.fadeIn = null; }
    if (t.stall !== null) { clearTimeout(t.stall); t.stall = null; }
    if (t.fadeOut !== null) { clearTimeout(t.fadeOut); t.fadeOut = null; }
    if (t.done !== null) { clearTimeout(t.done); t.done = null; }
    if (t.hard !== null) { clearTimeout(t.hard); t.hard = null; }
  };

  const setPhaseSync = (next: IntroPhase) => {
    phaseRef.current = next;
    setPhase(next);
  };

  const finishNow = () => {
    if (doneRef.current) return;
    doneRef.current = true;
    clearAllTimers();
    try {
      const v = videoRef.current;
      if (v && typeof v.pause === 'function') v.pause();
    } catch { /* ignore */ }
    onDoneRef.current();
  };

  const startBlackOut = () => {
    if (doneRef.current || phaseRef.current === 'black-out') return;
    const t = timersRef.current;
    if (t.fadeIn !== null) { clearTimeout(t.fadeIn); t.fadeIn = null; }
    if (t.stall !== null) { clearTimeout(t.stall); t.stall = null; }
    if (t.fadeOut !== null) { clearTimeout(t.fadeOut); t.fadeOut = null; }
    setPhaseSync('black-out');
    t.done = setTimeout(() => {
      t.done = null;
      finishNow();
    }, INTRO_FADE_OUT_MS);
  };

  const scheduleFadeOut = (elapsed: number): boolean => {
    const t = timersRef.current;
    if (doneRef.current || phaseRef.current === 'black-out') return true;
    if (t.fadeOut !== null) return false;
    const fadeOutWait = Math.max(0, INTRO_FADE_OUT_START_MS - elapsed);
    if (fadeOutWait === 0) {
      startBlackOut();
      return true;
    }
    t.fadeOut = setTimeout(() => {
      t.fadeOut = null;
      startBlackOut();
    }, fadeOutWait);
    return false;
  };

  const enterPlaying = () => {
    if (doneRef.current || phaseRef.current !== 'black-in') return;
    const t = timersRef.current;
    if (t.stall !== null) { clearTimeout(t.stall); t.stall = null; }
    const elapsed = Date.now() - mountedAtRef.current;
    if (scheduleFadeOut(elapsed)) return;
    const wait = Math.max(0, INTRO_FADE_IN_DELAY_MS - elapsed);
    if (wait === 0) {
      setPhaseSync('playing');
      return;
    }
    if (t.fadeIn !== null) return;
    t.fadeIn = setTimeout(() => {
      t.fadeIn = null;
      if (!doneRef.current && phaseRef.current === 'black-in') {
        setPhaseSync('playing');
      }
    }, wait);
  };

  const enterFallback = () => {
    if (doneRef.current || phaseRef.current === 'black-out' || phaseRef.current === 'fallback') return;
    const t = timersRef.current;
    if (t.fadeIn !== null) { clearTimeout(t.fadeIn); t.fadeIn = null; }
    if (t.stall !== null) { clearTimeout(t.stall); t.stall = null; }
    if (t.fadeOut !== null) { clearTimeout(t.fadeOut); t.fadeOut = null; }
    setFailed(true);
    setPhaseSync('fallback');
    const elapsed = Date.now() - mountedAtRef.current;
    const hold = Math.min(INTRO_FALLBACK_HOLD_MS, Math.max(0, INTRO_FADE_OUT_START_MS - elapsed));
    t.fadeOut = setTimeout(() => {
      t.fadeOut = null;
      startBlackOut();
    }, hold);
  };

  useEffect(() => {
    if (reduced) {
      finishNow();
      return;
    }
    mountedAtRef.current = Date.now();
    // Hard safety timeout: NEVER leave the user stuck on black even if video stalls or fails.
    timersRef.current.hard = setTimeout(() => {
      timersRef.current.hard = null;
      finishNow();
    }, INTRO_HARD_TIMEOUT_MS);

    const v = videoRef.current;
    if (v) {
      try {
        v.muted = true;
        v.defaultMuted = true;
        v.playsInline = true;
      } catch { /* ignore in synthetic DOM */ }
      if (typeof v.play === 'function') {
        timersRef.current.stall = setTimeout(() => {
          timersRef.current.stall = null;
          if (!doneRef.current && phaseRef.current === 'black-in') {
            enterFallback();
          }
        }, INTRO_STALL_FALLBACK_MS);
        try {
          const playRes = v.play();
          if (playRes && typeof playRes.then === 'function') {
            playRes.then(() => enterPlaying(), () => enterFallback());
          }
        } catch {
          enterFallback();
        }
      } else {
        // Synthetic DOM environment (no HTMLMediaElement.play): progress cleanly black-in → playing.
        enterPlaying();
      }
    } else {
      enterFallback();
    }

    return () => {
      clearAllTimers();
    };
  }, [reduced]);

  if (reduced) return null;

  return (
    <div
      class={`launch-intro is-${phase}`}
      data-launch-intro="1"
      data-intro-phase={phase}
      role="button"
      tabIndex={0}
      aria-label="Clock 14 intro — tap anywhere to skip"
      onClick={finishNow}
      onKeyDown={(e) => {
        if (e.key === 'Enter' || e.key === ' ' || e.key === 'Escape') {
          e.preventDefault();
          finishNow();
        }
      }}
    >
      {!failed ? (
        <video
          ref={videoRef}
          class="launch-intro-video"
          data-intro-video="1"
          src={INTRO_VIDEO_SRC}
          muted
          playsInline
          autoPlay
          preload="auto"
          controls={false}
          disablePictureInPicture
          disableRemotePlayback
          aria-hidden="true"
          onPlaying={enterPlaying}
          onTimeUpdate={(e) => {
            const v = e.currentTarget as HTMLVideoElement | null;
            if (v && Number.isFinite(v.currentTime) && v.currentTime * 1000 >= INTRO_FADE_OUT_START_MS) {
              startBlackOut();
            }
          }}
          onEnded={startBlackOut}
          onError={enterFallback}
        />
      ) : (
        <div class="launch-intro-fallback" data-intro-fallback="1" aria-hidden="true" />
      )}
    </div>
  );
}

/** Single-profile driver name editor in Settings (no PIN, no multi-driver switching/adding). */
export function DriverSettingsCard({ driverName }: { driverName: string }) {
  const effectiveName = driverName || DEFAULT_DRIVER_NAME;
  const [nameInput, setNameInput] = useState(effectiveName);
  const [msg, setMsg] = useState<string | null>(null);
  const [err, setErr] = useState<string | null>(null);

  useEffect(() => {
    setNameInput(effectiveName);
  }, [effectiveName]);

  const onSave = (e: Event) => {
    e.preventDefault();
    const res = renameActiveDriver(nameInput);
    if (!res.ok) {
      setErr(res.error);
      setMsg(null);
      return;
    }
    setErr(null);
    setMsg('Driver name saved.');
  };

  const unchanged = sanitizeDriverName(nameInput) === effectiveName;

  return (
    <section class="card driver-settings-card" data-driver-settings="1">
      <h2>Driver</h2>
      <div class="driver-card-id">
        <span class="driver-avatar" aria-hidden="true">{driverInitials(effectiveName)}</span>
        <div class="driver-card-meta">
          <b>{effectiveName}</b>
          <span class="muted small">Used in Settings, JSON exports, and planning worksheets</span>
        </div>
      </div>
      <form class="driver-name-form" data-driver-name-form="1" onSubmit={onSave}>
        <label>
          Driver name
          <input
            type="text"
            maxLength={MAX_DRIVER_NAME_LEN}
            autoComplete="off"
            placeholder={DEFAULT_DRIVER_NAME}
            value={nameInput}
            data-driver-name-input="1"
            onInput={(e) => {
              setNameInput((e.target as HTMLInputElement).value);
              setErr(null);
              setMsg(null);
            }}
          />
        </label>
        {err && <div class="warnbox small" role="alert" data-driver-name-err="1">{err}</div>}
        {msg && <p class="ok small" role="status" data-driver-name-saved="1">{msg}</p>}
        <button type="submit" class="primary" data-driver-name-save="1" disabled={unchanged}>
          Save name
        </button>
      </form>
    </section>
  );
}

/**
 * Pure virtual sample shift for the first-run walkthrough & simplified first screen.
 * Gives a first-time driver a realistic mid-shift answer (6h 00m driving left, 8h 00m shift window,
 * 7h 30m to next break, and a real 24-hour RODS grid) without writing fake entries to storage.
 */
export function buildSampleShift(now: number): Segment[] {
  return [
    { status: 'OFF', start: now - 960, end: now - 360, createdAt: 1 },
    { status: 'ON', start: now - 360, end: now - 330, createdAt: 2 },
    { status: 'D', start: now - 330, end: now - 60, createdAt: 3 },
    { status: 'OFF', start: now - 60, end: now - 30, note: 'break:30-min break', createdAt: 4 },
    { status: 'D', start: now - 30, end: now, createdAt: 5 },
  ];
}

export const WALKTHROUGH_STEPS = [
  {
    step: 1,
    tab: 'now' as const,
    kicker: 'Sample shift · Step 1 of 3',
    title: 'Your live clocks, at a glance',
    body: 'This sample shift shows a real mid-day answer — how much driving is left and which clock stops you first. Your ELD is always the official record; Clock 14 is your planning scratchpad.',
  },
  {
    step: 2,
    tab: 'now' as const,
    kicker: 'Sample shift · Step 2 of 3',
    title: 'Three questions to start with',
    body: 'See why a clock stops you, load your real ELD clocks, or open Plan for load and split checks. Extra tools stay tucked away until you ask for them.',
  },
  {
    step: 3,
    tab: 'log' as const,
    kicker: 'Sample shift · Step 3 of 3',
    title: 'Your 24-hour grid & ELD check',
    body: 'Every status tap draws on this 24-hour grid. Snap an ELD screenshot anytime to line up your clocks — read on this phone and never uploaded.',
  },
] as const;

/**
 * First-run in-app overlay tour on the real app screens (under a minute, 3 steps, one-tap skippable).
 * Uses role="region" (not a blocking modal dialog) so the live screens remain visible and legible.
 */
export function FirstRunWalkthrough({
  step,
  onStep,
  onDone,
  onSkip,
  onMountStep1,
}: {
  step: number;
  onStep: (nextStep: number) => void;
  onDone: () => void;
  onSkip: () => void;
  onMountStep1?: () => void;
}) {
  const idx = Math.max(0, Math.min(WALKTHROUGH_STEPS.length - 1, step - 1));
  const cur = WALKTHROUGH_STEPS[idx];
  const isFirst = idx === 0;
  const isLast = idx === WALKTHROUGH_STEPS.length - 1;

  useEffect(() => {
    if (cur.step === 1) onMountStep1?.();
  }, []);

  return (
    <aside
      class={`walkthrough-card walkthrough-tab-${cur.tab}`}
      role="region"
      aria-label="First-run walkthrough"
      data-walkthrough="1"
      data-walkthrough-step={String(cur.step)}
    >
      <div class="walkthrough-head">
        <span class="walkthrough-kicker">{cur.kicker}</span>
        <button
          type="button"
          class="link walkthrough-skip"
          data-walkthrough-skip="1"
          onClick={onSkip}
        >
          Skip
        </button>
      </div>
      <div class="walkthrough-dots" aria-hidden="true">
        {WALKTHROUGH_STEPS.map((st, i) => (
          <span key={st.step} class={i <= idx ? 'on' : undefined} />
        ))}
      </div>
      <h2 class="walkthrough-title">{cur.title}</h2>
      <p class="small walkthrough-body">{cur.body}</p>
      <div class="walkthrough-actions">
        {!isFirst && (
          <button
            type="button"
            class="mini"
            data-walkthrough-back="1"
            onClick={() => onStep(cur.step - 1)}
          >
            Back
          </button>
        )}
        <button
          type="button"
          class="mini primary walkthrough-next"
          data-walkthrough-next={isLast ? undefined : '1'}
          data-walkthrough-done={isLast ? '1' : undefined}
          onClick={() => (isLast ? onDone() : onStep(cur.step + 1))}
        >
          {isLast ? 'Start my day' : `Next (${cur.step + 1}/${WALKTHROUGH_STEPS.length})`}
        </button>
      </div>
    </aside>
  );
}
