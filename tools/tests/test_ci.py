"""CI shares the steps of `check` among jobs: nothing may be lost on the way."""

from pathlib import Path

import yaml
from check import build_steps

ROOT = Path(__file__).resolve().parents[2]
JOBS = yaml.safe_load((ROOT / ".github/workflows/ci.yml").read_text(encoding="utf-8"))["jobs"]


def _check_steps(job: dict) -> list[str]:
    commands = [step.get("run", "") for step in job["steps"]]
    return [
        name
        for command in commands
        if "tools/check.py --only" in command
        for name in command.split("--only", 1)[1].split()
    ]


def test_every_step_of_check_runs_in_exactly_one_job():
    shared = [name for job in JOBS.values() for name in _check_steps(job)]
    assert sorted(shared) == sorted(step.name for step in build_steps(ROOT))


def test_the_required_job_waits_for_every_job_that_runs_a_step_and_never_skips():
    working = {name for name, job in JOBS.items() if _check_steps(job)}
    assert set(JOBS["check"]["needs"]) == working
    assert JOBS["check"]["if"] == "always()"


def test_the_shards_are_complete():
    shards = JOBS["backend-tests"]["strategy"]["matrix"]["shard"]
    assert shards == [f"{part}/{len(shards)}" for part in range(1, len(shards) + 1)]
