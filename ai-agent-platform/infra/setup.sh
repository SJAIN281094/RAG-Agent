#!/usr/bin/env bash
set -euo pipefail

echo "============================================"
echo "  AI Agent Platform (PicoClaw-based)"
echo "============================================"

SCRIPT_DIR="$(cd "$(dirname "$0")" && pwd)"
ROOT_DIR="$(dirname "$SCRIPT_DIR")"
cd "$ROOT_DIR"

# 1. Check / install PicoClaw
if ! command -v picoclaw &>/dev/null; then
    echo "Installing PicoClaw via Homebrew..."
    brew install picoclaw
fi
echo "[OK] PicoClaw $(picoclaw version 2>&1 | grep -oP '[\d.]+' | head -1) installed"

# 2. Check / install Ollama
if ! command -v ollama &>/dev/null; then
    echo "[!] Ollama not found. Install from https://ollama.ai"
    exit 1
fi
echo "[OK] Ollama installed"

# 3. Pull models
echo ""
echo "Pulling LLM models..."
ollama pull deepseek-coder-v2:latest || echo "[!] Failed to pull deepseek-coder-v2"
ollama pull mistral:latest || echo "[!] Failed to pull mistral"
ollama pull nomic-embed-text || echo "[!] Failed to pull nomic-embed-text"
echo "[OK] Models pulled"

# 4. Deploy PicoClaw config
PICOCLAW_DIR="$HOME/.picoclaw"
mkdir -p "$PICOCLAW_DIR/workspace/skills" "$PICOCLAW_DIR/workspace/memory"

cp picoclaw/config.json "$PICOCLAW_DIR/config.json"
cp picoclaw/AGENT.md "$PICOCLAW_DIR/workspace/AGENT.md"
cp picoclaw/SOUL.md "$PICOCLAW_DIR/workspace/SOUL.md"
cp picoclaw/USER.md "$PICOCLAW_DIR/workspace/USER.md"
cp -r picoclaw/skills/* "$PICOCLAW_DIR/workspace/skills/"
cp picoclaw/memory/MEMORY.md "$PICOCLAW_DIR/workspace/memory/MEMORY.md"
echo "[OK] PicoClaw workspace configured"

# 5. Set up RAG sidecar
echo ""
echo "Setting up RAG sidecar..."
cd sidecar
python3 -m venv .venv
source .venv/bin/activate
pip install -r requirements.txt
cd "$ROOT_DIR"
echo "[OK] Sidecar dependencies installed"

# 6. Build IDE extension
echo ""
echo "Building IDE extension..."
cd extension
npm install
npm run compile
cd "$ROOT_DIR"
echo "[OK] IDE extension built"

echo ""
echo "============================================"
echo "  Setup complete!"
echo ""
echo "  1. Start PicoClaw gateway:"
echo "     picoclaw gateway"
echo ""
echo "  2. Start RAG sidecar:"
echo "     cd sidecar && source .venv/bin/activate"
echo "     uvicorn src.main:app --host 0.0.0.0 --port 8100"
echo ""
echo "  3. Launch IDE extension:"
echo "     Open extension/ in your IDE (VS Code, Cursor, etc.), press F5"
echo ""
echo "  Or use Docker:"
echo "     cd infra && docker-compose up"
echo "============================================"
