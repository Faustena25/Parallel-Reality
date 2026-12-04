# Parallel Yous: The Trial

A tiny web game. Describe a real decision and three future versions of you (5 years down three different paths) appear. Each is spinning the truth. You get **7 questions in total** (a Collision costs 1) to find out who to trust, then the hidden regrets and lies are revealed along with your Clarity Score.

Node.js + Express backend, vanilla HTML/CSS/JS frontend, Claude (`claude-sonnet-4-6`) as the AI.

## Setup

1. Install Node.js 18 or newer.
2. Create a `.env` file in this folder (copy `.env.example`):

   ```
   ANTHROPIC_API_KEY=sk-ant-your-key
   PORT=3000
   ```

3. Install and run:

   ```
   npm install
   npm start
   ```

4. Open http://localhost:3000

## How it works

| Endpoint | What it does |
| --- | --- |
| `POST /api/universes` | Claude invents 3 selves. Hidden fields (`hidden_regret`, `spin_topics`) stay in server memory. The browser only gets public fields. |
| `POST /api/ask` | A self answers in character and returns `{ reply, confidence_drop, slipped }` (plus the new confidence and questions left). |
| `POST /api/collision` | Two selves cross-examine each other for 3 turns. Costs 1 question. |
| `POST /api/verdict` | After the 7th question, returns each self's hidden regret, lies told, a Clarity Score and one sentence of advice. |

Notes:

- The API key is only read on the server from `.env` and is never sent to the browser.
- Game state lives in server memory, keyed by a random session id, and expires after 2 hours. Restarting the server ends running games.
- Model output is stripped of ```` ```json ```` fences before parsing, validated, and retried once if it is malformed.
- The question budget is enforced on the server, so the browser can't cheat.

## Files

- `server.js` – Express setup
- `routes/` – API routes (`play.js`: universes + ask, `judge.js`: collision + verdict)
- `lib/` – Claude client, prompts, session store, helpers
- `public/` – the single-page frontend
