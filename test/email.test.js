'use strict';
// The email service end to end: templates, sending rules, the queue, confirmation, preferences, report sharing, the
// provider's events, the scheduled alerts and the super admin API. No network: the transport is replaced.
const { test, before, after, beforeEach } = require('node:test');
const assert = require('node:assert/strict');
const crypto = require('node:crypto');
const { start } = require('./helpers');
const mailer = require('../server/mailer');
const T = require('../server/email/templates');

process.env.SUPER_ADMIN_EMAILS = 'boss@test.co';
const KEYS = ['RESEND_API_KEY', 'MAIL_FROM', 'SITE_URL', 'RESEND_WEBHOOK_SECRET'];
const on = () => { process.env.RESEND_API_KEY = 'test-key'; process.env.MAIL_FROM = 'Platform <no-reply@mail.example.com>'; process.env.SITE_URL = 'https://pm.example.com'; };
const off = () => KEYS.forEach((k) => delete process.env[k]);
let s, boss, sent, fail;
const A = (m, p, b, t) => s.call(m, p, b, t || boss.token);
const ZIP = Buffer.concat([Buffer.from([0x50, 0x4b, 3, 4]), Buffer.from('fake office file')]);
const verifyUser = (id) => s.app.db.query('INSERT INTO email_state(user_id, verified_at) VALUES ($1, now()) ON CONFLICT (user_id) DO UPDATE SET verified_at = now()', [id]);
const mk = async (name) => { const keep = KEYS.map((k) => process.env[k]); const tr = mailer.api.transport; mailer.api.transport = null; off(); const u = await s.user(name); await s.until(async () => (await s.app.db.query('SELECT 1 FROM email_log WHERE to_email = $1', [u.email])).rows.length); KEYS.forEach((k, i) => { if (keep[i] !== undefined) process.env[k] = keep[i]; }); mailer.api.transport = tr; return u; };
const share = async (tok, fields, file = { name: 'Status.docx', data: ZIP }) => {
  const fd = new FormData();
  for (const [k, v] of Object.entries(fields)) fd.append(k, v);
  if (file) fd.append('file', new Blob([file.data]), file.name);
  return s.call('POST', '/api/reports/share', fd, tok);
};

before(async () => {
  s = await start({ opsJobs: false, emailJobs: false });
  process.env.SUPER_ADMIN_ALLOW_REGISTER = '1';
  const r = await s.call('POST', '/api/auth/register', { name: 'Boss', email: 'boss@test.co', password: 'Pm-Test-4821' });
  delete process.env.SUPER_ADMIN_ALLOW_REGISTER;
  boss = { token: r.data.token, id: r.data.user.id };
});
after(() => { mailer.api.transport = null; off(); s.close(); });
beforeEach(() => {
  off(); sent = []; fail = null;
  mailer.api.transport = async (m) => { if (fail) { const e = new Error('provider said no'); e.status = fail; throw e; } sent.push(m); return { sent: true, id: 'prov_' + sent.length }; };
});

// ---------- templates ----------
test('every email renders in English and Arabic with a subject, text and html', () => {
  const { SAMPLE } = require('../server/email/admin');
  for (const c of T.CATALOG) for (const lang of ['en', 'ar']) {
    const r = T.render(c.key, SAMPLE[c.key], { lang, siteUrl: 'https://pm.example.com' });
    assert.ok(r.subject.length > 3 && r.subject.length <= 150, `${c.key} ${lang} subject`);
    assert.ok(r.text.length > 20 && r.html.includes('<html'), `${c.key} ${lang} body`);
    assert.equal(r.html.includes('dir="rtl"'), lang === 'ar', `${c.key} ${lang} direction`);
    assert.ok(!/[;]/.test(r.subject) && !/ - | — | – /.test(r.subject), `${c.key} ${lang} subject has no dash or semicolon`);
  }
});
test('the shared report subject starts with the project manager name and carries no links or addresses', () => {
  const r = T.render('report_shared', { pm: 'Ameen Ibrahim', title: 'Weekly Status\r\nBcc: x@y.com http://evil.example Report', kind: 'report', url: 'https://pm.example.com/r/x' }, { lang: 'en' });
  assert.ok(r.subject.startsWith('Ameen Ibrahim shared a report with you: '));
  assert.ok(!/[\r\n]|http|@/.test(r.subject), r.subject);
  const long = T.render('report_shared', { pm: 'A', title: 'T'.repeat(500), kind: 'minutes', url: 'u' }, { lang: 'en' });
  assert.ok(long.subject.length <= 150);
  assert.match(T.render('report_shared', { pm: 'Sam', title: 'Kickoff', kind: 'minutes', url: 'u' }, { lang: 'en' }).subject, /^Sam shared the minutes of Kickoff$/);
  assert.match(T.render('report_shared', { pm: 'Sam', title: 'Portal', kind: 'closure', url: 'u' }, { lang: 'en' }).subject, /^Sam shared the closure documents for Portal$/);
});
test('typed text is escaped in the html and a message keeps its lines but loses links', () => {
  const r = T.render('report_shared', { pm: '<b>Mallory</b>', title: '<script>alert(1)</script>', message: 'Line one https://x.example\nLine two a@b.com', kind: 'report', url: 'https://pm.example.com/r/x' }, { lang: 'en' });
  assert.ok(!r.html.includes('<script>') && !r.html.includes('<b>Mallory'));
  assert.ok(r.html.includes('Line one') && r.html.includes('Line two') && !r.html.includes('x.example') && !r.html.includes('a@b.com'));
});
test('a message that asks for a password or payment details is recognized', () => {
  assert.ok(T.asksForSecrets('Please send your password to confirm'));
  assert.ok(T.asksForSecrets('reply with your card number'));
  assert.ok(!T.asksForSecrets('Here is the weekly update, the payment milestone is on track.'));
});

// ---------- sending rules ----------
test('without a mail service a message is logged as skipped and nothing is sent', async () => {
  const E = s.app.email; mailer.api.transport = null; off();
  const r = await E.send('trial_ending', { to: 'a@test.co', data: { days: 3, url: 'x' } });
  assert.equal(r.status, 'skipped'); assert.equal(sent.length, 0);
  const row = (await s.app.db.query("SELECT status FROM email_log WHERE to_email = 'a@test.co' ORDER BY created_at DESC LIMIT 1")).rows[0];
  assert.equal(row.status, 'skipped');
});
test('a message is delivered once, logged as sent, and its body is not kept', async () => {
  on(); const E = s.app.email;
  const r = await E.send('password_changed', { to: 'b@test.co', data: { name: 'Bea', when: 'today' } });
  assert.equal(r.status, 'sent'); assert.equal(sent.length, 1);
  assert.equal(sent[0].to, 'b@test.co'); assert.ok(sent[0].html && sent[0].text); assert.equal(sent[0].fromName, 'Project Manager AI');
  const row = (await s.app.db.query("SELECT status, provider_id, payload FROM email_log WHERE to_email = 'b@test.co'")).rows[0];
  assert.equal(row.status, 'sent'); assert.equal(row.provider_id, 'prov_1'); assert.deepEqual(row.payload, {});
});
test('a failing provider queues the message and the queue retries it, then gives up on a permanent refusal', async () => {
  on(); const E = s.app.email;
  fail = 503;
  const r = await E.send('trial_ending', { to: 'c@test.co', data: { days: 2, url: 'x' } });
  assert.equal(r.status, 'queued');
  let row = (await s.app.db.query("SELECT status, attempts FROM email_log WHERE to_email = 'c@test.co'")).rows[0];
  assert.equal(row.status, 'queued'); assert.equal(Number(row.attempts), 1);
  await s.app.db.query("UPDATE email_log SET next_at = now() - interval '1 minute' WHERE to_email = 'c@test.co'");
  fail = null; assert.equal(await E.processQueue(), 1);
  row = (await s.app.db.query("SELECT status FROM email_log WHERE to_email = 'c@test.co'")).rows[0];
  assert.equal(row.status, 'sent'); assert.equal(sent.length, 1);
  fail = 422;
  const bad = await E.send('trial_ending', { to: 'd@test.co', data: { days: 2, url: 'x' } });
  assert.equal(bad.status, 'failed');
});
test('a suppressed address is never mailed, even for a security email', async () => {
  on(); const E = s.app.email;
  await E.suppress('e@test.co', 'bounce');
  assert.equal((await E.send('reset_password', { to: 'e@test.co', data: { url: 'x' } })).status, 'suppressed');
  assert.equal(sent.length, 0);
});
test('optional emails respect confirmation, the main switch, categories, pause and muted projects', async () => {
  on(); const E = s.app.email; const u = await mk('Pref');
  const data = { name: 'P', project: 'X', n: 2, kind: 'tasks', items: [], url: 'x' };
  assert.equal((await E.send('late_tasks', { to: u.email, userId: u.id, data })).status, 'opted_out', 'not confirmed yet');
  await verifyUser(u.id);
  assert.equal((await E.send('late_tasks', { to: u.email, userId: u.id, data, projectId: 7 })).status, 'sent');
  await E.savePrefs(u.id, { categories: { late_tasks: 'off' } });
  assert.equal((await E.send('late_tasks', { to: u.email, userId: u.id, data })).status, 'opted_out');
  await E.savePrefs(u.id, { categories: { late_tasks: 'instant' }, muted_projects: [7] });
  assert.equal((await E.send('late_tasks', { to: u.email, userId: u.id, data, projectId: 7 })).status, 'muted');
  await E.savePrefs(u.id, { muted_projects: [], paused_until: new Date(Date.now() + 86400e3).toISOString() });
  assert.equal((await E.send('late_tasks', { to: u.email, userId: u.id, data })).status, 'paused');
  await E.savePrefs(u.id, { paused_until: null, master: false });
  assert.equal((await E.send('late_tasks', { to: u.email, userId: u.id, data })).status, 'opted_out');
  // security emails ignore every one of these switches
  assert.equal((await E.send('password_changed', { to: u.email, userId: u.id, data: { name: 'P' } })).status, 'sent');
});
test('optional emails carry a preferences link and a one click unsubscribe, security emails do not', async () => {
  on(); const E = s.app.email; const u = await mk('Links'); await verifyUser(u.id);
  await E.send('late_tasks', { to: u.email, userId: u.id, data: { name: 'L', project: 'X', n: 1, kind: 'tasks', items: [], url: 'x' } });
  const m = sent[0];
  assert.match(m.text, /https:\/\/pm\.example\.com\/email\/preferences\?t=/); assert.match(m.headers['List-Unsubscribe'], /api\/public\/email\/unsub\?t=/); assert.equal(m.headers['List-Unsubscribe-Post'], 'List-Unsubscribe=One-Click');
  await E.send('password_changed', { to: u.email, userId: u.id, data: { name: 'L' } });
  assert.ok(!sent[1].text.includes('/email/preferences')); assert.deepEqual(sent[1].headers, {});
});
test('preferences are validated', async () => {
  const E = s.app.email; const u = await mk('Val');
  await assert.rejects(E.savePrefs(u.id, { categories: { late_tasks: 'weekly' } }), /choose/i);
  await assert.rejects(E.savePrefs(u.id, { master: 'yes' }), /on or off/);
  await assert.rejects(E.savePrefs(u.id, { paused_until: 'not a date' }), /valid date/);
  await assert.rejects(E.savePrefs(u.id, { lang: 'fr' }), /English or Arabic/);
});

// ---------- people: their own settings, confirmation ----------
test('signing up sends a confirmation email and the link confirms the address once', async () => {
  on();
  const r = await s.call('POST', '/api/auth/register', { name: 'Newbie', email: 'newbie@test.co', password: 'Pm-Test-4821' });
  assert.equal(r.status, 200);
  await s.until(() => sent.find((m) => m.to === 'newbie@test.co'));
  const m = sent.find((x) => x.to === 'newbie@test.co');
  assert.equal(m.subject, 'Confirm your email for Project Manager AI');
  const tok = /\/email\/verify\?t=([0-9a-f]{64})/.exec(m.text)[1];
  let me = await s.call('GET', '/api/me/email', null, r.data.token);
  assert.equal(me.status, 200); assert.equal(me.data.verified, false);
  assert.equal((await s.call('POST', '/api/public/email/verify', { t: 'f'.repeat(64) })).status, 400);
  assert.equal((await s.call('POST', '/api/public/email/verify', { t: tok })).status, 200);
  assert.equal((await s.call('POST', '/api/public/email/verify', { t: tok })).status, 400, 'works once');
  me = await s.call('GET', '/api/me/email', null, r.data.token);
  assert.equal(me.data.verified, true);
});
test('the confirmation email can be asked for again, but not over and over', async () => {
  on();
  const r = await s.call('POST', '/api/auth/register', { name: 'Again', email: 'again@test.co', password: 'Pm-Test-4821' });
  await s.until(() => sent.find((m) => m.to === 'again@test.co'));
  const a = await s.call('POST', '/api/me/email/verify', {}, r.data.token); assert.equal(a.status, 200);
  const b = await s.call('POST', '/api/me/email/verify', {}, r.data.token); assert.equal(b.status, 200);
  const c = await s.call('POST', '/api/me/email/verify', {}, r.data.token); assert.equal(c.status, 429);
});
test('a person reads and changes their own email settings', async () => {
  const u = await mk('Own'); await verifyUser(u.id);
  let r = await s.call('GET', '/api/me/email', null, u.token);
  assert.equal(r.status, 200); assert.equal(r.data.master, true); assert.equal(r.data.categories.late_tasks, 'instant'); assert.equal(r.data.categories.digest, 'off');
  assert.ok(r.data.locked.some((x) => x.key === 'reset_password')); assert.equal(r.data.offered.length, 4);
  r = await s.call('PUT', '/api/me/email', { master: false, categories: { digest: 'weekly' }, lang: 'ar' }, u.token);
  assert.equal(r.status, 200); assert.equal(r.data.master, false); assert.equal(r.data.categories.digest, 'weekly'); assert.equal(r.data.lang, 'ar');
  assert.equal((await s.call('PUT', '/api/me/email', { categories: { late_tasks: 'daily' } }, u.token)).status, 400);
  assert.equal((await s.call('GET', '/api/me/email')).status, 401);
});
test('the footer links work without signing in and are signed', async () => {
  on(); const E = s.app.email; const u = await mk('Footer'); await verifyUser(u.id);
  await E.send('digest', { to: u.email, userId: u.id, data: { name: 'F', date: '2026-12-08', sections: [{ project: 'X', late_tasks: 1, late_payments: 0 }], url: 'x' } });
  assert.equal(sent.length, 0, 'the digest is off by default');
  await E.savePrefs(u.id, { categories: { digest: 'daily', late_tasks: 'instant' } });
  await E.send('late_tasks', { to: u.email, userId: u.id, data: { name: 'F', project: 'X', n: 1, kind: 'tasks', items: [], url: 'x' } });
  const prefs = /preferences\?t=([^\s]+)/.exec(sent[0].text)[1], unsub = /unsubscribe\?t=([^\s]+)/.exec(sent[0].text)[1];
  const g = await s.call('GET', '/api/public/email/prefs?t=' + prefs);
  assert.equal(g.status, 200); assert.equal(g.data.email, u.email);
  assert.equal((await s.call('GET', '/api/public/email/prefs?t=' + prefs.slice(0, -2) + 'xx')).status, 400, 'a changed token is refused');
  const p = await s.call('POST', '/api/public/email/prefs', { t: prefs, categories: { digest: 'off' } });
  assert.equal(p.data.categories.digest, 'off');
  assert.equal((await s.call('POST', '/api/public/email/unsub?t=' + unsub, null)).status, 200);
  assert.equal((await E.prefsOf(u.id)).categories.late_tasks, 'off');
  assert.equal((await s.call('POST', '/api/public/email/unsub?t=' + prefs, null)).status, 400, 'a preferences token cannot unsubscribe');
});

// ---------- password reset still works through the service ----------
test('the reset email goes through the service, is logged, and a password change sends a notice', async () => {
  on();
  const reg = await s.call('POST', '/api/auth/register', { name: 'Rita', email: 'rita@test.co', password: 'Pm-Test-4821' });
  await s.until(() => sent.find((m) => m.to === 'rita@test.co'));
  sent.length = 0;
  const a = await s.call('POST', '/api/auth/forgot', { email: 'rita@test.co' });
  const b = await s.call('POST', '/api/auth/forgot', { email: 'nobody@test.co' });
  assert.deepEqual(a.data, b.data);
  assert.equal(sent.length, 1); assert.equal(sent[0].subject, 'Reset your Project Manager AI password');
  const tok = /#reset=([0-9a-f]{64})/.exec(sent[0].text)[1];
  assert.equal((await s.call('POST', '/api/auth/reset', { token: tok, password: 'Brand-New-7391x' })).status, 200);
  await s.until(() => sent.find((m) => m.subject === 'Your password was changed'));
  assert.equal((await s.app.db.query("SELECT count(*) AS n FROM email_log WHERE template = 'reset_password' AND status = 'sent'")).rows[0].n >= 1, true);
  const cp = await s.call('POST', '/api/me/password', { current: 'Brand-New-7391x', next: 'Another-New-4512y' }, (await s.call('POST', '/api/auth/login', { email: 'rita@test.co', password: 'Brand-New-7391x' })).data.token);
  assert.equal(cp.status, 200);
  await s.until(() => sent.filter((m) => m.subject === 'Your password was changed').length >= 2);
});

// ---------- report sharing ----------
test('a report is shared by email: the subject names the project manager and the link opens the file', async () => {
  on(); const u = await mk('Pat'); await verifyUser(u.id);
  const r = await share(u.token, { title: 'Weekly Status Report', kind: 'report', recipients: 'client@acme.com, second@acme.com', message: 'Hello team https://spam.example', report_type: 'Status report', period: 'Dec 1 to 7', lang: 'en' });
  assert.equal(r.status, 200, JSON.stringify(r.data)); assert.equal(r.data.sent, 2);
  assert.equal(sent.length, 2);
  const m = sent.find((x) => x.to === 'client@acme.com');
  assert.match(m.subject, /^Pat \d+ shared a report with you: Weekly Status Report$/);
  assert.ok(m.subject.endsWith('shared a report with you: Weekly Status Report'));
  assert.equal(m.replyTo, u.email, 'replies reach the project manager');
  assert.ok(m.text.includes('Weekly Status Report') && !m.text.includes('spam.example'));
  assert.match(m.text, /report this email|Report this email/i); assert.match(m.text, /\/email\/stop\?t=/);
  const link = /https:\/\/pm\.example\.com\/r\/([0-9a-f]{64})/.exec(m.text)[1];
  const v = await s.call('GET', '/api/public/report/' + link);
  assert.equal(v.status, 200); assert.equal(v.data.title, 'Weekly Status Report'); assert.equal(v.data.protected, false); assert.equal(v.data.filename, 'Status.docx');
  const f = await s.call('GET', `/api/public/report/${link}/file`);
  assert.equal(f.status, 200); assert.ok(f.buf.equals(ZIP)); assert.match(f.headers.get('content-disposition'), /Status\.docx/); assert.equal(f.headers.get('cache-control'), 'no-store');
  const mine = await s.call('GET', '/api/reports/shares', null, u.token);
  assert.equal(mine.data.shares.length, 1); assert.equal(mine.data.shares[0].views, 1); assert.equal(mine.data.shares[0].downloads, 1);
});
test('a passcode protects the file, wrong guesses are limited, and the details stay hidden until it is right', async () => {
  on(); const u = await mk('Pass'); await verifyUser(u.id);
  const r = await share(u.token, { title: 'Budget', recipients: 'x@acme.com', passcode: 'open-sesame', project_name: 'Secret', report_type: 'Finance' });
  assert.equal(r.status, 200);
  const link = /\/r\/([0-9a-f]{64})/.exec(r.data.link)[1];
  const v = await s.call('GET', '/api/public/report/' + link);
  assert.equal(v.data.protected, true); assert.equal(v.data.report_type, undefined);
  assert.equal((await s.call('GET', `/api/public/report/${link}/file`)).status, 403);
  assert.equal((await s.call('POST', `/api/public/report/${link}/file`, { passcode: 'nope' })).status, 403);
  const ok = await s.call('POST', `/api/public/report/${link}/file`, { passcode: 'open-sesame' });
  assert.equal(ok.status, 200); assert.ok(ok.buf.equals(ZIP));
  for (let i = 0; i < 6; i++) await s.call('POST', `/api/public/report/${link}/file`, { passcode: 'bad' + i });
  assert.equal((await s.call('POST', `/api/public/report/${link}/file`, { passcode: 'open-sesame' })).status, 429, 'locked after repeated wrong passcodes');
});
test('a link can be turned off, expires, and an unknown link says nothing about what exists', async () => {
  on(); const u = await mk('Gone'); await verifyUser(u.id);
  const r = await share(u.token, { title: 'Old', recipients: 'x@acme.com', days: '5' });
  const link = /\/r\/([0-9a-f]{64})/.exec(r.data.link)[1];
  assert.equal((await s.call('POST', `/api/reports/shares/${r.data.id}/revoke`, {}, u.token)).status, 200);
  assert.equal((await s.call('GET', '/api/public/report/' + link)).status, 404);
  const r2 = await share(u.token, { title: 'Soon gone', recipients: 'x@acme.com', days: '1' });
  const l2 = /\/r\/([0-9a-f]{64})/.exec(r2.data.link)[1];
  await s.app.db.query("UPDATE report_shares SET expires_at = now() - interval '1 minute' WHERE id = $1", [r2.data.id]);
  assert.equal((await s.call('GET', '/api/public/report/' + l2)).status, 404);
  assert.equal((await s.call('GET', '/api/public/report/' + 'a'.repeat(64))).status, 404);
  assert.equal((await s.call('GET', '/api/public/report/short')).status, 404);
  assert.equal((await s.call('POST', `/api/reports/shares/${r2.data.id}/revoke`, {}, (await mk('Other')).token)).status, 404, 'only the owner can turn it off');
});
test('sharing refuses what it should', async () => {
  on(); const u = await mk('Rules'); await verifyUser(u.id);
  assert.equal((await share(u.token, { title: 'X', recipients: 'not-an-email' })).status, 400);
  assert.equal((await share(u.token, { title: 'X', recipients: '' })).status, 400, 'an email send needs a recipient');
  assert.equal((await share(u.token, { title: 'X', recipients: Array.from({ length: 11 }, (_, i) => `p${i}@acme.com`).join(',') })).status, 400, 'too many recipients');
  assert.equal((await share(u.token, { title: 'X', recipients: 'a@acme.com' }, { name: 'virus.exe', data: ZIP })).status, 400, 'file type');
  assert.equal((await share(u.token, { title: 'X', recipients: 'a@acme.com' }, { name: 'fake.docx', data: Buffer.from('plain text') })).status, 400, 'file content');
  assert.equal((await share(u.token, { title: 'X', recipients: 'a@acme.com' }, null)).status, 400, 'no file');
  const ask = await share(u.token, { title: 'X', recipients: 'a@acme.com', message: 'Please send your password to open it' });
  assert.equal(ask.status, 400); assert.match(ask.data.error, /password/);
  assert.equal((await share(u.token, { title: 'X', recipients: 'a@acme.com', project_id: '999999' })).status, 403, 'a project the person cannot reach');
  assert.equal((await s.call('POST', '/api/reports/share', {}, u.token)).status, 400, 'not an upload');
  assert.equal(sent.length, 0);
});
test('an unconfirmed address cannot send reports, and a link can still be copied without email', async () => {
  on(); const reg = await s.call('POST', '/api/auth/register', { name: 'Fresh', email: 'fresh@test.co', password: 'Pm-Test-4821' });
  const r = await share(reg.data.token, { title: 'X', recipients: 'a@acme.com' });
  assert.equal(r.status, 403); assert.match(r.data.error, /Confirm your email/);
  const link = await share(reg.data.token, { title: 'X', mode: 'link' });
  assert.equal(link.status, 200); assert.match(link.data.link, /\/r\/[0-9a-f]{64}$/); assert.equal(link.data.sent, 0);
  off(); mailer.api.transport = null;
  const none = await share((await mk('NoMail')).token, { title: 'X', recipients: 'a@acme.com' });
  assert.equal(none.status, 400); assert.match(none.data.error, /not set up/);
});
test('the daily limit stops a sender from mailing the world', async () => {
  on(); const u = await mk('Cap'); await verifyUser(u.id);
  await A('PUT', '/api/admin/email/settings', { daily_cap: 3 });
  assert.equal((await share(u.token, { title: 'A', recipients: 'a@acme.com,b@acme.com' })).status, 200);
  const over = await share(u.token, { title: 'B', recipients: 'c@acme.com,d@acme.com' });
  assert.equal(over.status, 429); assert.match(over.data.error, /1 left/);
  await A('PUT', '/api/admin/email/settings', { daily_cap: 30 });
});
test('a reader can report an email, which closes the link and blocks that address, and can stop all emails like it', async () => {
  on(); const u = await mk('Spammy'); await verifyUser(u.id);
  const r = await share(u.token, { title: 'Hello', recipients: 'victim@acme.com' });
  const m = sent[0]; const link = /\/r\/([0-9a-f]{64})/.exec(m.text)[1];
  const abuse = /\/email\/report\?t=([^\s]+)/.exec(m.text)[1], stop = /\/email\/stop\?t=([^\s]+)/.exec(m.text)[1];
  assert.equal((await s.call('POST', '/api/public/email/abuse', { t: 'bad.token' })).status, 400);
  assert.equal((await s.call('POST', '/api/public/email/abuse', { t: abuse })).status, 200);
  assert.equal((await s.call('GET', '/api/public/report/' + link)).status, 404, 'the link is closed');
  assert.equal(await s.app.email.isSuppressed('victim@acme.com'), true);
  const list = await A('GET', '/api/admin/email/abuse'); assert.equal(list.status, 200); assert.ok(list.data.entries.some((e) => e.reader === 'victim@acme.com'));
  assert.equal((await s.call('POST', '/api/public/email/stop', { t: abuse })).status, 400, 'a report token cannot stop emails');
  assert.equal((await s.call('POST', '/api/public/email/stop', { t: stop })).status, 200);
  // three different readers in a week pause sharing for that person
  for (const e of ['r1@acme.com', 'r2@acme.com']) { sent.length = 0; await share(u.token, { title: 'Again', recipients: e }); await s.call('POST', '/api/public/email/abuse', { t: /\/email\/report\?t=([^\s]+)/.exec(sent[0].text)[1] }); }
  const blocked = await share(u.token, { title: 'Again', recipients: 'r9@acme.com' });
  assert.equal(blocked.status, 403); assert.match(blocked.data.error, /paused/);
});

// ---------- provider events ----------
test('delivery, bounce and complaint events need a valid signature and update the log and the suppression list', async () => {
  on(); process.env.RESEND_WEBHOOK_SECRET = 'whsec_' + Buffer.from('secret-key-bytes').toString('base64');
  const E = s.app.email;
  await E.send('password_changed', { to: 'hook@test.co', data: { name: 'H' } });
  const pid = (await s.app.db.query("SELECT provider_id FROM email_log WHERE to_email = 'hook@test.co'")).rows[0].provider_id;
  const body = JSON.stringify({ type: 'email.bounced', data: { email_id: pid, to: ['hook@test.co'], bounce: { type: 'Permanent', message: 'No such mailbox' } } });
  const sign = (id, ts) => crypto.createHmac('sha256', Buffer.from('secret-key-bytes')).update(`${id}.${ts}.${body}`).digest('base64');
  const ts = String(Math.floor(Date.now() / 1000));
  const call = (headers) => fetch(s.base + '/api/hooks/email', { method: 'POST', headers: { 'content-type': 'application/json', ...headers }, body });
  assert.equal((await call({})).status, 401);
  assert.equal((await call({ 'svix-id': 'm1', 'svix-timestamp': ts, 'svix-signature': 'v1,' + Buffer.from('wrong').toString('base64') })).status, 401);
  assert.equal((await call({ 'svix-id': 'm1', 'svix-timestamp': String(Number(ts) - 4000), 'svix-signature': 'v1,' + sign('m1', String(Number(ts) - 4000)) })).status, 401, 'too old');
  assert.equal((await call({ 'svix-id': 'm1', 'svix-timestamp': ts, 'svix-signature': 'v1,' + sign('m1', ts) })).status, 200);
  assert.equal((await s.app.db.query("SELECT status FROM email_log WHERE to_email = 'hook@test.co'")).rows[0].status, 'bounced');
  assert.equal(await E.isSuppressed('hook@test.co'), true);
  delete process.env.RESEND_WEBHOOK_SECRET;
});

// ---------- scheduled alerts ----------
test('late tasks are emailed once, a digest once a day, and a muted project never', async () => {
  on(); const E = s.app.email; const u = await mk('Late'); await verifyUser(u.id);
  const p = await s.project(u.token, 'Late project');
  await s.call('POST', `/api/projects/${p.id}/tasks`, { name: 'Old task', duration: 2, start: '2020-01-06' }, u.token);
  const now = new Date('2026-12-08T09:00:00Z');
  await E.savePrefs(u.id, { categories: { digest: 'daily' } });
  await s.app.emailJob.run({ now });
  const mine = sent.filter((m) => m.to === u.email);
  assert.ok(mine.find((m) => /late in Late project/.test(m.subject)), mine.map((m) => m.subject).join(' | '));
  assert.ok(mine.find((m) => m.subject === 'Your project digest for 2026-12-08'));
  const n = sent.length;
  await s.app.emailJob.run({ now });
  assert.equal(sent.length, n, 'a second run sends nothing new');
  await s.app.emailJob.run({ now: new Date('2026-12-09T09:00:00Z') });
  assert.equal(sent.filter((m) => /digest for 2026-12-09/.test(m.subject)).length, 1, 'the next day brings the next digest');
  const q = await mk('Quiet'); await verifyUser(q.id);
  const pq = await s.project(q.token, 'Muted project');
  await s.call('POST', `/api/projects/${pq.id}/tasks`, { name: 'Old task', duration: 2, start: '2020-01-06' }, q.token);
  await E.savePrefs(q.id, { muted_projects: [pq.id] });
  await s.app.emailJob.run({ now });
  assert.equal(sent.filter((m) => m.to === q.email).length, 0);
});

// ---------- super admin ----------
test('only a super admin can reach the email settings, and a change is validated and audited', async () => {
  const u = await mk('Nope');
  assert.equal((await A('GET', '/api/admin/email', null, u.token)).status, 403);
  assert.equal((await A('PUT', '/api/admin/email/settings', { daily_cap: 1 }, u.token)).status, 403);
  const g = await A('GET', '/api/admin/email'); assert.equal(g.status, 200);
  assert.equal(g.data.templates.length, T.CATALOG.length); assert.equal(g.data.provider.configured, false);
  assert.equal(JSON.stringify(g.data).includes('test-key'), false, 'no secret is shown');
  assert.equal((await A('PUT', '/api/admin/email/settings', { daily_cap: -1 })).status, 400);
  assert.equal((await A('PUT', '/api/admin/email/settings', { brand_color: 'red' })).status, 400);
  assert.equal((await A('PUT', '/api/admin/email/settings', { link_days_default: 100, link_days_max: 50 })).status, 400);
  assert.equal((await A('PUT', '/api/admin/email/settings', { nope: 1 })).status, 400);
  const ok = await A('PUT', '/api/admin/email/settings', { sender_name: 'Acme PM', footer_text: 'Acme Ltd' });
  assert.equal(ok.status, 200); assert.equal(ok.data.settings.sender_name, 'Acme PM');
  const audit = await A('GET', '/api/admin/audit'); assert.ok(audit.data.entries.some((e) => e.action === 'email.settings'));
  await A('PUT', '/api/admin/email/settings', { sender_name: 'Project Manager AI', footer_text: '' });
});
test('a template can be edited and turned off, but a security email cannot', async () => {
  on();
  assert.equal((await A('PUT', '/api/admin/email/templates/reset_password', { enabled: false })).status, 400);
  assert.equal((await A('PUT', '/api/admin/email/templates/digest', { subject: 'See https://x.example' })).status, 400);
  assert.equal((await A('PUT', '/api/admin/email/templates/nothing', { enabled: false })).status, 404);
  assert.equal((await A('PUT', '/api/admin/email/templates/trial_ending', { subject: 'Hello {{name}}, your trial is close', intro: 'We would love to keep you.' })).status, 200);
  const E = s.app.email;
  await E.send('trial_ending', { to: 'tpl@test.co', data: { name: 'Tess', days: 2, url: 'x' } });
  assert.equal(sent[0].subject, 'Hello Tess, your trial is close'); assert.ok(sent[0].text.includes('We would love to keep you.'));
  await A('PUT', '/api/admin/email/templates/trial_ending', { subject: '', intro: '' });
  assert.equal((await A('PUT', '/api/admin/email/templates/ai_units_low', { enabled: false })).status, 200);
  const u = await mk('Units'); await verifyUser(u.id);
  assert.equal((await E.send('ai_units_low', { to: u.email, userId: u.id, data: { pct: 80, url: 'x' } })).status, 'disabled');
  await A('PUT', '/api/admin/email/templates/ai_units_low', { enabled: true });
});
test('preview, test send, log, retry, suppression list and per person view work for the super admin', async () => {
  const pv = await A('GET', '/api/admin/email/preview?key=report_shared&lang=ar');
  assert.equal(pv.status, 200); assert.ok(pv.data.html.includes('dir="rtl"')); assert.ok(pv.data.subject.includes('Ameen Ibrahim'));
  assert.equal((await A('GET', '/api/admin/email/preview?key=nothing')).status, 404);
  const tr0 = mailer.api.transport; mailer.api.transport = null;
  assert.equal((await A('POST', '/api/admin/email/test', { key: 'digest' })).status, 400, 'not set up');
  mailer.api.transport = tr0; on();
  const t = await A('POST', '/api/admin/email/test', { key: 'digest', lang: 'en' });
  assert.equal(t.status, 200); assert.equal(t.data.status, 'sent'); assert.equal(sent.at(-1).to, 'boss@test.co', 'a test only goes to the admin who asks');
  const log = await A('GET', '/api/admin/email/log?template=digest'); assert.equal(log.status, 200); assert.ok(log.data.entries.length >= 1);
  assert.equal(JSON.stringify(log.data).includes('payload'), false);
  fail = 503; await s.app.email.send('trial_ending', { to: 'retry@test.co', data: { days: 1, url: 'x' } }); fail = null;
  const row = (await A('GET', '/api/admin/email/log?q=retry@test.co')).data.entries[0]; assert.equal(row.status, 'queued'); assert.equal(row.retryable, true);
  const rt = await A('POST', `/api/admin/email/log/${row.id}/retry`, {}); assert.equal(rt.data.status, 'sent');
  assert.equal((await A('POST', '/api/admin/email/suppressions', { email: 'blocked@acme.com', note: 'asked' })).status, 200);
  const list = await A('GET', '/api/admin/email/suppressions?q=blocked'); assert.equal(list.data.entries[0].email, 'blocked@acme.com');
  assert.equal((await A('DELETE', '/api/admin/email/suppressions/blocked%40acme.com')).status, 200);
  assert.equal((await A('GET', '/api/admin/email/suppressions?q=blocked')).data.entries.length, 0);
  const u = await mk('Look'); await verifyUser(u.id);
  const one = await A('GET', `/api/admin/email/users/${u.id}`); assert.equal(one.status, 200); assert.equal(one.data.verified, true);
  assert.equal((await A('GET', '/api/admin/email/domain')).status, 200);
});

// ---------- before the database update arrives ----------
test('account emails still go out when the email tables are missing, and settings say what to do', async () => {
  on(); const E = s.app.email; const u = await mk('Lag');
  await s.app.db.query('DROP TABLE email_log'); await s.app.db.query('DROP TABLE email_suppressions');
  const r = await E.send('password_changed', { to: 'lag@test.co', data: { name: 'L' } });
  assert.equal(r.status, 'sent'); assert.equal(sent.at(-1).to, 'lag@test.co');
  await s.app.db.query('DROP TABLE email_state');
  assert.equal((await s.call('PUT', '/api/me/email', { master: false }, u.token)).status, 503);
  assert.equal((await s.call('GET', '/api/reports/shares', null, u.token)).status, 200);
  await s.app.db.query('DROP TABLE report_shares');
  const mine = await s.call('GET', '/api/reports/shares', null, u.token); assert.equal(mine.data.available, false);
  assert.equal((await s.call('GET', '/api/public/report/' + 'b'.repeat(64))).status, 404);
});
