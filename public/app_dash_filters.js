/* Overview filters: year, quarter, month, status, health, currency, client and projects.
   One filter state per overview is saved in localStorage and sent to the server as a query. */
(function () {
  'use strict';
  const PM = window.PM;
  const { esc, t, icon, $, $$ } = PM;
  const K = 'pm_gf';
  const read = () => { try { return JSON.parse(localStorage.getItem(K) || '{}') || {}; } catch { return {}; } };
  const get = (key) => { const f = read()[key] || {}; return { y: f.y || '', q: f.q || '', m: f.m || '', s: f.s || '', h: f.h || '', cur: f.cur || '', c: f.c || '', p: Array.isArray(f.p) ? f.p.map(Number) : [], pm: Array.isArray(f.pm) ? f.pm.map(Number) : [], pg: Array.isArray(f.pg) ? f.pg.map(Number) : [] }; };
  const put = (key, f) => { try { const a = read(); a[key] = f; localStorage.setItem(K, JSON.stringify(a)); } catch { /* private mode */ } };
  const isOn = (f) => !!(f.y || f.q || f.m || f.s || f.h || f.cur || f.c || (f.p && f.p.length) || (f.pm && f.pm.length) || (f.pg && f.pg.length));
  function query(key) {
    const f = get(key), p = new URLSearchParams();
    for (const k of ['y', 'q', 'm', 's', 'h', 'cur', 'c']) if (f[k]) p.set(k, f[k]);
    if (f.p.length) p.set('p', f.p.join(','));
    if (f.pm.length) p.set('pm', f.pm.join(','));
    if (f.pg.length) p.set('pg', f.pg.join(','));
    const s = p.toString();
    return s ? '?' + s : '';
  }
  // The top filters rule the page. When one changes, a widget filter that disagrees is rewritten to match it.
  // cur is the widget filter, f the new top filter, prev the top filter before the change. Period fields move together,
  // status only when the widget offers that status, project only when exactly one project is picked.
  // statuses is the list of status values the widget offers (or null), names maps a project id to its name.
  function align(cur, f, prev, statuses, names) {
    const next = { ...cur };
    if (f.y !== prev.y || f.q !== prev.q || f.m !== prev.m) { next.y = f.y || ''; next.q = f.q || ''; next.m = f.m || ''; }
    if (f.s !== prev.s) next.s = f.s && statuses && statuses.includes(f.s) ? f.s : '';
    if (String(f.p) !== String(prev.p)) next.p = f.p.length === 1 && names && names[f.p[0]] ? names[f.p[0]] : '';
    for (const k of Object.keys(next)) if (!next[k]) delete next[k];
    const same = ['y', 'q', 'm', 's', 'p'].every((k) => String(cur[k] || '') === String(next[k] || ''));
    return same ? null : next;
  }
  // The filter panel can be hidden. The choice is saved per overview. A phone starts hidden to keep its room.
  const OK = 'pm_gf_open';
  const isOpen = (key) => { try { const v = (JSON.parse(localStorage.getItem(OK) || '{}') || {})[key]; if (typeof v === 'boolean') return v; } catch { /* private mode */ } return !(typeof window !== 'undefined' && window.matchMedia && window.matchMedia('(max-width: 700px)').matches); };
  const setOpen = (key, v) => { try { const a = JSON.parse(localStorage.getItem(OK) || '{}') || {}; a[key] = !!v; localStorage.setItem(OK, JSON.stringify(a)); } catch { /* private mode */ } };
  const count = (f) => ['y', 'q', 'm', 's', 'h', 'cur', 'c'].filter((k) => f[k]).length + (f.p && f.p.length ? 1 : 0) + (f.pm && f.pm.length ? 1 : 0) + (f.pg && f.pg.length ? 1 : 0);
  const monthName = (m) => new Date(2024, m - 1, 1).toLocaleDateString(PM.state.lang === 'ar' ? 'ar-AE' : 'en-US', { month: 'long' });

  // One short label for every filter that is on, so a hidden panel still says what the page is showing.
  function summary(key, d) {
    const f = get(key), out = [], names = {};
    for (const x of (d && d.filter_options && d.filter_options.projects) || []) names[x.id] = x.name;
    if (f.y) out.push({ k: 'y', label: f.y });
    if (f.q) out.push({ k: 'q', label: 'Q' + f.q });
    if (f.m) out.push({ k: 'm', label: monthName(f.m) });
    if (f.s) out.push({ k: 's', label: t('gf_s_' + f.s) });
    if (f.h) out.push({ k: 'h', label: t('health_' + f.h) });
    if (f.cur) out.push({ k: 'cur', label: f.cur });
    if (f.c) out.push({ k: 'c', label: f.c });
    const opn = (d && d.filter_options) || {};
    if (f.pm.length) out.push({ k: 'pm', label: f.pm.length === 1 ? ((opn.managers || []).find((x) => x.id === f.pm[0]) || {}).name || t('gf_manager') : t('gf_n_managers', { n: f.pm.length }) });
    if (f.pg.length) out.push({ k: 'pg', label: f.pg.length === 1 ? ((opn.programs || []).find((x) => x.id === f.pg[0]) || {}).name || t('gf_program') : t('gf_n_programs', { n: f.pg.length }) });
    if (f.p.length) out.push({ k: 'p', label: f.p.length === 1 && names[f.p[0]] ? names[f.p[0]] : t('gf_n_projects', { n: f.p.length }) });
    return out;
  }

  function sel(id, label, all, opts, val) {
    return `<label class="gf-f"><span class="small muted">${esc(label)}</span><select id="${id}" aria-label="${esc(label)}"><option value="">${esc(all)}</option>${opts.map(([v, l]) => `<option value="${esc(String(v))}" ${String(v) === String(val) ? 'selected' : ''}>${esc(l)}</option>`).join('')}</select></label>`;
  }

  // scope is 'portfolio' or 'project'. Returns an object with update(d) to refresh options and counts.
  function mountBar(el, o) {
    const key = o.key, portfolio = o.scope === 'portfolio';
    let d = o.d, open = false, warn = '';
    const draw = () => {
      const f = get(key), op = (d && d.filter_options) || { years: [], clients: [], currencies: [], projects: [] };
      const picked = new Set(f.p);
      const pl = picked.size ? t('gf_n_projects', { n: picked.size }) : t('wfl_all_projects');
      el.innerHTML = `<div class="gf-row">
        ${sel('gfY', t('wfl_year'), t('wfl_all_years'), op.years.map((y) => [y, y]), f.y)}
        ${sel('gfQ', t('wfl_quarter'), t('wfl_all_quarters'), [1, 2, 3, 4].map((q) => [q, 'Q' + q]), f.q)}
        ${sel('gfM', t('wfl_month'), t('wfl_all_months'), Array.from({ length: 12 }, (_, i) => [i + 1, monthName(i + 1)]), f.m)}
        ${sel('gfS', t('wfl_status'), t('wfl_all_status'), ['done', 'active', 'todo', 'late'].map((s) => [s, t('gf_s_' + s)]), f.s)}
        ${portfolio ? sel('gfH', t('gf_health'), t('gf_all_health'), [['green', t('health_green')], ['amber', t('health_amber')], ['red', t('health_red')]], f.h) : ''}
        ${portfolio ? sel('gfCur', t('gf_currency'), t('gf_all_currency'), op.currencies.map((c) => [c, c]), f.cur) : ''}
        ${portfolio && (op.managers || []).length > 1 ? sel('gfPm', t('gf_manager'), t('gf_all_managers'), op.managers.map((m) => [m.id, m.name]), f.pm[0]) : ''}
        ${portfolio && (op.programs || []).length > 0 ? sel('gfPg', t('gf_program'), t('gf_all_programs'), op.programs.map((m) => [m.id, m.name]), f.pg[0]) : ''}
        ${portfolio ? sel('gfC', t('gf_client'), t('gf_all_clients'), op.clients.map((c) => [c, c]), f.c) : ''}
        ${portfolio ? `<div class="gf-f"><span class="small muted">${esc(t('gf_projects'))}</span><div class="dd" id="gfP"><button type="button" class="dd-btn" aria-haspopup="true" aria-expanded="${open}">${esc(pl)}${icon('chev_d')}</button><div class="dd-pop" ${open ? '' : 'hidden'}>${op.projects.map((p) => `<label class="dd-opt"><input type="checkbox" data-p="${p.id}" ${picked.has(p.id) ? 'checked' : ''}><span class="grow">${esc(p.name)}</span></label>`).join('')}</div></div></div>` : ''}
        <button type="button" class="btn sm ghost" id="gfClear" ${isOn(f) ? '' : 'hidden'}>${icon('x')}${esc(t('gf_clear'))}</button>
      </div>
      <div class="gf-note small muted" id="gfNote" aria-live="polite" title="${esc(t('gf_status_tip'))}"></div>
      <div class="gf-warn small" id="gfWarn" role="status" aria-live="polite" ${warn ? '' : 'hidden'}>${warn ? `<span>${icon('alert')}${esc(warn)}</span><button type="button" class="btn sm ghost icon" id="gfWarnX" aria-label="${esc(t('gf_sync_dismiss'))}">${icon('x')}</button>` : ''}</div>`;
      note();
    };
    const note = () => {
      const n = $('#gfNote', el); if (!n) return;
      const f = get(key), kept = d && d.projects ? d.projects.length : null, total = d && d.filter_options ? d.filter_options.projects.length : null;
      n.textContent = isOn(f) && portfolio && kept != null ? t('gf_showing', { n: kept, total: Math.max(total, kept) }) : '';
    };
    const set = (patch) => { const prev = get(key), f = { ...prev, ...patch }; if (f.m) f.q = ''; put(key, f); o.onChange(f, prev); draw(); };
    el.addEventListener('change', (e) => {
      const x = e.target;
      const map = { gfY: 'y', gfQ: 'q', gfM: 'm', gfS: 's', gfH: 'h', gfCur: 'cur', gfC: 'c' };
      if (x.id === 'gfPm') set({ pm: x.value ? [Number(x.value)] : [] });
      else if (x.id === 'gfPg') set({ pg: x.value ? [Number(x.value)] : [] });
      else if (map[x.id]) set({ [map[x.id]]: x.value });
      else if (x.dataset && x.dataset.p) set({ p: $$('#gfP input:checked', el).map((i) => Number(i.dataset.p)) });
    });
    el.addEventListener('click', (e) => {
      if (e.target.closest('#gfWarnX')) { warn = ''; draw(); return; }
      if (e.target.closest('#gfClear')) { set({ y: '', q: '', m: '', s: '', h: '', cur: '', c: '', p: [], pm: [], pg: [] }); return; }
      const b = e.target.closest('#gfP .dd-btn');
      if (b) { open = !open; $('#gfP .dd-pop', el).hidden = !open; b.setAttribute('aria-expanded', String(open)); }
    });
    document.addEventListener('click', (e) => { if (!el.isConnected) return; if (open && !e.target.closest('#gfP')) { open = false; const p = $('#gfP .dd-pop', el); if (p) p.hidden = true; const b = $('#gfP .dd-btn', el); if (b) b.setAttribute('aria-expanded', 'false'); } });
    draw();
    const blank = { y: '', q: '', m: '', s: '', h: '', cur: '', c: '', p: [], pm: [], pg: [] };
    return { warn(msg) { warn = msg || ''; draw(); }, patch(p) { set(p); }, clear() { set(blank); }, update(nd) { d = nd; note(); const c = $('#gfClear', el); if (c) c.hidden = !isOn(get(key)); } };
  }

  PM.dashFilters = { get, put, query, isOn, mountBar, align, summary, count, isOpen, setOpen, K };
})();
