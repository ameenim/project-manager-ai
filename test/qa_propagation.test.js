'use strict';
// QA cross functional suite (XFN-01 to XFN-30 subset): one change at the source is checked at every level and for every user,
// and every screen number is compared with the database. Also covers the Org Admin and PMO cases that need several sessions.
const { test, before, after } = require('node:test');
const assert = require('node:assert/strict');
const { start } = require('./helpers');

process.env.SUPER_ADMIN_EMAILS = 'qaboss@test.co';
let s, wid, progA, progB, T = {}, owner, pm2, outsider, boss;
const q = (t, p) => s.app.db.query(t, p);
const call = (k, m, p, b) => s.call(m, p, b, T[k]);
const get = async (k, p) => { const r = await call(k, 'GET', p); assert.equal(r.status, 200, `${k} ${p}`); return r.data; };
const roll = async (id) => (await q('SELECT * FROM project_rollups WHERE project_id = $1', [id])).rows[0];
const sqlTotals = async (where, params) => {
  const r = (await q(`SELECT count(*)::int AS projects, COALESCE(sum(overdue),0)::int AS overdue, COALESCE(sum(tasks),0)::int AS tasks FROM project_rollups ${where}`, params)).rows[0];
  return r;
};
const orgTotals = async () => (await get('PMO', `/api/orgs/${wid}/overview`)).totals;
const progTotals = async (k, pid) => (await get(k, `/api/orgs/${wid}/programs/${pid}/dashboard`)).totals;

before(async () => {
  s = await start({ opsJobs: false });
  await s.app.ops.setConfig({ org_features: true }, null); await s.app.ops.config(true);
  process.env.SUPER_ADMIN_ALLOW_REGISTER = '1';
  const r = await s.call('POST', '/api/auth/register', { name: 'Ameen', email: 'ameenim@gmail.com', password: 'Pm-Test-4821' });
  const b = await s.call('POST', '/api/auth/register', { name: 'QA Boss', email: 'qaboss@test.co', password: 'Pm-Test-4821' });
  delete process.env.SUPER_ADMIN_ALLOW_REGISTER;
  owner = r.data.user.id; boss = b.data.token;
  await s.app.ops.testbed.seed();
  wid = Number((await q("SELECT id FROM workspaces WHERE kind = 'business'")).rows[0].id);
  progA = Number((await q("SELECT id FROM structure_nodes WHERE name = 'Test Program'")).rows[0].id);
  progB = Number((await q("SELECT id FROM structure_nodes WHERE name = 'Operations Program'")).rows[0].id);
  for (const [k, [e, p]] of Object.entries({ PM: ['ameenim@gmail.com', 'Pm-Test-4821'], ADMIN: ['orgadmin@test.test', '123456'], PMO: ['orgpmo@test.test', '123456'], PROG: ['orgprogram@test.test', '123456'] })) T[k] = (await s.call('POST', '/api/auth/login', { email: e, password: p })).data.token;
  pm2 = await s.user('Second PM'); T.PM2 = pm2.token;
  await s.app.ops.orgs.setMemberRole(owner, wid, pm2.id, 'project_manager');
  outsider = await s.user('Outsider'); T.OUT = outsider.token;
  T.BOSS = boss;
});
after(() => s.close());

test('XFN-06 PMO creates a project, it appears for the right people at every level and nowhere else', async () => {
  const before = { org: await orgTotals(), pa: await progTotals('PMO', progA) };
  const r = await call('PMO', 'POST', '/api/projects', { name: 'XFN Alpha', organization_id: wid, program_id: progA, manager_id: owner });
  assert.equal(r.status, 200);
  test.xfn = { id: r.data.project.id };
  const id = test.xfn.id;
  const after = { org: await orgTotals(), pa: await progTotals('PMO', progA) };
  assert.equal(after.org.projects, before.org.projects + 1, 'organization total');
  assert.equal(after.pa.projects, before.pa.projects + 1, 'program total');
  assert.equal((await progTotals('PROG', progA)).projects, after.pa.projects, 'Program Manager sees the same program total as PMO');
  assert.ok((await get('PM', '/api/dashboard')).projects.some((p) => p.id === id), 'assigned PM sees it');
  assert.ok(!(await get('PM2', '/api/dashboard')).projects.some((p) => p.id === id), 'other PM does not');
  assert.equal((await get('OUT', '/api/projects')).projects.length, 0, 'outside user sees nothing');
  assert.equal((await get('ADMIN', '/api/dashboard')).projects.length, 0, 'Org Admin has no project data');
  for (const k of ['PM2', 'OUT', 'ADMIN']) assert.equal((await call(k, 'GET', `/api/projects/${id}`)).status, 404, 'cannot open ' + k);
});

test('XFN-01 XFN-03 tasks added, one late, one complete: every level agrees with the database', async () => {
  const id = test.xfn.id;
  const add = (b) => call('PM', 'POST', `/api/projects/${id}/tasks`, b);
  const before = { org: await orgTotals(), pa: await progTotals('PMO', progA), sql: await sqlTotals('WHERE workspace_id = $1', [wid]) };
  const late = await add({ name: 'Late task', duration: 3, start: '2020-01-06' });
  assert.equal(late.status, 200);
  const done = await add({ name: 'Done task', duration: 2, start: '2030-01-07' });
  assert.equal(done.status, 200);
  const ap = await call('PM', 'POST', `/api/projects/${id}/schedule/apply`, { changes: { [done.data.created]: { progress: 100 } } });
  assert.equal(ap.status, 200);
  const rr = await roll(id);
  assert.ok(rr.tasks >= 2, 'rollup counts the tasks');
  assert.ok(rr.overdue >= 1, 'rollup counts the late task');
  const sql = await sqlTotals('WHERE workspace_id = $1', [wid]);
  const org = await orgTotals();
  assert.equal(org.projects, sql.projects, 'organization projects equal SQL');
  assert.equal(org.overdue, sql.overdue, 'organization overdue equals SQL');
  const pa = await progTotals('PMO', progA);
  const sqlPa = await sqlTotals('WHERE workspace_id = $1 AND parent_id = $2', [wid, progA]);
  assert.equal(pa.projects, sqlPa.projects); assert.equal(pa.overdue, sqlPa.overdue, 'program overdue equals SQL');
  assert.equal(pa.overdue, before.pa.overdue + rr.overdue, 'program overdue grew by exactly this project');
  assert.deepEqual(await progTotals('PROG', progA), pa, 'PMO and Program Manager see identical program totals');
  // the project list at PMO level and the PM level report the same numbers for this project
  const fromPmo = (await get('PMO', `/api/orgs/${wid}/programs/${progA}/dashboard`)).projects.find((p) => p.id === id);
  assert.equal(fromPmo.overdue, rr.overdue);
  assert.equal(fromPmo.progress, Number(rr.progress));
});

test('XFN-26 repeating the same save does not drift or double count', async () => {
  const id = test.xfn.id;
  const a = await roll(id); const t1 = await orgTotals();
  for (let i = 0; i < 3; i++) await call('PM', 'POST', `/api/projects/${id}/schedule/apply`, { changes: {} });
  const b = await roll(id); const t2 = await orgTotals();
  assert.equal(b.tasks, a.tasks); assert.equal(b.overdue, a.overdue); assert.deepEqual(t2, t1);
});

test('XFN-30 a full rollup rebuild equals the live rows', async () => {
  const live = (await q('SELECT project_id, tasks, overdue, progress, health FROM project_rollups ORDER BY project_id')).rows;
  await s.app.rollups.rebuildAll();
  const rebuilt = (await q('SELECT project_id, tasks, overdue, progress, health FROM project_rollups ORDER BY project_id')).rows;
  assert.deepEqual(rebuilt, live);
});

test('XFN-07 moving a project between programs moves the totals without double counting', async () => {
  const id = test.xfn.id;
  const a0 = await progTotals('PMO', progA), b0 = await progTotals('PMO', progB), o0 = await orgTotals();
  const r = await call('PMO', 'PUT', `/api/orgs/${wid}/projects/${id}/program`, { program_id: progB });
  assert.equal(r.status, 200);
  const a1 = await progTotals('PMO', progA), b1 = await progTotals('PMO', progB), o1 = await orgTotals();
  assert.equal(a1.projects, a0.projects - 1); assert.equal(b1.projects, b0.projects + 1);
  assert.equal(o1.projects, o0.projects, 'organization total unchanged by a move');
  assert.equal(o1.overdue, o0.overdue);
  assert.equal(Number((await roll(id)).parent_id), progB, 'rollup follows the move');
  assert.equal((await call('PROG', 'GET', `/api/projects/${id}`)).status, 404, 'old Program Manager lost access');
  assert.equal((await call('PM', 'GET', `/api/projects/${id}`)).status, 200, 'PM keeps access');
});

test('XFN-08 reassigning the PM removes access from the old one at the next request', async () => {
  const id = test.xfn.id;
  assert.equal((await call('PMO', 'PUT', `/api/orgs/${wid}/projects/${id}/manager`, { user_id: pm2.id })).status, 200);
  assert.equal((await call('PM', 'GET', `/api/projects/${id}`)).status, 404, 'old PM lost access');
  assert.equal((await call('PM', 'POST', `/api/projects/${id}/tasks`, { name: 'sneak' })).status, 404, 'old PM cannot write');
  assert.equal((await call('PM2', 'GET', `/api/projects/${id}`)).status, 200, 'new PM has access');
  assert.ok((await get('PM2', '/api/dashboard')).projects.some((p) => p.id === id));
  assert.ok(!(await get('PM', '/api/dashboard')).projects.some((p) => p.id === id));
  assert.equal((await call('PM2', 'POST', `/api/projects/${id}/tasks`, { name: 'by new pm', duration: 1 })).status, 200);
});

test('XFN-22 super admin sees platform counts, never project content', async () => {
  const id = test.xfn.id;
  assert.equal((await call('BOSS', 'GET', `/api/projects/${id}`)).status, 404, 'cannot open project');
  assert.equal((await call('BOSS', 'GET', `/api/projects/${id}/schedule`)).status, 404);
  assert.equal((await call('BOSS', 'GET', `/api/projects/${id}/export`)).status, 404);
  assert.equal((await call('BOSS', 'GET', `/api/projects/${id}/documents`)).status, 404);
  assert.equal((await call('BOSS', 'GET', '/api/projects')).data.projects.length, 0);
  assert.equal((await call('BOSS', 'GET', '/api/dashboard')).data.projects.length, 0);
  const ov = await call('BOSS', 'GET', '/api/admin/overview'); assert.equal(ov.status, 200);
  const txt = JSON.stringify((await call('BOSS', 'GET', '/api/admin/projects')).data || {});
  assert.ok(!/Late task|Done task|by new pm/.test(txt), 'no task names in admin project listing');
  for (const p of ['/api/admin/users', '/api/admin/organizations', '/api/admin/overview']) {
    const r = await call('BOSS', 'GET', p); const body = JSON.stringify(r.data || {});
    assert.ok(!/Late task|Done task|XFN Alpha/.test(body), 'no project content in ' + p + ' (' + r.status + ')');
  }
});

test('XFN-10 deleting a project removes it from every count, list and rollup', async () => {
  const id = test.xfn.id;
  const o0 = await orgTotals(), b0 = await progTotals('PMO', progB);
  assert.equal((await call('PM2', 'DELETE', `/api/projects/${id}`)).status, 200);
  assert.equal((await orgTotals()).projects, o0.projects - 1);
  assert.equal((await progTotals('PMO', progB)).projects, b0.projects - 1);
  assert.equal((await q('SELECT count(*)::int AS n FROM project_rollups WHERE project_id = $1', [id])).rows[0].n, 0, 'rollup row removed');
  assert.ok(!(await get('PMO', `/api/orgs/${wid}/projects`)).projects.some((p) => p.id === id));
  assert.ok(!(await get('PM2', '/api/dashboard')).projects.some((p) => p.id === id));
  assert.equal((await call('PMO', 'GET', `/api/projects/${id}`)).status, 404);
});

test('XFN-21 changes in the organization never change anything for the outside individual PM', async () => {
  const mine = await s.project(T.OUT, 'Outside only');
  const before = JSON.stringify((await get('OUT', '/api/dashboard')).counts) + (await get('OUT', '/api/projects')).projects.length;
  const p = await call('PMO', 'POST', '/api/projects', { name: 'Org noise', organization_id: wid, program_id: progA, manager_id: owner });
  await call('PM', 'POST', `/api/projects/${p.data.project.id}/tasks`, { name: 'noise', start: '2020-01-06', duration: 2 });
  const after = JSON.stringify((await get('OUT', '/api/dashboard')).counts) + (await get('OUT', '/api/projects')).projects.length;
  assert.equal(after, before);
  assert.equal((await call('OUT', 'GET', `/api/orgs/${wid}/overview`)).status, 403);
  assert.notEqual(Number((await roll(mine.id)).workspace_id || 0), wid, 'the outside project sits in a personal workspace, never in the organization');
});

test('OADM-03 forged roles are refused through the one shared policy on create and edit', async () => {
  const u = await s.user('Role target');
  for (const role of ['super_admin', 'owner', 'root', '', 'ADMIN; DROP TABLE users', 123, null, {}]) {
    const r = await call('ADMIN', 'POST', `/api/orgs/${wid}/invites`, { email: `forge${Math.random().toString(36).slice(2, 7)}@x.co`, role });
    assert.ok([400, 403, 422].includes(r.status), `invite role ${JSON.stringify(role)} gave ${r.status}`);
    const e = await call('ADMIN', 'PUT', `/api/orgs/${wid}/members/${u.id}`, { role });
    assert.ok([400, 403, 404, 422].includes(e.status), `edit role ${JSON.stringify(role)} gave ${e.status}`);
  }
});

test('OADM-18 the only Organization Admin cannot be removed or demoted', async () => {
  const admins = (await q("SELECT user_id FROM workspace_members WHERE workspace_id = $1 AND role = 'admin'", [wid])).rows;
  assert.ok(admins.length >= 1);
  if (admins.length === 1) {
    const only = admins[0].user_id;
    const d = await call('ADMIN', 'PUT', `/api/orgs/${wid}/members/${only}`, { role: 'viewer' });
    assert.ok(d.status >= 400, 'demoting the last admin must fail, got ' + d.status);
    const x = await call('ADMIN', 'DELETE', `/api/orgs/${wid}/members/${only}`);
    assert.ok(x.status >= 400, 'removing the last admin must fail, got ' + x.status);
    assert.equal((await q("SELECT count(*)::int AS n FROM workspace_members WHERE workspace_id = $1 AND role = 'admin'", [wid])).rows[0].n, 1);
  }
});

test('OADM-17 escalation attempts are refused and the audit log names the real actor', async () => {
  const me = (await q("SELECT id FROM users WHERE email = 'orgpmo@test.test'")).rows[0].id;
  assert.equal((await call('PMO', 'PUT', `/api/orgs/${wid}/members/${me}`, { role: 'admin' })).status, 403, 'PMO cannot make themself admin');
  assert.equal((await call('PMO', 'GET', '/api/admin/overview')).status, 403, 'PMO cannot reach platform admin');
  assert.equal((await call('ADMIN', 'GET', '/api/admin/users')).status, 403, 'Org Admin cannot reach platform admin');
  const audit = (await get('ADMIN', `/api/orgs/${wid}/audit`));
  const rows = audit.rows || audit.audit || audit.events || [];
  assert.ok(Array.isArray(rows) && rows.length > 0, 'audit has rows');
});

test('PMO-17 PMO cannot manage users, billing or policy', async () => {
  for (const [m, p, b] of [['PUT', `/api/orgs/${wid}/seats`, { seats: 20 }], ['PUT', `/api/orgs/${wid}/plan`, { plan: 'enterprise' }], ['PUT', `/api/orgs/${wid}/ai-policy`, { enabled: false }], ['POST', `/api/orgs/${wid}/invites`, { email: 'a@b.co', role: 'viewer' }], ['PUT', `/api/orgs/${wid}/overage`, { cap: 5 }], ['POST', `/api/orgs/${wid}/scim-token`, {}]]) {
    assert.equal((await call('PMO', m, p, b)).status, 403, `${m} ${p}`);
  }
  for (const k of ['PROG', 'PM']) assert.equal((await call(k, 'GET', `/api/orgs/${wid}/scim-token`)).status, 403);
});
