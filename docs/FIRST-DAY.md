# The first day on the real board

Step by step, from nothing running to one real task done. It is also the acceptance test of stage 1 ([design](superpowers/specs/2026-12-07-stage-1-slice-6-dogfood-design.md), "The first day"). Allow about an hour. Each agent session spends your Claude Pro quota.

**Who does what:** you run the terminal commands and decide everything in the app. The agents propose and work; they never approve.

Where a step says **terminal**, use your own PowerShell window in the repo folder (`D:\FuckEstudios\Idiomas\Kairos`), not a Claude session.

## 0. Before you start

1. Merge any open pull request you want in (**Squash and merge**).
2. Start **Docker Desktop** and wait until it says it is running.
3. Terminal:

   ```powershell
   git switch main
   git pull
   ```

## 1. Start Kairos

```powershell
docker compose up -d --wait --build
```

`--build` matters: without it Docker reuses an old image. The command returns when Kairos is healthy.

Create your account (it asks for the password twice and shows nothing while you type):

```powershell
docker compose exec kairos python -m kairos.features.owner create
```

If it answers *The owner already exists*, either log in with your password or change it with the same command ending in `set-password`.

Open <http://localhost:8000> and log in.

**Check the board is empty.** Earlier verification runs used Docker. If you see projects, agents or tasks you do not want, **stop here and ask a Claude session**. Do not delete the volume yourself, and never run `docker compose down -v`.

## 2. The orchestrator joins

Terminal:

```powershell
python tools/kairos_agent.py join orchestrator --orchestrator
```

It prints `Request sent. Code: XXXXXX`.

In the app: **Dashboard → Needs you**. The card says *New orchestrator "orchestrator"*. Check that its **code matches** the one in your terminal, then **Approve**. You have one hour; after that, run `join` again.

Now start it, in that same terminal:

```powershell
python tools/kairos_agent.py start orchestrator
```

A Claude Code session opens. The first time it may ask you to trust the folder and to approve the MCP server `kairos`: accept both. Type `/mcp` to check that `kairos` is connected.

## 3. Open the project and its epics

Say to the orchestrator:

> Propón el proyecto `kairos` (título Kairos, área Development) con un resumen y los archivos implicados.

In the app: **Needs you** shows *Open project "Kairos"*. **Approve.** This also gives the orchestrator access to the project.

Back in the session:

> Ya está aprobado. Crea las épicas `follow-ups` ("Stage 1 follow-ups") y `stage-2` ("Stage 2: board and dashboard").

You can leave this session open or close it. It only acts when you write to it.

## 4. The builder joins

Open a **second terminal** in the repo folder:

```powershell
python tools/kairos_agent.py join builder --projects kairos
```

Approve it in **Needs you** (check the code). It asks for the project `kairos` and the types bug, chore, feature and research. Then:

```powershell
python tools/kairos_agent.py start builder
```

## 5. Fill the plan

Say to the builder:

> En una rama aparte, revisa `PLAN.md`: deja solo trabajo de la etapa 1 (`docs/ROADMAP.md`), en pocas tareas pequeñas y con criterios verificables. Luego usa la skill `sync-plan`.

Each entry gets an id (`KAI-1`, `KAI-2`…) and appears in the app as a proposal.

In the app: **Dashboard → Proposed tasks**. For each one, **Accept to backlog** or **Discard**.

## 6. One task, all the way

Choose a small one for this first run.

1. **Kanban → project Kairos:** drag the task to **Ready**. If it is refused, the message says what is missing.
2. Open the task (click its title). In **Assignee**, choose `builder` and press **Assign**.
3. Say to the builder: `Trabaja la tarea KAI-1` (with your id).
   It starts it, works on its own branch, attaches evidence to every criterion, opens a pull request and sends the task to review.
4. In the app: **Needs you** shows the delivery. **Show everything**, read the evidence, then **Approve** or **Reject** with a note.
5. On GitHub: review the pull request and **Squash and merge**.
6. Terminal, to check that the history was not altered:

   ```powershell
   docker compose exec kairos python -m kairos.features.history
   ```

   It should print `OK`.

**The first day is done when this task is `Done`, its pull request is merged and the check prints `OK`.** It must be a real task: a rehearsal does not count. Stage 1 closes when the rest of its list in [`ROADMAP.md`](ROADMAP.md) is ticked too.

## 7. Close the day

- Tell a Claude session what got in your way. It goes into `docs/FEATURES.md`, and the box of the first day is ticked in `docs/ROADMAP.md` with its evidence.
- To stop Kairos: `docker compose down` (your data stays).

## If something goes wrong

| You see | What to do |
|---|---|
| `Cannot reach Kairos at …` | Docker Desktop is off or Kairos is not up: step 1. |
| `A request for that agent is already waiting` | Approve or reject it in **Needs you**. |
| `That agent already exists` | If you approved it before, just run `start`. If `start` says there is no secret, issue a token in **Others → Agents and tokens** and run `$env:KAIROS_TOKEN = "<secret>"; claude` (add `--agent orchestrator` for the orchestrator). |
| `/mcp` shows `kairos` failed with `401` | The request is not approved yet, or the token was revoked. Close the session after approving and run `start` again. |
| `kairos` failed in an ordinary `claude` session | Expected: without `start` there is no token. |
| The login is locked | `docker compose exec kairos python -m kairos.features.owner set-password` clears it. |
| A Claude session says *Blocked by project guard* | On purpose: sessions cannot open agents' secrets, run `start` or enter the container. Run that command yourself. |

**There is no backup yet** (IDEA-12): the board lives only in the Docker volume `kairos-data`.
