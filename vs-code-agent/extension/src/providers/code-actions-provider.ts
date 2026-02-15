import * as vscode from 'vscode';

/**
 * Provides code actions (lightbulb menu) for selected code.
 * When a user selects code and clicks the lightbulb, they see
 * Coding Agent actions like Explain, Fix, Refactor, etc.
 */
export class CodingAgentCodeActionProvider implements vscode.CodeActionProvider {
  static readonly providedCodeActionKinds = [
    vscode.CodeActionKind.QuickFix,
    vscode.CodeActionKind.Refactor,
  ];

  provideCodeActions(
    document: vscode.TextDocument,
    range: vscode.Range | vscode.Selection,
    _context: vscode.CodeActionContext,
    _token: vscode.CancellationToken,
  ): vscode.CodeAction[] {
    // Only show actions when there's a selection
    if (range.isEmpty) {
      return [];
    }

    const actions: vscode.CodeAction[] = [];

    // Explain action
    const explainAction = new vscode.CodeAction(
      'Coding Agent: Explain Code',
      vscode.CodeActionKind.Empty,
    );
    explainAction.command = {
      command: 'codingAgent.explain',
      title: 'Explain Code',
    };
    actions.push(explainAction);

    // Fix action
    const fixAction = new vscode.CodeAction(
      'Coding Agent: Fix Code',
      vscode.CodeActionKind.QuickFix,
    );
    fixAction.command = {
      command: 'codingAgent.fix',
      title: 'Fix Code',
    };
    actions.push(fixAction);

    // Refactor action
    const refactorAction = new vscode.CodeAction(
      'Coding Agent: Refactor Code',
      vscode.CodeActionKind.Refactor,
    );
    refactorAction.command = {
      command: 'codingAgent.refactor',
      title: 'Refactor Code',
    };
    actions.push(refactorAction);

    // Review action
    const reviewAction = new vscode.CodeAction(
      'Coding Agent: Review Code',
      vscode.CodeActionKind.Empty,
    );
    reviewAction.command = {
      command: 'codingAgent.review',
      title: 'Review Code',
    };
    actions.push(reviewAction);

    // Generate tests action
    const testAction = new vscode.CodeAction(
      'Coding Agent: Generate Tests',
      vscode.CodeActionKind.Empty,
    );
    testAction.command = {
      command: 'codingAgent.test',
      title: 'Generate Tests',
    };
    actions.push(testAction);

    return actions;
  }
}
