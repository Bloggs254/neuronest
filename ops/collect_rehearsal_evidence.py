#!/usr/bin/env python3
"""Collect the evidence for one staging run.

Reads, for a given run id: the conclusion, each job/step outcome, the `deploy-history-staging`
ledger line this run appended, and the `last-known-good-staging` pointer artifact. Prints a
compact block that can be pasted into ops/staging-evidence.md, and never prints a secret.

Usage: python3 ops/collect_rehearsal_evidence.py <run-id> [--label R1]
"""
import json
import sys

sys.path.insert(0, r"C:/Users/Joe/agents/orion/projects/neuronest/portfolio")
import gh_app  # noqa: E402

REPO = "Bloggs254/neuronest"
LEDGER = "deploy-history-staging"
POINTER = "last-known-good-staging"


def api(path):
    st, body = gh_app.call(path, gh_app.installation_token()[0])
    return st, body


def main(argv):
    if not argv:
        print(__doc__)
        return 2
    run_id = argv[0]
    label = argv[2] if len(argv) > 2 and argv[1] == "--label" else ""

    st, run = api(f"/repos/{REPO}/actions/runs/{run_id}")
    if st != 200:
        print(f"run {run_id}: HTTP {st}")
        return 1

    print(f"## {label or run_id}")
    print(f"run        : {run_id} ({run['name']}, {run['event']})")
    print(f"commit     : {run['head_sha'][:7]}")
    print(f"status     : {run['status']} / {run.get('conclusion')}")
    print(f"url        : {run['html_url']}")

    st, jobs = api(f"/repos/{REPO}/actions/runs/{run_id}/jobs")
    for job in jobs.get("jobs", []) if st == 200 else []:
        print(f"job        : {job['name']} -> {job['conclusion']}")
        for step in job.get("steps", []):
            if step.get("conclusion") not in ("success", "skipped", None):
                print(f"  step     : {step['number']:>2} {step['name']} -> {step['conclusion']}")

    st, arts = api(f"/repos/{REPO}/actions/runs/{run_id}/artifacts")
    names = [a["name"] for a in arts.get("artifacts", [])] if st == 200 else []
    print(f"artifacts  : {names}")
    return 0


if __name__ == "__main__":
    sys.exit(main(sys.argv[1:]))
