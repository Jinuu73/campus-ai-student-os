import test from 'node:test';
import assert from 'node:assert/strict';
import {
  INITIAL_VERIFICATION_SEND_WARNING,
  ensureVerifiedIdTokenReady,
  executeVerificationRefresh,
  sendInitialVerificationEmail,
  type VerifiableAuthUser,
} from './auth-verification';

test('sendInitialVerificationEmail returns warning without throwing or leaking internal error details on failure', async () => {
  const okResult = await sendInitialVerificationEmail(async () => {});
  assert.deepEqual(okResult, { sent: true, warning: null });

  const failResult = await sendInitialVerificationEmail(async () => {
    const err = new Error('Firebase: Error (auth/too-many-requests) secret-internal-detail');
    throw err;
  });
  assert.equal(failResult.sent, false);
  assert.equal(failResult.warning, INITIAL_VERIFICATION_SEND_WARNING);
  assert.doesNotMatch(failResult.warning || '', /auth\/too-many-requests/);
  assert.doesNotMatch(failResult.warning || '', /secret-internal-detail/);
});

test('executeVerificationRefresh forces ID token refresh and profile sync BEFORE calling onVerified', async () => {
  const callOrder: string[] = [];
  const user: VerifiableAuthUser = {
    uid: 'student_123',
    email: 'student@campus.edu',
    displayName: 'Student',
    emailVerified: false,
    reload: async () => {
      callOrder.push('reload');
      user.emailVerified = true;
    },
    getIdToken: async (forceRefresh?: boolean) => {
      callOrder.push(`getIdToken:${Boolean(forceRefresh)}`);
      return 'fresh-verified-jwt';
    },
  };

  let verifiedState = false;

  const result = await executeVerificationRefresh({
    getCurrentUser: () => user,
    syncVerifiedUserProfile: async (u) => {
      assert.equal(verifiedState, false, 'UI must stay gated until profile sync completes');
      callOrder.push(`syncProfile:${u.uid}`);
      return { uid: u.uid };
    },
    onVerified: (_u, profile) => {
      callOrder.push(`onVerified:${profile.uid}`);
      verifiedState = true;
    },
    onUnverified: () => {
      callOrder.push('onUnverified');
      verifiedState = false;
    },
  });

  assert.equal(result.verified, true);
  assert.equal(verifiedState, true);
  assert.deepEqual(callOrder, [
    'reload',
    'getIdToken:true',
    'syncProfile:student_123',
    'onVerified:student_123',
  ]);
});

test('executeVerificationRefresh keeps app gated when getIdToken(true) fails or user remains unverified', async () => {
  let verifiedState = false;
  let onUnverifiedCount = 0;

  const failingTokenUser: VerifiableAuthUser = {
    uid: 'student_fail_token',
    emailVerified: true,
    reload: async () => {},
    getIdToken: async () => {
      throw new Error('Network error refreshing Firebase ID token');
    },
  };

  await assert.rejects(
    () =>
      executeVerificationRefresh({
        getCurrentUser: () => failingTokenUser,
        syncVerifiedUserProfile: async () => {
          assert.fail('Profile sync must not run when getIdToken(true) fails');
        },
        onVerified: () => {
          verifiedState = true;
          assert.fail('onVerified must not run when token refresh fails');
        },
        onUnverified: () => {
          onUnverifiedCount += 1;
          verifiedState = false;
        },
      }),
    /Network error refreshing Firebase ID token/
  );
  assert.equal(verifiedState, false);
  assert.equal(onUnverifiedCount, 1);

  const stillUnverifiedUser: VerifiableAuthUser = {
    uid: 'student_unverified',
    emailVerified: false,
    reload: async () => {},
    getIdToken: async () => {
      assert.fail('getIdToken(true) should not run when emailVerified is false');
    },
  };

  const unverifiedRes = await executeVerificationRefresh({
    getCurrentUser: () => stillUnverifiedUser,
    syncVerifiedUserProfile: async () => ({ uid: 'none' }),
    onVerified: () => {
      verifiedState = true;
      assert.fail('onVerified must not run when user is still unverified');
    },
    onUnverified: () => {
      verifiedState = false;
    },
  });
  assert.equal(unverifiedRes.verified, false);
  assert.equal(verifiedState, false);
});

test('ensureVerifiedIdTokenReady refreshes token whenever JWT email_verified claim is stale', async () => {
  const calls: boolean[] = [];
  const staleUser: VerifiableAuthUser = {
    uid: 'u1',
    emailVerified: true,
    reload: async () => {},
    getIdTokenResult: async () => ({ claims: { email_verified: false } }),
    getIdToken: async (forceRefresh = false) => {
      calls.push(forceRefresh);
      return forceRefresh ? 'refreshed-jwt' : 'stale-jwt';
    },
  };

  const token1 = await ensureVerifiedIdTokenReady(staleUser);
  assert.equal(token1, 'refreshed-jwt');
  assert.deepEqual(calls, [true]);

  const freshCalls: boolean[] = [];
  const freshUser: VerifiableAuthUser = {
    uid: 'u2',
    emailVerified: true,
    reload: async () => {},
    getIdTokenResult: async () => ({ claims: { email_verified: true } }),
    getIdToken: async (forceRefresh = false) => {
      freshCalls.push(forceRefresh);
      return 'already-verified-jwt';
    },
  };

  const token2 = await ensureVerifiedIdTokenReady(freshUser);
  assert.equal(token2, 'already-verified-jwt');
  assert.deepEqual(freshCalls, [false]);
});
