import * as vscode from 'vscode';
import { ApiService } from '../services/api.service';

/**
 * Webview provider for the chat sidebar panel.
 * Renders a beautiful chat UI and handles communication between
 * the webview and the backend API.
 */
export class ChatViewProvider implements vscode.WebviewViewProvider {
  public static readonly viewType = 'codingAgent.chatView';

  private webviewView?: vscode.WebviewView;
  private conversationHistory: { role: string; content: string }[] = [];
  private abortSignal: { aborted: boolean } = { aborted: false };

  constructor(
    private readonly extensionUri: vscode.Uri,
    private readonly apiService: ApiService,
  ) {}

  resolveWebviewView(
    webviewView: vscode.WebviewView,
    _context: vscode.WebviewViewResolveContext,
    _token: vscode.CancellationToken,
  ) {
    this.webviewView = webviewView;

    webviewView.webview.options = {
      enableScripts: true,
      localResourceRoots: [this.extensionUri],
    };

    // Register message handler BEFORE setting HTML
    webviewView.webview.onDidReceiveMessage(async (message) => {
      switch (message.type) {
        case 'chat':
          await this.handleChat(message.text, message.action || 'chat');
          break;
        case 'abort':
          this.abortSignal.aborted = true;
          break;
        case 'newChat':
          this.clearConversation();
          break;
        case 'ready':
          this.checkBackendHealth();
          break;
      }
    });

    webviewView.webview.html = this.getHtmlContent(webviewView.webview);

    // Fallback health check
    setTimeout(() => this.checkBackendHealth(), 1500);
  }

  async sendCodeAction(action: string, code: string, language: string, filePath?: string) {
    if (this.webviewView) {
      this.webviewView.show(true);
    }

    const actionMessages: Record<string, string> = {
      explain: 'Explain this code',
      fix: 'Find and fix any bugs in this code',
      refactor: 'Refactor this code for better quality',
      review: 'Review this code and provide feedback',
      test: 'Generate unit tests for this code',
      document: 'Add documentation to this code',
    };

    const message = actionMessages[action] || `Perform ${action} on this code`;

    this.postMessage({
      type: 'userMessage',
      text: message,
      code,
      language,
    });

    await this.handleChat(message, action, code, language, filePath);
  }

  updateHealthStatus(healthy: boolean) {
    this.postMessage({ type: 'healthStatus', healthy });
  }

  clearConversation() {
    this.conversationHistory = [];
    this.postMessage({ type: 'clearChat' });
  }

  private async handleChat(
    text: string,
    action: string,
    code?: string,
    language?: string,
    filePath?: string,
  ) {
    if (!code) {
      const editor = vscode.window.activeTextEditor;
      if (editor) {
        const selection = editor.selection;
        if (!selection.isEmpty) {
          code = editor.document.getText(selection);
          language = editor.document.languageId;
          filePath = editor.document.fileName;
        }
      }
    }

    this.conversationHistory.push({ role: 'user', content: text });
    this.abortSignal = { aborted: false };
    this.postMessage({ type: 'responseStart' });

    const config = vscode.workspace.getConfiguration('codingAgent');
    const useStream = config.get<boolean>('streamResponses', true);

    try {
      const workspaceFolders = vscode.workspace.workspaceFolders;
      const workspacePath = workspaceFolders?.[0]?.uri.fsPath || '';

      const request = {
        action,
        message: text,
        code,
        language,
        filePath,
        workspacePath,
        conversationHistory: this.conversationHistory.slice(0, -1),
      };

      if (useStream) {
        const fullResponse = await this.apiService.stream(
          request,
          (event) => {
            switch (event.type) {
              case 'text':
                this.postMessage({ type: 'responseChunk', text: event.content });
                break;
              case 'tool_start':
                this.postMessage({
                  type: 'toolStart',
                  tool: event.tool,
                  args: event.args,
                });
                break;
              case 'tool_end':
                this.postMessage({
                  type: 'toolEnd',
                  tool: event.tool,
                  success: event.success,
                  message: event.message,
                });
                // Auto-open created/edited files in the editor
                if (event.success && event.tool === 'createFile' && event.args) {
                  this.openFileInEditor(event.args.filePath, workspacePath);
                }
                if (event.success && event.tool === 'editFile' && event.args) {
                  this.openFileInEditor(event.args.filePath, workspacePath);
                }
                break;
            }
          },
          this.abortSignal,
        );
        this.conversationHistory.push({ role: 'assistant', content: fullResponse });
      } else {
        const result = await this.apiService.execute(request);
        this.postMessage({ type: 'responseChunk', text: result.response });
        this.conversationHistory.push({ role: 'assistant', content: result.response });
      }

      this.postMessage({ type: 'responseEnd' });
    } catch (error: any) {
      const errorMsg = error.message || 'Failed to get response from the agent';
      this.postMessage({ type: 'error', text: errorMsg });
      this.conversationHistory.pop();
    }
  }

  private async checkBackendHealth() {
    const isHealthy = await this.apiService.healthCheck();
    this.postMessage({ type: 'healthStatus', healthy: isHealthy });
  }

  private async openFileInEditor(filePath: string, workspacePath: string) {
    try {
      const path = require('path');
      const fullPath = path.isAbsolute(filePath)
        ? filePath
        : path.join(workspacePath, filePath);
      const uri = vscode.Uri.file(fullPath);
      const doc = await vscode.workspace.openTextDocument(uri);
      await vscode.window.showTextDocument(doc, { preview: false });
    } catch {
      // File might not exist yet or path is invalid
    }
  }

  private postMessage(message: any) {
    this.webviewView?.webview.postMessage(message);
  }

  private getHtmlContent(webview: vscode.Webview): string {
    const scriptUri = webview.asWebviewUri(
      vscode.Uri.joinPath(this.extensionUri, 'media', 'chat.js'),
    );

    // CSS is safe in template literals (no regex / backslash issues)
    return `<!DOCTYPE html>
<html lang="en">
<head>
  <meta charset="UTF-8">
  <meta name="viewport" content="width=device-width, initial-scale=1.0">
  <style>
    * { margin: 0; padding: 0; box-sizing: border-box; }
    body {
      font-family: var(--vscode-font-family, -apple-system, BlinkMacSystemFont, 'Segoe UI', sans-serif);
      font-size: var(--vscode-font-size, 13px);
      color: var(--vscode-foreground);
      background: var(--vscode-sideBar-background, var(--vscode-editor-background));
      height: 100vh;
      display: flex;
      flex-direction: column;
      overflow: hidden;
    }
    .header {
      display: flex; align-items: center; gap: 8px;
      padding: 10px 14px;
      border-bottom: 1px solid var(--vscode-panel-border, rgba(255,255,255,0.1));
      flex-shrink: 0;
    }
    .header-title { font-size: 12px; font-weight: 600; text-transform: uppercase; letter-spacing: 0.5px; opacity: 0.8; flex: 1; }
    .status-dot {
      width: 8px; height: 8px; border-radius: 50%;
      background: var(--vscode-testing-iconQueued);
      transition: background 0.3s;
    }
    .status-dot.connected { background: var(--vscode-testing-iconPassed, #4caf50); }
    .status-dot.disconnected { background: var(--vscode-testing-iconFailed, #f44336); }
    .quick-actions {
      display: flex; gap: 6px; padding: 8px 14px; flex-wrap: wrap;
      border-bottom: 1px solid var(--vscode-panel-border, rgba(255,255,255,0.06));
      flex-shrink: 0;
    }
    .quick-action-btn {
      font-size: 11px; padding: 4px 10px; border-radius: 12px;
      border: 1px solid var(--vscode-button-secondaryBackground, rgba(255,255,255,0.15));
      background: transparent; color: var(--vscode-foreground); cursor: pointer;
      transition: all 0.15s; white-space: nowrap;
    }
    .quick-action-btn:hover {
      background: var(--vscode-button-secondaryBackground, rgba(255,255,255,0.1));
      border-color: var(--vscode-focusBorder, #007acc);
    }
    .messages {
      flex: 1; overflow-y: auto; padding: 14px;
      display: flex; flex-direction: column; gap: 16px;
    }
    .messages::-webkit-scrollbar { width: 6px; }
    .messages::-webkit-scrollbar-track { background: transparent; }
    .messages::-webkit-scrollbar-thumb { background: var(--vscode-scrollbarSlider-background); border-radius: 3px; }
    .welcome { text-align: center; padding: 30px 20px; opacity: 0.6; }
    .welcome h3 { font-size: 15px; margin-bottom: 8px; font-weight: 600; }
    .welcome p { font-size: 12px; line-height: 1.5; }
    .message { display: flex; flex-direction: column; gap: 6px; animation: fadeIn 0.2s ease; }
    @keyframes fadeIn { from { opacity: 0; transform: translateY(4px); } to { opacity: 1; transform: translateY(0); } }
    .message-label { font-size: 11px; font-weight: 600; text-transform: uppercase; letter-spacing: 0.4px; opacity: 0.6; }
    .message-content { line-height: 1.6; word-wrap: break-word; overflow-wrap: break-word; }
    .message.user .message-content {
      background: var(--vscode-input-background, rgba(255,255,255,0.06));
      padding: 10px 14px; border-radius: 10px;
      border: 1px solid var(--vscode-input-border, rgba(255,255,255,0.1));
    }
    .message.assistant .message-content { padding: 2px 0; }
    .code-context { font-size: 11px; padding: 4px 8px; background: var(--vscode-textCodeBlock-background, rgba(255,255,255,0.06)); border-radius: 4px; display: inline-block; margin-bottom: 4px; opacity: 0.7; }
    .message-content p { margin-bottom: 8px; }
    .message-content p:last-child { margin-bottom: 0; }
    .message-content strong { font-weight: 600; }
    .message-content em { font-style: italic; }
    .message-content code {
      font-family: var(--vscode-editor-font-family, 'Fira Code', monospace);
      font-size: 0.9em; padding: 2px 5px; border-radius: 3px;
      background: var(--vscode-textCodeBlock-background, rgba(255,255,255,0.08));
    }
    .message-content pre {
      margin: 10px 0; border-radius: 8px; overflow: hidden;
      border: 1px solid var(--vscode-panel-border, rgba(255,255,255,0.1));
    }
    .code-header {
      display: flex; align-items: center; justify-content: space-between;
      padding: 6px 12px; font-size: 11px;
      background: var(--vscode-titleBar-activeBackground, rgba(255,255,255,0.04));
      border-bottom: 1px solid var(--vscode-panel-border, rgba(255,255,255,0.08));
    }
    .code-lang { opacity: 0.6; text-transform: uppercase; letter-spacing: 0.5px; }
    .copy-btn { font-size: 11px; padding: 2px 8px; border: none; border-radius: 4px; background: transparent; color: var(--vscode-foreground); cursor: pointer; opacity: 0.6; transition: opacity 0.15s; }
    .copy-btn:hover { opacity: 1; }
    .message-content pre code {
      display: block; padding: 12px; overflow-x: auto; font-size: 12px; line-height: 1.5;
      background: var(--vscode-textCodeBlock-background, rgba(0,0,0,0.2)); border-radius: 0;
    }
    .message-content ul, .message-content ol { padding-left: 20px; margin: 6px 0; }
    .message-content li { margin: 3px 0; }
    .message-content h1, .message-content h2, .message-content h3, .message-content h4 { margin: 12px 0 6px; font-weight: 600; }
    .message-content h1 { font-size: 1.3em; }
    .message-content h2 { font-size: 1.2em; }
    .message-content h3 { font-size: 1.1em; }
    .message-content blockquote { border-left: 3px solid var(--vscode-focusBorder, #007acc); padding-left: 12px; margin: 8px 0; opacity: 0.8; }
    .message-content hr { border: none; border-top: 1px solid var(--vscode-panel-border, rgba(255,255,255,0.1)); margin: 12px 0; }
    .typing-indicator { display: flex; gap: 4px; padding: 8px 0; }
    .typing-indicator span { width: 6px; height: 6px; border-radius: 50%; background: var(--vscode-foreground); opacity: 0.3; animation: pulse 1.4s infinite; }
    .typing-indicator span:nth-child(2) { animation-delay: 0.2s; }
    .typing-indicator span:nth-child(3) { animation-delay: 0.4s; }
    @keyframes pulse { 0%, 80%, 100% { opacity: 0.3; transform: scale(1); } 40% { opacity: 0.8; transform: scale(1.2); } }
    .error-msg { padding: 10px 14px; border-radius: 8px; background: var(--vscode-inputValidation-errorBackground, rgba(255,0,0,0.1)); border: 1px solid var(--vscode-inputValidation-errorBorder, rgba(255,0,0,0.4)); font-size: 12px; color: var(--vscode-errorForeground, #f44336); }
    .input-area { padding: 10px 14px 14px; border-top: 1px solid var(--vscode-panel-border, rgba(255,255,255,0.1)); flex-shrink: 0; }
    .input-wrapper { display: flex; gap: 8px; align-items: flex-end; }
    #messageInput {
      flex: 1; font-family: var(--vscode-font-family); font-size: var(--vscode-font-size, 13px);
      color: var(--vscode-input-foreground, var(--vscode-foreground));
      background: var(--vscode-input-background);
      border: 1px solid var(--vscode-input-border, rgba(255,255,255,0.15));
      border-radius: 8px; padding: 8px 12px; resize: none;
      min-height: 38px; max-height: 150px; outline: none; transition: border-color 0.15s;
    }
    #messageInput:focus { border-color: var(--vscode-focusBorder, #007acc); }
    #messageInput::placeholder { color: var(--vscode-input-placeholderForeground, rgba(255,255,255,0.35)); }
    .send-btn {
      width: 38px; height: 38px; border-radius: 8px; border: none;
      background: var(--vscode-button-background, #007acc); color: var(--vscode-button-foreground, #fff);
      cursor: pointer; display: flex; align-items: center; justify-content: center;
      transition: opacity 0.15s; flex-shrink: 0;
    }
    .send-btn:hover { opacity: 0.85; }
    .send-btn:disabled { opacity: 0.4; cursor: not-allowed; }
    .send-btn svg { width: 16px; height: 16px; }
    .stop-btn { background: var(--vscode-inputValidation-errorBackground, #c62828); }
    .input-hint { font-size: 11px; opacity: 0.5; margin-top: 6px; text-align: center; }
    .tool-action {
      display: flex; align-items: center; gap: 10px;
      padding: 8px 12px; border-radius: 8px;
      background: var(--vscode-textCodeBlock-background, rgba(255,255,255,0.04));
      border: 1px solid var(--vscode-panel-border, rgba(255,255,255,0.1));
      font-size: 12px; animation: fadeIn 0.2s ease;
    }
    .tool-icon { font-size: 16px; opacity: 0.7; flex-shrink: 0; }
    .tool-info { flex: 1; min-width: 0; }
    .tool-name { font-weight: 600; text-transform: capitalize; }
    .tool-detail { font-size: 11px; opacity: 0.6; white-space: nowrap; overflow: hidden; text-overflow: ellipsis; }
    .tool-status { font-size: 10px; padding: 2px 8px; border-radius: 10px; font-weight: 600; white-space: nowrap; }
    .tool-running { background: rgba(255,165,0,0.15); color: orange; }
    .tool-success { background: rgba(76,175,80,0.15); color: #4caf50; }
    .tool-error { background: rgba(244,67,54,0.15); color: #f44336; }
  </style>
</head>
<body>
  <div class="header">
    <div class="status-dot" id="statusDot" title="Checking..."></div>
    <div class="header-title">Coding Agent</div>
  </div>
  <div class="quick-actions">
    <button class="quick-action-btn" data-action="explain">Explain</button>
    <button class="quick-action-btn" data-action="fix">Fix</button>
    <button class="quick-action-btn" data-action="refactor">Refactor</button>
    <button class="quick-action-btn" data-action="review">Review</button>
    <button class="quick-action-btn" data-action="test">Test</button>
    <button class="quick-action-btn" data-action="document">Docs</button>
  </div>
  <div class="messages" id="messages">
    <div class="welcome" id="welcome">
      <h3>Coding AI Agent</h3>
      <p>Select code and use the buttons above,<br>or type a message below.</p>
    </div>
  </div>
  <div class="input-area">
    <div class="input-wrapper">
      <textarea id="messageInput" placeholder="Ask about your code..." rows="1"></textarea>
      <button class="send-btn" id="sendBtn" title="Send message">
        <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2">
          <path d="M22 2L11 13"></path>
          <path d="M22 2L15 22L11 13L2 9L22 2Z"></path>
        </svg>
      </button>
    </div>
    <div class="input-hint">Enter to send · Shift+Enter for new line</div>
  </div>
  <script src="${scriptUri}"></script>
</body>
</html>`;
  }
}
