/* Agents.
   One place for the agents of the app, in three tabs: My agents, Marketplace and Setup.
   My agents shows the built in agents (Thinking Area assistant, document agent, meeting agent and the watcher), which are view only,
   and the agents a person built or added, which they can run, edit, pause, publish and remove.
   Marketplace works like the widget marketplace: starter agents to copy, and agents other people published to add and rate.
   Setup holds the rules and the permission matrix that limit every agent. An agent reads one project the person can already open
   and writes findings. It never changes project data. */
(function () {
  'use strict';
  const PM = window.PM;
  const { esc, t, icon } = PM;

  // where each place named by the server opens
  const GO = { thinking: '#/thinking', project: '#/projects', documents: '#/projects', review: '#/projects', reports: '#/projects', meetings: '#/projects', updates: '#/projects', notifications: '#/notifications' };
  const BUILTIN_KEYS = ['thinking', 'documents', 'meetings', 'watcher'];
  const GROUPS = ['planning', 'risks', 'money', 'documents', 'meetings', 'reporting'];
  const FOCUS = ['schedule', 'risks', 'payments', 'deliverables', 'review'];
  const MODES = ['notify', 'suggest', 'approve', 'auto'];

  // ---------- the logo is made from what the agent is for, so every agent has one from the moment it exists ----------
  const GLYPH_WORDS = [['alert', /risk|threat|issue|blocker|danger|escalat|مخاطر|خطر/], ['coin', /pay|invoice|money|budget|cost|cash|دفع|فاتور|ميزاني|مال/], ['mic', /meeting|minutes|agenda|call|attendee|اجتماع|محضر/], ['file', /document|contract|upload|scope|مستند|عقد|ملف/], ['chart', /report|status|summary|brief|client|dashboard|تقرير|ملخص/], ['cal', /schedule|plan|task|deadline|milestone|late|progress|جدول|مهم|موعد|تقدم/], ['check', /review|check|quality|approve|مراجع|جود/]];
  const GROUP_GLYPH = { planning: 'cal', risks: 'alert', money: 'coin', documents: 'file', meetings: 'mic', reporting: 'chart' };
  const hashOf = (x) => { let h = 7; for (const c of String(x)) h = (h * 31 + c.charCodeAt(0)) >>> 0; return h; };
  const BUILTIN_LOGO = { thinking: ['chat', 0], documents: ['file', 1], meetings: ['mic', 4], watcher: ['eye', 2] };
  const builtinThumb = (key) => { const [g, tn] = BUILTIN_LOGO[key] || ['agent', 0]; return `<span class="ag-th t${tn}" aria-hidden="true">${icon(g)}</span>`; };
  const thumb = (a, big) => {
    const text = `${a.title || ''} ${a.description || ''}`.toLowerCase();
    const hit = GLYPH_WORDS.find(([, re]) => re.test(text));
    return `<span class="ag-th t${hashOf(a.key || a.id || a.title || '') % 6}${big ? ' lg' : ''}" aria-hidden="true">${icon(hit ? hit[0] : GROUP_GLYPH[a.group] || 'agent')}</span>`;
  };

  // ---------- schedule in plain words ----------
  const DOW = (i, style) => { try { return new Intl.DateTimeFormat(PM.state.lang === 'ar' ? 'ar' : 'en', { weekday: style || 'short' }).format(new Date(2023, 0, 1 + i)); } catch (e) { return String(i); } };
  const schedText = (sc, full) => {
    if (!sc) return ''; const time = sc.time || '08:00', tz = full && sc.tz ? ` (${sc.tz})` : '';
    if (sc.kind === 'weekdays') return t('ag_s_weekdays', { time }) + tz;
    if (sc.kind === 'weekly') return t('ag_s_weekly', { days: [...(sc.days || [])].sort((a, b) => a - b).map((d) => DOW(d, full ? 'long' : 'short')).join(PM.state.lang === 'ar' ? '، ' : ', ') || '?', time }) + tz;
    if (sc.kind === 'monthly') return (sc.day === 'last' ? t('ag_s_lastm', { time }) : t('ag_s_monthly', { day: sc.day, time })) + tz;
    return t('ag_s_daily', { time }) + tz;
  };
  const api = (m, p, b) => PM.api(m, p, b);
  const $c = () => document.getElementById('content');
  const fmt = (k, o) => t(k, o);
  const statusChip = (a) => `<span class="ag-chip ${a.ready ? 'ok' : 'warn'}">${t(a.ready ? 'ag_ready' : 'ag_setup')}</span>`;
  const lockChips = () => `<span class="ag-chip">${t('ag_built_in')}</span><span class="ag-chip">${icon('lock')}${t('ag_view_only')}</span>`;
  const stars = (avg, n) => `<span class="wr-stars" role="img" aria-label="${esc(n ? t('ag_avg', { avg, n }) : t('ag_no_rating'))}">${[1, 2, 3, 4, 5].map((i) => icon('star', n && i <= Math.round(avg) ? 'fill' : '')).join('')}</span><span class="small muted">${n ? `${avg} (${n})` : esc(t('ag_no_rating'))}</span>`;
  const when = (iso) => { try { return new Date(iso).toLocaleString(PM.state.lang === 'ar' ? 'ar' : 'en', { dateStyle: 'medium', timeStyle: 'short' }); } catch (e) { return ''; } };

  // ---------- the tabs ----------
  const tabsHtml = (tab, mineN) => `<div class="seg ag-tabs" role="tablist" aria-label="${esc(t('ag_title'))}">${[['mine', 'ag_tab_mine', '#/agents'], ['market', 'ag_tab_market', '#/agents/market'], ['setup', 'ag_tab_setup', '#/agents/setup']].map(([k, label, href]) => `<a role="tab" class="${k === tab ? 'on' : ''}" aria-selected="${k === tab}" href="${href}">${esc(t(label))}${k === 'mine' && mineN != null ? `<span class="seg-n">${mineN}</span>` : ''}</a>`).join('')}</div>`;
  const head = (tab, mineN, extra) => `<div class="page-head"><div><h1>${t('ag_title')}</h1><p class="muted">${t('ag_sub')}</p></div>${extra || ''}</div><div class="ag-bar">${tabsHtml(tab, mineN)}</div>`;

  // ---------- built in agents (view only) ----------
  function builtinCard(a) {
    return `<a class="card ag-card" href="#/agents/${esc(a.key)}" data-agent="${esc(a.id)}">${builtinThumb(a.key)}<div class="grow ag-main"><div class="ag-top"><b>${esc(t('ag_' + a.key + '_name'))}</b>${statusChip(a)}</div><div class="small muted">${esc(t('ag_' + a.key + '_short'))}</div><div class="ag-chips">${lockChips()}</div></div><span class="ag-go">${icon('chev_r', 'flip')}</span></a>`;
  }
  async function builtinDetail(key) {
    const r = await api('GET', '/api/agents');
    const a = r.agents.find((x) => x.key === key);
    if (!a) { location.hash = '#/agents'; return; }
    const does = [1, 2, 3].map((n) => `<li>${esc(t(`ag_${a.key}_d${n}`))}</li>`).join('');
    const works = a.works_in.map((k) => `<a class="ag-chip link" href="${GO[k] || '#/projects'}">${esc(t('ag_wk_' + k))}</a>`).join('');
    const needs = a.needs.map((k) => `<li>${esc(t('ag_need_' + k))}${(k === 'claude' ? PM.state.status.claude : PM.state.status.jira || PM.state.status.graph) ? ` <span class="ag-chip ok">${t('ag_ready')}</span>` : ` <span class="ag-chip warn">${t('ag_setup')}</span>`}</li>`).join('');
    const open = a.key === 'thinking' ? t('ag_open_thinking') : t('ag_open_projects');
    $c().innerHTML = `<div class="page ag-page"><a class="small" href="#/agents">${icon('chev_l', 'flip')} ${t('ag_back')}</a>
      <div class="page-head"><div><h1>${esc(t('ag_' + a.key + '_name'))}</h1><p class="muted">${esc(t('ag_' + a.key + '_short'))}</p><div class="ag-chips">${lockChips()}${statusChip(a)}</div></div>
        <div class="ag-acts"><a class="btn primary" href="${esc(a.link)}">${open}</a><button class="btn" type="button" disabled data-tip="${esc(t('ag_locked'))}" aria-label="${esc(t('ag_edit'))}">${t('ag_edit')}</button><button class="btn" type="button" disabled data-tip="${esc(t('ag_locked'))}" aria-label="${esc(t('ag_remove'))}">${t('ag_remove')}</button></div></div>
      <div class="ag-grid">
        <div class="card"><h2>${t('ag_h_does')}</h2><ul class="ag-ul">${does}</ul></div>
        <div class="card"><h2>${t('ag_h_works')}</h2><div class="ag-chips">${works}</div><h2 class="ag-sub">${t('ag_h_out')}</h2><p>${esc(t('ag_out_' + a.output))}</p></div>
        <div class="card"><h2>${t('ag_h_needs')}</h2><ul class="ag-ul">${needs}</ul></div>
        <div class="card"><h2>${t('ag_h_mode')}</h2><p><span class="ag-chip">${t('ag_mode_' + a.mode)}</span></p></div>
      </div></div>`;
  }

  // ---------- the builder (new, edit, or a copy of a starter agent) ----------
  function builder({ agent, template, ceiling, onDone }) {
    const edit = !!agent;
    const src = agent ? { title: agent.title, description: agent.description, group: agent.group, ...agent.spec } : template ? { title: t('ag_tpl_' + template.key + '_name'), description: t('ag_tpl_' + template.key + '_desc'), group: template.group, instructions: template.instructions, mode: template.mode, focus: template.focus } : { title: '', description: '', group: 'planning', instructions: '', mode: 'suggest', focus: ['schedule'] };
    const sch0 = { kind: 'daily', time: '08:00', days: [1], day: 1, ...(src.schedule || {}) }, schedOn = (src.triggers || []).includes('schedule');
    const tz = (src.schedule && src.schedule.tz) || (() => { try { return Intl.DateTimeFormat().resolvedOptions().timeZone || 'UTC'; } catch (e) { return 'UTC'; } })();
    const title = edit ? t('ag_h_edit') : template ? t('ag_h_copy', { name: t('ag_tpl_' + template.key + '_name') }) : t('ag_h_new');
    const rank = (m) => MODES.indexOf(m);
    const m = PM.modal({ title, size: 'lg', footer: `<button class="btn" data-close type="button">${esc(t('ag_cancel'))}</button><button class="btn primary" id="agSave" type="button">${esc(t(edit ? 'ag_save' : 'ag_save_draft'))}</button>`, body: `
      <div class="ag-form">
        <div class="ag-pv"><span id="agPv"></span><div class="small muted"><b>${esc(t('ag_pv_label'))}</b><br>${esc(t('ag_pv_note'))}</div></div>
        <label class="ag-l">${esc(t('ag_f_name'))}<input id="agName" maxlength="60" value="${esc(src.title)}"></label>
        <label class="ag-l">${esc(t('ag_f_desc'))}<input id="agDesc" maxlength="200" value="${esc(src.description || '')}"></label>
        <label class="ag-l">${esc(t('ag_f_group'))}<select id="agGroup">${GROUPS.map((g) => `<option value="${g}" ${src.group === g ? 'selected' : ''}>${esc(t('ag_g_' + g))}</option>`).join('')}</select></label>
        <label class="ag-l">${esc(t('ag_f_instr'))}<textarea id="agInstr" rows="5" maxlength="1500" placeholder="${esc(t('ag_f_instr_ph'))}">${esc(src.instructions || '')}</textarea><span class="small muted ag-count" id="agCount"></span></label>
        <fieldset class="ag-fs"><legend>${esc(t('ag_f_reads'))}</legend><div class="ag-checks">${FOCUS.map((f) => `<label class="ag-chk"><input type="checkbox" data-focus="${f}" ${(src.focus || []).includes(f) ? 'checked' : ''}> <span>${esc(t('ag_f_' + f))}</span></label>`).join('')}</div></fieldset>
        <fieldset class="ag-fs"><legend>${esc(t('ag_f_mode'))}</legend><div class="ag-modes" role="radiogroup">${MODES.map((md) => `<label class="ag-mode ${rank(md) > rank(ceiling) ? 'off' : ''}"><input type="radio" name="agMode" value="${md}" ${src.mode === md ? 'checked' : ''} ${rank(md) > rank(ceiling) ? 'disabled' : ''}><b>${esc(t('ag_mode_' + md))}</b><span class="small muted">${esc(t('ag_mode_' + md + '_d'))}</span></label>`).join('')}</div>
          ${rank('auto') > rank(ceiling) ? `<p class="small muted">${esc(t('ag_ceiling_note', { mode: t('ag_mode_' + ceiling) }))}</p>` : ''}</fieldset>
        <fieldset class="ag-fs"><legend>${esc(t('ag_f_runs'))}</legend><div class="ag-checks"><label class="ag-chk"><input type="checkbox" checked disabled> <span>${esc(t('ag_f_manual'))}</span></label>${['upload', 'meeting', 'sync'].map((x) => `<label class="ag-chk"><input type="checkbox" data-trig="${x}" ${((src.triggers || []).includes(x)) ? 'checked' : ''}> <span>${esc(t('ag_f_' + x))}</span></label>`).join('')}</div>
          <div class="ag-sched"><label class="ag-chk"><input type="checkbox" data-trig="schedule" id="agSchedOn" ${schedOn ? 'checked' : ''}> <span>${esc(t('ag_f_onsched'))}</span></label>
            <div class="ag-sched-box" id="agSchedBox" ${schedOn ? '' : 'hidden'}>
              <div class="ag-sched-row"><label class="ag-l">${esc(t('ag_s_repeat'))}<select id="agKind">${['daily', 'weekdays', 'weekly', 'monthly'].map((k) => `<option value="${k}" ${sch0.kind === k ? 'selected' : ''}>${esc(t('ag_k_' + k))}</option>`).join('')}</select></label>
                <label class="ag-l">${esc(t('ag_s_at'))}<input type="time" id="agTime" value="${esc(sch0.time)}" required></label>
                <label class="ag-l" id="agDomW">${esc(t('ag_s_dom'))}<select id="agDom">${Array.from({ length: 31 }, (_, i) => `<option value="${i + 1}" ${String(sch0.day) === String(i + 1) ? 'selected' : ''}>${i + 1}</option>`).join('')}<option value="last" ${sch0.day === 'last' ? 'selected' : ''}>${esc(t('ag_s_last_day'))}</option></select></label></div>
              <div class="ag-days" id="agDays" role="group" aria-label="${esc(t('ag_s_days'))}">${[0, 1, 2, 3, 4, 5, 6].map((i) => `<button type="button" class="ag-day ${(sch0.days || []).includes(i) ? 'on' : ''}" data-d="${i}" aria-pressed="${(sch0.days || []).includes(i)}" aria-label="${esc(DOW(i, 'long'))}">${esc(DOW(i))}</button>`).join('')}</div>
              <p class="small muted" id="agSum" aria-live="polite"></p></div></div>
          <p class="small muted">${esc(t('ag_f_auto_note'))}</p></fieldset>
      </div>` });
    const $ = (sel) => m.$(sel);
    const count = () => { $('#agCount').textContent = `${$('#agInstr').value.length} / 1500`; };
    count(); $('#agInstr').oninput = count;
    const logo = () => { $('#agPv').innerHTML = thumb({ id: agent && agent.id, title: $('#agName').value, description: $('#agDesc').value, group: $('#agGroup').value }, true); };
    logo(); ['#agName', '#agDesc', '#agGroup'].forEach((q) => { $(q).oninput = logo; $(q).onchange = logo; });
    const readSched = () => { const kind = $('#agKind').value, o = { kind, time: $('#agTime').value, tz }; if (kind === 'weekly') o.days = [...m.$$('.ag-day.on')].map((b) => Number(b.dataset.d)); if (kind === 'monthly') { const v = $('#agDom').value; o.day = v === 'last' ? 'last' : Number(v); } return o; };
    const paintSched = () => { const sc = readSched(); $('#agSchedBox').hidden = !$('#agSchedOn').checked; $('#agDays').hidden = sc.kind !== 'weekly'; $('#agDomW').hidden = sc.kind !== 'monthly'; $('#agSum').textContent = sc.kind === 'weekly' && !sc.days.length ? t('ag_s_pick_day') : t('ag_s_sum', { text: schedText(sc, true) }); };
    ['#agSchedOn', '#agKind', '#agTime', '#agDom'].forEach((q) => { $(q).onchange = paintSched; $(q).oninput = paintSched; });
    m.$$('.ag-day').forEach((b) => { b.onclick = () => { b.classList.toggle('on'); b.setAttribute('aria-pressed', b.classList.contains('on')); paintSched(); }; });
    paintSched();
    $('#agSave').onclick = () => PM.busy($('#agSave'), async () => {
      const focus = [...m.$$('[data-focus]')].filter((c) => c.checked).map((c) => c.dataset.focus);
      const modeEl = m.el.querySelector('input[name=agMode]:checked');
      const body = { title: $('#agName').value, description: $('#agDesc').value, group: $('#agGroup').value, spec: { instructions: $('#agInstr').value, mode: modeEl ? modeEl.value : 'suggest', focus, triggers: ['manual', ...[...m.$$('[data-trig]')].filter((c) => c.checked).map((c) => c.dataset.trig)] } };
      if ($('#agSchedOn').checked) body.spec.schedule = readSched();
      try {
        const r = edit ? await api('PUT', `/api/agents/${agent.id}`, body) : await api('POST', '/api/agents', body);
        m.close(); PM.toast(t('ag_saved'), 'ok'); onDone && onDone(r.agent);
      } catch (e) { PM.toast(e.message, 'err'); }
    });
  }

  // what an agent proposed or did in one run, in plain words, with a way to the project Updates where each card can be approved or undone
  function changesHtml(run) {
    const ch = run.changes || []; if (!ch.length) return '';
    const n = (o) => ch.filter((c) => c.outcome === o).length;
    const rows = ch.filter((c) => ['proposed', 'applied', 'duplicate'].includes(c.outcome)).map((c) => `<li><span class="ag-chip ${c.outcome === 'applied' ? 'ok' : c.outcome === 'duplicate' ? '' : 'warn'}">${esc(t(c.outcome === 'applied' ? 'ag_ch_applied' : c.outcome === 'duplicate' ? 'ag_ch_dup' : 'ag_ch_proposed'))}</span> ${esc(c.summary || '')}</li>`).join('');
    const notes = [n('blocked') ? t('ag_ch_blocked', { n: n('blocked') }) : '', n('skipped') ? t('ag_ch_skipped', { n: n('skipped') }) : ''].filter(Boolean).map((x) => `<div class="small muted">${esc(x)}</div>`).join('');
    const link = n('proposed') + n('applied') + n('duplicate') ? `<a class="btn sm" href="#/p/${run.project_id}/inbox">${icon('inbox')}${esc(t('ag_ch_open'))}</a>` : '';
    return `<h4>${esc(t('ag_ch_title'))}</h4><ul class="ag-changes">${rows}</ul>${notes}${link}`;
  }
  const trigLabel = (x, spec) => (x === 'schedule' || x === 'daily' ? (spec && spec.schedule ? schedText(spec.schedule) : t('ag_trig_schedule')) : ['upload', 'meeting', 'sync', 'manual'].includes(x) ? t('ag_trig_' + x) : '');
  const chCount = (run) => { const ch = run.changes || [], p = ch.filter((c) => c.outcome === 'proposed').length, a = ch.filter((c) => c.outcome === 'applied').length; return [p ? t('ag_ch_n_proposed', { n: p }) : '', a ? t('ag_ch_n_applied', { n: a }) : ''].filter(Boolean).join(', '); };

  // ---------- run ----------
  async function runDialog(a, onDone) {
    await PM.loadProjects();
    const projects = (PM.state.projects || []).filter((p) => p.status !== 'closed');
    const m = PM.modal({ title: t('ag_run_title', { name: a.title }), size: 'md', footer: `<button class="btn" data-close type="button">${esc(t('ag_close'))}</button>${projects.length ? `<button class="btn primary" id="agGo" type="button">${icon('spark')}${esc(t('ag_run_go'))}</button>` : ''}`, body: projects.length ? `<label class="ag-l">${esc(t('ag_run_pick'))}<select id="agProj">${projects.map((p) => `<option value="${p.id}">${esc(p.name)}</option>`).join('')}</select></label><p class="small muted">${esc(t(['approve', 'auto'].includes(a.spec.mode) ? 'ag_run_note_ch' : 'ag_run_note'))}</p><div id="agOut" aria-live="polite"></div>` : `<p>${esc(t('ag_run_none'))}</p>` });
    if (!projects.length) return;
    m.$('#agGo').onclick = () => PM.busy(m.$('#agGo'), async () => {
      m.$('#agOut').innerHTML = PM.loader.html({ size: 'md', label: t('ag_running') });
      try {
        const r = await api('POST', `/api/agents/${a.id}/run`, { project_id: Number(m.$('#agProj').value) });
        m.$('#agOut').innerHTML = `<div class="ag-result ${r.run.status === 'failed' ? 'bad' : ''}"><div class="small muted">${esc(r.run.project)}</div><p>${esc(r.run.result)}</p>${r.run.limited_by && r.run.limited_by.length ? `<p class="small muted">${esc(t('ag_run_limited', { names: r.run.limited_by.join(', ') }))}</p>` : ''}${changesHtml(r.run)}</div>`;
        const go = m.$('#agOut a[href]'); if (go) go.onclick = () => m.close();
        onDone && onDone();
      } catch (e) { m.$('#agOut').innerHTML = ''; PM.toast(e.message, 'err'); }
    });
  }

  // ---------- history: every run of one agent, newest first, with the changes it proposed or made ----------
  async function historyDialog(a) {
    const PAGE = 20; let runs = [], total = 0, filter = 'all';
    const m = PM.modal({ title: t('ag_hist_title', { name: a.title }), size: 'lg', body: '<div id="hiBody">' + PM.loader.html({ size: 'md' }) + '</div>', footer: `<button class="btn" data-close type="button">${esc(t('ag_close'))}</button>` });
    const keep = (r) => filter === 'all' || (filter === 'failed' ? r.status === 'failed' : filter === 'manual' ? r.trigger === 'manual' : r.trigger !== 'manual');
    const row = (r, i) => `<article class="ag-hrow" data-i="${i}"><button class="ag-hhead" type="button" aria-expanded="false"><span class="ag-chip ${r.status === 'failed' ? 'bad' : 'ok'}">${esc(t(r.status === 'failed' ? 'ag_hist_failed' : 'ag_hist_done'))}</span><b>${esc(r.project || '')}</b><span class="ag-chip">${esc(trigLabel(r.trigger, a.spec) || t('ag_trig_manual'))}</span><span class="grow"></span><span class="small muted">${esc(when(r.at))}</span>${chCount(r) ? `<span class="small muted ag-hch">${esc(chCount(r))}</span>` : ''}<span class="ag-hres small">${esc(r.result)}</span></button><div class="ag-hbody" hidden><p>${esc(r.result)}</p>${changesHtml(r)}</div></article>`;
    const draw = () => {
      const list = runs.map((r, i) => [r, i]).filter(([r]) => keep(r));
      m.$('#hiBody').innerHTML = `<div class="row ag-hbar"><select id="hiF" aria-label="${esc(t('ag_history'))}">${['all', 'auto', 'manual', 'failed'].map((x) => `<option value="${x}" ${filter === x ? 'selected' : ''}>${esc(t(x === 'all' ? 'ag_hist_all' : 'ag_hist_' + x))}</option>`).join('')}</select><span class="grow"></span><span class="small muted">${esc(t('ag_hist_showing', { n: runs.length, total }))}</span></div>` +
        (!runs.length ? `<div class="empty">${esc(t('ag_activity_none'))}</div>` : !list.length ? `<div class="empty">${esc(t('ag_hist_none_f'))}</div>` : `<div class="ag-hist">${list.map(([r, i]) => row(r, i)).join('')}</div>`) +
        (runs.length < total ? `<div class="row ag-more"><button class="btn" id="hiMore" type="button">${esc(t('ag_show_more'))}</button></div>` : '');
      m.$('#hiF').onchange = (e) => { filter = e.target.value; draw(); };
      const more = m.$('#hiMore'); if (more) more.onclick = () => PM.busy(more, load);
      m.$$('.ag-hhead').forEach((b) => { b.onclick = () => { const body = b.nextElementSibling, open = body.hidden; body.hidden = !open; b.setAttribute('aria-expanded', open); b.classList.toggle('open', open); const go = body.querySelector('a[href]'); if (go) go.onclick = () => m.close(); }; });
    };
    async function load() { try { const r = await api('GET', `/api/agents/${a.id}/runs?limit=${PAGE}&offset=${runs.length}`); runs = runs.concat(r.runs); total = r.total; } catch (e) { PM.toast(e.message, 'err'); } draw(); }
    await load();
  }

  // ---------- details: instructions, activity and rating ----------
  async function detailDialog(id, onChange, opts) {
    let data;
    try { data = await api('GET', `/api/agents/${id}`); } catch (e) { PM.toast(e.message, 'err'); return; }
    let a = data.agent, reviews = data.reviews, runs = [], runTotal = 0, pick = 0, jumped = false;
    const m = PM.modal({ title: a.title, size: 'lg', body: '<div id="adBody"></div>', footer: `<button class="btn" data-close type="button">${esc(t('ag_close'))}</button>` });
    const load = async () => { try { data = await api('GET', `/api/agents/${id}`); a = data.agent; reviews = data.reviews; if (a.installed) { const rr = await api('GET', `/api/agents/${id}/runs?limit=5`); runs = rr.runs; runTotal = rr.total; } } catch (e) { PM.toast(e.message, 'err'); } draw(); onChange && onChange(); };
    function draw() {
      const mine = reviews.find((r) => r.mine), canRate = !a.mine && a.installed, cur = pick || (a.my_rating || 0);
      m.$('#adBody').innerHTML = `<div class="wd">
        <div class="ag-dhead">${thumb(a, true)}<div class="grow"><b class="ag-dname">${esc(a.title)}</b><div class="small muted">${esc(a.spec.schedule && (a.spec.triggers || []).includes('schedule') ? schedText(a.spec.schedule, true) : t('ag_trig_manual'))}</div></div></div>
        <div class="row wd-meta"><span class="chip">${esc(t('ag_g_' + a.group))}</span><span class="small muted">${esc(t('ag_by', { name: a.author }))}</span><span class="small muted">${esc(t('ag_version', { n: a.version }))}</span><span class="small muted">${esc(t('ag_uses', { n: a.installs }))}</span><span class="chip">${esc(t('ag_mode_' + a.spec.mode))}</span></div>
        <p class="wd-desc">${esc(a.description || '')}</p>
        <h4>${esc(t('ag_instr'))}</h4><p class="ag-instr">${esc(a.spec.instructions)}</p>
        <div class="small muted">${esc(t('ag_reads_label'))}: ${a.spec.focus.map((f) => esc(t('ag_f_' + f))).join(', ')}</div>
        <div class="row wd-rate">${stars(a.rating, a.rating_count)}</div>
        ${a.installed ? `<h4>${esc(t('ag_activity'))}</h4>${runs.length ? runs.slice(0, 5).map((r) => `<div class="ag-run"><div class="small muted">${esc(r.project)} · ${esc(when(r.at))}${trigLabel(r.trigger, a.spec) ? ` · ${esc(trigLabel(r.trigger, a.spec))}` : ''}${chCount(r) ? ` · ${esc(chCount(r))}` : ''}</div><div class="small">${esc(r.result)}</div></div>`).join('') + (runTotal > 5 ? `<button class="btn sm" data-hist type="button">${icon('clock')}${esc(t('ag_hist_view'))} (${runTotal})</button>` : '') : `<div class="small muted">${esc(t('ag_activity_none'))}</div>`}` : ''}
        <h4 id="adRate">${esc(t('ag_rate_yours'))}</h4>
        ${a.mine ? `<div class="small muted">${esc(t('ag_rate_own'))}</div>` : !canRate ? `<div class="small muted">${esc(t('ag_rate_need'))}</div>` : `<div class="wr-input"><div class="wr-pick" role="radiogroup" aria-label="${esc(t('ag_rate_yours'))}">${[1, 2, 3, 4, 5].map((i) => `<button type="button" role="radio" aria-checked="${i === cur}" class="wr-star ${i <= cur ? 'on' : ''}" data-star="${i}" aria-label="${esc(t('ag_stars', { n: i }))}" data-tip="${esc(t('ag_stars', { n: i }))}">${icon('star', i <= cur ? 'fill' : '')}</button>`).join('')}</div>
          <textarea id="adComment" maxlength="280" rows="2" placeholder="${esc(t('ag_rate_ph'))}">${esc(mine ? mine.comment : a.my_comment || '')}</textarea>
          <div class="row"><button class="btn sm primary" data-rate type="button" ${cur ? '' : 'disabled'}>${esc(t('ag_rate_save'))}</button>${a.my_rating ? `<button class="btn sm ghost" data-unrate type="button">${esc(t('ag_rate_remove'))}</button>` : ''}</div></div>`}
        <h4>${esc(t('ag_reviews'))}</h4>
        ${reviews.length ? reviews.slice(0, 5).map((r) => `<div class="wr-review"><div class="row"><b>${esc(r.name)}${r.mine ? ` (${esc(t('ag_you'))})` : ''}</b><span class="wr-stars">${[1, 2, 3, 4, 5].map((i) => icon('star', i <= r.stars ? 'fill' : '')).join('')}</span></div>${r.comment ? `<div class="small">${esc(r.comment)}</div>` : ''}</div>`).join('') : `<div class="small muted">${esc(t('ag_reviews_none'))}</div>`}</div>`;
    }
    await load();
    if (opts && opts.rate && !jumped) { jumped = true; const h = m.$('#adRate'); if (h) { h.scrollIntoView({ block: 'center' }); const first = m.$('.wr-star'); if (first) first.focus({ preventScroll: true }); } }
    m.el.addEventListener('click', async (ev) => {
      const b = ev.target.closest('button'); if (!b) return;
      if (b.dataset.hist !== undefined) { m.close(); historyDialog(a); return; }
      if (b.dataset.star) { pick = Number(b.dataset.star); const c = m.$('#adComment').value; draw(); m.$('#adComment').value = c; return; }
      if (b.dataset.rate !== undefined) { await PM.busy(b, async () => { try { await api('PUT', `/api/agents/${id}/rating`, { stars: pick || a.my_rating, comment: m.$('#adComment').value }); pick = 0; await load(); PM.toast(t('ag_rate_thanks'), 'ok'); } catch (e) { PM.toast(e.message, 'err'); } }); return; }
      if (b.dataset.unrate !== undefined) await PM.busy(b, async () => { await api('DELETE', `/api/agents/${id}/rating`); pick = 0; await load(); });
    });
  }

  // ---------- my agents ----------
  function myCard(a) {
    const chips = [a.mine ? `<span class="ag-chip blue">${esc(t('ag_yours'))}</span>` : `<span class="ag-chip">${esc(t('ag_by', { name: a.author }))}</span>`,
      a.mine ? `<span class="ag-chip ${a.status === 'published' ? 'ok' : ''}">${esc(t(a.status === 'published' ? 'ag_published' : a.status === 'unpublished' ? 'ag_unpub' : 'ag_draft'))}</span>` : '',
      a.mine && a.unpublished_changes ? `<span class="ag-chip warn">${esc(t('ag_changes'))}</span>` : '',
      a.paused ? `<span class="ag-chip warn">${icon('pause')}${esc(t('ag_paused'))}</span>` : '', `<span class="ag-chip">${esc(t('ag_mode_' + a.spec.mode))}</span>`, ...(a.spec.triggers || []).filter((x) => x !== 'manual').map((x) => `<span class="ag-chip">${icon(x === 'schedule' ? 'clock' : 'refresh')}${esc(trigLabel(x, a.spec))}</span>`)].join('');
    return `<article class="wm-card ag-mine ${a.paused ? 'is-paused' : ''}" data-id="${a.id}"><header><div class="ag-hd">${thumb(a)}<h3><button class="wm-title" data-act="details" type="button">${esc(a.title)}</button></h3></div></header><div class="ag-chips">${chips}</div><p class="wm-desc">${esc(a.description || a.spec.instructions.slice(0, 120))}</p>${a.mine && a.status !== 'published' ? '' : `<div class="wm-meta row small">${stars(a.rating, a.rating_count)}<span class="muted">· ${esc(t('ag_uses', { n: a.installs }))}</span></div>`}
      <footer class="row"><button class="btn sm primary" data-act="run" type="button" ${a.paused ? 'disabled' : ''}>${icon('spark')}${esc(t('ag_run'))}</button>${a.mine ? `<button class="btn sm" data-act="edit" type="button">${icon('edit')}${esc(t('edit'))}</button>` : ''}<button class="btn sm ghost" data-act="pause" type="button">${esc(t(a.paused ? 'ag_resume' : 'ag_pause'))}</button><button class="btn sm ghost icon" data-act="history" type="button" aria-label="${esc(t('ag_history'))}" data-tip="${esc(t('ag_history'))}">${icon('clock')}</button>${a.mine ? '' : `<button class="btn sm ghost" data-act="rate" type="button">${icon('star')}${esc(t('ag_rate_btn'))}</button>`}<span class="grow"></span>
      ${a.mine ? `<button class="btn sm" data-act="${a.status === 'published' && !a.unpublished_changes ? 'unpublish' : 'publish'}" type="button">${esc(t(a.status === 'published' && !a.unpublished_changes ? 'ag_unpublish' : 'ag_publish'))}</button><button class="btn sm ghost icon" data-act="delete" type="button" aria-label="${esc(t('ag_delete'))}" data-tip="${esc(t('ag_delete'))}">${icon('trash')}</button>` : `<button class="btn sm ghost" data-act="remove" type="button">${icon('trash')}${esc(t('ag_remove_mine'))}</button>`}</footer></article>`;
  }

  async function mineTab() {
    const r = await api('GET', '/api/agents');
    const ceiling = r.setup.effective.rules.ceiling;
    const draw = (data) => {
      $c().innerHTML = `<div class="page ag-page">${head('mine', data.custom.length, data.available ? `<button class="btn primary" id="agBuild" type="button">${icon('plus')}${esc(t('ag_build'))}</button>` : '')}
        <h2 class="ag-sec">${t('ag_sec_builtin')}</h2><div class="ag-list">${data.agents.map(builtinCard).join('')}</div>
        <h2 class="ag-sec">${t('ag_sec_yours')}</h2>
        ${!data.available ? `<div class="card empty">${esc(t('ag_unavailable'))}</div>` : data.custom.length ? `<div class="wm-grid">${data.custom.map(myCard).join('')}</div>` : `<div class="card empty"><p>${esc(t('ag_mine_none'))}</p><div class="row ag-empty-acts"><button class="btn primary" id="agBuild2" type="button">${icon('plus')}${esc(t('ag_build'))}</button><a class="btn" href="#/agents/market">${esc(t('ag_find'))}</a></div></div>`}</div>`;
      const reload = async () => { try { draw(await api('GET', '/api/agents')); } catch (e) { PM.toast(e.message, 'err'); } };
      for (const id of ['#agBuild', '#agBuild2']) { const b = document.querySelector(id); if (b) b.onclick = () => builder({ ceiling, onDone: reload }); }
      document.querySelectorAll('.ag-mine [data-act]').forEach((b) => {
        b.onclick = async () => {
          const id = Number(b.closest('.ag-mine').dataset.id), a = data.custom.find((x) => x.id === id);
          const act = b.dataset.act;
          try {
            if (act === 'details') return detailDialog(id, reload);
            if (act === 'rate') return detailDialog(id, reload, { rate: true });
            if (act === 'history') return historyDialog(a);
            if (act === 'run') return runDialog(a, reload);
            if (act === 'edit') return builder({ agent: a, ceiling, onDone: reload });
            if (act === 'pause') { await PM.busy(b, () => api('POST', `/api/agents/${id}/pause`, { paused: !a.paused })); return reload(); }
            if (act === 'publish') { await PM.busy(b, () => api('POST', `/api/agents/${id}/publish`, {})); PM.toast(t('ag_published_ok'), 'ok'); return reload(); }
            if (act === 'unpublish') { await PM.busy(b, () => api('POST', `/api/agents/${id}/unpublish`, {})); PM.toast(t('ag_unpublished_ok'), 'ok'); return reload(); }
            if (act === 'delete') { if (await PM.confirmDlg({ title: t('ag_delete'), message: esc(t('ag_confirm_delete')), ok: t('ag_delete'), danger: true })) { await api('DELETE', `/api/agents/${id}`); PM.toast(t('ag_deleted_ok'), 'ok'); reload(); } return; }
            if (act === 'remove') { if (await PM.confirmDlg({ title: t('ag_remove_mine'), message: esc(t('ag_confirm_remove')), ok: t('ag_remove_mine'), danger: true })) { await api('DELETE', `/api/agents/${id}/install`); PM.toast(t('ag_removed_ok'), 'ok'); reload(); } }
          } catch (e) { PM.toast(e.message, 'err'); }
        };
      });
    };
    draw(r);
  }

  // ---------- read only preview of a starter agent ----------
  function previewDialog(tp, onUse) {
    const name = t('ag_tpl_' + tp.key + '_name'), desc = t('ag_tpl_' + tp.key + '_desc');
    const m = PM.modal({ title: name, size: 'md', footer: `<button class="btn" data-close type="button">${esc(t('ag_close'))}</button><button class="btn primary" id="pvUse" type="button">${icon('plus')}${esc(t('ag_use_copy'))}</button>`, body: `<div class="ag-dhead">${thumb({ key: tp.key, title: name, description: desc, group: tp.group }, true)}<div class="grow"><b class="ag-dname">${esc(name)}</b><div class="row ag-chips"><span class="ag-chip">${esc(t('ag_g_' + tp.group))}</span><span class="ag-chip">${esc(t('ag_mode_' + tp.mode))}</span></div></div></div><p class="wd-desc">${esc(desc)}</p><h4>${esc(t('ag_prev_does'))}</h4><p class="ag-instr">${esc(tp.instructions)}</p><h4>${esc(t('ag_prev_reads'))}</h4><div class="ag-chips">${(tp.focus || []).map((f) => `<span class="ag-chip">${esc(t('ag_f_' + f))}</span>`).join('')}</div><h4>${esc(t('ag_prev_mode'))}</h4><p class="small">${esc(t('ag_mode_' + tp.mode + '_d'))}</p>` });
    m.$('#pvUse').onclick = () => { m.close(); onUse(); };
  }

  // ---------- the marketplace ----------
  async function marketTab() {
    const ov = await api('GET', '/api/agents');
    const ceiling = ov.setup.effective.rules.ceiling, mineIds = new Set(ov.custom.map((a) => a.id));
    const st = { q: '', group: '', sort: 'rating', source: 'all', min: 0, items: [], loading: true, truncated: false, failed: false };
    $c().innerHTML = `<div class="page ag-page wm">${head('market', ov.custom.length, ov.available ? `<button class="btn primary" id="agBuild" type="button">${icon('plus')}${esc(t('ag_build'))}</button>` : '')}<div id="agFilters" class="wm-filters card"></div><div id="agBody"></div></div>`;
    const build = document.getElementById('agBuild'); if (build) build.onclick = () => builder({ ceiling, onDone: () => { location.hash = '#/agents'; } });
    const SOURCES = ['all', 'community', 'added', 'mine'], SORTS = ['rating', 'installs', 'newest', 'name'];
    const filters = () => `<label class="sf wm-search">${icon('search')}<input id="agQ" type="search" value="${esc(st.q)}" placeholder="${esc(t('ag_search_ph'))}" aria-label="${esc(t('ag_search_ph'))}"></label>
      <div class="wm-selects row"><label>${esc(t('ag_source'))}<select id="agSource">${SOURCES.map((x) => `<option value="${x}" ${st.source === x ? 'selected' : ''}>${esc(t('ag_src_' + x))}</option>`).join('')}</select></label>
      <label>${esc(t('ag_sort'))}<select id="agSort">${SORTS.map((x) => `<option value="${x}" ${st.sort === x ? 'selected' : ''}>${esc(t('ag_sort_' + x))}</option>`).join('')}</select></label>
      <label>${esc(t('ag_min'))}<select id="agMin">${[0, 3, 4, 5].map((n) => `<option value="${n}" ${st.min === n ? 'selected' : ''}>${esc(n ? t('ag_min_n', { n }) : t('ag_min_any'))}</option>`).join('')}</select></label></div>
      <div class="wm-groups" role="group" aria-label="${esc(t('ag_f_group'))}"><button type="button" class="wm-gchip ${st.group ? '' : 'on'}" data-g="" aria-pressed="${!st.group}">${esc(t('ag_all_groups'))}</button>${GROUPS.map((g) => `<button type="button" class="wm-gchip ${st.group === g ? 'on' : ''}" data-g="${g}" aria-pressed="${st.group === g}">${esc(t('ag_g_' + g))}</button>`).join('')}</div>`;
    const tplMatch = (tp) => (!st.group || tp.group === st.group) && !st.min && st.source !== 'community' && st.source !== 'added' && st.source !== 'mine' && (!st.q.trim() || (t('ag_tpl_' + tp.key + '_name') + ' ' + t('ag_tpl_' + tp.key + '_desc')).toLowerCase().includes(st.q.trim().toLowerCase()));
    const tplCard = (tp) => `<article class="wm-card" data-tpl="${tp.key}"><header><div class="ag-hd">${thumb({ key: tp.key, title: t('ag_tpl_' + tp.key + '_name'), description: t('ag_tpl_' + tp.key + '_desc'), group: tp.group })}<h3>${esc(t('ag_tpl_' + tp.key + '_name'))}</h3></div><span class="chip">${esc(t('ag_built_in'))}</span></header><p class="wm-desc">${esc(t('ag_tpl_' + tp.key + '_desc'))}</p><div class="wm-meta row small"><span class="ag-chip">${esc(t('ag_mode_' + tp.mode))}</span></div><footer class="row"><button class="btn sm" data-act="preview" type="button">${icon('eye')}${esc(t('ag_preview'))}</button><span class="grow"></span><button class="btn sm primary" data-act="copy" type="button">${icon('plus')}${esc(t('ag_use_copy'))}</button></footer></article>`;
    const cCard = (a) => `<article class="wm-card ${a.installed ? 'is-added' : ''}" data-id="${a.id}"><header><div class="ag-hd">${thumb(a)}<h3><button class="wm-title" data-act="details" type="button">${esc(a.title)}</button></h3></div>${a.mine ? `<span class="chip blue">${esc(t('ag_yours'))}</span>` : ''}</header><div class="small muted wm-author">${esc(t('ag_by', { name: a.author }))}${a.version > 1 ? ` · ${esc(t('ag_version', { n: a.version }))}` : ''}</div><p class="wm-desc">${esc(a.description || a.spec.instructions.slice(0, 120))}</p><div class="wm-meta row small">${stars(a.rating, a.rating_count)}<span class="muted">· ${esc(t('ag_uses', { n: a.installs }))}</span><span class="ag-chip">${esc(t('ag_mode_' + a.spec.mode))}</span>${a.installed ? `<span class="chip green">${icon('check')}${esc(t('ag_added'))}</span>` : ''}</div>
      <footer class="row"><button class="btn sm" data-act="details" type="button">${icon('eye')}${esc(t('ag_details'))}</button>${a.installed && !a.mine ? `<button class="btn sm ghost" data-act="rate" type="button">${icon('star')}${esc(t('ag_rate_btn'))}</button>` : ''}<span class="grow"></span>${a.mine ? '' : a.installed ? `<button class="btn sm" data-act="uninstall" type="button">${icon('trash')}${esc(t('ag_remove_mine'))}</button>` : `<button class="btn sm primary" data-act="install" type="button">${icon('plus')}${esc(t('ag_add'))}</button>`}</footer></article>`;
    const body = () => {
      const tpls = ov.templates.filter(tplMatch);
      if (st.loading && !tpls.length) return `<div class="empty">${PM.loader.html({ size: 'md' })}</div>`;
      if (!tpls.length && !st.items.length) return (st.failed ? `<div class="card ag-warn" role="alert"><span>${esc(t('ag_load_failed'))}</span><button class="btn sm" data-act="retry" type="button">${esc(t('ag_retry'))}</button></div>` : '') + `<div class="empty">${esc(t('ag_none'))}</div>`;
      const warn = st.failed ? `<div class="card ag-warn" role="alert"><span>${esc(t('ag_load_failed'))}</span><button class="btn sm" data-act="retry" type="button">${esc(t('ag_retry'))}</button></div>` : '';
      const all = tpls.map((x) => ({ g: x.group, html: tplCard(x) })).concat(st.items.map((x) => ({ g: x.group, html: cCard(x) })));
      return warn + GROUPS.map((g) => ({ g, list: all.filter((x) => x.g === g) })).filter((x) => x.list.length).map((x) => `<section class="wm-section"><h2 class="wm-h">${esc(t('ag_g_' + x.g))} <span class="small muted">${x.list.length}</span></h2><div class="wm-grid">${x.list.map((y) => y.html).join('')}</div></section>`).join('') + (st.truncated ? `<p class="small muted">${esc(t('ag_truncated'))}</p>` : '');
    };
    let seq = 0;
    const draw = () => { document.getElementById('agBody').innerHTML = body(); };
    const load = async () => {
      const my = ++seq; st.loading = true; st.failed = false; draw();
      const qs = new URLSearchParams(); if (st.q.trim()) qs.set('q', st.q.trim()); if (st.group) qs.set('group', st.group); if (st.min) qs.set('min_rating', String(st.min)); qs.set('sort', st.sort); if (st.source === 'added' || st.source === 'mine') qs.set('source', st.source);
      try { const r = ov.available ? await api('GET', '/api/agents/market?' + qs) : { agents: [], truncated: false }; if (my !== seq) return; st.items = st.source === 'community' ? r.agents.filter((a) => !a.mine) : r.agents; st.truncated = r.truncated; } catch (e) { if (my !== seq) return; st.items = []; st.failed = true; PM.toast(e.message, 'err'); }
      st.loading = false; draw();
    };
    const drawFilters = () => { const box = document.getElementById('agFilters'); box.innerHTML = filters();
      let timer = 0; box.querySelector('#agQ').oninput = (e) => { st.q = e.target.value; clearTimeout(timer); timer = setTimeout(load, 250); };
      box.querySelector('#agSource').onchange = (e) => { st.source = e.target.value; load(); }; box.querySelector('#agSort').onchange = (e) => { st.sort = e.target.value; load(); }; box.querySelector('#agMin').onchange = (e) => { st.min = Number(e.target.value); load(); };
      box.querySelectorAll('[data-g]').forEach((b) => { b.onclick = () => { st.group = b.dataset.g; drawFilters(); load(); }; }); };
    drawFilters();
    document.getElementById('agBody').addEventListener('click', async (ev) => {
      const b = ev.target.closest('[data-act]'); if (!b) return;
      if (b.dataset.act === 'retry') return load();
      const card = b.closest('.wm-card'), id = Number(card.dataset.id), act = b.dataset.act;
      try {
        if (act === 'copy') { const tp = ov.templates.find((x) => x.key === card.dataset.tpl); return builder({ template: tp, ceiling, onDone: () => { location.hash = '#/agents'; } }); }
        if (act === 'preview') { const tp = ov.templates.find((x) => x.key === card.dataset.tpl); return previewDialog(tp, () => builder({ template: tp, ceiling, onDone: () => { location.hash = '#/agents'; } })); }
        if (act === 'details') return detailDialog(id, load);
        if (act === 'rate') return detailDialog(id, load, { rate: true });
        if (act === 'install') { await PM.busy(b, () => api('POST', `/api/agents/${id}/install`, {})); PM.toast(t('ag_added_ok'), 'ok'); mineIds.add(id); return load(); }
        if (act === 'uninstall') { await PM.busy(b, () => api('DELETE', `/api/agents/${id}/install`)); PM.toast(t('ag_removed_ok'), 'ok'); return load(); }
      } catch (e) { PM.toast(e.message, 'err'); }
    });
    await load();
  }

  // ---------- organization rules, for an Admin or PMO Director ----------
  async function orgDialog(su, onDone) {
    let list; try { list = (await api('GET', '/api/agents/org')).orgs; } catch (e) { PM.toast(e.message, 'err'); return; }
    // every place the person may set rules for: their organization as a whole, and portfolios or programs they manage
    const targets = [];
    for (const o of list) {
      if (o.can_manage) targets.push({ key: `${o.id}:`, ws: o.id, node: null, label: list.length > 1 ? `${o.name}: ${t('ag_org_whole')}` : t('ag_org_whole'), rules: o.rules });
      for (const n of o.nodes || []) if (n.can_manage) targets.push({ key: `${o.id}:${n.id}`, ws: o.id, node: n.id, label: `${list.length > 1 ? o.name + ': ' : ''}${t('ag_org_kind_' + n.kind)} ${n.name}`, rules: n.rules });
    }
    if (!targets.length) return;
    const lvOpts = (cur, a) => su.levels.map((lv) => `<option value="${lv}" ${cur === lv ? 'selected' : ''} ${lv === 'act' && su.never_act.includes(a) ? 'disabled' : ''}>${esc(t('ag_lv_' + lv))}</option>`).join('');
    const m = PM.modal({ title: t('ag_org_title'), size: 'md', footer: `<button class="btn ghost" id="orgClear" type="button">${esc(t('ag_org_clear'))}</button><button class="btn" data-close type="button">${esc(t('ag_cancel'))}</button><button class="btn primary" id="orgSave" type="button">${esc(t('ag_su_save'))}</button>`, body: '<div id="orgBody"></div>' });
    let cur = targets[0];
    const draw = () => {
      const r = (cur.rules || { rules: { kill_switch: false, ceiling: 'auto', daily_runs: 100 }, matrix: Object.fromEntries(su.actions.map((a) => [a, su.never_act.includes(a) ? 'never' : 'act'])) });
      m.$('#orgBody').innerHTML = `<p class="muted">${esc(t('ag_org_sub'))}</p>
        ${targets.length > 1 ? `<label class="ag-l">${esc(t('ag_org_scope'))}<select id="orgWs">${targets.map((x) => `<option value="${x.key}" ${x.key === cur.key ? 'selected' : ''}>${esc(x.label)}</option>`).join('')}</select></label>` : ''}
        <div class="ag-rule"><div class="grow"><b>${esc(t('ag_su_kill'))}</b></div><button type="button" id="orgKill" class="tgl ${r.rules.kill_switch ? 'on' : ''}" role="switch" aria-checked="${r.rules.kill_switch}" aria-label="${esc(t('ag_su_kill'))}"><i></i></button></div>
        <div class="ag-rule"><div class="grow"><b>${esc(t('ag_su_ceiling'))}</b></div><select id="orgCeil" aria-label="${esc(t('ag_su_ceiling'))}">${MODES.map((x) => `<option value="${x}" ${r.rules.ceiling === x ? 'selected' : ''}>${esc(t('ag_mode_' + x))}</option>`).join('')}</select></div>
        <div class="ag-rule"><div class="grow"><b>${esc(t('ag_su_runs'))}</b></div><input id="orgRuns" type="number" min="1" max="100" step="1" value="${r.rules.daily_runs}" class="ag-num" aria-label="${esc(t('ag_su_runs'))}"></div>
        ${su.actions.map((a) => `<div class="ag-rule"><div class="grow"><b>${esc(t('ag_act_' + a))}</b></div><select data-org-act="${a}" aria-label="${esc(t('ag_act_' + a))}">${lvOpts(r.matrix[a], a)}</select></div>`).join('')}`;
      const ws = m.$('#orgWs'); if (ws) ws.onchange = () => { cur = targets.find((x) => x.key === ws.value); draw(); };
      m.$('#orgKill').onclick = (e) => { const on = !e.currentTarget.classList.contains('on'); e.currentTarget.classList.toggle('on', on); e.currentTarget.setAttribute('aria-checked', String(on)); };
    };
    draw();
    m.$('#orgSave').onclick = () => PM.busy(m.$('#orgSave'), async () => {
      const matrix = {}; m.$$('[data-org-act]').forEach((s) => { matrix[s.dataset.orgAct] = s.value; });
      try { await api('PUT', '/api/agents/org', { workspace_id: cur.ws, node_id: cur.node, rules: { kill_switch: m.$('#orgKill').classList.contains('on'), ceiling: m.$('#orgCeil').value, daily_runs: Number(m.$('#orgRuns').value) }, matrix }); m.close(); PM.toast(t('ag_org_saved'), 'ok'); onDone(); } catch (e) { PM.toast(e.message, 'err'); }
    });
    m.$('#orgClear').onclick = () => PM.busy(m.$('#orgClear'), async () => { try { await api('PUT', '/api/agents/org', { workspace_id: cur.ws, node_id: cur.node, clear: true }); m.close(); PM.toast(t('ag_org_cleared'), 'ok'); onDone(); } catch (e) { PM.toast(e.message, 'err'); } });
  }

  // ---------- setup: rules and the permission matrix ----------
  async function setupTab() {
    const [ov] = await Promise.all([api('GET', '/api/agents')]);
    let su = ov.setup;
    const draw = () => {
      const r = su.rules, auto = r.ceiling === 'auto';
      const row = (a) => {
        const locked = su.never_act.includes(a);
        return `<tr><th scope="row">${esc(t('ag_act_' + a))}</th>${su.levels.map((lv) => { const off = (lv === 'act' && (locked || !auto)) || (r.ceiling === 'notify' && lv === 'ask'); return `<td><label class="ag-radio ${off ? 'off' : ''}" ${off && lv === 'act' ? `data-tip="${esc(t(locked ? 'ag_mx_locked' : 'ag_mx_needs_auto'))}"` : ''}><input type="radio" name="mx_${a}" value="${lv}" ${su.matrix[a] === lv ? 'checked' : ''} ${off ? 'disabled' : ''} aria-label="${esc(t('ag_act_' + a) + ': ' + t('ag_lv_' + lv))}"></label></td>`; }).join('')}</tr>`;
      };
      const eff = su.effective.rules;
      const orgCard = su.limited_by.length || su.org_manage.length ? `<div class="card ag-su"><h2>${esc(t('ag_org_title'))}</h2>${su.limited_by.length ? `<p class="muted">${esc(t('ag_org_by', { names: su.limited_by.join(', ') }))}</p><p>${esc(eff.kill_switch ? t('ag_org_off') : t('ag_org_now', { mode: t('ag_mode_' + eff.ceiling), runs: eff.daily_runs }))}</p>` : ''}${su.org_manage.length ? `<p class="small muted">${esc(t('ag_org_manage', { name: su.org_manage.map((o) => o.name).join(', ') }))}</p><div class="row"><button class="btn" id="orgSet" type="button">${icon('lock')}${esc(t('ag_org_set'))}</button></div>` : ''}</div>` : '';
      $c().innerHTML = `<div class="page ag-page">${head('setup', ov.custom.length)}${orgCard}
        <div class="card ag-su"><h2>${esc(t('ag_su_title'))}</h2><p class="muted">${esc(t('ag_su_sub'))}</p>
          <div class="ag-rule"><div class="grow"><b>${esc(t('ag_su_kill'))}</b><div class="small muted">${esc(t('ag_su_kill_d'))}</div></div><button type="button" id="suKill" class="tgl ${r.kill_switch ? 'on' : ''}" role="switch" aria-checked="${r.kill_switch}" aria-label="${esc(t('ag_su_kill'))}"><i></i></button></div>
          <div class="ag-rule"><div class="grow"><b>${esc(t('ag_su_ceiling'))}</b></div><select id="suCeil" aria-label="${esc(t('ag_su_ceiling'))}">${MODES.map((m) => `<option value="${m}" ${r.ceiling === m ? 'selected' : ''}>${esc(t('ag_mode_' + m))}: ${esc(t('ag_mode_' + m + '_d'))}</option>`).join('')}</select></div>
          <div class="ag-rule"><div class="grow"><b>${esc(t('ag_su_runs'))}</b></div><input id="suRuns" type="number" min="1" max="100" step="1" value="${r.daily_runs}" aria-label="${esc(t('ag_su_runs'))}" class="ag-num"></div></div>
        <div class="card ag-su"><h2>${esc(t('ag_mx_title'))}</h2><p class="muted">${esc(t('ag_mx_sub'))}</p><p class="small muted">${esc(t('ag_mx_later'))}</p>
          <div class="table-wrap"><table class="ag-mx"><thead><tr><th scope="col">${esc(t('ag_mx_action'))}</th>${su.levels.map((lv) => `<th scope="col">${esc(t('ag_lv_' + lv))}</th>`).join('')}</tr></thead><tbody>${su.actions.map(row).join('')}</tbody></table></div>
          <div class="row ag-su-acts"><button class="btn primary" id="suSave" type="button">${esc(t('ag_su_save'))}</button><button class="btn" id="suReset" type="button">${esc(t('ag_su_reset'))}</button></div></div></div>`;
      const read = () => { const rules = { kill_switch: document.getElementById('suKill').classList.contains('on'), ceiling: document.getElementById('suCeil').value, daily_runs: Number(document.getElementById('suRuns').value) }; const matrix = {}; su.actions.forEach((a) => { const c = document.querySelector(`input[name=mx_${a}]:checked`); if (c) matrix[a] = c.value; }); return { rules, matrix }; };
      const os = document.getElementById('orgSet'); if (os) os.onclick = () => orgDialog(su, () => api('GET', '/api/agents/setup').then((x) => { su = x.setup; draw(); }));
      document.getElementById('suKill').onclick = (e) => { const on = !e.currentTarget.classList.contains('on'); e.currentTarget.classList.toggle('on', on); e.currentTarget.setAttribute('aria-checked', String(on)); };
      document.getElementById('suCeil').onchange = () => { const x = read(); su = { ...su, rules: x.rules, matrix: x.matrix }; fixMatrix(); draw(); };
      const fixMatrix = () => { su.actions.forEach((a) => { if (su.matrix[a] === 'act' && (su.never_act.includes(a) || su.rules.ceiling !== 'auto')) su.matrix[a] = 'ask'; if (su.rules.ceiling === 'notify' && su.matrix[a] === 'ask') su.matrix[a] = 'never'; }); };
      document.getElementById('suSave').onclick = () => PM.busy(document.getElementById('suSave'), async () => { try { const r2 = await api('PUT', '/api/agents/setup', read()); su = r2.setup; PM.toast(t('ag_su_saved'), 'ok'); draw(); } catch (e) { PM.toast(e.message, 'err'); } });
      document.getElementById('suReset').onclick = () => PM.busy(document.getElementById('suReset'), async () => { try { const r2 = await api('PUT', '/api/agents/setup', { rules: {}, matrix: {} }); su = r2.setup; PM.toast(t('ag_su_saved'), 'ok'); draw(); } catch (e) { PM.toast(e.message, 'err'); } });
    };
    draw();
  }

  PM.views.agents = async function (key) {
    PM.shell('agents', '');
    try {
      if (key && BUILTIN_KEYS.includes(key)) await builtinDetail(key);
      else if (key === 'market') await marketTab();
      else if (key === 'setup') await setupTab();
      else await mineTab();
    } catch (e) { $c().innerHTML = `<div class="page"><div class="card empty">${esc(e.message || t('ag_failed'))}</div></div>`; }
  };
})();
