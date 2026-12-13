#!/usr/bin/env bash
# Naina — saari jaanch ek saath. Chalao: bash tests/run.sh   (agent/ folder se ya kahin se bhi)
# Koi bhi FAIL -> exit 1 (GitHub par laal nishaan, version "taiyaar" nahi banta)
set -u
cd "$(dirname "$0")/.."
FAIL=0; SUMMARY=""
note() { SUMMARY="$SUMMARY\n$1"; echo "$1"; }
stop_srv() { pkill -f "wrangler dev" >/dev/null 2>&1; pkill -f workerd >/dev/null 2>&1; sleep 1; }

echo "== 1. Code ki banawat (TypeScript + JS)"
if npx tsc --noEmit -p . && node --check public/app.js && node --check public/voicepath.js && node --check public/hearpick.js && node --check public/localai.js && node --check public/piper.js && node --check public/piper/tts-worker.js && node --check public/sw.js && node --check public/admin/admin.js; then note "OK   code ki banawat"; else note "FAIL code ki banawat"; FAIL=1; fi

echo "== 2. Nakli data"
node tests/fixtures/gen_ladder.mjs > tests/fixtures/ladder.json 2>/dev/null && node tests/fixtures/gen_news.mjs > tests/fixtures/news.json || { note "FAIL nakli data"; FAIL=1; }

echo "== 3. Chhote test (parser, setting doctor)"
for f in tests/unit/*.test.ts; do
  out=$(npx tsx "$f" 2>&1); echo "$out" | grep -E "^(PASS|FAIL)"
  if echo "$out" | grep -q "^FAIL" || ! echo "$out" | grep -q "^PASS"; then note "FAIL $(basename "$f")"; FAIL=1; else note "OK   $(basename "$f") ($(echo "$out" | grep -c '^PASS') pass)"; fi
done

echo "== 4. Reporter"
if python3 tests/reporter/test_reporter.py; then note "OK   reporter"; else note "FAIL reporter"; FAIL=1; fi
if python3 tests/installer/test_setup.py; then note "OK   naina setup (installer)"; else note "FAIL naina setup (installer)"; FAIL=1; fi  # v69

echo "== 5. Bade test (har ek ke liye taaza local server)"
PORT=${NAINA_PORT:-8799}
for f in tests/e2e/*.mjs; do
  stop_srv
  P=$(mktemp -d)
  EXTRA=""; case "$f" in *skin_jarvis*) EXTRA="--var NAINA_SKIN:jarvis";; *tez_baat*|*gemini_sune*) EXTRA="--var GEMINI_API_KEY:jaanch --var GEMINI_BASE:http://127.0.0.1:8797";; *groq_backup*) EXTRA="--var GEMINI_API_KEY:jaanch --var GEMINI_BASE:http://127.0.0.1:8797 --var GROQ_BASE:http://127.0.0.1:8797";; esac  # v61: roop wala test; v65: nakli Gemini; v73: nakli Groq
  npx wrangler dev --local --port "$PORT" --ip 127.0.0.1 --persist-to "$P" --var NAINA_TEST:1 $EXTRA > "$P/wd.log" 2>&1 &
  up=0; for i in $(seq 1 90); do curl -s -o /dev/null "http://127.0.0.1:$PORT/" && { up=1; break; }; sleep 1; done
  if [ $up -eq 0 ]; then note "FAIL $(basename "$f") (server nahi chala)"; tail -20 "$P/wd.log"; FAIL=1; rm -rf "$P"; continue; fi
  sleep 2
  NAINA_PORT=$PORT timeout 400 node "$f" > "$P/out.log" 2>&1; rc=$?
  grep -E "^(PASS|FAIL)" "$P/out.log"
  if [ $rc -ne 0 ] || grep -q "^FAIL" "$P/out.log" || ! grep -q "^PASS" "$P/out.log"; then
    note "FAIL $(basename "$f")"; FAIL=1; echo "---- aakhri lines:"; tail -15 "$P/out.log"
  else note "OK   $(basename "$f") ($(grep -c '^PASS' "$P/out.log") pass)"; fi
  rm -rf "$P"
done
stop_srv
echo -e "\n========== NATEEJA ==========$SUMMARY"
[ $FAIL -eq 0 ] && echo "SAB PASS" || echo "KUCH FAIL"
exit $FAIL
