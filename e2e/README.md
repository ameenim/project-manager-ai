Browser checks for the agents marketplace. They need Playwright for Python and Google Chrome, and they are not part of `npm test`.

1. Start the seeded world: `node e2e/agents_market_world.js` (two organizations, an independent user, a hostile agent, ratings). It writes the sign in details to /tmp/uiworld.json.
2. Run the checks: `python3 e2e/agents_market_ui.py`. Start a fresh world before every run, because the checks change data.

Screenshots go to /tmp/shots, so create that folder first.
