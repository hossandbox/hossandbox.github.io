// Shared Playwright test helper for real-browser lanes (nopin).
// Wraps any single-driver seed into a realistic multi-driver vault envelope (preserving legacy
// salted/hashed PIN & recovery structure so real-browser lanes exercise lossless vault boot)
// and skips the 2.5-second LaunchIntro via real tap-to-skip.
import { createHash } from 'node:crypto';

const HASH_ALG = 'sha256-2048';
const HASH_ROUNDS = 2048;

function sha256Hex(s) {
  return createHash('sha256').update(s, 'utf8').digest('hex');
}

function makeTestHashedSecret(secret, salt) {
  let acc = sha256Hex(`${salt}:${secret}`);
  for (let i = 1; i < HASH_ROUNDS; i++) acc = sha256Hex(`${acc}:${salt}:${i}`);
  return { alg: HASH_ALG, salt, hash: acc };
}

const TEST_PIN_HASH = makeTestHashedSecret('1234', '11223344556677889900aabbccddeeff');
const TEST_REC_1 = {
  qId: 'first-truck',
  question: 'Make of your first truck?',
  ...makeTestHashedSecret('peterbilt', 'aabbccddeeff00112233445566778899'),
};
const TEST_REC_2 = {
  qId: 'home-city',
  question: 'City of your first home terminal?',
  ...makeTestHashedSecret('chicago', 'ffeeddccbbaa99887766554433221100'),
};

/**
 * Wrap a plain State seed (object or JSON string) into a v1 vault save with one
 * profile ("Driver 1", legacy PIN hash intact). Preserves every top-level field verbatim.
 */
export function wrapDriverSeed(seedInput, name = 'Driver 1') {
  if (!seedInput) return null;
  const obj = typeof seedInput === 'string' ? JSON.parse(seedInput) : { ...seedInput };
  if (obj && typeof obj === 'object' && '__drivers' in obj) {
    return typeof seedInput === 'string' ? seedInput : JSON.stringify(obj);
  }
  const { tab: _tab, speakAskOpen: _sp, ...data } = obj;
  const id = 'driver-1';
  const wrapped = {
    ...obj,
    __drivers: {
      v: 1,
      activeId: id,
      order: [id],
      profiles: {
        [id]: {
          id,
          name,
          createdAt: 1732620000000,
          disclaimerAckedAt: obj.disclaimerAcked === false ? null : 1732620000000,
          pin: TEST_PIN_HASH,
          recovery: [TEST_REC_1, TEST_REC_2],
          needsSetup: false,
          migrated: false,
          data,
          undoRaw: null,
          simRaw: null,
        },
      },
    },
  };
  return JSON.stringify(wrapped);
}

/**
 * Dismiss the 2.5-second LaunchIntro by tapping it (exercises the real tap-to-skip path).
 * No-ops cleanly if reduced-motion already skipped the intro.
 */
export async function skipIntroInBrowser(page) {
  const intro = page.locator('[data-launch-intro="1"]');
  if (await intro.count()) {
    await intro.click({ force: true });
    await page.waitForFunction(() => !document.querySelector('[data-launch-intro="1"]'), null, { timeout: 4000 });
    await page.waitForTimeout(100);
    return true;
  }
  return false;
}

/** Compatibility alias for existing browser suites (no PIN/picker gate exists in nopin). */
export const unlockSplashInBrowser = skipIntroInBrowser;
