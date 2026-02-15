import { OnModuleInit } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import OpenAI from 'openai';
export declare class OpenAIService implements OnModuleInit {
    private readonly configService;
    private readonly logger;
    private client;
    private embeddingModel;
    private chatModel;
    constructor(configService: ConfigService);
    onModuleInit(): void;
    generateEmbedding(text: string): Promise<number[]>;
    generateEmbeddings(texts: string[]): Promise<number[][]>;
    chat(messages: OpenAI.Chat.Completions.ChatCompletionMessageParam[], options?: {
        temperature?: number;
        maxTokens?: number;
        seed?: number;
    }): Promise<string>;
    chatStream(messages: OpenAI.Chat.Completions.ChatCompletionMessageParam[], options?: {
        temperature?: number;
        maxTokens?: number;
    }): AsyncGenerator<string>;
    answerWithContext(question: string, contextDocuments: {
        content: string;
        metadata?: Record<string, any>;
    }[], options?: {
        temperature?: number;
    }): Promise<string>;
}
