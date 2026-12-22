# Krikbuzz Live — Backend Starter

Node.js (ESM), Express, native `ws`, PostgreSQL, and Gemini API backend implementing the required Krikbuzz Live API and WebSocket contracts.

## Quick Start

1. Start PostgreSQL (or use your own `DATABASE_URL`):
   ```bash
   docker compose up -d
   ```
2. Install dependencies and configure env:
   ```bash
   npm install
   cp .env.example .env
   ```
3. Run schema migration and start the server:
   ```bash
   npm run db:migrate
   npm start
   ```

The server starts on `http://localhost:3000`, exposes WebSockets at `ws://localhost:3000/ws?matchId=demo&since=0`, seeds the `demo` match, and begins emitting a delivery every `2500ms`.

## API & WebSocket Contract

| Endpoint | Auth | Description |
| --- | --- | --- |
| `GET /api/health` | Public | Returns `{ "status": "ok" }` |
| `POST /api/auth/signup` | Public | `{ email, password, name }` → `{ token, user }` (`role: "fan"`) |
| `POST /api/auth/login` | Public | `{ email, password }` → `{ token, user }` |
| `GET /api/matches` | Public | Lists matches with computed scorecard |
| `GET /api/matches/:id/balls?since=<seq>` | Public | `{ balls: [...] }` after `seq` in ascending order |
| `WS /ws?matchId=<id>&since=<seq>` | Public | Buffered replay of missed balls, then live `{ type: "ball", seq, ... }` |
| `POST /api/matches/:id/predictions` | Bearer | `{ innings, over, bucket }` (`0-5`, `6-10`, `11+`), locked at over start |
| `GET /api/matches/:id/leaderboard` | Public | Sorted prediction leaderboard |
| `POST /api/matches/:id/chat` | Bearer | `{ text }`, 5 msgs / 10s rate limit, HTTP `422` on abusive content |
| `POST /api/matches/:id/ask` | Public | `{ question }` → `{ answer }` strictly grounded in DB aggregates |
| `POST /api/matches/:id/simulate` | Admin | Triggers one simulated delivery immediately |
