import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { Worker } from 'node:worker_threads';
import { cleanExtractedPdfText } from './pdf-notes';
import { PDF_PARSER_LIMITS } from './server-protection';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

export function resolveDefaultWorkerPath(baseDir = __dirname, cwd = process.cwd()): string {
  const candidates = [
    // Running directly from src/utils/pdf-worker-runner.ts (tsx dev & unit tests)
    path.resolve(baseDir, '../workers/pdf-parse-worker.mjs'),
    // Running from compiled / bundled server.js at repository root (production)
    path.resolve(baseDir, 'src/workers/pdf-parse-worker.mjs'),
    // CWD fallbacks
    path.resolve(cwd, 'src/workers/pdf-parse-worker.mjs'),
    path.resolve(cwd, 'workers/pdf-parse-worker.mjs'),
  ];
  for (const candidate of candidates) {
    if (fs.existsSync(candidate)) {
      return candidate;
    }
  }
  return candidates[0];
}

const DEFAULT_WORKER_PATH = resolveDefaultWorkerPath();

export type PdfWorkerErrorCode =
  | 'PDF_PARSE_TIMEOUT'
  | 'PDF_MEMORY_LIMIT'
  | 'PDF_ABORTED'
  | 'PDF_PARSE_ERROR';

export class PdfParseWorkerError extends Error {
  readonly code: PdfWorkerErrorCode;

  constructor(code: PdfWorkerErrorCode, message: string) {
    super(message);
    this.name = 'PdfParseWorkerError';
    this.code = code;
  }
}

export interface PdfWorkerParseResult {
  extractedText: string;
  totalPages: number;
  pagesParsed: number;
  truncatedByPageLimit: boolean;
  truncatedByCharLimit: boolean;
}

export interface PdfWorkerOptions {
  timeoutMs?: number;
  maxPages?: number;
  maxRawChars?: number;
  workerPath?: string;
  signal?: AbortSignal;
  resourceLimits?: {
    maxOldGenerationSizeMb?: number;
    maxYoungGenerationSizeMb?: number;
  };
}

/**
 * Extracts text from a PDF buffer inside an isolated Node worker_threads Worker.
 * Unlike Promise.race() alone, timing out or aborting calls worker.terminate(),
 * immediately halting V8 execution inside the worker isolate and freeing its memory.
 */
export function parsePdfInIsolatedWorker(
  buffer: Buffer | Uint8Array,
  options: PdfWorkerOptions = {}
): Promise<PdfWorkerParseResult> {
  const timeoutMs = options.timeoutMs ?? PDF_PARSER_LIMITS.TIMEOUT_MS;
  const maxPages = options.maxPages ?? PDF_PARSER_LIMITS.MAX_PAGES;
  const maxRawChars = options.maxRawChars ?? PDF_PARSER_LIMITS.MAX_EXTRACTED_CHARS;
  const workerPath = options.workerPath ?? DEFAULT_WORKER_PATH;
  const resourceLimits = {
    maxOldGenerationSizeMb:
      options.resourceLimits?.maxOldGenerationSizeMb ?? PDF_PARSER_LIMITS.WORKER_MAX_OLD_GEN_MB,
    maxYoungGenerationSizeMb:
      options.resourceLimits?.maxYoungGenerationSizeMb ?? PDF_PARSER_LIMITS.WORKER_MAX_YOUNG_GEN_MB,
  };

  if (options.signal?.aborted) {
    return Promise.reject(
      new PdfParseWorkerError('PDF_ABORTED', 'PDF upload was aborted before parsing started.')
    );
  }

  return new Promise<PdfWorkerParseResult>((resolve, reject) => {
    let settled = false;
    let timeoutHandle: ReturnType<typeof setTimeout> | undefined;

    // Copy into an independent Uint8Array so worker execution never mutates Multer's buffer reference
    const dataCopy = new Uint8Array(buffer);

    const worker = new Worker(workerPath, {
      workerData: {
        data: dataCopy,
        maxPages,
        maxRawChars,
      },
      resourceLimits,
    });

    const cleanup = () => {
      if (timeoutHandle) {
        clearTimeout(timeoutHandle);
        timeoutHandle = undefined;
      }
      if (options.signal) {
        options.signal.removeEventListener('abort', onAbort);
      }
      worker.removeAllListeners('message');
      worker.removeAllListeners('error');
      worker.removeAllListeners('exit');
    };

    const failAndTerminate = (err: PdfParseWorkerError) => {
      if (settled) return;
      settled = true;
      cleanup();
      worker
        .terminate()
        .catch(() => {})
        .finally(() => {
          reject(err);
        });
    };

    const onAbort = () => {
      failAndTerminate(
        new PdfParseWorkerError('PDF_ABORTED', 'Client disconnected while parsing the PDF.')
      );
    };

    if (options.signal) {
      options.signal.addEventListener('abort', onAbort, { once: true });
    }

    timeoutHandle = setTimeout(() => {
      failAndTerminate(
        new PdfParseWorkerError(
          'PDF_PARSE_TIMEOUT',
          `PDF parsing exceeded the ${Math.round(timeoutMs / 1000)}s processing timeout and was stopped. Try splitting very large or complex PDFs into smaller chapters.`
        )
      );
    }, timeoutMs);

    worker.once('message', (msg: any) => {
      if (settled) return;
      settled = true;
      cleanup();

      // Terminate worker cleanly after completion so no lingering handles survive
      worker.terminate().catch(() => {});

      if (!msg || msg.ok !== true) {
        reject(
          new PdfParseWorkerError(
            'PDF_PARSE_ERROR',
            msg?.error || 'Failed to parse PDF inside isolated worker.'
          )
        );
        return;
      }

      const cleaned = cleanExtractedPdfText(typeof msg.text === 'string' ? msg.text : '');
      resolve({
        extractedText: cleaned,
        totalPages: Number(msg.totalPages) || 1,
        pagesParsed: Number(msg.pagesParsed) || 1,
        truncatedByPageLimit: Boolean(msg.truncatedByPageLimit),
        truncatedByCharLimit: Boolean(msg.truncatedByCharLimit),
      });
    });

    worker.once('error', (err: any) => {
      const errMsg = String(err?.message || err || '').toLowerCase();
      const isMemoryLimit =
        err?.code === 'ERR_WORKER_OUT_OF_MEMORY' ||
        errMsg.includes('heap') ||
        errMsg.includes('memory');
      failAndTerminate(
        new PdfParseWorkerError(
          isMemoryLimit ? 'PDF_MEMORY_LIMIT' : 'PDF_PARSE_ERROR',
          isMemoryLimit
            ? 'This PDF exceeded the server parsing memory limit. Please upload a smaller or simpler PDF.'
            : err?.message || 'PDF parser worker encountered an error.'
        )
      );
    });

    worker.once('exit', (exitCode) => {
      if (settled) return;
      if (exitCode !== 0) {
        settled = true;
        cleanup();
        reject(
          new PdfParseWorkerError(
            'PDF_PARSE_ERROR',
            `PDF parser worker stopped unexpectedly (exit code ${exitCode}).`
          )
        );
      }
    });
  });
}
