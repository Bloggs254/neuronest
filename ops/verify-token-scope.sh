#!/bin/sh
# verify-token-scope.sh — prove a Cloudflare API token is scoped to ONE Worker.
#
# Read-only. It never deploys, mutates, or creates anything. It only issues GET
# requests against the Cloudflare v4 API and reports PASS/FAIL on the scope.
#
# Usage (run once after creating the account-owned token, BEFORE wiring it into CI):
#   export CLOUDFLARE_API_TOKEN='cfat_...'
#   export CLOUDFLARE_ACCOUNT_ID='<32-hex account id>'
#   export NEURONEST_WORKER='neuronest'          # actual Worker script name (default: neuronest)
#   export MBOTE_WORKERS='mbote-supply mbote-demo'  # space-separated; default: the two Mbote apps
#   sh verify-token-scope.sh
#
# Temporary files are written to the current directory as .cfverify-* and removed
# on exit, so it runs unchanged on Linux CI and git-bash on Windows.
#
# Exit code: 0 = all checks passed.  Non-zero = at least one FAIL (or setup error).
# The Mbote and zone checks PASS when the token is *denied* (401/403) — that is the
# proof the scope is correct.

set -u

API="${CLOUDFLARE_API_BASE:-https://api.cloudflare.com/client/v4}"
FAILED=0
WARNED=0

die() { printf 'ERROR: %s\n' "$1" >&2; exit 2; }

command -v curl >/dev/null 2>&1 || die "curl is required"

: "${CLOUDFLARE_API_TOKEN:?set CLOUDFLARE_API_TOKEN first}"
: "${CLOUDFLARE_ACCOUNT_ID:?set CLOUDFLARE_ACCOUNT_ID first}"

NEURONEST_WORKER="${NEURONEST_WORKER:-neuronest}"
MBOTE_WORKERS="${MBOTE_WORKERS:-mbote-supply mbote-demo}"

# Pick a JSON parser: jq preferred, else python3/python.
PARSER=""
if command -v jq >/dev/null 2>&1; then
  PARSER=jq
elif command -v python3 >/dev/null 2>&1; then
  PARSER=python3
elif command -v python >/dev/null 2>&1; then
  PARSER=python
else
  die "need jq or python to parse JSON responses"
fi

# Relative temp files (portable: native curl/python on Windows reject MSYS /tmp paths).
BODY=".cfverify-body-$$"
ERR=".cfverify-err-$$"
JHELP=".cfverify-jget-$$.py"
trap 'rm -f "$BODY" "$ERR" "$JHELP"' EXIT INT TERM

# A tiny python JSON helper, written once and reused for every check.
if [ "$PARSER" != jq ]; then
  cat > "$JHELP" <<'PYEOF'
import json, sys
try:
    d = json.load(open(sys.argv[1], encoding="utf-8"))
except Exception:
    print(""); sys.exit(0)
q = sys.argv[2]
if q == "success":
    print("true" if d.get("success") is True else "false")
elif q == "result_len":
    r = d.get("result")
    print(len(r) if isinstance(r, list) else -1)
elif q == "error":
    errs = d.get("errors") or []
    print(errs[0].get("message", "") if errs else "")
elif q == "result_str":
    print(json.dumps(d.get("result")) if d.get("result") is not None else "")
PYEOF
fi

# jget FIELD  -> print one field from the last response body ($BODY)
jget() {
  if [ "$PARSER" = jq ]; then
    case "$1" in
      success)   jq -r 'if .success == true then "true" else "false" end' "$BODY" 2>/dev/null ;;
      result_len) jq -r '(.result | if type == "array" then length else -1 end)' "$BODY" 2>/dev/null ;;
      error)     jq -r '.errors[0].message // ""' "$BODY" 2>/dev/null ;;
      result_str) jq -c '.result // ""' "$BODY" 2>/dev/null ;;
    esac
  else
    "$PARSER" "$JHELP" "$BODY" "$1" 2>/dev/null
  fi
}

# fetch URL -> sets G_STATUS (HTTP code), body in $BODY
fetch() {
  G_STATUS=$(curl -sS -o "$BODY" -w '%{http_code}' \
    -H "Authorization: Bearer $CLOUDFLARE_API_TOKEN" \
    -H "Content-Type: application/json" \
    "$1" 2>"$ERR") || G_STATUS=000
}

report() {  # report NAME STATUS DETAIL
  printf '%-38s %-6s %s\n' "$1" "$2" "$3"
  if [ "$2" = "FAIL" ]; then FAILED=$((FAILED + 1)); fi
  if [ "$2" = "WARN" ]; then WARNED=$((WARNED + 1)); fi
}

# --- response classification (kept in one place so the scenarios can be tested) ---
# classify_content CODE -> "PASS<TAB>detail" | "FAIL<TAB>detail"
# GET .../workers/scripts/<name> returns the raw script body. A static-assets-only
# Worker has no script body, so Cloudflare answers 204 No Content. That is a
# readable, existing Worker, not a denial -- a denial is 401/403 and a missing
# Worker is 404.
classify_content() {
  case "$1" in
    200) printf 'PASS	HTTP 200 (script content readable)' ;;
    204) printf 'PASS	HTTP 204, no script body (static-assets-only Worker)' ;;
    401|403) printf 'FAIL	HTTP %s (cannot read this Worker)' "$1" ;;
    404) printf 'FAIL	HTTP 404 (Worker not found for this token)' ;;
    000) printf 'FAIL	no response from the API' ;;
    *) printf 'FAIL	HTTP %s (unexpected response)' "$1" ;;
  esac
}

# classify_settings CODE -> "PASS<TAB>detail" | "FAIL<TAB>detail"
classify_settings() {
  case "$1" in
    200) printf 'PASS	HTTP 200 (documented metadata endpoint)' ;;
    000) printf 'FAIL	no response from the API' ;;
    *) printf 'FAIL	HTTP %s (Worker settings not readable)' "$1" ;;
  esac
}

echo "== Cloudflare token scope check =="
echo "account : $CLOUDFLARE_ACCOUNT_ID"
echo "target  : $NEURONEST_WORKER"
echo "forbid  : $MBOTE_WORKERS"
echo ""

# --- 1. Token verify (account-owned first, then user token) -----------------
VERIFY_OK="FAIL"
VERIFY_DETAIL=""
fetch "$API/accounts/$CLOUDFLARE_ACCOUNT_ID/tokens/verify"
if [ "$G_STATUS" = "200" ] && [ "$(jget success)" = "true" ]; then
  VERIFY_OK="PASS"; VERIFY_DETAIL="account token verified: $(jget result_str)"
else
  fetch "$API/user/tokens/verify"
  if [ "$G_STATUS" = "200" ] && [ "$(jget success)" = "true" ]; then
    VERIFY_OK="PASS"; VERIFY_DETAIL="user token verified: $(jget result_str)"
  else
    VERIFY_DETAIL="HTTP $G_STATUS: $(jget error)"
  fi
fi
report "token verify OK" "$VERIFY_OK" "$VERIFY_DETAIL"

# --- 2. Neuronest is readable ------------------------------------------------
# Primary proof is the documented settings endpoint, which returns JSON metadata for
# the Worker. The content endpoint is checked as well, but an assets-only Worker
# legitimately answers it with 204 and no body.
fetch "$API/accounts/$CLOUDFLARE_ACCOUNT_ID/workers/scripts/$NEURONEST_WORKER/script-settings"
if [ "$G_STATUS" = "200" ] && [ "$(jget success)" = "true" ]; then
  report "neuronest ($NEURONEST_WORKER) settings" "PASS" "HTTP 200 (documented metadata endpoint)"
else
  report "neuronest ($NEURONEST_WORKER) settings" "FAIL" "HTTP $G_STATUS: $(jget error)"
fi

fetch "$API/accounts/$CLOUDFLARE_ACCOUNT_ID/workers/scripts/$NEURONEST_WORKER"
LINE="$(classify_content "$G_STATUS")"
report "neuronest ($NEURONEST_WORKER) content" "$(printf '%s' "$LINE" | cut -f1)" "$(printf '%s' "$LINE" | cut -f2)"

# --- 3. Mbote Workers must be denied (401/403 = correctly out of scope) -----
for w in $MBOTE_WORKERS; do
  fetch "$API/accounts/$CLOUDFLARE_ACCOUNT_ID/workers/scripts/$w"
  case "$G_STATUS" in
    401|403)
      report "mbote ($w) denied" "PASS" "HTTP $G_STATUS (cannot touch)" ;;
    200)
      report "mbote ($w) denied" "FAIL" "HTTP 200 — token CAN read it; scope too broad" ;;
    404)
      report "mbote ($w) denied" "FAIL" "HTTP 404 — Worker not found, so isolation is UNPROVEN. Fix MBOTE_WORKERS to the real names." ;;
    *)
      report "mbote ($w) denied" "WARN" "HTTP $G_STATUS: $(jget error)" ;;
  esac
done

# --- 4. No zone / DNS read ---------------------------------------------------
# A Workers-scoped token has no Zone permission, so /zones must return nothing.
fetch "$API/zones?per_page=1"
if [ "$G_STATUS" = "403" ]; then
  report "no zone / DNS read" "PASS" "HTTP 403 (zone list forbidden)"
elif [ "$G_STATUS" = "200" ] && [ "$(jget result_len)" = "0" ]; then
  report "no zone / DNS read" "PASS" "HTTP 200, 0 zones visible"
elif [ "$G_STATUS" = "200" ]; then
  report "no zone / DNS read" "FAIL" "HTTP 200, zones visible: $(jget result_str)"
else
  report "no zone / DNS read" "FAIL" "HTTP $G_STATUS: $(jget error) — cannot prove the token is denied zone access"
fi

# --- 5. Boundary: the token cannot enumerate or administer the account ---------
fetch "$API/accounts/$CLOUDFLARE_ACCOUNT_ID/workers/scripts"
if [ "$G_STATUS" = "403" ] || [ "$G_STATUS" = "401" ]; then
  report "account script listing denied" "PASS" "HTTP $G_STATUS (cannot enumerate other Workers)"
elif [ "$G_STATUS" = "200" ]; then
  NAMES=$(printf '%s' "$(jget result_str)" | tr ',' '
' | grep -o '"id"[^,]*' | wc -l)
  ONLY=$(printf '%s' "$(jget result_str)" | grep -c "$NEURONEST_WORKER")
  if [ "$ONLY" -ge 1 ] && [ "$NAMES" -le 1 ]; then
    report "account script listing limited" "PASS" "only $NEURONEST_WORKER visible"
  else
    report "account script listing limited" "FAIL" "listing returns $NAMES script(s) — scope is wider than one Worker"
  fi
else
  report "account script listing denied" "FAIL" "HTTP $G_STATUS: $(jget error)"
fi

fetch "$API/accounts/$CLOUDFLARE_ACCOUNT_ID/members"
case "$G_STATUS" in
  401|403) report "account members read denied" "PASS" "HTTP $G_STATUS (no administration rights)" ;;
  *)       report "account members read denied" "FAIL" "HTTP $G_STATUS — token can read account membership" ;;
esac

fetch "$API/accounts/$CLOUDFLARE_ACCOUNT_ID/tokens"
case "$G_STATUS" in
  401|403) report "account token management denied" "PASS" "HTTP $G_STATUS (cannot mint or edit tokens)" ;;
  *)       report "account token management denied" "FAIL" "HTTP $G_STATUS — token can manage API tokens" ;;
esac

echo ""
if [ "$FAILED" -eq 0 ]; then
  if [ "$WARNED" -gt 0 ]; then
    echo "RESULT: FAIL ($WARNED warning(s) — unproven is not proven)"
    exit 1
  fi
  echo "RESULT: PASS (token is scoped to $NEURONEST_WORKER only)"
  exit 0
else
  echo "RESULT: FAIL ($FAILED check(s) failed) — do NOT use this token in CI"
  exit 1
fi
