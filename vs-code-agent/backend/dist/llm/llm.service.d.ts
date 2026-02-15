import { OnModuleInit } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
export interface ChatMessage {
    role: 'system' | 'user' | 'assistant' | 'tool';
    content: string | null;
    tool_calls?: any[];
    tool_call_id?: string;
}
export interface ToolCallResult {
    id: string;
    name: string;
    arguments: string;
}
export declare class LlmService implements OnModuleInit {
    private readonly configService;
    private readonly logger;
    private client;
    private model;
    constructor(configService: ConfigService);
    onModuleInit(): void;
    chat(messages: ChatMessage[], options?: {
        temperature?: number;
        maxTokens?: number;
        model?: string;
    }): Promise<string>;
    chatStream(messages: ChatMessage[], options?: {
        temperature?: number;
        maxTokens?: number;
        model?: string;
    }): AsyncGenerator<string>;
    chatWithTools(messages: ChatMessage[], tools: any[], options?: {
        temperature?: number;
        maxTokens?: number;
        model?: string;
    }): Promise<{
        content: string | null;
        toolCalls: ToolCallResult[];
    }>;
    chatStreamWithTools(messages: ChatMessage[], tools: any[], options?: {
        temperature?: number;
        maxTokens?: number;
        model?: string;
    }): AsyncGenerator<{
        type: 'text';
        content: string;
    } | {
        type: 'done';
        toolCalls: ToolCallResult[];
        fullContent: string;
    }>;
}
