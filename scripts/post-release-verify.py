#!/usr/bin/env python3
"""Post-release verification for the NeuroNest static site.

Run after a deploy to production (or a preview). Read-only: it only performs GET
requests against the deployed site and checks that the release is healthy and
safe. Exit code 0 only when every mandatory check passes.

    python3 scripts/post-release-verify.py [--base URL] [--output PATH]

Environment:
    NEURONEST_BASE_URL       default base URL (default https://neuronest.co.ke)
    NEURONEST_VERIFY_OUTPUT  optional JSON results path

Ported from migration/13-post-release-verify.py and made repo-relative + CI-safe:

  * the base URL is configurable (production vs preview) instead of hardcoded;
  * results are written to a caller-supplied path, never a fixed migration/ path;
  * migration-specific content checks (Mbote case study, Zoho MX/SPF/TXT, named
    screenshots) were removed — they described one past release, not the standing
    health contract. The structural checks that matter for every deploy are kept:
    sitemap reachability, every sitemap URL 200, security headers on / and a deep
    page, http->https and www->apex redirects, robots.txt, TLS validity, and the
    "no preview banner" contract.
"""
import argparse
import http.client
import json
import os
import re
import socket
import ssl
import sys
import time
import urllib.error
import urllib.request

TIMEOUT = 20
MAX_SITEMAP_URLS = 100  # bound the per-deploy check
REQUIRED_HEADERS = {
    "strict-transport-security": "HSTS",
    "content-security-policy": "CSP",
    "x-content-type-options": "nosniff",
    "x-frame-options": "frame options",
    "referrer-policy": "referrer policy",
    "permissions-policy": "permissions policy",
}

results = []


def record(name, ok, detail=""):
    results.append({"check": name, "pass": bool(ok), "detail": detail})
    print(("PASS  " if ok else "FAIL  ") + name + ("  " + detail if detail else ""))


def fetch(url, method="GET", redirect=True):
    class NoRedirect(urllib.request.HTTPRedirectHandler):
        def redirect_request(self, *a, **k):
            return None

    opener = urllib.request.build_opener() if redirect else urllib.request.build_opener(NoRedirect)
    req = urllib.request.Request(url, method=method, headers={"User-Agent": "neuronest-release-check"})
    start = time.time()
    try:
        with opener.open(req, timeout=TIMEOUT) as r:
            body = r.read() if method == "GET" else b""
            return r.status, dict(r.headers), body, (time.time() - start) * 1000
    except urllib.error.HTTPError as exc:
        return exc.code, dict(exc.headers), b"", (time.time() - start) * 1000


def simulated_failure() -> bool:
    """Staging rehearsal hook: fail the first N invocations on purpose.

    Enabled only when NEURONEST_SIMULATE=1 and SIMULATE_FAILURE_ATTEMPTS is a positive
    integer. The counter lives in SIMULATE_COUNTER_FILE so a rollback's recovery pass
    can succeed once the injected failures are spent.
    """
    if os.environ.get("NEURONEST_SIMULATE") != "1":
        return False
    try:
        remaining = int(os.environ.get("SIMULATE_FAILURE_ATTEMPTS", "0"))
    except ValueError:
        return False
    counter = os.environ.get("SIMULATE_COUNTER_FILE")
    if remaining <= 0 or not counter:
        return False
    used = 0
    if os.path.exists(counter):
        try:
            used = int(open(counter, encoding="utf-8").read().strip() or "0")
        except ValueError:
            used = 0
    if used >= remaining:
        return False
    with open(counter, "w", encoding="utf-8") as fh:
        fh.write(str(used + 1))
    print(f"SIMULATED FAILURE {used + 1} of {remaining} (staging rehearsal only)")
    return True


def sitemap_targets(base, urls):
    """Exercise the candidate on staging while retaining canonical production URLs in the build."""
    if base != "https://neuronest-staging.wambuguj001.workers.dev":
        return urls
    canonical = "https://neuronest.co.ke/"
    if not all(url.startswith(canonical) for url in urls):
        raise ValueError("Unexpected domain in staging sitemap")
    return [base + "/" + url[len(canonical):] for url in urls]


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--base", default=os.environ.get("NEURONEST_BASE_URL", "https://neuronest.co.ke"))
    parser.add_argument("--output", default=os.environ.get("NEURONEST_VERIFY_OUTPUT"))
    args = parser.parse_args()

    # Staging rehearsal only: simulate a failed verification so the rollback path runs.
    if simulated_failure():
        return 1

    base = args.base.rstrip("/")
    host = base.split("://", 1)[1].split("/", 1)[0]
    is_apex = host == "neuronest.co.ke"

    # 1. homepage loads and is the production build
    code, _, body, _ = fetch(base + "/")
    html = body.decode("utf-8", "replace")
    record("homepage returns 200", code == 200, str(code))
    record("homepage is en-KE", '<html lang="en-KE">' in html)
    record("homepage has canonical", 'rel="canonical"' in html)
    record("no preview banner published", "PREVIEW ONLY" not in html)

    # 1b. TLS certificate valid. Verified on the same HTTPS path as the other checks
    # (default context = full chain + hostname verification) rather than a bare socket,
    # which some networks drop. One retry absorbs a transient handshake blip.
    tls_ok, tls_detail = False, ""
    cert = {}
    for attempt in range(2):
        conn = None
        try:
            conn = http.client.HTTPSConnection(host, 443, timeout=TIMEOUT)
            conn.request("GET", "/")
            resp = conn.getresponse()
            resp.read(64)
            cert = conn.sock.getpeercert() or {}
            tls_ok, tls_detail = True, "expires " + str(cert.get("notAfter", "?"))
            break
        except Exception as exc:  # noqa: BLE001
            tls_detail = str(exc) if attempt == 1 else ""
            time.sleep(2)
        finally:
            if conn is not None:
                try:
                    conn.close()
                except Exception:  # noqa: BLE001
                    pass
    record("TLS certificate valid", tls_ok, tls_detail)

    # 2. sitemap reachable and every URL it names returns 200
    code, _, body, _ = fetch(base + "/sitemap.xml")
    urls = re.findall(r"<loc>([^<]+)</loc>", body.decode("utf-8", "replace")) if code == 200 else []
    record("sitemap reachable", code == 200, f"{len(urls)} URLs")
    urls = sitemap_targets(base, urls[:MAX_SITEMAP_URLS])
    bad = []
    for url in urls:
        st, _, _, _ = fetch(url)
        if st != 200:
            bad.append(f"{url} -> {st}")
    record("every sitemap URL returns 200", bool(urls) and not bad,
           "; ".join(bad[:3]) if bad else f"{len(urls)} checked")

    # 3. security headers on / and one deep page
    deep = next((u for u in urls if u.rstrip("/") != base), base + "/work/openduka.html")
    for path in (base + "/", deep):
        st, hd, _, _ = fetch(path)
        lower = {k.lower(): v for k, v in hd.items()}
        missing = [label for key, label in REQUIRED_HEADERS.items() if key not in lower]
        record(f"security headers on {path.replace(base, '/')}", st == 200 and not missing,
               "missing: " + ", ".join(missing) if missing else "")

    # 4. redirects (apex only — a preview worker has its own hostname, no apex redirects)
    if is_apex:
        st, hd, _, _ = fetch("http://neuronest.co.ke/", redirect=False)
        record("http apex redirects to https", st in (301, 308), f"{st} -> {hd.get('Location', '')}")
        st, hd, _, _ = fetch("https://www.neuronest.co.ke/", redirect=False)
        record("www redirects to apex", st in (301, 308), f"{st} -> {hd.get('Location', '')}")

    # 5. published-content contract (declarative; changes only with an approved content change)
    contract_path = os.path.join(os.path.dirname(os.path.abspath(__file__)), "..", "ops", "content-contract.json")
    contract = None
    if os.path.exists(contract_path):
        with open(contract_path, encoding="utf-8") as fh:
            contract = json.load(fh)
        for s in contract.get("required_strings", []):
            record(f"content contains {s[:34]}", s in html)
        for s in contract.get("forbidden_strings", []):
            record(f"content excludes {s[:34]}", s not in html)
        expected = contract.get("work_cards")
        if expected:
            cards = re.findall(r'<article class="work-card[^"]*"[\s\S]*?</article>', html)
            titles = [re.sub(r"<[^>]+>", "", (re.search(r"<h3[^>]*>(.*?)</h3>", c, re.S) or [None, ""])[1]).strip() if re.search(r"<h3[^>]*>(.*?)</h3>", c, re.S) else "" for c in cards]
            record("work section lists each project exactly once", titles == expected,
                   f"found {titles}" if titles != expected else "")
        for asset in contract.get("assets", []):
            st, hd, data, _ = fetch(base + asset["path"])
            ctype = {k.lower(): v for k, v in hd.items()}.get("content-type", "")
            ok = st == 200 and len(data) >= asset.get("min_bytes", 0) and asset.get("content_type", "") in ctype
            record(f"asset {asset['path'].split('/')[-1]}", ok, f"{st}, {len(data)} bytes, {ctype}")
    else:
        record("content contract present", False, "ops/content-contract.json missing")

    # 6. mail records unchanged (Cloudflare DNS-over-HTTPS; UDP to public resolvers is blocked on some networks)
    if contract and contract.get("dns") and is_apex:
        def dns_query(name, rtype):
            url = f"https://cloudflare-dns.com/dns-query?name={name}&type={rtype}"
            req = urllib.request.Request(url, headers={"Accept": "application/dns-json",
                                                       "User-Agent": "neuronest-release-check"})
            try:
                with urllib.request.urlopen(req, timeout=TIMEOUT) as r:
                    payload = json.loads(r.read().decode("utf-8"))
                return " ".join(a.get("data", "") for a in payload.get("Answer", []))
            except Exception:  # noqa: BLE001
                return ""

        mx = dns_query("neuronest.co.ke", "MX")
        txt = dns_query("neuronest.co.ke", "TXT")
        for host in contract["dns"].get("mx_contains", []):
            record(f"MX record {host} present", host in mx)
        for frag in contract["dns"].get("txt_contains", []):
            record(f"TXT record {frag[:26]} present", frag in txt)

    # 7. robots.txt reachable
    st, _, _, _ = fetch(base + "/robots.txt")
    record("robots.txt reachable", st == 200, str(st))


    failed = [r for r in results if not r["pass"]]
    print("\n%d checks, %d passed, %d failed" % (len(results), len(results) - len(failed), len(failed)))
    if args.output:
        with open(args.output, "w", encoding="utf-8") as f:
            json.dump(results, f, indent=2)
    return 1 if failed else 0


if __name__ == "__main__":
    sys.exit(main())
