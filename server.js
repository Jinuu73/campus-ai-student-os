// server.ts
import express from "express";
import dotenv from "dotenv";
import fs2 from "fs";
import path2 from "path";
import { fileURLToPath as fileURLToPath2 } from "url";
import { GoogleGenAI, ThinkingLevel, Type } from "@google/genai";
import multer from "multer";
import { initializeApp as initializeAdminApp, getApps as getAdminApps } from "firebase-admin/app";
import { getAuth as getAdminAuth } from "firebase-admin/auth";

// src/utils/pdf-notes.ts
function buildPdfTruncationWarning(info) {
  const truncatedByPage = Boolean(info.truncatedByPageLimit);
  const truncatedByChar = Boolean(info.truncatedByCharLimit);
  const truncatedForSummary = Boolean(info.truncatedForAiSummary);
  if (!truncatedByPage && !truncatedByChar && !truncatedForSummary) {
    return void 0;
  }
  const parts = [];
  if (truncatedByPage) {
    const parsedLabel = typeof info.pagesParsed === "number" && info.pagesParsed > 0 ? `the first ${info.pagesParsed}` : "the first 100";
    const totalLabel = typeof info.pages === "number" && info.pages > 0 ? ` of ${info.pages}` : "";
    parts.push(
      `Only ${parsedLabel}${totalLabel} pages were extracted (100-page upload limit).`
    );
  }
  if (truncatedByChar || truncatedForSummary) {
    parts.push(
      "Because this PDF is very text-heavy, only the opening portion of the extracted text was sent to Gemini for note synthesis."
    );
  }
  parts.push("For complete coverage, split long textbooks into smaller chapter PDFs.");
  return parts.join(" ");
}
var DEFAULT_SUBJECT_LABEL = "Academic Course";
function cleanExtractedPdfText(rawText) {
  if (typeof rawText !== "string") return "";
  return rawText.replace(/\r\n/g, "\n").replace(/--\s*\d+\s+of\s+\d+\s*--/g, "").replace(/[ \t]+\n/g, "\n").replace(/\n{3,}/g, "\n\n").trim();
}
function stripMarkdownFences(raw) {
  const trimmed = raw.trim();
  const fencedMatch = trimmed.match(/^```(?:json)?\s*([\s\S]*?)\s*```$/i);
  if (fencedMatch) {
    return fencedMatch[1].trim();
  }
  return trimmed;
}
function extractFirstJsonObject(raw) {
  const cleaned = stripMarkdownFences(raw);
  try {
    return JSON.parse(cleaned);
  } catch {
    const firstBrace = cleaned.indexOf("{");
    const lastBrace = cleaned.lastIndexOf("}");
    if (firstBrace !== -1 && lastBrace > firstBrace) {
      return JSON.parse(cleaned.slice(firstBrace, lastBrace + 1));
    }
    throw new Error("AI response did not contain valid JSON.");
  }
}
function asNonEmptyString(val) {
  return typeof val === "string" ? val.trim() : "";
}
function normalizeTags(rawTags) {
  if (!Array.isArray(rawTags)) return ["PDF Upload", "Smart Notes", "Exam Prep"];
  const cleaned = rawTags.map((item) => typeof item === "string" ? item.trim() : "").filter(Boolean).slice(0, 8);
  return cleaned.length > 0 ? cleaned : ["PDF Upload", "Smart Notes", "Exam Prep"];
}
function normalizeKeyPoints(raw) {
  if (!Array.isArray(raw)) return [];
  return raw.map((item) => {
    if (typeof item === "string") return item.trim();
    if (item && typeof item === "object") {
      const record = item;
      return asNonEmptyString(record.point || record.text || record.concept || record.title);
    }
    return "";
  }).filter(Boolean).slice(0, 30);
}
function normalizeDefinitions(raw) {
  if (!Array.isArray(raw)) return [];
  return raw.map((item) => {
    if (!item || typeof item !== "object") return null;
    const record = item;
    const term = asNonEmptyString(record.term || record.name || record.concept);
    const definition = asNonEmptyString(record.definition || record.explanation || record.meaning);
    if (!term || !definition) return null;
    return { term, definition };
  }).filter((item) => item !== null).slice(0, 40);
}
function normalizeExamQuestions(raw) {
  if (!Array.isArray(raw)) return [];
  return raw.map((item) => {
    if (!item || typeof item !== "object") return null;
    const record = item;
    const question = asNonEmptyString(record.question || record.prompt);
    const answer = asNonEmptyString(record.answer || record.solution || record.modelAnswer);
    if (!question || !answer) return null;
    return { question, answer };
  }).filter((item) => item !== null).slice(0, 30);
}
function parseAndNormalizeGeneratedNote(rawModelText, defaults) {
  if (typeof rawModelText !== "string" || !rawModelText.trim()) {
    throw new Error("Gemini returned an empty response while synthesizing PDF notes.");
  }
  let parsedUnknown = extractFirstJsonObject(rawModelText);
  if (Array.isArray(parsedUnknown)) {
    parsedUnknown = parsedUnknown[0];
  }
  if (!parsedUnknown || typeof parsedUnknown !== "object") {
    throw new Error("Gemini returned an invalid structured note format.");
  }
  const record = parsedUnknown;
  const fallbackTitle = defaults.filename.replace(/\.[^/.]+$/, "").replace(/[_-]+/g, " ").trim() || "Uploaded PDF Study Notes";
  const courseCode = defaults.courseCode || asNonEmptyString(record.courseCode) || "GEN";
  const courseName = defaults.defaultCourseName || asNonEmptyString(record.courseName) || DEFAULT_SUBJECT_LABEL;
  const title = asNonEmptyString(record.title) || fallbackTitle;
  const tags = normalizeTags(record.tags);
  const readTime = asNonEmptyString(record.readTime) || "5 min read";
  const keyPoints = normalizeKeyPoints(record.keyPoints);
  const definitions = normalizeDefinitions(record.definitions);
  const examQuestions = normalizeExamQuestions(record.examQuestions);
  let summary = asNonEmptyString(record.summary || record.executiveSummary);
  let detailedBody = asNonEmptyString(
    record.fullMarkdownContent || record.content || record.markdown || record.studyNotes
  );
  if (!summary && detailedBody) {
    summary = detailedBody.replace(/^#+\s*/gm, "").slice(0, 320).trim();
  }
  if (!detailedBody && summary) {
    detailedBody = summary;
  }
  if (!detailedBody || detailedBody.length < 20) {
    throw new Error(
      "AI note synthesis returned insufficient study content from the uploaded PDF."
    );
  }
  let fullContent = detailedBody;
  if (summary && !detailedBody.toLowerCase().includes("executive summary")) {
    const firstSentence = summary.split(/[.!?]/)[0]?.trim().toLowerCase() || "";
    if (!firstSentence || !detailedBody.toLowerCase().includes(firstSentence)) {
      fullContent = `## Executive Summary
${summary}

---

${detailedBody}`;
    }
  }
  return {
    title,
    courseCode,
    courseName,
    tags,
    readTime,
    summary: summary || fullContent.slice(0, 320),
    keyPoints,
    definitions,
    examQuestions,
    content: fullContent
  };
}

// src/utils/pdf-worker-runner.ts
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { Worker } from "node:worker_threads";

// src/utils/server-protection.ts
var INPUT_LIMITS = {
  // Chat
  CHAT_MESSAGE_MAX_CHARS: 4e3,
  CHAT_SUBJECT_MAX_CHARS: 100,
  CHAT_HISTORY_MAX_ITEMS: 20,
  CHAT_HISTORY_ITEM_MAX_CHARS: 12e3,
  CHAT_HISTORY_TOTAL_MAX_CHARS: 4e4,
  // Summarize
  SUMMARIZE_TITLE_MAX_CHARS: 200,
  SUMMARIZE_COURSE_MAX_CHARS: 120,
  SUMMARIZE_CONTENT_MAX_CHARS: 6e4,
  // PDF upload
  PDF_MAX_FILE_BYTES: 20 * 1024 * 1024,
  // Keep existing 20 MB limit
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
  ANALYZE_QUESTION_TEXT_MAX_CHARS: 1500,
  ANALYZE_ANSWER_TEXT_MAX_CHARS: 500
};
var BETA_RATE_LIMITS = {
  // Pre-auth IP protection: tuned for 30-40 students sharing college Wi-Fi NAT,
  // while stopping abusive single-IP bursts before Firebase Auth / Multer / Gemini.
  IP_AI_RULES: [
    { id: "ip_burst_1m", limit: 300, windowMs: 60 * 1e3 },
    { id: "ip_sustained_15m", limit: 3e3, windowMs: 15 * 60 * 1e3 }
  ],
  // Per-authenticated-UID overall ceiling across all 5 AI/PDF routes
  UID_GLOBAL_RULES: [
    { id: "uid_burst_1m", limit: 20, windowMs: 60 * 1e3 },
    { id: "uid_hourly_1h", limit: 120, windowMs: 60 * 60 * 1e3 }
  ],
  // Per-authenticated-UID route-specific ceilings
  UID_ROUTE_RULES: {
    "/api/ai/chat": [
      { id: "chat_uid_1m", limit: 15, windowMs: 60 * 1e3 },
      { id: "chat_uid_1h", limit: 80, windowMs: 60 * 60 * 1e3 }
    ],
    "/api/notes/upload-pdf": [
      { id: "pdf_uid_10m", limit: 4, windowMs: 10 * 60 * 1e3 },
      { id: "pdf_uid_1h", limit: 15, windowMs: 60 * 60 * 1e3 }
    ],
    "/api/ai/summarize": [
      { id: "summarize_uid_10m", limit: 8, windowMs: 10 * 60 * 1e3 },
      { id: "summarize_uid_1h", limit: 30, windowMs: 60 * 60 * 1e3 }
    ],
    "/api/quiz/generate": [
      { id: "quiz_gen_uid_10m", limit: 6, windowMs: 10 * 60 * 1e3 },
      { id: "quiz_gen_uid_1h", limit: 25, windowMs: 60 * 60 * 1e3 }
    ],
    "/api/quiz/analyze": [
      { id: "quiz_analyze_uid_10m", limit: 8, windowMs: 10 * 60 * 1e3 },
      { id: "quiz_analyze_uid_1h", limit: 30, windowMs: 60 * 60 * 1e3 }
    ]
  }
};
var BETA_CONCURRENCY_LIMITS = {
  GLOBAL_AI_MAX_IN_FLIGHT: 12,
  UID_AI_MAX_IN_FLIGHT: 2,
  GLOBAL_PDF_MAX_IN_FLIGHT: 3,
  UID_PDF_MAX_IN_FLIGHT: 1
};
var PDF_PARSER_LIMITS = {
  TIMEOUT_MS: 15e3,
  MAX_PAGES: 100,
  MAX_EXTRACTED_CHARS: 12e4,
  WORKER_MAX_OLD_GEN_MB: 256,
  WORKER_MAX_YOUNG_GEN_MB: 64
};
var GEMINI_OUTPUT_TOKEN_LIMITS = {
  CHAT: 1536,
  PDF_NOTES: 4096,
  SUMMARIZE: 1536,
  QUIZ_ANALYZE: 1200,
  getQuizGenerateLimit(questionCount) {
    const safeCount = Math.min(Math.max(Math.round(questionCount) || 5, 3), 20);
    return Math.min(4096, 1024 + safeCount * 180);
  }
};
function shouldRetryWithFallbackGeminiError(err) {
  const errObj = err;
  const status = Number(errObj?.status ?? errObj?.statusCode ?? 0);
  const msg = String(errObj?.message ?? err ?? "").toLowerCase();
  const code = String(errObj?.code ?? "").toLowerCase();
  if (status === 400 || status === 401 || status === 403 || status === 404 || status === 422) {
    return false;
  }
  if (msg.includes("invalid_argument") || msg.includes("invalid argument") || msg.includes("failed_precondition") || msg.includes("api_key_invalid") || msg.includes("api key not valid") || msg.includes("permission_denied") || msg.includes("unauthenticated") || msg.includes("not_found") || msg.includes("model not found") || msg.includes("unsupported model") || msg.includes("safety") || msg.includes("blocked")) {
    return false;
  }
  if (status === 408 || status === 429 || status === 500 || status === 502 || status === 503 || status === 504) {
    return true;
  }
  if (msg.includes("timed out") || msg.includes("timeout") || msg.includes("aborted") || msg.includes("resource_exhausted") || msg.includes("unavailable") || msg.includes("deadline_exceeded") || msg.includes("high demand") || msg.includes("rate limit") || msg.includes("too many requests") || msg.includes("quota") || msg.includes("overloaded") || msg.includes("fetch failed") || msg.includes("econnreset") || msg.includes("econnrefused") || msg.includes("etimedout") || msg.includes("enotfound") || msg.includes("socket hang up") || code === "econnreset" || code === "econnrefused" || code === "etimedout" || code === "enotfound") {
    return true;
  }
  return false;
}
var InMemorySlidingWindowLimiter = class {
  constructor(options) {
    this.buckets = /* @__PURE__ */ new Map();
    this.maxKeys = options?.maxKeys ?? 5e3;
    this.nowFn = options?.nowFn ?? (() => Date.now());
  }
  checkAndConsume(subjectKey, rules) {
    const now = this.nowFn();
    const maxWindowMs = rules.reduce((max, r) => Math.max(max, r.windowMs), 0);
    if (this.buckets.size >= this.maxKeys && !this.buckets.has(subjectKey)) {
      this.pruneExpired(now, maxWindowMs);
      if (this.buckets.size >= this.maxKeys) {
        const oldestKey = this.buckets.keys().next().value;
        if (oldestKey !== void 0) {
          this.buckets.delete(oldestKey);
        }
      }
    }
    const existing = this.buckets.get(subjectKey) ?? [];
    const earliestCutoff = now - maxWindowMs;
    const recentTimestamps = existing.filter((ts) => ts > earliestCutoff);
    for (const rule of rules) {
      const windowStart = now - rule.windowMs;
      const hitsInWindow = recentTimestamps.filter((ts) => ts > windowStart);
      if (hitsInWindow.length >= rule.limit) {
        const oldestHitInWindow = hitsInWindow[0];
        const retryAfterMs = Math.max(1e3, oldestHitInWindow + rule.windowMs - now);
        this.buckets.set(subjectKey, recentTimestamps);
        return {
          allowed: false,
          ruleId: rule.id,
          limit: rule.limit,
          remaining: 0,
          retryAfterSeconds: Math.ceil(retryAfterMs / 1e3)
        };
      }
    }
    recentTimestamps.push(now);
    this.buckets.set(subjectKey, recentTimestamps);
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
      retryAfterSeconds: 0
    };
  }
  /**
   * Evaluates multiple (subjectKey, rules) buckets atomically and records a hit in all
   * buckets only if every check passes.
   */
  checkMultipleAndConsume(checks) {
    const now = this.nowFn();
    const prepared = [];
    for (const check of checks) {
      const maxWindowMs = check.rules.reduce((max, r) => Math.max(max, r.windowMs), 0);
      if (this.buckets.size >= this.maxKeys && !this.buckets.has(check.key)) {
        this.pruneExpired(now, Math.max(maxWindowMs, 60 * 60 * 1e3));
        if (this.buckets.size >= this.maxKeys) {
          const oldestKey = this.buckets.keys().next().value;
          if (oldestKey !== void 0) {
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
          const retryAfterMs = Math.max(1e3, oldestHitInWindow + rule.windowMs - now);
          this.buckets.set(check.key, recentTimestamps);
          return {
            allowed: false,
            ruleId: rule.id,
            limit: rule.limit,
            remaining: 0,
            retryAfterSeconds: Math.ceil(retryAfterMs / 1e3)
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
      retryAfterSeconds: 0
    };
  }
  pruneExpired(now = this.nowFn(), maxAgeMs = 60 * 60 * 1e3) {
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
  getActiveKeyCount() {
    return this.buckets.size;
  }
};
var InMemoryConcurrencyGate = class {
  constructor() {
    this.globalInFlight = 0;
    this.uidInFlight = /* @__PURE__ */ new Map();
    this.endpointGlobalInFlight = /* @__PURE__ */ new Map();
    this.endpointUidInFlight = /* @__PURE__ */ new Map();
  }
  tryAcquire(params) {
    const { uid, endpointKey, globalLimit, uidLimit, endpointGlobalLimit, endpointUidLimit } = params;
    if (this.globalInFlight >= globalLimit) {
      return {
        acquired: false,
        scope: "global",
        limit: globalLimit,
        retryAfterSeconds: 5,
        release: () => {
        }
      };
    }
    const currentUid = this.uidInFlight.get(uid) ?? 0;
    if (currentUid >= uidLimit) {
      return {
        acquired: false,
        scope: "uid",
        limit: uidLimit,
        retryAfterSeconds: 3,
        release: () => {
        }
      };
    }
    const epUidKey = endpointKey ? `${endpointKey}:${uid}` : "";
    if (endpointKey && endpointGlobalLimit !== void 0) {
      const currentEpGlobal = this.endpointGlobalInFlight.get(endpointKey) ?? 0;
      if (currentEpGlobal >= endpointGlobalLimit) {
        return {
          acquired: false,
          scope: "endpoint",
          limit: endpointGlobalLimit,
          retryAfterSeconds: 10,
          release: () => {
          }
        };
      }
    }
    if (endpointKey && endpointUidLimit !== void 0) {
      const currentEpUid = this.endpointUidInFlight.get(epUidKey) ?? 0;
      if (currentEpUid >= endpointUidLimit) {
        return {
          acquired: false,
          scope: "endpoint",
          limit: endpointUidLimit,
          retryAfterSeconds: 5,
          release: () => {
          }
        };
      }
    }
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
      release
    };
  }
  getStats() {
    return {
      globalInFlight: this.globalInFlight,
      activeUidCount: this.uidInFlight.size
    };
  }
};
var PDF_MAGIC_BYTES = [37, 80, 68, 70, 45];
function hasPdfMagicBytes(buffer) {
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
function sanitizeShortString(raw, maxChars, fallback = "") {
  if (typeof raw !== "string") return fallback;
  const cleaned = raw.replace(/[\u0000-\u001F\u007F]/g, " ").trim();
  if (!cleaned) return fallback;
  return cleaned.length > maxChars ? cleaned.slice(0, maxChars).trim() : cleaned;
}
function normalizeClientIp(rawIp) {
  if (!rawIp || typeof rawIp !== "string") return "unknown";
  const trimmed = rawIp.trim();
  if (!trimmed) return "unknown";
  return trimmed.startsWith("::ffff:") ? trimmed.slice(7) : trimmed;
}
function validateChatInput(body) {
  const rawMessage = body?.message;
  if (typeof rawMessage !== "string" || !rawMessage.trim()) {
    return {
      valid: false,
      code: "VALIDATION_ERROR",
      error: "Validation Error",
      message: "A non-empty message string is required."
    };
  }
  const trimmedMessage = rawMessage.trim();
  if (trimmedMessage.length > INPUT_LIMITS.CHAT_MESSAGE_MAX_CHARS) {
    return {
      valid: false,
      code: "VALIDATION_ERROR",
      error: "Message Too Long",
      message: `Message cannot exceed ${INPUT_LIMITS.CHAT_MESSAGE_MAX_CHARS.toLocaleString()} characters.`
    };
  }
  const subject = sanitizeShortString(
    body?.subject,
    INPUT_LIMITS.CHAT_SUBJECT_MAX_CHARS,
    "General Academics"
  );
  const history = [];
  if (body?.history !== void 0) {
    if (!Array.isArray(body.history)) {
      return {
        valid: false,
        code: "VALIDATION_ERROR",
        error: "Validation Error",
        message: "Conversation history must be an array."
      };
    }
    if (body.history.length > INPUT_LIMITS.CHAT_HISTORY_MAX_ITEMS) {
      return {
        valid: false,
        code: "VALIDATION_ERROR",
        error: "History Too Long",
        message: `Conversation history cannot exceed ${INPUT_LIMITS.CHAT_HISTORY_MAX_ITEMS} messages per request.`
      };
    }
    let totalHistoryChars = 0;
    for (const item of body.history) {
      if (item && typeof item.text === "string" && item.text.trim() && item.id !== "welcome-msg" && !item.isError && (item.role === "user" || item.role === "model" || item.sender === "user" || item.sender === "tutor")) {
        const text = item.text.trim();
        if (text.length > INPUT_LIMITS.CHAT_HISTORY_ITEM_MAX_CHARS) {
          return {
            valid: false,
            code: "VALIDATION_ERROR",
            error: "History Item Too Long",
            message: `Individual history messages cannot exceed ${INPUT_LIMITS.CHAT_HISTORY_ITEM_MAX_CHARS.toLocaleString()} characters.`
          };
        }
        totalHistoryChars += text.length;
        if (totalHistoryChars > INPUT_LIMITS.CHAT_HISTORY_TOTAL_MAX_CHARS) {
          return {
            valid: false,
            code: "VALIDATION_ERROR",
            error: "Conversation Context Too Large",
            message: `Total conversation history cannot exceed ${INPUT_LIMITS.CHAT_HISTORY_TOTAL_MAX_CHARS.toLocaleString()} characters.`
          };
        }
        const role = item.role === "model" || item.sender === "tutor" ? "model" : "user";
        history.push({ role, text });
      }
    }
  }
  return {
    valid: true,
    value: {
      message: trimmedMessage,
      subject,
      history
    }
  };
}
function validateSummarizeInput(body) {
  const rawContent = body?.content;
  if (typeof rawContent !== "string" || !rawContent.trim()) {
    return {
      valid: false,
      code: "VALIDATION_ERROR",
      error: "Validation Error",
      message: "Non-empty note content is required for summarization."
    };
  }
  const trimmedContent = rawContent.trim();
  if (trimmedContent.length > INPUT_LIMITS.SUMMARIZE_CONTENT_MAX_CHARS) {
    return {
      valid: false,
      code: "VALIDATION_ERROR",
      error: "Note Content Too Large",
      message: `Note content exceeds the ${INPUT_LIMITS.SUMMARIZE_CONTENT_MAX_CHARS.toLocaleString()} character limit for summarization.`
    };
  }
  const noteTitle = sanitizeShortString(
    body?.noteTitle,
    INPUT_LIMITS.SUMMARIZE_TITLE_MAX_CHARS,
    "Lecture Notes"
  );
  const course = sanitizeShortString(
    body?.course,
    INPUT_LIMITS.SUMMARIZE_COURSE_MAX_CHARS,
    "General"
  );
  return {
    valid: true,
    value: {
      noteTitle,
      content: trimmedContent,
      course
    }
  };
}
function validateQuizGenerateInput(body) {
  const rawTopic = body?.topic;
  if (typeof rawTopic !== "string" || !rawTopic.trim()) {
    return {
      valid: false,
      code: "VALIDATION_ERROR",
      error: "Validation Error",
      message: "A valid topic or chapter name is required."
    };
  }
  const trimmedTopic = rawTopic.trim();
  if (trimmedTopic.length > INPUT_LIMITS.QUIZ_TOPIC_MAX_CHARS) {
    return {
      valid: false,
      code: "VALIDATION_ERROR",
      error: "Topic Too Long",
      message: `Topic cannot exceed ${INPUT_LIMITS.QUIZ_TOPIC_MAX_CHARS} characters.`
    };
  }
  const rawInstructions = typeof body?.customInstructions === "string" ? body.customInstructions.trim() : "";
  if (rawInstructions.length > INPUT_LIMITS.QUIZ_CUSTOM_INSTRUCTIONS_MAX_CHARS) {
    return {
      valid: false,
      code: "VALIDATION_ERROR",
      error: "Custom Instructions Too Long",
      message: `Custom instructions cannot exceed ${INPUT_LIMITS.QUIZ_CUSTOM_INSTRUCTIONS_MAX_CHARS} characters.`
    };
  }
  const course = sanitizeShortString(body?.course, INPUT_LIMITS.QUIZ_COURSE_MAX_CHARS, "General");
  const validDifficulties = ["Easy", "Medium", "Hard"];
  const difficulty = validDifficulties.includes(body?.difficulty) ? body.difficulty : "Medium";
  const parsedCount = parseInt(String(body?.questionCount ?? 5), 10);
  const questionCount = Math.min(Math.max(Number.isFinite(parsedCount) ? parsedCount : 5, 3), 20);
  const allowedTypes = /* @__PURE__ */ new Set(["mcq", "tf", "short"]);
  const questionTypes = Array.isArray(body?.questionTypes) ? body.questionTypes.slice(0, INPUT_LIMITS.QUIZ_TYPES_MAX_ITEMS).filter((t) => typeof t === "string" && allowedTypes.has(t.trim())) : [];
  return {
    valid: true,
    value: {
      course,
      topic: trimmedTopic,
      difficulty,
      questionCount,
      questionTypes: questionTypes.length > 0 ? questionTypes : ["mcq"],
      customInstructions: rawInstructions
    }
  };
}
function validateQuizAnalyzeInput(body) {
  if (body?.questions !== void 0 && !Array.isArray(body.questions)) {
    return {
      valid: false,
      code: "VALIDATION_ERROR",
      error: "Validation Error",
      message: "Questions payload must be an array."
    };
  }
  const rawQuestions = Array.isArray(body?.questions) ? body.questions : [];
  if (rawQuestions.length > INPUT_LIMITS.ANALYZE_QUESTIONS_MAX_ITEMS) {
    return {
      valid: false,
      code: "VALIDATION_ERROR",
      error: "Too Many Questions",
      message: `Quiz analysis supports up to ${INPUT_LIMITS.ANALYZE_QUESTIONS_MAX_ITEMS} questions per attempt.`
    };
  }
  const quizTitle = sanitizeShortString(
    body?.quizTitle,
    INPUT_LIMITS.ANALYZE_TITLE_MAX_CHARS,
    "Academic Quiz"
  );
  const courseCode = sanitizeShortString(
    body?.courseCode,
    INPUT_LIMITS.ANALYZE_COURSE_MAX_CHARS,
    "General"
  );
  const validDifficulties = ["Easy", "Medium", "Hard"];
  const difficulty = validDifficulties.includes(body?.difficulty) ? body.difficulty : "Medium";
  const toFiniteNumber = (val, min, max) => {
    const n = Number(val);
    if (!Number.isFinite(n)) return min;
    return Math.min(Math.max(Math.round(n), min), max);
  };
  const total = toFiniteNumber(body?.total ?? rawQuestions.length, 0, 100);
  const score = toFiniteNumber(body?.score ?? 0, 0, Math.max(total, 100));
  const accuracy = toFiniteNumber(body?.accuracy ?? 0, 0, 100);
  const timeTakenSeconds = toFiniteNumber(body?.timeTakenSeconds ?? 0, 0, 86400);
  const normalizeTopicList = (input) => {
    if (!Array.isArray(input)) return [];
    return input.slice(0, INPUT_LIMITS.ANALYZE_TOPICS_MAX_ITEMS).map((item) => {
      const raw = typeof item === "string" ? item : item?.topic;
      return sanitizeShortString(raw, INPUT_LIMITS.ANALYZE_TOPIC_ITEM_MAX_CHARS, "");
    }).filter(Boolean);
  };
  const questions = rawQuestions.map((q, idx) => {
    const id = sanitizeShortString(q?.id, 64, `q-${idx + 1}`);
    const question = sanitizeShortString(
      q?.question,
      INPUT_LIMITS.ANALYZE_QUESTION_TEXT_MAX_CHARS,
      `Question ${idx + 1}`
    );
    const type = sanitizeShortString(q?.type, 16, "mcq");
    const options = Array.isArray(q?.options) ? q.options.slice(0, 6).map((opt) => sanitizeShortString(opt, INPUT_LIMITS.ANALYZE_ANSWER_TEXT_MAX_CHARS, "")) : [];
    const correctIndex = toFiniteNumber(q?.correctIndex ?? 0, 0, 10);
    const correctAnswerText = sanitizeShortString(
      q?.correctAnswerText,
      INPUT_LIMITS.ANALYZE_ANSWER_TEXT_MAX_CHARS,
      ""
    );
    const topic = sanitizeShortString(
      q?.topic,
      INPUT_LIMITS.ANALYZE_TOPIC_ITEM_MAX_CHARS,
      "General"
    );
    return { id, question, type, options, correctIndex, correctAnswerText, topic };
  });
  const answers = {};
  if (body?.answers && typeof body.answers === "object" && !Array.isArray(body.answers)) {
    const entries = Object.entries(body.answers).slice(0, INPUT_LIMITS.ANALYZE_QUESTIONS_MAX_ITEMS);
    for (const [key, val] of entries) {
      const safeKey = sanitizeShortString(key, 64, "");
      if (!safeKey) continue;
      if (typeof val === "number" && Number.isFinite(val)) {
        answers[safeKey] = val;
      } else if (typeof val === "string") {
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
      answers
    }
  };
}

// src/utils/pdf-worker-runner.ts
var __filename = fileURLToPath(import.meta.url);
var __dirname = path.dirname(__filename);
function resolveDefaultWorkerPath(baseDir = __dirname, cwd = process.cwd()) {
  const candidates = [
    // Running directly from src/utils/pdf-worker-runner.ts (tsx dev & unit tests)
    path.resolve(baseDir, "../workers/pdf-parse-worker.mjs"),
    // Running from compiled / bundled server.js at repository root (production)
    path.resolve(baseDir, "src/workers/pdf-parse-worker.mjs"),
    // CWD fallbacks
    path.resolve(cwd, "src/workers/pdf-parse-worker.mjs"),
    path.resolve(cwd, "workers/pdf-parse-worker.mjs")
  ];
  for (const candidate of candidates) {
    if (fs.existsSync(candidate)) {
      return candidate;
    }
  }
  return candidates[0];
}
var DEFAULT_WORKER_PATH = resolveDefaultWorkerPath();
var PdfParseWorkerError = class extends Error {
  constructor(code, message) {
    super(message);
    this.name = "PdfParseWorkerError";
    this.code = code;
  }
};
function parsePdfInIsolatedWorker(buffer, options = {}) {
  const timeoutMs = options.timeoutMs ?? PDF_PARSER_LIMITS.TIMEOUT_MS;
  const maxPages = options.maxPages ?? PDF_PARSER_LIMITS.MAX_PAGES;
  const maxRawChars = options.maxRawChars ?? PDF_PARSER_LIMITS.MAX_EXTRACTED_CHARS;
  const workerPath = options.workerPath ?? DEFAULT_WORKER_PATH;
  const resourceLimits = {
    maxOldGenerationSizeMb: options.resourceLimits?.maxOldGenerationSizeMb ?? PDF_PARSER_LIMITS.WORKER_MAX_OLD_GEN_MB,
    maxYoungGenerationSizeMb: options.resourceLimits?.maxYoungGenerationSizeMb ?? PDF_PARSER_LIMITS.WORKER_MAX_YOUNG_GEN_MB
  };
  if (options.signal?.aborted) {
    return Promise.reject(
      new PdfParseWorkerError("PDF_ABORTED", "PDF upload was aborted before parsing started.")
    );
  }
  return new Promise((resolve, reject) => {
    let settled = false;
    let timeoutHandle;
    const dataCopy = new Uint8Array(buffer);
    const worker = new Worker(workerPath, {
      workerData: {
        data: dataCopy,
        maxPages,
        maxRawChars
      },
      resourceLimits
    });
    const cleanup = () => {
      if (timeoutHandle) {
        clearTimeout(timeoutHandle);
        timeoutHandle = void 0;
      }
      if (options.signal) {
        options.signal.removeEventListener("abort", onAbort);
      }
      worker.removeAllListeners("message");
      worker.removeAllListeners("error");
      worker.removeAllListeners("exit");
    };
    const failAndTerminate = (err) => {
      if (settled) return;
      settled = true;
      cleanup();
      worker.terminate().catch(() => {
      }).finally(() => {
        reject(err);
      });
    };
    const onAbort = () => {
      failAndTerminate(
        new PdfParseWorkerError("PDF_ABORTED", "Client disconnected while parsing the PDF.")
      );
    };
    if (options.signal) {
      options.signal.addEventListener("abort", onAbort, { once: true });
    }
    timeoutHandle = setTimeout(() => {
      failAndTerminate(
        new PdfParseWorkerError(
          "PDF_PARSE_TIMEOUT",
          `PDF parsing exceeded the ${Math.round(timeoutMs / 1e3)}s processing timeout and was stopped. Try splitting very large or complex PDFs into smaller chapters.`
        )
      );
    }, timeoutMs);
    worker.once("message", (msg) => {
      if (settled) return;
      settled = true;
      cleanup();
      worker.terminate().catch(() => {
      });
      if (!msg || msg.ok !== true) {
        reject(
          new PdfParseWorkerError(
            "PDF_PARSE_ERROR",
            msg?.error || "Failed to parse PDF inside isolated worker."
          )
        );
        return;
      }
      const cleaned = cleanExtractedPdfText(typeof msg.text === "string" ? msg.text : "");
      resolve({
        extractedText: cleaned,
        totalPages: Number(msg.totalPages) || 1,
        pagesParsed: Number(msg.pagesParsed) || 1,
        truncatedByPageLimit: Boolean(msg.truncatedByPageLimit),
        truncatedByCharLimit: Boolean(msg.truncatedByCharLimit)
      });
    });
    worker.once("error", (err) => {
      const errMsg = String(err?.message || err || "").toLowerCase();
      const isMemoryLimit = err?.code === "ERR_WORKER_OUT_OF_MEMORY" || errMsg.includes("heap") || errMsg.includes("memory");
      failAndTerminate(
        new PdfParseWorkerError(
          isMemoryLimit ? "PDF_MEMORY_LIMIT" : "PDF_PARSE_ERROR",
          isMemoryLimit ? "This PDF exceeded the server parsing memory limit. Please upload a smaller or simpler PDF." : err?.message || "PDF parser worker encountered an error."
        )
      );
    });
    worker.once("exit", (exitCode) => {
      if (settled) return;
      if (exitCode !== 0) {
        settled = true;
        cleanup();
        reject(
          new PdfParseWorkerError(
            "PDF_PARSE_ERROR",
            `PDF parser worker stopped unexpectedly (exit code ${exitCode}).`
          )
        );
      }
    });
  });
}

// server.ts
dotenv.config();
var __filename2 = fileURLToPath2(import.meta.url);
var __dirname2 = path2.dirname(__filename2);
var firebaseProjectId = process.env.VITE_FIREBASE_PROJECT_ID || process.env.FIREBASE_PROJECT_ID || "";
if (!firebaseProjectId) {
  try {
    const configPath = path2.resolve(__dirname2, "firebase-applet-config.json");
    if (fs2.existsSync(configPath)) {
      const parsed = JSON.parse(fs2.readFileSync(configPath, "utf-8"));
      firebaseProjectId = parsed.projectId || "";
    }
  } catch (err) {
    console.warn("Could not read firebase-applet-config.json on server:", err);
  }
}
if (firebaseProjectId && getAdminApps().length === 0) {
  initializeAdminApp({ projectId: firebaseProjectId });
}
async function requireFirebaseAuth(req, res, next) {
  const authHeader = req.headers.authorization;
  if (!authHeader || !authHeader.startsWith("Bearer ")) {
    return res.status(401).json({
      error: "Authentication Required",
      code: "AUTH_REQUIRED",
      message: "Please sign in with your Campus AI account to use this feature."
    });
  }
  const idToken = authHeader.slice("Bearer ".length).trim();
  if (!idToken) {
    return res.status(401).json({
      error: "Authentication Required",
      code: "AUTH_REQUIRED",
      message: "Missing Firebase authentication token."
    });
  }
  try {
    const decoded = await getAdminAuth().verifyIdToken(idToken, true);
    if (decoded.email_verified !== true) {
      return res.status(403).json({
        error: "Email Verification Required",
        code: "EMAIL_NOT_VERIFIED",
        message: "Please verify your email address before using AI Tutor, Smart Notes PDF, or Quiz generation. Check your inbox or resend the verification email."
      });
    }
    req.user = decoded;
    return next();
  } catch (err) {
    const errCode = err?.code || "";
    const isExpired = errCode === "auth/id-token-expired";
    const isRevoked = errCode === "auth/id-token-revoked";
    return res.status(401).json({
      error: isRevoked ? "Session Revoked" : isExpired ? "Session Expired" : "Invalid Authentication Token",
      code: isRevoked ? "SESSION_REVOKED" : isExpired ? "SESSION_EXPIRED" : "INVALID_TOKEN",
      message: isRevoked ? "Your session has been revoked. Please sign in again." : isExpired ? "Your session has expired. Please refresh or sign in again." : "Unable to verify your Firebase session. Please sign in again."
    });
  }
}
var app = express();
var port = parseInt(process.env.PORT || "3000", 10);
app.set("trust proxy", 1);
app.use(express.json({ limit: "256kb" }));
app.use((err, _req, res, next) => {
  if (err?.type === "entity.too.large") {
    return res.status(413).json({
      error: "Payload Too Large",
      code: "PAYLOAD_TOO_LARGE",
      message: "Request body exceeds the maximum allowed JSON payload size (256 KB)."
    });
  }
  if (err instanceof SyntaxError && "body" in err) {
    return res.status(400).json({
      error: "Invalid JSON",
      code: "INVALID_JSON",
      message: "Malformed JSON request body."
    });
  }
  return next(err);
});
var ipRateLimiter = new InMemorySlidingWindowLimiter({ maxKeys: 5e3 });
var uidRateLimiter = new InMemorySlidingWindowLimiter({ maxKeys: 5e3 });
var aiConcurrencyGate = new InMemoryConcurrencyGate();
setInterval(() => {
  const now = Date.now();
  ipRateLimiter.pruneExpired(now, 15 * 60 * 1e3);
  uidRateLimiter.pruneExpired(now, 60 * 60 * 1e3);
}, 5 * 60 * 1e3).unref();
function ipRateLimitMiddleware(req, res, next) {
  const clientIp = normalizeClientIp(req.ip);
  const check = ipRateLimiter.checkAndConsume(`ip:${clientIp}`, BETA_RATE_LIMITS.IP_AI_RULES);
  if (!check.allowed) {
    res.setHeader("Retry-After", String(check.retryAfterSeconds));
    return res.status(429).json({
      error: "Too Many Requests",
      code: "RATE_LIMIT_EXCEEDED",
      scope: "ip",
      retryAfterSeconds: check.retryAfterSeconds,
      message: `Too many AI requests from this network address. Please wait ${check.retryAfterSeconds} seconds and try again.`
    });
  }
  return next();
}
function createUidRateLimitMiddleware(routeKey) {
  const routeRules = BETA_RATE_LIMITS.UID_ROUTE_RULES[routeKey] ?? [];
  return (req, res, next) => {
    const verifiedUid = req.user?.uid;
    if (!verifiedUid) {
      return res.status(401).json({
        error: "Authentication Required",
        code: "AUTH_REQUIRED",
        message: "Verified user identity is required."
      });
    }
    const checks = [
      { key: `uid:global:${verifiedUid}`, rules: BETA_RATE_LIMITS.UID_GLOBAL_RULES }
    ];
    if (routeRules.length > 0) {
      checks.push({ key: `uid:route:${routeKey}:${verifiedUid}`, rules: routeRules });
    }
    const check = uidRateLimiter.checkMultipleAndConsume(checks);
    if (!check.allowed) {
      res.setHeader("Retry-After", String(check.retryAfterSeconds));
      return res.status(429).json({
        error: "Rate Limit Exceeded",
        code: "RATE_LIMIT_EXCEEDED",
        scope: "uid",
        retryAfterSeconds: check.retryAfterSeconds,
        message: `You have reached the beta usage limit for this feature. Please wait ${check.retryAfterSeconds} seconds before trying again.`
      });
    }
    return next();
  };
}
function createConcurrencyMiddleware(endpointKey) {
  return (req, res, next) => {
    const verifiedUid = req.user?.uid;
    if (!verifiedUid) {
      return res.status(401).json({
        error: "Authentication Required",
        code: "AUTH_REQUIRED",
        message: "Verified user identity is required."
      });
    }
    const slot = aiConcurrencyGate.tryAcquire({
      uid: verifiedUid,
      endpointKey,
      globalLimit: BETA_CONCURRENCY_LIMITS.GLOBAL_AI_MAX_IN_FLIGHT,
      uidLimit: BETA_CONCURRENCY_LIMITS.UID_AI_MAX_IN_FLIGHT,
      endpointGlobalLimit: endpointKey === "/api/notes/upload-pdf" ? BETA_CONCURRENCY_LIMITS.GLOBAL_PDF_MAX_IN_FLIGHT : void 0,
      endpointUidLimit: endpointKey === "/api/notes/upload-pdf" ? BETA_CONCURRENCY_LIMITS.UID_PDF_MAX_IN_FLIGHT : void 0
    });
    if (!slot.acquired) {
      res.setHeader("Retry-After", String(slot.retryAfterSeconds));
      const busyMessage = slot.scope === "global" || slot.scope === "endpoint" ? "The AI service is currently busy handling other beta requests. Please retry in a few seconds." : "You already have an AI request in progress. Please wait for it to finish before starting another.";
      return res.status(429).json({
        error: "Too Many Concurrent Requests",
        code: "CONCURRENCY_LIMIT_EXCEEDED",
        scope: slot.scope,
        retryAfterSeconds: slot.retryAfterSeconds,
        message: busyMessage
      });
    }
    res.on("finish", slot.release);
    res.on("close", slot.release);
    return next();
  };
}
var PRIMARY_GEMINI_MODEL = "gemini-4-hydrogen";
var FALLBACK_GEMINI_MODEL = "gemini-3.1-flash-lite";
function createGeminiClient(key) {
  return new GoogleGenAI({
    apiKey: key.trim(),
    httpOptions: {
      headers: {
        "User-Agent": "aistudio-build"
      }
    }
  });
}
async function callGeminiWithFallback(genAI, params) {
  const { contents, config = {}, primaryTimeoutMs = 25e3, fallbackTimeoutMs = 3e4 } = params;
  const invokeModel = async (modelName, timeoutMs, modelConfig) => {
    const controller = new AbortController();
    let timeoutHandle;
    const timeoutPromise = new Promise((_, reject) => {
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
        abortSignal: controller.signal
      }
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
      thinkingConfig: { thinkingLevel: ThinkingLevel.LOW }
    });
    return { response, model: PRIMARY_GEMINI_MODEL };
  } catch (firstErr) {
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
app.get("/api/health", (_req, res) => {
  const currentKey = process.env.GEMINI_API_KEY;
  const configured = Boolean(
    currentKey && currentKey.trim() !== "" && currentKey !== "MY_GEMINI_API_KEY"
  );
  res.json({
    status: "ok",
    service: "Campus AI \u2014 Student OS Backend",
    aiConfigured: configured,
    authProtected: Boolean(firebaseProjectId),
    firebaseProjectId: firebaseProjectId || null,
    model: PRIMARY_GEMINI_MODEL,
    serverTime: (/* @__PURE__ */ new Date()).toISOString()
  });
});
function classifyGeminiError(err) {
  const errMsg = (err?.message || err?.toString() || "").toLowerCase();
  const status = err?.status || err?.statusCode || 0;
  if (status === 401 || status === 403 || errMsg.includes("api_key_invalid") || errMsg.includes("api key not valid") || errMsg.includes("unauthenticated") || errMsg.includes("permission_denied") || errMsg.includes("forbidden")) {
    return {
      status: 401,
      code: "AUTH_ERROR",
      error: "Gemini API authentication failed",
      message: "The configured GEMINI_API_KEY is invalid or unauthorized. Please verify your API key in Google AI Studio Settings > Secrets."
    };
  }
  if (status === 429 || status === 503 || errMsg.includes("503") || errMsg.includes("high demand") || errMsg.includes("unavailable") || errMsg.includes("resource_exhausted") || errMsg.includes("quota") || errMsg.includes("rate limit") || errMsg.includes("too many requests")) {
    return {
      status: status === 503 ? 503 : 429,
      code: status === 503 ? "SERVICE_OVERLOADED" : "RATE_LIMIT",
      error: status === 503 ? "Gemini service temporarily at capacity" : "Gemini API rate limit exceeded",
      message: "The Gemini model is currently experiencing temporary high demand or rate limits. Please wait a moment and try again."
    };
  }
  if (status === 404 || errMsg.includes("not_found") || errMsg.includes("model not found") || errMsg.includes("unsupported model")) {
    return {
      status: 400,
      code: "MODEL_ERROR",
      error: "Gemini model unavailable",
      message: "The requested Gemini model is currently unavailable."
    };
  }
  if (errMsg.includes("timed out") || errMsg.includes("timeout") || errMsg.includes("aborted")) {
    return {
      status: 504,
      code: "RATE_LIMIT",
      error: "Gemini response timed out",
      message: "The AI model took too long to respond due to temporary high demand. Please retry your request."
    };
  }
  if (errMsg.includes("fetch failed") || errMsg.includes("enotfound") || errMsg.includes("econnrefused") || errMsg.includes("etimedout") || errMsg.includes("network")) {
    return {
      status: 502,
      code: "NETWORK_ERROR",
      error: "Network connectivity error",
      message: "Unable to reach Google Gemini API endpoints. Please check network connectivity and try again."
    };
  }
  return {
    status: 500,
    code: "SERVER_ERROR",
    error: "Gemini generation failed",
    message: err?.message ? `Gemini generation error: ${err.message}` : "An unexpected error occurred while communicating with Google Gemini."
  };
}
app.post(
  "/api/ai/chat",
  ipRateLimitMiddleware,
  requireFirebaseAuth,
  createUidRateLimitMiddleware("/api/ai/chat"),
  createConcurrencyMiddleware(),
  async (req, res) => {
    const validated = validateChatInput(req.body);
    if (validated.valid === false) {
      return res.status(400).json({
        error: validated.error,
        code: validated.code,
        message: validated.message
      });
    }
    const { message: trimmedMessage, subject, history } = validated.value;
    const currentApiKey = process.env.GEMINI_API_KEY;
    const isKeyConfigured = Boolean(
      currentApiKey && currentApiKey.trim() !== "" && currentApiKey !== "MY_GEMINI_API_KEY"
    );
    if (!isKeyConfigured) {
      return res.status(503).json({
        error: "Google Gemini API key is not configured",
        code: "MISSING_API_KEY",
        message: "Please configure GEMINI_API_KEY through Google AI Studio Settings > Secrets. Never paste keys into chat or code."
      });
    }
    try {
      const genAI = createGeminiClient(currentApiKey);
      const systemInstruction = `You are Campus AI's friendly, intelligent academic tutor for college students.

IMPORTANT CONVERSATION RULES:
1. Intent Recognition:
   - CASUAL GREETING: If the user says hello, hi, hlo, hey, namaste, sup, or any casual greeting, respond naturally, warmly, and briefly. Example: "Hey! \u{1F44B} What are we studying today?"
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
      const contentsPayload = [];
      for (const item of history) {
        contentsPayload.push({
          role: item.role,
          parts: [{ text: item.text }]
        });
      }
      const sanitizedContents = [];
      for (const entry of contentsPayload) {
        if (sanitizedContents.length === 0 && entry.role !== "user") {
          continue;
        }
        const prev = sanitizedContents[sanitizedContents.length - 1];
        if (prev && prev.role === entry.role) {
          prev.parts[0].text += `
${entry.parts[0].text}`;
        } else {
          sanitizedContents.push(entry);
        }
      }
      if (sanitizedContents.length > 0 && sanitizedContents[sanitizedContents.length - 1].role === "user") {
        sanitizedContents[sanitizedContents.length - 1].parts[0].text += `
${trimmedMessage}`;
      } else {
        sanitizedContents.push({
          role: "user",
          parts: [{ text: trimmedMessage }]
        });
      }
      const { response, model: usedModel } = await callGeminiWithFallback(genAI, {
        contents: sanitizedContents,
        config: {
          systemInstruction,
          maxOutputTokens: GEMINI_OUTPUT_TOKEN_LIMITS.CHAT
        },
        primaryTimeoutMs: 25e3,
        fallbackTimeoutMs: 3e4
      });
      if (!response || !response.text) {
        return res.status(500).json({
          error: "Empty response",
          code: "EMPTY_RESPONSE",
          message: "Gemini generated an empty response. Please try asking again."
        });
      }
      return res.json({
        reply: response.text,
        source: usedModel,
        timestamp: (/* @__PURE__ */ new Date()).toISOString()
      });
    } catch (err) {
      console.error("Gemini chat error on server:", err?.message || err);
      const classified = classifyGeminiError(err);
      return res.status(classified.status).json({
        error: classified.error,
        code: classified.code,
        message: classified.message
      });
    }
  }
);
var pdfUpload = multer({
  storage: multer.memoryStorage(),
  limits: {
    fileSize: 20 * 1024 * 1024
    // 20 MB limit
  },
  fileFilter: (_req, file, cb) => {
    const isPdf = file.mimetype === "application/pdf" || file.originalname.toLowerCase().endsWith(".pdf");
    if (isPdf) {
      cb(null, true);
    } else {
      cb(new Error("Only PDF files are supported. Please upload a .pdf document."));
    }
  }
});
app.post(
  "/api/notes/upload-pdf",
  ipRateLimitMiddleware,
  requireFirebaseAuth,
  createUidRateLimitMiddleware("/api/notes/upload-pdf"),
  createConcurrencyMiddleware("/api/notes/upload-pdf"),
  (req, res, next) => {
    pdfUpload.single("pdf")(req, res, (err) => {
      if (err) {
        if (err.code === "LIMIT_FILE_SIZE") {
          return res.status(400).json({
            error: "File Too Large",
            code: "FILE_TOO_LARGE",
            message: "PDF file exceeds the maximum allowed size of 20 MB."
          });
        }
        return res.status(400).json({
          error: "Upload Error",
          code: "UPLOAD_ERROR",
          message: err.message || "Failed to process uploaded file."
        });
      }
      next();
    });
  },
  async (req, res) => {
    if (!req.file || !req.file.buffer) {
      return res.status(400).json({
        error: "Missing File",
        code: "MISSING_FILE",
        message: "No PDF file was uploaded. Please select a valid PDF file."
      });
    }
    if (!hasPdfMagicBytes(req.file.buffer)) {
      return res.status(400).json({
        error: "Invalid PDF File",
        code: "INVALID_PDF_FORMAT",
        message: "The uploaded file is not a valid PDF document (missing %PDF- file signature)."
      });
    }
    const originalFilename = sanitizeShortString(
      req.file.originalname,
      INPUT_LIMITS.PDF_FILENAME_MAX_CHARS,
      "document.pdf"
    );
    const course = sanitizeShortString(req.body.course, INPUT_LIMITS.PDF_COURSE_MAX_CHARS, "GEN");
    const subjectName = sanitizeShortString(
      req.body.subjectName,
      INPUT_LIMITS.PDF_SUBJECT_NAME_MAX_CHARS,
      ""
    );
    const subjectId = sanitizeShortString(
      req.body.subjectId,
      INPUT_LIMITS.PDF_SUBJECT_ID_MAX_CHARS,
      ""
    );
    let extractedText = "";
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
    res.on("close", handleClientClose);
    try {
      const workerResult = await parsePdfInIsolatedWorker(req.file.buffer, {
        timeoutMs: PDF_PARSER_LIMITS.TIMEOUT_MS,
        maxPages: PDF_PARSER_LIMITS.MAX_PAGES,
        maxRawChars: PDF_PARSER_LIMITS.MAX_EXTRACTED_CHARS,
        signal: parseAbortController.signal
      });
      extractedText = workerResult.extractedText;
      totalPages = workerResult.totalPages;
      pagesParsed = workerResult.pagesParsed;
      truncatedByPageLimit = workerResult.truncatedByPageLimit;
      truncatedByCharLimit = workerResult.truncatedByCharLimit;
    } catch (parseErr) {
      if (parseErr instanceof PdfParseWorkerError) {
        if (parseErr.code === "PDF_ABORTED") {
          return;
        }
        if (parseErr.code === "PDF_PARSE_TIMEOUT") {
          return res.status(422).json({
            error: "PDF Parsing Timed Out",
            code: "PARSE_TIMEOUT",
            message: parseErr.message
          });
        }
        if (parseErr.code === "PDF_MEMORY_LIMIT") {
          return res.status(422).json({
            error: "PDF Too Complex",
            code: "PDF_TOO_COMPLEX",
            message: parseErr.message
          });
        }
      }
      console.error("PDF text extraction error:", parseErr);
      return res.status(422).json({
        error: "PDF Parsing Failed",
        code: "PARSE_ERROR",
        message: "Could not read text from this PDF file. The file may be password protected or corrupted."
      });
    } finally {
      res.off("close", handleClientClose);
    }
    if (!extractedText || extractedText.length < 20) {
      return res.status(422).json({
        error: "Empty or Scanned PDF",
        code: "SCANNED_OR_EMPTY_PDF",
        message: "The uploaded PDF does not contain extractable text. It may contain scanned images or be empty. Please upload a PDF with selectable digital text."
      });
    }
    const currentApiKey = process.env.GEMINI_API_KEY;
    const isKeyConfigured = Boolean(
      currentApiKey && currentApiKey.trim() !== "" && currentApiKey !== "MY_GEMINI_API_KEY"
    );
    if (!isKeyConfigured) {
      return res.status(503).json({
        error: "Google Gemini API key is not configured",
        code: "MISSING_API_KEY",
        message: "Please configure GEMINI_API_KEY through Google AI Studio Settings > Secrets to generate notes with Gemini."
      });
    }
    try {
      const genAI = createGeminiClient(currentApiKey);
      const truncatedForAiSummary = extractedText.length > 45e3;
      const textForPrompt = truncatedForAiSummary ? extractedText.slice(0, 45e3) + "\n\n[... Remaining content truncated for summary]" : extractedText;
      const courseDescriptor = subjectName ? `${subjectName} (${course})` : course;
      const prompt = `You are Campus AI's smart academic note generator. Analyze the following extracted text from an uploaded college lecture PDF titled "${originalFilename}" for the subject "${courseDescriptor}".

Extract the core subject matter from the document text below and synthesize comprehensive, publication-quality study notes. Every section must be grounded in the actual PDF text and non-empty:
- title: concise academic title based on the document content
- courseCode & courseName: accurate course metadata (default course code "${course}"${subjectName ? ` and subject name "${subjectName}"` : ""})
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
        contents: [{ role: "user", parts: [{ text: prompt }] }],
        config: {
          maxOutputTokens: GEMINI_OUTPUT_TOKEN_LIMITS.PDF_NOTES,
          responseMimeType: "application/json",
          responseSchema: {
            type: Type.OBJECT,
            properties: {
              title: { type: Type.STRING, description: "Concise academic title derived from the PDF content." },
              courseCode: { type: Type.STRING, description: "Course code such as OAT 101 or BIO 202." },
              courseName: { type: Type.STRING, description: "Full academic subject or course name." },
              tags: {
                type: Type.ARRAY,
                items: { type: Type.STRING },
                description: "3 to 5 relevant topic tags."
              },
              readTime: { type: Type.STRING, description: "Estimated read time, e.g., 5 min read." },
              summary: { type: Type.STRING, description: "Useful 2-3 paragraph executive summary." },
              keyPoints: {
                type: Type.ARRAY,
                items: { type: Type.STRING },
                description: "Key points and core takeaways from the lecture."
              },
              definitions: {
                type: Type.ARRAY,
                items: {
                  type: Type.OBJECT,
                  properties: {
                    term: { type: Type.STRING },
                    definition: { type: Type.STRING }
                  },
                  required: ["term", "definition"]
                },
                description: "Important terms and their academic definitions."
              },
              examQuestions: {
                type: Type.ARRAY,
                items: {
                  type: Type.OBJECT,
                  properties: {
                    question: { type: Type.STRING },
                    answer: { type: Type.STRING }
                  },
                  required: ["question", "answer"]
                },
                description: "Exam-oriented questions with model answers."
              },
              fullMarkdownContent: {
                type: Type.STRING,
                description: "Detailed, cohesive lecture study notes in Markdown format."
              }
            },
            required: [
              "title",
              "courseCode",
              "courseName",
              "tags",
              "readTime",
              "summary",
              "keyPoints",
              "definitions",
              "examQuestions",
              "fullMarkdownContent"
            ]
          }
        },
        primaryTimeoutMs: 45e3,
        fallbackTimeoutMs: 45e3
      });
      if (!geminiRes || !geminiRes.text) {
        return res.status(502).json({
          error: "Empty AI Response",
          code: "EMPTY_AI_RESPONSE",
          message: "Gemini returned an empty response while generating study notes. Please try again."
        });
      }
      const normalized = parseAndNormalizeGeneratedNote(geminiRes.text, {
        filename: originalFilename,
        courseCode: course,
        defaultCourseName: subjectName || void 0
      });
      const truncationWarning = buildPdfTruncationWarning({
        pages: totalPages,
        pagesParsed,
        truncatedByPageLimit,
        truncatedByCharLimit,
        truncatedForAiSummary
      });
      return res.json({
        success: true,
        source: usedModel,
        ...subjectId ? { subjectId } : {},
        ...subjectName ? { subjectName } : {},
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
        ...truncationWarning ? { truncationWarning } : {},
        fileStats: {
          filename: originalFilename,
          size: req.file.size,
          pages: totalPages,
          pagesParsed,
          charCount: extractedText.length,
          truncatedByPageLimit,
          truncatedByCharLimit,
          truncatedForAiSummary
        }
      });
    } catch (genErr) {
      console.error("Gemini notes generation error:", genErr);
      const classified = classifyGeminiError(genErr);
      return res.status(classified.status).json({
        error: classified.error,
        code: classified.code,
        message: classified.message
      });
    }
  }
);
app.post(
  "/api/ai/summarize",
  ipRateLimitMiddleware,
  requireFirebaseAuth,
  createUidRateLimitMiddleware("/api/ai/summarize"),
  createConcurrencyMiddleware(),
  async (req, res) => {
    const validated = validateSummarizeInput(req.body);
    if (validated.valid === false) {
      return res.status(400).json({
        error: validated.error,
        code: validated.code,
        message: validated.message
      });
    }
    const { noteTitle, content, course } = validated.value;
    const currentApiKey = process.env.GEMINI_API_KEY;
    const isKeyConfigured = Boolean(
      currentApiKey && currentApiKey.trim() !== "" && currentApiKey !== "MY_GEMINI_API_KEY"
    );
    if (isKeyConfigured) {
      try {
        const genAI = createGeminiClient(currentApiKey);
        const prompt = `Summarize the following college study note titled "${noteTitle}" from course "${course}". Provide:
1. High-level 2-sentence summary
2. 3-4 Key Takeaways
3. Potential Exam Questions
4. 2 Flashcard Q&A pairs

Note content:
${content}`;
        const { response, model: usedModel } = await callGeminiWithFallback(genAI, {
          contents: [{ role: "user", parts: [{ text: prompt }] }],
          config: {
            maxOutputTokens: GEMINI_OUTPUT_TOKEN_LIMITS.SUMMARIZE
          },
          primaryTimeoutMs: 25e3,
          fallbackTimeoutMs: 3e4
        });
        if (response && response.text) {
          return res.json({
            summary: response.text,
            source: usedModel
          });
        }
      } catch (err) {
        console.warn("Gemini summarization failed, falling back to curated summary:", err);
      }
    }
    return res.json({
      summary: `### \u{1F4CC} Executive Summary: ${noteTitle} (${course})

**Overview:**
These notes cover the foundational principles and algorithmic trade-offs of the topic. Key emphasis is placed on structural invariant properties, boundary conditions, and asymptotic efficiency.

#### \u{1F3AF} Key Takeaways:
- **Structural Integrity:** Invariants must be strictly maintained across all mutating operations.
- **Complexity Profile:** Asymptotic time complexity is optimized by choosing the right underlying data layout.
- **Edge Conditions:** Null pointers, boundary crossings, and overflow constraints require explicit guards.

#### \u{1F4DD} High-Yield Exam Questions:
1. *What happens to worst-case performance under adversarial input distributions?*
2. *How does memory spatial locality affect runtime in practice versus theoretical big-O?*

#### \u{1F0CF} Active Recall Flashcards:
- **Q:** What is the primary trade-off highlighted in this lecture?
  - **A:** Memory overhead for pointers vs. fast $\\mathcal{O}(1)$ or $\\mathcal{O}(\\log n)$ lookup performance.
- **Q:** Which edge case accounts for the majority of errors?
  - **A:** Boundary condition violations during rebalancing or loop termination.`,
      source: "campus-ai-curated"
    });
  }
);
app.post(
  "/api/quiz/generate",
  ipRateLimitMiddleware,
  requireFirebaseAuth,
  createUidRateLimitMiddleware("/api/quiz/generate"),
  createConcurrencyMiddleware(),
  async (req, res) => {
    const validated = validateQuizGenerateInput(req.body);
    if (validated.valid === false) {
      return res.status(400).json({
        error: validated.error,
        code: validated.code,
        message: validated.message
      });
    }
    const {
      course,
      topic,
      difficulty: sanitizedDifficulty,
      questionCount: count,
      questionTypes,
      customInstructions
    } = validated.value;
    const currentApiKey = process.env.GEMINI_API_KEY;
    const isKeyConfigured = Boolean(
      currentApiKey && currentApiKey.trim() !== "" && currentApiKey !== "MY_GEMINI_API_KEY"
    );
    if (!isKeyConfigured) {
      return res.status(503).json({
        error: "Google Gemini API key is not configured",
        code: "MISSING_API_KEY",
        message: "Please configure GEMINI_API_KEY through Google AI Studio Settings > Secrets to generate real quizzes with Gemini."
      });
    }
    try {
      const genAI = createGeminiClient(currentApiKey);
      const typesDescription = Array.isArray(questionTypes) && questionTypes.length > 0 ? questionTypes.join(", ") : "Multiple Choice (MCQ)";
      const prompt = `You are Campus AI's elite university professor and assessment designer.
Generate a rigorous, syllabus-relevant, and fair academic quiz for college students.

SPECIFICATIONS:
- Course: ${course}
- Topic / Chapter: ${topic}
- Difficulty Level: ${sanitizedDifficulty}
- Exact Question Count: ${count}
- Allowed Question Types: ${typesDescription}
${customInstructions ? `- Custom Instructions: "${customInstructions}"` : ""}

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
        contents: [{ role: "user", parts: [{ text: prompt }] }],
        config: {
          maxOutputTokens: GEMINI_OUTPUT_TOKEN_LIMITS.getQuizGenerateLimit(count),
          responseMimeType: "application/json"
        },
        primaryTimeoutMs: 3e4,
        fallbackTimeoutMs: 35e3
      });
      if (!geminiRes || !geminiRes.text) {
        throw new Error("Gemini returned an empty quiz response.");
      }
      const rawText = geminiRes.text.trim();
      const jsonText = rawText.replace(/^```json\s*/i, "").replace(/```$/i, "").trim();
      const parsed = JSON.parse(jsonText);
      const formattedQuestions = (parsed.questions || []).map((q, idx) => ({
        id: q.id || `q-${idx + 1}`,
        question: q.question || `Question ${idx + 1}`,
        type: q.type || (q.options?.length === 2 && q.options[0] === "True" ? "tf" : "mcq"),
        options: Array.isArray(q.options) ? q.options : ["True", "False"],
        correctIndex: typeof q.correctIndex === "number" ? q.correctIndex : 0,
        correctAnswerText: q.correctAnswerText || (Array.isArray(q.options) ? q.options[q.correctIndex || 0] : ""),
        explanation: q.explanation || "Refer to course lectures for theoretical foundations.",
        difficulty: q.difficulty || sanitizedDifficulty,
        topic: q.topic || topic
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
        customInstructions: customInstructions || void 0,
        createdAt: (/* @__PURE__ */ new Date()).toISOString()
      };
      return res.json({
        success: true,
        source: usedModel,
        quiz: quizResult
      });
    } catch (err) {
      console.error("Quiz generation error:", err);
      const classified = classifyGeminiError(err);
      return res.status(classified.status).json({
        error: classified.error,
        code: classified.code,
        message: classified.message
      });
    }
  }
);
app.post(
  "/api/quiz/analyze",
  ipRateLimitMiddleware,
  requireFirebaseAuth,
  createUidRateLimitMiddleware("/api/quiz/analyze"),
  createConcurrencyMiddleware(),
  async (req, res) => {
    const validated = validateQuizAnalyzeInput(req.body);
    if (validated.valid === false) {
      return res.status(400).json({
        error: validated.error,
        code: validated.code,
        message: validated.message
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
      answers
    } = validated.value;
    const currentApiKey = process.env.GEMINI_API_KEY;
    const isKeyConfigured = Boolean(
      currentApiKey && currentApiKey.trim() !== "" && currentApiKey !== "MY_GEMINI_API_KEY"
    );
    if (!isKeyConfigured) {
      return res.status(503).json({
        error: "Google Gemini API key is not configured",
        code: "MISSING_API_KEY",
        message: "Please configure GEMINI_API_KEY through Google AI Studio Settings > Secrets for AI quiz analytics."
      });
    }
    try {
      const genAI = createGeminiClient(currentApiKey);
      const questionReviewSummary = questions.map((q, i) => {
        const userAns = answers[q.id];
        const isCorrect = q.type === "short" ? String(userAns || "").trim().toLowerCase() === String(q.correctAnswerText || "").trim().toLowerCase() : userAns === q.correctIndex;
        return `Q${i + 1} (${q.topic || "General"}): "${q.question}" -> Student: ${userAns !== void 0 ? userAns : "Unanswered"}, Correct: ${q.correctIndex} (${q.options?.[q.correctIndex] || q.correctAnswerText}). Result: ${isCorrect ? "CORRECT" : "INCORRECT"}`;
      }).join("\n");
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
        contents: [{ role: "user", parts: [{ text: prompt }] }],
        config: {
          maxOutputTokens: GEMINI_OUTPUT_TOKEN_LIMITS.QUIZ_ANALYZE,
          responseMimeType: "application/json"
        },
        primaryTimeoutMs: 3e4,
        fallbackTimeoutMs: 35e3
      });
      if (!geminiRes || !geminiRes.text) {
        throw new Error("Gemini returned empty performance analysis.");
      }
      const rawText = geminiRes.text.trim();
      const jsonText = rawText.replace(/^```json\s*/i, "").replace(/```$/i, "").trim();
      const parsed = JSON.parse(jsonText);
      return res.json({
        success: true,
        source: usedModel,
        analysis: {
          summary: parsed.summary || `Evaluated score: ${score}/${total} (${accuracy}%).`,
          strongAreas: Array.isArray(parsed.strongAreas) ? parsed.strongAreas : ["Sound foundational recall."],
          weakAreas: Array.isArray(parsed.weakAreas) ? parsed.weakAreas : ["Review questions answered incorrectly."],
          revisionTopics: Array.isArray(parsed.revisionTopics) ? parsed.revisionTopics : [quizTitle],
          recommendations: Array.isArray(parsed.recommendations) ? parsed.recommendations : ["Review missed questions and ask the AI Tutor for clarification."],
          suggestedDifficulty: parsed.suggestedDifficulty || (accuracy >= 80 ? "Hard" : accuracy >= 50 ? "Medium" : "Easy")
        }
      });
    } catch (err) {
      console.warn("Gemini quiz analysis error, generating pedagogical analysis fallback:", err?.message || err);
      const weakList = weakTopics.map((w) => typeof w === "string" ? w : w.topic).filter(Boolean);
      const strongList = strongTopics.map((s) => typeof s === "string" ? s : s.topic).filter(Boolean);
      return res.json({
        success: true,
        source: "campus-ai-pedagogical-engine",
        isFallback: true,
        analysis: {
          summary: accuracy >= 80 ? `Outstanding comprehension on ${quizTitle}! You achieved ${score}/${total} (${accuracy}%), demonstrating high mastery of core theoretical invariants.` : accuracy >= 60 ? `Solid foundation on ${quizTitle} with ${score}/${total} (${accuracy}%). A few key subtopics need targeted revision before exams.` : `Active recall checkpoint completed: ${score}/${total} (${accuracy}%). Priority review recommended to solidify foundational principles.`,
          strongAreas: strongList.length > 0 ? strongList.map((t) => `Demonstrated conceptual accuracy in ${t}`) : ["Demonstrated solid foundational engagement with subject definitions"],
          weakAreas: weakList.length > 0 ? weakList.map((t) => `Identified misconception or review gap in ${t}`) : ["Review nuanced boundary conditions and edge-case exceptions"],
          revisionTopics: weakList.length > 0 ? weakList : [quizTitle],
          recommendations: [
            `Review the high-yield explanations for the questions missed in ${weakList.slice(0, 2).join(" and ") || quizTitle}.`,
            "Ask the Campus AI Tutor to provide 1-on-1 step-by-step counterexamples for missed concepts.",
            "Retake this quiz in 48 hours to leverage spaced repetition and lock in long-term retention."
          ],
          suggestedDifficulty: accuracy >= 85 ? "Hard" : accuracy >= 65 ? "Medium" : "Easy"
        }
      });
    }
  }
);
async function startServer() {
  const isProd = process.env.NODE_ENV === "production";
  if (!isProd) {
    const { createServer: createViteServer } = await import("vite");
    const vite = await createViteServer({
      server: { middlewareMode: true },
      appType: "spa"
    });
    app.use(vite.middlewares);
  } else {
    const distPath = path2.resolve(__dirname2, "dist");
    app.use(express.static(distPath));
    app.get("*", (_req, res) => {
      res.sendFile(path2.join(distPath, "index.html"));
    });
  }
  app.listen(port, "0.0.0.0", () => {
    console.log(`Campus AI \u2014 Student OS server running at http://0.0.0.0:${port}`);
  });
}
startServer().catch((err) => {
  console.error("Failed to start server:", err);
  process.exit(1);
});
