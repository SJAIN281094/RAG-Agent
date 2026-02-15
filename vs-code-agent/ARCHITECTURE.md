# Coding AI Agent — Architecture & Technical Documentation

## Table of Contents

1. [Project Overview](#project-overview)
2. [High-Level Architecture](#high-level-architecture)
3. [Backend (NestJS Agent Server)](#backend-nestjs-agent-server)
4. [Extension (VS Code / Cursor)](#extension-vs-code--cursor)
5. [Communication Protocol](#communication-protocol)
6. [Agentic Tool-Use System](#agentic-tool-use-system)
7. [Data Flow Diagrams](#data-flow-diagrams)
8. [Configuration & Environment](#configuration--environment)
9. [File-by-File Reference](#file-by-file-reference)

---

## 1. Project Overview

This project is a **full-stack AI coding agent** consisting of two components:

| Component | Technology | Purpose |
|-----------|-----------|---------|
| **Backend** | NestJS + TypeScript | AI agent server with LLM integration, tool execution, and SSE streaming |
| **Extension** | VS Code Extension API + TypeScript | IDE integration with chat sidebar, code actions, and real-time streaming UI |

The agent can **chat about code**, **explain/fix/refactor/review code**, and — critically — **actually create and edit files, run terminal commands, and read the filesystem** through an agentic tool-use loop.

```
┌─────────────────────────────────────────────────────────┐
│                    VS Code / Cursor IDE                  │
│  ┌───────────────┐  ┌──────────────┐  ┌──────────────┐ │
│  │ Chat Sidebar   │  │ Context Menu │  │  Lightbulb   │ │
│  │ (Webview)      │  │ Commands     │  │  Code Actions│ │
│  └───────┬───────┘  └──────┬───────┘  └──────┬───────┘ │
│          │                  │                  │         │
│          └──────────────────┼──────────────────┘         │
│                             │                            │
│                   Extension Host                         │
│           ┌─────────────────┴──────────────────┐         │
│           │  ChatViewProvider + ApiService      │         │
│           └─────────────────┬──────────────────┘         │
└─────────────────────────────┼───────────────────────────┘
                              │ HTTP + SSE
                              ▼
┌─────────────────────────────────────────────────────────┐
│                   Backend Server (:3000)                  │
│  ┌──────────────┐  ┌──────────────┐  ┌──────────────┐  │
│  │ AgentController│ │ AgentService │  │  LlmService  │  │
│  │  /api/agent/* │──│ Agentic Loop │──│ OpenAI SDK   │  │
│  └──────────────┘  └──────┬───────┘  └──────┬───────┘  │
│                           │                  │          │
│                    ┌──────┴───────┐          │          │
│                    │  Tool System │          ▼          │
│                    │  - createFile│   ┌────────────┐   │
│                    │  - editFile  │   │ Ollama /    │   │
│                    │  - readFile  │   │ OpenAI API  │   │
│                    │  - listFiles │   └────────────┘   │
│                    │  - runCommand│                     │
│                    └──────────────┘                     │
└─────────────────────────────────────────────────────────┘
```

---

## 2. High-Level Architecture

### Design Principles

1. **Separation of concerns**: The backend handles AI logic and tool execution; the extension handles IDE integration and UI.
2. **Streaming-first**: All responses use Server-Sent Events (SSE) for real-time token-by-token display.
3. **LLM-agnostic**: Works with any OpenAI-compatible API (OpenAI, Ollama, Azure, LM Studio).
4. **Agentic tool-use**: The LLM can autonomously decide to call tools (create files, run commands) in a multi-turn loop.
5. **Stateless backend**: Each request contains full conversation history; no server-side session state.

### Technology Stack

| Layer | Technology | Version |
|-------|-----------|---------|
| Backend framework | NestJS | 11.x |
| Language | TypeScript | 5.7 |
| LLM SDK | OpenAI Node SDK | 6.21 |
| Extension bundler | esbuild | 0.24 |
| VS Code API | VS Code Extension API | 1.85+ |
| Validation | class-validator + class-transformer | 0.14 / 0.5 |

---

## 3. Backend (NestJS Agent Server)

### Module Structure

```
backend/src/
├── main.ts              ← Bootstrap (validation, CORS, prefix)
├── app.module.ts        ← Root module (imports LlmModule + AgentModule)
├── app.controller.ts    ← Health check endpoint
│
├── llm/                 ← LLM integration (global module)
│   ├── llm.module.ts    ← @Global() module
│   ├── llm.service.ts   ← OpenAI client with 4 methods
│   └── index.ts
│
└── agent/               ← Core agent logic
    ├── agent.module.ts  ← Module definition
    ├── agent.controller.ts ← REST endpoints
    ├── agent.service.ts ← Agentic loop with tool calling
    ├── tools.ts         ← 5 tool definitions + executors
    ├── prompts.ts       ← 9 system prompts
    └── dto/
        ├── code-action.dto.ts ← Request validation
        └── index.ts
```

### 3.1 Bootstrap (`main.ts`)

The application bootstraps with:
- **Global ValidationPipe**: Whitelist mode strips unknown properties; transform mode enables implicit type conversion.
- **CORS**: Enabled for all origins (required for extension communication).
- **Global prefix**: All routes start with `/api`.
- **Port**: Configurable via `PORT` env var (default: 3000).

### 3.2 LLM Service (`llm/llm.service.ts`)

The `LlmService` is a **global injectable** that wraps the OpenAI SDK. It provides four methods:

| Method | Use Case | Returns |
|--------|----------|---------|
| `chat()` | Simple completion | `Promise<string>` |
| `chatStream()` | Streaming completion | `AsyncGenerator<string>` |
| `chatWithTools()` | Completion with function calling | `Promise<{ content, toolCalls }>` |
| `chatStreamWithTools()` | Streaming + function calling | `AsyncGenerator<TextEvent \| DoneEvent>` |

**Interfaces:**

```typescript
interface ChatMessage {
  role: 'system' | 'user' | 'assistant' | 'tool';
  content: string | null;
  tool_calls?: any[];      // Present on assistant messages with tool calls
  tool_call_id?: string;   // Present on tool result messages
}

interface ToolCallResult {
  id: string;           // Unique ID for the tool call
  name: string;         // Tool function name
  arguments: string;    // JSON-encoded arguments
}
```

**Streaming with tools** works by accumulating tool call chunks (which arrive progressively) into a `Map<index, accumulator>`, then yielding a final `done` event with the complete tool calls.

### 3.3 Agent Service (`agent/agent.service.ts`)

The heart of the system. Implements the **agentic tool-calling loop**:

```
┌──────────────┐
│ Build Messages│ ← System prompt + history + user message
└──────┬───────┘
       ▼
┌──────────────┐     ┌─────────────┐
│  Call LLM    │────▶│ Text only?  │──Yes──▶ Stream text → Done
│  with tools  │     └──────┬──────┘
└──────────────┘            │ No (has tool_calls)
                            ▼
                    ┌───────────────┐
                    │ Execute tools │ ← Yield tool_start / tool_end events
                    │ Add results   │
                    │ to messages   │
                    └───────┬───────┘
                            │
                            ▼
                    ┌───────────────┐
                    │ Iteration < 10│──Yes──▶ Loop back to "Call LLM"
                    └───────┬───────┘
                            │ No
                            ▼
                          Done
```

**Key decisions:**
- Tool-use is enabled only for `chat` and `generate` actions (not explain, fix, etc.)
- Maximum 10 tool iterations per request to prevent infinite loops
- The workspace path from the extension is passed through to resolve relative file paths

### 3.4 Tool System (`agent/tools.ts`)

Five tools are defined in OpenAI function-calling format:

| Tool | Parameters | What it does |
|------|-----------|-------------|
| `createFile` | `filePath`, `content` | Creates a file (auto-creates parent directories via `fs.mkdirSync`) |
| `editFile` | `filePath`, `oldText`, `newText` | Find-and-replace in a file |
| `readFile` | `filePath` | Returns file content with line count |
| `listFiles` | `dirPath` | Lists directory entries (marks directories with `/`) |
| `runCommand` | `command` | Executes shell command (`execSync`, 30s timeout, 1MB buffer) |

**Argument normalization**: Some smaller LLMs return tool arguments as schema-like objects (`{ value: "Hello", type: "string" }`) instead of plain values. The `normalizeArgs()` function handles this by extracting the `.value` property.

**Path resolution**: The `resolvePath()` function resolves paths relative to the workspace root, or uses absolute paths directly.

### 3.5 System Prompts (`agent/prompts.ts`)

Nine specialized prompts for different actions:

| Action | Prompt Focus |
|--------|-------------|
| `chat` | General assistant with tool access — instructs the LLM to USE tools when asked to create/modify files |
| `explain` | Structured code walkthrough |
| `fix` | Bug identification and correction |
| `refactor` | Code quality improvements |
| `review` | Multi-dimensional code review (correctness, performance, security, style, maintainability) |
| `generate` | Production-ready code generation |
| `complete` | Context-aware code completion |
| `test` | Unit test generation with AAA pattern |
| `document` | JSDoc/docstring generation |

### 3.6 DTO Validation (`agent/dto/code-action.dto.ts`)

The `CodeActionDto` validates all incoming requests:

```typescript
class CodeActionDto {
  action: ActionType;                          // Required: chat, explain, fix, ...
  message: string;                             // Required: user's message
  code?: string;                               // Selected code from editor
  language?: string;                           // Language ID (typescript, python, ...)
  filePath?: string;                           // Active file path
  workspacePath?: string;                      // VS Code workspace root
  conversationHistory?: ConversationMessage[]; // Previous messages
  model?: string;                              // LLM model override
  temperature?: number;                        // Creativity (0-2)
  maxTokens?: number;                          // Max response length
}
```

### 3.7 API Endpoints

| Method | Path | Description |
|--------|------|-------------|
| `GET` | `/api/health` | Health check → `{ status: 'ok' }` |
| `GET` | `/api/agent/actions` | List available actions with descriptions |
| `POST` | `/api/agent/execute` | Execute action (JSON response) |
| `POST` | `/api/agent/stream` | Execute action (SSE streaming + tool events) |

---

## 4. Extension (VS Code / Cursor)

### File Structure

```
extension/
├── src/
│   ├── extension.ts          ← Entry point (activation, registration)
│   ├── services/
│   │   └── api.service.ts    ← HTTP client with SSE streaming
│   ├── providers/
│   │   ├── chat-view-provider.ts  ← Webview sidebar + message handling
│   │   └── code-actions-provider.ts ← Lightbulb code actions
│   └── commands/
│       └── index.ts          ← Command registration
├── media/
│   └── chat.js               ← Webview frontend JavaScript
├── package.json              ← Extension manifest
├── esbuild.js                ← Build configuration
└── tsconfig.json
```

### 4.1 Extension Activation (`extension.ts`)

On activation (`onStartupFinished`), the extension:

1. Creates an **output channel** for logging
2. Initializes the **ApiService** (HTTP client)
3. Registers the **ChatViewProvider** as a webview sidebar in the activity bar
4. Registers **8 commands** (explain, fix, refactor, review, generate, test, document, newChat)
5. Registers the **CodeActionsProvider** for lightbulb menu integration
6. Creates a **status bar item** showing connection status
7. Starts a **health check interval** (every 30 seconds) that updates both the status bar and the webview dot

### 4.2 API Service (`services/api.service.ts`)

Handles all communication with the backend. Uses Node's built-in `http`/`https` modules (no external dependencies).

**Key design:**
- All configuration is read from VS Code settings at call time (not cached)
- Proper timeout handling via `req.setTimeout()` with `req.destroy()` on timeout
- SSE parsing handles both new format (`{ type: 'text', content }`) and old format (`{ content }`)

**Stream event types received from backend:**

```typescript
interface StreamEvent {
  type: 'text' | 'tool_start' | 'tool_end';
  content?: string;      // For text events
  tool?: string;         // Tool name (createFile, editFile, ...)
  args?: Record<string, any>;  // Tool arguments
  success?: boolean;     // Tool execution result
  message?: string;      // Tool result message
}
```

### 4.3 Chat View Provider (`providers/chat-view-provider.ts`)

The most complex extension file. Manages the webview sidebar and orchestrates the full chat flow.

**Webview lifecycle:**
1. `resolveWebviewView()` is called when the sidebar is first shown
2. Message handler is registered BEFORE HTML is set (prevents race conditions)
3. HTML is generated with CSS inline and JavaScript loaded from `media/chat.js` via `webview.asWebviewUri()` (avoids template literal escaping issues)
4. A fallback health check runs 1.5 seconds after initialization

**Message protocol (Extension ↔ Webview):**

| Direction | Message Type | Purpose |
|-----------|-------------|---------|
| Webview → Extension | `chat` | User sent a message |
| Webview → Extension | `abort` | User clicked stop |
| Webview → Extension | `newChat` | Clear conversation |
| Webview → Extension | `ready` | Webview loaded, request health check |
| Extension → Webview | `responseStart` | Begin streaming response |
| Extension → Webview | `responseChunk` | Text chunk to append |
| Extension → Webview | `responseEnd` | Response complete |
| Extension → Webview | `toolStart` | Tool execution started |
| Extension → Webview | `toolEnd` | Tool execution completed |
| Extension → Webview | `error` | Error occurred |
| Extension → Webview | `healthStatus` | Backend connection status |
| Extension → Webview | `userMessage` | Display user message (from code action) |
| Extension → Webview | `clearChat` | Clear all messages |

**Auto-open files:** When a `tool_end` event indicates a successful `createFile` or `editFile`, the extension automatically opens the file in the editor using `vscode.workspace.openTextDocument()`.

### 4.4 Code Actions Provider (`providers/code-actions-provider.ts`)

Provides lightbulb menu items when code is selected:
- **Explain Code** (generic kind)
- **Fix Code** (QuickFix kind)
- **Refactor Code** (Refactor kind)
- **Review Code** (generic kind)
- **Generate Tests** (generic kind)

Each action triggers the corresponding command, which sends the selection to the chat sidebar.

### 4.5 Commands (`commands/index.ts`)

Registers 8 commands:

| Command | Behavior |
|---------|----------|
| `codingAgent.explain` | Send selected code with "Explain" action |
| `codingAgent.fix` | Send selected code with "Fix" action |
| `codingAgent.refactor` | Send selected code with "Refactor" action |
| `codingAgent.review` | Send selected code with "Review" action |
| `codingAgent.test` | Send selected code with "Test" action |
| `codingAgent.document` | Send selected code with "Document" action |
| `codingAgent.generate` | Prompt for description, then generate code |
| `codingAgent.newChat` | Clear conversation history |

All code action commands check for an active selection and show a warning if none exists.

### 4.6 Webview Frontend (`media/chat.js`)

A self-contained JavaScript file (no framework, no dependencies) that runs inside the webview sandbox.

**UI Components:**
- **Header**: Status dot (green/red/yellow) + title
- **Quick action buttons**: Explain, Fix, Refactor, Review, Test, Docs
- **Messages area**: Scrollable container with user/assistant messages
- **Tool action cards**: Styled cards showing tool execution status
- **Input area**: Auto-resizing textarea + send/stop button

**Markdown renderer** (`renderMarkdown()`):
Converts markdown to HTML with support for:
- Fenced code blocks (with language label and copy button)
- Inline code, bold, italic
- Headings (H1-H6), blockquotes, horizontal rules
- Ordered and unordered lists
- Links
- Paragraph handling

**Tool action UI** (`showToolStart()`, `showToolEnd()`):
Displays a card with:
- Gear icon
- Tool name (human-readable)
- File path or command being executed
- Status badge: "running..." (orange) → "done" (green) / "failed" (red)

---

## 5. Communication Protocol

### SSE Stream Format

The backend streams events as Server-Sent Events over HTTP POST:

```
POST /api/agent/stream
Content-Type: application/json

→ Response: Content-Type: text/event-stream

data: {"type":"text","content":"I'll create "}
data: {"type":"text","content":"that file."}
data: {"type":"tool_start","tool":"createFile","args":{"filePath":"hello.txt","content":"Hello"}}
data: {"type":"tool_end","tool":"createFile","success":true,"message":"File created: /path/hello.txt"}
data: {"type":"text","content":"Done! The file has been created."}
data: [DONE]
```

Each `data:` line is followed by two newlines (`\n\n`). The `[DONE]` sentinel marks the end of the stream.

### Request Payload

Every request includes the full context needed:

```json
{
  "action": "chat",
  "message": "Create a hello.txt file with Hello World",
  "code": "// optional selected code",
  "language": "typescript",
  "filePath": "/path/to/current/file.ts",
  "workspacePath": "/path/to/workspace",
  "conversationHistory": [
    { "role": "user", "content": "previous message" },
    { "role": "assistant", "content": "previous response" }
  ],
  "temperature": 0.7,
  "maxTokens": 4096
}
```

---

## 6. Agentic Tool-Use System

### How Tool Calling Works

1. **System prompt** tells the LLM it has tools available
2. **Tool definitions** are passed to the LLM in OpenAI function-calling format
3. The LLM decides whether to respond with text or call a tool
4. If a tool is called:
   - The backend **executes the tool** (filesystem operation, command, etc.)
   - The **result is added** to the message history as a `tool` role message
   - The **LLM is called again** with the updated history
   - This loop continues up to **10 iterations**
5. The LLM eventually responds with text (no more tool calls) and the loop ends

### Tool Call Flow (Detailed)

```
User: "Create a Python script that prints hello"
                    │
                    ▼
┌─────────────────────────────────────┐
│ LLM receives:                       │
│   System: "You have tools..."       │
│   User: "Create a Python script..." │
│   Tools: [createFile, editFile,...] │
└──────────────┬──────────────────────┘
               │
               ▼ LLM Response: tool_call
┌─────────────────────────────────────┐
│ tool_call: createFile               │
│   filePath: "hello.py"             │
│   content: "print('Hello World')"   │
└──────────────┬──────────────────────┘
               │
               ▼ Backend executes
┌─────────────────────────────────────┐
│ fs.writeFileSync("hello.py", ...)   │
│ → SSE: tool_start event            │
│ → SSE: tool_end event (success)    │
└──────────────┬──────────────────────┘
               │
               ▼ Tool result added to messages
┌─────────────────────────────────────┐
│ Messages now include:               │
│   assistant: {tool_calls: [...]}    │
│   tool: "File created: hello.py"    │
└──────────────┬──────────────────────┘
               │
               ▼ LLM called again
┌─────────────────────────────────────┐
│ LLM sees the tool result            │
│ → Responds with text:               │
│   "I've created hello.py with..."   │
└─────────────────────────────────────┘
```

### Safety Measures

- **Max iterations**: 10 per request (prevents infinite loops)
- **Command timeout**: `runCommand` has a 30-second timeout
- **Buffer limit**: Command output capped at 1MB
- **Path resolution**: Relative paths are resolved against the workspace root
- **Error handling**: All tool executions are wrapped in try-catch

---

## 7. Data Flow Diagrams

### Chat Message Flow

```
User types "hello"
       │
       ▼
[Webview: chat.js]
  sendMessage()
  → vscode.postMessage({ type: 'chat', text: 'hello', action: 'chat' })
       │
       ▼
[Extension: chat-view-provider.ts]
  onDidReceiveMessage()
  → handleChat('hello', 'chat')
  → postMessage({ type: 'responseStart' })
  → apiService.stream(request, onEvent)
       │
       ▼
[Extension: api.service.ts]
  HTTP POST → http://localhost:3000/api/agent/stream
  SSE connection opened
       │
       ▼
[Backend: agent.controller.ts]
  stream() → res.setHeader('text/event-stream')
  → agentService.executeStream(dto)
       │
       ▼
[Backend: agent.service.ts]
  buildMessages() → [system prompt, user message]
  → llmService.chatStreamWithTools(messages, tools)
       │
       ▼
[Backend: llm.service.ts]
  → OpenAI SDK → Ollama API (localhost:11434)
  ← Streaming chunks
       │
       ▼ (for each chunk)
[Backend → Extension]
  res.write('data: {"type":"text","content":"Hi"}\n\n')
       │
       ▼
[Extension: api.service.ts]
  Parses SSE → onEvent({ type: 'text', content: 'Hi' })
       │
       ▼
[Extension: chat-view-provider.ts]
  → postMessage({ type: 'responseChunk', text: 'Hi' })
       │
       ▼
[Webview: chat.js]
  appendChunk('Hi')
  → renderMarkdown(rawResponse)
  → Update DOM
```

### Code Action Flow

```
User selects code → Right-click → "Coding Agent" → "Explain Code"
       │
       ▼
[Extension: commands/index.ts]
  codingAgent.explain command fires
  → getEditorContext() → { code, language, filePath }
  → chatProvider.sendCodeAction('explain', code, language, filePath)
       │
       ▼
[Extension: chat-view-provider.ts]
  → webviewView.show(true)           // Reveal sidebar
  → postMessage({ type: 'userMessage', text: 'Explain this code', code, language })
  → handleChat('Explain this code', 'explain', code, language, filePath)
       │
       ▼
  (Same streaming flow as chat, but with 'explain' action → different system prompt, no tools)
```

---

## 8. Configuration & Environment

### Backend Environment Variables (`.env`)

| Variable | Default | Description |
|----------|---------|-------------|
| `OPENAI_API_KEY` | `ollama` | API key for the LLM provider |
| `OPENAI_BASE_URL` | `http://localhost:11434/v1` | API endpoint URL |
| `OPENAI_MODEL` | `llama3.2` | Model name |
| `PORT` | `3000` | Server port |

### Extension Settings (`codingAgent.*`)

| Setting | Type | Default | Description |
|---------|------|---------|-------------|
| `codingAgent.apiUrl` | string | `http://localhost:3000` | Backend API URL |
| `codingAgent.model` | string | *(empty)* | Model override (uses server default if empty) |
| `codingAgent.temperature` | number | `0.7` | Response creativity (0 = deterministic, 2 = creative) |
| `codingAgent.maxTokens` | number | `4096` | Maximum tokens in response |
| `codingAgent.streamResponses` | boolean | `true` | Enable real-time streaming |

---

## 9. File-by-File Reference

### Backend Files

| File | Lines | Purpose |
|------|-------|---------|
| `main.ts` | 33 | Application bootstrap — validation, CORS, prefix, port |
| `app.module.ts` | 17 | Root module — imports ConfigModule, LlmModule, AgentModule |
| `app.controller.ts` | 13 | Health check endpoint (`GET /api/health`) |
| `llm/llm.module.ts` | 9 | Global module exporting LlmService |
| `llm/llm.service.ts` | 186 | OpenAI client — 4 methods: chat, stream, tools, stream+tools |
| `agent/agent.module.ts` | 11 | Agent module with controller and service |
| `agent/agent.controller.ts` | 77 | REST endpoints: execute, stream (SSE), actions list |
| `agent/agent.service.ts` | 208 | Core agentic loop — builds messages, executes tools, streams |
| `agent/tools.ts` | 269 | 5 tool definitions + executors (fs operations, shell commands) |
| `agent/prompts.ts` | 95 | 9 system prompts for different coding actions |
| `agent/dto/code-action.dto.ts` | 71 | Request DTO with validation decorators |

### Extension Files

| File | Lines | Purpose |
|------|-------|---------|
| `extension.ts` | 100 | Activation — registers providers, commands, status bar, health checks |
| `services/api.service.ts` | 241 | HTTP client — health check, execute, SSE stream with tool events |
| `providers/chat-view-provider.ts` | 334 | Webview sidebar — HTML generation, message handling, file opening |
| `providers/code-actions-provider.ts` | 87 | Lightbulb code actions (Explain, Fix, Refactor, Review, Test) |
| `commands/index.ts` | 66 | 8 command registrations with editor context extraction |
| `media/chat.js` | 300 | Webview frontend — chat UI, markdown rendering, tool action cards |
| `package.json` | 184 | Extension manifest — commands, menus, views, configuration, keybindings |

### Key Design Patterns Used

| Pattern | Where | Why |
|---------|-------|-----|
| **Dependency Injection** | NestJS modules/services | Loose coupling between LLM, agent, and tools |
| **Observer / SSE** | Controller → Extension | Real-time streaming without WebSockets |
| **Provider** | VS Code webview + code actions | Standard VS Code extension pattern |
| **Command** | VS Code commands | Decouples UI triggers from business logic |
| **Strategy** | System prompts per action | Different LLM behavior per action type |
| **Iterator / AsyncGenerator** | Streaming methods | Memory-efficient token-by-token processing |
| **Agentic Loop** | AgentService | LLM autonomously decides when to use tools |
| **DTO / Validation** | class-validator decorators | Request validation at the API boundary |
