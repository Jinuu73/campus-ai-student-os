import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import {
  PdfParseWorkerError,
  parsePdfInIsolatedWorker,
  resolveDefaultWorkerPath,
} from './pdf-worker-runner';

function buildMinimalMultiPagePdf(pagesText: string[]): Buffer {
  // Construct a valid multi-page PDF with real cross-reference table & objects
  const objects: string[] = [];
  const pageIds: number[] = [];
  const fontId = 3;

  // 1: Catalog, 2: Pages, 3: Helvetica Font
  objects.push('1 0 obj\n<< /Type /Catalog /Pages 2 0 R >>\nendobj\n');
  objects.push(''); // placeholder for object 2
  objects.push('3 0 obj\n<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica >>\nendobj\n');

  let nextId = 4;
  for (const text of pagesText) {
    const pageId = nextId++;
    const contentId = nextId++;
    pageIds.push(pageId);
    const safeText = text.replace(/[()\\]/g, '');
    const stream = `BT\n/F1 14 Tf\n72 720 Td\n(${safeText}) Tj\nET\n`;
    objects.push(
      `${pageId} 0 obj\n<< /Type /Page /Parent 2 0 R /MediaBox [0 0 612 792] /Resources << /Font << /F1 ${fontId} 0 R >> >> /Contents ${contentId} 0 R >>\nendobj\n`
    );
    objects.push(
      `${contentId} 0 obj\n<< /Length ${Buffer.byteLength(stream, 'utf8')} >>\nstream\n${stream}endstream\nendobj\n`
    );
  }

  objects[1] = `2 0 obj\n<< /Type /Pages /Kids [${pageIds.map((id) => `${id} 0 R`).join(' ')}] /Count ${pageIds.length} >>\nendobj\n`;

  let pdf = '%PDF-1.4\n';
  const offsets: number[] = [0];
  for (const obj of objects) {
    offsets.push(Buffer.byteLength(pdf, 'utf8'));
    pdf += obj;
  }

  const xrefOffset = Buffer.byteLength(pdf, 'utf8');
  pdf += `xref\n0 ${objects.length + 1}\n0000000000 65535 f \n`;
  for (let i = 1; i <= objects.length; i++) {
    pdf += `${String(offsets[i]).padStart(10, '0')} 00000 n \n`;
  }
  pdf += `trailer\n<< /Size ${objects.length + 1} /Root 1 0 R >>\nstartxref\n${xrefOffset}\n%%EOF\n`;
  return Buffer.from(pdf, 'utf8');
}

test('parsePdfInIsolatedWorker extracts real PDF text and enforces maxPages bound', async () => {
  const pdfBuffer = buildMinimalMultiPagePdf([
    'Lecture 1 Binary Search Trees and Invariants',
    'Lecture 2 Red Black Tree Rotations',
  ]);

  const fullResult = await parsePdfInIsolatedWorker(pdfBuffer, {
    timeoutMs: 10_000,
    maxPages: 10,
  });
  assert.equal(fullResult.totalPages, 2);
  assert.equal(fullResult.pagesParsed, 2);
  assert.equal(fullResult.truncatedByPageLimit, false);
  assert.match(fullResult.extractedText, /Binary Search Trees/);
  assert.match(fullResult.extractedText, /Red Black Tree Rotations/);

  const limitedResult = await parsePdfInIsolatedWorker(pdfBuffer, {
    timeoutMs: 10_000,
    maxPages: 1,
  });
  assert.equal(limitedResult.totalPages, 2);
  assert.equal(limitedResult.pagesParsed, 1);
  assert.equal(limitedResult.truncatedByPageLimit, true);
  assert.match(limitedResult.extractedText, /Binary Search Trees/);
  assert.doesNotMatch(limitedResult.extractedText, /Red Black Tree Rotations/);
});

test('parsePdfInIsolatedWorker actually terminates a hung worker on timeout via worker.terminate()', async () => {
  const tempWorker = path.join(os.tmpdir(), `hung-pdf-worker-${Date.now()}.mjs`);
  fs.writeFileSync(tempWorker, 'while (true) {}', 'utf8');

  const start = Date.now();
  try {
    await assert.rejects(
      () =>
        parsePdfInIsolatedWorker(Buffer.from('%PDF-1.4\n'), {
          timeoutMs: 120,
          workerPath: tempWorker,
        }),
      (err: unknown) => {
        assert.ok(err instanceof PdfParseWorkerError);
        assert.equal(err.code, 'PDF_PARSE_TIMEOUT');
        return true;
      }
    );
    const elapsed = Date.now() - start;
    assert.ok(elapsed < 2000, `Expected prompt termination near 120ms, took ${elapsed}ms`);
  } finally {
    fs.rmSync(tempWorker, { force: true });
  }
});

test('firestore.rules enforces hasVerifiedEmail() inside isOwner across user profile and all 9 subcollections', () => {
  const rulesText = fs.readFileSync(path.resolve(process.cwd(), 'firestore.rules'), 'utf8');
  assert.match(rulesText, /function hasVerifiedEmail\(\) \{\s*return request\.auth\.token\.email_verified == true;\s*\}/);
  assert.match(rulesText, /function isOwner\(userId\) \{\s*return isSignedIn\(\) && hasVerifiedEmail\(\) && request\.auth\.uid == userId;\s*\}/);

  const expectedCollections = [
    'match /users/{userId}',
    'match /notes/{noteId}',
    'match /uploadedPdfs/{pdfId}',
    'match /quizzes/{quizId}',
    'match /quizAttempts/{attemptId}',
    'match /tutorMessages/{messageId}',
    'match /tasks/{taskId}',
    'match /activities/{activityId}',
    'match /studyProgress/{progressId}',
    'match /subjects/{subjectId}',
  ];
  for (const blockHeader of expectedCollections) {
    assert.ok(rulesText.includes(blockHeader), `Missing rules block: ${blockHeader}`);
  }
});

test('resolveDefaultWorkerPath resolves worker script from both src/utils (dev) and repo root (bundled server.js)', () => {
  const fromSrcUtils = resolveDefaultWorkerPath(path.resolve(process.cwd(), 'src/utils'), process.cwd());
  assert.ok(fs.existsSync(fromSrcUtils), `Expected worker to exist at ${fromSrcUtils}`);
  assert.match(fromSrcUtils, /src\/workers\/pdf-parse-worker\.mjs$/);

  const fromBundledRoot = resolveDefaultWorkerPath(process.cwd(), process.cwd());
  assert.ok(fs.existsSync(fromBundledRoot), `Expected worker to exist at ${fromBundledRoot}`);
  assert.match(fromBundledRoot, /src\/workers\/pdf-parse-worker\.mjs$/);
});
