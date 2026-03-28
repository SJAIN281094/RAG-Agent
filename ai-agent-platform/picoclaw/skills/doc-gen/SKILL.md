---
name: doc-gen
description: "Generate project documentation: README.md, API docs, and inline comments. Use when asked to document code, generate a README, create API reference, or add comments to files."
---

# Documentation Generator

Generate clean, professional documentation by analyzing the codebase.

## Workflow

### README Generation
1. Run `list_dir . --recursive` to map the project structure
2. Read key files: `package.json`, `pyproject.toml`, `go.mod`, `Cargo.toml`, main entry points
3. Generate a comprehensive README with:
   - Project title and description
   - Features list
   - Tech stack
   - Prerequisites and installation
   - Quick start / usage
   - Project structure tree
   - API reference (if applicable)
   - Contributing guidelines
   - License section
4. Write the README via `write_file`

### API Documentation
1. Read the target file(s)
2. Extract all public functions, classes, endpoints
3. For each:
   - Signature with types
   - Parameter descriptions
   - Return value
   - Usage example
   - Error cases
4. Output in Markdown format

### Inline Comments
1. Read the target file
2. Identify non-obvious logic: algorithms, business rules, workarounds, edge cases
3. Add concise comments only where they add value
4. Do NOT add trivial comments ("increment counter", "return result")
5. Write back via `edit_file`

## Style Guide

- Use clear, technical language
- Include code examples in fenced blocks with language tags
- Use tables for parameter listings
- Add a table of contents for documents over 100 lines
- Follow the project's existing documentation conventions
