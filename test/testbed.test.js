'use strict';
const { test, before, after } = require('node:test');
const assert = require('node:assert/strict');
const { start } = require('./helpers');

let s, owner;
const OWNER = 'ameenim@gmail.com';
const q = (t, p) => s.app.db.query(t, p);
const org = async () => (await q("SELECT id FROM workspaces WHERE kind = 'business' AND owner_id = $1 AND settings ? 'testorg'", [owner.id])).rows;

before(async () => {
  s = await start({ opsJobs: false });
  await s.app.ops.setConfig({ org_features: true }, null); await s.app.ops.config(true);
  process.env.SUPER_ADMIN_ALLOW_REGISTER = '1';
  const r = await s.call('POST', '/api/auth/register', { name: 'Ameen', email: OWNER, password: 'Pm-Test-4821' });
  delete process.env.SUPER_ADMIN_ALLOW_REGISTER;
  if (r.status !== 200) throw new Error(JSON.stringify(r.data));
  owner = { token: r.data.token, id: r.data.user.id };
  await s.app.ops.testbed.seed();
});
after(() => s.close());

test('the seed builds one organization with the owner as Project Manager only', async () => {
  const w = await org(); assert.equal(w.length, 1);
  const roles = (await q('SELECT DISTINCT role FROM workspace_members WHERE workspace_id = $1 AND user_id = $2', [w[0].id, owner.id])).rows.map((r) => r.role);
  assert.deepEqual(roles, ['project_manager']);
  assert.equal((await q('SELECT price_cents FROM billing_accounts WHERE workspace_id = $1', [w[0].id])).rows[0].price_cents, 0);
});
test('the three role accounts exist with one role each and sign in with the test password', async () => {
  const wid = (await org())[0].id;
  const want = { 'orgadmin@test.test': ['admin', 'project_manager'], 'orgpmo@test.test': ['pmo_director'], 'orgprogram@test.test': ['program_manager'] };
  for (const [email, roles] of Object.entries(want)) {
    const got = (await q('SELECT array_agg(m.role ORDER BY m.role) AS roles FROM workspace_members m JOIN users u ON u.id = m.user_id WHERE m.workspace_id = $1 AND u.email = $2', [wid, email])).rows[0].roles;
    assert.deepEqual(got, roles.slice().sort(), email);
    const l = await s.call('POST', '/api/auth/login', { email, password: '123456' });
    assert.equal(l.status, 200, email);
  }
  // the mixed case address from the request works too
  assert.equal((await s.call('POST', '/api/auth/login', { email: 'OrgPMO@test.test', password: '123456' })).status, 200);
});
test('the owner keeps the Project Manager role in the earlier test organization and loses the rest', async () => {
  const id = s.app.store.nid();
  await q("INSERT INTO workspaces(id, kind, name, owner_id, settings) VALUES ($1, 'business', 'Old', $2, '{\"testbed\":{}}')", [id, owner.id]);
  for (const r of ['admin', 'project_manager', 'pmo_director', 'viewer']) await q('INSERT INTO workspace_members(workspace_id, user_id, role, granted_by) VALUES ($1,$2,$3,$2)', [id, owner.id, r]);
  await s.app.ops.testbed.seed();
  assert.deepEqual((await q('SELECT role FROM workspace_members WHERE workspace_id = $1 AND user_id = $2', [id, owner.id])).rows.map((r) => r.role), ['project_manager']);
});
test('seeding again changes nothing', async () => {
  const count = async () => [(await q('SELECT count(*) AS n FROM users')).rows[0].n, (await q('SELECT count(*) AS n FROM workspace_members')).rows[0].n, (await q('SELECT count(*) AS n FROM workspaces')).rows[0].n];
  const a = await count(); await s.app.ops.testbed.seed(); assert.deepEqual(await count(), a);
});
test('the role switcher is gone', async () => {
  assert.equal((await s.call('GET', '/api/testbed', null, owner.token)).status, 404);
  assert.equal((await s.call('POST', '/api/testbed/switch', { role: 'admin' }, owner.token)).status, 404);
});
