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
var __importDefault = (this && this.__importDefault) || function (mod) {
    return (mod && mod.__esModule) ? mod : { "default": mod };
};
var OpenAIService_1;
Object.defineProperty(exports, "__esModule", { value: true });
exports.OpenAIService = void 0;
const common_1 = require("@nestjs/common");
const config_1 = require("@nestjs/config");
const openai_1 = __importDefault(require("openai"));
let OpenAIService = OpenAIService_1 = class OpenAIService {
    configService;
    logger = new common_1.Logger(OpenAIService_1.name);
    client;
    embeddingModel;
    chatModel;
    constructor(configService) {
        this.configService = configService;
    }
    onModuleInit() {
        const apiKey = this.configService.get('OPENAI_API_KEY');
        const baseURL = this.configService.get('OPENAI_BASE_URL');
        if (!apiKey || apiKey === 'your-openai-api-key-here') {
            this.logger.warn('OPENAI_API_KEY is not set. Please set it in your .env file.');
        }
        this.client = new openai_1.default({
            apiKey,
            ...(baseURL && { baseURL }),
        });
        this.embeddingModel = this.configService.get('OPENAI_EMBEDDING_MODEL', 'text-embedding-3-small');
        this.chatModel = this.configService.get('OPENAI_CHAT_MODEL', 'gpt-4o-mini');
        this.logger.log(`LLM client initialized (base: ${baseURL || 'https://api.openai.com/v1'}, embedding: ${this.embeddingModel}, chat: ${this.chatModel})`);
    }
    async generateEmbedding(text) {
        const response = await this.client.embeddings.create({
            model: this.embeddingModel,
            input: text,
        });
        return response.data[0].embedding;
    }
    async generateEmbeddings(texts) {
        const response = await this.client.embeddings.create({
            model: this.embeddingModel,
            input: texts,
        });
        return response.data
            .sort((a, b) => a.index - b.index)
            .map((item) => item.embedding);
    }
    async chat(messages, options) {
        const response = await this.client.chat.completions.create({
            model: this.chatModel,
            messages,
            temperature: options?.temperature ?? 0.7,
            max_tokens: options?.maxTokens ?? 1024,
            ...(options?.seed !== undefined && { seed: options.seed }),
        });
        return response.choices[0]?.message?.content ?? '';
    }
    async *chatStream(messages, options) {
        const stream = await this.client.chat.completions.create({
            model: this.chatModel,
            messages,
            temperature: options?.temperature ?? 0.7,
            max_tokens: options?.maxTokens ?? 4096,
            stream: true,
        });
        for await (const chunk of stream) {
            const content = chunk.choices[0]?.delta?.content;
            if (content) {
                yield content;
            }
        }
    }
    async answerWithContext(question, contextDocuments, options) {
        const contextText = contextDocuments
            .map((doc, i) => `[Document ${i + 1}]\n${doc.content}`)
            .join('\n\n');
        const systemPrompt = `You are a helpful assistant that answers questions based on the provided context. 
Answer directly and concisely. Do not mention or reference the source documents in your answer. 
If the answer cannot be found in the context, say so clearly.`;
        const userPrompt = `Context:\n${contextText}\n\nQuestion: ${question}`;
        return this.chat([
            { role: 'system', content: systemPrompt },
            { role: 'user', content: userPrompt },
        ], { temperature: options?.temperature ?? 0, seed: 42 });
    }
};
exports.OpenAIService = OpenAIService;
exports.OpenAIService = OpenAIService = OpenAIService_1 = __decorate([
    (0, common_1.Injectable)(),
    __metadata("design:paramtypes", [config_1.ConfigService])
], OpenAIService);
//# sourceMappingURL=openai.service.js.map