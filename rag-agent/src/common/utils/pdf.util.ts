import { PDFParse } from 'pdf-parse';

export interface PdfChunk {
  content: string;
  metadata: {
    source: string;
    type: 'pdf';
    page: number;
    chunkIndex: number;
    totalChunks?: number;
  };
}

/**
 * Extract text from a PDF buffer using pdf-parse v2.
 */
export async function extractTextFromPdf(
  buffer: Buffer,
): Promise<{ text: string; numPages: number; pages: { num: number; text: string }[] }> {
  const parser = new PDFParse({ data: new Uint8Array(buffer) });
  const result = await parser.getText();
  await parser.destroy();

  return {
    text: result.text,
    numPages: result.total,
    pages: result.pages.map((p) => ({ num: p.num, text: p.text })),
  };
}

/**
 * Split text into overlapping chunks of roughly `chunkSize` characters,
 * breaking at sentence boundaries where possible.
 */
export function splitTextIntoChunks(
  text: string,
  chunkSize = 1000,
  chunkOverlap = 200,
): string[] {
  // Clean up the text: normalize whitespace
  const cleaned = text.replace(/\s+/g, ' ').trim();

  if (cleaned.length <= chunkSize) {
    return cleaned.length > 0 ? [cleaned] : [];
  }

  const chunks: string[] = [];
  let start = 0;

  while (start < cleaned.length) {
    let end = start + chunkSize;

    if (end >= cleaned.length) {
      chunks.push(cleaned.slice(start).trim());
      break;
    }

    // Try to break at a sentence boundary (. ! ? followed by space)
    const segment = cleaned.slice(start, end);
    const lastSentenceEnd = Math.max(
      segment.lastIndexOf('. '),
      segment.lastIndexOf('! '),
      segment.lastIndexOf('? '),
      segment.lastIndexOf('.\n'),
    );

    if (lastSentenceEnd > chunkSize * 0.3) {
      // Found a good break point in the latter portion
      end = start + lastSentenceEnd + 1;
    }

    const chunk = cleaned.slice(start, end).trim();
    if (chunk.length > 0) {
      chunks.push(chunk);
    }

    // Move forward with overlap
    start = end - chunkOverlap;
    if (start <= (chunks.length > 1 ? end - chunkSize : 0)) {
      start = end; // Prevent infinite loop
    }
  }

  return chunks;
}

/**
 * Given a character offset in the full text, determine which page it belongs to.
 */
function getPageForOffset(
  offset: number,
  pages: { num: number; text: string }[],
): number {
  let charCount = 0;
  for (const page of pages) {
    charCount += page.text.length;
    if (offset < charCount) {
      return page.num;
    }
  }
  return pages.length > 0 ? pages[pages.length - 1].num : 1;
}

/**
 * Extract text from a PDF buffer and split it into chunks with metadata.
 */
export async function processPdf(
  buffer: Buffer,
  filename: string,
  options?: { chunkSize?: number; chunkOverlap?: number },
): Promise<PdfChunk[]> {
  const { chunkSize = 1000, chunkOverlap = 200 } = options ?? {};

  const { text, numPages, pages } = await extractTextFromPdf(buffer);

  if (!text || text.trim().length === 0) {
    return [];
  }

  const textChunks = splitTextIntoChunks(text, chunkSize, chunkOverlap);

  // Track approximate character offset for page mapping
  let charOffset = 0;

  const pdfChunks: PdfChunk[] = textChunks.map((content, index) => {
    const page = getPageForOffset(charOffset, pages);
    charOffset += content.length;

    return {
      content,
      metadata: {
        source: filename,
        type: 'pdf' as const,
        page,
        chunkIndex: index,
        totalChunks: textChunks.length,
      },
    };
  });

  return pdfChunks;
}
