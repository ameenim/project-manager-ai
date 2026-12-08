// The HTTP side of email. Three groups:
//   public(): no sign in. The shared report page, the links in email footers, and the provider's delivery events.
//   route(): signed in. A person's email settings, confirming the address, and the reports they shared.
// Report files are sent from app.js (multipart), and the super admin side lives in ./admin.js.
'use strict';
const T = require('./templates');
const { err, missing } = require('./index');

function createRoutes({ svc, shares }) {
  const json = (io, res, status, data, extra) => io.json(res, status, data, extra);
  const readJson = async (io, req, limit = 16 * 1024) => {
    const raw = await io.readBody(req, limit);
    if (!raw.length) return {};
    try { const b = JSON.parse(raw.toString('utf8')); return b && typeof b === 'object' && !Array.isArray(b) ? b : {}; } catch (e) { throw err(400, 'The request body is not valid JSON'); }
  };
  const fail = (io, res, e) => { const s = e.status || 500; if (s >= 500 && !e.expose) { console.error('email route', e.message); return json(io, res, 500, { error: 'Something went wrong. Try again.' }); } return json(io, res, s, { error: e.message }, e.retryAfter ? { 'Retry-After': String(e.retryAfter) } : undefined); };
  const NOINDEX = { 'X-Robots-Tag': 'noindex, nofollow' };

  // what the preference screens show for one person
  async function view(userId, email) {
    const cfg = await svc.settings();
    const p = await svc.prefsOf(userId);
    return {
      email, verified: p.verified, master: p.master, categories: p.categories, lang: p.lang, muted_projects: p.muted_projects, paused_until: p.paused_until,
      configured: svc.live(), suppressed: await svc.isSuppressed(email),
      offered: T.CATEGORIES.filter((c) => cfg.categories_offered[c.key]).map((c) => ({ key: c.key, label: c.label, hint: c.hint, freq: c.freq })),
      locked: T.CATALOG.filter((c) => c.mandatory && !c.external).map((c) => ({ key: c.key, label: c.label, group: c.group })),
      sharing: { max_recipients: cfg.max_recipients, daily_cap: cfg.daily_cap, link_days_default: cfg.link_days_default, link_days_max: cfg.link_days_max, passcode_allowed: cfg.passcode_allowed, status_in_body_allowed: cfg.status_in_body_allowed, reply_to_pm: cfg.reply_to_pm, max_file_mb: cfg.max_file_mb, require_verified: cfg.require_verified_for_share },
    };
  }

  // ----- signed in -----
  async function route(req, res, url, user, io) {
    const p = url.pathname, method = req.method;
    if (!p.startsWith('/api/me/email') && !p.startsWith('/api/reports/shares')) return false;
    try {
      if (p === '/api/me/email' && method === 'GET') { json(io, res, 200, await view(user.id, user.email)); return true; }
      if (p === '/api/me/email' && method === 'PUT') { await svc.savePrefs(user.id, await readJson(io, req)); json(io, res, 200, await view(user.id, user.email)); return true; }
      if (p === '/api/me/email/verify' && method === 'POST') {
        if (!svc.live()) throw err(400, 'Email is not set up yet, so a confirmation link cannot be sent.');
        const r = await svc.sendVerification(user.id);
        json(io, res, 200, { ok: true, status: r.status }); return true;
      }
      if (p === '/api/reports/shares' && method === 'GET') { json(io, res, 200, await shares.mine(user, Number(url.searchParams.get('project_id')) || 0)); return true; }
      const rv = /^\/api\/reports\/shares\/(\d+)\/revoke$/.exec(p);
      if (rv && method === 'POST') { json(io, res, 200, await shares.revoke(user, rv[1])); return true; }
    } catch (e) {
      if (missing(e)) { json(io, res, 503, { error: 'Email settings need a database update that is not in place yet. Publish the latest version, then try again.' }); return true; }
      fail(io, res, e); return true;
    }
    return false;
  }

  // ----- no sign in -----
  // The provider's events carry a signature. The shared report page and the footer links carry long random or signed values.
  async function pub(req, res, url, io, ip) {
    const p = url.pathname, method = req.method;
    if (p === '/api/hooks/email' && method === 'POST') {
      try {
        const raw = (await io.readBody(req, 256 * 1024)).toString('utf8');
        if (!svc.verifyWebhook(req.headers, raw)) return json(io, res, 401, { error: 'Not accepted' }), true;
        let ev; try { ev = JSON.parse(raw); } catch (e) { return json(io, res, 400, { error: 'Invalid request' }), true; }
        json(io, res, 200, await svc.onProviderEvent(ev)); return true;
      } catch (e) { fail(io, res, e); return true; }
    }
    if (!p.startsWith('/api/public/')) return false;
    try {
      let m;
      if (/^\/api\/public\/report\/[^/]+(\/file)?$/.test(p) && !/^\/api\/public\/report\/[0-9a-f]{64}(\/file)?$/.test(p)) { json(io, res, 404, { error: 'This link is no longer available. Ask the sender for a new one.' }, NOINDEX); return true; }
      if ((m = /^\/api\/public\/report\/([0-9a-f]{64})$/.exec(p)) && method === 'GET') { json(io, res, 200, await shares.view(m[1]), NOINDEX); return true; }
      if ((m = /^\/api\/public\/report\/([0-9a-f]{64})\/file$/.exec(p)) && (method === 'GET' || method === 'POST')) {
        const body = method === 'POST' ? await readJson(io, req) : {};
        const f = await shares.file(m[1], body.passcode, ip);
        const name = encodeURIComponent(f.filename).replace(/['()]/g, escape);
        res.writeHead(200, { 'Content-Type': f.mime, 'Content-Disposition': `attachment; filename="download"; filename*=UTF-8''${name}`, 'Content-Length': f.buffer.length, 'Cache-Control': 'no-store', ...io.SECURITY, ...NOINDEX });
        res.end(f.buffer); return true;
      }
      if (p === '/api/public/email/abuse' && method === 'POST') { json(io, res, 200, await shares.reportAbuse((await readJson(io, req)).t, ip)); return true; }
      if (p === '/api/public/email/stop' && method === 'POST') { json(io, res, 200, await shares.stop((await readJson(io, req)).t)); return true; }
      if (p === '/api/public/email/verify' && method === 'POST') {
        const r = await svc.confirm((await readJson(io, req)).t);
        if (!r.ok) throw err(400, 'This confirmation link is not valid or has expired. Sign in and ask for a new one from Account settings.');
        json(io, res, 200, { ok: true }); return true;
      }
      // the preferences page behind the footer link
      if (p === '/api/public/email/prefs' && (method === 'GET' || method === 'POST')) {
        const body = method === 'POST' ? await readJson(io, req) : {};
        const o = await svc.unsign(method === 'GET' ? url.searchParams.get('t') : body.t);
        if (!o || o.k !== 'prefs') throw err(400, 'This link is not valid or has expired. Open Account settings in the app to manage your emails.');
        const u = (await svc.q('SELECT id, email FROM users WHERE id = $1', [Number(o.u)])).rows[0];
        if (!u) throw err(404, 'Account not found');
        if (method === 'POST') await svc.savePrefs(u.id, { ...(typeof body.master === 'boolean' ? { master: body.master } : {}), ...(body.categories ? { categories: body.categories } : {}) });
        json(io, res, 200, await view(u.id, u.email)); return true;
      }
      // unsubscribe from one kind of email. POST is the one click form mail apps use, the page also posts here.
      if (p === '/api/public/email/unsub' && method === 'POST') {
        const tok = url.searchParams.get('t') || (await readJson(io, req)).t;
        const o = await svc.unsign(tok);
        if (!o || o.k !== 'unsub') throw err(400, 'This link is not valid or has expired.');
        await svc.savePrefs(Number(o.u), { categories: { [o.c]: 'off' } });
        json(io, res, 200, { ok: true, category: o.c }); return true;
      }
    } catch (e) {
      if (missing(e)) { json(io, res, 404, { error: 'This link is no longer available.' }, NOINDEX); return true; }
      fail(io, res, e); return true;
    }
    return false;
  }
  return { route, pub, view };
}

module.exports = { createRoutes };
