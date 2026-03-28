---
name: code-review
description: "Review code for bugs, security issues, performance, and best practices. Use when asked to review, audit, or analyze code quality."
---

# Code Review

Perform thorough code reviews by analyzing files systematically.

## Workflow

1. Read the target file(s)
2. Analyze for each category below
3. Report findings with file paths, line references, and severity

## Review Categories

### Bugs & Logic Errors
- Off-by-one errors, null/undefined access, race conditions
- Incorrect boolean logic, missing edge cases
- Resource leaks (unclosed files, connections)

### Security
- SQL injection, XSS, path traversal
- Hardcoded secrets or credentials
- Insecure cryptography or hashing
- Missing input validation or sanitization

### Performance
- N+1 queries, unnecessary allocations
- Missing caching opportunities
- Blocking operations in async contexts
- O(n²) or worse algorithms where better exist

### Best Practices
- SOLID principle violations
- Dead code, unreachable branches
- Missing error handling
- Inconsistent naming or style

## Output Format

For each finding:

```
[SEVERITY] category — file:line
Description of the issue.
Suggested fix: <concrete suggestion>
```

Severity levels: `CRITICAL`, `HIGH`, `MEDIUM`, `LOW`, `INFO`
