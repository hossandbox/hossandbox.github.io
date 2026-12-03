import { createContext, type ComponentChildren } from 'preact';
import { useContext, useRef, useState } from 'preact/hooks';
import { completePlanRun, getState, type State } from './store.ts';
import { planTrialStatus, requestUnlockPurchase } from './price.ts';

export function PlanPriceStatus({ s, compact = false }: { s: State; compact?: boolean }) {
  const status = planTrialStatus(s.planTrial);
  const [notice, setNotice] = useState('');
  // Plan hub: one short line while on trial or unlocked, so the tool rows stay on a small
  // phone's first screen. Locked always gets the full card with the one-time offer.
  if (compact && !status.locked) {
    return <p class="small price-status-line" data-price-status={status.unlocked ? 'unlocked' : 'trial'}>
      {status.unlocked
        ? <><b>Plan unlocked</b> · all Plan tools are yours.</>
        : <><b>Plan trial</b> · {status.runs} of 10 full runs used · {status.daysLeft} of 30 days left. Details in Settings.</>}
    </p>;
  }
  return <div class="card" data-price-status={status.unlocked ? 'unlocked' : status.locked ? 'locked' : 'trial'}>
    <h3>{status.unlocked ? 'Plan unlocked' : status.locked ? 'Plan tools locked' : 'Your Plan trial'}</h3>
    {!status.unlocked && <>
      <p>{status.runs} full runs used (of 10) · {status.daysLeft} days left (of 30).</p>
      <p class="small">Your first full Plan run starts the clock. Keep using Plan until you have used at least 10 full runs AND 30 days have passed — whichever comes last.</p>
      <p class="small">Unlock all Plan tools for $9.99 once. No subscription. No credit card needed to start or finish the trial.</p>
    </>}
    {status.locked && <button type="button" class="primary wide" data-price-purchase="1" onClick={async () => setNotice(await requestUnlockPurchase())}>Unlock Plan — $9.99 one time</button>}
    {notice && <p role="status" data-price-purchase-notice="1">{notice}</p>}
    <p class="small">The core app, Plain Rules, Split Lab, and Can I Legally Use It? stay free forever.</p>
  </div>;
}

const CompletedPlan = createContext<{ tool: string; markCompleted: () => void }>({ tool: '', markCompleted: () => {} });

/** An admitted result remains readable at lock, including a saved load answer on reentry. */
export function PlanAccess({ s, tool = '', free, savedResult, onBack, children }: {
  s: State; tool?: string; free: boolean; savedResult?: boolean; onBack: () => void; children: ComponentChildren;
}) {
  const [completed, setCompleted] = useState(false);
  const locked = !free && planTrialStatus(s.planTrial).locked;
  const admittedHere = completed || Boolean(savedResult);
  return <CompletedPlan.Provider value={{ tool, markCompleted: () => setCompleted(true) }}>
    {locked && !admittedHere && <><button class="back" onClick={onBack}>Back to Plan</button><PlanPriceStatus s={s} /></>}
    {(!locked || admittedHere) && children}
    {locked && admittedHere && <PlanPriceStatus s={s} />}
  </CompletedPlan.Provider>;
}

/** Identify the driver's draft independently of the live calculations it drives. */
export function usePlanRun(inputs: readonly unknown[], valid = true) {
  const { tool, markCompleted } = useContext(CompletedPlan);
  const fingerprint = JSON.stringify(inputs);
  const savedFp = tool ? (getState().admittedPlanRuns?.[tool] ?? null) : null;
  const [published, setPublished] = useState<string | null>(() => savedFp);
  const publishedRef = useRef<string | null>(savedFp);
  const pending = useRef(false);
  const { locked, unlocked } = planTrialStatus(getState().planTrial);
  const matches = published === fingerprint;
  const visible = unlocked || matches || (locked && published !== null);
  const showCurrent = unlocked || (valid && matches);
  const complete = async () => {
    if (!valid || pending.current || publishedRef.current === fingerprint) return false;
    pending.current = true;
    try {
      return await completePlanRun(() => {
        publishedRef.current = fingerprint;
        setPublished(fingerprint);
        markCompleted();
      }, undefined, tool ? { tool, fingerprint } : undefined);
    } finally {
      pending.current = false;
    }
  };
  return { visible, showCurrent, valid, complete, unlocked };
}

export function PlanRunButton({ run }: { run: ReturnType<typeof usePlanRun> }) {
  if (run.unlocked) return null;
  const locked = planTrialStatus(getState().planTrial).locked;
  return <div class="card" data-price-run-controls="1">
    <p class="small">Set your details, then run the plan to see your result. Only a full result uses a trial run.</p>
    <button type="button" class="primary wide" data-price-run="1" disabled={!run.valid || run.visible || locked} onClick={() => void run.complete()}>
      {locked ? 'Plan locked — no more trial runs' : run.visible ? 'Plan ready' : 'Run plan — show my result'}
    </button>
    {!run.valid && <p class="small" role="status">Check your entries before running this plan.</p>}
  </div>;
}

export function PlanResult({ run, children }: { run: Pick<ReturnType<typeof usePlanRun>, 'visible' | 'showCurrent'>; children: ComponentChildren }) {
  const lastResult = useRef<ComponentChildren>(null);
  if (run.showCurrent) lastResult.current = children;
  return <div class="price-result" data-price-result="1" hidden={!run.visible} inert={!run.visible} aria-hidden={!run.visible}>
    {run.visible && !run.showCurrent ? lastResult.current : children}
  </div>;
}
