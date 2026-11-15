import test from 'node:test';
import assert from 'node:assert/strict';
import {
  InMemorySlidingWindowLimiter,
  InMemoryConcurrencyGate,
  BETA_RATE_LIMITS,
  GEMINI_OUTPUT_TOKEN_LIMITS,
  PDF_PARSER_LIMITS,
  hasPdfMagicBytes,
  normalizeClientIp,
  shouldRetryWithFallbackGeminiError,
  validateChatInput,
  validateSummarizeInput,
  validateQuizGenerateInput,
  validateQuizAnalyzeInput,
  INPUT_LIMITS,
} from './server-protection';

test('BETA_RATE_LIMITS uses 300/1m and 3000/15m for shared IP protection while preserving UID limits', () => {
  assert.deepEqual(BETA_RATE_LIMITS.IP_AI_RULES, [
    { id: 'ip_burst_1m', limit: 300, windowMs: 60 * 1000 },
    { id: 'ip_sustained_15m', limit: 3000, windowMs: 15 * 60 * 1000 },
  ]);
  assert.deepEqual(BETA_RATE_LIMITS.UID_GLOBAL_RULES, [
    { id: 'uid_burst_1m', limit: 20, windowMs: 60 * 1000 },
    { id: 'uid_hourly_1h', limit: 120, windowMs: 60 * 60 * 1000 },
  ]);
  assert.equal(PDF_PARSER_LIMITS.TIMEOUT_MS, 15_000);
  assert.equal(PDF_PARSER_LIMITS.MAX_PAGES, 100);
});

test('shouldRetryWithFallbackGeminiError retries only transient failures and skips validation/auth errors', () => {
  // Non-retryable
  assert.equal(shouldRetryWithFallbackGeminiError({ status: 400, message: 'INVALID_ARGUMENT' }), false);
  assert.equal(shouldRetryWithFallbackGeminiError({ status: 401, message: 'API_KEY_INVALID' }), false);
  assert.equal(shouldRetryWithFallbackGeminiError({ status: 403, message: 'PERMISSION_DENIED' }), false);
  assert.equal(shouldRetryWithFallbackGeminiError({ status: 404, message: 'Model not found' }), false);
  assert.equal(shouldRetryWithFallbackGeminiError({ status: 422, message: 'Unprocessable' }), false);
  assert.equal(shouldRetryWithFallbackGeminiError(new Error('Prompt blocked by safety filter')), false);

  // Retryable transient upstream failures
  assert.equal(shouldRetryWithFallbackGeminiError({ status: 429, message: 'RESOURCE_EXHAUSTED' }), true);
  assert.equal(shouldRetryWithFallbackGeminiError({ status: 503, message: 'UNAVAILABLE' }), true);
  assert.equal(shouldRetryWithFallbackGeminiError({ status: 504, message: 'DEADLINE_EXCEEDED' }), true);
  assert.equal(shouldRetryWithFallbackGeminiError(new Error('Request to gemini timed out after 25000ms')), true);
  assert.equal(shouldRetryWithFallbackGeminiError(new Error('fetch failed ECONNRESET')), true);
});

test('GEMINI_OUTPUT_TOKEN_LIMITS computes bounded output limits per task', () => {
  assert.equal(GEMINI_OUTPUT_TOKEN_LIMITS.CHAT, 1536);
  assert.equal(GEMINI_OUTPUT_TOKEN_LIMITS.PDF_NOTES, 4096);
  assert.equal(GEMINI_OUTPUT_TOKEN_LIMITS.SUMMARIZE, 1536);
  assert.equal(GEMINI_OUTPUT_TOKEN_LIMITS.QUIZ_ANALYZE, 1200);
  assert.equal(GEMINI_OUTPUT_TOKEN_LIMITS.getQuizGenerateLimit(3), 1564);
  assert.equal(GEMINI_OUTPUT_TOKEN_LIMITS.getQuizGenerateLimit(20), 4096);
  assert.equal(GEMINI_OUTPUT_TOKEN_LIMITS.getQuizGenerateLimit(99), 4096);
});

test('InMemorySlidingWindowLimiter enforces limits and recovers after window slides', () => {
  let now = 1_000_000;
  const limiter = new InMemorySlidingWindowLimiter({ nowFn: () => now });
  const rules = [
    { id: 'burst_1m', limit: 3, windowMs: 60_000 },
    { id: 'sustained_1h', limit: 5, windowMs: 3_600_000 },
  ];

  // First 3 pass
  assert.equal(limiter.checkAndConsume('uid:userA', rules).allowed, true);
  assert.equal(limiter.checkAndConsume('uid:userA', rules).allowed, true);
  const third = limiter.checkAndConsume('uid:userA', rules);
  assert.equal(third.allowed, true);
  assert.equal(third.remaining, 0);

  // 4th within 1 minute fails on burst_1m
  const fourth = limiter.checkAndConsume('uid:userA', rules);
  assert.equal(fourth.allowed, false);
  assert.equal(fourth.ruleId, 'burst_1m');
  assert.ok(fourth.retryAfterSeconds >= 1);

  // Different UID is unaffected
  assert.equal(limiter.checkAndConsume('uid:userB', rules).allowed, true);

  // Advance 61 seconds: 1m burst resets, 1h sustained still has 3 consumed (2 remaining)
  now += 61_000;
  assert.equal(limiter.checkAndConsume('uid:userA', rules).allowed, true); // 4th in 1h
  assert.equal(limiter.checkAndConsume('uid:userA', rules).allowed, true); // 5th in 1h

  // 6th within 1 hour hits sustained_1h limit
  const sixth = limiter.checkAndConsume('uid:userA', rules);
  assert.equal(sixth.allowed, false);
  assert.equal(sixth.ruleId, 'sustained_1h');
});

test('InMemorySlidingWindowLimiter bounds memory and prunes expired keys', () => {
  let now = 1_000;
  const limiter = new InMemorySlidingWindowLimiter({ maxKeys: 3, nowFn: () => now });
  const rules = [{ id: 'test', limit: 2, windowMs: 500 }];

  limiter.checkAndConsume('k1', rules);
  limiter.checkAndConsume('k2', rules);
  limiter.checkAndConsume('k3', rules);
  assert.equal(limiter.getActiveKeyCount(), 3);

  now += 1_000;
  // Adding k4 should prune expired k1,k2,k3 first
  limiter.checkAndConsume('k4', rules);
  assert.equal(limiter.getActiveKeyCount(), 1);
});

test('InMemorySlidingWindowLimiter checkMultipleAndConsume avoids consuming global quota on route rejection', () => {
  const limiter = new InMemorySlidingWindowLimiter({ nowFn: () => 50_000 });
  const globalRules = [{ id: 'global', limit: 3, windowMs: 60_000 }];
  const pdfRules = [{ id: 'pdf', limit: 1, windowMs: 60_000 }];
  const chatRules = [{ id: 'chat', limit: 3, windowMs: 60_000 }];

  // First PDF consumes 1 global and 1 pdf
  const firstPdf = limiter.checkMultipleAndConsume([
    { key: 'global:u1', rules: globalRules },
    { key: 'pdf:u1', rules: pdfRules },
  ]);
  assert.equal(firstPdf.allowed, true);

  // Second PDF is rejected by pdfRules and must NOT consume another global slot
  const secondPdf = limiter.checkMultipleAndConsume([
    { key: 'global:u1', rules: globalRules },
    { key: 'pdf:u1', rules: pdfRules },
  ]);
  assert.equal(secondPdf.allowed, false);
  assert.equal(secondPdf.ruleId, 'pdf');

  // Remaining global quota should still be 2 (so 2 chats succeed)
  assert.equal(
    limiter.checkMultipleAndConsume([
      { key: 'global:u1', rules: globalRules },
      { key: 'chat:u1', rules: chatRules },
    ]).allowed,
    true
  );
  assert.equal(
    limiter.checkMultipleAndConsume([
      { key: 'global:u1', rules: globalRules },
      { key: 'chat:u1', rules: chatRules },
    ]).allowed,
    true
  );
  // Now global limit=3 is exhausted
  const thirdChat = limiter.checkMultipleAndConsume([
    { key: 'global:u1', rules: globalRules },
    { key: 'chat:u1', rules: chatRules },
  ]);
  assert.equal(thirdChat.allowed, false);
  assert.equal(thirdChat.ruleId, 'global');
});

test('InMemoryConcurrencyGate enforces global, UID, and endpoint caps and releases idempotently', () => {
  const gate = new InMemoryConcurrencyGate();

  const u1Pdf1 = gate.tryAcquire({
    uid: 'u1',
    endpointKey: 'pdf',
    globalLimit: 4,
    uidLimit: 2,
    endpointGlobalLimit: 2,
    endpointUidLimit: 1,
  });
  assert.equal(u1Pdf1.acquired, true);

  // Same UID cannot run 2 concurrent PDF parses
  const u1Pdf2 = gate.tryAcquire({
    uid: 'u1',
    endpointKey: 'pdf',
    globalLimit: 4,
    uidLimit: 2,
    endpointGlobalLimit: 2,
    endpointUidLimit: 1,
  });
  assert.equal(u1Pdf2.acquired, false);
  assert.equal(u1Pdf2.scope, 'endpoint');

  // Same UID can still run 1 chat request (UID global limit = 2)
  const u1Chat = gate.tryAcquire({
    uid: 'u1',
    globalLimit: 4,
    uidLimit: 2,
  });
  assert.equal(u1Chat.acquired, true);

  // 3rd simultaneous request for u1 hits uid limit
  const u1Third = gate.tryAcquire({
    uid: 'u1',
    globalLimit: 4,
    uidLimit: 2,
  });
  assert.equal(u1Third.acquired, false);
  assert.equal(u1Third.scope, 'uid');

  // u2 can take second endpoint PDF slot
  const u2Pdf = gate.tryAcquire({
    uid: 'u2',
    endpointKey: 'pdf',
    globalLimit: 4,
    uidLimit: 2,
    endpointGlobalLimit: 2,
    endpointUidLimit: 1,
  });
  assert.equal(u2Pdf.acquired, true);

  // u3 hits endpointGlobalLimit=2 for PDF
  const u3Pdf = gate.tryAcquire({
    uid: 'u3',
    endpointKey: 'pdf',
    globalLimit: 4,
    uidLimit: 2,
    endpointGlobalLimit: 2,
    endpointUidLimit: 1,
  });
  assert.equal(u3Pdf.acquired, false);
  assert.equal(u3Pdf.scope, 'endpoint');

  // Double-release must not underflow or corrupt counts
  u1Pdf1.release();
  u1Pdf1.release();
  u1Chat.release();
  u2Pdf.release();
  assert.deepEqual(gate.getStats(), { globalInFlight: 0, activeUidCount: 0 });
});

test('hasPdfMagicBytes validates %PDF- header bytes accurately', () => {
  assert.equal(hasPdfMagicBytes(Buffer.from('%PDF-1.7\n...')), true);
  assert.equal(hasPdfMagicBytes(Buffer.from('%PDF-2.0\r\n')), true);
  assert.equal(hasPdfMagicBytes(Buffer.from('<html>not a pdf</html>')), false);
  assert.equal(hasPdfMagicBytes(Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d])), false); // PNG
  assert.equal(hasPdfMagicBytes(Buffer.from('%PDF')), false); // Too short
  assert.equal(hasPdfMagicBytes(Buffer.alloc(0)), false);
  assert.equal(hasPdfMagicBytes(null), false);
});

test('normalizeClientIp strips IPv6-mapped IPv4 prefix', () => {
  assert.equal(normalizeClientIp('::ffff:203.0.113.9'), '203.0.113.9');
  assert.equal(normalizeClientIp('198.51.100.4'), '198.51.100.4');
  assert.equal(normalizeClientIp(''), 'unknown');
});

test('validateChatInput enforces message, subject, and history caps', () => {
  const valid = validateChatInput({
    message: 'Explain binary search trees',
    subject: 'Data Structures',
    history: [{ role: 'user', text: 'Hi' }, { role: 'model', text: 'Hello!' }],
  });
  assert.equal(valid.valid, true);

  const tooLongMsg = validateChatInput({
    message: 'a'.repeat(INPUT_LIMITS.CHAT_MESSAGE_MAX_CHARS + 1),
  });
  assert.equal(tooLongMsg.valid, false);

  const tooManyHistory = validateChatInput({
    message: 'Hello',
    history: Array.from({ length: INPUT_LIMITS.CHAT_HISTORY_MAX_ITEMS + 1 }, () => ({
      role: 'user',
      text: 'ok',
    })),
  });
  assert.equal(tooManyHistory.valid, false);
});

test('validateSummarizeInput, validateQuizGenerateInput, and validateQuizAnalyzeInput enforce limits', () => {
  assert.equal(
    validateSummarizeInput({
      noteTitle: 'Lecture 1',
      course: 'CS 101',
      content: 'Hashing maps keys to buckets.',
    }).valid,
    true
  );
  assert.equal(
    validateSummarizeInput({
      content: 'x'.repeat(INPUT_LIMITS.SUMMARIZE_CONTENT_MAX_CHARS + 1),
    }).valid,
    false
  );
  assert.equal(validateSummarizeInput({ content: '   ' }).valid, false);

  assert.equal(
    validateQuizGenerateInput({
      course: 'BIO 101',
      topic: 'Cell Respiration',
      difficulty: 'Hard',
      questionCount: 10,
      questionTypes: ['mcq', 'tf'],
      customInstructions: 'Focus on ATP yield',
    }).valid,
    true
  );
  assert.equal(
    validateQuizGenerateInput({
      topic: 't'.repeat(INPUT_LIMITS.QUIZ_TOPIC_MAX_CHARS + 1),
    }).valid,
    false
  );
  assert.equal(
    validateQuizGenerateInput({
      topic: 'Valid topic',
      customInstructions: 'c'.repeat(INPUT_LIMITS.QUIZ_CUSTOM_INSTRUCTIONS_MAX_CHARS + 1),
    }).valid,
    false
  );

  assert.equal(
    validateQuizAnalyzeInput({
      quizTitle: 'Midterm',
      courseCode: 'MATH',
      questions: [{ id: 'q1', question: '2+2?', type: 'mcq', options: ['4'], correctIndex: 0 }],
      answers: { q1: 0 },
    }).valid,
    true
  );
  assert.equal(
    validateQuizAnalyzeInput({
      questions: Array.from({ length: INPUT_LIMITS.ANALYZE_QUESTIONS_MAX_ITEMS + 1 }, (_, i) => ({
        id: `q${i}`,
      })),
    }).valid,
    false
  );
});
