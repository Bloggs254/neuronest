#!/usr/bin/env python3
"""Scenario tests for the deployed-version identification block in deploy.yml.

The block is extracted from the workflow and executed as real shell against fixture
version lists, so the shipped decision logic is what gets tested:

    one tagged+new version      -> that version
    two tagged+new versions     -> fail closed (re-deploy of the same commit)
    no tag, exactly one new     -> that version (fallback when the API omits tags)
    no tag, several new         -> fail closed
    tagged but nothing new      -> fail closed (deploy did not take effect)
    nothing tagged, nothing new -> fail closed

    python3 ops/tests/deploy_capture_scenarios.py
"""
import os
import pathlib
import re
import subprocess
import sys
import tempfile

ROOT = pathlib.Path(__file__).resolve().parents[2]
WORKFLOW = ROOT / ".github" / "workflows" / "deploy.yml"


def extract_block():
    text = WORKFLOW.read_text(encoding="utf-8")
    start = text.index("          comm -13 ")
    end = text.index('          echo "version_id=$VID" >> "$GITHUB_OUTPUT"')
    block = text[start:end]
    return "\n".join(line[10:] if line.startswith(" " * 10) else line for line in block.splitlines())


def run_case(name, before, tagged, after, expect, sha="abc123"):
    block = extract_block()
    with tempfile.TemporaryDirectory() as tmp:
        for fname, ids in (("versions-before.txt", before), ("versions-tagged.txt", tagged), ("versions-after.txt", after)):
            pathlib.Path(tmp, fname).write_text("".join(f"{i}\n" for i in ids), encoding="utf-8")
        script = (
            "set -euo pipefail\n"
            f'RUNNER_TEMP="{tmp}"\n'
            f'SHA="{sha}"\n'
            + block
            + '\necho "VID=$VID"\n'
        )
        r = subprocess.run(["bash", "-c", script], capture_output=True, text=True)
        ok = (r.returncode == 0) if expect == "pass" else (r.returncode != 0)
        vid = next((l.split("=", 1)[1] for l in r.stdout.splitlines() if l.startswith("VID=")), "")
        detail = vid if ok and expect == "pass" else ("refused: " + next((l for l in r.stdout.splitlines() if "error" in l.lower()), ""))[:70]
        print(f"{'PASS' if ok else 'FAIL'} | {name:44s} rc={r.returncode} {detail}")
        return ok


def main():
    cases = [
        ("one tagged and new", ["v1"], ["v2"], ["v1", "v2"], "pass"),
        ("two tagged and new (same commit re-deployed)", ["v1"], ["v2", "v3"], ["v1", "v2", "v3"], "fail"),
        ("no tag, exactly one new", ["v1"], [], ["v1", "v2"], "pass"),
        ("no tag, several new", ["v1"], [], ["v1", "v2", "v3"], "fail"),
        ("tagged but nothing new (no-op deploy)", ["v1", "v2"], ["v2"], ["v1", "v2"], "fail"),
        ("nothing tagged, nothing new", ["v1"], [], ["v1"], "fail"),
    ]
    results = [run_case(*c) for c in cases]
    print(f"\n{sum(results)}/{len(results)} capture scenarios passed")
    return 0 if all(results) else 1


if __name__ == "__main__":
    sys.exit(main())
