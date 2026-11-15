import { BLUEPRINT_LIMITS, clampString, sanitizeDocId } from './firebase-helpers';
import {
  ActivityItem,
  QuizAttempt,
  QuizTopic,
  SmartNote,
} from '../data/mockData';
import { AcademicTask } from './academic-logic';

export interface FirebaseClientConfig {
  apiKey: string;
  authDomain: string;
  projectId: string;
  storageBucket: string;
  messagingSenderId: string;
  appId: string;
  firestoreDatabaseId: string;
}

export interface StudyProgressPayloadInput {
  pomodorosCompletedToday?: number;
  totalFocusMinutes?: number;
  streakDays?: number;
  totalQuizzesTaken?: number;
  averageQuizScore?: number;
  weeklyHoursTarget?: number;
}

export interface PdfMetadataInput {
  filename: string;
  sizeBytes: number;
  pages?: number;
  charCount?: number;
  sourceModel?: string;
  subjectId?: string;
  subjectName?: string;
}

export interface SubjectPayloadInput {
  name: string;
  code: string;
  instructor?: string;
  color?: string;
}

export interface TutorMessageInput {
  id: string;
  sender: 'user' | 'tutor';
  text: string;
  subject?: string;
  timestamp: string;
  source?: string;
}

function clampNumber(value: unknown, min: number, max: number, fallback: number): number {
  const num = Number(value);
  if (!Number.isFinite(num)) return fallback;
  return Math.min(Math.max(num, min), max);
}

function clampInt(value: unknown, min: number, max: number, fallback: number): number {
  return Math.round(clampNumber(value, min, max, fallback));
}

/**
 * Resolves the Firebase web client config, allowing non-empty VITE_FIREBASE_*
 * environment variables to override static fallback values from firebase-applet-config.json.
 */
export function resolveFirebaseConfig(
  env: Record<string, string | undefined>,
  fallback: Partial<FirebaseClientConfig>
): FirebaseClientConfig {
  const pick = (envKey: string, fbVal?: string, defaultVal = ''): string => {
    const rawEnv = env[envKey];
    if (typeof rawEnv === 'string' && rawEnv.trim().length > 0) {
      return rawEnv.trim();
    }
    if (typeof fbVal === 'string' && fbVal.trim().length > 0) {
      return fbVal.trim();
    }
    return defaultVal;
  };

  return {
    apiKey: pick('VITE_FIREBASE_API_KEY', fallback.apiKey),
    authDomain: pick('VITE_FIREBASE_AUTH_DOMAIN', fallback.authDomain),
    projectId: pick('VITE_FIREBASE_PROJECT_ID', fallback.projectId),
    storageBucket: pick('VITE_FIREBASE_STORAGE_BUCKET', fallback.storageBucket),
    messagingSenderId: pick('VITE_FIREBASE_MESSAGING_SENDER_ID', fallback.messagingSenderId),
    appId: pick('VITE_FIREBASE_APP_ID', fallback.appId),
    firestoreDatabaseId: pick(
      'VITE_FIREBASE_FIRESTORE_DATABASE_ID',
      fallback.firestoreDatabaseId,
      '(default)'
    ),
  };
}

/**
 * Validates and preserves the raw Firebase Auth UID verbatim so every Firestore
 * document path and `uid` field matches `request.auth.uid` without transformation.
 */
export function assertValidUid(uid: string | null | undefined): string {
  if (typeof uid !== 'string' || uid.trim().length === 0) {
    throw new Error('Authenticated Firebase UID is required for Firestore operations.');
  }
  const trimmed = uid.trim();
  if (!/^[a-zA-Z0-9_-]{1,128}$/.test(trimmed)) {
    throw new Error(`Invalid Firebase UID format: "${trimmed}"`);
  }
  return trimmed;
}

export function buildUserDocPath(
  rawUid: string,
  subcollection?: string,
  docId?: string
): string {
  const uid = assertValidUid(rawUid);
  if (!subcollection) return `users/${uid}`;
  if (!docId) return `users/${uid}/${subcollection}`;
  return `users/${uid}/${subcollection}/${docId}`;
}

export function generateSafeDocId(prefix: string): string {
  const randomSuffix = Math.random().toString(36).slice(2, 6);
  return sanitizeDocId(`${prefix}-${Date.now()}-${randomSuffix}`, prefix);
}

/**
 * Recursively removes `undefined` properties while keeping non-plain objects
 * (such as Firestore serverTimestamp() FieldValue sentinels or Timestamps) intact.
 */
export function stripUndefined<T>(obj: T): T {
  if (Array.isArray(obj)) {
    return obj.map((item) => stripUndefined(item)) as unknown as T;
  }
  if (
    obj !== null &&
    typeof obj === 'object' &&
    Object.getPrototypeOf(obj) === Object.prototype
  ) {
    const out: Record<string, unknown> = {};
    for (const [key, val] of Object.entries(obj as Record<string, unknown>)) {
      if (val !== undefined) {
        out[key] = stripUndefined(val);
      }
    }
    return out as T;
  }
  return obj;
}

export function buildUserProfileCreatePayload<TTimestamp>(
  rawUid: string,
  params: {
    name: string;
    email: string;
    photoUrl?: string;
    providerId?: string;
    university?: string;
    major?: string;
    classYear?: string;
    currentTerm?: string;
    streakDays?: number;
    weeklyTargetHours?: number;
  },
  timestampSentinel: TTimestamp
) {
  const uid = assertValidUid(rawUid);
  return {
    uid,
    name: clampString(params.name, BLUEPRINT_LIMITS.NAME_MAX, 'Student'),
    email: clampString(params.email || `${uid}@campus-ai.local`, BLUEPRINT_LIMITS.EMAIL_MAX),
    photoUrl: clampString(params.photoUrl || '', BLUEPRINT_LIMITS.PHOTO_URL_MAX),
    providerId: clampString(params.providerId || 'password', 64, 'password'),
    university: clampString(params.university || 'Stanford University', BLUEPRINT_LIMITS.UNIVERSITY_MAX),
    major: clampString(params.major || 'B.S. Computer Science & AI', BLUEPRINT_LIMITS.MAJOR_MAX),
    classYear: clampString(params.classYear || 'Class of 2027', 40),
    studentId: `ST-${uid.slice(0, 6).toUpperCase()}`,
    currentTerm: clampString(params.currentTerm || 'Fall 2026', 40),
    streakDays: clampInt(params.streakDays ?? 1, 0, 10000, 1),
    weeklyTargetHours: clampInt(params.weeklyTargetHours ?? 30, 1, 168, 30),
    createdAt: timestampSentinel,
    updatedAt: timestampSentinel,
  };
}

export function buildUserProfileUpdatePayload<TTimestamp>(
  updates: Partial<{
    name: string;
    university: string;
    major: string;
    classYear: string;
    weeklyTargetHours: number;
    streakDays: number;
    photoUrl: string;
  }>,
  timestampSentinel: TTimestamp
): Record<string, unknown> {
  const payload: Record<string, unknown> = {
    updatedAt: timestampSentinel,
  };
  if (updates.name !== undefined) {
    payload.name = clampString(updates.name, BLUEPRINT_LIMITS.NAME_MAX, 'Student');
  }
  if (updates.university !== undefined) {
    payload.university = clampString(updates.university, BLUEPRINT_LIMITS.UNIVERSITY_MAX);
  }
  if (updates.major !== undefined) {
    payload.major = clampString(updates.major, BLUEPRINT_LIMITS.MAJOR_MAX);
  }
  if (updates.classYear !== undefined) {
    payload.classYear = clampString(updates.classYear, 40);
  }
  if (updates.photoUrl !== undefined) {
    payload.photoUrl = clampString(updates.photoUrl, BLUEPRINT_LIMITS.PHOTO_URL_MAX);
  }
  if (updates.weeklyTargetHours !== undefined) {
    payload.weeklyTargetHours = clampInt(updates.weeklyTargetHours, 1, 168, 30);
  }
  if (updates.streakDays !== undefined) {
    payload.streakDays = clampInt(updates.streakDays, 0, 10000, 0);
  }
  return payload;
}

export function buildStudyProgressCreatePayload<TTimestamp>(
  rawUid: string,
  updates: StudyProgressPayloadInput,
  timestampSentinel: TTimestamp
) {
  const uid = assertValidUid(rawUid);
  return {
    uid,
    pomodorosCompletedToday: clampInt(updates.pomodorosCompletedToday ?? 0, 0, 500, 0),
    totalFocusMinutes: clampInt(updates.totalFocusMinutes ?? 0, 0, 1000000, 0),
    streakDays: clampInt(updates.streakDays ?? 1, 0, 10000, 1),
    totalQuizzesTaken: clampInt(updates.totalQuizzesTaken ?? 0, 0, 100000, 0),
    averageQuizScore: clampInt(updates.averageQuizScore ?? 0, 0, 100, 0),
    weeklyHoursTarget: clampInt(updates.weeklyHoursTarget ?? 30, 1, 168, 30),
    createdAt: timestampSentinel,
    updatedAt: timestampSentinel,
  };
}

/**
 * Builds an updateDoc payload for `users/{uid}/studyProgress/summary`.
 * Preserves immutable `uid` and `createdAt` when already present on the existing
 * document, while safely backfilling any missing required fields on legacy docs.
 */
export function buildStudyProgressUpdatePayload<TTimestamp>(
  rawUid: string,
  existingData: Record<string, unknown>,
  updates: StudyProgressPayloadInput,
  timestampSentinel: TTimestamp
): Record<string, unknown> {
  const uid = assertValidUid(rawUid);
  const payload: Record<string, unknown> = {
    updatedAt: timestampSentinel,
  };

  if (updates.pomodorosCompletedToday !== undefined) {
    payload.pomodorosCompletedToday = clampInt(updates.pomodorosCompletedToday, 0, 500, 0);
  }
  if (updates.totalFocusMinutes !== undefined) {
    payload.totalFocusMinutes = clampInt(updates.totalFocusMinutes, 0, 1000000, 0);
  }
  if (updates.streakDays !== undefined) {
    payload.streakDays = clampInt(updates.streakDays, 0, 10000, 1);
  }
  if (updates.totalQuizzesTaken !== undefined) {
    payload.totalQuizzesTaken = clampInt(updates.totalQuizzesTaken, 0, 100000, 0);
  }
  if (updates.averageQuizScore !== undefined) {
    payload.averageQuizScore = clampInt(updates.averageQuizScore, 0, 100, 0);
  }
  if (updates.weeklyHoursTarget !== undefined) {
    payload.weeklyHoursTarget = clampInt(updates.weeklyHoursTarget, 1, 168, 30);
  }

  const hasValidNum = (val: unknown, min: number, max: number): boolean =>
    typeof val === 'number' && Number.isFinite(val) && val >= min && val <= max;

  // Backfill or repair required/bounded fields if missing or out-of-bounds on a legacy document
  if (existingData.uid === undefined) {
    payload.uid = uid;
  }
  if (existingData.createdAt === undefined) {
    payload.createdAt = timestampSentinel;
  }
  if (!hasValidNum(existingData.pomodorosCompletedToday, 0, 500) && payload.pomodorosCompletedToday === undefined) {
    payload.pomodorosCompletedToday = clampInt(existingData.pomodorosCompletedToday, 0, 500, 0);
  }
  if (!hasValidNum(existingData.totalFocusMinutes, 0, 1000000) && payload.totalFocusMinutes === undefined) {
    payload.totalFocusMinutes = clampInt(existingData.totalFocusMinutes, 0, 1000000, 0);
  }
  if (!hasValidNum(existingData.streakDays, 0, 10000) && payload.streakDays === undefined) {
    payload.streakDays = clampInt(existingData.streakDays, 0, 10000, 1);
  }
  if (!hasValidNum(existingData.weeklyHoursTarget, 1, 168) && payload.weeklyHoursTarget === undefined) {
    payload.weeklyHoursTarget = clampInt(existingData.weeklyHoursTarget, 1, 168, 30);
  }
  if (
    existingData.totalQuizzesTaken !== undefined &&
    !hasValidNum(existingData.totalQuizzesTaken, 0, 100000) &&
    payload.totalQuizzesTaken === undefined
  ) {
    payload.totalQuizzesTaken = clampInt(existingData.totalQuizzesTaken, 0, 100000, 0);
  }
  if (
    existingData.averageQuizScore !== undefined &&
    !hasValidNum(existingData.averageQuizScore, 0, 100) &&
    payload.averageQuizScore === undefined
  ) {
    payload.averageQuizScore = clampInt(existingData.averageQuizScore, 0, 100, 0);
  }

  return payload;
}

export function buildSubjectCreatePayload<TTimestamp>(
  rawUid: string,
  subject: SubjectPayloadInput,
  timestampSentinel: TTimestamp
) {
  const uid = assertValidUid(rawUid);
  return stripUndefined({
    uid,
    name: clampString(subject.name, BLUEPRINT_LIMITS.NAME_MAX, 'Subject'),
    code: clampString(subject.code, BLUEPRINT_LIMITS.COURSE_CODE_MAX, 'SUBJ'),
    ...(subject.instructor?.trim()
      ? { instructor: clampString(subject.instructor, 120) }
      : {}),
    ...(subject.color?.trim()
      ? { color: clampString(subject.color, 32) }
      : {}),
    createdAt: timestampSentinel,
    updatedAt: timestampSentinel,
  });
}

export function buildSubjectUpdatePayload<TTimestamp>(
  updates: Partial<SubjectPayloadInput>,
  timestampSentinel: TTimestamp
): Record<string, unknown> {
  const payload: Record<string, unknown> = {
    updatedAt: timestampSentinel,
  };
  if (updates.name !== undefined) {
    payload.name = clampString(updates.name, BLUEPRINT_LIMITS.NAME_MAX, 'Subject');
  }
  if (updates.code !== undefined) {
    payload.code = clampString(updates.code, BLUEPRINT_LIMITS.COURSE_CODE_MAX, 'SUBJ');
  }
  if (updates.instructor !== undefined) {
    payload.instructor = clampString(updates.instructor, 120);
  }
  if (updates.color !== undefined) {
    payload.color = clampString(updates.color, 32);
  }
  return payload;
}

export function buildSmartNoteCreatePayload<TTimestamp>(
  rawUid: string,
  note: SmartNote,
  pdfMetadata: PdfMetadataInput | undefined,
  timestampSentinel: TTimestamp,
  options?: { includeTopLevelSubjectFields?: boolean }
) {
  const uid = assertValidUid(rawUid);
  const includeSubjectFields = options?.includeTopLevelSubjectFields !== false;
  const cleanTags = (note.tags || [])
    .slice(0, BLUEPRINT_LIMITS.TAGS_MAX)
    .map((t) => clampString(t, BLUEPRINT_LIMITS.TAG_LEN_MAX))
    .filter(Boolean);

  const resolvedSubjectId = note.subjectId || pdfMetadata?.subjectId || note.fileStats?.subjectId;
  const resolvedSubjectName =
    note.subjectName || pdfMetadata?.subjectName || note.fileStats?.subjectName || note.courseName;

  const normalizedFileStats = note.fileStats
    ? stripUndefined({
        ...note.fileStats,
        ...(resolvedSubjectId ? { subjectId: sanitizeDocId(resolvedSubjectId, 'subj') } : {}),
        ...(resolvedSubjectName
          ? { subjectName: clampString(resolvedSubjectName, BLUEPRINT_LIMITS.COURSE_NAME_MAX) }
          : {}),
      })
    : undefined;

  return stripUndefined({
    uid,
    ...(includeSubjectFields && resolvedSubjectId
      ? { subjectId: sanitizeDocId(resolvedSubjectId, 'subj') }
      : {}),
    ...(includeSubjectFields && resolvedSubjectName
      ? { subjectName: clampString(resolvedSubjectName, BLUEPRINT_LIMITS.COURSE_NAME_MAX) }
      : {}),
    courseCode: clampString(note.courseCode, BLUEPRINT_LIMITS.COURSE_CODE_MAX, 'GEN'),
    courseName: clampString(resolvedSubjectName || note.courseName, BLUEPRINT_LIMITS.COURSE_NAME_MAX, 'Academic Course'),
    title: clampString(note.title, BLUEPRINT_LIMITS.TITLE_MAX, 'Untitled Note'),
    date: clampString(note.date, BLUEPRINT_LIMITS.DATE_MAX, 'Just now'),
    tags: cleanTags,
    excerpt: clampString(note.excerpt, BLUEPRINT_LIMITS.EXCERPT_MAX),
    content: clampString(note.content, BLUEPRINT_LIMITS.CONTENT_MAX),
    readTime: clampString(note.readTime, BLUEPRINT_LIMITS.READ_TIME_MAX, '4 min read'),
    ...(note.keyPoints?.length
      ? { keyPoints: note.keyPoints.slice(0, BLUEPRINT_LIMITS.KEYPOINTS_MAX) }
      : {}),
    ...(note.definitions?.length
      ? { definitions: note.definitions.slice(0, BLUEPRINT_LIMITS.DEFINITIONS_MAX) }
      : {}),
    ...(note.examQuestions?.length
      ? { examQuestions: note.examQuestions.slice(0, BLUEPRINT_LIMITS.EXAM_QUESTIONS_MAX) }
      : {}),
    ...(normalizedFileStats ? { fileStats: normalizedFileStats } : {}),
    isPdfGenerated: Boolean(pdfMetadata || note.fileStats),
    createdAt: timestampSentinel,
    updatedAt: timestampSentinel,
  });
}

export function buildUploadedPdfCreatePayload<TTimestamp>(
  rawUid: string,
  noteId: string,
  courseCode: string,
  pdfMetadata: PdfMetadataInput,
  timestampSentinel: TTimestamp,
  options?: { includeTopLevelSubjectFields?: boolean }
) {
  const uid = assertValidUid(rawUid);
  const safeNoteId = sanitizeDocId(noteId, 'note');
  const includeSubjectFields = options?.includeTopLevelSubjectFields !== false;

  return stripUndefined({
    uid,
    ...(includeSubjectFields && pdfMetadata.subjectId
      ? { subjectId: sanitizeDocId(pdfMetadata.subjectId, 'subj') }
      : {}),
    ...(includeSubjectFields && pdfMetadata.subjectName
      ? { subjectName: clampString(pdfMetadata.subjectName, BLUEPRINT_LIMITS.COURSE_NAME_MAX) }
      : {}),
    filename: clampString(pdfMetadata.filename, BLUEPRINT_LIMITS.FILENAME_MAX, 'document.pdf'),
    sizeBytes: clampInt(pdfMetadata.sizeBytes, 0, 52428800, 0),
    ...(pdfMetadata.pages !== undefined
      ? { pages: clampInt(pdfMetadata.pages, 0, 5000, 1) }
      : {}),
    ...(pdfMetadata.charCount !== undefined
      ? { charCount: clampInt(pdfMetadata.charCount, 0, 2000000, 0) }
      : {}),
    courseCode: clampString(courseCode, BLUEPRINT_LIMITS.COURSE_CODE_MAX, 'GEN'),
    noteId: safeNoteId,
    ...(pdfMetadata.sourceModel
      ? { sourceModel: clampString(pdfMetadata.sourceModel, 80) }
      : {}),
    createdAt: timestampSentinel,
  });
}

function normalizeDifficulty(difficulty: unknown): 'Easy' | 'Medium' | 'Hard' {
  if (difficulty === 'Easy' || difficulty === 'Medium' || difficulty === 'Hard') {
    return difficulty;
  }
  return 'Medium';
}

export function buildQuizCreatePayload<TTimestamp>(
  rawUid: string,
  quiz: QuizTopic,
  timestampSentinel: TTimestamp
) {
  const uid = assertValidUid(rawUid);
  const questions = Array.isArray(quiz.questions)
    ? quiz.questions.slice(0, BLUEPRINT_LIMITS.QUIZ_QUESTIONS_MAX)
    : [];
  if (questions.length === 0) {
    throw new Error('Quiz must contain at least one question.');
  }

  return stripUndefined({
    uid,
    courseCode: clampString(quiz.courseCode, BLUEPRINT_LIMITS.COURSE_CODE_MAX, 'GEN'),
    ...(quiz.courseName
      ? { courseName: clampString(quiz.courseName, BLUEPRINT_LIMITS.COURSE_NAME_MAX) }
      : {}),
    title: clampString(quiz.title, BLUEPRINT_LIMITS.TITLE_MAX, 'Custom Quiz'),
    description: clampString(quiz.description, BLUEPRINT_LIMITS.QUIZ_DESC_MAX),
    difficulty: normalizeDifficulty(quiz.difficulty),
    estimatedMinutes: clampInt(quiz.estimatedMinutes ?? 5, 1, 180, 5),
    questions,
    ...(quiz.customInstructions
      ? { customInstructions: clampString(quiz.customInstructions, 1000) }
      : {}),
    createdAt: timestampSentinel,
  });
}

export function buildQuizAttemptCreatePayload<TTimestamp>(
  rawUid: string,
  attempt: QuizAttempt,
  timestampSentinel: TTimestamp
) {
  const uid = assertValidUid(rawUid);
  const questions = Array.isArray(attempt.questions) ? attempt.questions.slice(0, 50) : [];
  if (questions.length === 0) {
    throw new Error('Quiz attempt must contain at least one question.');
  }

  return stripUndefined({
    uid,
    quizId: clampString(attempt.quizId, 128, 'quiz'),
    quizTitle: clampString(attempt.quizTitle, BLUEPRINT_LIMITS.TITLE_MAX, 'Quiz'),
    courseCode: clampString(attempt.courseCode, BLUEPRINT_LIMITS.COURSE_CODE_MAX, 'GEN'),
    difficulty: normalizeDifficulty(attempt.difficulty),
    totalQuestions: clampInt(attempt.totalQuestions || questions.length, 1, 50, questions.length),
    score: clampInt(attempt.score ?? 0, 0, 50, 0),
    accuracy: clampInt(attempt.accuracy ?? 0, 0, 100, 0),
    timeTakenSeconds: clampInt(attempt.timeTakenSeconds ?? 0, 0, 86400, 0),
    completedAt: clampString(attempt.completedAt, BLUEPRINT_LIMITS.DATE_MAX, 'Just now'),
    answers: attempt.answers || {},
    markedForReview: Array.isArray(attempt.markedForReview)
      ? attempt.markedForReview.slice(0, 50)
      : [],
    questions,
    evaluation: attempt.evaluation || {},
    ...(attempt.aiAnalysis ? { aiAnalysis: attempt.aiAnalysis } : {}),
    createdAt: timestampSentinel,
    updatedAt: timestampSentinel,
  });
}

export function buildQuizAttemptAnalysisUpdatePayload<TTimestamp>(
  aiAnalysis: NonNullable<QuizAttempt['aiAnalysis']>,
  timestampSentinel: TTimestamp
) {
  return {
    aiAnalysis: stripUndefined(aiAnalysis),
    updatedAt: timestampSentinel,
  };
}

export function buildTutorMessageCreatePayload<TTimestamp>(
  rawUid: string,
  msg: TutorMessageInput,
  timestampSentinel: TTimestamp
) {
  const uid = assertValidUid(rawUid);
  return stripUndefined({
    uid,
    sender: msg.sender === 'user' ? 'user' : 'tutor',
    text: clampString(msg.text, BLUEPRINT_LIMITS.TUTOR_MESSAGE_MAX, '...'),
    ...(msg.subject
      ? { subject: clampString(msg.subject, BLUEPRINT_LIMITS.TUTOR_SUBJECT_MAX) }
      : {}),
    timestamp: clampString(msg.timestamp, 64, 'Just now'),
    ...(msg.source ? { source: clampString(msg.source, 80) } : {}),
    createdAt: timestampSentinel,
  });
}

export function buildAcademicTaskCreatePayload<TTimestamp>(
  rawUid: string,
  task: Omit<AcademicTask, 'id'>,
  timestampSentinel: TTimestamp
) {
  const uid = assertValidUid(rawUid);
  const priority =
    task.priority === 'high' || task.priority === 'medium' || task.priority === 'low'
      ? task.priority
      : 'medium';
  const category =
    task.category === 'assignment' ||
    task.category === 'exam' ||
    task.category === 'reading' ||
    task.category === 'lab'
      ? task.category
      : 'assignment';

  return {
    uid,
    title: clampString(task.title, BLUEPRINT_LIMITS.TITLE_MAX, 'Task'),
    course: clampString(task.course, BLUEPRINT_LIMITS.COURSE_NAME_MAX, 'Academic Course'),
    courseCode: clampString(task.courseCode, BLUEPRINT_LIMITS.COURSE_CODE_MAX, 'GEN'),
    dueDate: clampString(task.dueDate, BLUEPRINT_LIMITS.DATE_MAX, 'Soon'),
    priority,
    completed: Boolean(task.completed),
    category,
    createdAt: timestampSentinel,
    updatedAt: timestampSentinel,
  };
}

export function buildActivityCreatePayload<TTimestamp>(
  rawUid: string,
  activity: Omit<ActivityItem, 'id'>,
  timestampSentinel: TTimestamp
) {
  const uid = assertValidUid(rawUid);
  const type =
    activity.type === 'quiz' ||
    activity.type === 'note' ||
    activity.type === 'task' ||
    activity.type === 'tutor'
      ? activity.type
      : 'task';

  return stripUndefined({
    uid,
    type,
    title: clampString(activity.title, 200, 'Academic Activity'),
    description: clampString(activity.description, BLUEPRINT_LIMITS.ACTIVITY_DESC_MAX),
    courseCode: clampString(activity.courseCode, BLUEPRINT_LIMITS.COURSE_CODE_MAX, 'GEN'),
    timestamp: clampString(activity.timestamp, BLUEPRINT_LIMITS.DATE_MAX, 'Just now'),
    ...(activity.score ? { score: clampString(activity.score, 40) } : {}),
    createdAt: timestampSentinel,
  });
}
