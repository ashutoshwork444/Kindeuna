# Kindeuna — Escrow Payment Platform

Pay-on-behalf payment infrastructure for Nepal with escrow, dispute mediation, and multi-gateway checkout (Khalti + eSewa).

## Project Structure

- `frontend/` — Next.js application
- `backend/` — Node.js Express server + MongoDB

## Quick Start

```bash
# Backend
cd backend
cp .env.example .env   # fill in real values
bun install
bun dev

# Frontend (separate terminal)
cd frontend
bun install
bun dev
```

Backend runs on `http://localhost:5001`, frontend on `http://localhost:3000`.
