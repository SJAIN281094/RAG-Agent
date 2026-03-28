import * as vscode from 'vscode';
import { PicoClient } from '../providers/PicoClient';
import { ChatPanelProvider } from '../panels/ChatPanelProvider';

function ensureConnected(client: PicoClient): boolean {
    if (!client.isConnected) {
        vscode.window.showWarningMessage(
            'PicoClaw: Not connected to gateway. Start it with: picoclaw gateway'
        );
        return false;
    }
    return true;
}

export function registerCommands(
    context: vscode.ExtensionContext,
    client: PicoClient,
    chatProvider: ChatPanelProvider,
): void {
    context.subscriptions.push(
        vscode.commands.registerCommand('picoclaw.openChat', () => {
            vscode.commands.executeCommand('picoclaw.chatPanel.focus');
        }),

        vscode.commands.registerCommand('picoclaw.askAboutSelection', async () => {
            if (!ensureConnected(client)) return;
            const editor = vscode.window.activeTextEditor;
            if (!editor) return;
            const selection = editor.document.getText(editor.selection);
            if (!selection) {
                vscode.window.showWarningMessage('No text selected');
                return;
            }
            const question = await vscode.window.showInputBox({
                prompt: 'What would you like to know about this code?',
            });
            if (question) {
                const ctx = `File: ${editor.document.fileName}\n\`\`\`\n${selection}\n\`\`\``;
                chatProvider.sendToAgent(question, ctx);
            }
        }),

        vscode.commands.registerCommand('picoclaw.explainCode', async () => {
            if (!ensureConnected(client)) return;
            const editor = vscode.window.activeTextEditor;
            if (!editor) return;
            const selection = editor.document.getText(editor.selection);
            if (!selection) return;
            const ctx = `File: ${editor.document.fileName}\n\`\`\`\n${selection}\n\`\`\``;
            chatProvider.sendToAgent(
                'Explain this code in detail. What does it do, and are there any issues?',
                ctx,
            );
        }),

        vscode.commands.registerCommand('picoclaw.refactorCode', async () => {
            if (!ensureConnected(client)) return;
            const editor = vscode.window.activeTextEditor;
            if (!editor) return;
            const selection = editor.document.getText(editor.selection);
            if (!selection) return;
            const instruction = await vscode.window.showInputBox({
                prompt: 'How should this code be refactored?',
            });
            if (instruction) {
                const ctx = `File: ${editor.document.fileName}\n\`\`\`\n${selection}\n\`\`\``;
                chatProvider.sendToAgent(`Refactor this code: ${instruction}`, ctx);
            }
        }),

        vscode.commands.registerCommand('picoclaw.fixCode', async () => {
            if (!ensureConnected(client)) return;
            const editor = vscode.window.activeTextEditor;
            if (!editor) return;
            const selection = editor.document.getText(editor.selection);
            const diagnostics = vscode.languages.getDiagnostics(editor.document.uri);
            const errors = diagnostics
                .filter(d => d.severity === vscode.DiagnosticSeverity.Error)
                .map(d => `Line ${d.range.start.line + 1}: ${d.message}`)
                .join('\n');
            const code = selection || editor.document.getText();
            const ctx = `File: ${editor.document.fileName}\n\`\`\`\n${code}\n\`\`\`\n\nDiagnostic errors:\n${errors || 'None'}`;
            chatProvider.sendToAgent('Fix the issues in this code.', ctx);
        }),

        vscode.commands.registerCommand('picoclaw.generateDocs', async () => {
            if (!ensureConnected(client)) return;
            const editor = vscode.window.activeTextEditor;
            const target = await vscode.window.showQuickPick(
                ['README.md', 'API Documentation', 'Inline Comments'],
                { placeHolder: 'What documentation to generate?' },
            );
            if (target) {
                const ctx = editor
                    ? `File: ${editor.document.fileName}\n\`\`\`\n${editor.document.getText()}\n\`\`\``
                    : undefined;
                chatProvider.sendToAgent(`Generate ${target} for this project/file.`, ctx);
            }
        }),

        vscode.commands.registerCommand('picoclaw.reviewCode', async () => {
            if (!ensureConnected(client)) return;
            const editor = vscode.window.activeTextEditor;
            if (!editor) return;
            const selection = editor.document.getText(editor.selection);
            const code = selection || editor.document.getText();
            const ctx = `File: ${editor.document.fileName}\n\`\`\`\n${code}\n\`\`\``;
            chatProvider.sendToAgent(
                'Review this code for bugs, security issues, performance, and best practices.',
                ctx,
            );
        }),

        vscode.commands.registerCommand('picoclaw.generateImage', async () => {
            if (!ensureConnected(client)) return;
            const prompt = await vscode.window.showInputBox({
                prompt: 'Describe the image to generate',
            });
            if (prompt) {
                chatProvider.sendToAgent(`Generate an image: ${prompt}`);
            }
        }),
    );
}
