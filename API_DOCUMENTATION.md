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
              │  │  Redis   │  │PostgreSQL │  │ OpenAI API      │  │
              │  │(STM,Lock │  │(Messages, │  │(text-embedding- │  │
              │  │ Sessions)│  │Summaries, │  │ 3-small)        │  │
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
| Redis | 7+ | Cache (STM), distributed locks, session state |
| TypeORM | 0.3.x | ORM with migrations |
| BullMQ | 5.x | Async job queues |
| OpenAI API | — | Embedding generation (text-embedding-3-small) |
| Tiktoken | 1.x | Accurate token counting |
| Winston | 3.x | Structured logging |
| Prometheus | — | Metrics & monitoring |
| Swagger | — | API documentation UI |

---

## 3. Getting Started

### Prerequisites

- **Node.js** >= 18
- **PostgreSQL** >= 15 with **pgvector** extension enabled
- **Redis** >= 7
- **OpenAI API key** (for embedding generation)

### Installation

```bash
# 1. Clone the repository
git clone <repo-url>
cd Mem_RAG

# 2. Install dependencies
npm install

# 3. Create environment file
cp .env.example .env
# Edit .env with your credentials (see Section 4)

# 4. Enable pgvector in PostgreSQL
psql -U mem_rag -d mem_rag -c "CREATE EXTENSION IF NOT EXISTS vector;"

# 5. Run database migrations
npm run migration:up:dev

# 6. Start development server
npm run start:dev
```

### Verify Installation

```bash
# Health check (should return status: "ok")
curl http://localhost:3000/health

# Swagger UI
open http://localhost:3000/api/docs
```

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
| `OPENAI_API_KEY` | — | **Required.** Your OpenAI API key |
| `OPENAI_EMBEDDING_MODEL` | `text-embedding-3-small` | Embedding model |
| `TOKEN_THRESHOLD` | `4000` | Token count triggering summarization |
| `TOKEN_SAFETY_BUFFER` | `200` | Reserved tokens for safety margin |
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
  "vectors": [
    {
      "content": "We discussed using pgvector for similarity search...",
      "source": "vector",
      "token_count": 22,
      "relevance_score": 0.92,
      "timestamp": "2026-03-10T14:20:00.000Z",
      "message_id": "msg-003"
    }
  ],
  "token_usage": {
    "stm": 45,
    "summary": 85,
    "vector": 22,
    "total": 152,
    "budget": 4000
  }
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
  │                      │ {stm:1600,     │            │          │           │
  │                      │  sum:800,      │            │          │           │
  │                      │  vec:1200}     │            │          │           │
  │                      │<───────────────│            │          │           │
  │                      │                │            │          │           │
  │                      │ ── Promise.all ─────────────────────────────────┐ │
  │                      │ retrieve(1600) │            │          │        │ │
  │                      │────────────────────────────>│          │        │ │
  │                      │ retrieve(800)  │            │          │        │ │
  │                      │───────────────────────────────────────>│        │ │
  │                      │ retrieve(1200) │            │          │        │ │
  │                      │──────────────────────────────────────────────── │>│
  │                      │ <── results ────────────────────────────────────┘ │
  │                      │                │            │          │           │
  │                      │ redistribute   │            │          │           │
  │                      │ surplus tokens │            │          │           │
  │                      │                │            │          │           │
  │  200 { stm, summaries, vectors }     │            │          │           │
  │<─────────────────────│                │            │          │           │
```

---

## 7. Token Budget System

Mem_RAG uses a fixed token budget (default: 4000 tokens) split across tiers:

```
Total Budget: 4000 tokens
├── STM (40%)        → 1600 tokens — recent messages
├── Summary (20%)    → 800 tokens  — compressed history
├── Vector (30%)     → 1200 tokens — semantic search results
└── System (10%)     → 400 tokens  — reserved for system prompt
```

### How it works:

1. **Allocate** — budget is split by the ratios above
2. **Retrieve** — each tier fills up to its allocation
3. **Redistribute** — unused budget from STM/Summaries flows to Vector tier
4. **Safety buffer** — 200 tokens reserved to prevent overflow

### When summarization triggers:

When a conversation's total token count exceeds the threshold (default: 4000), the system:
1. Identifies un-summarized messages
2. Sends them to GPT-4o-mini for structured summarization
3. Saves the summary (intent, decisions, open tasks, context notes)
4. Clears the Redis token count cache

### Configuration:

| Variable | Default | Description |
|----------|---------|-------------|
| `TOKEN_THRESHOLD` | 4000 | Triggers summarization |
| `TOKEN_SAFETY_BUFFER` | 200 | Reserved margin |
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
│   ├── openai.config.ts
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

### OpenAI API key invalid

```
401 Unauthorized — Incorrect API key provided
```

**Fix:** Set `OPENAI_API_KEY` in your `.env` file with a valid key.

---

*Generated for Mem_RAG v0.0.1 — Last updated: March 2026*
