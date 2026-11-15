import { User } from 'firebase/auth';
import {
  collection,
  doc,
  getDoc,
  getDocs,
  setDoc,
  updateDoc,
  deleteDoc,
  onSnapshot,
  query,
  where,
  serverTimestamp,
  writeBatch,
  Timestamp,
  Unsubscribe,
} from 'firebase/firestore';
import { auth, db } from './firebase';
import {
  SmartNote,
  QuizTopic,
  QuizAttempt,
  ActivityItem,
  UserSubject,
} from '../data/mockData';
import { AcademicTask } from '../utils/academic-logic';
import { clampString, sanitizeDocId } from '../utils/firebase-helpers';
import {
  assertValidUid,
  buildAcademicTaskCreatePayload,
  buildActivityCreatePayload,
  buildQuizAttemptAnalysisUpdatePayload,
  buildQuizAttemptCreatePayload,
  buildQuizCreatePayload,
  buildSmartNoteCreatePayload,
  buildStudyProgressCreatePayload,
  buildStudyProgressUpdatePayload,
  buildSubjectCreatePayload,
  buildSubjectUpdatePayload,
  buildTutorMessageCreatePayload,
  buildUploadedPdfCreatePayload,
  buildUserDocPath,
  buildUserProfileCreatePayload,
  buildUserProfileUpdatePayload,
  generateSafeDocId,
  stripUndefined,
} from '../utils/firestore-payloads';
import { buildNoteExcerpt } from '../utils/pdf-notes';

export enum OperationType {
  CREATE = 'create',
  UPDATE = 'update',
  DELETE = 'delete',
  LIST = 'list',
  GET = 'get',
  WRITE = 'write',
}

export interface FirestoreErrorInfo {
  error: string;
  operationType: OperationType;
  path: string | null;
  authInfo: {
    userId?: string | null;
    email?: string | null;
    emailVerified?: boolean | null;
    isAnonymous?: boolean | null;
    tenantId?: string | null;
    providerInfo?: {
      providerId?: string | null;
      email?: string | null;
    }[];
  };
}

export function handleFirestoreError(
  error: unknown,
  operationType: OperationType,
  path: string | null
): never {
  const errInfo: FirestoreErrorInfo = {
    error: error instanceof Error ? error.message : String(error),
    authInfo: {
      userId: auth.currentUser?.uid ?? null,
      email: auth.currentUser?.email ?? null,
      emailVerified: auth.currentUser?.emailVerified ?? null,
      isAnonymous: auth.currentUser?.isAnonymous ?? null,
      tenantId: auth.currentUser?.tenantId ?? null,
      providerInfo:
        auth.currentUser?.providerData?.map((provider) => ({
          providerId: provider.providerId,
          email: provider.email,
        })) || [],
    },
    operationType,
    path,
  };
  console.error('Firestore Error:', JSON.stringify(errInfo));
  throw new Error(JSON.stringify(errInfo));
}

export interface UserProfileRecord {
  uid: string;
  name: string;
  email: string;
  photoUrl: string;
  providerId: string;
  university: string;
  major: string;
  classYear: string;
  studentId: string;
  currentTerm: string;
  streakDays: number;
  weeklyTargetHours: number;
  createdAt?: string | null;
  updatedAt?: string | null;
}

export interface StudyProgressRecord {
  uid: string;
  pomodorosCompletedToday: number;
  totalFocusMinutes: number;
  streakDays: number;
  totalQuizzesTaken?: number;
  averageQuizScore?: number;
  weeklyHoursTarget: number;
}

export interface PersistedTutorMessage {
  id: string;
  sender: 'user' | 'tutor';
  text: string;
  subject?: string;
  timestamp: string;
  source?: string;
}

function timestampToIso(value: unknown): string | null {
  if (!value) return null;
  if (value instanceof Timestamp) {
    return value.toDate().toISOString();
  }
  if (typeof value === 'string') return value;
  if (typeof value === 'object' && value !== null && 'toDate' in value) {
    try {
      return (value as { toDate: () => Date }).toDate().toISOString();
    } catch {
      return null;
    }
  }
  return null;
}

function getTimestampMillis(value: unknown): number {
  if (!value) return Date.now();
  if (value instanceof Timestamp) return value.toMillis();
  if (typeof value === 'object' && value !== null && 'toMillis' in value) {
    try {
      return (value as { toMillis: () => number }).toMillis();
    } catch {
      return Date.now();
    }
  }
  if (typeof value === 'string') {
    const parsed = Date.parse(value);
    return Number.isNaN(parsed) ? Date.now() : parsed;
  }
  return Date.now();
}

// Deduplicate concurrent profile initialization calls (e.g., registerWithEmail + onAuthStateChanged)
const inFlightUserSetup = new Map<string, Promise<UserProfileRecord>>();

export async function ensureUserProfileAndSeedData(
  user: User,
  overrideName?: string
): Promise<UserProfileRecord> {
  const uid = assertValidUid(user.uid);
  const existingPromise = inFlightUserSetup.get(uid);
  if (existingPromise) {
    return existingPromise;
  }

  const setupPromise = (async (): Promise<UserProfileRecord> => {
    const userPath = buildUserDocPath(uid);
    const userRef = doc(db, 'users', uid);

    let currentOp = OperationType.GET;
    let currentPath = userPath;

    try {
      const snap = await getDoc(userRef);

      if (snap.exists()) {
        const data = snap.data();
        const updates: Record<string, unknown> = {};
        if (user.photoURL && !data.photoUrl) {
          updates.photoUrl = clampString(user.photoURL, 1000);
        }
        if (overrideName && overrideName.trim() && data.name !== overrideName.trim()) {
          updates.name = clampString(overrideName, 120, 'Student');
        }
        if (Object.keys(updates).length > 0) {
          currentOp = OperationType.UPDATE;
          updates.updatedAt = serverTimestamp();
          await updateDoc(userRef, updates);
        }

        return {
          uid,
          name: String(updates.name || data.name || user.displayName || 'Student'),
          email: String(data.email || user.email || ''),
          photoUrl: String(updates.photoUrl || data.photoUrl || user.photoURL || ''),
          providerId: String(data.providerId || user.providerData?.[0]?.providerId || 'password'),
          university: String(data.university || 'Campus University'),
          major: String(data.major || 'Computer Science & AI'),
          classYear: String(data.classYear || 'Class of 2027'),
          studentId: String(data.studentId || `ST-${uid.slice(0, 6).toUpperCase()}`),
          currentTerm: String(data.currentTerm || 'Fall 2026'),
          streakDays: typeof data.streakDays === 'number' ? data.streakDays : 1,
          weeklyTargetHours: typeof data.weeklyTargetHours === 'number' ? data.weeklyTargetHours : 30,
          createdAt: timestampToIso(data.createdAt) || user.metadata.creationTime || null,
          updatedAt: timestampToIso(data.updatedAt),
        };
      }

      // Create brand new user profile
      const displayName = overrideName || user.displayName || user.email?.split('@')[0] || 'Student';
      const email = user.email || `${uid}@campus-ai.local`;
      const photoUrl = user.photoURL || '';
      const providerId = user.providerData?.[0]?.providerId || 'password';

      const profilePayload = buildUserProfileCreatePayload(
        uid,
        {
          name: displayName,
          email,
          photoUrl,
          providerId,
        },
        serverTimestamp()
      );

      currentOp = OperationType.CREATE;
      await setDoc(userRef, profilePayload);

      // Seed starter workspace records + migrate any existing localStorage quizzes/attempts
      currentOp = OperationType.WRITE;
      currentPath = `${userPath}/studyProgress/summary`;
      await seedInitialUserWorkspace(uid);

      return {
        uid,
        name: profilePayload.name,
        email: profilePayload.email,
        photoUrl: profilePayload.photoUrl,
        providerId: profilePayload.providerId,
        university: profilePayload.university,
        major: profilePayload.major,
        classYear: profilePayload.classYear,
        studentId: profilePayload.studentId,
        currentTerm: profilePayload.currentTerm,
        streakDays: profilePayload.streakDays,
        weeklyTargetHours: profilePayload.weeklyTargetHours,
        createdAt: user.metadata.creationTime || new Date().toISOString(),
        updatedAt: new Date().toISOString(),
      };
    } catch (error) {
      handleFirestoreError(error, currentOp, currentPath);
    } finally {
      inFlightUserSetup.delete(uid);
    }
  })();

  inFlightUserSetup.set(uid, setupPromise);
  return setupPromise;
}

async function seedInitialUserWorkspace(rawUid: string): Promise<void> {
  const uid = assertValidUid(rawUid);
  const batch = writeBatch(db);

  // Migrate any legacy localStorage quizzes/attempts if present without forcing hardcoded subjects
  let quizzesToSeed: QuizTopic[] = [];
  let attemptsToSeed: QuizAttempt[] = [];

  if (typeof window !== 'undefined' && window.localStorage) {
    try {
      const savedQuizzesRaw = window.localStorage.getItem('campus_quizzes');
      if (savedQuizzesRaw) {
        const parsed = JSON.parse(savedQuizzesRaw) as QuizTopic[];
        if (Array.isArray(parsed) && parsed.length > 0) {
          const map = new Map<string, QuizTopic>();
          for (const q of parsed) {
            if (q && q.id && Array.isArray(q.questions) && q.questions.length > 0) {
              map.set(sanitizeDocId(q.id, 'quiz'), q);
            }
          }
          quizzesToSeed = Array.from(map.values()).slice(0, 25);
        }
        window.localStorage.removeItem('campus_quizzes');
      }

      const savedHistoryRaw = window.localStorage.getItem('campus_quiz_history');
      if (savedHistoryRaw) {
        const parsed = JSON.parse(savedHistoryRaw) as QuizAttempt[];
        if (Array.isArray(parsed) && parsed.length > 0) {
          const map = new Map<string, QuizAttempt>();
          for (const a of parsed) {
            if (a && a.id && Array.isArray(a.questions) && a.questions.length > 0) {
              map.set(sanitizeDocId(a.id, 'attempt'), a);
            }
          }
          attemptsToSeed = Array.from(map.values()).slice(0, 25);
        }
        window.localStorage.removeItem('campus_quiz_history');
      }
    } catch (e) {
      console.warn('Skipping invalid localStorage quiz migration:', e);
    }
  }

  for (const quiz of quizzesToSeed) {
    const quizId = sanitizeDocId(quiz.id, 'quiz');
    batch.set(
      doc(db, 'users', uid, 'quizzes', quizId),
      buildQuizCreatePayload(uid, quiz, serverTimestamp())
    );
  }

  for (const attempt of attemptsToSeed) {
    const attemptId = sanitizeDocId(attempt.id, 'attempt');
    batch.set(
      doc(db, 'users', uid, 'quizAttempts', attemptId),
      buildQuizAttemptCreatePayload(uid, attempt, serverTimestamp())
    );
  }

  // Initialize study progress summary with clean user defaults
  batch.set(
    doc(db, 'users', uid, 'studyProgress', 'summary'),
    buildStudyProgressCreatePayload(
      uid,
      {
        pomodorosCompletedToday: 0,
        totalFocusMinutes: 0,
        streakDays: 1,
        totalQuizzesTaken: attemptsToSeed.length,
        averageQuizScore: 0,
        weeklyHoursTarget: 30,
      },
      serverTimestamp()
    )
  );

  await batch.commit();
}

export async function updateUserProfileRecord(
  rawUid: string,
  updates: Partial<{
    name: string;
    university: string;
    major: string;
    classYear: string;
    weeklyTargetHours: number;
    streakDays: number;
    photoUrl: string;
  }>
): Promise<void> {
  const uid = assertValidUid(rawUid);
  const path = buildUserDocPath(uid);
  try {
    const payload = buildUserProfileUpdatePayload(updates, serverTimestamp());
    await updateDoc(doc(db, 'users', uid), payload);
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, path);
  }
}

// =========================================================================
// USER SUBJECTS
// =========================================================================

export function subscribeUserSubjects(
  rawUid: string,
  onData: (subjects: UserSubject[]) => void,
  onError?: (err: Error) => void
): Unsubscribe {
  const uid = assertValidUid(rawUid);
  const path = buildUserDocPath(uid, 'subjects');
  const q = query(collection(db, 'users', uid, 'subjects'), where('uid', '==', uid));
  return onSnapshot(
    q,
    (snapshot) => {
      const sortedDocs = [...snapshot.docs].sort(
        (a, b) => getTimestampMillis(a.data().createdAt) - getTimestampMillis(b.data().createdAt)
      );
      const items: UserSubject[] = sortedDocs.map((d) => {
        const data = d.data();
        return {
          id: d.id,
          name: String(data.name || ''),
          code: String(data.code || ''),
          instructor: data.instructor ? String(data.instructor) : undefined,
          color: data.color ? String(data.color) : 'purple',
          createdAt: timestampToIso(data.createdAt),
          updatedAt: timestampToIso(data.updatedAt),
        };
      });
      onData(items);
    },
    (err) => {
      try {
        handleFirestoreError(err, OperationType.LIST, path);
      } catch (wrapped) {
        if (onError && wrapped instanceof Error) onError(wrapped);
      }
    }
  );
}

export async function addUserSubjectToFirestore(
  rawUid: string,
  subject: { name: string; code: string; instructor?: string; color?: string }
): Promise<UserSubject> {
  const uid = assertValidUid(rawUid);
  const subjectId = generateSafeDocId('subj');
  const path = buildUserDocPath(uid, 'subjects', subjectId);
  try {
    const payload = buildSubjectCreatePayload(uid, subject, serverTimestamp());
    await setDoc(doc(db, 'users', uid, 'subjects', subjectId), payload);
    return {
      id: subjectId,
      name: payload.name,
      code: payload.code,
      instructor: payload.instructor,
      color: payload.color || 'purple',
      createdAt: new Date().toISOString(),
      updatedAt: new Date().toISOString(),
    };
  } catch (error) {
    handleFirestoreError(error, OperationType.CREATE, path);
  }
}

export async function updateUserSubjectInFirestore(
  rawUid: string,
  subjectId: string,
  updates: Partial<{ name: string; code: string; instructor: string; color: string }>
): Promise<void> {
  const uid = assertValidUid(rawUid);
  const safeId = sanitizeDocId(subjectId, 'subj');
  const path = buildUserDocPath(uid, 'subjects', safeId);
  try {
    const payload = buildSubjectUpdatePayload(updates, serverTimestamp());
    await updateDoc(doc(db, 'users', uid, 'subjects', safeId), payload);
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, path);
  }
}

export async function deleteUserSubjectFromFirestore(
  rawUid: string,
  subjectId: string
): Promise<void> {
  const uid = assertValidUid(rawUid);
  const safeId = sanitizeDocId(subjectId, 'subj');
  const path = buildUserDocPath(uid, 'subjects', safeId);
  try {
    await deleteDoc(doc(db, 'users', uid, 'subjects', safeId));
  } catch (error) {
    handleFirestoreError(error, OperationType.DELETE, path);
  }
}

// =========================================================================
// SMART NOTES & UPLOADED PDFS
// =========================================================================

export function subscribeUserNotes(
  rawUid: string,
  onData: (notes: SmartNote[]) => void,
  onError?: (err: Error) => void
): Unsubscribe {
  const uid = assertValidUid(rawUid);
  const path = buildUserDocPath(uid, 'notes');
  const q = query(collection(db, 'users', uid, 'notes'), where('uid', '==', uid));
  return onSnapshot(
    q,
    (snapshot) => {
      const sortedDocs = [...snapshot.docs].sort(
        (a, b) => getTimestampMillis(b.data().createdAt) - getTimestampMillis(a.data().createdAt)
      );
      const items: SmartNote[] = sortedDocs.map((d) => {
        const data = d.data();
        const content = String(data.content || '');
        const rawExcerpt = String(data.excerpt || '').trim();
        const safeExcerpt =
          rawExcerpt && rawExcerpt !== '...'
            ? rawExcerpt
            : content.trim()
            ? buildNoteExcerpt(undefined, content, 140)
            : '';

        const rawFileStats =
          data.fileStats && typeof data.fileStats === 'object' ? data.fileStats : null;

        const resolvedSubjectId =
          typeof data.subjectId === 'string' && data.subjectId.trim()
            ? data.subjectId.trim()
            : typeof rawFileStats?.subjectId === 'string' && rawFileStats.subjectId.trim()
            ? rawFileStats.subjectId.trim()
            : undefined;
        const resolvedSubjectName =
          typeof data.subjectName === 'string' && data.subjectName.trim()
            ? data.subjectName.trim()
            : typeof rawFileStats?.subjectName === 'string' && rawFileStats.subjectName.trim()
            ? rawFileStats.subjectName.trim()
            : data.courseName
            ? String(data.courseName)
            : undefined;

        return {
          id: d.id,
          ...(resolvedSubjectId ? { subjectId: resolvedSubjectId } : {}),
          ...(resolvedSubjectName ? { subjectName: resolvedSubjectName } : {}),
          courseCode: String(data.courseCode || 'GEN'),
          courseName: String(resolvedSubjectName || data.courseName || 'Academic Course'),
          title: String(data.title || 'Untitled Note'),
          date: String(data.date || 'Recently'),
          tags: Array.isArray(data.tags) ? data.tags.map(String) : [],
          excerpt: safeExcerpt,
          content,
          readTime: String(data.readTime || '4 min read'),
          keyPoints: Array.isArray(data.keyPoints)
            ? data.keyPoints.map(String).filter(Boolean)
            : undefined,
          definitions: Array.isArray(data.definitions)
            ? data.definitions
                .filter((item: any) => item && typeof item === 'object' && item.term && item.definition)
                .map((item: any) => ({
                  term: String(item.term),
                  definition: String(item.definition),
                }))
            : undefined,
          examQuestions: Array.isArray(data.examQuestions)
            ? data.examQuestions
                .filter((item: any) => item && typeof item === 'object' && item.question && item.answer)
                .map((item: any) => ({
                  question: String(item.question),
                  answer: String(item.answer),
                }))
            : undefined,
          fileStats: rawFileStats
            ? {
                filename: String(rawFileStats.filename || 'document.pdf'),
                size: Number(rawFileStats.size ?? rawFileStats.sizeBytes) || 0,
                pages: typeof rawFileStats.pages === 'number' ? rawFileStats.pages : undefined,
                ...(typeof rawFileStats.subjectId === 'string' && rawFileStats.subjectId.trim()
                  ? { subjectId: rawFileStats.subjectId.trim() }
                  : {}),
                ...(typeof rawFileStats.subjectName === 'string' && rawFileStats.subjectName.trim()
                  ? { subjectName: rawFileStats.subjectName.trim() }
                  : {}),
              }
            : undefined,
        };
      });
      onData(items);
    },
    (err) => {
      try {
        handleFirestoreError(err, OperationType.LIST, path);
      } catch (wrapped) {
        if (onError && wrapped instanceof Error) onError(wrapped);
      }
    }
  );
}

function isPermissionDeniedError(err: unknown): boolean {
  if (!err || typeof err !== 'object') return false;
  const code = (err as { code?: unknown }).code;
  const msg = err instanceof Error ? err.message : String(err);
  return (
    code === 'permission-denied' ||
    msg.toLowerCase().includes('missing or insufficient permissions')
  );
}

export async function saveSmartNoteToFirestore(
  rawUid: string,
  note: SmartNote,
  pdfMetadata?: {
    filename: string;
    sizeBytes: number;
    pages?: number;
    charCount?: number;
    sourceModel?: string;
    subjectId?: string;
    subjectName?: string;
  }
): Promise<void> {
  const uid = assertValidUid(rawUid);
  const noteId = sanitizeDocId(note.id, 'note');
  const notePath = buildUserDocPath(uid, 'notes', noteId);
  let currentPath = notePath;

  const enrichedPdfMeta = pdfMetadata
    ? {
        ...pdfMetadata,
        subjectId: pdfMetadata.subjectId || note.subjectId,
        subjectName: pdfMetadata.subjectName || note.subjectName || note.courseName,
      }
    : undefined;

  const commitWrite = async (includeTopLevelSubjectFields: boolean) => {
    const notePayload = buildSmartNoteCreatePayload(
      uid,
      note,
      enrichedPdfMeta,
      serverTimestamp(),
      { includeTopLevelSubjectFields }
    );

    if (enrichedPdfMeta) {
      const pdfId = generateSafeDocId('pdf');
      const pdfPath = buildUserDocPath(uid, 'uploadedPdfs', pdfId);
      currentPath = `${notePath} & ${pdfPath}`;
      const pdfPayload = buildUploadedPdfCreatePayload(
        uid,
        noteId,
        note.courseCode,
        enrichedPdfMeta,
        serverTimestamp(),
        { includeTopLevelSubjectFields }
      );
      const batch = writeBatch(db);
      batch.set(doc(db, 'users', uid, 'notes', noteId), notePayload);
      batch.set(doc(db, 'users', uid, 'uploadedPdfs', pdfId), pdfPayload);
      await batch.commit();
    } else {
      await setDoc(doc(db, 'users', uid, 'notes', noteId), notePayload);
    }
  };

  try {
    await commitWrite(true);
  } catch (error) {
    // Backward-compatibility: if published rules on notes/uploadedPdfs don't yet whitelist
    // top-level subjectId/subjectName keys, retry storing them inside allowed fields/fileStats.
    if (isPermissionDeniedError(error) && (note.subjectId || note.subjectName)) {
      try {
        await commitWrite(false);
        return;
      } catch (retryError) {
        handleFirestoreError(retryError, OperationType.CREATE, currentPath);
      }
    }
    handleFirestoreError(error, OperationType.CREATE, currentPath);
  }
}

export async function deleteSmartNoteFromFirestore(rawUid: string, noteId: string): Promise<void> {
  const uid = assertValidUid(rawUid);
  const safeId = sanitizeDocId(noteId, 'note');
  const path = buildUserDocPath(uid, 'notes', safeId);
  try {
    await deleteDoc(doc(db, 'users', uid, 'notes', safeId));
  } catch (error) {
    handleFirestoreError(error, OperationType.DELETE, path);
  }
}

// =========================================================================
// QUIZZES & QUIZ ATTEMPTS
// =========================================================================

export function subscribeUserQuizzes(
  rawUid: string,
  onData: (quizzes: QuizTopic[]) => void,
  onError?: (err: Error) => void
): Unsubscribe {
  const uid = assertValidUid(rawUid);
  const path = buildUserDocPath(uid, 'quizzes');
  const q = query(collection(db, 'users', uid, 'quizzes'), where('uid', '==', uid));
  return onSnapshot(
    q,
    (snapshot) => {
      const sortedDocs = [...snapshot.docs].sort(
        (a, b) => getTimestampMillis(b.data().createdAt) - getTimestampMillis(a.data().createdAt)
      );
      const items: QuizTopic[] = sortedDocs.map((d) => {
        const data = d.data();
        return {
          id: d.id,
          courseCode: String(data.courseCode || 'GEN'),
          courseName: data.courseName ? String(data.courseName) : undefined,
          title: String(data.title || 'Quiz'),
          description: String(data.description || ''),
          difficulty: (data.difficulty as QuizTopic['difficulty']) || 'Medium',
          estimatedMinutes: Number(data.estimatedMinutes) || 5,
          questions: Array.isArray(data.questions) ? data.questions : [],
          customInstructions: data.customInstructions ? String(data.customInstructions) : undefined,
          createdAt: timestampToIso(data.createdAt) || undefined,
        };
      });
      onData(items);
    },
    (err) => {
      try {
        handleFirestoreError(err, OperationType.LIST, path);
      } catch (wrapped) {
        if (onError && wrapped instanceof Error) onError(wrapped);
      }
    }
  );
}

export function subscribeUserQuizAttempts(
  rawUid: string,
  onData: (attempts: QuizAttempt[]) => void,
  onError?: (err: Error) => void
): Unsubscribe {
  const uid = assertValidUid(rawUid);
  const path = buildUserDocPath(uid, 'quizAttempts');
  const q = query(collection(db, 'users', uid, 'quizAttempts'), where('uid', '==', uid));
  return onSnapshot(
    q,
    (snapshot) => {
      const sortedDocs = [...snapshot.docs].sort(
        (a, b) => getTimestampMillis(b.data().createdAt) - getTimestampMillis(a.data().createdAt)
      );
      const items: QuizAttempt[] = sortedDocs.map((d) => {
        const data = d.data();
        return {
          id: d.id,
          quizId: String(data.quizId || ''),
          quizTitle: String(data.quizTitle || 'Quiz'),
          courseCode: String(data.courseCode || 'GEN'),
          difficulty: (data.difficulty as QuizAttempt['difficulty']) || 'Medium',
          totalQuestions: Number(data.totalQuestions) || 0,
          score: Number(data.score) || 0,
          accuracy: Number(data.accuracy) || 0,
          timeTakenSeconds: Number(data.timeTakenSeconds) || 0,
          completedAt: String(data.completedAt || 'Recently'),
          answers: (data.answers || {}) as Record<string, number | string>,
          markedForReview: Array.isArray(data.markedForReview) ? data.markedForReview : [],
          questions: Array.isArray(data.questions) ? data.questions : [],
          evaluation: data.evaluation,
          aiAnalysis: data.aiAnalysis,
        };
      });
      onData(items);
    },
    (err) => {
      try {
        handleFirestoreError(err, OperationType.LIST, path);
      } catch (wrapped) {
        if (onError && wrapped instanceof Error) onError(wrapped);
      }
    }
  );
}

export async function saveQuizToFirestore(rawUid: string, quiz: QuizTopic): Promise<void> {
  const uid = assertValidUid(rawUid);
  const quizId = sanitizeDocId(quiz.id, 'quiz');
  const path = buildUserDocPath(uid, 'quizzes', quizId);
  try {
    const payload = buildQuizCreatePayload(uid, quiz, serverTimestamp());
    await setDoc(doc(db, 'users', uid, 'quizzes', quizId), payload);
  } catch (error) {
    handleFirestoreError(error, OperationType.CREATE, path);
  }
}

export async function saveQuizAttemptToFirestore(rawUid: string, attempt: QuizAttempt): Promise<void> {
  const uid = assertValidUid(rawUid);
  const attemptId = sanitizeDocId(attempt.id, 'attempt');
  const path = buildUserDocPath(uid, 'quizAttempts', attemptId);
  try {
    const payload = buildQuizAttemptCreatePayload(uid, attempt, serverTimestamp());
    await setDoc(doc(db, 'users', uid, 'quizAttempts', attemptId), payload);
  } catch (error) {
    handleFirestoreError(error, OperationType.CREATE, path);
  }
}

export async function updateQuizAttemptAnalysisInFirestore(
  rawUid: string,
  attemptId: string,
  aiAnalysis: NonNullable<QuizAttempt['aiAnalysis']>
): Promise<void> {
  const uid = assertValidUid(rawUid);
  const safeId = sanitizeDocId(attemptId, 'attempt');
  const path = buildUserDocPath(uid, 'quizAttempts', safeId);
  try {
    await updateDoc(
      doc(db, 'users', uid, 'quizAttempts', safeId),
      buildQuizAttemptAnalysisUpdatePayload(aiAnalysis, serverTimestamp())
    );
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, path);
  }
}

// =========================================================================
// AI TUTOR MESSAGES
// =========================================================================

export function subscribeTutorMessages(
  rawUid: string,
  onData: (messages: PersistedTutorMessage[]) => void,
  onError?: (err: Error) => void
): Unsubscribe {
  const uid = assertValidUid(rawUid);
  const path = buildUserDocPath(uid, 'tutorMessages');
  const q = query(collection(db, 'users', uid, 'tutorMessages'), where('uid', '==', uid));
  return onSnapshot(
    q,
    (snapshot) => {
      const sortedDocs = [...snapshot.docs].sort(
        (a, b) => getTimestampMillis(a.data().createdAt) - getTimestampMillis(a.data().createdAt)
      );
      const items: PersistedTutorMessage[] = sortedDocs.map((d) => {
        const data = d.data();
        return {
          id: d.id,
          sender: data.sender === 'user' ? 'user' : 'tutor',
          text: String(data.text || ''),
          subject: data.subject ? String(data.subject) : undefined,
          timestamp: String(data.timestamp || 'Just now'),
          source: data.source ? String(data.source) : undefined,
        };
      });
      onData(items);
    },
    (err) => {
      try {
        handleFirestoreError(err, OperationType.LIST, path);
      } catch (wrapped) {
        if (onError && wrapped instanceof Error) onError(wrapped);
      }
    }
  );
}

export async function saveTutorMessageToFirestore(
  rawUid: string,
  msg: PersistedTutorMessage
): Promise<void> {
  const uid = assertValidUid(rawUid);
  const msgId = sanitizeDocId(msg.id, 'msg');
  const path = buildUserDocPath(uid, 'tutorMessages', msgId);
  try {
    const payload = buildTutorMessageCreatePayload(uid, msg, serverTimestamp());
    await setDoc(doc(db, 'users', uid, 'tutorMessages', msgId), payload);
  } catch (error) {
    handleFirestoreError(error, OperationType.CREATE, path);
  }
}

export async function clearTutorMessagesInFirestore(rawUid: string): Promise<void> {
  const uid = assertValidUid(rawUid);
  const path = buildUserDocPath(uid, 'tutorMessages');
  let currentOp = OperationType.LIST;
  try {
    const q = query(collection(db, 'users', uid, 'tutorMessages'), where('uid', '==', uid));
    const snap = await getDocs(q);
    if (snap.empty) return;
    currentOp = OperationType.DELETE;
    const batch = writeBatch(db);
    snap.docs.forEach((d) => batch.delete(d.ref));
    await batch.commit();
  } catch (error) {
    handleFirestoreError(error, currentOp, path);
  }
}

// =========================================================================
// TASKS, ACTIVITIES & STUDY PROGRESS
// =========================================================================

export function subscribeUserTasks(
  rawUid: string,
  onData: (tasks: AcademicTask[]) => void,
  onError?: (err: Error) => void
): Unsubscribe {
  const uid = assertValidUid(rawUid);
  const path = buildUserDocPath(uid, 'tasks');
  const q = query(collection(db, 'users', uid, 'tasks'), where('uid', '==', uid));
  return onSnapshot(
    q,
    (snapshot) => {
      const sortedDocs = [...snapshot.docs].sort(
        (a, b) => getTimestampMillis(b.data().createdAt) - getTimestampMillis(a.data().createdAt)
      );
      const items: AcademicTask[] = sortedDocs.map((d) => {
        const data = d.data();
        return {
          id: d.id,
          title: String(data.title || ''),
          course: String(data.course || ''),
          courseCode: String(data.courseCode || 'GEN'),
          dueDate: String(data.dueDate || ''),
          priority: (data.priority as AcademicTask['priority']) || 'medium',
          completed: Boolean(data.completed),
          category: (data.category as AcademicTask['category']) || 'assignment',
        };
      });
      onData(items);
    },
    (err) => {
      try {
        handleFirestoreError(err, OperationType.LIST, path);
      } catch (wrapped) {
        if (onError && wrapped instanceof Error) onError(wrapped);
      }
    }
  );
}

export async function addUserTaskToFirestore(
  rawUid: string,
  task: Omit<AcademicTask, 'id'>
): Promise<AcademicTask> {
  const uid = assertValidUid(rawUid);
  const taskId = generateSafeDocId('task');
  const path = buildUserDocPath(uid, 'tasks', taskId);
  try {
    const payload = buildAcademicTaskCreatePayload(uid, task, serverTimestamp());
    await setDoc(doc(db, 'users', uid, 'tasks', taskId), payload);
    return {
      ...task,
      id: taskId,
      title: payload.title,
      course: payload.course,
      courseCode: payload.courseCode,
      dueDate: payload.dueDate,
      priority: payload.priority,
      completed: payload.completed,
      category: payload.category,
    };
  } catch (error) {
    handleFirestoreError(error, OperationType.CREATE, path);
  }
}

export async function toggleUserTaskInFirestore(
  rawUid: string,
  taskId: string,
  completed: boolean
): Promise<void> {
  const uid = assertValidUid(rawUid);
  const safeId = sanitizeDocId(taskId, 'task');
  const path = buildUserDocPath(uid, 'tasks', safeId);
  try {
    await updateDoc(doc(db, 'users', uid, 'tasks', safeId), {
      completed: Boolean(completed),
      updatedAt: serverTimestamp(),
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, path);
  }
}

export function subscribeUserActivities(
  rawUid: string,
  onData: (activities: ActivityItem[]) => void,
  onError?: (err: Error) => void
): Unsubscribe {
  const uid = assertValidUid(rawUid);
  const path = buildUserDocPath(uid, 'activities');
  const q = query(collection(db, 'users', uid, 'activities'), where('uid', '==', uid));
  return onSnapshot(
    q,
    (snapshot) => {
      const sortedDocs = [...snapshot.docs].sort(
        (a, b) => getTimestampMillis(b.data().createdAt) - getTimestampMillis(a.data().createdAt)
      );
      const items: ActivityItem[] = sortedDocs.slice(0, 12).map((d) => {
        const data = d.data();
        return {
          id: d.id,
          type: (data.type as ActivityItem['type']) || 'task',
          title: String(data.title || ''),
          description: String(data.description || ''),
          courseCode: String(data.courseCode || 'GEN'),
          timestamp: String(data.timestamp || 'Just now'),
          score: data.score ? String(data.score) : undefined,
        };
      });
      onData(items);
    },
    (err) => {
      try {
        handleFirestoreError(err, OperationType.LIST, path);
      } catch (wrapped) {
        if (onError && wrapped instanceof Error) onError(wrapped);
      }
    }
  );
}

export async function logUserActivityToFirestore(
  rawUid: string,
  activity: Omit<ActivityItem, 'id'>
): Promise<void> {
  const uid = assertValidUid(rawUid);
  const actId = generateSafeDocId('act');
  const path = buildUserDocPath(uid, 'activities', actId);
  try {
    const payload = buildActivityCreatePayload(uid, activity, serverTimestamp());
    await setDoc(doc(db, 'users', uid, 'activities', actId), payload);
  } catch (error) {
    handleFirestoreError(error, OperationType.CREATE, path);
  }
}

export function subscribeStudyProgress(
  rawUid: string,
  onData: (progress: StudyProgressRecord | null) => void,
  onError?: (err: Error) => void
): Unsubscribe {
  const uid = assertValidUid(rawUid);
  const path = buildUserDocPath(uid, 'studyProgress', 'summary');
  return onSnapshot(
    doc(db, 'users', uid, 'studyProgress', 'summary'),
    (snap) => {
      if (!snap.exists()) {
        onData(null);
        return;
      }
      const d = snap.data();
      onData({
        uid,
        pomodorosCompletedToday: Number(d.pomodorosCompletedToday) || 0,
        totalFocusMinutes: Number(d.totalFocusMinutes) || 0,
        streakDays: Number(d.streakDays) || 1,
        totalQuizzesTaken: typeof d.totalQuizzesTaken === 'number' ? d.totalQuizzesTaken : 0,
        averageQuizScore: typeof d.averageQuizScore === 'number' ? d.averageQuizScore : 0,
        weeklyHoursTarget: Number(d.weeklyHoursTarget) || 30,
      });
    },
    (err) => {
      try {
        handleFirestoreError(err, OperationType.GET, path);
      } catch (wrapped) {
        if (onError && wrapped instanceof Error) onError(wrapped);
      }
    }
  );
}

export async function updateStudyProgressInFirestore(
  rawUid: string,
  updates: Partial<Omit<StudyProgressRecord, 'uid'>>
): Promise<void> {
  const uid = assertValidUid(rawUid);
  const path = buildUserDocPath(uid, 'studyProgress', 'summary');
  const ref = doc(db, 'users', uid, 'studyProgress', 'summary');
  let currentOp = OperationType.GET;

  try {
    const snap = await getDoc(ref);
    if (!snap.exists()) {
      currentOp = OperationType.CREATE;
      await setDoc(
        ref,
        buildStudyProgressCreatePayload(uid, updates, serverTimestamp())
      );
      return;
    }

    currentOp = OperationType.UPDATE;
    const existingData = snap.data() as Record<string, unknown>;
    const updatePayload = stripUndefined(
      buildStudyProgressUpdatePayload(uid, existingData, updates, serverTimestamp())
    );
    await updateDoc(ref, updatePayload);
  } catch (error) {
    handleFirestoreError(error, currentOp, path);
  }
}
