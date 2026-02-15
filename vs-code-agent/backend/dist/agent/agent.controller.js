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
var __param = (this && this.__param) || function (paramIndex, decorator) {
    return function (target, key) { decorator(target, key, paramIndex); }
};
var AgentController_1;
Object.defineProperty(exports, "__esModule", { value: true });
exports.AgentController = void 0;
const common_1 = require("@nestjs/common");
const agent_service_1 = require("./agent.service");
const dto_1 = require("./dto");
const prompts_1 = require("./prompts");
let AgentController = AgentController_1 = class AgentController {
    constructor(agentService) {
        this.agentService = agentService;
        this.logger = new common_1.Logger(AgentController_1.name);
    }
    async execute(dto) {
        const result = await this.agentService.execute(dto);
        return {
            action: dto.action,
            response: result,
            timestamp: new Date().toISOString(),
        };
    }
    async stream(dto, res) {
        res.setHeader('Content-Type', 'text/event-stream');
        res.setHeader('Cache-Control', 'no-cache');
        res.setHeader('Connection', 'keep-alive');
        res.setHeader('X-Accel-Buffering', 'no');
        try {
            for await (const event of this.agentService.executeStream(dto)) {
                res.write(`data: ${JSON.stringify(event)}\n\n`);
            }
            res.write(`data: [DONE]\n\n`);
        }
        catch (error) {
            this.logger.error(`Stream error: ${error.message}`, error.stack);
            res.write(`data: ${JSON.stringify({ type: 'error', content: error.message || 'Stream failed' })}\n\n`);
        }
        finally {
            res.end();
        }
    }
    getActions() {
        return {
            actions: prompts_1.VALID_ACTIONS,
            descriptions: {
                [dto_1.ActionType.CHAT]: 'General coding chat with tool-use (create/edit files, run commands)',
                [dto_1.ActionType.EXPLAIN]: 'Explain selected code',
                [dto_1.ActionType.FIX]: 'Find and fix bugs in code',
                [dto_1.ActionType.REFACTOR]: 'Refactor code for better quality',
                [dto_1.ActionType.REVIEW]: 'Code review with feedback',
                [dto_1.ActionType.GENERATE]: 'Generate code from description',
                [dto_1.ActionType.COMPLETE]: 'Complete code at cursor position',
                [dto_1.ActionType.TEST]: 'Generate unit tests for code',
                [dto_1.ActionType.DOCUMENT]: 'Add documentation to code',
            },
        };
    }
};
exports.AgentController = AgentController;
__decorate([
    (0, common_1.Post)('execute'),
    (0, common_1.HttpCode)(200),
    __param(0, (0, common_1.Body)()),
    __metadata("design:type", Function),
    __metadata("design:paramtypes", [dto_1.CodeActionDto]),
    __metadata("design:returntype", Promise)
], AgentController.prototype, "execute", null);
__decorate([
    (0, common_1.Post)('stream'),
    (0, common_1.HttpCode)(200),
    __param(0, (0, common_1.Body)()),
    __param(1, (0, common_1.Res)()),
    __metadata("design:type", Function),
    __metadata("design:paramtypes", [dto_1.CodeActionDto, Object]),
    __metadata("design:returntype", Promise)
], AgentController.prototype, "stream", null);
__decorate([
    (0, common_1.Get)('actions'),
    __metadata("design:type", Function),
    __metadata("design:paramtypes", []),
    __metadata("design:returntype", void 0)
], AgentController.prototype, "getActions", null);
exports.AgentController = AgentController = AgentController_1 = __decorate([
    (0, common_1.Controller)('agent'),
    __metadata("design:paramtypes", [agent_service_1.AgentService])
], AgentController);
//# sourceMappingURL=agent.controller.js.map