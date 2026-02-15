import { DocumentsService } from './documents.service';
import { InsertDocumentsDto, SearchDocumentsDto, AskQuestionDto } from './dto';
export declare class DocumentsController {
    private readonly documentsService;
    constructor(documentsService: DocumentsService);
    insertDocuments(dto: InsertDocumentsDto): Promise<{
        message: string;
        ids: string[];
        insertCount: string;
    }>;
    uploadPdf(file: Express.Multer.File, chunkSize?: string, chunkOverlap?: string): Promise<{
        message: string;
        filename: string;
        fileSize: number;
        totalChunks: number;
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
    getStats(): Promise<{
        collection: string;
        stats: {
            [x: string]: any;
        };
    }>;
    listDocuments(filter?: string, limit?: string, offset?: string): Promise<{
        data: Record<string, any>[];
        count: number;
    }>;
    getDocument(id: string): Promise<Record<string, any>>;
    deleteDocument(id: string): Promise<{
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
    deleteBatch(ids: string[]): Promise<{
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
    resetCollection(): Promise<{
        message: string;
    }>;
}
