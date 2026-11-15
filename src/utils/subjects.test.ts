import test from 'node:test';
import assert from 'node:assert/strict';
import {
  validateSubjectInput,
  doesNoteBelongToSubject,
  filterNotesBySubject,
  getNoteSubjectBadge,
  getLegacyCourseCodesForUnmatchedNotes,
  countNotesAndPdfsForSubject,
} from './subjects';
import {
  buildSubjectCreatePayload,
  buildSubjectUpdatePayload,
} from './firestore-payloads';
import { SmartNote, UserSubject } from '../data/mockData';

const existingSubjects: UserSubject[] = [
  {
    id: 'subj-oat-101',
    name: 'Office Automation Tools',
    code: 'OAT 101',
    instructor: 'Dr. Nair',
    color: 'emerald',
  },
  {
    id: 'subj-dbms-202',
    name: 'Database Management Systems',
    code: 'DBMS 202',
    color: 'sky',
  },
];

const sampleNotes: SmartNote[] = [
  {
    id: 'note-1',
    title: 'Word Processing & Mail Merge',
    subjectId: 'subj-oat-101',
    subjectName: 'Office Automation Tools',
    courseCode: 'OAT 101',
    courseName: 'Office Automation Tools',
    date: 'Today',
    tags: ['Mail Merge', 'Templates'],
    excerpt: 'Automating letters and labels with external data sources.',
    content: '## Executive Summary\nMail merge automates document workflows.',
    readTime: '4 min read',
    fileStats: {
      filename: 'mail_merge.pdf',
      size: 12000,
      pages: 3,
      subjectId: 'subj-oat-101',
      subjectName: 'Office Automation Tools',
    },
  },
  {
    id: 'note-2',
    title: 'Legacy Unlinked Subject Note',
    courseCode: 'oat  101',
    courseName: 'Office Tools (Legacy)',
    date: 'Last week',
    tags: ['Legacy'],
    excerpt: 'Saved before custom subjects existed.',
    content: '## Summary\nLegacy content matched by normalized course code.',
    readTime: '3 min read',
  },
  {
    id: 'note-3',
    title: 'Notes From Deleted Subject',
    subjectId: 'subj-deleted-99',
    subjectName: 'Business Communication',
    courseCode: 'BC 105',
    courseName: 'Business Communication',
    date: '2 weeks ago',
    tags: ['Memos'],
    excerpt: 'Writing structured executive memos.',
    content: '## Executive Summary\nSaved note whose subject was later removed.',
    readTime: '5 min read',
  },
];

test('validateSubjectInput enforces valid name/code, rejects case/whitespace duplicate codes, and preserves user input', () => {
  const missingName = validateSubjectInput({ name: ' ', code: 'OAT 101' }, []);
  assert.equal(missingName.valid, false);
  assert.match(missingName.error || '', /subject name/i);

  const missingCode = validateSubjectInput({ name: 'Office Automation Tools', code: '   ' }, []);
  assert.equal(missingCode.valid, false);
  assert.match(missingCode.error || '', /course code/i);

  const duplicate = validateSubjectInput(
    { name: 'Office Automation Duplicate', code: '  oat   101 ' },
    existingSubjects
  );
  assert.equal(duplicate.valid, false);
  assert.match(duplicate.error || '', /OAT 101/);

  // Editing the same subject with the same normalized code should pass
  const editingSame = validateSubjectInput(
    { name: 'Office Automation Tools II', code: 'OAT 101', color: 'amber' },
    existingSubjects,
    'subj-oat-101'
  );
  assert.equal(editingSame.valid, true);
  assert.equal(editingSame.normalized?.name, 'Office Automation Tools II');
  assert.equal(editingSame.normalized?.color, 'amber');

  // Fresh custom subject on an empty account (zero forced defaults)
  const freshCustom = validateSubjectInput(
    { name: 'Office Automation Tools', code: 'OAT 101', instructor: 'Prof. Sharma', color: 'emerald' },
    []
  );
  assert.equal(freshCustom.valid, true);
  assert.deepEqual(freshCustom.normalized, {
    name: 'Office Automation Tools',
    code: 'OAT 101',
    instructor: 'Prof. Sharma',
    color: 'emerald',
  });
});

test('Firestore subject payload builders preserve uid, clamp fields, and keep timestamps intact', () => {
  class FakeServerTimestamp {
    readonly kind = 'SERVER_TIMESTAMP';
  }
  const sentinel = new FakeServerTimestamp();
  const createPayload = buildSubjectCreatePayload(
    'uid_student_42',
    {
      name: '  Office Automation Tools  ',
      code: '  OAT 101 ',
      instructor: 'Dr. Nair',
      color: 'emerald',
    },
    sentinel
  );

  assert.equal(createPayload.uid, 'uid_student_42');
  assert.equal(createPayload.name, 'Office Automation Tools');
  assert.equal(createPayload.code, 'OAT 101');
  assert.equal(createPayload.instructor, 'Dr. Nair');
  assert.equal(createPayload.color, 'emerald');
  assert.equal(createPayload.createdAt, sentinel);
  assert.equal(createPayload.updatedAt, sentinel);

  const updatePayload = buildSubjectUpdatePayload(
    { name: 'Advanced Office Automation', code: 'OAT 201' },
    sentinel
  );
  assert.equal(updatePayload.name, 'Advanced Office Automation');
  assert.equal(updatePayload.code, 'OAT 201');
  assert.equal(updatePayload.updatedAt, sentinel);
  assert.equal('uid' in updatePayload, false);
  assert.equal('createdAt' in updatePayload, false);
});

test('doesNoteBelongToSubject, filterNotesBySubject, and getNoteSubjectBadge handle active, renamed, legacy, and deleted subjects', () => {
  const renamedOatSubject: UserSubject = {
    id: 'subj-oat-101',
    name: 'Applied Office Automation',
    code: 'OAT 102',
    color: 'amber',
  };

  // Linked by subjectId even after renaming code/name
  assert.equal(doesNoteBelongToSubject(sampleNotes[0], renamedOatSubject), true);

  // Live badge reflects renamed subject while keeping deleted subject's saved badge intact
  const linkedBadge = getNoteSubjectBadge(sampleNotes[0], [renamedOatSubject]);
  assert.equal(linkedBadge.code, 'OAT 102');
  assert.equal(linkedBadge.name, 'Applied Office Automation');
  assert.equal(linkedBadge.isDeletedSubject, false);

  const deletedBadge = getNoteSubjectBadge(sampleNotes[2], [renamedOatSubject]);
  assert.equal(deletedBadge.code, 'BC 105');
  assert.equal(deletedBadge.name, 'Business Communication');
  assert.equal(deletedBadge.isDeletedSubject, true);

  // Filtering by subject ID and by unmatched/deleted course code
  const oatFiltered = filterNotesBySubject(sampleNotes, 'subj-oat-101', existingSubjects);
  assert.equal(oatFiltered.length, 2); // note-1 (by subjectId) + note-2 (legacy normalized courseCode)

  const deletedCodeFiltered = filterNotesBySubject(sampleNotes, 'code:BC 105', existingSubjects);
  assert.equal(deletedCodeFiltered.length, 1);
  assert.equal(deletedCodeFiltered[0].id, 'note-3');

  const unmatched = getLegacyCourseCodesForUnmatchedNotes(sampleNotes, existingSubjects);
  assert.deepEqual(unmatched, [{ code: 'BC 105', name: 'Business Communication' }]);

  const counts = countNotesAndPdfsForSubject(sampleNotes, existingSubjects[0]);
  assert.deepEqual(counts, { noteCount: 2, pdfCount: 1 });
});
