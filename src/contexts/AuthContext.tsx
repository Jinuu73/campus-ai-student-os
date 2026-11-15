import React, {
  createContext,
  useContext,
  useEffect,
  useRef,
  useState,
  useCallback,
} from 'react';
import {
  User,
  createUserWithEmailAndPassword,
  signInWithEmailAndPassword,
  signInWithPopup,
  signOut,
  sendPasswordResetEmail,
  sendEmailVerification,
  updateProfile,
  onAuthStateChanged,
} from 'firebase/auth';
import { auth, googleProvider } from '../lib/firebase';
import {
  ensureUserProfileAndSeedData,
  updateUserProfileRecord,
  UserProfileRecord,
} from '../lib/firestoreService';
import { mapFirebaseAuthError } from '../utils/firebase-helpers';
import {
  ensureVerifiedIdTokenReady,
  executeVerificationRefresh,
  sendInitialVerificationEmail,
} from '../utils/auth-verification';

interface AuthContextValue {
  user: User | null;
  emailVerified: boolean;
  profile: UserProfileRecord | null;
  authLoading: boolean;
  authError: string | null;
  verificationNotice: string | null;
  clearAuthError: () => void;
  clearVerificationNotice: () => void;
  registerWithEmail: (name: string, email: string, password: string) => Promise<void>;
  loginWithEmail: (email: string, password: string) => Promise<void>;
  loginWithGoogle: () => Promise<void>;
  resetPassword: (email: string) => Promise<void>;
  logout: () => Promise<void>;
  resendVerificationEmail: () => Promise<void>;
  refreshVerificationStatus: () => Promise<boolean>;
  updateProfileData: (
    updates: Partial<{
      name: string;
      university: string;
      major: string;
      classYear: string;
      weeklyTargetHours: number;
      streakDays: number;
      photoUrl: string;
    }>
  ) => Promise<void>;
  getIdToken: (forceRefresh?: boolean) => Promise<string>;
}

const AuthContext = createContext<AuthContextValue | null>(null);

export const AuthProvider: React.FC<{ children: React.ReactNode }> = ({ children }) => {
  const [user, setUser] = useState<User | null>(null);
  const [emailVerified, setEmailVerified] = useState(false);
  const [profile, setProfile] = useState<UserProfileRecord | null>(null);
  const [authLoading, setAuthLoading] = useState(true);
  const [authError, setAuthError] = useState<string | null>(null);
  const [verificationNotice, setVerificationNotice] = useState<string | null>(null);
  const pendingNameRef = useRef<string | undefined>(undefined);
  const authEventSeqRef = useRef(0);

  const clearAuthError = useCallback(() => setAuthError(null), []);
  const clearVerificationNotice = useCallback(() => setVerificationNotice(null), []);

  useEffect(() => {
    const unsubscribe = onAuthStateChanged(auth, async (firebaseUser) => {
      const eventSeq = ++authEventSeqRef.current;

      if (!firebaseUser) {
        setUser(null);
        setEmailVerified(false);
        setProfile(null);
        setVerificationNotice(null);
        setAuthLoading(false);
        return;
      }

      setUser(firebaseUser);
      const isVerified = Boolean(firebaseUser.emailVerified);

      if (!isVerified) {
        setEmailVerified(false);
        setProfile(null);
        setAuthLoading(false);
        return;
      }

      try {
        // Ensure the active ID token reflects email_verified=true before any Firestore
        // profile sync or snapshot listener starts in App.tsx.
        await ensureVerifiedIdTokenReady(firebaseUser);
        if (authEventSeqRef.current !== eventSeq) return;

        const overrideName = pendingNameRef.current;
        pendingNameRef.current = undefined;
        const resolvedProfile = await ensureUserProfileAndSeedData(firebaseUser, overrideName);
        if (authEventSeqRef.current !== eventSeq) return;

        setProfile(resolvedProfile);
        setVerificationNotice(null);
        setEmailVerified(true);
      } catch (err) {
        if (authEventSeqRef.current !== eventSeq) return;
        console.error('Failed to finalize verified session or load Firestore user profile:', err);
        setEmailVerified(false);
        setAuthError(
          err instanceof Error
            ? err.message
            : 'Unable to sync your profile with Cloud Firestore.'
        );
      } finally {
        if (authEventSeqRef.current === eventSeq) {
          setAuthLoading(false);
        }
      }
    });

    return () => unsubscribe();
  }, []);

  const registerWithEmail = useCallback(async (name: string, email: string, password: string) => {
    setAuthError(null);
    setVerificationNotice(null);
    const cleanName = name.trim();
    pendingNameRef.current = cleanName;
    try {
      const cred = await createUserWithEmailAndPassword(auth, email.trim(), password);
      await updateProfile(cred.user, { displayName: cleanName });
      // Send Firebase email verification link before granting workspace access,
      // surfacing a clear non-sensitive notice if delivery fails.
      const sendOutcome = await sendInitialVerificationEmail(() => sendEmailVerification(cred.user));
      if (!sendOutcome.sent) {
        setVerificationNotice(sendOutcome.warning);
      }
      if (cred.user.emailVerified) {
        await ensureVerifiedIdTokenReady(cred.user);
        const resolved = await ensureUserProfileAndSeedData(cred.user, cleanName);
        setProfile(resolved);
        setVerificationNotice(null);
        setEmailVerified(true);
      }
    } catch (err) {
      pendingNameRef.current = undefined;
      const mapped = mapFirebaseAuthError(err);
      setAuthError(mapped.message);
      throw new Error(mapped.message);
    }
  }, []);

  const loginWithEmail = useCallback(async (email: string, password: string) => {
    setAuthError(null);
    setVerificationNotice(null);
    try {
      await signInWithEmailAndPassword(auth, email.trim(), password);
    } catch (err) {
      const mapped = mapFirebaseAuthError(err);
      setAuthError(mapped.message);
      throw new Error(mapped.message);
    }
  }, []);

  const loginWithGoogle = useCallback(async () => {
    setAuthError(null);
    setVerificationNotice(null);
    try {
      await signInWithPopup(auth, googleProvider);
    } catch (err) {
      const mapped = mapFirebaseAuthError(err);
      setAuthError(mapped.message);
      throw new Error(mapped.message);
    }
  }, []);

  const resetPassword = useCallback(async (email: string) => {
    setAuthError(null);
    try {
      await sendPasswordResetEmail(auth, email.trim());
    } catch (err) {
      const mapped = mapFirebaseAuthError(err);
      setAuthError(mapped.message);
      throw new Error(mapped.message);
    }
  }, []);

  const logout = useCallback(async () => {
    setAuthError(null);
    setVerificationNotice(null);
    pendingNameRef.current = undefined;
    try {
      await signOut(auth);
      setProfile(null);
      setEmailVerified(false);
      setUser(null);
    } catch (err) {
      const mapped = mapFirebaseAuthError(err);
      setAuthError(mapped.message);
      throw new Error(mapped.message);
    }
  }, []);

  const resendVerificationEmail = useCallback(async () => {
    if (!auth.currentUser) throw new Error('You must be signed in to verify your email.');
    try {
      await sendEmailVerification(auth.currentUser);
      setVerificationNotice(null);
    } catch (err) {
      const mapped = mapFirebaseAuthError(err);
      throw new Error(mapped.message);
    }
  }, []);

  const refreshVerificationStatus = useCallback(async (): Promise<boolean> => {
    if (!auth.currentUser) {
      throw new Error('Session expired. Please sign in again.');
    }
    try {
      const { verified } = await executeVerificationRefresh({
        getCurrentUser: () => auth.currentUser,
        syncVerifiedUserProfile: async (refreshedUser) => {
          const overrideName = pendingNameRef.current || refreshedUser.displayName || undefined;
          pendingNameRef.current = undefined;
          return ensureUserProfileAndSeedData(refreshedUser as User, overrideName);
        },
        onVerified: (refreshedUser, resolvedProfile) => {
          setProfile(resolvedProfile);
          setUser(refreshedUser as User);
          setVerificationNotice(null);
          setEmailVerified(true);
        },
        onUnverified: () => {
          setEmailVerified(false);
        },
      });
      return verified;
    } catch (err) {
      const mapped = mapFirebaseAuthError(err);
      throw new Error(mapped.message);
    }
  }, []);

  const updateProfileData = useCallback(
    async (
      updates: Partial<{
        name: string;
        university: string;
        major: string;
        classYear: string;
        weeklyTargetHours: number;
        streakDays: number;
        photoUrl: string;
      }>
    ) => {
      if (!auth.currentUser) throw new Error('Session expired. Please sign in again.');
      const uid = auth.currentUser.uid;
      await updateUserProfileRecord(uid, updates);
      if (updates.name && updates.name.trim()) {
        await updateProfile(auth.currentUser, { displayName: updates.name.trim() }).catch(() => {});
      }
      setProfile((prev) => (prev ? { ...prev, ...updates } : prev));
    },
    []
  );

  const getIdToken = useCallback(async (forceRefresh = false): Promise<string> => {
    const current = auth.currentUser;
    if (!current) {
      throw new Error('Your session has expired. Please sign in again.');
    }
    try {
      return await current.getIdToken(forceRefresh);
    } catch (err) {
      const mapped = mapFirebaseAuthError(err);
      throw new Error(mapped.message);
    }
  }, []);

  return (
    <AuthContext.Provider
      value={{
        user,
        emailVerified,
        profile,
        authLoading,
        authError,
        verificationNotice,
        clearAuthError,
        clearVerificationNotice,
        registerWithEmail,
        loginWithEmail,
        loginWithGoogle,
        resetPassword,
        logout,
        resendVerificationEmail,
        refreshVerificationStatus,
        updateProfileData,
        getIdToken,
      }}
    >
      {children}
    </AuthContext.Provider>
  );
};

export function useAuth(): AuthContextValue {
  const ctx = useContext(AuthContext);
  if (!ctx) {
    throw new Error('useAuth must be used inside an AuthProvider');
  }
  return ctx;
}
