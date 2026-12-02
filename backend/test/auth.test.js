import assert from 'node:assert/strict';
import { afterEach, beforeEach, describe, it } from 'node:test';
import {
  clearLoginFailures,
  createAuthToken,
  loginRetryAfterSeconds,
  recordLoginFailure,
  verifyAuthToken,
  verifyPasscode,
} from '../services/authService.js';

describe('authService', () => {
  beforeEach(() => {
    process.env.APP_PASSCODE = 'correct horse';
    process.env.AUTH_SECRET = 'test-secret';
  });
  afterEach(() => {
    delete process.env.APP_PASSCODE;
    delete process.env.AUTH_SECRET;
  });

  it('verifies the passcode', () => {
    assert.equal(verifyPasscode('correct horse'), true);
    assert.equal(verifyPasscode('wrong'), false);
    assert.equal(verifyPasscode(undefined), false);
  });

  it('keeps API and stream token scopes separate', () => {
    const api = createAuthToken();
    const stream = createAuthToken({ scope: 'stream' });
    assert.equal(verifyAuthToken(api, { scope: 'api' }), true);
    assert.equal(verifyAuthToken(api, { scope: 'stream' }), false);
    assert.equal(verifyAuthToken(stream, { scope: 'stream' }), true);
    assert.equal(verifyAuthToken(stream, { scope: 'api' }), false);
  });

  it('rejects tampered and expired tokens', () => {
    const token = createAuthToken();
    assert.equal(verifyAuthToken(`${token}x`), false);
    assert.equal(verifyAuthToken(createAuthToken({ ttlMs: -1000 })), false);
  });

  it('does not accept tokens signed with a different secret', () => {
    const token = createAuthToken();
    process.env.AUTH_SECRET = 'other-secret';
    assert.equal(verifyAuthToken(token), false);
  });

  it('rate-limits repeated login failures per client', () => {
    const key = 'test-client';
    clearLoginFailures(key);
    for (let i = 0; i < 8; i++) recordLoginFailure(key);
    assert.ok(loginRetryAfterSeconds(key) > 0);
    clearLoginFailures(key);
    assert.equal(loginRetryAfterSeconds(key), 0);
  });
});
