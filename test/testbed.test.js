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
test('the earlier role switcher organization is removed and its projects return to their owners', async () => {
  const id = s.app.store.nid();
  await q("INSERT INTO workspaces(id, kind, name, owner_id, settings) VALUES ($1, 'business', 'Test Organization', $2, '{\"testbed\":{}}')", [id, owner.id]);
  for (const r of ['admin', 'project_manager']) await q('INSERT INTO workspace_members(workspace_id, user_id, role, granted_by) VALUES ($1,$2,$3,$2)', [id, owner.id, r]);
  const p = await s.project(owner.token, 'Old org project', 'x');
  await q('UPDATE projects SET workspace_id = $2 WHERE id = $1', [p.id, id]);
  await s.app.ops.testbed.seed();
  assert.equal((await q('SELECT 1 FROM workspaces WHERE id = $1', [id])).rows.length, 0);
  assert.equal((await q("SELECT count(*) AS n FROM workspaces WHERE kind = 'business' AND name = 'Test Organization'")).rows[0].n, 1);
  assert.ok((await q('SELECT 1 FROM projects WHERE id = $1', [p.id])).rows.length);
});
test('the owner is in one organization only, and a sole Admin organization is kept and reported', async () => {
  const other = await s.call('POST', '/api/orgs', { name: 'Second' }, owner.token);
  assert.equal(other.status, 409);
  const mem = async () => Number((await q("SELECT count(DISTINCT m.workspace_id) AS n FROM workspace_members m JOIN workspaces w ON w.id = m.workspace_id WHERE m.user_id = $1 AND w.kind = 'business'", [owner.id])).rows[0].n);
  assert.equal(await mem(), 1);
  // an extra organization where the owner is a plain member is left on the next start
  const id = s.app.store.nid(), adm = await s.user('Other Admin');
  await q("INSERT INTO workspaces(id, kind, name, owner_id) VALUES ($1, 'business', 'Extra', $2)", [id, adm.id]);
  await q("INSERT INTO workspace_members(workspace_id, user_id, role) VALUES ($1,$2,'admin'), ($1,$3,'project_manager')", [id, adm.id, owner.id]);
  await s.app.ops.testbed.seed();
  assert.equal(await mem(), 1);
  // last Admin of another organization: kept, reported
  const id2 = s.app.store.nid();
  await q("INSERT INTO workspaces(id, kind, name, owner_id) VALUES ($1, 'business', 'Mine', $2)", [id2, owner.id]);
  await q("INSERT INTO workspace_members(workspace_id, user_id, role) VALUES ($1,$2,'admin')", [id2, owner.id]);
  const r = await s.app.ops.testbed.seed();
  assert.deepEqual(r.kept_other_orgs, [id2]);
  await q('DELETE FROM workspaces WHERE id = $1', [id2]);
});
test('nobody can create, convert, be invited to or accept a second organization', async () => {
  const a = await s.user('Solo Admin');
  const made = await s.call('POST', '/api/orgs', { name: 'Solo Org' }, a.token); assert.equal(made.status, 200);
  assert.equal((await s.call('POST', '/api/orgs', { name: 'Again' }, a.token)).status, 409);
  assert.equal((await s.call('POST', '/api/orgs/convert', { name: 'Again' }, a.token)).status, 409);
  const testAdmin = (await s.call('POST', '/api/auth/login', { email: 'orgadmin@test.test', password: '123456' })).data;
  const wid = (await org())[0].id;
  // inviting someone who already belongs to Solo Org is refused
  const inv = await s.call('POST', `/api/orgs/${wid}/invites`, { email: a.email, role: 'project_manager' }, testAdmin.token);
  assert.equal(inv.status, 409); assert.match(inv.data.error || inv.data.message || '', /another organization/);
  // an invitation sent before the person joined elsewhere cannot be accepted
  const b = await s.user('Late Joiner');
  const inv2 = await s.call('POST', `/api/orgs/${wid}/invites`, { email: b.email, role: 'viewer' }, testAdmin.token); assert.equal(inv2.status, 200);
  assert.equal((await s.call('POST', '/api/orgs', { name: 'Late Org' }, b.token)).status, 200);
  const acc = await s.call('POST', `/api/orgs/invites/${inv2.data.id}/accept`, {}, b.token); assert.equal(acc.status, 409);
});
test('seeding again changes nothing', async () => {
  const count = async () => [(await q('SELECT count(*) AS n FROM users')).rows[0].n, (await q('SELECT count(*) AS n FROM workspace_members')).rows[0].n, (await q('SELECT count(*) AS n FROM workspaces')).rows[0].n];
  const a = await count(); await s.app.ops.testbed.seed(); assert.deepEqual(await count(), a);
});
test('the role switcher is gone', async () => {
  assert.equal((await s.call('GET', '/api/testbed', null, owner.token)).status, 404);
  assert.equal((await s.call('POST', '/api/testbed/switch', { role: 'admin' }, owner.token)).status, 404);
});
