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
var LlmService_1;
Object.defineProperty(exports, "__esModule", { value: true });
exports.LlmService = void 0;
const common_1 = require("@nestjs/common");
const config_1 = require("@nestjs/config");
const openai_1 = require("openai");
let LlmService = LlmService_1 = class LlmService {
    constructor(configService) {
        this.configService = configService;
        this.logger = new common_1.Logger(LlmService_1.name);
    }
    onModuleInit() {
        const apiKey = this.configService.get('OPENAI_API_KEY');
        const baseURL = this.configService.get('OPENAI_BASE_URL');
        if (!apiKey || apiKey === 'your-openai-api-key-here') {
            this.logger.warn('OPENAI_API_KEY is not set. Please configure it in your .env file.');
        }
        this.client = new openai_1.default({
            apiKey,
            ...(baseURL && { baseURL }),
        });
        this.model = this.configService.get('OPENAI_MODEL', 'gpt-4o-mini');
        this.logger.log(`LLM initialized (model: ${this.model}, endpoint: ${baseURL || 'https://api.openai.com/v1'})`);
    }
    async chat(messages, options) {
        const response = await this.client.chat.completions.create({
            model: options?.model || this.model,
            messages: messages,
            temperature: options?.temperature ?? 0.7,
            max_tokens: options?.maxTokens ?? 4096,
        });
        return response.choices[0]?.message?.content ?? '';
    }
    async *chatStream(messages, options) {
        const stream = await this.client.chat.completions.create({
            model: options?.model || this.model,
            messages: messages,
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
    async chatWithTools(messages, tools, options) {
        const response = await this.client.chat.completions.create({
            model: options?.model || this.model,
            messages: messages,
            tools,
            temperature: options?.temperature ?? 0.7,
            max_tokens: options?.maxTokens ?? 4096,
        });
        const choice = response.choices[0]?.message;
        const toolCalls = (choice?.tool_calls || []).map((tc) => ({
            id: tc.id,
            name: tc.function.name,
            arguments: tc.function.arguments,
        }));
        return {
            content: choice?.content ?? null,
            toolCalls,
        };
    }
    async *chatStreamWithTools(messages, tools, options) {
        const stream = await this.client.chat.completions.create({
            model: options?.model || this.model,
            messages: messages,
            tools,
            temperature: options?.temperature ?? 0.7,
            max_tokens: options?.maxTokens ?? 4096,
            stream: true,
        });
        let fullContent = '';
        const toolCallAccumulator = new Map();
        for await (const chunk of stream) {
            const delta = chunk.choices[0]?.delta;
            if (delta?.content) {
                fullContent += delta.content;
                yield { type: 'text', content: delta.content };
            }
            if (delta?.tool_calls) {
                for (const tc of delta.tool_calls) {
                    const idx = tc.index;
                    if (!toolCallAccumulator.has(idx)) {
                        toolCallAccumulator.set(idx, {
                            id: tc.id || '',
                            name: tc.function?.name || '',
                            arguments: '',
                        });
                    }
                    const acc = toolCallAccumulator.get(idx);
                    if (tc.id)
                        acc.id = tc.id;
                    if (tc.function?.name)
                        acc.name = tc.function.name;
                    if (tc.function?.arguments)
                        acc.arguments += tc.function.arguments;
                }
            }
        }
        const toolCalls = Array.from(toolCallAccumulator.values()).filter((tc) => tc.name);
        yield { type: 'done', toolCalls, fullContent };
    }
};
exports.LlmService = LlmService;
exports.LlmService = LlmService = LlmService_1 = __decorate([
    (0, common_1.Injectable)(),
    __metadata("design:paramtypes", [config_1.ConfigService])
], LlmService);
//# sourceMappingURL=llm.service.js.map