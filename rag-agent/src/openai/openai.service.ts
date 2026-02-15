import { Injectable, Logger, OnModuleInit } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import OpenAI from 'openai';

@Injectable()
export class OpenAIService implements OnModuleInit {
  private readonly logger = new Logger(OpenAIService.name);
  private client: OpenAI;
  private embeddingModel: string;
  private chatModel: string;

  constructor(private readonly configService: ConfigService) {}

  onModuleInit() {
    const apiKey = this.configService.get<string>('OPENAI_API_KEY');
    const baseURL = this.configService.get<string>('OPENAI_BASE_URL');

    if (!apiKey || apiKey === 'your-openai-api-key-here') {
      this.logger.warn(
        'OPENAI_API_KEY is not set. Please set it in your .env file.',
      );
    }

    this.client = new OpenAI({
      apiKey,
      ...(baseURL && { baseURL }),
    });
    this.embeddingModel = this.configService.get<string>(
      'OPENAI_EMBEDDING_MODEL',
      'text-embedding-3-small',
    );
    this.chatModel = this.configService.get<string>(
      'OPENAI_CHAT_MODEL',
      'gpt-4o-mini',
    );

    this.logger.log(
      `LLM client initialized (base: ${baseURL || 'https://api.openai.com/v1'}, embedding: ${this.embeddingModel}, chat: ${this.chatModel})`,
    );
  }

  /**
   * Generate an embedding vector for a single text string.
   */
  async generateEmbedding(text: string): Promise<number[]> {
    const response = await this.client.embeddings.create({
      model: this.embeddingModel,
      input: text,
    });
    return response.data[0].embedding;
  }

  /**
   * Generate embedding vectors for multiple text strings.
   */
  async generateEmbeddings(texts: string[]): Promise<number[][]> {
    const response = await this.client.embeddings.create({
      model: this.embeddingModel,
      input: texts,
    });
    return response.data
      .sort((a, b) => a.index - b.index)
      .map((item) => item.embedding);
  }

  /**
   * Generate a chat completion response from the LLM.
   */
  async chat(
    messages: OpenAI.Chat.Completions.ChatCompletionMessageParam[],
    options?: {
      temperature?: number;
      maxTokens?: number;
      seed?: number;
    },
  ): Promise<string> {
    const response = await this.client.chat.completions.create({
      model: this.chatModel,
      messages,
      temperature: options?.temperature ?? 0.7,
      max_tokens: options?.maxTokens ?? 1024,
      ...(options?.seed !== undefined && { seed: options.seed }),
    });
    return response.choices[0]?.message?.content ?? '';
  }

  /**
   * Generate a streaming chat completion response from the LLM.
   * Returns an async iterable of text chunks.
   */
  async *chatStream(
    messages: OpenAI.Chat.Completions.ChatCompletionMessageParam[],
    options?: {
      temperature?: number;
      maxTokens?: number;
    },
  ): AsyncGenerator<string> {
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

  /**
   * RAG-style question answering: given a question and context documents,
   * generate an answer grounded in the provided context.
   */
  async answerWithContext(
    question: string,
    contextDocuments: { content: string; metadata?: Record<string, any> }[],
    options?: { temperature?: number },
  ): Promise<string> {
    const contextText = contextDocuments
      .map((doc, i) => `[Document ${i + 1}]\n${doc.content}`)
      .join('\n\n');

    const systemPrompt = `You are a helpful assistant that answers questions based on the provided context. 
Answer directly and concisely. Do not mention or reference the source documents in your answer. 
If the answer cannot be found in the context, say so clearly.`;

    const userPrompt = `Context:\n${contextText}\n\nQuestion: ${question}`;

    return this.chat(
      [
        { role: 'system', content: systemPrompt },
        { role: 'user', content: userPrompt },
      ],
      { temperature: options?.temperature ?? 0, seed: 42 },
    );
  }
}
