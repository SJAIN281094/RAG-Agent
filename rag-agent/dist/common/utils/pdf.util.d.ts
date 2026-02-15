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
export declare function extractTextFromPdf(buffer: Buffer): Promise<{
    text: string;
    numPages: number;
    pages: {
        num: number;
        text: string;
    }[];
}>;
export declare function splitTextIntoChunks(text: string, chunkSize?: number, chunkOverlap?: number): string[];
export declare function processPdf(buffer: Buffer, filename: string, options?: {
    chunkSize?: number;
    chunkOverlap?: number;
}): Promise<PdfChunk[]>;
