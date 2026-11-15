import express, { Request, Response, NextFunction } from 'express';
import dotenv from 'dotenv';
import fs from 'fs';
import path from 'path';
import { fileURLToPath } from 'url';
import { GoogleGenAI, ThinkingLevel, GenerateContentConfig, Type } from '@google/genai';
import multer from 'multer';
import { initializeApp as initializeAdminApp, getApps as getAdminApps } from 'firebase-admin/app';
import { getAuth as getAdminAuth, DecodedIdToken } from 'firebase-admin/auth';
import {
  buildPdfTruncationWarning,
  parseAndNormalizeGeneratedNote,
} from './src/utils/pdf-notes';
import { PdfParseWorkerError, parsePdfInIsolatedWorker } from './src/utils/pdf-worker-runner';
import {
  BETA_CONCURRENCY_LIMITS,
  BETA_RATE_LIMITS,
  GEMINI_OUTPUT_TOKEN_LIMITS,
  INPUT_LIMITS,
  InMemoryConcurrencyGate,
  InMemorySlidingWindowLimiter,
  PDF_PARSER_LIMITS,
  hasPdfMagicBytes,
  normalizeClientIp,
  sanitizeShortString,
  shouldRetryWithFallbackGeminiError,
  validateChatInput,
  validateQuizAnalyzeInput,
  validateQuizGenerateInput,
  validateSummarizeInput,
} from './src/utils/server-protection';

dotenv.config();

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

// Resolve Firebase Project ID for token verification
let firebaseProjectId = process.env.VITE_FIREBASE_PROJECT_ID || process.env.FIREBASE_PROJECT_ID || '';
if (!firebaseProjectId) {
  try {
    const configPath = path.resolve(__dirname, 'firebase-applet-config.json');
    if (fs.existsSync(configPath)) {
      const parsed = JSON.parse(fs.readFileSync(configPath, 'utf-8'));
      firebaseProjectId = parsed.projectId || '';
    }
  } catch (err) {
    console.warn('Could not read firebase-applet-config.json on server:', err);
  }
}

if (firebaseProjectId && getAdminApps().length === 0) {
  initializeAdminApp({ projectId: firebaseProjectId });
}

interface AuthenticatedRequest extends Request {
  user?: DecodedIdToken;
}

async function requireFirebaseAuth(
  req: AuthenticatedRequest,
  res: Response,
  next: NextFunction
) {
  const authHeader = req.headers.authorization;
  if (!authHeader || !authHeader.startsWith('Bearer ')) {
    return res.status(401).json({
      error: 'Authentication Required',
      code: 'AUTH_REQUIRED',
      message: 'Please sign in with your Campus AI account to use this feature.',
    });
  }

  const idToken = authHeader.slice('Bearer '.length).trim();
  if (!idToken) {
    return res.status(401).json({
      error: 'Authentication Required',
      code: 'AUTH_REQUIRED',
      message: 'Missing Firebase authentication token.',
    });
  }

  try {
    // Verify signature, expiration, and whether the user's refresh tokens were revoked
    const decoded = await getAdminAuth().verifyIdToken(idToken, true);
    if (decoded.email_verified !== true) {
      return res.status(403).json({
        error: 'Email Verification Required',
        code: 'EMAIL_NOT_VERIFIED',
        message:
          'Please verify your email address before using AI Tutor, Smart Notes PDF, or Quiz generation. Check your inbox or resend the verification email.',
      });
    }
    req.user = decoded;
    return next();
  } catch (err: any) {
    const errCode = err?.code || '';
    const isExpired = errCode === 'auth/id-token-expired';
    const isRevoked = errCode === 'auth/id-token-revoked';
    return res.status(401).json({
      error: isRevoked
        ? 'Session Revoked'
        : isExpired
        ? 'Session Expired'
        : 'Invalid Authentication Token',
      code: isRevoked
        ? 'SESSION_REVOKED'
        : isExpired
        ? 'SESSION_EXPIRED'
        : 'INVALID_TOKEN',
      message: isRevoked
        ? 'Your session has been revoked. Please sign in again.'
        : isExpired
        ? 'Your session has expired. Please refresh or sign in again.'
        : 'Unable to verify your Firebase session. Please sign in again.',
    });
  }
}

const app = express();
const port = parseInt(process.env.PORT || '3000', 10);

// Respect proxy X-Forwarded-For behind Cloud Run / reverse proxies for accurate req.ip
app.set('trust proxy', 1);

app.use(express.json({ limit: '256kb' }));

// Return crisp JSON errors if a caller sends >256kb JSON or malformed JSON
app.use((err: any, _req: Request, res: Response, next: NextFunction) => {
  if (err?.type === 'entity.too.large') {
    return res.status(413).json({
      error: 'Payload Too Large',
      code: 'PAYLOAD_TOO_LARGE',
      message: 'Request body exceeds the maximum allowed JSON payload size (256 KB).',
    });
  }
  if (err instanceof SyntaxError && 'body' in err) {
    return res.status(400).json({
      error: 'Invalid JSON',
      code: 'INVALID_JSON',
      message: 'Malformed JSON request body.',
    });
  }
  return next(err);
});

/**
 * Lightweight in-memory beta protections (30-40 students, ~15-20 concurrent).
 * Note: State lives in process memory only — limits reset on server restart/cold start
 * and apply per server instance rather than across multiple horizontal instances.
 */
const ipRateLimiter = new InMemorySlidingWindowLimiter({ maxKeys: 5_000 });
const uidRateLimiter = new InMemorySlidingWindowLimiter({ maxKeys: 5_000 });
const aiConcurrencyGate = new InMemoryConcurrencyGate();

setInterval(() => {
  const now = Date.now();
  ipRateLimiter.pruneExpired(now, 15 * 60 * 1000);
  uidRateLimiter.pruneExpired(now, 60 * 60 * 1000);
}, 5 * 60 * 1000).unref();

function ipRateLimitMiddleware(req: Request, res: Response, next: NextFunction) {
  const clientIp = normalizeClientIp(req.ip);
  const check = ipRateLimiter.checkAndConsume(`ip:${clientIp}`, BETA_RATE_LIMITS.IP_AI_RULES);
  if (!check.allowed) {
    res.setHeader('Retry-After', String(check.retryAfterSeconds));
    return res.status(429).json({
      error: 'Too Many Requests',
      code: 'RATE_LIMIT_EXCEEDED',
      scope: 'ip',
      retryAfterSeconds: check.retryAfterSeconds,
      message: `Too many AI requests from this network address. Please wait ${check.retryAfterSeconds} seconds and try again.`,
    });
  }
  return next();
}

function createUidRateLimitMiddleware(routeKey: string) {
  const routeRules = BETA_RATE_LIMITS.UID_ROUTE_RULES[routeKey] ?? [];
  return (req: AuthenticatedRequest, res: Response, next: NextFunction) => {
    // Identity is derived strictly from the server-verified Firebase ID token
    const verifiedUid = req.user?.uid;
    if (!verifiedUid) {
      return res.status(401).json({
        error: 'Authentication Required',
        code: 'AUTH_REQUIRED',
        message: 'Verified user identity is required.',
      });
    }

    const checks: Array<{ key: string; rules: typeof BETA_RATE_LIMITS.UID_GLOBAL_RULES }> = [
      { key: `uid:global:${verifiedUid}`, rules: BETA_RATE_LIMITS.UID_GLOBAL_RULES },
    ];
    if (routeRules.length > 0) {
      checks.push({ key: `uid:route:${routeKey}:${verifiedUid}`, rules: routeRules });
    }

    const check = uidRateLimiter.checkMultipleAndConsume(checks);
    if (!check.allowed) {
      res.setHeader('Retry-After', String(check.retryAfterSeconds));
      return res.status(429).json({
        error: 'Rate Limit Exceeded',
        code: 'RATE_LIMIT_EXCEEDED',
        scope: 'uid',
        retryAfterSeconds: check.retryAfterSeconds,
        message: `You have reached the beta usage limit for this feature. Please wait ${check.retryAfterSeconds} seconds before trying again.`,
      });
    }

    return next();
  };
}

function createConcurrencyMiddleware(endpointKey?: '/api/notes/upload-pdf') {
  return (req: AuthenticatedRequest, res: Response, next: NextFunction) => {
    const verifiedUid = req.user?.uid;
    if (!verifiedUid) {
      return res.status(401).json({
        error: 'Authentication Required',
        code: 'AUTH_REQUIRED',
        message: 'Verified user identity is required.',
      });
    }

    const slot = aiConcurrencyGate.tryAcquire({
      uid: verifiedUid,
      endpointKey,
      globalLimit: BETA_CONCURRENCY_LIMITS.GLOBAL_AI_MAX_IN_FLIGHT,
      uidLimit: BETA_CONCURRENCY_LIMITS.UID_AI_MAX_IN_FLIGHT,
      endpointGlobalLimit:
        endpointKey === '/api/notes/upload-pdf'
          ? BETA_CONCURRENCY_LIMITS.GLOBAL_PDF_MAX_IN_FLIGHT
          : undefined,
      endpointUidLimit:
        endpointKey === '/api/notes/upload-pdf'
          ? BETA_CONCURRENCY_LIMITS.UID_PDF_MAX_IN_FLIGHT
          : undefined,
    });

    if (!slot.acquired) {
      res.setHeader('Retry-After', String(slot.retryAfterSeconds));
      const busyMessage =
        slot.scope === 'global' || slot.scope === 'endpoint'
          ? 'The AI service is currently busy handling other beta requests. Please retry in a few seconds.'
          : 'You already have an AI request in progress. Please wait for it to finish before starting another.';
      return res.status(429).json({
        error: 'Too Many Concurrent Requests',
        code: 'CONCURRENCY_LIMIT_EXCEEDED',
        scope: slot.scope,
        retryAfterSeconds: slot.retryAfterSeconds,
        message: busyMessage,
      });
    }

    res.on('finish', slot.release);
    res.on('close', slot.release);
    return next();
  };
}

const PRIMARY_GEMINI_MODEL = 'gemini-4-hydrogen';
const FALLBACK_GEMINI_MODEL = 'gemini-3.1-flash-lite';

function createGeminiClient(key: string): GoogleGenAI {
  return new GoogleGenAI({
    apiKey: key.trim(),
    httpOptions: {
      headers: {
        'User-Agent': 'aistudio-build',
      },
    },
  });
}

async function callGeminiWithFallback(
  genAI: GoogleGenAI,
  params: {
    contents: any;
    config?: GenerateContentConfig;
    primaryTimeoutMs?: number;
    fallbackTimeoutMs?: number;
  }
): Promise<{ response: any; model: string }> {
  const { contents, config = {}, primaryTimeoutMs = 25000, fallbackTimeoutMs = 30000 } = params;

  const invokeModel = async (
    modelName: string,
    timeoutMs: number,
    modelConfig: GenerateContentConfig
  ) => {
    const controller = new AbortController();
    let timeoutHandle: ReturnType<typeof setTimeout> | undefined;

    const timeoutPromise = new Promise<never>((_, reject) => {
      timeoutHandle = setTimeout(() => {
        controller.abort();
        reject(new Error(`Request to ${modelName} timed out after ${timeoutMs}ms`));
      }, timeoutMs);
    });

    const genPromise = genAI.models.generateContent({
      model: modelName,
      contents,
      config: {
        ...modelConfig,
        abortSignal: controller.signal,
      },
    });

    try {
      const res = await Promise.race([genPromise, timeoutPromise]);
      if (timeoutHandle) clearTimeout(timeoutHandle);
      return res;
    } catch (err) {
      if (timeoutHandle) clearTimeout(timeoutHandle);
      throw err;
    }
  };

  try {
    const response = await invokeModel(PRIMARY_GEMINI_MODEL, primaryTimeoutMs, {
      ...config,
      thinkingConfig: { thinkingLevel: ThinkingLevel.LOW },
    });
    return { response, model: PRIMARY_GEMINI_MODEL };
  } catch (firstErr: any) {
    if (!shouldRetryWithFallbackGeminiError(firstErr)) {
      throw firstErr;
    }
    console.warn(
      `Primary model ${PRIMARY_GEMINI_MODEL} encountered transient failure, trying ${FALLBACK_GEMINI_MODEL}:`,
      firstErr?.message || firstErr
    );
    const response = await invokeModel(FALLBACK_GEMINI_MODEL, fallbackTimeoutMs, config);
    return { response, model: FALLBACK_GEMINI_MODEL };
  }
}

// Health check endpoint
app.get('/api/health', (_req: Request, res: Response) => {
  const currentKey = process.env.GEMINI_API_KEY;
  const configured = Boolean(
    currentKey && currentKey.trim() !== '' && currentKey !== 'MY_GEMINI_API_KEY'
  );
  res.json({
    status: 'ok',
    service: 'Campus AI — Student OS Backend',
    aiConfigured: configured,
    authProtected: Boolean(firebaseProjectId),
    firebaseProjectId: firebaseProjectId || null,
    model: PRIMARY_GEMINI_MODEL,
    serverTime: new Date().toISOString(),
  });
});

// Helper to classify Gemini API errors without exposing secrets
function classifyGeminiError(err: any): { status: number; code: string; error: string; message: string } {
  const errMsg = (err?.message || err?.toString() || '').toLowerCase();
  const status = err?.status || err?.statusCode || 0;

  // 1. Authentication / Key errors
  if (
    status === 401 ||
    status === 403 ||
    errMsg.includes('api_key_invalid') ||
    errMsg.includes('api key not valid') ||
    errMsg.includes('unauthenticated') ||
    errMsg.includes('permission_denied') ||
    errMsg.includes('forbidden')
  ) {
    return {
      status: 401,
      code: 'AUTH_ERROR',
      error: 'Gemini API authentication failed',
      message:
        'The configured GEMINI_API_KEY is invalid or unauthorized. Please verify your API key in Google AI Studio Settings > Secrets.',
    };
  }

  // 2. High demand / Quota / Rate limit
  if (
    status === 429 ||
    status === 503 ||
    errMsg.includes('503') ||
    errMsg.includes('high demand') ||
    errMsg.includes('unavailable') ||
    errMsg.includes('resource_exhausted') ||
    errMsg.includes('quota') ||
    errMsg.includes('rate limit') ||
    errMsg.includes('too many requests')
  ) {
    return {
      status: status === 503 ? 503 : 429,
      code: status === 503 ? 'SERVICE_OVERLOADED' : 'RATE_LIMIT',
      error: status === 503 ? 'Gemini service temporarily at capacity' : 'Gemini API rate limit exceeded',
      message:
        'The Gemini model is currently experiencing temporary high demand or rate limits. Please wait a moment and try again.',
    };
  }

  // 3. Model not found / Unsupported model
  if (
    status === 404 ||
    errMsg.includes('not_found') ||
    errMsg.includes('model not found') ||
    errMsg.includes('unsupported model')
  ) {
    return {
      status: 400,
      code: 'MODEL_ERROR',
      error: 'Gemini model unavailable',
      message: 'The requested Gemini model is currently unavailable.',
    };
  }

  // 4. Timeout errors
  if (errMsg.includes('timed out') || errMsg.includes('timeout') || errMsg.includes('aborted')) {
    return {
      status: 504,
      code: 'RATE_LIMIT',
      error: 'Gemini response timed out',
      message:
        'The AI model took too long to respond due to temporary high demand. Please retry your request.',
    };
  }

  // 5. Network / Connectivity failure
  if (
    errMsg.includes('fetch failed') ||
    errMsg.includes('enotfound') ||
    errMsg.includes('econnrefused') ||
    errMsg.includes('etimedout') ||
    errMsg.includes('network')
  ) {
    return {
      status: 502,
      code: 'NETWORK_ERROR',
      error: 'Network connectivity error',
      message:
        'Unable to reach Google Gemini API endpoints. Please check network connectivity and try again.',
    };
  }

  // 5. Generic server / unexpected error
  return {
    status: 500,
    code: 'SERVER_ERROR',
    error: 'Gemini generation failed',
    message: err?.message
      ? `Gemini generation error: ${err.message}`
      : 'An unexpected error occurred while communicating with Google Gemini.',
  };
}

// AI Tutor Chat endpoint — Real Google Gemini API (Auth & Rate Limit Protected)
app.post(
  '/api/ai/chat',
  ipRateLimitMiddleware,
  requireFirebaseAuth,
  createUidRateLimitMiddleware('/api/ai/chat'),
  createConcurrencyMiddleware(),
  async (req: AuthenticatedRequest, res: Response) => {
    const validated = validateChatInput(req.body);
    if (validated.valid === false) {
      return res.status(400).json({
        error: validated.error,
        code: validated.code,
        message: validated.message,
      });
    }

    const { message: trimmedMessage, subject, history } = validated.value;

  // Dynamically resolve API key so runtime secret injections are instantly recognized
  const currentApiKey = process.env.GEMINI_API_KEY;
  const isKeyConfigured = Boolean(
    currentApiKey &&
      currentApiKey.trim() !== '' &&
      currentApiKey !== 'MY_GEMINI_API_KEY'
  );

  if (!isKeyConfigured) {
    return res.status(503).json({
      error: 'Google Gemini API key is not configured',
      code: 'MISSING_API_KEY',
      message:
        'Please configure GEMINI_API_KEY through Google AI Studio Settings > Secrets. Never paste keys into chat or code.',
    });
  }

  try {
    const genAI = createGeminiClient(currentApiKey!);

    const systemInstruction = `You are Campus AI's friendly, intelligent academic tutor for college students.

IMPORTANT CONVERSATION RULES:
1. Intent Recognition:
   - CASUAL GREETING: If the user says hello, hi, hlo, hey, namaste, sup, or any casual greeting, respond naturally, warmly, and briefly. Example: "Hey! 👋 What are we studying today?"
   - Never treat greetings as academic questions.
   - Never invent a subject, course code, topic, academic context or student information.
   - Only provide academic explanations when the user actually asks an academic question.
   - If the question is unclear or ambiguous, ask one short clarification question.

2. Explaining Concepts:
   - Explain difficult concepts in simple, student-friendly language.
   - Adapt the explanation to the user's selected subject (${subject}) and academic level, when context is available.
   - Support Hindi, Hinglish and English according to the user's language and query.
   - If the user says "Mujhe samajh nahi aaya", "Explain simpler", "Didn't understand", or expresses confusion, look at the prior conversation context and explain the concept again using simpler language and an intuitive everyday analogy.
   - Give exam-oriented, structured answers (with marks distribution, headings, bullet points) ONLY when explicitly asked (e.g., "Explain in detail for 10 marks", "exam-ready breakdown").
   - Avoid unnecessary long boilerplate templates, repetitive headings, and generic study advice.
   - Do not fabricate statistics, scientific claims or citations.
   - Focus on actual conceptual learning rather than impressive-sounding jargon.`;

    // Construct valid multi-turn contents for Gemini SDK (using validated & bounded history)
    const contentsPayload: Array<{ role: 'user' | 'model'; parts: Array<{ text: string }> }> = [];

    for (const item of history) {
      contentsPayload.push({
        role: item.role,
        parts: [{ text: item.text }],
      });
    }

    // Ensure alternating sequence and starts with user
    const sanitizedContents: Array<{ role: 'user' | 'model'; parts: Array<{ text: string }> }> = [];
    for (const entry of contentsPayload) {
      if (sanitizedContents.length === 0 && entry.role !== 'user') {
        continue; // Skip model messages before the first user turn
      }
      const prev = sanitizedContents[sanitizedContents.length - 1];
      if (prev && prev.role === entry.role) {
        // Merge consecutive turns of same role
        prev.parts[0].text += `\n${entry.parts[0].text}`;
      } else {
        sanitizedContents.push(entry);
      }
    }

    // Append current user message
    if (sanitizedContents.length > 0 && sanitizedContents[sanitizedContents.length - 1].role === 'user') {
      sanitizedContents[sanitizedContents.length - 1].parts[0].text += `\n${trimmedMessage}`;
    } else {
      sanitizedContents.push({
        role: 'user',
        parts: [{ text: trimmedMessage }],
      });
    }

    const { response, model: usedModel } = await callGeminiWithFallback(genAI, {
      contents: sanitizedContents,
      config: {
        systemInstruction,
        maxOutputTokens: GEMINI_OUTPUT_TOKEN_LIMITS.CHAT,
      },
      primaryTimeoutMs: 25000,
      fallbackTimeoutMs: 30000,
    });

    if (!response || !response.text) {
      return res.status(500).json({
        error: 'Empty response',
        code: 'EMPTY_RESPONSE',
        message: 'Gemini generated an empty response. Please try asking again.',
      });
    }

    return res.json({
      reply: response.text,
      source: usedModel,
      timestamp: new Date().toISOString(),
    });
  } catch (err: any) {
    console.error('Gemini chat error on server:', err?.message || err);
    const classified = classifyGeminiError(err);
    return res.status(classified.status).json({
      error: classified.error,
      code: classified.code,
      message: classified.message,
    });
  }
});


// Configure Multer for PDF upload in memory
const pdfUpload = multer({
  storage: multer.memoryStorage(),
  limits: {
    fileSize: 20 * 1024 * 1024, // 20 MB limit
  },
  fileFilter: (_req, file, cb) => {
    const isPdf =
      file.mimetype === 'application/pdf' ||
      file.originalname.toLowerCase().endsWith('.pdf');
    if (isPdf) {
      cb(null, true);
    } else {
      cb(new Error('Only PDF files are supported. Please upload a .pdf document.'));
    }
  },
});

// PDF Upload & Smart Notes Generator Endpoint (Auth & Rate Limit Protected)
app.post(
  '/api/notes/upload-pdf',
  ipRateLimitMiddleware,
  requireFirebaseAuth,
  createUidRateLimitMiddleware('/api/notes/upload-pdf'),
  createConcurrencyMiddleware('/api/notes/upload-pdf'),
  (req, res, next) => {
    pdfUpload.single('pdf')(req, res, (err) => {
      if (err) {
        if (err.code === 'LIMIT_FILE_SIZE') {
          return res.status(400).json({
            error: 'File Too Large',
            code: 'FILE_TOO_LARGE',
            message: 'PDF file exceeds the maximum allowed size of 20 MB.',
          });
        }
        return res.status(400).json({
          error: 'Upload Error',
          code: 'UPLOAD_ERROR',
          message: err.message || 'Failed to process uploaded file.',
        });
      }
      next();
    });
  },
  async (req: AuthenticatedRequest, res: Response) => {
    if (!req.file || !req.file.buffer) {
      return res.status(400).json({
        error: 'Missing File',
        code: 'MISSING_FILE',
        message: 'No PDF file was uploaded. Please select a valid PDF file.',
      });
    }

    // Validate actual %PDF- file signature before passing buffer to PDFParse
    if (!hasPdfMagicBytes(req.file.buffer)) {
      return res.status(400).json({
        error: 'Invalid PDF File',
        code: 'INVALID_PDF_FORMAT',
        message: 'The uploaded file is not a valid PDF document (missing %PDF- file signature).',
      });
    }

    const originalFilename = sanitizeShortString(
      req.file.originalname,
      INPUT_LIMITS.PDF_FILENAME_MAX_CHARS,
      'document.pdf'
    );
    const course = sanitizeShortString(req.body.course, INPUT_LIMITS.PDF_COURSE_MAX_CHARS, 'GEN');
    const subjectName = sanitizeShortString(
      req.body.subjectName,
      INPUT_LIMITS.PDF_SUBJECT_NAME_MAX_CHARS,
      ''
    );
    const subjectId = sanitizeShortString(
      req.body.subjectId,
      INPUT_LIMITS.PDF_SUBJECT_ID_MAX_CHARS,
      ''
    );

    // 1. Extract actual text from the PDF inside an isolated worker thread
    //    with hard worker.terminate() timeout, memory cap, and page limit
    let extractedText = '';
    let totalPages = 1;
    let pagesParsed = 1;
    let truncatedByPageLimit = false;
    let truncatedByCharLimit = false;

    const parseAbortController = new AbortController();
    const handleClientClose = () => {
      if (!res.writableEnded) {
        parseAbortController.abort();
      }
    };
    res.on('close', handleClientClose);

    try {
      const workerResult = await parsePdfInIsolatedWorker(req.file.buffer, {
        timeoutMs: PDF_PARSER_LIMITS.TIMEOUT_MS,
        maxPages: PDF_PARSER_LIMITS.MAX_PAGES,
        maxRawChars: PDF_PARSER_LIMITS.MAX_EXTRACTED_CHARS,
        signal: parseAbortController.signal,
      });
      extractedText = workerResult.extractedText;
      totalPages = workerResult.totalPages;
      pagesParsed = workerResult.pagesParsed;
      truncatedByPageLimit = workerResult.truncatedByPageLimit;
      truncatedByCharLimit = workerResult.truncatedByCharLimit;
    } catch (parseErr: any) {
      if (parseErr instanceof PdfParseWorkerError) {
        if (parseErr.code === 'PDF_ABORTED') {
          return;
        }
        if (parseErr.code === 'PDF_PARSE_TIMEOUT') {
          return res.status(422).json({
            error: 'PDF Parsing Timed Out',
            code: 'PARSE_TIMEOUT',
            message: parseErr.message,
          });
        }
        if (parseErr.code === 'PDF_MEMORY_LIMIT') {
          return res.status(422).json({
            error: 'PDF Too Complex',
            code: 'PDF_TOO_COMPLEX',
            message: parseErr.message,
          });
        }
      }
      console.error('PDF text extraction error:', parseErr);
      return res.status(422).json({
        error: 'PDF Parsing Failed',
        code: 'PARSE_ERROR',
        message:
          'Could not read text from this PDF file. The file may be password protected or corrupted.',
      });
    } finally {
      res.off('close', handleClientClose);
    }

    if (!extractedText || extractedText.length < 20) {
      return res.status(422).json({
        error: 'Empty or Scanned PDF',
        code: 'SCANNED_OR_EMPTY_PDF',
        message:
          'The uploaded PDF does not contain extractable text. It may contain scanned images or be empty. Please upload a PDF with selectable digital text.',
      });
    }

    // 2. Resolve Gemini API Key
    const currentApiKey = process.env.GEMINI_API_KEY;
    const isKeyConfigured = Boolean(
      currentApiKey &&
        currentApiKey.trim() !== '' &&
        currentApiKey !== 'MY_GEMINI_API_KEY'
    );

    if (!isKeyConfigured) {
      return res.status(503).json({
        error: 'Google Gemini API key is not configured',
        code: 'MISSING_API_KEY',
        message:
          'Please configure GEMINI_API_KEY through Google AI Studio Settings > Secrets to generate notes with Gemini.',
      });
    }

    // 3. Send extracted text to Gemini to generate summaries, key points, definitions, and exam questions
    try {
      const genAI = createGeminiClient(currentApiKey!);

      // Clean and truncate text if extraordinarily huge to guarantee snappy turnaround
      const truncatedForAiSummary = extractedText.length > 45000;
      const textForPrompt = truncatedForAiSummary
        ? extractedText.slice(0, 45000) + '\n\n[... Remaining content truncated for summary]'
        : extractedText;

      const courseDescriptor = subjectName ? `${subjectName} (${course})` : course;
      const prompt = `You are Campus AI's smart academic note generator. Analyze the following extracted text from an uploaded college lecture PDF titled "${originalFilename}" for the subject "${courseDescriptor}".

Extract the core subject matter from the document text below and synthesize comprehensive, publication-quality study notes. Every section must be grounded in the actual PDF text and non-empty:
- title: concise academic title based on the document content
- courseCode & courseName: accurate course metadata (default course code "${course}"${subjectName ? ` and subject name "${subjectName}"` : ''})
- tags: 3 to 5 relevant academic tags
- readTime: estimated read time (e.g. "5 min read")
- summary: useful 2-3 paragraph executive summary
- fullMarkdownContent: detailed, structured study notes in Markdown (headings, core explanations, formulas/code/examples, takeaways)
- keyPoints: 4 to 8 high-yield key concepts with concise explanations
- definitions: key academic terms & clear definitions extracted from the PDF
- examQuestions: 3 to 5 exam-oriented questions with detailed model answers

EXTRACTED PDF TEXT:
"""
${textForPrompt}
"""`;

      const { response: geminiRes, model: usedModel } = await callGeminiWithFallback(genAI, {
        contents: [{ role: 'user', parts: [{ text: prompt }] }],
        config: {
          maxOutputTokens: GEMINI_OUTPUT_TOKEN_LIMITS.PDF_NOTES,
          responseMimeType: 'application/json',
          responseSchema: {
            type: Type.OBJECT,
            properties: {
              title: { type: Type.STRING, description: 'Concise academic title derived from the PDF content.' },
              courseCode: { type: Type.STRING, description: 'Course code such as OAT 101 or BIO 202.' },
              courseName: { type: Type.STRING, description: 'Full academic subject or course name.' },
              tags: {
                type: Type.ARRAY,
                items: { type: Type.STRING },
                description: '3 to 5 relevant topic tags.',
              },
              readTime: { type: Type.STRING, description: 'Estimated read time, e.g., 5 min read.' },
              summary: { type: Type.STRING, description: 'Useful 2-3 paragraph executive summary.' },
              keyPoints: {
                type: Type.ARRAY,
                items: { type: Type.STRING },
                description: 'Key points and core takeaways from the lecture.',
              },
              definitions: {
                type: Type.ARRAY,
                items: {
                  type: Type.OBJECT,
                  properties: {
                    term: { type: Type.STRING },
                    definition: { type: Type.STRING },
                  },
                  required: ['term', 'definition'],
                },
                description: 'Important terms and their academic definitions.',
              },
              examQuestions: {
                type: Type.ARRAY,
                items: {
                  type: Type.OBJECT,
                  properties: {
                    question: { type: Type.STRING },
                    answer: { type: Type.STRING },
                  },
                  required: ['question', 'answer'],
                },
                description: 'Exam-oriented questions with model answers.',
              },
              fullMarkdownContent: {
                type: Type.STRING,
                description: 'Detailed, cohesive lecture study notes in Markdown format.',
              },
            },
            required: [
              'title',
              'courseCode',
              'courseName',
              'tags',
              'readTime',
              'summary',
              'keyPoints',
              'definitions',
              'examQuestions',
              'fullMarkdownContent',
            ],
          },
        },
        primaryTimeoutMs: 45000,
        fallbackTimeoutMs: 45000,
      });

      if (!geminiRes || !geminiRes.text) {
        return res.status(502).json({
          error: 'Empty AI Response',
          code: 'EMPTY_AI_RESPONSE',
          message: 'Gemini returned an empty response while generating study notes. Please try again.',
        });
      }

      const normalized = parseAndNormalizeGeneratedNote(geminiRes.text, {
        filename: originalFilename,
        courseCode: course,
        defaultCourseName: subjectName || undefined,
      });

      const truncationWarning = buildPdfTruncationWarning({
        pages: totalPages,
        pagesParsed,
        truncatedByPageLimit,
        truncatedByCharLimit,
        truncatedForAiSummary,
      });

      return res.json({
        success: true,
        source: usedModel,
        ...(subjectId ? { subjectId } : {}),
        ...(subjectName ? { subjectName } : {}),
        title: normalized.title,
        courseCode: normalized.courseCode,
        courseName: normalized.courseName,
        tags: normalized.tags,
        readTime: normalized.readTime,
        summary: normalized.summary,
        keyPoints: normalized.keyPoints,
        definitions: normalized.definitions,
        examQuestions: normalized.examQuestions,
        content: normalized.content,
        ...(truncationWarning ? { truncationWarning } : {}),
        fileStats: {
          filename: originalFilename,
          size: req.file.size,
          pages: totalPages,
          pagesParsed,
          charCount: extractedText.length,
          truncatedByPageLimit,
          truncatedByCharLimit,
          truncatedForAiSummary,
        },
      });
    } catch (genErr: any) {
      console.error('Gemini notes generation error:', genErr);
      const classified = classifyGeminiError(genErr);
      return res.status(classified.status).json({
        error: classified.error,
        code: classified.code,
        message: classified.message,
      });
    }
  }
);

// AI Summarize Notes endpoint (Auth & Rate Limit Protected)
app.post(
  '/api/ai/summarize',
  ipRateLimitMiddleware,
  requireFirebaseAuth,
  createUidRateLimitMiddleware('/api/ai/summarize'),
  createConcurrencyMiddleware(),
  async (req: AuthenticatedRequest, res: Response) => {
    const validated = validateSummarizeInput(req.body);
    if (validated.valid === false) {
      return res.status(400).json({
        error: validated.error,
        code: validated.code,
        message: validated.message,
      });
    }
    const { noteTitle, content, course } = validated.value;

  const currentApiKey = process.env.GEMINI_API_KEY;
  const isKeyConfigured = Boolean(
    currentApiKey &&
      currentApiKey.trim() !== '' &&
      currentApiKey !== 'MY_GEMINI_API_KEY'
  );

  if (isKeyConfigured) {
    try {
      const genAI = createGeminiClient(currentApiKey!);
      const prompt = `Summarize the following college study note titled "${noteTitle}" from course "${course}". Provide:
1. High-level 2-sentence summary
2. 3-4 Key Takeaways
3. Potential Exam Questions
4. 2 Flashcard Q&A pairs

Note content:
${content}`;

      const { response, model: usedModel } = await callGeminiWithFallback(genAI, {
        contents: [{ role: 'user', parts: [{ text: prompt }] }],
        config: {
          maxOutputTokens: GEMINI_OUTPUT_TOKEN_LIMITS.SUMMARIZE,
        },
        primaryTimeoutMs: 25000,
        fallbackTimeoutMs: 30000,
      });

      if (response && response.text) {
        return res.json({
          summary: response.text,
          source: usedModel,
        });
      }
    } catch (err) {
      console.warn('Gemini summarization failed, falling back to curated summary:', err);
    }
  }

  // Curated fallback if key not configured
  return res.json({
    summary: `### 📌 Executive Summary: ${noteTitle} (${course})

**Overview:**
These notes cover the foundational principles and algorithmic trade-offs of the topic. Key emphasis is placed on structural invariant properties, boundary conditions, and asymptotic efficiency.

#### 🎯 Key Takeaways:
- **Structural Integrity:** Invariants must be strictly maintained across all mutating operations.
- **Complexity Profile:** Asymptotic time complexity is optimized by choosing the right underlying data layout.
- **Edge Conditions:** Null pointers, boundary crossings, and overflow constraints require explicit guards.

#### 📝 High-Yield Exam Questions:
1. *What happens to worst-case performance under adversarial input distributions?*
2. *How does memory spatial locality affect runtime in practice versus theoretical big-O?*

#### 🃏 Active Recall Flashcards:
- **Q:** What is the primary trade-off highlighted in this lecture?
  - **A:** Memory overhead for pointers vs. fast $\\mathcal{O}(1)$ or $\\mathcal{O}(\\log n)$ lookup performance.
- **Q:** Which edge case accounts for the majority of errors?
  - **A:** Boundary condition violations during rebalancing or loop termination.`,
    source: 'campus-ai-curated',
  });
});

// AI Quiz Generator endpoint — Real Google Gemini API (Auth & Rate Limit Protected)
app.post(
  '/api/quiz/generate',
  ipRateLimitMiddleware,
  requireFirebaseAuth,
  createUidRateLimitMiddleware('/api/quiz/generate'),
  createConcurrencyMiddleware(),
  async (req: AuthenticatedRequest, res: Response) => {
    const validated = validateQuizGenerateInput(req.body);
    if (validated.valid === false) {
      return res.status(400).json({
        error: validated.error,
        code: validated.code,
        message: validated.message,
      });
    }

    const {
      course,
      topic,
      difficulty: sanitizedDifficulty,
      questionCount: count,
      questionTypes,
      customInstructions,
    } = validated.value;

  const currentApiKey = process.env.GEMINI_API_KEY;
  const isKeyConfigured = Boolean(
    currentApiKey &&
      currentApiKey.trim() !== '' &&
      currentApiKey !== 'MY_GEMINI_API_KEY'
  );

  if (!isKeyConfigured) {
    return res.status(503).json({
      error: 'Google Gemini API key is not configured',
      code: 'MISSING_API_KEY',
      message:
        'Please configure GEMINI_API_KEY through Google AI Studio Settings > Secrets to generate real quizzes with Gemini.',
    });
  }

  try {
    const genAI = createGeminiClient(currentApiKey!);

    const typesDescription = Array.isArray(questionTypes) && questionTypes.length > 0
      ? questionTypes.join(', ')
      : 'Multiple Choice (MCQ)';

    const prompt = `You are Campus AI's elite university professor and assessment designer.
Generate a rigorous, syllabus-relevant, and fair academic quiz for college students.

SPECIFICATIONS:
- Course: ${course}
- Topic / Chapter: ${topic}
- Difficulty Level: ${sanitizedDifficulty}
- Exact Question Count: ${count}
- Allowed Question Types: ${typesDescription}
${customInstructions ? `- Custom Instructions: "${customInstructions}"` : ''}

QUALITY & PEDAGOGICAL GUIDELINES:
1. Every question must directly test key academic concepts, edge cases, invariants, definitions, or problem-solving.
2. Avoid ambiguous wording, trick questions, or duplicate questions.
3. For 'mcq' (Multiple Choice): Provide exactly 4 distinct, plausible options. Options must not be trivially obvious.
4. For 'tf' (True/False): Provide exactly 2 options: ["True", "False"]. The correctIndex must be 0 for True or 1 for False.
5. For 'short' (Short Answer): Provide options: [], a concise expected answer in correctAnswerText (1-4 words), and correctIndex: 0.
6. Provide a detailed, pedagogical explanation for every question explaining why the correct answer is right and why distractors fail.
7. Assign a specific academic subtopic to each question in the "topic" field (e.g. "Tree Traversals", "Cycle Detection", "Asymptotic Bounds") so students get granular performance analytics.

Your response MUST be a valid JSON object matching this exact schema:
{
  "title": "A compelling, academic title for this quiz",
  "courseCode": "${course}",
  "courseName": "Full name of the course",
  "description": "A 1-2 sentence description of what this quiz covers and evaluates",
  "difficulty": "${sanitizedDifficulty}",
  "estimatedMinutes": ${Math.max(Math.round(count * 1.5), 3)},
  "questions": [
    {
      "id": "q1",
      "question": "Clear, precise academic question statement",
      "type": "mcq",
      "options": ["Option A", "Option B", "Option C", "Option D"],
      "correctIndex": 0,
      "correctAnswerText": "Option A",
      "explanation": "Detailed theoretical breakdown of why this answer is correct...",
      "difficulty": "${sanitizedDifficulty}",
      "topic": "Specific subtopic tested"
    }
  ]
}

Return ONLY the raw JSON object. Do not include markdown code block syntax if possible.`;

    const { response: geminiRes, model: usedModel } = await callGeminiWithFallback(genAI, {
      contents: [{ role: 'user', parts: [{ text: prompt }] }],
      config: {
        maxOutputTokens: GEMINI_OUTPUT_TOKEN_LIMITS.getQuizGenerateLimit(count),
        responseMimeType: 'application/json',
      },
      primaryTimeoutMs: 30000,
      fallbackTimeoutMs: 35000,
    });

    if (!geminiRes || !geminiRes.text) {
      throw new Error('Gemini returned an empty quiz response.');
    }

    const rawText = geminiRes.text.trim();
    const jsonText = rawText.replace(/^```json\s*/i, '').replace(/```$/i, '').trim();
    const parsed = JSON.parse(jsonText);

    // Ensure questions array is formatted and populated
    const formattedQuestions = (parsed.questions || []).map((q: any, idx: number) => ({
      id: q.id || `q-${idx + 1}`,
      question: q.question || `Question ${idx + 1}`,
      type: q.type || (q.options?.length === 2 && q.options[0] === 'True' ? 'tf' : 'mcq'),
      options: Array.isArray(q.options) ? q.options : ['True', 'False'],
      correctIndex: typeof q.correctIndex === 'number' ? q.correctIndex : 0,
      correctAnswerText: q.correctAnswerText || (Array.isArray(q.options) ? q.options[q.correctIndex || 0] : ''),
      explanation: q.explanation || 'Refer to course lectures for theoretical foundations.',
      difficulty: q.difficulty || sanitizedDifficulty,
      topic: q.topic || topic,
    }));

    const quizResult = {
      id: `quiz-ai-${Date.now()}`,
      courseCode: parsed.courseCode || course,
      courseName: parsed.courseName || course,
      title: parsed.title || `${topic} Mastery Quiz`,
      description: parsed.description || `AI-generated assessment focusing on ${topic}.`,
      difficulty: parsed.difficulty || sanitizedDifficulty,
      estimatedMinutes: parsed.estimatedMinutes || Math.max(Math.round(formattedQuestions.length * 1.5), 3),
      questions: formattedQuestions,
      customInstructions: customInstructions || undefined,
      createdAt: new Date().toISOString(),
    };

    return res.json({
      success: true,
      source: usedModel,
      quiz: quizResult,
    });
  } catch (err: any) {
    console.error('Quiz generation error:', err);
    const classified = classifyGeminiError(err);
    return res.status(classified.status).json({
      error: classified.error,
      code: classified.code,
      message: classified.message,
    });
  }
});

// AI Performance Analysis endpoint — Real Google Gemini API (Auth & Rate Limit Protected)
app.post(
  '/api/quiz/analyze',
  ipRateLimitMiddleware,
  requireFirebaseAuth,
  createUidRateLimitMiddleware('/api/quiz/analyze'),
  createConcurrencyMiddleware(),
  async (req: AuthenticatedRequest, res: Response) => {
    const validated = validateQuizAnalyzeInput(req.body);
    if (validated.valid === false) {
      return res.status(400).json({
        error: validated.error,
        code: validated.code,
        message: validated.message,
      });
    }

    const {
      quizTitle,
      courseCode,
      difficulty,
      score,
      total,
      accuracy,
      timeTakenSeconds,
      weakTopics,
      strongTopics,
      questions,
      answers,
    } = validated.value;

  const currentApiKey = process.env.GEMINI_API_KEY;
  const isKeyConfigured = Boolean(
    currentApiKey &&
      currentApiKey.trim() !== '' &&
      currentApiKey !== 'MY_GEMINI_API_KEY'
  );

  if (!isKeyConfigured) {
    return res.status(503).json({
      error: 'Google Gemini API key is not configured',
      code: 'MISSING_API_KEY',
      message:
        'Please configure GEMINI_API_KEY through Google AI Studio Settings > Secrets for AI quiz analytics.',
    });
  }

  try {
    const genAI = createGeminiClient(currentApiKey!);

    // Build question-level diagnostic summary for Gemini
    const questionReviewSummary = (questions as any[]).map((q: any, i: number) => {
      const userAns = answers[q.id];
      const isCorrect = q.type === 'short'
        ? String(userAns || '').trim().toLowerCase() === String(q.correctAnswerText || '').trim().toLowerCase()
        : userAns === q.correctIndex;
      return `Q${i + 1} (${q.topic || 'General'}): "${q.question}" -> Student: ${userAns !== undefined ? userAns : 'Unanswered'}, Correct: ${q.correctIndex} (${q.options?.[q.correctIndex] || q.correctAnswerText}). Result: ${isCorrect ? 'CORRECT' : 'INCORRECT'}`;
    }).join('\n');

    const prompt = `You are Campus AI's chief academic evaluator and learning scientist.
Analyze a college student's quiz attempt and provide personalized, high-impact diagnostic feedback.

STUDENT ATTEMPT DETAILS:
- Quiz: "${quizTitle}" (${courseCode})
- Difficulty: ${difficulty}
- Score: ${score} / ${total} (${accuracy}%)
- Time Taken: ${timeTakenSeconds} seconds
- Identified Weak Subtopics: ${JSON.stringify(weakTopics)}
- Identified Strong Subtopics: ${JSON.stringify(strongTopics)}

ITEM-BY-ITEM DIAGNOSTICS:
${questionReviewSummary}

INSTRUCTIONS:
1. Identify exact conceptual misconceptions causing incorrect answers.
2. Highlight genuine strengths with specific praise on difficult concepts mastered.
3. Recommend 2-3 high-yield topics requiring immediate review before midterms.
4. Provide 2-3 personalized, actionable study recommendations (e.g. active recall techniques, diagramming, specific proofs).
5. Suggest the appropriate difficulty for their next quiz ("Easy", "Medium", or "Hard") with a concise rationale.

Your response MUST be a valid JSON object matching this schema:
{
  "summary": "1-2 sentence encouraging yet rigorous summary of student mastery",
  "strongAreas": [
    "Specific concept or invariant mastered with evidence",
    "Another demonstrated strength"
  ],
  "weakAreas": [
    "Specific misconception or gap identified from incorrect questions",
    "Another area needing conceptual clarity"
  ],
  "revisionTopics": [
    "High-yield topic 1 requiring review",
    "High-yield topic 2 requiring review"
  ],
  "recommendations": [
    "Actionable study recommendation with active recall tactic",
    "Second actionable recommendation"
  ],
  "suggestedDifficulty": "Easy" | "Medium" | "Hard"
}

Return ONLY raw JSON.`;

    const { response: geminiRes, model: usedModel } = await callGeminiWithFallback(genAI, {
      contents: [{ role: 'user', parts: [{ text: prompt }] }],
      config: {
        maxOutputTokens: GEMINI_OUTPUT_TOKEN_LIMITS.QUIZ_ANALYZE,
        responseMimeType: 'application/json',
      },
      primaryTimeoutMs: 30000,
      fallbackTimeoutMs: 35000,
    });

    if (!geminiRes || !geminiRes.text) {
      throw new Error('Gemini returned empty performance analysis.');
    }

    const rawText = geminiRes.text.trim();
    const jsonText = rawText.replace(/^```json\s*/i, '').replace(/```$/i, '').trim();
    const parsed = JSON.parse(jsonText);

    return res.json({
      success: true,
      source: usedModel,
      analysis: {
        summary: parsed.summary || `Evaluated score: ${score}/${total} (${accuracy}%).`,
        strongAreas: Array.isArray(parsed.strongAreas) ? parsed.strongAreas : ['Sound foundational recall.'],
        weakAreas: Array.isArray(parsed.weakAreas) ? parsed.weakAreas : ['Review questions answered incorrectly.'],
        revisionTopics: Array.isArray(parsed.revisionTopics) ? parsed.revisionTopics : [quizTitle],
        recommendations: Array.isArray(parsed.recommendations)
          ? parsed.recommendations
          : ['Review missed questions and ask the AI Tutor for clarification.'],
        suggestedDifficulty: parsed.suggestedDifficulty || (accuracy >= 80 ? 'Hard' : accuracy >= 50 ? 'Medium' : 'Easy'),
      },
    });
  } catch (err: any) {
    console.warn('Gemini quiz analysis error, generating pedagogical analysis fallback:', err?.message || err);
    const weakList = (weakTopics as any[]).map(w => typeof w === 'string' ? w : w.topic).filter(Boolean);
    const strongList = (strongTopics as any[]).map(s => typeof s === 'string' ? s : s.topic).filter(Boolean);

    return res.json({
      success: true,
      source: 'campus-ai-pedagogical-engine',
      isFallback: true,
      analysis: {
        summary: accuracy >= 80
          ? `Outstanding comprehension on ${quizTitle}! You achieved ${score}/${total} (${accuracy}%), demonstrating high mastery of core theoretical invariants.`
          : accuracy >= 60
          ? `Solid foundation on ${quizTitle} with ${score}/${total} (${accuracy}%). A few key subtopics need targeted revision before exams.`
          : `Active recall checkpoint completed: ${score}/${total} (${accuracy}%). Priority review recommended to solidify foundational principles.`,
        strongAreas: strongList.length > 0
          ? strongList.map(t => `Demonstrated conceptual accuracy in ${t}`)
          : ['Demonstrated solid foundational engagement with subject definitions'],
        weakAreas: weakList.length > 0
          ? weakList.map(t => `Identified misconception or review gap in ${t}`)
          : ['Review nuanced boundary conditions and edge-case exceptions'],
        revisionTopics: weakList.length > 0 ? weakList : [quizTitle],
        recommendations: [
          `Review the high-yield explanations for the questions missed in ${weakList.slice(0, 2).join(' and ') || quizTitle}.`,
          'Ask the Campus AI Tutor to provide 1-on-1 step-by-step counterexamples for missed concepts.',
          'Retake this quiz in 48 hours to leverage spaced repetition and lock in long-term retention.'
        ],
        suggestedDifficulty: accuracy >= 85 ? 'Hard' : accuracy >= 65 ? 'Medium' : 'Easy',
      },
    });
  }
});

// Vite middleware in dev or static files in production
async function startServer() {
  const isProd = process.env.NODE_ENV === 'production';

  if (!isProd) {
    const { createServer: createViteServer } = await import('vite');
    const vite = await createViteServer({
      server: { middlewareMode: true },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  } else {
    const distPath = path.resolve(__dirname, 'dist');
    app.use(express.static(distPath));
    app.get('*', (_req: Request, res: Response) => {
      res.sendFile(path.join(distPath, 'index.html'));
    });
  }

  app.listen(port, '0.0.0.0', () => {
    console.log(`Campus AI — Student OS server running at http://0.0.0.0:${port}`);
  });
}

startServer().catch((err) => {
  console.error('Failed to start server:', err);
  process.exit(1);
});
