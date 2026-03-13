# Mem_RAG — Project Checklist & Architecture Guide

## What is Mem_RAG?

Mem_RAG is an **AI Agent Memory Management System** built with NestJS. It solves the fundamental problem of **limited context windows** in large language models by implementing a **tiered memory architecture** — combining short-term memory, conversation summaries, and vector embeddings to give AI agents persistent, intelligent recall across conversations.

### Why does this matter?

LLMs like GPT-4 or Claude have a finite context window. When conversations grow long, older messages get dropped and the agent "forgets". Mem_RAG fixes this by:

1. **Keeping recent messages in fast Redis cache** (Short-Term Memory)
2. **Summarizing older conversations** into compressed, structured summaries
3. **Embedding messages as vectors** for semantic search ("What did we discuss about X?")
4. **Budgeting tokens intelligently** across tiers so the agent always gets the most relevant context within its token limit

---

## Tech Stack

| Technology | Purpose |
|------------|---------|
| **NestJS 11** | Backend framework (modular, TypeScript-first) |
| **PostgreSQL + pgvector** | Relational storage + vector similarity search |
| **TypeORM** | ORM with migration support |
| **Redis (ioredis)** | Short-term memory cache, session state, worker heartbeats |
| **BullMQ** | Job queue for async tasks (summarization, embedding generation) |
| **OpenAI API** | Embedding generation (text-embedding-3-small) |
| **Tiktoken** | Accurate token counting for budget management |
| **Winston** | Structured logging (JSON in production) |
| **Prometheus (prom-client)** | Metrics collection & monitoring |
| **Swagger (OpenAPI)** | API documentation |

---

## Database Schema (6 Entities)

```
conversations ─┬── messages ──── embeddings
               └── summaries

agent_sessions ──── tool_call_logs
```

| Entity | Purpose |
|--------|---------|
| `Conversation` | Container for a chat session, linked to an agent |
| `Message` | Individual messages (system/user/assistant/tool) with token counts |
| `Embedding` | Vector representation of a message for semantic search |
| `Summary` | Compressed version of a conversation window (intent, decisions, tasks) |
| `AgentSession` | Tracks distributed agent work (state machine: PENDING → RUNNING → COMPLETED) |
| `ToolCallLog` | Logs tool invocations with idempotency keys for safe retries |

---

## Module Checklist

### Module 1: Conversation Management ✅ COMPLETE

**What it does:** CRUD API for conversations and messages — the foundation everything else builds on.

**Use case:** When an AI agent starts a chat, a conversation is created. Each user/assistant message is stored with its token count and metadata, enabling the memory system to track and retrieve conversation history.

**Endpoints:**

| Method | Endpoint | Description |
|--------|----------|-------------|
| `POST` | `/conversations` | Create a new conversation |
| `GET` | `/conversations` | List conversations (paginated, filterable by `agent_id`) |
| `GET` | `/conversations/:id` | Get conversation with messages & summaries |
| `DELETE` | `/conversations/:id` | Soft-delete a conversation |
| `POST` | `/conversations/:id/messages` | Add a message to a conversation |
| `GET` | `/conversations/:id/messages` | List messages (paginated, chronological) |
| `GET` | `/conversations/:id/messages/:messageId` | Get a single message |

**Files:**
- `src/conversation/conversation.module.ts`
- `src/conversation/conversation.controller.ts`
- `src/conversation/conversation.service.ts`
- `src/conversation/dto/` (5 DTO files)

---

### Module 2: Token Counting Service ✅ COMPLETE

**What it does:** Accurately counts tokens in text using OpenAI's tiktoken tokenizer, matching how the LLM itself counts tokens.

**Use case:** Before storing a message, we need its exact token count. The memory retrieval engine uses token counts to stay within the context window budget. Without accurate counting, we risk overflow (wasted API calls) or underuse (missing relevant context).

**Completed features:**
- [x] `TokenCounterService` — count tokens for a string using tiktoken
- [x] Batch token counting (`countTokensBatch`)
- [x] Integration with message creation (auto-count if `token_count` is 0)
- [x] Token tracking per conversation (cached in Redis, TTL: 10 min)
- [x] Token budget allocation calculator (STM 40%, Summary 20%, Vector 30%, System 10%)
- [x] Threshold checking (`isOverThreshold`) for summarization trigger
- [x] Cache invalidation (for post-summarization cleanup)
- [x] Shared `RedisModule` (global, reusable by STM and other modules)

**Files:**
- `src/token-counter/token-counter.module.ts`
- `src/token-counter/token-counter.service.ts`
- `src/redis/redis.module.ts` (global shared Redis client)

---

### Module 3: Short-Term Memory (STM) ✅ COMPLETE

**What it does:** Redis-backed sliding window of the N most recent messages in a conversation.

**Use case:** The most relevant context is usually the last few messages. STM provides instant retrieval of recent messages without hitting the database. When the context window fills up, older messages are pushed out of STM and into the summarization pipeline.

**Completed features:**
- [x] `STMService` implementing `IMemoryTierProvider` interface
- [x] Redis storage with configurable window size (default: 10 messages)
- [x] TTL-based expiration (default: 24 hours)
- [x] `store()` — pipelined RPUSH + LTRIM + EXPIRE for atomic sliding window
- [x] `retrieve()` — newest-first collection within token budget, chronological output
- [x] Automatic eviction via `LTRIM` when window size exceeded
- [x] `getAll()` — fetch entire STM window
- [x] `getLength()` — get current window size
- [x] `clear()` — flush STM for a conversation
- [x] Integration with `ConversationService.addMessage()` — auto-pushes to STM

**Files:**
- `src/stm/stm.module.ts`
- `src/stm/stm.service.ts`

---

### Module 4: Embedding Service ✅ COMPLETE

**What it does:** Generates vector embeddings for messages using OpenAI's embedding API and stores them in PostgreSQL with pgvector.

**Use case:** When the agent needs to recall something from the distant past (e.g., "What did we decide about the database schema last week?"), keyword search fails but semantic search via embeddings finds it. This is the "long-term memory" of the system.

**Completed features:**
- [x] `EmbeddingService` implementing `IMemoryTierProvider` interface
- [x] `generateEmbedding()` — single text via OpenAI API
- [x] `generateEmbeddingsBatch()` — batch texts in one API call
- [x] `saveEmbedding()` — raw SQL insert for pgvector column
- [x] `store()` — generate + save (skips if already exists)
- [x] `storeBatch()` — batch generate + save for multiple messages
- [x] `retrieve()` — cosine distance similarity search within token budget
- [x] `hasEmbedding()` — check if a message already has an embedding
- [x] Retry logic with exponential backoff (3 retries, 500ms base)
- [x] Deduplication (skips messages that already have embeddings)

**Files:**
- `src/embedding/embedding.module.ts`
- `src/embedding/embedding.service.ts`

---

### Module 5: Summarization Service ✅ COMPLETE

**What it does:** When a conversation exceeds the token threshold, older messages are compressed into structured summaries capturing intent, decisions, open tasks, and context notes.

**Use case:** A 200-message conversation can't fit in a context window. Instead of losing those messages, we summarize them: "The user wanted to build a REST API. We decided on NestJS + TypeORM. Open task: implement auth module." This gives the agent high-density context without the token cost.

**Completed features:**
- [x] `SummarizationService` implementing `IMemoryTierProvider` interface
- [x] `summarizeConversation()` — finds unsummarized messages, calls LLM, saves structured summary
- [x] Structured JSON output via GPT-4o-mini (intent, decisions, open_tasks, context_notes, content)
- [x] Window-based summarization (from_message_id → to_message_id)
- [x] `retrieve()` — newest-first collection within token budget, chronological output
- [x] `needsSummarization()` — checks token threshold via TokenCounterService
- [x] `findByConversation()` — list all summaries chronologically
- [x] Token count tracking for summaries (via tiktoken)
- [x] Cache invalidation after summarization
- [x] Retry logic (2 retries, 1s base delay)

**Files:**
- `src/summarization/summarization.module.ts`
- `src/summarization/summarization.service.ts`

---

### Module 6: Memory Retrieval Engine ✅ COMPLETE

**What it does:** Orchestrates retrieval across all three memory tiers (STM, summaries, vectors) within a token budget, returning the most relevant context for the AI agent.

**Use case:** When the agent needs to respond, the retrieval engine assembles the best possible context: recent messages from STM + relevant summaries + semantically similar past messages from vector search — all fitted within the token budget. This is the core intelligence of Mem_RAG.

**Completed features:**
- [x] `MemoryRetrievalService` — orchestrates parallel retrieval across all 3 tiers
- [x] Token budget allocation via `TokenCounterService.allocateBudget()`
- [x] Parallel retrieval (STM + Summary + Vector via `Promise.all`)
- [x] Surplus redistribution — unused budget from one tier flows to vectors
- [x] `retrieveContext()` — raw structured result with per-tier arrays
- [x] `retrieveFormattedContext()` — LLM-ready markdown string (Previous Context / Relevant Past / Recent)
- [x] `checkAndSummarize()` — threshold check + auto-trigger summarization
- [x] REST API via `MemoryController` (3 endpoints)

**Endpoints:**

| Method | Endpoint | Description |
|--------|----------|-------------|
| `GET` | `/memory/:conversationId/context` | Retrieve structured memory context |
| `GET` | `/memory/:conversationId/context/formatted` | Retrieve LLM-ready formatted context |
| `POST` | `/memory/:conversationId/summarize` | Check and trigger summarization |

**Files:**
- `src/memory/memory.module.ts`
- `src/memory/memory-retrieval.service.ts`
- `src/memory/memory.controller.ts`

---

### Module 7: Agent Session Orchestration ✅ COMPLETE

**What it does:** Manages distributed AI agent sessions with a state machine, plan execution, and tool call tracking.

**Use case:** When an agent needs to execute a multi-step plan (e.g., "research → code → test → deploy"), the session tracks progress, handles failures, and supports recovery. Multiple workers can process sessions in parallel with optimistic locking preventing conflicts.

**Completed features:**
- [x] `AgentSessionService` — full session CRUD with state machine
- [x] State transitions: PENDING → RUNNING → PAUSED/COMPLETED/FAILED → RECOVERING → RUNNING
- [x] Optimistic locking via `@VersionColumn` (catches concurrent modifications)
- [x] Distributed locking via Redis (`SET NX EX`) for worker exclusivity
- [x] Worker heartbeat monitoring (Redis, 15s TTL)
- [x] Step tracking (`advanceStep()`) and state patching (`updateState()`)
- [x] Tool call logging with idempotency (duplicate calls return existing record)
- [x] Tool call completion with output and status
- [x] Session recovery (`fail()` → `recover()` → `start()`)
- [x] REST API via `AgentSessionController` (12 endpoints)

**Endpoints:**

| Method | Endpoint | Description |
|--------|----------|-------------|
| `POST` | `/sessions` | Create a new session |
| `GET` | `/sessions/:id` | Get session with tool calls |
| `GET` | `/sessions?agent_id=` | List sessions for an agent |
| `POST` | `/sessions/:id/start` | Start session (assign worker) |
| `POST` | `/sessions/:id/pause` | Pause session |
| `POST` | `/sessions/:id/complete` | Complete session |
| `POST` | `/sessions/:id/fail` | Fail session with error |
| `POST` | `/sessions/:id/recover` | Begin recovery |
| `POST` | `/sessions/:id/advance` | Advance to next step |
| `PATCH` | `/sessions/:id/state` | Patch session state |
| `POST` | `/sessions/:id/tool-calls` | Log tool call (idempotent) |
| `PATCH` | `/sessions/tool-calls/:id/complete` | Complete tool call |
| `GET` | `/sessions/:id/tool-calls` | List tool calls |

**Files:**
- `src/agent-session/agent-session.module.ts`
- `src/agent-session/agent-session.service.ts`
- `src/agent-session/agent-session.controller.ts`
- `src/agent-session/dto/` (4 DTO files)

---

### Module 8: Health Checks ✅ COMPLETE

**What it does:** Production-ready health check endpoints for monitoring.

**Use case:** Load balancers and orchestrators (Kubernetes, etc.) need to know if the service is healthy. Health checks verify PostgreSQL and Redis connectivity.

**Completed features:**
- [x] `GET /health` — overall health status (PostgreSQL + Redis)
- [x] `GET /health/db` — PostgreSQL-only health check
- [x] `GET /health/redis` — Redis-only health check
- [x] Custom `RedisHealthIndicator` using PING/PONG
- [x] Uses `@nestjs/terminus` with `TypeOrmHealthIndicator`

**Endpoints:**

| Method | Endpoint | Description |
|--------|----------|-------------|
| `GET` | `/health` | Combined PostgreSQL + Redis health |
| `GET` | `/health/db` | PostgreSQL connectivity |
| `GET` | `/health/redis` | Redis connectivity |

**Files:**
- `src/health/health.module.ts`
- `src/health/health.controller.ts`
- `src/health/redis-health.indicator.ts`

---

## Infrastructure (Already Built) ✅

| Component | Status | Files |
|-----------|--------|-------|
| **Database Module** | ✅ Done | `src/database/database.module.ts`, `data-source.ts` |
| **All 6 Entities** | ✅ Done | `src/database/entities/` |
| **Initial Migration** | ✅ Done | `src/database/migrations/` |
| **Config Management** | ✅ Done | `src/config/` (app, database, redis, openai, memory) |
| **Logger (Winston)** | ✅ Done | `src/observability/logger.service.ts` |
| **Metrics (Prometheus)** | ✅ Done | `src/observability/metrics.service.ts` |
| **Request ID Middleware** | ✅ Done | `src/observability/middleware/request-id.middleware.ts` |
| **HTTP Logging Interceptor** | ✅ Done | `src/observability/interceptors/logging.interceptor.ts` |
| **HTTP Metrics Interceptor** | ✅ Done | `src/observability/interceptors/metrics.interceptor.ts` |
| **Metrics Endpoint** | ✅ Done | `GET /metrics` |
| **Custom Exceptions** | ✅ Done | `src/common/exceptions/` |
| **Interfaces** | ✅ Done | `src/common/interfaces/` |
| **Constants** | ✅ Done | `src/common/constants/` (Redis keys, token ratios) |
| **Retry Utility** | ✅ Done | `src/common/utils/retry.util.ts` |
| **Swagger/OpenAPI** | ✅ Done | Configured in `main.ts` |
| **Validation Pipe** | ✅ Done | Global `ValidationPipe` in `main.ts` |

---

## Progress Summary

| # | Module | Status | Priority |
|---|--------|--------|----------|
| 1 | Conversation Management | ✅ Complete | — |
| 2 | Token Counting Service | ✅ Complete | — |
| 3 | Short-Term Memory (STM) | ✅ Complete | — |
| 4 | Embedding Service | ✅ Complete | — |
| 5 | Summarization Service | ✅ Complete | — |
| 6 | Memory Retrieval Engine | ✅ Complete | — |
| 7 | Agent Session Orchestration | ✅ Complete | — |
| 8 | Health Checks | ✅ Complete | — |

---

## Recommended Build Order

```
Module 2 (Token Counter) → Module 3 (STM) → Module 4 (Embeddings) → Module 5 (Summarization) → Module 6 (Retrieval Engine) → Module 7 (Sessions) → Module 8 (Health)
```

**Rationale:** Each module builds on the previous — token counting is needed by STM and summarization, STM needs to be in place before the retrieval engine, embeddings feed the vector tier of retrieval, and sessions tie everything together for the agent workflow.

---

## Swagger / OpenAPI Documentation

**Access:** `http://localhost:3000/api/docs`

Swagger UI is configured in `src/main.ts` using `@nestjs/swagger`. All controllers have `@ApiTags`, `@ApiOperation`, `@ApiParam`, and `@ApiQuery` decorators. DTOs use `@ApiProperty` / `@ApiPropertyOptional` for automatic schema generation.

### Complete API Endpoint Reference

#### Conversations (`/conversations`)

| Method | Endpoint | Description | Request Body |
|--------|----------|-------------|--------------|
| `POST` | `/conversations` | Create a conversation | `{ agent_id: string, metadata?: object }` |
| `GET` | `/conversations` | List conversations | Query: `?agent_id=&page=1&limit=20` |
| `GET` | `/conversations/:id` | Get conversation + messages + summaries | — |
| `DELETE` | `/conversations/:id` | Soft-delete a conversation | — |
| `POST` | `/conversations/:id/messages` | Add a message | `{ role: "user"\|"assistant"\|"system"\|"tool", content: string, token_count: number, metadata?: object }` |
| `GET` | `/conversations/:id/messages` | List messages (paginated) | Query: `?page=1&limit=20` |
| `GET` | `/conversations/:id/messages/:messageId` | Get single message | — |

#### Memory (`/memory`)

| Method | Endpoint | Description | Request Body |
|--------|----------|-------------|--------------|
| `GET` | `/memory/:conversationId/context` | Retrieve assembled memory context | Query: `?query=search+term` |
| `GET` | `/memory/:conversationId/context/formatted` | Retrieve LLM-ready formatted context | Query: `?query=search+term` |
| `POST` | `/memory/:conversationId/summarize` | Check & trigger summarization | — |

#### Agent Sessions (`/sessions`)

| Method | Endpoint | Description | Request Body |
|--------|----------|-------------|--------------|
| `POST` | `/sessions` | Create a session | `{ agent_id: string, plan?: array, state?: object }` |
| `GET` | `/sessions/:id` | Get session + tool calls | — |
| `GET` | `/sessions` | List sessions for an agent | Query: `?agent_id=agent-001` |
| `POST` | `/sessions/:id/start` | Start (PENDING → RUNNING) | `{ worker_id: string }` |
| `POST` | `/sessions/:id/pause` | Pause (RUNNING → PAUSED) | — |
| `POST` | `/sessions/:id/complete` | Complete (RUNNING → COMPLETED) | — |
| `POST` | `/sessions/:id/fail` | Fail (RUNNING → FAILED) | `{ error: string }` |
| `POST` | `/sessions/:id/recover` | Recover (FAILED → RECOVERING) | — |
| `POST` | `/sessions/:id/advance` | Advance to next step | — |
| `PATCH` | `/sessions/:id/state` | Patch session state | `{ key: value, ... }` |
| `POST` | `/sessions/:id/tool-calls` | Log a tool call | `{ idempotency_key, tool_name, input, step_index }` |
| `PATCH` | `/sessions/tool-calls/:toolCallId/complete` | Complete a tool call | `{ output: object, status: "completed"\|"failed" }` |
| `GET` | `/sessions/:id/tool-calls` | List tool calls for session | — |

#### Health (`/health`)

| Method | Endpoint | Description |
|--------|----------|-------------|
| `GET` | `/health` | Combined PostgreSQL + Redis health |
| `GET` | `/health/db` | PostgreSQL connectivity |
| `GET` | `/health/redis` | Redis connectivity |

#### Metrics (`/metrics`)

| Method | Endpoint | Description |
|--------|----------|-------------|
| `GET` | `/metrics` | Prometheus-compatible metrics (text/plain) |
