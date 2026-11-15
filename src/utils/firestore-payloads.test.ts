import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import appletConfig from '../../firebase-applet-config.json' with { type: 'json' };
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
  buildTutorMessageCreatePayload,
  buildUploadedPdfCreatePayload,
  buildUserDocPath,
  buildUserProfileCreatePayload,
  buildUserProfileUpdatePayload,
  resolveFirebaseConfig,
  stripUndefined,
} from './firestore-payloads';

class FakeFieldValue {
  readonly _methodName = 'serverTimestamp';
}
const SENTINEL = new FakeFieldValue();
const SAMPLE_UID = '0Zyt2tVLR0Up8YWKHen3PanZKXC3';

describe('Firebase Config & UID Path Resolution', () => {
  it('resolves campus-ai-9e843 and (default) from firebase-applet-config.json when env vars are unset', () => {
    const resolved = resolveFirebaseConfig({}, appletConfig);
    assert.equal(resolved.projectId, 'campus-ai-9e843');
    assert.equal(resolved.authDomain, 'campus-ai-9e843.firebaseapp.com');
    assert.equal(resolved.firestoreDatabaseId, '(default)');
    assert.equal(resolved.appId, '1:499989890176:web:d89b0fde1d5fe20c421265');
  });

  it('allows non-empty VITE_FIREBASE_* environment variables to override static fallback', () => {
    const resolved = resolveFirebaseConfig(
      {
        VITE_FIREBASE_PROJECT_ID: ' override-proj ',
        VITE_FIREBASE_FIRESTORE_DATABASE_ID: 'custom-db',
        VITE_FIREBASE_API_KEY: '',
      },
      appletConfig
    );
    assert.equal(resolved.projectId, 'override-proj');
    assert.equal(resolved.firestoreDatabaseId, 'custom-db');
    assert.equal(resolved.apiKey, appletConfig.apiKey);
  });

  it('preserves exact authenticated Firebase UID across all Firestore paths', () => {
    assert.equal(assertValidUid(SAMPLE_UID), SAMPLE_UID);
    assert.equal(buildUserDocPath(SAMPLE_UID), `users/${SAMPLE_UID}`);
    assert.equal(
      buildUserDocPath(SAMPLE_UID, 'studyProgress', 'summary'),
      `users/${SAMPLE_UID}/studyProgress/summary`
    );
    assert.equal(
      buildUserDocPath(SAMPLE_UID, 'notes', 'note-1'),
      `users/${SAMPLE_UID}/notes/note-1`
    );
    assert.equal(
      buildUserDocPath(SAMPLE_UID, 'uploadedPdfs', 'pdf-1'),
      `users/${SAMPLE_UID}/uploadedPdfs/pdf-1`
    );
    assert.equal(
      buildUserDocPath(SAMPLE_UID, 'quizzes', 'quiz-1'),
      `users/${SAMPLE_UID}/quizzes/quiz-1`
    );
    assert.equal(
      buildUserDocPath(SAMPLE_UID, 'quizAttempts', 'attempt-1'),
      `users/${SAMPLE_UID}/quizAttempts/attempt-1`
    );
    assert.equal(
      buildUserDocPath(SAMPLE_UID, 'tutorMessages', 'msg-1'),
      `users/${SAMPLE_UID}/tutorMessages/msg-1`
    );
    assert.equal(
      buildUserDocPath(SAMPLE_UID, 'tasks', 'task-1'),
      `users/${SAMPLE_UID}/tasks/task-1`
    );
    assert.equal(
      buildUserDocPath(SAMPLE_UID, 'activities', 'act-1'),
      `users/${SAMPLE_UID}/activities/act-1`
    );
    assert.throws(() => assertValidUid(''), /required/i);
    assert.throws(() => assertValidUid('../bad/uid'), /Invalid Firebase UID/);
  });
});

describe('User Profile & Study Progress Payloads', () => {
  it('builds valid user profile create and update payloads with clamped bounds', () => {
    const created = buildUserProfileCreatePayload(
      SAMPLE_UID,
      {
        name: 'Jitin Baghel',
        email: 'jitinbaghel109@gmail.com',
        providerId: 'google.com',
      },
      SENTINEL
    );
    assert.equal(created.uid, SAMPLE_UID);
    assert.equal(created.weeklyTargetHours, 30);
    assert.equal(created.streakDays, 1);
    assert.equal(created.createdAt, SENTINEL);
    assert.equal(created.updatedAt, SENTINEL);

    const updated = buildUserProfileUpdatePayload(
      { weeklyTargetHours: 500, streakDays: -4, name: '  Alex  ' },
      SENTINEL
    );
    assert.equal(updated.weeklyTargetHours, 168);
    assert.equal(updated.streakDays, 0);
    assert.equal(updated.name, 'Alex');
    assert.equal(updated.updatedAt, SENTINEL);
    assert.equal('uid' in updated, false);
    assert.equal('createdAt' in updated, false);
  });

  it('initializes studyProgress/summary with all required fields', () => {
    const payload = buildStudyProgressCreatePayload(
      SAMPLE_UID,
      { weeklyHoursTarget: 42 },
      SENTINEL
    );
    assert.deepEqual(payload, {
      uid: SAMPLE_UID,
      pomodorosCompletedToday: 0,
      totalFocusMinutes: 0,
      streakDays: 1,
      totalQuizzesTaken: 0,
      averageQuizScore: 0,
      weeklyHoursTarget: 42,
      createdAt: SENTINEL,
      updatedAt: SENTINEL,
    });
  });

  it('preserves immutable uid/createdAt when updating complete studyProgress/summary', () => {
    const existing = {
      uid: SAMPLE_UID,
      pomodorosCompletedToday: 2,
      totalFocusMinutes: 50,
      streakDays: 3,
      weeklyHoursTarget: 30,
      createdAt: { seconds: 1700000000 },
    };
    const update = buildStudyProgressUpdatePayload(
      SAMPLE_UID,
      existing,
      { pomodorosCompletedToday: 3, totalFocusMinutes: 75, weeklyHoursTarget: 999 },
      SENTINEL
    );
    assert.equal(update.pomodorosCompletedToday, 3);
    assert.equal(update.totalFocusMinutes, 75);
    assert.equal(update.weeklyHoursTarget, 168);
    assert.equal(update.updatedAt, SENTINEL);
    assert.equal('uid' in update, false);
    assert.equal('createdAt' in update, false);
  });

  it('backfills missing required fields on incomplete studyProgress/summary documents', () => {
    const incompleteExisting = {
      weeklyHoursTarget: 25,
    };
    const update = buildStudyProgressUpdatePayload(
      SAMPLE_UID,
      incompleteExisting,
      { pomodorosCompletedToday: 1 },
      SENTINEL
    );
    assert.equal(update.uid, SAMPLE_UID);
    assert.equal(update.createdAt, SENTINEL);
    assert.equal(update.pomodorosCompletedToday, 1);
    assert.equal(update.totalFocusMinutes, 0);
    assert.equal(update.streakDays, 1);
    assert.equal(update.updatedAt, SENTINEL);
  });

  it('repairs out-of-range legacy numeric fields on studyProgress/summary while preserving valid fields', () => {
    const legacyOutOfBounds = {
      uid: SAMPLE_UID,
      createdAt: { seconds: 1700000000 },
      pomodorosCompletedToday: 4,
      totalFocusMinutes: 100,
      streakDays: -3,
      weeklyHoursTarget: 0,
      averageQuizScore: 150,
    };
    const update = buildStudyProgressUpdatePayload(
      SAMPLE_UID,
      legacyOutOfBounds,
      { pomodorosCompletedToday: 5 },
      SENTINEL
    );
    assert.equal(update.pomodorosCompletedToday, 5);
    assert.equal(update.streakDays, 0);
    assert.equal(update.weeklyHoursTarget, 1);
    assert.equal(update.averageQuizScore, 100);
    assert.equal('totalFocusMinutes' in update, false);
    assert.equal('uid' in update, false);
    assert.equal('createdAt' in update, false);
    assert.equal(update.updatedAt, SENTINEL);
  });
});

describe('Notes, PDFs, Quizzes, Attempts, Tutor, Tasks & Activities Payloads', () => {
  it('builds SmartNote and UploadedPdf payloads and preserves non-plain sentinel objects', () => {
    const notePayload = buildSmartNoteCreatePayload(
      SAMPLE_UID,
      {
        id: 'note-1',
        courseCode: 'CS 301',
        courseName: 'Algorithms',
        title: 'Graph Traversal',
        date: 'Today',
        tags: ['BFS', 'DFS'],
        excerpt: 'Summary',
        content: '# Graphs',
        readTime: '3 min read',
      },
      { filename: 'lecture.pdf', sizeBytes: 1024, pages: 12, charCount: 5000000 },
      SENTINEL
    );
    assert.equal(notePayload.uid, SAMPLE_UID);
    assert.equal(notePayload.isPdfGenerated, true);
    assert.equal(notePayload.createdAt, SENTINEL);

    const pdfPayload = buildUploadedPdfCreatePayload(
      SAMPLE_UID,
      'note-1',
      'CS 301',
      { filename: 'lecture.pdf', sizeBytes: 1024, pages: 12, charCount: 5000000 },
      SENTINEL
    );
    assert.equal(pdfPayload.uid, SAMPLE_UID);
    assert.equal(pdfPayload.noteId, 'note-1');
    assert.equal(pdfPayload.charCount, 2000000);
    assert.equal(pdfPayload.createdAt, SENTINEL);

    class FakeFieldValue {
      readonly methodName = 'serverTimestamp';
    }
    const sentinelInstance = new FakeFieldValue();
    const cleaned = stripUndefined({ a: 1, b: undefined, ts: sentinelInstance });
    assert.equal('b' in cleaned, false);
    assert.equal(cleaned.ts, sentinelInstance);
  });

  it('builds Quiz, QuizAttempt, and AI analysis update payloads cleanly', () => {
    const quizPayload = buildQuizCreatePayload(
      SAMPLE_UID,
      {
        id: 'quiz-1',
        courseCode: 'CS 301',
        title: 'Trees Quiz',
        description: 'BSTs',
        difficulty: 'Hard',
        estimatedMinutes: 10,
        questions: [
          {
            id: 'q1',
            question: 'Height of balanced BST?',
            options: ['O(log n)', 'O(n)', 'O(1)', 'O(n^2)'],
            correctIndex: 0,
            explanation: 'Balanced trees keep logarithmic height.',
            topic: 'BST',
          },
        ],
      },
      SENTINEL
    );
    assert.equal(quizPayload.uid, SAMPLE_UID);
    assert.equal(quizPayload.questions.length, 1);

    const attemptPayload = buildQuizAttemptCreatePayload(
      SAMPLE_UID,
      {
        id: 'attempt-1',
        quizId: 'quiz-1',
        quizTitle: 'Trees Quiz',
        courseCode: 'CS 301',
        difficulty: 'Hard',
        totalQuestions: 1,
        score: 1,
        accuracy: 100,
        timeTakenSeconds: 45,
        completedAt: 'Just now',
        answers: { q1: 0 },
        markedForReview: [],
        questions: quizPayload.questions,
        evaluation: {
          score: 1,
          total: 1,
          percentage: 100,
          passed: true,
          letterGrade: 'A+',
          correctCount: 1,
          incorrectCount: 0,
          unansweredCount: 0,
          weakTopics: [],
          strongTopics: [{ topic: 'BST', total: 1, correct: 1 }],
        },
      },
      SENTINEL
    );
    assert.equal(attemptPayload.uid, SAMPLE_UID);
    assert.equal(attemptPayload.createdAt, SENTINEL);
    assert.equal(attemptPayload.updatedAt, SENTINEL);

    const analysisUpdate = buildQuizAttemptAnalysisUpdatePayload(
      {
        summary: 'Great job!',
        strongAreas: ['BST'],
        weakAreas: [],
        revisionTopics: [],
        recommendations: ['Move to AVL rotations'],
        suggestedDifficulty: 'Hard',
      },
      SENTINEL
    );
    assert.equal(analysisUpdate.aiAnalysis.summary, 'Great job!');
    assert.equal(analysisUpdate.updatedAt, SENTINEL);
  });

  it('builds TutorMessage, AcademicTask, and ActivityItem payloads matching rules', () => {
    const msg = buildTutorMessageCreatePayload(
      SAMPLE_UID,
      {
        id: 'msg-1',
        sender: 'user',
        text: 'Explain AVL rotations',
        subject: 'Computer Science (CS 301)',
        timestamp: '10:30 AM',
      },
      SENTINEL
    );
    assert.equal(msg.uid, SAMPLE_UID);
    assert.equal(msg.sender, 'user');
    assert.equal(msg.createdAt, SENTINEL);

    const task = buildAcademicTaskCreatePayload(
      SAMPLE_UID,
      {
        title: 'Finish Lab 3',
        course: 'Algorithms',
        courseCode: 'CS 301',
        dueDate: 'Tomorrow',
        priority: 'high',
        completed: false,
        category: 'lab',
      },
      SENTINEL
    );
    assert.equal(task.uid, SAMPLE_UID);
    assert.equal(task.completed, false);
    assert.equal(task.updatedAt, SENTINEL);

    const act = buildActivityCreatePayload(
      SAMPLE_UID,
      {
        type: 'quiz',
        title: 'Completed Trees Quiz',
        description: 'Scored 1/1 (100%)',
        courseCode: 'CS 301',
        timestamp: 'Just now',
        score: '100%',
      },
      SENTINEL
    );
    assert.equal(act.uid, SAMPLE_UID);
    assert.equal(act.type, 'quiz');
    assert.equal(act.score, '100%');
    assert.equal(act.createdAt, SENTINEL);
  });
});
