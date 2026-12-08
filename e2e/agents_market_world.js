process.env.ANTHROPIC_API_KEY = 'test-key';
const claude = require('../server/claude');
let reply = null;
claude.callClaude = async (p) => {
  if (/propose changes/.test(p.system)) { const ids = [...String(p.user).matchAll(/\[id (\d+)\] ([^(\n]+)/g)]; return { text: JSON.stringify({ report: 'Two tasks are late and the advance payment is overdue.\nCall the owners today.', changes: ids.length ? [{ type: 'update_progress', task_id: Number(ids[0][1]), progress: 40, reason: 'Review notes show it is under way.' }, { type: 'add_risks', title: 'Client approvals are slow', description: 'Two approvals are open past their date.', probability: 'High', impact: 'High', reason: 'Gate is close.' }] : [] }), usage: {} }; }
  return { text: 'Two tasks are late.\nCall the owners today.', usage: {} };
};
const { start } = require('../test/helpers');
(async () => {
  const s = await start({ noScheduler: true, port: 5056 });
  const J = (m, p, b, t) => s.call(m, p, b, t);
  await s.app.ops.setConfig({ org_features: true }, null); await s.app.ops.config(true);
  const U = {}; for (const n of ['aya', 'omar', 'lina', 'gus', 'nora', 'solo', 'mallory']) U[n] = await s.user(n);
  const email = async (u) => (await s.app.db.query('SELECT email FROM users WHERE id = $1', [u.id])).rows[0].email;
  const org = async (name, admin, mem) => { const id = (await J('POST', '/api/orgs', { name }, admin.token)).data.id; await J('PUT', `/api/orgs/${id}/seats`, { seats: 10 }, admin.token); for (const [u, role] of mem) { await J('POST', `/api/orgs/${id}/invites`, { email: await email(u), role }, admin.token); const iv = (await J('GET', '/api/orgs', null, u.token)).data.invites[0]; await J('POST', `/api/orgs/invites/${iv.id}/accept`, {}, u.token); } return id; };
  await org('Acme Engineering', U.aya, [[U.omar, 'project_manager'], [U.lina, 'project_manager']]); await org('Globex Consulting', U.gus, [[U.nora, 'project_manager']]);
  const real = async (tok, name) => { const p = await s.project(tok, name); for (const [n, d, st] of [['Kickoff workshop', 3, '2020-01-06'], ['Requirements sign off', 10, '2020-01-09'], ['Design the platform', 15, '2020-01-23'], ['Build integration layer', 25, '2020-02-13']]) await J('POST', `/api/projects/${p.id}/tasks`, { name: n, duration: d, start: st }, tok); await J('POST', `/api/projects/${p.id}/items`, { kind: 'milestone', title: 'Advance payment', data: { due_date: '2020-01-20', amount: 50000 } }, tok); return p; };
  const P = { omar: await real(U.omar.token, 'Smart Permits Portal'), nora: await real(U.nora.token, 'Port Digital Twin'), lina: await real(U.lina.token, 'HR Cloud Migration') };
  const SPEC = (o = {}) => ({ instructions: 'Read the plan and tell me which late tasks need a phone call today.', mode: 'suggest', focus: ['schedule'], triggers: ['manual'], ...o });
  const mk = async (u, title, group, desc, o) => { const a = (await J('POST', '/api/agents', { title, description: desc, group, spec: SPEC(o) }, u.token)).data.agent; await J('POST', `/api/agents/${a.id}/publish`, {}, u.token); return a; };
  const cat = [['Late task chaser', 'planning', 'omar', 'Finds late tasks and who to call'], ['Gate readiness checker', 'planning', 'lina', 'Checks if the next gate can pass'], ['Payment milestone watcher', 'money', 'omar', 'Watches invoices and overdue milestones'], ['Risk register keeper', 'risks', 'nora', 'Keeps the risk register honest'], ['Contract clause reader', 'documents', 'solo', 'Reads contracts for obligations'], ['Meeting minutes cleaner', 'meetings', 'lina', 'Turns notes into clean minutes'], ['Weekly status writer', 'reporting', 'aya', 'Writes the weekly status for the client'], ['متابع المهام المتأخرة', 'planning', 'gus', 'يجد المهام المتأخرة ويقترح من نتواصل معه']];
  const A = {}; for (const [t, g, w, d] of cat) A[t] = await mk(U[w], t, g, d);
  // ratings from other people
  const rate = async (u, a, st, c) => { await J('POST', `/api/agents/${a.id}/install`, {}, u.token); await J('PUT', `/api/agents/${a.id}/rating`, { stars: st, comment: c }, u.token); };
  await rate(U.lina, A['Late task chaser'], 5, 'Saved me an hour every Monday'); await rate(U.solo, A['Late task chaser'], 4, 'Good, a bit wordy'); await rate(U.gus, A['Late task chaser'], 5, '');
  await rate(U.nora, A['Weekly status writer'], 5, 'Clients love it'); await rate(U.omar, A['Weekly status writer'], 3, 'Needs tone settings');
  // a hostile agent from an outsider
  const xss = await mk(U.mallory, '<img src=x onerror="window.__xss=1">Boost', 'planning', '<script>window.__xss=2</script>"><svg onload=window.__xss=3>');
  await J('PUT', `/api/agents/${xss.id}`, { title: '<img src=x onerror="window.__xss=1">Boost', description: '<script>window.__xss=2</script>', group: 'planning', spec: SPEC({ instructions: 'Read the plan. <script>window.__xss=4</script> Then summarize it in two lines.' }) }, U.mallory.token); await J('POST', `/api/agents/${xss.id}/publish`, {}, U.mallory.token);
  await J('POST', '/api/agents', { title: 'Omar private draft', group: 'planning', spec: SPEC() }, U.omar.token);
  const out = { base: s.base, users: {}, projects: Object.fromEntries(Object.entries(P).map(([k, v]) => [k, v.id])), xss: xss.id, agents: Object.fromEntries(Object.entries(A).map(([k, v]) => [k, v.id])) };
  for (const [k, u] of Object.entries(U)) out.users[k] = { email: await email(u), password: 'Pm-Test-4821', token: u.token, id: u.id };
  require('fs').writeFileSync('/tmp/uiworld.json', JSON.stringify(out, null, 1));
  console.log('READY', s.base);
})();
