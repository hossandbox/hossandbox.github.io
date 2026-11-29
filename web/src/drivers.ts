/**
 * Driver profile name helpers and preserved vault storage types (nopin).
 *
 * The account / PIN gate and multi-driver UI are removed; single-profile name formatting and the
 * legacy hashed-secret types stay here so existing multi-profile envelopes in `hos-sandbox-v1`
 * remain cleanly typed and byte-preserved on disk while multi-driver is parked.
 */

export const DEFAULT_DRIVER_NAME = 'Driver';
export const MAX_DRIVER_NAME_LEN = 32;

export const HASH_ALG = 'sha256-2048' as const;

export interface HashedSecret {
  alg: typeof HASH_ALG;
  salt: string;
  hash: string;
}

export interface RecoveryItem extends HashedSecret {
  qId: string;
  question: string;
}

export function sanitizeDriverName(raw: string): string {
  return raw.trim().replace(/\s+/g, ' ').slice(0, MAX_DRIVER_NAME_LEN);
}

/** Two-character monogram for the driver's circular badge in Settings chrome. */
export function driverInitials(name: string): string {
  const clean = sanitizeDriverName(name);
  if (!clean) return 'D';
  const parts = clean.split(' ').filter(Boolean);
  if (parts.length >= 2) return `${parts[0][0]}${parts[1][0]}`.toUpperCase();
  return clean.slice(0, 2).toUpperCase();
}

/** Filename-safe slug of a driver name for JSON/PDF exports (e.g. "Marcus J." → "marcus-j"). */
export function driverFileSlug(name: string): string {
  return sanitizeDriverName(name)
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, 28);
}
