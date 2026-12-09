'use strict';
// The Agents page, phase 0: the built in helpers are listed in one place and are view only. Nothing that exists today changes.
const { test, before, after } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const path = require('path');
const vm = require('vm');
const { start } = require('./helpers');
const agents = require('../server/agents');

let s;
before(async () => { delete process.env.ANTHROPIC_API_KEY; s = await start(); });
after(() => s.close());
const PUB = path.join(__dirname, '..', 'public');
const read = (f) => fs.readFileSync(path.join(PUB, f), 'utf8');

test('the list has the four built in agents and every one is view only', async () => {
  const u = await s.user('Agents');
  const r = await s.call('GET', '/api/agents', null, u.token);
  assert.equal(r.status, 200);
  assert.deepEqual(r.data.agents.map((a) => a.key), ['thinking', 'documents', 'meetings', 'watcher']);
  for (const a of r.data.agents) {
    assert.equal(a.builtin, true); assert.equal(a.core, true); assert.equal(a.view_only, true);
    assert.ok(a.link.startsWith('#/')); assert.ok(a.works_in.length > 0); assert.ok(['notify', 'suggest', 'approve', 'auto'].includes(a.mode));
  }
});

test('ready follows what the agent needs, so no key means the AI agents need setup', async () => {
  const u = await s.user('Ready');
  const r = await s.call('GET', '/api/agents', null, u.token);
  const by = Object.fromEntries(r.data.agents.map((a) => [a.key, a]));
  assert.equal(by.thinking.ready, false); assert.equal(by.documents.ready, false); assert.equal(by.meetings.ready, false); assert.equal(by.watcher.ready, false);
  assert.equal(agents.listFor({ claude: true, jira: false, outlook: false }).find((a) => a.key === 'thinking').ready, true);
  assert.equal(agents.listFor({ claude: false, jira: true, outlook: false }).find((a) => a.key === 'watcher').ready, true);
  assert.equal(agents.listFor({ claude: false, jira: false, outlook: true }).find((a) => a.key === 'watcher').ready, true);
});

test('the server refuses every change to a built in agent', async () => {
  const u = await s.user('Locked');
  for (const a of agents.BUILTIN) {
    for (const [m, p] of [['PUT', `/api/agents/${a.id}`], ['PATCH', `/api/agents/${a.id}`], ['DELETE', `/api/agents/${a.id}`], ['POST', `/api/agents/${a.id}/pause`], ['POST', `/api/agents/${a.id}/run`]]) {
      const r = await s.call(m, p, { name: 'x' }, u.token);
      assert.equal(r.status, 403, `${m} ${p}`);
      assert.match(r.data.error, /view only/);
    }
  }
  const still = await s.call('GET', '/api/agents', null, u.token);
  assert.equal(still.data.agents.length, 4);
});

test('an unknown agent is not found and an empty definition is refused', async () => {
  const u = await s.user('Unknown');
  assert.equal((await s.call('DELETE', '/api/agents/nope', {}, u.token)).status, 404);
  assert.equal((await s.call('PUT', '/api/agents/nope', {}, u.token)).status, 404);
  assert.equal((await s.call('POST', '/api/agents', { name: 'mine' }, u.token)).status, 400, 'creating needs a real definition');
});

test('signing in is required', async () => {
  assert.equal((await s.call('GET', '/api/agents')).status, 401);
  assert.equal((await s.call('DELETE', '/api/agents/builtin:thinking', {})).status, 401);
});

test('the features the agents stand for are untouched', async () => {
  const u = await s.user('Same');
  const p = await s.project(u.token, 'Plan');
  for (const url of ['/api/me', '/api/connections', '/api/notifications', '/api/projects', `/api/projects/${p.id}/meetings`, `/api/projects/${p.id}/documents`, '/api/chat']) {
    const r = await s.call('GET', url, null, u.token);
    assert.equal(r.status, 200, url);
  }
});

test('the screen is wired in: script, style, route, menu entry and icons', () => {
  const html = read('app.html');
  assert.match(html, /href="agents\.css"/); assert.match(html, /src="app_agents\.js"/);
  const app = read('app.js');
  assert.match(app, /parts\[0\] === 'agents'/); assert.match(app, /href="#\/agents"/); assert.match(app, /\n    agent: '/); assert.match(app, /\n    lock: '/);
  assert.ok(html.indexOf('app_agents.js') > html.indexOf('app_notifications.js'));
});

test('every agent text exists in English and Arabic and follows the house punctuation', () => {
  const PM = { I18N: { en: {}, ar: {} }, views: {}, esc: (x) => x, t: (k) => k, icon: () => '', state: {} };
  const ctx = { window: { PM }, document: {}, location: {} };
  vm.runInNewContext(read('i18n_lazy.js'), ctx);
  vm.runInNewContext(read('app_agents.js'), ctx);
  const en = Object.keys(PM.I18N.en).sort(), ar = Object.keys(PM.I18N.ar).sort();
  assert.deepEqual(en, ar, 'same keys in both languages');
  for (const a of agents.BUILTIN) {
    for (const k of [`ag_${a.key}_name`, `ag_${a.key}_short`, `ag_${a.key}_d1`, `ag_${a.key}_d2`, `ag_${a.key}_d3`, `ag_out_${a.output}`, `ag_mode_${a.mode}`, ...a.works_in.map((w) => `ag_wk_${w}`), ...a.needs.map((n) => `ag_need_${n}`)]) assert.ok(PM.I18N.en[k] && PM.I18N.ar[k], k);
  }
  for (const [k, v] of [...Object.entries(PM.I18N.en), ...Object.entries(PM.I18N.ar)]) {
    assert.ok(!/;/.test(v), `no semicolon in ${k}`);
    assert.ok(!/ [-–—] /.test(v) && !/[–—]/.test(v), `no dash in ${k}`);
  }
  assert.equal(typeof PM.views.agents, 'function');
});

test('the style uses tokens only', () => {
  const css = read('agents.css');
  assert.ok(!/#[0-9a-f]{3,8}\b/i.test(css), 'no hex colors');
  assert.ok(!/rgba?\(/i.test(css), 'no rgb colors');
  assert.ok(!/font-size:\s*\d/.test(css), 'font sizes are tokens');
});

test('the screen has the three tabs, the marketplace and the builder', () => {
  const js = read('app_agents.js');
  for (const need of ["'#/agents/market'", "'#/agents/setup'", 'marketTab', 'setupTab', 'builder(', 'runDialog', 'detailDialog', '/api/agents/market', '/api/agents/setup', '/install', '/publish', '/pause']) assert.ok(js.includes(need), need);
});
