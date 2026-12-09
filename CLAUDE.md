# Kairos

A **precise, governed** task board for one person and their Claude Code agents. It runs in Docker on Windows (`localhost`), is a desktop PWA with a dark theme, and manages its own development. The repo is public: it doubles as a showcase of professional engineering.

## Read this before acting

1. `docs/STATUS.md`: where we are and what comes next. **Rewrite it when you close each block of work.**
2. `docs/superpowers/specs/`: the current design. `docs/adr/`: decisions and their reasons. `docs/GLOSSARY.md`: vocabulary.
3. Before any UI work: `docs/design/DESIGN-SYSTEM.md` (the approved look, its components and the migration).
4. To propose improvements: `docs/FEATURES.md` (it explains the "review passes").

## How we work (superpowers)

brainstorming → approved spec → writing-plans → TDD (red/green) → verification before claiming anything is done.

- **No product code without an approved spec and a plan.**
- Never claim something works without running the verification command and reading its output.

## Code status

The pure domain (`backend/src/kairos/domain/`: statuses, gates, permission policy, dependencies, assignment, approval requests; tested with table-driven and property-based tests, run by `uv run pytest -q` in `backend/`), persistence (SQLite, migrations, the hash-chained event log) with the task and registry use cases, the owner account with login (a session cookie, CSRF and attempt limiting; every `/api` route is private unless it is on an allow-list), agent tokens (hashed, revocable, issued by a local command) from which the server builds the `Actor`, access requests (ADR-0009: a session with no token asks for a profile, an agent asks for more, the owner decides; a card in "Needs you" decides them and `tools/kairos_agent.py` files them from a terminal), a minimal REST surface for the owner (tasks with in-place edits and comments, approvals, projects, epics, agents, tokens, project proposals, a read of recent events and a check of the event chain), an MCP endpoint at `/mcp` with the agent tools and the orchestrator tools (bearer token on every request), the Claude Code harness for them (a hook and agent definitions, ADR-0008), a health endpoint, the PWA shell in the look of the owner's mockup (`docs/design/`: login, log out and a sidebar frame; the Kanban tab has the project list and a board, a table and a by-agent view per project with drag, filters, sorting, refusals and a new task form; a search palette (Ctrl K) opens from any page; the Dashboard shows the figures, the urgent, blocked and unstarted tasks, recent activity and epics, and decides: "Needs you" (filters, a request opened in full, approve, reject with a note, a cancellation confirmed) and the proposed tasks; an Agents tab shows what each profile carries; a card opens the task page: properties (the owner assigns or removes the agent of a ready task), criteria with evidence, subtasks, comments, edits in place, the request banner and the history with its chain check; Others, "Agents and tokens": the agents table, register an agent, issue a token (its secret is shown once) and revoke one) and the tooling. Decided stack (ADR-0001): Python backend (FastAPI, Pydantic v2, SQLAlchemy 2, Alembic, SQLite), React + Vite + TypeScript frontend, one Docker container. **Do not invent commands that are not listed here.**

Commands (Python via `uv`, JavaScript/TypeScript via `pnpm` only):

| Command | From | What it does |
|---|---|---|
| `python tools/check.py` | repo root | **The single `check`**: format, lint, types and tests for backend, tools and frontend, the contract drift check and the frontend build. Runs every step and exits `1` if any fails. |
| `uv run pytest -q` | `backend/` | Backend tests. |
| `uv run ruff check --config pyproject.toml . ../tools` | `backend/` | Python lint (also covers `tools/`). Use `ruff format` to format. |
| `uv run pyright` | `backend/` | Strict type check. |
| `uv run --project backend pytest tools/tests -q` | repo root | Repo tooling tests. |
| `uv run --project backend python tools/gen_api_types.py [--check]` | repo root | Regenerate (or verify) `frontend/src/api/schema.d.ts` from OpenAPI. Never edit that file by hand. |
| `pnpm test` / `lint` / `typecheck` / `build` / `dev` | `frontend/` | Vitest, Biome, `tsc`, production build, dev server (proxies `/api` to `KAIROS_API_TARGET`, default `http://127.0.0.1:8000`; to log in through it, start the backend with `KAIROS_ALLOWED_ORIGINS='["http://localhost:8000", "http://127.0.0.1:8000", "http://localhost:5173"]'`, because the variable replaces the default list). |
| `uv run --project backend python tools/demo/seed.py --data-dir PATH` | repo root | Fill a **new, empty scratch** folder with a demo board (projects, epics, agents, labelled tasks in every status, pending requests and a proposal) and print the demo password. Refuses any folder that is not empty. Never use real data. To show the UI, keep the demo off port 8000 (the real container): from `backend/`, `KAIROS_DATA_DIR=PATH KAIROS_ALLOWED_ORIGINS='["http://localhost:5173"]' uv run uvicorn kairos.main:create_app --factory --port 8001`; from `frontend/`, `KAIROS_API_TARGET=http://127.0.0.1:8001 pnpm dev`. |
| `pnpm e2e` | `frontend/` | Playwright scenarios against a running **demo** (the seed and the two servers above; `BASE_URL`, default `http://localhost:5173`; `DEMO_PASSWORD`, default the seed's). Saves one screenshot per step in `frontend/e2e/out/` (git-ignored); exit `1` on a failed assertion. Needs the browser once: `pnpm exec playwright install chromium`. Not part of `check`. |
| `uv run uvicorn kairos.main:create_app --factory` | `backend/` | Start the backend. On startup it creates `<KAIROS_DATA_DIR>/kairos.db` (default `/data`) and migrates it; set `KAIROS_DATA_DIR` to a folder you own when running outside Docker. |
| `uv run python -m kairos.features.history [--data-dir PATH]` | `backend/` | Verify the event hash chain of `<data-dir>/kairos.db` (default: `KAIROS_DATA_DIR`, `/data`). Exit `0` good, `1` broken (prints the first broken `seq`), `2` no database. |
| `uv run python -m kairos.features.owner create` (or `set-password`) `[--data-dir PATH]` | `backend/` | One-time local command: create the owner account (asks for the password twice, no echo) or change it (ends every session **and clears a lock**: it is the recovery if the account is locked). In Docker: `docker compose exec kairos python -m kairos.features.owner create`. Exit `0` done, `1` refused, `2` no data folder. |
| `python tools/kairos_agent.py join ID [--orchestrator] [--types a,b] [--projects x,y] [--url URL]` (or `start ID [-- ARGS]`) | repo root | `join` asks Kairos for a profile (ADR-0009): it keeps the secret in `~/.kairos/agents/ID.json` (`KAIROS_HOME` moves it), sends only its hash and prints the code the owner's card shows. `start` runs `claude` with `KAIROS_TOKEN` set to that secret (and `--agent orchestrator` for an orchestrator); the session connects to the server in `.mcp.json`, whatever `--url` was. Exit `0` done, `1` refused, `2` server, secret or `claude` not found. |
| `uv run python -m kairos.features.agents token issue AGENT_ID [--via NAME]` (or `revoke TOKEN_ID`, `list`) `[--data-dir PATH]` | `backend/` | The owner's local command for agent tokens. `issue` prints the secret **once** (it is stored only as a hash) and refuses a second active token for the same agent and `--via`; `revoke` ends a token on its next request; `list` shows handles, never secrets. In Docker: `docker compose exec kairos python -m kairos.features.agents token issue <agent-id>`. Exit `0` done, `1` refused, `2` no data folder. |
| `docker compose up -d --wait` | repo root | Build and start the single container (`kairos:dev`) on `127.0.0.1:8000`; waits until it is healthy. Data lives in the named volume `kairos-data`. It does **not** rebuild an existing `kairos:dev`: add `--build` after changing code. |
| `docker compose down` | repo root | Stop it. **Never add `-v`**: that deletes the data volume. |

## Connect an agent (MCP)

`.mcp.json` points Claude Code at `http://127.0.0.1:8000/mcp` with `Authorization: Bearer ${KAIROS_TOKEN}`. To connect a session, the short way: run `join` above (or ask a session to, which uses the `join-kairos` skill), approve the card in "Needs you", then run `start`. The manual way still works: register the agent profile (owner, `POST /api/agents`), run the token command above in the container and copy the secret it prints **once**, start Claude Code with `KAIROS_TOKEN` set to it, and check `claude mcp list` (a missing variable shows as a failed server with a `Missing environment variables` warning; a wrong or revoked token as `HTTP 401`). A project `.mcp.json` server needs approval the first time (the interactive prompt, or `--settings` with `{"enabledMcpjsonServers": ["kairos"]}` for an unattended run). The agent then has these tools: `get_context`, `list_my_tasks`, `get_task`, `start_task`, `release_task`, `comment_task`, `update_task`, `attach_evidence`, `submit_for_review`, `propose_task`, `request_cancellation`, `add_subtask`, `move_subtask` and `request_access`. The orchestrator session (`claude --agent orchestrator`, its own token) also has the `orchestrator_*` tools: `orchestrator_list_tasks`, `orchestrator_list_agents`, `orchestrator_list_projects`, `orchestrator_list_proposals`, `orchestrator_assign_task`, `orchestrator_unassign_task`, `orchestrator_triage_task`, `orchestrator_add_dependency`, `orchestrator_remove_dependency`, `orchestrator_create_epic`, `orchestrator_register_agent`, `orchestrator_propose_project` and `orchestrator_propose_project_status`; the other agents are never shown them, and the domain refuses every `orchestrator_*` write from an agent or from a token issued with `--via` (a read answers with what that caller may see). There is no tool to approve, cancel, delete or resolve anything. A subagent shares its session's connection unless the owner gives it a token of its own (an opt-in recipe in ADR-0008). For an unattended `claude -p` smoke call, run it from **another folder** with `--mcp-config <file> --strict-mcp-config`: inside this repo the `Stop` hook below asks the headless session to update `docs/STATUS.md`, and it does.

## The working loop (`builder`)

One worker, the `builder` profile, carries the tasks: a session started with `python tools/kairos_agent.py start builder`. It works only on what the owner asks for.

1. `get_context`. Resume the task in progress, if there is one; otherwise take the assigned `ready` task the owner means and `start_task` it.
2. Branch and worktree as in "Git flow", with the task's id: `<type>/KAI-<n>-<slug>` (`feature` → `feat`, `bug` → `fix`, `chore` → `chore`, `research` → `docs`). A task created in the app has no `KAI` number: use the first 8 characters of its id.
3. Do the work, test-first. Put what the owner should know in `comment_task` or the working notes; `request_access` if the task needs a project or type you lack.
4. `attach_evidence` for every criterion (command output, a link), open the pull request, then `submit_for_review` with a summary that links it.
5. Stop there: the owner approves the task and merges the pull request.

`PLAN.md` feeds the board through the `sync-plan` skill. The orchestrator triages and assigns, only when the owner writes to it.

## Claude Code project configuration (`.claude/`)

- **Hooks** (`tools/hooks/`, unit-tested, wired in `.claude/settings.json`): `guard_bash.py` blocks force-push, push to `main`, `git add .`/`-A`, `--no-verify`, `reset --hard`, `gh pr merge`, `npm`/`npx`/`yarn`, and Docker commands that delete volumes; `format_on_edit.py` formats edited files with the same config as `check`; `status_reminder.py` (Stop) reminds you to update `docs/STATUS.md` when code is newer than it; `guard_orchestrator.py` denies a subagent any `orchestrator_*` tool and any Bash that names `KAIROS_TOKEN` or calls `/mcp` by URL (it keys on `agent_id` in the hook payload); `guard_secrets.py` refuses **every** session reaching `~/.kairos/` (or `KAIROS_HOME`), running `kairos_agent.py start`, or getting into the Kairos container or its volume (only the history check is allowed there): the owner runs those in their own terminal. It is a mitigation, not a boundary (ADR-0010).
- **Agents** (`.claude/agents/`): `orchestrator` (run as `claude --agent orchestrator`; it lists the `orchestrator_*` tools and may spawn only `backend`, `bugs`, `frontend` and `reviewer`), `backend`, `frontend`, `bugs`, `reviewer` (read-only); each has an explicit `tools` allowlist, and no agent file carries a token or an `mcpServers` entry. **Rules** (`.claude/rules/`) are path-scoped to `backend/**`, `frontend/**` and `docs/**`. **Skills:** `update-status`, `new-adr`, `join-kairos`, `sync-plan`.
- A structural test (`tools/tests/test_claude_config.py`) runs inside `check`.

## Planned repo map (what already exists is marked)

```
CLAUDE.md                ✓  this file
PLAN.md                  ✓  work planned in text, synced with the board
docs/                    ✓  context, status, roadmap, ADRs, specs, plans
.claude/                 ✓  agents/ · skills/ · rules/ · settings.json
.mcp.json                ✓  Kairos connected to itself                    (stage 1)
backend/                 ✓  Python: domain/ (pure) · features/ · adapters/
frontend/                ✓  React: api/ · ui/ · lib/ · features/ (shell, login, kanban, search, agents ✓; dashboard ✓; others ✓; task ✓)
tools/                   ✓  repo tooling: check, type generation, hooks   (stage 0)
Dockerfile · compose.yaml ✓  a single container
.github/                    CI, Dependabot, PR template                   (stage 0)
```

## Golden rules (non-negotiable)

1. **Single door.** The UI, MCP and automations call the same use cases with an `Actor` (human, agent or orchestrator). Gates and permissions live in `domain/`; no entry point can skip them, not even a script.
2. **Agents never approve, cancel or delete.** They can only request; the human decides.
3. **Immutable history.** `events` is append-only: never `UPDATE` or `DELETE` on it.
4. **Contracts.** Pydantic models are the source of truth; TypeScript types are generated from OpenAPI and never edited by hand.
5. **No Anthropic API.** The owner uses a Claude Pro quota: Kairos never calls Claude. Claude Code sessions connect to Kairos over MCP.
6. **Security.** The port listens only on `127.0.0.1`; passwords and tokens are stored only as hashes; no secrets in the repo (`.env` stays out, `.env.example` goes in).
7. **Data.** SQLite lives in a **named** Docker volume, not a bind mount (WAL is not reliable on Windows bind mounts).
8. **One PR, one purpose.** Small, focused changes.
9. **Package managers.** `pnpm` for everything JavaScript/TypeScript (install, run, exec, dlx); never `npm`, `npx`, `yarn` or a `package-lock.json`. `uv` for Python; never `pip install` into the system. A hook enforces this from stage 0.

## Language

- **Chat with the owner: Spanish.** Only there.
- **Everything else: English**: code, identifiers, UI strings, docs (including this file, `STATUS`, `ROADMAP`, specs and plans), ADRs, agent/skill/rule definitions, prompts sent to subagents, commit messages, PRs and the README.
- UI strings live in a message catalog (no hardcoded text in components) so another language can be added later.
- `docs/GLOSSARY.md` has a Spanish column only to map the owner's chat vocabulary to the English terms.

## Git flow (overrides the `git-commit-push` skill; see ADR-0004)

The skill assumes one person and a long-lived `dev` branch. Several agents work in parallel here, so:

- **Trunk-based.** `main` is always stable. Never commit or push directly to `main`. **There is no `dev`.**
- **One short-lived branch per task**, created from `origin/main`: `<type>/<ID>-<slug>`. Example: `feat/KAI-12-approval-queue`. The ID is the Kairos task's, `KAI-<n>`; work done outside the board keeps `BOOT-<n>` (see `docs/bootstrap-tasks.md`). Types: `feat`, `fix`, `docs`, `refactor`, `test`, `chore`, `build`, `ci`.
- **One worktree per agent**, never a shared folder: `git worktree add ../Kairos-wt/<ID> -b <branch> origin/main`. The `Kairos-wt/` folder is a sibling of the repo, outside it.
- **Commits:** Conventional Commits in English, imperative, ≤72 characters, atomic. `git add <file>` by name, never `git add .`. Never `--no-verify`.
- **Keep the branch current** with `git merge origin/main`; do not rebase a published branch.
- **PR to `main`:** conventional title with the ID (`feat(tasks): add approval queue (KAI-12)`), English body with *What changed / Why / How it was tested* and a link to the task. Before opening it, `check` must pass on the final state.
- **Merge: the owner only**, by **squash**, and the branch is deleted. No agent merges (same rule as with tasks).
- **`main` ruleset** (the owner imports it on the web): PR required, `check` status required and branch up to date, **linear history**, no force-push or deletion, 0 approvals, no bypass. Dependabot targets `main`.
- **The rest of the skill still applies:** pre-flight repo review, warn before adding CI or bots, no force-push, no rewriting published history, no secrets, no mixing purposes in a PR.

## Keeping the docs alive

- `docs/STATUS.md`: rewritten when closing each block (done, next, blockers).
- `docs/ROADMAP.md`: updated when stages are completed or moved.
- `docs/adr/`: a new decision is a new ADR. Accepted ADRs are not edited: a later one *supersedes* them.
- `docs/FEATURES.md`: new ideas are written there; they are not built without approval.
- If the code changes something a doc describes, the doc changes in the same PR.
