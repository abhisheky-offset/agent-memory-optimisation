# MEM-RAG Backend — Complete API Workflow Documentation

> A step-by-step guide to the entire system workflow: from bootstrapping to multi-agent orchestration with memory-augmented conversations.

---

## Table of Contents

1. [System Overview](#1-system-overview)
2. [Module Architecture](#2-module-architecture)
3. [Workflow Phases](#3-workflow-phases)
   - [Phase 1: Health Check & System Readiness](#phase-1-health-check--system-readiness)
   - [Phase 2: Create a Conversation](#phase-2-create-a-conversation)
   - [Phase 3: Chat with Memory (Core Flow)](#phase-3-chat-with-memory-core-flow)
   - [Phase 4: Memory Retrieval & Summarization](#phase-4-memory-retrieval--summarization)
   - [Phase 5: Data Ingestion (RAG Knowledge Base)](#phase-5-data-ingestion-rag-knowledge-base)
   - [Phase 6: Agent Session Lifecycle](#phase-6-agent-session-lifecycle)
   - [Phase 7: Plan Generation & Execution](#phase-7-plan-generation--execution)
   - [Phase 8: Human Validation (Approval Gates)](#phase-8-human-validation-approval-gates)
   - [Phase 9: Multi-Agent Orchestration](#phase-9-multi-agent-orchestration)
   - [Phase 10: Evaluation & Cost Tracking](#phase-10-evaluation--cost-tracking)
4. [Complete End-to-End Scenario](#4-complete-end-to-end-scenario)
5. [API Endpoint Reference (All Endpoints)](#5-api-endpoint-reference)
6. [Module Dependency Graph](#6-module-dependency-graph)
7. [Database Entity Relationship](#7-database-entity-relationship)
8. [Configuration Reference](#8-configuration-reference)

---

## 1. System Overview

This is a **NestJS-based backend** that provides:

- **Memory-Augmented Conversations** — 3-tier memory system (STM + Summaries + Vector/Embeddings)
- **RAG Pipeline** — Document ingestion, chunking, embedding, and retrieval
- **Agent Session Management** — Stateful agent lifecycle with tool call logging
- **Multi-Agent Orchestration** — Agent delegation, inter-agent communication, shared context
- **Planning Engine** — LLM-powered plan generation with dynamic re-planning
- **Human-in-the-Loop** — Approval gates, post-action audits, strategic directives
- **Evaluation** — Cost tracking, LLM-as-judge, retrieval metrics

**Tech Stack:**
| Component | Technology |
|-----------|------------|
| Framework | NestJS (TypeScript) |
| Database | PostgreSQL + pgvector extension |
| Cache/Queue | Redis |
| LLM | Ollama (llama3.1 for chat, nomic-embed-text for embeddings) |
| ORM | TypeORM |
| Token Counting | tiktoken (gpt-4o encoder) |

---

## 2. Module Architecture

```
AppModule (Root)
│
├── ConfigModule (global)            — Environment configuration
├── DatabaseModule                   — PostgreSQL + TypeORM setup
├── RedisModule (global)             — Redis connection
├── ObservabilityModule (global)     — Request ID middleware, metrics
│
├── ConversationModule               — Conversation & Message CRUD
│   ├── uses: TokenCounterModule
│   └── uses: STMModule
│
├── ChatModule                       — Main chat orchestration
│   ├── uses: ConversationModule
│   ├── uses: MemoryModule
│   ├── uses: TokenCounterModule
│   ├── uses: EmbeddingModule
│   ├── uses: STMModule
│   └── uses: RouterModule
│
├── MemoryModule                     — 3-tier memory retrieval orchestrator
│   ├── uses: STMModule
│   ├── uses: EmbeddingModule
│   ├── uses: SummarizationModule
│   └── uses: TokenCounterModule
│
├── STMModule                        — Short-Term Memory (Redis)
├── EmbeddingModule                  — Vector embeddings (pgvector + Ollama)
├── SummarizationModule              — Conversation summaries (LLM)
├── TokenCounterModule               — Token counting & budget allocation
├── RouterModule                     — Query classification/routing
│
├── AgentSessionModule               — Session state machine + tool calls
├── PlannerModule                    — LLM-powered plan generation
│   └── uses: AgentSessionModule
│
├── MultiAgentModule                 — Orchestration, delegation, messaging
│   └── uses: AgentSessionModule
│
├── HumanValidationModule            — Approvals, audits, directives
│   └── uses: AgentSessionModule
│
├── DataProcessingModule             — Document parsing, chunking, keywords
│   └── uses: TokenCounterModule
│
├── DataSourceModule                 — File ingestion (PDF, code, images, etc.)
│   ├── uses: DataProcessingModule
│   ├── uses: ConversationModule
│   ├── uses: EmbeddingModule
│   └── uses: TokenCounterModule
│
├── EvaluationModule                 — Cost tracking, LLM judge, metrics
│   ├── uses: RedisModule
│   └── uses: TokenCounterModule
│
└── HealthModule                     — Health checks (DB + Redis)
```

---

## 3. Workflow Phases

Below is the **recommended order** of API usage, from system setup to full multi-agent conversations.

---

### Phase 1: Health Check & System Readiness

> **Purpose:** Verify that PostgreSQL, Redis, and Ollama are running before doing anything.

| Step | Method | Endpoint | Description |
|------|--------|----------|-------------|
| 1.1 | `GET` | `/health` | Check overall system health (DB + Redis) |
| 1.2 | `GET` | `/health/db` | Check PostgreSQL connectivity |
| 1.3 | `GET` | `/health/redis` | Check Redis connectivity |
| 1.4 | `GET` | `/` | Basic hello endpoint (app is running) |

**Modules Used:** `HealthModule`

**What Happens Internally:**
```
GET /health
  → HealthController.check()
    → HealthCheckService.check()
      ├── TypeOrmHealthIndicator.pingCheck('database')   → PostgreSQL ping
      └── CustomRedisHealthIndicator.isHealthy('redis')  → Redis ping
    → Returns: { status: 'ok', info: { database: {...}, redis: {...} } }
```

---

### Phase 2: Create a Conversation

> **Purpose:** Create a conversation container that will hold messages, embeddings, and summaries. Every chat interaction happens within a conversation.

| Step | Method | Endpoint | Description | Modules Used |
|------|--------|----------|-------------|--------------|
| 2.1 | `POST` | `/conversations` | Create a new conversation | `ConversationModule` |
| 2.2 | `GET` | `/conversations` | List all conversations (paginated, filterable by `agent_id`) | `ConversationModule` |
| 2.3 | `GET` | `/conversations/:id` | Get a specific conversation with its messages & summaries | `ConversationModule` |
| 2.4 | `DELETE` | `/conversations/:id` | Soft-delete a conversation | `ConversationModule` |

**Request/Response Example:**
```
POST /conversations
Body: { "agent_id": "agent-001", "metadata": { "purpose": "customer-support" } }

Response: {
  "id": "conv-uuid-123",
  "agent_id": "agent-001",
  "metadata": { "purpose": "customer-support" },
  "created_at": "2026-03-17T...",
  "messages": [],
  "summaries": []
}
```

**Internal Flow:**
```
POST /conversations
  → ConversationController.create(dto)
    → ConversationService.create(dto)
      → ConversationRepository.save({ agent_id, metadata })
      → Return Conversation entity
```

---

### Phase 3: Chat with Memory (Core Flow)

> **Purpose:** This is the **main interaction endpoint**. Send a user message, and the system will:
> 1. Save the message
> 2. Generate an embedding for it
> 3. Route the query (direct / rag / summarize / clarify)
> 4. Retrieve memory context from all 3 tiers
> 5. Call the LLM with the assembled context
> 6. Save the assistant's response
> 7. Check if summarization is needed

| Step | Method | Endpoint | Description | Modules Used |
|------|--------|----------|-------------|--------------|
| 3.1 | `POST` | `/conversations/:conversationId/chat` | Send a message and get AI response with memory | `ChatModule`, `ConversationModule`, `MemoryModule`, `EmbeddingModule`, `STMModule`, `RouterModule`, `SummarizationModule`, `TokenCounterModule` |

**Request/Response Example:**
```
POST /conversations/conv-uuid-123/chat
Body: { "message": "What were the key decisions from our last meeting?" }

Response: {
  "user_message": { "id": "msg-1", "role": "user", "content": "...", "token_count": 12 },
  "assistant_message": { "id": "msg-2", "role": "assistant", "content": "Based on our previous discussion...", "token_count": 150 },
  "route": { "type": "rag", "confidence": 0.85, "reasoning": "User asking about past context" },
  "memory_used": {
    "stm_messages": 5,
    "summaries": 2,
    "vector_results": 3,
    "total_tokens": 420
  },
  "summarization_triggered": false
}
```

**Detailed Internal Flow (7 Sub-Steps):**

```
POST /conversations/:conversationId/chat
  → ChatController.chat(conversationId, dto)
    → ChatService.chat(conversationId, message)
      │
      ├── STEP 1: Save User Message
      │   → ConversationService.addMessage(conversationId, { role: 'user', content: message })
      │     → TokenCounterService.countTokens(content)         // Count tokens
      │     → MessageRepository.save({ conversation_id, role, content, token_count })
      │     → STMService.store(conversationId, message)        // Push to Redis sliding window
      │     → Return saved Message entity
      │
      ├── STEP 2: Generate Embedding (fire-and-forget, async)
      │   → EmbeddingService.store(messageId, content)
      │     → EmbeddingService.generateEmbedding(content)      // Call Ollama nomic-embed-text
      │     → EmbeddingRepository.save({ message_id, vector, model })  // Store in pgvector
      │
      ├── STEP 3: Route the Query
      │   → ConditionalRouterService.classify(message)
      │     → Call Ollama LLM with routing prompt
      │     → Parse response into { type, confidence, reasoning }
      │     → Types: "direct" | "rag" | "summarize" | "clarify"
      │     → Fallback to "rag" if confidence < threshold (0.6)
      │
      ├── STEP 4: Retrieve Memory Context (based on route)
      │   → MemoryRetrievalService.retrieveContext(conversationId, message)
      │     │
      │     ├── Allocate Token Budget:
      │     │   → TokenCounterService.allocateBudget(totalBudget)
      │     │   → STM: 40% | Summary: 20% | Vector: 30% | System: 10%
      │     │
      │     ├── Parallel Retrieval from 3 Tiers:
      │     │   ├── STMService.retrieve(conversationId, query, stmBudget)
      │     │   │   → Redis LRANGE → Get recent messages within budget
      │     │   │
      │     │   ├── SummarizationService.retrieve(conversationId, query, summaryBudget)
      │     │   │   → SummaryRepository.find() → Get conversation summaries
      │     │   │
      │     │   └── EmbeddingService.retrieve(conversationId, query, vectorBudget)
      │     │       → Generate query embedding
      │     │       → pgvector cosine similarity search
      │     │       → Return top-K similar messages
      │     │
      │     └── Redistribute Unused Budget
      │         → If any tier used fewer tokens than allocated,
      │           redistribute remainder to other tiers
      │         → Return: { stm, summaries, vector_results, token_budget, totalTokensUsed }
      │
      ├── STEP 5: Call LLM with Context
      │   → Select system prompt based on route:
      │     ├── "direct"    → DIRECT_SYSTEM_PROMPT (no memory context injected)
      │     ├── "rag"       → DEFAULT_SYSTEM_PROMPT (full memory context)
      │     ├── "summarize" → SUMMARIZE_SYSTEM_PROMPT
      │     └── "clarify"   → CLARIFY_SYSTEM_PROMPT
      │   → Format memory context as string
      │   → Call Ollama (llama3.1):
      │       messages: [
      │         { role: 'system', content: selectedSystemPrompt },
      │         { role: 'user', content: formattedContext + "\n\n" + userMessage }
      │       ]
      │   → Receive assistant response text
      │
      ├── STEP 6: Save Assistant Response
      │   → ConversationService.addMessage(conversationId, { role: 'assistant', content: response })
      │     → TokenCounterService.countTokens(response)
      │     → MessageRepository.save()
      │     → STMService.store()
      │     → Return saved assistant Message
      │
      └── STEP 7: Check & Trigger Summarization
          → MemoryRetrievalService.checkAndSummarize(conversationId)
            → TokenCounterService.getConversationTokenCount(conversationId)
            → IF (totalTokens > threshold - safetyBuffer):
                → SummarizationService.summarizeConversation(conversationId)
                  ├── Fetch messages since last summary
                  ├── Call LLM to generate structured summary:
                  │   { intent, decisions, open_tasks, context_notes, content }
                  ├── SummaryRepository.save()
                  └── Return summarization_triggered = true
```

**You can also add/read messages directly (without chat):**

| Step | Method | Endpoint | Description |
|------|--------|----------|-------------|
| 3.2 | `POST` | `/conversations/:conversationId/messages` | Add a message manually (without LLM response) |
| 3.3 | `GET` | `/conversations/:conversationId/messages` | List messages (paginated) |
| 3.4 | `GET` | `/conversations/:conversationId/messages/:messageId` | Get a single message |

---

### Phase 4: Memory Retrieval & Summarization

> **Purpose:** Directly access the memory system — retrieve assembled context or manually trigger summarization.

| Step | Method | Endpoint | Description | Modules Used |
|------|--------|----------|-------------|--------------|
| 4.1 | `GET` | `/memory/:conversationId/context` | Retrieve 3-tier memory context (JSON) | `MemoryModule`, `STMModule`, `EmbeddingModule`, `SummarizationModule`, `TokenCounterModule` |
| 4.2 | `GET` | `/memory/:conversationId/context/formatted` | Get memory context as LLM-ready formatted string | Same as above |
| 4.3 | `POST` | `/memory/:conversationId/summarize` | Manually trigger summarization | `MemoryModule`, `SummarizationModule` |

**Memory Architecture (3 Tiers):**

```
┌─────────────────────────────────────────────────────────┐
│                    MEMORY MODULE                         │
│              (MemoryRetrievalService)                    │
│                                                          │
│  Token Budget Allocation:                                │
│  ┌──────────┬──────────┬──────────┬──────────┐          │
│  │ STM: 40% │ Sum: 20% │ Vec: 30% │ Sys: 10% │          │
│  └────┬─────┴────┬─────┴────┬─────┴──────────┘          │
│       │          │          │                             │
│  ┌────▼────┐ ┌───▼────┐ ┌──▼──────┐                    │
│  │   STM   │ │Summary │ │Embedding│                     │
│  │ (Redis) │ │(Postgres│ │(pgvector│                    │
│  │         │ │  + LLM) │ │ + Ollama│                    │
│  │ Recent  │ │ Older   │ │Semantic │                    │
│  │messages │ │context  │ │ search  │                    │
│  │ window  │ │summaries│ │ similar │                    │
│  │(10 msgs)│ │         │ │messages │                    │
│  └─────────┘ └─────────┘ └─────────┘                    │
│                                                          │
│  After retrieval: redistribute unused budget             │
└─────────────────────────────────────────────────────────┘
```

---

### Phase 5: Data Ingestion (RAG Knowledge Base)

> **Purpose:** Ingest external documents into the conversation's memory so the AI can reference them during chat. Supports PDF, DOCX, TXT, MD, source code, spreadsheets, and images.

| Step | Method | Endpoint | Description | Modules Used |
|------|--------|----------|-------------|--------------|
| 5.1 | `POST` | `/conversations/:conversationId/ingest/document` | Ingest PDF/DOCX/TXT/MD | `DataSourceModule`, `DataProcessingModule`, `EmbeddingModule`, `ConversationModule` |
| 5.2 | `POST` | `/conversations/:conversationId/ingest/code` | Ingest source code (language-aware chunking) | Same as above |
| 5.3 | `POST` | `/conversations/:conversationId/ingest/spreadsheet` | Ingest CSV/XLSX as markdown tables | Same as above |
| 5.4 | `POST` | `/conversations/:conversationId/ingest/image` | Ingest image via multimodal LLM description | Same as above |
| 5.5 | `POST` | `/conversations/:conversationId/ingest/image/ocr` | Extract text from image using OCR | Same as above |
| 5.6 | `POST` | `/conversations/:conversationId/ingest/image/full` | OCR + visual description combined | Same as above |
| 5.7 | `POST` | `/conversations/:conversationId/ingest/auto` | Auto-detect file type and ingest | Same as above |

**Ingestion Pipeline:**
```
Document Upload
  → DocumentParserService.parse()          // Parse into structured blocks
  → StructureAnalyzerService.analyze()     // Analyze document structure
  → ChunkingService.chunk()                // Split into chunks (with overlap)
  → KeywordExtractorService.extract()      // Extract keywords via LLM
  → QuestionGeneratorService.generate()    // Generate hypothetical questions (HyDE)
  → EmbeddingService.store()               // Generate embeddings & store in pgvector
  → ConversationService.addMessage()       // Store chunks as system messages
```

**Data Processing (standalone, without ingestion):**

| Step | Method | Endpoint | Description |
|------|--------|----------|-------------|
| 5.8 | `POST` | `/data-processing/parse` | Parse document into structured blocks |
| 5.9 | `POST` | `/data-processing/process` | Full pipeline: parse → analyze → chunk → keywords → questions |
| 5.10 | `POST` | `/data-processing/extract-keywords` | Extract keywords from text |
| 5.11 | `POST` | `/data-processing/generate-questions` | Generate hypothetical questions (HyDE) |

---

### Phase 6: Agent Session Lifecycle

> **Purpose:** Create and manage agent sessions — stateful containers for agent execution with state machine transitions and tool call logging.

| Step | Method | Endpoint | Description | Modules Used |
|------|--------|----------|-------------|--------------|
| 6.1 | `POST` | `/sessions` | Create new agent session (starts in PENDING) | `AgentSessionModule` |
| 6.2 | `POST` | `/sessions/:id/start` | Start session (PENDING → RUNNING) | `AgentSessionModule` |
| 6.3 | `GET` | `/sessions/:id` | Get session details with tool calls | `AgentSessionModule` |
| 6.4 | `GET` | `/sessions?agent_id=xxx` | List sessions for an agent | `AgentSessionModule` |
| 6.5 | `POST` | `/sessions/:id/tool-calls` | Log a tool call (idempotent) | `AgentSessionModule` |
| 6.6 | `PATCH` | `/sessions/tool-calls/:toolCallId/complete` | Mark tool call as completed | `AgentSessionModule` |
| 6.7 | `GET` | `/sessions/:id/tool-calls` | List tool calls for session | `AgentSessionModule` |
| 6.8 | `POST` | `/sessions/:id/advance` | Advance to next step | `AgentSessionModule` |
| 6.9 | `PATCH` | `/sessions/:id/state` | Patch session state (JSON merge) | `AgentSessionModule` |
| 6.10 | `POST` | `/sessions/:id/pause` | Pause session (RUNNING → PAUSED) | `AgentSessionModule` |
| 6.11 | `POST` | `/sessions/:id/complete` | Complete session (RUNNING → COMPLETED) | `AgentSessionModule` |
| 6.12 | `POST` | `/sessions/:id/fail` | Fail session (RUNNING → FAILED) | `AgentSessionModule` |
| 6.13 | `POST` | `/sessions/:id/recover` | Recover session (FAILED → RECOVERING) | `AgentSessionModule` |

**Session State Machine:**
```
                    ┌──────────────┐
                    │   PENDING    │
                    └──────┬───────┘
                           │ start
                    ┌──────▼───────┐
              ┌─────│   RUNNING    │─────┐
              │     └──────┬───────┘     │
         pause│            │ complete    │ fail
              │            │             │
       ┌──────▼───┐  ┌────▼─────┐  ┌───▼──────┐
       │  PAUSED  │  │COMPLETED │  │  FAILED  │
       └──────┬───┘  └──────────┘  └───┬──────┘
              │                        │ recover
         start│                 ┌──────▼──────┐
              │                 │ RECOVERING  │
              └─── (resume) ──→└─────────────┘
```

**Tool Call Logging Flow:**
```
1. POST /sessions/:id/tool-calls
   Body: { "idempotency_key": "unique-key", "tool_name": "web_search", "input": {...}, "step_index": 0 }
   → Creates tool call log entry (idempotent — same key returns existing record)

2. PATCH /sessions/tool-calls/:toolCallId/complete
   Body: { "output": {...}, "status": "success" }
   → Updates tool call with result and completion timestamp
```

---

### Phase 7: Plan Generation & Execution

> **Purpose:** Use the LLM to generate an execution plan for a session, then execute it step by step with optional re-planning.

| Step | Method | Endpoint | Description | Modules Used |
|------|--------|----------|-------------|--------------|
| 7.1 | `POST` | `/sessions/:sessionId/plan/generate` | Generate execution plan from goal | `PlannerModule`, `AgentSessionModule` |
| 7.2 | `GET` | `/sessions/:sessionId/plan` | Get current plan | `PlannerModule` |
| 7.3 | `GET` | `/sessions/:sessionId/plan/next-step` | Get next executable step | `PlannerModule` |
| 7.4 | `POST` | `/sessions/:sessionId/plan/steps/:stepIndex/start` | Mark step as running | `PlannerModule` |
| 7.5 | `POST` | `/sessions/:sessionId/plan/steps/complete` | Complete step (may trigger re-planning) | `PlannerModule` |
| 7.6 | `GET` | `/sessions/:sessionId/plan/status` | Get plan execution status summary | `PlannerModule` |

**Plan Generation & Execution Flow:**
```
1. POST /sessions/:sessionId/plan/generate
   Body: { "goal": "Research competitors and write a summary report",
           "context": "Focus on AI startups in healthcare",
           "available_tools": ["web_search", "file_write", "summarize"] }
   → LLM generates plan with steps:
     [
       { type: "think",     description: "Identify key competitors", status: "pending" },
       { type: "tool_call", description: "Search for AI healthcare startups", status: "pending" },
       { type: "retrieve",  description: "Pull relevant knowledge from memory", status: "pending" },
       { type: "think",     description: "Analyze findings", status: "pending" },
       { type: "tool_call", description: "Write summary report", status: "pending" },
       { type: "validate",  description: "Review report quality", status: "pending" },
       { type: "respond",   description: "Present final report", status: "pending" }
     ]

2. GET /sessions/:sessionId/plan/next-step
   → Returns first pending step

3. POST /sessions/:sessionId/plan/steps/0/start
   → Marks step 0 as "running"

4. [Execute the step externally or via tool calls]

5. POST /sessions/:sessionId/plan/steps/complete
   Body: { "step_index": 0, "output": "Identified 5 key competitors..." }
   → Marks step as "completed"
   → LLM evaluates: should we re-plan given this result?
   → If yes: remaining steps are updated/replaced

6. [Repeat steps 2-5 until all steps complete]
```

**Step Types:**
| Type | Purpose |
|------|---------|
| `think` | Internal reasoning / analysis step |
| `retrieve` | Pull information from memory or knowledge base |
| `tool_call` | Execute an external tool |
| `respond` | Generate a user-facing response |
| `validate` | Quality check on previous output |

---

### Phase 8: Human Validation (Approval Gates)

> **Purpose:** Add human oversight to agent actions — request approval before risky actions, audit completed actions, and issue strategic directives.

#### 8A. Gatekeeper (Pre-Action Approval)

| Step | Method | Endpoint | Description | Modules Used |
|------|--------|----------|-------------|--------------|
| 8.1 | `POST` | `/sessions/:sessionId/validation/approvals` | Request approval (pauses session) | `HumanValidationModule`, `AgentSessionModule` |
| 8.2 | `GET` | `/sessions/:sessionId/validation/approvals` | List approval requests | `HumanValidationModule` |
| 8.3 | `GET` | `/sessions/:sessionId/validation/approvals/:approvalId` | Get single approval | `HumanValidationModule` |
| 8.4 | `POST` | `/sessions/:sessionId/validation/approvals/:approvalId/approve` | Approve (resumes session) | `HumanValidationModule`, `AgentSessionModule` |
| 8.5 | `POST` | `/sessions/:sessionId/validation/approvals/:approvalId/reject` | Reject action | `HumanValidationModule` |
| 8.6 | `GET` | `/sessions/:sessionId/validation/approvals/blocked` | Check if session is blocked | `HumanValidationModule` |

**Approval Flow:**
```
Agent wants to execute a risky action (e.g., delete data)
  │
  ├── POST /sessions/:id/validation/approvals
  │   Body: { "action_type": "delete_records", "description": "Delete 500 old records",
  │           "action_payload": {...}, "risk_level": "HIGH" }
  │   → Session automatically PAUSED
  │   → ApprovalRequest created (status: PENDING, expires_at: +24h)
  │
  ├── [Human reviews the request]
  │
  └── POST /sessions/:id/validation/approvals/:approvalId/approve
      Body: { "reviewed_by": "admin@company.com", "review_comment": "Approved, go ahead" }
      → ApprovalRequest.status → APPROVED
      → Session automatically RESUMED (PAUSED → RUNNING)
```

**Risk Levels:** `LOW` | `MEDIUM` | `HIGH` | `CRITICAL`

#### 8B. Auditor (Post-Action Review)

| Step | Method | Endpoint | Description |
|------|--------|----------|-------------|
| 8.7 | `POST` | `/sessions/:sessionId/validation/reviews` | Create post-action audit review |
| 8.8 | `GET` | `/sessions/:sessionId/validation/reviews` | List reviews (filterable by verdict) |
| 8.9 | `GET` | `/sessions/:sessionId/validation/reviews/stats` | Get audit statistics |
| 8.10 | `PUT` | `/sessions/:sessionId/validation/reviews/:reviewId` | Update review |

**Audit Verdicts:** `VERIFIED` | `REJECTED` | `NEEDS_REVISION` | `FLAGGED`

#### 8C. Strategist (Strategic Oversight)

| Step | Method | Endpoint | Description |
|------|--------|----------|-------------|
| 8.11 | `POST` | `/sessions/:sessionId/validation/directives` | Issue strategic directive |
| 8.12 | `GET` | `/sessions/:sessionId/validation/directives` | List directives |
| 8.13 | `GET` | `/sessions/:sessionId/validation/directives/overview` | Get strategic overview |
| 8.14 | `GET` | `/sessions/:sessionId/validation/directives/:directiveId` | Get single directive |
| 8.15 | `POST` | `/sessions/:sessionId/validation/directives/:directiveId/supersede` | Supersede directive |
| 8.16 | `POST` | `/sessions/:sessionId/validation/directives/:directiveId/cancel` | Cancel directive |

**Directive Types:** `GOAL` | `PRIORITY` | `CONSTRAINT` | `OVERRIDE`
**Directive Statuses:** `ACTIVE` | `COMPLETED` | `SUPERSEDED` | `CANCELLED`

---

### Phase 9: Multi-Agent Orchestration

> **Purpose:** Coordinate multiple agents working together — create orchestration plans, delegate tasks, enable inter-agent communication, and share context.

#### 9A. Orchestration (Plan & Execute Multi-Agent Workflows)

| Step | Method | Endpoint | Description | Modules Used |
|------|--------|----------|-------------|--------------|
| 9.1 | `POST` | `/sessions/:sessionId/orchestrate` | Create orchestration plan | `MultiAgentModule`, `AgentSessionModule` |
| 9.2 | `POST` | `/orchestrations/:planId/execute` | Execute the orchestration | `MultiAgentModule` |
| 9.3 | `GET` | `/orchestrations/:planId` | Get orchestration plan details | `MultiAgentModule` |
| 9.4 | `GET` | `/orchestrations/:planId/agents` | Get registered agents | `MultiAgentModule` |
| 9.5 | `PUT` | `/orchestrations/:planId/tasks/:taskId` | Update a sub-task | `MultiAgentModule` |

**Orchestration Strategies:**
| Strategy | Description |
|----------|-------------|
| `SEQUENTIAL` | Execute sub-tasks one after another |
| `PARALLEL` | Execute all sub-tasks simultaneously |
| `DYNAMIC` | LLM decides execution order at runtime |

**Orchestration Flow:**
```
POST /sessions/:sessionId/orchestrate
Body: {
  "goal": "Build and test a REST API",
  "agents": [
    { "id": "coder-agent", "capabilities": ["code_generation", "debugging"] },
    { "id": "tester-agent", "capabilities": ["test_writing", "test_execution"] },
    { "id": "reviewer-agent", "capabilities": ["code_review"] }
  ],
  "tasks": [
    { "description": "Write API endpoints", "assigned_to": "coder-agent" },
    { "description": "Write unit tests", "assigned_to": "tester-agent", "depends_on": [0] },
    { "description": "Review code and tests", "assigned_to": "reviewer-agent", "depends_on": [0, 1] }
  ],
  "strategy": "DYNAMIC"
}
→ Orchestration plan stored in Redis (24h TTL)

POST /orchestrations/:planId/execute
→ Execute sub-tasks based on strategy and dependencies
```

#### 9B. Inter-Agent Communication

| Step | Method | Endpoint | Description |
|------|--------|----------|-------------|
| 9.6 | `POST` | `/agents/messages` | Send message from agent to agent |
| 9.7 | `POST` | `/agents/broadcast` | Broadcast message to a channel |
| 9.8 | `GET` | `/agents/:agentId/inbox` | Get agent's inbox (paginated) |
| 9.9 | `GET` | `/agents/channels/:channel` | Get channel messages |
| 9.10 | `POST` | `/agents/:agentId/inbox/clear` | Clear agent inbox |

#### 9C. Shared Context

| Step | Method | Endpoint | Description |
|------|--------|----------|-------------|
| 9.11 | `POST` | `/agents/shared-context/:contextId` | Set shared context key-value pair |
| 9.12 | `GET` | `/agents/shared-context/:contextId` | Get shared context |

#### 9D. Delegation

| Step | Method | Endpoint | Description |
|------|--------|----------|-------------|
| 9.13 | `POST` | `/sessions/:sessionId/delegate` | Delegate task to another agent |
| 9.14 | `POST` | `/delegations/:delegationId/result` | Report delegation result |
| 9.15 | `GET` | `/delegations/:delegationId` | Get delegation details |
| 9.16 | `GET` | `/sessions/:sessionId/delegations` | Get all delegations for session |
| 9.17 | `GET` | `/agents/:agentId/delegations/pending` | Get pending delegations for agent |

---

### Phase 10: Evaluation & Cost Tracking

> **Purpose:** Track LLM costs, evaluate response quality, and measure retrieval effectiveness.

| Step | Method | Endpoint | Description | Modules Used |
|------|--------|----------|-------------|--------------|
| 10.1 | `GET` | `/evaluation/costs/global` | Get global cost summary | `EvaluationModule` |
| 10.2 | `GET` | `/evaluation/costs/conversations/:conversationId` | Get conversation cost summary | `EvaluationModule` |
| 10.3 | `GET` | `/evaluation/costs/conversations/:conversationId/range` | Get costs within date range | `EvaluationModule` |
| 10.4 | `POST` | `/evaluation/costs/estimate` | Estimate cost for model + tokens | `EvaluationModule` |
| 10.5 | `POST` | `/evaluation/judge` | Evaluate single response quality | `EvaluationModule` |
| 10.6 | `POST` | `/evaluation/judge/batch` | Batch evaluate responses | `EvaluationModule` |
| 10.7 | `POST` | `/evaluation/retrieval` | Calculate retrieval metrics (precision, recall, F1) | `EvaluationModule` |

**Observability:**

| Step | Method | Endpoint | Description |
|------|--------|----------|-------------|
| 10.8 | `GET` | `/metrics` | Prometheus-compatible metrics endpoint |

---

## 4. Complete End-to-End Scenario

Here's a **realistic example** of using the entire system to build a customer support agent:

```
═══════════════════════════════════════════════════════════════
  SCENARIO: Building an AI Customer Support Agent
═══════════════════════════════════════════════════════════════

STEP 1: Verify System Health
─────────────────────────────
GET /health                                          → { status: "ok" }

STEP 2: Create a Conversation
──────────────────────────────
POST /conversations
  Body: { "agent_id": "support-bot-v1", "metadata": { "customer": "acme-corp" } }
  → Returns: { "id": "conv-001", ... }

STEP 3: Ingest Knowledge Base Documents
────────────────────────────────────────
POST /conversations/conv-001/ingest/document
  Body: (multipart) product-manual.pdf
  → Parses → Chunks → Embeds → Stores as system messages

POST /conversations/conv-001/ingest/document
  Body: (multipart) faq.md
  → Same pipeline

POST /conversations/conv-001/ingest/spreadsheet
  Body: (multipart) pricing.csv
  → Converts to markdown tables → Embeds → Stores

STEP 4: Create Agent Session
──────────────────────────────
POST /sessions
  Body: { "agent_id": "support-bot-v1" }
  → Returns: { "id": "session-001", "status": "PENDING" }

STEP 5: Generate Execution Plan
─────────────────────────────────
POST /sessions/session-001/plan/generate
  Body: {
    "goal": "Handle customer support queries using product knowledge base",
    "context": "Customer is from Acme Corp, enterprise tier",
    "available_tools": ["web_search", "knowledge_retrieval", "ticket_create"]
  }
  → Returns plan with steps

STEP 6: Start the Session
──────────────────────────
POST /sessions/session-001/start
  → Status: PENDING → RUNNING

STEP 7: Chat Interaction (Multiple Rounds)
───────────────────────────────────────────

Round 1:
POST /conversations/conv-001/chat
  Body: { "message": "How do I reset my API key?" }
  → Routes to "rag" (needs knowledge base)
  → Retrieves: STM (empty), Summaries (none), Vectors (matches from product manual)
  → LLM responds with API key reset instructions
  → Returns: { assistant_message: "To reset your API key, go to...", route: { type: "rag" } }

Round 2:
POST /conversations/conv-001/chat
  Body: { "message": "What's the rate limit for enterprise tier?" }
  → Routes to "rag"
  → Retrieves: STM (previous Q&A), Vectors (matches from pricing.csv)
  → LLM responds with enterprise rate limits
  → Returns: { assistant_message: "Enterprise tier includes...", route: { type: "rag" } }

Round 3:
POST /conversations/conv-001/chat
  Body: { "message": "Thanks, that's helpful" }
  → Routes to "direct" (no context needed)
  → Returns: { assistant_message: "You're welcome!...", route: { type: "direct" } }

STEP 8: Check Memory State
───────────────────────────
GET /memory/conv-001/context
  → Returns assembled 3-tier context:
    { stm_messages: 6, summaries: 0, vector_results: 0, total_tokens: 380 }

STEP 9: After Many Messages, Summarization Triggers Automatically
──────────────────────────────────────────────────────────────────
[After ~10+ messages, token count exceeds threshold]
POST /conversations/conv-001/chat
  Body: { "message": "Can I upgrade my plan?" }
  → Response includes: { summarization_triggered: true }
  → Old messages compressed into a structured summary

STEP 10: Agent Wants to Create a Support Ticket (Needs Approval)
─────────────────────────────────────────────────────────────────
POST /sessions/session-001/validation/approvals
  Body: {
    "action_type": "create_ticket",
    "description": "Create priority ticket for Acme Corp plan upgrade",
    "action_payload": { "priority": "HIGH", "subject": "Plan upgrade request" },
    "risk_level": "MEDIUM"
  }
  → Session PAUSED, waiting for human approval

[Human approves]
POST /sessions/session-001/validation/approvals/:approvalId/approve
  Body: { "reviewed_by": "support-lead@company.com" }
  → Session RESUMED

STEP 11: Log the Tool Call
───────────────────────────
POST /sessions/session-001/tool-calls
  Body: { "idempotency_key": "ticket-001", "tool_name": "ticket_create",
          "input": { "subject": "Plan upgrade", "priority": "HIGH" } }

PATCH /sessions/tool-calls/:toolCallId/complete
  Body: { "output": { "ticket_id": "TICKET-5678" }, "status": "success" }

STEP 12: Complete the Session
──────────────────────────────
POST /sessions/session-001/complete
  → Status: RUNNING → COMPLETED

STEP 13: Evaluate Performance
──────────────────────────────
GET /evaluation/costs/conversations/conv-001
  → { total_input_tokens: 2500, total_output_tokens: 1200, estimated_cost: "$0.003" }

POST /evaluation/judge
  Body: { "query": "How do I reset my API key?",
          "response": "To reset your API key, go to...",
          "context": "..." }
  → { score: 0.92, reasoning: "Accurate, complete, well-referenced" }

POST /evaluation/retrieval
  Body: { "retrieved": ["chunk-1", "chunk-3", "chunk-7"],
          "relevant": ["chunk-1", "chunk-3", "chunk-5"] }
  → { precision: 0.67, recall: 0.67, f1: 0.67 }
```

---

## 5. API Endpoint Reference

### Complete Endpoint List (All 70+ Endpoints)

#### Root & Health
| Method | Endpoint | Purpose |
|--------|----------|---------|
| `GET` | `/` | Hello endpoint |
| `GET` | `/health` | Full health check |
| `GET` | `/health/db` | Database health |
| `GET` | `/health/redis` | Redis health |
| `GET` | `/metrics` | Prometheus metrics |

#### Conversations (`/conversations`)
| Method | Endpoint | Purpose |
|--------|----------|---------|
| `POST` | `/conversations` | Create conversation |
| `GET` | `/conversations` | List conversations |
| `GET` | `/conversations/:id` | Get conversation |
| `DELETE` | `/conversations/:id` | Delete conversation |
| `POST` | `/conversations/:id/messages` | Add message |
| `GET` | `/conversations/:id/messages` | List messages |
| `GET` | `/conversations/:id/messages/:msgId` | Get message |

#### Chat (`/conversations/:id/chat`)
| Method | Endpoint | Purpose |
|--------|----------|---------|
| `POST` | `/conversations/:id/chat` | Chat with memory + RAG |

#### Memory (`/memory`)
| Method | Endpoint | Purpose |
|--------|----------|---------|
| `GET` | `/memory/:id/context` | Get memory context (JSON) |
| `GET` | `/memory/:id/context/formatted` | Get formatted context |
| `POST` | `/memory/:id/summarize` | Trigger summarization |

#### Data Ingestion (`/conversations/:id/ingest`)
| Method | Endpoint | Purpose |
|--------|----------|---------|
| `POST` | `/conversations/:id/ingest/document` | Ingest document |
| `POST` | `/conversations/:id/ingest/code` | Ingest code |
| `POST` | `/conversations/:id/ingest/spreadsheet` | Ingest spreadsheet |
| `POST` | `/conversations/:id/ingest/image` | Ingest image |
| `POST` | `/conversations/:id/ingest/image/ocr` | OCR image |
| `POST` | `/conversations/:id/ingest/image/full` | OCR + describe image |
| `POST` | `/conversations/:id/ingest/auto` | Auto-detect & ingest |

#### Data Processing (`/data-processing`)
| Method | Endpoint | Purpose |
|--------|----------|---------|
| `POST` | `/data-processing/parse` | Parse document |
| `POST` | `/data-processing/process` | Full processing pipeline |
| `POST` | `/data-processing/extract-keywords` | Extract keywords |
| `POST` | `/data-processing/generate-questions` | Generate questions (HyDE) |

#### Agent Sessions (`/sessions`)
| Method | Endpoint | Purpose |
|--------|----------|---------|
| `POST` | `/sessions` | Create session |
| `GET` | `/sessions/:id` | Get session |
| `GET` | `/sessions?agent_id=x` | List sessions by agent |
| `POST` | `/sessions/:id/start` | Start session |
| `POST` | `/sessions/:id/pause` | Pause session |
| `POST` | `/sessions/:id/complete` | Complete session |
| `POST` | `/sessions/:id/fail` | Fail session |
| `POST` | `/sessions/:id/recover` | Recover session |
| `POST` | `/sessions/:id/advance` | Advance step |
| `PATCH` | `/sessions/:id/state` | Update state |
| `POST` | `/sessions/:id/tool-calls` | Log tool call |
| `PATCH` | `/sessions/tool-calls/:id/complete` | Complete tool call |
| `GET` | `/sessions/:id/tool-calls` | List tool calls |

#### Planner (`/sessions/:id/plan`)
| Method | Endpoint | Purpose |
|--------|----------|---------|
| `POST` | `/sessions/:id/plan/generate` | Generate plan |
| `GET` | `/sessions/:id/plan` | Get plan |
| `GET` | `/sessions/:id/plan/next-step` | Get next step |
| `POST` | `/sessions/:id/plan/steps/:idx/start` | Start step |
| `POST` | `/sessions/:id/plan/steps/complete` | Complete step |
| `GET` | `/sessions/:id/plan/status` | Plan status |

#### Human Validation (`/sessions/:id/validation`)
| Method | Endpoint | Purpose |
|--------|----------|---------|
| `POST` | `.../approvals` | Request approval |
| `GET` | `.../approvals` | List approvals |
| `GET` | `.../approvals/:id` | Get approval |
| `POST` | `.../approvals/:id/approve` | Approve |
| `POST` | `.../approvals/:id/reject` | Reject |
| `GET` | `.../approvals/blocked` | Check blocked |
| `POST` | `.../reviews` | Create review |
| `GET` | `.../reviews` | List reviews |
| `GET` | `.../reviews/stats` | Review stats |
| `PUT` | `.../reviews/:id` | Update review |
| `POST` | `.../directives` | Issue directive |
| `GET` | `.../directives` | List directives |
| `GET` | `.../directives/overview` | Strategic overview |
| `GET` | `.../directives/:id` | Get directive |
| `POST` | `.../directives/:id/supersede` | Supersede |
| `POST` | `.../directives/:id/cancel` | Cancel |

#### Multi-Agent
| Method | Endpoint | Purpose |
|--------|----------|---------|
| `POST` | `/sessions/:id/orchestrate` | Create orchestration |
| `POST` | `/orchestrations/:id/execute` | Execute orchestration |
| `GET` | `/orchestrations/:id` | Get orchestration |
| `GET` | `/orchestrations/:id/agents` | Get agents |
| `PUT` | `/orchestrations/:id/tasks/:taskId` | Update sub-task |
| `POST` | `/agents/messages` | Send agent message |
| `POST` | `/agents/broadcast` | Broadcast to channel |
| `GET` | `/agents/:id/inbox` | Get inbox |
| `GET` | `/agents/channels/:channel` | Get channel msgs |
| `POST` | `/agents/:id/inbox/clear` | Clear inbox |
| `POST` | `/agents/shared-context/:id` | Set shared context |
| `GET` | `/agents/shared-context/:id` | Get shared context |
| `POST` | `/sessions/:id/delegate` | Delegate task |
| `POST` | `/delegations/:id/result` | Report result |
| `GET` | `/delegations/:id` | Get delegation |
| `GET` | `/sessions/:id/delegations` | Session delegations |
| `GET` | `/agents/:id/delegations/pending` | Pending delegations |

#### Evaluation (`/evaluation`)
| Method | Endpoint | Purpose |
|--------|----------|---------|
| `GET` | `/evaluation/costs/global` | Global costs |
| `GET` | `/evaluation/costs/conversations/:id` | Conversation costs |
| `GET` | `/evaluation/costs/conversations/:id/range` | Costs by date range |
| `POST` | `/evaluation/costs/estimate` | Estimate cost |
| `POST` | `/evaluation/judge` | Judge response |
| `POST` | `/evaluation/judge/batch` | Batch judge |
| `POST` | `/evaluation/retrieval` | Retrieval metrics |

---

## 6. Module Dependency Graph

```
                         ┌──────────────┐
                         │  AppModule   │
                         └──────┬───────┘
                                │
        ┌───────────┬───────────┼───────────┬──────────────┐
        │           │           │           │              │
   ┌────▼────┐ ┌────▼────┐ ┌───▼───┐ ┌────▼─────┐ ┌─────▼──────┐
   │  Chat   │ │ Agent   │ │Multi  │ │ Human    │ │ Data       │
   │ Module  │ │Session  │ │Agent  │ │Validation│ │Source      │
   └────┬────┘ │Module   │ │Module │ │Module    │ │Module      │
        │      └────┬────┘ └───┬───┘ └────┬─────┘ └─────┬──────┘
        │           │          │          │              │
   ┌────▼────────┐  │     ┌───▼───┐      │        ┌─────▼──────┐
   │Conversation │  │     │Agent  │◄─────┘        │ Data       │
   │  Module     │  │     │Session│               │Processing  │
   └────┬────────┘  │     │Module │               │Module      │
        │           │     └───────┘               └─────┬──────┘
   ┌────▼────────┐  │                                   │
   │  Memory     │  │     ┌─────────┐                   │
   │  Module     │  │     │Planner  │                   │
   └────┬────────┘  │     │Module   │──────►AgentSession│
        │           │     └─────────┘                   │
   ┌────┼────────┐                                      │
   │    │        │    ┌────────────┐                     │
┌──▼─┐┌─▼──┐┌───▼─┐  │ Evaluation │                     │
│STM ││Emb ││Sum  │  │ Module     │                     │
│Mod ││Mod ││Mod  │  └─────┬──────┘                     │
└────┘└────┘└─────┘        │                             │
                     ┌─────▼──────┐               ┌─────▼──────┐
                     │  Token     │◄──────────────│  Token     │
                     │  Counter   │               │  Counter   │
                     │  Module    │               │  Module    │
                     └────────────┘               └────────────┘

  Global Modules (available everywhere):
  ┌──────────────┐  ┌──────────────┐  ┌──────────────┐
  │ ConfigModule │  │ RedisModule  │  │Observability │
  └──────────────┘  └──────────────┘  └──────────────┘
```

---

## 7. Database Entity Relationship

```
┌─────────────────┐     ┌──────────────────┐     ┌──────────────────┐
│  Conversation    │     │    Message        │     │   Embedding      │
│─────────────────│     │──────────────────│     │──────────────────│
│ id (UUID, PK)   │◄───┐│ id (UUID, PK)    │◄───┐│ id (UUID, PK)    │
│ agent_id         │    ││ conversation_id   │────┘│ message_id (FK)  │
│ metadata (JSON)  │    ││ role (enum)       │     │ vector (pgvector)│
│ created_at       │    ││ content (text)    │     │ model (string)   │
│ updated_at       │    ││ token_count (int) │     │ created_at       │
│ deleted_at       │    ││ metadata (JSON)   │     └──────────────────┘
└─────────────────┘    ││ created_at        │
                       │└──────────────────┘
                       │
                       │┌──────────────────┐
                       ││    Summary        │
                       ││──────────────────│
                       └│ id (UUID, PK)    │
                        │ conversation_id   │
                        │ intent (text)     │
                        │ decisions (text)  │
                        │ open_tasks (text) │
                        │ context_notes     │
                        │ content (text)    │
                        │ token_count       │
                        │ from_message_id   │
                        │ to_message_id     │
                        └──────────────────┘

┌─────────────────┐     ┌──────────────────┐
│  AgentSession    │     │  ToolCallLog     │
│─────────────────│     │──────────────────│
│ id (UUID, PK)   │◄───┐│ id (UUID, PK)    │
│ agent_id         │    ││ session_id (FK)  │
│ status (enum)    │    ││ idempotency_key  │
│ plan (JSON)      │    ││ tool_name        │
│ current_step     │    ││ input (JSON)     │
│ state (JSON)     │    ││ output (JSON)    │
│ worker_id        │    ││ status (string)  │
│ version (int)    │    ││ step_index       │
│ error (text)     │    ││ completed_at     │
│ started_at       │    │└──────────────────┘
│ completed_at     │    │
└─────────────────┘    │┌──────────────────┐
                       ││ ApprovalRequest  │
                       ││──────────────────│
                       └│ id (UUID, PK)    │
                        │ session_id (FK)  │
                        │ action_type      │
                        │ description      │
                        │ action_payload   │
                        │ risk_level (enum)│
                        │ status (enum)    │
                        │ reviewed_by      │
                        │ review_comment   │
                        │ expires_at       │
                        │ step_index       │
                        └──────────────────┘

┌──────────────────┐     ┌──────────────────────┐
│  AuditReview     │     │ StrategicDirective   │
│──────────────────│     │──────────────────────│
│ id (UUID, PK)    │     │ id (UUID, PK)        │
│ session_id (FK)  │     │ session_id (FK)      │
│ tool_call_id     │     │ type (enum)          │
│ step_index       │     │ content (text)       │
│ action_summary   │     │ priority (int)       │
│ action_output    │     │ status (enum)        │
│ verdict (enum)   │     │ issued_by            │
│ feedback (text)  │     │ rationale            │
│ reviewer         │     │ metadata (JSON)      │
│ tags (text[])    │     └──────────────────────┘
└──────────────────┘
```

---

## 8. Configuration Reference

| Config Key | Default | Purpose |
|-----------|---------|---------|
| `app.port` | `3000` | Server port |
| `database.host` | — | PostgreSQL host |
| `database.port` | `5432` | PostgreSQL port |
| `database.user` | — | PostgreSQL user |
| `database.password` | — | PostgreSQL password |
| `database.name` | — | PostgreSQL database name |
| `redis.host` | `localhost` | Redis host |
| `redis.port` | `6379` | Redis port |
| `ollama.baseUrl` | `http://localhost:11434` | Ollama API base URL |
| `ollama.chatModel` | `llama3.1:latest` | LLM model for chat |
| `ollama.embeddingModel` | `nomic-embed-text` | Model for embeddings |
| `memory.tokenThreshold` | `500` | Token count before auto-summarization |
| `memory.tokenSafetyBuffer` | `50` | Buffer subtracted from threshold |
| `memory.stmWindowSize` | `10` | Number of recent messages in STM |
| `memory.stmTtlSeconds` | `86400` (24h) | STM Redis TTL |
| `router.confidenceThreshold` | `0.6` | Min confidence for routing decision |

**Token Budget Allocation:**
| Tier | Percentage | Purpose |
|------|-----------|---------|
| STM (Short-Term Memory) | 40% | Recent conversation messages |
| Summary | 20% | Compressed older context |
| Vector (Embeddings) | 30% | Semantically similar past messages |
| System | 10% | System prompts and overhead |

---

## Summary: The 10-Phase Workflow at a Glance

```
Phase 1: Health Check         →  GET /health
Phase 2: Create Conversation  →  POST /conversations
Phase 3: Chat with Memory     →  POST /conversations/:id/chat  ★ CORE FLOW
Phase 4: Memory Management    →  GET /memory/:id/context
Phase 5: Data Ingestion       →  POST /conversations/:id/ingest/*
Phase 6: Agent Sessions       →  POST /sessions → start → advance → complete
Phase 7: Plan & Execute       →  POST /sessions/:id/plan/generate → execute steps
Phase 8: Human Validation     →  POST /sessions/:id/validation/approvals
Phase 9: Multi-Agent          →  POST /sessions/:id/orchestrate → execute
Phase 10: Evaluation          →  GET /evaluation/costs/* | POST /evaluation/judge
```

Each phase builds on the previous ones. The **minimum viable flow** is Phases 1-3 (health check → create conversation → chat). Everything else adds capabilities on top.
