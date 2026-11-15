export interface RateLimitRule {
  id: string;
  limit: number;
  windowMs: number;
}

export interface RateLimitCheckResult {
  allowed: boolean;
  ruleId?: string;
  limit: number;
  remaining: number;
  retryAfterSeconds: number;
}

export interface ConcurrencyAcquisitionResult {
  acquired: boolean;
  scope?: 'uid' | 'global' | 'endpoint';
  limit?: number;
  retryAfterSeconds: number;
  release: () => void;
}

export interface ValidationFailure {
  valid: false;
  code: 'VALIDATION_ERROR' | 'INVALID_PDF_FORMAT';
  error: string;
  message: string;
}

export interface ValidationSuccess<T> {
  valid: true;
  value: T;
}

export type ValidationResult<T> = ValidationSuccess<T> | ValidationFailure;

/**
 * Maximum request sizes & input bounds tailored for Campus AI Beta (30-40 users).
 */
export const INPUT_LIMITS = {
  // Chat
  CHAT_MESSAGE_MAX_CHARS: 4_000,
  CHAT_SUBJECT_MAX_CHARS: 100,
  CHAT_HISTORY_MAX_ITEMS: 20,
  CHAT_HISTORY_ITEM_MAX_CHARS: 12_000,
  CHAT_HISTORY_TOTAL_MAX_CHARS: 40_000,

  // Summarize
  SUMMARIZE_TITLE_MAX_CHARS: 200,
  SUMMARIZE_COURSE_MAX_CHARS: 120,
  SUMMARIZE_CONTENT_MAX_CHARS: 60_000,

  // PDF upload
  PDF_MAX_FILE_BYTES: 20 * 1024 * 1024, // Keep existing 20 MB limit
  PDF_FILENAME_MAX_CHARS: 180,
  PDF_COURSE_MAX_CHARS: 40,
  PDF_SUBJECT_NAME_MAX_CHARS: 120,
  PDF_SUBJECT_ID_MAX_CHARS: 80,

  // Quiz generate
  QUIZ_COURSE_MAX_CHARS: 100,
  QUIZ_TOPIC_MAX_CHARS: 200,
  QUIZ_CUSTOM_INSTRUCTIONS_MAX_CHARS: 500,
  QUIZ_TYPES_MAX_ITEMS: 5,

  // Quiz analyze
  ANALYZE_TITLE_MAX_CHARS: 200,
  ANALYZE_COURSE_MAX_CHARS: 60,
  ANALYZE_TOPICS_MAX_ITEMS: 30,
  ANALYZE_TOPIC_ITEM_MAX_CHARS: 120,
  ANALYZE_QUESTIONS_MAX_ITEMS: 25,
  ANALYZE_QUESTION_TEXT_MAX_CHARS: 1_500,
  ANALYZE_ANSWER_TEXT_MAX_CHARS: 500,
} as const;

/**
 * Lightweight, beta-appropriate in-memory sliding-window rate limits and concurrency caps
 * for ~30-40 total beta users (15-20 active concurrent testers).
 */
export const BETA_RATE_LIMITS = {
  // Pre-auth IP protection: tuned for 30-40 students sharing college Wi-Fi NAT,
  // while stopping abusive single-IP bursts before Firebase Auth / Multer / Gemini.
  IP_AI_RULES: [
    { id: 'ip_burst_1m', limit: 300, windowMs: 60 * 1000 },
    { id: 'ip_sustained_15m', limit: 3000, windowMs: 15 * 60 * 1000 },
  ] as RateLimitRule[],

  // Per-authenticated-UID overall ceiling across all 5 AI/PDF routes
  UID_GLOBAL_RULES: [
    { id: 'uid_burst_1m', limit: 20, windowMs: 60 * 1000 },
    { id: 'uid_hourly_1h', limit: 120, windowMs: 60 * 60 * 1000 },
  ] as RateLimitRule[],

  // Per-authenticated-UID route-specific ceilings
  UID_ROUTE_RULES: {
    '/api/ai/chat': [
      { id: 'chat_uid_1m', limit: 15, windowMs: 60 * 1000 },
      { id: 'chat_uid_1h', limit: 80, windowMs: 60 * 60 * 1000 },
    ],
    '/api/notes/upload-pdf': [
      { id: 'pdf_uid_10m', limit: 4, windowMs: 10 * 60 * 1000 },
      { id: 'pdf_uid_1h', limit: 15, windowMs: 60 * 60 * 1000 },
    ],
    '/api/ai/summarize': [
      { id: 'summarize_uid_10m', limit: 8, windowMs: 10 * 60 * 1000 },
      { id: 'summarize_uid_1h', limit: 30, windowMs: 60 * 60 * 1000 },
    ],
    '/api/quiz/generate': [
      { id: 'quiz_gen_uid_10m', limit: 6, windowMs: 10 * 60 * 1000 },
      { id: 'quiz_gen_uid_1h', limit: 25, windowMs: 60 * 60 * 1000 },
    ],
    '/api/quiz/analyze': [
      { id: 'quiz_analyze_uid_10m', limit: 8, windowMs: 10 * 60 * 1000 },
      { id: 'quiz_analyze_uid_1h', limit: 30, windowMs: 60 * 60 * 1000 },
    ],
  } as Record<string, RateLimitRule[]>,
} as const;

export const BETA_CONCURRENCY_LIMITS = {
  GLOBAL_AI_MAX_IN_FLIGHT: 12,
  UID_AI_MAX_IN_FLIGHT: 2,
  GLOBAL_PDF_MAX_IN_FLIGHT: 3,
  UID_PDF_MAX_IN_FLIGHT: 1,
} as const;

export const PDF_PARSER_LIMITS = {
  TIMEOUT_MS: 15_000,
  MAX_PAGES: 100,
  MAX_EXTRACTED_CHARS: 120_000,
  WORKER_MAX_OLD_GEN_MB: 256,
  WORKER_MAX_YOUNG_GEN_MB: 64,
} as const;

export const GEMINI_OUTPUT_TOKEN_LIMITS = {
  CHAT: 1536,
  PDF_NOTES: 4096,
  SUMMARIZE: 1536,
  QUIZ_ANALYZE: 1200,
  getQuizGenerateLimit(questionCount: number): number {
    const safeCount = Math.min(Math.max(Math.round(questionCount) || 5, 3), 20);
    return Math.min(4096, 1024 + safeCount * 180);
  },
} as const;

/**
 * Determines whether a primary Gemini model error is a transient upstream/network
 * failure eligible for fallback to the secondary model.
 * Non-retryable errors (bad requests, auth/key failures, safety/validation blocks) return false.
 */
export function shouldRetryWithFallbackGeminiError(err: unknown): boolean {
  const errObj = err as { status?: unknown; statusCode?: unknown; message?: unknown; code?: unknown } | null;
  const status = Number(errObj?.status ?? errObj?.statusCode ?? 0);
  const msg = String(errObj?.message ?? err ?? '').toLowerCase();
  const code = String(errObj?.code ?? '').toLowerCase();

  // Explicitly non-retryable HTTP statuses / error classes
  if (status === 400 || status === 401 || status === 403 || status === 404 || status === 422) {
    return false;
  }

  if (
    msg.includes('invalid_argument') ||
    msg.includes('invalid argument') ||
    msg.includes('failed_precondition') ||
    msg.includes('api_key_invalid') ||
    msg.includes('api key not valid') ||
    msg.includes('permission_denied') ||
    msg.includes('unauthenticated') ||
    msg.includes('not_found') ||
    msg.includes('model not found') ||
    msg.includes('unsupported model') ||
    msg.includes('safety') ||
    msg.includes('blocked')
  ) {
    return false;
  }

  // Transient upstream / timeout / rate-limit / network statuses
  if (status === 408 || status === 429 || status === 500 || status === 502 || status === 503 || status === 504) {
    return true;
  }

  if (
    msg.includes('timed out') ||
    msg.includes('timeout') ||
    msg.includes('aborted') ||
    msg.includes('resource_exhausted') ||
    msg.includes('unavailable') ||
    msg.includes('deadline_exceeded') ||
    msg.includes('high demand') ||
    msg.includes('rate limit') ||
    msg.includes('too many requests') ||
    msg.includes('quota') ||
    msg.includes('overloaded') ||
    msg.includes('fetch failed') ||
    msg.includes('econnreset') ||
    msg.includes('econnrefused') ||
    msg.includes('etimedout') ||
    msg.includes('enotfound') ||
    msg.includes('socket hang up') ||
    code === 'econnreset' ||
    code === 'econnrefused' ||
    code === 'etimedout' ||
    code === 'enotfound'
  ) {
    return true;
  }

  return false;
}

/**
 * Process-local sliding-window rate limiter.
 * Note: State lives in Node.js process memory — counters reset on restart and do not
 * coordinate across multiple horizontal instances.
 */
export class InMemorySlidingWindowLimiter {
  private buckets = new Map<string, number[]>();
  private readonly maxKeys: number;
  private readonly nowFn: () => number;

  constructor(options?: { maxKeys?: number; nowFn?: () => number }) {
    this.maxKeys = options?.maxKeys ?? 5_000;
    this.nowFn = options?.nowFn ?? (() => Date.now());
  }

  checkAndConsume(subjectKey: string, rules: readonly RateLimitRule[]): RateLimitCheckResult {
    const now = this.nowFn();
    const maxWindowMs = rules.reduce((max, r) => Math.max(max, r.windowMs), 0);

    if (this.buckets.size >= this.maxKeys && !this.buckets.has(subjectKey)) {
      this.pruneExpired(now, maxWindowMs);
      if (this.buckets.size >= this.maxKeys) {
        // Evict oldest inserted key to keep memory strictly bounded
        const oldestKey = this.buckets.keys().next().value;
        if (oldestKey !== undefined) {
          this.buckets.delete(oldestKey);
        }
      }
    }

    const existing = this.buckets.get(subjectKey) ?? [];
    const earliestCutoff = now - maxWindowMs;
    const recentTimestamps = existing.filter((ts) => ts > earliestCutoff);

    // Check all rules before recording the current timestamp so rejected calls
    // don't unfairly consume remaining quota for other windows.
    for (const rule of rules) {
      const windowStart = now - rule.windowMs;
      const hitsInWindow = recentTimestamps.filter((ts) => ts > windowStart);
      if (hitsInWindow.length >= rule.limit) {
        const oldestHitInWindow = hitsInWindow[0];
        const retryAfterMs = Math.max(1_000, oldestHitInWindow + rule.windowMs - now);
        // Save pruned timestamps
        this.buckets.set(subjectKey, recentTimestamps);
        return {
          allowed: false,
          ruleId: rule.id,
          limit: rule.limit,
          remaining: 0,
          retryAfterSeconds: Math.ceil(retryAfterMs / 1000),
        };
      }
    }

    recentTimestamps.push(now);
    this.buckets.set(subjectKey, recentTimestamps);

    // Report tightest remaining count across rules
    let minRemaining = Infinity;
    let tightestLimit = rules[0]?.limit ?? 0;
    for (const rule of rules) {
      const windowStart = now - rule.windowMs;
      const count = recentTimestamps.filter((ts) => ts > windowStart).length;
      const remaining = Math.max(0, rule.limit - count);
      if (remaining < minRemaining) {
        minRemaining = remaining;
        tightestLimit = rule.limit;
      }
    }

    return {
      allowed: true,
      limit: tightestLimit,
      remaining: Number.isFinite(minRemaining) ? minRemaining : 0,
      retryAfterSeconds: 0,
    };
  }

  /**
   * Evaluates multiple (subjectKey, rules) buckets atomically and records a hit in all
   * buckets only if every check passes.
   */
  checkMultipleAndConsume(
    checks: ReadonlyArray<{ key: string; rules: readonly RateLimitRule[] }>
  ): RateLimitCheckResult {
    const now = this.nowFn();
    const prepared: Array<{
      key: string;
      rules: readonly RateLimitRule[];
      recentTimestamps: number[];
    }> = [];

    for (const check of checks) {
      const maxWindowMs = check.rules.reduce((max, r) => Math.max(max, r.windowMs), 0);
      if (this.buckets.size >= this.maxKeys && !this.buckets.has(check.key)) {
        this.pruneExpired(now, Math.max(maxWindowMs, 60 * 60 * 1000));
        if (this.buckets.size >= this.maxKeys) {
          const oldestKey = this.buckets.keys().next().value;
          if (oldestKey !== undefined) {
            this.buckets.delete(oldestKey);
          }
        }
      }

      const existing = this.buckets.get(check.key) ?? [];
      const earliestCutoff = now - maxWindowMs;
      const recentTimestamps = existing.filter((ts) => ts > earliestCutoff);

      for (const rule of check.rules) {
        const windowStart = now - rule.windowMs;
        const hitsInWindow = recentTimestamps.filter((ts) => ts > windowStart);
        if (hitsInWindow.length >= rule.limit) {
          const oldestHitInWindow = hitsInWindow[0];
          const retryAfterMs = Math.max(1_000, oldestHitInWindow + rule.windowMs - now);
          this.buckets.set(check.key, recentTimestamps);
          return {
            allowed: false,
            ruleId: rule.id,
            limit: rule.limit,
            remaining: 0,
            retryAfterSeconds: Math.ceil(retryAfterMs / 1000),
          };
        }
      }

      prepared.push({ key: check.key, rules: check.rules, recentTimestamps });
    }

    let minRemaining = Infinity;
    let tightestLimit = 0;

    for (const entry of prepared) {
      entry.recentTimestamps.push(now);
      this.buckets.set(entry.key, entry.recentTimestamps);
      for (const rule of entry.rules) {
        const windowStart = now - rule.windowMs;
        const count = entry.recentTimestamps.filter((ts) => ts > windowStart).length;
        const remaining = Math.max(0, rule.limit - count);
        if (remaining < minRemaining) {
          minRemaining = remaining;
          tightestLimit = rule.limit;
        }
      }
    }

    return {
      allowed: true,
      limit: tightestLimit,
      remaining: Number.isFinite(minRemaining) ? minRemaining : 0,
      retryAfterSeconds: 0,
    };
  }

  pruneExpired(now = this.nowFn(), maxAgeMs = 60 * 60 * 1000): number {
    let removed = 0;
    const cutoff = now - maxAgeMs;
    for (const [key, timestamps] of this.buckets.entries()) {
      const filtered = timestamps.filter((ts) => ts > cutoff);
      if (filtered.length === 0) {
        this.buckets.delete(key);
        removed += 1;
      } else if (filtered.length !== timestamps.length) {
        this.buckets.set(key, filtered);
      }
    }
    return removed;
  }

  getActiveKeyCount(): number {
    return this.buckets.size;
  }
}

/**
 * Process-local in-flight concurrency gate (global + per-UID + optional heavy endpoint).
 */
export class InMemoryConcurrencyGate {
  private globalInFlight = 0;
  private uidInFlight = new Map<string, number>();
  private endpointGlobalInFlight = new Map<string, number>();
  private endpointUidInFlight = new Map<string, number>();

  tryAcquire(params: {
    uid: string;
    endpointKey?: string;
    globalLimit: number;
    uidLimit: number;
    endpointGlobalLimit?: number;
    endpointUidLimit?: number;
  }): ConcurrencyAcquisitionResult {
    const { uid, endpointKey, globalLimit, uidLimit, endpointGlobalLimit, endpointUidLimit } = params;

    if (this.globalInFlight >= globalLimit) {
      return {
        acquired: false,
        scope: 'global',
        limit: globalLimit,
        retryAfterSeconds: 5,
        release: () => {},
      };
    }

    const currentUid = this.uidInFlight.get(uid) ?? 0;
    if (currentUid >= uidLimit) {
      return {
        acquired: false,
        scope: 'uid',
        limit: uidLimit,
        retryAfterSeconds: 3,
        release: () => {},
      };
    }

    const epUidKey = endpointKey ? `${endpointKey}:${uid}` : '';
    if (endpointKey && endpointGlobalLimit !== undefined) {
      const currentEpGlobal = this.endpointGlobalInFlight.get(endpointKey) ?? 0;
      if (currentEpGlobal >= endpointGlobalLimit) {
        return {
          acquired: false,
          scope: 'endpoint',
          limit: endpointGlobalLimit,
          retryAfterSeconds: 10,
          release: () => {},
        };
      }
    }

    if (endpointKey && endpointUidLimit !== undefined) {
      const currentEpUid = this.endpointUidInFlight.get(epUidKey) ?? 0;
      if (currentEpUid >= endpointUidLimit) {
        return {
          acquired: false,
          scope: 'endpoint',
          limit: endpointUidLimit,
          retryAfterSeconds: 5,
          release: () => {},
        };
      }
    }

    // Reserve slots atomically
    this.globalInFlight += 1;
    this.uidInFlight.set(uid, currentUid + 1);
    if (endpointKey) {
      this.endpointGlobalInFlight.set(
        endpointKey,
        (this.endpointGlobalInFlight.get(endpointKey) ?? 0) + 1
      );
      this.endpointUidInFlight.set(
        epUidKey,
        (this.endpointUidInFlight.get(epUidKey) ?? 0) + 1
      );
    }

    let released = false;
    const release = () => {
      if (released) return;
      released = true;

      this.globalInFlight = Math.max(0, this.globalInFlight - 1);

      const nextUid = (this.uidInFlight.get(uid) ?? 1) - 1;
      if (nextUid <= 0) {
        this.uidInFlight.delete(uid);
      } else {
        this.uidInFlight.set(uid, nextUid);
      }

      if (endpointKey) {
        const nextEpGlobal = (this.endpointGlobalInFlight.get(endpointKey) ?? 1) - 1;
        if (nextEpGlobal <= 0) {
          this.endpointGlobalInFlight.delete(endpointKey);
        } else {
          this.endpointGlobalInFlight.set(endpointKey, nextEpGlobal);
        }

        const nextEpUid = (this.endpointUidInFlight.get(epUidKey) ?? 1) - 1;
        if (nextEpUid <= 0) {
          this.endpointUidInFlight.delete(epUidKey);
        } else {
          this.endpointUidInFlight.set(epUidKey, nextEpUid);
        }
      }
    };

    return {
      acquired: true,
      retryAfterSeconds: 0,
      release,
    };
  }

  getStats() {
    return {
      globalInFlight: this.globalInFlight,
      activeUidCount: this.uidInFlight.size,
    };
  }
}

/**
 * Verifies PDF file magic bytes (`%PDF-`) before invoking PDF parser.
 */
const PDF_MAGIC_BYTES = [0x25, 0x50, 0x44, 0x46, 0x2d] as const; // "%PDF-"

export function hasPdfMagicBytes(buffer: Uint8Array | Buffer | null | undefined): boolean {
  if (!buffer || buffer.length < PDF_MAGIC_BYTES.length) {
    return false;
  }
  for (let i = 0; i < PDF_MAGIC_BYTES.length; i += 1) {
    if (buffer[i] !== PDF_MAGIC_BYTES[i]) {
      return false;
    }
  }
  return true;
}

export function sanitizeShortString(raw: unknown, maxChars: number, fallback = ''): string {
  if (typeof raw !== 'string') return fallback;
  // Strip control chars except normal spaces
  const cleaned = raw.replace(/[\u0000-\u001F\u007F]/g, ' ').trim();
  if (!cleaned) return fallback;
  return cleaned.length > maxChars ? cleaned.slice(0, maxChars).trim() : cleaned;
}

/**
 * Normalizes the client IP address from Express (`req.ip` with trust proxy enabled).
 */
export function normalizeClientIp(rawIp: string | undefined | null): string {
  if (!rawIp || typeof rawIp !== 'string') return 'unknown';
  const trimmed = rawIp.trim();
  if (!trimmed) return 'unknown';
  return trimmed.startsWith('::ffff:') ? trimmed.slice(7) : trimmed;
}

export interface ChatInputValidated {
  message: string;
  subject: string;
  history: Array<{ role: 'user' | 'model'; text: string }>;
}

export function validateChatInput(body: any): ValidationResult<ChatInputValidated> {
  const rawMessage = body?.message;
  if (typeof rawMessage !== 'string' || !rawMessage.trim()) {
    return {
      valid: false,
      code: 'VALIDATION_ERROR',
      error: 'Validation Error',
      message: 'A non-empty message string is required.',
    };
  }

  const trimmedMessage = rawMessage.trim();
  if (trimmedMessage.length > INPUT_LIMITS.CHAT_MESSAGE_MAX_CHARS) {
    return {
      valid: false,
      code: 'VALIDATION_ERROR',
      error: 'Message Too Long',
      message: `Message cannot exceed ${INPUT_LIMITS.CHAT_MESSAGE_MAX_CHARS.toLocaleString()} characters.`,
    };
  }

  const subject = sanitizeShortString(
    body?.subject,
    INPUT_LIMITS.CHAT_SUBJECT_MAX_CHARS,
    'General Academics'
  );

  const history: Array<{ role: 'user' | 'model'; text: string }> = [];
  if (body?.history !== undefined) {
    if (!Array.isArray(body.history)) {
      return {
        valid: false,
        code: 'VALIDATION_ERROR',
        error: 'Validation Error',
        message: 'Conversation history must be an array.',
      };
    }

    if (body.history.length > INPUT_LIMITS.CHAT_HISTORY_MAX_ITEMS) {
      return {
        valid: false,
        code: 'VALIDATION_ERROR',
        error: 'History Too Long',
        message: `Conversation history cannot exceed ${INPUT_LIMITS.CHAT_HISTORY_MAX_ITEMS} messages per request.`,
      };
    }

    let totalHistoryChars = 0;
    for (const item of body.history) {
      if (
        item &&
        typeof item.text === 'string' &&
        item.text.trim() &&
        item.id !== 'welcome-msg' &&
        !item.isError &&
        (item.role === 'user' || item.role === 'model' || item.sender === 'user' || item.sender === 'tutor')
      ) {
        const text = item.text.trim();
        if (text.length > INPUT_LIMITS.CHAT_HISTORY_ITEM_MAX_CHARS) {
          return {
            valid: false,
            code: 'VALIDATION_ERROR',
            error: 'History Item Too Long',
            message: `Individual history messages cannot exceed ${INPUT_LIMITS.CHAT_HISTORY_ITEM_MAX_CHARS.toLocaleString()} characters.`,
          };
        }
        totalHistoryChars += text.length;
        if (totalHistoryChars > INPUT_LIMITS.CHAT_HISTORY_TOTAL_MAX_CHARS) {
          return {
            valid: false,
            code: 'VALIDATION_ERROR',
            error: 'Conversation Context Too Large',
            message: `Total conversation history cannot exceed ${INPUT_LIMITS.CHAT_HISTORY_TOTAL_MAX_CHARS.toLocaleString()} characters.`,
          };
        }
        const role: 'user' | 'model' =
          item.role === 'model' || item.sender === 'tutor' ? 'model' : 'user';
        history.push({ role, text });
      }
    }
  }

  return {
    valid: true,
    value: {
      message: trimmedMessage,
      subject,
      history,
    },
  };
}

export interface SummarizeInputValidated {
  noteTitle: string;
  content: string;
  course: string;
}

export function validateSummarizeInput(body: any): ValidationResult<SummarizeInputValidated> {
  const rawContent = body?.content;
  if (typeof rawContent !== 'string' || !rawContent.trim()) {
    return {
      valid: false,
      code: 'VALIDATION_ERROR',
      error: 'Validation Error',
      message: 'Non-empty note content is required for summarization.',
    };
  }

  const trimmedContent = rawContent.trim();
  if (trimmedContent.length > INPUT_LIMITS.SUMMARIZE_CONTENT_MAX_CHARS) {
    return {
      valid: false,
      code: 'VALIDATION_ERROR',
      error: 'Note Content Too Large',
      message: `Note content exceeds the ${INPUT_LIMITS.SUMMARIZE_CONTENT_MAX_CHARS.toLocaleString()} character limit for summarization.`,
    };
  }

  const noteTitle = sanitizeShortString(
    body?.noteTitle,
    INPUT_LIMITS.SUMMARIZE_TITLE_MAX_CHARS,
    'Lecture Notes'
  );
  const course = sanitizeShortString(
    body?.course,
    INPUT_LIMITS.SUMMARIZE_COURSE_MAX_CHARS,
    'General'
  );

  return {
    valid: true,
    value: {
      noteTitle,
      content: trimmedContent,
      course,
    },
  };
}

export interface QuizGenerateInputValidated {
  course: string;
  topic: string;
  difficulty: 'Easy' | 'Medium' | 'Hard';
  questionCount: number;
  questionTypes: string[];
  customInstructions: string;
}

export function validateQuizGenerateInput(body: any): ValidationResult<QuizGenerateInputValidated> {
  const rawTopic = body?.topic;
  if (typeof rawTopic !== 'string' || !rawTopic.trim()) {
    return {
      valid: false,
      code: 'VALIDATION_ERROR',
      error: 'Validation Error',
      message: 'A valid topic or chapter name is required.',
    };
  }

  const trimmedTopic = rawTopic.trim();
  if (trimmedTopic.length > INPUT_LIMITS.QUIZ_TOPIC_MAX_CHARS) {
    return {
      valid: false,
      code: 'VALIDATION_ERROR',
      error: 'Topic Too Long',
      message: `Topic cannot exceed ${INPUT_LIMITS.QUIZ_TOPIC_MAX_CHARS} characters.`,
    };
  }

  const rawInstructions = typeof body?.customInstructions === 'string' ? body.customInstructions.trim() : '';
  if (rawInstructions.length > INPUT_LIMITS.QUIZ_CUSTOM_INSTRUCTIONS_MAX_CHARS) {
    return {
      valid: false,
      code: 'VALIDATION_ERROR',
      error: 'Custom Instructions Too Long',
      message: `Custom instructions cannot exceed ${INPUT_LIMITS.QUIZ_CUSTOM_INSTRUCTIONS_MAX_CHARS} characters.`,
    };
  }

  const course = sanitizeShortString(body?.course, INPUT_LIMITS.QUIZ_COURSE_MAX_CHARS, 'General');
  const validDifficulties = ['Easy', 'Medium', 'Hard'] as const;
  const difficulty = validDifficulties.includes(body?.difficulty)
    ? (body.difficulty as 'Easy' | 'Medium' | 'Hard')
    : 'Medium';

  const parsedCount = parseInt(String(body?.questionCount ?? 5), 10);
  const questionCount = Math.min(Math.max(Number.isFinite(parsedCount) ? parsedCount : 5, 3), 20);

  const allowedTypes = new Set(['mcq', 'tf', 'short']);
  const questionTypes = Array.isArray(body?.questionTypes)
    ? body.questionTypes
        .slice(0, INPUT_LIMITS.QUIZ_TYPES_MAX_ITEMS)
        .filter((t: unknown): t is string => typeof t === 'string' && allowedTypes.has(t.trim()))
    : [];

  return {
    valid: true,
    value: {
      course,
      topic: trimmedTopic,
      difficulty,
      questionCount,
      questionTypes: questionTypes.length > 0 ? questionTypes : ['mcq'],
      customInstructions: rawInstructions,
    },
  };
}

export interface QuizAnalyzeInputValidated {
  quizTitle: string;
  courseCode: string;
  difficulty: 'Easy' | 'Medium' | 'Hard';
  score: number;
  total: number;
  accuracy: number;
  timeTakenSeconds: number;
  weakTopics: string[];
  strongTopics: string[];
  questions: Array<{
    id: string;
    question: string;
    type: string;
    options: string[];
    correctIndex: number;
    correctAnswerText: string;
    topic: string;
  }>;
  answers: Record<string, string | number>;
}

export function validateQuizAnalyzeInput(body: any): ValidationResult<QuizAnalyzeInputValidated> {
  if (body?.questions !== undefined && !Array.isArray(body.questions)) {
    return {
      valid: false,
      code: 'VALIDATION_ERROR',
      error: 'Validation Error',
      message: 'Questions payload must be an array.',
    };
  }

  const rawQuestions = Array.isArray(body?.questions) ? body.questions : [];
  if (rawQuestions.length > INPUT_LIMITS.ANALYZE_QUESTIONS_MAX_ITEMS) {
    return {
      valid: false,
      code: 'VALIDATION_ERROR',
      error: 'Too Many Questions',
      message: `Quiz analysis supports up to ${INPUT_LIMITS.ANALYZE_QUESTIONS_MAX_ITEMS} questions per attempt.`,
    };
  }

  const quizTitle = sanitizeShortString(
    body?.quizTitle,
    INPUT_LIMITS.ANALYZE_TITLE_MAX_CHARS,
    'Academic Quiz'
  );
  const courseCode = sanitizeShortString(
    body?.courseCode,
    INPUT_LIMITS.ANALYZE_COURSE_MAX_CHARS,
    'General'
  );
  const validDifficulties = ['Easy', 'Medium', 'Hard'] as const;
  const difficulty = validDifficulties.includes(body?.difficulty)
    ? (body.difficulty as 'Easy' | 'Medium' | 'Hard')
    : 'Medium';

  const toFiniteNumber = (val: unknown, min: number, max: number) => {
    const n = Number(val);
    if (!Number.isFinite(n)) return min;
    return Math.min(Math.max(Math.round(n), min), max);
  };

  const total = toFiniteNumber(body?.total ?? rawQuestions.length, 0, 100);
  const score = toFiniteNumber(body?.score ?? 0, 0, Math.max(total, 100));
  const accuracy = toFiniteNumber(body?.accuracy ?? 0, 0, 100);
  const timeTakenSeconds = toFiniteNumber(body?.timeTakenSeconds ?? 0, 0, 86_400);

  const normalizeTopicList = (input: unknown): string[] => {
    if (!Array.isArray(input)) return [];
    return input
      .slice(0, INPUT_LIMITS.ANALYZE_TOPICS_MAX_ITEMS)
      .map((item) => {
        const raw = typeof item === 'string' ? item : (item as any)?.topic;
        return sanitizeShortString(raw, INPUT_LIMITS.ANALYZE_TOPIC_ITEM_MAX_CHARS, '');
      })
      .filter(Boolean);
  };

  const questions = rawQuestions.map((q: any, idx: number) => {
    const id = sanitizeShortString(q?.id, 64, `q-${idx + 1}`);
    const question = sanitizeShortString(
      q?.question,
      INPUT_LIMITS.ANALYZE_QUESTION_TEXT_MAX_CHARS,
      `Question ${idx + 1}`
    );
    const type = sanitizeShortString(q?.type, 16, 'mcq');
    const options = Array.isArray(q?.options)
      ? q.options
          .slice(0, 6)
          .map((opt: unknown) => sanitizeShortString(opt, INPUT_LIMITS.ANALYZE_ANSWER_TEXT_MAX_CHARS, ''))
      : [];
    const correctIndex = toFiniteNumber(q?.correctIndex ?? 0, 0, 10);
    const correctAnswerText = sanitizeShortString(
      q?.correctAnswerText,
      INPUT_LIMITS.ANALYZE_ANSWER_TEXT_MAX_CHARS,
      ''
    );
    const topic = sanitizeShortString(
      q?.topic,
      INPUT_LIMITS.ANALYZE_TOPIC_ITEM_MAX_CHARS,
      'General'
    );
    return { id, question, type, options, correctIndex, correctAnswerText, topic };
  });

  const answers: Record<string, string | number> = {};
  if (body?.answers && typeof body.answers === 'object' && !Array.isArray(body.answers)) {
    const entries = Object.entries(body.answers).slice(0, INPUT_LIMITS.ANALYZE_QUESTIONS_MAX_ITEMS);
    for (const [key, val] of entries) {
      const safeKey = sanitizeShortString(key, 64, '');
      if (!safeKey) continue;
      if (typeof val === 'number' && Number.isFinite(val)) {
        answers[safeKey] = val;
      } else if (typeof val === 'string') {
        answers[safeKey] = val.slice(0, INPUT_LIMITS.ANALYZE_ANSWER_TEXT_MAX_CHARS);
      }
    }
  }

  return {
    valid: true,
    value: {
      quizTitle,
      courseCode,
      difficulty,
      score,
      total,
      accuracy,
      timeTakenSeconds,
      weakTopics: normalizeTopicList(body?.weakTopics),
      strongTopics: normalizeTopicList(body?.strongTopics),
      questions,
      answers,
    },
  };
}
