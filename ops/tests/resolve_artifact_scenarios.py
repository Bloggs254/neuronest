#!/usr/bin/env python3
"""Executable tests for ops/resolve_artifact.py.

The fixtures mirror the shapes GitHub returns. The positive case is the real one measured
on 2026-12-06: PR #16's CI run 47668747937 built `dist-c0f03f95…` for a pull request whose
head was 45c2331c2ee0…, so the artifact name carries the merge commit while the run's
head_sha carries the PR head.
"""
import json
import pathlib
import subprocess
import sys
import tempfile

ROOT = pathlib.Path(__file__).resolve().parents[2]
SCRIPT = ROOT / "ops" / "resolve_artifact.py"
REPO = "Bloggs254/neuronest"
MERGE = "c0f03f9578482605a586536d73024c08a97ea09e"
HEAD = "45c2331c2ee06c496d2574d2c7eef476607b0466"


def run(artifacts, run_doc, sha=MERGE):
    with tempfile.TemporaryDirectory() as tmp:
        ap = pathlib.Path(tmp, "artifacts.json"); ap.write_text(json.dumps(artifacts), encoding="utf-8")
        rp = pathlib.Path(tmp, "run.json"); rp.write_text(json.dumps(run_doc), encoding="utf-8")
        return subprocess.run([sys.executable, str(SCRIPT), "--artifacts", str(ap), "--run", str(rp),
                               "--sha", sha, "--repo", REPO], capture_output=True, text=True)


def artifacts(name, expired=False, count=1):
    return {"total_count": count, "artifacts": [
        {"id": 15987585108, "name": name, "expired": expired,
         "workflow_run": {"id": 47668747937, "head_sha": HEAD}} for _ in range(count)]}


def ci_run(**over):
    doc = {"id": 47668747937, "name": "CI", "conclusion": "success", "head_sha": HEAD,
           "repository": {"full_name": REPO},
           "pull_requests": [{"number": 16, "merge_commit_sha": MERGE}]}
    doc.update(over)
    return doc


CASES = []


def case(name, ok, detail=""):
    CASES.append(ok)
    print(f"{'PASS' if ok else 'FAIL'} | {name:56s} {detail}")


def main():
    r = run(artifacts(f"dist-{HEAD}"), ci_run(), sha=HEAD)
    case("artifact from the tested commit is accepted", r.returncode == 0 and r.stdout.strip() == "47668747937", r.stderr.strip()[:70])

    r = run(artifacts(f"dist-{MERGE}"), ci_run())
    case("artifact named after another commit is refused", r.returncode == 1 and ("no artifact named" in r.stderr or "not " in r.stderr), r.stderr.strip()[:70])

    r = run(artifacts(f"dist-{MERGE}"), ci_run(head_sha=MERGE, pull_requests=[]))
    case("direct head_sha association is accepted", r.returncode == 0, r.stdout.strip())

    r = run(artifacts(f"dist-{HEAD}"), ci_run())
    case("wrong artifact name is refused", r.returncode == 1 and "no artifact named" in r.stderr, r.stderr.strip()[:60])

    r = run(artifacts(f"dist-{MERGE}", count=2), ci_run())
    case("duplicate artifacts are refused", r.returncode == 1 and "refusing to choose" in r.stderr, r.stderr.strip()[:60])

    r = run(artifacts(f"dist-{MERGE}", expired=True), ci_run())
    case("expired artifact is refused", r.returncode == 1 and "expired" in r.stderr, r.stderr.strip()[:60])

    r = run(artifacts(f"dist-{MERGE}"), ci_run(name="Deploy staging"))
    case("artifact from another workflow is refused", r.returncode == 1 and "not CI" in r.stderr, r.stderr.strip()[:60])

    r = run(artifacts(f"dist-{MERGE}"), ci_run(conclusion="failure"))
    case("failed CI run is refused", r.returncode == 1 and "not success" in r.stderr, r.stderr.strip()[:60])

    r = run(artifacts(f"dist-{MERGE}"), ci_run(repository={"full_name": "someone/else"}))
    case("artifact from another repository is refused", r.returncode == 1 and "not Bloggs254/neuronest" in r.stderr, r.stderr.strip()[:60])

    other = "a" * 40
    r = run(artifacts(f"dist-{other}"), ci_run(), sha=other)
    case("artifact not built from the commit is refused",
         r.returncode == 1 and "not " + other[:12] in r.stderr, r.stderr.strip()[:60])

    r = run(artifacts(f"dist-{MERGE}"), ci_run(), sha="c0f03f9")
    case("short sha is refused before any lookup", r.returncode == 1 and "40 hexadecimal" in r.stderr, r.stderr.strip()[:60])

    print(f"\n{sum(CASES)}/{len(CASES)} artifact-resolution cases passed")
    return 0 if all(CASES) else 1


if __name__ == "__main__":
    sys.exit(main())
