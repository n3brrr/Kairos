"""A state machine plays the registry and proposal use cases; after each step the database holds."""

import shutil
import tempfile
from collections import Counter
from pathlib import Path

from hypothesis import HealthCheck, settings
from hypothesis import strategies as st
from hypothesis.stateful import (
    RuleBasedStateMachine,
    invariant,
    rule,
    run_state_machine_as_test,
)

from kairos.adapters.db.engine import make_engine
from kairos.domain.actor import Actor, ActorKind, AgentProfile
from kairos.domain.events import EventType
from kairos.domain.registry import Epic, Project
from kairos.domain.status import ProjectStatus
from kairos.features.registry.repository import RegistryRepository

from .support import make_env

OWNER = Actor(ActorKind.OWNER, "owner")
ORCH = Actor(ActorKind.ORCHESTRATOR, "o1")
SUBAGENT = Actor(ActorKind.ORCHESTRATOR, "o1", via="helper")
A1 = Actor(ActorKind.AGENT, "a1")
SYSTEM = Actor(ActorKind.SYSTEM, "sys")
ACTORS = [OWNER, ORCH, SUBAGENT, A1, SYSTEM]
PROJECT_IDS = ["p1", "p2", "p3", "p4"]
SEEDED = {"p1": "active", "p2": "active"}  # seeded directly, so they have no creation event
PROFILES = [
    AgentProfile("a5", ActorKind.AGENT, frozenset({"bug"}), frozenset({"p1"})),
    AgentProfile("a6", ActorKind.AGENT, frozenset({"bug", "feature"}), frozenset({"p1"})),
    AgentProfile("a7", ActorKind.AGENT, frozenset({"bug"}), frozenset({"p1", "p3"})),
    AgentProfile("o5", ActorKind.ORCHESTRATOR, frozenset({"bug"}), frozenset({"p1"})),
]
ORCHESTRATOR_SCOPE = (frozenset({"bug"}), frozenset({"p1"}))  # what the seeded `o1` holds
ORCHESTRATOR_QUEUE_LIMIT = 3

# What the random walk reached over every example: a walk that never gets anywhere proves nothing.
COVERAGE: Counter[str] = Counter()


class Machine(RuleBasedStateMachine):
    template: Path

    def __init__(self) -> None:
        super().__init__()
        self.dir = Path(tempfile.mkdtemp(prefix="kairos-proposals-"))
        shutil.copyfile(self.template, self.dir / "kairos.db")
        self.env = make_env(make_engine(self.dir / "kairos.db"))

    def teardown(self) -> None:
        for event in self.env.events():
            COVERAGE[event.type.value] += 1
            if event.type is EventType.PROJECT_PROPOSAL_RESOLVED:
                COVERAGE["approved" if event.payload["approved"] else "rejected"] += 1
            if event.type is EventType.AGENT_REGISTERED and event.actor_kind is not ActorKind.OWNER:
                COVERAGE["registered_by_orchestrator"] += 1
        self.env.engine.dispose()
        shutil.rmtree(self.dir, ignore_errors=True)

    # --- random moves: anyone may try anything ----------------------------------------------

    @rule(actor=st.sampled_from(ACTORS), pid=st.sampled_from(PROJECT_IDS))
    def propose_open(self, actor: Actor, pid: str) -> None:
        self.env.registry.propose_open_project(actor, Project(pid, "T", "Dev"), "Why", ("a.md",))

    @rule(
        actor=st.sampled_from(ACTORS),
        pid=st.sampled_from(PROJECT_IDS),
        to=st.sampled_from(list(ProjectStatus)),
    )
    def propose_status(self, actor: Actor, pid: str, to: ProjectStatus) -> None:
        self.env.registry.propose_project_status(actor, pid, to, "Why", ("a.md",))

    @rule(
        actor=st.sampled_from(ACTORS),
        proposal_id=st.integers(min_value=1, max_value=8),
        approve=st.booleans(),
        note=st.sampled_from([None, "because"]),
    )
    def resolve(self, actor: Actor, proposal_id: int, approve: bool, note: str | None) -> None:
        self.env.registry.resolve_project_proposal(actor, proposal_id, approve, note)

    @rule(
        actor=st.sampled_from(ACTORS),
        pid=st.sampled_from(PROJECT_IDS),
        to=st.sampled_from(list(ProjectStatus)),
    )
    def change_status(self, actor: Actor, pid: str, to: ProjectStatus) -> None:
        self.env.registry.change_project_status(actor, pid, to)

    @rule(actor=st.sampled_from(ACTORS), pid=st.sampled_from(PROJECT_IDS))
    def create_project(self, actor: Actor, pid: str) -> None:
        self.env.registry.create_project(actor, Project(pid, "T", "Dev"))

    @rule(
        actor=st.sampled_from(ACTORS),
        pid=st.sampled_from(PROJECT_IDS),
        eid=st.sampled_from(["e1", "e5", "e6"]),
    )
    def create_epic(self, actor: Actor, pid: str, eid: str) -> None:
        self.env.registry.create_epic(actor, Epic(eid, pid, "Goal"))

    @rule(actor=st.sampled_from(ACTORS), profile=st.sampled_from(PROFILES))
    def register_agent(self, actor: Actor, profile: AgentProfile) -> None:
        self.env.registry.register_agent(actor, profile)

    # --- guided progress, so the walk reaches approvals --------------------------------------

    @rule(
        pid=st.sampled_from(PROJECT_IDS),
        to=st.sampled_from(list(ProjectStatus)),
        opening=st.booleans(),
    )
    def propose_and_approve(self, pid: str, to: ProjectStatus, opening: bool) -> None:
        self._propose_and_decide(pid, to, opening, approve=True)

    @rule(
        pid=st.sampled_from(PROJECT_IDS),
        to=st.sampled_from(list(ProjectStatus)),
        opening=st.booleans(),
    )
    def propose_and_reject(self, pid: str, to: ProjectStatus, opening: bool) -> None:
        self._propose_and_decide(pid, to, opening, approve=False)

    def _propose_and_decide(
        self, pid: str, to: ProjectStatus, opening: bool, approve: bool
    ) -> None:
        """The orchestrator proposes something, then the owner decides it."""
        registry = self.env.registry
        if opening:
            registry.propose_open_project(ORCH, Project(pid, "T", "Dev"), "Why", ("a.md",))
        else:
            registry.propose_project_status(ORCH, pid, to, "Why", ("a.md",))
        for proposal in registry.pending_project_proposals(OWNER):
            if proposal.project_id == pid and proposal.id is not None:
                registry.resolve_project_proposal(OWNER, proposal.id, approve, "because")

    @rule(agent_id=st.sampled_from(["a8", "a9"]), queue_limit=st.integers(min_value=1, max_value=3))
    def orchestrator_registers_an_agent(self, agent_id: str, queue_limit: int) -> None:
        """A fresh, in-scope agent: the one registration the orchestrator may make."""
        profile = AgentProfile(
            agent_id, ActorKind.AGENT, frozenset({"bug"}), frozenset({"p1"}), queue_limit
        )
        self.env.registry.register_agent(ORCH, profile)

    # --- what must always hold --------------------------------------------------------------

    @invariant()
    def the_database_holds(self) -> None:
        env = self.env
        assert env.verify().ok, "the hash chain broke"

        with env.engine.connect() as conn:
            pending = conn.exec_driver_sql(
                "SELECT project_id, count(*) FROM project_proposals WHERE state = 'pending'"
                " GROUP BY project_id"
            ).all()
            rows = dict(
                conn.exec_driver_sql("SELECT id, status FROM items WHERE kind = 'project'").all()
            )
            stored = {p.id: p for p in RegistryRepository(conn).list_agents()}
        assert all(count == 1 for _, count in pending), "two pending proposals for one project"

        replayed = dict(SEEDED)
        registered_by_orchestrator: list[str] = []
        # The orchestrator's projects as of each event: only the owner's approval adds one.
        held = set(ORCHESTRATOR_SCOPE[1])
        for event in env.events():
            if (
                event.type is EventType.ITEM_CREATED
                and event.payload.get("kind") == "epic"
                and event.actor_kind is ActorKind.ORCHESTRATOR
            ):
                assert event.payload["project"] in held, "epic outside its scope"
            elif event.type is EventType.ITEM_CREATED and event.payload.get("kind") == "project":
                replayed[event.entity_id] = "active"
                assert event.actor_kind is ActorKind.OWNER, "a non-owner created a project"
            elif event.type is EventType.PROJECT_STATUS_CHANGED:
                replayed[event.entity_id] = str(event.payload["to"])
                assert event.actor_kind is ActorKind.OWNER, "a non-owner changed a status"
            elif event.type is EventType.PROJECT_PROPOSAL_RESOLVED:
                assert event.actor_kind is ActorKind.OWNER, "a non-owner resolved a proposal"
            elif event.type is EventType.PROJECT_PROPOSED:
                if event.payload["kind"] == "change_status":
                    assert event.entity_id in held, "proposal outside its scope"
                assert (event.actor_kind, event.actor_id) == (ActorKind.ORCHESTRATOR, "o1")
                assert event.via is None, "a subagent proposed"
            elif event.type is EventType.AGENT_SCOPE_WIDENED:
                assert event.actor_kind is ActorKind.OWNER, "a non-owner widened a scope"
                added = event.payload["project_ids"]
                assert isinstance(added, list)
                assert set(added) <= set(replayed), "widened to a project that does not exist"
                held |= set(added)
            elif event.type is EventType.AGENT_REGISTERED and event.actor_kind is not (
                ActorKind.OWNER
            ):
                assert event.actor_kind is ActorKind.ORCHESTRATOR and event.via is None
                registered_by_orchestrator.append(event.entity_id)
        assert rows == replayed, "project rows differ from their events"

        types = ORCHESTRATOR_SCOPE[0]
        assert stored["o1"].allowed_project_ids == held, "its scope differs from its events"
        projects = held
        for agent_id in registered_by_orchestrator:
            profile = stored[agent_id]
            assert profile.kind is ActorKind.AGENT, "the orchestrator registered an orchestrator"
            assert profile.allowed_task_types <= types
            assert profile.allowed_project_ids <= projects
            assert profile.queue_limit <= ORCHESTRATOR_QUEUE_LIMIT


def test_the_registry_invariants_hold_under_random_use(migrated_template: Path):
    Machine.template = migrated_template
    COVERAGE.clear()
    run_state_machine_as_test(
        Machine,
        settings=settings(
            max_examples=25,
            stateful_step_count=20,
            deadline=None,
            suppress_health_check=[
                HealthCheck.too_slow,
                HealthCheck.data_too_large,
                HealthCheck.filter_too_much,
            ],
            database=None,
            derandomize=True,
        ),
    )
    for reached in (
        "project_proposed",
        "approved",
        "rejected",
        "project_status_changed",
        "item_created",
        "registered_by_orchestrator",
    ):
        assert COVERAGE[reached] > 0, f"the walk never reached {reached}: {dict(COVERAGE)}"
