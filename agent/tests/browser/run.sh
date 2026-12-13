#!/usr/bin/env bash
# v73: Naina browser jaanch (Playwright) — asli Chromium, asli page, nakli mic. Chalao (agent/ se ya kahin se):
#   bash tests/browser/run.sh        (pehli baar: cd tests/browser && npm ci && npx playwright install --with-deps chromium)
# FAIL -> exit 1
set -u
cd "$(dirname "$0")/../.."
PORT=${NAINA_PORT:-8799}
pkill -f "wrangler dev" >/dev/null 2>&1; pkill -f workerd >/dev/null 2>&1; sleep 1
P=$(mktemp -d)
npx wrangler dev --local --port "$PORT" --ip 127.0.0.1 --persist-to "$P" --var NAINA_TEST:1 --var GEMINI_API_KEY:jaanch --var GEMINI_BASE:http://127.0.0.1:8797 > "$P/wd.log" 2>&1 &
up=0; for i in $(seq 1 90); do curl -s -o /dev/null "http://127.0.0.1:$PORT/" && { up=1; break; }; sleep 1; done
if [ $up -eq 0 ]; then echo "FAIL browser jaanch (server nahi chala)"; tail -20 "$P/wd.log"; exit 1; fi
sleep 2
NAINA_PORT=$PORT timeout 300 node tests/browser/sune.mjs 2>&1 | tee "$P/out.log"; rc=${PIPESTATUS[0]}
if [ $rc -eq 0 ]; then NAINA_PORT=$PORT timeout 120 node tests/browser/admin_groq.mjs 2>&1 | tee -a "$P/out.log"; rc=${PIPESTATUS[0]}; fi  # v74: admin panel ki Groq chaabi
pkill -f "wrangler dev" >/dev/null 2>&1; pkill -f workerd >/dev/null 2>&1
if [ $rc -ne 0 ] || grep -q "^FAIL" "$P/out.log" || ! grep -q "^PASS" "$P/out.log"; then echo "---- server ki aakhri lines:"; tail -30 "$P/wd.log"; rm -rf "$P"; echo "KUCH FAIL"; exit 1; fi
n=$(grep -c "^PASS" "$P/out.log"); rm -rf "$P"; echo "BROWSER JAANCH PASS ($n)"
