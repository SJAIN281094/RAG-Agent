import * as fs from 'fs';
import * as path from 'path';
import { execSync } from 'child_process';

/**
 * Tool definitions in OpenAI function-calling format.
 */
export const TOOL_DEFINITIONS = [
  {
    type: 'function' as const,
    function: {
      name: 'createFile',
      description:
        'Create a new file with the given content. Creates parent directories if needed.',
      parameters: {
        type: 'object',
        properties: {
          filePath: {
            type: 'string',
            description: 'File path (relative to workspace or absolute)',
          },
          content: {
            type: 'string',
            description: 'The full content to write to the file',
          },
        },
        required: ['filePath', 'content'],
      },
    },
  },
  {
    type: 'function' as const,
    function: {
      name: 'editFile',
      description:
        'Edit an existing file by finding and replacing a specific text block.',
      parameters: {
        type: 'object',
        properties: {
          filePath: {
            type: 'string',
            description: 'File path to edit',
          },
          oldText: {
            type: 'string',
            description: 'The exact text to find in the file',
          },
          newText: {
            type: 'string',
            description: 'The replacement text',
          },
        },
        required: ['filePath', 'oldText', 'newText'],
      },
    },
  },
  {
    type: 'function' as const,
    function: {
      name: 'readFile',
      description: 'Read the contents of a file.',
      parameters: {
        type: 'object',
        properties: {
          filePath: {
            type: 'string',
            description: 'File path to read',
          },
        },
        required: ['filePath'],
      },
    },
  },
  {
    type: 'function' as const,
    function: {
      name: 'listFiles',
      description: 'List files and directories at a given path.',
      parameters: {
        type: 'object',
        properties: {
          dirPath: {
            type: 'string',
            description:
              'Directory path to list (defaults to workspace root if empty)',
          },
        },
      },
    },
  },
  {
    type: 'function' as const,
    function: {
      name: 'runCommand',
      description:
        'Run a shell command and return its output. Use for installs, git, scripts, etc.',
      parameters: {
        type: 'object',
        properties: {
          command: {
            type: 'string',
            description: 'The shell command to execute',
          },
        },
        required: ['command'],
      },
    },
  },
];

/**
 * Stream event types emitted during agentic execution.
 */
export interface AgentStreamEvent {
  type: 'text' | 'tool_start' | 'tool_end';
  content?: string;
  tool?: string;
  args?: Record<string, any>;
  success?: boolean;
  message?: string;
}

/**
 * Normalize tool arguments — some models return schema-like objects
 * e.g. { value: "Hello", type: "string" } instead of just "Hello".
 */
function normalizeArgs(args: Record<string, any>): Record<string, any> {
  const normalized: Record<string, any> = {};
  for (const [key, val] of Object.entries(args)) {
    if (val && typeof val === 'object' && 'value' in val) {
      normalized[key] = val.value;
    } else {
      normalized[key] = val;
    }
  }
  return normalized;
}

/**
 * Execute a tool call and return the result string.
 */
export function executeTool(
  toolName: string,
  rawArgs: Record<string, any>,
  workspacePath?: string,
): { success: boolean; result: string } {
  const args = normalizeArgs(rawArgs);
  try {
    switch (toolName) {
      case 'createFile':
        return executeCreateFile(args, workspacePath);
      case 'editFile':
        return executeEditFile(args, workspacePath);
      case 'readFile':
        return executeReadFile(args, workspacePath);
      case 'listFiles':
        return executeListFiles(args, workspacePath);
      case 'runCommand':
        return executeRunCommand(args, workspacePath);
      default:
        return { success: false, result: `Unknown tool: ${toolName}` };
    }
  } catch (err: any) {
    return { success: false, result: `Error: ${err.message}` };
  }
}

function resolvePath(filePath: string, workspacePath?: string): string {
  if (path.isAbsolute(filePath)) return filePath;
  if (workspacePath) return path.join(workspacePath, filePath);
  return path.resolve(filePath);
}

function executeCreateFile(
  args: Record<string, any>,
  workspacePath?: string,
): { success: boolean; result: string } {
  const fullPath = resolvePath(args.filePath, workspacePath);
  const dir = path.dirname(fullPath);

  // Create parent directories
  if (!fs.existsSync(dir)) {
    fs.mkdirSync(dir, { recursive: true });
  }

  fs.writeFileSync(fullPath, args.content, 'utf-8');
  return { success: true, result: `File created: ${fullPath}` };
}

function executeEditFile(
  args: Record<string, any>,
  workspacePath?: string,
): { success: boolean; result: string } {
  const fullPath = resolvePath(args.filePath, workspacePath);

  if (!fs.existsSync(fullPath)) {
    return { success: false, result: `File not found: ${fullPath}` };
  }

  let content = fs.readFileSync(fullPath, 'utf-8');
  if (!content.includes(args.oldText)) {
    return { success: false, result: `Text not found in file: ${fullPath}` };
  }

  content = content.replace(args.oldText, args.newText);
  fs.writeFileSync(fullPath, content, 'utf-8');
  return { success: true, result: `File edited: ${fullPath}` };
}

function executeReadFile(
  args: Record<string, any>,
  workspacePath?: string,
): { success: boolean; result: string } {
  const fullPath = resolvePath(args.filePath, workspacePath);

  if (!fs.existsSync(fullPath)) {
    return { success: false, result: `File not found: ${fullPath}` };
  }

  const content = fs.readFileSync(fullPath, 'utf-8');
  const lines = content.split('\n').length;
  return {
    success: true,
    result: `Content of ${fullPath} (${lines} lines):\n${content}`,
  };
}

function executeListFiles(
  args: Record<string, any>,
  workspacePath?: string,
): { success: boolean; result: string } {
  const dirPath = args.dirPath
    ? resolvePath(args.dirPath, workspacePath)
    : workspacePath || process.cwd();

  if (!fs.existsSync(dirPath)) {
    return { success: false, result: `Directory not found: ${dirPath}` };
  }

  const entries = fs.readdirSync(dirPath, { withFileTypes: true });
  const listing = entries
    .map((e) => (e.isDirectory() ? `${e.name}/` : e.name))
    .join('\n');

  return {
    success: true,
    result: `Files in ${dirPath}:\n${listing}`,
  };
}

function executeRunCommand(
  args: Record<string, any>,
  workspacePath?: string,
): { success: boolean; result: string } {
  const cwd = workspacePath || process.cwd();

  const output = execSync(args.command, {
    cwd,
    encoding: 'utf-8',
    timeout: 30000,
    maxBuffer: 1024 * 1024,
  });

  return {
    success: true,
    result: `Command output:\n${output.trim()}`,
  };
}
