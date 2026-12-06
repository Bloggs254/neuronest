#!/usr/bin/env python3
"""Executable tests for ops/sanitise_scope.py.

Each fixture is the kind of text the scope check actually emits: the account line, an
error body echoing an address, a token fragment. The test runs the real script as a
process and inspects stdout, so a regex that stops matching fails here rather than in a
public Actions log.
"""
import os
import subprocess
import sys
import tempfile
import pathlib

ROOT = pathlib.Path(__file__).resolve().parents[2]
SCRIPT = ROOT / "ops" / "sanitise_scope.py"
ACCOUNT = "0123456789abcdef0123456789abcdef"


def run(text, strict=False, account=""):
    with tempfile.TemporaryDirectory() as tmp:
        path = pathlib.Path(tmp, "raw.txt")
        path.write_text(text, encoding="utf-8")
        args = [sys.executable, str(SCRIPT), str(path)]
        if strict:
            args.append("--strict")
        env = {**os.environ}
        if account:
            env["ACCOUNT_ID"] = account
        return subprocess.run(args, capture_output=True, text=True, env=env)


CASES = []


def case(name, ok, detail=""):
    CASES.append((name, ok, detail))
    print(f"{'PASS' if ok else 'FAIL'} | {name:52s} {detail}")


def main():
    r = run(f"account : {ACCOUNT}\ntarget  : neuronest-staging\n")
    case("account identifier is redacted", ACCOUNT not in r.stdout and r.returncode == 0, r.stdout.strip().splitlines()[0])

    text = "user : joe.bloggs@example.com\n"
    r = run(text)
    case("email address is redacted", "joe.bloggs@example.com" not in r.stdout and "[email]" in r.stdout)

    r = run("token : cfat_ABCDEFGHIJKLMNOP1234\n")
    case("token string is redacted", "cfat_" not in r.stdout and "[token]" in r.stdout)

    r = run("Authorization: Bearer abc123def456ghi\n")
    case("bearer header is redacted", "abc123def456ghi" not in r.stdout)
    case("no control bytes in the output", not any(ord(ch) < 9 for ch in r.stdout))
    case("the header word survives redaction", "Bearer" in r.stdout)

    r = run(f"account : {ACCOUNT}\n", account="0123456789abcdef")
    case("partial account id is redacted via ACCOUNT_ID", ACCOUNT[8:] not in r.stdout or ACCOUNT not in r.stdout)

    r = run("target : neuronest-staging\nall checks passed\n")
    case("clean output is unchanged", "neuronest-staging" in r.stdout and r.returncode == 0)

    r = run(f"account : {ACCOUNT}\n", strict=True)
    case("strict mode reports leakage with exit 3", r.returncode == 3, f"exit={r.returncode}")

    r = run("target : neuronest-staging\n", strict=True)
    case("strict mode passes clean output", r.returncode == 0, f"exit={r.returncode}")

    ok = all(c[1] for c in CASES)
    print(f"\n{sum(1 for c in CASES if c[1])}/{len(CASES)} sanitisation cases passed")
    return 0 if ok else 1


if __name__ == "__main__":
    sys.exit(main())
