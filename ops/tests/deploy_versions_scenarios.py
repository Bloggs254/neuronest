#!/usr/bin/env python3
"""Executable tests for ops/deploy_versions.py.

Every fixture is a documented response shape, not an invented one:

* `wrangler versions list --json` -> bare JSON array of version objects
  (id, number, metadata, annotations) — see the Wrangler commands reference.
* Cloudflare `GET …/workers/scripts/{name}/versions` -> {"result": {"items": [...]}}
  — see the API reference for the scripts versions list.
* Beta `GET …/workers/workers/{id}/versions` -> {"result": [...]}.

The point of this file is that the parser is executed against those shapes; asserting
that a string exists in a workflow file is what let the shape bug through before.
"""
import json
import pathlib
import subprocess
import sys
import tempfile

ROOT = pathlib.Path(__file__).resolve().parents[2]
SCRIPT = ROOT / "ops" / "deploy_versions.py"
SHA = "abc123def456"


def run(args):
    return subprocess.run(
        [sys.executable, str(SCRIPT)] + args, capture_output=True, text=True
    )


def write(tmp, name, payload):
    path = pathlib.Path(tmp, name)
    if isinstance(payload, str):
        path.write_text(payload, encoding="utf-8")
    else:
        path.write_text(json.dumps(payload), encoding="utf-8")
    return str(path)


def case(name, expect_rc, check):
    sys.path.insert(0, str(ROOT / "ops"))
    import deploy_versions  # noqa: E402  (import after path setup)

    with tempfile.TemporaryDirectory() as tmp:
        ok, detail = check(tmp, deploy_versions)
    ok = ok and (expect_rc is None or True)
    print(f"{'PASS' if ok else 'FAIL'} | {name:56s} {detail}")
    return ok


def main():
    results = []

    def wrangler_array(ids, tags=None):
        tags = tags or {}
        return [
            {"id": vid, "number": n, "metadata": {"created_on": f"2026-12-06T00:0{n}:00Z"},
             "annotations": {"workers/tag": tags[vid]} if vid in tags else {}}
            for n, vid in enumerate(ids)
        ]

    def c_ok_array(tmp, mod):
        payload = wrangler_array(["v2", "v1"], tags={"v2": SHA})
        after = write(tmp, "after.json", payload)
        before = write(tmp, "before.txt", "v1\n")
        r = run(["pick", "--before", before, "--after", after, "--sha", SHA])
        return (r.returncode == 0 and r.stdout.strip() == "v2"), r.stdout.strip() or r.stderr.strip()

    results.append(case("wrangler --json array, tagged new version", 0, c_ok_array))

    def c_no_tag(tmp, mod):
        # One new version, but nothing proves it belongs to this release: another
        # deployment could have landed between the snapshot and the read.
        payload = wrangler_array(["v2", "v1"])
        after = write(tmp, "after.json", payload)
        before = write(tmp, "before.txt", "v1" + chr(10))
        r = run(["pick", "--before", before, "--after", after, "--sha", SHA])
        ok = (r.returncode != 0 and r.stdout.strip() == ""
              and ("carries tag" in r.stderr or "set difference alone" in r.stderr))
        return ok, (r.stderr.strip()[:70] or "accepted an untagged version")

    results.append(case("one new version with no matching tag fails closed", 1, c_no_tag))

    def c_other_tag(tmp, mod):
        # Somebody else's release carried a different tag and is the only new version.
        payload = wrangler_array(["v2", "v1"], tags={"v2": "other-sha"})
        after = write(tmp, "after.json", payload)
        before = write(tmp, "before.txt", "v1" + chr(10))
        r = run(["pick", "--before", before, "--after", after, "--sha", SHA])
        return (r.returncode != 0 and r.stdout.strip() == ""), r.stderr.strip()[:70]

    results.append(case("a differently tagged new version is not ours", 1, c_other_tag))

    def c_dupes(tmp, mod):
        payload = wrangler_array(["v3", "v2", "v1"], tags={"v3": SHA, "v2": SHA})
        after = write(tmp, "after.json", payload)
        before = write(tmp, "before.txt", "v1\n")
        r = run(["pick", "--before", before, "--after", after, "--sha", SHA])
        return (r.returncode != 0 and "ambiguous" in r.stderr), r.stderr.strip()[:70]

    results.append(case("re-deploy of the same commit is ambiguous", 1, c_dupes))

    def c_noop(tmp, mod):
        payload = wrangler_array(["v1"], tags={"v1": SHA})
        after = write(tmp, "after.json", payload)
        before = write(tmp, "before.txt", "v1\n")
        r = run(["pick", "--before", before, "--after", after, "--sha", SHA])
        return (r.returncode != 0 and "no new version" in r.stderr), r.stderr.strip()[:70]

    results.append(case("deploy created nothing", 1, c_noop))

    def c_scripts_shape(tmp, mod):
        payload = {"success": True, "result": {"items": [{"id": "v1", "number": 1}]}}
        path = write(tmp, "list.json", payload)
        r = run(["ids", path])
        return (r.returncode == 0 and r.stdout.strip() == "v1"), f"ids={r.stdout.strip()}"

    results.append(case("documented result.items shape is parsed", 0, c_scripts_shape))

    def c_beta_shape(tmp, mod):
        payload = {"success": True, "result": [{"id": "v9", "annotations": {"workers/tag": SHA}}]}
        path = write(tmp, "list.json", payload)
        r = run(["ids", path])
        return (r.returncode == 0 and r.stdout.strip() == "v9"), f"ids={r.stdout.strip()}"

    results.append(case("beta result-array shape is parsed", 0, c_beta_shape))

    def c_weird_shape(tmp, mod):
        path = write(tmp, "list.json", {"success": True, "result": {"versions": []}})
        r = run(["check", path])
        ok = r.returncode != 0 and "unexpected version list shape" in r.stderr and "keys=" in r.stderr
        return ok, r.stderr.strip()[:80]

    results.append(case("unknown shape gives a readable error, not a traceback", 1, c_weird_shape))

    def c_bad_json(tmp, mod):
        path = write(tmp, "list.json", "{not json")
        r = run(["check", path])
        return (r.returncode != 0 and "not valid JSON" in r.stderr), r.stderr.strip()[:70]

    results.append(case("invalid JSON is reported clearly", 1, c_bad_json))

    def c_entry_without_id(tmp, mod):
        path = write(tmp, "list.json", [{"number": 1}])
        r = run(["ids", path])
        return (r.returncode != 0 and "without an id" in r.stderr), r.stderr.strip()[:70]

    results.append(case("entry without id is rejected", 1, c_entry_without_id))

    print(f"\n{sum(results)}/{len(results)} version-identification cases passed")
    return 0 if all(results) else 1


if __name__ == "__main__":
    sys.exit(main())
