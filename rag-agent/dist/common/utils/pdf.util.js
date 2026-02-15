"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
exports.extractTextFromPdf = extractTextFromPdf;
exports.splitTextIntoChunks = splitTextIntoChunks;
exports.processPdf = processPdf;
const pdf_parse_1 = require("pdf-parse");
async function extractTextFromPdf(buffer) {
    const parser = new pdf_parse_1.PDFParse({ data: new Uint8Array(buffer) });
    const result = await parser.getText();
    await parser.destroy();
    return {
        text: result.text,
        numPages: result.total,
        pages: result.pages.map((p) => ({ num: p.num, text: p.text })),
    };
}
function splitTextIntoChunks(text, chunkSize = 1000, chunkOverlap = 200) {
    const cleaned = text.replace(/\s+/g, ' ').trim();
    if (cleaned.length <= chunkSize) {
        return cleaned.length > 0 ? [cleaned] : [];
    }
    const chunks = [];
    let start = 0;
    while (start < cleaned.length) {
        let end = start + chunkSize;
        if (end >= cleaned.length) {
            chunks.push(cleaned.slice(start).trim());
            break;
        }
        const segment = cleaned.slice(start, end);
        const lastSentenceEnd = Math.max(segment.lastIndexOf('. '), segment.lastIndexOf('! '), segment.lastIndexOf('? '), segment.lastIndexOf('.\n'));
        if (lastSentenceEnd > chunkSize * 0.3) {
            end = start + lastSentenceEnd + 1;
        }
        const chunk = cleaned.slice(start, end).trim();
        if (chunk.length > 0) {
            chunks.push(chunk);
        }
        start = end - chunkOverlap;
        if (start <= (chunks.length > 1 ? end - chunkSize : 0)) {
            start = end;
        }
    }
    return chunks;
}
function getPageForOffset(offset, pages) {
    let charCount = 0;
    for (const page of pages) {
        charCount += page.text.length;
        if (offset < charCount) {
            return page.num;
        }
    }
    return pages.length > 0 ? pages[pages.length - 1].num : 1;
}
async function processPdf(buffer, filename, options) {
    const { chunkSize = 1000, chunkOverlap = 200 } = options ?? {};
    const { text, numPages, pages } = await extractTextFromPdf(buffer);
    if (!text || text.trim().length === 0) {
        return [];
    }
    const textChunks = splitTextIntoChunks(text, chunkSize, chunkOverlap);
    let charOffset = 0;
    const pdfChunks = textChunks.map((content, index) => {
        const page = getPageForOffset(charOffset, pages);
        charOffset += content.length;
        return {
            content,
            metadata: {
                source: filename,
                type: 'pdf',
                page,
                chunkIndex: index,
                totalChunks: textChunks.length,
            },
        };
    });
    return pdfChunks;
}
//# sourceMappingURL=pdf.util.js.map