# text-to-sql-mern

Docker-free **MERN + LangGraph.js** conversion of `text-to-sql-agent`.

- **MongoDB** (`mongoose` + `@langchain/langgraph-checkpoint-mongodb`) for API keys, Fernet/AES-256-GCM encrypted DB connections, cached XML schemas, query history, token usage events, and LangGraph checkpoints
- **Express + TypeScript** (`server/`) with `POST` SSE streaming, rate limiting, `multer` CSV uploads, `@duckdb/node-api` in-memory CSV analytics, `pg` + `mysql2` live database connectors, and `node-sql-parser` read-only `SELECT` enforcement
- **React 19 + Vite + Tailwind v4** (`client/`) with SSE streaming chat, Generate/Explain/Optimize modes, multi-provider selection (Claude, OpenAI, Gemini), Human-in-the-Loop SQL review dialog, query history, and monthly token usage summary

## Quick Start (No Docker)

1. Copy `.env.example` to `.env` and fill in `MONGODB_URI` (local MongoDB Community Server or MongoDB Atlas) plus at least one LLM API key (`ANTHROPIC_API_KEY`, `OPENAI_API_KEY`, or `GOOGLE_API_KEY`):
   ```bash
   cp .env.example .env
   ```
2. Install dependencies:
   ```bash
   npm install
   npm install --prefix server
   npm install --prefix client
   ```
3. Run both Express (`:8000`) and Vite (`:5173`) concurrently:
   ```bash
   npm run dev
   ```
4. Open `http://localhost:5173`, click **Generate New API Key**, upload a CSV or connect PostgreSQL/MySQL, and start asking questions.

## Production Build (Single Node Process, No Docker)

```bash
npm run build
NODE_ENV=production ENCRYPTION_KEY=<64-hex-chars> npm start
```
