# RecallPilot AI

Autonomous Product Recall Investigation & Supply-Chain Risk Response Platform built for the **Vlinder "Beyond the Chat Box" AI Agent Hackathon**.

> **Phase 1: Project Foundation**  
> This repository currently implements the foundational MERN stack architecture, MongoDB data model, synthetic demonstration dataset, REST API endpoints, and enterprise SaaS frontend shell. Autonomous AI agent investigation, PDF OCR ingestion, approval execution workflows, and audit trail recording will be implemented in subsequent phases.

---

## Architecture Overview

- **Frontend (`client/`)**: React 19, Vite, Tailwind CSS, React Router, Axios, Lucide React
- **Backend (`server/`)**: Node.js, Express.js, Mongoose (MongoDB Atlas / MongoDB 8), Zod, CORS, dotenv
- **Data Notice**: All products, batches, supply-chain events, document metadata, and incident records in the seed dataset are **fictional synthetic demonstration data**.

```text
recallpilot-ai/
├── client/                  # React + Vite + Tailwind enterprise SaaS UI
│   └── src/
│       ├── components/      # Reusable UI components & modals
│       ├── context/         # Application state (health, navigation)
│       ├── hooks/           # API data-fetching hooks
│       ├── layouts/         # Responsive sidebar + top bar shell
│       ├── pages/           # Dashboard, Products, Batches, Incidents & placeholders
│       └── services/        # Axios API client & endpoint wrappers
├── server/                  # Express + Mongoose REST API
│   └── src/
│       ├── config/          # Environment validation & MongoDB connection
│       ├── controllers/     # HTTP route handlers
│       ├── middleware/      # Request logging, Zod validation, error handling
│       ├── models/          # Mongoose schemas (Products, Batches, Events, Documents, Incidents)
│       ├── routes/          # Express route definitions
│       ├── seed/            # Synthetic demonstration dataset & CLI seed runner
│       └── services/        # Database query & domain logic
├── .env.example             # Environment variable template
└── .gitignore
```

---

## Environment Configuration

Copy `.env.example` to `.env` in `recallpilot-ai/`:

```bash
cp .env.example .env
```

Fill in the variables:

| Variable | Description | Example |
|---|---|---|
| `PORT` | Backend HTTP server port | `5000` |
| `MONGODB_URI` | MongoDB Atlas connection string (or local MongoDB URI) | `mongodb+srv://<user>:<password>@cluster.mongodb.net/recallpilot` |
| `CLIENT_URL` | Allowed CORS origin for the React frontend | `http://localhost:5173` |
| `OPENAI_API_KEY` | Reserved for Phase 2 autonomous AI agent (leave blank in Phase 1) | `""` |

> **Security**: Never commit `.env` files or credentials. Server environment variables are never exposed to the Vite React frontend.

---

## Setup & Running Locally

### 1. Install Dependencies

```bash
# Backend dependencies
cd server
npm install

# Frontend dependencies
cd ../client
npm install
```

### 2. Seed Synthetic Demonstration Data

Ensure `MONGODB_URI` is configured in `.env`, then run:

```bash
cd server
npm run seed
```

This inserts synthetic demonstration data including:
- **6 fictional products** (including *Organic Honey 500g* by *Swarna Foods*)
- **12 batches** (including demonstration batch `HNY-2026-104`)
- **28 supply-chain events** (manufacturing, QA inspection, warehouse intake, shipments, distributor & retailer deliveries)
- **14 document metadata records** (including a deliberately missing lab certificate and an inconsistent shipment quantity discrepancy on `HNY-2026-104`)
- **4 incident scenarios** (including *Potential contamination* on `HNY-2026-104`)

### 3. Start Backend & Frontend

In terminal 1 (Backend):
```bash
cd server
npm run dev
```

In terminal 2 (Frontend):
```bash
cd client
npm run dev
```

Open `http://localhost:5173` in your browser. Vite proxies `/api/*` requests directly to the Express server (`http://localhost:5000` by default).

---

## Phase 1 REST API Endpoints

| Method | Endpoint | Description |
|---|---|---|
| `GET` | `/api/health` | Service and MongoDB connection health check |
| `GET` | `/api/products` | List products (optional `search`, `category` filters) |
| `GET` | `/api/batches` | List batches with linked product details and record counts |
| `GET` | `/api/batches/:batchId` | Retrieve batch details with product, events, documents, and incidents |
| `GET` | `/api/batches/:batchId/events` | Chronological supply-chain event trace for a batch |
| `GET` | `/api/incidents` | List incidents (optional `status`, `severity`, `batchId` filters) |
| `POST` | `/api/incidents` | Create a new incident validated via Zod against an existing batch |
