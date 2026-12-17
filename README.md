# Project Alpha — AI Visual Project OS

An AI operating system for projects. Dump messy ideas, screenshots, links, and random thoughts — Project Alpha transforms everything into an intelligent visual graph where every card is actionable, agents execute work directly from nodes, and the graph is the single source of truth.


## Screenshots

![Project Alpha - visual project canvas](docs/screenshots/ai_visual_planner.png)

## What's in this MVP

- **Infinite canvas** (React Flow) with glassmorphic cards, animated dependency edges, Figma-like zoom/pan
- **Right-click everywhere** — context menus on the canvas and cards (Add AI Dump, Add card, Expand, Duplicate, Delete, Clean up workspace, Fit)
- **Autonomous AI Dump nodes** — drop an "AI Dump" card, type your messy thoughts; the AI maps them into a structured idea space with dependency links, effort/cost/risk estimates, and remembers what it mapped
- **AI Brain Dump** — paste anything; the AI splits it into cards, estimates effort/time/cost/risk, links dependencies, and generates clarifying questions
- **Expand Plan** — every card can be decomposed into an executable plan, infinitely
- **Node chat** — every card has its own AI agent (Research, Coding, Writing, Planning, Testing, Debugging, Design, Documentation) that already knows the project, dependencies, files, and prior conversations
- **"Remember this"** — save any chat answer into persistent memory (learning / fact / preference / decision / note) at node or project scope
- **Agent execution** — run a node's agent with its full context and execution prompt
- **AI memory** (global / project / node) with embedding-based retrieval for context
- **Auto progress** — blocked detection from dependencies, progress %, "ready to do" list
- **AI Dashboard** — next action, blockers, milestones, recommendations
- **Search** across cards, chats, and memories
- **Import / Export** — full JSON backups of any project, restored into new projects
- **18 card types**, statuses, estimates, files/links/images, notes, dependencies panel
- **13 project templates** (Startup, Hackathon, Robot, …) that scaffold a project with a starter brain dump

## Architecture

```
Project Alpha/
├── server/   FastAPI (Python) — graph, AI, memory, embeddings
│   ├── app/
│   │   ├── llm/       provider abstraction: gemini | ollama | mock
│   │   ├── routers/   REST API
│   │   └── services/  brain dump, expand, chat context, memory search
│   └── project-alpha.db       SQLite (drop-in swap to PostgreSQL + pgvector later)
└── web/      Next.js 16 + React Flow + Tailwind + Framer Motion
```

## Setup

### 1. Backend

```bash
cd server
python -m venv .venv
.\.venv\Scripts\activate          # Windows
pip install -r requirements.txt
```

### 2. AI provider (choose one)

Copy `.env.example` to `.env` in `server/` and set your provider:

| Provider | When to use | Setup |
|---|---|---|
| **Gemini (recommended)** | Fast, reliable structured JSON | `LLM_PROVIDER=auto` + your `GEMINI_API_KEY` in `.env` |
| **Gemini (multi-key rotation)** | Avoid rate limits — paste all 10 keys | `GEMINI_KEYS=key1,key2,...,key10` (one line). When a key hits its rate limit, Project Alpha automatically rotates to the next one. `/api/health` shows `keys_configured` / `current_key` / `key_failures` |
| **Ollama (local)** | Offline / local models (llama3.1, qwen) | `LLM_PROVIDER=ollama`, optionally change `OLLAMA_MODEL` (e.g. `qwen2.5`) |
| **Mock** | Zero-key demo | `LLM_PROVIDER=mock` (default when no key found) |

`auto` picks Gemini if a key exists, falls back to Ollama if running, then mock.

### 3. Run — double-click launcher (Windows)

Double-click **`start.bat`** in the `Project Alpha` folder. It:
- creates the venv + installs backend/frontend dependencies (first run),
- **builds the production bundle** automatically if missing (or run `build.bat` after updates),
- starts the backend and serves the whole app from **one port — http://localhost:8000**,
- opens your browser and creates a **"Project Alpha" desktop shortcut**.

On first run it also creates `server/.env` — paste your Gemini keys there and restart.

Or manually (development):

```bash
# backend (port 8000) — first boot seeds a demo "Raspberry Pi iPod" project
cd server
.\.venv\Scripts\python -m uvicorn app.main:app --port 8000

# frontend (port 3000) — in a second terminal
cd web
npm install
npm run dev
```

Open **http://localhost:8000** (production, single port) or **http://localhost:3000** (dev mode).
Health check: http://localhost:8000/api/health shows the active provider, model, and key rotation status.

## How to use it

1. Pick a **template** or create a blank project (left sidebar)
2. Hit **AI Brain Dump** and paste anything, e.g.
   > "I want to build a Raspberry Pi iPod using Android. Need touchscreen, battery, CAD case, music app."
3. Watch the graph appear — drag cards to arrange, drag from a card's edge dot to create dependencies
4. Click a card → **Details** (edit everything), **Chat** (talk to its agent), **Agent** (run it with full context)
5. Use **Expand Plan** to decompose any card into sub-tasks
6. Mark cards done in the sidebar — blocked cards and progress update automatically
7. State-changing AI actions (coding, cleanup, deletes) land in **Review** (top bar) — preview, then approve or reject. Nothing executes silently.

## API cheat-sheet

```
GET  /api/projects                    list projects (with progress)
POST /api/projects                    create project
POST /api/brain-dump                  {project_id, text} → AI graph
GET  /api/projects/{id}/graph         nodes + edges (effective status computed)
POST /api/projects/{id}/layout        persist canvas positions
POST /api/projects/{id}/cleanup       remove orphaned cards (interrupted AI runs)
POST /api/projects/{id}/export        full JSON backup
POST /api/projects/import             restore a backup as a new project
POST /api/nodes/{id}/dump             autonomous AI Dump node → mapped idea space
POST /api/nodes/{id}/expand           AI sub-plan
POST /api/nodes/{id}/chat             node-scoped agent chat (full context)
POST /api/nodes/{id}/agent            run agent with execution prompt
POST /api/memories                    store memory (scope: global|project|node)
GET  /api/memories/search?q=…         semantic search (embedding-based)
GET  /api/projects/{id}/dashboard     AI dashboard
GET  /api/agents                      agent interface: name, description, capabilities, schemas
POST /api/agents/{name}/execute       run an agent: {context, input} → {reply, structured}
POST /api/code/execute                plan a raw coding task: {task, …} → pending approval
POST /api/nodes/{id}/code             compose a coding task from a card's full context → pending approval
POST /api/approvals                   preview an AI action → pending approval (kind: coding|cleanup_orphans|delete_node)
GET  /api/approvals?status=pending    review queue
POST /api/approvals/{id}/approve      execute the approved action → {approval, result}
POST /api/approvals/{id}/reject       reject it (nothing runs)
DELETE /api/approvals/{id}            dismiss a pending approval
```

## Approval workflow (PROMPT 18)

Every AI action that changes important project state goes through
**Preview → Approve → Execute → Result**. Nothing executes silently.

- **Coding tasks** follow the full flow: Project Alpha plans (compose task from the card's
  requirements, dependencies, files, acceptance criteria) → the AI proposes changes
  → you approve → the coding provider executes → the result is returned to the card's
  chat and the task is updated (`in_progress` → `done` on success).
- `POST /api/code/execute` and `POST /api/nodes/{id}/code` now create **pending
  approvals** instead of executing directly; `POST /api/approvals/{id}/approve` runs
  the worker. Rejecting or dismissing never runs it.
- **Destructive actions are gated too**: project cleanup (removes orphaned cards) and
  card deletion land in the review queue with a preview of exactly what will be
  removed — approve to execute.
- UI: the **Review** button in the top bar (with pending count) opens the review
  panel with each action's preview and Approve/Reject/Dismiss; the coding adapter
  card shows the AI proposal inline before you approve.

## Coding agent adapter (PROMPT 17)

Project Alpha is the **planner**; the coding provider is the **worker**.

- `POST /api/nodes/{id}/code` gathers everything the worker needs from the graph — task spec
  (or execution prompt), project context + decisions, Requirement/Checklist cards,
  `depends_on` dependencies, attached files/links, acceptance criteria — and now lands as a
  **pending approval** (see the PROMPT 18 section) instead of executing directly.
- Provider is pluggable via env: `CODING_PROVIDER=auto|opencode|llm|mock` (default `auto`:
  OpenCode CLI if installed, else the app LLM). `OPENCODE_BIN`, `OPENCODE_WORKDIR`,
  `OPENCODE_TIMEOUT` tune the OpenCode provider, which shells out to `opencode run "<prompt>"`
  and never reproduces OpenCode itself.
- Status is `done` | `error` | `prompt_ready` — without a CLI, the composed prompt is returned
  ready to paste into OpenCode. Results are saved to the card's chat.
- With `CODING_PROVIDER=llm` the task runs through the app's configured LLM
  (Gemini → Ollama → mock), so the whole stack still works with zero keys.

## Roadmap (from the full vision)

- PostgreSQL + pgvector for embeddings; local-first file ingestion (PDF/audio/zip/GitHub)
- Multiple views (kanban, timeline, gantt, tree), time predictions that learn from history
- Voice chat with the graph, live collaboration, calendar/email/GitHub Actions integrations

## Notes

- Blocked status is computed automatically from unfinished dependencies — no manual tracking
- Layout drags are persisted; brain-dump and expand place new cards near the source
- AI Dump and Expand are **transactional** — a failed call rolls back cleanly, and orphaned leftovers can be removed from the canvas right-click menu
- The mock provider lets the whole stack run with zero keys so you can evaluate the UX first

---

**About the author:** I'm Aarav, a 15-year-old developer, and this project is one of my self-taught experiments. Found a bug or have an idea? Open an issue — I'd love to hear it.