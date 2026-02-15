import { Controller, Post, Body, Res, Get, HttpCode, Logger } from '@nestjs/common';
import { Response } from 'express';
import { AgentService } from './agent.service';
import { CodeActionDto, ActionType } from './dto';
import { VALID_ACTIONS } from './prompts';

@Controller('agent')
export class AgentController {
  private readonly logger = new Logger(AgentController.name);

  constructor(private readonly agentService: AgentService) {}

  /**
   * Execute a code action (non-streaming).
   */
  @Post('execute')
  @HttpCode(200)
  async execute(@Body() dto: CodeActionDto) {
    const result = await this.agentService.execute(dto);
    return {
      action: dto.action,
      response: result,
      timestamp: new Date().toISOString(),
    };
  }

  /**
   * Execute a code action with SSE streaming + tool-use events.
   *
   * Event types:
   *   data: {"type":"text","content":"chunk"}
   *   data: {"type":"tool_start","tool":"createFile","args":{...}}
   *   data: {"type":"tool_end","tool":"createFile","success":true,"message":"..."}
   *   data: [DONE]
   */
  @Post('stream')
  @HttpCode(200)
  async stream(@Body() dto: CodeActionDto, @Res() res: Response) {
    res.setHeader('Content-Type', 'text/event-stream');
    res.setHeader('Cache-Control', 'no-cache');
    res.setHeader('Connection', 'keep-alive');
    res.setHeader('X-Accel-Buffering', 'no');

    try {
      for await (const event of this.agentService.executeStream(dto)) {
        res.write(`data: ${JSON.stringify(event)}\n\n`);
      }
      res.write(`data: [DONE]\n\n`);
    } catch (error) {
      this.logger.error(`Stream error: ${error.message}`, error.stack);
      res.write(
        `data: ${JSON.stringify({ type: 'error', content: error.message || 'Stream failed' })}\n\n`,
      );
    } finally {
      res.end();
    }
  }

  @Get('actions')
  getActions() {
    return {
      actions: VALID_ACTIONS,
      descriptions: {
        [ActionType.CHAT]: 'General coding chat with tool-use (create/edit files, run commands)',
        [ActionType.EXPLAIN]: 'Explain selected code',
        [ActionType.FIX]: 'Find and fix bugs in code',
        [ActionType.REFACTOR]: 'Refactor code for better quality',
        [ActionType.REVIEW]: 'Code review with feedback',
        [ActionType.GENERATE]: 'Generate code from description',
        [ActionType.COMPLETE]: 'Complete code at cursor position',
        [ActionType.TEST]: 'Generate unit tests for code',
        [ActionType.DOCUMENT]: 'Add documentation to code',
      },
    };
  }
}
