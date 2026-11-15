import test, { after, before, beforeEach } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import {
  assertFails,
  assertSucceeds,
  initializeTestEnvironment,
  type RulesTestEnvironment,
} from '@firebase/rules-unit-testing';
import {
  collection,
  deleteDoc,
  doc,
  getDoc,
  getDocs,
  query,
  serverTimestamp,
  setDoc,
  Timestamp,
  updateDoc,
  where,
} from 'firebase/firestore';
import {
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
  buildUserProfileCreatePayload,
  buildUserProfileUpdatePayload,
} from '../src/utils/firestore-payloads';

const PROJECT_ID = 'campus-ai-rules-test';
const STUDENT_1 = 'student_verified_1';
const STUDENT_2 = 'student_verified_2';
const UNVERIFIED_UID = 'student_unverified_1';
const GOOGLE_UID = 'student_google_1';

function parseEmulatorHost(): { host?: string; port?: number } {
  const raw = process.env.FIRESTORE_EMULATOR_HOST;
  if (!raw) return {};
  const lastColon = raw.lastIndexOf(':');
  if (lastColon <= 0) return {};
  const host = raw.slice(0, lastColon).replace(/^\[|\]$/g, '');
  const port = Number(raw.slice(lastColon + 1));
  if (host && Number.isFinite(port)) {
    return { host, port };
  }
  return {};
}

let testEnv: RulesTestEnvironment;

before(async () => {
  const rules = fs.readFileSync(path.resolve(process.cwd(), 'firestore.rules'), 'utf8');
  const emulator = parseEmulatorHost();
  testEnv = await initializeTestEnvironment({
    projectId: PROJECT_ID,
    firestore: {
      rules,
      ...(emulator.host && emulator.port ? { host: emulator.host, port: emulator.port } : {}),
    },
  });
});

beforeEach(async () => {
  await testEnv.clearFirestore();
});

after(async () => {
  if (testEnv) {
    await testEnv.cleanup();
  }
});

function verifiedEmailContext(uid: string, provider: 'password' | 'google.com' = 'password') {
  return testEnv.authenticatedContext(uid, {
    email: `${uid}@campus.edu`,
    email_verified: true,
    firebase: {
      sign_in_provider: provider,
    },
  });
}

function unverifiedEmailContext(uid: string) {
  return testEnv.authenticatedContext(uid, {
    email: `${uid}@campus.edu`,
    email_verified: false,
    firebase: {
      sign_in_provider: 'password',
    },
  });
}

async function expectSucceeds<T>(contextLabel: string, promise: Promise<T>): Promise<T> {
  try {
    return await assertSucceeds(promise);
  } catch (err) {
    const msg = err instanceof Error ? err.message : String(err);
    throw new Error(`[${contextLabel}] Expected success but failed: ${msg}`);
  }
}

async function expectFails(contextLabel: string, promise: Promise<unknown>): Promise<void> {
  try {
    await assertFails(promise);
  } catch (err) {
    const msg = err instanceof Error ? err.message : String(err);
    throw new Error(`[${contextLabel}] Expected PERMISSION_DENIED but failed assertion: ${msg}`);
  }
}

type SubcollectionSpec = {
  name: string;
  docId: string;
  buildValidPayload: (uid: string, ts: unknown) => Record<string, unknown>;
  updateAllowed: boolean;
  validUpdatePayload?: (ts: unknown) => Record<string, unknown>;
  forbiddenUpdatePayload: (ts: unknown) => Record<string, unknown>;
};

const SUBCOLLECTION_SPECS: SubcollectionSpec[] = [
  {
    name: 'subjects',
    docId: 'subj-101',
    buildValidPayload: (uid, ts) =>
      buildSubjectCreatePayload(
        uid,
        { name: 'Office Automation Tools', code: 'OAT 101', color: 'purple' },
        ts
      ),
    updateAllowed: true,
    validUpdatePayload: (ts) => buildSubjectUpdatePayload({ name: 'Office Tools' }, ts),
    forbiddenUpdatePayload: (ts) => ({ uid: STUDENT_2, updatedAt: ts }),
  },
  {
    name: 'notes',
    docId: 'note-101',
    buildValidPayload: (uid, ts) =>
      buildSmartNoteCreatePayload(
        uid,
        {
          id: 'note-101',
          subjectId: 'subj-101',
          subjectName: 'Office Tools',
          courseCode: 'OAT 101',
          courseName: 'Office Tools',
          title: 'Spreadsheet Formulas',
          date: 'Just now',
          tags: ['Excel', 'Pivot'],
          excerpt: 'Formulas and pivot tables',
          content: 'Detailed spreadsheet lecture notes.',
          readTime: '4 min read',
        },
        undefined,
        ts
      ),
    updateAllowed: true,
    validUpdatePayload: (ts) => ({ title: 'Updated Spreadsheet Formulas', updatedAt: ts }),
    forbiddenUpdatePayload: (ts) => ({ uid: STUDENT_2, updatedAt: ts }),
  },
  {
    name: 'uploadedPdfs',
    docId: 'pdf-101',
    buildValidPayload: (uid, ts) =>
      buildUploadedPdfCreatePayload(
        uid,
        'note-101',
        'OAT 101',
        { filename: 'slides.pdf', sizeBytes: 4096, pages: 12, charCount: 2400 },
        ts
      ),
    updateAllowed: false,
    forbiddenUpdatePayload: () => ({ filename: 'tampered.pdf' }),
  },
  {
    name: 'quizzes',
    docId: 'quiz-101',
    buildValidPayload: (uid, ts) =>
      buildQuizCreatePayload(
        uid,
        {
          id: 'quiz-101',
          courseCode: 'OAT 101',
          courseName: 'Office Tools',
          title: 'Excel Checkpoint',
          description: 'Formula mastery quiz',
          difficulty: 'Medium',
          estimatedMinutes: 5,
          questions: [
            {
              id: 'q1',
              type: 'mcq',
              question: 'Which symbol begins a formula?',
              options: ['=', '+', '-', '/'],
              correctIndex: 0,
              explanation: 'Formulas start with =.',
              topic: 'Formulas',
            },
          ],
        },
        ts
      ),
    updateAllowed: false,
    forbiddenUpdatePayload: () => ({ title: 'Tampered Quiz' }),
  },
  {
    name: 'quizAttempts',
    docId: 'attempt-101',
    buildValidPayload: (uid, ts) =>
      buildQuizAttemptCreatePayload(
        uid,
        {
          id: 'attempt-101',
          quizId: 'quiz-101',
          quizTitle: 'Excel Checkpoint',
          courseCode: 'OAT 101',
          difficulty: 'Medium',
          totalQuestions: 1,
          score: 1,
          accuracy: 100,
          timeTakenSeconds: 45,
          completedAt: 'Just now',
          answers: { q1: 0 },
          markedForReview: [],
          questions: [
            {
              id: 'q1',
              type: 'mcq',
              question: 'Which symbol begins a formula?',
              options: ['=', '+', '-', '/'],
              correctIndex: 0,
              explanation: 'Formulas start with =.',
              topic: 'Formulas',
            },
          ],
          evaluation: {
            score: 1,
            total: 1,
            percentage: 100,
            passed: true,
            letterGrade: 'A',
            correctCount: 1,
            incorrectCount: 0,
            unansweredCount: 0,
            weakTopics: [],
            strongTopics: [{ topic: 'Formulas', total: 1, correct: 1 }],
          },
        },
        ts
      ),
    updateAllowed: true,
    validUpdatePayload: (ts) =>
      buildQuizAttemptAnalysisUpdatePayload(
        {
          summary: 'Great recall.',
          strongAreas: ['Formulas'],
          weakAreas: [],
          revisionTopics: [],
          recommendations: ['Try Hard difficulty next.'],
          suggestedDifficulty: 'Hard',
        },
        ts
      ),
    forbiddenUpdatePayload: (ts) => ({ score: 99, updatedAt: ts }),
  },
  {
    name: 'tutorMessages',
    docId: 'msg-101',
    buildValidPayload: (uid, ts) =>
      buildTutorMessageCreatePayload(
        uid,
        {
          id: 'msg-101',
          sender: 'user',
          text: 'Explain VLOOKUP vs XLOOKUP.',
          subject: 'OAT 101',
          timestamp: 'Just now',
        },
        ts
      ),
    updateAllowed: false,
    forbiddenUpdatePayload: () => ({ text: 'Tampered message' }),
  },
  {
    name: 'tasks',
    docId: 'task-101',
    buildValidPayload: (uid, ts) =>
      buildAcademicTaskCreatePayload(
        uid,
        {
          title: 'Finish Lab 2',
          course: 'Office Tools',
          courseCode: 'OAT 101',
          dueDate: 'Tomorrow',
          priority: 'high',
          completed: false,
          category: 'lab',
        },
        ts
      ),
    updateAllowed: true,
    validUpdatePayload: (ts) => ({ completed: true, updatedAt: ts }),
    forbiddenUpdatePayload: (ts) => ({ uid: STUDENT_2, updatedAt: ts }),
  },
  {
    name: 'activities',
    docId: 'act-101',
    buildValidPayload: (uid, ts) =>
      buildActivityCreatePayload(
        uid,
        {
          type: 'note',
          title: 'Created Lecture Note',
          description: 'Spreadsheet Formulas',
          courseCode: 'OAT 101',
          timestamp: 'Just now',
        },
        ts
      ),
    updateAllowed: false,
    forbiddenUpdatePayload: () => ({ title: 'Tampered activity' }),
  },
  {
    name: 'studyProgress',
    docId: 'summary',
    buildValidPayload: (uid, ts) =>
      buildStudyProgressCreatePayload(
        uid,
        { pomodorosCompletedToday: 1, totalFocusMinutes: 25, weeklyHoursTarget: 30 },
        ts
      ),
    updateAllowed: true,
    validUpdatePayload: (ts) => ({
      pomodorosCompletedToday: 2,
      totalFocusMinutes: 50,
      updatedAt: ts,
    }),
    forbiddenUpdatePayload: (ts) => ({ uid: STUDENT_2, updatedAt: ts }),
  },
];

test('Profile: /users/{userId} enforces owner-only verified access, denies listing, and blocks spoofing', async () => {
  const verifiedDb = verifiedEmailContext(STUDENT_1).firestore();
  const otherDb = verifiedEmailContext(STUDENT_2).firestore();
  const unverifiedDb = unverifiedEmailContext(UNVERIFIED_UID).firestore();
  const unauthDb = testEnv.unauthenticatedContext().firestore();

  const s1Path = `users/${STUDENT_1}`;
  const unverifiedPath = `users/${UNVERIFIED_UID}`;

  // Seed unverified user profile via admin context to verify read/update/delete denial
  await testEnv.withSecurityRulesDisabled(async (ctx) => {
    const adminDb = ctx.firestore();
    await setDoc(doc(adminDb, unverifiedPath), {
      uid: UNVERIFIED_UID,
      name: 'Unverified Student',
      email: 'unverified@campus.edu',
      createdAt: Timestamp.now(),
      updatedAt: Timestamp.now(),
    });
  });

  // 1. Unauthenticated denied
  await expectFails(
    `${s1Path} create (unauthenticated)`,
    setDoc(
      doc(unauthDb, s1Path),
      buildUserProfileCreatePayload(
        STUDENT_1,
        { name: 'Anon', email: 'anon@campus.edu' },
        serverTimestamp()
      )
    )
  );
  await expectFails(`${s1Path} get (unauthenticated)`, getDoc(doc(unauthDb, s1Path)));
  await expectFails('users list (unauthenticated)', getDocs(collection(unauthDb, 'users')));

  // 2. Unverified denied
  await expectFails(`${unverifiedPath} get (unverified)`, getDoc(doc(unverifiedDb, unverifiedPath)));
  await expectFails(
    `${unverifiedPath} create (unverified)`,
    setDoc(
      doc(unverifiedDb, unverifiedPath),
      buildUserProfileCreatePayload(
        UNVERIFIED_UID,
        { name: 'Unverified', email: 'unverified@campus.edu' },
        serverTimestamp()
      )
    )
  );
  await expectFails(
    `${unverifiedPath} update (unverified)`,
    updateDoc(doc(unverifiedDb, unverifiedPath), buildUserProfileUpdatePayload({ name: 'X' }, serverTimestamp()))
  );
  await expectFails(`${unverifiedPath} delete (unverified)`, deleteDoc(doc(unverifiedDb, unverifiedPath)));

  // 3. Mismatched UID rejected
  await expectFails(
    `${s1Path} create (mismatched uid)`,
    setDoc(doc(verifiedDb, s1Path), {
      ...buildUserProfileCreatePayload(
        STUDENT_1,
        { name: 'Spoof', email: 'spoof@campus.edu' },
        serverTimestamp()
      ),
      uid: STUDENT_2,
    })
  );

  // 4. Verified owner create, get, update, list denied
  const profileRef = doc(verifiedDb, s1Path);
  await expectSucceeds(
    `${s1Path} create (verified owner)`,
    setDoc(
      profileRef,
      buildUserProfileCreatePayload(
        STUDENT_1,
        { name: 'Verified Student', email: 'student1@campus.edu' },
        serverTimestamp()
      )
    )
  );
  const profileSnap = await expectSucceeds(`${s1Path} get (verified owner)`, getDoc(profileRef));
  assert.equal(profileSnap.exists(), true);
  assert.equal(profileSnap.data()?.uid, STUDENT_1);

  await expectSucceeds(
    `${s1Path} update (verified owner)`,
    updateDoc(profileRef, buildUserProfileUpdatePayload({ university: 'MIT' }, serverTimestamp()))
  );
  await expectFails(
    `${s1Path} update createdAt tamper`,
    updateDoc(profileRef, { createdAt: serverTimestamp(), updatedAt: serverTimestamp() })
  );
  await expectFails('users list unfiltered (verified owner)', getDocs(collection(verifiedDb, 'users')));
  await expectFails(
    'users list filtered (verified owner)',
    getDocs(query(collection(verifiedDb, 'users'), where('uid', '==', STUDENT_1)))
  );

  // 5. Cross-user isolation
  await expectFails(`${s1Path} get (other student)`, getDoc(doc(otherDb, s1Path)));
  await expectFails(
    `${s1Path} update (other student)`,
    updateDoc(doc(otherDb, s1Path), { name: 'Hacked', updatedAt: serverTimestamp() })
  );
  await expectFails(`${s1Path} delete (other student)`, deleteDoc(doc(otherDb, s1Path)));

  // 6. Verified owner delete
  await expectSucceeds(`${s1Path} delete (verified owner)`, deleteDoc(profileRef));
});

// Independent tests for each of the 9 user-owned subcollections
for (const spec of SUBCOLLECTION_SPECS) {
  test(`Subcollection [${spec.name}]: independent CRUD, query filtering, auth, and isolation checks`, async () => {
    const ownerDb = verifiedEmailContext(STUDENT_1).firestore();
    const otherDb = verifiedEmailContext(STUDENT_2).firestore();
    const unverifiedDb = unverifiedEmailContext(UNVERIFIED_UID).firestore();
    const unauthDb = testEnv.unauthenticatedContext().firestore();

    const ownerCollectionPath = `users/${STUDENT_1}/${spec.name}`;
    const ownerDocPath = `${ownerCollectionPath}/${spec.docId}`;
    const ownerSeededPath = `${ownerCollectionPath}/seeded-own`;
    const otherDocPath = `users/${STUDENT_2}/${spec.name}/seeded-other`;
    const unverifiedDocPath = `users/${UNVERIFIED_UID}/${spec.name}/seeded-unverified`;

    // Seed baseline documents for cross-user and unverified checks using Admin bypass
    await testEnv.withSecurityRulesDisabled(async (ctx) => {
      const adminDb = ctx.firestore();
      await setDoc(doc(adminDb, ownerSeededPath), spec.buildValidPayload(STUDENT_1, Timestamp.now()));
      await setDoc(doc(adminDb, otherDocPath), spec.buildValidPayload(STUDENT_2, Timestamp.now()));
      await setDoc(
        doc(adminDb, unverifiedDocPath),
        spec.buildValidPayload(UNVERIFIED_UID, Timestamp.now())
      );
    });

    // A. Unauthenticated user denied
    await expectFails(`${ownerDocPath} get (unauth)`, getDoc(doc(unauthDb, ownerSeededPath)));
    await expectFails(
      `${ownerCollectionPath} list unfiltered (unauth)`,
      getDocs(collection(unauthDb, ownerCollectionPath))
    );
    await expectFails(
      `${ownerCollectionPath} list filtered (unauth)`,
      getDocs(query(collection(unauthDb, ownerCollectionPath), where('uid', '==', STUDENT_1)))
    );
    await expectFails(
      `${ownerDocPath} create (unauth)`,
      setDoc(doc(unauthDb, ownerDocPath), spec.buildValidPayload(STUDENT_1, serverTimestamp()))
    );
    await expectFails(
      `${ownerSeededPath} update (unauth)`,
      updateDoc(
        doc(unauthDb, ownerSeededPath),
        (spec.validUpdatePayload || spec.forbiddenUpdatePayload)(serverTimestamp())
      )
    );
    await expectFails(`${ownerSeededPath} delete (unauth)`, deleteDoc(doc(unauthDb, ownerSeededPath)));

    // B. Unverified user (email_verified: false) denied
    await expectFails(
      `${unverifiedDocPath} get (unverified)`,
      getDoc(doc(unverifiedDb, unverifiedDocPath))
    );
    await expectFails(
      `users/${UNVERIFIED_UID}/${spec.name} list filtered (unverified)`,
      getDocs(
        query(
          collection(unverifiedDb, `users/${UNVERIFIED_UID}/${spec.name}`),
          where('uid', '==', UNVERIFIED_UID)
        )
      )
    );
    await expectFails(
      `users/${UNVERIFIED_UID}/${spec.name}/new-unv create (unverified)`,
      setDoc(
        doc(unverifiedDb, `users/${UNVERIFIED_UID}/${spec.name}/new-unv`),
        spec.buildValidPayload(UNVERIFIED_UID, serverTimestamp())
      )
    );
    await expectFails(
      `${unverifiedDocPath} update (unverified)`,
      updateDoc(
        doc(unverifiedDb, unverifiedDocPath),
        (spec.validUpdatePayload || spec.forbiddenUpdatePayload)(serverTimestamp())
      )
    );
    await expectFails(
      `${unverifiedDocPath} delete (unverified)`,
      deleteDoc(doc(unverifiedDb, unverifiedDocPath))
    );

    // C. Mismatched UID payload rejected
    await expectFails(
      `${ownerCollectionPath}/bad-uid create (mismatched uid)`,
      setDoc(doc(ownerDb, `${ownerCollectionPath}/bad-uid`), {
        ...spec.buildValidPayload(STUDENT_1, serverTimestamp()),
        uid: STUDENT_2,
      })
    );

    // D. Verified owner CRUD + query enforcement
    const ownerDocRef = doc(ownerDb, ownerDocPath);
    await expectSucceeds(
      `${ownerDocPath} create (verified owner)`,
      setDoc(ownerDocRef, spec.buildValidPayload(STUDENT_1, serverTimestamp()))
    );

    const getSnap = await expectSucceeds(`${ownerDocPath} get (verified owner)`, getDoc(ownerDocRef));
    assert.equal(getSnap.exists(), true);
    assert.equal(getSnap.data()?.uid, STUDENT_1);

    // Unfiltered list query MUST be rejected by rules
    await expectFails(
      `${ownerCollectionPath} list unfiltered (verified owner)`,
      getDocs(collection(ownerDb, ownerCollectionPath))
    );

    // UID-filtered list query (matching src/lib/firestoreService.ts) MUST succeed
    const listSnap = await expectSucceeds(
      `${ownerCollectionPath} list filtered by uid (verified owner)`,
      getDocs(query(collection(ownerDb, ownerCollectionPath), where('uid', '==', STUDENT_1)))
    );
    assert.ok(listSnap.size >= 2, `[${ownerCollectionPath}] expected at least 2 docs from uid-filtered list`);

    if (spec.updateAllowed && spec.validUpdatePayload) {
      await expectSucceeds(
        `${ownerDocPath} update permitted fields (verified owner)`,
        updateDoc(ownerDocRef, spec.validUpdatePayload(serverTimestamp()))
      );
      await expectFails(
        `${ownerDocPath} update forbidden/tampered uid (verified owner)`,
        updateDoc(ownerDocRef, spec.forbiddenUpdatePayload(serverTimestamp()))
      );
      await expectFails(
        `${ownerDocPath} update createdAt tamper (verified owner)`,
        updateDoc(ownerDocRef, { createdAt: serverTimestamp(), updatedAt: serverTimestamp() })
      );
    } else {
      await expectFails(
        `${ownerDocPath} update immutable collection (verified owner)`,
        updateDoc(ownerDocRef, spec.forbiddenUpdatePayload(serverTimestamp()))
      );
    }

    // E. Cross-user isolation (Student 2 cannot access Student 1 or vice versa)
    await expectFails(`${ownerDocPath} get (other student)`, getDoc(doc(otherDb, ownerDocPath)));
    await expectFails(
      `${ownerCollectionPath} list filtered (other student)`,
      getDocs(query(collection(otherDb, ownerCollectionPath), where('uid', '==', STUDENT_1)))
    );
    await expectFails(
      `${ownerCollectionPath}/forged create (other student)`,
      setDoc(
        doc(otherDb, `${ownerCollectionPath}/forged`),
        spec.buildValidPayload(STUDENT_1, serverTimestamp())
      )
    );
    await expectFails(
      `${ownerDocPath} update (other student)`,
      updateDoc(
        doc(otherDb, ownerDocPath),
        (spec.validUpdatePayload || spec.forbiddenUpdatePayload)(serverTimestamp())
      )
    );
    await expectFails(`${ownerDocPath} delete (other student)`, deleteDoc(doc(otherDb, ownerDocPath)));
    await expectFails(`${otherDocPath} get (student 1 -> student 2)`, getDoc(doc(ownerDb, otherDocPath)));

    // F. Verified owner delete
    await expectSucceeds(`${ownerDocPath} delete (verified owner)`, deleteDoc(ownerDocRef));
  });
}

test('Google Auth: verified Google sign-in user can access own profile and subcollections', async () => {
  const googleDb = verifiedEmailContext(GOOGLE_UID, 'google.com').firestore();

  const profileRef = doc(googleDb, `users/${GOOGLE_UID}`);
  await expectSucceeds(
    `users/${GOOGLE_UID} create (google verified)`,
    setDoc(
      profileRef,
      buildUserProfileCreatePayload(
        GOOGLE_UID,
        {
          name: 'Google Student',
          email: 'google.student@gmail.com',
          providerId: 'google.com',
        },
        serverTimestamp()
      )
    )
  );
  await expectSucceeds(`users/${GOOGLE_UID} get (google verified)`, getDoc(profileRef));

  const subjPath = `users/${GOOGLE_UID}/subjects/subj-g1`;
  await expectSucceeds(
    `${subjPath} create (google verified)`,
    setDoc(
      doc(googleDb, subjPath),
      buildSubjectCreatePayload(
        GOOGLE_UID,
        { name: 'Machine Learning', code: 'CS 429' },
        serverTimestamp()
      )
    )
  );
  await expectFails(
    `users/${GOOGLE_UID}/subjects list unfiltered (google verified)`,
    getDocs(collection(googleDb, `users/${GOOGLE_UID}/subjects`))
  );
  const subjList = await expectSucceeds(
    `users/${GOOGLE_UID}/subjects list filtered (google verified)`,
    getDocs(query(collection(googleDb, `users/${GOOGLE_UID}/subjects`), where('uid', '==', GOOGLE_UID)))
  );
  assert.equal(subjList.size, 1);

  const notePath = `users/${GOOGLE_UID}/notes/note-g1`;
  await expectSucceeds(
    `${notePath} create (google verified)`,
    setDoc(
      doc(googleDb, notePath),
      buildSmartNoteCreatePayload(
        GOOGLE_UID,
        {
          id: 'note-g1',
          courseCode: 'CS 429',
          courseName: 'Machine Learning',
          title: 'Gradient Descent',
          date: 'Just now',
          tags: ['ML'],
          excerpt: 'Optimization basics',
          content: 'Stochastic gradient descent lecture notes.',
          readTime: '3 min read',
        },
        undefined,
        serverTimestamp()
      )
    )
  );
  const noteList = await expectSucceeds(
    `users/${GOOGLE_UID}/notes list filtered (google verified)`,
    getDocs(query(collection(googleDb, `users/${GOOGLE_UID}/notes`), where('uid', '==', GOOGLE_UID)))
  );
  assert.equal(noteList.size, 1);
});

test('Legacy studyProgress/summary backfill succeeds safely while complete docs reject createdAt/uid tampering', async () => {
  const existingCreatedAt = Timestamp.fromMillis(1700000000000);
  await testEnv.withSecurityRulesDisabled(async (ctx) => {
    const adminDb = ctx.firestore();
    await setDoc(doc(adminDb, `users/${STUDENT_1}/studyProgress/summary`), {
      pomodorosCompletedToday: 2,
      totalFocusMinutes: 50,
    });
  });

  const db1 = verifiedEmailContext(STUDENT_1).firestore();
  const progRef = doc(db1, `users/${STUDENT_1}/studyProgress/summary`);
  const legacySnap = await expectSucceeds(`users/${STUDENT_1}/studyProgress/summary get`, getDoc(progRef));
  assert.equal(legacySnap.exists(), true);

  const backfillPayload = buildStudyProgressUpdatePayload(
    STUDENT_1,
    legacySnap.data() as Record<string, unknown>,
    { pomodorosCompletedToday: 3, totalFocusMinutes: 75 },
    serverTimestamp()
  );
  await expectSucceeds(
    `users/${STUDENT_1}/studyProgress/summary backfill update`,
    updateDoc(progRef, backfillPayload)
  );

  // Complete doc with existing createdAt and uid must reject tampering with createdAt or uid
  await testEnv.withSecurityRulesDisabled(async (ctx) => {
    const adminDb = ctx.firestore();
    await setDoc(doc(adminDb, `users/${STUDENT_1}/studyProgress/complete`), {
      uid: STUDENT_1,
      pomodorosCompletedToday: 1,
      totalFocusMinutes: 25,
      streakDays: 2,
      weeklyHoursTarget: 30,
      createdAt: existingCreatedAt,
      updatedAt: existingCreatedAt,
    });
  });

  const completeRef = doc(db1, `users/${STUDENT_1}/studyProgress/complete`);
  await expectFails(
    `users/${STUDENT_1}/studyProgress/complete uid tamper`,
    updateDoc(completeRef, {
      uid: STUDENT_2,
      updatedAt: serverTimestamp(),
    })
  );
  await expectFails(
    `users/${STUDENT_1}/studyProgress/complete createdAt tamper`,
    updateDoc(completeRef, {
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    })
  );
  await expectSucceeds(
    `users/${STUDENT_1}/studyProgress/complete permitted update`,
    updateDoc(completeRef, {
      pomodorosCompletedToday: 2,
      totalFocusMinutes: 50,
      updatedAt: serverTimestamp(),
    })
  );
});
