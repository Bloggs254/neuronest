#!/usr/bin/env python3
"""Version identification for the NeuroNest deploy pipeline.

The pipeline reads version lists with `wrangler versions list --json` and passes the
resulting JSON here. Keeping the decision logic in a script (rather than inline jq)
means it can be tested against real documented payloads instead of being asserted as
a substring of a YAML file.

Subcommands
    ids   <json-file>                  one version id per line, in the order given
    pick  --before F --after F --sha S print the id that belongs to this release
    check <json-file>                  validate the shape, exit 1 with a clear message

`pick` accepts a version only when it is tagged with the commit AND absent from the
pre-deploy snapshot AND unique. A set difference alone is never accepted: if the tag is
missing, the run fails closed even when exactly one new version appeared. Several
candidates, or none, also exit non-zero.
"""
import argparse
import json
import sys


class ShapeError(Exception):
    pass


def load_versions(path):
    """Return a list of version objects from wrangler --json output.

    Accepted shapes, both documented:
      * a bare array (wrangler versions list --json)
      * {"result": {"items": [...]}} (Cloudflare scripts endpoint)
      * {"result": [...]} (beta workers endpoint)
    Anything else is a shape error, reported as such rather than as a stack trace.
    """
    try:
        with open(path, encoding="utf-8") as fh:
            data = json.load(fh)
    except FileNotFoundError:
        raise ShapeError(f"version list file not found: {path}")
    except json.JSONDecodeError as exc:
        raise ShapeError(f"version list is not valid JSON: {exc}")

    if isinstance(data, list):
        items = data
    elif isinstance(data, dict):
        result = data.get("result")
        if isinstance(result, list):
            items = result
        elif isinstance(result, dict) and isinstance(result.get("items"), list):
            items = result["items"]
        elif isinstance(data.get("items"), list):
            items = data["items"]
        else:
            raise ShapeError(f"unexpected version list shape: keys={sorted(data)[:6]}")
    else:
        raise ShapeError(f"unexpected version list type: {type(data).__name__}")

    for item in items:
        if not isinstance(item, dict) or not item.get("id"):
            raise ShapeError(f"version entry without an id: {str(item)[:80]}")
    return items


def version_ids(items):
    return [v["id"] for v in items]


def tag_of(version):
    annotations = version.get("annotations") or {}
    if not isinstance(annotations, dict):
        return ""
    return annotations.get("workers/tag") or annotations.get("tag") or ""


def pick(before_ids, versions, sha):
    """Return the id of the version created by this release.

    Both conditions are mandatory and both must be unique:
      * the version carries this commit's tag annotation, and
      * the version is absent from the pre-deploy snapshot.

    A set difference alone is never enough. Another deployment can land between the
    snapshot and the read, and then the single new version is somebody else's release.
    Refusing to guess is the only safe outcome.
    """
    tagged = [v["id"] for v in versions if tag_of(v) == sha]
    new = [v["id"] for v in versions if v["id"] not in before_ids]
    mine = [v for v in tagged if v in new]

    if len(mine) == 1:
        return mine[0], "tag + set difference"
    if len(mine) > 1:
        raise SystemExit(f"ambiguous: {len(mine)} new versions carry tag {sha}; refusing to guess")
    if len(new) == 0:
        raise SystemExit("deploy reported success but created no new version")
    if not tagged:
        raise SystemExit(
            f"no version carries tag {sha}; {len(new)} new version(s) appeared. "
            "A set difference alone cannot prove this release owns them."
        )
    raise SystemExit(
        f"ambiguous: {len(new)} new version(s), none of them tagged {sha}"
    )


def main(argv=None):
    parser = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    sub = parser.add_subparsers(dest="cmd", required=True)

    p_ids = sub.add_parser("ids", help="print version ids, one per line")
    p_ids.add_argument("json_file")

    p_check = sub.add_parser("check", help="validate the response shape")
    p_check.add_argument("json_file")

    p_pick = sub.add_parser("pick", help="print the id that belongs to this release")
    p_pick.add_argument("--before", required=True)
    p_pick.add_argument("--after", required=True)
    p_pick.add_argument("--sha", required=True)

    args = parser.parse_args(argv)

    try:
        if args.cmd == "ids":
            for vid in version_ids(load_versions(args.json_file)):
                print(vid)
            return 0

        if args.cmd == "check":
            items = load_versions(args.json_file)
            print(f"shape ok: {len(items)} version(s)")
            return 0

        if args.cmd == "pick":
            before = {line.strip() for line in open(args.before, encoding="utf-8") if line.strip()}
            versions = load_versions(args.after)
            vid, how = pick(before, versions, args.sha)
            print(vid)
            print(f"identified by {how}", file=sys.stderr)
            return 0
    except ShapeError as exc:
        print(f"unexpected version list: {exc}", file=sys.stderr)
        return 1

    return 2


if __name__ == "__main__":
    sys.exit(main())
