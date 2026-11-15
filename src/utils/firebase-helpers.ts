export interface AuthValidationResult {
  valid: boolean;
  error?: string;
}

export const BLUEPRINT_LIMITS = {
  ID_MAX: 128,
  NAME_MAX: 120,
  EMAIL_MAX: 254,
  PHOTO_URL_MAX: 1000,
  UNIVERSITY_MAX: 160,
  MAJOR_MAX: 160,
  COURSE_CODE_MAX: 32,
  COURSE_NAME_MAX: 160,
  TITLE_MAX: 240,
  DATE_MAX: 80,
  EXCERPT_MAX: 600,
  CONTENT_MAX: 120000,
  READ_TIME_MAX: 40,
  TAGS_MAX: 15,
  TAG_LEN_MAX: 48,
  KEYPOINTS_MAX: 30,
  DEFINITIONS_MAX: 40,
  EXAM_QUESTIONS_MAX: 30,
  FILENAME_MAX: 260,
  QUIZ_DESC_MAX: 1000,
  QUIZ_QUESTIONS_MAX: 30,
  TUTOR_MESSAGE_MAX: 40000,
  TUTOR_SUBJECT_MAX: 120,
  ACTIVITY_DESC_MAX: 500,
} as const;

export function clampString(value: unknown, maxLen: number, fallback = ''): string {
  if (typeof value !== 'string') return fallback;
  const trimmed = value.trim();
  if (trimmed.length === 0) return fallback;
  if (trimmed.length <= maxLen) return trimmed;
  return trimmed.slice(0, maxLen);
}

export function sanitizeDocId(rawId: string, prefix = 'doc'): string {
  const cleaned = String(rawId || '')
    .trim()
    .replace(/[^a-zA-Z0-9_-]/g, '-')
    .replace(/-+/g, '-')
    .replace(/^-|-$/g, '');

  const base = cleaned || `${prefix}-${Date.now()}`;
  return base.slice(0, BLUEPRINT_LIMITS.ID_MAX);
}

export function isValidEmailFormat(email: string): boolean {
  const trimmed = email.trim();
  return /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(trimmed) && trimmed.length <= BLUEPRINT_LIMITS.EMAIL_MAX;
}

export function validateLoginInput(input: { email: string; password: string }): AuthValidationResult {
  if (!isValidEmailFormat(input.email)) {
    return { valid: false, error: 'Please enter a valid student or personal email address.' };
  }
  if (!input.password || input.password.length < 6) {
    return { valid: false, error: 'Password must be at least 6 characters.' };
  }
  return { valid: true };
}

export function validateRegistrationInput(input: {
  name: string;
  email: string;
  password: string;
  confirmPassword: string;
}): AuthValidationResult {
  const cleanName = input.name.trim();
  if (cleanName.length < 2) {
    return { valid: false, error: 'Please enter your full name (at least 2 characters).' };
  }
  if (cleanName.length > BLUEPRINT_LIMITS.NAME_MAX) {
    return { valid: false, error: `Full name cannot exceed ${BLUEPRINT_LIMITS.NAME_MAX} characters.` };
  }
  if (!isValidEmailFormat(input.email)) {
    return { valid: false, error: 'Please enter a valid email address.' };
  }
  if (!input.password || input.password.length < 8) {
    return { valid: false, error: 'Password must be at least 8 characters long.' };
  }
  if (!/[A-Za-z]/.test(input.password) || !/[0-9]/.test(input.password)) {
    return { valid: false, error: 'Password must include at least one letter and one number.' };
  }
  if (input.password !== input.confirmPassword) {
    return { valid: false, error: 'Passwords do not match.' };
  }
  return { valid: true };
}

export function validateEmailInput(email: string): AuthValidationResult {
  if (!isValidEmailFormat(email)) {
    return { valid: false, error: 'Please enter a valid email address to receive the reset link.' };
  }
  return { valid: true };
}

export function mapFirebaseAuthError(err: unknown): { code: string; message: string } {
  const code =
    typeof err === 'object' && err !== null && 'code' in err
      ? String((err as { code?: unknown }).code || '')
      : '';
  const rawMessage = err instanceof Error ? err.message : String(err || '');

  switch (code) {
    case 'auth/email-already-in-use':
      return {
        code,
        message: 'An account with this email already exists. Please sign in or reset your password.',
      };
    case 'auth/invalid-email':
      return {
        code,
        message: 'The email address format is invalid.',
      };
    case 'auth/user-disabled':
      return {
        code,
        message: 'This account has been disabled. Please contact support.',
      };
    case 'auth/user-not-found':
      return {
        code,
        message: 'No Campus AI account found for this email address.',
      };
    case 'auth/wrong-password':
    case 'auth/invalid-credential':
    case 'auth/invalid-login-credentials':
      return {
        code,
        message: 'Incorrect email or password. Please verify your credentials and try again.',
      };
    case 'auth/weak-password':
      return {
        code,
        message: 'Password is too weak. Use at least 8 characters with letters and numbers.',
      };
    case 'auth/too-many-requests':
      return {
        code,
        message: 'Too many failed attempts. Please wait a few minutes before trying again.',
      };
    case 'auth/popup-closed-by-user':
      return {
        code,
        message: 'Google Sign-In popup was closed before completing sign-in.',
      };
    case 'auth/popup-blocked':
      return {
        code,
        message: 'Sign-in popup was blocked by your browser. Please allow popups for this site and retry.',
      };
    case 'auth/cancelled-popup-request':
      return {
        code,
        message: 'Previous Google Sign-In request was superseded. Please try again.',
      };
    case 'auth/operation-not-allowed':
      return {
        code,
        message:
          'Email/Password sign-in is not yet enabled in Firebase Console (Authentication -> Sign-in method). Enable Email/Password or use Google Sign-In.',
      };
    case 'auth/network-request-failed':
      return {
        code,
        message: 'Network error communicating with Firebase Authentication. Check your internet connection.',
      };
    case 'auth/requires-recent-login':
    case 'auth/user-token-expired':
    case 'auth/id-token-expired':
      return {
        code,
        message: 'Your session expired for security reasons. Please sign in again.',
      };
    default:
      if (rawMessage.includes('CONFIGURATION_NOT_FOUND') || rawMessage.includes('operation-not-allowed')) {
        return {
          code: 'auth/operation-not-allowed',
          message:
            'This sign-in method is not enabled in Firebase Console yet. Enable Email/Password in Authentication -> Sign-in method or sign in with Google.',
        };
      }
      return {
        code: code || 'auth/unknown',
        message: rawMessage || 'Authentication failed. Please try again.',
      };
  }
}

export function getUserInitials(name?: string | null, email?: string | null): string {
  const source = (name || '').trim() || (email || '').split('@')[0] || 'ST';
  const parts = source.split(/\s+/).filter(Boolean);
  if (parts.length >= 2) {
    return `${parts[0][0]}${parts[1][0]}`.toUpperCase();
  }
  return source.slice(0, 2).toUpperCase();
}

export function formatAccountCreationDate(value?: string | Date | null): string {
  if (!value) return 'Recently joined';
  const parsed = value instanceof Date ? value : new Date(value);
  if (Number.isNaN(parsed.getTime())) return 'Recently joined';
  return new Intl.DateTimeFormat('en-US', {
    month: 'short',
    day: 'numeric',
    year: 'numeric',
  }).format(parsed);
}
