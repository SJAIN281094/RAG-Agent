export declare enum ActionType {
    CHAT = "chat",
    EXPLAIN = "explain",
    FIX = "fix",
    REFACTOR = "refactor",
    REVIEW = "review",
    GENERATE = "generate",
    COMPLETE = "complete",
    TEST = "test",
    DOCUMENT = "document"
}
export declare class ConversationMessage {
    role: 'user' | 'assistant';
    content: string;
}
export declare class CodeActionDto {
    action: ActionType;
    message: string;
    code?: string;
    language?: string;
    filePath?: string;
    conversationHistory?: ConversationMessage[];
    workspacePath?: string;
    model?: string;
    temperature?: number;
    maxTokens?: number;
}
