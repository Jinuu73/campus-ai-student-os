export interface VerifiableAuthUser {
  uid: string;
  email?: string | null;
  displayName?: string | null;
  emailVerified: boolean;
  reload: () => Promise<void>;
  getIdToken: (forceRefresh?: boolean) => Promise<string>;
  getIdTokenResult?: () => Promise<{ claims?: Record<string, unknown> }>;
}

export interface InitialVerificationSendResult {
  sent: boolean;
  warning: string | null;
}

export const INITIAL_VERIFICATION_SEND_WARNING =
  'Your account was created, but we could not automatically send the verification email. Please click "Resend Verification Email" below to receive your link.';

/**
 * Sends the initial Firebase email verification link after signup without failing
 * account creation, surfacing a non-sensitive warning when delivery fails so the
 * student knows to use "Resend Verification Email".
 */
export async function sendInitialVerificationEmail(
  sendFn: () => Promise<unknown>
): Promise<InitialVerificationSendResult> {
  try {
    await sendFn();
    return { sent: true, warning: null };
  } catch {
    return {
      sent: false,
      warning: INITIAL_VERIFICATION_SEND_WARNING,
    };
  }
}

/**
 * Ensures the Firebase user's ID token carries `email_verified === true`,
 * forcing a refresh when stale claims are detected.
 */
export async function ensureVerifiedIdTokenReady(user: VerifiableAuthUser): Promise<string> {
  if (typeof user.getIdTokenResult === 'function') {
    const tokenResult = await user.getIdTokenResult();
    if (tokenResult?.claims?.email_verified === true) {
      return user.getIdToken(false);
    }
  }
  return user.getIdToken(true);
}

/**
 * Executes the strict verification refresh sequence:
 * 1. Reload Firebase user from Auth servers
 * 2. Check latest `emailVerified`
 * 3. Force-refresh Firebase ID token (`getIdToken(true)`) BEFORE granting access
 * 4. Run profile/seed setup with the verified token active
 * 5. Only then transition `emailVerified` state to true
 *
 * If any step fails or `emailVerified` is false, `onVerified` is never called and
 * the app stays gated with Firestore listeners disabled.
 */
export async function executeVerificationRefresh<TProfile>(params: {
  getCurrentUser: () => VerifiableAuthUser | null;
  syncVerifiedUserProfile: (user: VerifiableAuthUser) => Promise<TProfile>;
  onVerified: (user: VerifiableAuthUser, profile: TProfile) => void;
  onUnverified: () => void;
}): Promise<{ verified: boolean }> {
  const initialUser = params.getCurrentUser();
  if (!initialUser) {
    throw new Error('Session expired. Please sign in again.');
  }

  await initialUser.reload();
  const refreshedUser = params.getCurrentUser();
  const isVerified = Boolean(refreshedUser?.emailVerified);

  if (!isVerified || !refreshedUser) {
    params.onUnverified();
    return { verified: false };
  }

  try {
    // Force refresh ID token so JWT claim email_verified=true is active BEFORE
    // Firestore profile bootstrap or any UI snapshot listeners run.
    await refreshedUser.getIdToken(true);
    const profile = await params.syncVerifiedUserProfile(refreshedUser);
    params.onVerified(refreshedUser, profile);
    return { verified: true };
  } catch (err) {
    params.onUnverified();
    throw err;
  }
}
