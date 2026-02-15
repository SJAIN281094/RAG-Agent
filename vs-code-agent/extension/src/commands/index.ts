import * as vscode from 'vscode';
import { ChatViewProvider } from '../providers/chat-view-provider';

/**
 * Register all extension commands.
 * Each command gets the selected code from the active editor and
 * sends it to the chat sidebar with the appropriate action.
 */
export function registerCommands(
  context: vscode.ExtensionContext,
  chatProvider: ChatViewProvider,
) {
  // Code action commands — each grabs the selection and sends it
  const codeActions = [
    'explain',
    'fix',
    'refactor',
    'review',
    'test',
    'document',
  ] as const;

  for (const action of codeActions) {
    const disposable = vscode.commands.registerCommand(
      `codingAgent.${action}`,
      async () => {
        const { code, language, filePath } = getEditorContext();

        if (!code) {
          vscode.window.showWarningMessage(
            'Please select some code in the editor first.',
          );
          return;
        }

        await chatProvider.sendCodeAction(action, code, language, filePath);
      },
    );
    context.subscriptions.push(disposable);
  }

  // Generate command — prompts for description
  context.subscriptions.push(
    vscode.commands.registerCommand('codingAgent.generate', async () => {
      const description = await vscode.window.showInputBox({
        prompt: 'Describe the code you want to generate',
        placeHolder: 'e.g., A function that validates email addresses',
      });

      if (!description) return;

      const { language } = getEditorContext();
      await chatProvider.sendCodeAction('generate', '', language);
    }),
  );

  // New chat command
  context.subscriptions.push(
    vscode.commands.registerCommand('codingAgent.newChat', () => {
      chatProvider.clearConversation();
    }),
  );
}

/**
 * Get the current editor context: selected code, language, and file path.
 */
function getEditorContext(): {
  code: string;
  language: string;
  filePath?: string;
} {
  const editor = vscode.window.activeTextEditor;
  if (!editor) {
    return { code: '', language: '' };
  }

  const selection = editor.selection;
  const code = selection.isEmpty
    ? '' // Don't send entire file by default
    : editor.document.getText(selection);

  return {
    code,
    language: editor.document.languageId,
    filePath: editor.document.fileName,
  };
}
