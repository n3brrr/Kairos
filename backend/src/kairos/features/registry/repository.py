"""Storing projects, epics and agent profiles. Works inside the caller's transaction."""

from collections.abc import Mapping
from dataclasses import replace

from sqlalchemy import Connection, RowMapping, literal_column, select, update
from sqlalchemy.dialects.sqlite import insert

from kairos.adapters.db.schema import agents, items, project_proposals
from kairos.domain.actor import ActorKind, AgentProfile
from kairos.domain.proposals import ProjectProposal, ProposalKind, ProposalState
from kairos.domain.registry import Epic, Project
from kairos.domain.status import ProjectStatus


class RegistryRepository:
    def __init__(self, conn: Connection) -> None:
        self._conn = conn

    def save_project(self, project: Project) -> None:
        values = {
            "id": project.id,
            "kind": "project",
            "title": project.title,
            "status": project.status.value,
            "area": project.area,
        }
        self._upsert_item(values)

    def save_epic(self, epic: Epic) -> None:
        values = {
            "id": epic.id,
            "kind": "epic",
            "parent_id": epic.project_id,
            "title": epic.title,
        }
        self._upsert_item(values)

    def _upsert_item(self, values: Mapping[str, object]) -> None:
        statement = insert(items).values(**values)
        changed = {key: statement.excluded[key] for key in values if key not in ("id", "kind")}
        self._conn.execute(statement.on_conflict_do_update(index_elements=["id"], set_=changed))

    def get_project(self, project_id: str) -> Project | None:
        row = (
            self._conn.execute(
                select(items).where(items.c.id == project_id, items.c.kind == "project")
            )
            .mappings()
            .first()
        )
        if row is None:
            return None
        return Project(row["id"], row["title"], row["area"], ProjectStatus(row["status"]))

    def list_projects(self) -> list[Project]:
        rows = self._conn.execute(
            select(items).where(items.c.kind == "project").order_by(literal_column("items.rowid"))
        )
        return [
            Project(row["id"], row["title"], row["area"], ProjectStatus(row["status"]))
            for row in rows.mappings()
        ]

    def list_epics(self, project_id: str | None = None) -> list[Epic]:
        """Epics in the order they were created, of one project when `project_id` is given."""
        query = select(items).where(items.c.kind == "epic").order_by(literal_column("items.rowid"))
        if project_id is not None:
            query = query.where(items.c.parent_id == project_id)
        rows = self._conn.execute(query)
        return [Epic(row["id"], row["parent_id"], row["title"]) for row in rows.mappings()]

    def add_proposal(self, proposal: ProjectProposal) -> ProjectProposal:
        """Store a new proposal and return it with its generated `id`."""
        result = self._conn.execute(
            project_proposals.insert().values(
                project_id=proposal.project_id,
                kind=proposal.kind.value,
                requested_by=proposal.requested_by,
                via=proposal.via,
                summary=proposal.summary,
                files=list(proposal.files),
                title=proposal.title,
                area=proposal.area,
                target_status=(
                    proposal.target_status.value if proposal.target_status is not None else None
                ),
                state=proposal.state.value,
                note=proposal.note,
            )
        )
        return replace(proposal, id=result.lastrowid)

    def get_proposal(self, proposal_id: int) -> ProjectProposal | None:
        row = (
            self._conn.execute(
                select(project_proposals).where(project_proposals.c.id == proposal_id)
            )
            .mappings()
            .first()
        )
        return _proposal(row) if row is not None else None

    def pending_proposal_exists(self, project_id: str) -> bool:
        found = self._conn.execute(
            select(project_proposals.c.id).where(
                project_proposals.c.project_id == project_id,
                project_proposals.c.state == ProposalState.PENDING.value,
            )
        ).first()
        return found is not None

    def update_proposal(self, proposal: ProjectProposal) -> None:
        """Record the owner's decision: only the state and the note ever change."""
        self._conn.execute(
            update(project_proposals)
            .where(project_proposals.c.id == proposal.id)
            .values(state=proposal.state.value, note=proposal.note)
        )

    def pending_proposals(self) -> list[ProjectProposal]:
        rows = self._conn.execute(
            select(project_proposals)
            .where(project_proposals.c.state == ProposalState.PENDING.value)
            .order_by(project_proposals.c.id)
        )
        return [_proposal(row) for row in rows.mappings()]

    def project_exists(self, project_id: str) -> bool:
        found = self._conn.execute(
            select(items.c.id).where(items.c.id == project_id, items.c.kind == "project")
        ).first()
        return found is not None

    def item_exists(self, item_id: str) -> bool:
        """Whether any item (project, epic, task or subtask row) has this id."""
        return (
            self._conn.execute(select(items.c.id).where(items.c.id == item_id)).first() is not None
        )

    def epic_project_id(self, epic_id: str) -> str | None:
        """The project an epic belongs to, or None when `epic_id` is not an epic."""
        return self._conn.execute(
            select(items.c.parent_id).where(items.c.id == epic_id, items.c.kind == "epic")
        ).scalar_one_or_none()

    def save_agent(self, profile: AgentProfile) -> None:
        values = {
            "id": profile.id,
            "kind": profile.kind.value,
            "allowed_task_types": sorted(profile.allowed_task_types),
            "allowed_project_ids": sorted(profile.allowed_project_ids),
            "queue_limit": profile.queue_limit,
        }
        statement = insert(agents).values(**values)
        changed = {key: statement.excluded[key] for key in values if key != "id"}
        self._conn.execute(statement.on_conflict_do_update(index_elements=["id"], set_=changed))

    def get_agent(self, agent_id: str) -> AgentProfile | None:
        row = self._conn.execute(select(agents).where(agents.c.id == agent_id)).mappings().first()
        return _profile(row) if row is not None else None

    def list_agents(self) -> list[AgentProfile]:
        rows = self._conn.execute(select(agents).order_by(literal_column("agents.rowid")))
        return [_profile(row) for row in rows.mappings()]


def _profile(row: RowMapping) -> AgentProfile:
    return AgentProfile(
        id=row["id"],
        kind=ActorKind(row["kind"]),
        allowed_task_types=frozenset(row["allowed_task_types"]),
        allowed_project_ids=frozenset(row["allowed_project_ids"]),
        queue_limit=row["queue_limit"],
    )


def _proposal(row: RowMapping) -> ProjectProposal:
    return ProjectProposal(
        id=row["id"],
        project_id=row["project_id"],
        kind=ProposalKind(row["kind"]),
        requested_by=row["requested_by"],
        via=row["via"],
        summary=row["summary"],
        files=tuple(row["files"]),
        title=row["title"],
        area=row["area"],
        target_status=(
            ProjectStatus(row["target_status"]) if row["target_status"] is not None else None
        ),
        state=ProposalState(row["state"]),
        note=row["note"],
    )
