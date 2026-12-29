set -eu
node_modules/.bin/next start -H 127.0.0.1 -p 3300 > /tmp/mid-local.log 2>&1 &
pid=$!
trap 'kill "$pid" 2>/dev/null || true' EXIT
sleep 2
kill -0 "$pid"
npm run test:smoke >docs/smoke.log 2>&1 &
smoke=$!
node test/browser.mjs >docs/browser.log 2>&1 || { cat docs/browser.log; wait "$smoke"; exit 1; }
wait "$smoke"
tail -3 docs/smoke.log
cat docs/browser.log
