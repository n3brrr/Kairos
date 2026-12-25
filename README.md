<div align="center">

<img src="frontend/public/icons/icon-192.png" alt="Kairos icon" width="96" height="96">

# Kairos

**A precise, governed task board for one person and their Claude Code agents.**

Kairos runs locally in Docker. Tasks move through explicit statuses, every transition passes the same gates, and agents can only *request* approval: the human decides. Every change lands in an append-only, hash-chained history.

![Python](https://img.shields.io/badge/Python-3.15-3776AB?logo=python&logoColor=white)
![FastAPI](https://img.shields.io/badge/FastAPI-009688?logo=fastapi&logoColor=white)
![SQLite](https://img.shields.io/badge/SQLite-003B57?logo=sqlite&logoColor=white)
![React](https://img.shields.io/badge/React-19-61DAFB?logo=react&logoColor=black)
![TypeScript](https://img.shields.io/badge/TypeScript-5-3178C6?logo=typescript&logoColor=white)
![Docker](https://img.shields.io/badge/Docker-2496ED?logo=docker&logoColor=white)

[Design](docs/superpowers/specs/2026-11-26-kairos-design.md) · [Decisions](docs/adr/) · [Roadmap](docs/ROADMAP.md) · [Current status](docs/STATUS.md)

<img src="docs/images/dashboard.png" alt="The Kairos Dashboard: statistics, what needs the owner, tasks by status, urgent and blocked work, recent activity and epics" width="100%">

</div>

---

## Table of contents

- [Description](#description)
- [Features](#features)
- [Architecture](#architecture)
- [Getting started](#getting-started)
- [Scripts](#scripts)
- [Quality and tests](#quality-and-tests)
- [Deployment](#deployment)
- [Project structure](#project-structure)
- [Documentation](#documentation)
- [Contributing](#contributing)
- [License](#license)

## Description

Kairos is a task board built for a single owner who works with several Claude Code agents. It is also developed with itself: its own tasks are meant to live on the board.

What sets it apart:

- **Governed, not just tracked.** Status changes follow one policy table and a set of gates (for example, a task cannot enter review without evidence for its acceptance criteria). Nothing, not even a script, can skip them.
- **Agents never approve, cancel or delete.** They can only ask. The owner decides.
- **No Anthropic API.** Kairos never calls Claude. Claude Code sessions connect to it over MCP, using your own Claude plan.
- **Local and private.** One container, one SQLite file in a named Docker volume, and a port published on `127.0.0.1` only. No cloud account and no API keys.

> **Project status:** early development. Stage 1 of the [roadmap](docs/ROADMAP.md) is closed: Kairos already tracks its own development. Stage 2, a richer board and dashboard, is next. Today you can run the board from the web app (Dashboard, Kanban, task page, Agents, Others and search) and decide there what agents ask for. Claude Code sessions connect over MCP to take the tasks assigned to them, attach evidence and submit them for review. There are no scheduled backups yet, so do not keep anything irreplaceable only in Kairos. [`docs/STATUS.md`](docs/STATUS.md) always has the up-to-date picture.

## Features

What exists today:

| Area | What it offers |
|---|---|
| Task lifecycle | Statuses (proposal, backlog, ready, in progress, in review, done, cancelled), a single transition table that says who may move what, and gates that must hold for each move. |
| Hierarchy | Projects, epics, tasks and subtasks, task types with required fields, dependencies without cycles, and a derived "blocked" state. |
| Agents and queue | Agent profiles with a scope and a queue limit; an agent can have one task in progress at a time. |
| Approvals | Delivery and cancellation requests behave like pull requests: an agent asks, the owner approves or rejects. |
| Project proposals | The orchestrator proposes opening a project or changing its status; the owner approves or rejects with a note ([ADR-0007](docs/adr/0007-orchestrator-proposes-projects.md)). |
| Immutable history | An append-only event log where each event stores the hash of the previous one. A command verifies the chain and reports the first broken event. |
| Owner account | Password login (hashed with Argon2), session cookie, CSRF protection, attempt limiting with a lockout, and a local command to create the account or reset the password. |
| REST API | Owner-only endpoints for tasks, approvals, projects, epics, agents, project proposals and recent events under `/api`. Every `/api` route is private unless it is on an explicit allow-list. |
| MCP endpoint | Claude Code sessions connect at `/mcp`, each with its own token. An agent reads its tasks, starts them, comments, attaches evidence, submits for review and proposes new tasks; the orchestrator also triages, assigns and sets dependencies. No tool approves, cancels or deletes. A session asks for its profile from the terminal and the owner approves it in the app ([ADR-0009](docs/adr/0009-access-requests.md); steps in [`docs/FIRST-DAY.md`](docs/FIRST-DAY.md)). |
| Web app | A dark-theme installable PWA that serves its own fonts: login (with a live countdown while the account is locked), log out, and a sidebar frame (Dashboard, Kanban, Agents, Others, the projects and the agents at work). The Kanban tab lists the projects and gives each a board, a table and a by-agent view with filters and sorting: drag a card by mouse or keyboard, see why a move was refused (and override a gate with a reason), create a task; Ctrl K searches from any page. Each task has its own page with its properties, criteria and evidence, subtasks, comments and history. The Dashboard shows the figures, the urgent, blocked and unstarted tasks, recent activity and epics, and is where you approve or reject what agents ask and take on what they propose; the Agents tab shows what each profile carries; Others lists the agents (register one) and the tokens (issue one, shown once, and revoke it). All UI text lives in a message catalog so another language can be added later. |

## Architecture

Every entry point calls the same use cases with an `Actor` (human, agent or orchestrator). The rules live in a pure domain layer that has no I/O, so no entry point can bypass them.

```mermaid
flowchart LR
    UI[Web UI] --> API[REST API]
    MCP[MCP endpoint] --> UC
    API --> UC[Use cases<br/>features/]
    UC --> D[Domain<br/>pure rules]
    UC --> DB[(SQLite<br/>events + state)]
```

- **`domain/` is pure.** It only imports the standard library (a test enforces it). It returns decisions (`Allowed` with the events to record, or `Rejected` with a stable code) instead of raising for expected refusals.
- **Use cases are the single door.** Each one runs in one transaction and writes state and events together ([ADR-0003](docs/adr/0003-single-door-use-cases.md)).
- **The event log is append-only.** Nothing updates or deletes an event, and the hash chain makes tampering detectable ([ADR-0006](docs/adr/0006-append-only-event-log.md)).
- **One datastore.** SQLite in WAL mode, migrated by Alembic on startup ([ADR-0002](docs/adr/0002-sqlite-single-datastore.md)).
- **Contracts flow one way.** Pydantic models are the source of truth. The TypeScript API types are generated from the OpenAPI schema and are never edited by hand; CI fails if they drift ([ADR-0001](docs/adr/0001-python-backend-react-frontend.md)).

## Getting started

Kairos needs no API keys and no external services.

### Run with Docker

Requirements: Docker with Compose.

```bash
git clone https://github.com/n3brrr/Kairos.git
cd Kairos
docker compose up -d --wait            # builds the image, then waits until it is healthy
docker compose exec kairos python -m kairos.features.owner create   # create the owner account
```

The app is served at <http://localhost:8000>, bound to `127.0.0.1` only. Data lives in the named volume `kairos-data`.

- After changing code, run `docker compose up -d --build --wait`: Compose does not rebuild an existing image on its own.
- Stop it with `docker compose down`. **Never add `-v`**: that deletes the data volume.

### Develop locally

Requirements: Python 3.15 or newer (`uv` downloads it) with [uv](https://docs.astral.sh/uv/), Node.js 24 with [pnpm](https://pnpm.io/) (the version is pinned in `frontend/package.json`).

```bash
# Backend
cd backend
uv sync
export KAIROS_DATA_DIR=./data          # a folder you own; the database is created inside it
uv run python -m kairos.features.owner create
uv run uvicorn kairos.main:create_app --factory   # http://127.0.0.1:8000

# Frontend (in another terminal)
cd frontend
pnpm install
pnpm dev                               # http://localhost:5173, proxies /api to the backend
```

To log in through the Vite dev server, start the backend with the dev origin allowed. The variable replaces the default list, so repeat the defaults:

```bash
export KAIROS_ALLOWED_ORIGINS='["http://localhost:8000", "http://127.0.0.1:8000", "http://localhost:5173"]'
```

### Demo board

To run the Playwright scenarios, `python tools/e2e.py` does everything below by itself and cleans up. To look at the UI without touching real data, seed a scratch folder and run the backend on port 8001, so nothing can reach the container on 8000:

```bash
export DEMO=/path/to/a/new/empty/folder
uv run --project backend python tools/demo/seed.py --data-dir "$DEMO"     # from the repo root; prints the password

# backend/
KAIROS_DATA_DIR="$DEMO" KAIROS_ALLOWED_ORIGINS='["http://localhost:5173"]'   uv run uvicorn kairos.main:create_app --factory --port 8001

# frontend/ (another terminal)
KAIROS_API_TARGET=http://127.0.0.1:8001 pnpm dev    # open http://localhost:5173
pnpm e2e                                            # screenshots in frontend/e2e/out/
```

### Configuration

All settings are optional environment variables with the `KAIROS_` prefix. List values are JSON.

| Variable | Default | Purpose |
|---|---|---|
| `KAIROS_DATA_DIR` | `/data` | Folder that holds `kairos.db`. |
| `KAIROS_STATIC_DIR` | unset | Folder with the built frontend to serve. The Docker image sets it. |
| `KAIROS_ALLOWED_HOSTS` | `["localhost", "127.0.0.1"]` | Accepted `Host` headers. |
| `KAIROS_ALLOWED_ORIGINS` | `["http://localhost:8000", "http://127.0.0.1:8000"]` | Origins allowed on requests that change data. |
| `KAIROS_COOKIE_SECURE` | `false` | Mark the session cookie `Secure`. Turn it on only behind TLS. |

## Scripts

Python runs through `uv` and JavaScript/TypeScript through `pnpm` only (never `pip install` into the system, `npm`, `npx` or `yarn`).

| Command | From | Description |
|---|---|---|
| `python tools/check.py` | repo root | The single verification: format, lint, types and tests for backend, tools and frontend, the contract drift check and the frontend build. Runs every step and exits `1` if any fails. `--only NAME...` runs just those steps. |
| `uv run pytest -q` | `backend/` | Backend tests. |
| `uv run ruff check --config pyproject.toml . ../tools` | `backend/` | Python lint, including `tools/`. Use `ruff format` to format. |
| `uv run pyright` | `backend/` | Strict type check. |
| `uv run --project backend pytest tools/tests -q` | repo root | Repository tooling tests. |
| `uv run --project backend python tools/gen_api_types.py [--check]` | repo root | Regenerate, or verify, `frontend/src/api/schema.d.ts` from the OpenAPI schema. |
| `uv run python -m kairos.features.history [--data-dir PATH]` | `backend/` | Verify the event hash chain. Exit `0` good, `1` broken (prints the first broken event), `2` no database. |
| `uv run python -m kairos.features.owner create` or `set-password` | `backend/` | Create the owner account or change its password. `set-password` also ends every session and clears a lockout. |
| `uv run --project backend python tools/demo/seed.py --data-dir PATH` | repo root | Fill a new, empty scratch folder with a demo board and print the demo password. Refuses any folder that is not empty. |
| `pnpm dev` | `frontend/` | Vite dev server. It proxies `/api` to `KAIROS_API_TARGET` (default `http://127.0.0.1:8000`). |
| `pnpm build` | `frontend/` | Type check, then production build. |
| `pnpm test` | `frontend/` | Vitest. |
| `pnpm lint` | `frontend/` | Biome. |
| `pnpm typecheck` | `frontend/` | `tsc --noEmit`. |
| `python tools/e2e.py` | repo root | **The single e2e command**: seeds a demo in a new temporary folder, starts both servers on free ports, runs `pnpm e2e` and stops everything. It never touches the real container or its data. Exit `0` passed, `1` a scenario failed, `2` the demo did not start or the browser is missing. |
| `pnpm e2e` | `frontend/` | Playwright scenarios with screenshots against a running demo (see [Demo board](#demo-board)). Needs the browser once: `pnpm exec playwright install chromium`. |

## Quality and tests

- **Domain tests are table-driven and property-based.** The transition policy is checked for every (status, status, actor kind) combination against a hand-written copy of the design. A stateful [Hypothesis](https://hypothesis.readthedocs.io/) model plays the use cases and checks the invariants after every step.
- **Backend:** `pytest` over the domain, persistence, auth and REST layers; `pyright` in strict mode; `ruff` for lint and format.
- **Frontend:** Vitest with Testing Library; Biome for lint and format; `tsc` for types. Playwright scenarios (`python tools/e2e.py`) drive the real app against a demo board and save a screenshot per step; they are not part of `check`.
- **Contracts:** `gen_api_types.py --check` fails when the generated TypeScript types differ from the OpenAPI schema.
- **Repository tooling:** the Claude Code hooks and the `.claude/` configuration have their own tests.
- **CI:** a GitHub Actions workflow runs every step of `python tools/check.py`, shared among parallel jobs that the required `check` job waits for, and a Docker smoke test (build, start, health check) on every pull request.

## Deployment

The `Dockerfile` has three stages: a Node stage that builds the frontend, a Python stage that installs the backend dependencies, and a runtime stage with neither Node nor `uv` nor build tools. The container runs as a non-root user.

`compose.yaml` publishes the port on `127.0.0.1:8000` only, mounts the data in the **named** volume `kairos-data` (SQLite WAL is not reliable on Windows bind mounts), and runs with a read-only filesystem, all capabilities dropped and `no-new-privileges`. The health check calls `/api/health`.

```bash
docker compose up -d --build --wait
curl http://127.0.0.1:8000/api/health
```

## Project structure

```text
backend/                 Python backend
  src/kairos/
    domain/              Pure rules: statuses, gates, policy, dependencies, approvals
    features/            Use cases and their routes: tasks, registry, approvals, access, agents, tokens, mcp, auth, history, owner, health
    adapters/            Database (engine, schema, migrations) and HTTP edges
  tests/                 Domain, database, auth, REST and app tests
frontend/                React + Vite + TypeScript PWA
  src/api/               Typed API client; schema.d.ts is generated
tools/                   check.py, type generation and the Claude Code hooks (with tests)
docs/                    Status, roadmap, ADRs, specs, plans and screenshots
.claude/                 Agents, path-scoped rules, skills and hook settings
.github/                 CI workflow, Dependabot and the pull request template
Dockerfile · compose.yaml   The single container
```

## Documentation

| Document | What it contains |
|---|---|
| [`docs/STATUS.md`](docs/STATUS.md) | Where the project is, what comes next and what blocks it. |
| [`docs/ROADMAP.md`](docs/ROADMAP.md) | The stages and their state. |
| [`docs/superpowers/specs/`](docs/superpowers/specs/) | Approved designs, starting with [the Kairos design](docs/superpowers/specs/2026-11-26-kairos-design.md). |
| [`docs/superpowers/plans/`](docs/superpowers/plans/) | Implementation plans, one per spec. |
| [`docs/adr/`](docs/adr/) | Architecture decisions and their reasons. |
| [`docs/GLOSSARY.md`](docs/GLOSSARY.md) | Domain vocabulary. |
| [`docs/FEATURES.md`](docs/FEATURES.md) | Improvement ideas and review passes. |
| [`CLAUDE.md`](CLAUDE.md) | The working rules for the agents that build Kairos. |

## Contributing

Work is trunk-based: `main` is always stable and nobody commits to it directly ([ADR-0004](docs/adr/0004-trunk-based-git-flow.md)).

1. Start from `origin/main` on a short-lived branch named `<type>/<ID>-<slug>`, for example `feat/KAI-12-approval-queue`. Types are `feat`, `fix`, `docs`, `refactor`, `test`, `chore`, `build` and `ci`.
2. Follow the approved spec and keep the layer rules: rules in `domain/`, no entry point that skips a use case.
3. Write the test first, then the code. Keep one purpose per pull request.
4. Commit with [Conventional Commits](https://www.conventionalcommits.org/) in English, imperative, 72 characters or fewer.
5. Run `python tools/check.py` on the final state. It must print `check: OK`.
6. Open a pull request to `main` using the template (*What changed / Why / How it was tested / Task*). The repository owner merges it by squash.

## License

[MIT](LICENSE)
