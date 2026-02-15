import { Injectable, Logger } from '@nestjs/common';
import { LlmService, ChatMessage } from '../llm/llm.service';
import { CodeActionDto } from './dto';
import { SYSTEM_PROMPTS, AgentAction } from './prompts';
import {
  TOOL_DEFINITIONS,
  executeTool,
  AgentStreamEvent,
} from './tools';

const MAX_TOOL_ITERATIONS = 10;

@Injectable()
export class AgentService {
  private readonly logger = new Logger(AgentService.name);

  constructor(private readonly llmService: LlmService) {}

  /**
   * Execute a code action (non-streaming) with tool-use support.
   */
  async execute(dto: CodeActionDto): Promise<string> {
    const messages = this.buildMessages(dto);
    const useTools = dto.action === 'chat' || dto.action === 'generate';

    if (!useTools) {
      return this.llmService.chat(messages, {
        temperature: dto.temperature,
        maxTokens: dto.maxTokens,
        model: dto.model,
      });
    }

    // Agentic loop with tool calling
    let fullResponse = '';
    for (let i = 0; i < MAX_TOOL_ITERATIONS; i++) {
      const result = await this.llmService.chatWithTools(
        messages,
        TOOL_DEFINITIONS,
        { temperature: dto.temperature, maxTokens: dto.maxTokens, model: dto.model },
      );

      if (result.content) {
        fullResponse += result.content;
      }

      if (result.toolCalls.length === 0) break;

      // Add assistant message with tool calls
      messages.push({
        role: 'assistant',
        content: result.content,
        tool_calls: result.toolCalls.map((tc) => ({
          id: tc.id,
          type: 'function',
          function: { name: tc.name, arguments: tc.arguments },
        })),
      });

      // Execute each tool and add results
      for (const tc of result.toolCalls) {
        const args = JSON.parse(tc.arguments);
        const toolResult = executeTool(tc.name, args, dto.workspacePath);
        messages.push({
          role: 'tool',
          content: toolResult.result,
          tool_call_id: tc.id,
        });
      }
    }

    return fullResponse;
  }

  /**
   * Execute a code action with streaming and tool-use.
   * Yields AgentStreamEvent objects.
   */
  async *executeStream(dto: CodeActionDto): AsyncGenerator<AgentStreamEvent> {
    const messages = this.buildMessages(dto);
    const useTools = dto.action === 'chat' || dto.action === 'generate';

    if (!useTools) {
      // Simple streaming without tools
      for await (const chunk of this.llmService.chatStream(messages, {
        temperature: dto.temperature,
        maxTokens: dto.maxTokens,
        model: dto.model,
      })) {
        yield { type: 'text', content: chunk };
      }
      return;
    }

    // Agentic streaming loop with tools
    for (let i = 0; i < MAX_TOOL_ITERATIONS; i++) {
      let toolCalls: { id: string; name: string; arguments: string }[] = [];
      let fullContent = '';

      for await (const event of this.llmService.chatStreamWithTools(
        messages,
        TOOL_DEFINITIONS,
        { temperature: dto.temperature, maxTokens: dto.maxTokens, model: dto.model },
      )) {
        if (event.type === 'text') {
          yield { type: 'text', content: event.content };
        } else if (event.type === 'done') {
          toolCalls = event.toolCalls;
          fullContent = event.fullContent;
        }
      }

      // No tool calls — we're done
      if (toolCalls.length === 0) break;

      // Add assistant message with tool calls to history
      messages.push({
        role: 'assistant',
        content: fullContent || null,
        tool_calls: toolCalls.map((tc) => ({
          id: tc.id,
          type: 'function',
          function: { name: tc.name, arguments: tc.arguments },
        })),
      });

      // Execute each tool
      for (const tc of toolCalls) {
        let args: Record<string, any>;
        try {
          args = JSON.parse(tc.arguments);
        } catch {
          args = {};
        }

        this.logger.log(`Tool call: ${tc.name}(${JSON.stringify(args)})`);

        yield {
          type: 'tool_start',
          tool: tc.name,
          args,
        };

        const toolResult = executeTool(tc.name, args, dto.workspacePath);

        yield {
          type: 'tool_end',
          tool: tc.name,
          success: toolResult.success,
          message: toolResult.result,
        };

        // Add tool result to message history for next LLM call
        messages.push({
          role: 'tool',
          content: toolResult.result,
          tool_call_id: tc.id,
        });
      }

      // Loop continues — LLM will see the tool results and generate next response
    }
  }

  private buildMessages(dto: CodeActionDto): ChatMessage[] {
    const action = dto.action as AgentAction;
    const systemPrompt = SYSTEM_PROMPTS[action] || SYSTEM_PROMPTS.chat;

    const messages: ChatMessage[] = [
      { role: 'system', content: systemPrompt },
    ];

    if (dto.conversationHistory?.length) {
      for (const msg of dto.conversationHistory) {
        messages.push({
          role: msg.role as 'user' | 'assistant',
          content: msg.content,
        });
      }
    }

    const userMessage = this.buildUserMessage(dto);
    messages.push({ role: 'user', content: userMessage });

    return messages;
  }

  private buildUserMessage(dto: CodeActionDto): string {
    const parts: string[] = [];

    if (dto.workspacePath) {
      parts.push(`Workspace path: ${dto.workspacePath}`);
    }

    if (dto.code) {
      const langTag = dto.language || '';
      const filePart = dto.filePath ? ` (${dto.filePath})` : '';
      parts.push(
        `Here is the code${filePart}:\n\`\`\`${langTag}\n${dto.code}\n\`\`\``,
      );
    }

    parts.push(dto.message);

    return parts.join('\n\n');
  }
}
