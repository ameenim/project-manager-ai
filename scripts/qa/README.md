# QA browser scripts

These drive the real app in Chrome with Playwright (Python). They need the seeded test server running.

1. `node scripts/qa/qa-server.js` starts a seeded server on port 5055 and prints READY (rate limits are raised for testing).
2. `mkdir -p qa-out/shots` then `python3 scripts/qa/ui-audit.py [desktop-light-en|desktop-dark-ar|phone-light-en]` visits every menu page for five user types and writes findings to `qa-out/`.
3. `python3 scripts/qa/e2e-ui.py` runs the signup, onboarding, accessibility, logout and super admin journey.

The server side suites are in `test/qa_propagation.test.js` and `test/qa_api_sweep.test.js` and run with `npm test`.
