import json
import re
from pathlib import Path

import yaml

ROOT = Path(__file__).resolve().parents[2]
CLAUDE = ROOT / ".claude"


def _frontmatter(path: Path) -> dict:
    match = re.match(r"^---\n(.*?)\n---\n", path.read_text(encoding="utf-8"), re.DOTALL)
    assert match, f"{path} has no frontmatter"
    return yaml.safe_load(match.group(1))


def test_every_agent_has_name_and_description():
    agents = sorted((CLAUDE / "agents").glob("*.md"))
    assert agents
    for path in agents:
        meta = _frontmatter(path)
        assert meta.get("name"), path
        assert meta.get("description"), path


def test_agent_name_matches_filename():
    for path in (CLAUDE / "agents").glob("*.md"):
        assert _frontmatter(path)["name"] == path.stem


def test_every_skill_has_name_and_description():
    skills = sorted((CLAUDE / "skills").glob("*/SKILL.md"))
    assert skills
    for path in skills:
        meta = _frontmatter(path)
        assert meta.get("name") == path.parent.name, path
        assert meta.get("description"), path


def test_rules_declare_paths():
    rules = sorted((CLAUDE / "rules").glob("*.md"))
    assert rules
    for path in rules:
        paths = _frontmatter(path).get("paths")
        assert isinstance(paths, list) and paths, path


def test_agents_never_get_approval_powers():
    # Golden rule 2: nothing in the agent definitions may grant merge/approve/delete.
    for path in (CLAUDE / "agents").glob("*.md"):
        tools = _frontmatter(path).get("tools") or ""
        assert "merge" not in str(tools).lower(), path


def test_reviewer_is_read_only():
    tools = str(_frontmatter(CLAUDE / "agents" / "reviewer.md").get("tools"))
    for forbidden in ("Edit", "Write", "NotebookEdit"):
        assert forbidden not in tools


def test_settings_hooks_point_at_existing_scripts():
    settings = json.loads((CLAUDE / "settings.json").read_text(encoding="utf-8"))
    commands = [
        hook["command"]
        for groups in settings["hooks"].values()
        for group in groups
        for hook in group["hooks"]
    ]
    assert commands
    for command in commands:
        script = re.search(r"tools/hooks/\w+\.py", command)
        assert script and (ROOT / script.group(0)).is_file(), command


def test_the_command_guard_runs_before_both_shells():
    settings = json.loads((CLAUDE / "settings.json").read_text(encoding="utf-8"))
    (group,) = [
        group
        for group in settings["hooks"]["PreToolUse"]
        if any("guard_bash.py" in hook["command"] for hook in group["hooks"])
    ]
    for tool in ("Bash", "PowerShell"):
        assert re.fullmatch(group["matcher"], tool), tool


def test_the_orchestrator_guard_runs_before_kairos_tools_and_bash():
    settings = json.loads((CLAUDE / "settings.json").read_text(encoding="utf-8"))
    groups = [
        group
        for group in settings["hooks"]["PreToolUse"]
        if any("guard_orchestrator.py" in hook["command"] for hook in group["hooks"])
    ]
    assert len(groups) == 1
    matcher = groups[0]["matcher"]
    for tool in (
        "Bash",
        "PowerShell",
        "mcp__kairos__orchestrator_assign_task",
        "mcp__kairos_reviewer__orchestrator_assign_task",
    ):
        assert re.fullmatch(matcher, tool), tool
    assert not re.fullmatch(matcher, "Read")


# --- the harness layer B: who may call what (ADR-0008) ---------------------------------------

ORCHESTRATOR_TOOLS = [
    f"mcp__kairos__orchestrator_{name}"
    for name in (
        "list_tasks",
        "list_agents",
        "list_projects",
        "list_proposals",
        "assign_task",
        "unassign_task",
        "triage_task",
        "add_dependency",
        "remove_dependency",
        "create_epic",
        "register_agent",
        "propose_project",
        "propose_project_status",
    )
]


ORCHESTRATOR_AGENT_TOOLS = [
    f"mcp__kairos__{name}"
    for name in (
        "get_task",
        "propose_task",
        "update_task",
        "add_subtask",
        "move_subtask",
        "request_access",
    )
]


def _tools(name: str) -> list[str]:
    """The `tools` list of an agent file, split on commas that are not inside parentheses."""
    raw = str(_frontmatter(CLAUDE / "agents" / f"{name}.md").get("tools") or "")
    parts: list[str] = []
    depth, current = 0, ""
    for char in raw:
        depth += (char == "(") - (char == ")")
        if char == "," and depth == 0:
            parts.append(current.strip())
            current = ""
        else:
            current += char
    return [*parts, current.strip()] if current.strip() else parts


def _agent_names() -> list[str]:
    return sorted(path.stem for path in (CLAUDE / "agents").glob("*.md"))


def test_only_the_orchestrator_lists_orchestrator_tools():
    for name in _agent_names():
        listed = [t for t in _tools(name) if "orchestrator_" in t or "*" in t]
        assert bool(listed) == (name == "orchestrator"), (name, listed)


def test_every_subagent_has_an_explicit_allowlist_of_tools():
    """No `tools` line would inherit every tool, the Kairos orchestrator tools included."""
    for name in _agent_names():
        assert _tools(name), name


def test_the_orchestrator_lists_each_orchestrator_tool_and_only_the_known_subagents():
    tools = _tools("orchestrator")
    mcp = [t for t in tools if t.startswith("mcp__")]
    assert sorted(t for t in mcp if "orchestrator_" in t) == sorted(ORCHESTRATOR_TOOLS)
    # It splits and prioritises tasks with the agent tools, so it needs them too (design §6.2).
    assert sorted(t for t in mcp if "orchestrator_" not in t) == sorted(ORCHESTRATOR_AGENT_TOOLS)
    spawn = [t for t in tools if t.startswith("Agent(")]
    assert len(spawn) == 1, tools
    allowed = [a.strip() for a in spawn[0].removeprefix("Agent(").removesuffix(")").split(",")]
    assert sorted(allowed) == sorted(n for n in _agent_names() if n != "orchestrator")


def test_no_subagent_may_spawn_other_agents():
    for name in _agent_names():
        if name != "orchestrator":
            assert not [t for t in _tools(name) if t.startswith(("Agent", "Task"))], name


def test_no_agent_file_carries_a_token_or_its_own_mcp_server():
    """An agent file is shared by every session; a token fixes one (agent, via) pair."""
    for path in (CLAUDE / "agents").glob("*.md"):
        text = path.read_text(encoding="utf-8")
        assert "mcpServers" not in text and "KAIROS_TOKEN" not in text, path
        assert not re.search(r"kai_[A-Za-z0-9_-]{20,}", text), path


def test_the_secrets_guard_runs_before_shells_and_file_tools():
    settings = json.loads((CLAUDE / "settings.json").read_text(encoding="utf-8"))
    [group] = [
        group
        for group in settings["hooks"]["PreToolUse"]
        if any("guard_secrets.py" in hook["command"] for hook in group["hooks"])
    ]
    for tool in ("Bash", "PowerShell", "Read", "Grep", "Glob", "Edit", "Write"):
        assert re.fullmatch(group["matcher"], tool), tool
    assert {"Read(~/.kairos/**)", "Edit(~/.kairos/**)"} <= set(settings["permissions"]["deny"])


def test_the_plan_file_and_the_skills_of_the_working_loop_exist():
    for name in ("join-kairos", "sync-plan"):
        meta = _frontmatter(CLAUDE / "skills" / name / "SKILL.md")
        assert meta["name"] == name and meta["description"]
    plan = (ROOT / "PLAN.md").read_text(encoding="utf-8")
    # The example entry in the header is fenced, so a sync does not import it. Real entries are
    # unfenced `##` headings and are allowed: only the example's heading must stay inside a fence.
    example = "## Show the open blockers from the server"
    fenced = re.findall(r"```.*?```", plan, flags=re.DOTALL)
    unfenced = re.sub(r"```.*?```", "", plan, flags=re.DOTALL)
    assert any(example in block for block in fenced)
    assert example not in unfenced
