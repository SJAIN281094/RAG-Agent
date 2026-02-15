"use strict";
var __decorate = (this && this.__decorate) || function (decorators, target, key, desc) {
    var c = arguments.length, r = c < 3 ? target : desc === null ? desc = Object.getOwnPropertyDescriptor(target, key) : desc, d;
    if (typeof Reflect === "object" && typeof Reflect.decorate === "function") r = Reflect.decorate(decorators, target, key, desc);
    else for (var i = decorators.length - 1; i >= 0; i--) if (d = decorators[i]) r = (c < 3 ? d(r) : c > 3 ? d(target, key, r) : d(target, key)) || r;
    return c > 3 && r && Object.defineProperty(target, key, r), r;
};
var __metadata = (this && this.__metadata) || function (k, v) {
    if (typeof Reflect === "object" && typeof Reflect.metadata === "function") return Reflect.metadata(k, v);
};
var DocumentsService_1;
Object.defineProperty(exports, "__esModule", { value: true });
exports.DocumentsService = void 0;
const common_1 = require("@nestjs/common");
const uuid_1 = require("uuid");
const milvus_service_1 = require("../milvus/milvus.service");
const openai_service_1 = require("../openai/openai.service");
const pdf_util_1 = require("../common/utils/pdf.util");
let DocumentsService = DocumentsService_1 = class DocumentsService {
    milvusService;
    openAIService;
    logger = new common_1.Logger(DocumentsService_1.name);
    constructor(milvusService, openAIService) {
        this.milvusService = milvusService;
        this.openAIService = openAIService;
    }
    async insertDocuments(dto) {
        const { documents } = dto;
        const contents = documents.map((d) => d.content);
        this.logger.log(`Generating embeddings for ${contents.length} document(s)...`);
        const embeddings = await this.openAIService.generateEmbeddings(contents);
        this.logger.log(`Embeddings generated. Dimensions: ${embeddings[0]?.length}`);
        const ids = documents.map(() => (0, uuid_1.v4)());
        const rows = documents.map((doc, i) => ({
            id: ids[i],
            content: doc.content,
            metadata: doc.metadata ?? {},
            embedding: embeddings[i],
        }));
        const result = await this.milvusService.insert({
            collection_name: milvus_service_1.COLLECTION_NAME,
            data: rows,
        });
        this.logger.log(`Inserted ${documents.length} document(s)`);
        return {
            message: `Successfully inserted ${documents.length} document(s)`,
            ids,
            insertCount: result.insert_cnt,
        };
    }
    async searchDocuments(dto) {
        const { query, topK = 5, minScore = 0.6, filter } = dto;
        this.logger.log(`Generating embedding for query: "${query}"`);
        const queryEmbedding = await this.openAIService.generateEmbedding(query);
        this.logger.log(`Query embedding dimensions: ${queryEmbedding.length}`);
        const searchParams = {
            collection_name: milvus_service_1.COLLECTION_NAME,
            data: [queryEmbedding],
            limit: topK,
            output_fields: ['id', 'content', 'metadata'],
        };
        if (filter) {
            searchParams.filter = filter;
        }
        const results = await this.milvusService.search(searchParams);
        const filteredResults = results.results
            .map((hit) => ({
            id: hit.id,
            score: hit.score,
            content: hit.content,
            metadata: hit.metadata,
        }))
            .filter((hit) => hit.score >= minScore);
        this.logger.log(`Search: ${results.results.length} raw hit(s), ${filteredResults.length} above minScore=${minScore}`);
        return {
            query,
            results: filteredResults,
        };
    }
    async getDocumentById(id) {
        const result = await this.milvusService.get({
            collection_name: milvus_service_1.COLLECTION_NAME,
            ids: [id],
            output_fields: ['id', 'content', 'metadata'],
        });
        if (!result.data || result.data.length === 0) {
            throw new common_1.NotFoundException(`Document with id "${id}" not found`);
        }
        return result.data[0];
    }
    async listDocuments(options) {
        const { filter, limit = 20, offset = 0 } = options ?? {};
        const queryParams = {
            collection_name: milvus_service_1.COLLECTION_NAME,
            output_fields: ['id', 'content', 'metadata'],
            limit,
            offset,
        };
        queryParams.filter = filter || 'id != ""';
        const result = await this.milvusService.query(queryParams);
        return {
            data: result.data,
            count: result.data.length,
        };
    }
    async deleteDocuments(ids) {
        const result = await this.milvusService.delete({
            collection_name: milvus_service_1.COLLECTION_NAME,
            ids,
        });
        this.logger.log(`Deleted ${ids.length} document(s)`);
        return {
            message: `Successfully deleted ${ids.length} document(s)`,
            ...result,
        };
    }
    async deleteByFilter(filter) {
        const result = await this.milvusService.delete({
            collection_name: milvus_service_1.COLLECTION_NAME,
            filter,
        });
        this.logger.log(`Deleted documents matching filter: ${filter}`);
        return {
            message: `Successfully deleted documents matching filter`,
            ...result,
        };
    }
    async askQuestion(dto) {
        const { question, topK = 5, minScore = 0.6, filter, temperature } = dto;
        const searchResult = await this.searchDocuments({
            query: question,
            topK,
            minScore,
            filter,
        });
        if (searchResult.results.length === 0) {
            return {
                question,
                answer: 'No relevant documents were found to answer your question. Please insert some documents first.',
                sources: [],
            };
        }
        const sortedResults = [...searchResult.results].sort((a, b) => a.id.localeCompare(b.id));
        const contextDocs = sortedResults.map((r) => ({
            content: r.content,
            metadata: r.metadata,
        }));
        const answer = await this.openAIService.answerWithContext(question, contextDocs, { temperature });
        return {
            question,
            answer,
            sources: searchResult.results.map((r) => ({
                id: r.id,
                score: r.score,
                content: r.content.length > 200
                    ? r.content.substring(0, 200) + '...'
                    : r.content,
                metadata: r.metadata,
            })),
        };
    }
    async uploadPdf(file, options) {
        if (!file) {
            throw new common_1.BadRequestException('No file provided');
        }
        if (file.mimetype !== 'application/pdf') {
            throw new common_1.BadRequestException(`Invalid file type "${file.mimetype}". Only PDF files are accepted.`);
        }
        this.logger.log(`Processing PDF: "${file.originalname}" (${(file.size / 1024).toFixed(1)} KB)`);
        const chunks = await (0, pdf_util_1.processPdf)(file.buffer, file.originalname, options);
        if (chunks.length === 0) {
            throw new common_1.BadRequestException('Could not extract any text from the PDF. The file may be empty or image-based.');
        }
        this.logger.log(`Extracted ${chunks.length} chunk(s) from "${file.originalname}"`);
        const contents = chunks.map((c) => c.content);
        const embeddings = await this.openAIService.generateEmbeddings(contents);
        this.logger.log(`Generated ${embeddings.length} embedding(s), dim=${embeddings[0]?.length}`);
        const ids = chunks.map(() => (0, uuid_1.v4)());
        const rows = chunks.map((chunk, i) => ({
            id: ids[i],
            content: chunk.content,
            metadata: chunk.metadata,
            embedding: embeddings[i],
        }));
        const result = await this.milvusService.insert({
            collection_name: milvus_service_1.COLLECTION_NAME,
            data: rows,
        });
        this.logger.log(`Stored ${chunks.length} chunk(s) from PDF "${file.originalname}"`);
        return {
            message: `Successfully processed and stored PDF "${file.originalname}"`,
            filename: file.originalname,
            fileSize: file.size,
            totalChunks: chunks.length,
            ids,
            insertCount: result.insert_cnt,
        };
    }
    async getStats() {
        const stats = await this.milvusService.getCollectionStats();
        return {
            collection: milvus_service_1.COLLECTION_NAME,
            stats: stats.data,
        };
    }
    async resetCollection() {
        return this.milvusService.resetCollection();
    }
};
exports.DocumentsService = DocumentsService;
exports.DocumentsService = DocumentsService = DocumentsService_1 = __decorate([
    (0, common_1.Injectable)(),
    __metadata("design:paramtypes", [milvus_service_1.MilvusService,
        openai_service_1.OpenAIService])
], DocumentsService);
//# sourceMappingURL=documents.service.js.map