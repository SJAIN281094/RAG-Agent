import {
  Injectable,
  Logger,
  OnModuleInit,
  OnModuleDestroy,
} from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import {
  MilvusClient,
  DataType,
  InsertReq,
  SearchSimpleReq,
  GetReq,
  DeleteReq,
  QueryReq,
  ConsistencyLevelEnum,
} from '@zilliz/milvus2-sdk-node';

export const COLLECTION_NAME = 'documents';
export const VECTOR_DIM = 768; // nomic-embed-text dimension (Ollama)

@Injectable()
export class MilvusService implements OnModuleInit, OnModuleDestroy {
  private readonly logger = new Logger(MilvusService.name);
  private client: MilvusClient;

  constructor(private readonly configService: ConfigService) {}

  async onModuleInit() {
    const address = this.configService.get<string>(
      'MILVUS_ADDRESS',
      'localhost:19530',
    );
    this.client = new MilvusClient({ address });
    this.logger.log(`Connected to Milvus at ${address}`);
    await this.ensureCollection();
  }

  async onModuleDestroy() {
    if (this.client) {
      await this.client.closeConnection();
      this.logger.log('Milvus connection closed');
    }
  }

  getClient(): MilvusClient {
    return this.client;
  }

  /**
   * Create the documents collection if it does not exist.
   * If it exists, validate the schema and load it.
   */
  private async ensureCollection() {
    const hasCollection = await this.client.hasCollection({
      collection_name: COLLECTION_NAME,
    });

    if (hasCollection.value) {
      this.logger.log(`Collection "${COLLECTION_NAME}" already exists`);

      // Verify the collection schema matches our expected dimension
      const info = await this.client.describeCollection({
        collection_name: COLLECTION_NAME,
      });

      const embeddingField = info.schema.fields.find(
        (f) => f.name === 'embedding',
      );
      const existingDim = embeddingField?.type_params?.find(
        (p) => p.key === 'dim',
      )?.value;

      if (existingDim && parseInt(String(existingDim)) !== VECTOR_DIM) {
        this.logger.warn(
          `Collection dimension mismatch: collection has ${existingDim}, expected ${VECTOR_DIM}. Dropping and recreating...`,
        );
        await this.dropCollection();
      } else {
        // Dimension matches — just load and return
        await this.client.loadCollection({
          collection_name: COLLECTION_NAME,
        });
        this.logger.log(
          `Collection "${COLLECTION_NAME}" loaded (dim=${existingDim})`,
        );
        return;
      }
    }

    await this.createCollection();
  }

  /**
   * Create the collection, index, and load into memory.
   */
  private async createCollection() {
    this.logger.log(
      `Creating collection "${COLLECTION_NAME}" with dim=${VECTOR_DIM}...`,
    );

    await this.client.createCollection({
      collection_name: COLLECTION_NAME,
      fields: [
        {
          name: 'id',
          data_type: DataType.VarChar,
          is_primary_key: true,
          max_length: 64,
        },
        {
          name: 'content',
          data_type: DataType.VarChar,
          max_length: 65535,
        },
        {
          name: 'metadata',
          data_type: DataType.JSON,
        },
        {
          name: 'embedding',
          data_type: DataType.FloatVector,
          dim: VECTOR_DIM,
        },
      ],
    });

    // Create an AUTOINDEX (works well regardless of data size)
    await this.client.createIndex({
      collection_name: COLLECTION_NAME,
      field_name: 'embedding',
      index_type: 'AUTOINDEX',
      metric_type: 'COSINE',
    });

    // Load collection into memory for search
    await this.client.loadCollection({
      collection_name: COLLECTION_NAME,
    });

    this.logger.log(`Collection "${COLLECTION_NAME}" created and loaded`);
  }

  /**
   * Drop the collection entirely.
   */
  async dropCollection() {
    this.logger.warn(`Dropping collection "${COLLECTION_NAME}"...`);
    await this.client.dropCollection({
      collection_name: COLLECTION_NAME,
    });
    this.logger.log(`Collection "${COLLECTION_NAME}" dropped`);
  }

  /**
   * Drop and recreate the collection (useful when schema changes).
   */
  async resetCollection() {
    const hasCollection = await this.client.hasCollection({
      collection_name: COLLECTION_NAME,
    });
    if (hasCollection.value) {
      await this.dropCollection();
    }
    await this.createCollection();
    return { message: `Collection "${COLLECTION_NAME}" has been reset` };
  }

  /**
   * Insert documents into Milvus and flush to make them searchable.
   */
  async insert(data: InsertReq) {
    const result = await this.client.insert(data);
    this.logger.log(
      `Insert result: insert_cnt=${result.insert_cnt}, status=${JSON.stringify(result.status)}`,
    );

    // Flush to ensure data is persisted and immediately searchable
    const flushResult = await this.client.flushSync({
      collection_names: [data.collection_name],
    });
    this.logger.log(`Flush result: ${JSON.stringify(flushResult.status)}`);

    return result;
  }

  /**
   * Perform a vector similarity search with Strong consistency.
   */
  async search(params: SearchSimpleReq) {
    const searchParams = {
      ...params,
      consistency_level: ConsistencyLevelEnum.Strong,
    };
    this.logger.debug(
      `Searching collection="${params.collection_name}", limit=${params.limit}`,
    );
    const result = await this.client.search(searchParams);
    this.logger.log(
      `Search returned ${result.results.length} result(s), status=${JSON.stringify(result.status)}`,
    );
    return result;
  }

  /**
   * Get documents by IDs.
   */
  async get(params: GetReq) {
    return this.client.get(params);
  }

  /**
   * Query documents with filter expressions.
   */
  async query(params: QueryReq) {
    return this.client.query({
      ...params,
      consistency_level: ConsistencyLevelEnum.Strong,
    });
  }

  /**
   * Delete documents by IDs or filter expression.
   */
  async delete(params: DeleteReq) {
    return this.client.delete(params);
  }

  /**
   * Get collection statistics (flush first to get accurate count).
   */
  async getCollectionStats() {
    await this.client.flushSync({
      collection_names: [COLLECTION_NAME],
    });
    return this.client.getCollectionStatistics({
      collection_name: COLLECTION_NAME,
    });
  }
}
