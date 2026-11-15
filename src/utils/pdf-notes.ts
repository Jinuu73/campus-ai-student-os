import { SmartNote } from '../data/mockData';

export interface PdfDefinitionItem {
  term: string;
  definition: string;
}

export interface PdfExamQuestionItem {
  question: string;
  answer: string;
}

export interface NormalizedPdfNote {
  title: string;
  courseCode: string;
  courseName: string;
  tags: string[];
  readTime: string;
  summary: string;
  keyPoints: string[];
  definitions: PdfDefinitionItem[];
  examQuestions: PdfExamQuestionItem[];
  content: string;
}

export interface PdfTruncationInfo {
  pages?: number;
  pagesParsed?: number;
  truncatedByPageLimit?: boolean;
  truncatedByCharLimit?: boolean;
  truncatedForAiSummary?: boolean;
}

export interface PdfUploadApiResponse {
  success: boolean;
  source?: string;
  title: string;
  courseCode: string;
  courseName: string;
  tags: string[];
  readTime: string;
  summary: string;
  keyPoints: string[];
  definitions: PdfDefinitionItem[];
  examQuestions: PdfExamQuestionItem[];
  content: string;
  truncationWarning?: string;
  fileStats: {
    filename: string;
    size: number;
    pages?: number;
    pagesParsed?: number;
    charCount: number;
    truncatedByPageLimit?: boolean;
    truncatedByCharLimit?: boolean;
    truncatedForAiSummary?: boolean;
  };
}

export function buildPdfTruncationWarning(info: PdfTruncationInfo): string | undefined {
  const truncatedByPage = Boolean(info.truncatedByPageLimit);
  const truncatedByChar = Boolean(info.truncatedByCharLimit);
  const truncatedForSummary = Boolean(info.truncatedForAiSummary);

  if (!truncatedByPage && !truncatedByChar && !truncatedForSummary) {
    return undefined;
  }

  const parts: string[] = [];
  if (truncatedByPage) {
    const parsedLabel =
      typeof info.pagesParsed === 'number' && info.pagesParsed > 0
        ? `the first ${info.pagesParsed}`
        : 'the first 100';
    const totalLabel =
      typeof info.pages === 'number' && info.pages > 0 ? ` of ${info.pages}` : '';
    parts.push(
      `Only ${parsedLabel}${totalLabel} pages were extracted (100-page upload limit).`
    );
  }
  if (truncatedByChar || truncatedForSummary) {
    parts.push(
      'Because this PDF is very text-heavy, only the opening portion of the extracted text was sent to Gemini for note synthesis.'
    );
  }
  parts.push('For complete coverage, split long textbooks into smaller chapter PDFs.');
  return parts.join(' ');
}

const DEFAULT_SUBJECT_LABEL = 'Academic Course';

/**
 * Strips pdf-parse v2 page footer markers (`-- 1 of 3 --`) and normalizes
 * whitespace so blank/scanned PDFs are not mistaken for extractable text.
 */
export function cleanExtractedPdfText(rawText: string): string {
  if (typeof rawText !== 'string') return '';
  return rawText
    .replace(/\r\n/g, '\n')
    .replace(/--\s*\d+\s+of\s+\d+\s*--/g, '')
    .replace(/[ \t]+\n/g, '\n')
    .replace(/\n{3,}/g, '\n\n')
    .trim();
}

function stripMarkdownFences(raw: string): string {
  const trimmed = raw.trim();
  const fencedMatch = trimmed.match(/^```(?:json)?\s*([\s\S]*?)\s*```$/i);
  if (fencedMatch) {
    return fencedMatch[1].trim();
  }
  return trimmed;
}

function extractFirstJsonObject(raw: string): unknown {
  const cleaned = stripMarkdownFences(raw);
  try {
    return JSON.parse(cleaned);
  } catch {
    const firstBrace = cleaned.indexOf('{');
    const lastBrace = cleaned.lastIndexOf('}');
    if (firstBrace !== -1 && lastBrace > firstBrace) {
      return JSON.parse(cleaned.slice(firstBrace, lastBrace + 1));
    }
    throw new Error('AI response did not contain valid JSON.');
  }
}

function asNonEmptyString(val: unknown): string {
  return typeof val === 'string' ? val.trim() : '';
}

function normalizeTags(rawTags: unknown): string[] {
  if (!Array.isArray(rawTags)) return ['PDF Upload', 'Smart Notes', 'Exam Prep'];
  const cleaned = rawTags
    .map((item) => (typeof item === 'string' ? item.trim() : ''))
    .filter(Boolean)
    .slice(0, 8);
  return cleaned.length > 0 ? cleaned : ['PDF Upload', 'Smart Notes', 'Exam Prep'];
}

function normalizeKeyPoints(raw: unknown): string[] {
  if (!Array.isArray(raw)) return [];
  return raw
    .map((item) => {
      if (typeof item === 'string') return item.trim();
      if (item && typeof item === 'object') {
        const record = item as Record<string, unknown>;
        return asNonEmptyString(record.point || record.text || record.concept || record.title);
      }
      return '';
    })
    .filter(Boolean)
    .slice(0, 30);
}

function normalizeDefinitions(raw: unknown): PdfDefinitionItem[] {
  if (!Array.isArray(raw)) return [];
  return raw
    .map((item) => {
      if (!item || typeof item !== 'object') return null;
      const record = item as Record<string, unknown>;
      const term = asNonEmptyString(record.term || record.name || record.concept);
      const definition = asNonEmptyString(record.definition || record.explanation || record.meaning);
      if (!term || !definition) return null;
      return { term, definition };
    })
    .filter((item): item is PdfDefinitionItem => item !== null)
    .slice(0, 40);
}

function normalizeExamQuestions(raw: unknown): PdfExamQuestionItem[] {
  if (!Array.isArray(raw)) return [];
  return raw
    .map((item) => {
      if (!item || typeof item !== 'object') return null;
      const record = item as Record<string, unknown>;
      const question = asNonEmptyString(record.question || record.prompt);
      const answer = asNonEmptyString(record.answer || record.solution || record.modelAnswer);
      if (!question || !answer) return null;
      return { question, answer };
    })
    .filter((item): item is PdfExamQuestionItem => item !== null)
    .slice(0, 30);
}

/**
 * Parses and normalizes Gemini's JSON response into a complete, non-empty SmartNote
 * payload containing title, course info, summary, detailed notes, key points,
 * definitions, and exam questions. Throws if AI output lacks meaningful study content.
 */
export function parseAndNormalizeGeneratedNote(
  rawModelText: string,
  defaults: {
    filename: string;
    courseCode: string;
    defaultCourseName?: string;
  }
): NormalizedPdfNote {
  if (typeof rawModelText !== 'string' || !rawModelText.trim()) {
    throw new Error('Gemini returned an empty response while synthesizing PDF notes.');
  }

  let parsedUnknown = extractFirstJsonObject(rawModelText);
  if (Array.isArray(parsedUnknown)) {
    parsedUnknown = parsedUnknown[0];
  }
  if (!parsedUnknown || typeof parsedUnknown !== 'object') {
    throw new Error('Gemini returned an invalid structured note format.');
  }

  const record = parsedUnknown as Record<string, unknown>;
  const fallbackTitle =
    defaults.filename.replace(/\.[^/.]+$/, '').replace(/[_-]+/g, ' ').trim() ||
    'Uploaded PDF Study Notes';

  const courseCode = defaults.courseCode || asNonEmptyString(record.courseCode) || 'GEN';
  const courseName =
    defaults.defaultCourseName ||
    asNonEmptyString(record.courseName) ||
    DEFAULT_SUBJECT_LABEL;
  const title = asNonEmptyString(record.title) || fallbackTitle;
  const tags = normalizeTags(record.tags);
  const readTime = asNonEmptyString(record.readTime) || '5 min read';

  const keyPoints = normalizeKeyPoints(record.keyPoints);
  const definitions = normalizeDefinitions(record.definitions);
  const examQuestions = normalizeExamQuestions(record.examQuestions);

  let summary = asNonEmptyString(record.summary || record.executiveSummary);
  let detailedBody = asNonEmptyString(
    record.fullMarkdownContent || record.content || record.markdown || record.studyNotes
  );

  if (!summary && detailedBody) {
    summary = detailedBody.replace(/^#+\s*/gm, '').slice(0, 320).trim();
  }
  if (!detailedBody && summary) {
    detailedBody = summary;
  }

  if (!detailedBody || detailedBody.length < 20) {
    throw new Error(
      'AI note synthesis returned insufficient study content from the uploaded PDF.'
    );
  }

  // Ensure the stored note body includes the Executive Summary when not already present
  let fullContent = detailedBody;
  if (summary && !detailedBody.toLowerCase().includes('executive summary')) {
    const firstSentence = summary.split(/[.!?]/)[0]?.trim().toLowerCase() || '';
    if (!firstSentence || !detailedBody.toLowerCase().includes(firstSentence)) {
      fullContent = `## Executive Summary\n${summary}\n\n---\n\n${detailedBody}`;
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
    content: fullContent,
  };
}

export function buildNoteExcerpt(summary?: string, content?: string, maxLen = 140): string {
  const source = (summary || content || '')
    .replace(/^#+\s*/gm, '')
    .replace(/\s+/g, ' ')
    .trim();
  if (!source) {
    return 'Structured study notes generated from uploaded document.';
  }
  if (source.length <= maxLen) return source;
  return `${source.slice(0, maxLen).trimEnd()}...`;
}

/**
 * Validates the HTTP response from `/api/notes/upload-pdf` before creating any UI
 * card or saving to Firestore so empty/non-JSON responses never produce "..." cards.
 */
export function validatePdfUploadApiResponse(
  status: number,
  ok: boolean,
  rawBodyText: string
): PdfUploadApiResponse {
  let parsed: Record<string, unknown>;
  try {
    parsed = JSON.parse(rawBodyText) as Record<string, unknown>;
  } catch {
    throw new Error(
      ok
        ? 'The server returned an unexpected non-JSON response while processing your PDF.'
        : `Server error (${status}) while processing PDF.`
    );
  }

  if (!ok) {
    const errMessage =
      asNonEmptyString(parsed.message) ||
      asNonEmptyString(parsed.error) ||
      `Server error (${status})`;
    throw new Error(errMessage);
  }

  if (parsed.success !== true) {
    throw new Error(
      asNonEmptyString(parsed.message) ||
        'PDF processing did not complete successfully.'
    );
  }

  const fileStats = (parsed.fileStats || {}) as Record<string, unknown>;
  const charCount = Number(fileStats.charCount) || 0;
  if (charCount < 20) {
    throw new Error(
      'No readable text could be extracted from the uploaded PDF. Please upload a PDF with selectable digital text.'
    );
  }

  const summary = asNonEmptyString(parsed.summary);
  const content = asNonEmptyString(parsed.content);
  if (!content && !summary) {
    throw new Error('AI did not return generated study notes for this PDF. Please try again.');
  }

  const title = asNonEmptyString(parsed.title);
  if (!title) {
    throw new Error('AI response is missing a note title.');
  }

  const pages = typeof fileStats.pages === 'number' ? fileStats.pages : undefined;
  const pagesParsed =
    typeof fileStats.pagesParsed === 'number' ? fileStats.pagesParsed : undefined;
  const truncatedByPageLimit = Boolean(fileStats.truncatedByPageLimit);
  const truncatedByCharLimit = Boolean(fileStats.truncatedByCharLimit);
  const truncatedForAiSummary = Boolean(fileStats.truncatedForAiSummary);
  const truncationWarning =
    asNonEmptyString(parsed.truncationWarning) ||
    buildPdfTruncationWarning({
      pages,
      pagesParsed,
      truncatedByPageLimit,
      truncatedByCharLimit,
      truncatedForAiSummary,
    });

  return {
    success: true,
    source: asNonEmptyString(parsed.source) || undefined,
    title,
    courseCode: asNonEmptyString(parsed.courseCode) || 'GEN',
    courseName: asNonEmptyString(parsed.courseName) || 'Academic Course',
    tags: normalizeTags(parsed.tags),
    readTime: asNonEmptyString(parsed.readTime) || '4 min read',
    summary: summary || buildNoteExcerpt(undefined, content, 260),
    keyPoints: normalizeKeyPoints(parsed.keyPoints),
    definitions: normalizeDefinitions(parsed.definitions),
    examQuestions: normalizeExamQuestions(parsed.examQuestions),
    content: content || summary,
    ...(truncationWarning ? { truncationWarning } : {}),
    fileStats: {
      filename: asNonEmptyString(fileStats.filename) || 'document.pdf',
      size: Number(fileStats.size) || 0,
      pages,
      ...(pagesParsed !== undefined ? { pagesParsed } : {}),
      charCount,
      truncatedByPageLimit,
      truncatedByCharLimit,
      truncatedForAiSummary,
    },
  };
}

export function createSmartNoteFromPdfResponse(
  id: string,
  data: PdfUploadApiResponse,
  fallbackFile: { name: string; size: number },
  selectedSubject: { id?: string; code: string; name?: string }
): SmartNote {
  const content = data.content.trim();
  const summary = data.summary.trim();
  const resolvedCode = selectedSubject.code || data.courseCode || 'GEN';
  const resolvedName = selectedSubject.name || data.courseName || DEFAULT_SUBJECT_LABEL;
  const truncationWarning =
    data.truncationWarning || buildPdfTruncationWarning(data.fileStats);

  return {
    id,
    ...(selectedSubject.id ? { subjectId: selectedSubject.id } : {}),
    subjectName: resolvedName,
    courseCode: resolvedCode,
    courseName: resolvedName,
    title: data.title,
    date: 'Just now',
    readTime: data.readTime || '4 min read',
    tags: data.tags.length > 0 ? data.tags : ['PDF Upload', 'Smart Notes', 'Exam Prep'],
    excerpt: buildNoteExcerpt(summary, content, 140),
    content,
    keyPoints: data.keyPoints,
    definitions: data.definitions,
    examQuestions: data.examQuestions,
    fileStats: {
      filename: data.fileStats.filename || fallbackFile.name,
      size: data.fileStats.size || fallbackFile.size,
      pages: data.fileStats.pages,
      ...(data.fileStats.pagesParsed !== undefined
        ? { pagesParsed: data.fileStats.pagesParsed }
        : {}),
      ...(data.fileStats.truncatedByPageLimit ? { truncatedByPageLimit: true } : {}),
      ...(data.fileStats.truncatedByCharLimit ? { truncatedByCharLimit: true } : {}),
      ...(data.fileStats.truncatedForAiSummary ? { truncatedForAiSummary: true } : {}),
      ...(truncationWarning ? { truncationWarning } : {}),
      ...(selectedSubject.id ? { subjectId: selectedSubject.id } : {}),
      subjectName: resolvedName,
    },
  };
}
