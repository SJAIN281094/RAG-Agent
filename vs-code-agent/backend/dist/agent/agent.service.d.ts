import { LlmService } from '../llm/llm.service';
import { CodeActionDto } from './dto';
import { AgentStreamEvent } from './tools';
export declare class AgentService {
    private readonly llmService;
    private readonly logger;
    constructor(llmService: LlmService);
    execute(dto: CodeActionDto): Promise<string>;
    executeStream(dto: CodeActionDto): AsyncGenerator<AgentStreamEvent>;
    private buildMessages;
    private buildUserMessage;
}
