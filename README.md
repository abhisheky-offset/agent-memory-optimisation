# Mem_RAG — API & Developer Documentation

## Table of Contents

1. [Project Overview (For Stakeholders)](#1-project-overview)
2. [Architecture Overview](#2-architecture-overview)
3. [Getting Started (For Developers)](#3-getting-started)
4. [Environment Configuration](#4-environment-configuration)
5. [API Reference](#5-api-reference)
6. [Data Flow & Sequence Diagrams](#6-data-flow--sequence-diagrams)
7. [Token Budget System](#7-token-budget-system)
8. [Agent Session Lifecycle](#8-agent-session-lifecycle)
9. [Project Structure](#9-project-structure)
10. [Common Scripts](#10-common-scripts)
11. [Troubleshooting](#11-troubleshooting)

---

## 1. Project Overview

### What is Mem_RAG?

Mem_RAG is a **Memory-Optimized Retrieval-Augmented Generation (RAG) Backend** that solves the fundamental problem of **limited context windows** in AI language models (GPT-4, Claude, etc.).

### The Problem

AI agents powered by LLMs have a fixed context window (e.g., 128K tokens). When conversations grow long, older messages get dropped and the agent **loses context** — it "forgets" earlier decisions, instructions, and history.

### The Solution

Mem_RAG implements a **three-tier memory architecture** that intelligently manages what the AI agent remembers:

| Tier | What it stores | Speed | Analogy |
|------|---------------|-------|---------|
| **Short-Term Memory (STM)** | Last 10 messages (configurable) | Instant (Redis cache) | Working memory |
| **Summaries** | Compressed versions of older conversations | Fast (PostgreSQL) | Meeting notes |
| **Vector Embeddings** | Semantic index of all messages | Moderate (pgvector similarity search) | Long-term recall |

When the agent needs context, Mem_RAG **assembles the best possible context** from all three tiers within the token budget — ensuring the agent always has the most relevant information without exceeding its limit.

### Key Business Benefits

- **Persistent memory** — agents remember across sessions and conversations
- **Cost efficiency** — summarization compresses 100+ messages into a few paragraphs, saving API tokens
- **Intelligent recall** — semantic search finds relevant past conversations even with vague queries
- **Production-ready** — health checks, metrics, structured logging, distributed locking
- **Scalable** — Redis caching, BullMQ job queues, optimistic locking for concurrent access

### Use Cases

| Scenario | How Mem_RAG helps |
|----------|-------------------|
| **Customer support bot** | Remembers all past tickets and resolutions for a customer |
| **Code assistant** | Recalls architectural decisions from weeks-old conversations |
| **Research agent** | Finds semantically related findings across 100s of sessions |
| **Multi-step workflows** | Tracks session state, tool calls, and plan progress |

---

## 2. Architecture Overview

### System Diagram

```
                         ┌──────────────────────────────────┐
                         │          Client / Agent          │
                         └──────────────┬───────────────────┘
                                        │ HTTP REST
                                        ▼
                    ┌───────────────────────────────────────────┐
                    │              NestJS Application           │
                    │                                           │
                    │  ┌──────────────┐  ┌────────────────────┐ │
                    │  │ Conversation │  │   Agent Session    │ │
                    │  │  Controller  │  │    Controller      │ │
                    │  └──────┬───────┘  └────────┬───────────┘ │
                    │         │                   │             │
                    │  ┌──────▼──────────────────▼───────────┐  │
                    │  │       Memory Retrieval Engine       │  │
                    │  │    (Token Budget Orchestration)     │  │
                    │  └──┬──────────┬──────────────┬────────┘  │
                    │     │          │              │           │
                    │  ┌──▼────┐  ┌──▼──────────┐ ┌─▼────────┐  │
                    │  │ STM   │  │Summarization│ │ Embedding│  │
                    │  │Service│  │  Service    │ │  Service │  │
                    │  └──┬────┘  └──┬──────────┘ └──┬───────┘  │
                    │     │         │               │           │
                    └─────┼─────────┼───────────────┼───────────┘
                          │         │               │
              ┌───────────┼─────────┼───────────────┼──────────────┐
              │           ▼         ▼               ▼              │
              │  ┌──────────┐  ┌───────────┐  ┌─────────────────┐  │
              │  │  Redis   │  │PostgreSQL │  │ Ollama (Local)  │  │
              │  │(STM,Lock │  │(Messages, │  │(nomic-embed-    │  │
              │  │ Sessions)│  │Summaries, │  │ text, llama3.1) │  │
              │  └──────────┘  │Embeddings)│  └─────────────────┘  │
              │                └───────────┘                       │
              │                  External Services                 │
              └────────────────────────────────────────────────────┘
```

### Tech Stack

| Technology | Version | Purpose |
|------------|---------|---------|
| NestJS | 11.x | Backend framework |
| TypeScript | 5.x | Type-safe development |
| PostgreSQL | 15+ | Primary database (conversations, messages, summaries) |
| pgvector | 0.5+ | Vector similarity search extension |
| Redis | 7+ | Cache (STM), distributed locks, session state, cost tracking |
| TypeORM | 0.3.x | ORM with migrations |
| BullMQ | 5.x | Async job queues |
| Ollama | 0.5+ | Local LLM runtime (chat, embeddings, vision) |
| Tiktoken | 1.x | Accurate token counting |
| Winston | 3.x | Structured logging |
| Prometheus | — | Metrics & monitoring |
| pdf-parse | 2.x | PDF document parsing |
| mammoth | — | DOCX document parsing |
| xlsx (SheetJS) | — | Spreadsheet parsing (CSV/XLSX) |

---

## 3. Getting Started

### Prerequisites

- **Node.js** >= 18
- **PostgreSQL** >= 15 with **pgvector** extension enabled
- **Redis** >= 7
- **Ollama** — Local LLM runtime (replaces OpenAI API dependency)

### Step 1: Install System Dependencies

#### PostgreSQL + pgvector

```bash
# Ubuntu/Debian
sudo apt update
sudo apt install postgresql postgresql-contrib

# Install pgvector extension
sudo apt install postgresql-15-pgvector
# OR build from source:
# git clone https://github.com/pgvector/pgvector.git
# cd pgvector && make && sudo make install

# Create database and user
sudo -u postgres psql -c "CREATE USER mem_rag WITH PASSWORD 'mem_rag_secret';"
sudo -u postgres psql -c "CREATE DATABASE mem_rag OWNER mem_rag;"
sudo -u postgres psql -U mem_rag -d mem_rag -c "CREATE EXTENSION IF NOT EXISTS vector;"
```

#### Redis

```bash
# Ubuntu/Debian
sudo apt install redis-server
sudo systemctl enable redis-server
sudo systemctl start redis-server

# Verify
redis-cli ping
# Should return: PONG
```

#### Ollama (Local LLM Runtime)

```bash
# Install Ollama
curl -fsSL https://ollama.com/install.sh | sh

# Verify installation
ollama --version

# Start Ollama service (runs on http://localhost:11434)
ollama serve
# Note: On systemd systems, Ollama may auto-start as a service after install
```

### Step 2: Download AI Models

Ollama runs AI models locally on your machine. You need to pull the required models before starting the application.

#### Required Models (must have)

```bash
# Chat model — main reasoning/conversation model (4.9 GB)
ollama pull llama3.1:latest

# Embedding model — for vector search and semantic similarity (274 MB)
ollama pull nomic-embed-text:latest
```

#### Required for Image Features: Vision Model

```bash
# Vision model — image description, OCR text extraction, and full analysis (4.7 GB)
ollama pull llava:latest
```

The vision model powers three image ingestion modes:
- **Describe** (`/ingest/image`) — Visual content description
- **OCR** (`/ingest/image/ocr`) — Text extraction from images
- **Full** (`/ingest/image/full`) — Combined OCR + description

#### Optional: Lightweight Models (for multi-agent / resource-constrained systems)

If you plan to use the multi-agent system or want faster responses for simple tasks, consider these lightweight alternatives:

| Model | Size | Best For | Command |
|-------|------|----------|---------|
| **phi3:mini** (3B) | ~2.2 GB | Reasoning, planning, structured output | `ollama pull phi3:mini` |
| **gemma3:1b** (1B) | ~815 MB | Fast classification, routing, simple tasks | `ollama pull gemma3:1b` |
| **qwen2.5:3b** (3B) | ~1.9 GB | Multilingual, math reasoning | `ollama pull qwen2.5:3b` |
| **codegemma:2b** (2B) | ~1.6 GB | Code generation, code analysis | `ollama pull codegemma:2b` |
| **starcoder2:3b** (3B) | ~1.7 GB | Pure code tasks | `ollama pull starcoder2:3b` |
| **deepseek-r1:8b** (8B) | ~4.9 GB | Complex chain-of-thought reasoning | `ollama pull deepseek-r1:8b` |

**Recommended minimum for multi-agent:**
```bash
ollama pull phi3:mini     # ~2.2 GB — good all-rounder for sub-agents
ollama pull gemma3:1b     # ~815 MB — ultra-fast for routing/classification
```

#### Verify Models

```bash
# List all downloaded models
ollama list

# Expected output (minimum):
# NAME                       SIZE
# llama3.1:latest            4.9 GB
# nomic-embed-text:latest    274 MB

# Test a model
ollama run llama3.1:latest "Say hello in one sentence"
```

### Step 3: Install & Run the Application

```bash
# 1. Clone the repository
git clone <repo-url>
cd mem_rag_backend

# 2. Install dependencies
npm install

# 3. Create environment file
cp .env.example .env
# Edit .env with your credentials (see Section 4)

# 4. Enable pgvector in PostgreSQL (if not done in Step 1)
psql -U mem_rag -d mem_rag -c "CREATE EXTENSION IF NOT EXISTS vector;"

# 5. Start development server (auto-syncs database schema)
npm run start:dev
```

### Verify Installation

```bash
# Health check
curl http://localhost:3000/health
# Expected: {"success": true, "message": "...", "data": {"status": "ok", ...}}

# Test Ollama connectivity
curl http://localhost:11434/api/tags
# Should list your downloaded models

# Test chat endpoint
curl -X POST http://localhost:3000/conversations \
  -H "Content-Type: application/json" \
  -d '{"agent_id": "test-agent"}'
```

### Disk & Memory Requirements

| Setup | Disk Space | RAM (minimum) | RAM (recommended) |
|-------|-----------|---------------|-------------------|
| **Minimum** (llama3.1 + nomic-embed-text) | ~5.2 GB | 8 GB | 16 GB |
| **With vision** (+ llava) | ~10 GB | 12 GB | 16 GB |
| **Multi-agent** (+ phi3:mini + gemma3:1b) | ~13 GB | 16 GB | 32 GB |
| **Full suite** (all optional models) | ~20 GB | 16 GB | 32 GB |

> **Note:** Ollama loads only one model at a time into memory by default, swapping as needed. Concurrent multi-model usage requires more RAM.

---

## 4. Environment Configuration

Create a `.env` file from `.env.example`:

| Variable | Default | Description |
|----------|---------|-------------|
| `APP_PORT` | `3000` | Server port |
| `NODE_ENV` | `development` | Environment (`development`, `local`, `production`) |
| `POSTGRES_HOST` | `localhost` | PostgreSQL host |
| `POSTGRES_PORT` | `5432` | PostgreSQL port |
| `POSTGRES_USER` | `mem_rag` | PostgreSQL user |
| `POSTGRES_PASSWORD` | `mem_rag_secret` | PostgreSQL password |
| `POSTGRES_DB` | `mem_rag` | Database name |
| `REDIS_HOST` | `localhost` | Redis host |
| `REDIS_PORT` | `6379` | Redis port |
| `OLLAMA_BASE_URL` | `http://localhost:11434` | Ollama API base URL |
| `OLLAMA_CHAT_MODEL` | `llama3.1:latest` | Chat/reasoning model |
| `OLLAMA_EMBEDDING_MODEL` | `nomic-embed-text:latest` | Embedding model |
| `OLLAMA_VISION_MODEL` | `llava:latest` | Vision model (for image ingestion) |
| `ROUTER_CONFIDENCE_THRESHOLD` | `0.6` | Minimum confidence for conditional router classification |
| `TOKEN_THRESHOLD` | `500` | Token count triggering summarization |
| `TOKEN_SAFETY_BUFFER` | `50` | Reserved tokens for safety margin |
| `STM_WINDOW_SIZE` | `10` | Number of recent messages kept in STM |
| `STM_TTL_SECONDS` | `86400` | STM expiration (24 hours) |

---

## 5. API Reference

**Base URL:** `http://localhost:3000`
**Swagger UI:** `http://localhost:3000/api/docs`

---

### 5.1 Conversations

Manage chat conversations and their messages.

#### POST /conversations

Create a new conversation.

**Request:**
```json
{
  "agent_id": "agent-001",
  "metadata": {
    "user": "john-doe",
    "purpose": "debugging-session"
  }
}
```

**Response (201):**
```json
{
  "id": "a1b2c3d4-...",
  "agent_id": "agent-001",
  "metadata": { "user": "john-doe", "purpose": "debugging-session" },
  "created_at": "2026-03-11T10:00:00.000Z",
  "updated_at": "2026-03-11T10:00:00.000Z"
}
```

---

#### GET /conversations

List conversations with optional filtering and pagination.

**Query Parameters:**

| Param | Type | Default | Description |
|-------|------|---------|-------------|
| `agent_id` | string | — | Filter by agent |
| `page` | number | 1 | Page number |
| `limit` | number | 20 | Items per page (max 100) |

**Example:** `GET /conversations?agent_id=agent-001&page=1&limit=10`

**Response (200):**
```json
{
  "data": [ { "id": "...", "agent_id": "agent-001", ... } ],
  "total": 42,
  "page": 1,
  "limit": 10
}
```

---

#### GET /conversations/:id

Get a conversation with all its messages and summaries.

**Response (200):**
```json
{
  "id": "a1b2c3d4-...",
  "agent_id": "agent-001",
  "metadata": { ... },
  "messages": [
    {
      "id": "msg-001",
      "role": "user",
      "content": "What is the capital of France?",
      "token_count": 8,
      "created_at": "2026-03-11T10:00:01.000Z"
    },
    {
      "id": "msg-002",
      "role": "assistant",
      "content": "The capital of France is Paris.",
      "token_count": 7,
      "created_at": "2026-03-11T10:00:02.000Z"
    }
  ],
  "summaries": [ ... ]
}
```

---

#### DELETE /conversations/:id

Soft-delete a conversation (data preserved but hidden from queries).

**Response:** `204 No Content`

---

#### POST /conversations/:id/messages

Add a message to a conversation. Automatically:
- Counts tokens (if `token_count` is 0, auto-calculated via tiktoken)
- Pushes to Short-Term Memory (Redis)
- Updates conversation token total

**Request:**
```json
{
  "role": "user",
  "content": "Explain the memory architecture of Mem_RAG",
  "token_count": 0,
  "metadata": { "source": "web-ui" }
}
```

**Role options:** `system`, `user`, `assistant`, `tool`

**Response (201):**
```json
{
  "id": "msg-uuid-...",
  "conversation_id": "conv-uuid-...",
  "role": "user",
  "content": "Explain the memory architecture of Mem_RAG",
  "token_count": 9,
  "metadata": { "source": "web-ui" },
  "created_at": "2026-03-11T10:00:05.000Z"
}
```

---

#### GET /conversations/:id/messages

List messages in a conversation (chronological order, paginated).

**Query Parameters:** `page` (default 1), `limit` (default 20, max 100)

---

#### GET /conversations/:id/messages/:messageId

Get a single message by ID.

---

### 5.2 Memory

The core intelligence — retrieve assembled context from all three memory tiers.

#### GET /memory/:conversationId/context

Retrieve structured memory context with per-tier breakdown.

**Query Parameters:**

| Param | Type | Description |
|-------|------|-------------|
| `query` | string | Optional. Semantic search query for vector tier |

**Example:** `GET /memory/abc-123/context?query=database+schema+decision`

**Response (200):**
```json
{
  "stm": [
    {
      "content": "Let's use PostgreSQL with pgvector",
      "source": "short_term",
      "token_count": 7,
      "timestamp": "2026-03-11T10:05:00.000Z",
      "message_id": "msg-010"
    }
  ],
  "summaries": [
    {
      "content": "The team decided on a three-tier memory architecture...",
      "source": "summary",
      "token_count": 85,
      "timestamp": "2026-03-11T09:30:00.000Z"
    }
  ],
  "vector_results": [
    {
      "content": "We discussed using pgvector for similarity search...",
      "source": "vector",
      "token_count": 22,
      "relevance_score": 0.92,
      "timestamp": "2026-03-10T14:20:00.000Z",
      "message_id": "msg-003",
      "role": "assistant"
    }
  ],
  "token_budget": {
    "stm": 45,
    "summary": 85,
    "vector": 22,
    "system": 50,
    "total": 202
  },
  "totalTokensUsed": 152
}
```

---

#### GET /memory/:conversationId/context/formatted

Same data as above, but pre-formatted as an **LLM-ready markdown string** you can inject directly into a system prompt.

**Response (200):**
```json
{
  "formatted_context": "## Previous Context\nThe team decided on a three-tier memory architecture...\n\n## Relevant Past Messages\n[assistant] We discussed using pgvector for similarity search...\n\n## Recent Conversation\n[user] Let's use PostgreSQL with pgvector\n",
  "token_count": 152
}
```

---

#### POST /memory/:conversationId/summarize

Check if the conversation exceeds the token threshold and trigger summarization if needed.

**Response (200):**
```json
{
  "summarized": true
}
```

Returns `{ "summarized": false }` if the token count is below the threshold.

---

### 5.3 Agent Sessions

Full lifecycle management for distributed AI agent workflows.

#### POST /sessions

Create a new agent session with an optional plan.

**Request:**
```json
{
  "agent_id": "agent-001",
  "plan": [
    { "action": "research", "params": { "topic": "NestJS" } },
    { "action": "write_code", "params": { "file": "app.ts" } },
    { "action": "run_tests", "params": {} }
  ],
  "state": { "context": "initial setup" }
}
```

**Response (201):**
```json
{
  "id": "session-uuid-...",
  "agent_id": "agent-001",
  "status": "PENDING",
  "current_step": 0,
  "plan": [ ... ],
  "state": { "context": "initial setup" },
  "created_at": "2026-03-11T10:00:00.000Z"
}
```

---

#### GET /sessions/:id

Get session details including all tool calls.

---

#### GET /sessions?agent_id=agent-001

List all sessions for a specific agent.

---

#### Session State Transitions

```
             ┌──────────┐
             │ PENDING  │
             └────┬─────┘
                  │ POST /sessions/:id/start { worker_id: "w1" }
                  ▼
             ┌──────────┐
        ┌────│ RUNNING  │────┐
        │    └────┬─────┘    │
        │         │          │
  POST  │   POST  │    POST  │
 /pause │/complete│    /fail │
        │         │          │
        ▼         ▼          ▼
   ┌────────┐ ┌──────────┐ ┌────────┐
   │ PAUSED │ │COMPLETED │ │ FAILED │
   └───┬────┘ └──────────┘ └───┬────┘
       │                       │
       │ POST /start           │ POST /recover
       │                       ▼
       │                  ┌───────────┐
       └──────────────────│RECOVERING │
                          └─────┬─────┘
                                │ POST /start
                                ▼
                           ┌─────────┐
                           │ RUNNING │
                           └─────────┘
```

**Transition endpoints:**

| Endpoint | Transition | Request Body |
|----------|-----------|--------------|
| `POST /sessions/:id/start` | PENDING/PAUSED/RECOVERING -> RUNNING | `{ "worker_id": "worker-1" }` |
| `POST /sessions/:id/pause` | RUNNING -> PAUSED | — |
| `POST /sessions/:id/complete` | RUNNING -> COMPLETED | — |
| `POST /sessions/:id/fail` | RUNNING -> FAILED | `{ "error": "Out of memory" }` |
| `POST /sessions/:id/recover` | FAILED -> RECOVERING | — |

---

#### POST /sessions/:id/advance

Advance the session to the next step in the plan.

**Response (200):**
```json
{
  "id": "session-uuid",
  "current_step": 2,
  "plan": [ ... ],
  "status": "RUNNING"
}
```

---

#### PATCH /sessions/:id/state

Merge new key-value pairs into the session state.

**Request:**
```json
{
  "research_complete": true,
  "findings": ["NestJS uses DI", "TypeORM supports migrations"]
}
```

---

#### POST /sessions/:id/tool-calls

Log a tool invocation (idempotent — same `idempotency_key` returns existing record).

**Request:**
```json
{
  "idempotency_key": "search-abc-123",
  "tool_name": "web_search",
  "input": { "query": "NestJS best practices" },
  "step_index": 0
}
```

---

#### PATCH /sessions/tool-calls/:toolCallId/complete

Mark a tool call as completed or failed.

**Request:**
```json
{
  "output": { "results": ["item1", "item2"] },
  "status": "completed"
}
```

---

#### GET /sessions/:id/tool-calls

List all tool calls for a session.

---

### 5.4 Health Checks

Production-ready health probes for load balancers and Kubernetes.

| Endpoint | Checks | Use Case |
|----------|--------|----------|
| `GET /health` | PostgreSQL + Redis | Readiness probe |
| `GET /health/db` | PostgreSQL only | DB-specific monitoring |
| `GET /health/redis` | Redis only | Cache-specific monitoring |

**Response (200 — healthy):**
```json
{
  "status": "ok",
  "info": {
    "postgres": { "status": "up" },
    "redis": { "status": "up" }
  }
}
```

**Response (503 — unhealthy):**
```json
{
  "status": "error",
  "error": {
    "redis": { "status": "down", "message": "Connection refused" }
  }
}
```

---

### 5.5 Metrics

#### GET /metrics

Prometheus-compatible metrics in `text/plain` format. Scrape with Prometheus or Grafana Agent.

Tracked metrics include:
- `http_requests_total` — request count by method, path, status
- `http_request_duration_seconds` — request latency histogram
- Default Node.js metrics (memory, CPU, event loop)

---

### 5.6 Data Sources (Document & Image Ingestion)

Ingest files into a conversation's memory. Documents are parsed, chunked, enriched with keywords/questions, and stored with vector embeddings for semantic retrieval.

#### Supported Formats

| Type | Formats | Endpoint |
|------|---------|----------|
| **Document** | PDF, DOCX, TXT, MD | `POST /conversations/:id/ingest/document` |
| **Code** | JS, TS, Python, Java, Go, Rust, etc. | `POST /conversations/:id/ingest/code` |
| **Spreadsheet** | CSV, XLSX | `POST /conversations/:id/ingest/spreadsheet` |
| **Image (describe)** | PNG, JPG, JPEG, GIF, WebP, BMP | `POST /conversations/:id/ingest/image` |
| **Image (OCR)** | PNG, JPG, JPEG, GIF, WebP, BMP | `POST /conversations/:id/ingest/image/ocr` |
| **Image (full analysis)** | PNG, JPG, JPEG, GIF, WebP, BMP | `POST /conversations/:id/ingest/image/full` |
| **Auto-detect** | All above | `POST /conversations/:id/ingest/auto` |

#### POST /conversations/:id/ingest/document

Ingest a document (PDF, DOCX, TXT, MD). The pipeline:
1. **Parse** — Extract raw text (pdf-parse for PDFs, mammoth for DOCX, UTF-8 for TXT/MD)
2. **Analyze** — Detect structure (headings, tables, code blocks, lists)
3. **Chunk** — Split into semantic chunks (512 tokens, 50 token overlap)
4. **Enrich** — Extract keywords + generate HyDE questions via LLM
5. **Store** — Save as system messages with embeddings for vector search

**Request:** `multipart/form-data` with `file` field

```bash
curl -X POST http://localhost:3000/conversations/{id}/ingest/document \
  -F "file=@document.pdf"
```

**Response (200):**
```json
{
  "success": true,
  "message": "Document ingested successfully",
  "data": {
    "source_type": "document",
    "file_name": "document.pdf",
    "chunks_created": 12,
    "embeddings_stored": 12,
    "metadata": {
      "document_type": "pdf",
      "word_count": 3420,
      "page_count": 5,
      "block_count": 28
    }
  }
}
```

---

#### POST /conversations/:id/ingest/image

Describe an image using a multimodal vision model (llava). Generates a text description of visual content and stores it as a searchable message with embedding.

**Request:** `multipart/form-data` with `file` field

```bash
curl -X POST http://localhost:3000/conversations/{id}/ingest/image \
  -F "file=@screenshot.png"
```

**Response (200):**
```json
{
  "success": true,
  "message": "Image ingested successfully",
  "data": {
    "source_type": "image",
    "file_name": "screenshot.png",
    "chunks_created": 1,
    "embeddings_stored": 1,
    "metadata": {
      "image_format": "png",
      "description_length": 482,
      "vision_model": "llava"
    }
  }
}
```

---

#### POST /conversations/:id/ingest/image/ocr

Extract text from an image using OCR via the vision model. Focuses on accurately reproducing all visible text, preserving layout, and converting tables to markdown format.

**Request:** `multipart/form-data` with `file` field

```bash
curl -X POST http://localhost:3000/conversations/{id}/ingest/image/ocr \
  -F "file=@receipt.jpg"
```

**Response (200):**
```json
{
  "success": true,
  "message": "Image OCR text extracted and ingested successfully",
  "data": {
    "source_type": "image",
    "file_name": "receipt.jpg",
    "chunks_created": 1,
    "embeddings_stored": 1,
    "metadata": {
      "image_format": "jpg",
      "extraction_mode": "ocr",
      "extracted_text_length": 356,
      "vision_model": "llava"
    }
  }
}
```

---

#### POST /conversations/:id/ingest/image/full

Full image analysis — extracts text (OCR) AND describes visual elements in a single pass. Best for images that contain both text and diagrams/charts.

**Request:** `multipart/form-data` with `file` field

```bash
curl -X POST http://localhost:3000/conversations/{id}/ingest/image/full \
  -F "file=@diagram.png"
```

**Response (200):**
```json
{
  "success": true,
  "message": "Image fully analyzed and ingested successfully",
  "data": {
    "source_type": "image",
    "file_name": "diagram.png",
    "chunks_created": 1,
    "embeddings_stored": 1,
    "metadata": {
      "image_format": "png",
      "extraction_mode": "ocr+description",
      "analysis_length": 890,
      "vision_model": "llava"
    }
  }
}
```

---

#### POST /conversations/:id/ingest/auto

Auto-detect file type by extension and route to the appropriate ingestion service.

```bash
curl -X POST http://localhost:3000/conversations/{id}/ingest/auto \
  -F "file=@any-file.pdf"
```

---

#### Image Ingestion Modes Comparison

| Mode | Endpoint | Best For | What It Does |
|------|----------|----------|--------------|
| **Describe** | `/ingest/image` | Photos, diagrams, screenshots | Generates natural language description of visual content |
| **OCR** | `/ingest/image/ocr` | Documents, receipts, scanned text | Extracts text exactly as it appears, preserves layout |
| **Full** | `/ingest/image/full` | Charts with labels, annotated diagrams | Both OCR text extraction AND visual description |

> **Note:** Image ingestion requires the `llava` model. Install it with: `ollama pull llava`

---

#### Document Ingestion Pipeline Diagram

```
File Upload (PDF/DOCX/TXT/MD/Image)
         │
         ▼
  ┌──────────────┐
  │   Parse      │  Extract raw text (pdf-parse / mammoth / UTF-8 / llava OCR)
  └──────┬───────┘
         ▼
  ┌──────────────┐
  │   Analyze    │  Detect headings, tables, code blocks, lists
  └──────┬───────┘
         ▼
  ┌──────────────┐
  │   Chunk      │  Split into 512-token semantic chunks (50 token overlap)
  └──────┬───────┘
         ▼
  ┌──────────────┐
  │   Enrich     │  Extract keywords + generate HyDE questions (LLM)
  └──────┬───────┘
         ▼
  ┌──────────────┐
  │   Embed      │  Generate vector embeddings (nomic-embed-text)
  └──────┬───────┘
         ▼
  ┌──────────────┐
  │   Store      │  Save to PostgreSQL + pgvector + Redis STM
  └──────────────┘
```

---

## 6. Data Flow & Sequence Diagrams

### Adding a Message (Full Flow)

```
Client                  API              TokenCounter    STM (Redis)     PostgreSQL
  │                      │                    │              │               │
  │  POST /conv/:id/msg  │                    │              │               │
  │─────────────────────>│                    │              │               │
  │                      │  countTokens()     │              │               │
  │                      │───────────────────>│              │               │
  │                      │    token_count=9   │              │               │
  │                      │<───────────────────│              │               │
  │                      │                    │              │               │
  │                      │  INSERT message    │              │               │
  │                      │──────────────────────────────────────────────────>│
  │                      │     saved          │              │               │
  │                      │<──────────────────────────────────────────────────│
  │                      │                    │              │               │
  │                      │  increment tokens  │              │               │
  │                      │───────────────────>│              │               │
  │                      │                    │  INCRBY      │               │
  │                      │                    │─────────────>│               │
  │                      │                    │              │               │
  │                      │  store in STM      │              │               │
  │                      │──────────────────────────────────>│               │
  │                      │                    │  RPUSH+LTRIM │               │
  │                      │                    │              │               │
  │  201 Created         │                    │              │               │
  │<─────────────────────│                    │              │               │
```

### Memory Retrieval (Full Flow)

```
Client                  API           TokenCounter    STM      Summary    Embedding
  │                      │                │            │          │           │
  │ GET /memory/:id/ctx  │                │            │          │           │
  │─────────────────────>│                │            │          │           │
  │                      │ allocBudget()  │            │          │           │
  │                      │───────────────>│            │          │           │
  │                      │ {stm:180,      │            │          │           │
  │                      │  sum:90,       │            │          │           │
  │                      │  vec:135}      │            │          │           │
  │                      │<───────────────│            │          │           │
  │                      │                │            │          │           │
  │                      │ ── Promise.all ─────────────────────────────────┐ │
  │                      │ retrieve(180)  │            │          │        │ │
  │                      │────────────────────────────>│          │        │ │
  │                      │ retrieve(90)   │            │          │        │ │
  │                      │───────────────────────────────────────>│        │ │
  │                      │ retrieve(135)  │            │          │        │ │
  │                      │──────────────────────────────────────────────── │>│
  │                      │ <── results ────────────────────────────────────┘ │
  │                      │                │            │          │           │
  │                      │ redistribute   │            │          │           │
  │                      │ surplus tokens │            │          │           │
  │                      │                │            │          │           │
  │  200 { stm, summaries, vector_results, totalTokensUsed } │    │           │
  │<─────────────────────│                │            │          │           │
```

---

## 7. Token Budget System

Mem_RAG uses a fixed token budget (default: 500 tokens) split across tiers:

```
Total Budget: 500 tokens
Safety Buffer: 50 tokens
Effective Budget: 450 tokens
├── STM (40%)        → 180 tokens — recent messages
├── Summary (20%)    → 90 tokens  — compressed history
├── Vector (30%)     → 135 tokens — semantic search results
└── System (10%)     → 45 tokens  — reserved for system prompt
```

### How it works:

1. **Allocate** — budget is split by the ratios above
2. **Retrieve** — each tier fills up to its allocation
3. **Redistribute** — unused budget from STM/Summaries flows to Vector tier
4. **Safety buffer** — 50 tokens reserved to prevent overflow

### When summarization triggers:

When a conversation's total token count exceeds the threshold (default: 500), the system:
1. Identifies un-summarized messages
2. Sends them to Ollama (llama3.1) for structured summarization
3. Saves the summary (intent, decisions, open tasks, context notes)
4. Clears the Redis token count cache

### Configuration:

| Variable | Default | Description |
|----------|---------|-------------|
| `TOKEN_THRESHOLD` | 500 | Triggers summarization |
| `TOKEN_SAFETY_BUFFER` | 50 | Reserved margin |
| STM ratio | 40% | Recent message budget share |
| Summary ratio | 20% | Summary budget share |
| Vector ratio | 30% | Semantic search budget share |
| System ratio | 10% | System prompt reservation |

---

## 8. Agent Session Lifecycle

### State Machine

Sessions follow a strict state machine. Invalid transitions return `409 Conflict`.

**Valid transitions:**

| From | To | Via |
|------|----|-----|
| PENDING | RUNNING | `/start` |
| RUNNING | PAUSED | `/pause` |
| RUNNING | COMPLETED | `/complete` |
| RUNNING | FAILED | `/fail` |
| PAUSED | RUNNING | `/start` |
| FAILED | RECOVERING | `/recover` |
| RECOVERING | RUNNING | `/start` |

### Concurrency Control

- **Optimistic locking**: TypeORM `@VersionColumn` prevents concurrent writes to the same session
- **Distributed locking**: Redis `SET NX EX` ensures only one worker processes a session at a time
- **Worker heartbeat**: Workers ping Redis every 15 seconds; stale locks auto-expire

### Tool Call Idempotency

Tool calls use an `idempotency_key`. If a worker retries a tool call (e.g., after crash recovery), the same key returns the existing record instead of creating a duplicate.

---

## 9. Project Structure

```
src/
├── app.module.ts                    # Root module — imports all feature modules
├── main.ts                          # Bootstrap, Swagger, global pipes
│
├── config/                          # Configuration loaders
│   ├── app.config.ts
│   ├── database.config.ts
│   ├── redis.config.ts
│   ├── ollama.config.ts
│   ├── router.config.ts
│   └── memory.config.ts
│
├── common/                          # Shared utilities
│   ├── constants/
│   │   ├── redis-keys.ts            # Redis key patterns & TTLs
│   │   └── tokens.ts                # Token budget defaults & ratios
│   ├── entities/
│   │   └── base.entity.ts           # id, created_at, updated_at, deleted_at
│   ├── exceptions/
│   │   └── memory.exception.ts      # MemoryStorage, MemoryRetrieval, TokenOverflow
│   ├── interfaces/
│   │   ├── message.interface.ts     # IMessage
│   │   ├── memory-tier.interface.ts # IMemoryTierProvider, IMemoryResult
│   │   └── token-budget.interface.ts# ITokenBudget, ITokenAllocation
│   └── utils/
│       └── retry.util.ts            # Exponential backoff helper
│
├── database/                        # TypeORM setup
│   ├── database.module.ts
│   ├── data-source.ts               # CLI data source for migrations
│   ├── entities/
│   │   ├── conversation.entity.ts
│   │   ├── message.entity.ts
│   │   ├── embedding.entity.ts
│   │   ├── summary.entity.ts
│   │   ├── agent-session.entity.ts
│   │   └── tool-call-log.entity.ts
│   └── migrations/
│
├── redis/                           # Global Redis client
│   └── redis.module.ts
│
├── conversation/                    # Module 1: CRUD
│   ├── conversation.module.ts
│   ├── conversation.controller.ts
│   ├── conversation.service.ts
│   └── dto/
│
├── token-counter/                   # Module 2: Tiktoken
│   ├── token-counter.module.ts
│   └── token-counter.service.ts
│
├── stm/                             # Module 3: Short-Term Memory
│   ├── stm.module.ts
│   └── stm.service.ts
│
├── embedding/                       # Module 4: Vector Embeddings
│   ├── embedding.module.ts
│   └── embedding.service.ts
│
├── summarization/                   # Module 5: Conversation Summaries
│   ├── summarization.module.ts
│   └── summarization.service.ts
│
├── memory/                          # Module 6: Retrieval Engine
│   ├── memory.module.ts
│   ├── memory-retrieval.service.ts
│   └── memory.controller.ts
│
├── agent-session/                   # Module 7: Session Orchestration
│   ├── agent-session.module.ts
│   ├── agent-session.service.ts
│   ├── agent-session.controller.ts
│   └── dto/
│
├── health/                          # Module 8: Health Checks
│   ├── health.module.ts
│   ├── health.controller.ts
│   └── redis-health.indicator.ts
│
└── observability/                   # Logging, Metrics, Middleware
    ├── observability.module.ts
    ├── logger.service.ts
    ├── metrics.service.ts
    ├── metrics.controller.ts
    ├── middleware/
    │   └── request-id.middleware.ts
    └── interceptors/
        ├── logging.interceptor.ts
        └── metrics.interceptor.ts
```

---

## 10. Common Scripts

| Command | Description |
|---------|-------------|
| `npm run start:dev` | Start with hot-reload (development) |
| `npm run start:localhost` | Start with hot-reload (local env) |
| `npm run start:prod` | Start production build |
| `npm run build` | Compile TypeScript |
| `npm run lint` | Run ESLint with auto-fix |
| `npm run format` | Run Prettier |
| `npm run test` | Run unit tests |
| `npm run test:cov` | Run tests with coverage |
| `npm run test:e2e` | Run end-to-end tests |
| `npm run migration:generate -- src/database/migrations/<name>` | Generate migration from entity changes |
| `npm run migration:up:dev` | Run pending migrations |
| `npm run migration:down:dev` | Revert last migration |
| `npm run migration:show:dev` | Show migration status |

---

## 11. Troubleshooting

### Migration error: Cannot find data-source.js

```
Error: Unable to open file: "dist/database/data-source.js"
```

**Fix:** The `typeorm` script runs `nest build` first. Ensure `src/database/data-source.ts` exists and exports a `DataSource`. Then run:
```bash
npm run build
npm run migration:up:dev
```

### Redis connection refused

```
Error: connect ECONNREFUSED 127.0.0.1:6379
```

**Fix:** Ensure Redis is running:
```bash
redis-server         # or
docker run -p 6379:6379 redis:7-alpine
```

### pgvector extension not found

```
error: type "vector" does not exist
```

**Fix:** Enable the extension in your database:
```sql
CREATE EXTENSION IF NOT EXISTS vector;
```

### Token count mismatch

If token counts in Redis drift from the database, the cache self-heals on next access (TTL: 10 minutes). To force a reset:
```bash
redis-cli DEL "mem:tokens:<conversation-id>"
```

### Ollama connection refused

```
ECONNREFUSED — Cannot connect to Ollama at http://localhost:11434
```

**Fix:** Ensure Ollama is running: `ollama serve`. Verify with: `curl http://localhost:11434/api/tags`

---

*Generated for Mem_RAG(Tiered Memory) v0.0.1 — Last updated: March 2026*

---
---
# Deep Technical Dive In
---
---
# Mem_RAG — Technical Deep Dive

A beginner-friendly explanation of every technology, pattern, and concept used in this project. After reading this, you will understand **what** each piece does, **why** we need it, and **how** it works under the hood.

---

## Table of Contents

1. [The Core Problem: Why Do We Need This?](#1-the-core-problem)
2. [Redis — The Fast Memory Cache](#2-redis)
3. [Short-Term Memory (STM) — The Sliding Window](#3-short-term-memory-stm)
4. [Token Counting — Why Tokens Matter](#4-token-counting)
5. [Vectors & Embeddings — Teaching Computers to Understand Meaning](#5-vectors--embeddings)
6. [pgvector — Similarity Search in PostgreSQL](#6-pgvector)
7. [Summarization — Compressing Conversations](#7-summarization)
8. [The Memory Retrieval Engine — Putting It All Together](#8-the-memory-retrieval-engine)
9. [Token Budget System — Fitting Context Into a Window](#9-token-budget-system)
10. [Agent Sessions & State Machines](#10-agent-sessions--state-machines)
11. [Distributed Locking — Preventing Conflicts](#11-distributed-locking)
12. [Optimistic Locking — Safe Concurrent Updates](#12-optimistic-locking)
13. [Idempotency — Safe Retries](#13-idempotency)
14. [BullMQ — Background Job Processing](#14-bullmq)
15. [TypeORM & Migrations — Managing the Database](#15-typeorm--migrations)
16. [Observability — Logging, Metrics, Health](#16-observability)
17. [Complete Data Flow Walkthrough](#17-complete-data-flow-walkthrough)
18. [Glossary](#18-glossary)

---

## 1. The Core Problem

### Why does this project exist?

AI language models (GPT-4, Claude, etc.) have a **context window** — a fixed amount of text they can "see" at once. Think of it like the model's short-term memory.

```
┌───────────────────────────────────────────────────────┐
│                  Context Window (128K tokens)         │
│                                                       │
│  System Prompt + Conversation History + New Message   │
│                                                       │
│  If this overflows... the model loses older context   │
└───────────────────────────────────────────────────────┘
```

**Problem:** A 500-message conversation might use 50,000+ tokens. If you send all of it, you waste money and risk hitting the limit. If you truncate it, the model "forgets" important earlier context.

**Solution:** Mem_RAG implements **tiered memory** — like how your brain works:

| Human Memory | Mem_RAG Equivalent | Storage |
|-------------|-------------------|---------|
| What you just heard (seconds ago) | **Short-Term Memory (STM)** | Redis |
| Notes you wrote down | **Summaries** | PostgreSQL |
| Long-term recall ("I remember something about...") | **Vector Embeddings** | PostgreSQL + pgvector |

The system intelligently decides what to remember, what to compress, and what to search for — all within the token budget.

---

## 2. Redis

### What is Redis?

Redis is an **in-memory database** — it stores data in RAM instead of on disk. This makes it extremely fast (microseconds per operation) but the data is temporary (it can expire or be lost on restart).

### Why do we use it?

| Use Case | Why Redis? | Alternative Without Redis |
|----------|-----------|--------------------------|
| STM (recent messages) | Instant access, auto-expiration | Database query every time (10x slower) |
| Token count cache | Avoid recounting tokens on every request | Recalculate from all messages (expensive) |
| Session locks | Atomic, auto-expiring locks | Database locks (heavier, no auto-expiry) |
| Worker heartbeats | 15-second TTL for liveness detection | Polling a database table (wasteful) |
| Idempotency keys | Quick duplicate detection | Database unique constraint (slower) |

### How Redis works under the hood

```
Your Application                     Redis Server (in RAM)
      │                                      │
      │  SET "mem:tokens:abc" "156"          │
      │─────────────────────────────────────>│  ← Stores in hash table in RAM
      │                    "OK"              │
      │<─────────────────────────────────────│
      │                                      │
      │  GET "mem:tokens:abc"                │
      │─────────────────────────────────────>│  ← O(1) lookup, ~0.1ms
      │                   "156"              │
      │<─────────────────────────────────────│
      │                                      │
      │  After 600 seconds (TTL)...          │
      │                                      │
      │  GET "mem:tokens:abc"                │
      │─────────────────────────────────────>│  ← Key expired, auto-deleted
      │                   null               │
      │<─────────────────────────────────────│
```

### Redis data types we use

| Type | Command | What We Use It For |
|------|---------|-------------------|
| **String** | `SET`, `GET`, `INCRBY` | Token counts, locks, heartbeats |
| **List** | `RPUSH`, `LTRIM`, `LRANGE` | STM sliding window |

### Key patterns in our code

All Redis keys follow the pattern `mem:<module>:<id>`:

```
mem:stm:<conversationId>          → List of last 10 messages
mem:tokens:<conversationId>       → Total token count (expires in 10 min)
mem:session:lock:<sessionId>      → Worker ID holding the lock (30s TTL)
mem:worker:heartbeat:<workerId>   → Timestamp (15s TTL)
mem:idempotency:<key>             → Tool call dedup (24h TTL)
```

### How our code connects to Redis

```typescript
// src/redis/redis.module.ts — Creates a single shared connection
@Global()  // Available to ALL modules without importing
@Module({
  providers: [{
    provide: REDIS_CLIENT,
    useFactory: (configService) => {
      return new Redis({
        host: 'localhost',
        port: 6379,
        maxRetriesPerRequest: 3,
        retryStrategy: (times) => Math.min(times * 200, 3000),
        // ↑ If connection drops: retry after 200ms, 400ms, 600ms... max 3s
      });
    },
  }],
})
```

Any service that needs Redis just injects it:

```typescript
constructor(
  @Inject(REDIS_CLIENT) private readonly redis: Redis,
) {}
```

---

## 3. Short-Term Memory (STM)

### What is STM?

STM is a **sliding window** of the N most recent messages in a conversation (default: 10). It lives in Redis for instant access.

### Why a sliding window?

The most relevant context is almost always the last few messages. If someone asks "Can you fix that?", "that" refers to something said 1-2 messages ago, not 50 messages ago.

### How the sliding window works

```
Window size = 4 messages

After message 1:  [msg1]
After message 2:  [msg1, msg2]
After message 3:  [msg1, msg2, msg3]
After message 4:  [msg1, msg2, msg3, msg4]        ← Window full
After message 5:  [msg2, msg3, msg4, msg5]        ← msg1 pushed out
After message 6:  [msg3, msg4, msg5, msg6]        ← msg2 pushed out
```

### How it works in Redis (the actual commands)

When we store a new message:

```
Step 1: RPUSH mem:stm:conv-123 '{"role":"user","content":"Hello",...}'
         ↑ Append to the right end of the list

Step 2: LTRIM mem:stm:conv-123 -10 -1
         ↑ Keep only the last 10 items (negative index = from the end)
         ↑ This is what makes it a "sliding window" — old messages drop off

Step 3: EXPIRE mem:stm:conv-123 86400
         ↑ Auto-delete after 24 hours of inactivity
```

All three commands run in a **pipeline** (sent as a batch), so it's a single network round-trip:

```typescript
// src/stm/stm.service.ts
async store(conversationId: string, message: IMessage): Promise<void> {
  const key = REDIS_KEYS.STM_MESSAGES(conversationId);  // "mem:stm:conv-123"
  const serialized = JSON.stringify(message);

  const pipeline = this.redis.pipeline();   // Batch of commands
  pipeline.rpush(key, serialized);          // Add to end
  pipeline.ltrim(key, -this.windowSize, -1); // Keep last N
  pipeline.expire(key, this.ttlSeconds);    // Refresh TTL
  await pipeline.exec();                    // Send all at once
}
```

### How retrieval works

When the memory engine needs recent messages:

```
LRANGE mem:stm:conv-123 0 -1
↑ Get ALL items in the list (0 to end)
↑ Returns: [msg7, msg8, msg9, msg10]  (chronological order)
```

Then we walk **newest-to-oldest** and collect messages until the token budget runs out:

```typescript
// Walk backwards (newest first)
for (let i = messages.length - 1; i >= 0; i--) {
  const msg = messages[i];
  if (msg.token_count > remainingBudget) break;  // Can't fit, stop
  results.push(msg);
  remainingBudget -= msg.token_count;
}
return results.reverse(); // Back to chronological order for the LLM
```

### Why newest-first then reverse?

The AI model reads messages top-to-bottom. We want:
1. **Selection priority**: newest messages are most relevant, so pick those first
2. **Display order**: but show them chronologically so the conversation makes sense

---

## 4. Token Counting

### What is a token?

A **token** is the smallest unit of text that an AI model processes. It's NOT a word — it's a piece of a word.

```
"Hello, how are you?"

Tokens: ["Hello", ",", " how", " are", " you", "?"]
         = 6 tokens (not 5 words!)

"authentication"

Tokens: ["auth", "entic", "ation"]
         = 3 tokens (one word = multiple tokens)
```

### Why do we count tokens?

1. **Limits**: Context windows are measured in tokens (e.g., 128K tokens)
2. **Budgeting**: We need to know exactly how much space each message takes
3. **Cost tracking**: Even with free local models, token counts help optimize performance

### How tiktoken works

We use **tiktoken** — a well-established tokenizer — for consistent and accurate token counting across all models.

```typescript
// src/token-counter/token-counter.service.ts
import { encoding_for_model } from 'tiktoken';

this.encoder = encoding_for_model('gpt-4o');  // Load GPT-4o's tokenizer

countTokens(text: string): number {
  return this.encoder.encode(text).length;
  // "Hello world" → [9906, 1917] → length 2
}
```

### Under the hood: BPE (Byte Pair Encoding)

Tiktoken uses an algorithm called **BPE** (Byte Pair Encoding):

```
Step 1: Start with individual characters
  "lower" → ['l', 'o', 'w', 'e', 'r']

Step 2: Find most frequent pair and merge it
  'l' + 'o' → 'lo'    (very common pair)
  ['lo', 'w', 'e', 'r']

Step 3: Repeat
  'e' + 'r' → 'er'    (very common pair)
  ['lo', 'w', 'er']

Step 4: Repeat
  'low' → 'low'       (common word piece)
  ['low', 'er']

Final: "lower" = 2 tokens
```

OpenAI pre-trained these merge rules on billions of texts. Common words like "the" = 1 token. Rare words like "pneumonoultramicroscopicsilicovolcanoconiosis" = many tokens.

### Token caching in Redis

Counting tokens is fast (~1ms), but we also cache the **total token count per conversation** in Redis to avoid summing all messages on every request:

```
When a message is added:
  INCRBY "mem:tokens:conv-123" 42    ← Add 42 tokens to the running total
  EXPIRE "mem:tokens:conv-123" 600   ← Cache valid for 10 minutes

When checking if summarization is needed:
  GET "mem:tokens:conv-123"          ← Returns "1847"
  Is 1847 >= 500 (threshold)?        ← Yes, summarize now
```

---

## 5. Vectors & Embeddings

### What is an embedding?

An **embedding** is a list of numbers (a vector) that represents the **meaning** of a text. Similar meanings produce similar numbers.

```
"The cat sat on the mat"     → [0.12, -0.45, 0.78, 0.33, ...]  (768 numbers)
"A kitten rested on a rug"   → [0.11, -0.44, 0.77, 0.34, ...]  (very similar!)
"Stock market crashed today"  → [0.89, 0.23, -0.56, 0.12, ...]  (very different)
```

### Why 768 numbers?

Ollama's `nomic-embed-text` model maps text into a 768-dimensional space. Each dimension captures some aspect of meaning (topic, sentiment, formality, etc.). More dimensions = more nuance.

Think of it like coordinates:
- **2D**: You can place a city on a map (latitude, longitude)
- **768D**: You can place a sentence in "meaning space" with high precision

### How embeddings enable "memory recall"

When the agent needs to remember something:

```
User asks: "What did we decide about the database?"

Step 1: Convert the question to a vector
  "What did we decide about the database?" → [0.34, 0.67, ...]

Step 2: Find stored messages with similar vectors
  Message from 3 days ago: "We decided to use PostgreSQL with pgvector"
  → Vector: [0.33, 0.66, ...]
  → Distance: 0.05 (very close! = very similar meaning)

  Message from 2 days ago: "The weather is nice today"
  → Vector: [0.89, -0.12, ...]
  → Distance: 0.95 (far away = unrelated)

Step 3: Return the closest matches
  → "We decided to use PostgreSQL with pgvector" (most relevant)
```

### How we generate embeddings

```typescript
// src/embedding/embedding.service.ts
async generateEmbedding(text: string): Promise<number[]> {
  const response = await axios.post(
    `${this.ollamaBaseUrl}/api/embed`,
    { model: this.embeddingModel, input: text },  // Ollama's embedding API
  );
  return response.data.embeddings[0];              // Returns array of 768 numbers
}
```

This calls Ollama's local API:
```
POST http://localhost:11434/api/embed
{
  "model": "nomic-embed-text",
  "input": "We decided to use PostgreSQL"
}

Response:
{
  "embeddings": [[0.0023, -0.009, 0.0156, ...]]   ← 768 floats
}
```

---

## 6. pgvector

### What is pgvector?

**pgvector** is a PostgreSQL extension that adds a new data type (`vector`) and operators for similarity search. Without it, PostgreSQL doesn't know how to store or compare vectors.

### Why not just use a regular array?

```sql
-- Without pgvector: stored as double precision[] (regular array)
-- No similarity operators, no indexing, no search capability
SELECT * FROM embeddings ORDER BY ???;  -- Can't search by similarity!

-- With pgvector: stored as vector(768)
-- Has similarity operators and can be indexed for fast search
SELECT * FROM embeddings ORDER BY vector <=> '[0.1, 0.2, ...]'::vector;
-- ↑ Returns rows ordered by cosine distance (most similar first)
```

### The `<=>` operator — Cosine Distance

pgvector provides three distance operators:

| Operator | Name | What It Measures |
|----------|------|-----------------|
| `<=>` | Cosine distance | Angle between vectors (we use this) |
| `<->` | L2 distance | Straight-line distance |
| `<#>` | Inner product | Dot product (negative) |

We use **cosine distance** because it measures the *direction* of meaning, not the *magnitude*. This means short sentences and long sentences about the same topic will be close together.

```
Cosine Similarity:
  1.0 = identical meaning
  0.0 = completely unrelated
 -1.0 = opposite meaning

Cosine Distance = 1 - Cosine Similarity:
  0.0 = identical (best match)
  1.0 = unrelated
  2.0 = opposite
```

### How our similarity search query works

```sql
-- src/embedding/embedding.service.ts → retrieve()
SELECT
  e.id AS embedding_id,
  m.id AS message_id,
  m.content,
  m.token_count,
  m.role,
  m.created_at,
  (e.vector <=> $1::vector) AS distance    -- Cosine distance
FROM embeddings e
JOIN messages m ON m.id = e.message_id      -- Link to actual message
WHERE m.conversation_id = $2                -- Only this conversation
  AND m.deleted_at IS NULL                  -- Skip soft-deleted
ORDER BY distance ASC                       -- Closest first
LIMIT 20                                   -- Top 20 candidates
```

Breaking it down:

1. **`$1::vector`** — The query text's embedding, cast to pgvector type
2. **`e.vector <=> $1::vector`** — Compute cosine distance between each stored vector and the query
3. **`ORDER BY distance ASC`** — Smallest distance = most similar
4. **`LIMIT 20`** — Get top 20 candidates (we'll filter by token budget after)

### The migration that fixed our bug

Initially, TypeORM created the column as `double precision[]` (regular PostgreSQL array). The `<=>` operator only works on `vector` type, so we fixed it:

```sql
-- Migration: fix-vector-column
ALTER TABLE "embeddings" DROP COLUMN IF EXISTS "vector";
ALTER TABLE "embeddings" ADD COLUMN "vector" vector(768);
-- Now <=> works correctly with nomic-embed-text (768 dimensions)!
```

---

## 7. Summarization

### What is summarization?

When a conversation gets too long (exceeds the token threshold), we compress the older messages into a short, structured summary.

### Before vs After

```
BEFORE (500 tokens of raw messages):
  [user]: I want to build a REST API
  [assistant]: Sure! What framework would you like?
  [user]: Let's use NestJS with TypeORM
  [assistant]: Great choice. Should we add Redis?
  [user]: Yes, for caching
  [assistant]: I'll set up the project structure...
  [user]: Also add health checks
  [assistant]: Done. Here's the structure...

AFTER (80 tokens summary):
  {
    "intent": "User wants to build a REST API with specific tech stack",
    "decisions": ["Use NestJS + TypeORM", "Add Redis for caching"],
    "open_tasks": ["Implement health checks"],
    "context_notes": ["User prefers structured project setup"],
    "content": "The user is building a REST API using NestJS and TypeORM
               with Redis caching. Health checks are planned."
  }
```

**Result:** 500 tokens → 80 tokens (84% compression!) while keeping all the important information.

### How summarization is triggered

```
User sends a message
  ↓
Token count for conversation is incremented in Redis
  INCRBY "mem:tokens:conv-123" 45    → Total: 4050
  ↓
Someone calls POST /memory/:conversationId/summarize
  ↓
Is 4050 >= 500 (threshold)?  → YES
  ↓
Find all messages NOT yet summarized (after the last summary's to_message_id)
  ↓
Send to Ollama (llama3.1) with this prompt:
  "You are a conversation summarizer. Given these messages,
   produce a structured JSON summary with intent, decisions,
   open_tasks, context_notes, and content."
  ↓
Parse the JSON response
  ↓
Save to summaries table:
  conversation_id, intent, decisions, open_tasks, context_notes,
  content, token_count, from_message_id, to_message_id
  ↓
Invalidate token count cache (Redis DEL)
  ↓
Done. Next retrieval will use the summary instead of raw messages.
```

### The summarization prompt

```typescript
const SUMMARIZATION_PROMPT = `You are a conversation summarizer...
Given a block of conversation messages, produce a structured JSON summary:

- "intent": User's primary goal
- "decisions": Key decisions made (array)
- "open_tasks": Pending/unresolved tasks (array)
- "context_notes": Important details to remember (array)
- "content": 2-4 sentence prose summary

Respond ONLY with valid JSON.`;
```

We use `response_format: { type: 'json_object' }` to force GPT to output valid JSON every time.

### Window-based summarization

Each summary tracks which messages it covers:

```
Summary 1: from_message_id=msg-001, to_message_id=msg-050
Summary 2: from_message_id=msg-051, to_message_id=msg-120
Summary 3: from_message_id=msg-121, to_message_id=msg-200
```

When we need a new summary, we only process messages **after** the last summary's `to_message_id`. This avoids re-summarizing already summarized messages.

---

## 8. The Memory Retrieval Engine

### What does it do?

The retrieval engine is the **brain** of Mem_RAG. It takes a conversation ID and an optional search query, then assembles the best possible context from all three memory tiers — all within a token budget.

### The retrieval flow (step by step)

```
Input: conversationId = "conv-123", query = "database schema decision"

Step 1: Allocate token budget
  Total budget: 450 tokens (500 - 50 safety buffer)
  ├── STM:     180 tokens (40%)
  ├── Summary:  90 tokens (20%)
  ├── Vector:  135 tokens (30%)
  └── System:   45 tokens (10%, reserved)

Step 2: Retrieve from all three tiers IN PARALLEL
  ┌─────────────────────────────────────────────────────┐
  │                  Promise.all([                       │
  │    stmService.retrieve(conv-123, "", 180),          │
  │    summarizationService.retrieve(conv-123, "", 90), │
  │    embeddingService.retrieve(conv-123, query, 135), │
  │  ])                                                  │
  └─────────────────────────────────────────────────────┘
  ↓ parallel ↓                    ↓ parallel ↓

  STM returns:           Summary returns:      Vector returns:
  3 messages (450 tok)   1 summary (200 tok)   2 matches (380 tok)

Step 3: Calculate surplus
  STM:     used 100 / budget 180 → surplus 80
  Summary: used 60 / budget 90   → surplus 30
  Vector:  used 80 / budget 135  → surplus 55
  Total surplus: 165 tokens unused

Step 4: Redistribute surplus to vectors (most likely to have extra relevant content)
  Re-query vectors with expanded budget: 80 + 165 = 245 tokens
  → Vector now returns: 5 matches (200 tok)

Step 5: Assemble final context
  {
    stm: [3 recent messages],            // 100 tokens
    summaries: [1 compressed summary],    // 60 tokens
    vector_results: [5 semantic matches], // 200 tokens
    totalTokensUsed: 360                  // Well within 450 budget
  }
```

### Why parallel retrieval?

The three tiers are **independent** — STM reads from Redis, summaries read from PostgreSQL, vectors call Ollama then query PostgreSQL. Running them in parallel cuts the latency from ~900ms to ~350ms:

```
Sequential:  STM(100ms) → Summary(200ms) → Vector(600ms) = 900ms
Parallel:    STM(100ms) ─┐
             Summary(200ms) ─┤ = 600ms (limited by slowest)
             Vector(600ms) ──┘
```

### The formatted output

For the AI agent, we format everything as a markdown string:

```markdown
## Previous Context
The user is building a REST API with NestJS and TypeORM...

## Relevant Past Messages
[user] We decided to use PostgreSQL with pgvector for similarity search
[assistant] Good choice. pgvector supports cosine distance operators...

## Recent Conversation
[user] Can you explain how the token budget works?
[assistant] The budget is split across three tiers...
```

This gets injected directly into the LLM's system prompt or conversation history.

---

## 9. Token Budget System

### What is a token budget?

A fixed number of tokens that defines **how much context** the AI agent can receive. We split this budget across memory tiers so each gets a fair share.

### Default budget allocation

```
Total threshold: 500 tokens
Safety buffer:    50 tokens (reserved to prevent overflow)
Effective budget: 450 tokens

Distribution:
┌────────────────────────────────────────────────┐
│  STM (40%)   │ Summary (20%) │ Vector (30%)    │ System │
│  180 tokens  │  90 tokens    │ 135 tokens      │  45    │
├──────────────┴───────────────┴─────────────────┴────────┤
│              Total: 450 tokens                          │
└─────────────────────────────────────────────────────────┘
```

### Why these ratios?

| Tier | Ratio | Reasoning |
|------|-------|-----------|
| **STM** | 40% | Recent messages are most important — they contain the current conversation flow |
| **Vector** | 30% | Semantic search finds the most relevant past context |
| **Summary** | 20% | Compressed history provides broad context |
| **System** | 10% | Reserved for the system prompt ("You are a helpful assistant...") |

### Surplus redistribution

If STM only has 3 messages (450 tokens out of 1520), the unused 1070 tokens are redistributed to the vector tier, which can fetch more semantic search results. This ensures we never waste budget.

```typescript
// src/memory/memory-retrieval.service.ts
const surplus = stmRemaining + summaryRemaining + vectorRemaining;

if (surplus > 50) {
  // Give surplus to vectors (most likely to have extra relevant content)
  const extraVectors = await this.embeddingService.retrieve(
    conversationId, query, vectorUsed + surplus,
  );
}
```

---

## 10. Agent Sessions & State Machines

### What is an agent session?

A session tracks a **multi-step AI agent workflow**. For example:

```
Session: "Research and implement caching"
Plan:
  Step 0: Research NestJS caching options
  Step 1: Write the caching service
  Step 2: Run tests
  Step 3: Deploy to staging
```

### What is a state machine?

A **state machine** is a pattern where an object can only be in one "state" at a time, and can only move to specific other states via defined transitions.

```
Real-world example: A traffic light

  🔴 RED  →  🟢 GREEN  →  🟡 YELLOW  →  🔴 RED

  You can't go RED → YELLOW (that's not a valid transition)
```

### Our session state machine

```
   PENDING ──────→ RUNNING ──────→ COMPLETED
                   │    ↑
                   │    │ start
                   ↓    │
                  PAUSED
                   │
                   │ (can also start → RUNNING)
                   │
   RUNNING ──────→ FAILED ──────→ RECOVERING ──────→ RUNNING
                                                      ↑
                                                      │ start
```

### How it's enforced in code

```typescript
// src/agent-session/agent-session.service.ts
const VALID_TRANSITIONS = {
  PENDING:    [RUNNING, FAILED],
  RUNNING:    [PAUSED, COMPLETED, FAILED],
  PAUSED:     [RUNNING, FAILED],
  COMPLETED:  [],              // Terminal state — no transitions out
  FAILED:     [RECOVERING],
  RECOVERING: [RUNNING, FAILED],
};

async transition(id, targetStatus) {
  const session = await this.findOne(id);
  const allowed = VALID_TRANSITIONS[session.status];

  if (!allowed.includes(targetStatus)) {
    throw new SessionStateException(
      `Cannot transition from ${session.status} to ${targetStatus}`
    );
    // Returns 409 Conflict to the API caller
  }

  session.status = targetStatus;
  return this.sessionRepo.save(session);
}
```

If you try `PENDING → COMPLETED`, you get an error because a session must go through `RUNNING` first. This prevents invalid states and ensures the workflow is followed.

---

## 11. Distributed Locking

### The problem

Imagine two workers try to process the same session simultaneously:

```
Worker A: Read session → status = PENDING
Worker B: Read session → status = PENDING
Worker A: Update to RUNNING (worker_id = A)
Worker B: Update to RUNNING (worker_id = B)  ← Overwrites A!
```

Now both workers think they own the session. Chaos.

### The solution: Redis `SET NX EX`

```typescript
// src/agent-session/agent-session.service.ts
async acquireLock(sessionId: string, workerId: string): Promise<boolean> {
  const result = await this.redis.set(
    `mem:session:lock:${sessionId}`,  // Key
    workerId,                          // Value (who holds it)
    'EX', 30,                          // Expires in 30 seconds
    'NX',                              // Only set if key does NOT exist
  );
  return result === 'OK';  // true = you got the lock, false = someone else has it
}
```

Breaking down `SET key value EX 30 NX`:

| Flag | Meaning |
|------|---------|
| `EX 30` | Auto-expire after 30 seconds (prevents deadlocks if a worker crashes) |
| `NX` | **Only set if the key doesn't exist** (atomic — no race conditions) |

```
Worker A: SET lock NX → "OK"    (got the lock!)
Worker B: SET lock NX → null    (lock taken, try later)

After 30 seconds: lock auto-expires
Worker B: SET lock NX → "OK"    (now B can proceed)
```

### Worker heartbeats

Workers ping Redis every 15 seconds to prove they're alive:

```typescript
async sendHeartbeat(workerId: string): Promise<void> {
  await this.redis.set(
    `mem:worker:heartbeat:${workerId}`,
    Date.now().toString(),
    'EX', 15,  // Expires in 15 seconds
  );
}

async isWorkerAlive(workerId: string): Promise<boolean> {
  return (await this.redis.exists(`mem:worker:heartbeat:${workerId}`)) === 1;
}
```

If a worker stops sending heartbeats (crashed), the key expires and the system knows it's dead.

---

## 12. Optimistic Locking

### What is it?

**Optimistic locking** assumes conflicts are rare. Instead of locking before reading (pessimistic), it checks for conflicts when writing.

### How it works

TypeORM's `@VersionColumn` adds a version number to each row:

```
Read:   session.version = 3
Modify: session.status = 'RUNNING'
Save:   UPDATE sessions SET status='RUNNING' WHERE id='abc' AND version=3
        → If version is still 3, success! Set version = 4
        → If version changed (someone else updated), FAIL with error
```

```typescript
// In the entity
@VersionColumn()
version: number;

// In the service
try {
  return await this.sessionRepo.save(session);
} catch (error) {
  if (error.name === 'OptimisticLockVersionMismatchError') {
    throw new OptimisticLockException(id);
    // Returns 409 Conflict — caller should retry
  }
}
```

### Optimistic vs Distributed Locking

| Feature | Optimistic Locking | Distributed Locking (Redis) |
|---------|-------------------|---------------------------|
| Where | PostgreSQL (version column) | Redis (SET NX) |
| When | On every save | When claiming exclusive work |
| Speed | Faster (no extra calls) | Slightly slower (Redis round-trip) |
| Purpose | Prevent data corruption | Prevent duplicate processing |

We use **both** — optimistic locking catches accidental concurrent saves, while distributed locking ensures only one worker processes a session.

---

## 13. Idempotency

### What does idempotent mean?

An operation is **idempotent** if doing it multiple times has the same effect as doing it once.

```
Idempotent:     SET x = 5     (do it 10 times, x is still 5)
Not idempotent: x = x + 1    (do it 10 times, x is 10 higher)
```

### Why do we need it?

If a worker crashes after logging a tool call but before acknowledging it, the system retries. Without idempotency, we'd get duplicate tool calls:

```
Worker: Log tool call "search-001"  → Saved!
Worker: *crashes before ACK*
Worker: *restarts, retries*
Worker: Log tool call "search-001"  → Duplicate! (without idempotency)
```

### How we implement it

Each tool call has a unique `idempotency_key`. If the key already exists, we return the existing record instead of creating a new one:

```typescript
// src/agent-session/agent-session.service.ts
async logToolCall(sessionId: string, dto: LogToolCallDto): Promise<ToolCallLog> {
  // Check if this exact tool call was already logged
  const existing = await this.toolCallRepo.findOne({
    where: { idempotency_key: dto.idempotency_key },
  });
  if (existing) return existing;  // Return existing — no duplicate!

  // First time — create new record
  const toolCall = this.toolCallRepo.create({ ... });
  return this.toolCallRepo.save(toolCall);
}
```

---

## 14. BullMQ

### What is BullMQ?

**BullMQ** is a job queue built on Redis. It lets you process tasks asynchronously in the background instead of making the user wait.

### How job queues work

```
Without a queue (synchronous):
  User sends message → Generate embedding (600ms) → Respond to user
  Total: 600ms (user waits)

With a queue (asynchronous):
  User sends message → Add "generate embedding" to queue → Respond to user
  Total: 10ms (user gets instant response)

  Meanwhile, in the background:
  Queue worker picks up the job → Generate embedding (600ms) → Done
```

### How BullMQ uses Redis

```
Producer                     Redis                      Consumer (Worker)
   │                           │                            │
   │  LPUSH queue job-data     │                            │
   │─────────────────────────>│                            │
   │                           │                            │
   │                           │  BRPOP queue (blocking)    │
   │                           │<───────────────────────────│
   │                           │  → returns job-data        │
   │                           │───────────────────────────>│
   │                           │                            │
   │                           │           Process job...   │
   │                           │                            │
```

### In our project

BullMQ is installed (`@nestjs/bullmq`, `bullmq` packages) and ready for use. It can be activated for:
- Background embedding generation (instead of blocking the API response)
- Scheduled summarization checks
- Batch processing of messages

Currently, operations run synchronously, but the infrastructure is in place for scaling.

---

## 15. TypeORM & Migrations

### What is TypeORM?

**TypeORM** is an Object-Relational Mapper. It lets you define database tables as TypeScript classes and interact with them using JavaScript instead of writing SQL.

```typescript
// This TypeScript class...
@Entity('messages')
class Message {
  @Column({ type: 'text' })
  content: string;

  @Column({ type: 'int' })
  token_count: number;
}

// ...maps to this SQL table:
// CREATE TABLE messages (
//   content text,
//   token_count integer
// );
```

### What are migrations?

Migrations are **versioned changes** to your database schema. Instead of manually running `ALTER TABLE`, you write migration files that can be applied (and rolled back) in order.

```
Migration 1: Create tables (conversations, messages, embeddings, ...)
Migration 2: Fix vector column type (double precision[] → vector(768))
```

### Migration commands

```bash
# Generate a migration from entity changes (auto-detects differences)
npm run migration:generate -- src/database/migrations/my-change

# Apply all pending migrations
npm run migration:up:dev

# Revert the last migration
npm run migration:down:dev

# Show which migrations have been applied
npm run migration:show:dev
```

### Why migrations matter

Without migrations:
- Developer A adds a column on their machine
- Developer B doesn't know about it
- Production still has the old schema
- Everything breaks

With migrations:
- Change is recorded in a file
- `migration:up:dev` applies it everywhere
- Tracked in the `migrations` table in PostgreSQL

---

## 16. Observability

### What is observability?

The ability to understand what your system is doing **from the outside**. Three pillars:

### 1. Logging (Winston)

**What:** Structured log messages with levels (error, warn, info, debug).

**Why:** When something goes wrong at 3 AM, logs tell you what happened.

```typescript
this.logger.log('Summarized 50 messages for conversation conv-123');
this.logger.error('Failed to generate embedding: Ollama connection refused');
```

In production, logs output as JSON for easy parsing by tools like ELK or Datadog:
```json
{"level":"error","message":"Failed to generate embedding","timestamp":"2026-03-11T10:00:00Z"}
```

### 2. Metrics (Prometheus + prom-client)

**What:** Numbers that track system behavior over time.

**Why:** Dashboards and alerts. "Is latency increasing? Are error rates up?"

```
GET /metrics returns:
  http_requests_total{method="POST",path="/conversations",status="201"} 142
  http_request_duration_seconds_bucket{le="0.1"} 130
  http_request_duration_seconds_bucket{le="0.5"} 140
  http_request_duration_seconds_bucket{le="1.0"} 142
  process_resident_memory_bytes 85000192
```

These numbers get scraped by Prometheus every 15 seconds and displayed in Grafana dashboards.

### 3. Health Checks (@nestjs/terminus)

**What:** Simple endpoints that report if the system is healthy.

**Why:** Kubernetes, load balancers, and monitoring tools need to know if the service can handle requests.

```
GET /health
{
  "status": "ok",
  "info": {
    "postgres": { "status": "up" },
    "redis": { "status": "up" }
  }
}
```

If PostgreSQL goes down:
```
GET /health → 503 Service Unavailable
{
  "status": "error",
  "error": {
    "postgres": { "status": "down", "message": "Connection refused" }
  }
}
```

Kubernetes sees 503 → stops sending traffic → restarts the pod.

### Request tracking

Every HTTP request gets a unique **Request ID** (via middleware):

```
Request comes in:
  → Middleware assigns X-Request-ID: "req-abc-123"
  → All logs for this request include "req-abc-123"
  → Response header includes X-Request-ID: "req-abc-123"

If a user reports a bug:
  "I got an error, request ID is req-abc-123"
  → Search logs for req-abc-123 → see exactly what happened
```

---

## 17. Complete Data Flow Walkthrough

### Scenario: User sends a message, then the agent retrieves context

#### Phase 1: Message Storage

```
1. User sends POST /conversations/conv-123/messages
   Body: { role: "user", content: "How should we handle auth?", token_count: 0 }

2. ConversationService.addMessage() is called

3. Token counting:
   - token_count is 0, so auto-calculate
   - tokenCounter.countTokens("How should we handle auth?") → 8 tokens
   - tokenCounter.incrementConversationTokenCount("conv-123", 8)
     → Redis INCRBY "mem:tokens:conv-123" 8

4. Save to PostgreSQL:
   INSERT INTO messages (conversation_id, role, content, token_count)
   VALUES ('conv-123', 'user', 'How should we handle auth?', 8)

5. Push to STM (Redis):
   RPUSH "mem:stm:conv-123" '{"id":"msg-456","role":"user","content":"How should...","token_count":8}'
   LTRIM "mem:stm:conv-123" -10 -1
   EXPIRE "mem:stm:conv-123" 86400

6. Return 201 Created with the saved message
```

#### Phase 2: Context Retrieval

```
1. Agent calls GET /memory/conv-123/context?query=authentication

2. MemoryRetrievalService.retrieveContext() is called

3. Allocate budget:
   { stm: 1520, summary: 760, vector: 1140, system: 380, total: 3800 }

4. Retrieve from all tiers in parallel:

   STM (Redis):
   → LRANGE "mem:stm:conv-123" 0 -1
   → Returns last 10 messages
   → Walk newest-first, collect within 1520 token budget
   → Result: 5 messages, 620 tokens

   Summaries (PostgreSQL):
   → SELECT * FROM summaries WHERE conversation_id = 'conv-123' ORDER BY created_at DESC
   → Walk newest-first, collect within 760 token budget
   → Result: 1 summary, 180 tokens

   Vectors (Ollama + PostgreSQL):
   → Generate embedding for "authentication" via Ollama API
   → SELECT ... FROM embeddings e JOIN messages m ... WHERE ... ORDER BY (e.vector <=> $1::vector) LIMIT 20
   → Walk results, collect within 135 token budget
   → Result: 3 semantic matches, 340 tokens

5. Redistribute surplus:
   Unused: (180-620) + (90-180) + (135-340) = surplus redistributed
   → Re-query vectors with expanded budget → gets 2 more matches

6. Return assembled context:
   {
     stm: [...5 recent messages...],
     summaries: [...1 summary...],
     vector_results: [...5 semantic matches...],
     totalTokensUsed: 1540,
     allocation: { stm: 180, summary: 90, vector: 135, ... }
   }

7. Agent uses this context in its next LLM call:
   "Based on previous decisions and recent conversation, recommend auth strategy..."
```

---

## 18. Glossary

| Term | Definition |
|------|-----------|
| **BPE** | Byte Pair Encoding — algorithm used by tiktoken to split text into tokens |
| **BullMQ** | Redis-based job queue for async background processing |
| **Cosine Distance** | Measure of angle between two vectors; 0 = identical, 2 = opposite |
| **Context Window** | Maximum amount of text an LLM can process at once |
| **Embedding** | A list of numbers (vector) representing the meaning of a text |
| **Idempotent** | Operation that produces the same result no matter how many times it's called |
| **LLM** | Large Language Model (GPT-4, Claude, etc.) |
| **Migration** | Versioned database schema change |
| **NX (Redis)** | "Not eXists" flag — only perform the operation if the key doesn't exist |
| **Optimistic Locking** | Check for conflicts when writing, not when reading |
| **ORM** | Object-Relational Mapper — maps database tables to code objects |
| **pgvector** | PostgreSQL extension for vector storage and similarity search |
| **Pipeline (Redis)** | Batch multiple Redis commands into a single network round-trip |
| **RAG** | Retrieval-Augmented Generation — enhancing LLM responses with retrieved data |
| **Sliding Window** | Fixed-size buffer where new items push out old items |
| **State Machine** | Pattern where an object has defined states and valid transitions |
| **STM** | Short-Term Memory — Redis-cached recent messages |
| **Surplus Redistribution** | Unused token budget from one tier given to another |
| **Tiktoken** | Tokenizer library for accurate token counting |
| **Token** | Smallest unit of text an LLM processes (roughly 3/4 of a word) |
| **Token Budget** | Fixed number of tokens allocated for context assembly |
| **TTL** | Time To Live — how long before a Redis key auto-expires |
| **TypeORM** | TypeScript ORM with migration support |
| **Vector** | List of numbers representing a point in multi-dimensional space |
| **`<=>`** | pgvector operator for cosine distance between two vectors |

---

*Generated for Mem_RAG v0.0.1 — Last updated: March 2026*
