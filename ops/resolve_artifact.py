#!/usr/bin/env python3
"""Resolve the CI artifact for a manual release, with provenance.

A manual release (a staging preview) has no arming CI run, so the artifact has to be
found by name. A name alone proves nothing: anybody with write access could upload a
`dist-<sha>` artifact from an unrelated workflow. This resolver accepts an artifact only
when all of the following hold:

  * exactly one artifact carries the exact name `dist-<sha><suffix>`, and it has not
    expired;
  * it was produced by the `CI` workflow of this repository;
  * that run concluded `success`;
  * the run was built from exactly that commit (`head_sha` equals it). CI now names its
    artifact after the commit under test, so the name and `head_sha` agree for pull request
    builds as well as for main.

Usage:
  python3 ops/resolve_artifact.py --artifacts artifacts.json --run run.json \
      --sha <40 hex> --repo owner/name [--suffix ""]

Exits 0 and prints the run id, or exits 1 with the reason on stderr.
"""
import argparse
import json
import sys

CI_WORKFLOW = "CI"


class Rejection(Exception):
    pass


def load(path, what):
    try:
        with open(path, encoding="utf-8") as fh:
            return json.load(fh)
    except FileNotFoundError:
        raise Rejection(f"{what} file not found: {path}")
    except json.JSONDecodeError as exc:
        raise Rejection(f"{what} file is not valid JSON: {exc}")


def resolve(artifacts, run, sha, repo, suffix=""):
    expected = f"dist-{sha}{suffix}"

    items = artifacts.get("artifacts") if isinstance(artifacts, dict) else None
    if not isinstance(items, list):
        raise Rejection("unexpected artifact list shape")
    matches = [a for a in items if isinstance(a, dict) and a.get("name") == expected]
    if not matches:
        raise Rejection(f"no artifact named {expected}")
    if len(matches) > 1:
        raise Rejection(f"{len(matches)} artifacts named {expected}; refusing to choose")
    artifact = matches[0]
    if artifact.get("expired"):
        raise Rejection(f"artifact {expected} has expired")

    if run.get("name") != CI_WORKFLOW:
        raise Rejection(f"artifact came from workflow '{run.get('name')}', not {CI_WORKFLOW}")
    if run.get("conclusion") != "success":
        raise Rejection(f"CI run {run.get('id')} concluded '{run.get('conclusion')}', not success")

    full_repo = (run.get("repository") or {}).get("full_name") or (run.get("head_repository") or {}).get("full_name")
    if full_repo and full_repo.lower() != repo.lower():
        raise Rejection(f"CI run belongs to {full_repo}, not {repo}")

    head = run.get("head_sha") or ""
    if head != sha:
        raise Rejection(
            f"CI run {run.get('id')} was built from {head[:12]}, not {sha[:12]}; "
            "the artifact is not attributable to this commit"
        )
    return int(run["id"]), "CI run head_sha"


def main(argv=None):
    parser = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    parser.add_argument("--artifacts", required=True)
    parser.add_argument("--run", required=True)
    parser.add_argument("--sha", required=True)
    parser.add_argument("--repo", required=True)
    parser.add_argument("--suffix", default="")
    args = parser.parse_args(argv)

    sha = args.sha.strip().lower()
    if len(sha) != 40 or any(c not in "0123456789abcdef" for c in sha):
        print(f"sha must be 40 hexadecimal characters, got '{args.sha}'", file=sys.stderr)
        return 1

    try:
        run_id, how = resolve(load(args.artifacts, "artifact list"), load(args.run, "run"), sha, args.repo, args.suffix)
    except Rejection as exc:
        print(f"refusing the manual release: {exc}", file=sys.stderr)
        return 1

    print(run_id)
    print(f"artifact provenance verified via {how}", file=sys.stderr)
    return 0


if __name__ == "__main__":
    sys.exit(main())
