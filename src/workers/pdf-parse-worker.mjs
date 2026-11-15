import { parentPort, workerData } from 'node:worker_threads';
import { PDFParse } from 'pdf-parse';

async function run() {
  const { data, maxPages = 100, maxRawChars = 120_000 } = workerData || {};
  if (!data || !(data instanceof Uint8Array)) {
    throw new Error('Invalid PDF buffer passed to worker.');
  }

  const parser = new PDFParse({
    data,
    isEvalSupported: false,
    stopAtErrors: false,
    verbosity: 0,
  });

  try {
    const safeMaxPages = Math.max(1, Math.floor(Number(maxPages) || 100));
    const parseResult = await parser.getText({ first: safeMaxPages });
    const rawText = typeof parseResult?.text === 'string' ? parseResult.text : '';
    const totalPages = Math.max(1, Number(parseResult?.total) || 1);
    const pagesParsed = Array.isArray(parseResult?.pages)
      ? parseResult.pages.length
      : Math.min(totalPages, safeMaxPages);

    const boundedText =
      rawText.length > maxRawChars ? rawText.slice(0, maxRawChars) : rawText;

    parentPort?.postMessage({
      ok: true,
      text: boundedText,
      totalPages,
      pagesParsed,
      truncatedByPageLimit: totalPages > safeMaxPages,
      truncatedByCharLimit: rawText.length > maxRawChars,
    });
  } finally {
    await parser.destroy().catch(() => {});
  }
}

run().catch((err) => {
  parentPort?.postMessage({
    ok: false,
    error: err instanceof Error ? err.message : String(err),
  });
});
