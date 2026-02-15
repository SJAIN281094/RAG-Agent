import {
  Injectable,
  Logger,
  NotFoundException,
  BadRequestException,
} from '@nestjs/common';
import { v4 as uuidv4 } from 'uuid';
import { MilvusService, COLLECTION_NAME } from '../milvus/milvus.service';
import { OpenAIService } from '../openai/openai.service';
import { InsertDocumentsDto, SearchDocumentsDto, AskQuestionDto } from './dto';
import { processPdf } from '../common/utils/pdf.util';

@Injectable()
export class DocumentsService {
  private readonly logger = new Logger(DocumentsService.name);

  constructor(
    private readonly milvusService: MilvusService,
    private readonly openAIService: OpenAIService,
  ) {}

  /**
   * Insert one or more documents. Generates embeddings and stores in Milvus.
   */
  async insertDocuments(dto: InsertDocumentsDto) {
    const { documents } = dto;

    // Generate embeddings for all documents in batch
    const contents = documents.map((d) => d.content);
    this.logger.log(
      `Generating embeddings for ${contents.length} document(s)...`,
    );
    const embeddings = await this.openAIService.generateEmbeddings(contents);
    this.logger.log(
      `Embeddings generated. Dimensions: ${embeddings[0]?.length}`,
    );

    const ids = documents.map(() => uuidv4());

    const rows = documents.map((doc, i) => ({
      id: ids[i],
      content: doc.content,
      metadata: doc.metadata ?? {},
      embedding: embeddings[i],
    }));

    const result = await this.milvusService.insert({
      collection_name: COLLECTION_NAME,
      data: rows,
    });

    this.logger.log(`Inserted ${documents.length} document(s)`);

    return {
      message: `Successfully inserted ${documents.length} document(s)`,
      ids,
      insertCount: result.insert_cnt,
    };
  }

  /**
   * Semantic search: embed the query then search Milvus for similar documents.
   */
  async searchDocuments(dto: SearchDocumentsDto) {
    const { query, topK = 5, minScore = 0.6, filter } = dto;

    this.logger.log(`Generating embedding for query: "${query}"`);
    const queryEmbedding = await this.openAIService.generateEmbedding(query);
    this.logger.log(`Query embedding dimensions: ${queryEmbedding.length}`);

    const searchParams: any = {
      collection_name: COLLECTION_NAME,
      data: [queryEmbedding],
      limit: topK,
      output_fields: ['id', 'content', 'metadata'],
    };

    if (filter) {
      searchParams.filter = filter;
    }

    const results = await this.milvusService.search(searchParams);

    // Filter out results below the minimum similarity score
    const filteredResults = results.results
      .map(
        (hit: {
          id: string;
          score: number;
          content: string;
          metadata: Record<string, any>;
        }) => ({
          id: hit.id,
          score: hit.score,
          content: hit.content,
          metadata: hit.metadata,
        }),
      )
      .filter((hit) => hit.score >= minScore);

    this.logger.log(
      `Search: ${results.results.length} raw hit(s), ${filteredResults.length} above minScore=${minScore}`,
    );

    return {
      query,
      results: filteredResults,
    };
  }

  /**
   * Get a single document by ID.
   */
  async getDocumentById(id: string) {
    const result = await this.milvusService.get({
      collection_name: COLLECTION_NAME,
      ids: [id],
      output_fields: ['id', 'content', 'metadata'],
    });

    if (!result.data || result.data.length === 0) {
      throw new NotFoundException(`Document with id "${id}" not found`);
    }

    return result.data[0];
  }

  /**
   * List documents with optional filter and pagination.
   */
  async listDocuments(options?: {
    filter?: string;
    limit?: number;
    offset?: number;
  }) {
    const { filter, limit = 20, offset = 0 } = options ?? {};

    const queryParams: any = {
      collection_name: COLLECTION_NAME,
      output_fields: ['id', 'content', 'metadata'],
      limit,
      offset,
    };

    // Use filter if provided, otherwise match all
    queryParams.filter = filter || 'id != ""';

    const result = await this.milvusService.query(queryParams);

    return {
      data: result.data,
      count: result.data.length,
    };
  }

  /**
   * Delete documents by IDs.
   */
  async deleteDocuments(ids: string[]) {
    const result = await this.milvusService.delete({
      collection_name: COLLECTION_NAME,
      ids,
    });

    this.logger.log(`Deleted ${ids.length} document(s)`);

    return {
      message: `Successfully deleted ${ids.length} document(s)`,
      ...result,
    };
  }

  /**
   * Delete documents matching a filter expression.
   */
  async deleteByFilter(filter: string) {
    const result = await this.milvusService.delete({
      collection_name: COLLECTION_NAME,
      filter,
    });

    this.logger.log(`Deleted documents matching filter: ${filter}`);

    return {
      message: `Successfully deleted documents matching filter`,
      ...result,
    };
  }

  /**
   * RAG: Search for relevant documents, then ask the LLM to answer using them as context.
   */
  async askQuestion(dto: AskQuestionDto) {
    const { question, topK = 5, minScore = 0.6, filter, temperature } = dto;

    // Step 1: Retrieve relevant documents (with score threshold)
    const searchResult = await this.searchDocuments({
      query: question,
      topK,
      minScore,
      filter,
    });

    if (searchResult.results.length === 0) {
      return {
        question,
        answer:
          'No relevant documents were found to answer your question. Please insert some documents first.',
        sources: [],
      };
    }

    // Step 2: Sort results by id for stable ordering, then ask the LLM with context
    const sortedResults = [...searchResult.results].sort((a, b) =>
      a.id.localeCompare(b.id),
    );
    const contextDocs = sortedResults.map((r) => ({
      content: r.content,
      metadata: r.metadata,
    }));

    const answer = await this.openAIService.answerWithContext(
      question,
      contextDocs,
      { temperature },
    );

    return {
      question,
      answer,
      sources: searchResult.results.map((r) => ({
        id: r.id,
        score: r.score,
        content:
          r.content.length > 200
            ? r.content.substring(0, 200) + '...'
            : r.content,
        metadata: r.metadata,
      })),
    };
  }

  /**
   * Upload a PDF file: extract text, chunk it, generate embeddings, store in Milvus.
   */
  async uploadPdf(
    file: Express.Multer.File,
    options?: { chunkSize?: number; chunkOverlap?: number },
  ) {
    if (!file) {
      throw new BadRequestException('No file provided');
    }

    if (file.mimetype !== 'application/pdf') {
      throw new BadRequestException(
        `Invalid file type "${file.mimetype}". Only PDF files are accepted.`,
      );
    }

    this.logger.log(
      `Processing PDF: "${file.originalname}" (${(file.size / 1024).toFixed(1)} KB)`,
    );

    // Step 1: Extract text and split into chunks
    const chunks = await processPdf(
      file.buffer,
      file.originalname,
      options,
    );

    if (chunks.length === 0) {
      throw new BadRequestException(
        'Could not extract any text from the PDF. The file may be empty or image-based.',
      );
    }

    this.logger.log(
      `Extracted ${chunks.length} chunk(s) from "${file.originalname}"`,
    );

    // Step 2: Generate embeddings for all chunks in batch
    const contents = chunks.map((c) => c.content);
    const embeddings = await this.openAIService.generateEmbeddings(contents);
    this.logger.log(
      `Generated ${embeddings.length} embedding(s), dim=${embeddings[0]?.length}`,
    );

    // Step 3: Store in Milvus
    const ids = chunks.map(() => uuidv4());
    const rows = chunks.map((chunk, i) => ({
      id: ids[i],
      content: chunk.content,
      metadata: chunk.metadata,
      embedding: embeddings[i],
    }));

    const result = await this.milvusService.insert({
      collection_name: COLLECTION_NAME,
      data: rows,
    });

    this.logger.log(
      `Stored ${chunks.length} chunk(s) from PDF "${file.originalname}"`,
    );

    return {
      message: `Successfully processed and stored PDF "${file.originalname}"`,
      filename: file.originalname,
      fileSize: file.size,
      totalChunks: chunks.length,
      ids,
      insertCount: result.insert_cnt,
    };
  }

  /**
   * Get collection statistics.
   */
  async getStats() {
    const stats = await this.milvusService.getCollectionStats();
    return {
      collection: COLLECTION_NAME,
      stats: stats.data,
    };
  }

  /**
   * Reset the collection (drop and recreate). All data will be lost.
   */
  async resetCollection() {
    return this.milvusService.resetCollection();
  }
}
