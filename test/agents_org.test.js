'use strict';
// Organization rules for agents: the Admin or PMO Director set limits, they can only make things stricter than a person's own
// rules, and a person who is not a manager cannot change them. The model is scripted, so no test reaches the network.
const { test, before, after } = require('node:test');
const assert = require('node:assert/strict');
const { start } = require('./helpers');
const claude = require('../server/claude');

let s, org, A, M, V; const realCall = claude.callClaude;
const J = (m, p, b, t) => s.call(m, p, b, t);
before(async () => {
  process.env.ANTHROPIC_API_KEY = 'test-key';
  claude.callClaude = async () => ({ text: 'Fine.', usage: {} });
  s = await start({ noScheduler: true });
  await s.app.ops.setConfig({ org_features: true }, null); await s.app.ops.config(true);
  A = await s.user('Admin'); M = await s.user('Member'); V = await s.user('Pmo');
  org = (await J('POST', '/api/orgs', { name: 'Acme' }, A.token)).data.id;
  await J('PUT', `/api/orgs/${org}/seats`, { seats: 5 }, A.token);
  for (const [u, role] of [[M, 'project_manager'], [V, 'pmo_director']]) {
    const em = (await s.app.db.query('SELECT email FROM users WHERE id = $1', [u.id])).rows[0].email;
    assert.equal((await J('POST', `/api/orgs/${org}/invites`, { email: em, role }, A.token)).status, 200);
    const iv = (await J('GET', '/api/orgs', null, u.token)).data.invites[0];
    assert.equal((await J('POST', `/api/orgs/invites/${iv.id}/accept`, {}, u.token)).status, 200);
  }
});
after(async () => { claude.callClaude = realCall; delete process.env.ANTHROPIC_API_KEY; await s.close(); });

const spec = { instructions: 'Keep the schedule honest and log what is missing from the plan.', mode: 'approve', focus: ['schedule'], triggers: ['manual'] };
const mk = (tok, over = {}) => J('POST', '/api/agents', { title: 'Plan keeper', group: 'planning', spec: { ...spec, ...over } }, tok);

test('only an Admin or PMO Director can set the rules, and everyone in the organization sees them', async () => {
  const mine = (await J('GET', '/api/agents/org', null, M.token)).data.orgs[0];
  assert.equal(mine.can_manage, false); assert.equal(mine.rules, null);
  assert.equal((await J('PUT', '/api/agents/org', { workspace_id: org, rules: { ceiling: 'suggest' } }, M.token)).status, 403);
  assert.equal((await J('PUT', '/api/agents/org', { workspace_id: org, rules: { ceiling: 'turbo' } }, A.token)).status, 400);
  assert.equal((await J('PUT', '/api/agents/org', { workspace_id: 999999, rules: {} }, A.token)).status, 404);
  const r = await J('PUT', '/api/agents/org', { workspace_id: org, rules: { ceiling: 'suggest', daily_runs: 3 }, matrix: { add_risks: 'never' } }, V.token);
  assert.equal(r.status, 200, JSON.stringify(r.data));
  const seen = (await J('GET', '/api/agents/org', null, M.token)).data.orgs[0];
  assert.equal(seen.rules.rules.ceiling, 'suggest'); assert.equal(seen.rules.rules.daily_runs, 3);
});

test('the stricter rule wins: the ceiling caps agents, the daily limit and per action levels follow, and a person cannot go freer', async () => {
  await J('PUT', `/api/agents/setup`, { rules: { ceiling: 'auto', daily_runs: 50 }, matrix: { add_risks: 'act', update_progress: 'ask' } }, M.token);
  const st = (await J('GET', '/api/agents/setup', null, M.token)).data.setup;
  assert.equal(st.rules.ceiling, 'auto', 'their own choice is kept');
  assert.equal(st.effective.rules.ceiling, 'suggest'); assert.equal(st.effective.rules.daily_runs, 3);
  assert.equal(st.effective.matrix.add_risks, 'never'); assert.deepEqual(st.limited_by, ['Acme']);
  const tooFree = await mk(M.token, { mode: 'approve' });
  assert.equal(tooFree.status, 400); assert.match(tooFree.data.error, /suggest/);
  assert.equal((await mk(M.token, { mode: 'suggest' })).status, 200);
});

test('the organization kill switch stops runs and clearing the rules gives the freedom back', async () => {
  const a = (await mk(M.token, { mode: 'suggest' })).data.agent; const p = await s.project(M.token, 'Delta');
  await J('PUT', '/api/agents/org', { workspace_id: org, rules: { kill_switch: true } }, A.token);
  const stopped = await J('POST', `/api/agents/${a.id}/run`, { project_id: p.id }, M.token);
  assert.equal(stopped.status, 409);
  const clear = await J('PUT', '/api/agents/org', { workspace_id: org, clear: true }, A.token); assert.equal(clear.status, 200);
  assert.equal((await J('GET', '/api/agents/org', null, M.token)).data.orgs[0].rules, null);
  assert.equal((await J('POST', `/api/agents/${a.id}/run`, { project_id: p.id }, M.token)).status, 200);
  assert.equal((await J('GET', '/api/agents/setup', null, M.token)).data.setup.effective.rules.ceiling, 'auto');
});

test('a person outside any organization is unaffected and cannot reach organization rules', async () => {
  const o = await s.user('Solo');
  assert.deepEqual((await J('GET', '/api/agents/org', null, o.token)).data.orgs, []);
  assert.equal((await J('PUT', '/api/agents/org', { workspace_id: org, rules: {} }, o.token)).status, 404);
  assert.deepEqual((await J('GET', '/api/agents/setup', null, o.token)).data.setup.limited_by, []);
});
