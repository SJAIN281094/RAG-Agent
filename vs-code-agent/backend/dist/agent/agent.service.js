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
var AgentService_1;
Object.defineProperty(exports, "__esModule", { value: true });
exports.AgentService = void 0;
const common_1 = require("@nestjs/common");
const llm_service_1 = require("../llm/llm.service");
const prompts_1 = require("./prompts");
const tools_1 = require("./tools");
const MAX_TOOL_ITERATIONS = 10;
let AgentService = AgentService_1 = class AgentService {
    constructor(llmService) {
        this.llmService = llmService;
        this.logger = new common_1.Logger(AgentService_1.name);
    }
    async execute(dto) {
        const messages = this.buildMessages(dto);
        const useTools = dto.action === 'chat' || dto.action === 'generate';
        if (!useTools) {
            return this.llmService.chat(messages, {
                temperature: dto.temperature,
                maxTokens: dto.maxTokens,
                model: dto.model,
            });
        }
        let fullResponse = '';
        for (let i = 0; i < MAX_TOOL_ITERATIONS; i++) {
            const result = await this.llmService.chatWithTools(messages, tools_1.TOOL_DEFINITIONS, { temperature: dto.temperature, maxTokens: dto.maxTokens, model: dto.model });
            if (result.content) {
                fullResponse += result.content;
            }
            if (result.toolCalls.length === 0)
                break;
            messages.push({
                role: 'assistant',
                content: result.content,
                tool_calls: result.toolCalls.map((tc) => ({
                    id: tc.id,
                    type: 'function',
                    function: { name: tc.name, arguments: tc.arguments },
                })),
            });
            for (const tc of result.toolCalls) {
                const args = JSON.parse(tc.arguments);
                const toolResult = (0, tools_1.executeTool)(tc.name, args, dto.workspacePath);
                messages.push({
                    role: 'tool',
                    content: toolResult.result,
                    tool_call_id: tc.id,
                });
            }
        }
        return fullResponse;
    }
    async *executeStream(dto) {
        const messages = this.buildMessages(dto);
        const useTools = dto.action === 'chat' || dto.action === 'generate';
        if (!useTools) {
            for await (const chunk of this.llmService.chatStream(messages, {
                temperature: dto.temperature,
                maxTokens: dto.maxTokens,
                model: dto.model,
            })) {
                yield { type: 'text', content: chunk };
            }
            return;
        }
        for (let i = 0; i < MAX_TOOL_ITERATIONS; i++) {
            let toolCalls = [];
            let fullContent = '';
            for await (const event of this.llmService.chatStreamWithTools(messages, tools_1.TOOL_DEFINITIONS, { temperature: dto.temperature, maxTokens: dto.maxTokens, model: dto.model })) {
                if (event.type === 'text') {
                    yield { type: 'text', content: event.content };
                }
                else if (event.type === 'done') {
                    toolCalls = event.toolCalls;
                    fullContent = event.fullContent;
                }
            }
            if (toolCalls.length === 0)
                break;
            messages.push({
                role: 'assistant',
                content: fullContent || null,
                tool_calls: toolCalls.map((tc) => ({
                    id: tc.id,
                    type: 'function',
                    function: { name: tc.name, arguments: tc.arguments },
                })),
            });
            for (const tc of toolCalls) {
                let args;
                try {
                    args = JSON.parse(tc.arguments);
                }
                catch {
                    args = {};
                }
                this.logger.log(`Tool call: ${tc.name}(${JSON.stringify(args)})`);
                yield {
                    type: 'tool_start',
                    tool: tc.name,
                    args,
                };
                const toolResult = (0, tools_1.executeTool)(tc.name, args, dto.workspacePath);
                yield {
                    type: 'tool_end',
                    tool: tc.name,
                    success: toolResult.success,
                    message: toolResult.result,
                };
                messages.push({
                    role: 'tool',
                    content: toolResult.result,
                    tool_call_id: tc.id,
                });
            }
        }
    }
    buildMessages(dto) {
        const action = dto.action;
        const systemPrompt = prompts_1.SYSTEM_PROMPTS[action] || prompts_1.SYSTEM_PROMPTS.chat;
        const messages = [
            { role: 'system', content: systemPrompt },
        ];
        if (dto.conversationHistory?.length) {
            for (const msg of dto.conversationHistory) {
                messages.push({
                    role: msg.role,
                    content: msg.content,
                });
            }
        }
        const userMessage = this.buildUserMessage(dto);
        messages.push({ role: 'user', content: userMessage });
        return messages;
    }
    buildUserMessage(dto) {
        const parts = [];
        if (dto.workspacePath) {
            parts.push(`Workspace path: ${dto.workspacePath}`);
        }
        if (dto.code) {
            const langTag = dto.language || '';
            const filePart = dto.filePath ? ` (${dto.filePath})` : '';
            parts.push(`Here is the code${filePart}:\n\`\`\`${langTag}\n${dto.code}\n\`\`\``);
        }
        parts.push(dto.message);
        return parts.join('\n\n');
    }
};
exports.AgentService = AgentService;
exports.AgentService = AgentService = AgentService_1 = __decorate([
    (0, common_1.Injectable)(),
    __metadata("design:paramtypes", [llm_service_1.LlmService])
], AgentService);
//# sourceMappingURL=agent.service.js.map