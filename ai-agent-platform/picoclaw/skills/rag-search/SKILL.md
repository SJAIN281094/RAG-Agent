---
name: rag-search
description: "Search the codebase semantically using RAG (vector similarity). Use when the user asks about how something works in the codebase, where code is located, or needs context about the project that goes beyond simple grep."
---

# RAG Search

Query the codebase using semantic search via the RAG sidecar.

## Usage

### Index the workspace (run once, or after significant changes)

```bash
curl -s -X POST http://localhost:8100/index -H "Content-Type: application/json" -d '{"force": false}'
```

### Search for relevant code

```bash
curl -s -X POST http://localhost:8100/query \
  -H "Content-Type: application/json" \
  -d '{"question": "YOUR NATURAL LANGUAGE QUERY", "top_k": 5}'
```

The response contains ranked code chunks with file paths, line numbers, and content.

### Search within a specific file

```bash
curl -s -X POST http://localhost:8100/query-file \
  -H "Content-Type: application/json" \
  -d '{"file_path": "src/main.py", "question": "error handling", "top_k": 3}'
```

## When to Use

- User asks "how does X work in this project?"
- User asks "where is the code that does Y?"
- You need broader context before making changes to understand how components relate
- Simple `grep` won't work because the user is describing functionality, not exact strings

## When NOT to Use

- Searching for an exact string, symbol, or filename → use `shell` with `grep` or `find`
- The user specifies the exact file to read → use `read_file` directly

## Sidecar Requirements

The RAG sidecar must be running at `http://localhost:8100` and Ollama must be serving `nomic-embed-text`.
