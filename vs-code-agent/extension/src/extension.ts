import * as vscode from 'vscode';
import { ChatViewProvider } from './providers/chat-view-provider';
import { CodingAgentCodeActionProvider } from './providers/code-actions-provider';
import { ApiService } from './services/api.service';
import { registerCommands } from './commands';

/**
 * Extension entry point.
 * Activates the Coding AI Agent extension with:
 * - Chat sidebar webview
 * - Editor context menu commands
 * - Code action provider (lightbulb)
 * - Keyboard shortcuts
 */
export function activate(context: vscode.ExtensionContext) {
  const outputChannel = vscode.window.createOutputChannel('Coding Agent');
  outputChannel.appendLine('Coding AI Agent extension activated');

  // Initialize the API service
  const apiService = new ApiService();

  // Register the chat sidebar webview provider
  const chatProvider = new ChatViewProvider(context.extensionUri, apiService);
  context.subscriptions.push(
    vscode.window.registerWebviewViewProvider(
      ChatViewProvider.viewType,
      chatProvider,
      { webviewOptions: { retainContextWhenHidden: true } },
    ),
  );

  // Register all commands (explain, fix, refactor, review, generate, test, document, newChat)
  registerCommands(context, chatProvider);

  // Register code action provider for all languages
  context.subscriptions.push(
    vscode.languages.registerCodeActionsProvider(
      { scheme: 'file' },
      new CodingAgentCodeActionProvider(),
      {
        providedCodeActionKinds:
          CodingAgentCodeActionProvider.providedCodeActionKinds,
      },
    ),
  );

  // Status bar item showing connection status
  const statusBarItem = vscode.window.createStatusBarItem(
    vscode.StatusBarAlignment.Right,
    100,
  );
  statusBarItem.text = '$(hubot) Agent';
  statusBarItem.tooltip = 'Coding AI Agent';
  statusBarItem.command = 'codingAgent.newChat';
  statusBarItem.show();
  context.subscriptions.push(statusBarItem);

  // Check backend health periodically (status bar + webview)
  checkAndUpdateStatus(apiService, statusBarItem, chatProvider, outputChannel);
  const healthInterval = setInterval(
    () => checkAndUpdateStatus(apiService, statusBarItem, chatProvider, outputChannel),
    30000,
  );
  context.subscriptions.push({ dispose: () => clearInterval(healthInterval) });

  outputChannel.appendLine('All providers and commands registered');
}

async function checkAndUpdateStatus(
  apiService: ApiService,
  statusBarItem: vscode.StatusBarItem,
  chatProvider: ChatViewProvider,
  outputChannel: vscode.OutputChannel,
) {
  try {
    const healthy = await apiService.healthCheck();
    // Update status bar
    if (healthy) {
      statusBarItem.text = '$(hubot) Agent';
      statusBarItem.backgroundColor = undefined;
      statusBarItem.tooltip = 'Coding AI Agent — Connected';
    } else {
      statusBarItem.text = '$(hubot) Agent $(warning)';
      statusBarItem.backgroundColor = new vscode.ThemeColor(
        'statusBarItem.warningBackground',
      );
      statusBarItem.tooltip =
        'Coding AI Agent — Backend not reachable. Start the server.';
    }
    // Also update webview dot
    chatProvider.updateHealthStatus(healthy);
  } catch (err: any) {
    outputChannel.appendLine(`Health check failed: ${err.message}`);
    statusBarItem.text = '$(hubot) Agent $(warning)';
    statusBarItem.backgroundColor = new vscode.ThemeColor(
      'statusBarItem.warningBackground',
    );
    chatProvider.updateHealthStatus(false);
  }
}

export function deactivate() {
  // Clean up
}
