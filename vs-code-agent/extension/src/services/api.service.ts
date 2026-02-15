import * as vscode from 'vscode';
import * as http from 'http';
import * as https from 'https';
import { URL } from 'url';

export interface CodeActionRequest {
  action: string;
  message: string;
  code?: string;
  language?: string;
  filePath?: string;
  workspacePath?: string;
  conversationHistory?: { role: string; content: string }[];
  model?: string;
  temperature?: number;
  maxTokens?: number;
}

export interface ApiResponse {
  action: string;
  response: string;
  timestamp: string;
}

export interface StreamEvent {
  type: 'text' | 'tool_start' | 'tool_end';
  content?: string;
  tool?: string;
  args?: Record<string, any>;
  success?: boolean;
  message?: string;
}

/**
 * Service that communicates with the Coding Agent backend API.
 * Supports both standard JSON responses and SSE streaming.
 */
export class ApiService {
  private getConfig() {
    const config = vscode.workspace.getConfiguration('codingAgent');
    return {
      apiUrl: config.get<string>('apiUrl', 'http://localhost:3000'),
      model: config.get<string>('model', ''),
      temperature: config.get<number>('temperature', 0.7),
      maxTokens: config.get<number>('maxTokens', 4096),
      stream: config.get<boolean>('streamResponses', true),
    };
  }

  /**
   * Check if the backend is reachable.
   */
  async healthCheck(): Promise<boolean> {
    try {
      const config = this.getConfig();
      const response = await this.httpRequest(
        `${config.apiUrl}/api/health`,
        'GET',
        undefined,
        3000,
      );
      const data = JSON.parse(response);
      return data.status === 'ok';
    } catch {
      return false;
    }
  }

  /**
   * Execute a code action (non-streaming).
   */
  async execute(request: CodeActionRequest): Promise<ApiResponse> {
    const config = this.getConfig();
    const body = this.buildRequestBody(request, config);
    const response = await this.httpRequest(
      `${config.apiUrl}/api/agent/execute`,
      'POST',
      body,
      120000,
    );
    return JSON.parse(response);
  }

  /**
   * Execute a code action with SSE streaming + tool-use events.
   * onEvent callback receives typed events: text chunks, tool starts/ends.
   * Returns the complete assembled text response.
   */
  async stream(
    request: CodeActionRequest,
    onEvent: (event: StreamEvent) => void,
    abortSignal?: { aborted: boolean },
  ): Promise<string> {
    const config = this.getConfig();
    const body = this.buildRequestBody(request, config);

    return new Promise<string>((resolve, reject) => {
      const url = new URL(`${config.apiUrl}/api/agent/stream`);
      const isHttps = url.protocol === 'https:';
      const lib = isHttps ? https : http;

      const postData = JSON.stringify(body);
      let fullResponse = '';

      const req = lib.request(
        {
          hostname: url.hostname,
          port: url.port || (isHttps ? 443 : 80),
          path: url.pathname,
          method: 'POST',
          headers: {
            'Content-Type': 'application/json',
            'Content-Length': Buffer.byteLength(postData),
            Accept: 'text/event-stream',
          },
        },
        (res) => {
          if (res.statusCode !== 200) {
            let errBody = '';
            res.on('data', (c: Buffer) => (errBody += c.toString()));
            res.on('end', () =>
              reject(new Error(`Server error ${res.statusCode}: ${errBody}`)),
            );
            return;
          }

          let buffer = '';

          res.on('data', (chunk: Buffer) => {
            if (abortSignal?.aborted) {
              req.destroy();
              resolve(fullResponse);
              return;
            }

            buffer += chunk.toString();
            const lines = buffer.split('\n');
            buffer = lines.pop() || '';

            for (const line of lines) {
              if (line.startsWith('data: ')) {
                const data = line.slice(6).trim();
                if (data === '[DONE]') {
                  continue;
                }
                try {
                  const parsed = JSON.parse(data);

                  if (parsed.type === 'text' && parsed.content) {
                    fullResponse += parsed.content;
                    onEvent({ type: 'text', content: parsed.content });
                  } else if (parsed.type === 'tool_start') {
                    onEvent({
                      type: 'tool_start',
                      tool: parsed.tool,
                      args: parsed.args,
                    });
                  } else if (parsed.type === 'tool_end') {
                    onEvent({
                      type: 'tool_end',
                      tool: parsed.tool,
                      success: parsed.success,
                      message: parsed.message,
                    });
                  } else if (parsed.type === 'error' || parsed.error) {
                    reject(new Error(parsed.content || parsed.error));
                  }
                  // Backward compat: old format { content: "..." }
                  else if (parsed.content && !parsed.type) {
                    fullResponse += parsed.content;
                    onEvent({ type: 'text', content: parsed.content });
                  }
                } catch {
                  // skip unparseable lines
                }
              }
            }
          });

          res.on('end', () => resolve(fullResponse));
          res.on('error', reject);
        },
      );

      req.on('error', reject);
      req.on('timeout', () => {
        req.destroy();
        reject(new Error('Request timed out'));
      });
      req.write(postData);
      req.end();
    });
  }

  private buildRequestBody(
    request: CodeActionRequest,
    config: ReturnType<typeof this.getConfig>,
  ) {
    return {
      action: request.action,
      message: request.message,
      code: request.code,
      language: request.language,
      filePath: request.filePath,
      workspacePath: request.workspacePath,
      conversationHistory: request.conversationHistory,
      model: request.model || config.model || undefined,
      temperature: request.temperature ?? config.temperature,
      maxTokens: request.maxTokens ?? config.maxTokens,
    };
  }

  /**
   * HTTP request helper with proper timeout handling.
   */
  private httpRequest(
    url: string,
    method: string,
    body?: Record<string, any>,
    timeoutMs: number = 10000,
  ): Promise<string> {
    return new Promise((resolve, reject) => {
      const parsedUrl = new URL(url);
      const isHttps = parsedUrl.protocol === 'https:';
      const lib = isHttps ? https : http;

      const postData = body ? JSON.stringify(body) : undefined;

      const req = lib.request(
        {
          hostname: parsedUrl.hostname,
          port: parsedUrl.port || (isHttps ? 443 : 80),
          path: parsedUrl.pathname + parsedUrl.search,
          method,
          headers: {
            'Content-Type': 'application/json',
            ...(postData && {
              'Content-Length': Buffer.byteLength(postData),
            }),
          },
        },
        (res) => {
          let data = '';
          res.on('data', (chunk) => (data += chunk));
          res.on('end', () => {
            if (res.statusCode && res.statusCode >= 400) {
              reject(new Error(`HTTP ${res.statusCode}: ${data}`));
            } else {
              resolve(data);
            }
          });
          res.on('error', reject);
        },
      );

      // Proper timeout — destroy the request if it takes too long
      req.setTimeout(timeoutMs, () => {
        req.destroy();
        reject(new Error(`Request timed out after ${timeoutMs}ms`));
      });

      req.on('error', reject);
      if (postData) {
        req.write(postData);
      }
      req.end();
    });
  }
}
