// The email service. Everything that sends mail goes through send(): it checks who may receive it, writes it to the email
// log, delivers it with the provider (mailer.js) and retries a failed delivery later. It also owns the email settings of
// the super admin, the email preferences of each person, address confirmation and the signed links in email footers.
// Optional emails are never sent to an unconfirmed address, to a paused or switched off person, or to an address that
// bounced or complained. Security emails (confirm, reset, changed) are always sent unless the address is suppressed.
// A published app gets the tables when Publish applies the schema, so every call degrades when a table is missing.
'use strict';
const crypto = require('crypto');
const mailer = require('../mailer');
const T = require('./templates');

let CURRENT = null;
const sha = (s) => crypto.createHash('sha256').update(String(s)).digest('hex');
const b64u = (b) => Buffer.from(b).toString('base64url');
const err = (status, message) => Object.assign(new Error(message), { status, expose: true });
const EMAIL_RE = /^[^\s@<>]+@[^\s@<>]+\.[^\s@<>]{2,}$/;
const normEmail = (e) => String(e || '').trim().toLowerCase();
const missing = (e) => !!e && (e.code === '42P01' || e.code === '42703' || /relation .* does not exist|no such table|column .* does not exist/i.test(String(e.message)));
const SECURITY = new Set(['verify_email', 'reset_password', 'password_changed', 'org_invite', 'project_invite']);
const BACKOFF_MIN = [1, 5, 15, 60];
const MAX_ATTEMPTS = 5;

// ---------- super admin settings ----------
const DEFAULTS = {
  sender_name: 'Project Manager AI',
  reply_to_pm: true,
  link_days_default: 30,
  link_days_max: 90,
  passcode_allowed: true,
  status_in_body_allowed: true,
  daily_cap: 30,
  max_recipients: 10,
  max_file_mb: 20,
  require_verified_for_share: true,
  brand_color: '#2F55E4',
  footer_text: '',
  legal_address: '',
  support_email: '',
  categories_offered: { late_tasks: true, digest: true, assignments: true, ai_units: true },
  category_defaults: { late_tasks: 'instant', digest: 'off', assignments: 'instant', ai_units: 'instant' },
  templates: {},
};
const SETTING_META = {
  sender_name: { type: 'text', max: 60 }, reply_to_pm: { type: 'bool' }, link_days_default: { type: 'int', min: 1, max: 365 }, link_days_max: { type: 'int', min: 1, max: 365 },
  passcode_allowed: { type: 'bool' }, status_in_body_allowed: { type: 'bool' }, daily_cap: { type: 'int', min: 0, max: 1000 }, max_recipients: { type: 'int', min: 1, max: 50 },
  max_file_mb: { type: 'int', min: 1, max: 40 }, require_verified_for_share: { type: 'bool' }, brand_color: { type: 'color' }, footer_text: { type: 'text', max: 300 },
  legal_address: { type: 'text', max: 200 }, support_email: { type: 'email' },
};

function createEmail({ db, store, ops, opts = {} }) {
  const q = (text, params) => db.query(text, params);
  let cfgCache = null, cfgAt = 0, keyCache = null;
  const svc = {};

  // ---------- settings ----------
  async function settings(fresh) {
    if (!fresh && cfgCache && Date.now() - cfgAt < 10000) return cfgCache;
    let saved = {};
    try { const r = (await q("SELECT value FROM app_config WHERE key = 'email_settings'")).rows[0]; if (r && r.value && typeof r.value === 'object') saved = r.value; } catch (e) { /* defaults */ }
    const out = { ...DEFAULTS, ...saved, categories_offered: { ...DEFAULTS.categories_offered, ...(saved.categories_offered || {}) }, category_defaults: { ...DEFAULTS.category_defaults, ...(saved.category_defaults || {}) }, templates: { ...(saved.templates || {}) } };
    cfgCache = out; cfgAt = Date.now();
    return out;
  }
  function cleanSettings(patch, cur) {
    const out = {};
    for (const [k, v] of Object.entries(patch || {})) {
      if (k === 'categories_offered') {
        const o = {}; for (const c of T.CATEGORIES) if (v && c.key in v) { if (typeof v[c.key] !== 'boolean') throw err(400, 'Each email category must be on or off'); o[c.key] = v[c.key]; }
        out[k] = { ...cur[k], ...o }; continue;
      }
      if (k === 'category_defaults') {
        const o = {}; for (const c of T.CATEGORIES) if (v && c.key in v) { if (!c.freq.includes(v[c.key])) throw err(400, `${c.label}: choose one of ${c.freq.join(', ')}`); o[c.key] = v[c.key]; }
        out[k] = { ...cur[k], ...o }; continue;
      }
      const m = SETTING_META[k];
      if (!m) throw err(400, 'Unknown email setting: ' + k);
      if (m.type === 'bool') { if (typeof v !== 'boolean') throw err(400, `${k.replace(/_/g, ' ')} must be on or off`); out[k] = v; }
      else if (m.type === 'int') { const n = Number(v); if (!Number.isInteger(n) || n < m.min || n > m.max) throw err(400, `${k.replace(/_/g, ' ')} must be a whole number from ${m.min} to ${m.max}`); out[k] = n; }
      else if (m.type === 'color') { if (!/^#[0-9a-fA-F]{6}$/.test(String(v))) throw err(400, 'Use a color such as #2F55E4'); out[k] = String(v).toUpperCase(); }
      else if (m.type === 'email') { const s = String(v || '').trim(); if (s && !EMAIL_RE.test(s)) throw err(400, 'Enter a valid support email address'); out[k] = s; }
      else { const s = String(v == null ? '' : v).replace(/[\u0000-\u001f]/g, ' ').trim(); if (s.length > m.max) throw err(400, `${k.replace(/_/g, ' ')} is too long`); if (k === 'sender_name' && !s) throw err(400, 'The sender name cannot be empty'); out[k] = s; }
    }
    const merged = { ...cur, ...out };
    if (merged.link_days_default > merged.link_days_max) throw err(400, 'The default link expiry cannot be longer than the maximum');
    return out;
  }
  async function saveSettings(patch, adminId) {
    const cur = await settings(true);
    const clean = cleanSettings(patch, cur);
    const next = { ...cur, ...clean };
    await q("INSERT INTO app_config(key, value, updated_by, updated_at) VALUES ('email_settings', $1::jsonb, $2, now()) ON CONFLICT (key) DO UPDATE SET value = EXCLUDED.value, updated_by = EXCLUDED.updated_by, updated_at = now()", [JSON.stringify(next), adminId || null]);
    cfgCache = null;
    return clean;
  }
  async function saveTemplate(key, patch, adminId) {
    const meta = T.BY_KEY[key]; if (!meta) throw err(404, 'Unknown email');
    const cur = await settings(true);
    const t = { ...(cur.templates[key] || {}) };
    if ('enabled' in patch) { if (typeof patch.enabled !== 'boolean') throw err(400, 'Enabled must be on or off'); if (meta.mandatory && patch.enabled === false) throw err(400, 'This email protects the account or the person receiving it, so it cannot be turned off.'); t.enabled = patch.enabled; }
    if ('subject' in patch) { const s = String(patch.subject || '').replace(/[\u0000-\u001f]/g, ' ').trim(); if (s.length > 150) throw err(400, 'The subject is too long'); if (/https?:\/\//i.test(s)) throw err(400, 'A subject cannot contain a link'); t.subject = s; }
    if ('intro' in patch) { const s = String(patch.intro || '').replace(/\r/g, '').trim(); if (s.length > 400) throw err(400, 'The intro is too long'); t.intro = s; }
    const next = { ...cur, templates: { ...cur.templates, [key]: t } };
    await q("INSERT INTO app_config(key, value, updated_by, updated_at) VALUES ('email_settings', $1::jsonb, $2, now()) ON CONFLICT (key) DO UPDATE SET value = EXCLUDED.value, updated_by = EXCLUDED.updated_by, updated_at = now()", [JSON.stringify(next), adminId || null]);
    cfgCache = null;
    return t;
  }

  // ---------- signed links ----------
  // Links in an email footer (manage preferences, unsubscribe, stop emails) carry a signed token, so they work without signing in.
  async function secret() {
    if (keyCache) return keyCache;
    if (process.env.APP_SECRET) return (keyCache = crypto.createHash('sha256').update('email|' + process.env.APP_SECRET).digest());
    await q("INSERT INTO app_secrets(key, value) VALUES ('email_key', $1) ON CONFLICT (key) DO NOTHING", [crypto.randomBytes(32).toString('hex')]);
    const r = (await q("SELECT value FROM app_secrets WHERE key = 'email_key'")).rows[0];
    return (keyCache = Buffer.from(String(r.value), 'hex'));
  }
  async function sign(obj, days) {
    const body = b64u(JSON.stringify({ ...obj, x: Math.floor(Date.now() / 1000) + Math.round(days * 86400) }));
    return body + '.' + crypto.createHmac('sha256', await secret()).update(body).digest('base64url');
  }
  async function unsign(tok) {
    const [body, mac] = String(tok || '').split('.');
    if (!body || !mac || tok.length > 600) return null;
    const want = crypto.createHmac('sha256', await secret()).update(body).digest('base64url');
    const a = Buffer.from(mac), b = Buffer.from(want);
    if (a.length !== b.length || !crypto.timingSafeEqual(a, b)) return null;
    let o; try { o = JSON.parse(Buffer.from(body, 'base64url').toString('utf8')); } catch (e) { return null; }
    return o && o.x > Date.now() / 1000 ? o : null;
  }

  // ---------- people: confirmed address, preferences ----------
  async function stateRow(userId) { return (await q('SELECT verified_at, prefs, paused_until FROM email_state WHERE user_id = $1', [userId])).rows[0] || null; }
  async function ensureState(userId) { await q('INSERT INTO email_state(user_id) VALUES ($1) ON CONFLICT (user_id) DO NOTHING', [userId]); }
  async function isVerified(userId) { try { const r = await stateRow(userId); return !!(r && r.verified_at); } catch (e) { if (missing(e)) return true; throw e; } }
  async function prefsOf(userId) {
    const cfg = await settings();
    const r = await stateRow(userId).catch((e) => { if (missing(e)) return null; throw e; });
    const p = (r && r.prefs) || {};
    const categories = {};
    for (const c of T.CATEGORIES) categories[c.key] = c.freq.includes(p.categories && p.categories[c.key]) ? p.categories[c.key] : (cfg.category_defaults[c.key] || c.def);
    return { master: p.master !== false, categories, lang: p.lang === 'ar' || p.lang === 'en' ? p.lang : null, muted_projects: Array.isArray(p.muted_projects) ? p.muted_projects.map(Number).filter(Number.isFinite).slice(0, 200) : [], paused_until: r && r.paused_until ? new Date(r.paused_until).toISOString() : null, verified: !r ? false : !!r.verified_at };
  }
  async function savePrefs(userId, patch) {
    const cfg = await settings();
    await ensureState(userId);
    const cur = (await stateRow(userId)).prefs || {};
    const next = { ...cur };
    if ('master' in patch) { if (typeof patch.master !== 'boolean') throw err(400, 'The main switch must be on or off'); next.master = patch.master; }
    if (patch.categories && typeof patch.categories === 'object') {
      next.categories = { ...(cur.categories || {}) };
      for (const c of T.CATEGORIES) if (c.key in patch.categories) {
        if (!c.freq.includes(patch.categories[c.key])) throw err(400, `${c.label}: choose ${c.freq.join(', ')}`);
        if (!cfg.categories_offered[c.key]) continue;
        next.categories[c.key] = patch.categories[c.key];
      }
    }
    if ('lang' in patch) { if (patch.lang !== null && patch.lang !== 'en' && patch.lang !== 'ar') throw err(400, 'Choose English or Arabic'); next.lang = patch.lang; }
    if ('muted_projects' in patch) { if (!Array.isArray(patch.muted_projects)) throw err(400, 'Muted projects must be a list'); next.muted_projects = [...new Set(patch.muted_projects.map(Number).filter((n) => Number.isSafeInteger(n) && n > 0))].slice(0, 200); }
    let paused = undefined;
    if ('paused_until' in patch) {
      if (patch.paused_until === null || patch.paused_until === '') paused = null;
      else { const t = Date.parse(patch.paused_until); if (Number.isNaN(t)) throw err(400, 'Choose a valid date'); if (t > Date.now() + 366 * 86400e3) throw err(400, 'Pause for up to one year'); paused = t > Date.now() ? new Date(t).toISOString() : null; }
    }
    await q('UPDATE email_state SET prefs = $2::jsonb, updated_at = now()' + (paused !== undefined ? ', paused_until = $3' : '') + ' WHERE user_id = $1', paused !== undefined ? [userId, JSON.stringify(next), paused] : [userId, JSON.stringify(next)]);
    return prefsOf(userId);
  }
  async function langOf(userId) {
    try { const p = await prefsOf(userId); if (p.lang) return p.lang; } catch (e) { /* default */ }
    try { const r = (await q('SELECT prefs FROM users WHERE id = $1', [userId])).rows[0]; return r && r.prefs && r.prefs.language === 'ar' ? 'ar' : 'en'; } catch (e) { return 'en'; }
  }

  // ---------- suppression ----------
  async function isSuppressed(email) { try { return !!(await q('SELECT 1 FROM email_suppressions WHERE email = $1', [normEmail(email)])).rows.length; } catch (e) { if (missing(e)) return false; throw e; } }
  async function suppress(email, reason, note) {
    await q('INSERT INTO email_suppressions(email, reason, note) VALUES ($1, $2, $3) ON CONFLICT (email) DO UPDATE SET reason = EXCLUDED.reason, note = EXCLUDED.note, created_at = now()', [normEmail(email), String(reason || 'manual').slice(0, 30), String(note || '').slice(0, 200)]);
  }

  // ---------- sending ----------
  const live = () => !!mailer.status().configured;
  const siteUrl = () => mailer.status().siteUrl;
  async function footerLinks(key, o, to) {
    const meta = T.BY_KEY[key], site = siteUrl(), out = {};
    if (!site) return out;
    if (key === 'report_shared' && o.shareId) {
      out.reportUrl = `${site}/email/report?t=${await sign({ k: 'abuse', s: String(o.shareId), e: to }, 120)}`;
      out.stopUrl = `${site}/email/stop?t=${await sign({ k: 'stop', e: to }, 365)}`;
    } else if (o.userId && meta && !meta.mandatory) {
      out.prefsUrl = `${site}/email/preferences?t=${await sign({ k: 'prefs', u: o.userId }, 90)}`;
      if (meta.category) { const t = await sign({ k: 'unsub', u: o.userId, c: meta.category }, 365); out.unsubUrl = `${site}/api/public/email/unsub?t=${t}`; out.unsubPage = `${site}/email/unsubscribe?t=${t}`; }
    }
    return out;
  }
  function headersFor(links) {
    return links.unsubUrl ? { 'List-Unsubscribe': `<${links.unsubUrl}>`, 'List-Unsubscribe-Post': 'List-Unsubscribe=One-Click' } : {};
  }
  // o: { to, userId, lang, data, replyTo, senderId, projectId, shareId, dedupe, defer, force }
  async function send(key, o = {}) {
    const meta = T.BY_KEY[key]; if (!meta) throw new Error('Unknown email: ' + key);
    const to = normEmail(o.to);
    if (!EMAIL_RE.test(to)) return { status: 'invalid' };
    const cfg = await settings();
    const ov = cfg.templates[key] || {};
    if (!meta.mandatory && ov.enabled === false) return { status: 'disabled' };
    if (!o.force && meta.category) {
      if (!cfg.categories_offered[meta.category]) return { status: 'not_offered' };
      if (o.userId) {
        const p = await prefsOf(o.userId);
        if (!p.verified || !p.master || p.categories[meta.category] === 'off') return { status: 'opted_out' };
        if (p.paused_until && Date.parse(p.paused_until) > Date.now()) return { status: 'paused' };
        if (o.projectId && p.muted_projects.includes(Number(o.projectId))) return { status: 'muted' };
      }
    }
    if (await isSuppressed(to)) { await record(key, o, to, '', 'suppressed', 'This address bounced, complained or was blocked'); return { status: 'suppressed' }; }
    const lang = o.lang || (o.userId ? await langOf(o.userId) : 'en');
    const links = await footerLinks(key, o, to);
    const msg = T.render(key, o.data || {}, { lang, siteUrl: siteUrl(), override: ov, brandName: cfg.sender_name, brandColor: cfg.brand_color, footerText: cfg.footer_text, legalAddress: cfg.legal_address, onBehalfOf: key === 'report_shared' ? (o.data && o.data.pm) : null, ...links });
    if (!live()) { await record(key, o, to, msg.subject, 'skipped', 'Email is not set up yet'); return { status: 'skipped' }; }
    const payload = { text: msg.text, html: msg.html, replyTo: o.replyTo || null, fromName: cfg.sender_name, headers: headersFor(links) };
    let id;
    try {
      id = store.nid();
      await q('INSERT INTO email_log(id, template, to_email, user_id, sender_id, project_id, subject, status, next_at, dedupe, payload) VALUES ($1,$2,$3,$4,$5,$6,$7,$8,now(),$9,$10::jsonb)', [id, key, to, o.userId || null, o.senderId || null, o.projectId || null, msg.subject.slice(0, 300), o.defer ? 'queued' : 'sending', o.dedupe || null, JSON.stringify(payload)]);
    } catch (e) {
      if (!missing(e)) throw e;
      // the log table arrives with the next Publish: deliver without a log so account emails keep working
      try { await mailer.send({ to, subject: msg.subject, ...payload }); return { status: 'sent' }; } catch (x) { return { status: 'failed', error: String(x.message).slice(0, 120) }; }
    }
    if (o.defer) return { status: 'queued', id };
    return deliver(id);
  }
  async function record(key, o, to, subject, status, error) {
    try { await q('INSERT INTO email_log(id, template, to_email, user_id, sender_id, project_id, subject, status, error, dedupe) VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10)', [store.nid(), key, to, o.userId || null, o.senderId || null, o.projectId || null, String(subject || '').slice(0, 300), status, error || '', o.dedupe || null]); } catch (e) { if (!missing(e)) console.error('email log', e.message); }
  }
  // one delivery attempt for a logged message
  async function deliver(id) {
    const row = (await q('SELECT * FROM email_log WHERE id = $1', [id])).rows[0];
    if (!row) return { status: 'missing' };
    const attempts = Number(row.attempts) + 1;
    const p = row.payload || {};
    try {
      const r = await mailer.send({ to: row.to_email, subject: row.subject, text: p.text, html: p.html, replyTo: p.replyTo, fromName: p.fromName, headers: p.headers, tags: [{ name: 'template', value: row.template }] });
      await q("UPDATE email_log SET status = 'sent', attempts = $2, provider_id = $3, sent_at = now(), error = '', payload = '{}'::jsonb, next_at = NULL WHERE id = $1", [id, attempts, (r && r.id) || null]);
      return { status: 'sent', id };
    } catch (e) {
      const code = Number(e && e.status) || 0;
      const permanent = code >= 400 && code < 500 && code !== 408 && code !== 429;
      const msg = String((e && e.message) || 'Delivery failed').slice(0, 200);
      if (permanent || attempts >= MAX_ATTEMPTS) {
        await q("UPDATE email_log SET status = 'failed', attempts = $2, error = $3, next_at = NULL" + (SECURITY.has(row.template) ? ", payload = '{}'::jsonb" : '') + ' WHERE id = $1', [id, attempts, msg]);
        return { status: 'failed', id, error: msg };
      }
      const wait = BACKOFF_MIN[Math.min(attempts - 1, BACKOFF_MIN.length - 1)];
      await q("UPDATE email_log SET status = 'queued', attempts = $2, error = $3, next_at = now() + ($4 || ' minutes')::interval WHERE id = $1", [id, attempts, msg, String(wait)]);
      return { status: 'queued', id, error: msg };
    }
  }
  // Called every minute. Takes the messages that are due, so two overlapping runs never send the same one twice.
  async function processQueue(limit = 20) {
    let rows;
    try {
      await q("UPDATE email_log SET status = 'queued' WHERE status = 'sending' AND created_at < now() - interval '10 minutes'");
      rows = (await q("UPDATE email_log SET status = 'sending' WHERE id IN (SELECT id FROM email_log WHERE status = 'queued' AND (next_at IS NULL OR next_at <= now()) ORDER BY created_at LIMIT $1) AND status = 'queued' RETURNING id", [limit])).rows;
    } catch (e) { if (missing(e)) return 0; throw e; }
    for (const r of rows) { try { await deliver(r.id); } catch (e) { console.error('email deliver', e.message); } }
    return rows.length;
  }
  const prune = () => q("DELETE FROM email_log WHERE created_at < now() - interval '90 days'").then(() => q("DELETE FROM email_tokens WHERE expires_at < now() - interval '2 days'")).then(() => q("DELETE FROM report_shares WHERE expires_at < now() - interval '30 days'")).catch((e) => { if (!missing(e)) console.error('email prune', e.message); });

  // ---------- confirming an address ----------
  async function sendVerification(userId) {
    const u = (await q('SELECT id, name, email FROM users WHERE id = $1', [userId])).rows[0];
    if (!u) throw err(404, 'Account not found');
    await ensureState(userId);
    if (await isVerified(userId)) return { status: 'verified' };
    const recent = Number((await q("SELECT count(*) AS n FROM email_tokens WHERE user_id = $1 AND kind = 'verify' AND created_at > now() - interval '1 hour'", [userId])).rows[0].n);
    if (recent >= 3) throw err(429, 'A confirmation email was sent a moment ago. Check your inbox, or wait a few minutes and try again.');
    const token = crypto.randomBytes(32).toString('hex');
    await q("INSERT INTO email_tokens(token_hash, user_id, kind, email, expires_at) VALUES ($1, $2, 'verify', $3, now() + interval '48 hours')", [sha(token), userId, normEmail(u.email)]);
    const site = siteUrl();
    return send('verify_email', { to: u.email, userId, data: { name: String(u.name || '').split(' ')[0], url: `${site}/email/verify?t=${token}`, hours: 48 } });
  }
  async function confirm(token) {
    token = String(token || '');
    if (!/^[0-9a-f]{64}$/.test(token)) return { ok: false };
    const used = (await q("UPDATE email_tokens SET used_at = now() WHERE token_hash = $1 AND kind = 'verify' AND used_at IS NULL AND expires_at > now() RETURNING user_id, email", [sha(token)])).rows[0];
    if (!used) return { ok: false };
    await q('INSERT INTO email_state(user_id, verified_at) VALUES ($1, now()) ON CONFLICT (user_id) DO UPDATE SET verified_at = COALESCE(email_state.verified_at, now()), updated_at = now()', [used.user_id]);
    return { ok: true, email: used.email };
  }

  // ---------- provider events (delivered, bounced, complained) ----------
  function verifyWebhook(headers, raw) {
    const sec = process.env.RESEND_WEBHOOK_SECRET; if (!sec) return false;
    const id = headers['svix-id'], ts = headers['svix-timestamp'], sig = headers['svix-signature'];
    if (!id || !ts || !sig || Math.abs(Date.now() / 1000 - Number(ts)) > 300) return false;
    const want = crypto.createHmac('sha256', Buffer.from(sec.replace(/^whsec_/, ''), 'base64')).update(`${id}.${ts}.${raw}`).digest('base64');
    return String(sig).split(' ').some((part) => { const [v, s] = part.split(','); if (v !== 'v1' || !s) return false; const a = Buffer.from(s), b = Buffer.from(want); return a.length === b.length && crypto.timingSafeEqual(a, b); });
  }
  async function onProviderEvent(ev) {
    const type = String(ev && ev.type || ''), d = (ev && ev.data) || {}, pid = d.email_id;
    const to = normEmail(Array.isArray(d.to) ? d.to[0] : d.to);
    const map = { 'email.delivered': 'delivered', 'email.bounced': 'bounced', 'email.complained': 'complained' };
    if (!map[type]) return { ok: true, ignored: true };
    if (pid) await q('UPDATE email_log SET status = $2, error = $3 WHERE provider_id = $1', [pid, map[type], type === 'email.bounced' ? String((d.bounce && (d.bounce.message || d.bounce.type)) || 'Bounced').slice(0, 200) : '']);
    if (to && type === 'email.bounced' && !(d.bounce && /transient|temporary/i.test(String(d.bounce.type || '')))) await suppress(to, 'bounce', 'Provider reported a bounce');
    if (to && type === 'email.complained') await suppress(to, 'complaint', 'The reader marked an email as spam');
    return { ok: true };
  }

  // ---------- health of the sending domain (read only, best effort) ----------
  async function domainHealth() {
    const dns = require('dns').promises, domain = mailer.fromDomain();
    if (!domain) return { domain: '', checks: [] };
    const txt = async (name) => { try { return await Promise.race([dns.resolveTxt(name).then((a) => a.map((x) => x.join(''))), new Promise((ok) => setTimeout(() => ok(null), 3000))]); } catch (e) { return null; } };
    const parts = domain.split('.'), parent = parts.length > 2 ? parts.slice(1).join('.') : domain;
    const spf = (await txt(domain)) || (await txt('send.' + domain));
    const dmarc = (await txt('_dmarc.' + domain)) || (parent !== domain ? await txt('_dmarc.' + parent) : null);
    let dkim = null; for (const sel of ['resend', 'selector1', 'google', 'pm', 'k1']) { dkim = await txt(`${sel}._domainkey.${domain}`) || (parent !== domain ? await txt(`${sel}._domainkey.${parent}`) : null); if (dkim && dkim.length) break; }
    const lvl = (v, test) => (v === null ? 'unknown' : v.some(test) ? 'ok' : 'warn');
    return { domain, checks: [
      { id: 'SPF', level: lvl(spf, (x) => /^v=spf1/i.test(x)), note: 'Says which servers may send for the domain.' },
      { id: 'DKIM', level: lvl(dkim, (x) => /p=/.test(x)), note: 'Signs each message. The provider shows the exact record to add.' },
      { id: 'DMARC', level: lvl(dmarc, (x) => /^v=DMARC1/i.test(x)), note: 'Tells mailboxes what to do with mail that fails the checks. Start with p=none, then tighten.' },
    ] };
  }

  Object.assign(svc, { settings, saveSettings, saveTemplate, cleanSettings, sign, unsign, stateRow, ensureState, isVerified, prefsOf, savePrefs, langOf, isSuppressed, suppress, send, deliver, processQueue, prune, sendVerification, confirm, verifyWebhook, onProviderEvent, domainHealth, live, siteUrl, missing, err, normEmail, EMAIL_RE, db, store, ops, q, opts });
  CURRENT = svc;
  return svc;
}

const current = () => CURRENT;
module.exports = { createEmail, current, DEFAULTS, normEmail, EMAIL_RE, missing, err };
