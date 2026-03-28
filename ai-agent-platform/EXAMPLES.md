# Example Workflows

All interactions happen through the VS Code extension chat panel or context menu,
which talks to PicoClaw's gateway via the Pico Protocol WebSocket.

## 1. Code Generation

**User:** "Create a REST API for a todo list using FastAPI"

**PicoClaw flow:**
1. Agent plans the implementation
2. Calls `write_file` to create `todo_api.py`
3. Calls `write_file` to create `requirements.txt`
4. Calls `shell` to test: `python -c "import todo_api"`
5. Returns summary to chat panel

## 2. Refactoring (right-click → Refactor)

**User:** Selects code, right-clicks → "PicoClaw: Refactor Selection" → "Extract into helper function"

**PicoClaw flow:**
1. Receives code + instruction via Pico Protocol
2. Calls `read_file` to get full file context
3. Plans refactoring
4. Calls `edit_file` with old_string/new_string
5. Returns confirmation + diff summary

## 3. Bug Fixing (right-click → Fix Code)

**User:** Right-clicks → "PicoClaw: Fix Code Issues"

**PicoClaw flow:**
1. Receives code + VS Code diagnostic errors
2. Analyzes the error patterns
3. Calls `edit_file` to apply fix
4. Calls `shell` to run tests and verify

## 4. RAG-powered Question

**User:** "How does authentication work in this project?"

**PicoClaw flow:**
1. `rag-search` skill triggers
2. Agent calls sidecar: `curl -s POST http://localhost:8100/query -d '{"question": "authentication"}'`
3. Gets ranked code chunks with file paths
4. Reads the most relevant files for full context
5. Synthesizes a comprehensive answer

## 5. Documentation Generation

**User:** "Generate full project documentation"

**PicoClaw flow:**
1. `doc-gen` skill triggers
2. Agent calls `list_dir . --recursive` to map structure
3. Reads key config/entry files
4. Generates README.md content
5. Calls `write_file` to save it

## 6. Code Review (right-click → Review Code)

**User:** Selects code → "PicoClaw: Review Code"

**PicoClaw flow:**
1. `code-review` skill triggers
2. Agent analyzes for bugs, security, performance, style
3. Returns findings with severity, file:line, and suggested fixes

## 7. Image Generation

**User:** "Generate a system architecture diagram for this microservice"

**PicoClaw flow:**
1. `image-gen` skill triggers
2. Agent crafts enhanced prompt with diagram style modifiers
3. Calls sidecar: `curl -s POST http://localhost:8100/generate-image`
4. Reports generated image path

## 8. Git Workflow

**User:** "Generate a commit message for my staged changes"

**PicoClaw flow:**
1. Calls `shell` with `git diff --staged`
2. Analyzes the diff
3. Returns conventional-commit message
4. Optionally: `shell` with `git commit -m "..."` on confirmation

## Direct CLI Usage

PicoClaw also works directly from terminal:

```bash
# Interactive mode
picoclaw agent

# Single message
picoclaw agent -m "List all TODO comments in the project"

# With specific model
picoclaw agent --model mistral -m "Explain this error: ..."
```
