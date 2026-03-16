# Mem_RAG System — DFD & Workflow Diagrams

---

## 1. Level 0 DFD — System Context Diagram

```mermaid
graph LR
    User([👤 User / Client])
    Admin([👤 Admin / Reviewer])

    subgraph Mem_RAG System
        API[Mem_RAG Backend API]
    end

    Ollama[(Ollama LLM\nllama3.1 + nomic-embed-text)]
    PG[(PostgreSQL\n+ pgvector)]
    Redis[(Redis Cache)]

    User -->|Chat messages, File uploads| API
    API -->|Chat responses, Memory stats| User
    Admin -->|Approve / Reject actions| API
    API -->|Approval requests| Admin
    API <-->|Chat completion, Embeddings| Ollama
    API <-->|Messages, Summaries, Vectors| PG
    API <-->|STM, Locks, Token counts| Redis
```

---

## 2. Level 1 DFD — Major Subsystems

```mermaid
graph TB
    User([👤 User])
    Admin([👤 Admin])

    subgraph "Mem_RAG Backend"
        Chat[Chat Service]
        Router[Conditional Router]
        Memory[Memory Retrieval\nOrchestrator]
        STM[STM Service\nTier 1]
        Summarization[Summarization Service\nTier 2]
        Embedding[Embedding Service\nTier 3]
        TokenCounter[Token Counter\n& Budget Allocator]
        Conversation[Conversation Service]
        Ingestion[Document Ingestion]
        AgentSession[Agent Session\nManager]
        Planner[Planner Service]
        MultiAgent[Multi-Agent\nOrchestrator]
        Gatekeeper[Gatekeeper /\nHuman Validation]
        Evaluation[LLM Judge\nEvaluator]
    end

    Ollama[(Ollama LLM)]
    PG[(PostgreSQL + pgvector)]
    Redis[(Redis)]

    User -->|POST /chat| Chat
    User -->|POST /ingest| Ingestion
    User -->|CRUD| Conversation
    Admin -->|Approve/Reject| Gatekeeper

    Chat --> Router
    Router -->|classify query| Ollama
    Router -->|route type| Chat

    Chat -->|RAG/SUMMARIZE| Memory
    Memory --> STM
    Memory --> Summarization
    Memory --> Embedding
    Memory --> TokenCounter

    STM <--> Redis
    Summarization <--> PG
    Summarization -->|generate summary| Ollama
    Embedding <-->|vectors| PG
    Embedding -->|generate embedding| Ollama

    Chat -->|save message| Conversation
    Conversation <--> PG
    Conversation -->|push STM| Redis

    Chat -->|generate response| Ollama
    Chat -->|check threshold| TokenCounter
    TokenCounter <--> Redis

    Ingestion -->|parse, chunk| PG
    Ingestion -->|batch embed| Embedding

    AgentSession <--> PG
    AgentSession <-->|locks, heartbeats| Redis
    AgentSession --> Gatekeeper
    Planner --> AgentSession
    Planner -->|generate plan| Ollama
    MultiAgent --> AgentSession

    Evaluation -->|judge quality| Ollama
```

---

## 3. Three-Tier Memory — Data Flow Diagram

```mermaid
graph TB
    subgraph "Token Budget Allocation"
        Budget[Total Budget: 3800 tokens]
        Budget --> STM_B["STM: 40% = 1520 tokens"]
        Budget --> SUM_B["Summary: 20% = 760 tokens"]
        Budget --> VEC_B["Vector: 30% = 1140 tokens"]
        Budget --> SYS_B["System: 10% = 380 tokens"]
    end

    Query[User Query]

    subgraph "Tier 1 — Short-Term Memory"
        STM_R[Redis List\nmem:stm:convId]
        STM_S[STM Service]
        STM_R -->|last 10 messages\nnewest-first| STM_S
    end

    subgraph "Tier 2 — Summary Memory"
        SUM_T[summaries table\nPostgreSQL]
        SUM_S[Summarization Service]
        SUM_T -->|structured summaries\nnewest-first| SUM_S
    end

    subgraph "Tier 3 — Vector / Semantic Memory"
        VEC_T[embeddings table\npgvector]
        VEC_S[Embedding Service]
        VEC_T -->|cosine similarity\ntop-20 results| VEC_S
    end

    Query --> STM_S
    Query --> SUM_S
    Query --> VEC_S

    STM_S --> Merge[Memory Retrieval\nOrchestrator]
    SUM_S --> Merge
    VEC_S --> Merge

    Merge --> Redistribute{Surplus\nRedistribution?}
    Redistribute -->|unused budget\nvector → summary| FinalCtx[Assembled Context\nfor LLM Prompt]
```

---

## 4. Chat Request — End-to-End Workflow

```mermaid
sequenceDiagram
    participant U as User
    participant API as Chat Controller
    participant Conv as Conversation Service
    participant R as Redis (STM)
    participant Router as Conditional Router
    participant Mem as Memory Retrieval
    participant STM as STM Service
    participant Sum as Summarization Svc
    participant Emb as Embedding Service
    participant TC as Token Counter
    participant LLM as Ollama LLM
    participant PG as PostgreSQL

    U->>API: POST /conversations/:id/chat {content}

    rect rgb(230, 245, 255)
        Note over API,PG: 1. Save User Message
        API->>TC: count tokens(content)
        API->>PG: INSERT message
        API->>R: RPUSH to STM + LTRIM window
        API->>R: INCR token count
    end

    rect rgb(255, 245, 230)
        Note over API,LLM: 2. Fire-and-Forget Embedding
        API-->>Emb: generate embedding (async)
        Emb-->>LLM: POST /api/embed
        Emb-->>PG: INSERT embedding vector
    end

    rect rgb(230, 255, 230)
        Note over API,LLM: 3. Classify Query
        API->>Router: classifyQuery(content)
        Router->>LLM: POST /api/chat (classification prompt)
        LLM-->>Router: {type: RAG, confidence: 0.9}
        Router-->>API: RouteType.RAG
    end

    rect rgb(245, 230, 255)
        Note over API,PG: 4. Retrieve Memory (parallel)
        API->>Mem: retrieveContext(convId, query)
        Mem->>TC: allocateBudget()
        par STM Retrieval
            Mem->>STM: retrieve(convId, budget)
            STM->>R: LRANGE stm list
            R-->>STM: recent messages
        and Summary Retrieval
            Mem->>Sum: retrieve(convId, budget)
            Sum->>PG: SELECT summaries
            PG-->>Sum: summaries
        and Vector Retrieval
            Mem->>Emb: search(convId, query, budget)
            Emb->>LLM: embed query
            Emb->>PG: cosine similarity search
            PG-->>Emb: similar messages
        end
        Mem->>Mem: redistribute surplus budget
        Mem-->>API: assembled context
    end

    rect rgb(255, 230, 230)
        Note over API,LLM: 5. Generate Response
        API->>LLM: POST /api/chat (system + context + user msg)
        LLM-->>API: assistant response
    end

    rect rgb(230, 245, 255)
        Note over API,PG: 6. Save Assistant Response
        API->>TC: count tokens(response)
        API->>PG: INSERT assistant message
        API->>R: RPUSH to STM
        API-->>Emb: generate embedding (async)
    end

    rect rgb(255, 255, 230)
        Note over API,PG: 7. Check Summarization Threshold
        API->>TC: shouldSummarize?(convId)
        TC->>R: GET token count
        alt tokens >= 4000 threshold
            API->>Sum: summarizeConversation(convId)
            Sum->>PG: SELECT unsummarized messages
            Sum->>LLM: generate structured summary
            Sum->>PG: INSERT summary
        end
    end

    API-->>U: ChatResponse {message, route, memory_used, summarization_triggered}
```

---

## 5. Agent Session — State Machine Diagram

```mermaid
stateDiagram-v2
    [*] --> PENDING: create()

    PENDING --> RUNNING: start()

    RUNNING --> PAUSED: pause()\n[approval needed]
    RUNNING --> COMPLETED: complete()
    RUNNING --> FAILED: fail()

    PAUSED --> RUNNING: resume()\n[approved]
    PAUSED --> FAILED: fail()

    FAILED --> RECOVERING: recover()

    RECOVERING --> RUNNING: start()\n[re-plan if needed]

    COMPLETED --> [*]
```

---

## 6. Document Ingestion Pipeline

```mermaid
graph TB
    Upload[File Upload\nPDF / DOCX / CSV / TXT]

    subgraph "Ingestion Pipeline"
        Parse[Parse File\npdf-parse / mammoth / xlsx]
        Analyze[Analyze Structure\nparagraphs, tables, headings, code]
        Chunk[Chunk Content\n512 tokens, with overlap]
        Enrich[Enrich Metadata\nkeywords + HyDE questions]
        Store[Store as System Messages\nin conversation]
        Embed[Batch Generate Embeddings\nvia Ollama nomic-embed-text]
    end

    PG[(PostgreSQL)]
    Ollama[(Ollama)]

    Upload --> Parse --> Analyze --> Chunk --> Enrich
    Enrich -->|keywords| Ollama
    Enrich --> Store --> PG
    Store --> Embed
    Embed -->|embed chunks| Ollama
    Embed -->|store vectors| PG
```

---

## 7. Multi-Agent Orchestration

```mermaid
graph TB
    User([User])
    User -->|POST /orchestrations| Orch[Orchestrator Service]

    Orch --> Strategy{Execution\nStrategy?}

    Strategy -->|SEQUENTIAL| Seq[Run tasks\none-by-one]
    Strategy -->|PARALLEL| Par[Run all tasks\nconcurrently]
    Strategy -->|PIPELINE| Pipe[Chain output\nas next input]

    Seq --> A1[Agent Session 1]
    Seq --> A2[Agent Session 2]
    Seq --> A3[Agent Session 3]

    Par --> B1[Agent Session 1]
    Par --> B2[Agent Session 2]
    Par --> B3[Agent Session 3]

    Pipe --> C1[Agent Session 1] -->|output| C2[Agent Session 2] -->|output| C3[Agent Session 3]

    subgraph "Each Agent Session"
        Plan[Planner generates steps]
        Exec[Execute steps]
        Tool[Log tool calls]
        Gate{Needs\napproval?}
        Gate -->|Yes| Pause[PAUSE → Human Review]
        Gate -->|No| Next[Continue]
    end

    A1 & A2 & A3 & B1 & B2 & B3 & C1 & C2 & C3 --> Plan
```

---

## 8. Human Validation / Approval Workflow

```mermaid
sequenceDiagram
    participant Agent as Agent Session
    participant GK as Gatekeeper Service
    participant PG as PostgreSQL
    participant Admin as Human Reviewer

    Agent->>GK: requestApproval(action, risk_level)
    GK->>GK: assess risk (LOW/MEDIUM/HIGH/CRITICAL)
    GK->>PG: INSERT approval_request (status: PENDING)
    GK->>Agent: pause session (RUNNING → PAUSED)

    Admin->>GK: GET /approvals (list pending)
    GK-->>Admin: approval requests

    alt Approved
        Admin->>GK: PATCH /approvals/:id/approve
        GK->>PG: UPDATE status = APPROVED
        GK-->>Agent: resume session (PAUSED → RUNNING)
    else Rejected
        Admin->>GK: PATCH /approvals/:id/reject
        GK->>PG: UPDATE status = REJECTED
        GK-->>Agent: handle rejection
    end
```

---

## 9. Query Routing Decision Flow

```mermaid
graph TB
    Input[User Message]
    Input --> Classify[Conditional Router\nLLM Classification]

    Classify --> Decision{Route Type?}

    Decision -->|DIRECT\nGreetings, thanks| Direct[No Memory Retrieval\nDirect LLM Response\nTemp: 0.7]

    Decision -->|RAG\nFactual, follow-ups| RAG[Full 3-Tier Memory\nContext Assembly\nTemp: 0.7]

    Decision -->|SUMMARIZE\nRecap, overview| Summarize[Full 3-Tier Memory\nSummary Generation\nTemp: 0.3]

    Decision -->|CLARIFY\nVague, ambiguous| Clarify[No Memory\nAsk Clarifying Question\nTemp: 0.5]

    Decision -->|Confidence < 0.6\nor LLM failure| Fallback[Default to RAG]

    style Direct fill:#e8f5e9
    style RAG fill:#e3f2fd
    style Summarize fill:#fff3e0
    style Clarify fill:#fce4ec
    style Fallback fill:#f5f5f5
```

---

## How to Render

1. **VS Code**: Install "Markdown Preview Mermaid Support" extension, then preview this file
2. **Online**: Paste individual diagram blocks at [mermaid.live](https://mermaid.live)
3. **GitHub**: Push this file — GitHub renders Mermaid natively in `.md` files
