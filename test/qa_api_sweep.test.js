'use strict';
// QA API sweep (API-01 to API-09, SEC-01 to SEC-04): every route is called by every kind of user with valid ids, unknown ids and hostile bodies.
// A route may refuse, but it must never crash (5xx), never leak a stack trace or a file path, and never let an anonymous caller in.
const { test, before, after } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const path = require('path');
const { start } = require('./helpers');

process.env.SUPER_ADMIN_EMAILS = 'sweepboss@test.co';
process.env.API_RATE = '1000000'; // the sweep makes thousands of calls, the limiter is tested elsewhere
const SRC = path.join(__dirname, '..', 'server');
const PUBLIC_OK = [/^\/api\/auth\//, /^\/api\/public/, /^\/api\/config/, /^\/healthz/, /^\/api\/health/];
const SKIP = [/logout/, /\/password/, /account/, /delete-account/, /\/billing\/subscribe/, /\/convert$/, /\/scim-token/, /\/audio$/, /\/live\/audio$/];

let s, T = {}, ids = {}, routes = [];

function collect() {
  const out = [];
  for (const [file, prefix] of [['api.js', ''], ['widgets.js', ''], ['admin.js', '/api/admin'], ['admin_orgs.js', '/api/admin'], ['tickets.js', '/api/admin']]) {
    const src = fs.readFileSync(path.join(SRC, file), 'utf8');
    for (const m of src.matchAll(/on\('(GET|POST|PUT|DELETE|PATCH)', *'([^']+)'/g)) out.push({ method: m[1], pattern: prefix + m[2] });
  }
  const seen = new Set();
  return out.filter((r) => { const k = r.method + ' ' + r.pattern; if (seen.has(k)) return false; seen.add(k); return true; });
}
function fill(pattern, kind) {
  let i = 0;
  const order = kind === 'real' ? [ids.project, ids.item, ids.item] : ['999999999999', '0', '-5'];
  let p = pattern.replace(/\(\\\\d\+\)/g, () => order[Math.min(i++, order.length - 1)]);
  p = p.replace(/\(([^()|]+(\|[^()|]+)+)\)/g, (_, alts) => alts.split('|')[0]);
  p = p.replace(/\(\[a-z_\]\+\)/g, 'x').replace(/\(\.\*\)/g, 'x');
  return p;
}
const HOSTILE = [
  {}, null, '{"broken":',
  { name: '<script>alert(1)</script>', email: "' OR 1=1 --", id: '1; DROP TABLE users', role: { $ne: null }, value: 'x'.repeat(200000) },
  { name: '\u0000‮😀', start: 'not a date', duration: -99999999999, progress: 1e308, items: [null, [], {}], assignee: [[[]]] },
];
const LEAK = /(\n\s+at\s+[^\n]*\.js:\d+|node_modules|\/home\/claude|ReferenceError|TypeError:|SyntaxError|SequelizeDatabase|pg_catalog|syntax error at or near)/;

before(async () => {
  s = await start({ opsJobs: false });
  await s.app.ops.setConfig({ org_features: true }, null); await s.app.ops.config(true);
  process.env.SUPER_ADMIN_ALLOW_REGISTER = '1';
  const r = await s.call('POST', '/api/auth/register', { name: 'Ameen', email: 'ameenim@gmail.com', password: 'Pm-Test-4821' });
  const b = await s.call('POST', '/api/auth/register', { name: 'Sweep Boss', email: 'sweepboss@test.co', password: 'Pm-Test-4821' });
  delete process.env.SUPER_ADMIN_ALLOW_REGISTER;
  await s.app.ops.testbed.seed();
  for (const [k, [e, p]] of Object.entries({ PM: ['ameenim@gmail.com', 'Pm-Test-4821'], ADMIN: ['orgadmin@test.test', '123456'], PMO: ['orgpmo@test.test', '123456'], PROG: ['orgprogram@test.test', '123456'] })) T[k] = (await s.call('POST', '/api/auth/login', { email: e, password: p })).data.token;
  T.BOSS = b.data.token; T.OUT = (await s.user('Sweeper')).token;
  const p = await s.project(T.PM, 'Sweep project', 'The supplier shall deliver the portal by 2027-01-01.');
  ids.project = p.id;
  const t = await s.call('POST', `/api/projects/${p.id}/tasks`, { name: 'Sweep task', duration: 2 }, T.PM);
  ids.item = t.data.created;
  routes = collect();
});
after(() => s.close());

test('the sweep finds the whole API surface', () => { assert.ok(routes.length > 220, 'found ' + routes.length + ' routes'); });

test('anonymous callers are refused on every private route', async () => {
  const bad = [];
  for (const r of routes) {
    if (SKIP.some((x) => x.test(r.pattern)) || PUBLIC_OK.some((x) => x.test(fill(r.pattern, 'real')))) continue;
    const p = fill(r.pattern, 'real');
    if (!p.startsWith('/api/')) continue;
    const res = await s.call(r.method, p, r.method === 'GET' || r.method === 'DELETE' ? undefined : {});
    if (res.status !== 401 && res.status !== 404 && res.status !== 405) bad.push(`${r.method} ${p} -> ${res.status}`);
    if (res.status === 200) bad.push(`ANON 200 ${r.method} ${p}`);
  }
  assert.deepEqual(bad, [], 'anonymous access:\n' + bad.join('\n'));
});

test('no route crashes or leaks internals for any user with real ids, unknown ids or hostile bodies', async () => {
  const problems = []; let calls = 0, limited = 0;
  const who = ['PM', 'PMO', 'PROG', 'ADMIN', 'OUT', 'BOSS'];
  for (const r of routes) {
    if (SKIP.some((x) => x.test(r.pattern))) continue;
    if (r.method === 'DELETE') continue;
    for (const kind of ['real', 'unknown']) {
      const p = fill(r.pattern, kind);
      if (!p.startsWith('/api/')) continue;
      const bodies = r.method === 'GET' ? [undefined] : HOSTILE;
      for (const k of who) {
        if (kind === 'real' && k !== 'PM' && k !== 'PMO' && k !== 'BOSS' && r.method !== 'GET') continue;
        for (const body of bodies) {
          let res;
          try { res = await s.call(r.method, p + (r.method === 'GET' && kind === 'real' && k === 'PM' ? '?q=%27%22%3Cscript%3E&limit=-1&offset=abc' : ''), body, T[k], typeof body === 'string' ? { 'content-type': 'application/json' } : {}); }
          catch (e) { problems.push(`THROW ${k} ${r.method} ${p}: ${e.message}`); continue; }
          calls++;
          if (res.status === 429) { limited++; continue; }
          const text = res.buf.toString('utf8', 0, 4000);
          if (res.status >= 500) problems.push(`5XX ${res.status} ${k} ${r.method} ${p} body=${JSON.stringify(body).slice(0, 60)} -> ${text.slice(0, 160)}`);
          else if (LEAK.test(text)) problems.push(`LEAK ${k} ${r.method} ${p}: ${(text.match(LEAK) || [''])[0].slice(0, 80)}`);
        }
      }
    }
  }
  console.log(`# sweep made ${calls} calls, ${limited} rate limited, ${problems.length} problems`);
  assert.deepEqual([...new Set(problems)].slice(0, 40), [], 'problems:\n' + [...new Set(problems)].slice(0, 40).join('\n'));
});

test('SEC-01 security headers and error format on the app and API', async () => {
  const r = await fetch(s.base + '/api/me', { headers: { authorization: 'Bearer ' + T.PM } });
  for (const h of ['x-content-type-options', 'x-frame-options', 'content-security-policy', 'referrer-policy']) assert.ok(r.headers.get(h), 'missing header ' + h);
  const e = await s.call('GET', '/api/no-such-route', undefined, T.PM); assert.ok([404, 405].includes(e.status));
  assert.ok(!LEAK.test(e.buf.toString()), 'unknown route leaks nothing');
  const j = await s.call('POST', '/api/projects', 'not json at all', T.PM, { 'content-type': 'application/json' });
  assert.ok(j.status >= 400 && j.status < 500, 'malformed json is a client error, got ' + j.status);
});

test('SEC-01 API-02 routes that read their own body (chat, notifications, tickets, sign in) survive hostile text and null characters', async () => {
  const files = [['chat/chat.js'], ['notifications.js'], ['tickets.js'], ['app.js']];
  const found = new Map();
  for (const [f] of files) {
    const src = fs.readFileSync(path.join(SRC, f), 'utf8');
    for (const m of src.matchAll(/method === '(GET|POST|PUT|DELETE)'\s*&&\s*\(?(?:p|url\.pathname)\s*===\s*'(\/api\/[^']+)'/g)) found.set(m[1] + ' ' + m[2], 1);
    for (const m of src.matchAll(/method === '(GET|POST|PUT|DELETE)'\s*&&\s*\(m = p\.match\(\/\^(\\\/api[^/]*(?:\\\/[^/]*)*?)\$\/\)/g)) {
      const pat = m[2].replace(/\\\//g, '/').replace(/\(\\d\+\)/g, '1').replace(/\\d\+/g, '1');
      found.set(m[1] + ' ' + pat, 1);
    }
  }
  const eps = [...found.keys()].map((k) => k.split(' '));
  assert.ok(eps.length >= 8, 'found ' + eps.length + ' self parsing routes');
  const bad = [];
  const evil = [
    { name: 'a\u0000b', email: 'x\u0000@y.co', password: 'Pm-Test-4821\u0000', message: 'hi\u0000there', text: '\u0000', title: '\u0000', body: '\u0000', project_id: 1 },
    { message: '<img src=x onerror=alert(1)>', title: "'; DROP TABLE users;--", body: 'x'.repeat(9000), project_id: 'abc', email: null },
    { name: [[[]]], email: {}, password: 12345, message: 12345 },
  ];
  for (const [m, p] of eps) {
    if (/logout|password/.test(p)) continue;
    for (const k of ['PM', 'NONE']) for (const b of (m === 'GET' ? [undefined] : evil)) {
      let r; try { r = await s.call(m, p, b, k === 'NONE' ? undefined : T[k]); } catch (e) { bad.push(`CONNECTION DROPPED ${k} ${m} ${p} ${(e.cause && e.cause.code) || e.message}`); continue; }
      if (r.status >= 500 && !(r.status === 503 && /not set up|not configured/i.test(r.buf.toString()))) bad.push(`${r.status} ${k} ${m} ${p}`);
      if (LEAK.test(r.buf.toString('utf8', 0, 3000))) bad.push(`LEAK ${k} ${m} ${p}`);
    }
  }
  assert.deepEqual([...new Set(bad)], [], 'self parsing routes failed:\n' + [...new Set(bad)].join('\n'));
});
