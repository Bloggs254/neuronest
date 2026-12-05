#!/usr/bin/env python3
"""Failure-scenario tests for ops/verify-token-scope.sh.

Runs the real script against a local stub of the Cloudflare API, so the
classification logic (200 / 204 / 401 / 403 / 404 / no response) is exercised
end to end rather than asserted in prose.

    python3 ops/tests/verify_scenarios.py

Exits non-zero if any scenario produces the wrong verdict.
"""
import json
import os
import subprocess
import sys
import threading
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer

ACCOUNT = "acct123"
STATE = {
    "token_verify": 200,
    "settings": 200,
    "content": 204,
    "mbote": 403,
    "zones": ("200", []),
    "script_list": 403,
    "members": 403,
    "tokens": 403,
}

SCRIPT = os.path.join(os.path.dirname(os.path.abspath(__file__)), "..", "verify-token-scope.sh")


class Handler(BaseHTTPRequestHandler):
    def log_message(self, fmt, *args):  # noqa: A002 - signature fixed by http.server
        return

    def do_GET(self):
        path = self.path.split("?")[0]
        code, body = self.route(path)
        raw = json.dumps(body).encode()
        self.send_response(code)
        self.send_header("Content-Type", "application/json")
        self.send_header("Content-Length", str(len(raw)))
        self.end_headers()
        if code != 204:
            self.wfile.write(raw)

    def route(self, path):
        if path.endswith("/tokens/verify"):
            return STATE["token_verify"], {"success": STATE["token_verify"] == 200,
                                           "result": {"status": "active"}}
        if path.endswith(f"/workers/scripts/neuronest/script-settings"):
            return STATE["settings"], {"success": STATE["settings"] == 200, "result": {}}
        if path.endswith("/workers/scripts/neuronest"):
            return STATE["content"], ({} if STATE["content"] == 204 else {"success": True})
        if "/workers/scripts/mbote" in path:
            return STATE["mbote"], {"success": False, "errors": [{"message": "denied"}]}
        if path.endswith("/workers/scripts"):
            if STATE["script_list"] == 200:
                return 200, {"success": True, "result": [{"id": "neuronest"}]}
            return STATE["script_list"], {"success": False, "errors": [{"message": "denied"}]}
        if path.startswith("/zones"):
            zcode, zones = STATE["zones"]
            return int(zcode), {"success": True, "result": zones}
        if path.endswith("/members"):
            return STATE["members"], {"success": False, "errors": [{"message": "denied"}]}
        if path.endswith("/tokens"):
            return STATE["tokens"], {"success": False, "errors": [{"message": "denied"}]}
        return 404, {"success": False, "errors": [{"message": "not found"}]}


def run_script(base):
    env = dict(os.environ)
    env.update({
        "CLOUDFLARE_API_BASE": base,
        "CLOUDFLARE_API_TOKEN": "cfat_test_only",
        "CLOUDFLARE_ACCOUNT_ID": ACCOUNT,
        "NEURONEST_WORKER": "neuronest",
        "MBOTE_WORKERS": "mbote-supply-system mbote-supply-demo",
    })
    return subprocess.run(["sh", SCRIPT], env=env, capture_output=True, text=True)


def main():
    srv = ThreadingHTTPServer(("127.0.0.1", 0), Handler)
    threading.Thread(target=srv.serve_forever, daemon=True).start()
    base = f"http://127.0.0.1:{srv.server_address[1]}"

    cases = [
        ("assets-only Worker answers 204", {"content": 204, "settings": 200}, 0, "PASS"),
        ("script content answers 200", {"content": 200, "settings": 200}, 0, "PASS"),
        ("Worker unreadable, 403", {"content": 403}, 1, "FAIL"),
        ("Worker missing for this token, 404", {"content": 404}, 1, "FAIL"),
        ("settings unreadable, 403", {"content": 204, "settings": 403}, 1, "FAIL"),
        ("Mbote reachable, scope too broad", {"content": 204, "mbote": 200}, 1, "FAIL"),
        ("Mbote name unknown, 404", {"content": 204, "mbote": 404}, 1, "FAIL"),
        ("one zone visible", {"content": 204, "zones": ("200", [{"id": "z1"}])}, 1, "FAIL"),
        ("token invalid, 401", {"content": 204, "token_verify": 401}, 1, "FAIL"),
        ("everything denied as expected", {"content": 204, "settings": 200, "mbote": 403}, 0, "PASS"),
    ]

    failures = 0
    for name, state, want_rc, want_verdict in cases:
        STATE.update({"token_verify": 200, "settings": 200, "content": 204, "mbote": 403,
                      "zones": ("200", []), "script_list": 403, "members": 403, "tokens": 403})
        STATE.update(state)
        out = run_script(base)
        verdict_line = next((l for l in out.stdout.splitlines() if l.startswith("RESULT:")), "")
        rc_ok = (out.returncode == want_rc)
        verdict_ok = want_verdict in verdict_line
        ok = rc_ok and verdict_ok
        failures += 0 if ok else 1
        print(f"{'PASS' if ok else 'FAIL'} | {name:38s} rc={out.returncode} (want {want_rc}) | {verdict_line.strip()[:60]}")
        if not ok:
            print(out.stdout[-600:])
            print(out.stderr[-300:])

    # the 204 case must be explained, not silently accepted
    STATE.update({"content": 204, "settings": 200})
    out = run_script(base)
    explained = "204" in out.stdout and "static-assets-only" in out.stdout
    failures += 0 if explained else 1
    print(f"{'PASS' if explained else 'FAIL'} | 204 is reported as assets-only, with a reason")

    srv.shutdown()
    print(f"\n{len(cases) + 1 - failures}/{len(cases) + 1} scenarios passed")
    return 0 if failures == 0 else 1


if __name__ == "__main__":
    sys.exit(main())
