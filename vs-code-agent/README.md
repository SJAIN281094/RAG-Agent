# Coding AI Agent + VS Code/Cursor Extension

An AI-powered coding assistant with a NestJS backend and a VS Code/Cursor extension featuring a beautiful chat UI, code actions, and real-time streaming responses.

## Architecture

```
vs-code-agent/
├── backend/          # NestJS API server (AI agent brain)
│   └── src/
│       ├── agent/    # Code actions: explain, fix, refactor, review, generate, test, document
│       └── llm/      # OpenAI-compatible LLM service with streaming
│
└── extension/        # VS Code / Cursor extension (UI)
    └── src/
        ├── commands/     # Editor commands and keybindings
        ├── providers/    # Chat webview + code actions provider
        └── services/     # Backend API communication with SSE streaming
```

## Features

### Backend Agent
- **9 Code Actions**: Chat, Explain, Fix, Refactor, Review, Generate, Complete, Test, Document
- **SSE Streaming**: Real-time token-by-token response streaming
- **OpenAI Compatible**: Works with OpenAI, Azure OpenAI, or any compatible API (Ollama, LM Studio, etc.)
- **Specialized Prompts**: Each action has a carefully crafted system prompt

### VS Code Extension
- **Chat Sidebar**: Beautiful, themed chat UI in the activity bar
- **Context Menu**: Right-click on selected code for AI actions
- **Code Actions**: Lightbulb menu integration (Quick Fix, Refactor)
- **Streaming Responses**: Real-time display with markdown rendering
- **Code Blocks**: Syntax-highlighted code with copy buttons
- **Status Bar**: Connection indicator with health checks
- **Configurable**: API URL, model, temperature, max tokens

## Quick Start

### 1. Start the Backend

```bash
cd backend
cp .env.example .env
# Edit .env and add your OPENAI_API_KEY

npm install
npm run start:dev
```

The API will be running at `http://localhost:3000/api`.

#### Test the API
```bash
# Health check
curl http://localhost:3000/api/health

# List available actions
curl http://localhost:3000/api/agent/actions

# Ask a question
curl -X POST http://localhost:3000/api/agent/execute \
  -H "Content-Type: application/json" \
  -d '{
    "action": "chat",
    "message": "What is a closure in JavaScript?"
  }'

# Explain code (streaming)
curl -X POST http://localhost:3000/api/agent/stream \
  -H "Content-Type: application/json" \
  -d '{
    "action": "explain",
    "message": "Explain this code",
    "code": "const debounce = (fn, ms) => { let t; return (...a) => { clearTimeout(t); t = setTimeout(() => fn(...a), ms); }; };",
    "language": "javascript"
  }'
```

### 2. Install the Extension

```bash
cd extension
npm install
npm run build
```

#### For development (in VS Code / Cursor):
1. Open the `extension/` folder in VS Code
2. Press `F5` to launch an Extension Development Host
3. The "Coding Agent" icon will appear in the activity bar

#### For production:
```bash
cd extension
npm run package
# Install the .vsix file: code --install-extension coding-agent-0.1.0.vsix
```

### 3. Configure the Extension

Open VS Code Settings and search for "Coding Agent":

| Setting | Default | Description |
|---------|---------|-------------|
| `codingAgent.apiUrl` | `http://localhost:3000` | Backend API URL |
| `codingAgent.model` | *(empty)* | LLM model override |
| `codingAgent.temperature` | `0.7` | Response creativity (0-2) |
| `codingAgent.maxTokens` | `4096` | Max response tokens |
| `codingAgent.streamResponses` | `true` | Enable streaming |

## Usage

### Chat Sidebar
Click the robot icon in the activity bar to open the chat panel. Type questions or use the quick action buttons.

### Context Menu
1. Select code in the editor
2. Right-click and choose **Coding Agent** submenu
3. Pick an action: Explain, Fix, Refactor, Review, Test, or Document

### Command Palette
Press `Cmd+Shift+P` (macOS) or `Ctrl+Shift+P` (Windows/Linux) and type "Coding Agent" to see all available commands.

### Code Actions (Lightbulb)
Select code and click the lightbulb icon to see Coding Agent actions alongside other quick fixes.

## Using with Local Models

The backend works with any OpenAI-compatible API. To use local models:

### Ollama
```env
OPENAI_BASE_URL=http://localhost:11434/v1
OPENAI_API_KEY=ollama
OPENAI_MODEL=codellama
```

### LM Studio
```env
OPENAI_BASE_URL=http://localhost:1234/v1
OPENAI_API_KEY=lm-studio
OPENAI_MODEL=local-model
```

## API Endpoints

| Method | Endpoint | Description |
|--------|----------|-------------|
| GET | `/api/health` | Health check |
| GET | `/api/agent/actions` | List available actions |
| POST | `/api/agent/execute` | Execute action (JSON response) |
| POST | `/api/agent/stream` | Execute action (SSE streaming) |

## Tech Stack

- **Backend**: NestJS, TypeScript, OpenAI SDK
- **Extension**: VS Code Extension API, TypeScript, esbuild
- **Communication**: HTTP + Server-Sent Events (SSE)
