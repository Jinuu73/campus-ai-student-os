import { initializeApp, getApps, getApp, FirebaseApp } from 'firebase/app';
import {
  getAuth,
  Auth,
  GoogleAuthProvider,
  browserLocalPersistence,
  setPersistence,
} from 'firebase/auth';
import {
  getFirestore,
  Firestore,
  doc,
  getDocFromServer,
} from 'firebase/firestore';
import appletConfig from '../../firebase-applet-config.json';
import {
  resolveFirebaseConfig,
  type FirebaseClientConfig,
} from '../utils/firestore-payloads';

export type { FirebaseClientConfig };

const env =
  typeof import.meta !== 'undefined' && import.meta.env
    ? (import.meta.env as Record<string, string | undefined>)
    : ({} as Record<string, string | undefined>);

export const firebaseConfig: FirebaseClientConfig = resolveFirebaseConfig(env, appletConfig);

export const isFirebaseConfigured = Boolean(
  firebaseConfig.apiKey &&
    firebaseConfig.authDomain &&
    firebaseConfig.projectId &&
    firebaseConfig.appId
);

export const app: FirebaseApp = getApps().length > 0 ? getApp() : initializeApp(firebaseConfig);

export const auth: Auth = getAuth(app);

// Persist auth sessions across reloads in browser storage
setPersistence(auth, browserLocalPersistence).catch((err) => {
  console.warn('Unable to set Firebase browserLocalPersistence:', err);
});

// CRITICAL: Connect to the provisioned named Firestore database instance
export const db: Firestore =
  firebaseConfig.firestoreDatabaseId && firebaseConfig.firestoreDatabaseId !== '(default)'
    ? getFirestore(app, firebaseConfig.firestoreDatabaseId)
    : getFirestore(app);

export const googleProvider = new GoogleAuthProvider();
googleProvider.setCustomParameters({
  prompt: 'select_account',
});

// Optional authenticated Firestore connectivity check (not invoked automatically at boot)
export async function testFirestoreConnection(): Promise<{ connected: boolean; error?: string }> {
  const currentUser = auth.currentUser;
  if (!currentUser) {
    return {
      connected: false,
      error: 'Authentication required before checking Firestore connectivity.',
    };
  }

  try {
    await getDocFromServer(doc(db, 'users', currentUser.uid));
    return { connected: true };
  } catch (error: unknown) {
    const message = error instanceof Error ? error.message : String(error);
    console.error('Firebase Firestore connectivity check failed:', message);
    return { connected: false, error: message };
  }
}
