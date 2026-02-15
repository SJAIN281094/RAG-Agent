import { MilvusService } from '../milvus/milvus.service';
import { OpenAIService } from '../openai/openai.service';
import { InsertDocumentsDto, SearchDocumentsDto, AskQuestionDto } from './dto';
export declare class DocumentsService {
    private readonly milvusService;
    private readonly openAIService;
    private readonly logger;
    constructor(milvusService: MilvusService, openAIService: OpenAIService);
    insertDocuments(dto: InsertDocumentsDto): Promise<{
        message: string;
        ids: string[];
        insertCount: string;
    }>;
    searchDocuments(dto: SearchDocumentsDto): Promise<{
        query: string;
        results: {
            id: string;
            score: number;
            content: string;
            metadata: Record<string, any>;
        }[];
    }>;
    getDocumentById(id: string): Promise<Record<string, any>>;
    listDocuments(options?: {
        filter?: string;
        limit?: number;
        offset?: number;
    }): Promise<{
        data: Record<string, any>[];
        count: number;
    }>;
    deleteDocuments(ids: string[]): Promise<{
        succ_index: Number[];
        err_index: Number[];
        acknowledged: boolean;
        insert_cnt: string;
        delete_cnt: string;
        upsert_cnt: string;
        timestamp: string;
        IDs: import("@zilliz/milvus2-sdk-node").StringArrayId | import("@zilliz/milvus2-sdk-node").NumberArrayId;
        status: import("@zilliz/milvus2-sdk-node").ResStatus;
        message: string;
    }>;
    deleteByFilter(filter: string): Promise<{
        succ_index: Number[];
        err_index: Number[];
        acknowledged: boolean;
        insert_cnt: string;
        delete_cnt: string;
        upsert_cnt: string;
        timestamp: string;
        IDs: import("@zilliz/milvus2-sdk-node").StringArrayId | import("@zilliz/milvus2-sdk-node").NumberArrayId;
        status: import("@zilliz/milvus2-sdk-node").ResStatus;
        message: string;
    }>;
    askQuestion(dto: AskQuestionDto): Promise<{
        question: string;
        answer: string;
        sources: {
            id: string;
            score: number;
            content: string;
            metadata: Record<string, any>;
        }[];
    }>;
    uploadPdf(file: Express.Multer.File, options?: {
        chunkSize?: number;
        chunkOverlap?: number;
    }): Promise<{
        message: string;
        filename: string;
        fileSize: number;
        totalChunks: number;
        ids: string[];
        insertCount: string;
    }>;
    getStats(): Promise<{
        collection: string;
        stats: {
            [x: string]: any;
        };
    }>;
    resetCollection(): Promise<{
        message: string;
    }>;
}
