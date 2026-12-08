"""Fill a SCRATCH data folder with a believable board for the owner's UI demos.

    uv run --project backend python tools/demo/seed.py --data-dir PATH

Never point it at real data: it refuses a folder that already holds a database, and it prints the
demo password. Everything goes through the use cases (the single door), so the event chain stays
valid. This is a demo helper, not a product command.
"""

import argparse
import sys
from collections.abc import Sequence
from datetime import date, timedelta
from pathlib import Path

from kairos.adapters.db.engine import make_engine
from kairos.adapters.db.migrate import upgrade
from kairos.adapters.runtime import system_clock, uuid_ids
from kairos.domain.actor import Actor, ActorKind, AgentProfile
from kairos.domain.decision import Allowed, Rejected
from kairos.domain.model import Criterion, Evidence, EvidenceKind, Priority, Subtask, Task
from kairos.domain.registry import Epic, Project
from kairos.domain.status import ProjectStatus, Status, SubtaskStatus
from kairos.features.access.service import AccessService
from kairos.features.auth.hasher import PasswordHasher
from kairos.features.auth.service import OWNER_ACTOR, AuthService
from kairos.features.registry.service import RegistryService
from kairos.features.tasks.service import TaskService
from kairos.features.tokens.service import TokenService

DEMO_PASSWORD = "demo-password-123"

ORCHESTRATOR = Actor(ActorKind.ORCHESTRATOR, "o1")
A1 = Actor(ActorKind.AGENT, "a1")
A2 = Actor(ActorKind.AGENT, "a2")
KAIROS, LAB = "kairos", "lab"
TYPES = frozenset({"feature", "bug", "chore", "research"})
LONG_TITLE = "Investigate why the nightly export of every project's history to the archive " + (
    "keeps timing out after the migration of the event log, including a careful look at "
    "the slowest queries, the indexes, and the size of the payloads. " * 2
)


def _ok[T](result: T | Rejected) -> T:
    """A seed step must work: a refusal is a bug in the seed, so stop loudly."""
    if isinstance(result, Rejected):
        raise SystemExit(f"Seed step refused: {result.code}: {result.message}")
    return result


def seed(data_dir: Path, *, hasher: PasswordHasher | None = None) -> int:
    """0 done, 1 refused because the folder is not empty (it may hold real data)."""
    if data_dir.exists() and any(data_dir.iterdir()):
        print(f"{data_dir} is not empty: pick a new, empty scratch folder.", file=sys.stderr)
        return 1
    data_dir.mkdir(parents=True, exist_ok=True)
    engine = make_engine(data_dir / "kairos.db")
    try:
        upgrade(engine)
        _ok(
            AuthService(engine, system_clock, uuid_ids, hasher or PasswordHasher()).create_owner(
                DEMO_PASSWORD
            )
        )
        registry = RegistryService(engine, system_clock, uuid_ids)
        tasks = TaskService(engine, system_clock, uuid_ids)
        _projects_and_profiles(registry)
        _board(tasks)
        _pending_decisions(registry, tasks)
        _tokens(TokenService(engine, system_clock, uuid_ids))
        _access_request(AccessService(engine, system_clock, uuid_ids))
    except SystemExit as stopped:
        raise SystemExit(f"{stopped} {data_dir} is half-seeded: delete it and run again.") from None
    finally:
        engine.dispose()
    return 0


def _projects_and_profiles(registry: RegistryService) -> None:
    _ok(registry.create_project(OWNER_ACTOR, Project(KAIROS, "Kairos", "Development")))
    _ok(registry.create_project(OWNER_ACTOR, Project(LAB, "Lab", "Research")))
    _ok(registry.change_project_status(OWNER_ACTOR, LAB, ProjectStatus.PAUSED))
    both = frozenset({KAIROS, LAB})
    for profile in (
        AgentProfile("o1", ActorKind.ORCHESTRATOR, TYPES, both, queue_limit=5),
        AgentProfile("a1", ActorKind.AGENT, TYPES, both, queue_limit=3),
        AgentProfile("a2", ActorKind.AGENT, frozenset({"bug", "chore"}), frozenset({KAIROS}), 2),
    ):
        _ok(registry.register_agent(OWNER_ACTOR, profile))
    for epic in (Epic("ui", KAIROS, "Owner UI"), Epic("dogfood", KAIROS, "Dogfood")):
        _ok(registry.create_epic(OWNER_ACTOR, epic))


def _tokens(tokens: TokenService) -> None:
    """a1 has a live token and a2 one that was revoked; the secrets are not kept anywhere."""
    _ok(tokens.issue(OWNER_ACTOR, "a1"))
    old = _ok(tokens.issue(OWNER_ACTOR, "a2"))
    _ok(tokens.revoke(OWNER_ACTOR, old.token_id))


def _access_request(access: AccessService) -> None:
    """A new agent waiting to join. It expires an hour after seeding, like any other."""
    _ok(
        access.request_enrolment(
            "builder", ActorKind.AGENT, frozenset({"bug", "chore"}), frozenset({KAIROS}), "ab" * 32
        )
    )


def _task(
    task_id: str,
    title: str,
    project: str,
    *,
    criteria: int = 1,
    kind: str = "feature",
    priority: Priority = Priority.P2,
    labels: tuple[str, ...] = (),
    epic: str | None = None,
    due_in: int | None = None,
) -> Task:
    return Task(
        id=task_id,
        title=title,
        type=kind,
        project_id=project,
        parent_id=epic,
        created_by="",
        priority=priority,
        # Days from today, so the demo always has one overdue and one due soon.
        due_date=None if due_in is None else date.today() + timedelta(days=due_in),
        description=f"Demo task {task_id}.",
        labels=labels,
        criteria=tuple(
            Criterion(f"c{n}", f"Criterion {n} of {task_id}") for n in range(1, criteria + 1)
        ),
    )


def _move(tasks: TaskService, task_id: str, *targets: Status, override: str | None = None) -> None:
    for target in targets:
        last = target is targets[-1]
        _ok(
            tasks.move_task(
                OWNER_ACTOR,
                task_id,
                target,
                override_reason=override if last else None,
            )
        )


def _create(tasks: TaskService, draft: Task) -> None:
    result = _ok(tasks.create_task(OWNER_ACTOR, draft))
    assert isinstance(result, Allowed)


def _board(tasks: TaskService) -> None:
    # The agent proposes: this task stays in Proposal.
    dark_mode = _task("t01", "Add a dark-mode toggle to the settings", KAIROS, labels=("ui",))
    _ok(tasks.create_task(A1, dark_mode))
    # Backlog: one that can go to Ready, one with no criteria (a drag to Ready is refused).
    export = _task(
        "t02",
        "Export the board as CSV",
        KAIROS,
        priority=Priority.P1,
        labels=("ui", "export"),
        epic="ui",
        due_in=3,
    )
    _create(tasks, export)
    guide = _task("t03", "Write the onboarding guide", KAIROS, criteria=0, kind="chore", epic="ui")
    _create(tasks, guide)
    _create(tasks, _task("t04", LONG_TITLE, LAB, criteria=0, kind="research", labels=("long",)))
    # Ready.
    queue = _task(
        "t05", "Show the queue size on every agent card", KAIROS, labels=("ui",), epic="ui"
    )
    _create(tasks, queue)
    _move(tasks, "t05", Status.READY)
    # In review: a1 carried it, met its criterion and handed it over (a pending delivery request).
    # It goes first because an agent has one task in progress at a time.
    limit = _task(
        "t08",
        "Rate-limit the token endpoint",
        KAIROS,
        criteria=3,
        kind="bug",
        labels=("security", "api"),
        epic="ui",
    )
    _create(tasks, limit)
    _move(tasks, "t08", Status.READY)
    _ok(tasks.assign_task(OWNER_ACTOR, "t08", "a1"))
    _ok(tasks.move_task(A1, "t08", Status.IN_PROGRESS))
    _task_page_data(tasks)
    summary = "Five requests a minute per token; the sixth answers 429 with Retry-After."
    _ok(tasks.update_fields(A1, "t08", {"delivery_summary": summary}))
    _ok(tasks.move_task(A1, "t08", Status.IN_REVIEW))
    # In progress, each carried by an agent.
    loop = _task(
        "t06",
        "Fix the login redirect loop",
        KAIROS,
        kind="bug",
        priority=Priority.P0,
        labels=("auth",),
    )
    _create(tasks, loop)
    _move(tasks, "t06", Status.READY)
    _ok(tasks.assign_task(OWNER_ACTOR, "t06", "a1"))
    _move(tasks, "t06", Status.IN_PROGRESS)
    tidy = _task(
        "t07", "Tidy the migration scripts", KAIROS, kind="chore", epic="dogfood", due_in=-2
    )
    _create(tasks, tidy)
    _move(tasks, "t07", Status.READY)
    _ok(tasks.assign_task(OWNER_ACTOR, "t07", "a2"))
    _move(tasks, "t07", Status.IN_PROGRESS)
    # Done and cancelled.
    volume = _task(
        "t09", "Set up the Docker volume", KAIROS, kind="chore", labels=("docker",), epic="dogfood"
    )
    _create(tasks, volume)
    _move(tasks, "t09", Status.READY, Status.IN_PROGRESS, Status.IN_REVIEW, override="Demo data.")
    _move(tasks, "t09", Status.DONE)
    _create(tasks, _task("t10", "Try a different icon set", KAIROS, kind="chore"))
    _ok(tasks.move_task(OWNER_ACTOR, "t10", Status.CANCELLED, reason="The UI keeps one icon set."))
    _finished(tasks)
    # Two blocked tasks: they wait for t06.
    cookie = _task("t11", "Document the session cookie", KAIROS, kind="chore", epic="ui")
    _create(tasks, cookie)
    e2e = _task(
        "t12", "Add a login e2e test", KAIROS, kind="bug", labels=("auth", "tests"), epic="ui"
    )
    _create(tasks, e2e)
    for blocked in ("t11", "t12"):
        _ok(tasks.add_dependency(OWNER_ACTOR, blocked, "t06"))
    # A little more in the Lab project.
    _create(tasks, _task("t13", "Compare two spaced-repetition schedulers", LAB, kind="research"))
    _create(tasks, _task("t14", "Collect the vocabulary list", LAB, kind="research"))
    _move(tasks, "t14", Status.READY)


def _task_page_data(tasks: TaskService) -> None:
    """What t08's own page shows: dates, subtasks, comments and the three kinds of evidence."""
    today = date.today()
    dates = {"start_date": today - timedelta(days=2), "due_date": today + timedelta(days=1)}
    _ok(tasks.update_fields(OWNER_ACTOR, "t08", dates))
    for number, title in enumerate(
        ("Count requests per token", "Answer 429 with Retry-After", "Document the limit"), start=1
    ):
        _ok(tasks.add_subtask(ORCHESTRATOR, "t08", Subtask(f"s{number}", title)))
    # A delivery needs every subtask in review or finished: the owner has approved the first.
    for number in (1, 2, 3):
        _ok(tasks.move_subtask(A1, "t08", f"s{number}", SubtaskStatus.IN_REVIEW))
    _ok(tasks.move_subtask(OWNER_ACTOR, "t08", "s1", SubtaskStatus.DONE))
    _ok(tasks.comment(OWNER_ACTOR, "t08", "Keep the limit per token, not per address."))
    _ok(tasks.comment(A1, "t08", "Understood. The sixth request in a minute will answer 429."))
    kinds = (
        (EvidenceKind.COMMAND_OUTPUT, "uv run pytest tests/rest -q: 214 passed"),
        (EvidenceKind.LINK, "https://example.com/rate-limit-design"),
        (EvidenceKind.TEXT, "Checked by hand: the sixth call in a minute answers 429."),
    )
    for number, (kind, content) in enumerate(kinds, start=1):
        _ok(tasks.attach_evidence(A1, "t08", f"c{number}", Evidence(kind, content, "a1")))


def _finished(tasks: TaskService) -> None:
    """Enough done tasks for the board to fold the oldest away."""
    titles = (
        "Create the SQLite schema",
        "Chain the events with a hash",
        "Add the owner account",
        "Limit failed logins",
        "Issue agent tokens",
        "Serve the MCP endpoint",
        "Add the orchestrator tools",
        "Draw the app shell",
        "Poll while the tab is visible",
        "Style the login screen",
        "Publish the demo seed",
    )
    for number, title in enumerate(titles, start=15):
        task_id = f"t{number}"
        _create(tasks, _task(task_id, title, KAIROS, kind="chore", epic="dogfood"))
        _move(
            tasks,
            task_id,
            Status.READY,
            Status.IN_PROGRESS,
            Status.IN_REVIEW,
            override="Demo data.",
        )
        _move(tasks, task_id, Status.DONE)


def _pending_decisions(registry: RegistryService, tasks: TaskService) -> None:
    _ok(tasks.create_task(A1, _task("t26", "Warn before a token expires", KAIROS)))
    # Last, so the Dashboard's recent activity opens with an agent at work.
    found = Evidence(EvidenceKind.COMMAND_OUTPUT, "curl -i /login: 200, no second redirect", "a1")
    _ok(tasks.attach_evidence(A1, "t06", "c1", found))
    # A cancellation request from the agent that carries t06.
    _ok(tasks.request_cancellation(A1, "t06", "The redirect is already fixed upstream."))
    # A project proposal from the orchestrator.
    _ok(
        registry.propose_open_project(
            ORCHESTRATOR,
            Project("sandbox", "Sandbox", "Research"),
            "A scratch project to try ideas without touching the real boards.",
            ("docs/superpowers/specs/sandbox.md",),
        )
    )


def main(argv: Sequence[str] | None = None, *, hasher: PasswordHasher | None = None) -> int:
    parser = argparse.ArgumentParser(description="Seed a scratch Kairos folder for UI demos.")
    parser.add_argument("--data-dir", type=Path, required=True, help="an EMPTY scratch folder")
    args = parser.parse_args(argv)
    code = seed(args.data_dir, hasher=hasher)
    if code == 0:
        print(f"Seeded {args.data_dir}. Log in with the password: {DEMO_PASSWORD}")
    return code


if __name__ == "__main__":
    raise SystemExit(main())
