import * as vscode from 'vscode';
import { ChatPanelProvider } from './panels/ChatPanelProvider';
import { PicoClient } from './providers/PicoClient';
import { registerCommands } from './commands/registerCommands';

let client: PicoClient;

export async function activate(context: vscode.ExtensionContext): Promise<void> {
    const config = vscode.workspace.getConfiguration('picoclaw');
    const gatewayUrl = config.get<string>('gatewayUrl', 'ws://localhost:18790');
    const token = config.get<string>('token', 'dev-token-change-in-production');

    client = new PicoClient(gatewayUrl, token);

    const workspaceRoot = vscode.workspace.workspaceFolders?.[0]?.uri.fsPath || '';
    const chatProvider = new ChatPanelProvider(context.extensionUri, client, workspaceRoot, context);

    context.subscriptions.push(
        vscode.window.registerWebviewViewProvider('picoclaw.chatPanel', chatProvider, {
            webviewOptions: { retainContextWhenHidden: true },
        }),
    );

    registerCommands(context, client, chatProvider);

    client.onConnectionChange((connected) => {
        chatProvider.updateConnectionStatus();
    });

    // Sync PicoClient's session ID with the chat provider's initial session
    chatProvider.syncInitialSession(client);

    try {
        await client.connect();
        vscode.window.showInformationMessage('PicoClaw: Connected to gateway');
    } catch {
        vscode.window.showWarningMessage(
            'PicoClaw: Could not connect to gateway. Start it with: picoclaw gateway'
        );
    }
}

export function deactivate(): void {
    client?.dispose();
}
