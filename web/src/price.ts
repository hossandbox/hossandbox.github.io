/** Optional saved-state field. Times are real epoch milliseconds, never the HOS simulator. */
export interface PlanTrial {
  firstRunAt: number | null;
  runs: number;
  unlocked: boolean;
}

export const PLAN_TRIAL_RUNS = 10;
export const PLAN_TRIAL_DAYS = 30;
const DAY_MS = 24 * 60 * 60 * 1000;

export function sanitizePlanTrial(value: unknown): PlanTrial {
  const v = value && typeof value === 'object' ? value as Partial<PlanTrial> : {};
  const firstRunAt = typeof v.firstRunAt === 'number' && Number.isFinite(v.firstRunAt)
    && v.firstRunAt >= 0 && v.firstRunAt <= 8640000000000000 ? v.firstRunAt : null;
  return {
    firstRunAt,
    runs: firstRunAt !== null && typeof v.runs === 'number' && Number.isSafeInteger(v.runs) && v.runs >= 1 ? v.runs : 0,
    unlocked: v.unlocked === true,
  };
}

export function planTrialStatus(value: unknown, now = Date.now()) {
  const trial = sanitizePlanTrial(value);
  const elapsed = trial.firstRunAt === null ? 0 : Math.max(0, now - trial.firstRunAt);
  return {
    ...trial,
    daysLeft: Math.max(0, Math.ceil((PLAN_TRIAL_DAYS * DAY_MS - elapsed) / DAY_MS)),
    locked: !trial.unlocked && trial.runs >= PLAN_TRIAL_RUNS && elapsed >= PLAN_TRIAL_DAYS * DAY_MS,
  };
}

// PRICE-INTEGRATION: Replace this single function with verified app-store billing.
// This web stub requests no payment and NEVER changes trial state or grants an unlock.
export async function requestUnlockPurchase(): Promise<string> {
  return 'Checkout arrives with the app-store version. No payment was taken. Plan is still locked.';
}
