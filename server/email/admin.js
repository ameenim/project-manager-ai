// The super admin side of email, mounted under /api/admin/email. Settings, the template catalog with a live preview and a
// test send, the delivery log, the suppression list, and the reports from readers. Every change is written to the audit log.
// Secrets (the provider key, the webhook secret) are only ever shown as set or not set.
'use strict';
const mailer = require('../mailer');
const T = require('./templates');
const { err, missing } = require('./index');

const SAMPLE = {
  verify_email: { name: 'Sara', url: 'https://example.com/email/verify?t=sample', hours: 48 },
  reset_password: { name: 'Sara', url: 'https://example.com/login.html#reset=sample', minutes: 30 },
  password_changed: { name: 'Sara', when: 'December 8, 2026', url: 'https://example.com/login.html' },
  report_shared: { pm: 'Ameen Ibrahim', title: 'Weekly Status Report', project: 'Customer Portal Upgrade', report_type: 'Status report', period: 'Dec 1 to Dec 7, 2026', status_line: 'On track, 62% complete', shared_on: 'December 8, 2026', expires: 'January 7, 2027', url: 'https://example.com/r/sample', message: 'Hi team, here is this week\'s update. Call me if anything is unclear.', passcode: true, kind: 'report' },
  project_invite: { name: 'Sara', pm: 'Ameen Ibrahim', project: 'Customer Portal Upgrade', role: 'editor', url: 'https://example.com/app.html' },
  org_invite: { admin: 'Ameen Ibrahim', org: 'Acme Projects', role: 'project_manager', url: 'https://example.com/app.html' },
  handover: { name: 'Sara', project: 'Customer Portal Upgrade', org: 'Acme Projects', url: 'https://example.com/app.html' },
  late_tasks: { name: 'Sara', project: 'Customer Portal Upgrade', n: 3, kind: 'tasks', items: [{ title: 'Finish login screens', due: '2026-12-01', late_days: 7 }, { title: 'Review test plan', due: '2026-12-03', late_days: 5 }], url: 'https://example.com/app.html' },
  digest: { name: 'Sara', date: '2026-12-08', sections: [{ project: 'Customer Portal Upgrade', late_tasks: 3, late_payments: 1 }, { project: 'Data Migration', late_tasks: 1, late_payments: 0 }], plan: 'Your trial ends soon.', url: 'https://example.com/app.html' },
  trial_ending: { name: 'Sara', days: 3, url: 'https://example.com/app.html#/account' },
  ai_units_low: { name: 'Sara', pct: 80, url: 'https://example.com/app.html#/account' },
};

function register({ on, audit, idOf, page, like }, { svc }) {
  const q = svc.q;
  const num = (v) => Number(v || 0);

  on('GET', '/email', async () => {
    const cfg = await svc.settings(true);
    const st = mailer.status();
    let stats = { sent7: 0, failed7: 0, bounced7: 0, queued: 0, suppressed: 0, open_abuse: 0 }, available = true;
    try {
      const r = (await q("SELECT count(*) FILTER (WHERE status IN ('sent','delivered') AND created_at > now() - interval '7 days') AS sent7, count(*) FILTER (WHERE status = 'failed' AND created_at > now() - interval '7 days') AS failed7, count(*) FILTER (WHERE status IN ('bounced','complained') AND created_at > now() - interval '7 days') AS bounced7, count(*) FILTER (WHERE status IN ('queued','sending')) AS queued FROM email_log")).rows[0];
      stats = { sent7: num(r.sent7), failed7: num(r.failed7), bounced7: num(r.bounced7), queued: num(r.queued), suppressed: num((await q('SELECT count(*) AS n FROM email_suppressions')).rows[0].n), open_abuse: num((await q("SELECT count(*) AS n FROM email_abuse WHERE status = 'open'")).rows[0].n) };
    } catch (e) { if (missing(e)) available = false; else throw e; }
    return {
      available,
      provider: { name: 'Resend', configured: st.configured, api_key: !!process.env.RESEND_API_KEY, from_address: st.from_address, from_domain: st.from_domain, site_url: st.siteUrl || null, webhook_secret: st.webhook, note: 'The provider key, sender address and site address are set in Replit Secrets (RESEND_API_KEY, MAIL_FROM, SITE_URL, RESEND_WEBHOOK_SECRET). They are never shown here.' },
      settings: cfg, stats,
      categories: T.CATEGORIES,
      templates: T.CATALOG.map((c) => ({ ...c, override: cfg.templates[c.key] || {}, enabled: c.mandatory ? true : (cfg.templates[c.key] || {}).enabled !== false })),
    };
  });
  on('GET', '/email/domain', async () => svc.domainHealth());
  on('PUT', '/email/settings', async ({ admin, body }) => { const done = await svc.saveSettings(body.settings || body, admin.id); await audit(admin, 'email.settings', 'email', done); return { settings: await svc.settings(true) }; });
  on('PUT', '/email/templates/(\\w+)', async ({ m, admin, body }) => { const t = await svc.saveTemplate(m[1], body, admin.id); await audit(admin, 'email.template', m[1], t); return { template: t }; });

  // a preview with sample data, in either language. The HTML is shown in a sandboxed frame by the page.
  on('GET', '/email/preview', async ({ query }) => {
    const key = String(query.key || ''); if (!T.BY_KEY[key]) throw err(404, 'Unknown email');
    const cfg = await svc.settings();
    const lang = query.lang === 'ar' ? 'ar' : 'en';
    const meta = T.BY_KEY[key];
    const links = meta.mandatory ? {} : { prefsUrl: 'https://example.com/email/preferences?t=sample', unsubPage: 'https://example.com/email/unsubscribe?t=sample' };
    if (key === 'report_shared') Object.assign(links, { reportUrl: 'https://example.com/email/report?t=sample', stopUrl: 'https://example.com/email/stop?t=sample' });
    const r = T.render(key, SAMPLE[key], { lang, siteUrl: mailer.status().siteUrl, override: cfg.templates[key] || {}, brandName: cfg.sender_name, brandColor: cfg.brand_color, footerText: cfg.footer_text, legalAddress: cfg.legal_address, onBehalfOf: key === 'report_shared' ? 'Ameen Ibrahim' : null, ...links });
    return { subject: r.subject, html: r.html, text: r.text };
  });
  // a test goes only to the address of the super admin who asks, so it can never be used to mail someone else
  on('POST', '/email/test', async ({ admin, body }) => {
    const key = String(body.key || ''); if (!T.BY_KEY[key]) throw err(404, 'Unknown email');
    if (!svc.live()) throw err(400, 'Email is not set up yet. Add RESEND_API_KEY, MAIL_FROM and SITE_URL in Replit Secrets.');
    const r = await svc.send(key, { to: admin.email, userId: admin.id, lang: body.lang === 'ar' ? 'ar' : 'en', data: SAMPLE[key], force: true, senderId: admin.id });
    await audit(admin, 'email.test', key, { status: r.status });
    return { status: r.status, to: admin.email, error: r.error || null };
  });

  on('GET', '/email/log', async ({ query }) => {
    const { size, offset, page: p } = page(query, 50);
    const w = [], params = [];
    if (query.status) { params.push(String(query.status).slice(0, 20)); w.push(`status = $${params.length}`); }
    if (query.template) { params.push(String(query.template).slice(0, 40)); w.push(`template = $${params.length}`); }
    if (query.q) { params.push(like(query.q)); w.push(`(to_email ILIKE $${params.length} OR subject ILIKE $${params.length})`); }
    const where = w.length ? 'WHERE ' + w.join(' AND ') : '';
    try {
      const total = num((await q(`SELECT count(*) AS c FROM email_log ${where}`, params)).rows[0].c);
      const rows = (await q(`SELECT l.id, l.template, l.to_email, l.subject, l.status, l.error, l.attempts, l.created_at, l.sent_at, (l.payload ? 'text') AS retryable, u.email AS sender_email FROM email_log l LEFT JOIN users u ON u.id = l.sender_id ${where.replace(/\b(status|template|to_email|subject)\b/g, 'l.$1')} ORDER BY l.created_at DESC, l.id DESC LIMIT ${size} OFFSET ${offset}`, params)).rows;
      return { total, page: p, size, entries: rows.map((r) => ({ id: r.id, template: r.template, to: r.to_email, subject: r.subject, status: r.status, error: r.error, attempts: r.attempts, at: r.created_at, sent_at: r.sent_at, sender: r.sender_email || null, retryable: !!r.retryable && ['failed', 'queued'].includes(r.status) })) };
    } catch (e) { if (missing(e)) return { total: 0, page: 1, size, entries: [], available: false }; throw e; }
  });
  on('POST', '/email/log/(\\d+)/retry', async ({ m, admin }) => {
    const id = idOf(m[1]);
    const r = (await q("UPDATE email_log SET status = 'queued', next_at = now(), attempts = 0, error = '' WHERE id = $1 AND status IN ('failed','queued') AND payload ? 'text' RETURNING id", [id])).rows[0];
    if (!r) throw err(400, 'This message cannot be sent again, because its content was not kept.');
    await audit(admin, 'email.retry', `email:${id}`, {});
    const out = await svc.deliver(id);
    return { status: out.status, error: out.error || null };
  });

  on('GET', '/email/suppressions', async ({ query }) => {
    const { size, offset, page: p } = page(query, 50);
    const params = []; let where = '';
    if (query.q) { params.push(like(query.q)); where = `WHERE email ILIKE $1`; }
    try {
      const total = num((await q(`SELECT count(*) AS c FROM email_suppressions ${where}`, params)).rows[0].c);
      const rows = (await q(`SELECT email, reason, note, created_at FROM email_suppressions ${where} ORDER BY created_at DESC LIMIT ${size} OFFSET ${offset}`, params)).rows;
      return { total, page: p, size, entries: rows.map((r) => ({ email: r.email, reason: r.reason, note: r.note, at: r.created_at })) };
    } catch (e) { if (missing(e)) return { total: 0, page: 1, size, entries: [], available: false }; throw e; }
  });
  on('POST', '/email/suppressions', async ({ admin, body }) => {
    const e = svc.normEmail(body.email); if (!svc.EMAIL_RE.test(e)) throw err(400, 'Enter a valid email address.');
    await svc.suppress(e, 'manual', body.note); await audit(admin, 'email.suppress', e, {}); return { ok: true };
  });
  on('DELETE', '/email/suppressions/(.+)', async ({ m, admin }) => {
    const e = svc.normEmail(decodeURIComponent(m[1]));
    await q('DELETE FROM email_suppressions WHERE email = $1', [e]); await audit(admin, 'email.unsuppress', e, {}); return { ok: true };
  });

  on('GET', '/email/abuse', async ({ query }) => {
    const { size, offset, page: p } = page(query, 50);
    try {
      const rows = (await q(`SELECT a.id, a.share_id, a.owner_id, a.to_email, a.reason, a.status, a.created_at, u.name AS owner_name, u.email AS owner_email, s.title, COALESCE(es.prefs ->> 'share_blocked', 'false') AS blocked FROM email_abuse a LEFT JOIN users u ON u.id = a.owner_id LEFT JOIN report_shares s ON s.id = a.share_id LEFT JOIN email_state es ON es.user_id = a.owner_id ORDER BY a.created_at DESC LIMIT ${size} OFFSET ${offset}`)).rows;
      const total = num((await q('SELECT count(*) AS c FROM email_abuse')).rows[0].c);
      return { total, page: p, size, entries: rows.map((r) => ({ id: r.id, share_id: r.share_id, owner_id: r.owner_id, owner: r.owner_name, owner_email: r.owner_email, reader: r.to_email, title: r.title || '', status: r.status, blocked: r.blocked === 'true', at: r.created_at })) };
    } catch (e) { if (missing(e)) return { total: 0, page: 1, size, entries: [], available: false }; throw e; }
  });
  on('POST', '/email/abuse/(\\d+)', async ({ m, admin, body }) => {
    const id = idOf(m[1]);
    const a = (await q('SELECT id, owner_id FROM email_abuse WHERE id = $1', [id])).rows[0]; if (!a) throw err(404, 'Report not found');
    const act = String(body.action || '');
    if (act === 'dismiss') await q("UPDATE email_abuse SET status = 'dismissed' WHERE id = $1", [id]);
    else if (act === 'block_sender' || act === 'unblock_sender') {
      if (!a.owner_id) throw err(400, 'This report has no sender.');
      await svc.ensureState(a.owner_id);
      const cur = (await svc.stateRow(a.owner_id)).prefs || {};
      await q('UPDATE email_state SET prefs = $2::jsonb WHERE user_id = $1', [a.owner_id, JSON.stringify({ ...cur, share_blocked: act === 'block_sender' })]);
      await q('UPDATE email_abuse SET status = $2 WHERE id = $1', [id, act === 'block_sender' ? 'blocked' : 'dismissed']);
    } else throw err(400, 'Choose dismiss, block or unblock');
    await audit(admin, 'email.abuse', `abuse:${id}`, { action: act });
    return { ok: true };
  });

  // what one person has chosen, read only, for support
  on('GET', '/email/users/(\\d+)', async ({ m }) => {
    const id = idOf(m[1]);
    const u = (await q('SELECT email FROM users WHERE id = $1', [id])).rows[0]; if (!u) throw err(404, 'User not found');
    const p = await svc.prefsOf(id);
    const recent = (await q('SELECT template, subject, status, created_at FROM email_log WHERE user_id = $1 ORDER BY created_at DESC LIMIT 10', [id]).catch(() => ({ rows: [] }))).rows;
    return { email: u.email, verified: p.verified, master: p.master, categories: p.categories, paused_until: p.paused_until, muted_projects: p.muted_projects.length, suppressed: await svc.isSuppressed(u.email), recent: recent.map((r) => ({ template: r.template, subject: r.subject, status: r.status, at: r.created_at })) };
  });
}

module.exports = { register, SAMPLE };
