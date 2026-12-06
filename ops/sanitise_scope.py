#!/usr/bin/env python3
"""Sanitise credential-scope output before it reaches a public CI log.

The scope check prints the account identifier, and Cloudflare error bodies can echo an
email address or a token fragment. None of that belongs in a public repository's Actions
log, so the raw output is written to a file and only this redacted rendering is printed.

Redacts:
  * the account identifier, by exact value when ACCOUNT_ID is set and by shape (32 hex);
  * e-mail addresses;
  * Cloudflare token strings (cfat_/v1 prefixes, bearer headers, 40-char secrets).

Usage: python3 ops/sanitise_scope.py <raw-file> [--strict]
`--strict` exits 3 if anything was redacted, so a caller can treat leakage as a failure.
"""
import os
import re
import sys

EMAIL = re.compile(r"[A-Za-z0-9._%+-]+@[A-Za-z0-9.-]+\.[A-Za-z]{2,}")
HEX32 = re.compile(r"\b[0-9a-f]{32}\b", re.IGNORECASE)
TOKEN = re.compile(r"\b(?:cfat_|v1\.0-)[A-Za-z0-9._-]{10,}")
BEARER = re.compile(r"(?i)\b(bearer|authorization:)\s+[A-Za-z0-9._~+/-]{8,}=*")
LONGHEX = re.compile(r"\b[0-9a-f]{40,}\b", re.IGNORECASE)


def sanitise(text, account_id=""):
    """Return (redacted_text, number_of_replacements)."""
    hits = 0

    def apply(pattern, repl, value):
        nonlocal hits
        out, n = pattern.subn(repl, value)
        hits += n
        return out

    if account_id and len(account_id) >= 8:
        text = apply(re.compile(re.escape(account_id)), "[account-id]", text)
    text = apply(EMAIL, "[email]", text)
    text = apply(TOKEN, "[token]", text)
    text = apply(BEARER, r"\g<1> [token]", text)
    text = apply(HEX32, "[account-id]", text)
    text = apply(LONGHEX, "[token]", text)
    return text, hits


def main(argv):
    strict = "--strict" in argv
    args = [a for a in argv if not a.startswith("--")]
    if not args:
        print(__doc__)
        return 2
    with open(args[0], encoding="utf-8", errors="replace") as fh:
        raw = fh.read()
    clean, hits = sanitise(raw, os.environ.get("ACCOUNT_ID", ""))
    sys.stdout.write(clean if clean.endswith("\n") else clean + "\n")
    print(f"sanitised: {hits} value(s) redacted", file=sys.stderr)
    if strict and hits:
        return 3
    return 0


if __name__ == "__main__":
    sys.exit(main(sys.argv[1:]))
