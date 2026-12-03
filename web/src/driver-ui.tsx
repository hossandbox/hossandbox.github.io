import { useEffect, useLayoutEffect, useRef, useState } from 'preact/hooks';
import type { Segment } from '../../engine/src/index.ts';
import {
  DEFAULT_DRIVER_NAME,
  MAX_DRIVER_NAME_LEN,
  driverInitials,
  sanitizeDriverName,
} from './drivers.ts';
import { renameActiveDriver } from './store.ts';

/** Verbatim First-Run Disclosure paragraphs (Section A, owner-approved). */
export const CLOCK14_DISCLOSURE_PARAGRAPHS = [
  'Clock 14 is a planning aid only. It is not an ELD, is not FMCSA-registered, and does not replace your official record of duty status (RODS). Clock 14 is not affiliated with, approved by, or endorsed by FMCSA, DOT, or any government agency.',
  'Everything Clock 14 shows is a planning estimate — outputs are not guaranteed, and the app can be wrong. Screenshot or photo reads of an ELD and any numbers you type in can be wrong — always verify every number against your official ELD.',
  "Your official log and your carrier's ELD are the official record and always govern. Where your carrier's policies are stricter than the federal rules, your carrier's stricter policies govern. You keep the full legal duty to comply with all hours-of-service rules; using Clock 14 does not transfer that duty.",
  'Scope: US interstate property-carrying drivers under federal HOS rules only. Canada, Alaska, Hawaii, oilfield, and passenger-carrying rules are not covered, and state intrastate rules can differ. Clock 14 is not legal advice.',
  'Full Terms of Use are in Settings → About.',
] as const;

/** Verbatim first-run disclosure text (joined for tests/imports). */
export const CLOCK14_DISCLAIMER_TEXT = CLOCK14_DISCLOSURE_PARAGRAPHS.join('\n\n');

/** Launch intro timing constants (introtrim/startup: 2.5s total; fade-to-navy completes at 2.5s). */
export const INTRO_VIDEO_SRC = './intro-3s.mp4';
export const INTRO_DURATION_MS = 2500;
export const INTRO_FADE_IN_MS = 220;
export const INTRO_FADE_OUT_MS = 220;
export const INTRO_FADE_OUT_START_MS = INTRO_DURATION_MS - INTRO_FADE_OUT_MS;
export const INTRO_STALL_FALLBACK_MS = 1200;
export const INTRO_FALLBACK_HOLD_MS = 900;
export const INTRO_HARD_TIMEOUT_MS = 3000;

export type IntroPhase = 'splash' | 'playing' | 'fallback' | 'black-out';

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
        {CLOCK14_DISCLOSURE_PARAGRAPHS.map((para, i) => (
          <p key={i} class="small">{para}</p>
        ))}
        <button type="button" class="primary" onClick={onAccept}>Understood</button>
      </div>
    </div>
  );
}

/** Verbatim Full Terms of Use rendered inside Settings → About (Section B, owner-approved). */
export function TermsOfUse() {
  return (
    <div class="terms-of-use small" data-terms-of-use="1">
      <h3>Clock 14 — Terms of Use</h3>
      <p><b>Effective Date:</b> [Insert Release Date]</p>
      <p>By accessing or using Clock 14, you agree to these Terms of Use. If you do not agree to these Terms of Use, do not use Clock 14.</p>

      <h4>1. Planning Aid Only; Official ELD Governs; No Government Affiliation; Not Legal Advice</h4>
      <p>Clock 14 is a planning aid only. It is not an ELD, is not FMCSA-registered, and does not replace your official record of duty status (RODS). Clock 14 is not affiliated with, approved by, or endorsed by FMCSA, DOT, or any government agency.</p>
      <p>Your official log and your carrier's ELD are the official record and always govern. Where your carrier's policies are stricter than the federal rules, your carrier's stricter policies govern.</p>
      <p>Clock 14 is not legal advice. All clocks, projections, rule summaries, exception checks, and worksheets in Clock 14 are provided solely for general informational and personal planning purposes. Using Clock 14 does not create an attorney-client, fiduciary, or compliance-advisory relationship. For legal or compliance questions, consult a qualified transportation attorney or your motor carrier's safety and compliance department.</p>

      <h4>2. Scope and Regulatory Basis</h4>
      <p>Scope: US interstate property-carrying drivers under federal HOS rules only. Canada, Alaska, Hawaii, oilfield, and passenger-carrying rules are not covered, and state intrastate rules can differ.</p>
      <p>Specifically, Clock 14 does not cover Canadian federal or provincial hours-of-service regulations (SOR/2005-313), Alaska hours-of-service rules (49 CFR § 395.1(h)), Hawaii hours-of-service rules (49 CFR § 395.1(i)), oilfield operations exceptions (49 CFR § 395.1(d)), passenger-carrying vehicle rules (49 CFR § 395.5), or state intrastate hours-of-service rules. Selecting an Alaska, Hawaii, or Canadian home-terminal time zone in Settings adjusts only your 24-hour carrier-day boundary and does not apply Alaska, Hawaii, or Canadian hours-of-service rules.</p>
      <p>Clock 14's calculations and reference materials are based on U.S. federal property-carrying hours-of-service regulations in <b>49 CFR Part 395</b>, including:</p>
      <ul>
        <li><b>49 CFR § 395.1(b)(1)</b> (adverse driving conditions);</li>
        <li><b>49 CFR § 395.1(e)</b> (short-haul operations, including <code>(e)(1)</code> and <code>(e)(2)</code>);</li>
        <li><b>49 CFR § 395.1(g)</b> (sleeper berth and split-sleeper provisions);</li>
        <li><b>49 CFR § 395.1(k)</b> and <b>§ 395.1(n)</b> (agricultural operations and utility service vehicle reference entries);</li>
        <li><b>49 CFR § 395.1(o)</b> (16-hour property-carrying short-haul exception);</li>
        <li><b>49 CFR § 395.2</b> (definitions);</li>
        <li><b>49 CFR § 395.3</b> (maximum driving time, 10-hour rest, 30-minute break and short-haul break exemption, 60-hour/7-day and 70-hour/8-day cycles, and 34-hour restart);</li>
        <li><b>49 CFR § 395.8</b>, <b>§§ 395.22–395.34</b> (records of duty status, ELD special driving categories under <b>§ 395.28</b>, log edits and certification under <b>§§ 395.30</b> and <b>395.32</b>, and ELD malfunctions under <b>§ 395.34</b>), and <b>Part 395, Subpart B, Appendix A</b>; and</li>
        <li>related federal reference provisions in <b>49 CFR §§ 390.5, 393.76, and 397.5</b>.</li>
      </ul>
      <p>Certain planning tools and reference entries also reflect published FMCSA regulatory guidance and FAQs, including <b>FMCSA HOS FAQ 11</b> (qualifying rest breaks for adverse driving), <b>FMCSA HOS FAQ 22</b> (split-sleeper pairing of a 10-hour-or-longer rest containing at least 7 consecutive hours in the sleeper berth), FMCSA Personal Conveyance guidance (83 FR 26377), FMCSA Yard Move guidance, FMCSA Off-Duty Time guidance (78 FR 41852), FMCSA Agricultural guidance (83 FR 26374), and FMCSA ELD guidance (edits, malfunctions, and pre-2000 engine model year). FMCSA guidance and FAQs are non-binding agency interpretations, do not have the force and effect of law, and may be modified, superseded, or rescinded at any time. Regulations, guidance, waivers, emergency declarations, and enforcement interpretations change; the official text of 49 CFR Part 395 and current FMCSA issuances always control over any calculation or summary in Clock 14.</p>

      <h4>3. Planning Estimates, Inputs, Verification, and Driver Responsibility</h4>
      <p>Everything Clock 14 shows is a planning estimate — outputs are not guaranteed, and the app can be wrong. Screenshot or photo reads of an ELD and any numbers you type in can be wrong — always verify every number against your official ELD. You keep the full legal duty to comply with all hours-of-service rules; using Clock 14 does not transfer that duty.</p>
      <p>Clock 14's outputs depend on the accuracy and completeness of the duty-status logs, timestamps, home-terminal time zone, cycle selection, exception toggles, and screenshot or photo captures you supply, as well as software modeling assumptions. Automated text recognition of ELD screenshots or photos can misread digits, labels, duty statuses, or time zones. You are solely responsible for checking all inputs and outputs against your official ELD, your carrier's rules, and applicable law before driving or accepting, scheduling, or declining a load.</p>
      <p><b>Safe Operation:</b> Never view, tap, type into, or take photos with Clock 14 while driving or operating a commercial motor vehicle. Use Clock 14 only while safely and legally parked.</p>

      <h4>4. Assumption of Risk</h4>
      <p>You expressly assume all risk arising from your use of, or reliance on, Clock 14. You acknowledge that relying on any clock, estimate, load check, split-sleeper plan, exception check, rule summary, alert, or worksheet produced by Clock 14 could result in an hours-of-service violation, roadside citation, fine, civil penalty, out-of-service order, CSA/SMS score impact, carrier discipline, employment consequence, missed appointment, delayed load, lost revenue, crash, bodily injury, or property damage, and you accept sole responsibility for those risks.</p>

      <h4>5. Disclaimer of Warranties</h4>
      <p>CLOCK 14 AND ALL CALCULATIONS, ESTIMATES, RULE SUMMARIES, TOOLS, ALERTS, AND OTHER CONTENT ARE PROVIDED "AS IS" AND "AS AVAILABLE," WITH ALL FAULTS AND WITHOUT WARRANTY OF ANY KIND. TO THE MAXIMUM EXTENT PERMITTED BY APPLICABLE LAW, THE PUBLISHER OF CLOCK 14 AND ITS DEVELOPERS, LICENSORS, AND AFFILIATES DISCLAIM ALL WARRANTIES, WHETHER EXPRESS, IMPLIED, OR STATUTORY, INCLUDING IMPLIED WARRANTIES OF MERCHANTABILITY, FITNESS FOR A PARTICULAR PURPOSE, TITLE, NON-INFRINGEMENT, ACCURACY, COMPLETENESS, AND QUIET ENJOYMENT. WE DO NOT WARRANT THAT CLOCK 14 WILL BE ERROR-FREE, UNINTERRUPTED, UP TO DATE WITH REGULATORY OR GUIDANCE CHANGES, COMPATIBLE WITH ANY ELD OR DEVICE, OR FREE OF DEFECTS; OUTPUTS ARE NOT GUARANTEED AND THE APP CAN BE WRONG.</p>

      <h4>6. Limitation of Liability</h4>
      <p>TO THE MAXIMUM EXTENT PERMITTED BY APPLICABLE LAW, IN NO EVENT WILL THE PUBLISHER OF CLOCK 14 OR ITS DEVELOPERS, LICENSORS, OR AFFILIATES BE LIABLE FOR ANY INDIRECT, INCIDENTAL, SPECIAL, CONSEQUENTIAL, EXEMPLARY, OR PUNITIVE DAMAGES, OR FOR ANY FINES, CITATIONS, CIVIL PENALTIES, OUT-OF-SERVICE ORDERS OR DELAYS, CSA OR SMS IMPACTS, CARRIER DISCIPLINE, LOST PROFITS, LOST LOADS, LOST WAGES, BUSINESS INTERRUPTION, PERSONAL INJURY, PROPERTY DAMAGE, OR LOSS OF DATA ARISING OUT OF OR RELATED TO YOUR USE OF OR INABILITY TO USE CLOCK 14, EVEN IF ADVISED OF THE POSSIBILITY OF SUCH DAMAGES AND REGARDLESS OF THE THEORY OF LIABILITY (CONTRACT, TORT, NEGLIGENCE, STRICT LIABILITY, OR OTHERWISE).</p>
      <p>TO THE MAXIMUM EXTENT PERMITTED BY APPLICABLE LAW, THE TOTAL AGGREGATE LIABILITY OF THE PUBLISHER OF CLOCK 14 AND ITS DEVELOPERS, LICENSORS, AND AFFILIATES FOR ALL CLAIMS ARISING OUT OF OR RELATED TO CLOCK 14 OR THESE TERMS WILL NOT EXCEED THE GREATER OF (A) THE AMOUNT YOU ACTUALLY PAID TO USE CLOCK 14 IN THE TWELVE (12) MONTHS IMMEDIATELY PRECEDING THE EVENT GIVING RISE TO THE CLAIM, OR (B) TEN U.S. DOLLARS ($10.00).</p>
      <p>Some jurisdictions do not allow the exclusion of certain warranties or the exclusion or limitation of incidental or consequential damages. In those jurisdictions, the disclaimers and limitations in Sections 5 and 6 apply to the maximum extent permitted by applicable law.</p>

      <h4>7. Indemnification</h4>
      <p>You agree to indemnify, defend, and hold harmless the publisher of Clock 14 and its developers, licensors, officers, agents, and affiliates from and against any and all third-party claims, demands, regulatory actions, fines, penalties, liabilities, damages, losses, and expenses (including reasonable attorneys' fees) arising out of or related to: (a) your operation of any commercial motor vehicle; (b) your compliance or failure to comply with any federal, state, provincial, local, or carrier hours-of-service or safety rule; (c) your reliance on unverified estimates, manual inputs, or ELD screenshot or photo reads; (d) your breach of these Terms of Use or violation of applicable law; or (e) any dispute with your motor carrier, broker, shipper, receiver, or insurer.</p>

      <h4>8. Local Storage and No Record Retention</h4>
      <p>Clock 14 stores your planning logs and settings locally on your device and processes ELD screenshots or photos on your device. Clock 14 is not a record-retention or compliance-archiving system and does not maintain records required under 49 CFR § 395.8 or § 395.22. You are solely responsible for preserving official records through your ELD or motor carrier and for backing up or erasing local data stored on your device.</p>

      <h4>9. Changes to Clock 14 and These Terms</h4>
      <p>We may update, modify, suspend, or discontinue any feature of Clock 14, and we may revise these Terms of Use, at any time. Updated Terms of Use take effect when posted in Clock 14 (Settings → About) with a revised effective date. Your continued use of Clock 14 after updated Terms take effect constitutes your acceptance of the revised Terms. If you do not agree to the revised Terms, stop using Clock 14.</p>

      <h4>10. Governing Law, Severability, and Entire Agreement</h4>
      <p>These Terms of Use and any dispute arising out of or related to Clock 14 are governed by the laws of the State of [Insert Publisher's Governing State Before Release] and applicable U.S. federal law, without regard to conflict-of-laws principles. If any provision of these Terms is held invalid or unenforceable, that provision will be enforced to the maximum extent permitted and the remaining provisions will remain in full force and effect. Any failure to enforce a provision of these Terms is not a waiver of that provision. Together with the First-Run Disclosure, these Terms of Use constitute the entire agreement between you and the publisher regarding your use of Clock 14.</p>
    </div>
  );
}

/**
 * Full-screen 2.5-second cold-launch teaser intro (introtrim/startup).
 * The HTML splash holds until playback, then dissolves into the video. The clip fades to navy at 2.5s.
 * Tap anywhere skips immediately. A 3.0s safety timeout covers loading and playback;
 * video error or blocked autoplay falls back gracefully to static splash art; reduced motion skips video.
 */
export function LaunchIntro({ onDone }: { onDone: () => void }) {
  const reduced = introPrefersReducedMotion();
  const [phase, setPhase] = useState<IntroPhase>('splash');
  const [failed, setFailed] = useState(false);

  const videoRef = useRef<HTMLVideoElement | null>(null);
  const phaseRef = useRef<IntroPhase>('splash');
  const doneRef = useRef(false);
  const mountedAtRef = useRef<number>(Date.now());
  const onDoneRef = useRef(onDone);
  onDoneRef.current = onDone;

  const timersRef = useRef<{
    stall: ReturnType<typeof setTimeout> | null;
    fadeOut: ReturnType<typeof setTimeout> | null;
    done: ReturnType<typeof setTimeout> | null;
    hard: ReturnType<typeof setTimeout> | null;
  }>({ stall: null, fadeOut: null, done: null, hard: null });

  const clearAllTimers = () => {
    const t = timersRef.current;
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
    if (t.stall !== null) { clearTimeout(t.stall); t.stall = null; }
    if (t.fadeOut !== null) { clearTimeout(t.fadeOut); t.fadeOut = null; }
    setPhaseSync('black-out');
    t.done = setTimeout(() => {
      t.done = null;
      finishNow();
    }, INTRO_FADE_OUT_MS);
  };

  const startHardTimeout = () => {
    const t = timersRef.current;
    if (t.hard !== null) clearTimeout(t.hard);
    t.hard = setTimeout(finishNow, INTRO_HARD_TIMEOUT_MS);
  };

  const enterPlaying = () => {
    const video = videoRef.current;
    // HAVE_FUTURE_DATA (3) is the first readyState with enough media to play.
    if (doneRef.current || phaseRef.current !== 'splash' || !video || !(video.readyState >= 3)) return;
    const t = timersRef.current;
    if (t.stall !== null) { clearTimeout(t.stall); t.stall = null; }

    // Establish the transparent style even if the media is ready before the browser's first frame.
    video.getBoundingClientRect();
    setPhaseSync('playing');
    startHardTimeout();
    t.fadeOut = setTimeout(startBlackOut, INTRO_FADE_OUT_START_MS);
  };

  const enterFallback = () => {
    if (doneRef.current || phaseRef.current === 'black-out' || phaseRef.current === 'fallback') return;
    const t = timersRef.current;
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

  useLayoutEffect(() => {
    if (reduced) {
      finishNow();
      return;
    }
    mountedAtRef.current = Date.now();
    startHardTimeout();

    const v = videoRef.current;
    if (v && !v.error) {
      timersRef.current.stall = setTimeout(enterFallback, INTRO_STALL_FALLBACK_MS);
      try {
        v.muted = true;
        v.defaultMuted = true;
        v.playsInline = true;
        v.play?.()?.then(enterPlaying, enterFallback);
      } catch {
        enterFallback();
      }
    } else {
      enterFallback();
    }

    return () => {
      clearAllTimers();
      doneRef.current = true;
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
      <div class="launch-intro-splash" aria-hidden="true" />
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
