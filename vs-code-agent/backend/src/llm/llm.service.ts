import { Injectable, Logger, OnModuleInit } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import OpenAI from 'openai';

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

@Injectable()
export class LlmService implements OnModuleInit {
  private readonly logger = new Logger(LlmService.name);
  private client: OpenAI;
  private model: string;

  constructor(private readonly configService: ConfigService) {}

  onModuleInit() {
    const apiKey = this.configService.get<string>('OPENAI_API_KEY');
    const baseURL = this.configService.get<string>('OPENAI_BASE_URL');

    if (!apiKey || apiKey === 'your-openai-api-key-here') {
      this.logger.warn(
        'OPENAI_API_KEY is not set. Please configure it in your .env file.',
      );
    }

    this.client = new OpenAI({
      apiKey,
      ...(baseURL && { baseURL }),
    });

    this.model = this.configService.get<string>('OPENAI_MODEL', 'gpt-4o-mini');

    this.logger.log(
      `LLM initialized (model: ${this.model}, endpoint: ${baseURL || 'https://api.openai.com/v1'})`,
    );
  }

  /**
   * Generate a chat completion (non-streaming).
   */
  async chat(
    messages: ChatMessage[],
    options?: { temperature?: number; maxTokens?: number; model?: string },
  ): Promise<string> {
    const response = await this.client.chat.completions.create({
      model: options?.model || this.model,
      messages: messages as any,
      temperature: options?.temperature ?? 0.7,
      max_tokens: options?.maxTokens ?? 4096,
    });
    return response.choices[0]?.message?.content ?? '';
  }

  /**
   * Generate a streaming chat completion.
   * Yields text chunks as they arrive from the LLM.
   */
  async *chatStream(
    messages: ChatMessage[],
    options?: { temperature?: number; maxTokens?: number; model?: string },
  ): AsyncGenerator<string> {
    const stream = await this.client.chat.completions.create({
      model: options?.model || this.model,
      messages: messages as any,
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

  /**
   * Chat completion with tool definitions (non-streaming).
   * Returns either text content or tool calls.
   */
  async chatWithTools(
    messages: ChatMessage[],
    tools: any[],
    options?: { temperature?: number; maxTokens?: number; model?: string },
  ): Promise<{
    content: string | null;
    toolCalls: ToolCallResult[];
  }> {
    const response = await this.client.chat.completions.create({
      model: options?.model || this.model,
      messages: messages as any,
      tools,
      temperature: options?.temperature ?? 0.7,
      max_tokens: options?.maxTokens ?? 4096,
    });

    const choice = response.choices[0]?.message;
    const toolCalls: ToolCallResult[] = (choice?.tool_calls || []).map(
      (tc: any) => ({
        id: tc.id,
        name: tc.function.name,
        arguments: tc.function.arguments,
      }),
    );

    return {
      content: choice?.content ?? null,
      toolCalls,
    };
  }

  /**
   * Streaming chat completion with tools.
   * Collects the full response and returns text content and/or tool calls.
   * Yields text chunks as they arrive.
   */
  async *chatStreamWithTools(
    messages: ChatMessage[],
    tools: any[],
    options?: { temperature?: number; maxTokens?: number; model?: string },
  ): AsyncGenerator<
    | { type: 'text'; content: string }
    | { type: 'done'; toolCalls: ToolCallResult[]; fullContent: string }
  > {
    const stream = await this.client.chat.completions.create({
      model: options?.model || this.model,
      messages: messages as any,
      tools,
      temperature: options?.temperature ?? 0.7,
      max_tokens: options?.maxTokens ?? 4096,
      stream: true,
    });

    let fullContent = '';
    const toolCallAccumulator: Map<
      number,
      { id: string; name: string; arguments: string }
    > = new Map();

    for await (const chunk of stream) {
      const delta = chunk.choices[0]?.delta;

      // Text content
      if (delta?.content) {
        fullContent += delta.content;
        yield { type: 'text', content: delta.content };
      }

      // Tool calls (streamed in chunks)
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
          const acc = toolCallAccumulator.get(idx)!;
          if (tc.id) acc.id = tc.id;
          if (tc.function?.name) acc.name = tc.function.name;
          if (tc.function?.arguments) acc.arguments += tc.function.arguments;
        }
      }
    }

    const toolCalls: ToolCallResult[] = Array.from(
      toolCallAccumulator.values(),
    ).filter((tc) => tc.name);

    yield { type: 'done', toolCalls, fullContent };
  }
}
