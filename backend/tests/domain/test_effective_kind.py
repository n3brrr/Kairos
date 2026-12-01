import pytest

from kairos.domain.actor import Actor, ActorKind, effective_kind


@pytest.mark.parametrize(
    ("actor", "expected"),
    [
        (Actor(ActorKind.OWNER, "owner"), ActorKind.OWNER),
        (Actor(ActorKind.AGENT, "a1"), ActorKind.AGENT),
        (Actor(ActorKind.SYSTEM, "system"), ActorKind.SYSTEM),
        (Actor(ActorKind.ORCHESTRATOR, "o1"), ActorKind.ORCHESTRATOR),
        (Actor(ActorKind.ORCHESTRATOR, "o1", via="reviewer"), ActorKind.AGENT),
        (Actor(ActorKind.AGENT, "a1", via="reviewer"), ActorKind.AGENT),
    ],
)
def test_a_subagent_of_the_orchestrator_is_an_agent_and_nobody_else_changes(
    actor: Actor, expected: ActorKind
):
    assert effective_kind(actor) is expected
