# SupportIQ

AI-powered, multi-tenant customer support platform. Each company gets its own workspace with a RAG chatbot trained on its documents, an embeddable website chat widget, a real-time shared inbox with human handover, tickets with full status history, order tracking, and live analytics.

![Dashboard](docs/screenshots/dashboard.png)

## What it does

- **Multi-tenant SaaS:** company registration, Super Admin approval, 5 roles (Owner, Admin, Manager, Agent, Analyst), invitations, audit log, plans and usage limits.
- **RAG chatbot:** upload PDF, DOCX, TXT or paste text. Answers come only from the company's own documents, with sources, in English, Hindi and Hinglish. If the answer is not in the documents, the bot offers a human instead of guessing.
- **Website widget:** one `<script>` tag adds the chat bubble to any site. Protected by a public site key and a per-company domain allowlist.
- **AI to human handover:** a state machine (`AI -> HUMAN_REQUESTED -> HUMAN -> AI`). The moment an agent replies, the AI goes silent. The switch is a conditional database update inside a transaction, so the AI and an agent can never both answer.
- **Real-time inbox:** server-sent events push new messages without a refresh. Internal notes are never visible to customers.
- **Tickets:** 8 statuses with enforced transitions, priority, category, assignment, and an event log of every status change. Reopened tickets keep their identity.
- **Analytics:** ticket and conversation stats from real SQL, IST date ranges, AI vs human resolution, agent performance.
- **Order tracking:** provider adapter (CSV import, Shopify). The customer must prove ownership (order number plus email or phone) before details are shown. Order data never goes to the LLM.
- **Super Admin:** platform overview, system health, company detail, plans.
- **Auth:** bcrypt, httpOnly JWT cookie, password reset, login lockout.

## Architecture

```mermaid
flowchart LR
  V[Visitor on any website] -->|widget.js| API
  A[Agents and admins] --> WEB[Next.js app]
  WEB -->|REST + SSE| API[Express API]
  API --> PG[(PostgreSQL)]
  API -->|internal key| AI[FastAPI AI service]
  AI --> Q[(Qdrant)]
  AI --> LLM[Gemini]
  API --> ORD[Order providers: CSV, Shopify]
```

## Tech stack

| Area | Technologies |
|---|---|
| Frontend | Next.js, React, TypeScript, Tailwind CSS, shadcn/ui, Recharts |
| Backend | Node.js, Express, TypeScript, Zod, Prisma |
| Database | PostgreSQL |
| AI service | Python, FastAPI, fastembed (multilingual embeddings), LangChain text splitters |
| Vector search | Qdrant |
| LLM | Gemini behind a provider interface (easy to swap) |
| Testing | Vitest, Supertest |
| Infra | Docker Compose, pnpm workspaces |

## Engineering decisions

- **Tenant isolation at the API layer.** The organization comes only from the authenticated user's membership, never from the request. Every query filters by `orgId` and every vector search filters by `org_id`. Automated tests prove company B cannot read, change or search company A's data.
- **Invite and reset tokens** are random, stored only as SHA-256 hashes, single use and expiring.
- **Handover without races.** AI replies are written with a conditional update (`WHERE mode = AI`) in a transaction, so an agent takeover always wins.
- **Safe delete.** Vectors are removed before the database row, so the AI never answers from a deleted policy.
- **Order privacy.** Order replies are built from a template, not by the LLM. A failed verification always gives the same answer, so order numbers cannot be probed.
- **Integration secrets** are encrypted with AES-256-GCM. Store domains are validated strictly (SSRF protection).
- **Usage is derived** from real tables rather than stored counters, so it cannot drift.
- **Graceful degradation.** If the AI service or an order provider is down, or a plan limit is reached, the customer is offered a human instead of an invented answer.

## Run locally

Requirements: Node 22+, pnpm, Python 3.12, Docker Desktop.

```bash
git clone https://github.com/SatyamMaurya7/supportiq.git
cd supportiq
pnpm install

cp .env.example .env            # Windows: copy .env.example .env
# edit .env: JWT_SECRET, AI_INTERNAL_KEY, INTEGRATION_KEY, SUPERADMIN_*, GEMINI_API_KEY, GEMINI_MODEL
cp .env apps/api/.env && cp .env services/ai/.env && cp .env packages/db/.env
echo "NEXT_PUBLIC_API_URL=http://localhost:4000" > apps/web/.env.local

docker compose up -d
pnpm --filter @supportiq/db exec prisma migrate deploy
pnpm seed:admin
pnpm seed:plans
pnpm seed:demo                   # optional: demo data for the dashboard charts
```

Generate secrets with `node -e "console.log(require('crypto').randomBytes(32).toString('hex'))"` (`JWT_SECRET` can be 48 bytes; `INTEGRATION_KEY` must be exactly 32 bytes, 64 hex characters).

Run the three services in separate terminals:

```bash
# AI service
cd services/ai
python -m venv .venv
.venv\Scripts\activate          # Mac/Linux: source .venv/bin/activate
pip install -r requirements.txt
uvicorn app.main:app --reload --port 8000

# API
pnpm dev:api                    # http://localhost:4000/health

# Web
pnpm dev:web                    # http://localhost:3000
```

Register a company at `/register`, approve it from the Super Admin account, then open `http://localhost:3000/widget-demo.html` (paste your site key from the Widget page) to try the chat.

## Tests

```bash
pnpm test:api       # needs Docker (PostgreSQL); the AI service is mocked
```

REPLACE_WITH_COUNT tests cover tenant isolation, RBAC and privilege escalation, invitations, inbox and realtime isolation, the knowledge base, the widget and handover state machine, tickets and status history, analytics numbers, order verification, CSV import, password reset and plan limits.

## Screenshots

| | |
|---|---|
| ![Inbox](docs/screenshots/inbox.png) | ![Widget](docs/screenshots/widget.png) |
| ![Tickets](docs/screenshots/ticket.png) | ![Knowledge](docs/screenshots/knowledge.png) |

## Known limitations

- Visitor chat uses polling (3 s); the agent inbox uses SSE with an in-memory bus, so running several API instances needs Redis pub/sub.
- The Shopify adapter is verified with mocked API responses, not a live store.
- Emails are printed to the API log in development; SMTP is not wired yet.
- No payments: plans and limits exist, billing does not.
- Scanned PDFs need OCR, which is not supported.

## Roadmap

WhatsApp Business Cloud API, WooCommerce adapter, CSAT surveys, SLA timers, email channel, MFA.

## Author

Satyam Maurya