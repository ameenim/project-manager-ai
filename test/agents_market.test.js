'use strict';
// The agent marketplace and Setup: build, edit, publish, find, use, pause, rate, remove, rules and the permission matrix, and a run
// that reads one project and writes findings. The model is scripted, so no test reaches the network.
const { test, before, after } = require('node:test');
const assert = require('node:assert/strict');
const { start } = require('./helpers');
const claude = require('../server/claude');

let s; const realCall = claude.callClaude; let aiCalls = [];
before(async () => {
  process.env.ANTHROPIC_API_KEY = 'test-key';
  claude.callClaude = async (p) => { aiCalls.push(p); return { text: 'Two tasks are late. Call the owners today.', usage: { input_tokens: 10, output_tokens: 10 } }; };
  s = await start();
});
after(async () => { claude.callClaude = realCall; delete process.env.ANTHROPIC_API_KEY; await s.close(); });

const GOOD = { title: 'Late task chaser', description: 'Finds late tasks', group: 'planning', spec: { instructions: 'Find the late tasks and suggest who to call about each one.', mode: 'suggest', focus: ['schedule'] } };
const mk = async (tok, over = {}) => { const r = await s.call('POST', '/api/agents', { ...GOOD, ...over }, tok); assert.equal(r.status, 200, JSON.stringify(r.data)); return r.data.agent; };

test('building: a good agent is saved as a draft and added to my agents, a bad one is refused in plain words', async () => {
  const u = await s.user('Builder');
  const a = await mk(u.token);
  assert.equal(a.status, 'draft'); assert.equal(a.mine, true); assert.equal(a.installed, true); assert.deepEqual(a.spec.triggers, ['manual']);
  const list = await s.call('GET', '/api/agents', null, u.token);
  assert.equal(list.data.available, true); assert.equal(list.data.custom.length, 1); assert.equal(list.data.agents.length, 4);
  for (const [over, re] of [[{ title: 'a' }, /name/], [{ group: 'nope' }, /helps with/], [{ spec: { instructions: 'short', mode: 'suggest', focus: ['risks'] } }, /20 characters/], [{ spec: { ...GOOD.spec, mode: 'turbo' } }, /how much/], [{ spec: { ...GOOD.spec, focus: [] } }, /at least one/]]) {
    const r = await s.call('POST', '/api/agents', { ...GOOD, ...over }, u.token);
    assert.equal(r.status, 400); assert.match(r.data.error, re);
  }
});

test('starter agents in the marketplace become my own editable copy', async () => {
  const u = await s.user('Starter');
  const r = await s.call('POST', '/api/agents', { template: 'status', title: 'Weekly status', description: 'Writes it' }, u.token);
  assert.equal(r.status, 200); assert.equal(r.data.agent.group, 'reporting'); assert.match(r.data.agent.spec.instructions, /weekly status/i);
  assert.equal((await s.call('POST', '/api/agents', { template: 'nope', title: 'x y z' }, u.token)).status, 400);
  const o = await s.call('GET', '/api/agents', null, u.token);
  assert.equal(o.data.templates.length, 6);
});

test('editing changes the draft only, publishing is what others run, and a new publish bumps the version', async () => {
  const au = await s.user('Author'), us = await s.user('Reader');
  const a = await mk(au.token, { title: 'Risk spotter', group: 'risks' });
  assert.equal((await s.call('GET', '/api/agents/market', null, us.token)).data.agents.length, 0, 'a draft is not in the marketplace');
  assert.equal((await s.call('GET', `/api/agents/${a.id}`, null, us.token)).status, 404, 'nobody else can open a draft');
  const pub = await s.call('POST', `/api/agents/${a.id}/publish`, {}, au.token);
  assert.equal(pub.data.agent.status, 'published'); assert.equal(pub.data.agent.version, 1);
  const use = await s.call('POST', `/api/agents/${a.id}/install`, {}, us.token);
  assert.equal(use.data.agent.installed, true); assert.equal(use.data.agent.installs, 2);
  await s.call('PUT', `/api/agents/${a.id}`, { spec: { ...GOOD.spec, instructions: 'A new draft instruction that is long enough.' } }, au.token);
  const mineNow = (await s.call('GET', '/api/agents/mine', null, au.token)).data.agents[0];
  assert.equal(mineNow.unpublished_changes, true); assert.match(mineNow.spec.instructions, /new draft/);
  const seen = (await s.call('GET', `/api/agents/${a.id}`, null, us.token)).data.agent;
  assert.match(seen.spec.instructions, /late tasks/, 'the reader still runs the published version');
  const again = await s.call('POST', `/api/agents/${a.id}/publish`, {}, au.token);
  assert.equal(again.data.agent.version, 2); assert.equal(again.data.agent.unpublished_changes, false);
  assert.equal((await s.call('PUT', `/api/agents/${a.id}`, { title: 'Stolen' }, us.token)).status, 404, 'only the author edits');
  assert.equal((await s.call('POST', `/api/agents/${a.id}/publish`, {}, us.token)).status, 404);
});

test('the marketplace searches, filters and sorts, and shows what I already use', async () => {
  const au = await s.user('Seller'), us = await s.user('Buyer');
  const a = await mk(au.token, { title: 'Zebra payment watcher', group: 'money', description: 'Watches milestones' });
  const b = await mk(au.token, { title: 'Apple review helper', group: 'documents' });
  for (const x of [a, b]) await s.call('POST', `/api/agents/${x.id}/publish`, {}, au.token);
  const get = (qs) => s.call('GET', '/api/agents/market' + qs, null, us.token);
  assert.equal((await get('?q=zebra')).data.agents.length, 1);
  assert.equal((await get('?q=milestones')).data.agents[0].title, 'Zebra payment watcher');
  assert.equal((await get('?group=documents')).data.agents.every((x) => x.group === 'documents'), true);
  assert.equal((await get('?sort=name')).data.agents[0].title, 'Apple review helper');
  assert.equal((await get('?q=100%25')).data.agents.length, 0, 'a percent sign is searched as text');
  await s.call('POST', `/api/agents/${a.id}/install`, {}, us.token);
  assert.deepEqual((await get('?source=added')).data.agents.map((x) => x.title), ['Zebra payment watcher']);
  assert.equal((await get('?source=mine')).data.agents.length, 0);
});

test('pause, resume and remove: my copy goes away and the author keeps theirs', async () => {
  const au = await s.user('Maker'), us = await s.user('User');
  const a = await mk(au.token); await s.call('POST', `/api/agents/${a.id}/publish`, {}, au.token);
  await s.call('POST', `/api/agents/${a.id}/install`, {}, us.token);
  assert.equal((await s.call('POST', `/api/agents/${a.id}/pause`, { paused: true }, us.token)).data.agent.paused, true);
  assert.equal((await s.call('GET', `/api/agents`, null, au.token)).data.custom[0].paused, false, 'pausing is per person');
  assert.equal((await s.call('POST', `/api/agents/${a.id}/pause`, { paused: false }, us.token)).data.agent.paused, false);
  assert.equal((await s.call('DELETE', `/api/agents/${a.id}/install`, null, us.token)).status, 200);
  assert.equal((await s.call('GET', `/api/agents`, null, us.token)).data.custom.length, 0);
  assert.equal((await s.call('DELETE', `/api/agents/${a.id}/install`, null, au.token)).status, 400, 'an author deletes instead');
  await s.call('POST', `/api/agents/${a.id}/install`, {}, us.token);
  const del = await s.call('DELETE', `/api/agents/${a.id}`, null, au.token);
  assert.equal(del.status, 409); assert.match(del.data.error, /Unpublish/);
  assert.equal((await s.call('POST', `/api/agents/${a.id}/unpublish`, {}, au.token)).data.agent.status, 'unpublished');
  assert.equal((await s.call('GET', `/api/agents`, null, us.token)).data.custom.length, 1, 'it keeps working for the people who added it');
  const lone = await mk(au.token, { title: 'Lonely agent' });
  assert.equal((await s.call('DELETE', `/api/agents/${lone.id}`, null, au.token)).status, 200);
  assert.equal((await s.call('GET', `/api/agents/${lone.id}`, null, au.token)).status, 404);
});

test('ratings: only people who use an agent rate it, one each, never the author', async () => {
  const au = await s.user('Rated'), a1 = await s.user('R1'), a2 = await s.user('R2'), out = await s.user('Out');
  const a = await mk(au.token); await s.call('POST', `/api/agents/${a.id}/publish`, {}, au.token);
  assert.equal((await s.call('PUT', `/api/agents/${a.id}/rating`, { stars: 5 }, au.token)).status, 403);
  assert.equal((await s.call('PUT', `/api/agents/${a.id}/rating`, { stars: 5 }, out.token)).status, 403, 'use it first');
  for (const u of [a1, a2]) await s.call('POST', `/api/agents/${a.id}/install`, {}, u.token);
  assert.equal((await s.call('PUT', `/api/agents/${a.id}/rating`, { stars: 6 }, a1.token)).status, 400);
  assert.equal((await s.call('PUT', `/api/agents/${a.id}/rating`, { stars: 5, comment: 'x'.repeat(300) }, a1.token)).status, 400);
  await s.call('PUT', `/api/agents/${a.id}/rating`, { stars: 5, comment: 'Helpful' }, a1.token);
  const r2 = await s.call('PUT', `/api/agents/${a.id}/rating`, { stars: 3 }, a2.token);
  assert.equal(r2.data.agent.rating_count, 2); assert.equal(r2.data.agent.rating, 4);
  await s.call('PUT', `/api/agents/${a.id}/rating`, { stars: 1 }, a2.token);
  assert.equal((await s.call('GET', `/api/agents/${a.id}`, null, a1.token)).data.agent.rating_count, 2, 'a changed rating is not counted twice');
  const full = await s.call('GET', `/api/agents/${a.id}`, null, a1.token);
  assert.equal(full.data.reviews.length, 2); assert.equal(full.data.reviews.find((x) => x.mine).comment, 'Helpful');
  assert.equal((await s.call('DELETE', `/api/agents/${a.id}/rating`, null, a1.token)).data.agent.rating_count, 1);
});

test('Setup: safe defaults, validation, and the matrix can only be as free as the ceiling allows', async () => {
  const u = await s.user('Setup');
  const d = (await s.call('GET', '/api/agents/setup', null, u.token)).data.setup;
  assert.equal(d.rules.kill_switch, false); assert.equal(d.rules.ceiling, 'approve'); assert.equal(d.matrix.payments, 'never'); assert.equal(d.matrix.change_schedule, 'ask');
  const put = (body) => s.call('PUT', '/api/agents/setup', body, u.token);
  assert.equal((await put({ rules: { ceiling: 'turbo' } })).status, 400);
  assert.equal((await put({ rules: { daily_runs: 0 } })).status, 400);
  assert.equal((await put({ matrix: { add_risks: 'maybe' } })).status, 400);
  const low = await put({ rules: { ceiling: 'approve' }, matrix: { add_risks: 'act', payments: 'act' } });
  assert.equal(low.data.setup.matrix.add_risks, 'ask', 'act needs the auto ceiling'); assert.equal(low.data.setup.matrix.payments, 'ask', 'a person is always in the loop for money');
  const hi = await put({ rules: { ceiling: 'auto' }, matrix: { add_risks: 'act', payments: 'act', send_updates: 'act', update_progress: 'never' } });
  assert.equal(hi.data.setup.matrix.add_risks, 'act'); assert.notEqual(hi.data.setup.matrix.payments, 'act', 'money always needs a person'); assert.notEqual(hi.data.setup.matrix.send_updates, 'act'); assert.equal(hi.data.setup.matrix.update_progress, 'never');
  const quiet = await put({ rules: { ceiling: 'notify' }, matrix: { add_risks: 'ask' } });
  assert.equal(quiet.data.setup.matrix.add_risks, 'never', 'notify only means nothing may be changed');
  assert.equal((await s.call('GET', '/api/agents/setup', null, u.token)).data.setup.rules.ceiling, 'notify', 'it is saved');
});

test('the rules limit agents: the ceiling caps the mode and the kill switch stops runs', async () => {
  const u = await s.user('Rules');
  await s.call('PUT', '/api/agents/setup', { rules: { ceiling: 'suggest' } }, u.token);
  const tooFree = await s.call('POST', '/api/agents', { ...GOOD, spec: { ...GOOD.spec, mode: 'auto' } }, u.token);
  assert.equal(tooFree.status, 400); assert.match(tooFree.data.error, /Setup/);
  const a = await mk(u.token); const p = await s.project(u.token, 'Alpha');
  await s.call('PUT', '/api/agents/setup', { rules: { ceiling: 'suggest', kill_switch: true } }, u.token);
  const stopped = await s.call('POST', `/api/agents/${a.id}/run`, { project_id: p.id }, u.token);
  assert.equal(stopped.status, 409); assert.match(stopped.data.error, /switched off/);
});

test('a run reads one project the person can open, writes findings, and changes nothing', async () => {
  const u = await s.user('Runner'), other = await s.user('Other');
  const p = await s.project(u.token, 'Beta'); const hidden = await s.project(other.token, 'Hidden');
  await s.call('POST', `/api/projects/${p.id}/tasks`, { name: 'Old task', duration: 2, start: '2020-01-06' }, u.token);
  const before = JSON.stringify((await s.call('GET', `/api/projects/${p.id}`, null, u.token)).data);
  const a = await mk(u.token); aiCalls = [];
  const r = await s.call('POST', `/api/agents/${a.id}/run`, { project_id: p.id }, u.token);
  assert.equal(r.status, 200); assert.equal(r.data.run.status, 'done'); assert.match(r.data.run.result, /late/);
  assert.match(aiCalls[0].user, /Old task/); assert.match(aiCalls[0].system, /cannot change anything/); assert.match(aiCalls[0].system, /Late task chaser/);
  assert.equal(JSON.stringify((await s.call('GET', `/api/projects/${p.id}`, null, u.token)).data), before, 'the project is unchanged');
  assert.equal((await s.call('GET', `/api/agents/${a.id}/runs`, null, u.token)).data.runs.length, 1);
  assert.equal((await s.call('POST', `/api/agents/${a.id}/run`, { project_id: hidden.id }, u.token)).status, 404, 'a project the person cannot open');
  assert.equal((await s.call('POST', `/api/agents/${a.id}/run`, { project_id: 999999 }, u.token)).status, 404);
  await s.call('POST', `/api/agents/${a.id}/pause`, { paused: true }, u.token);
  assert.equal((await s.call('POST', `/api/agents/${a.id}/run`, { project_id: p.id }, u.token)).status, 409);
  assert.equal((await s.call('POST', `/api/agents/${a.id}/run`, { project_id: p.id }, other.token)).status, 404, 'not mine');
});

test('a failed model call is recorded as failed, and the daily limit is enforced', async () => {
  const u = await s.user('Limit'); const p = await s.project(u.token, 'Gamma'); const a = await mk(u.token);
  claude.callClaude = async () => { throw new Error('boom'); };
  const f = await s.call('POST', `/api/agents/${a.id}/run`, { project_id: p.id }, u.token);
  assert.equal(f.data.run.status, 'failed'); assert.doesNotMatch(f.data.run.result, /boom/);
  claude.callClaude = async () => ({ text: 'ok', usage: {} });
  await s.call('PUT', '/api/agents/setup', { rules: { daily_runs: 2 } }, u.token);
  await s.call('POST', `/api/agents/${a.id}/run`, { project_id: p.id }, u.token);
  const over = await s.call('POST', `/api/agents/${a.id}/run`, { project_id: p.id }, u.token);
  assert.equal(over.status, 429); assert.match(over.data.error, /limit of 2/);
});

test('without an AI key a run says so, and built in agents are still locked', async () => {
  const u = await s.user('NoKey'); const p = await s.project(u.token, 'Delta'); const a = await mk(u.token);
  const key = process.env.ANTHROPIC_API_KEY; delete process.env.ANTHROPIC_API_KEY;
  const r = await s.call('POST', `/api/agents/${a.id}/run`, { project_id: p.id }, u.token);
  process.env.ANTHROPIC_API_KEY = key;
  assert.equal(r.status, 503);
  assert.equal((await s.call('DELETE', '/api/agents/builtin:thinking', null, u.token)).status, 403);
});

test('signing in is required for every agent route', async () => {
  for (const [m, p] of [['GET', '/api/agents/market'], ['GET', '/api/agents/mine'], ['GET', '/api/agents/setup'], ['PUT', '/api/agents/setup'], ['POST', '/api/agents'], ['POST', '/api/agents/1/run']]) assert.equal((await s.call(m, p, m === 'GET' ? null : {})).status, 401, `${m} ${p}`);
});
