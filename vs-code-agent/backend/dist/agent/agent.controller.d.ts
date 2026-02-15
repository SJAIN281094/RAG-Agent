import { Response } from 'express';
import { AgentService } from './agent.service';
import { CodeActionDto, ActionType } from './dto';
export declare class AgentController {
    private readonly agentService;
    private readonly logger;
    constructor(agentService: AgentService);
    execute(dto: CodeActionDto): Promise<{
        action: ActionType;
        response: string;
        timestamp: string;
    }>;
    stream(dto: CodeActionDto, res: Response): Promise<void>;
    getActions(): {
        actions: ("chat" | "explain" | "fix" | "refactor" | "review" | "generate" | "complete" | "test" | "document")[];
        descriptions: {
            chat: string;
            explain: string;
            fix: string;
            refactor: string;
            review: string;
            generate: string;
            complete: string;
            test: string;
            document: string;
        };
    };
}
