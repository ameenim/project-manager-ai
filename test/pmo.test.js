'use strict';
const { test, before, after } = require('node:test');
const assert = require('node:assert/strict');
const { start } = require('./helpers');

let s, owner, pmo, prog, adm, wid, program, program2;
const q = (t, p) => s.app.db.query(t, p);
const login = async (email) => { const l = await s.call('POST', '/api/auth/login', { email, password: '123456' }); assert.equal(l.status, 200, email); return { token: l.data.token, id: l.data.user.id }; };

before(async () => {
  s = await start({ opsJobs: false });
  await s.app.ops.setConfig({ org_features: true }, null); await s.app.ops.config(true);
  process.env.SUPER_ADMIN_ALLOW_REGISTER = '1';
  const r = await s.call('POST', '/api/auth/register', { name: 'Ameen', email: 'ameenim@gmail.com', password: 'Pm-Test-4821' });
  delete process.env.SUPER_ADMIN_ALLOW_REGISTER;
  owner = { token: r.data.token, id: r.data.user.id };
  await s.app.ops.testbed.seed();
  pmo = await login('orgpmo@test.test'); prog = await login('orgprogram@test.test'); adm = await login('orgadmin@test.test');
  const row = (await q("SELECT id, settings FROM workspaces WHERE kind = 'business' AND settings ? 'testorg'")).rows[0];
  wid = Number(row.id); const tb = (typeof row.settings === 'string' ? JSON.parse(row.settings) : row.settings).testorg;
  program = tb.program_id; program2 = tb.program2_id;
});
after(() => s.close());

test('PMO creates a project in the organization, in a program, for a chosen Project Manager', async () => {
  const r = await s.call('POST', '/api/projects', { name: 'PMO Made', organization_id: wid, program_id: program2, manager_id: owner.id }, pmo.token);
  assert.equal(r.status, 200);
  const id = r.data.project.id;
  const row = (await q('SELECT workspace_id, parent_id, owner_id FROM projects WHERE id = $1', [id])).rows[0];
  assert.equal(Number(row.workspace_id), wid); assert.equal(Number(row.parent_id), program2); assert.equal(Number(row.owner_id), owner.id);
  assert.deepEqual((await q("SELECT user_id FROM project_members WHERE project_id = $1 AND role = 'manager'", [id])).rows.map((x) => Number(x.user_id)), [owner.id]);
  // the manager sees and edits it, the PMO can open it read only
  assert.ok((await s.call('GET', '/api/projects', null, owner.token)).data.projects.some((p) => p.id === id));
  const g1 = await s.call('GET', `/api/projects/${id}`, null, pmo.token); assert.equal(g1.status, 200, 'open');
  const e1 = await s.call('PUT', `/api/projects/${id}`, { name: 'PMO Made 2' }, pmo.token); assert.equal(e1.status, 403, 'the PMO reads project content, only the Project Manager edits it');
  assert.equal((await s.call('PUT', `/api/projects/${id}`, { name: 'Renamed by manager' }, owner.token)).status, 200);
});
test('without a manager the PMO manages the new project until it is assigned', async () => {
  const r = await s.call('POST', '/api/projects', { name: 'Unassigned', organization_id: wid }, pmo.token);
  assert.equal(r.status, 200); const id = r.data.project.id;
  assert.equal(Number((await q('SELECT workspace_id FROM projects WHERE id = $1', [id])).rows[0].workspace_id), wid);
  const a = await s.call('PUT', `/api/orgs/${wid}/projects/${id}/manager`, { user_id: owner.id }, pmo.token); assert.equal(a.status, 200);
  assert.deepEqual((await q("SELECT user_id FROM project_members WHERE project_id = $1 AND role = 'manager'", [id])).rows.map((x) => Number(x.user_id)), [owner.id]);
  const ps = (await s.call('GET', `/api/orgs/${wid}/projects`, null, pmo.token)).data.projects.find((p) => p.id === id);
  assert.equal(ps.manager_id, owner.id); assert.equal(ps.manager, 'Ameen');
});
test('PMO creates programs and moves a project between them', async () => {
  const g = await s.call('POST', `/api/orgs/${wid}/programs`, { name: 'Brand New Program' }, pmo.token); assert.equal(g.status, 200);
  const id = (await s.call('POST', '/api/projects', { name: 'To Move', organization_id: wid, program_id: program }, pmo.token)).data.project.id;
  assert.equal((await s.call('PUT', `/api/orgs/${wid}/projects/${id}/program`, { program_id: g.data.id }, pmo.token)).status, 200);
  assert.equal(Number((await q('SELECT parent_id FROM projects WHERE id = $1', [id])).rows[0].parent_id), g.data.id);
  const d = await s.call('GET', `/api/orgs/${wid}/programs/${g.data.id}/dashboard`, null, pmo.token);
  assert.equal(d.data.projects.length, 1);
});
test('the manager must be a Project Manager of the organization', async () => {
  const outsider = await s.user('Outsider');
  const bad = await s.call('POST', '/api/projects', { name: 'Bad', organization_id: wid, manager_id: outsider.id }, pmo.token);
  assert.equal(bad.status, 400);
  const viewerBad = await s.call('POST', '/api/projects', { name: 'Bad2', organization_id: wid, manager_id: pmo.id }, pmo.token);
  assert.equal(viewerBad.status, 400);
  assert.equal((await q("SELECT count(*) AS n FROM projects WHERE data->'p'->>'name' IN ('Bad','Bad2')")).rows[0].n, 0);
});
test('Program Manager places projects only in their program, a Project Manager cannot place at all', async () => {
  const ok = await s.call('POST', '/api/projects', { name: 'PG Made', organization_id: wid, program_id: program, manager_id: owner.id }, prog.token);
  assert.equal(ok.status, 200);
  assert.equal((await s.call('POST', '/api/projects', { name: 'PG Elsewhere', organization_id: wid, program_id: program2 }, prog.token)).status, 403);
  assert.equal((await s.call('POST', '/api/projects', { name: 'PG Loose', organization_id: wid }, prog.token)).status, 400);
  const pid = ok.data.project.id;
  assert.equal((await s.call('PUT', `/api/orgs/${wid}/projects/${pid}/manager`, { user_id: owner.id }, prog.token)).status, 200);
  const other = (await q("SELECT id FROM projects WHERE parent_id = $1 LIMIT 1", [program2])).rows[0].id;
  assert.equal((await s.call('PUT', `/api/orgs/${wid}/projects/${other}/manager`, { user_id: owner.id }, prog.token)).status, 403);
  assert.equal((await s.call('POST', '/api/projects', { name: 'PM Tries', organization_id: wid, program_id: program }, owner.token)).status, 403);
  assert.equal((await s.call('PUT', `/api/orgs/${wid}/projects/${pid}/manager`, { user_id: owner.id }, owner.token)).status, 403);
});
test('the PMO overview lists every project with its program and manager, and the organization id to drill down', async () => {
  const d = (await s.call('GET', '/api/dashboard', null, pmo.token)).data;
  assert.ok(d.projects.length >= 11);
  const all = (await q('SELECT count(*) AS n FROM projects WHERE workspace_id = $1', [wid])).rows[0].n;
  assert.equal(d.projects.length, Number(all));
  for (const p of d.projects) assert.equal(p.organization_id, wid);
  assert.ok(d.projects.some((p) => p.program === 'Operations Program') && d.projects.some((p) => p.program === 'Test Program'));
  assert.ok(d.projects.every((p) => p.manager));
});
test('the PMO can open any project of the organization and read every program and the overview page', async () => {
  const ids = (await q('SELECT id FROM projects WHERE workspace_id = $1', [wid])).rows.map((r) => Number(r.id));
  for (const id of ids) {
    assert.equal((await s.call('GET', `/api/projects/${id}`, null, pmo.token)).status, 200, 'open ' + id);
    assert.equal((await s.call('GET', `/api/projects/${id}/dashboard`, null, pmo.token)).status, 200, 'dashboard ' + id);
  }
  assert.equal((await s.call('GET', `/api/orgs/${wid}/overview`, null, pmo.token)).status, 200);
  for (const g of [program, program2]) assert.equal((await s.call('GET', `/api/orgs/${wid}/programs/${g}/dashboard`, null, pmo.token)).status, 200);
});
