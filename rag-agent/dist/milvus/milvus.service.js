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
var MilvusService_1;
Object.defineProperty(exports, "__esModule", { value: true });
exports.MilvusService = exports.VECTOR_DIM = exports.COLLECTION_NAME = void 0;
const common_1 = require("@nestjs/common");
const config_1 = require("@nestjs/config");
const milvus2_sdk_node_1 = require("@zilliz/milvus2-sdk-node");
exports.COLLECTION_NAME = 'documents';
exports.VECTOR_DIM = 768;
let MilvusService = MilvusService_1 = class MilvusService {
    configService;
    logger = new common_1.Logger(MilvusService_1.name);
    client;
    constructor(configService) {
        this.configService = configService;
    }
    async onModuleInit() {
        const address = this.configService.get('MILVUS_ADDRESS', 'localhost:19530');
        this.client = new milvus2_sdk_node_1.MilvusClient({ address });
        this.logger.log(`Connected to Milvus at ${address}`);
        await this.ensureCollection();
    }
    async onModuleDestroy() {
        if (this.client) {
            await this.client.closeConnection();
            this.logger.log('Milvus connection closed');
        }
    }
    getClient() {
        return this.client;
    }
    async ensureCollection() {
        const hasCollection = await this.client.hasCollection({
            collection_name: exports.COLLECTION_NAME,
        });
        if (hasCollection.value) {
            this.logger.log(`Collection "${exports.COLLECTION_NAME}" already exists`);
            const info = await this.client.describeCollection({
                collection_name: exports.COLLECTION_NAME,
            });
            const embeddingField = info.schema.fields.find((f) => f.name === 'embedding');
            const existingDim = embeddingField?.type_params?.find((p) => p.key === 'dim')?.value;
            if (existingDim && parseInt(String(existingDim)) !== exports.VECTOR_DIM) {
                this.logger.warn(`Collection dimension mismatch: collection has ${existingDim}, expected ${exports.VECTOR_DIM}. Dropping and recreating...`);
                await this.dropCollection();
            }
            else {
                await this.client.loadCollection({
                    collection_name: exports.COLLECTION_NAME,
                });
                this.logger.log(`Collection "${exports.COLLECTION_NAME}" loaded (dim=${existingDim})`);
                return;
            }
        }
        await this.createCollection();
    }
    async createCollection() {
        this.logger.log(`Creating collection "${exports.COLLECTION_NAME}" with dim=${exports.VECTOR_DIM}...`);
        await this.client.createCollection({
            collection_name: exports.COLLECTION_NAME,
            fields: [
                {
                    name: 'id',
                    data_type: milvus2_sdk_node_1.DataType.VarChar,
                    is_primary_key: true,
                    max_length: 64,
                },
                {
                    name: 'content',
                    data_type: milvus2_sdk_node_1.DataType.VarChar,
                    max_length: 65535,
                },
                {
                    name: 'metadata',
                    data_type: milvus2_sdk_node_1.DataType.JSON,
                },
                {
                    name: 'embedding',
                    data_type: milvus2_sdk_node_1.DataType.FloatVector,
                    dim: exports.VECTOR_DIM,
                },
            ],
        });
        await this.client.createIndex({
            collection_name: exports.COLLECTION_NAME,
            field_name: 'embedding',
            index_type: 'AUTOINDEX',
            metric_type: 'COSINE',
        });
        await this.client.loadCollection({
            collection_name: exports.COLLECTION_NAME,
        });
        this.logger.log(`Collection "${exports.COLLECTION_NAME}" created and loaded`);
    }
    async dropCollection() {
        this.logger.warn(`Dropping collection "${exports.COLLECTION_NAME}"...`);
        await this.client.dropCollection({
            collection_name: exports.COLLECTION_NAME,
        });
        this.logger.log(`Collection "${exports.COLLECTION_NAME}" dropped`);
    }
    async resetCollection() {
        const hasCollection = await this.client.hasCollection({
            collection_name: exports.COLLECTION_NAME,
        });
        if (hasCollection.value) {
            await this.dropCollection();
        }
        await this.createCollection();
        return { message: `Collection "${exports.COLLECTION_NAME}" has been reset` };
    }
    async insert(data) {
        const result = await this.client.insert(data);
        this.logger.log(`Insert result: insert_cnt=${result.insert_cnt}, status=${JSON.stringify(result.status)}`);
        const flushResult = await this.client.flushSync({
            collection_names: [data.collection_name],
        });
        this.logger.log(`Flush result: ${JSON.stringify(flushResult.status)}`);
        return result;
    }
    async search(params) {
        const searchParams = {
            ...params,
            consistency_level: milvus2_sdk_node_1.ConsistencyLevelEnum.Strong,
        };
        this.logger.debug(`Searching collection="${params.collection_name}", limit=${params.limit}`);
        const result = await this.client.search(searchParams);
        this.logger.log(`Search returned ${result.results.length} result(s), status=${JSON.stringify(result.status)}`);
        return result;
    }
    async get(params) {
        return this.client.get(params);
    }
    async query(params) {
        return this.client.query({
            ...params,
            consistency_level: milvus2_sdk_node_1.ConsistencyLevelEnum.Strong,
        });
    }
    async delete(params) {
        return this.client.delete(params);
    }
    async getCollectionStats() {
        await this.client.flushSync({
            collection_names: [exports.COLLECTION_NAME],
        });
        return this.client.getCollectionStatistics({
            collection_name: exports.COLLECTION_NAME,
        });
    }
};
exports.MilvusService = MilvusService;
exports.MilvusService = MilvusService = MilvusService_1 = __decorate([
    (0, common_1.Injectable)(),
    __metadata("design:paramtypes", [config_1.ConfigService])
], MilvusService);
//# sourceMappingURL=milvus.service.js.map