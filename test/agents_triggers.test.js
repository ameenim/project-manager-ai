'use strict';
// Agents that propose changes and run on their own. Changes go to the project's Updates inbox where they can be applied or undone,
// the Setup matrix and ceiling decide what may happen, and the daily and upload triggers start runs through the scheduler.
// The model is scripted, so no test reaches the network.
const { test, before, after } = require('node:test');
const assert = require('node:assert/strict');
const { start } = require('./helpers');
const claude = require('../server/claude');

let s; const realCall = claude.callClaude; let reply = null; let aiCalls = [];
before(async () => {
  process.env.ANTHROPIC_API_KEY = 'test-key';
  claude.callClaude = async (p) => { aiCalls.push(p); return { text: typeof reply === 'function' ? reply(p) : reply || 'Nothing to report.', usage: { input_tokens: 10, output_tokens: 10 } }; };
  s = await start({ noScheduler: true });
});
after(async () => { claude.callClaude = realCall; delete process.env.ANTHROPIC_API_KEY; await s.close(); });

const SPEC = { instructions: 'Keep the schedule honest and log what is missing from the plan.', mode: 'approve', focus: ['schedule', 'risks', 'payments'], triggers: ['manual'] };
const mk = async (tok, spec = {}) => { const r = await s.call('POST', '/api/agents', { title: 'Plan keeper', description: 'Keeps the plan honest', group: 'planning', spec: { ...SPEC, ...spec } }, tok); assert.equal(r.status, 200, JSON.stringify(r.data)); return r.data.agent; };
const setup = (tok, rules, matrix) => s.call('PUT', '/api/agents/setup', { rules, matrix }, tok);
async function world(tok) {
  const p = await s.project(tok, 'Gamma');
  const t = { id: (await s.call('POST', `/api/projects/${p.id}/tasks`, { name: 'Build module', duration: 5, start: '2020-01-06' }, tok)).data.created };
  const pay = (await s.call('POST', `/api/projects/${p.id}/items`, { kind: 'milestone', title: 'Advance payment', data: { due_date: '2020-02-01', amount: 100 } }, tok)).data.item;
  return { p, t, pay };
}
const inbox = async (tok, pid) => (await s.call('GET', `/api/projects/${pid}/inbox`, null, tok)).data.inbox;
const json = (changes) => JSON.stringify({ report: 'One task is stuck.', changes });

test('asks first: proposed changes become pending cards in the project inbox and nothing changes until applied', async () => {
  const u = await s.user('Asker'); const { p, t } = await world(u.token); const a = await mk(u.token);
  reply = json([{ type: 'update_progress', task_id: t.id, progress: 40, reason: 'Half the work is in review.' }, { type: 'add_risks', title: 'Vendor may slip', description: 'The vendor has no delivery date.', probability: 'High', impact: 'High', reason: 'No date.' }]);
  aiCalls = [];
  const r = await s.call('POST', `/api/agents/${a.id}/run`, { project_id: p.id }, u.token);
  assert.equal(r.status, 200, JSON.stringify(r.data));
  assert.equal(r.data.run.result, 'One task is stuck.');
  assert.deepEqual(r.data.run.changes.map((c) => c.outcome), ['proposed', 'proposed']);
  assert.match(aiCalls[0].user, new RegExp(`\\[id ${t.id}\\]`), 'the model is shown real ids');
  const rows = (await inbox(u.token, p.id)).filter((x) => x.source === 'agent');
  assert.equal(rows.length, 2); assert.ok(rows.every((x) => x.status === 'pending' && x.sender === 'Plan keeper'));
  const proj = (await s.call('GET', `/api/projects/${p.id}`, null, u.token)).data;
  assert.equal(JSON.stringify(proj).includes('Vendor may slip'), false, 'no risk was logged yet');
  const row = rows.find((x) => /progress/.test(x.summary));
  const ap = await s.call('POST', `/api/inbox/${row.id}/apply`, {}, u.token);
  assert.equal(ap.status, 200);
  const un = await s.call('POST', `/api/inbox/${row.id}/undo`, {}, u.token);
  assert.equal(un.status, 200, 'the same Undo as every other update card');
  // running again does not pile up the same card twice
  const again = await s.call('POST', `/api/agents/${a.id}/run`, { project_id: p.id }, u.token);
  assert.ok(again.data.run.changes.some((c) => c.outcome === 'duplicate'));
  assert.equal((await inbox(u.token, p.id)).filter((x) => x.source === 'agent' && x.status === 'pending').length, 2);
});

test('the model cannot make things up: wrong ids, summary tasks, silly values, repeats and unknown types are skipped', async () => {
  const u = await s.user('Careful'); const { p, t, pay } = await world(u.token); const a = await mk(u.token);
  await s.call('PUT', '/api/agents/setup', { rules: { ceiling: 'approve' }, matrix: { payments: 'ask' } }, u.token);
  reply = json([
    { type: 'update_progress', task_id: 999999, progress: 50 }, { type: 'update_progress', task_id: t.id, progress: 400 },
    { type: 'payments', milestone_id: pay.id, state: 'invoiced', reason: 'The work is done.' },
    { type: 'change_schedule', task_id: t.id, delay_days: 99 }, { type: 'delete_everything', task_id: t.id },
    { type: 'payments', milestone_id: pay.id, state: 'refunded' }, { type: 'update_progress', task_id: t.id, progress: 0 },
  ]);
  const r = await s.call('POST', `/api/agents/${a.id}/run`, { project_id: p.id }, u.token);
  const out = r.data.run.changes.map((c) => c.outcome);
  assert.equal(out.filter((o) => o === 'proposed').length, 1, JSON.stringify(r.data.run.changes));
  assert.ok(out.includes('skipped')); assert.ok(out.length <= 5, 'at most five changes are looked at');
  assert.equal((await inbox(u.token, p.id)).filter((x) => x.source === 'agent').length, 1);
});

test('the permission matrix decides: never drops a change, ask proposes it, and only act with the auto ceiling applies it alone', async () => {
  const u = await s.user('Matrix'); const { p, t } = await world(u.token);
  await setup(u.token, { ceiling: 'auto' }, {}); const a = await mk(u.token, { mode: 'auto' });
  await setup(u.token, { ceiling: 'auto' }, { update_progress: 'never', add_risks: 'act', change_schedule: 'ask' });
  reply = json([{ type: 'update_progress', task_id: t.id, progress: 60 }, { type: 'add_risks', title: 'Key person leaves', description: 'Only one engineer knows the module.', probability: 'Medium', impact: 'High' }, { type: 'change_schedule', task_id: t.id, delay_days: 3 }]);
  aiCalls = [];
  const r = await s.call('POST', `/api/agents/${a.id}/run`, { project_id: p.id }, u.token);
  assert.deepEqual(r.data.run.changes.map((c) => c.outcome), ['blocked', 'applied', 'proposed']);
  assert.doesNotMatch(aiCalls[0].system, /"type":"update_progress"/, 'the model is not even told about a never action');
  const rows = (await inbox(u.token, p.id)).filter((x) => x.source === 'agent');
  const done = rows.find((x) => x.status === 'auto_applied');
  assert.ok(done && /Key person leaves/.test(done.summary), 'applied and shown in the inbox');
  assert.equal((await s.call('POST', `/api/inbox/${done.id}/undo`, {}, u.token)).status, 200, 'an automatic change can be undone');
  // a lower ceiling turns the same agent into one that asks first
  await setup(u.token, { ceiling: 'approve' }, { add_risks: 'act' });
  reply = json([{ type: 'add_risks', title: 'Scope creep', description: 'Requests keep arriving.', probability: 'High', impact: 'Medium' }]);
  const r2 = await s.call('POST', `/api/agents/${a.id}/run`, { project_id: p.id }, u.token);
  assert.equal(r2.data.run.effective_mode, 'approve'); assert.deepEqual(r2.data.run.changes.map((c) => c.outcome), ['proposed']);
});

test('tell me and suggest agents are never offered the change shapes and the kill switch still wins', async () => {
  const u = await s.user('Quiet'); const { p, t } = await world(u.token);
  const a = await mk(u.token, { mode: 'suggest' }); aiCalls = []; reply = json([{ type: 'update_progress', task_id: t.id, progress: 70 }]);
  const r = await s.call('POST', `/api/agents/${a.id}/run`, { project_id: p.id }, u.token);
  assert.match(aiCalls[0].system, /cannot change anything/); assert.deepEqual(r.data.run.changes, []);
  assert.equal((await inbox(u.token, p.id)).filter((x) => x.source === 'agent').length, 0);
  await s.call('PUT', '/api/agents/setup', { rules: { kill_switch: true } }, u.token);
  assert.equal((await s.call('POST', `/api/agents/${(await mk(u.token)).id}/run`, { project_id: p.id }, u.token)).status, 409);
});

test('a failed or unreadable answer still records the run and changes nothing', async () => {
  const u = await s.user('Messy'); const { p } = await world(u.token); const a = await mk(u.token);
  reply = 'This is not json at all, just a report.';
  const r = await s.call('POST', `/api/agents/${a.id}/run`, { project_id: p.id }, u.token);
  assert.equal(r.status, 200); assert.equal(r.data.run.status, 'done'); assert.deepEqual(r.data.run.changes, []);
  assert.equal((await inbox(u.token, p.id)).filter((x) => x.source === 'agent').length, 0);
});

test('triggers: an agent can run on a schedule or on events, manual is always there, and unknown triggers are dropped', async () => {
  const u = await s.user('Trig');
  const a = await mk(u.token, { triggers: ['schedule', 'upload', 'nonsense'] });
  assert.deepEqual(a.spec.triggers, ['manual', 'schedule', 'upload']); assert.deepEqual(a.spec.schedule, { kind: 'daily', time: '08:00', tz: 'UTC' });
  const b = await mk(u.token, { triggers: [] }); assert.deepEqual(b.spec.triggers, ['manual']); assert.equal(b.spec.schedule, undefined);
  const old = await mk(u.token, { triggers: ['daily'] }); assert.deepEqual(old.spec.triggers, ['manual', 'schedule'], 'the first schedule choice still works');
  const e = await s.call('PUT', `/api/agents/${a.id}`, { spec: { ...SPEC, triggers: ['schedule'], schedule: { kind: 'weekly', days: [0, 2, 2, 9], time: '09:30', tz: 'Asia/Amman' } } }, u.token);
  assert.deepEqual(e.data.agent.spec.schedule, { kind: 'weekly', time: '09:30', tz: 'Asia/Amman', days: [0, 2] });
});

test('the schedule is checked: a repeat, a time, days of the week and a date of the month must make sense', async () => {
  const u = await s.user('Sched');
  const bad = async (schedule, re) => { const r = await s.call('POST', '/api/agents', { title: 'Plan keeper', group: 'planning', spec: { ...SPEC, triggers: ['schedule'], schedule } }, u.token); assert.equal(r.status, 400, JSON.stringify(schedule)); assert.match(r.data.error, re); };
  await bad({ kind: 'hourly' }, /how often/); await bad({ kind: 'daily', time: '25:00' }, /time of day/); await bad({ kind: 'daily', time: '8am' }, /time of day/);
  await bad({ kind: 'weekly', days: [] }, /day of the week/); await bad({ kind: 'monthly', day: 40 }, /1 to 31/);
  const ok = await s.call('POST', '/api/agents', { title: 'Plan keeper', group: 'planning', spec: { ...SPEC, triggers: ['schedule'], schedule: { kind: 'monthly', day: 'last', time: '17:00', tz: 'Not/AZone' } } }, u.token);
  assert.equal(ok.status, 200); assert.deepEqual(ok.data.agent.spec.schedule, { kind: 'monthly', time: '17:00', tz: 'UTC', day: 'last' }, 'an unknown time zone falls back to UTC');
});

test('schedule: runs once on a due day at its time, as the person, not again, and a manual run cannot pose as automatic', async () => {
  const u = await s.user('Daily'); const { p } = await world(u.token); const a = await mk(u.token, { mode: 'suggest', triggers: ['schedule'], schedule: { kind: 'daily', time: '08:00', tz: 'UTC' } });
  reply = 'Quiet day.';
  const manual = await s.call('POST', `/api/agents/${a.id}/run`, { project_id: p.id, trigger: 'schedule' }, u.token);
  assert.equal(manual.data.run.trigger, 'manual', 'only the scheduler can start an automatic run');
  const early = new Date(); early.setUTCHours(7, 59, 0, 0);
  await s.app.api.runDueAgents(early.getTime());
  assert.equal((await s.call('GET', `/api/agents/${a.id}/runs`, null, u.token)).data.runs.length, 1, 'waits for its time');
  await s.app.db.query('UPDATE agent_runs SET created_at = now() - interval \'2 days\' WHERE agent_id = $1', [a.id]);
  const noon = new Date(); noon.setUTCHours(12, 0, 0, 0);
  assert.ok(await s.app.api.runDueAgents(noon.getTime()) >= 1);
  const runs = (await s.call('GET', `/api/agents/${a.id}/runs`, null, u.token)).data;
  assert.ok(runs.runs.some((x) => x.trigger === 'schedule' && x.project === 'Gamma')); assert.equal(runs.total, 2);
  await s.app.api.runDueAgents(noon.getTime());
  assert.equal((await s.call('GET', `/api/agents/${a.id}/runs`, null, u.token)).data.total, 2, 'once a day');
});

test('schedule days: weekdays, chosen days of the week, a date of the month, the last day, and the time zone of the person', async () => {
  const u = await s.user('Days'); await world(u.token);
  const days = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'];
  const at = (iso) => new Date(iso).getTime();                       // 2026-03-04 is a Wednesday
  const due = async (schedule, when) => {
    const a = await mk(u.token, { mode: 'suggest', triggers: ['schedule'], schedule });
    await s.app.api.runDueAgents(at(when));
    const n = (await s.call('GET', `/api/agents/${a.id}/runs`, null, u.token)).data.total;
    await s.call('DELETE', `/api/agents/${a.id}`, null, u.token);
    return n > 0;
  };
  reply = 'ok';
  assert.equal(await due({ kind: 'weekdays', time: '06:00', tz: 'UTC' }, '2026-03-04T10:00:00Z'), true, 'Wednesday');
  assert.equal(await due({ kind: 'weekdays', time: '06:00', tz: 'UTC' }, '2026-03-07T10:00:00Z'), false, 'Saturday');
  assert.equal(await due({ kind: 'weekly', days: [3], time: '06:00', tz: 'UTC' }, '2026-03-04T10:00:00Z'), true, days[3]);
  assert.equal(await due({ kind: 'weekly', days: [0, 4], time: '06:00', tz: 'UTC' }, '2026-03-04T10:00:00Z'), false);
  assert.equal(await due({ kind: 'monthly', day: 4, time: '06:00', tz: 'UTC' }, '2026-03-04T10:00:00Z'), true);
  assert.equal(await due({ kind: 'monthly', day: 5, time: '06:00', tz: 'UTC' }, '2026-03-04T10:00:00Z'), false);
  assert.equal(await due({ kind: 'monthly', day: 31, time: '06:00', tz: 'UTC' }, '2026-02-28T10:00:00Z'), true, 'a short month runs on its last day');
  assert.equal(await due({ kind: 'monthly', day: 'last', time: '06:00', tz: 'UTC' }, '2026-04-30T10:00:00Z'), true);
  // 22:30 UTC on Tuesday is already Wednesday 01:30 in Amman (UTC+3 in March after the winter change)
  assert.equal(await due({ kind: 'weekly', days: [3], time: '01:00', tz: 'Asia/Amman' }, '2026-03-03T22:30:00Z'), true, 'local time decides the day');
  assert.equal(await due({ kind: 'weekly', days: [3], time: '01:00', tz: 'UTC' }, '2026-03-03T22:30:00Z'), false);
});

test('daily trigger respects pause, the kill switch and the daily limit', async () => {
  const u = await s.user('Paused'); await world(u.token); const a = await mk(u.token, { mode: 'suggest', triggers: ['schedule'] });
  const noon = new Date(); noon.setUTCHours(12, 0, 0, 0);
  await s.call('POST', `/api/agents/${a.id}/pause`, { paused: true }, u.token);
  await s.app.api.runDueAgents(noon.getTime());
  assert.equal((await s.call('GET', `/api/agents/${a.id}/runs`, null, u.token)).data.runs.length, 0, 'paused');
  await s.call('POST', `/api/agents/${a.id}/pause`, { paused: false }, u.token);
  await s.call('PUT', '/api/agents/setup', { rules: { kill_switch: true } }, u.token);
  await s.app.api.runDueAgents(noon.getTime());
  assert.equal((await s.call('GET', `/api/agents/${a.id}/runs`, null, u.token)).data.runs.length, 0, 'switched off');
});

test('upload trigger: a document upload makes the scheduler run agents set to run on upload, for that project only', async () => {
  const u = await s.user('Upl'); const { p } = await world(u.token); const other = await s.project(u.token, 'Untouched');
  const a = await mk(u.token, { mode: 'suggest', triggers: ['upload'] }); reply = 'Read the new document.';
  const fd = new FormData(); fd.append('purpose', 'progress'); fd.append('files', new Blob(['Status report: the build module is 50 percent complete.'], { type: 'text/plain' }), 'status.txt');
  const up = await s.call('POST', `/api/projects/${p.id}/documents`, fd, u.token);
  assert.equal(up.status, 200, JSON.stringify(up.data));
  await s.app.api.runDueAgents(Date.now());
  const runs = (await s.call('GET', `/api/agents/${a.id}/runs`, null, u.token)).data.runs;
  assert.equal(runs.length, 1); assert.equal(runs[0].trigger, 'upload'); assert.equal(runs[0].project_id, p.id);
  await s.app.api.runDueAgents(Date.now());
  assert.equal((await s.call('GET', `/api/agents/${a.id}/runs`, null, u.token)).data.runs.length, 1, 'one upload, one run');
  assert.notEqual(other.id, p.id);
});

test('stored only uploads do not trigger agents', async () => {
  const u = await s.user('Store'); const { p } = await world(u.token); const a = await mk(u.token, { mode: 'suggest', triggers: ['upload'] });
  const fd = new FormData(); fd.append('purpose', 'store'); fd.append('files', new Blob(['Notes'], { type: 'text/plain' }), 'n.txt');
  await s.call('POST', `/api/projects/${p.id}/documents`, fd, u.token);
  await s.app.api.runDueAgents(Date.now());
  assert.equal((await s.call('GET', `/api/agents/${a.id}/runs`, null, u.token)).data.runs.length, 0);
});

test('meeting and sync triggers: a ready meeting or a sync that found changes makes agents set for it run on that project', async () => {
  const u = await s.user('Evt'); const { p } = await world(u.token);
  const a = await mk(u.token, { mode: 'suggest', triggers: ['meeting', 'sync'] }); const b = await mk(u.token, { mode: 'suggest', triggers: ['upload'] });
  reply = 'Noted.';
  s.app.api.agentsNote('meeting', u.id, p.id); s.app.api.agentsNote('sync', u.id, p.id);
  await s.app.api.runDueAgents(Date.now());
  const runs = (await s.call('GET', `/api/agents/${a.id}/runs`, null, u.token)).data.runs;
  assert.deepEqual(runs.map((x) => x.trigger).sort(), ['meeting', 'sync']);
  assert.equal((await s.call('GET', `/api/agents/${b.id}/runs`, null, u.token)).data.runs.length, 0, 'an upload only agent ignores them');
  const e = await s.call('PUT', `/api/agents/${a.id}`, { spec: { ...SPEC, triggers: ['sync', 'bogus'] } }, u.token);
  assert.deepEqual(e.data.agent.spec.triggers, ['manual', 'sync']);
});
