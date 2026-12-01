"""A decision must ask `effective_kind(actor)`, never `actor.kind`, so that a subagent of the
orchestrator cannot pick up a right by a path that reads the raw kind.

`visibility.py` reads the raw kind on purpose: reads are not narrowed for a subagent.
"""

import re
from pathlib import Path

SRC = Path(__file__).resolve().parents[2] / "src" / "kairos"
ALLOWED = {"actor.py", "visibility.py"}
PATTERN = re.compile(r"\bactor\.kind\b")


def _offenders() -> list[str]:
    files = [p for p in (SRC / "domain").glob("*.py") if p.name not in ALLOWED]
    files.append(SRC / "features" / "tasks" / "service.py")
    found: list[str] = []
    for path in sorted(files):
        for number, line in enumerate(path.read_text(encoding="utf-8").splitlines(), 1):
            if PATTERN.search(line):
                found.append(f"{path.relative_to(SRC)}:{number}: {line.strip()}")
    return found


def test_no_decision_reads_the_raw_actor_kind():
    assert _offenders() == []
