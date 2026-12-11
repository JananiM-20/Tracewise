# CyberX - AI-Powered Cybercrime Response and Recovery Platform

Clean frontend-backend separated architecture.

---

## Directory Structure

```text
cyberx/
  ├── backend/
  │   ├── .venv/                      # Python Virtual Environment
  │   ├── app/
  │   │   ├── api/
  │   │   │   └── v1/
  │   │   │       ├── endpoints/      # API Route Handlers (health, etc.)
  │   │   │       │   └── health.py
  │   │   │       └── router.py       # Centralized v1 router
  │   │   ├── core/                   # Configuration & environment settings
  │   │   │   └── config.py
  │   │   ├── models/                 # Database and ORM entity models
  │   │   ├── schemas/                # Pydantic request/response schemas
  │   │   ├── services/               # Core business logic & future AI integrations
  │   │   └── main.py                 # FastAPI application factory & CORS setup
  │   ├── tests/                      # Unit & integration tests
  │   ├── .env                        # Local backend environment variables
  │   ├── .env.example                # Example backend configuration template
  │   └── requirements.txt            # Python dependencies (FastAPI, Uvicorn, Pydantic)
  │
  └── frontend/
      ├── public/                     # Static assets
      ├── src/
      │   ├── app/                    # Next.js App Router (pages & layouts)
      │   │   ├── layout.tsx
      │   │   └── page.tsx
      │   ├── components/             # Reusable UI presentation components
      │   ├── config/                 # Frontend environment settings
      │   │   └── env.ts
      │   ├── services/               # API abstraction layer (no direct logic in UI)
      │   │   ├── apiClient.ts
      │   │   └── healthService.ts
      │   └── types/                  # TypeScript data interfaces
      ├── .env.local                  # Local frontend environment variables
      ├── .env.local.example          # Example frontend configuration template
      ├── next.config.ts              # Next.js configuration
      ├── package.json                # Frontend dependencies & scripts
      ├── postcss.config.mjs          # PostCSS configuration
      ├── tailwind.config.ts          # Tailwind CSS styling configuration
      └── tsconfig.json               # TypeScript configuration
```

---

## How to Run Independently

### 1. Backend (FastAPI)
```bash
cd backend

# Activate virtual environment:
# Windows:
.\.venv\Scripts\Activate.ps1
# macOS/Linux:
source .venv/bin/activate

# Run the server:
uvicorn app.main:app --reload --port 8000
```
- API root: `http://localhost:8000`
- Interactive API Docs (Swagger): `http://localhost:8000/docs`
- Health check: `http://localhost:8000/api/v1/health`

### 2. Frontend (Next.js)
```bash
cd frontend

# Run development server:
npm run dev
```
- Web Application: `http://localhost:3000`
