// Sharing a report with a client. The browser builds the file (Word, Excel, PowerPoint or PDF) exactly as it does for a
// download and sends it here. The server keeps it behind a long random link, with an expiry and an optional passcode,
// and emails the link from the platform address with the project manager's name in the subject and the body. The
// reader needs no account. Every send is limited per day and per message, and a reader can report or stop these emails.
'use strict';
const crypto = require('crypto');
const T = require('./templates');
const { err, missing, normEmail, EMAIL_RE } = require('./index');

const sha = (s) => crypto.createHash('sha256').update(String(s)).digest('hex');
const scrypt = (pw, salt) => new Promise((ok, no) => crypto.scrypt(pw, salt, 32, { N: 16384, r: 8, p: 1 }, (e, k) => (e ? no(e) : ok(k.toString('hex')))));
const MIME = {
  docx: 'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
  xlsx: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
  pptx: 'application/vnd.openxmlformats-officedocument.presentationml.presentation',
  pdf: 'application/pdf', md: 'text/markdown; charset=utf-8', csv: 'text/csv; charset=utf-8',
};
const KINDS = ['report', 'minutes', 'closure'];

function createShares({ svc, api }) {
  const q = svc.q;
  const tries = new Map();   // passcode attempts per share and address, kept in memory
  setInterval(() => { const n = Date.now(); for (const [k, v] of tries) if (n - v.at > 15 * 60e3) tries.delete(k); }, 60e3).unref();
  const tooMany = (key, max) => { const v = tries.get(key) || { n: 0, at: Date.now() }; if (Date.now() - v.at > 15 * 60e3) { v.n = 0; v.at = Date.now(); } tries.set(key, v); return v.n >= max; };
  const note = (key) => { const v = tries.get(key) || { n: 0, at: Date.now() }; v.n++; tries.set(key, v); };

  // the file has to be what its name says. Office files are zip archives, a PDF starts with %PDF, text has no zero bytes.
  function checkFile(f, maxBytes) {
    if (!f || !f.buffer || !f.buffer.length) throw err(400, 'Attach the report file to share.');
    if (f.buffer.length > maxBytes) throw err(413, `The file is larger than ${Math.round(maxBytes / 1048576)} MB. Send a smaller report or share it as a link from a download.`);
    const ext = String(f.name || '').toLowerCase().split('.').pop();
    if (!MIME[ext]) throw err(400, 'This file type cannot be shared. Use Word, Excel, PowerPoint, PDF, Markdown or CSV.');
    const b = f.buffer;
    if (['docx', 'xlsx', 'pptx'].includes(ext) && !(b[0] === 0x50 && b[1] === 0x4b && b[2] === 3 && b[3] === 4)) throw err(400, 'The file is not a valid Office document.');
    if (ext === 'pdf' && b.slice(0, 5).toString('latin1') !== '%PDF-') throw err(400, 'The file is not a valid PDF.');
    if (['md', 'csv'].includes(ext) && b.includes(0)) throw err(400, 'The file is not a valid text file.');
    return ext;
  }
  function parseRecipients(raw) {
    let list = [];
    if (Array.isArray(raw)) list = raw; else { const s = String(raw || '').trim(); if (s.startsWith('[')) { try { list = JSON.parse(s); } catch (e) { list = []; } } else list = s.split(/[,;\s]+/); }
    const out = [], seen = new Set();
    for (const x of list) { const e = normEmail(x); if (!e) continue; if (!EMAIL_RE.test(e)) throw err(400, `"${String(x).slice(0, 60)}" is not a valid email address.`); if (!seen.has(e)) { seen.add(e); out.push(e); } }
    return out;
  }

  // fd: the parsed multipart form. Fields: file, kind, title, project_id, report_type, period, status_line, message, recipients,
  // days, passcode, mode (email or link), lang.
  async function create(user, fd, { origin }) {
    const cfg = await svc.settings();
    const get = (k) => { const v = fd.get(k); return v && typeof v === 'object' ? null : (v == null ? '' : String(v)); };
    const file = fd.get('file');
    const ext = checkFile(file && file.buffer ? file : null, cfg.max_file_mb * 1048576);
    const kind = KINDS.includes(get('kind')) ? get('kind') : 'report';
    const title = T.plain(get('title') || String(file.name || '').replace(/\.[^.]+$/, ''), 120);
    if (!title) throw err(400, 'Give the report a title.');
    const mode = get('mode') === 'link' ? 'link' : 'email';
    const recipients = parseRecipients(get('recipients'));
    if (mode === 'email' && !recipients.length) throw err(400, 'Add at least one email address.');
    if (recipients.length > cfg.max_recipients) throw err(400, `You can send to ${cfg.max_recipients} people at a time.`);
    const message = T.note(get('message'), 500);
    if (T.asksForSecrets(message)) throw err(400, 'The message asks the reader for a password, code or payment details. Remove that part. The platform sends this email under its own name, so it cannot carry that request.');
    let projectId = null, projectName = T.plain(get('project_name'), 120);
    if (get('project_id')) {
      projectId = Number(get('project_id'));
      if (!Number.isSafeInteger(projectId) || projectId <= 0) throw err(400, 'Choose a valid project.');
      const name = await api.runAs({ user, fn: async (h) => h.P(projectId).p.name }).catch(() => null);
      if (!name) throw err(403, 'You do not have access to that project.');
      projectName = T.plain(name, 120);
    }
    if (mode === 'email') {
      if (!svc.live()) throw err(400, 'Email is not set up yet. Copy the link instead, or ask the administrator to turn email on.');
      if (cfg.require_verified_for_share && !(await svc.isVerified(user.id))) throw err(403, 'Confirm your email address first. Open Account settings, then Email, and send yourself the confirmation link.');
      const st = await svc.stateRow(user.id).catch(() => null);
      if (st && st.prefs && st.prefs.share_blocked) throw err(403, 'Sharing by email is paused for your account. Contact support.');
      const today = Number((await q("SELECT count(*) AS n FROM email_log WHERE template = 'report_shared' AND sender_id = $1 AND created_at > date_trunc('day', now()) AND status NOT IN ('skipped','suppressed','invalid')", [user.id])).rows[0].n);
      if (today + recipients.length > cfg.daily_cap) throw err(429, `You can send ${cfg.daily_cap} report emails a day. ${Math.max(0, cfg.daily_cap - today)} left today.`);
    }
    const days = Math.min(cfg.link_days_max, Math.max(1, parseInt(get('days'), 10) || cfg.link_days_default));
    let salt = null, hash = null;
    const pass = get('passcode');
    if (pass) {
      if (!cfg.passcode_allowed) throw err(400, 'Passcodes are turned off.');
      if (pass.length < 4 || pass.length > 40) throw err(400, 'Use a passcode of 4 to 40 characters.');
      salt = crypto.randomBytes(16).toString('hex'); hash = await scrypt(pass, salt);
    }
    const statusLine = cfg.status_in_body_allowed && get('include_status') === '1' ? T.plain(get('status_line'), 100) : '';
    const token = crypto.randomBytes(32).toString('hex');
    const id = svc.store.nid();
    const expires = new Date(Date.now() + days * 86400e3);
    try {
      await q('INSERT INTO report_shares(id, token_hash, owner_id, project_id, kind, title, project_name, report_type, period, status_line, message, filename, mime, size, data, recipients, passcode_salt, passcode_hash, expires_at) VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,$13,$14,$15,$16::jsonb,$17,$18,$19)',
        [id, sha(token), user.id, projectId, kind, title, projectName, T.plain(get('report_type'), 60), T.plain(get('period'), 60), statusLine, message, String(file.name).replace(/[^\w .()\-؀-ۿ]/g, '_').slice(0, 120) || ('report.' + ext), MIME[ext], file.buffer.length, file.buffer, JSON.stringify(recipients), salt, hash, expires]);
    } catch (e) { if (missing(e)) throw err(503, 'Sharing needs a database update that is not in place yet. Publish the latest version, then try again.'); throw e; }
    const site = svc.siteUrl() || origin;
    const link = `${site}/r/${token}`;
    const lang = get('lang') === 'ar' ? 'ar' : 'en';
    const results = [];
    if (mode === 'email') {
      const data = { pm: user.name, title, project: projectName, report_type: get('report_type'), period: get('period'), status_line: statusLine, shared_on: T.day(new Date(), lang), expires: T.day(expires, lang), url: link, message, passcode: !!hash, kind };
      await Promise.all(recipients.map(async (to) => {
        try { const r = await svc.send('report_shared', { to, lang, data, replyTo: cfg.reply_to_pm ? user.email : null, senderId: user.id, projectId, shareId: id }); results.push({ email: to, status: r.status }); }
        catch (e) { results.push({ email: to, status: 'failed' }); }
      }));
    }
    return { id: String(id), link, expires_at: expires.toISOString(), protected: !!hash, mode, results, sent: results.filter((r) => r.status === 'sent' || r.status === 'queued').length };
  }

  async function mine(user, projectId) {
    try {
      const rows = (await q('SELECT id, kind, title, project_id, project_name, recipients, expires_at, revoked_at, views, downloads, passcode_hash IS NOT NULL AS protected, created_at FROM report_shares WHERE owner_id = $1' + (projectId ? ' AND project_id = $2' : '') + ' ORDER BY created_at DESC LIMIT 100', projectId ? [user.id, projectId] : [user.id])).rows;
      return { shares: rows.map((r) => ({ id: String(r.id), kind: r.kind, title: r.title, project_id: r.project_id ? Number(r.project_id) : null, project: r.project_name, recipients: r.recipients || [], expires_at: r.expires_at, revoked: !!r.revoked_at, expired: new Date(r.expires_at) < new Date(), views: r.views, downloads: r.downloads, protected: !!r.protected, created_at: r.created_at })) };
    } catch (e) { if (missing(e)) return { shares: [], available: false }; throw e; }
  }
  async function revoke(user, id) {
    const r = await q('UPDATE report_shares SET revoked_at = now() WHERE id = $1 AND owner_id = $2 AND revoked_at IS NULL RETURNING id', [Number(id), user.id]);
    if (!r.rows.length) throw err(404, 'This shared link was not found or is already turned off.');
    return { ok: true };
  }

  // ---------- the public side ----------
  const GONE = () => err(404, 'This link is no longer available. Ask the sender for a new one.');
  async function find(token) {
    token = String(token || '');
    if (!/^[0-9a-f]{64}$/.test(token)) throw GONE();
    let r;
    try { r = (await q('SELECT s.id, s.kind, s.title, s.project_name, s.report_type, s.period, s.status_line, s.message, s.filename, s.size, s.expires_at, s.revoked_at, s.passcode_salt, s.passcode_hash, s.created_at, u.name AS owner_name FROM report_shares s JOIN users u ON u.id = s.owner_id WHERE s.token_hash = $1', [sha(token)])).rows[0]; }
    catch (e) { if (missing(e)) throw GONE(); throw e; }
    if (!r || r.revoked_at || new Date(r.expires_at) < new Date()) throw GONE();
    return r;
  }
  async function view(token) {
    const r = await find(token);
    await q('UPDATE report_shares SET views = views + 1, last_viewed_at = now() WHERE id = $1', [r.id]).catch(() => {});
    const prot = !!r.passcode_hash;
    const base = { protected: prot, kind: r.kind, title: r.title, shared_by: r.owner_name, expires_at: r.expires_at };
    if (prot) return base;
    return { ...base, project: r.project_name, report_type: r.report_type, period: r.period, status_line: r.status_line, message: r.message, filename: r.filename, size: r.size, shared_on: r.created_at };
  }
  // Returns the file when there is no passcode, or when the right one is given. Wrong guesses are limited per address and per link.
  async function file(token, passcode, ip) {
    const r = await find(token);
    if (r.passcode_hash) {
      const k1 = `${r.id}|${ip || ''}`, k2 = `${r.id}|all`;
      if (tooMany(k1, 5) || tooMany(k2, 30)) throw Object.assign(err(429, 'Too many wrong passcodes. Wait a few minutes and try again.'), { retryAfter: 900 });
      const got = await scrypt(String(passcode || ''), r.passcode_salt);
      const ok = got.length === r.passcode_hash.length && crypto.timingSafeEqual(Buffer.from(got), Buffer.from(r.passcode_hash));
      if (!ok) { note(k1); note(k2); throw err(403, 'That passcode is not correct.'); }
    }
    const d = (await q('SELECT data, mime, filename FROM report_shares WHERE id = $1', [r.id])).rows[0];
    await q('UPDATE report_shares SET downloads = downloads + 1 WHERE id = $1', [r.id]).catch(() => {});
    return { buffer: Buffer.isBuffer(d.data) ? d.data : Buffer.from(d.data), mime: d.mime, filename: d.filename };
  }

  // ---------- readers using the links in the email footer ----------
  async function reportAbuse(token, ip) {
    const o = await svc.unsign(token);
    if (!o || o.k !== 'abuse') throw err(400, 'This link is not valid or has expired.');
    const s = (await q('SELECT id, owner_id FROM report_shares WHERE id = $1', [Number(o.s)]).catch(() => ({ rows: [] }))).rows[0];
    const dup = (await q("SELECT 1 FROM email_abuse WHERE share_id = $1 AND to_email = $2", [Number(o.s), o.e]).catch(() => ({ rows: [] }))).rows.length;
    if (!dup) await q('INSERT INTO email_abuse(id, share_id, owner_id, to_email, template, reason, ip) VALUES ($1,$2,$3,$4,$5,$6,$7)', [svc.store.nid(), Number(o.s), s ? s.owner_id : null, o.e, 'report_shared', 'reported by the reader', String(ip || '').slice(0, 60)]);
    if (s) {
      await q('UPDATE report_shares SET revoked_at = COALESCE(revoked_at, now()) WHERE id = $1', [s.id]);
      // three different readers in a week pause this person's sharing until a super admin looks at it
      const n = Number((await q("SELECT count(DISTINCT to_email) AS n FROM email_abuse WHERE owner_id = $1 AND created_at > now() - interval '7 days'", [s.owner_id])).rows[0].n);
      if (n >= 3) { await svc.ensureState(s.owner_id); const cur = (await svc.stateRow(s.owner_id)).prefs || {}; await q('UPDATE email_state SET prefs = $2::jsonb WHERE user_id = $1', [s.owner_id, JSON.stringify({ ...cur, share_blocked: true })]); }
    }
    await svc.suppress(o.e, 'complaint', 'The reader reported a shared report email');
    return { ok: true };
  }
  async function stop(token) {
    const o = await svc.unsign(token);
    if (!o || o.k !== 'stop') throw err(400, 'This link is not valid or has expired.');
    await svc.suppress(o.e, 'stopped', 'The reader asked to stop emails like this');
    return { ok: true };
  }

  return { create, mine, revoke, view, file, reportAbuse, stop, MIME, checkFile };
}

module.exports = { createShares };
