/* Super admin console. Plain JavaScript, hash routing, no build step. Talks to /api/admin with the person's own sign in. */
(function () {
  'use strict';
  const KEY = 'pm_admin_signed';
  const BUILD = '1.3.0';
  const S = { token: null, me: null, timer: null, errs: [] };
  try { S.token = localStorage.getItem(KEY); localStorage.removeItem('pm_admin_token'); } catch (e) { /* storage blocked */ }
  // The session is an HttpOnly cookie. S.token only says that someone signed in, and changes send the CSRF token from the cookie.
  const csrf = () => { const m = document.cookie.match(/(?:^|;\s*)(?:__Host-)?pm_csrf=([0-9a-f]+)/); return m ? m[1] : ''; };
  const sess = (h) => Object.assign({ 'X-CSRF-Token': csrf() }, h || {});
  try { const th = localStorage.getItem('pm_theme'); if (th) document.documentElement.dataset.theme = th; } catch (e) { /* storage blocked */ }

  // ---------- helpers ----------
  const esc = (s) => String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
  const $ = (sel, root = document) => root.querySelector(sel);
  const $$ = (sel, root = document) => [...root.querySelectorAll(sel)];
  const ICONS = {
    search: '<circle cx="11" cy="11" r="7"/><path d="m20 20-3.5-3.5"/>',
    home: '<path d="m3 11 9-8 9 8v10a1 1 0 0 1-1 1h-5v-7H9v7H4a1 1 0 0 1-1-1Z"/>', users: '<circle cx="9" cy="8" r="3.5"/><path d="M2.5 20a6.5 6.5 0 0 1 13 0M16 4.5a3.5 3.5 0 0 1 0 7M18 14.5a6.5 6.5 0 0 1 3.5 5.5"/>',
    card: '<rect x="2.5" y="5" width="19" height="14" rx="2"/><path d="M2.5 10h19M6 15h4"/>', coin: '<circle cx="12" cy="12" r="9"/><path d="M14.5 9a2.5 2.5 0 0 0-2.5-1.5c-1.4 0-2.5.8-2.5 2s1 1.7 2.5 2 2.5.8 2.5 2-1.1 2-2.5 2A2.5 2.5 0 0 1 9.5 15M12 6v1.5M12 16.5V18"/>',
    route: '<circle cx="6" cy="18" r="2.5"/><circle cx="18" cy="6" r="2.5"/><path d="M8.5 18H15a3 3 0 0 0 0-6H9a3 3 0 0 1 0-6h6.5"/>', spark: '<path d="M12 3l1.8 5.2L19 10l-5.2 1.8L12 17l-1.8-5.2L5 10l5.2-1.8Z"/>', folder: '<path d="M3 7a2 2 0 0 1 2-2h4l2 2h8a2 2 0 0 1 2 2v8a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2Z"/>',
    grid: '<rect x="3" y="3" width="7" height="7" rx="1.5"/><rect x="14" y="3" width="7" height="7" rx="1.5"/><rect x="3" y="14" width="7" height="7" rx="1.5"/><rect x="14" y="14" width="7" height="7" rx="1.5"/>',
    gear: '<circle cx="12" cy="12" r="3"/><path d="M12 2v3M12 19v3M2 12h3M19 12h3M4.9 4.9l2.1 2.1M17 17l2.1 2.1M4.9 19.1 7 17M17 7l2.1-2.1"/>', pulse: '<path d="M3 12h4l3-8 4 16 3-8h4"/>',
    shield: '<path d="M12 3 4.5 6v5.5c0 4.4 3.1 8.2 7.5 9.5 4.4-1.3 7.5-5.1 7.5-9.5V6Z"/><path d="m9 12 2 2 4-4"/>',
    alert: '<path d="M12 9v4m0 4h.01M10.3 3.9 1.8 18a2 2 0 0 0 1.7 3h17a2 2 0 0 0 1.7-3L13.7 3.9a2 2 0 0 0-3.4 0Z"/>', list: '<path d="M8 6h13M8 12h13M8 18h13M3 6h.01M3 12h.01M3 18h.01"/>',
    life: '<circle cx="12" cy="12" r="9"/><circle cx="12" cy="12" r="3.5"/><path d="M5.6 5.6l3.9 3.9M14.5 14.5l3.9 3.9M18.4 5.6l-3.9 3.9M9.5 14.5l-3.9 3.9"/>',
    logout: '<path d="M9 21H5a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2h4M16 17l5-5-5-5M21 12H9"/>', plus: '<path d="M12 5v14M5 12h14"/>', back: '<path d="m15 18-6-6 6-6"/>', menu: '<path d="M4 6h16M4 12h16M4 18h16"/>',
    mail: '<rect x="3" y="5" width="18" height="14" rx="2"/><path d="m3 7 9 6 9-6"/>',
    moon: '<path d="M21 12.8A9 9 0 1 1 11.2 3a7 7 0 0 0 9.8 9.8Z"/>', sun: '<circle cx="12" cy="12" r="4"/><path d="M12 2v2m0 16v2M4.9 4.9l1.4 1.4m11.4 11.4 1.4 1.4M2 12h2m16 0h2M4.9 19.1l1.4-1.4M17.7 6.3l1.4-1.4"/>', dl: '<path d="M12 3v12m0 0-4-4m4 4 4-4M4 21h16"/>',
  };
  const ic = (n) => `<svg class="sa-ic" viewBox="0 0 24 24" aria-hidden="true">${ICONS[n] || ''}</svg>`;
  const nf = (n, d = 0) => Number(n || 0).toLocaleString('en-US', { maximumFractionDigits: d, minimumFractionDigits: d });
  const tok = (n) => (n >= 1e9 ? nf(n / 1e9, 2) + ' B' : n >= 1e6 ? nf(n / 1e6, 2) + ' M' : n >= 1e3 ? nf(n / 1e3, 1) + ' K' : nf(n));
  const money = (cents, cur) => `${cur || 'USD'} ${nf(Number(cents || 0) / 100, 2)}`;
  const usd = (v, d = 2) => `$${nf(v, d)}`;
  const dt = (s) => (s ? new Date(s).toLocaleString('en-US', { year: 'numeric', month: 'short', day: 'numeric', hour: '2-digit', minute: '2-digit' }) : 'Never');
  const day = (s) => (s ? new Date(s).toLocaleDateString('en-US', { year: 'numeric', month: 'short', day: 'numeric' }) : 'None');
  const ago = (s) => { if (!s) return 'Never'; const m = Math.round((Date.now() - new Date(s)) / 60000); return m < 1 ? 'Just now' : m < 60 ? `${m} min ago` : m < 1440 ? `${Math.round(m / 60)} hr ago` : day(s); };
  const dur = (sec) => { const d = Math.floor(sec / 86400), h = Math.floor((sec % 86400) / 3600), m = Math.floor((sec % 3600) / 60); return d ? `${d}d ${h}h` : h ? `${h}h ${m}m` : `${m}m`; };
  const dateInput = (s) => (s ? new Date(s).toISOString().slice(0, 10) : '');
  const chip = (cls, text) => `<span class="chip ${cls}">${esc(text)}</span>`;
  const STATE = { trial: ['blue', 'Trial'], active: ['green', 'Active'], expired: ['red', 'Expired'], cancelled: ['amber', 'Cancelled'], ended: ['gray', 'Ended'], none: ['gray', 'None'] };
  const stateChip = (s) => chip(...(STATE[s] || ['gray', s]));
  const qs = (o) => Object.entries(o).filter(([, v]) => v !== '' && v != null).map(([k, v]) => `${encodeURIComponent(k)}=${encodeURIComponent(v)}`).join('&');

  async function api(method, path, body) {
    const init = { method, headers: method === 'GET' ? {} : sess(), credentials: 'same-origin' };
    if (body !== undefined) { init.headers['content-type'] = 'application/json'; init.body = JSON.stringify(body); }
    const ctl = typeof AbortController === 'function' ? new AbortController() : null; if (ctl) init.signal = ctl.signal;
    const timer = setTimeout(() => ctl && ctl.abort(), 25000);
    let r; try { r = await fetch(path, init); } catch (e) { clearTimeout(timer); throw new Error(e && e.name === 'AbortError' ? `The server took too long to answer ${method} ${path}. Try again.` : 'The server could not be reached. Check your connection and try again.'); }
    let data = null, text = ''; try { text = await r.text(); clearTimeout(timer); data = JSON.parse(text); } catch (e) { clearTimeout(timer); /* not JSON */ }
    if (r.status === 401) { signOut('Your session ended or reached its time limit. Sign in again.'); throw new Error('Your session has ended. Sign in again.'); }
    if (!r.ok) throw new Error((data && data.error) || `${method} ${path} answered ${r.status} ${r.statusText}`);
    if (data === null) throw new Error(`${method} ${path} did not return data (status ${r.status}). The server may be running an older version. Restart it and reload this page.`);
    return data;
  }
  async function download(path, name) {
    const r = await fetch(path, { credentials: 'same-origin' });
    if (!r.ok) { toast('The file could not be downloaded.', 'err'); return; }
    const a = document.createElement('a'); a.href = URL.createObjectURL(await r.blob()); a.download = name; document.body.appendChild(a); a.click(); a.remove();
  }
  function toast(msg, type) {
    let box = $('#toasts'); if (!box) { box = document.createElement('div'); box.id = 'toasts'; document.body.appendChild(box); }
    const el = document.createElement('div'); el.className = `toast ${type || ''}`; el.setAttribute('role', 'status'); el.innerHTML = `<span>${esc(msg)}</span>`; box.appendChild(el);
    setTimeout(() => el.remove(), type === 'err' ? 6000 : 3500);
  }
  function modal({ title, body, footer, size = '' }) {
    const ov = document.createElement('div'); ov.className = 'overlay';
    ov.innerHTML = `<div class="modal ${size}" role="dialog" aria-modal="true" aria-label="${esc(title)}"><div class="modal-head"><h2>${esc(title)}</h2><button class="btn ghost icon" data-close aria-label="Close">&times;</button></div><div class="modal-body">${body || ''}</div>${footer ? `<div class="modal-foot">${footer}</div>` : ''}</div>`;
    const prev = document.activeElement; document.body.appendChild(ov);
    const m = { el: ov, $: (s) => $(s, ov), close() { if (ov.isConnected) { ov.remove(); document.removeEventListener('keydown', onKey); if (prev && prev.focus) prev.focus(); } } };
    const onKey = (e) => { if (e.key === 'Escape') m.close(); };
    document.addEventListener('keydown', onKey);
    ov.addEventListener('mousedown', (e) => { if (e.target === ov) m.close(); });
    ov.addEventListener('click', (e) => { if (e.target.closest('[data-close]')) m.close(); });
    const first = $('input, select, textarea, .btn.primary', ov); if (first) first.focus();
    return m;
  }
  function confirmDlg({ title, message, ok, danger }) {
    return new Promise((res) => {
      let done = false;
      const m = modal({ title, body: `<p style="margin:0">${message}</p>`, footer: `<button class="btn" data-close>Cancel</button><button class="btn ${danger ? 'danger' : 'primary'}" data-ok>${esc(ok || 'Confirm')}</button>` });
      m.$('[data-ok]').onclick = () => { done = true; res(true); m.close(); };
      m.el.addEventListener('click', (e) => { if (!done && e.target.closest('[data-close]')) res(false); });
      m.$('[data-ok]').focus();
    });
  }
  async function busy(btn, fn) {
    if (btn) { btn.disabled = true; btn.dataset.h = btn.innerHTML; btn.innerHTML = PM.loader.html({ size: 'sm' }); }
    try { return await fn(); } catch (e) { toast(e.message, 'err'); return undefined; } finally { if (btn && btn.isConnected) { btn.disabled = false; btn.innerHTML = btn.dataset.h; } }
  }
  const tip = (s) => `title="${esc(s)}" aria-label="${esc(s)}"`;
  const loading = () => '<div class="card" style="padding:18px">' + PM.skeleton.table(6, 4) + '</div>';
  const empty = (t) => `<div class="empty">${esc(t)}</div>`;
  const kpi = (v, l, h, tone) => `<div class="sa-kpi ${tone || ''}"><div class="v">${v}</div><div class="l">${esc(l)}</div>${h ? `<div class="h">${esc(h)}</div>` : ''}</div>`;
  const note = (t, cls) => `<div class="sa-note ${cls || ''}" role="note">${esc(t)}</div>`;
  // Column chart with data labels. A long series is grouped so it always fits its card.
  function bars(list, { fmt = nf, cls = '', label = 'Chart', group = 'sum', percent = true } = {}) {
    const MAXB = 48;
    if (list.length > MAXB) {
      const size = Math.ceil(list.length / MAXB), out = [];
      for (let i = 0; i < list.length; i += size) {
        const part = list.slice(i, i + size), vals = part.map((x) => x.v);
        out.push({ d: part[0].t || part[0].d, t: part.length > 1 ? `${part[0].t || part[0].d} to ${part[part.length - 1].t || part[part.length - 1].d}` : (part[0].t || part[0].d), v: group === 'max' ? Math.max(...vals) : group === 'avg' ? Math.round(vals.reduce((a, b) => a + b, 0) / vals.length) : vals.reduce((a, b) => a + b, 0) });
      }
      list = out;
    }
    PMCL.scope('admin:' + label);
    const cl = PMCL.get('htmlcol', { percent });
    const max = Math.max(1, ...list.map((x) => x.v)), total = list.reduce((a, x) => a + x.v, 0), many = list.length > 14, dense = many && list.filter((x) => x.v > 0).length > 3;
    const lab = (x) => esc(PMCL.str(cl, { text: fmt(x.v), pct: PMCL.pctOf(x.v, total) }));
    const showLab = (x) => cl.on && (x.v > 0 || !many);
    const info = PMCL.collect()[0];
    return `<div class="sa-chart"><div class="sa-chart-tools">${info ? PMCL.button(info) : ''}</div><div class="sa-bars ${cls} ${cl.on ? 'lab-' + cl.pos : ''} ${dense ? 'dense' : ''}" role="img" aria-label="${esc(label)}">${list.map((x, ix) => `<i class="${x.v ? '' : 'zero'} ${!dense && ix === list.length - 1 ? 'edge-end' : ''} ${!dense && ix === 0 ? 'edge-start' : ''}" style="height:${x.v ? Math.max(3, Math.round((x.v / max) * 100)) : 2}%" tabindex="0" title="${esc(x.t || x.d)}: ${esc(fmt(x.v))}">${showLab(x) ? `<span class="cl-t">${lab(x)}</span>` : ''}</i>`).join('')}</div><div class="sa-axis"><span>${esc(list[0] ? (list[0].t || list[0].d) : '')}</span><span>${esc(list.length ? (list[list.length - 1].t || list[list.length - 1].d) : '')}</span></div></div>`;
  }
  function pager(r, onPage) {
    const pages = Math.max(1, Math.ceil(r.total / r.size));
    const html = `<div class="sa-pager"><span>${nf(r.total)} total</span><button class="btn sm" data-pg="-1" ${r.page <= 1 ? 'disabled' : ''}>Previous</button><span>Page ${r.page} of ${pages}</span><button class="btn sm" data-pg="1" ${r.page >= pages ? 'disabled' : ''}>Next</button></div>`;
    return { html, bind(root) { $$('[data-pg]', root).forEach((b) => (b.onclick = () => onPage(r.page + Number(b.dataset.pg)))); } };
  }
  const field = (label, input, help) => `<label class="f">${esc(label)}${input}${help ? `<span class="small muted">${esc(help)}</span>` : ''}</label>`;
  const view = () => $('#view');
  const setView = (h) => { const v = view(); if (v) { v.innerHTML = h; if (window.PMCL) PMCL.bind(v, () => route()); } };
  const fail = (e) => setView(`<div class="page"><div class="card"><div class="sa-note bad" role="alert">${esc(e.message)}</div><button class="btn" onclick="location.reload()">Try again</button></div></div>`);

  // ---------- sign in ----------
  function signOut(msg) {
    if (S.token) fetch('/api/auth/logout', { method: 'POST', credentials: 'same-origin', headers: sess() }).catch(() => {});
    S.token = null; S.me = null; try { localStorage.removeItem(KEY); } catch (e) { /* storage blocked */ }
    clearInterval(S.timer); showLogin(typeof msg === 'string' ? msg : '');
  }
  function showLogin(msg) {
    $('#app').innerHTML = `<div class="sa-login"><div class="card"><div class="brand" style="padding:0"><img src="brand/mark.svg" alt="" width="32" height="32"><span>Project Manager AI<span class="sa-tag">Super admin</span></span></div>
      <div><h1 style="font-size:var(--fs-title)">Sign in</h1><p class="muted" style="margin:6px 0 0">Use your normal account. Only super admins can enter.</p></div>
      <form id="lf" novalidate><label class="f">Email<input type="email" name="email" autocomplete="email" required></label><label class="f">Password<input type="password" name="password" autocomplete="current-password" required></label>
      <div class="sa-err" id="lerr" role="alert">${esc(msg || '')}</div><button class="btn primary" style="justify-content:center">Sign in</button></form></div></div>`;
    $('#lf').onsubmit = async (e) => {
      e.preventDefault(); const b = $('button', e.target); b.disabled = true; $('#lerr').textContent = '';
      try {
        const r = await fetch('/api/auth/login', { method: 'POST', credentials: 'same-origin', headers: { 'content-type': 'application/json', 'X-Session-Mode': 'cookie' }, body: JSON.stringify(Object.fromEntries(new FormData(e.target))) });
        const d = await r.json(); if (!r.ok) throw new Error(d.error || 'Sign in failed');
        S.token = '1'; const me = await fetch('/api/admin/me', { credentials: 'same-origin' });
        if (me.status === 403) { await fetch('/api/auth/logout', { method: 'POST', credentials: 'same-origin', headers: sess() }).catch(() => {}); S.token = null; throw new Error('This account is not a super admin.'); }
        try { localStorage.setItem(KEY, '1'); } catch (x) { /* storage blocked */ }
        boot();
      } catch (x) { $('#lerr').textContent = x.message; b.disabled = false; }
    };
  }

  // ---------- shell ----------
  const NAV = [
    ['overview', 'Overview', 'home'], ['users', 'Users', 'users'], ['organizations', 'Organizations', 'grid'], ['usability', 'Usability', 'route'], ['subscriptions', 'Subscriptions', 'card'], ['finance', 'Finance and income', 'coin'], ['ai', 'AI consumption', 'spark'],
    ['projects', 'Projects', 'folder'], ['widgets', 'Widgets', 'grid'], ['config', 'Configuration', 'gear'], ['email', 'Email', 'mail'], ['health', 'System health', 'pulse'], ['tickets', 'Tickets', 'life'], ['errors', 'Error log', 'alert'], ['security', 'Security', 'shield'], ['audit', 'Audit log', 'list'],
  ];
  function shell() {
    const dark = document.documentElement.dataset.theme === 'dark';
    $('#app').innerHTML = `<div class="shell" id="shell"><button class="btn icon sa-menu-btn" id="menuBtn" aria-label="Open the menu">${ic('menu')}</button>
      <aside class="sidebar"><div class="brand"><img src="brand/mark.svg" alt="" width="30" height="30"><span>Project Manager AI</span></div><span class="sa-tag" style="align-self:flex-start;margin:0 0 6px 8px">Super admin</span>
      <nav class="nav" aria-label="Super admin">${NAV.map(([k, l, i]) => `<a href="#/${k}" data-nav="${k}">${ic(i)}<span class="nl">${l}</span></a>`).join('')}</nav>
      <div class="sa-side-foot"><b>${esc(S.me.name)}</b><a href="#/diag" class="small muted" ${tip('Open diagnostics')}>Diagnostics, build ${BUILD}</a><span style="overflow:hidden;text-overflow:ellipsis">${esc(S.me.email)}</span>
      <div class="row"><a class="btn sm" href="/app.html">${ic('back')}App</a><button class="btn sm" id="themeBtn" ${tip('Switch between light and dark')}>${ic(dark ? 'sun' : 'moon')}</button><button class="btn sm" id="outBtn" ${tip('Sign out')}>${ic('logout')}</button></div></div></aside>
      <main class="sa-main" id="main"><div id="view"></div></main></div>`;
    $('#outBtn').onclick = signOut;
    $('#menuBtn').onclick = () => $('#shell').classList.toggle('open');
    $('#themeBtn').onclick = () => { const t = document.documentElement.dataset.theme === 'dark' ? 'light' : 'dark'; document.documentElement.dataset.theme = t; try { localStorage.setItem('pm_theme', t); } catch (e) { /* storage blocked */ } $('#themeBtn').innerHTML = ic(t === 'dark' ? 'sun' : 'moon'); };
    $('#main').addEventListener('click', () => $('#shell').classList.remove('open'));
  }

  // ---------- router ----------
  const VIEWS = {};
  async function route() {
    clearInterval(S.timer);
    const parts = location.hash.replace(/^#\/?/, '').split('/'); const key = parts[0] || 'overview';
    $$('[data-nav]').forEach((a) => a.classList.toggle('active', a.dataset.nav === key));
    document.title = `${(NAV.find((n) => n[0] === key) || ['', 'Super admin'])[1]} | Super admin`;
    const fn = VIEWS[key] || VIEWS.overview;
    setView(loading());
    const slow = setTimeout(() => { const v = view(); if (v && v.querySelector('.pmld') && !v.querySelector('.page')) v.insertAdjacentHTML('beforeend', '<p class="muted small" style="text-align:center;margin:0">Still loading. This is taking longer than usual.</p>'); }, 6000);
    try { await fn(parts.slice(1)); if (view() && !view().firstElementChild) fail(new Error('This screen returned no content. Reload the page.')); } catch (e) { console.error('admin view failed', key, e); fail(e); } finally { clearTimeout(slow); }
    window.scrollTo(0, 0); const m = $('#main'); if (m) m.scrollTop = 0;
  }
  const head = (title, actions, sub) => `<div class="page-head"><div><h1>${esc(title)}</h1>${sub ? `<p class="muted" style="margin:4px 0 0">${esc(sub)}</p>` : ''}</div><div class="row">${actions || ''}</div></div>`;
  const refresh = () => route();

  // ---------- overview ----------
  VIEWS.overview = async () => {
    const o = await api('GET', '/api/admin/overview'); const cur = o.currency;
    const up = o.uptime.d7.pct;
    setView(`<div class="page">${head('Overview', '', 'The whole platform at a glance.')}
      <div class="sa-kpis">
        ${kpi(nf(o.users.total), 'Users', `${nf(o.users.new7)} new in 7 days, ${nf(o.users.active30)} active in 30 days`, 'info')}
        ${kpi(nf(o.subscriptions.active), 'Paying subscribers', `${nf(o.subscriptions.trial)} on trial, ${nf(o.subscriptions.expired)} expired`, 'good')}
        ${kpi(money(o.income.month_cents, cur), 'Income this month', `${money(o.income.total_cents, cur)} all time`, 'good')}
        ${kpi(money(o.mrr_cents, cur), 'Monthly recurring revenue', 'From active subscriptions', 'info')}
        ${kpi(tok(o.ai30.total), 'AI tokens, 30 days', `${nf(o.ai30.calls)} calls`, 'info')}
        ${kpi(usd(o.ai30.cost), 'AI cost, 30 days', 'Estimated at your rates', 'warn')}
        ${kpi(nf(o.errors24.open), 'Open errors, 24 hours', `${nf(o.errors24.total)} logged in total`, o.errors24.open ? 'bad' : 'good')}
        ${kpi(nf(o.security24 ? o.security24.high : 0), 'Security alerts, 24 hours', `${nf(o.security24 ? o.security24.warn : 0)} warnings`, o.security24 && o.security24.high ? 'bad' : 'good')}
        ${kpi(nf(o.tickets ? o.tickets.open : 0), 'Open tickets', `${nf(o.tickets ? o.tickets.needs_action : 0)} need your action`, o.tickets && o.tickets.needs_action ? 'warn' : 'good')}
        ${kpi(up == null ? 'No data' : up + '%', 'Uptime, 7 days', `${o.uptime.d1.pct == null ? 'No data' : o.uptime.d1.pct + '%'} in 24 hours`, up == null ? '' : up >= 99 ? 'good' : up >= 95 ? 'warn' : 'bad')}
      </div>
      ${o.organizations ? `<div class="sa-kpis mt">${kpi(nf(o.organizations.organizations), 'Organizations', `${nf(o.organizations.paying)} paying, ${nf(o.organizations.trial)} on trial`, 'info')}${kpi(nf(o.organizations.members), 'Organization members', `${nf(o.organizations.seats_used)} of ${nf(o.organizations.seats_bought)} seats in use`, 'info')}${kpi(money(o.organizations.mrr_cents, cur), 'Organization recurring revenue', `${nf(o.organizations.projects)} organization projects`, 'good')}${kpi(nf(o.organizations.units_30d), 'Organization AI units, 30 days', 'Last 30 days', 'warn')}</div>` : ''}
      <div class="sa-grid3 mt">
        <section class="card"><div class="card-head"><h3>New users, 30 days</h3></div>${bars(o.series.signups, { label: 'New users per day' })}</section>
        <section class="card"><div class="card-head"><h3>AI tokens, 30 days</h3></div>${bars(o.series.tokens, { cls: 'orange', fmt: tok, label: 'AI tokens per day' })}</section>
        <section class="card"><div class="card-head"><h3>Income, 30 days</h3></div>${bars(o.series.income.map((x) => ({ ...x })), { cls: 'green', fmt: (v) => money(v, cur), label: 'Income per day' })}</section>
      </div>
      <p class="small muted mt">${nf(o.projects)} projects on the platform. ${nf(o.users.suspended)} suspended accounts.</p></div>`);
  };

  // ---------- users ----------
  const F = { users: { q: '', status: '', type: '', organization_id: '', page: 1 }, orgs: { q: '', plan: '', page: 1 }, subScope: 'people', projOrg: '', auditScope: 'platform', orgAudit: { q: '', organization_id: '', page: 1 }, subs: { q: '', state: '', page: 1 }, projects: { q: '', organization_id: '', page: 1 }, widgets: { page: 1 }, errors: { kind: '', resolved: '0', q: '', page: 1 }, audit: { q: '', page: 1 }, security: { q: '', severity: '', type: '', page: 1 }, fin: { from: '', to: '', page: 1 }, aiDays: 30, useDays: 30 };
  VIEWS.users = async (rest) => {
    if (rest[0]) return userDetail(Number(rest[0]));
    const f = F.users;
    async function draw() {
      const r = await api('GET', '/api/admin/users?' + qs(f)); const pg = pager(r, (p) => { f.page = p; draw(); });
      $('#tbl').innerHTML = r.users.length ? `<div class="table-wrap"><table class="t sa-tbl"><thead><tr><th>Name</th><th>Email</th><th>User type</th><th>Organization</th><th>Status</th><th>Plan</th><th class="num">Projects</th><th>Last seen</th></tr></thead><tbody>${r.users.map((u) => `<tr class="click" data-id="${u.id}" tabindex="0"><td><b>${esc(u.name)}</b></td><td>${esc(u.email)}</td><td>${typeChip(u.type || (u.is_super ? 'super_admin' : 'individual'))}</td><td>${(u.organizations || []).length ? esc(u.organizations.join(', ')) : '<span class="muted">Personal</span>'}</td><td>${u.status === 'suspended' ? chip('red', 'Suspended') : chip('green', 'Active')}</td><td>${stateChip(u.subscription)}</td><td class="num">${nf(u.projects)}</td><td>${ago(u.last_seen_at)}</td></tr>`).join('')}</tbody></table></div>${pg.html}` : empty('No users match these filters.');
      $$('#tbl tr.click').forEach((tr) => { const go = () => (location.hash = `#/users/${tr.dataset.id}`); tr.onclick = go; tr.onkeydown = (e) => { if (e.key === 'Enter') go(); }; });
      pg.bind($('#tbl'));
    }
    setView(`<div class="page">${head('Users', '<button class="btn primary" id="addUser">' + ic('plus') + 'Add user</button>', 'Every account on the platform.')}
      <div class="sa-toolbar"><label class="sf">${ic('search')}<input type="search" id="fq" placeholder="Search name or email" value="${esc(f.q)}" aria-label="Search users"></label><select id="fs" aria-label="Status"><option value="">Any status</option><option value="active">Active</option><option value="suspended">Suspended</option></select><select id="fr" aria-label="User type"></select><select id="fo" aria-label="Organization"></select></div>
      <div class="card" id="tbl">${loading()}</div></div>`);
    api('GET', '/api/admin/user-types').then((ut) => {
      $('#fr').innerHTML = '<option value="">Any user type</option>' + ut.types.filter((t) => ut.enabled || ['individual', 'super_admin'].includes(t)).map((t) => `<option value="${t}">${esc(UTYPE[t] || t)}</option>`).join('');
      $('#fo').innerHTML = '<option value="">Any organization</option>' + ut.organizations.map((o) => `<option value="${o.id}">${esc(o.name)}</option>`).join('');
      $('#fr').value = f.type; $('#fo').value = f.organization_id;
    }).catch(() => {});
    $('#fs').value = f.status;
    let t; $('#fq').oninput = (e) => { clearTimeout(t); t = setTimeout(() => { f.q = e.target.value; f.page = 1; draw(); }, 250); };
    $('#fs').onchange = (e) => { f.status = e.target.value; f.page = 1; draw(); }; $('#fr').onchange = (e) => { f.type = e.target.value; f.page = 1; draw(); }; $('#fo').onchange = (e) => { f.organization_id = e.target.value; f.page = 1; draw(); };
    $('#addUser').onclick = addUserDlg;
    await draw();
  };
  const UTYPE = { individual: 'Individual (personal account)', super_admin: 'Super admin (platform)', admin: 'Organization Admin', pmo_director: 'PMO Director', program_manager: 'Program Manager', project_manager: 'Project Manager', viewer: 'Viewer', auditor: 'Auditor' };
  const typeChip = (t) => chip(t === 'super_admin' ? 'blue' : t === 'individual' ? 'gray' : 'green', (UTYPE[t] || t).replace(/ \(.*\)/, ''));
  // Type dropdown with the organization and program pickers it needs. Returns a reader for the chosen values.
  async function typePicker(m, host, cur) {
    const info = await api('GET', '/api/admin/user-types');
    const types = info.types.filter((t) => info.enabled || ['individual', 'super_admin'].includes(t));
    host.innerHTML = field('User type', `<select id="ut">${types.map((t) => `<option value="${t}"${t === (cur && cur.type || 'individual') ? ' selected' : ''}>${esc(UTYPE[t] || t)}</option>`).join('')}</select>`, info.enabled ? 'Organization types give access inside one organization.' : 'Organization types appear once organizations are turned on in Settings.') + `<div id="utOrg" hidden>${field('Organization', `<select id="uo">${info.organizations.map((o) => `<option value="${o.id}">${esc(o.name)} (${o.seats_used} of ${o.seats} seats)</option>`).join('') || '<option value="">No organizations yet</option>'}</select>`)}<div id="utPrg" hidden>${field('Program', '<select id="up"></select>')}</div></div>`;
    const sel = (id) => host.querySelector(id);
    const sync = () => {
      const t = sel('#ut').value; const org = !['individual', 'super_admin'].includes(t);
      sel('#utOrg').hidden = !org; sel('#utPrg').hidden = !(org && t === 'program_manager');
      const o = info.organizations.find((x) => String(x.id) === sel('#uo').value);
      sel('#up').innerHTML = o && o.programs.length ? o.programs.map((p) => `<option value="${p.id}">${esc(p.name)}</option>`).join('') : '<option value="">No programs in this organization</option>';
      if (t === 'auditor' && o && o.plan !== 'enterprise') toast('Auditor needs the Enterprise plan for this organization', 'err');
    };
    sel('#ut').onchange = sync; sel('#uo').onchange = sync;
    if (cur && cur.memberships && cur.memberships[0]) sel('#uo').value = String(cur.memberships[0].organization_id);
    sync();
    return () => { const t = sel('#ut').value; const org = !['individual', 'super_admin'].includes(t); return { type: t, ...(org ? { organization_id: Number(sel('#uo').value) || 0 } : {}), ...(t === 'program_manager' ? { program_id: Number(sel('#up').value) || 0 } : {}) }; };
  }
  async function addUserDlg() {
    const m = modal({ title: 'Add user', body: `<div class="sa-modal-form">${field('Full name', '<input type="text" id="nm" maxlength="120">')}${field('Email', '<input type="email" id="em">')}${field('Password', '<input type="text" id="pw" autocomplete="off">', 'At least 8 characters. Share it securely.')}<div id="tp"></div></div>`, footer: '<button class="btn" data-close>Cancel</button><button class="btn primary" id="go">Add user</button>' });
    const read = await typePicker(m, m.$('#tp'), null);
    m.$('#go').onclick = () => busy(m.$('#go'), async () => { await api('POST', '/api/admin/users', { name: m.$('#nm').value, email: m.$('#em').value, password: m.$('#pw').value, ...read() }); m.close(); toast('User added'); refresh(); });
  }
  async function userDetail(id) {
    const d = await api('GET', `/api/admin/users/${id}`); const u = d.user, s = d.subscription;
    const pct = s.token_limit ? Math.min(100, Math.round((d.tokens_used / s.token_limit) * 100)) : 0;
    setView(`<div class="page"><a class="sa-back" href="#/users">${ic('back')}All users</a>${head(u.name, `<button class="btn" id="eEdit">Edit details</button><button class="btn" id="eSusp">${u.status === 'suspended' ? 'Reactivate' : 'Suspend'}</button><button class="btn" id="eType">Change user type</button>${(u.memberships || []).length ? '<button class="btn" id="eOrgOut">Remove from organization</button>' : '<button class="btn" id="eOrgIn">Connect to organization</button>'}<button class="btn" id="eNewPw">Set new password</button><button class="btn" id="ePw">Reset link</button><button class="btn" id="eOut">Sign out everywhere</button><button class="btn danger" id="eDel">Delete</button>`, u.email)}
      <div class="sa-chips">${typeChip(u.type)}${(u.memberships || []).map((o) => chip('gray', o.name)).join('')}${u.status === 'suspended' ? chip('red', 'Account suspended') : chip('green', 'Account active')}${chip(...(STATE[s.state] || ['gray', s.state]).map((x, i) => (i ? 'Plan: ' + x : x)))}<span class="muted small">Joined ${day(u.created_at)}. Last seen ${ago(u.last_seen_at)}.</span></div>
      <div class="sa-grid2">
        <section class="card"><div class="card-head"><h3>Subscription</h3><div class="row"><button class="btn sm" id="sEdit">Edit</button><button class="btn sm primary" id="sAct">Activate or renew</button></div></div>
          <dl class="sa-dl"><dt>Plan</dt><dd>${esc(s.plan)}</dd><dt>State</dt><dd>${stateChip(s.state)}</dd><dt>Trial ends</dt><dd>${day(s.trial_end)}</dd><dt>Paid period</dt><dd>${s.period_end ? `${day(s.period_start)} to ${day(s.period_end)}` : 'None'}</dd><dt>Price</dt><dd>${money(s.price_cents)}</dd><dt>Renews automatically</dt><dd>${s.auto_renew ? 'Yes' : 'No'}</dd><dt>Notes</dt><dd>${esc(s.notes || 'None')}</dd></dl></section>
        <section class="card"><div class="card-head"><h3>Token use this period</h3></div><div class="kpi"><div class="v" style="font-size:var(--fs-metric)">${tok(d.tokens_used)}</div><div class="l">${s.token_limit ? `of ${tok(s.token_limit)} (${pct}%)` : 'No limit set'}</div></div><div class="progress mt"><i style="width:${pct}%"></i></div></section>
      </div>
      <section class="card mt"><div class="card-head"><h3>Projects</h3></div>${d.projects.length ? `<div class="table-wrap"><table class="t sa-tbl"><thead><tr><th>Name</th><th>Their role</th><th>Updated</th></tr></thead><tbody>${d.projects.map((p) => `<tr><td>${esc(p.name)}</td><td>${chip('gray', p.role || 'member')}</td><td>${dt(p.updated_at)}</td></tr>`).join('')}</tbody></table></div>` : empty('This person has no projects.')}</section>
      <section class="card mt"><div class="card-head"><h3>Payments</h3><button class="btn sm" id="pAdd">${ic('plus')}Record payment</button></div>${d.payments.length ? `<div class="table-wrap"><table class="t sa-tbl"><thead><tr><th>Date</th><th class="num">Amount</th><th>Kind</th><th>Method</th><th>Reference</th></tr></thead><tbody>${d.payments.map((p) => `<tr><td>${dt(p.paid_at)}</td><td class="num">${money(p.amount_cents, p.currency)}</td><td>${p.status === 'demo' ? chip('amber', 'Demo') : chip(p.kind === 'refund' ? 'red' : 'green', p.kind)}</td><td>${esc(p.method)}</td><td>${esc(p.reference)}</td></tr>`).join('')}</tbody></table></div>` : empty('No payments recorded.')}</section>
      <section class="card mt"><div class="card-head"><h3>Recent errors</h3></div>${d.errors.length ? `<div class="table-wrap"><table class="t sa-tbl"><thead><tr><th>When</th><th>Where</th><th>Message</th></tr></thead><tbody>${d.errors.map((e) => `<tr><td>${dt(e.created_at)}</td><td>${chip(e.kind === 'server' ? 'red' : 'amber', e.kind)} ${esc(e.path)}</td><td class="wrap">${esc(e.message)}</td></tr>`).join('')}</tbody></table></div>` : empty('No errors for this person.')}</section></div>`);
    $('#eEdit').onclick = () => { const m = modal({ title: 'Edit details', body: `<div class="sa-modal-form">${field('Full name', `<input type="text" id="nm" maxlength="120" value="${esc(u.name)}">`)}${field('Email', `<input type="email" id="em" value="${esc(u.email)}">`)}</div>`, footer: '<button class="btn" data-close>Cancel</button><button class="btn primary" id="go">Save</button>' }); m.$('#go').onclick = () => busy(m.$('#go'), async () => { await api('PUT', `/api/admin/users/${id}`, { name: m.$('#nm').value, email: m.$('#em').value }); m.close(); toast('Saved'); refresh(); }); };
    $('#eSusp').onclick = async () => { const to = u.status === 'suspended' ? 'active' : 'suspended'; if (to === 'suspended' && !(await confirmDlg({ title: 'Suspend this account', message: `${esc(u.name)} will be signed out and cannot sign in until you reactivate the account.`, ok: 'Suspend', danger: true }))) return; await busy(null, async () => { await api('PUT', `/api/admin/users/${id}`, { status: to }); toast(to === 'active' ? 'Account reactivated' : 'Account suspended'); refresh(); }); };
    $('#eType').onclick = async () => { const m = modal({ title: 'Change user type', body: '<div class="sa-modal-form" id="tp"></div>', footer: '<button class="btn" data-close>Cancel</button><button class="btn primary" id="go">Save</button>' }); const read = await typePicker(m, m.$('#tp'), u); m.$('#go').onclick = () => busy(m.$('#go'), async () => { const v = read(); if (v.type === 'super_admin' && !u.is_super && !(await confirmDlg({ title: 'Grant super admin', message: `${esc(u.name)} will be able to manage everything on the platform, including users, money and settings.`, ok: 'Grant access', danger: true }))) return; await api('PUT', `/api/admin/users/${id}`, v); m.close(); toast('Saved'); refresh(); }); };
    // One organization per person: connect a person who has none, or take them out of theirs.
    const orgIn = $('#eOrgIn'), orgOut = $('#eOrgOut');
    if (orgIn) orgIn.onclick = async () => {
      const m = modal({ title: 'Connect to organization', body: '<div class="sa-modal-form" id="tp"></div>', footer: '<button class="btn" data-close>Cancel</button><button class="btn primary" id="go">Connect</button>' });
      const info = await api('GET', '/api/admin/user-types');
      if (!info.enabled) { m.$('#tp').innerHTML = note('Organizations are turned off. Turn them on in Settings first.', 'warn'); return; }
      const types = info.types.filter((t) => !['individual', 'super_admin'].includes(t));
      m.$('#tp').innerHTML = field('Organization', `<select id="co">${info.organizations.map((o) => `<option value="${o.id}">${esc(o.name)} (${o.seats_used} of ${o.seats} seats)</option>`).join('') || '<option value="">No organizations yet</option>'}</select>`, 'A person can belong to one organization only.') + field('Role', `<select id="cr">${types.map((t) => `<option value="${t}"${t === 'project_manager' ? ' selected' : ''}>${esc(UTYPE[t] || t)}</option>`).join('')}</select>`) + `<div id="cpw" hidden>${field('Program', '<select id="cp"></select>')}</div>`;
      const sync = () => { const o = info.organizations.find((x) => String(x.id) === m.$('#co').value); m.$('#cpw').hidden = m.$('#cr').value !== 'program_manager'; m.$('#cp').innerHTML = o && o.programs.length ? o.programs.map((p) => `<option value="${p.id}">${esc(p.name)}</option>`).join('') : '<option value="">No programs in this organization</option>'; };
      m.$('#co').onchange = sync; m.$('#cr').onchange = sync; sync();
      m.$('#go').onclick = () => busy(m.$('#go'), async () => { await api('POST', `/api/admin/orgs/${m.$('#co').value}/members`, { user_id: id, type: m.$('#cr').value, program_id: Number(m.$('#cp').value) || 0 }); m.close(); toast('Connected to the organization'); refresh(); });
    };
    if (orgOut) orgOut.onclick = async () => {
      const o = u.memberships[0];
      if (!(await confirmDlg({ title: 'Remove from organization', message: `${esc(u.name)} will lose access to ${esc(o.name)}. Projects they manage there go to the handover queue.`, ok: 'Remove', danger: true }))) return;
      await busy(null, async () => { await api('DELETE', `/api/admin/orgs/${o.organization_id}/members/${id}`); toast('Removed from the organization'); refresh(); });
    };
    // The super admin types only a new password. No current password is needed. The person is signed out everywhere.
    $('#eNewPw').onclick = () => { const m = modal({ title: 'Set new password', body: `<div class="sa-modal-form"><p class="muted" style="margin:0">Choose a new password for ${esc(u.name)}. They will be signed out on every device and must use this password to sign in again.</p>${field('New password', '<input type="password" id="npw" autocomplete="new-password" maxlength="200">', 'At least 8 characters. Share it securely.')}<label class="small"><input type="checkbox" id="npwShow"> Show password</label></div>`, footer: '<button class="btn" data-close>Cancel</button><button class="btn primary" id="go">Set password</button>' });
      m.$('#npwShow').onchange = (e) => { m.$('#npw').type = e.target.checked ? 'text' : 'password'; };
      m.$('#go').onclick = () => busy(m.$('#go'), async () => { await api('POST', `/api/admin/users/${id}/password`, { password: m.$('#npw').value }); m.close(); toast('Password updated. They were signed out everywhere.'); refresh(); }); };
    // A one time link. The person opens it and chooses their own password, so nobody else ever sees it.
    $('#ePw').onclick = () => { const m = modal({ title: 'Password reset link', body: `<p class="muted" style="margin-top:0">Make a link for ${esc(u.name)} and send it to them yourself. It works once and stops working after 30 minutes. A new link replaces any older one.</p><div id="lk"></div>`, footer: '<button class="btn" data-close>Close</button><button class="btn primary" id="go">Make link</button>' });
      m.$('#go').onclick = () => busy(m.$('#go'), async () => {
        const r = await api('POST', `/api/admin/users/${id}/reset-link`, {});
        m.$('#lk').innerHTML = `<div class="sa-modal-form">${field('Reset link', `<input type="text" id="lku" readonly value="${esc(r.url)}">`, `Expires ${dt(r.expires_at)}. Opening it signs nobody in. It only lets the person choose a new password.`)}<button class="btn" id="cp" type="button">Copy link</button></div>`;
        m.$('#lku').onfocus = (e) => e.target.select();
        m.$('#cp').onclick = () => { (navigator.clipboard ? navigator.clipboard.writeText(r.url) : Promise.reject()).then(() => toast('Link copied'), () => { m.$('#lku').select(); toast('Select the link and copy it', 'err'); }); };
        m.$('#go').textContent = 'Make a new link';
      }); };
    $('#eOut').onclick = () => busy(null, async () => { await api('POST', `/api/admin/users/${id}/sign-out`, {}); toast('Signed out on every device'); });
    $('#eDel').onclick = async () => {
      if (!(await confirmDlg({ title: 'Delete this user', message: `This permanently deletes ${esc(u.name)}. It cannot be undone.${d.projects.some((p) => p.role === 'manager') ? ' Projects they own will be deleted too.' : ''}`, ok: 'Delete user', danger: true }))) return;
      await busy(null, async () => { try { await api('DELETE', `/api/admin/users/${id}`); } catch (e) { if (/owns/.test(e.message)) { if (!(await confirmDlg({ title: 'Delete their projects too', message: esc(e.message), ok: 'Delete everything', danger: true }))) return; await api('DELETE', `/api/admin/users/${id}?delete_projects=1`); } else throw e; } toast('User deleted'); location.hash = '#/users'; });
    };
    $('#sEdit').onclick = () => subEditDlg(id, s); $('#sAct').onclick = () => activateDlg(id, s); $('#pAdd').onclick = () => paymentDlg({ email: u.email, user_id: id });
  }

  // ---------- subscriptions ----------
  function subEditDlg(id, s) {
    const m = modal({ title: 'Edit subscription', size: 'lg', body: `<div class="sa-modal-form"><div class="two">${field('Status', `<select id="st"><option value="trial">Trial</option><option value="active">Active</option><option value="cancelled">Cancelled</option></select>`)}${field('Plan name', `<input type="text" id="pl" value="${esc(s.plan)}" maxlength="60">`)}</div>
      <div class="two">${field('Trial ends', `<input type="date" id="te" value="${dateInput(s.trial_end)}">`)}${field('Price in cents', `<input type="number" id="pr" min="0" value="${s.price_cents}">`, 'For example 2500 is 25.00')}</div>
      <div class="two">${field('Paid period starts', `<input type="date" id="ps" value="${dateInput(s.period_start)}">`)}${field('Paid period ends', `<input type="date" id="pe" value="${dateInput(s.period_end)}">`)}</div>
      <div class="two">${field('Token limit per period', `<input type="number" id="tl" min="0" value="${s.token_limit}">`, 'Zero means no limit.')}<label class="row" style="align-self:end"><button type="button" class="tgl ${s.auto_renew ? 'on' : ''}" id="ar" role="switch" aria-checked="${s.auto_renew}" aria-label="Renews automatically"><i></i></button><span>Renews automatically</span></label></div>
      ${field('Notes', `<input type="text" id="nt" maxlength="1000" value="${esc(s.notes)}">`)}</div>`, footer: '<button class="btn" data-close>Cancel</button><button class="btn primary" id="go">Save</button>' });
    m.$('#st').value = s.status; const ar = m.$('#ar'); ar.onclick = () => { ar.classList.toggle('on'); ar.setAttribute('aria-checked', ar.classList.contains('on')); };
    m.$('#go').onclick = () => busy(m.$('#go'), async () => {
      await api('PUT', `/api/admin/subscriptions/${id}`, { status: m.$('#st').value, plan: m.$('#pl').value, trial_end: m.$('#te').value, period_start: m.$('#ps').value || null, period_end: m.$('#pe').value || null, price_cents: Number(m.$('#pr').value), token_limit: Number(m.$('#tl').value), auto_renew: ar.classList.contains('on'), notes: m.$('#nt').value });
      m.close(); toast('Subscription saved'); refresh();
    });
  }
  function activateDlg(id, s) {
    const m = modal({ title: 'Activate or renew', body: `<div class="sa-modal-form">${field('Days to add', '<input type="number" id="dy" min="1" max="3660" value="30">', 'A renewal adds days after the current period ends.')}<label class="row"><button type="button" class="tgl on" id="rp" role="switch" aria-checked="true" aria-label="Record the payment"><i></i></button><span>Record the payment in the ledger</span></label><div class="two">${field('Amount in cents', `<input type="number" id="am" min="1" value="${s.price_cents}">`)}${field('Method', '<input type="text" id="md" value="bank transfer" maxlength="60">')}</div>${field('Reference', '<input type="text" id="rf" maxlength="120">', 'Invoice or transfer number.')}</div>`, footer: '<button class="btn" data-close>Cancel</button><button class="btn good" id="go">Activate</button>' });
    const rp = m.$('#rp'); rp.onclick = () => { rp.classList.toggle('on'); rp.setAttribute('aria-checked', rp.classList.contains('on')); };
    m.$('#go').onclick = () => busy(m.$('#go'), async () => { await api('POST', `/api/admin/subscriptions/${id}/activate`, { days: Number(m.$('#dy').value), record_payment: rp.classList.contains('on'), amount_cents: Number(m.$('#am').value), method: m.$('#md').value, reference: m.$('#rf').value }); m.close(); toast('Subscription activated'); refresh(); });
  }
  VIEWS.subscriptions = async () => {
    const f = F.subs; if (F.subScope === 'orgs') return subsOrgs();
    async function draw() {
      const r = await api('GET', '/api/admin/subscriptions?' + qs(f)); const pg = pager(r, (p) => { f.page = p; draw(); });
      $('#tbl').innerHTML = r.subscriptions.length ? `<div class="table-wrap"><table class="t sa-tbl"><thead><tr><th>Person</th><th>Plan</th><th>State</th><th>Ends</th><th>Tokens used</th><th class="num">Price</th><th></th></tr></thead><tbody>${r.subscriptions.map((s) => { const pct = s.token_limit ? Math.min(100, Math.round((s.tokens_used / s.token_limit) * 100)) : 0; return `<tr><td><a href="#/users/${s.user_id}"><b>${esc(s.name)}</b></a><div class="small muted">${esc(s.email)}</div></td><td>${esc(s.plan)}</td><td>${stateChip(s.state)}</td><td>${day(s.status === 'active' || s.status === 'cancelled' ? s.period_end : s.trial_end)}</td><td style="min-width:170px">${tok(s.tokens_used)} of ${s.token_limit ? tok(s.token_limit) : 'no limit'}<div class="progress"><i style="width:${pct}%"></i></div></td><td class="num">${money(s.price_cents)}</td><td><div class="sa-acts"><button class="btn sm" data-e="${s.user_id}">Edit</button><button class="btn sm primary" data-a="${s.user_id}">Renew</button></div></td></tr>`; }).join('')}</tbody></table></div>${pg.html}` : empty('No subscriptions match these filters.');
      pg.bind($('#tbl'));
      $$('[data-e]').forEach((b) => (b.onclick = () => subEditDlg(Number(b.dataset.e), r.subscriptions.find((x) => x.user_id == b.dataset.e))));
      $$('[data-a]').forEach((b) => (b.onclick = () => activateDlg(Number(b.dataset.a), r.subscriptions.find((x) => x.user_id == b.dataset.a))));
    }
    setView(`<div class="page">${head('Subscriptions', subTabs(), 'Plans, trials and token use for every person.')}<div class="sa-toolbar"><label class="sf">${ic('search')}<input type="search" id="fq" placeholder="Search name or email" value="${esc(f.q)}" aria-label="Search subscriptions"></label><select id="fs" aria-label="State"><option value="">Any state</option><option value="trial">Trial</option><option value="active">Active</option><option value="expired">Expired</option><option value="cancelled">Cancelled</option><option value="ended">Ended</option></select></div><div class="card" id="tbl">${loading()}</div></div>`);
    bindSubTabs(); $('#fs').value = f.state; let t; $('#fq').oninput = (e) => { clearTimeout(t); t = setTimeout(() => { f.q = e.target.value; f.page = 1; draw(); }, 250); }; $('#fs').onchange = (e) => { f.state = e.target.value; f.page = 1; draw(); };
    await draw();
  };

  // ---------- finance ----------
  function paymentDlg(p) {
    const edit = !!p.id;
    const m = modal({ title: edit ? 'Edit payment' : 'Record payment', body: `<div class="sa-modal-form">${field('Customer email', `<input type="email" id="em" value="${esc(p.email || '')}" ${edit || p.user_id ? 'disabled' : ''}>`)}<div class="two">${field('Amount in cents', `<input type="number" id="am" min="1" value="${p.amount_cents || ''}">`, 'For example 2500 is 25.00')}${field('Currency', `<input type="text" id="cu" maxlength="3" value="${esc(p.currency || 'USD')}">`)}</div><div class="two">${field('Kind', `<select id="kd"><option value="payment">Payment</option><option value="refund">Refund</option></select>`)}${field('Date', `<input type="date" id="dd" value="${dateInput(p.paid_at || new Date())}">`)}</div><div class="two">${field('Method', `<input type="text" id="md" maxlength="60" value="${esc(p.method || '')}" placeholder="Bank transfer, card">`)}${field('Reference', `<input type="text" id="rf" maxlength="120" value="${esc(p.reference || '')}">`)}</div>${field('Note', `<input type="text" id="nt" maxlength="500" value="${esc(p.note || '')}">`)}</div>`, footer: '<button class="btn" data-close>Cancel</button><button class="btn primary" id="go">Save</button>' });
    m.$('#kd').value = p.kind || 'payment';
    m.$('#go').onclick = () => busy(m.$('#go'), async () => {
      const body = { amount_cents: Number(m.$('#am').value), currency: m.$('#cu').value, kind: m.$('#kd').value, paid_at: m.$('#dd').value, method: m.$('#md').value, reference: m.$('#rf').value, note: m.$('#nt').value };
      if (edit) await api('PUT', `/api/admin/payments/${p.id}`, body); else await api('POST', '/api/admin/payments', { ...body, email: m.$('#em').value, user_id: p.user_id });
      m.close(); toast('Payment saved'); refresh();
    });
  }
  VIEWS.finance = async () => {
    const f = F.fin;
    const r = await api('GET', '/api/admin/finance?' + qs(f)); const t = r.totals; const cur = r.currency;
    const pg = pager(r.payments, (p) => { f.page = p; refresh(); });
    const mx = Math.max(1, ...r.by_month.map((x) => x.cents));
    setView(`<div class="page">${head('Finance and income', '<button class="btn" id="exp">' + ic('dl') + 'Export CSV</button><button class="btn primary" id="add">' + ic('plus') + 'Record payment</button>', `${day(r.from)} to ${day(r.to)}`)}
      ${note(r.note)}
      <div class="sa-toolbar"><label class="small muted">From <input type="date" id="ff" value="${f.from}"></label><label class="small muted">To <input type="date" id="ft" value="${f.to}"></label><button class="btn" id="fa">Apply</button><button class="btn ghost" id="fc">Last 12 months</button></div>
      <div class="sa-kpis">${kpi(money(t.net_cents, cur), 'Net income', `${money(t.gross_cents, cur)} gross, ${money(t.refunds_cents, cur)} refunds`, 'good')}${kpi(money(t.mrr_cents, cur), 'Monthly recurring revenue', `${nf(t.active_subscribers)} active subscribers`, 'info')}${kpi(money(t.arr_cents, cur), 'Annual run rate', 'MRR times twelve', 'info')}${kpi(usd(t.margin_usd), 'Income after AI cost', `AI cost ${usd(t.ai_cost_usd)} for this range`, t.margin_usd >= 0 ? 'good' : 'bad')}</div>
      ${r.organizations && r.organizations.by_org ? `<section class="card mt"><div class="card-head"><h3>Organization subscriptions</h3><a class="btn sm" href="#/organizations">Manage</a></div><div class="sa-kpis">${kpi(money(r.organizations.mrr_cents, cur), 'Organization recurring revenue', `${nf(r.organizations.active)} active organizations`, 'info')}${kpi(money(r.organizations.events_cents, cur), 'Seat and plan changes in range', 'Charges minus credits', r.organizations.events_cents >= 0 ? 'good' : 'warn')}</div>${r.organizations.by_org.length ? r.organizations.by_org.map((x) => `<div class="sa-bar-row"><a href="#/organizations/${x.id}">${esc(x.name)}</a><div class="progress"><i style="width:${Math.max(2, Math.round((Math.abs(x.cents) / Math.max(1, Math.abs(r.organizations.by_org[0].cents))) * 100))}%"></i></div><span class="n">${money(x.cents, cur)}</span></div>`).join('') : ''}</section>` : ''}
      <div class="sa-grid2 mt"><section class="card"><div class="card-head"><h3>Income by month</h3></div>${r.by_month.length ? bars(r.by_month.map((x) => ({ d: x.month, v: x.cents })), { cls: 'green', fmt: (v) => money(v, cur), label: 'Income by month' }) : empty('No income recorded in this range.')}</section>
      <section class="card"><div class="card-head"><h3>By method</h3></div>${r.by_method.length ? r.by_method.map((x) => `<div class="sa-bar-row"><span>${esc(x.method)}</span><div class="progress"><i style="width:${Math.max(2, Math.round((x.cents / Math.max(1, r.by_method[0].cents)) * 100))}%"></i></div><span class="n">${money(x.cents, cur)}</span></div>`).join('') : empty('No payments yet.')}</section></div>
      <div class="sa-grid2 mt"><section class="card"><div class="card-head"><h3>Top customers</h3></div>${r.top_customers.length ? r.top_customers.map((x) => `<div class="sa-bar-row"><span title="${esc(x.email)}" style="overflow:hidden;text-overflow:ellipsis">${esc(x.email)}</span><div class="progress"><i style="width:${Math.max(2, Math.round((x.cents / Math.max(1, r.top_customers[0].cents)) * 100))}%"></i></div><span class="n">${money(x.cents, cur)}</span></div>`).join('') : empty('No customers yet.')}</section>
      <section class="card"><div class="card-head"><h3>Demo payments</h3></div><div class="kpi"><div class="v">${money(t.demo_cents, cur)}</div><div class="l">From the in app demo subscribe step. Not counted as income.</div></div></section></div>
      <section class="card mt"><div class="card-head"><h3>Ledger</h3></div>${r.payments.rows.length ? `<div class="table-wrap"><table class="t sa-tbl"><thead><tr><th>Date</th><th>Customer</th><th class="num">Amount</th><th>Kind</th><th>Method</th><th>Reference</th><th></th></tr></thead><tbody>${r.payments.rows.map((p) => `<tr><td>${dt(p.paid_at)}</td><td>${esc(p.name || '')}<div class="small muted">${esc(p.email)}</div></td><td class="num">${money(p.amount_cents, p.currency)}</td><td>${p.status === 'demo' ? chip('amber', 'Demo') : chip(p.kind === 'refund' ? 'red' : 'green', p.kind)}</td><td>${esc(p.method)}</td><td>${esc(p.reference)}</td><td><div class="sa-acts"><button class="btn sm" data-pe="${p.id}">Edit</button><button class="btn sm danger" data-pd="${p.id}">Delete</button></div></td></tr>`).join('')}</tbody></table></div>${pg.html}` : empty('The ledger is empty. Record a payment to start.')}</section></div>`);
    pg.bind(view());
    $('#add').onclick = () => paymentDlg({}); $('#exp').onclick = () => download('/api/admin/finance/export.csv', 'payments.csv');
    $('#fa').onclick = () => { f.from = $('#ff').value; f.to = $('#ft').value; f.page = 1; refresh(); }; $('#fc').onclick = () => { f.from = ''; f.to = ''; f.page = 1; refresh(); };
    $$('[data-pe]').forEach((b) => (b.onclick = () => paymentDlg(r.payments.rows.find((x) => x.id == b.dataset.pe))));
    $$('[data-pd]').forEach((b) => (b.onclick = async () => { if (await confirmDlg({ title: 'Delete payment', message: 'This removes the payment from the ledger and from the totals.', ok: 'Delete', danger: true })) busy(null, async () => { await api('DELETE', `/api/admin/payments/${b.dataset.pd}`); toast('Payment deleted'); refresh(); }); }));
  };

  // ---------- AI consumption ----------
  VIEWS.ai = async () => {
    const days = F.aiDays; const r = await api('GET', `/api/admin/ai?days=${days}`); const t = r.totals;
    setView(`<div class="page">${head('AI consumption', `<div class="seg" role="group" aria-label="Range">${[7, 30, 90].map((d) => `<button data-d="${d}" class="${d === days ? 'on' : ''}">${d} days</button>`).join('')}</div>`, `Tokens and estimated cost for the last ${days} days.`)}
      ${note(r.note)}${r.configured ? '' : note('No Anthropic API key is set, so no AI calls are being made.', 'bad')}
      <div class="sa-kpis">${kpi(tok(t.total), 'Total tokens', `${nf(t.calls)} calls`, 'info')}${kpi(tok(t.input), 'Input tokens', `$${nf(r.rates.input_per_m, 2)} per million`, '')}${kpi(tok(t.output), 'Output tokens', `$${nf(r.rates.output_per_m, 2)} per million`, '')}${kpi(usd(t.cost), 'Estimated cost', `${usd(t.cost / days)} per day on average`, 'warn')}</div>
      <div class="sa-grid2 mt"><section class="card"><div class="card-head"><h3>Tokens per day</h3></div>${bars(r.daily.map((x) => ({ d: x.d, v: x.input + x.output })), { cls: 'orange', fmt: tok, label: 'Tokens per day' })}</section><section class="card"><div class="card-head"><h3>Cost per day</h3></div>${bars(r.daily.map((x) => ({ d: x.d, v: x.cost })), { cls: 'green', fmt: (v) => usd(v, 4), label: 'Cost per day' })}</section></div>
      <div class="sa-grid2 mt"><section class="card"><div class="card-head"><h3>By feature</h3></div>${r.by_source.length ? `<div class="table-wrap"><table class="t sa-tbl"><thead><tr><th>Feature</th><th class="num">Calls</th><th class="num">Tokens</th><th class="num">Cost</th></tr></thead><tbody>${r.by_source.map((s) => `<tr><td>${esc(s.source)}</td><td class="num">${nf(s.calls)}</td><td class="num">${tok(s.input + s.output)}</td><td class="num">${usd(s.cost, 4)}</td></tr>`).join('')}</tbody></table></div>` : empty('No AI use in this range.')}</section>
      <section class="card"><div class="card-head"><h3>By model</h3></div>${r.by_model.length ? `<div class="table-wrap"><table class="t sa-tbl"><thead><tr><th>Model</th><th class="num">Calls</th><th class="num">Tokens</th></tr></thead><tbody>${r.by_model.map((s) => `<tr><td>${esc(s.model)}</td><td class="num">${nf(s.calls)}</td><td class="num">${tok(s.input + s.output)}</td></tr>`).join('')}</tbody></table></div>` : empty('No model data yet.')}</section></div>
      <section class="card mt"><div class="card-head"><h3>By organization</h3><button class="btn sm" id="orgCsv">${ic('dl')}Export CSV</button></div>${(r.by_organization || []).length ? `<div class="table-wrap"><table class="t sa-tbl"><thead><tr><th>Organization</th><th class="num">Calls</th><th class="num">AI units</th><th class="num">Tokens</th><th class="num">Provider cost</th></tr></thead><tbody>${r.by_organization.map((x) => `<tr><td><a href="#/organizations/${x.id}"><b>${esc(x.name)}</b></a></td><td class="num">${nf(x.calls)}</td><td class="num">${nf(x.units)}</td><td class="num">${tok(x.input + x.output)}</td><td class="num">${usd(x.cost_usd, 4)}</td></tr>`).join('')}</tbody></table></div>` : empty('No organization has used AI in this range.')}</section>
      <section class="card mt"><div class="card-head"><h3>Top users</h3></div>${r.top_users.length ? `<div class="table-wrap"><table class="t sa-tbl"><thead><tr><th>Person</th><th class="num">Calls</th><th class="num">Input</th><th class="num">Output</th><th class="num">Cost</th></tr></thead><tbody>${r.top_users.map((u) => `<tr><td><a href="#/users/${u.id}"><b>${esc(u.name)}</b></a><div class="small muted">${esc(u.email)}</div></td><td class="num">${nf(u.calls)}</td><td class="num">${tok(u.input)}</td><td class="num">${tok(u.output)}</td><td class="num">${usd(u.cost, 4)}</td></tr>`).join('')}</tbody></table></div>` : empty('No one has used AI in this range.')}</section></div>`);
    $$('[data-d]').forEach((b) => (b.onclick = () => { F.aiDays = Number(b.dataset.d); refresh(); }));
    const oc = $('#orgCsv'); if (oc) oc.onclick = () => download('/api/admin/org-usage/export.csv', 'organization-ai-usage.csv');
  };

  // ---------- project manager usability ----------
  VIEWS.usability = async () => {
    const days = F.useDays; const r = await api('GET', `/api/admin/usability?days=${days}`); const k = r.kpis;
    const tbl = (cols, rows, emptyText) => rows.length ? `<div class="table-wrap"><table class="t sa-tbl"><thead><tr>${cols.map((c, i) => `<th class="${c[1] || ''}">${esc(c[0])}</th>`).join('')}</tr></thead><tbody>${rows.map((x) => `<tr>${x.map((v, i) => `<td class="${cols[i][1] || ''}">${v}</td>`).join('')}</tr>`).join('')}</tbody></table></div>` : empty(emptyText);
    const when = (iso) => (iso ? new Date(iso).toLocaleDateString(undefined, { month: 'short', day: 'numeric' }) : 'Never');
    const tone = { high: 'bad', medium: 'warn', low: 'info' };
    const sug = r.suggestions.length ? `<div class="sa-sug">${r.suggestions.map((x) => `<article class="sa-sug-i ${tone[x.priority]}"><div class="sa-sug-h"><span class="sa-tag sa-prio ${tone[x.priority]}">${esc(x.priority)} priority</span><span class="sa-tag">${esc(x.area)}</span>${x.users ? `<span class="small muted">${nf(x.users)} project manager${x.users === 1 ? '' : 's'}</span>` : ''}</div><h4>${esc(x.title)}</h4><p class="small muted"><b>Evidence.</b> ${esc(x.evidence)}</p><p class="small"><b>Suggested change.</b> ${esc(x.action)}</p></article>`).join('')}</div>`
      : empty(r.empty ? 'Suggestions appear once project managers have used the system.' : 'No clear friction found in this period. Keep watching as more project managers join.');
    const maxShare = Math.max(1, ...r.screens.map((x) => x.views));
    const share = (v, m) => `<span class="sa-meter" aria-hidden="true"><i style="width:${Math.round((v / m) * 100)}%"></i></span>`;
    setView(`<div class="page">${head('Project manager usability', `<div class="seg" role="group" aria-label="Range">${[7, 14, 30, 60, 90].map((d) => `<button data-d="${d}" class="${d === days ? 'on' : ''}">${d} days</button>`).join('')}</div>`, `How project managers move through the product in the last ${days} days, and what to change to make their journey smoother.`)}
      ${r.note ? note(r.note, 'bad') : ''}
      ${r.empty && !r.note ? note('No usage has been recorded in this period yet. Steps are recorded automatically as project managers work. Only screen names and button names are kept, never project content or typed text, and they are deleted after 90 days.') : ''}
      <div class="sa-kpis">
        ${kpi(nf(k.users), 'Active project managers', `${nf(k.sessions)} sessions`, 'info')}
        ${kpi(k.avg_session_min >= 1 ? nf(k.avg_session_min, 1) + ' min' : Math.round(k.avg_session_min * 60) + ' sec', 'Average session', `${nf(k.avg_screens, 1)} screens and ${nf(k.avg_actions, 1)} actions per session`, 'info')}
        ${kpi(k.returning_pct + '%', 'Came back on another day', 'Active on two or more days', k.users < 3 ? '' : k.returning_pct >= 60 ? 'good' : k.returning_pct >= 40 ? 'warn' : 'bad')}
        ${kpi(nf(k.friction_events), 'Friction moments', `${nf(k.rage)} repeated clicks, ${nf(k.slow)} slow calls, ${nf(k.fail)} failed calls`, k.friction_events ? 'warn' : 'good')}
      </div>
      <section class="card mt"><div class="card-head"><h3>Suggestions to enhance the journey</h3><span class="small muted">${nf(r.suggestions.length)} based on tracked behavior</span></div>${sug}</section>
      <div class="sa-grid2 mt">
        <section class="card"><div class="card-head"><h3>Active project managers per day</h3></div>${bars(r.daily.map((x) => ({ d: x.d, v: x.users })), { label: 'Active project managers per day' })}</section>
        <section class="card"><div class="card-head"><h3>Sessions per day</h3></div>${bars(r.daily.map((x) => ({ d: x.d, v: x.sessions })), { cls: 'orange', label: 'Sessions per day' })}</section>
      </div>
      <section class="card mt"><div class="card-head"><h3>Where time goes</h3><span class="small muted">Every screen project managers opened</span></div>
        ${tbl([['Screen'], ['Visits', 'num'], ['Share of visits'], ['Project managers', 'num'], ['Average time', 'num'], ['Left within 5 seconds', 'num']], r.screens.map((x) => [esc(x.label), nf(x.views), share(x.views, maxShare), nf(x.users), x.dwell_s >= 60 ? nf(x.dwell_s / 60, 1) + ' min' : x.dwell_s + ' s', x.quick_pct + '%']), 'No screens recorded yet.')}
        ${r.unused.length && k.users ? `<p class="small muted" style="margin-top:10px"><b>Never opened:</b> ${r.unused.map((x) => esc(x.label)).join(', ')}.</p>` : ''}</section>
      <div class="sa-grid2 mt">
        <section class="card"><div class="card-head"><h3>Most common paths</h3><span class="small muted">From one screen to the next</span></div>${tbl([['From'], ['To'], ['Times', 'num'], ['Project managers', 'num']], r.transitions.map((x) => [esc(x.from), esc(x.to), nf(x.count), nf(x.users)]), 'No paths yet.')}</section>
        <section class="card"><div class="card-head"><h3>Back and forth loops</h3><span class="small muted">A to B and straight back to A</span></div>${tbl([['Between'], ['Times', 'num'], ['Project managers', 'num']], r.loops.map((x) => [esc(x.a) + ' and ' + esc(x.b), nf(x.count), nf(x.users)]), 'No loops found.')}</section>
        <section class="card"><div class="card-head"><h3>Where sessions start</h3></div>${tbl([['Screen'], ['Sessions', 'num']], r.first_screens.map((x) => [esc(x.label), nf(x.count)]), 'No data yet.')}</section>
        <section class="card"><div class="card-head"><h3>Where sessions end</h3></div>${tbl([['Screen'], ['Sessions', 'num']], r.exit_screens.map((x) => [esc(x.label), nf(x.count)]), 'No data yet.')}</section>
      </div>
      <section class="card mt"><div class="card-head"><h3>Friction</h3><span class="small muted">Repeated clicks, slow calls and failed calls</span></div>
        <div class="sa-grid3">
          <div><h4 class="sa-sub">Repeated clicks</h4>${tbl([['Where'], ['Bursts', 'num'], ['People', 'num']], r.friction.rage.map((x) => [esc(x.screen + ': ' + (x.name || 'unnamed')), nf(x.count), nf(x.users)]), 'None found.')}</div>
          <div><h4 class="sa-sub">Slow calls</h4>${tbl([['Call'], ['Times', 'num'], ['Average', 'num']], r.friction.slow.map((x) => [esc(x.target || 'unknown'), nf(x.count), x.avg_s + ' s']), 'None found.')}</div>
          <div><h4 class="sa-sub">Failed calls</h4>${tbl([['Call'], ['Times', 'num'], ['People', 'num']], r.friction.fail.map((x) => [esc(x.target || 'unknown'), nf(x.count), nf(x.users)]), 'None found.')}</div>
        </div></section>
      <section class="card mt"><div class="card-head"><h3>Real user speed</h3><span class="small muted">Measured in each person's browser. The slowest quarter of page views, so one fast visit cannot hide a slow one</span></div>
        <div class="sa-grid2">
          <div>${tbl([['Measure'], ['Device'], ['Page views', 'num'], ['Slowest quarter', 'num'], ['Rating']], ((r.vitals && r.vitals.metrics) || []).map((x) => [esc(x.name), esc(x.device), nf(x.samples), x.p75 + (x.unit ? ' ' + x.unit : ''), `<span class="chip ${x.rating === 'good' ? 'green' : x.rating === 'poor' ? 'red' : 'amber'}">${esc(x.rating)}</span>`]), 'No speed readings yet. They arrive as people use the app.')}</div>
          <div><h4 class="sa-sub">Slowest screens to show their main content</h4>${tbl([['Screen'], ['Page views', 'num'], ['Time', 'num']], ((r.vitals && r.vitals.slowest_screens) || []).map((x) => [esc(x.label), nf(x.samples), x.lcp_ms + ' ms']), 'None yet.')}</div>
        </div></section>
      <section class="card mt"><div class="card-head"><h3>Features used</h3><span class="small muted">Buttons and controls, by how many project managers use them</span></div>
        ${tbl([['Control'], ['Where'], ['Uses', 'num'], ['Project managers', 'num'], ['Adoption', 'num']], r.actions.map((x) => [esc(x.name || x.target), esc(x.screen), nf(x.count), nf(x.users), x.adoption_pct + '%']), 'No actions recorded yet.')}</section>
      <div class="sa-grid2 mt">
        <section class="card"><div class="card-head"><h3>Devices</h3></div>${tbl([['Device'], ['Project managers', 'num'], ['Sessions', 'num'], ['Friction', 'num']], r.devices.map((x) => [esc(x.device), nf(x.users), nf(x.sessions), x.friction_pct + '%']), 'No data yet.')}</section>
        <section class="card"><div class="card-head"><h3>New project managers</h3></div>${r.onboarding.new_users ? `<p>${nf(r.onboarding.new_users)} accounts joined in the last 14 days and were active. ${nf(r.onboarding.stalled)} of them never opened a project.</p>` : empty('No new project managers were active in this period.')}</section>
      </div>
      <section class="card mt"><div class="card-head"><h3>Each project manager</h3><span class="small muted">Up to 100 most active</span></div>
        ${tbl([['Person'], ['Sessions', 'num'], ['Active days', 'num'], ['Screens', 'num'], ['Actions', 'num'], ['Friction', 'num'], ['Main device'], ['Last active']], r.people.map((x) => [`<b>${esc(x.name)}</b>${x.is_new ? ' <span class="sa-tag">New</span>' : ''}<div class="small muted">${esc(x.email)}</div>`, nf(x.sessions), nf(x.active_days), nf(x.screens), nf(x.actions), nf(x.friction), esc(x.device || ''), when(x.last_at)]), 'No project managers yet.')}</section>
    </div>`);
    $$('[data-d]').forEach((b) => (b.onclick = () => { F.useDays = Number(b.dataset.d); refresh(); }));
  };

  // ---------- projects ----------
  VIEWS.projects = async () => {
    const f = F.projects;
    async function draw() {
      const r = await api('GET', '/api/admin/projects?' + qs(f)); const pg = pager(r, (p) => { f.page = p; draw(); });
      $('#tbl').innerHTML = r.projects.length ? `<div class="table-wrap"><table class="t sa-tbl"><thead><tr><th>Project</th><th>Organization</th><th>Owner</th><th class="num">Members</th><th class="num">Tasks</th><th>Updated</th><th></th></tr></thead><tbody>${r.projects.map((p) => `<tr><td><b>${esc(p.name)}</b>${p.program ? `<div class="small muted">${esc(p.program)}</div>` : ''}</td><td>${p.organization ? `<a href="#/organizations/${p.organization_id}">${esc(p.organization)}</a>` : '<span class="muted">Personal</span>'}</td><td><a href="#/users/${p.owner_id}">${esc(p.owner_name)}</a><div class="small muted">${esc(p.owner_email)}</div></td><td class="num">${nf(p.members)}</td><td class="num">${nf(p.tasks)}</td><td>${dt(p.updated_at)}</td><td><div class="sa-acts"><button class="btn sm" data-t="${p.id}">Transfer</button><button class="btn sm" data-mv="${p.id}">Move</button><button class="btn sm danger" data-x="${p.id}">Delete</button></div></td></tr>`).join('')}</tbody></table></div>${pg.html}` : empty('No projects match.');
      pg.bind($('#tbl'));
      $$('[data-t]').forEach((b) => (b.onclick = () => { const p = r.projects.find((x) => x.id == b.dataset.t); const m = modal({ title: 'Transfer ownership', body: `<div class="sa-modal-form"><p class="muted" style="margin:0">${esc(p.name)} is owned by ${esc(p.owner_email)}.</p>${field('New owner email', '<input type="email" id="em">', 'The person must already have an account. They become the project manager.')}</div>`, footer: '<button class="btn" data-close>Cancel</button><button class="btn primary" id="go">Transfer</button>' }); m.$('#go').onclick = () => busy(m.$('#go'), async () => { const em = m.$('#em').value.trim().toLowerCase(); const found = (await api('GET', '/api/admin/users?' + qs({ q: em }))).users.find((u) => u.email === em); if (!found) throw new Error('No account uses that email'); await api('PUT', `/api/admin/projects/${p.id}`, { owner_id: found.id }); m.close(); toast('Ownership transferred'); draw(); }); }));
      $$('[data-mv]').forEach((b) => (b.onclick = () => moveProjectDlg(r.projects.find((x) => x.id == b.dataset.mv), draw)));
      $$('[data-x]').forEach((b) => (b.onclick = async () => { const p = r.projects.find((x) => x.id == b.dataset.x); if (await confirmDlg({ title: 'Delete project', message: `This permanently deletes ${esc(p.name)} with all its tasks, documents and reports. It cannot be undone.`, ok: 'Delete project', danger: true })) busy(null, async () => { await api('DELETE', `/api/admin/projects/${p.id}`); toast('Project deleted'); draw(); }); }));
    }
    setView(`<div class="page">${head('Projects', '', 'Every project across all accounts.')}<div class="sa-toolbar"><label class="sf">${ic('search')}<input type="search" id="fq" placeholder="Search project or owner email" value="${esc(f.q)}" aria-label="Search projects"></label><select id="fo" aria-label="Organization"></select></div><div class="card" id="tbl">${loading()}</div></div>`);
    api('GET', '/api/admin/user-types').then((ut) => { $('#fo').innerHTML = '<option value="">All projects</option><option value="none">Personal only</option><option value="any">Any organization</option>' + ut.organizations.map((o) => `<option value="${o.id}">${esc(o.name)}</option>`).join(''); $('#fo').value = f.organization_id || ''; }).catch(() => {});
    $('#fo').onchange = (e) => { f.organization_id = e.target.value; f.page = 1; draw(); };
    let t; $('#fq').oninput = (e) => { clearTimeout(t); t = setTimeout(() => { f.q = e.target.value; f.page = 1; draw(); }, 250); };
    await draw();
  };

  // ---------- widgets ----------
  VIEWS.widgets = async () => {
    const f = F.widgets;
    async function draw() {
      const r = await api('GET', '/api/admin/widgets?' + qs(f)); const pg = pager(r, (p) => { f.page = p; draw(); });
      $('#tbl').innerHTML = r.widgets.length ? `<div class="table-wrap"><table class="t sa-tbl"><thead><tr><th>Widget</th><th>Group</th><th>Owner</th><th>Status</th><th class="num">Installs</th><th class="num">Rating</th><th></th></tr></thead><tbody>${r.widgets.map((w) => `<tr><td><b>${esc(w.title)}</b></td><td>${esc(w.group)}</td><td>${esc(w.owner)}</td><td>${chip(w.status === 'published' ? 'green' : w.status === 'draft' ? 'gray' : 'amber', w.status)}</td><td class="num">${nf(w.installs)}</td><td class="num">${w.rating == null ? 'None' : w.rating}</td><td><div class="sa-acts">${w.status === 'published' ? `<button class="btn sm" data-s="${w.id}|unpublished">Unpublish</button>` : w.status === 'unpublished' ? `<button class="btn sm" data-s="${w.id}|published">Republish</button>` : ''}<button class="btn sm danger" data-x="${w.id}">Delete</button></div></td></tr>`).join('')}</tbody></table></div>${pg.html}` : empty('No widgets have been created yet.');
      pg.bind($('#tbl'));
      $$('[data-s]').forEach((b) => (b.onclick = () => busy(b, async () => { const [id, st] = b.dataset.s.split('|'); await api('POST', `/api/admin/widgets/${id}/status`, { status: st }); toast('Widget updated'); draw(); })));
      $$('[data-x]').forEach((b) => (b.onclick = async () => { if (await confirmDlg({ title: 'Delete widget', message: 'This removes the widget and takes it off every overview where it was added.', ok: 'Delete widget', danger: true })) busy(null, async () => { await api('DELETE', `/api/admin/widgets/${b.dataset.x}`); toast('Widget deleted'); draw(); }); }));
    }
    setView(`<div class="page">${head('Widgets', '', 'Marketplace widgets built by people on the platform.')}<div class="card" id="tbl">${loading()}</div></div>`);
    await draw();
  };

  // ---------- configuration ----------
  VIEWS.config = async () => {
    const r = await api('GET', '/api/admin/config'); const e = r.environment;
    setView(`<div class="page">${head('Configuration', '<button class="btn primary" id="save">Save changes</button>', 'Settings take effect within a few seconds. Every change is written to the audit log.')}
      <section class="card"><div class="card-head"><h3>Platform settings</h3></div><div class="sa-cfg" id="cfg">${r.settings.map((s) => `<div class="sa-cfg-row"><div><b>${esc(s.label)}</b><div class="d">Default ${esc(String(s.default))}</div></div><div>${s.type === 'bool' ? `<button type="button" class="tgl ${s.value ? 'on' : ''}" data-k="${s.key}" data-t="bool" role="switch" aria-checked="${!!s.value}" aria-label="${esc(s.label)}"><i></i></button>` : `<input ${s.type === 'text' ? 'type="text" maxlength="' + (s.max || 300) + '"' : 'type="number" step="' + (s.type === 'num' ? 'any' : '1') + '" min="' + s.min + '" max="' + s.max + '"'} data-k="${s.key}" data-t="${s.type}" value="${esc(s.value)}" aria-label="${esc(s.label)}">`}</div></div>`).join('')}</div></section>
      <section class="card mt"><div class="card-head"><h3>Environment</h3></div><dl class="sa-dl"><dt>Anthropic API key</dt><dd>${e.anthropic_key ? chip('green', 'Set') : chip('red', 'Missing')}</dd><dt>Database</dt><dd>${e.database === 'pg' ? 'Postgres' : 'Embedded Postgres'}</dd><dt>Published app</dt><dd>${e.replit_deployment ? 'Yes' : 'No'}</dd><dt>Site address</dt><dd>${esc(e.site_url || 'Not set')}</dd><dt>Time zone</dt><dd>${esc(e.app_tz)}</dd><dt>Jira sign in</dt><dd>${e.jira_oauth ? chip('green', 'Configured') : chip('gray', 'Not configured')}</dd><dt>Outlook sign in</dt><dd>${e.outlook_oauth ? chip('green', 'Configured') : chip('gray', 'Not configured')}</dd><dt>Demo account</dt><dd>${e.demo_account ? chip('amber', 'On') : chip('gray', 'Off')}</dd><dt>Super admin emails</dt><dd>${esc(e.super_admin_emails.join(', '))}</dd></dl><p class="small muted" style="margin-bottom:0">${esc(e.note)}</p></section></div>`);
    $$('#cfg .tgl').forEach((b) => (b.onclick = () => { b.classList.toggle('on'); b.setAttribute('aria-checked', b.classList.contains('on')); }));
    $('#save').onclick = () => busy($('#save'), async () => {
      const settings = {}; $$('#cfg [data-k]').forEach((el) => { settings[el.dataset.k] = el.dataset.t === 'bool' ? el.classList.contains('on') : el.dataset.t === 'text' ? el.value : el.value === '' ? NaN : Number(el.value); });
      await api('PUT', '/api/admin/config', { settings }); toast('Settings saved'); refresh();
    });
  };

  // ---------- email ----------
  // One screen with tabs: Sender and limits, Templates, Delivery log, Blocked addresses, Abuse reports.
  VIEWS.email = async (rest) => {
    const t0 = String(rest[0] || '').split('?')[0], tab = ['settings', 'templates', 'log', 'blocked', 'abuse'].includes(t0) ? t0 : 'settings';
    const r = await api('GET', '/api/admin/email'); const c = r.settings, p = r.provider, st = r.stats;
    const tabs = [['settings', 'Sender and limits'], ['templates', 'Emails'], ['log', 'Delivery log'], ['blocked', `Blocked addresses${st.suppressed ? ' (' + st.suppressed + ')' : ''}`], ['abuse', `Abuse reports${st.open_abuse ? ' (' + st.open_abuse + ')' : ''}`]];
    const shell2 = (inner) => setView(`<div class="page">${head('Email', '', 'Every email the platform sends comes from one address. Reports show the project manager name in the subject.')}
      ${r.available === false ? `<div class="card mb small" style="background:var(--warning-soft)"><div class="row">${ic('alert')}<div>The email tables are not in the database yet. Publish the app so the database update runs, then reload this page.</div></div></div>` : ''}
      <div class="sa-kpis">${kpi(p.configured ? 'On' : 'Off', 'Email service', p.configured ? `${esc(p.from_address || '')}` : 'Add the secrets below', p.configured ? 'good' : 'bad')}${kpi(nf(st.sent7), 'Sent, 7 days', `${nf(st.failed7)} failed, ${nf(st.bounced7)} bounced`, st.failed7 ? 'warn' : 'good')}${kpi(nf(st.queued), 'Waiting to retry', '', st.queued ? 'warn' : 'good')}${kpi(nf(st.suppressed), 'Blocked addresses', 'Bounced, complained or blocked', '')}</div>
      <div class="tabs mt" role="tablist">${tabs.map(([k, l]) => `<a class="tab ${k === tab ? 'active' : ''}" role="tab" href="#/email/${k}">${esc(l)}</a>`).join('')}</div><div class="mt">${inner}</div></div>`);
    const tog = (k, on) => `<button class="tgl ${on ? 'on' : ''}" role="switch" aria-checked="${!!on}" data-k="${k}" data-t="bool"></button>`;
    const num2 = (k, v, min, max) => `<input type="number" class="in" data-k="${k}" data-t="int" min="${min}" max="${max}" value="${esc(v)}" style="width:110px">`;
    const txt = (k, v, ph) => `<input type="text" class="in" data-k="${k}" data-t="text" value="${esc(v)}" placeholder="${esc(ph || '')}" style="width:280px">`;
    const row2 = (b, d, ctl) => `<div class="sa-cfg-row"><div><b>${esc(b)}</b><div class="d">${esc(d)}</div></div><div>${ctl}</div></div>`;
    const collect = (root) => { const o = {}; $$('[data-k]', root).forEach((el) => { const k = el.dataset.k; if (el.dataset.t === 'bool') o[k] = el.classList.contains('on'); else if (el.dataset.t === 'int') o[k] = el.value === '' ? NaN : Number(el.value); else o[k] = el.value; }); return o; };
    const bindTgl = (root) => $$('.tgl', root).forEach((b) => (b.onclick = () => { b.classList.toggle('on'); b.setAttribute('aria-checked', b.classList.contains('on')); }));
    if (tab === 'settings') {
      shell2(`<section class="card"><div class="card-head"><h3>Provider</h3><button class="btn sm" id="dom">Check DNS records</button></div>
        <dl class="sa-dl"><dt>Provider</dt><dd>${esc(p.name)}</dd><dt>API key</dt><dd>${p.api_key ? chip('green', 'Set') : chip('red', 'Missing')}</dd><dt>Sender address</dt><dd>${p.from_address ? esc(p.from_address) : chip('red', 'Missing')}</dd><dt>Site address for links</dt><dd>${p.site_url ? esc(p.site_url) : chip('red', 'Missing')}</dd><dt>Delivery events</dt><dd>${p.webhook_secret ? chip('green', 'Signed events on') : chip('amber', 'Not set')}</dd></dl>
        <p class="small muted" style="margin:8px 0 0">${esc(p.note || '')}</p><div id="domOut"></div>
        <div class="row mt"><button class="btn" id="testBtn">Send a test to me</button><select id="testKey" class="in">${r.templates.map((t) => `<option value="${esc(t.key)}">${esc(t.label)}</option>`).join('')}</select><select id="testLang" class="in"><option value="en">English</option><option value="ar">Arabic</option></select></div></section>
        <section class="card mt"><div class="card-head"><h3>Sender and style</h3><button class="btn primary sm" id="saveSet">Save changes</button></div><div class="sa-cfg" id="cfgE">
        ${row2('Sender name', 'Shown as the name of the sender. The address is always the platform no reply address.', txt('sender_name', c.sender_name))}
        ${row2('Replies go to the project manager', 'On report emails only. Other emails say do not reply.', tog('reply_to_pm', c.reply_to_pm))}
        ${row2('Brand color', 'Buttons and the header line in every email. Example #2F55E4', txt('brand_color', c.brand_color, '#2F55E4'))}
        ${row2('Footer text', 'One line under every email. Leave empty for none.', txt('footer_text', c.footer_text))}
        ${row2('Company address', 'Shown in the footer of optional emails. Required by many countries for marketing style mail.', txt('legal_address', c.legal_address))}
        ${row2('Support email', 'Where readers can reach you.', txt('support_email', c.support_email))}</div></section>
        <section class="card mt"><div class="card-head"><h3>Report sharing</h3><button class="btn primary sm" id="saveSet2">Save changes</button></div><div class="sa-cfg" id="cfgS">
        ${row2('Link lasts by default (days)', 'Used when the project manager does not choose.', num2('link_days_default', c.link_days_default, 1, 365))}
        ${row2('Longest a link may last (days)', '', num2('link_days_max', c.link_days_max, 1, 365))}
        ${row2('Allow a passcode', 'The passcode is never in the email.', tog('passcode_allowed', c.passcode_allowed))}
        ${row2('Allow the headline status in the email', 'Off keeps project status out of the inbox. Each sender still chooses per report.', tog('status_in_body_allowed', c.status_in_body_allowed))}
        ${row2('People per send', '', num2('max_recipients', c.max_recipients, 1, 50))}
        ${row2('Recipients per sender per day', '0 stops sharing by email.', num2('daily_cap', c.daily_cap, 0, 1000))}
        ${row2('Largest file (MB)', '', num2('max_file_mb', c.max_file_mb, 1, 40))}
        ${row2('Sender must confirm their email', 'Stops new accounts from mailing reports at once.', tog('require_verified_for_share', c.require_verified_for_share))}</div></section>
        <section class="card mt"><div class="card-head"><h3>Optional emails people can choose</h3><button class="btn primary sm" id="saveCat">Save changes</button></div><div class="sa-cfg" id="cfgC">
        ${r.categories.map((k) => row2(k.label, k.hint, `<label class="row" style="gap:6px">Offer ${tog('off_' + k.key, c.categories_offered[k.key])}</label><select class="in" data-cd="${esc(k.key)}">${k.freq.map((f) => `<option value="${f}" ${c.category_defaults[k.key] === f ? 'selected' : ''}>Default ${f}</option>`).join('')}</select>`)).join('')}</div></section>`);
      bindTgl(view());
      const saveWith = (btn, id, extra) => { btn.onclick = () => busy(btn, async () => { const settings = collect($(id)); if (extra) extra(settings); await api('PUT', '/api/admin/email/settings', { settings }); toast('Email settings saved'); refresh(); }); };
      saveWith($('#saveSet'), '#cfgE'); saveWith($('#saveSet2'), '#cfgS');
      $('#saveCat').onclick = () => busy($('#saveCat'), async () => { const o = {}, d = {}; r.categories.forEach((k) => { o[k.key] = $(`[data-k="off_${k.key}"]`).classList.contains('on'); d[k.key] = $(`[data-cd="${k.key}"]`).value; }); await api('PUT', '/api/admin/email/settings', { settings: { categories_offered: o, category_defaults: d } }); toast('Saved'); refresh(); });
      $('#dom').onclick = () => busy($('#dom'), async () => { const d = await api('GET', '/api/admin/email/domain'); $('#domOut').innerHTML = d.domain ? `<table class="tbl small mt"><tbody>${d.checks.map((x) => `<tr><td><b>${esc(x.id)}</b></td><td>${x.level === 'ok' ? chip('green', 'Found') : x.level === 'warn' ? chip('amber', 'Check it') : chip('gray', 'Not found')}</td><td class="muted">${esc(x.note)}</td></tr>`).join('')}</tbody></table><p class="small muted">Checked for ${esc(d.domain)}. Use a sending subdomain such as mail.yourcompany.com.</p>` : '<p class="small muted">Set the sender address first.</p>'; });
      $('#testBtn').onclick = () => busy($('#testBtn'), async () => { const o = await api('POST', '/api/admin/email/test', { key: $('#testKey').value, lang: $('#testLang').value }); toast(o.status === 'sent' ? `Test sent to ${o.to}` : `Test result: ${o.status}${o.error ? ', ' + o.error : ''}`, o.status === 'sent' ? undefined : 'err'); });
    } else if (tab === 'templates') {
      const groups = {}; r.templates.forEach((t) => (groups[t.group] = groups[t.group] || []).push(t));
      shell2(Object.entries(groups).map(([g, list]) => `<section class="card mb"><div class="card-head"><h3>${esc(g)}</h3></div><table class="tbl"><tbody>${list.map((t) => `<tr><td><b>${esc(t.label)}</b><div class="small muted">${t.mandatory ? 'Always sent' : 'Optional, people can turn it off'}${t.override && (t.override.subject || t.override.intro) ? ' · Edited' : ''}</div></td><td>${t.mandatory ? chip('gray', 'Required') : tog('en_' + t.key, t.enabled)}</td><td style="text-align:end"><button class="btn sm" data-ed="${esc(t.key)}">Edit and preview</button></td></tr>`).join('')}</tbody></table></section>`).join(''));
      bindTgl(view());
      $$('[data-k^="en_"]').forEach((b) => b.addEventListener('click', () => busy(null, async () => { await api('PUT', '/api/admin/email/templates/' + b.dataset.k.slice(3), { enabled: b.classList.contains('on') }); toast('Saved'); })));
      $$('[data-ed]').forEach((b) => (b.onclick = () => editTemplate(r.templates.find((t) => t.key === b.dataset.ed))));
    } else if (tab === 'log') {
      const q = new URLSearchParams(location.hash.split('?')[1] || '');
      const l = await api('GET', '/api/admin/email/log?' + qs({ status: q.get('status'), template: q.get('template'), q: q.get('q'), page: q.get('page') }));
      const chipFor = (s) => chip(s === 'sent' || s === 'delivered' ? 'green' : s === 'failed' || s === 'bounced' || s === 'complained' ? 'red' : s === 'queued' ? 'amber' : 'gray', s);
      shell2(`<div class="row wrap mb"><input class="in" id="lq" placeholder="Search address or subject" value="${esc(q.get('q') || '')}"><select class="in" id="ls"><option value="">Any status</option>${['sent', 'delivered', 'queued', 'failed', 'bounced', 'complained', 'skipped', 'suppressed'].map((s) => `<option ${q.get('status') === s ? 'selected' : ''}>${s}</option>`).join('')}</select><select class="in" id="lt"><option value="">Any email</option>${r.templates.map((t) => `<option value="${esc(t.key)}" ${q.get('template') === t.key ? 'selected' : ''}>${esc(t.label)}</option>`).join('')}</select><button class="btn" id="lgo">Filter</button></div>
        ${l.available === false ? '<p class="muted">No delivery log yet.</p>' : `<table class="tbl small"><thead><tr><th>When</th><th>Email</th><th>To</th><th>Subject</th><th>Status</th><th></th></tr></thead><tbody>${l.entries.map((e) => `<tr><td>${esc(dt(e.at))}</td><td>${esc(e.template)}</td><td>${esc(e.to)}</td><td>${esc(e.subject)}</td><td>${chipFor(e.status)}${e.error ? `<div class="muted">${esc(e.error)}</div>` : ''}</td><td>${e.retryable ? `<button class="btn sm" data-rt="${e.id}">Send again</button>` : ''}</td></tr>`).join('') || '<tr><td colspan="6" class="muted">Nothing here yet.</td></tr>'}</tbody></table><p class="small muted mt">${nf(l.total)} messages. The text of a message is not kept after it is sent.</p>`}`);
      $('#lgo').onclick = () => { location.hash = '#/email/log?' + qs({ q: $('#lq').value.trim(), status: $('#ls').value, template: $('#lt').value }); };
      $$('[data-rt]').forEach((b) => (b.onclick = () => busy(b, async () => { const o = await api('POST', `/api/admin/email/log/${b.dataset.rt}/retry`, {}); toast(o.status === 'sent' ? 'Sent' : `Result: ${o.status}`); refresh(); })));
    } else if (tab === 'blocked') {
      const l = await api('GET', '/api/admin/email/suppressions');
      shell2(`<section class="card"><div class="card-head"><h3>Blocked addresses</h3></div><p class="small muted" style="margin-top:0">The platform never emails these addresses, not even security emails. Bounces and complaints are added here by the provider events.</p>
        <div class="row mb"><input class="in" id="sb" placeholder="name@company.com" style="width:260px"><input class="in" id="sn" placeholder="Note (optional)" style="width:240px"><button class="btn primary" id="sadd">Block address</button></div>
        <table class="tbl small"><thead><tr><th>Address</th><th>Reason</th><th>Added</th><th></th></tr></thead><tbody>${l.entries.map((e) => `<tr><td>${esc(e.email)}</td><td>${esc(e.reason)}${e.note ? `<div class="muted">${esc(e.note)}</div>` : ''}</td><td>${esc(dt(e.at))}</td><td><button class="btn sm" data-un="${esc(e.email)}">Unblock</button></td></tr>`).join('') || '<tr><td colspan="4" class="muted">No blocked addresses.</td></tr>'}</tbody></table></section>`);
      $('#sadd').onclick = () => busy($('#sadd'), async () => { await api('POST', '/api/admin/email/suppressions', { email: $('#sb').value, note: $('#sn').value }); toast('Address blocked'); refresh(); });
      $$('[data-un]').forEach((b) => (b.onclick = async () => { if (!await confirmDlg({ title: 'Unblock this address?', message: `${esc(b.dataset.un)} will receive email again. Only do this if the person asked you to.`, ok: 'Unblock' })) return; await busy(b, async () => { await api('DELETE', '/api/admin/email/suppressions/' + encodeURIComponent(b.dataset.un)); toast('Address unblocked'); refresh(); }); }));
    } else {
      const l = await api('GET', '/api/admin/email/abuse');
      shell2(`<section class="card"><div class="card-head"><h3>Abuse reports</h3></div><p class="small muted" style="margin-top:0">A reader reported a shared report email. The link is already closed and the reader address is blocked. Three reports in a week pause that sender automatically.</p>
        <table class="tbl small"><thead><tr><th>When</th><th>Reader</th><th>Report</th><th>Sender</th><th>Status</th><th></th></tr></thead><tbody>${l.entries.map((e) => `<tr><td>${esc(dt(e.at))}</td><td>${esc(e.reader)}</td><td>${esc(e.title)}</td><td>${esc(e.owner || '')}<div class="muted">${esc(e.owner_email || '')}</div></td><td>${chip(e.status === 'open' ? 'amber' : e.status === 'blocked' ? 'red' : 'gray', e.status)}</td><td style="white-space:nowrap">${e.status === 'open' ? `<button class="btn sm" data-ab="dismiss" data-id="${e.id}">Dismiss</button> ` : ''}${e.status === 'blocked' ? `<button class="btn sm" data-ab="unblock_sender" data-id="${e.id}">Unblock sender</button>` : `<button class="btn sm danger" data-ab="block_sender" data-id="${e.id}">Block sender</button>`}</td></tr>`).join('') || '<tr><td colspan="6" class="muted">No reports. That is good news.</td></tr>'}</tbody></table></section>`);
      $$('[data-ab]').forEach((b) => (b.onclick = () => busy(b, async () => { await api('POST', `/api/admin/email/abuse/${b.dataset.id}`, { action: b.dataset.ab }); toast('Saved'); refresh(); })));
    }
  };
  function editTemplate(t) {
    const m = modal({ title: t.label, size: 'xl', body: `<div class="form-grid" style="grid-template-columns:1fr 1fr;align-items:start"><div>
      <label class="f">Subject<input type="text" id="tSub" maxlength="150" value="${esc((t.override || {}).subject || '')}" placeholder="Leave empty to use the standard subject"></label>
      <label class="f">Opening text<textarea id="tIntro" rows="4" maxlength="500" placeholder="Leave empty to use the standard text">${esc((t.override || {}).intro || '')}</textarea></label>
      <p class="small muted">You can use {{name}} for the person first name. Links, addresses and requests for passwords are not allowed. The report subject always starts with the project manager name.</p>
      <div class="row"><select id="tLang" class="in"><option value="en">English</option><option value="ar">Arabic</option></select><button class="btn" id="tPrev">Preview</button><button class="btn" id="tTest">Send test to me</button></div></div>
      <div><div class="small muted" id="tSubj" style="margin-bottom:6px"></div><iframe id="tFrame" title="Preview" sandbox="" style="width:100%;height:460px;border:1px solid var(--border);border-radius:10px;background:#fff"></iframe></div></div>`,
      footer: '<button class="btn" data-close>Close</button><button class="btn primary" id="tSave">Save</button>' });
    const prev = async () => { const o = await api('GET', `/api/admin/email/preview?key=${encodeURIComponent(t.key)}&lang=${$('#tLang', m.el).value}`); $('#tSubj', m.el).textContent = 'Subject: ' + o.subject; $('#tFrame', m.el).srcdoc = o.html; };
    $('#tPrev', m.el).onclick = () => busy($('#tPrev', m.el), prev);
    $('#tSave', m.el).onclick = () => busy($('#tSave', m.el), async () => { await api('PUT', '/api/admin/email/templates/' + t.key, { subject: $('#tSub', m.el).value, intro: $('#tIntro', m.el).value }); toast('Saved'); t.override = { subject: $('#tSub', m.el).value, intro: $('#tIntro', m.el).value }; await prev(); });
    $('#tTest', m.el).onclick = () => busy($('#tTest', m.el), async () => { const o = await api('POST', '/api/admin/email/test', { key: t.key, lang: $('#tLang', m.el).value }); toast(o.status === 'sent' ? `Test sent to ${o.to}` : `Test result: ${o.status}`, o.status === 'sent' ? undefined : 'err'); });
    prev().catch(() => {});
  }

  // ---------- system health ----------
  VIEWS.health = async () => {
    async function draw() {
      const h = await api('GET', '/api/admin/health'); const sy = h.system; const dot = h.status === 'healthy' ? 'good' : h.status === 'degraded' ? 'warn' : 'bad';
      const up = (u) => (u.pct == null ? 'No data' : u.pct + '%');
      const v = view(); if (!v || !$('#hv')) return;
      $('#hv').innerHTML = `<div class="sa-note ${h.status === 'healthy' ? 'ok' : h.status === 'down' ? 'bad' : ''}" role="status"><span class="sa-status"><span class="sa-dot ${dot}"></span>${h.status === 'healthy' ? 'All systems healthy' : h.status === 'degraded' ? 'Degraded' : 'Down'}</span></div>${h.issues.length ? `<div class="card mb"><div class="card-head"><h3>Needs attention</h3></div><ul style="margin:0;padding-inline-start:18px">${h.issues.map((i) => `<li>${esc(i)}</li>`).join('')}</ul></div>` : ''}
        <div class="sa-kpis">${kpi(up(h.uptime.d1), 'Uptime, 24 hours', `${nf(h.uptime.d1.beats)} of ${nf(h.uptime.d1.expected)} minutes`, h.uptime.d1.pct >= 99 ? 'good' : 'warn')}${kpi(up(h.uptime.d7), 'Uptime, 7 days', '', h.uptime.d7.pct >= 99 ? 'good' : 'warn')}${kpi(up(h.uptime.d30), 'Uptime, 30 days', '', h.uptime.d30.pct >= 99 ? 'good' : 'warn')}${kpi(dur(sy.uptime_seconds), 'Running since last restart', `Started ${dt(sy.started_at)}`, 'info')}
        ${kpi(`${h.database.latency_ms} ms`, 'Database response', h.database.kind === 'pg' ? 'Postgres' : 'Embedded Postgres', h.database.ok ? (h.database.latency_ms > 500 ? 'warn' : 'good') : 'bad')}${kpi(`${sy.rss_mb} MB`, 'Memory in use', `Heap ${sy.heap_mb} MB`, '')}${kpi(nf(h.server_errors.last_hour), 'Server errors, last hour', `${nf(h.server_errors.last_24h)} in 24 hours`, h.server_errors.last_hour ? 'bad' : 'good')}${kpi(nf(sy.requests_since_start), 'Requests since restart', `${nf(sy.errors_since_start)} errors`, '')}</div>
        <div class="sa-grid2 mt"><section class="card"><div class="card-head"><h3>Database response, last 3 hours</h3></div>${h.beats.length ? bars(h.beats.map((b) => ({ d: new Date(b.at).toLocaleTimeString('en-US', { hour: '2-digit', minute: '2-digit' }), v: b.db_ms })), { fmt: (x) => x + ' ms', label: 'Database response per minute', group: 'max', percent: false }) : empty('No heartbeats yet. The first one is recorded within a minute.')}</section>
        <section class="card"><div class="card-head"><h3>System</h3></div><dl class="sa-dl"><dt>Node</dt><dd>${esc(sy.node)}</dd><dt>Platform</dt><dd>${esc(sy.platform)} with ${sy.cpus} CPUs</dd><dt>Load average</dt><dd>${sy.load.join(', ')}</dd><dt>Users</dt><dd>${nf(h.counts.users)}</dd><dt>Projects</dt><dd>${nf(h.counts.projects)}</dd><dt>Live sessions</dt><dd>${nf(h.counts.sessions)}</dd></dl><p class="small muted" style="margin-bottom:0">Uptime counts the minutes the server was running. A restart or an outage shows as lost minutes.</p></section></div>`;
    }
    setView(`<div class="page">${head('System health', '<button class="btn" id="rf">Refresh</button>', 'Updates every 30 seconds.')}<div id="hv">${loading()}</div></div>`);
    $('#rf').onclick = () => draw().catch((e) => toast(e.message, 'err'));
    await draw(); S.timer = setInterval(() => draw().catch(() => {}), 30000);
  };

  // ---------- error log ----------
  VIEWS.errors = async () => {
    const f = F.errors;
    async function draw() {
      const r = await api('GET', '/api/admin/errors?' + qs(f)); const pg = pager(r, (p) => { f.page = p; draw(); }); const v = $('#ev'); if (!v) return;
      v.innerHTML = `${r.groups.length ? `<div class="card mb"><div class="card-head"><h3>Most frequent in the last 24 hours</h3></div>${r.groups.map((g) => `<div class="sa-bar-row" style="grid-template-columns:auto 1fr auto"><span>${chip(g.kind === 'server' ? 'red' : 'amber', g.kind)}</span><span style="overflow:hidden;text-overflow:ellipsis;white-space:nowrap" title="${esc(g.message)}">${esc(g.message)}</span><span class="n">${nf(g.count)} ${g.count === 1 ? 'time' : 'times'}</span></div>`).join('')}</div>` : ''}
      <div class="card">${r.errors.length ? `<div class="table-wrap"><table class="t sa-tbl"><thead><tr><th>When</th><th>Type</th><th>Where</th><th>Person</th><th>Message</th><th></th></tr></thead><tbody>${r.errors.map((e) => `<tr style="${e.resolved ? 'opacity:.6' : ''}"><td>${dt(e.created_at)}</td><td>${chip(e.kind === 'server' ? 'red' : 'amber', e.kind)}${e.ref ? `<div class="small muted">Ref ${esc(e.ref)}</div>` : ''}</td><td class="wrap">${e.method ? esc(e.method) + ' ' : ''}${esc(e.path)}${e.status ? ' ' + chip('gray', e.status) : ''}</td><td>${esc(e.email || 'Not signed in')}</td><td class="wrap">${esc(e.message)}</td><td><div class="sa-acts"><button class="btn sm" data-v="${e.id}">Details</button><button class="btn sm" data-r="${e.id}|${e.resolved ? 0 : 1}">${e.resolved ? 'Reopen' : 'Resolve'}</button><button class="btn sm danger" data-d="${e.id}" aria-label="Delete this error">Delete</button></div></td></tr>`).join('')}</tbody></table></div>${pg.html}` : empty(f.resolved === '0' ? 'No open errors. Everything is quiet.' : 'No errors match these filters.')}</div>`;
      pg.bind(v);
      $$('[data-v]', v).forEach((b) => (b.onclick = () => { const e = r.errors.find((x) => x.id == b.dataset.v); modal({ title: 'Error details', size: 'lg', body: `<dl class="sa-dl"><dt>When</dt><dd>${dt(e.created_at)}</dd><dt>Type</dt><dd>${esc(e.kind)}</dd><dt>Reference</dt><dd>${esc(e.ref || 'None')}</dd><dt>Request</dt><dd>${esc((e.method + ' ' + e.path).trim() || 'None')}</dd><dt>Person</dt><dd>${esc(e.email || 'Not signed in')}</dd><dt>Browser</dt><dd>${esc(e.agent || 'Unknown')}</dd></dl><h4 style="margin:14px 0 6px">Message</h4><pre class="sa-pre">${esc(e.message)}</pre><h4 style="margin:14px 0 6px">Stack</h4><pre class="sa-pre">${esc(e.stack || 'No stack was recorded.')}</pre>` }); }));
      $$('[data-r]', v).forEach((b) => (b.onclick = () => busy(b, async () => { const [id, res] = b.dataset.r.split('|'); await api('POST', `/api/admin/errors/${id}/resolve`, { resolved: res === '1' }); draw(); })));
      $$('[data-d]', v).forEach((b) => (b.onclick = () => busy(b, async () => { await api('DELETE', `/api/admin/errors/${b.dataset.d}`); draw(); })));
    }
    setView(`<div class="page">${head('Error log', '<button class="btn" id="ra">Resolve all</button><button class="btn" id="cr">Clear resolved</button>', 'Server errors and problems reported by browsers. Updates every 30 seconds.')}
      <div class="sa-toolbar"><label class="sf">${ic('search')}<input type="search" id="fq" placeholder="Search message, page, reference or person" value="${esc(f.q)}" aria-label="Search errors"></label><select id="fk" aria-label="Type"><option value="">All types</option><option value="server">Server</option><option value="browser">Browser</option></select><select id="fr" aria-label="State"><option value="0">Open</option><option value="1">Resolved</option><option value="">All</option></select></div><div id="ev">${loading()}</div></div>`);
    $('#fk').value = f.kind; $('#fr').value = f.resolved; let t; $('#fq').oninput = (e) => { clearTimeout(t); t = setTimeout(() => { f.q = e.target.value; f.page = 1; draw(); }, 250); };
    $('#fk').onchange = (e) => { f.kind = e.target.value; f.page = 1; draw(); }; $('#fr').onchange = (e) => { f.resolved = e.target.value; f.page = 1; draw(); };
    $('#ra').onclick = () => busy($('#ra'), async () => { const r = await api('POST', '/api/admin/errors/resolve-all', {}); toast(`${r.count} errors resolved`); draw(); });
    $('#cr').onclick = async () => { if (await confirmDlg({ title: 'Clear resolved errors', message: 'This permanently deletes every error marked as resolved.', ok: 'Clear', danger: true })) busy($('#cr'), async () => { const r = await api('DELETE', '/api/admin/errors?resolved=1'); toast(`${r.count} errors cleared`); draw(); }); };
    await draw(); S.timer = setInterval(() => draw().catch(() => {}), 30000);
  };

  // ---------- tickets ----------
  const TS = { reported: ['blue', 'Reported'], triaged: ['blue', 'Triaged'], needs_info: ['amber', 'Needs info'], fixing: ['amber', 'Claude is fixing'], needs_attention: ['red', 'Needs attention'], fixed_dev: ['green', 'Fixed on dev'], ready_publish: ['green', 'Ready to publish'], published: ['gray', 'Published'], wont_fix: ['gray', "Won't fix"], duplicate: ['gray', 'Duplicate'] };
  const tChip = (s) => chip(...(TS[s] || ['gray', s]));
  const SEV = { critical: 'red', high: 'red', medium: 'amber', low: 'gray' };
  const BADGE = { green: ['green', 'Safe to try'], amber: ['amber', 'Review first'], red: ['red', 'High risk'] };
  const KIND = { bug: 'Problem', enhancement: 'Idea', question: 'Question' };
  F.tickets = { q: '', status: 'open', kind: '', page: 1 };
  VIEWS.tickets = async (rest) => {
    if (rest && rest[0]) return ticketDetail(rest[0]);
    const f = F.tickets;
    async function draw() {
      const r = await api('GET', '/api/admin/tickets?' + qs(f)); const v = $('#tv'); if (!v) return; const pg = pager(r, (p) => { f.page = p; draw(); });
      const c = r.counts || {};
      v.innerHTML = `${r.pipeline && !r.pipeline.configured ? '<div class="card mb sa-warn">Fix it is not connected yet. Set GITHUB_DISPATCH_TOKEN and TICKET_WEBHOOK_SECRET in Replit Secrets, and add the matching secrets in GitHub.</div>' : ''}
      <div class="card">${r.tickets.length ? `<div class="table-wrap"><table class="t sa-tbl"><thead><tr><th>Ticket</th><th>Type</th><th>Status</th><th>Severity</th><th>Briefing</th><th>Reports</th><th>Updated</th></tr></thead><tbody>${r.tickets.map((x) => `<tr class="clk" data-go="${x.id}"><td><b>${x.unread ? '&bull; ' : ''}${esc(x.title)}</b><div class="small muted">${esc(x.ref)}${x.reporter ? ' by ' + esc(x.reporter.name || x.reporter.email) : ' automatic'}</div></td><td>${KIND[x.kind] || x.kind}</td><td>${tChip(x.status)}${x.reopened ? ' ' + chip('amber', 'Reopened') : ''}</td><td>${chip(SEV[x.severity] || 'gray', x.severity)}</td><td>${x.badge ? chip(...BADGE[x.badge]) : ''}</td><td>${nf(x.occurrences)}</td><td>${ago(x.updated_at)}</td></tr>`).join('')}</tbody></table></div>${pg.html}` : '<p class="muted" style="padding:16px">No tickets match.</p>'}</div>`;
      pg.bind(v); $$('[data-go]', v).forEach((tr) => (tr.onclick = () => (location.hash = '#/tickets/' + tr.dataset.go)));
      const ready = c.ready_publish || 0; const pb = $('#pubAll'); if (pb) { pb.disabled = !ready; pb.textContent = `Mark ${ready} as published`; }
    }
    setView(`<div class="page">${head('Tickets', '<button class="btn" id="pubAll">Mark ready as published</button>', 'Problems and ideas from your users. Press Fix it and Claude prepares a fix on the dev branch.')}
      <div class="sa-toolbar"><label class="sf">${ic('search')}<input type="search" id="tq" placeholder="Search title, text, reference or person" value="${esc(f.q)}" aria-label="Search tickets"></label><select id="ts" aria-label="Status"><option value="open">All open</option><option value="">Everything</option>${Object.entries(TS).map(([k, [, l]]) => `<option value="${k}">${l}</option>`).join('')}</select><select id="tk" aria-label="Type"><option value="">All types</option><option value="bug">Problems</option><option value="enhancement">Ideas</option><option value="question">Questions</option></select></div><div id="tv"></div></div>`);
    $('#ts').value = f.status; $('#tk').value = f.kind; let tm; $('#tq').oninput = (e) => { clearTimeout(tm); tm = setTimeout(() => { f.q = e.target.value; f.page = 1; draw(); }, 250); };
    $('#ts').onchange = (e) => { f.status = e.target.value; f.page = 1; draw(); }; $('#tk').onchange = (e) => { f.kind = e.target.value; f.page = 1; draw(); };
    $('#pubAll').onclick = async () => { if (await confirmDlg({ title: 'Mark as published', message: 'Every ticket that is ready to publish will be marked published and the reporters will be told. Do this after you publish the app.', ok: 'Mark published' })) busy($('#pubAll'), async () => { const r = await api('POST', '/api/admin/tickets/publish-ready', {}); toast(`${r.count} tickets marked published`); draw(); }); };
    await draw(); S.timer = setInterval(() => draw().catch(() => {}), 20000);
  };
  async function ticketDetail(id) {
    let cur = '';
    async function draw(first) {
      const d = await api('GET', '/api/admin/tickets/' + id); cur = d.ticket.status; const x = d.ticket, tr = x.triage || {}, fs = x.fix_state || {}, c = x.context || {}; if (!$('#view')) return;
      const canFix = x.kind !== 'question' && ['reported', 'triaged', 'needs_attention', 'fixed_dev', 'needs_info'].includes(x.status);
      const list = (a) => (a && a.length ? `<ul class="sa-ul">${a.map((i) => `<li>${esc(i)}</li>`).join('')}</ul>` : '<span class="muted">None</span>');
      const crumbs = (c.breadcrumbs || []).map((b) => `${esc(b.a)} ${esc(b.l)}`).join('\n');
      setView(`<div class="page"><a href="#/tickets" class="small">${ic('back')} All tickets</a>
        ${head(x.title, `${tChip(x.status)} ${x.badge ? chip(...BADGE[x.badge]) : ''}`, `${x.ref} · ${KIND[x.kind]} · ${x.reporter ? esc(x.reporter.name) + ' (' + esc(x.reporter.email) + ')' : 'Opened automatically'} · ${dt(x.created_at)}`)}
        <div class="sa-actions card mb"><div class="row">
          ${canFix ? '<button class="btn primary" id="tFix">Fix it</button>' : ''}<button class="btn" id="tRe">Re-run briefing</button>
          ${['triaged', 'reported'].includes(x.status) ? '<button class="btn" id="tInfo">Ask for info</button>' : ''}
          ${x.status === 'fixed_dev' ? '<button class="btn" id="tReady">Mark ready to publish</button>' : ''}${x.status === 'ready_publish' ? '<button class="btn" id="tPub">Mark published</button>' : ''}
          ${['reported', 'triaged', 'needs_info', 'needs_attention'].includes(x.status) ? '<button class="btn" id="tNo">Won\'t fix</button>' : ''}
          <select id="tSev" aria-label="Severity">${['low', 'medium', 'high', 'critical'].map((s) => `<option ${s === x.severity ? 'selected' : ''}>${s}</option>`).join('')}</select></div>
          ${x.status === 'fixing' ? `<p class="small muted" style="margin:10px 0 0">Claude is working${fs.run_url ? ` · <a href="${esc(fs.run_url)}" target="_blank" rel="noopener">see the run</a>` : ''}. This page refreshes by itself.</p>` : ''}</div>
        <div class="sa-grid2"><section class="card"><div class="card-head"><h3>What was reported</h3></div><p style="white-space:pre-wrap">${esc(x.description) || '<span class="muted">No description.</span>'}</p>
          <dl class="sa-dl"><dt>Page</dt><dd>${esc(c.route || '')}</dd><dt>Reports</dt><dd>${nf(x.occurrences)}</dd><dt>Role</dt><dd>${esc(c.project_role || 'Unknown')}</dd><dt>Version</dt><dd>${esc(c.app_version || '')}</dd></dl>
          ${d.reports.length ? `<h4>Same problem, other people</h4>${d.reports.map((k) => `<div class="small"><b>${esc(k.ref)}</b> ${esc(k.title)} <span class="muted">${esc(k.email || '')}</span> <button class="btn sm" data-unlink="${k.id}">Unlink</button></div>`).join('')}` : ''}</section>
        <section class="card"><div class="card-head"><h3>AI briefing ${tr.by === 'rules' ? chip('gray', 'Rules only') : ''}</h3></div>
          <p><b>${esc(tr.summary || 'Not ready yet.')}</b></p><p>${esc(tr.likely_cause || '')}</p>
          <dl class="sa-dl"><dt>Risk</dt><dd>${esc(tr.risk || '')}${tr.touches_protected ? ' (touches protected files)' : ''}</dd><dt>Size</dt><dd>${esc(tr.size || '')}</dd><dt>Confidence</dt><dd>${tr.confidence == null ? '' : Math.round(tr.confidence * 100) + '%'}</dd><dt>Suspected files</dt><dd>${list(tr.suspected_files)}</dd><dt>Screens</dt><dd>${list(tr.affected_screens)}</dd></dl>
          ${tr.questions && tr.questions.length ? `<h4>Questions to ask</h4>${list(tr.questions)}` : ''}</section></div>
        ${d.server_error ? `<section class="card mt"><div class="card-head"><h3>Server error</h3></div><pre class="sa-pre">${esc(d.server_error.method + ' ' + d.server_error.path + ' ' + d.server_error.status + '\n' + d.server_error.message + '\n' + (d.server_error.stack || ''))}</pre></section>` : ''}
        ${crumbs || (c.console || []).length ? `<details class="card mt"><summary>Technical context</summary><pre class="sa-pre">${esc(crumbs)}\n${esc((c.console || []).map((l) => l.k + ' ' + l.m).join('\n'))}</pre></details>` : ''}
        ${fs.phase && fs.phase !== 'running' ? `<section class="card mt"><div class="card-head"><h3>Last fix run</h3></div><dl class="sa-dl"><dt>Result</dt><dd>${esc(fs.phase)} · checks ${esc(fs.ci || 'none')} · ${fs.merged ? 'merged to dev' : 'not merged'}</dd>${fs.pr_url ? `<dt>Pull request</dt><dd><a href="${esc(fs.pr_url)}" target="_blank" rel="noopener">${esc(fs.pr_url)}</a></dd>` : ''}${fs.run_url ? `<dt>Run</dt><dd><a href="${esc(fs.run_url)}" target="_blank" rel="noopener">Open in GitHub</a></dd>` : ''}<dt>Files</dt><dd>${list(fs.files_changed)}</dd><dt>Summary</dt><dd>${esc(fs.summary || fs.root_cause || fs.error || '')}</dd></dl></section>` : ''}
        <section class="card mt"><div class="card-head"><h3>Timeline</h3></div><ul class="sa-tl">${d.timeline.map((e) => `<li class="${e.visible ? '' : 'internal'}"><div class="small muted">${dt(e.at)} · ${esc(e.by)}${e.visible ? '' : ' · internal'}</div>${esc(e.message)}</li>`).join('')}</ul>
          <div class="row" style="margin-top:12px"><textarea id="tMsg" rows="2" style="flex:1" placeholder="Write to the reporter" aria-label="Message to the reporter"></textarea><button class="btn" id="tSend">Send</button></div></section></div>`);
      const run = (sel, fn) => { const b = $(sel); if (b) b.onclick = () => busy(b, async () => { try { await fn(); await draw(); } catch (e) { toast(e.message, 'err'); } }); };
      run('#tRe', async () => { await api('POST', `/api/admin/tickets/${id}/triage`, {}); toast('Briefing refreshed'); });
      run('#tReady', () => api('POST', `/api/admin/tickets/${id}/status`, { status: 'ready_publish' }));
      run('#tPub', () => api('POST', `/api/admin/tickets/${id}/status`, { status: 'published' }));
      run('#tSend', async () => { const v = $('#tMsg').value.trim(); if (!v) return; await api('POST', `/api/admin/tickets/${id}/reply`, { message: v }); });
      $$('[data-unlink]').forEach((b) => (b.onclick = () => busy(b, async () => { await api('POST', `/api/admin/tickets/${b.dataset.unlink}/unlink`, {}); toast('Unlinked'); draw(); })));
      if ($('#tSev')) $('#tSev').onchange = (e) => busy(e.target, async () => { await api('PUT', `/api/admin/tickets/${id}`, { severity: e.target.value }); toast('Severity changed'); });
      const ask = (title, label, ok, status) => { const m = modal({ title, body: field(label, '<textarea id="mT" rows="4"></textarea>'), footer: `<button class="btn" data-close>Cancel</button><button class="btn primary" id="mGo">${ok}</button>` }); m.$('#mGo').onclick = () => busy(m.$('#mGo'), async () => { try { await api('POST', `/api/admin/tickets/${id}/status`, { status, message: m.$('#mT').value }); m.close(); draw(); } catch (e) { toast(e.message, 'err'); } }); };
      if ($('#tInfo')) $('#tInfo').onclick = () => ask('Ask the reporter', 'Your question', 'Send question', 'needs_info');
      if ($('#tNo')) $('#tNo').onclick = () => ask("Won't fix", 'Tell the reporter why', "Close ticket", 'wont_fix');
      if ($('#tFix')) $('#tFix').onclick = () => {
        const enh = x.kind === 'enhancement'; const sp = tr.spec || {};
        const risky = tr.risk === 'high' || tr.touches_protected;
        const m = modal({ title: 'Send to Claude', size: 'lg', body: `${risky ? '<div class="sa-warn card mb">The briefing says this is high risk or touches protected files. Claude will prepare a pull request, but it will not merge by itself.</div>' : ''}
          <p class="small muted">Claude works on a branch, runs the tests, and merges into the dev branch only when the checks pass and no protected file is touched. Production stays manual.</p>
          ${enh ? field('Goal', `<input id="fG" value="${esc(sp.goal || x.title)}">`) + field('Acceptance criteria, one per line', `<textarea id="fC" rows="5">${esc((sp.acceptance_criteria || []).join('\n'))}</textarea>`) : ''}
          ${field('Notes for Claude (optional)', '<textarea id="fN" rows="3" placeholder="Where to look, what to avoid"></textarea>')}`, footer: '<button class="btn" data-close>Cancel</button><button class="btn primary" id="fGo">Fix it</button>' });
        m.$('#fGo').onclick = () => busy(m.$('#fGo'), async () => { try { const body = { notes: m.$('#fN').value }; if (enh) body.spec = { goal: m.$('#fG').value, acceptance_criteria: m.$('#fC').value.split('\n').map((s) => s.trim()).filter(Boolean) }; await api('POST', `/api/admin/tickets/${id}/fix`, body); m.close(); toast('Sent to Claude'); draw(); } catch (e) { toast(e.message, 'err'); } });
      };
      if (first) S.timer = setInterval(() => { if (cur === 'fixing') draw().catch(() => {}); }, 15000);
    }
    await draw(true);
  }

  // ---------- audit ----------
  VIEWS.audit = async () => {
    if (F.auditScope === 'orgs') return orgAudit();
    const f = F.audit;
    async function draw() {
      const r = await api('GET', '/api/admin/audit?' + qs(f)); const pg = pager(r, (p) => { f.page = p; draw(); });
      $('#tbl').innerHTML = r.entries.length ? `<div class="table-wrap"><table class="t sa-tbl"><thead><tr><th>When</th><th>Admin</th><th>Action</th><th>Target</th><th>Detail</th></tr></thead><tbody>${r.entries.map((e) => `<tr><td>${dt(e.at)}</td><td>${esc(e.admin)}</td><td>${chip('blue', e.action)}</td><td>${esc(e.target)}</td><td class="wrap small muted">${esc(JSON.stringify(e.detail))}</td></tr>`).join('')}</tbody></table></div>${pg.html}` : empty('No admin actions recorded yet.');
      pg.bind($('#tbl'));
    }
    setView(`<div class="page">${head('Audit log', auditTabs(), 'Every change made in this console.')}<div class="sa-toolbar"><label class="sf">${ic('search')}<input type="search" id="fq" placeholder="Search action, target or admin" value="${esc(f.q)}" aria-label="Search the audit log"></label></div><div class="card" id="tbl">${loading()}</div></div>`);
    bindAuditTabs();
    let t; $('#fq').oninput = (e) => { clearTimeout(t); t = setTimeout(() => { f.q = e.target.value; f.page = 1; draw(); }, 250); };
    await draw();
  };



  // ---------- organizations ----------
  const ORG_ROLES = ['admin', 'pmo_director', 'program_manager', 'project_manager', 'viewer', 'auditor'];
  const PLAN_LABEL = { team: 'Team', business: 'Business', enterprise: 'Enterprise' };
  const BILL = { active: ['green', 'Active'], trial: ['amber', 'Trial'], cancelled: ['gray', 'Cancelled'] };
  const seg = (items, cur, id) => `<div class="seg" role="group" aria-label="${id}">${items.map(([k, l]) => `<button data-${id}="${k}" class="${k === cur ? 'on' : ''}">${esc(l)}</button>`).join('')}</div>`;
  const subTabs = () => seg([['people', 'People'], ['orgs', 'Organizations']], F.subScope, 'ss');
  const bindSubTabs = () => $$('[data-ss]').forEach((b) => (b.onclick = () => { F.subScope = b.dataset.ss; refresh(); }));
  const auditTabs = () => seg([['platform', 'Platform'], ['orgs', 'Organizations']], F.auditScope, 'as');
  const bindAuditTabs = () => $$('[data-as]').forEach((b) => (b.onclick = () => { F.auditScope = b.dataset.as; refresh(); }));
  const orgBar = (used, total) => { const pct = total ? Math.min(100, Math.round((used / total) * 100)) : 0; return `<div class="progress" style="min-width:90px"><i style="width:${pct}%"></i></div>`; };

  async function subsOrgs() {
    const r = await api('GET', '/api/admin/orgs?size=100');
    setView(`<div class="page">${head('Subscriptions', subTabs(), 'Plans, seats and AI pool of every organization.')}
      <div class="card">${r.organizations.length ? `<div class="table-wrap"><table class="t sa-tbl"><thead><tr><th>Organization</th><th>Plan</th><th>State</th><th class="num">Seats</th><th>AI pool</th><th class="num">Price</th><th>Renews</th><th></th></tr></thead><tbody>${r.organizations.map((o) => `<tr><td><b>${esc(o.name)}</b><div class="small muted">${esc(o.owner_email)}</div></td><td>${chip('blue', PLAN_LABEL[o.plan] || o.plan)}</td><td>${chip(...(BILL[o.billing_status] || ['gray', o.billing_status]))}</td><td class="num">${nf(o.seats_used)} of ${nf(o.seats)}</td><td>${orgBar(o.units_used, o.units_total)}<div class="small muted">${nf(o.units_used)} of ${nf(o.units_total)} units</div></td><td class="num">${money(o.price_cents, o.currency)}</td><td>${day(o.period_end)}</td><td><a class="btn sm" href="#/organizations/${o.id}">Manage</a></td></tr>`).join('')}</tbody></table></div>` : empty('No organizations yet.')}</div></div>`);
    bindSubTabs();
  }
  async function orgAudit() {
    const f = F.orgAudit;
    async function draw() {
      const r = await api('GET', '/api/admin/org-audit?' + qs(f)); const pg = pager(r, (p) => { f.page = p; draw(); });
      $('#tbl').innerHTML = r.entries.length ? `<div class="table-wrap"><table class="t sa-tbl"><thead><tr><th>When</th><th>Organization</th><th>Who</th><th>Action</th><th>Detail</th></tr></thead><tbody>${r.entries.map((e) => `<tr><td>${dt(e.at)}</td><td><a href="#/organizations/${e.organization_id}">${esc(e.organization || '')}</a></td><td>${esc(e.actor || '')}</td><td>${esc(e.action)}</td><td class="small muted">${esc(JSON.stringify(e.meta || {}))}</td></tr>`).join('')}</tbody></table></div>${pg.html}` : empty('No organization activity yet.');
      pg.bind($('#tbl'));
    }
    setView(`<div class="page">${head('Audit log', auditTabs(), 'Everything done inside organizations, including your own platform actions.')}<div class="sa-toolbar"><label class="sf">${ic('search')}<input type="search" id="fq" placeholder="Search action, organization or person" value="${esc(f.q)}" aria-label="Search organization activity"></label></div><div class="card" id="tbl">${loading()}</div></div>`);
    bindAuditTabs();
    let t; $('#fq').oninput = (e) => { clearTimeout(t); t = setTimeout(() => { f.q = e.target.value; f.page = 1; draw(); }, 250); };
    await draw();
  }
  async function moveProjectDlg(p, done) {
    const ut = await api('GET', '/api/admin/user-types');
    const m = modal({ title: 'Move project', body: `<div class="sa-modal-form"><p class="muted" style="margin:0">${esc(p.name)} is ${p.organization ? 'in ' + esc(p.organization) : 'a personal project'}. Its tasks, history and members do not change.</p>${field('Move to', `<select id="mo"><option value="0">Personal workspace of the owner</option>${ut.organizations.map((o) => `<option value="${o.id}">${esc(o.name)}</option>`).join('')}</select>`)}</div>`, footer: '<button class="btn" data-close>Cancel</button><button class="btn primary" id="go">Move</button>' });
    m.$('#mo').value = String(p.organization_id || 0);
    m.$('#go').onclick = () => busy(m.$('#go'), async () => { await api('POST', `/api/admin/projects/${p.id}/organization`, { organization_id: Number(m.$('#mo').value) }); m.close(); toast('Project moved'); done(); });
  }
  async function findUser(email) {
    const e = String(email || '').trim().toLowerCase(); if (!e) throw new Error('Enter the email of an existing account');
    const r = await api('GET', '/api/admin/users?q=' + encodeURIComponent(e));
    const u = r.users.find((x) => x.email.toLowerCase() === e);
    if (!u) throw new Error('No account has this email. Create the user first in Users.');
    return u;
  }

  VIEWS.organizations = async (rest) => {
    if (rest[0]) return orgDetail(Number(rest[0]));
    const f = F.orgs;
    async function draw() {
      const r = await api('GET', '/api/admin/orgs?' + qs(f)); const pg = pager(r, (p) => { f.page = p; draw(); }); const t = r.totals || {};
      $('#kp').innerHTML = `${kpi(nf(t.organizations), 'Organizations', `${nf(t.paying)} paying, ${nf(t.trial)} on trial`, 'info')}${kpi(nf(t.members), 'Members', `${nf(t.seats_used)} of ${nf(t.seats_bought)} seats in use`, 'info')}${kpi(nf(t.projects), 'Organization projects', '', '')}${kpi(money(t.mrr_cents), 'Recurring revenue', 'From active organizations', 'good')}${kpi(nf(t.units_30d), 'AI units, 30 days', 'All organizations', 'warn')}`;
      $('#off').hidden = r.enabled !== false;
      $('#tbl').innerHTML = r.organizations.length ? `<div class="table-wrap"><table class="t sa-tbl"><thead><tr><th>Organization</th><th>Owner</th><th>Plan</th><th class="num">Members</th><th class="num">Seats</th><th class="num">Programs</th><th class="num">Projects</th><th>AI pool</th><th>Created</th></tr></thead><tbody>${r.organizations.map((o) => `<tr class="click" data-id="${o.id}" tabindex="0"><td><b>${esc(o.name)}</b>${o.handovers ? `<div class="small muted">${nf(o.handovers)} waiting for handover</div>` : ''}</td><td>${esc(o.owner || '')}<div class="small muted">${esc(o.owner_email)}</div></td><td>${chip('blue', PLAN_LABEL[o.plan] || o.plan)} ${chip(...(BILL[o.billing_status] || ['gray', o.billing_status]))}</td><td class="num">${nf(o.members)}</td><td class="num">${nf(o.seats_used)} of ${nf(o.seats)}</td><td class="num">${nf(o.programs)}</td><td class="num">${nf(o.projects)}</td><td>${orgBar(o.units_used, o.units_total)}<div class="small muted">${nf(o.units_used)} of ${nf(o.units_total)}${o.blocked ? ' (stopped)' : ''}</div></td><td>${day(o.created_at)}</td></tr>`).join('')}</tbody></table></div>${pg.html}` : empty(f.q || f.plan ? 'No organizations match.' : 'No organizations yet. Create one for a customer.');
      $$('#tbl tr.click').forEach((tr) => { const go = () => (location.hash = `#/organizations/${tr.dataset.id}`); tr.onclick = go; tr.onkeydown = (e) => { if (e.key === 'Enter') go(); }; });
      pg.bind($('#tbl'));
    }
    setView(`<div class="page">${head('Organizations', '<button class="btn" id="exp">' + ic('dl') + 'Export CSV</button><button class="btn primary" id="add">' + ic('plus') + 'New organization</button>', 'Every organization, its people, plan, AI pool and projects.')}
      <div id="off" hidden>${note('Organizations are turned off for customers, so nobody can create or use one yet.', 'warn')}<p><button class="btn" id="turnOn">Turn on for customers</button></p></div>
      <div class="sa-kpis" id="kp"></div>
      <div class="sa-toolbar mt"><label class="sf">${ic('search')}<input type="search" id="fq" placeholder="Search organization or owner email" value="${esc(f.q)}" aria-label="Search organizations"></label><select id="fp" aria-label="Plan"><option value="">Any plan</option><option value="team">Team</option><option value="business">Business</option><option value="enterprise">Enterprise</option></select></div>
      <div class="card" id="tbl">${loading()}</div></div>`);
    $('#fp').value = f.plan;
    let t; $('#fq').oninput = (e) => { clearTimeout(t); t = setTimeout(() => { f.q = e.target.value; f.page = 1; draw(); }, 250); }; $('#fp').onchange = (e) => { f.plan = e.target.value; f.page = 1; draw(); };
    $('#exp').onclick = () => download('/api/admin/orgs/export.csv', 'organizations.csv');
    $('#turnOn').onclick = () => busy($('#turnOn'), async () => { await api('PUT', '/api/admin/config', { settings: { org_features: true } }); toast('Organizations are on'); refresh(); });
    $('#add').onclick = () => {
      const m = modal({ title: 'New organization', body: `<div class="sa-modal-form">${field('Organization name', '<input type="text" id="nm" maxlength="80">')}${field('Owner email', '<input type="email" id="ow">', 'The owner becomes the first Admin. The account must already exist.')}${field('Seats', '<input type="number" id="st" min="1" max="10000" value="5">')}</div>`, footer: '<button class="btn" data-close>Cancel</button><button class="btn primary" id="go">Create</button>' });
      m.$('#go').onclick = () => busy(m.$('#go'), async () => { const u = await findUser(m.$('#ow').value); const r = await api('POST', '/api/admin/orgs', { name: m.$('#nm').value, owner_id: u.id, seats: Number(m.$('#st').value) || 5 }); m.close(); toast('Organization created'); location.hash = `#/organizations/${r.id}`; });
    };
    await draw();
  };

  async function orgDetail(id) {
    const d = await api('GET', `/api/admin/orgs/${id}`); const o = d.organization, pool = d.pool;
    const progs = d.structure.filter((x) => x.kind === 'program'), ports = d.structure.filter((x) => x.kind === 'portfolio');
    const pms = d.members.filter((x) => x.roles.includes('project_manager'));
    const tbl = (cols, rows, emptyText) => rows.length ? `<div class="table-wrap"><table class="t sa-tbl"><thead><tr>${cols.map((c) => `<th class="${c[1] || ''}">${esc(c[0])}</th>`).join('')}</tr></thead><tbody>${rows.map((x) => `<tr>${x.map((v, i) => `<td class="${cols[i][1] || ''}">${v}</td>`).join('')}</tr>`).join('')}</tbody></table></div>` : empty(emptyText);
    setView(`<div class="page"><a class="sa-back" href="#/organizations">${ic('back')}All organizations</a>${head(o.name, '<button class="btn" id="oEdit">Edit and billing</button><button class="btn danger" id="oDel">Delete</button>', `Owner ${o.owner_email || 'none'}. Created ${day(o.created_at)}.`)}
      <div class="sa-chips">${chip('blue', PLAN_LABEL[o.plan] || o.plan)}${chip(...(BILL[o.billing_status] || ['gray', o.billing_status]))}${pool && pool.blocked ? chip('red', 'AI pool stopped') : ''}${d.scim_tokens ? chip('gray', 'Provisioning on') : ''}</div>
      <div class="sa-kpis">${kpi(nf(o.members), 'Members', `${nf(o.seats_used)} of ${nf(o.seats)} seats in use`, 'info')}${kpi(nf(o.programs) + ' / ' + nf(o.portfolios), 'Programs and portfolios', '', '')}${kpi(nf(o.projects), 'Projects', '', '')}${kpi(pool ? nf(pool.used) : '0', 'AI units used', pool ? `of ${nf(pool.total)} this period` : 'No pool', pool && pool.blocked ? 'bad' : 'warn')}${kpi(money(o.price_cents, o.currency), 'Per period', o.period_end ? 'Renews ' + day(o.period_end) : '', 'good')}</div>
      <section class="card mt"><div class="card-head"><h3>Members</h3><div class="row"><button class="btn sm" id="mCsv">${ic('dl')}Export CSV</button><button class="btn sm primary" id="mAdd">${ic('plus')}Add member</button></div></div>
        ${tbl([['Person'], ['User type'], ['Program'], ['Status'], ['', 'num']], d.members.map((x) => [`<a href="#/users/${x.user_id}"><b>${esc(x.name)}</b></a><div class="small muted">${esc(x.email)}</div>`, typeChip(x.type), esc(x.program || ''), x.status === 'suspended' ? chip('red', 'Suspended') : chip('green', 'Active'), `<div class="sa-acts"><button class="btn sm" data-mr="${x.user_id}">Change role</button><button class="btn sm danger" data-mx="${x.user_id}">Remove</button></div>`]), 'No members.')}
        ${d.invites.length ? `<h4 class="mt">Pending invitations</h4>${tbl([['Email'], ['Role'], ['Sent'], ['', 'num']], d.invites.map((i) => [esc(i.email), typeChip(i.role), day(i.created_at), `<button class="btn sm" data-ir="${i.id}">Revoke</button>`]), '')}` : ''}</section>
      <div class="sa-grid2 mt"><section class="card"><div class="card-head"><h3>Programs and portfolios</h3></div>${d.structure.length ? `<ul class="sa-list">${progs.map((x) => `<li>${chip('gray', 'Program')} ${esc(x.name)}</li>`).join('')}${ports.map((x) => `<li>${chip('gray', 'Portfolio')} ${esc(x.name)}</li>`).join('')}</ul>` : empty('No programs or portfolios yet.')}</section>
      <section class="card"><div class="card-head"><h3>AI use this period</h3></div>${d.by_member.length ? d.by_member.map((x) => `<div class="sa-bar-row"><span>${esc(x.name || 'Unknown')}</span><div class="progress"><i style="width:${Math.max(2, Math.round((x.units / Math.max(1, d.by_member[0].units)) * 100))}%"></i></div><span class="n">${nf(x.units)}</span></div>`).join('') : empty('No AI use yet.')}${d.ai_policy ? `<p class="small muted mt">AI is ${d.ai_policy.enabled ? 'on' : 'off'} for members${d.ai_policy.member_cap_units ? `, ${nf(d.ai_policy.member_cap_units)} units cap per member` : ''}.</p>` : ''}</section></div>
      <section class="card mt"><div class="card-head"><h3>Projects</h3></div>${tbl([['Project'], ['Program'], ['Owner'], ['Updated'], ['', 'num']], d.projects.map((p) => [`<b>${esc(p.name)}</b>`, esc(p.program || ''), esc(p.owner_email || ''), dt(p.updated_at), `<button class="btn sm" data-pm="${p.id}">Move out</button>`]), 'No projects in this organization.')}</section>
      ${d.handovers.length ? `<section class="card mt"><div class="card-head"><h3>Handover queue</h3></div>${tbl([['Project'], ['Previous manager'], ['Since'], ['', 'num']], d.handovers.map((h) => [`<b>${esc(h.project_name)}</b>`, esc(h.from_name), day(h.created_at), `<button class="btn sm primary" data-ht="${h.id}">Assign</button>`]), '')}</section>` : ''}
      <div class="sa-grid2 mt"><section class="card"><div class="card-head"><h3>Billing events</h3></div>${tbl([['When'], ['Event'], ['Amount', 'num']], d.events.map((e) => [dt(e.at), esc(String(e.kind).replace(/_/g, ' ')), money(e.amount_cents, e.currency)]), 'No billing events.')}</section>
      <section class="card"><div class="card-head"><h3>Recent activity</h3><a class="btn sm" href="#/audit" id="toAudit">All activity</a></div>${tbl([['When'], ['Action']], d.audit.slice(0, 8).map((e) => [dt(e.at), esc(e.action)]), 'No activity yet.')}</section></div></div>`);
    $('#toAudit').onclick = () => { F.auditScope = 'orgs'; };
    $('#mCsv').onclick = () => download(`/api/admin/orgs/${id}/members.csv`, 'organization-members.csv');
    const roleFields = (cur) => `${field('User type', `<select id="rt">${ORG_ROLES.map((t) => `<option value="${t}"${t === cur ? ' selected' : ''}>${esc(UTYPE[t])}</option>`).join('')}</select>`)}<div id="rp" hidden>${field('Program', `<select id="rg">${progs.map((p) => `<option value="${p.id}">${esc(p.name)}</option>`).join('') || '<option value="">No programs yet</option>'}</select>`)}</div>`;
    const bindRole = (m) => { const sync = () => (m.$('#rp').hidden = m.$('#rt').value !== 'program_manager'); m.$('#rt').onchange = sync; sync(); };
    const roleBody = (m) => ({ type: m.$('#rt').value, ...(m.$('#rt').value === 'program_manager' ? { program_id: Number(m.$('#rg').value) || 0 } : {}) });
    $('#mAdd').onclick = () => { const m = modal({ title: 'Add member', body: `<div class="sa-modal-form">${field('Email', '<input type="email" id="em">', 'The account must already exist.')}${roleFields('project_manager')}</div>`, footer: '<button class="btn" data-close>Cancel</button><button class="btn primary" id="go">Add</button>' }); bindRole(m); m.$('#go').onclick = () => busy(m.$('#go'), async () => { const u = await findUser(m.$('#em').value); await api('POST', `/api/admin/orgs/${id}/members`, { user_id: u.id, ...roleBody(m) }); m.close(); toast('Member added'); refresh(); }); };
    $$('[data-mr]').forEach((b) => (b.onclick = () => { const x = d.members.find((y) => y.user_id == b.dataset.mr); const m = modal({ title: `Change role of ${x.name}`, body: `<div class="sa-modal-form">${roleFields(x.type)}</div>`, footer: '<button class="btn" data-close>Cancel</button><button class="btn primary" id="go">Save</button>' }); bindRole(m); m.$('#go').onclick = () => busy(m.$('#go'), async () => { await api('PUT', `/api/admin/orgs/${id}/members/${x.user_id}`, roleBody(m)); m.close(); toast('Role changed'); refresh(); }); }));
    $$('[data-mx]').forEach((b) => (b.onclick = async () => { const x = d.members.find((y) => y.user_id == b.dataset.mx); if (!(await confirmDlg({ title: 'Remove member', message: `${esc(x.name)} loses access to ${esc(o.name)}. Active projects they managed go to the handover queue and the others are archived.`, ok: 'Remove', danger: true }))) return; busy(null, async () => { const r = await api('DELETE', `/api/admin/orgs/${id}/members/${x.user_id}`); toast(`Removed. ${r.result.handover} for handover, ${r.result.archived} archived`); refresh(); }); }));
    $$('[data-ir]').forEach((b) => (b.onclick = () => busy(null, async () => { await api('DELETE', `/api/admin/orgs/${id}/invites/${b.dataset.ir}`); toast('Invitation revoked'); refresh(); })));
    $$('[data-pm]').forEach((b) => (b.onclick = () => { const p = d.projects.find((y) => y.id == b.dataset.pm); moveProjectDlg({ id: p.id, name: p.name, organization: o.name, organization_id: id }, refresh); }));
    $$('[data-ht]').forEach((b) => (b.onclick = () => { const h = d.handovers.find((y) => y.id == b.dataset.ht); const m = modal({ title: 'Assign project', body: `<div class="sa-modal-form"><p class="muted" style="margin:0">${esc(h.project_name)} needs a new project manager.</p>${field('New manager', `<select id="to">${pms.map((x) => `<option value="${x.user_id}">${esc(x.name)}</option>`).join('') || '<option value="">No Project Managers in this organization</option>'}</select>`)}</div>`, footer: '<button class="btn" data-close>Cancel</button><button class="btn primary" id="go">Assign</button>' }); m.$('#go').onclick = () => busy(m.$('#go'), async () => { await api('POST', `/api/admin/orgs/${id}/handovers/${h.id}/transfer`, { to_user_id: Number(m.$('#to').value) }); m.close(); toast('Project assigned'); refresh(); }); }));
    $('#oEdit').onclick = () => {
      const ai = d.ai_policy || { enabled: true, member_cap_units: 0 };
      const m = modal({ title: 'Edit and billing', size: 'lg', body: `<div class="sa-modal-form">${field('Name', `<input type="text" id="nm" maxlength="80" value="${esc(o.name)}">`)}<div class="two">${field('Plan', `<select id="pl"><option value="team">Team</option><option value="business">Business</option><option value="enterprise">Enterprise</option></select>`)}${field('Seats', `<input type="number" id="st" min="1" max="10000" value="${o.seats}">`, `${o.seats_used} in use`)}</div><div class="two">${field('Extra AI units this period', `<input type="number" id="up" min="0" value="${pool ? pool.purchased : 0}">`)}${field('When the AI pool runs out', `<select id="op"><option value="stop">Stop AI</option><option value="capped">Allow up to a cap</option></select>`)}</div>${field('Overage cap in units', `<input type="number" id="oc" min="0" value="${pool ? pool.overage_cap : 0}">`)}<div class="two">${field('AI for members', `<select id="ae"><option value="1">On</option><option value="0">Off</option></select>`, 'Enterprise plan only')}${field('Units cap per member', `<input type="number" id="ac" min="0" value="${ai.member_cap_units}">`, '0 means no cap')}</div></div>`, footer: '<button class="btn" data-close>Cancel</button><button class="btn primary" id="go">Save</button>' });
      m.$('#pl').value = o.plan; m.$('#op').value = pool ? pool.policy : 'stop'; m.$('#ae').value = ai.enabled ? '1' : '0';
      m.$('#go').onclick = () => busy(m.$('#go'), async () => {
        const body = { name: m.$('#nm').value, plan: m.$('#pl').value, seats: Number(m.$('#st').value), units_purchased: Number(m.$('#up').value) || 0, overage_policy: m.$('#op').value, overage_cap: Number(m.$('#oc').value) || 0 };
        if (body.plan === 'enterprise') body.ai_policy = { enabled: m.$('#ae').value === '1', member_cap_units: Number(m.$('#ac').value) || 0 };
        await api('PUT', `/api/admin/orgs/${id}`, body); m.close(); toast('Saved'); refresh();
      });
    };
    $('#oDel').onclick = () => { const m = modal({ title: 'Delete organization', body: `<div class="sa-modal-form"><p style="margin:0">This removes ${esc(o.name)}, its members, programs, portfolios and billing records. ${nf(o.projects)} project${o.projects === 1 ? '' : 's'} return to the personal workspace of the owner. This cannot be undone.</p>${field('Type the organization name to confirm', '<input type="text" id="cf" autocomplete="off">')}</div>`, footer: '<button class="btn" data-close>Cancel</button><button class="btn danger" id="go">Delete organization</button>' }); m.$('#go').onclick = () => busy(m.$('#go'), async () => { await api('DELETE', `/api/admin/orgs/${id}?confirm=${encodeURIComponent(m.$('#cf').value)}`); m.close(); toast('Organization deleted'); location.hash = '#/organizations'; }); };
  }

  // ---------- security ----------
  const SEC_LEVEL = { high: ['red', 'High'], warn: ['amber', 'Warning'], info: ['gray', 'Info'] };
  const TYPE_LABEL = (t) => String(t).replace(/_/g, ' ');
  VIEWS.security = async () => {
    const f = F.security;
    async function draw() {
      const r = await api('GET', '/api/admin/security?' + qs(f)); const pg = pager(r, (p) => { f.page = p; draw(); });
      const sm = r.summary, by = sm.by_type || {};
      const lvl = { error: ['red', 'Fix now'], warn: ['amber', 'Review'], ok: ['green', 'Good'] };
      const bad = r.checks.filter((c) => c.level !== 'ok');
      $('#sum').innerHTML = `<div class="sa-kpis">
        ${kpi(nf(sm.high), 'High severity, 24 hours', 'Blocked requests, lockouts and denied admin access', sm.high ? 'bad' : 'good')}
        ${kpi(nf(sm.warn), 'Warnings, 24 hours', 'Failed sign ins, rate limits, refused uploads', sm.warn ? 'warn' : 'good')}
        ${kpi(nf(by.login_failed || 0), 'Failed sign ins, 24 hours', `${nf(by.login_success || 0)} successful`, (by.login_failed || 0) > 20 ? 'warn' : 'info')}
        ${kpi(nf(bad.length), 'Settings to review', bad.length ? 'See the list below' : 'All checks pass', bad.length ? 'warn' : 'good')}</div>
        <section class="card mt"><div class="card-head"><h3>Environment checks</h3></div><div class="table-wrap"><table class="t sa-tbl"><thead><tr><th>Setting</th><th>Status</th><th>What to know</th></tr></thead><tbody>${r.checks.map((c) => `<tr><td><b>${esc(c.id)}</b></td><td>${chip(...lvl[c.level])}</td><td class="wrap">${esc(c.message)}</td></tr>`).join('')}</tbody></table></div></section>
        ${sm.top_addresses.length ? `<section class="card mt"><div class="card-head"><h3>Busiest addresses, 24 hours</h3></div><div class="table-wrap"><table class="t sa-tbl"><thead><tr><th>Address</th><th class="num">Warning and high events</th></tr></thead><tbody>${sm.top_addresses.map((a) => `<tr><td>${esc(a.ip)}</td><td class="num">${nf(a.events)}</td></tr>`).join('')}</tbody></table></div></section>` : ''}`;
      $('#tbl').innerHTML = r.events.length ? `<div class="table-wrap"><table class="t sa-tbl"><thead><tr><th>When</th><th>Level</th><th>Event</th><th>Person</th><th>Address</th><th>Where</th><th>Detail</th></tr></thead><tbody>${r.events.map((e) => `<tr><td>${dt(e.at)}</td><td>${chip(...(SEC_LEVEL[e.severity] || ['gray', e.severity]))}</td><td>${esc(TYPE_LABEL(e.type))}</td><td>${esc(e.person || '')}</td><td>${esc(e.ip || '')}</td><td class="wrap small">${esc(e.path || '')}</td><td class="wrap small muted">${esc(Object.keys(e.detail || {}).length ? JSON.stringify(e.detail) : '')}</td></tr>`).join('')}</tbody></table></div>${pg.html || ''}` : empty('No security events match.');
      pg.bind($('#tbl'));
    }
    setView(`<div class="page">${head('Security', '', 'Sign in attempts, blocked requests and settings that protect the platform. Events are kept for 180 days.')}<div id="sum">${loading()}</div>
      <div class="sa-toolbar mt"><label class="sf">${ic('search')}<input type="search" id="fq" placeholder="Search address, person or page" value="${esc(f.q)}" aria-label="Search security events"></label>
      <select id="fsv" aria-label="Level"><option value="">All levels</option><option value="high"${f.severity === 'high' ? ' selected' : ''}>High</option><option value="warn"${f.severity === 'warn' ? ' selected' : ''}>Warning</option><option value="info"${f.severity === 'info' ? ' selected' : ''}>Info</option></select>
      <select id="fty" aria-label="Event type"><option value="">All events</option>${['login_failed', 'login_locked', 'bruteforce_suspected', 'csrf_blocked', 'origin_blocked', 'admin_denied', 'rate_limited', 'upload_rejected', 'suspicious_request', 'password_reset_issued', 'password_reset_used', 'password_reset_failed', 'session_invalid', 'subscribe_blocked', 'reserved_email', 'password_changed', 'login_success', 'register'].map((t) => `<option value="${t}"${f.type === t ? ' selected' : ''}>${TYPE_LABEL(t)}</option>`).join('')}</select></div>
      <div class="card mt" id="tbl">${loading()}</div></div>`);
    let t; $('#fq').oninput = (e) => { clearTimeout(t); t = setTimeout(() => { f.q = e.target.value; f.page = 1; draw(); }, 250); };
    $('#fsv').onchange = (e) => { f.severity = e.target.value; f.page = 1; draw(); };
    $('#fty').onchange = (e) => { f.type = e.target.value; f.page = 1; draw(); };
    await draw();
  };

  // ---------- diagnostics (open #/diag) ----------
  VIEWS.diag = async () => {
    const rows = [];
    const t0 = Date.now(); let hz = 'no answer';
    try { const r = await fetch('/healthz', { cache: 'no-store' }); hz = `${r.status} ${(await r.text()).slice(0, 160)}`; } catch (e) { hz = 'failed: ' + e.message; }
    rows.push(['Page script build', BUILD], ['Server /healthz', hz], ['Signed in as', S.me ? `${S.me.email}` : 'not signed in'], ['Browser', navigator.userAgent], ['Window size', `${innerWidth} x ${innerHeight}`]);
    for (const p of ['me', 'overview', 'users', 'subscriptions', 'finance', 'ai', 'projects', 'widgets', 'config', 'health', 'errors', 'audit']) {
      const t = Date.now();
      try { const r = await fetch(`/api/admin/${p}`, { credentials: 'same-origin', cache: 'no-store' }); const x = await r.text(); let ok = 'JSON'; try { JSON.parse(x); } catch (e) { ok = 'NOT JSON'; } rows.push([`GET /api/admin/${p}`, `${r.status}, ${Date.now() - t} ms, ${x.length} characters, ${ok}${r.ok ? '' : ': ' + x.slice(0, 120)}`]); }
      catch (e) { rows.push([`GET /api/admin/${p}`, 'failed: ' + e.message]); }
    }
    rows.push(['Script errors in this visit', S.errs.length ? S.errs.join(' || ') : 'None']);
    setView(`<div class="page">${head('Diagnostics', '<button class="btn" id="dgCopy">Copy</button>', 'Send this to support if a screen looks empty.')}<div class="card"><div class="table-wrap"><table><tbody>${rows.map(([k, v]) => `<tr><td><b>${esc(k)}</b></td><td style="word-break:break-word">${esc(v)}</td></tr>`).join('')}</tbody></table></div></div></div>`);
    $('#dgCopy').onclick = () => { const txt = rows.map(([k, v]) => `${k}: ${v}`).join('\n'); (navigator.clipboard ? navigator.clipboard.writeText(txt) : Promise.reject()).then(() => toast('Copied'), () => toast('Select the text and copy it', 'err')); };
  };

  // ---------- start ----------
  async function boot() {
    if (!S.token) return showLogin();
    try { S.me = (await api('GET', '/api/admin/me')).user; }
    catch (e) {
      const denied = /super admins only/i.test(e.message);
      if (denied) { S.token = null; try { localStorage.removeItem(KEY); } catch (x) { /* storage blocked */ } }
      return showLogin(denied ? 'This account is not a super admin.' : e.message);
    }
    shell(); if (!S.bound) { S.bound = true; window.addEventListener('hashchange', route); } route();
  }
  window.addEventListener('unhandledrejection', (e) => { const v = view(); if (v && !v.firstElementChild) fail(e.reason instanceof Error ? e.reason : new Error(String(e.reason))); });
  window.addEventListener('error', (e) => { S.errs.push(`${e.message} (${e.filename || ''}:${e.lineno || ''})`); try { navigator.sendBeacon && navigator.sendBeacon('/api/client-error', new Blob([JSON.stringify({ message: e.message, stack: e.error && e.error.stack, url: location.pathname + location.hash })], { type: 'application/json' })); } catch (x) { /* best effort */ } });
  boot();
})();
