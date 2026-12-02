import { createHmac } from 'node:crypto';
import { describe, expect, it } from 'vitest';
import { verifySignature } from '../src/github/signature.js';

const secret = 'topsecret';
const body = JSON.stringify({ action: 'opened' });
const valid = 'sha256=' + createHmac('sha256', secret).update(body).digest('hex');

describe('verifySignature', () => {
  it('accepts a signature GitHub would send', () => {
    expect(verifySignature(body, valid, secret)).toBe(true);
  });

  it('rejects a signature made with another secret', () => {
    const forged = 'sha256=' + createHmac('sha256', 'wrong').update(body).digest('hex');
    expect(verifySignature(body, forged, secret)).toBe(false);
  });

  it('rejects when the body was tampered with', () => {
    expect(verifySignature(body + ' ', valid, secret)).toBe(false);
  });

  it('rejects a missing or malformed header', () => {
    expect(verifySignature(body, undefined, secret)).toBe(false);
    expect(verifySignature(body, 'sha1=deadbeef', secret)).toBe(false);
    expect(verifySignature(body, 'sha256=short', secret)).toBe(false);
  });
});
