"""AST-aware code chunker — splits files into semantic units for RAG."""

from __future__ import annotations

import re
from dataclasses import dataclass
from pathlib import Path

FUNCTION_PATTERNS = {
    ".py": re.compile(r"^(class\s+\w+|def\s+\w+|async\s+def\s+\w+)", re.MULTILINE),
    ".ts": re.compile(
        r"^(export\s+)?(class\s+\w+|function\s+\w+|const\s+\w+\s*=|interface\s+\w+|type\s+\w+)",
        re.MULTILINE,
    ),
    ".tsx": re.compile(
        r"^(export\s+)?(class\s+\w+|function\s+\w+|const\s+\w+\s*=|interface\s+\w+)",
        re.MULTILINE,
    ),
    ".js": re.compile(r"^(export\s+)?(class\s+\w+|function\s+\w+|const\s+\w+\s*=)", re.MULTILINE),
    ".go": re.compile(r"^(func\s+|type\s+\w+\s+struct)", re.MULTILINE),
    ".rs": re.compile(r"^(pub\s+)?(fn\s+|struct\s+|impl\s+|enum\s+|trait\s+)", re.MULTILINE),
}

SKIP_DIRS = {"node_modules", ".git", "__pycache__", ".venv", "venv", "dist", "build", ".next"}
CODE_EXTENSIONS = {".py", ".ts", ".tsx", ".js", ".jsx", ".go", ".rs", ".java", ".c", ".cpp",
                   ".h", ".rb", ".sh", ".yaml", ".yml", ".json", ".toml", ".md", ".sql"}

LANG_MAP = {".py": "python", ".ts": "typescript", ".tsx": "typescript", ".js": "javascript",
            ".go": "go", ".rs": "rust", ".java": "java", ".md": "markdown"}


@dataclass
class Chunk:
    content: str
    file_path: str
    start_line: int
    end_line: int
    language: str

    @property
    def metadata(self) -> dict[str, str | int]:
        return {"file_path": self.file_path, "start_line": self.start_line,
                "end_line": self.end_line, "language": self.language}


class CodeChunker:
    def __init__(self, chunk_size: int = 1500, overlap: int = 200) -> None:
        self.chunk_size = chunk_size
        self.overlap = overlap

    def chunk_workspace(self, root: Path) -> list[Chunk]:
        chunks: list[Chunk] = []
        for fpath in sorted(root.rglob("*")):
            if any(s in fpath.parts for s in SKIP_DIRS):
                continue
            if fpath.is_file() and fpath.suffix in CODE_EXTENSIONS:
                chunks.extend(self._chunk_file(fpath))
        return chunks

    def _chunk_file(self, path: Path) -> list[Chunk]:
        try:
            content = path.read_text(encoding="utf-8", errors="replace")
        except Exception:
            return []
        if not content.strip():
            return []

        ext = path.suffix.lower()
        lang = LANG_MAP.get(ext, "text")
        pattern = FUNCTION_PATTERNS.get(ext)

        if pattern:
            return self._ast_chunk(content, str(path), lang, pattern)
        return self._window_chunk(content, str(path), lang)

    def _ast_chunk(self, content: str, path: str, lang: str, pattern: re.Pattern[str]) -> list[Chunk]:
        lines = content.splitlines(keepends=True)
        matches = list(pattern.finditer(content))
        if not matches:
            return self._window_chunk(content, path, lang)

        boundaries = [content[:m.start()].count("\n") for m in matches]
        chunks: list[Chunk] = []

        if boundaries[0] > 0:
            preamble = "".join(lines[:boundaries[0]])
            if preamble.strip():
                chunks.append(Chunk(preamble.strip(), path, 1, boundaries[0], lang))

        for i, start in enumerate(boundaries):
            end = boundaries[i + 1] if i + 1 < len(boundaries) else len(lines)
            block = "".join(lines[start:end])
            if len(block) > self.chunk_size * 2:
                chunks.extend(self._window_chunk(block, path, lang, offset=start))
            else:
                chunks.append(Chunk(block.strip(), path, start + 1, end, lang))

        return chunks

    def _window_chunk(self, content: str, path: str, lang: str, offset: int = 0) -> list[Chunk]:
        lines = content.splitlines(keepends=True)
        chunks: list[Chunk] = []
        i = 0
        while i < len(lines):
            block, chars = [], 0
            while i < len(lines) and chars < self.chunk_size:
                block.append(lines[i])
                chars += len(lines[i])
                i += 1
            if block:
                start = offset + i - len(block) + 1
                chunks.append(Chunk("".join(block).strip(), path, start, offset + i, lang))
            overlap_chars = 0
            while i > 0 and overlap_chars < self.overlap:
                i -= 1
                overlap_chars += len(lines[i])
            if overlap_chars == 0:
                break
        return chunks
