'use strict';
// The overview and the widgets show the data of the level of the person: a PMO Director sees every project and can read it by project
// manager and by program, a Program Manager sees the projects of their own program, a Project Manager sees their own.
const { test, before, after } = require('node:test');
const assert = require('node:assert/strict');
const { start } = require('./helpers');

let s, wid, prog, prog2, T = {}, pm2, N2;
const q = (t, p) => s.app.db.query(t, p);
const get = async (k, p) => { const r = await s.call('GET', p, null, T[k]); assert.equal(r.status, 200, p); return r.data; };

before(async () => {
  s = await start({ opsJobs: false });
  await s.app.ops.setConfig({ org_features: true }, null); await s.app.ops.config(true);
  process.env.SUPER_ADMIN_ALLOW_REGISTER = '1';
  const r = await s.call('POST', '/api/auth/register', { name: 'Ameen', email: 'ameenim@gmail.com', password: 'Pm-Test-4821' });
  delete process.env.SUPER_ADMIN_ALLOW_REGISTER;
  const owner = r.data.user.id;
  await s.app.ops.testbed.seed();
  wid = (await q("SELECT id FROM workspaces WHERE kind = 'business'")).rows[0].id;
  prog = (await q("SELECT id FROM structure_nodes WHERE name = 'Test Program'")).rows[0].id;
  prog2 = (await q("SELECT id FROM structure_nodes WHERE name = 'Operations Program'")).rows[0].id;
  for (const [k, [e, p]] of Object.entries({ PM: ['ameenim@gmail.com', 'Pm-Test-4821'], ADMIN: ['orgadmin@test.test', '123456'], PMO: ['orgpmo@test.test', '123456'], PROG: ['orgprogram@test.test', '123456'] })) T[k] = (await s.call('POST', '/api/auth/login', { email: e, password: p })).data.token;
  // a second Project Manager with two projects, one in each program
  pm2 = await s.user('Second PM'); T.PM2 = pm2.token;
  N2 = (await q('SELECT name FROM users WHERE id = $1', [pm2.id])).rows[0].name;
  await s.app.ops.orgs.setMemberRole(owner, wid, pm2.id, 'project_manager');
  for (const par of [prog, prog2]) {
    const p = await s.project(pm2.token, 'PM2 project ' + par);
    await q('UPDATE projects SET workspace_id = $2, parent_id = $3 WHERE id = $1', [p.id, wid, par]); s.app.store.cache.delete(Number(p.id));
  }
});
after(() => s.close());

test('the Project Manager sees only their own projects', async () => {
  const d = await get('PM2', '/api/dashboard');
  assert.equal(d.projects.length, 2);
  assert.ok(d.projects.every((p) => p.manager === N2));
  assert.equal(d.filter_options.managers.length, 1);
});
test('the PMO Director sees every project with its manager and program', async () => {
  const d = await get('PMO', '/api/dashboard');
  assert.equal(d.projects.length, 13);
  assert.deepEqual([...new Set(d.projects.map((p) => p.manager))].sort(), ['Ameen', N2].sort());
  assert.deepEqual(d.filter_options.managers.map((m) => m.name).sort(), ['Ameen', N2].sort());
  assert.deepEqual(d.filter_options.programs.map((m) => m.name).sort(), ['Operations Program', 'Test Program']);
  assert.ok(d.projects.some((p) => p.program === '' && p.manager === 'Ameen'), 'projects outside a program are listed too');
});
test('filter by project manager and by program', async () => {
  const mgr = (await get('PMO', '/api/dashboard')).filter_options.managers.find((m) => m.name === N2).id;
  let d = await get('PMO', `/api/dashboard?pm=${mgr}`); assert.equal(d.projects.length, 2); assert.ok(d.projects.every((p) => p.manager === N2));
  d = await get('PMO', `/api/dashboard?pg=${prog2}`); assert.equal(d.projects.length, 5); assert.ok(d.projects.every((p) => p.program === 'Operations Program'));
  d = await get('PMO', `/api/dashboard?pm=${mgr}&pg=${prog2}`); assert.equal(d.projects.length, 1);
  assert.equal((await s.call('GET', '/api/dashboard?pm=abc', null, T.PMO)).status, 400);
  const rep = await get('PMO', `/api/dashboard/report-data?pm=${mgr}`); assert.match(rep.filter_text, new RegExp('Project manager: ' + N2));
});
test('the Program Manager sees the projects of their own program only', async () => {
  const d = await get('PROG', '/api/dashboard');
  assert.equal(d.projects.length, 4); // three samples and the project of the second Project Manager
  assert.ok(d.projects.every((p) => p.program === 'Test Program'));
  assert.deepEqual(d.filter_options.programs.map((m) => m.name), ['Test Program']);
  assert.deepEqual(d.filter_options.managers.map((m) => m.name).sort(), ['Ameen', N2].sort());
});
test('the Admin overview has no project data', async () => {
  assert.equal((await get('ADMIN', '/api/dashboard')).projects.length, 0);
});
test('widgets read the same level and can group by manager and program', async () => {
  const d = await get('PMO', '/api/widgets/datasets');
  assert.equal(d.datasets.projects.length, 13);
  assert.ok(d.datasets.projects.every((r) => 'manager' in r && 'program' in r));
  assert.ok(d.datasets.tasks.every((r) => 'manager' in r));
  assert.ok(d.datasets.projects.some((r) => r.manager === N2 && r.program === 'Operations Program'));
  const p = await get('PROG', '/api/widgets/datasets');
  assert.equal(p.datasets.projects.length, 4);
  assert.ok(p.datasets.projects.every((r) => r.program === 'Test Program'));
  // a widget that groups by project manager is a valid spec
  const WS = require('../public/widgetspec.js');
  assert.ok((WS.DATASETS || (global.__WidgetSpec || {}).DATASETS || { projects: [] }).projects.some((x) => x.name === 'manager'));
});
