import test from 'node:test';
import assert from 'node:assert/strict';
import {
  cleanExtractedPdfText,
  parseAndNormalizeGeneratedNote,
  buildNoteExcerpt,
  buildPdfTruncationWarning,
  validatePdfUploadApiResponse,
  createSmartNoteFromPdfResponse,
} from './pdf-notes';
import {
  buildSmartNoteCreatePayload,
  buildUploadedPdfCreatePayload,
} from './firestore-payloads';

test('cleanExtractedPdfText strips pdf-parse v2 page footers and rejects blank multi-page PDFs', () => {
  const blankMultiPage = '\n\n-- 1 of 4 --\n\n\n-- 2 of 4 --\n  \n-- 3 of 4 --\n-- 4 of 4 --\n';
  assert.equal(cleanExtractedPdfText(blankMultiPage), '');

  const realLecture =
    'CS 301 Lecture 7: Balanced Search Trees\r\nAVL rotations preserve O(log n) height.\r\n\r\n-- 1 of 2 --\r\nRed-Black trees use color invariants.\n-- 2 of 2 --';
  const cleaned = cleanExtractedPdfText(realLecture);
  assert.match(cleaned, /AVL rotations preserve O\(log n\) height\./);
  assert.match(cleaned, /Red-Black trees use color invariants\./);
  assert.equal(/--\s*\d+\s+of\s+\d+\s*--/.test(cleaned), false);
});

test('parseAndNormalizeGeneratedNote normalizes fenced JSON and prepends Executive Summary', () => {
  const raw = [
    '```json',
    JSON.stringify({
      title: 'Binary Search Trees & AVL Rotations',
      courseCode: 'CS 301',
      courseName: 'Data Structures & Algorithms',
      tags: ['Trees', 'AVL', 'Asymptotics'],
      readTime: '6 min read',
      summary:
        'Balanced binary search trees maintain logarithmic height across insertions and deletions.',
      keyPoints: [
        'Balance factor equals height(left) - height(right).',
        'Single and double rotations restore balance in O(1) structural pointer updates.',
      ],
      definitions: [
        {
          term: 'Balance Factor',
          definition: 'Difference between heights of left and right subtrees.',
        },
      ],
      examQuestions: [
        {
          question: 'When is a Left-Right (LR) double rotation required in an AVL tree?',
          answer:
            'When a node becomes left-heavy (+2) and its left child is right-heavy (-1).',
        },
      ],
      fullMarkdownContent:
        '### AVL Tree Invariants\nEvery node maintains a balance factor in {-1, 0, +1}.',
    }),
    '```',
  ].join('\n');

  const normalized = parseAndNormalizeGeneratedNote(raw, {
    filename: 'lecture7_avl.pdf',
    courseCode: 'CS 301',
  });

  assert.equal(normalized.title, 'Binary Search Trees & AVL Rotations');
  assert.equal(normalized.courseCode, 'CS 301');
  assert.equal(normalized.courseName, 'Data Structures & Algorithms');
  assert.equal(normalized.keyPoints.length, 2);
  assert.equal(normalized.definitions.length, 1);
  assert.equal(normalized.examQuestions.length, 1);
  assert.match(normalized.content, /^## Executive Summary/);
  assert.match(normalized.content, /### AVL Tree Invariants/);
});

test('parseAndNormalizeGeneratedNote unwraps array responses and rejects empty study content', () => {
  const wrappedArray = JSON.stringify([
    {
      title: 'Macroeconomic Policy',
      summary: 'Fiscal and monetary policy levers stabilize aggregate demand.',
      fullMarkdownContent:
        '### Monetary Policy\nCentral banks adjust nominal interest rates via open-market operations.',
      keyPoints: ['Open market operations alter reserves.'],
      definitions: [{ term: 'Multiplier', definition: 'Ratio of GDP change to autonomous spending.' }],
      examQuestions: [{ question: 'Define crowding out.', answer: 'Higher borrowing raises real rates.' }],
    },
  ]);

  const parsedWithoutDefault = parseAndNormalizeGeneratedNote(wrappedArray, {
    filename: 'econ.pdf',
    courseCode: 'OAT 101',
  });
  assert.equal(parsedWithoutDefault.title, 'Macroeconomic Policy');
  assert.equal(parsedWithoutDefault.courseCode, 'OAT 101');
  assert.equal(parsedWithoutDefault.courseName, 'Academic Course');

  const parsedWithCustomSubject = parseAndNormalizeGeneratedNote(wrappedArray, {
    filename: 'oat.pdf',
    courseCode: 'OAT 101',
    defaultCourseName: 'Office Automation Tools',
  });
  assert.equal(parsedWithCustomSubject.courseName, 'Office Automation Tools');

  assert.throws(
    () =>
      parseAndNormalizeGeneratedNote(
        JSON.stringify({ title: 'Empty', summary: '', fullMarkdownContent: '' }),
        { filename: 'empty.pdf', courseCode: 'OAT 101' }
      ),
    /insufficient study content/i
  );
});

test('validatePdfUploadApiResponse rejects malformed 200 HTML/empty responses instead of creating "..." cards', () => {
  assert.throws(
    () => validatePdfUploadApiResponse(200, true, '<!doctype html><html></html>'),
    /non-JSON response/i
  );

  assert.throws(
    () => validatePdfUploadApiResponse(200, true, '{}'),
    /did not complete successfully/i
  );

  assert.throws(
    () =>
      validatePdfUploadApiResponse(
        200,
        true,
        JSON.stringify({ success: true, title: 'Blank', summary: '', content: '', fileStats: { charCount: 5 } })
      ),
    /No readable text/i
  );

  assert.throws(
    () =>
      validatePdfUploadApiResponse(
        200,
        true,
        JSON.stringify({
          success: true,
          title: 'Valid Title',
          summary: '',
          content: '',
          fileStats: { filename: 'lec.pdf', size: 1024, charCount: 400 },
        })
      ),
    /did not return generated study notes/i
  );

  assert.throws(
    () =>
      validatePdfUploadApiResponse(
        422,
        false,
        JSON.stringify({ message: 'The uploaded PDF does not contain extractable text.' })
      ),
    /does not contain extractable text/i
  );
});

test('createSmartNoteFromPdfResponse binds custom subjectId/subjectName and builds compatible Firestore payloads', () => {
  const validBody = JSON.stringify({
    success: true,
    source: 'gemini-4-hydrogen',
    title: 'Spreadsheet Formulas & Pivot Tables',
    courseCode: 'OAT 101',
    courseName: 'Office Automation Tools',
    subjectId: 'subj-oat-101',
    subjectName: 'Office Automation Tools',
    tags: ['Spreadsheets', 'Pivot Tables', 'Macros'],
    readTime: '5 min read',
    summary: 'Covers structured spreadsheet functions, lookup formulas, and pivot table summaries.',
    keyPoints: ['VLOOKUP/XLOOKUP match keys across tables.', 'Pivot tables aggregate large datasets dynamically.'],
    definitions: [{ term: 'Pivot Table', definition: 'Interactive summary table for grouping and aggregating records.' }],
    examQuestions: [{ question: 'When should XLOOKUP be used instead of VLOOKUP?', answer: 'When lookup columns may shift or lie to the right.' }],
    content: '## Executive Summary\nCovers structured spreadsheet functions.\n\n### Pivot Tables\nGroup and aggregate datasets cleanly.',
    fileStats: { filename: 'oat_week2.pdf', size: 24576, pages: 4, charCount: 3200 },
  });

  const validated = validatePdfUploadApiResponse(200, true, validBody);
  const note = createSmartNoteFromPdfResponse(
    'pdf-note-1700000000-abcd',
    validated,
    { name: 'oat_week2.pdf', size: 24576 },
    { id: 'subj-oat-101', code: 'OAT 101', name: 'Office Automation Tools' }
  );

  assert.notEqual(note.excerpt, '...');
  assert.match(note.excerpt, /Covers structured spreadsheet functions/);
  assert.equal(note.subjectId, 'subj-oat-101');
  assert.equal(note.subjectName, 'Office Automation Tools');
  assert.equal(note.courseCode, 'OAT 101');
  assert.equal(note.courseName, 'Office Automation Tools');
  assert.equal(note.fileStats?.subjectId, 'subj-oat-101');
  assert.equal(note.fileStats?.subjectName, 'Office Automation Tools');
  assert.equal(note.keyPoints?.length, 2);
  assert.equal(note.definitions?.length, 1);
  assert.equal(note.examQuestions?.length, 1);
  assert.equal(note.fileStats?.pages, 4);

  const notePayload = buildSmartNoteCreatePayload(
    'user_uid_123',
    note,
    {
      filename: note.fileStats!.filename,
      sizeBytes: note.fileStats!.size,
      pages: note.fileStats!.pages,
      charCount: validated.fileStats.charCount,
      sourceModel: validated.source,
      subjectId: note.subjectId,
      subjectName: note.subjectName,
    },
    'SERVER_TS'
  );
  const pdfPayload = buildUploadedPdfCreatePayload(
    'user_uid_123',
    note.id,
    note.courseCode,
    {
      filename: note.fileStats!.filename,
      sizeBytes: note.fileStats!.size,
      pages: note.fileStats!.pages,
      charCount: validated.fileStats.charCount,
      sourceModel: validated.source,
      subjectId: note.subjectId,
      subjectName: note.subjectName,
    },
    'SERVER_TS'
  );

  assert.equal(notePayload.isPdfGenerated, true);
  assert.equal(notePayload.subjectId, 'subj-oat-101');
  assert.equal(notePayload.subjectName, 'Office Automation Tools');
  assert.equal(pdfPayload.noteId, note.id);
  assert.equal(pdfPayload.subjectId, 'subj-oat-101');
  assert.equal(pdfPayload.subjectName, 'Office Automation Tools');
  assert.equal(pdfPayload.charCount, 3200);

  const legacyRuleFallbackNote = buildSmartNoteCreatePayload(
    'user_uid_123',
    note,
    {
      filename: note.fileStats!.filename,
      sizeBytes: note.fileStats!.size,
      pages: note.fileStats!.pages,
      charCount: validated.fileStats.charCount,
      sourceModel: validated.source,
      subjectId: note.subjectId,
      subjectName: note.subjectName,
    },
    'SERVER_TS',
    { includeTopLevelSubjectFields: false }
  );
  assert.equal('subjectId' in legacyRuleFallbackNote, false);
  assert.equal('subjectName' in legacyRuleFallbackNote, false);
  assert.equal(legacyRuleFallbackNote.fileStats?.subjectId, 'subj-oat-101');
});

test('buildNoteExcerpt strips markdown headings and avoids "..." on blank strings', () => {
  assert.equal(buildNoteExcerpt('', ''), 'Structured study notes generated from uploaded document.');
  assert.equal(buildNoteExcerpt(undefined, '### Lecture Title\nGraph traversal basics.'), 'Lecture Title Graph traversal basics.');
});

test('buildPdfTruncationWarning and validatePdfUploadApiResponse preserve truncation feedback cleanly', () => {
  assert.equal(
    buildPdfTruncationWarning({
      pages: 12,
      pagesParsed: 12,
      truncatedByPageLimit: false,
      truncatedByCharLimit: false,
      truncatedForAiSummary: false,
    }),
    undefined
  );

  const truncatedPayload = JSON.stringify({
    success: true,
    title: 'Comprehensive Algorithms Textbook',
    courseCode: 'CS 401',
    courseName: 'Algorithms',
    tags: ['Graphs'],
    readTime: '8 min read',
    summary: 'Covers graph search, shortest paths, and dynamic programming.',
    keyPoints: ['BFS computes unweighted shortest paths.'],
    definitions: [{ term: 'DAG', definition: 'Directed Acyclic Graph.' }],
    examQuestions: [{ question: 'State Dijkstra precondition.', answer: 'Non-negative edge weights.' }],
    content: '## Executive Summary\nCovers graph search.\n\n### BFS\nLayered traversal.',
    fileStats: {
      filename: 'algo_book.pdf',
      size: 4096000,
      pages: 240,
      pagesParsed: 100,
      charCount: 118000,
      truncatedByPageLimit: true,
      truncatedByCharLimit: false,
      truncatedForAiSummary: true,
    },
  });

  const validated = validatePdfUploadApiResponse(200, true, truncatedPayload);
  assert.equal(validated.fileStats.pagesParsed, 100);
  assert.equal(validated.fileStats.truncatedByPageLimit, true);
  assert.equal(validated.fileStats.truncatedForAiSummary, true);
  assert.match(validated.truncationWarning || '', /first 100 of 240 pages/i);
  assert.match(validated.truncationWarning || '', /opening portion/i);

  const note = createSmartNoteFromPdfResponse(
    'pdf-note-trunc-1',
    validated,
    { name: 'algo_book.pdf', size: 4096000 },
    { id: 'subj-cs401', code: 'CS 401', name: 'Algorithms' }
  );
  assert.equal(note.fileStats?.pagesParsed, 100);
  assert.equal(note.fileStats?.truncatedByPageLimit, true);
  assert.equal(note.fileStats?.truncatedForAiSummary, true);
  assert.match(note.fileStats?.truncationWarning || '', /first 100 of 240 pages/i);
});
