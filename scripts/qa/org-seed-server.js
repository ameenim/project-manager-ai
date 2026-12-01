// Starts the app on an in memory database with one organization that has every role, for the browser checks of the
// Organization screens. Run: node scripts/qa/org-seed-server.js (port 5056). Every account uses the password Pm-Test-4821.
'use strict';
const { createApp } = require('../../server/app');
const mailer = require('../../server/mailer');

(async () => {
  const app = await createApp({ dbOptions: { memory: true } });
  await new Promise((ok) => app.server.listen(Number(process.env.PORT) || 5056, ok));
  const base = 'http://localhost:' + app.server.address().port;
  await app.ops.setConfig({ org_features: true }, null); await app.ops.config(true);
  mailer.api.transport = async () => ({ sent: true });
  const call = async (method, path, body, tok) => {
    const isForm = body instanceof FormData;
    const r = await fetch(base + path, { method, headers: { ...(body && !isForm ? { 'content-type': 'application/json' } : {}), ...(tok ? { authorization: 'Bearer ' + tok } : {}) }, body: isForm ? body : body ? JSON.stringify(body) : undefined });
    const d = await r.json().catch(() => null);
    if (r.status >= 400) throw new Error(method + ' ' + path + ' ' + r.status + ' ' + JSON.stringify(d));
    return d;
  };
  const mk = async (key, name) => { const email = `${key}@org.test`; const r = await call('POST', '/api/auth/register', { name, email, password: 'Pm-Test-4821' }); return { key, email, name, token: r.token, id: r.user.id }; };
  const U = {};
  for (const [k, n] of [['admin', 'Amal Admin'], ['pmo', 'Pat Director'], ['pg1', 'Pia Digital'], ['pg2', 'Paul Field'], ['pm1', 'Pete Manager'], ['pm2', 'Maya Manager'], ['viewer', 'Vic Viewer'], ['auditor', 'Ada Auditor']]) U[k] = await mk(k, n);
  const org = (await call('POST', '/api/orgs', { name: 'Acme Holdings' }, U.admin.token)).id;
  await call('PUT', `/api/orgs/${org}/seats`, { seats: 20 }, U.admin.token);
  await app.db.query("UPDATE billing_accounts SET plan_code = 'enterprise' WHERE workspace_id = $1", [org]);
  const prog = {};
  for (const n of ['Digital', 'Field Operations', 'Retail']) prog[n] = (await call('POST', `/api/orgs/${org}/programs`, { name: n }, U.admin.token)).id;
  const pf = (await call('POST', `/api/orgs/${org}/portfolios`, { name: 'Growth portfolio' }, U.admin.token)).id;
  await call('PUT', `/api/orgs/${org}/programs/${prog.Digital}/portfolio`, { portfolio_id: pf }, U.admin.token);
  await call('PUT', `/api/orgs/${org}/programs/${prog['Field Operations']}/portfolio`, { portfolio_id: pf }, U.admin.token);
  const join = async (u, role, program_id) => { await call('POST', `/api/orgs/${org}/invites`, { email: u.email, role, program_id }, U.admin.token); const iv = (await call('GET', '/api/orgs', null, u.token)).invites[0]; await call('POST', `/api/orgs/invites/${iv.id}/accept`, {}, u.token); };
  await join(U.pmo, 'pmo_director'); await join(U.pm1, 'project_manager'); await join(U.pm2, 'project_manager'); await join(U.viewer, 'viewer'); await join(U.auditor, 'auditor');
  await join(U.pg1, 'program_manager', prog.Digital); await join(U.pg2, 'program_manager', prog['Field Operations']);
  const project = async (u, name, program, mgr) => {
    const fd = new FormData(); fd.append('name', name);
    const p = (await call('POST', '/api/projects', fd, u.token)).project;
    await call('POST', `/api/projects/${p.id}/move`, { organization_id: org }, u.token);
    if (program) await call('PUT', `/api/orgs/${org}/projects/${p.id}/program`, { program_id: program }, U.pmo.token);
    return p;
  };
  await project(U.pm1, 'Customer portal rebuild', prog.Digital); await project(U.pm1, 'Mobile app launch', prog.Digital); await project(U.pm2, 'Data platform', prog.Digital);
  await project(U.pm2, 'Depot automation', prog['Field Operations']); await project(U.pm1, 'Store refresh', prog.Retail);
  await project(U.pm1, 'Vendor onboarding'); await project(U.pm2, 'Compliance review');
  console.log('READY ' + base + ' org=' + org + ' users=' + Object.keys(U).map((k) => U[k].email).join(','));
})().catch((e) => { console.error(e); process.exit(1); });
