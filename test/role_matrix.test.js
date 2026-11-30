'use strict';
// What each organization role can view, edit, add and delete, checked against the real API with the test organization.
const { test, before, after } = require('node:test');
const assert = require('node:assert/strict');
const { start } = require('./helpers');

let s, wid, prog, prog2, T = {}, ids = {}, stranger;
const q = (t, p) => s.app.db.query(t, p);
const call = (k, m, p, b) => s.call(m, p, b, T[k]);
const status = async (k, m, p, b) => (await call(k, m, p, b)).status;

before(async () => {
  s = await start({ opsJobs: false });
  await s.app.ops.setConfig({ org_features: true }, null); await s.app.ops.config(true);
  process.env.SUPER_ADMIN_ALLOW_REGISTER = '1';
  const r = await s.call('POST', '/api/auth/register', { name: 'Ameen', email: 'ameenim@gmail.com', password: 'Pm-Test-4821' });
  delete process.env.SUPER_ADMIN_ALLOW_REGISTER;
  ids.owner = r.data.user.id;
  await s.app.ops.testbed.seed();
  wid = (await q("SELECT id FROM workspaces WHERE kind = 'business'")).rows[0].id;
  prog = (await q("SELECT id FROM structure_nodes WHERE kind = 'program' AND name = 'Test Program'")).rows[0].id;
  // a second program with one project of its own, a viewer and an auditor
  prog2 = (await s.call('POST', `/api/orgs/${wid}/programs`, { name: 'Other Program' }, (await s.call('POST', '/api/auth/login', { email: 'orgadmin@test.test', password: '123456' })).data.token)).data.id;
  for (const [k, [e, p]] of Object.entries({ PM: ['ameenim@gmail.com', 'Pm-Test-4821'], ADMIN: ['orgadmin@test.test', '123456'], PMO: ['orgpmo@test.test', '123456'], PROG: ['orgprogram@test.test', '123456'] })) T[k] = (await s.call('POST', '/api/auth/login', { email: e, password: p })).data.token;
  for (const [k, type] of [['VIEWER', 'viewer'], ['WIDE', 'viewer'], ['AUDITOR', 'auditor']]) { const u = await s.user(k); T[k] = u.token; await s.app.ops.orgs.setMemberRole(ids.owner, wid, u.id, type, prog); if (k === 'VIEWER') await q("UPDATE workspace_members SET scope_type = 'program', scope_id = $3 WHERE workspace_id = $1 AND user_id = $2", [wid, u.id, prog]); }
  stranger = await s.user('Stranger'); T.OUT = stranger.token;
  const rows = (await q('SELECT id, parent_id FROM projects WHERE workspace_id = $1 ORDER BY id', [wid])).rows;
  ids.inProg = rows.find((x) => Number(x.parent_id) === Number(prog)).id;
  ids.free = rows.find((x) => x.parent_id == null).id;
  // two throwaway projects in the other program, one for each delete check
  for (const k of ['del1', 'del2', 'del3']) {
    const p = await s.project(T.PM, 'Throwaway ' + k); ids[k] = p.id;
    await q('UPDATE projects SET workspace_id = $2, parent_id = $3 WHERE id = $1', [p.id, wid, k === 'del3' ? prog : prog2]); s.app.store.cache.delete(Number(p.id));
  }
});
after(() => s.close());

test('the project list each role sees', async () => {
  const n = async (k) => (await call(k, 'GET', '/api/projects')).data.projects.length;
  assert.equal(await n('PM'), 14);          // owns everything in the organization
  assert.equal(await n('ADMIN'), 0);        // the Admin manages the organization, not project data
  assert.equal(await n('PMO'), 14);         // PMO Director reaches every project
  assert.equal(await n('PROG'), 4);         // Program Manager reaches the Test Program only
  assert.equal(await n('VIEWER'), 4);       // this Viewer is scoped to the Test Program
  assert.equal(await n('AUDITOR'), 0);      // the Auditor reads the audit trail, not projects
  assert.equal(await n('OUT'), 0);
});
test('open a project', async () => {
  const want = { PM: 200, PMO: 200, PROG: 200, VIEWER: 200, ADMIN: 404, AUDITOR: 404, OUT: 404 };
  for (const [k, v] of Object.entries(want)) assert.equal(await status(k, 'GET', `/api/projects/${ids.inProg}`), v, 'in program ' + k);
  const free = { PM: 200, PMO: 200, PROG: 404, VIEWER: 404, ADMIN: 404, AUDITOR: 404, OUT: 404 };
  for (const [k, v] of Object.entries(free)) assert.equal(await status(k, 'GET', `/api/projects/${ids.free}`), v, 'organization level ' + k);
});
test('edit and add inside a project', async () => {
  const edit = { PM: 200, PMO: 403, PROG: 403, VIEWER: 403 }; // only the Project Manager controls project content
  for (const [k, v] of Object.entries(edit)) {
    assert.equal(await status(k, 'PUT', `/api/projects/${ids.inProg}`, { client: 'Client ' + k }), v, 'rename ' + k);
    assert.equal(await status(k, 'POST', `/api/projects/${ids.inProg}/tasks`, { name: 'Task by ' + k }), v, 'task ' + k);
  }
  assert.equal(await status('PROG', 'PUT', `/api/projects/${ids.free}`, { client: 'x' }), 404);
  assert.equal(await status('VIEWER', 'PUT', `/api/projects/${ids.free}`, { client: 'x' }), 404);
});
test('delete a project', async () => {
  assert.equal(await status('PROG', 'DELETE', `/api/projects/${ids.del2}`), 404, 'a Program Manager cannot reach another program');
  assert.equal(await status('PROG', 'DELETE', `/api/projects/${ids.del3}`), 403, 'a Program Manager sees the projects of their program but does not delete them');
  assert.equal(await status('VIEWER', 'DELETE', `/api/projects/${ids.inProg}`), 403);
  assert.equal(await status('ADMIN', 'DELETE', `/api/projects/${ids.inProg}`), 404);
  assert.equal(await status('OUT', 'DELETE', `/api/projects/${ids.inProg}`), 404);
  assert.equal(await status('PMO', 'DELETE', `/api/projects/${ids.del1}`), 403);
  assert.equal(await status('PM', 'DELETE', `/api/projects/${ids.del2}`), 200);
});
test('who may read organization pages', async () => {
  const rows = [
    [`/api/orgs/${wid}`, { PM: 200, ADMIN: 200, PMO: 200, PROG: 200, VIEWER: 200, AUDITOR: 200, OUT: 403 }],
    [`/api/orgs/${wid}/members`, { PM: 200, ADMIN: 200, PMO: 200, PROG: 200, VIEWER: 200, AUDITOR: 200, OUT: 403 }],
    [`/api/orgs/${wid}/overview`, { PM: 403, ADMIN: 200, PMO: 200, PROG: 403, VIEWER: 403, WIDE: 200, AUDITOR: 403, OUT: 403 }],
    [`/api/orgs/${wid}/projects`, { PM: 403, ADMIN: 200, PMO: 200, PROG: 200, VIEWER: 403, AUDITOR: 403, OUT: 403 }],
    [`/api/orgs/${wid}/programs/${prog}/dashboard`, { PM: 403, ADMIN: 200, PMO: 200, PROG: 200, VIEWER: 200, AUDITOR: 403, OUT: 403 }],
    [`/api/orgs/${wid}/programs/${prog2}/dashboard`, { PM: 403, ADMIN: 200, PMO: 200, PROG: 403, VIEWER: 403, AUDITOR: 403, OUT: 403 }],
    [`/api/orgs/${wid}/audit`, { PM: 403, ADMIN: 200, PMO: 403, PROG: 403, VIEWER: 403, AUDITOR: 200, OUT: 403 }],
    [`/api/orgs/${wid}/ai-policy`, { PM: 403, ADMIN: 200, PMO: 403, PROG: 403, VIEWER: 403, AUDITOR: 200, OUT: 403 }],
    [`/api/orgs/${wid}/handovers`, { PM: 403, ADMIN: 200, PMO: 200, PROG: 200, VIEWER: 403, AUDITOR: 403, OUT: 403 }],
  ];
  for (const [p, want] of rows) for (const [k, v] of Object.entries(want)) assert.equal(await status(k, 'GET', p), v, `${k} ${p.replace(/\d{6,}/g, '#')}`);
});
test('program manager sees only the projects of their own program', async () => {
  const names = (await call('PROG', 'GET', `/api/orgs/${wid}/projects`)).data.projects;
  assert.equal(names.length, 4, 'only the Test Program');
  assert.ok(names.every((x) => Number(x.program_id) === Number(prog)));
  assert.equal((await call('PMO', 'GET', `/api/orgs/${wid}/projects`)).data.projects.length, 13);
  assert.equal((await call('WIDE', 'GET', '/api/projects')).data.projects.length, 13, 'an organization wide Viewer reads every project');
});
test('who may change the structure, members and seats', async () => {
  let n = 0; const nm = () => 'N' + ++n + Math.random().toString(36).slice(2, 6);
  for (const [k, v] of Object.entries({ ADMIN: 200, PMO: 200, PM: 403, PROG: 403, VIEWER: 403, AUDITOR: 403, OUT: 403 })) {
    assert.equal(await status(k, 'POST', `/api/orgs/${wid}/programs`, { name: nm() }), v, 'program ' + k);
    assert.equal(await status(k, 'POST', `/api/orgs/${wid}/portfolios`, { name: nm() }), v, 'portfolio ' + k);
  }
  for (const [k, v] of Object.entries({ ADMIN: 200, PMO: 403, PM: 403, PROG: 403, VIEWER: 403, AUDITOR: 403, OUT: 403 })) {
    assert.equal(await status(k, 'PUT', `/api/orgs/${wid}/seats`, { seats: 15 }), v, 'seats ' + k);
    assert.equal(await status(k, 'POST', `/api/orgs/${wid}/invites`, { email: nm() + '@x.co', role: 'viewer' }), v, 'invite ' + k);
  }
});
test('an Admin can set every role, others cannot', async () => {
  const pmo = (await q("SELECT id FROM users WHERE email = 'orgpmo@test.test'")).rows[0].id;
  assert.equal(await status('PMO', 'PUT', `/api/orgs/${wid}/members/${pmo}`, { role: 'viewer' }), 403);
  assert.equal(await status('ADMIN', 'PUT', `/api/orgs/${wid}/members/${pmo}`, { role: 'program_manager' }), 400, 'a Program Manager needs a program');
  assert.equal(await status('ADMIN', 'PUT', `/api/orgs/${wid}/members/${pmo}`, { role: 'program_manager', program_id: prog }), 200);
  assert.deepEqual((await q('SELECT role FROM workspace_members WHERE workspace_id = $1 AND user_id = $2', [wid, pmo])).rows.map((r) => r.role), ['program_manager']);
  assert.equal(await status('ADMIN', 'PUT', `/api/orgs/${wid}/members/${pmo}`, { role: 'pmo_director' }), 200);
  assert.deepEqual((await q('SELECT role FROM workspace_members WHERE workspace_id = $1 AND user_id = $2', [wid, pmo])).rows.map((r) => r.role), ['pmo_director']);
});
test('the menu follows the role', async () => {
  const st = async (k) => (await call(k, 'GET', '/api/me')).data.status;
  const a = await st('PM'); assert.equal(a.org, false); assert.deepEqual(a.org_roles, ['project_manager']);
  assert.equal((await st('ADMIN')).org, true);
  assert.equal((await st('PMO')).org, true);
  assert.equal((await st('PROG')).org, true);
  assert.equal((await st('VIEWER')).org, true);
  assert.equal((await st('AUDITOR')).org, true);
  const out = await st('OUT'); assert.equal(out.org, true); assert.deepEqual(out.org_roles, []); // a person with no organization keeps the way to create one
});
