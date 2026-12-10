# RecallPilot AI

Autonomous product recall investigation, human-in-the-loop approval governance, and supply-chain risk response platform built for the **Vlinder "Beyond the Chat Box" AI Agent Hackathon**.

> **Status: Phases 1–4 Implemented & Verified**
> 1. **Phase 1 – Foundation:** Enterprise MERN architecture, MongoDB schemas, interconnected synthetic supply-chain dataset, REST APIs, and responsive SaaS shell.
> 2. **Phase 2 – Autonomous Agent Engine & Reliability:** Central tool-calling AI investigator with 6 MongoDB verification tools, execution safety guardrails, persistence, rate-limit/timeout recovery, and **deterministic offline evidence report synthesis**.
> 3. **Phase 3 – Human Approval Center:** Authenticated RBAC operator sessions, separate human Approve/Reject vs. Execute workflows, duplicate-protection state machine, and allowlisted synthetic demo action execution.
> 4. **Phase 4 – Compliance Audit Logs:** Authenticated read-only audit timeline API and UI with search/filtering/pagination, event detail inspector, and application-level append-only immutability safeguards.

---

## 1. Problem Statement & Overview

When a potential product contamination or quality defect is reported, safety teams normally piece together evidence manually across product catalogs, batch lots, logistics manifests, warehouse receipts, distributor dispatches, and quality certificates. Delays or unverified assumptions create either unnecessary public disruption or dangerous continued distribution.

**RecallPilot AI** replaces ad-hoc manual investigation with an auditable, human-governed workflow:
- An autonomous AI investigator inspects real structured records in MongoDB via bounded allowlisted tools.
- Confirmed discrepancies (e.g., mismatched shipment quantities) are strictly separated from documentation gaps (e.g., missing certificates are **never** falsely treated as proof of contamination).
- When LLM synthesis hits rate limits or timeouts, a deterministic offline synthesizer compiles a grounded 16-section report purely from previously persisted successful tool outputs with **zero additional API calls**.
- Every corrective action requires explicit authenticated human approval before execution, and every governance decision and security denial is persisted to an append-only audit trail.

---

## 2. Key Features

- **Real-Time Supply-Chain Visibility:** Browse synthetic products, batches, chronological supply-chain events, compliance documents, and safety incidents (`/` dashboard, `/products`, `/batches`, `/batches/:batchId`, `/incidents`).
- **Autonomous AI Investigation Workspace (`/investigation`):** Launch an investigation from an incident or batch, monitor dynamic tool calls and raw outputs, resume in AI agent mode, or run **Generate Evidence Report (No AI Calls)** deterministically from collected evidence.
- **Human-in-the-Loop Approval Center (`/approvals`):** Submit AI recommendations for review without mutating the underlying report; inspect evidence references and decision history; enforce separate **Approve / Reject (mandatory reason)** and confirmed **Execute** actions.
- **Read-Only Audit Logs (`/audit-logs`):** KPI counts, multi-facet server-side filtering (`category`, `eventType`, `outcome`, `actor`, `investigationId`, `batchId`, date range, keyword search), sorting, pagination, and single-event metadata inspection.
- **Enterprise Safety Boundaries:** Prompt-injection defensive prompting, Zod payload/tool argument validation, `maxRetries: 0` quota protection, HMAC-SHA256 signed session tokens (`Bearer` + `HttpOnly` cookie), server-side RBAC, and Mongoose append-only hooks on `AuditLog`.

---

## 3. Architecture & Technology Stack

- **Frontend (`client/`)**: React 19, Vite 6, Tailwind CSS v4, Radix/shadcn UI primitives, React Router 7, Axios, Recharts, Sonner, Lucide React icons.
- **Backend (`server/`)**: Node.js (ESM), Express 4, MongoDB / Mongoose 8, OpenAI Node SDK (compatible with OpenAI Responses API & OpenRouter), Zod 3, CORS, dotenv, Node built-in `crypto` and `node:test`.

```text
recallpilot-ai/
├── client/
│   └── src/
│       ├── components/
│       │   ├── approval/      # Recommendation submission dialog
│       │   ├── auth/          # Operator sign-in & RBAC role switcher modal
│       │   ├── common/        # Status badges, loading/error/empty UI states
│       │   ├── incidents/     # Create incident modal
│       │   ├── investigation/ # Structured report viewer & tool call trace
│       │   └── ui/            # Tailwind v4 + Radix UI components
│       ├── context/           # Health telemetry & authenticated operator session
│       ├── hooks/             # Reusable API query hook
│       ├── layouts/           # Sidebar + top header AppShell
│       ├── pages/             # Dashboard, Products, Batches, BatchDetail,
│       │                      # Incidents, Investigation, Approvals, AuditLogs, SystemStatus
│       └── services/          # Axios client + REST API wrappers
├── server/
│   ├── src/
│   │   ├── agent/             # orchestrator, planner, toolRegistry, systemPrompt,
│   │   │                      # executionState, agentMemory, evidenceSynthesizer
│   │   ├── config/            # env validation, db connection, openai client, operators
│   │   ├── controllers/       # HTTP request handlers (Phases 1–4)
│   │   ├── middleware/        # auth/RBAC, Zod validator, errorHandler, requestLogger
│   │   ├── models/            # Product, Batch, SupplyChainEvent, Document,
│   │   │                      # Incident, Investigation, ApprovalRequest, AuditLog
│   │   ├── routes/            # Express route modules under /api/*
│   │   ├── seed/              # Synthetic demonstration dataset & CLI seed script
│   │   ├── services/          # Business logic, auditService, actionExecutorService
│   │   └── tools/             # Six Zod-validated MongoDB investigation tools
│   └── tests/                 # Offline node:test suites (temp local mongod, 0 LLM cost)
├── .env.example
└── .gitignore
```

---

## 4. Autonomous Investigation Workflow & Six Tools

### Investigation Loop (`server/src/agent/orchestrator.js`)
1. Receives an `incidentId` or `batchId` via `POST /api/investigations` and loads initial context from MongoDB.
2. Enters a bounded iteration loop (`AGENT_MAX_ITERATIONS`, default `8`) with `maxRetries: 0` and per-turn `AbortController` timeouts (`AGENT_TURN_TIMEOUT_MS`, `AGENT_TIMEOUT_MS`).
3. Passes allowlisted tool schemas and untrusted-data framing (`systemPrompt.js`) to the LLM (`planner.js`).
4. Executes selected tools only after Zod argument validation and duplicate-call guards (`executionState.js`), appending structured `toolCalls` and `evidenceRefs` directly to `Investigation` on every turn.
5. Continues until the model emits a grounded structured JSON report or hits a safe stopping condition (`INSUFFICIENT_EVIDENCE`, `MAX_ITERATIONS_REACHED`, `RATE_LIMITED`, `TIMED_OUT`, `OPENAI_API_ERROR`).

### Six Registered Investigation Tools (`server/src/tools/`)
1. `getBatchDetails` (`getBatchDetails.js`) — Retrieves batch status, manufacture/expiry dates, production quantity, and linked incident count.
2. `getProductDetails` (`getProductDetails.js`) — Retrieves SKU details, category, GTIN, and manufacturer metadata.
3. `traceBatchJourney` (`traceBatchJourney.js`) — Traces chronological supply-chain events from manufacturing through warehouses, distributors, and retailers.
4. `getShipmentRecords` (`getShipmentRecords.js`) — Evaluates dispatch/receipt quantities and detects quantity mismatches or unconfirmed transit drops.
5. `searchDocuments` (`searchDocuments.js`) — Lists batch documents (quality certificates, invoices, manifests, inspection/lab reports) and flags missing or inconsistent records.
6. `verifyDocument` (`verifyDocument.js`) — Validates individual document existence, verification status, `extractedData`, and reference integrity.

### Deterministic Evidence Synthesis & LLM Fallback (`evidenceSynthesizer.js`)
- Because all successful tool outputs are persisted incrementally on each turn, failed/timed-out/rate-limited investigations never lose collected evidence.
- Operators can call `POST /api/investigations/:id/resume` with `{ "mode": "deterministic" }` (or click **"Generate Evidence Report (No AI Calls)"** in the UI) to produce the complete 16-field structured JSON report purely from saved `SUCCESS` tool outputs, using safe `UNKNOWN` fallbacks when evidence is insufficient and **zero external LLM calls**.
- Agent-mode resume (`{ "mode": "agent" }`) strips provider-specific transient reasoning payloads, retains evidence, and blocks redundant re-execution of already succeeded tools.

---

## 5. Human Approval, RBAC, Action Execution & Audit Logs

### Authentication & Role-Based Access (`operators.js`, `auth.js`, `/api/auth`)
- Sessions use HMAC-SHA256 signed tokens (`Authorization: Bearer <token>` and `rp_session` `HttpOnly` cookie), validated server-side on every protected request.
- Caller identity (`actorId`, `actorName`, `actorRole`, `actorEmail`) is derived **exclusively from the verified session token** — client-supplied `actorId`, `requestedBy`, or `decisionBy` body fields are ignored.
- Unauthenticated requests receive `401 UNAUTHENTICATED`; insufficient roles receive `403 FORBIDDEN_ROLE` and trigger a `SECURITY / UNAUTHORIZED_APPROVAL_ATTEMPT` audit log entry.

### Approval State Machine & Synthetic Executor (`approvalService.js`, `actionExecutorService.js`)
- Recommendations from an investigation report can be submitted (`POST /api/approvals`) into status `PENDING` without altering `Investigation.finalReport`. Duplicate approval requests for the same recommendation are rejected (`409 DUPLICATE_APPROVAL_REQUEST`).
- Valid transitions:
  - `PENDING -> APPROVED` (`POST /api/approvals/:id/approve`, `QA_APPROVER` only)
  - `PENDING -> REJECTED` (`POST /api/approvals/:id/reject`, `QA_APPROVER` only, **requires written reason**)
  - `APPROVED -> EXECUTED | EXECUTION_FAILED` (`POST /api/approvals/:id/execute`, `QA_APPROVER` only, concurrency-locked and idempotent — re-execution returns `409 DUPLICATE_EXECUTION`)
- **Four Permitted Allowlisted Synthetic Actions:**
  1. `PLACE_BATCH_HOLD` — Updates synthetic `Batch.currentStatus` to `'HOLD'`, appends `DISCREPANCY_FLAGGED` `SupplyChainEvent`, moves open linked `Incident` to `'PENDING_APPROVAL'`.
  2. `QUARANTINE_BATCH` — Updates synthetic `Batch.currentStatus` to `'QUARANTINED'`, appends `QUARANTINE_PLACED` `SupplyChainEvent`, moves open linked `Incident` to `'PENDING_APPROVAL'`.
  3. `CREATE_QUALITY_VERIFICATION_TASK` — Creates a `PENDING` synthetic `INSPECTION_REPORT` `Document` and logs a `QUALITY_INSPECTION` `SupplyChainEvent`.
  4. `CREATE_SHIPMENT_RECONCILIATION_TASK` — Creates a `PENDING` synthetic `SHIPMENT_MANIFEST` `Document` and logs a `DISCREPANCY_FLAGGED` `SupplyChainEvent`.

### Read-Only Audit Logs (`AuditLog.js`, `auditService.js`, `/api/audit-logs`)
- Persists `APPROVAL_REQUESTED`, `APPROVAL_APPROVED`, `APPROVAL_REJECTED`, `APPROVAL_EXECUTED`, `APPROVAL_EXECUTION_FAILED`, and `UNAUTHORIZED_APPROVAL_ATTEMPT`.
- Exposed via authenticated read-only endpoints `GET /api/audit-logs` and `GET /api/audit-logs/:id` supporting category, event type, outcome, actor, investigation ID, batch ID, keyword search, UTC date range, sorting, and pagination.
- API mutation methods (`POST`, `PUT`, `PATCH`, `DELETE`) return `405 AUDIT_LOGS_READ_ONLY`, and Mongoose schema pre-hooks reject `save` updates, `update*`, `findOneAnd*`, and `delete*` with `AUDIT_LOG_IMMUTABLE`.

---

## 6. Safety Limitations & Human-in-the-Loop Design

- **Synthetic Demo Scope Only:** All seed records, organizations (e.g., *Swarna Foods*), batch `HNY-2026-104`, approvals, and executions exist purely within RecallPilot's synthetic MongoDB collections.
- **No Real-World External Actions:** External notifications (emails, SMS, ERP webhooks, supplier/retailer portals, regulatory recall filings, physical warehouse locks, or shipment cancellations) are intentionally not implemented.
- **No Unfounded Contamination Claims:** Missing compliance documents (such as missing certificate `DOC-1003` on batch `HNY-2026-104`) are classified strictly as documentation gaps / unverified risks requiring human QA verification.
- **Application-Level Audit Immutability:** `AuditLog` append-only protections operate at the Express API + Mongoose schema hook layer (cryptographic hash chaining and database-level admin WORM locks are out of scope for this build).
- **Phase 1–2 Open Endpoints:** `/api/products`, `/api/batches`, `/api/incidents`, and `/api/investigations` remain accessible without login for Phase 1–2 demonstration convenience; governance routes (`/api/approvals`, `/api/audit-logs`) require authentication and RBAC.

---

## 7. Setup Instructions

### Prerequisites
- Node.js 20+ and npm
- MongoDB Atlas cluster URI or local MongoDB Community Server 8+ (`mongod` is required locally if running offline test suites)

### 1. Configure Environment Variables
Copy `.env.example` to `.env` at the repository root or `server/.env`, and populate your local values (never commit `.env` files):

| Variable | Required | Default | Description |
|---|---|---|---|
| `NODE_ENV` | No | `development` | Runtime mode (`development`, `test`, `production`) |
| `PORT` | No | `5000` | Express API listening port |
| `MONGODB_URI` | Yes* | — | MongoDB connection URI (`*MONGODB_URL` accepted as fallback alias) |
| `CLIENT_URL` | No | `http://localhost:5173` | Allowed frontend CORS origin(s), comma-separated |
| `OPENAI_API_KEY` | AI mode | `""` | API key for OpenAI / OpenAI-compatible provider (unused in deterministic mode & offline tests) |
| `OPENAI_BASE_URL` | No | `""` | Optional OpenAI-compatible base URL (e.g., OpenRouter endpoint) |
| `OPENAI_MODEL` | No | `gpt-6.2-astra` | LLM model identifier |
| `AGENT_MAX_ITERATIONS` | No | `8` | Max autonomous reasoning/tool turns per run (1–20) |
| `AGENT_TIMEOUT_MS` | No | `480000` | Overall investigation execution timeout (ms) |
| `AGENT_TURN_TIMEOUT_MS` | No | `120000` | Per-turn LLM timeout (ms) |
| `AUTH_SECRET` | Prod only | Dev runtime hash | HMAC session signing secret (>=16 chars required when `NODE_ENV=production`) |
| `DEMO_OPERATOR_PASSCODE` | No | Built-in demo passcode | Optional passcode override for synthetic operator accounts |

### 2. Install Dependencies
```bash
cd server
npm install

cd ../client
npm install
```

### 3. Seed Synthetic Data
```bash
cd server
npm run seed
```
Seeds 6 synthetic products, 12 batches (including `HNY-2026-104` *Organic Honey 500g*), 28 supply-chain events, 14 document metadata records (including missing certificate `DOC-1003` and shipment quantity discrepancy), and 4 incidents (`INC-2026-001` through `INC-2026-004`).

### 4. Start Backend & Frontend
```bash
# Terminal 1 (Backend - http://localhost:5000)
cd server
npm start

# Terminal 2 (Frontend - http://localhost:5173)
cd client
npm run dev
```

---

## 8. Safe Demo Guide & Synthetic Operator Roles

To demonstrate Phases 1–4 without external LLM spend:
1. Open `http://localhost:5173` and inspect **Batches** -> **`HNY-2026-104`** (shows timeline events, shipment discrepancy, missing certificate `DOC-1003`, and incident `INC-2026-001`).
2. Open **AI Investigation**, select an existing investigation with persisted tool outputs (or run with a free configured model), and test **Generate Evidence Report (No AI Calls)** to synthesize the 16-section report offline.
3. Click **Sign In** in the header and choose one of the three synthetic operator accounts (default demo passcode shown inside the sign-in modal, or configured via `DEMO_OPERATOR_PASSCODE`):

| Actor ID | Name | Role | Permissions |
|---|---|---|---|
| `USR-APPROVER-01` | Priya Nair (`priya.nair@recallpilot.demo`) | `QA_APPROVER` | Full governance: view & submit approvals, approve, reject, execute synthetic actions, read audit logs |
| `USR-ANALYST-01` | Arjun Mehta (`arjun.mehta@recallpilot.demo`) | `QA_ANALYST` | View approvals, submit recommendations for human review, read audit logs; denied (`403`) on approve/reject/execute |
| `USR-VIEWER-01` | Meera Rao (`meera.rao@recallpilot.demo`) | `VIEWER` | Read-only compliance observer: view approvals and audit logs; denied (`403`) on submit/approve/reject/execute |

4. Submit a recommendation from an investigation report -> sign in as `QA_APPROVER` -> **Approve** in **Approvals** (`/approvals`) -> confirm **Execute Approved Action** separately -> inspect the recorded event trail in **Audit Logs** (`/audit-logs`).

---

## 9. Offline Testing & Verification

All backend test suites spawn isolated temporary `mongod` instances on dedicated local ports (`27117`–`27120`), mock/disable LLM requests (**zero OpenRouter or paid API calls**), and clean up temporary data directories automatically:

```bash
# Run all 4 backend test suites
cd server
npm test

# Verify frontend production build
cd client
npm run build
```

Latest verified results:
- **Backend offline tests (`cd server; npm test`)**: **31 / 31 passed** across **4 / 4 suites** (`0` failed, `0` skipped):
  - `phase2.test.js` — 9 / 9 passed (dynamic tool loop, unknown batch handling, certificate/shipment tools, DB/OpenAI failure recovery, iteration limits & Zod validation, prompt-injection resilience, HTTP investigation endpoints, Responses API turns)
  - `reliability.test.js` — 6 / 6 passed (`maxRetries: 0`, rate-limit & timeout evidence preservation, `INVG-2026-001` 8-tool deterministic replay, missing-certificate non-contamination rule, agent-mode resume guardrails)
  - `phase3.test.js` — 10 / 10 passed (`401`/`403` auth & RBAC + security log, allowlist enforcement, immutable report on submission, duplicate `409`, mandatory rejection reason `400`, pre-approval execution block, idempotent execution lock, all 4 synthetic action executors, `EXECUTION_FAILED` recovery)
  - `phase4.test.js` — 6 / 6 passed (`401`/`403` audit access enforcement, full 6-event lifecycle traceability, filtering & date validation, pagination/sorting, single-event detail & `404`, HTTP `405` + Mongoose `AUDIT_LOG_IMMUTABLE` guards)
- **Frontend production build (`cd client; npm run build`)**: passed cleanly with `0` errors (`vite build`, 2408 modules).
