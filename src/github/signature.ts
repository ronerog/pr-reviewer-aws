import { createHmac, timingSafeEqual } from 'node:crypto';

/**
 * Verifies the `X-Hub-Signature-256` header GitHub sends with every webhook.
 *
 * The comparison is timing safe: a plain `===` on the hex digest leaks, through
 * response time, how many leading bytes an attacker guessed right.
 */
export function verifySignature(
  rawBody: Buffer | string,
  signatureHeader: string | undefined,
  secret: string,
): boolean {
  if (!signatureHeader || !signatureHeader.startsWith('sha256=')) return false;

  const expected = 'sha256=' + createHmac('sha256', secret).update(rawBody).digest('hex');

  const a = Buffer.from(signatureHeader, 'utf8');
  const b = Buffer.from(expected, 'utf8');
  // timingSafeEqual throws on length mismatch, so guard first. The length of a
  // hex digest is not a secret.
  if (a.length !== b.length) return false;
  return timingSafeEqual(a, b);
}
