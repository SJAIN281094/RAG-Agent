# AI Agent Platform

A production-grade AI developer assistant built on top of **[PicoClaw](https://github.com/sipeed/picoclaw)** — an open-source AI agent framework. Instead of building an agent loop, tools, memory, and LLM layer from scratch, this project uses PicoClaw as the brain and adds a custom coding persona, skills, RAG-powered code search, and an IDE extension.

---

## What This Project Is

This is a **self-hosted AI coding assistant** (like a local Cursor/Copilot) that runs entirely on your machine using open-source models via Ollama. You chat with it through a sidebar panel in VS Code, Cursor, or any compatible IDE. It can read/write/edit files in your project, run shell commands, search the web, generate documentation, review code, and do semantic codebase search.

---

## Architecture

```
┌──────────────────────────────────────────────────────┐
│           IDE Extension (VS Code / Cursor)            │
│   Chat Panel · Commands · Right-click Context Menu    │
│                       │                               │
│             WebSocket (Pico Protocol)                 │
└───────────────────────┼──────────────────────────────┘
                        │
┌───────────────────────┼──────────────────────────────┐
│            PicoClaw Gateway (:18790)                  │
│                                                       │
│   Agent Loop ←→ LLM (Ollama)    Skills System         │
│   Memory / Sessions              doc-gen, code-review │
│   Built-in Tools                 rag-search, image-gen│
│   (read/write/edit/exec/web)                          │
└───────────────────────┬──────────────────────────────┘
                        │
┌───────────────────────┼──────────────────────────────┐
│    Ollama (:11434)          RAG Sidecar (:8100)       │
│    qwen2.5:7b               /index  → ChromaDB       │
│    llama3.1:8b              /query  → semantic search │
│    nomic-embed-text         /generate-image → SD      │
└──────────────────────────────────────────────────────┘
```

---

## The Four Components

### 1. `extension/` — IDE Extension

**What it is:** A VS Code / Cursor extension that provides the chat UI and connects to PicoClaw over WebSocket.

**What it does:**
- Renders a **chat panel** in the IDE sidebar with message history, multiple chat tabs, and a status bar
- Sends your messages to the PicoClaw gateway over the **Pico Protocol** (WebSocket)
- Displays streaming responses from the AI
- Provides **8 commands** accessible via the command palette and right-click context menu:
  - Open Chat, Ask About Selection, Explain Code, Refactor Code, Fix Code, Generate Docs, Review Code, Generate Image
- Automatically includes your **IDE workspace path** in every message so PicoClaw operates on the correct project directory
- **Persists chat history** across IDE restarts (stored per-project)

**Key files:**
| File | Purpose |
|------|---------|
| `src/extension.ts` | Entry point — creates client, registers providers and commands |
| `src/providers/PicoClient.ts` | WebSocket client for PicoClaw's Pico Protocol |
| `src/panels/ChatPanelProvider.ts` | Chat UI webview with session management and persistence |
| `src/commands/registerCommands.ts` | All 8 IDE commands |
| `package.json` | Extension manifest — commands, menus, settings, dependencies |

**How to run:**
```bash
cd extension
npm install
npm run compile

# Option A: Debug mode (opens a new IDE window)
# Open extension/ in Cursor/VS Code, press F5

# Option B: Install as VSIX
npx @vscode/vsce package --allow-missing-repository
# Then: Cmd+Shift+P → "Install from VSIX" → select the .vsix file
# Or from terminal:
code --install-extension picoclaw-code-assistant-0.1.0.vsix
```

**Configuration** (in IDE settings):
| Setting | Default | Purpose |
|---------|---------|---------|
| `picoclaw.gatewayUrl` | `ws://localhost:18790` | PicoClaw gateway WebSocket URL |
| `picoclaw.token` | `dev-token-change-in-production` | Authentication token |

---

### 2. `picoclaw/` — Agent Configuration

**What it is:** The configuration, persona, and skills that customize PicoClaw into a coding assistant. These files are deployed to `~/.picoclaw/` where PicoClaw reads them.

**What it does:**
- `config.json` configures the **gateway** (port, auth), **LLM models** (which Ollama models to use), **tools** (file operations, shell, web search), and agent behavior (temperature, token limits, iteration caps)
- `AGENT.md` defines the **"CodeClaw" persona** — a senior coding assistant that knows to use your IDE workspace path for all file operations
- `SOUL.md` sets the **communication style** — direct, concise, code-first
- `USER.md` captures **user preferences** (languages, conventions)
- `skills/` contains **4 custom skills** that extend what the agent can do
- `memory/MEMORY.md` is a persistent scratchpad the agent uses across sessions

**Skills:**
| Skill | Purpose |
|-------|---------|
| `rag-search` | Semantic code search — indexes your codebase into ChromaDB via the sidecar, then queries by meaning |
| `code-review` | Structured code review with categories: bugs, security, performance, best practices |
| `doc-gen` | Generates README, API docs, or inline comments for files/projects |
| `image-gen` | Generates images (diagrams, mockups) via Stable Diffusion through the sidecar |

**How to run:**
```bash
# Deploy config to PicoClaw's home directory
mkdir -p ~/.picoclaw/workspace/skills ~/.picoclaw/workspace/memory
cp picoclaw/config.json ~/.picoclaw/config.json
cp picoclaw/AGENT.md ~/.picoclaw/workspace/AGENT.md
cp picoclaw/SOUL.md ~/.picoclaw/workspace/SOUL.md
cp picoclaw/USER.md ~/.picoclaw/workspace/USER.md
cp -r picoclaw/skills/* ~/.picoclaw/workspace/skills/
cp picoclaw/memory/MEMORY.md ~/.picoclaw/workspace/memory/MEMORY.md

# Start the gateway
picoclaw gateway
```

The gateway runs on **port 18790** and accepts WebSocket connections from the extension.

**Key config values in `config.json`:**
| Setting | Value | Purpose |
|---------|-------|---------|
| Primary model | `qwen2.5:7b` via Ollama | Main coding LLM |
| Fallback model | `llama3.1:8b` via Ollama | General-purpose fallback |
| Embedding model | `nomic-embed-text` via Ollama | Used by RAG sidecar |
| Gateway port | `18790` | WebSocket endpoint |
| Pico token | `dev-token-change-in-production` | Must match extension setting |
| `restrict_to_workspace` | `false` | Allows agent to access your project directory |

---

### 3. `sidecar/` — RAG & Image Generation Service

**What it is:** A lightweight Python FastAPI service that provides capabilities PicoClaw doesn't have natively: **semantic code search** (RAG) and **image generation** (Stable Diffusion).

**What it does:**
- **Code indexing:** Walks your project, splits code into AST-aware chunks, generates embeddings via Ollama, and stores them in ChromaDB
- **Semantic search:** Takes a natural language question, finds the most relevant code chunks by embedding similarity
- **Image generation:** Runs Stable Diffusion locally to create diagrams, mockups, or other images on request

**API endpoints:**
| Method | Endpoint | Purpose |
|--------|----------|---------|
| `POST` | `/index` | Index a workspace directory into ChromaDB |
| `POST` | `/query` | Semantic search across indexed codebase |
| `POST` | `/query-file` | Semantic search scoped to a specific file |
| `GET` | `/index/status` | How many chunks are indexed |
| `POST` | `/generate-image` | Generate an image with Stable Diffusion |
| `GET` | `/health` | Health check |

**Key files:**
| File | Purpose |
|------|---------|
| `src/main.py` | FastAPI app with all endpoints |
| `src/config.py` | Pydantic settings (reads from `.env`) |
| `src/chunker.py` | AST-aware code chunker (Python, TS, Go, Rust + fallback) |
| `src/embedder.py` | Generates embeddings via Ollama with disk caching |
| `src/store.py` | ChromaDB vector store wrapper |

**How to run:**
```bash
cd sidecar
python3 -m venv .venv
source .venv/bin/activate
pip install -r requirements.txt

# Start the service
uvicorn src.main:app --port 8100
```

The sidecar runs on **port 8100**. PicoClaw's skills call it via HTTP (e.g. `curl http://localhost:8100/query`).

---

### 4. `infra/` — Infrastructure & Deployment

**What it is:** Docker and setup scripts to get the whole stack running with one command.

**Files:**
| File | Purpose |
|------|---------|
| `docker-compose.yml` | Runs Ollama + PicoClaw gateway + RAG sidecar as Docker containers |
| `Dockerfile.sidecar` | Builds the Python sidecar container image |
| `setup.sh` | One-command local setup: installs PicoClaw, pulls Ollama models, deploys config, sets up sidecar venv, builds extension |

**How to run:**

**Option A: Local setup (recommended for development)**
```bash
chmod +x infra/setup.sh
./infra/setup.sh
```
Then start each service in separate terminals (see below).

**Option B: Docker Compose**
```bash
cd infra
docker-compose up
```
This starts Ollama, PicoClaw gateway, and the sidecar in containers. You still run the IDE extension locally.

---

## Quick Start (Full Stack)

### Prerequisites
- [Ollama](https://ollama.ai) installed
- [PicoClaw](https://github.com/sipeed/picoclaw) installed (`brew install picoclaw`)
- Python 3.11+
- Node.js 18+

### 1. Pull the LLM models
```bash
ollama pull qwen2.5:7b
ollama pull llama3.1:8b
ollama pull nomic-embed-text
```

### 2. Start Ollama
```bash
ollama serve
# Or: brew services start ollama
```

### 3. Deploy PicoClaw config & start gateway
```bash
# Run from the project root (ai-agent-platform/)
cp picoclaw/config.json ~/.picoclaw/config.json
cp picoclaw/AGENT.md ~/.picoclaw/workspace/AGENT.md
cp picoclaw/SOUL.md ~/.picoclaw/workspace/SOUL.md
cp -r picoclaw/skills/* ~/.picoclaw/workspace/skills/

picoclaw gateway
```

### 4. Start the RAG sidecar (optional, needed for semantic search)
```bash
cd sidecar
source .venv/bin/activate   # after running setup.sh once
uvicorn src.main:app --port 8100
```

### 5. Install the IDE extension
```bash
cd extension
npm install && npm run compile
npx @vscode/vsce package --allow-missing-repository
```
Then install the `.vsix` in your IDE (Cmd+Shift+P → "Install from VSIX").

### 6. Open any project and start chatting
Open your project folder in Cursor/VS Code, click the **PicoClaw** icon in the sidebar, and start asking questions.

---

## Ports Summary

| Service | Port | Protocol |
|---------|------|----------|
| Ollama | 11434 | HTTP |
| PicoClaw Gateway | 18790 | HTTP + WebSocket |
| RAG Sidecar | 8100 | HTTP |

---

## Environment Variables

See `.env.example` for all configurable values. The sidecar reads from a `.env` file in its directory; the gateway reads `~/.picoclaw/config.json`; the extension reads IDE settings.

---

## How the Pieces Connect

1. You type a message in the **extension** chat panel
2. The extension prepends `[Workspace: /your/project/path]` and sends it over **WebSocket** to the PicoClaw gateway
3. PicoClaw's **agent loop** processes the message, reads `AGENT.md` for persona/rules, and calls the **LLM** (Ollama)
4. The LLM may decide to use **tools** (read files, run commands, search the web) — PicoClaw executes them and feeds results back to the LLM
5. If the LLM uses a **skill** (like `rag-search`), PicoClaw follows the skill's instructions (e.g. calls the sidecar's `/query` endpoint)
6. The final response streams back over WebSocket to the extension, which renders it in the chat panel

---

## License

MIT
