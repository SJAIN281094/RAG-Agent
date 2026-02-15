# RAG Agent API Documentation

A NestJS application that provides a RAG (Retrieval-Augmented Generation) pipeline using Milvus as a vector database and Ollama (OpenAI-compatible) for embeddings and LLM chat.

**Base URL:** `http://localhost:3000/api`

---

## Table of Contents

1. [Health Check](#1-health-check)
2. [Insert Documents](#2-insert-documents)
3. [Upload PDF](#3-upload-pdf)
4. [Semantic Search](#4-semantic-search)
5. [RAG Question Answering](#5-rag-question-answering)
6. [List Documents](#6-list-documents)
7. [Get Document by ID](#7-get-document-by-id)
8. [Get Collection Stats](#8-get-collection-stats)
9. [Delete Document by ID](#9-delete-document-by-id)
10. [Delete Documents (Batch)](#10-delete-documents-batch)
11. [Delete Documents by Filter](#11-delete-documents-by-filter)
12. [Reset Collection](#12-reset-collection)

---

## 1. Health Check

Check if the API is running.

**Endpoint:** `GET /api`

**Request:**

```bash
curl http://localhost:3000/api
```

**Response:**

```json
{
  "status": "ok",
  "service": "RAG Agent API",
  "timestamp": "2026-02-12T10:30:00.000Z"
}
```

---

## 2. Insert Documents

Insert one or more documents into the vector store. The API automatically generates embeddings for each document using the configured embedding model and stores them in Milvus.

**Endpoint:** `POST /api/documents`

**Request Body:**

| Field | Type | Required | Description |
|-------|------|----------|-------------|
| `documents` | array | Yes | Array of document objects to insert |
| `documents[].content` | string | Yes | The text content of the document |
| `documents[].metadata` | object | No | Arbitrary JSON metadata to store alongside the document |

**Request:**

```bash
curl -X POST http://localhost:3000/api/documents \
  -H "Content-Type: application/json" \
  -d '{
    "documents": [
      {
        "content": "NestJS is a progressive Node.js framework for building efficient and scalable server-side applications.",
        "metadata": { "source": "docs", "topic": "nestjs" }
      },
      {
        "content": "Milvus is an open-source vector database designed for AI applications and similarity search.",
        "metadata": { "source": "docs", "topic": "milvus" }
      },
      {
        "content": "A vector database stores data as numerical vectors and enables fast similarity search using distance metrics like cosine similarity.",
        "metadata": { "source": "tutorial", "topic": "vector-db" }
      }
    ]
  }'
```

**Response:**

```json
{
  "message": "Successfully inserted 3 document(s)",
  "ids": [
    "a1b2c3d4-e5f6-7890-abcd-ef1234567890",
    "b2c3d4e5-f6a7-8901-bcde-f12345678901",
    "c3d4e5f6-a7b8-9012-cdef-123456789012"
  ],
  "insertCount": 3
}
```

---

## 3. Upload PDF

Upload a PDF file. The API automatically extracts text, splits it into overlapping chunks, generates embeddings for each chunk, and stores them in Milvus. Once uploaded, the PDF content is searchable via the search and ask endpoints.

**Endpoint:** `POST /api/documents/upload-pdf`

**Content-Type:** `multipart/form-data`

**Form Fields:**

| Field | Type | Required | Default | Description |
|-------|------|----------|---------|-------------|
| `file` | file | Yes | — | The PDF file to upload (max 20 MB) |
| `chunkSize` | number | No | `1000` | Maximum characters per chunk |
| `chunkOverlap` | number | No | `200` | Overlapping characters between consecutive chunks |

**Request:**

```bash
curl -X POST http://localhost:3000/api/documents/upload-pdf \
  -F "file=@/path/to/your/document.pdf"
```

**With custom chunk settings:**

```bash
curl -X POST http://localhost:3000/api/documents/upload-pdf \
  -F "file=@/path/to/your/document.pdf" \
  -F "chunkSize=1500" \
  -F "chunkOverlap=300"
```

**Response:**

```json
{
  "message": "Successfully processed and stored PDF \"document.pdf\"",
  "filename": "document.pdf",
  "fileSize": 245820,
  "totalChunks": 12,
  "ids": [
    "a1b2c3d4-...",
    "b2c3d4e5-...",
    "..."
  ],
  "insertCount": 12
}
```

**How it works:**
1. The PDF text is extracted using `pdf-parse`
2. Text is split into overlapping chunks (default: 1000 chars with 200 char overlap) at sentence boundaries
3. Each chunk gets an embedding generated via the configured embedding model
4. All chunks are stored in Milvus with metadata: `source` (filename), `type` ("pdf"), `page` (estimated page number), `chunkIndex`, and `totalChunks`

**After uploading, search and ask work automatically:**

```bash
# Search PDF content
curl -X POST http://localhost:3000/api/documents/search \
  -H "Content-Type: application/json" \
  -d '{ "query": "your question about the PDF content" }'

# Ask questions about the PDF
curl -X POST http://localhost:3000/api/documents/ask \
  -H "Content-Type: application/json" \
  -d '{ "question": "What does the PDF say about X?" }'

# Filter search to only PDF documents
curl -X POST http://localhost:3000/api/documents/search \
  -H "Content-Type: application/json" \
  -d '{ "query": "your question", "filter": "metadata[\"type\"] == \"pdf\"" }'

# Filter to a specific PDF file
curl -X POST http://localhost:3000/api/documents/search \
  -H "Content-Type: application/json" \
  -d '{ "query": "your question", "filter": "metadata[\"source\"] == \"document.pdf\"" }'
```

**Error responses:**

```json
{
  "statusCode": 400,
  "message": "Validation failed (expected type is application/pdf)"
}
```

```json
{
  "statusCode": 400,
  "message": "Could not extract any text from the PDF. The file may be empty or image-based."
}
```

---

## 4. Semantic Search

Search for documents that are semantically similar to a query. The query text is converted into an embedding vector and compared against stored document vectors using cosine similarity.

**Endpoint:** `POST /api/documents/search`

**Request Body:**

| Field | Type | Required | Default | Description |
|-------|------|----------|---------|-------------|
| `query` | string | Yes | — | The search query text |
| `topK` | number | No | `5` | Maximum number of results to return (1-100) |
| `minScore` | number | No | `0.6` | Minimum cosine similarity score (0-1). Results below this threshold are filtered out |
| `filter` | string | No | — | Milvus filter expression for metadata filtering |

**Request:**

```bash
curl -X POST http://localhost:3000/api/documents/search \
  -H "Content-Type: application/json" \
  -d '{
    "query": "What is a vector database?",
    "topK": 3,
    "minScore": 0.5
  }'
```

**Response:**

```json
{
  "query": "What is a vector database?",
  "results": [
    {
      "id": "c3d4e5f6-a7b8-9012-cdef-123456789012",
      "score": 0.92,
      "content": "A vector database stores data as numerical vectors and enables fast similarity search using distance metrics like cosine similarity.",
      "metadata": { "source": "tutorial", "topic": "vector-db" }
    },
    {
      "id": "b2c3d4e5-f6a7-8901-bcde-f12345678901",
      "score": 0.71,
      "content": "Milvus is an open-source vector database designed for AI applications and similarity search.",
      "metadata": { "source": "docs", "topic": "milvus" }
    }
  ]
}
```

**With metadata filter:**

```bash
curl -X POST http://localhost:3000/api/documents/search \
  -H "Content-Type: application/json" \
  -d '{
    "query": "What is a vector database?",
    "topK": 5,
    "filter": "metadata[\"source\"] == \"docs\""
  }'
```

---

## 5. RAG Question Answering

Ask a question and get an answer generated by the LLM, grounded in your stored documents. This endpoint performs a two-step RAG pipeline:

1. **Retrieve** — Searches for relevant documents using semantic similarity (same as the search endpoint)
2. **Generate** — Sends the retrieved documents as context to the LLM to produce an answer

**Endpoint:** `POST /api/documents/ask`

**Request Body:**

| Field | Type | Required | Default | Description |
|-------|------|----------|---------|-------------|
| `question` | string | Yes | — | The question to answer |
| `topK` | number | No | `5` | Maximum number of context documents to retrieve (1-20) |
| `minScore` | number | No | `0.6` | Minimum similarity score for context documents (0-1) |
| `filter` | string | No | — | Milvus filter expression for metadata filtering |

**Request:**

```bash
curl -X POST http://localhost:3000/api/documents/ask \
  -H "Content-Type: application/json" \
  -d '{
    "question": "What is a vector database and how does it work?",
    "topK": 3,
    "minScore": 0.5
  }'
```

**Response:**

```json
{
  "question": "What is a vector database and how does it work?",
  "answer": "Based on the provided context, a vector database stores data as numerical vectors and enables fast similarity search using distance metrics like cosine similarity. Milvus is an example of an open-source vector database designed for AI applications. [Document 1, Document 2]",
  "sources": [
    {
      "id": "c3d4e5f6-a7b8-9012-cdef-123456789012",
      "score": 0.92,
      "content": "A vector database stores data as numerical vectors and enables fast similarity search using dista...",
      "metadata": { "source": "tutorial", "topic": "vector-db" }
    },
    {
      "id": "b2c3d4e5-f6a7-8901-bcde-f12345678901",
      "score": 0.71,
      "content": "Milvus is an open-source vector database designed for AI applications and similarity search.",
      "metadata": { "source": "docs", "topic": "milvus" }
    }
  ]
}
```

**When no relevant documents are found:**

```json
{
  "question": "How do airplanes fly?",
  "answer": "No relevant documents were found to answer your question. Please insert some documents first.",
  "sources": []
}
```

---

## 6. List Documents

Retrieve a paginated list of all documents in the collection.

**Endpoint:** `GET /api/documents`

**Query Parameters:**

| Parameter | Type | Required | Default | Description |
|-----------|------|----------|---------|-------------|
| `limit` | number | No | `20` | Number of documents to return |
| `offset` | number | No | `0` | Number of documents to skip (for pagination) |
| `filter` | string | No | — | Milvus filter expression |

**Request:**

```bash
# List first 10 documents
curl "http://localhost:3000/api/documents?limit=10&offset=0"

# List with metadata filter
curl "http://localhost:3000/api/documents?filter=metadata[\"topic\"]==\"nestjs\"&limit=5"
```

**Response:**

```json
{
  "data": [
    {
      "id": "a1b2c3d4-e5f6-7890-abcd-ef1234567890",
      "content": "NestJS is a progressive Node.js framework for building efficient and scalable server-side applications.",
      "metadata": { "source": "docs", "topic": "nestjs" }
    },
    {
      "id": "b2c3d4e5-f6a7-8901-bcde-f12345678901",
      "content": "Milvus is an open-source vector database designed for AI applications and similarity search.",
      "metadata": { "source": "docs", "topic": "milvus" }
    }
  ],
  "count": 2
}
```

---

## 7. Get Document by ID

Retrieve a single document by its ID.

**Endpoint:** `GET /api/documents/:id`

**Path Parameters:**

| Parameter | Type | Required | Description |
|-----------|------|----------|-------------|
| `id` | string | Yes | The document UUID |

**Request:**

```bash
curl http://localhost:3000/api/documents/a1b2c3d4-e5f6-7890-abcd-ef1234567890
```

**Response (200):**

```json
{
  "id": "a1b2c3d4-e5f6-7890-abcd-ef1234567890",
  "content": "NestJS is a progressive Node.js framework for building efficient and scalable server-side applications.",
  "metadata": { "source": "docs", "topic": "nestjs" }
}
```

**Response (404):**

```json
{
  "statusCode": 404,
  "message": "Document with id \"nonexistent-id\" not found",
  "error": "Not Found"
}
```

---

## 8. Get Collection Stats

Get statistics about the Milvus collection (e.g., total row count).

**Endpoint:** `GET /api/documents/stats`

**Request:**

```bash
curl http://localhost:3000/api/documents/stats
```

**Response:**

```json
{
  "collection": "documents",
  "stats": {
    "row_count": 3
  }
}
```

---

## 9. Delete Document by ID

Delete a single document by its ID.

**Endpoint:** `DELETE /api/documents/:id`

**Path Parameters:**

| Parameter | Type | Required | Description |
|-----------|------|----------|-------------|
| `id` | string | Yes | The document UUID |

**Request:**

```bash
curl -X DELETE http://localhost:3000/api/documents/a1b2c3d4-e5f6-7890-abcd-ef1234567890
```

**Response:**

```json
{
  "message": "Successfully deleted 1 document(s)",
  "status": { "error_code": "Success", "reason": "" },
  "IDs": { "id_field": "id", "int_id": { "data": [] }, "str_id": { "data": ["a1b2c3d4-e5f6-7890-abcd-ef1234567890"] } }
}
```

---

## 10. Delete Documents (Batch)

Delete multiple documents by providing an array of IDs.

**Endpoint:** `POST /api/documents/delete-batch`

**Request Body:**

| Field | Type | Required | Description |
|-------|------|----------|-------------|
| `ids` | string[] | Yes | Array of document UUIDs to delete |

**Request:**

```bash
curl -X POST http://localhost:3000/api/documents/delete-batch \
  -H "Content-Type: application/json" \
  -d '{
    "ids": [
      "a1b2c3d4-e5f6-7890-abcd-ef1234567890",
      "b2c3d4e5-f6a7-8901-bcde-f12345678901"
    ]
  }'
```

**Response:**

```json
{
  "message": "Successfully deleted 2 document(s)",
  "status": { "error_code": "Success", "reason": "" }
}
```

---

## 11. Delete Documents by Filter

Delete documents matching a Milvus filter expression.

**Endpoint:** `POST /api/documents/delete-by-filter`

**Request Body:**

| Field | Type | Required | Description |
|-------|------|----------|-------------|
| `filter` | string | Yes | Milvus boolean filter expression |

**Request:**

```bash
curl -X POST http://localhost:3000/api/documents/delete-by-filter \
  -H "Content-Type: application/json" \
  -d '{
    "filter": "metadata[\"source\"] == \"docs\""
  }'
```

**Response:**

```json
{
  "message": "Successfully deleted documents matching filter",
  "status": { "error_code": "Success", "reason": "" }
}
```

---

## 12. Reset Collection

Drop the entire collection and recreate it with a fresh schema. **This permanently deletes all documents.**

**Endpoint:** `POST /api/documents/reset`

**Request:**

```bash
curl -X POST http://localhost:3000/api/documents/reset
```

**Response:**

```json
{
  "message": "Collection \"documents\" has been reset"
}
```

---

## Configuration

The application is configured via environment variables in the `.env` file:

| Variable | Default | Description |
|----------|---------|-------------|
| `MILVUS_ADDRESS` | `localhost:19530` | Milvus gRPC address |
| `OPENAI_API_KEY` | — | API key (`ollama` when using Ollama) |
| `OPENAI_BASE_URL` | — | Base URL for the LLM API (e.g., `http://localhost:11434/v1` for Ollama) |
| `OPENAI_EMBEDDING_MODEL` | `text-embedding-3-small` | Embedding model name |
| `OPENAI_CHAT_MODEL` | `gpt-4o-mini` | Chat/LLM model name |
| `PORT` | `3000` | Application port |

### Current Configuration (Ollama)

```env
MILVUS_ADDRESS=localhost:19530
OPENAI_API_KEY=ollama
OPENAI_BASE_URL=http://localhost:11434/v1
OPENAI_EMBEDDING_MODEL=nomic-embed-text
OPENAI_CHAT_MODEL=llama3.2
PORT=3000
```

---

## Quick Start Guide

### Prerequisites

- Docker running with Milvus (`docker-compose up -d`)
- Ollama running with `nomic-embed-text` and `llama3.2` models pulled

### 1. Start the application

```bash
cd rag-agent
npm run start:dev
```

### 2. Insert some documents

```bash
curl -X POST http://localhost:3000/api/documents \
  -H "Content-Type: application/json" \
  -d '{
    "documents": [
      { "content": "NestJS is a progressive Node.js framework for building server-side applications. It uses TypeScript and is inspired by Angular.", "metadata": { "topic": "nestjs" } },
      { "content": "Milvus is an open-source vector database built for AI. It supports billion-scale vector search.", "metadata": { "topic": "milvus" } },
      { "content": "RAG stands for Retrieval-Augmented Generation. It combines information retrieval with language model generation to produce grounded answers.", "metadata": { "topic": "rag" } }
    ]
  }'
```

### 3. Search for documents

```bash
curl -X POST http://localhost:3000/api/documents/search \
  -H "Content-Type: application/json" \
  -d '{ "query": "How does NestJS work?", "topK": 2 }'
```

### 4. Ask a question (RAG)

```bash
curl -X POST http://localhost:3000/api/documents/ask \
  -H "Content-Type: application/json" \
  -d '{ "question": "What is RAG and how does it work?" }'
```

### 5. List all documents

```bash
curl http://localhost:3000/api/documents
```

---

## Error Responses

All error responses follow the standard NestJS format:

```json
{
  "statusCode": 400,
  "message": ["content must be a string"],
  "error": "Bad Request"
}
```

| Status Code | Description |
|-------------|-------------|
| `400` | Validation error — request body is malformed or missing required fields |
| `404` | Document not found |
| `500` | Internal server error (e.g., Milvus or Ollama is down) |
