/* Overview, Inbox, Documents, Reports and Settings tabs. */
(function () {
  const PM = window.PM;
  const { esc, t, icon, money, $, $$, api, toast, modal, confirmDlg, busy, dropzone, state: S } = PM;
  const stale = (tk) => PM.stale(tk);
  const stateChip = (s) => `<span class="chip ${['closed', 'paid', 'mitigated', 'transferred'].includes(s) ? 'green' : ['invoiced'].includes(s) ? 'blue' : ''}">${t('state_' + s)}</span>`;
  const when = (ts) => esc(String(ts || '').replace('T', ' ').slice(0, 16));

  // ================= Overview =================
  PM.views.tab_overview = async function (root, p, q, token) {
    const [items, sched, audit] = await Promise.all([api('GET', `/api/projects/${p.id}/items`), api('GET', `/api/projects/${p.id}/schedule`), api('GET', `/api/projects/${p.id}/audit`)]);
    if (stale(token)) return;
    const live = items.items.filter((i) => i.status !== 'ignored');
    const del = live.filter((i) => i.kind === 'deliverable');
    const ms = live.filter((i) => i.kind === 'milestone');
    const risks = live.filter((i) => i.kind === 'risk' && i.state !== 'closed' && i.state !== 'transferred');
    const st = p.stats;
    const closed = del.filter((d) => d.state === 'closed').length;
    const phases = sched.tasks.filter((x) => !x.parent_id).slice(0, 10);
    const sev = (r) => ({ High: 3, Medium: 2, Low: 1 }[r.data.probability] || 2) * ({ High: 3, Medium: 2, Low: 1 }[r.data.impact] || 2);
    const topRisks = [...risks].sort((a, b) => sev(b) - sev(a)).slice(0, 5);
    const paid = ms.filter((m) => m.state === 'paid').length, inv = ms.filter((m) => m.state === 'invoiced').length;
    const amt = (m) => m.data.amount ?? (m.data.percent != null && p.value ? Math.round((p.value * m.data.percent) / 100) : 0);
    const paidSum = ms.filter((m) => m.state === 'paid').reduce((a, m) => a + amt(m), 0);
    const kpi = (v, l, sub = '') => `<div class="card kpi"><div class="v">${v}</div><div class="l">${l}</div>${sub ? `<div class="small muted">${sub}</div>` : ''}</div>`;
    const late = st.forecast_end && p.end_date && st.forecast_end > p.end_date;
    root.innerHTML = `<div class="page">
      ${st.pendingItems ? `<div class="banner mb">${icon('spark')}<div class="grow"><b>${t('items_waiting', { n: st.pendingItems })}</b></div><a class="btn primary" href="#/p/${p.id}/review">${t('review_now')}</a></div>` : ''}
      ${st.pendingInbox ? `<div class="banner mb">${icon('inbox')}<div class="grow"><b>${t('updates_waiting', { n: st.pendingInbox })}</b></div><a class="btn primary" href="#/p/${p.id}/inbox">${t('review_now')}</a></div>` : ''}
      <div class="grid g4">${kpi(`${st.progress}%`, t('progress'), st.planned != null ? `${t('planned')} ${st.planned}%` : t('no_baseline'))}${kpi(st.spi != null ? st.spi.toFixed(2) : '-', t('spi'), st.spi == null ? t('set_baseline_hint') : st.spi >= 0.95 ? t('on_track') : t('behind_plan'))}
        ${kpi(`<span style="font-size:var(--fs-title)">${st.forecast_end || '-'}</span>`, t('forecast_end'), p.end_date ? `${t('contract_end')} ${p.end_date}${late ? ` · <span style="color:var(--danger)">${t('later_than_contract')}</span>` : ''}` : '')}${kpi(st.overdue, t('overdue'), `${st.tasks} ${t('tasks')}`)}</div>
      <div class="grid g-main mt"><div class="col gap-lg">
        <div class="card"><div class="card-head"><h3>${t('phases')}</h3><a class="small" href="#/p/${p.id}/schedule">${t('open_schedule')}</a></div>${phases.length ? phases.map((x) => `<div style="margin-bottom:12px"><div class="row small"><span class="grow" style="font-weight:var(--fw)">${esc(x.name)}</span><span class="muted">${x.start} to ${x.finish}</span><span style="width:40px;text-align:end">${x.progress}%</span></div><div class="progress ${x.progress >= 100 ? 'green' : ''}"><i style="width:${x.progress}%"></i></div></div>`).join('') : `<div class="empty small">${t('no_tasks')}</div>`}</div>
        <div class="card"><div class="card-head"><h3>${t('deliverables')}</h3><span class="chip ${closed === del.length && del.length ? 'green' : ''}">${closed} / ${del.length}</span></div>${del.length ? `<div class="table-wrap"><table class="t"><tbody>${del.map((d) => `<tr><td><b>${esc(d.title)}</b>${d.evidence_name ? `<div class="small muted">${icon('file')} ${esc(d.evidence_name)}</div>` : ''}</td><td class="nowrap">${d.data.due_date || ''}</td><td>${stateChip(d.state)}</td></tr>`).join('')}</tbody></table></div>` : `<div class="empty small">${t('nothing_here')}</div>`}</div>
        <div class="card"><div class="card-head"><h3>${t('payment_milestones')}</h3><span class="chip">${paid} ${t('state_paid')} · ${inv} ${t('state_invoiced')} · ${ms.length} ${t('total')}</span></div>${ms.length ? `<div class="table-wrap"><table class="t"><tbody>${ms.map((m) => `<tr><td><b>${esc(m.title)}</b></td><td>${m.data.percent != null ? m.data.percent + '%' : ''}</td><td class="nowrap">${amt(m) ? money(amt(m), p.currency) : ''}</td><td class="nowrap">${m.data.due_date || ''}</td><td>${stateChip(m.state)}</td></tr>`).join('')}</tbody></table></div><div class="small muted mt">${t('paid_so_far')}: <b>${money(paidSum, p.currency)}</b> ${p.value ? `${t('of')} ${money(p.value, p.currency)}` : ''}</div>` : `<div class="empty small">${t('nothing_here')}</div>`}</div></div>
      <div class="col gap-lg"><div class="card"><div class="card-head"><h3>${t('top_risks')}</h3><a class="small" href="#/p/${p.id}/review?kind=risk">${t('all')}</a></div>${topRisks.length ? topRisks.map((r) => `<div class="list-item"><div class="grow"><div style="font-weight:var(--fw)">${esc(r.title)}</div>${r.data.mitigation ? `<div class="small muted">${esc(r.data.mitigation)}</div>` : ''}</div><span class="chip ${sev(r) >= 6 ? 'red' : 'amber'}">${t('lv_' + (r.data.probability || 'Medium'))}</span></div>`).join('') : `<div class="empty small">${t('nothing_here')}</div>`}</div>
        <div class="card"><div class="card-head"><h3>${t('recent_activity')}</h3></div>${audit.audit.slice(0, 10).map((a) => `<div class="list-item"><div class="grow"><div class="small">${esc(a.detail.summary || a.action)}</div><div class="small faint">${esc(a.actor)} · ${when(a.ts)}</div></div></div>`).join('') || `<div class="empty small">${t('nothing_here')}</div>`}</div></div></div></div>`;
  };

  // ================= Updates (inbox) =================
  // Messages and documents become suggested changes. The PM reviews each one and applies, edits or dismisses it.
  PM.views.tab_inbox = async function (root, p, q, token) {
    let rows;
    let filter = 'pending', src = 'all', view = 'updates', sh = { last: null, history: [], schedule: { mode: 'off', time: '08:00' }, next: null };
    const loadSync = async () => { try { sh = await api('GET', `/api/projects/${p.id}/sync-history`); } catch (e) { /* keep the last view */ } };
    rows = (await Promise.all([api('GET', `/api/projects/${p.id}/inbox`), loadSync()]))[0].inbox;
    const fdt = (iso) => { const d = new Date(iso); return isNaN(d) ? '' : d.toLocaleString(S.lang === 'ar' ? 'ar-AE' : 'en-US', { dateStyle: 'medium', timeStyle: 'short' }); };
    const schedLabel = (s) => (s.mode === 'off' ? t('sh_f_off') : t('sh_s_' + s.mode, { time: s.time }));
    const SRC ={ teams: 'chat', email: 'mail', jira: 'jira', upload: 'file', manual: 'edit', meeting: 'mic', agent: 'agent' };
    const FIL = { pending: ['pending'], applied: ['applied', 'auto_applied'], other: ['dismissed', 'undone', 'no_action'] };
    const ACT = { update_task: 'cal', close_deliverable: 'check', milestone_invoiced: 'coin', milestone_paid: 'coin', flag_issue: 'alert', create_item: 'list', create_task: 'plus' };
    let guide = true; try { guide = localStorage.getItem('pm_upd_guide') !== 'off'; } catch (e) { /* storage blocked */ }
    const reload = async () => { const [r, , pr] = await Promise.all([api('GET', `/api/projects/${p.id}/inbox`), loadSync(), api('GET', `/api/projects/${p.id}`)]); rows = r.inbox; S.project = pr.project; draw(); };
    const level = (c) => (c == null ? null : c >= 0.8 ? 'hi' : c >= 0.65 ? 'mid' : 'lo');
    const conf = (c) => (c == null ? '' : `<span class="conf ${level(c)}" data-tip="${esc(t('upd_conf_tip', { n: Math.round(c * 100) }))}">${t('upd_conf_' + level(c))} ${Math.round(c * 100)}%</span>`);
    const completes = (r) => !!(r.action && r.action.type === 'update_task' && r.action.progress >= 100);
    const safe = (r) => r.status === 'pending' && r.action && (r.confidence || 0) >= 0.8 && !completes(r) && r.action.type !== 'flag_issue';
    const srcLabel = (k) => t('src_' + k) === 'src_' + k ? k : t('src_' + k);

    function card(r) {
      const done = r.status === 'applied' || r.status === 'auto_applied', pend = r.status === 'pending', a = r.action || {};
      const text = (r.body || '').replace(/\s+/g, ' ').trim(), long = text.length > 220;
      const pm = /(\d+)% to (\d+)%/.exec((done ? a.summary : r.summary) || '');
      const bar = pm && a.type === 'update_task' ? `<div class="upd-bar"><span class="small muted">${pm[1]}%</span><div class="progress"><i style="width:${pm[2]}%"></i></div><b class="small">${pm[2]}%</b></div>` : '';
      const kind = a.type && t('upd_type_' + a.type) !== 'upd_type_' + a.type ? t('upd_type_' + a.type) : t('upd_type_note');
      const none = r.status === 'no_action' || r.status === 'unassigned' || !r.action;
      return `<article class="upd ${r.status}" data-id="${r.id}">
        <header class="upd-h"><span class="upd-src s-${esc(r.source)}">${icon(SRC[r.source] || 'mail')}</span><div class="grow"><b>${esc(srcLabel(r.source))}</b>${r.resource || r.sender ? ` <span class="muted">${t('upd_from')} ${esc(r.resource || r.sender)}</span>` : ''}${r.doc_name ? ` <span class="chip gray">${icon('file')}${esc(r.doc_name)}</span>` : ''}</div><span class="small muted nowrap">${when(r.created_at)}</span></header>
        <blockquote class="upd-msg ${long ? 'clamp' : ''}">${r.subject ? `<b>${esc(r.subject)}</b> ` : ''}${esc(text)}</blockquote>${long ? `<button type="button" class="upd-more" data-more="${r.id}">${t('upd_more')}</button>` : ''}
        <div class="upd-act ${none ? 'none' : done ? 'done' : ''}"><span class="upd-ic">${icon(none ? 'check' : ACT[a.type] || 'spark')}</span><div class="grow"><div class="small muted">${none ? t('upd_no_change') : done ? t('upd_applied_what') : t('upd_will')}</div><div><b>${esc(none ? r.summary || t('upd_nothing') : done ? a.summary || r.summary : r.summary || kind)}</b></div>${bar}</div>${pend ? conf(r.confidence) : `<span class="chip ${done ? 'green' : 'gray'}">${t('inb_' + r.status)}</span>`}</div>
        <footer class="upd-f">${pend && r.action ? `<button class="btn good" data-apply="${r.id}">${icon('check')}${t('upd_apply')}</button>${a.type === 'update_task' && a.progress != null ? `<button class="btn" data-edit="${r.id}">${icon('edit')}${t('edit')}</button>` : ''}` : ''}${pend ? `<button class="btn ghost" data-dismiss="${r.id}">${t('upd_dismiss')}</button>` : ''}${done ? `<button class="btn" data-undo="${r.id}">${icon('undo')}${t('undo')}</button>` : ''}${r.status === 'dismissed' || r.status === 'undone' ? `<button class="btn" data-restore="${r.id}">${t('upd_restore')}</button>` : ''}${a.task_id ? `<a class="upd-link" href="#/p/${p.id}/schedule">${t('upd_open_schedule')}</a>` : ''}${pend && completes(r) ? `<span class="small muted grow" style="text-align:end">${icon('alert')} ${t('upd_review_first')}</span>` : ''}</footer></article>`;
    }

    function draw() {
      if (stale(token)) return;
      const st = S.status || {};
      const inStatus = (k) => rows.filter((r) => FIL[k].includes(r.status));
      const bySrc = rows.filter((r) => !FIL[filter] || FIL[filter].includes(r.status));
      const list = bySrc.filter((r) => src === 'all' || r.source === src);
      const srcs = [...new Set(rows.map((r) => r.source))];
      const safeN = rows.filter(safe).length;
      const stat = (k, label, hint, ic2) => `<button type="button" class="upd-stat ${filter === k ? 'on' : ''} ${k}" data-f="${k}"><span class="upd-stat-ic">${icon(ic2)}</span><span class="grow"><b>${inStatus(k).length}</b><span>${t(label)}</span></span></button>`;
      const conn = (name, ic2, on, kind) => `<div class="upd-conn ${on ? 'on' : ''}"><span class="upd-conn-ic">${icon(ic2)}</span><div class="upd-conn-t"><b>${name}</b><span class="chip ${on ? 'green' : 'gray'}">${on ? t('connected') : t('sh_not_conn')}</span></div>${on ? '' : `<button type="button" class="btn sm" data-conn="${kind}">${t('upd_connect')}</button>`}</div>`;
      const lastE = sh.history[0], NAMES = { outlook: 'Outlook', jira: 'Jira' };
      const syncBar = `<section class="upd-sync" aria-label="${esc(t('sh_last'))}"><div class="upd-sync-top"><span class="upd-sync-ic">${icon('clock')}</span><div class="upd-sync-txt"><div class="upd-sync-last"><span class="muted">${t('sh_last')}</span> ${lastE ? `<b>${esc(fdt(lastE.at))}</b><span class="chip ${lastE.ok ? 'green' : 'amber'}">${t(lastE.ok ? 'sh_ok' : 'sh_failed')}</span>` : `<b>${t('sh_never')}</b>`}</div><div class="small muted">${sh.next ? `${t('sh_next')} <b>${esc(fdt(sh.next))}</b>` : t('sh_auto_off')}</div></div><button type="button" class="btn upd-sched-btn" data-sched data-tip="${esc(t('sh_sched_tip'))}">${icon('cal')}<span>${t('sh_auto')}: <b>${esc(schedLabel(sh.schedule))}</b></span></button></div><div class="upd-conns">${conn('Teams', 'chat', st.graph, 'outlook')}${conn('Outlook', 'mail', st.graph, 'outlook')}${conn('Jira', 'jira', st.jira, 'jira')}</div></section>`;
      const histRow = (h) => {
        const got = Object.entries(h.report || {}).filter(([, v]) => v > 0).map(([k, v]) => `${NAMES[k] || k} ${v}`).join(', ');
        const errs = Object.entries(h.errors || {});
        return `<article class="sh-row ${h.ok ? 'ok' : 'bad'}"><span class="sh-ic">${icon(h.ok ? 'check' : 'alert')}</span><div class="sh-body"><div class="sh-t"><b>${esc(fdt(h.at))}</b><span class="chip gray">${t('sh_trig_' + h.trigger)}</span></div><div class="small muted">${esc(got || t('sh_found_none'))}</div>${errs.map(([k, v]) => `<div class="small sh-err">${k === 'connect' ? '' : `<b>${esc(NAMES[k] || k)}</b>: `}${esc(v)}</div>`).join('')}</div><div class="sh-n"><b>${h.found || 0}</b><span class="small muted">${t('sh_new')}</span></div></article>`;
      };
      const hist = !sh.history.length
        ? `<div class="upd-empty small"><div class="upd-empty-ic">${icon('clock')}</div><h3>${t('sh_empty_t')}</h3><p class="muted">${t('sh_empty_b')}</p><button class="btn primary" data-sync>${icon('refresh')}${t('sync_now')}</button></div>`
        : `<p class="muted sh-lead">${t('sh_hist_lead')}</p><div class="sh-list">${sh.history.map(histRow).join('')}</div>`;
      const tabs = `<div class="seg upd-tabs" role="group" aria-label="${esc(t('tab_inbox'))}"><button type="button" class="${view === 'updates' ? 'on' : ''}" data-view="updates" aria-pressed="${view === 'updates'}">${icon('inbox')}${t('sh_tab_updates')}</button><button type="button" class="${view === 'history' ? 'on' : ''}" data-view="history" aria-pressed="${view === 'history'}">${icon('clock')}${t('sh_tab_history')}<span class="seg-n">${sh.history.length}</span></button></div>`;
      const empty = filter === 'pending' && !rows.length
        ? `<div class="upd-empty"><div class="upd-empty-ic">${icon('inbox')}</div><h3>${t('upd_empty_title')}</h3><p class="muted">${t('upd_empty_body')}</p><div class="row wrap" style="justify-content:center;gap:8px"><button class="btn primary" data-add>${icon('plus')}${t('upd_add')}</button><button class="btn" data-sync>${icon('refresh')}${t('sync_now')}</button></div></div>`
        : filter === 'pending' ? `<div class="upd-empty small"><div class="upd-empty-ic ok">${icon('check')}</div><h3>${t('upd_caught_up')}</h3><p class="muted">${t('upd_caught_body')}</p></div>` : `<div class="empty">${t('nothing_here')}</div>`;
      root.innerHTML = `<div class="page upd-page">
        <div class="upd-head"><div class="grow"><h2>${t('tab_inbox')}</h2><div class="muted">${t('upd_lead')}</div></div>
          <button class="btn" data-sync id="syncBtn">${icon('refresh')}${t('sync_now')}</button><button class="btn primary" data-add>${icon('plus')}${t('upd_add')}</button></div>
        ${tabs}
        ${syncBar}
        ${view === 'history' ? hist : `        ${guide ? `<div class="upd-guide" role="note"><ol><li><span>1</span><div><b>${t('upd_g1_t')}</b><div class="small muted">${t('upd_g1_b')}</div></div></li><li><span>2</span><div><b>${t('upd_g2_t')}</b><div class="small muted">${t('upd_g2_b')}</div></div></li><li><span>3</span><div><b>${t('upd_g3_t')}</b><div class="small muted">${t('upd_g3_b')}</div></div></li></ol><button type="button" class="btn ghost icon sm" data-hide-guide aria-label="${t('close')}" data-tip="${t('upd_hide_guide')}">${icon('x')}</button></div>` : ''}
        ${p.auto_apply ? `<div class="banner ok mb small">${icon('spark')}<div>${t('auto_on', { n: Math.round(p.auto_threshold * 100) })} <a href="#/p/${p.id}/settings">${t('change')}</a></div></div>` : ''}
        <div class="upd-stats">${stat('pending', 'upd_s_waiting', '', 'inbox')}${stat('applied', 'upd_s_applied', '', 'check')}${stat('other', 'upd_s_other', '', 'x')}</div>
        <div class="upd-bar2"><div class="upd-filter"><span class="small muted">${t('upd_source')}</span><div class="seg wrap" role="group" aria-label="${esc(t('upd_source'))}">${['all', ...srcs].map((k) => `<button type="button" class="${src === k ? 'on' : ''}" data-src="${k}" aria-pressed="${src === k}">${k === 'all' ? t('all') : esc(srcLabel(k))}<span class="seg-n">${k === 'all' ? bySrc.length : bySrc.filter((r) => r.source === k).length}</span></button>`).join('')}</div></div>
          ${filter === 'pending' && safeN ? `<button class="btn good" data-all>${icon('check')}${t('upd_apply_safe', { n: safeN })}</button>` : ''}</div>
        <div class="upd-list">${list.length ? list.map(card).join('') : empty}</div>`}
      </div>`;

      $$('[data-f]', root).forEach((c) => (c.onclick = () => { filter = c.dataset.f; src = 'all'; draw(); }));
      $$('[data-src]', root).forEach((c) => (c.onclick = () => { src = c.dataset.src; draw(); }));
      $$('[data-hide-guide]', root).forEach((c) => (c.onclick = () => { guide = false; try { localStorage.setItem('pm_upd_guide', 'off'); } catch (e) { /* ignore */ } draw(); }));
      $$('[data-more]', root).forEach((c) => (c.onclick = () => { const bq = c.previousElementSibling; const open = bq.classList.toggle('clamp') === false; c.textContent = t(open ? 'upd_less' : 'upd_more'); }));
      $$('[data-conn]', root).forEach((c) => (c.onclick = () => PM.connect.wizard(c.dataset.conn, async () => { try { S.status = (await api('GET', '/api/me')).status; } catch (e) { /* ignore */ } draw(); toast(t('upd_after_conn')); })));
      $$('[data-add]', root).forEach((c) => (c.onclick = addDialog));
      $$('[data-view]', root).forEach((c) => (c.onclick = () => { view = c.dataset.view; draw(); }));
      $$('[data-sched]', root).forEach((c) => (c.onclick = schedDialog));
      $$('[data-sync]', root).forEach((c) => (c.onclick = () => sync(c)));
      $$('[data-apply]', root).forEach((b) => (b.onclick = async () => {
        const r = rows.find((x) => x.id === Number(b.dataset.apply));
        await applyRow(r, null, b);
      }));
      $$('[data-dismiss]', root).forEach((b) => (b.onclick = async () => { await busy(b, () => api('POST', `/api/inbox/${b.dataset.dismiss}/dismiss`)); toast(t('upd_dismissed'), '', { label: t('undo'), fn: async () => { await api('POST', `/api/inbox/${b.dataset.dismiss}/restore`).catch(() => {}); reload(); } }); reload(); }));
      $$('[data-undo]', root).forEach((b) => (b.onclick = async () => { await busy(b, () => api('POST', `/api/inbox/${b.dataset.undo}/undo`)); toast(t('undone'), 'ok'); reload(); }));
      $$('[data-restore]', root).forEach((b) => (b.onclick = async () => { await busy(b, () => api('POST', `/api/inbox/${b.dataset.restore}/restore`)); filter = 'pending'; reload(); }));
      $$('[data-edit]', root).forEach((b) => (b.onclick = () => {
        const r = rows.find((x) => x.id === Number(b.dataset.edit));
        const m = modal({ title: t('edit_suggestion'), body: `<p class="muted" style="margin-top:0">${esc(r.summary)}</p><label class="f">${t('progress')} %<input type="number" id="ovProg" min="0" max="100" value="${r.action.progress}"></label>`, footer: `<button class="btn" data-close>${t('cancel')}</button><button class="btn primary" id="ovOk">${t('upd_apply')}</button>` });
        m.$('#ovOk').onclick = async () => { const v = Number(m.$('#ovProg').value); m.close(); await applyRow(r, { progress: v }, null); };
      }));
      const all = $('[data-all]', root);
      if (all) all.onclick = async () => {
        const todo = rows.filter(safe);
        if (!(await PM.confirmDlg({ title: t('upd_apply_safe', { n: todo.length }), message: t('upd_apply_safe_q', { n: todo.length }), ok: t('upd_apply') }))) return;
        let n = 0; await busy(all, async () => { for (const r of todo) { try { await api('POST', `/api/inbox/${r.id}/apply`, {}); n++; } catch (e) { /* skip */ } } });
        toast(t('upd_applied_n', { n }), 'ok'); reload();
      };
    }

    // applying a suggestion that finishes a task offers to close the deliverable and invoice the payment, like the schedule does
    async function applyRow(r, override, btn) {
      const a = { ...(r.action || {}), ...(override || {}) };
      let ops = [];
      if (a.type === 'update_task' && a.progress >= 100 && a.task_id) {
        ops = await PM.completion.flow(p.id, { [a.task_id]: { progress: a.progress } }, null, p.currency);
        if (ops === null) return;
      }
      const res = await busy(btn, () => api('POST', `/api/inbox/${r.id}/apply`, override ? { override } : {}));
      if (!res) return;
      if (ops.length) await PM.completion.commit(ops);
      toast(res.summary + (ops.length ? ` ${t('upd_and_linked')}` : ''), 'ok', { label: t('undo'), fn: async () => { await api('POST', `/api/inbox/${r.id}/undo`); if (ops.length) await PM.completion.revert(ops); reload(); } });
      reload();
    }

    function addDialog() {
      const m = modal({ title: t('upd_add_title'), size: 'lg', body: `<p class="muted" style="margin-top:0">${t('upd_add_intro')}</p>
        <div class="form-grid"><label class="f">${t('source')}<select id="msgSrc"><option value="teams">Teams</option><option value="email">Email</option><option value="jira">Jira</option><option value="manual">${t('other')}</option></select></label><label class="f">${t('from')}<input type="text" id="msgFrom" placeholder="${t('from_ph')}"></label>
        <label class="f full">${t('message')}<textarea id="msgBody" rows="6" placeholder="${esc(t('upd_add_ph'))}"></textarea></label></div>`,
        footer: `<button class="btn" data-close>${t('cancel')}</button><button class="btn primary" id="msgGo">${icon('spark')}${t('upd_analyze')}</button>` });
      setTimeout(() => m.$('#msgBody').focus(), 40);
      m.$('#msgGo').onclick = async () => {
        const body = m.$('#msgBody').value.trim();
        if (!body) { m.$('#msgBody').focus(); return; }
        const r = await busy(m.$('#msgGo'), () => api('POST', `/api/projects/${p.id}/messages`, { source: m.$('#msgSrc').value, sender: m.$('#msgFrom').value, body }));
        if (r) { m.close(); toast(t('msg_analyzed', { n: r.rows }), 'ok'); filter = 'pending'; src = 'all'; reload(); }
      };
    }

    // the automatic sync schedule, saved on the server so it keeps running when nobody has the page open
    function schedDialog() {
      const cur = sh.schedule || { mode: 'off', time: '08:00' }, st = S.status || {};
      const modes = ['off', 'hourly', 'every4h', 'daily', 'weekdays'];
      const m = modal({ title: t('sh_sched_title'), body: `<p class="muted" style="margin-top:0">${t('sh_sched_lead')}</p>
        ${!st.graph && !st.jira ? `<div class="banner mb small">${icon('alert')}<div>${t('sh_need_conn')}</div></div>` : ''}
        <div class="sh-modes" role="radiogroup" aria-label="${esc(t('sh_freq'))}">${modes.map((k) => `<label class="sh-mode ${cur.mode === k ? 'on' : ''}"><input type="radio" name="shMode" value="${k}" ${cur.mode === k ? 'checked' : ''}><span>${t('sh_f_' + k)}</span></label>`).join('')}</div>
        <label class="f sh-time" id="shTimeRow">${t('sh_time')}<input type="time" id="shTime" value="${esc(cur.time || '08:00')}"></label>`,
        footer: `<button class="btn" data-close>${t('cancel')}</button><button class="btn primary" id="shSave">${icon('check')}${t('sh_save')}</button>` });
      const mode = () => (m.$('input[name=shMode]:checked') || {}).value || 'off';
      const fit = () => { m.$('#shTimeRow').hidden = !['daily', 'weekdays'].includes(mode()); [...m.el.querySelectorAll('.sh-mode')].forEach((l) => l.classList.toggle('on', l.querySelector('input').checked)); };
      m.el.querySelectorAll('input[name=shMode]').forEach((i) => (i.onchange = fit)); fit();
      m.$('#shSave').onclick = async () => {
        const time = m.$('#shTime').value || '08:00';
        const r = await busy(m.$('#shSave'), () => api('PUT', `/api/projects/${p.id}/sync-schedule`, { mode: mode(), time, tzo: new Date().getTimezoneOffset() }));
        if (!r) return;
        sh = r; m.close(); toast(r.next ? t('sh_saved_on', { d: fdt(r.next) }) : t('sh_saved_off'), 'ok'); draw();
      };
    }

    async function sync(btn) {
      const r = await busy(btn, () => api('POST', `/api/projects/${p.id}/sync`, {}));
      if (!r) return;
      const NAMES = { outlook: 'Outlook', jira: 'Jira' };
      const got = Object.entries(r.report || {}).filter(([, v]) => v > 0).map(([k, v]) => `${NAMES[k] || k} ${v}`).join(', ');
      const errs = Object.entries(r.errors || {}).filter(([k]) => k !== 'connect');
      if (got) toast(t('sync_done', { d: got }), 'ok');
      else if (!errs.length && !r.needs_connection) toast(t('sync_none'));
      if (r.needs_connection) {
        const m = modal({ title: t('sync_now'), body: `<p>${t('sync_connect_p')}</p>`, footer: `<button class="btn" data-close>${t('close')}</button><button class="btn" id="syJira">${icon('jira')}${t('sync_connect_jira')}</button><button class="btn primary" id="syOut">${icon('mail')}${t('sync_connect_outlook')}</button>` });
        m.$('#syJira').onclick = () => { m.close(); PM.connect.wizard('jira', () => sync(btn)); };
        m.$('#syOut').onclick = () => { m.close(); PM.connect.wizard('outlook', () => sync(btn)); };
      } else if (errs.length) {
        modal({ title: t('sync_now'), body: `<p>${t('sync_help')}</p><ul class="cw-list">${errs.map(([k, v]) => `<li><b>${esc(NAMES[k] || k)}</b>: ${esc(v)}</li>`).join('')}</ul>`, footer: `<button class="btn primary" data-close>${t('close')}</button>` });
      }
      reload();
    }
    draw();
  };

  // ================= Documents =================
  PM.views.tab_documents = async function (root, p, q, token) {
    let files = [];
    let purpose = 'auto';
    let docs = (await api('GET', `/api/projects/${p.id}/documents`)).documents;
    const delivs = (await api('GET', `/api/projects/${p.id}/items?kind=deliverable`)).items.filter((i) => i.status !== 'ignored');
    const reload = async () => { docs = (await api('GET', `/api/projects/${p.id}/documents`)).documents; draw(); };
    function draw() {
      if (stale(token)) return;
      root.innerHTML = `<div class="page"><div class="grid g-main"><div class="card"><div class="card-head"><h3>${t('project_documents')}</h3><button class="btn sm" id="reAn">${icon('refresh')}${t('reanalyze')}</button></div>
        ${docs.length ? `<div class="table-wrap"><table class="t"><thead><tr><th>${t('col_name')}</th><th>${t('type')}</th><th>${t('uploaded')}</th><th></th></tr></thead><tbody>${docs.map((d) => `<tr><td><b>${esc(d.filename)}</b>${d.summary && !/^Rule based/.test(d.summary) ? `<div class="small muted">${esc(d.summary)}</div>` : ''}</td><td><span class="chip blue">${t('dk_' + d.kind)}</span></td><td class="small muted nowrap">${when(d.created_at)}<br>${esc(d.uploaded_by || '')}</td>
          <td class="nowrap right"><button class="btn sm icon" data-dl="${d.id}" data-name="${esc(d.filename)}" title="${t('download')}">${icon('dl')}</button> <select data-link="${d.id}" style="width:150px;padding:4px 6px;display:inline-block" title="${t('link_evidence')}"><option value="">${t('link_evidence')}</option>${delivs.filter((x) => x.state !== 'closed').map((x) => `<option value="${x.id}">${esc(x.title)}</option>`).join('')}</select> <button class="btn sm icon ghost" data-del="${d.id}" title="${t('delete')}">${icon('trash')}</button></td></tr>`).join('')}</tbody></table></div>` : `<div class="empty">${t('no_docs')}</div>`}</div>
        <div class="card"><div class="card-head"><h3>${t('upload_docs')}</h3></div><label class="f" style="margin-bottom:12px">${t('upload_purpose')}<select id="purpose"><option value="auto">${t('purpose_auto')}</option><option value="source">${t('purpose_source')}</option><option value="progress">${t('purpose_progress')}</option></select></label><div id="dz"></div><div class="filelist" id="fl"></div>
        <button class="btn primary mt" id="upGo" style="width:100%;justify-content:center" ${files.length ? '' : 'disabled'}>${icon('upload')}${t('upload_analyze')}</button><div class="small muted mt">${t('upload_help')}</div></div></div></div>`;
      $('#purpose', root).value = purpose;
      $('#purpose', root).onchange = (e) => (purpose = e.target.value);
      dropzone($('#dz', root), { accept: '.pdf,.docx,.pptx,.xlsx,.xls,.csv,.txt,.md,.png,.jpg,.jpeg,.webp,.gif,.xml,.mpp', onFiles: (f) => { files = files.concat(f); list(); } });
      const list = () => { $('#fl', root).innerHTML = files.map((f, i) => `<div class="fi">${icon('file')}<span class="grow">${esc(f.name)}</span><button class="btn ghost icon sm" data-rm="${i}">${icon('x')}</button></div>`).join(''); $('#upGo', root).disabled = !files.length; $$('[data-rm]', root).forEach((b) => (b.onclick = () => { files.splice(Number(b.dataset.rm), 1); list(); })); };
      list();
      $('#upGo', root).onclick = async () => {
        const fd = new FormData(); fd.append('purpose', purpose); files.forEach((f) => fd.append('files', f));
        const r = await busy($('#upGo', root), () => api('POST', `/api/projects/${p.id}/documents`, fd));
        if (!r) return;
        files = [];
        const prog = r.results.filter((x) => x.handled === 'progress');
        const failed = r.results.filter((x) => x.handled === 'failed');
        if (failed.length) toast(failed.map((x) => `${x.filename}: ${x.error}`).join(' '), 'err');
        if (failed.length === r.results.length) { reload(); return; }
        if (!failed.length) toast(prog.length ? t('upload_done_progress', { n: prog.reduce((a, x) => a + x.suggestions, 0) }) : t('upload_done_source'), 'ok');
        if (prog.length) location.hash = `#/p/${p.id}/inbox`; else location.hash = `#/p/${p.id}/review`;
      };
      $('#reAn', root).onclick = async () => { const r = await busy($('#reAn', root), () => api('POST', `/api/projects/${p.id}/analyze`)); if (r) { toast(t('reanalyzed'), 'ok'); location.hash = `#/p/${p.id}/review`; } };
      $$('[data-dl]', root).forEach((b) => (b.onclick = () => PM.download(`/api/projects/${p.id}/documents/${b.dataset.dl}/file`, b.dataset.name)));
      $$('[data-del]', root).forEach((b) => (b.onclick = async () => { if (await confirmDlg({ title: t('delete'), message: t('confirm_delete_doc'), ok: t('delete'), danger: true })) { await busy(null, () => api('DELETE', `/api/projects/${p.id}/documents/${b.dataset.del}`)); reload(); } }));
      $$('[data-link]', root).forEach((s) => (s.onchange = async () => { if (!s.value) return; const r = await busy(null, () => api('POST', `/api/projects/${p.id}/documents/${s.dataset.link}/link`, { deliverable_id: Number(s.value) })); if (r) { toast(r.summary, 'ok'); reload(); } }));
    }
    draw();
  };

  // ================= Reports =================
  // Each document is made in one output format and downloads only in that format.
  const FMT = {
    docx: { label: 'Word', icon: 'file', name: 'out_word', hint: 'out_hint_docx' },
    xlsx: { label: 'Excel', icon: 'grid', name: 'out_excel', hint: 'out_hint_xlsx' },
    pptx: { label: 'PowerPoint', icon: 'chart', name: 'out_ppt', hint: 'out_hint_pptx' },
  };
  const fmtOf = (k) => FMT[k] || FMT.docx;
  PM.views.tab_reports = async function (root, p, q, token) {
    const types = (await api('GET', '/api/doc-types')).types;
    let templates = (await api('GET', '/api/templates')).templates;
    let gen = (await api('GET', `/api/projects/${p.id}/generated`)).generated;
    let folders = (await api('GET', `/api/projects/${p.id}/folders`)).folders;
    let type = sessionStorage.getItem('rp_type') || 'progress_weekly';
    let out = sessionStorage.getItem('rp_out'); if (!FMT[out]) out = 'docx';
    const selKey = `rp_sel_${p.id}`;
    let sel = sessionStorage.getItem(selKey) || 'all';
    if (!['all', 'none'].includes(sel) && !folders.some((f) => String(f.id) === sel)) sel = 'all';
    const setSel = (v) => { sel = String(v); try { sessionStorage.setItem(selKey, sel); } catch (e) { /* storage blocked */ } };
    const titleOf = (id) => (id === '*' ? t('all_types') : (types.find((x) => x.id === id) || {}).title || id);
    const isOne = () => !!(types.find((x) => x.id === type) || {}).oneSlide;
    const form = { name: '', touched: false, tpl: '', folder: null, asOf: PM.today(), period: null };
    const defName = () => `${titleOf(type)} ${p.name}`;
    const ui = { creating: false, folderErr: '', renamingFolder: false, renamingDoc: null, dragging: null };
    const folderName = (id) => (id == null ? t('unfiled') : (folders.find((f) => f.id === id) || {}).name || t('unfiled'));

    root.innerHTML = `<div class="page"><div class="page-head"><h1>${t('tab_reports')}</h1><button class="btn primary" id="rpCreate">${icon('plus')}${t('create_document')}</button></div><div class="grid g-main"><div class="col gap-lg"><div class="card" id="rpDocs"></div></div><div class="card" id="rpTpls"></div></div></div>`;
    $('#rpCreate', root).onclick = () => createDialog();
    const reloadAll = async () => {
      [templates, gen, folders] = await Promise.all([api('GET', '/api/templates').then((r) => r.templates), api('GET', `/api/projects/${p.id}/generated`).then((r) => r.generated), api('GET', `/api/projects/${p.id}/folders`).then((r) => r.folders)]);
      if (!['all', 'none'].includes(sel) && !folders.some((f) => String(f.id) === sel)) setSel('all');
      drawDocs(); drawTpls();
    };

    // ---------- create a document (pop up, then a progress screen) ----------
    const tplHint = (x) => (x ? t('ct_tpl_hint_' + (x.mode || 'structure')) : '');
    function createDialog() {
      const body = () => {
        const isProg = type.startsWith('progress');
        const one = isOne(), cur = one ? 'pptx' : out;
        const tpls = templates.filter((x) => x.doc_type === type || x.doc_type === '*');
        const opt = (ts) => ts.map((x) => `<option value="${x.id}">${esc(x.title)}</option>`).join('');
        return `<div class="form-grid">
          <div class="fmt-pick full"><span class="lbl" id="rpKindL">${t('cd_mode_label')}</span>
            <div class="seg two" role="radiogroup" aria-labelledby="rpKindL"><button type="button" role="radio" aria-checked="true" class="on" data-kind="std">${icon('file')}${t('cd_mode_std')}</button><button type="button" role="radio" aria-checked="false" data-kind="custom">${icon('spark')}${t('cd_mode_custom')}</button></div></div>
          <div class="fmt-pick full"><span class="lbl" id="rpOutL">${t('doc_output')}</span>
            <div class="seg" role="radiogroup" aria-labelledby="rpOutL">${Object.keys(FMT).map((k) => `<button type="button" role="radio" aria-checked="${cur === k}" class="${cur === k ? 'on' : ''}" data-fmt="${k}" ${one && k !== 'pptx' ? 'disabled' : ''} data-tip="${esc(t(FMT[k].name))}">${icon(FMT[k].icon)}${FMT[k].label}</button>`).join('')}</div>
            <div class="small muted">${t(one ? 'out_hint_onepager' : FMT[cur].hint)}</div></div>
          <label class="f full">${t('doc_type')}<select id="rpType"><optgroup label="${t('grp_progress')}">${opt(types.filter((x) => x.progress))}</optgroup><optgroup label="${t('grp_project')}">${opt(types.filter((x) => !x.progress))}</optgroup></select></label>
          <label class="f full">${t('template')}<select id="rpTpl"><option value="">${t('tpl_default')}</option>${tpls.map((x) => `<option value="${x.id}">${esc(x.name)} · ${esc(t('ct_chip_' + (x.mode || 'structure')))}</option>`).join('')}</select><span class="small muted" id="rpTplHint" ${tpls.some((x) => String(x.id) === String(form.tpl)) ? '' : 'hidden'}>${tplHint(tpls.find((x) => String(x.id) === String(form.tpl)))}</span></label>
          <label class="f">${t('doc_name')}<input type="text" id="rpName" maxlength="120" value="${esc(form.touched ? form.name : defName())}"><span class="small muted">${t('doc_name_hint')}</span></label>
          <label class="f">${t('save_in_folder')}<select id="rpFolder"><option value="">${t('unfiled')}</option>${folders.map((f) => `<option value="${f.id}">${esc(f.name)}</option>`).join('')}</select></label>
          ${isProg ? `<label class="f">${t('as_of')}<input type="date" id="rpAsOf" value="${esc(form.asOf)}"></label><label class="f">${t('period')}<select id="rpPeriod"><option value="7">${t('days_n', { n: 7 })}</option><option value="14">${t('days_n', { n: 14 })}</option><option value="30">${t('days_n', { n: 30 })}</option></select></label>` : ''}
          <div class="full small muted">${isProg ? t('progress_report_hint') : t('project_doc_hint')}${S.status.claude ? '' : ` ${t('ai_rules_note')}`}</div></div>`;
      };
      const m = modal({ title: t('create_document'), size: 'md', body: '<div id="rpBody"></div>', footer: `<button class="btn" data-close>${t('cancel')}</button><button class="btn primary" id="rpGo">${icon('spark')}${t('generate')}</button>` });
      const draw = () => {
        const el = $('#rpBody', m.el);
        const isProg = type.startsWith('progress');
        el.innerHTML = body();
        $('#rpType', el).value = type; $('#rpTpl', el).value = form.tpl;
        $('#rpFolder', el).value = form.folder != null ? form.folder : (/^\d+$/.test(sel) ? sel : '');
        if (isProg) $('#rpPeriod', el).value = String(form.period || (type === 'progress_biweekly' ? 14 : 7));
        $$('[data-fmt]', el).forEach((b) => (b.onclick = () => { out = b.dataset.fmt; sessionStorage.setItem('rp_out', out); draw(); }));
        $('[data-kind="custom"]', el).onclick = () => { m.close(); customDialog(); };
        $('#rpType', el).onchange = (e) => { type = e.target.value; sessionStorage.setItem('rp_type', type); form.tpl = ''; form.period = null; draw(); };
        $('#rpTpl', el).onchange = (e) => { form.tpl = e.target.value; const tp = templates.find((x) => String(x.id) === String(form.tpl)); $('#rpTplHint', el).hidden = !tp; $('#rpTplHint', el).textContent = tplHint(tp); };
        $('#rpName', el).oninput = (e) => { form.name = e.target.value; form.touched = true; };
        $('#rpFolder', el).onchange = (e) => { form.folder = e.target.value; };
        if (isProg) { $('#rpAsOf', el).onchange = (e) => { form.asOf = e.target.value; }; $('#rpPeriod', el).onchange = (e) => { form.period = Number(e.target.value); }; }
      };
      draw();
      $('#rpGo', m.el).onclick = () => {
        const el = $('#rpBody', m.el), isProg = type.startsWith('progress');
        const body = { type, format: isOne() ? 'pptx' : out, template_id: form.tpl || null, title: $('#rpName', el).value.trim() || defName(), folder_id: $('#rpFolder', el).value ? Number($('#rpFolder', el).value) : null };
        if (isProg) { body.as_of = $('#rpAsOf', el).value; body.period_days = Number($('#rpPeriod', el).value); }
        m.close();
        runCreate(body);
      };
    }

    // ---------- custom document: details, then the suggestion, then generate ----------
    function customDialog() {
      const st = { step: 0, name: '', audience: '', desc: '', plan: null, planKey: '', secs: [], fmt: out, folder: /^\d+$/.test(sel) ? sel : '', err: '', loading: false };
      const STEPS = ['cd_s_details', 'cd_s_suggest', 'cd_s_generate'];
      const m = modal({ title: t('cd_title'), size: 'lg', body: '<div id="cdBody"></div>', footer: '' });
      const bar = () => `<ol class="cw-steps" aria-label="${esc(t('cd_progress'))}">${STEPS.map((s, i) => `<li class="${i === st.step ? 'on' : i < st.step ? 'done' : ''}" ${i === st.step ? 'aria-current="step"' : ''}><i>${i < st.step ? icon('check') : i + 1}</i><span>${t(s)}</span></li>`).join('')}</ol>`;
      const alive = () => document.body.contains(m.el);
      const body = () => $('#cdBody', m.el);

      function drawDetails() {
        body().innerHTML = `${bar()}<p class="small muted">${t('cd_intro')}</p><div class="form-grid">
          <label class="f full">${t('cd_name')}<input type="text" id="cdName" maxlength="120" value="${esc(st.name)}" placeholder="${esc(t('cd_name_ph'))}"></label>
          <label class="f full">${t('cd_audience')}<input type="text" id="cdAud" maxlength="160" value="${esc(st.audience)}" placeholder="${esc(t('cd_audience_ph'))}"><span class="small muted">${t('cd_audience_hint')}</span></label>
          <label class="f full">${t('cd_desc')}<textarea id="cdDesc" rows="4" maxlength="1200" placeholder="${esc(t('cd_desc_ph'))}">${esc(st.desc)}</textarea><span class="small muted">${t('cd_desc_hint')}</span></label>
          ${st.err ? `<div class="fv-err full" role="alert">${esc(st.err)}</div>` : ''}</div>`;
        m.setFooter(`<button class="btn" data-close>${t('cancel')}</button><button class="btn primary" id="cdNext">${icon('spark')}${t('cd_analyze')}</button>`);
        $('#cdNext', m.el).onclick = analyze;
        $$('#cdName, #cdAud, #cdDesc', m.el).forEach((i) => (i.oninput = () => { st.err = ''; const e = $('.fv-err', m.el); if (e) e.remove(); }));
        const first = [$('#cdName', m.el), $('#cdAud', m.el), $('#cdDesc', m.el)].find((x) => !x.value) || $('#cdName', m.el);
        first.focus();
      }
      const readDetails = () => { st.name = $('#cdName', m.el).value.trim(); st.audience = $('#cdAud', m.el).value.trim(); st.desc = $('#cdDesc', m.el).value.trim(); };

      async function analyze() {
        readDetails();
        st.err = !st.name ? t('cd_err_name') : !st.audience ? t('cd_err_aud') : st.desc.length < 10 ? t('cd_err_desc') : '';
        if (st.err) { drawDetails(); return; }
        const key = JSON.stringify([st.name, st.audience, st.desc]);
        if (st.plan && st.planKey === key) { st.step = 1; drawSuggest(); return; }
        st.step = 1; st.loading = true; drawSuggest();
        try {
          const r = await api('POST', `/api/projects/${p.id}/doc-plan`, { name: st.name, audience: st.audience, description: st.desc });
          if (!alive()) return;
          st.plan = r.plan; st.planKey = key; st.secs = r.plan.sections.map((s) => ({ ...s, on: true }));
        } catch (e) { if (!alive()) return; st.step = 0; st.err = e.message || t('err_download'); st.loading = false; drawDetails(); return; }
        st.loading = false; drawSuggest();
      }

      const why = () => {
        const pl = st.plan;
        if (pl.engine === 'claude' && pl.summary) return pl.summary;
        const parts = [pl.matched ? t('cd_why_type', { type: pl.base_title }) : t('cd_why_none', { type: pl.base_title })];
        if (pl.extras && pl.extras.length) parts.push(t('cd_why_added', { list: pl.extras.join(', ') }));
        if (pl.audience_note) parts.push(t('cd_why_' + pl.audience_note));
        return parts.join(' ');
      };
      const secRow = (s, i) => `<li class="cd-sec ${s.on ? '' : 'off'}" data-i="${i}">
        <input type="checkbox" class="cd-chk" data-on="${i}" ${s.on ? 'checked' : ''} aria-label="${esc(t('cd_include_sec', { name: s.heading }))}">
        <div class="cd-sec-body"><input type="text" class="cd-sec-name" data-name="${i}" maxlength="120" value="${esc(s.heading)}" aria-label="${esc(t('cd_sec_name'))}">
          ${s.guidance ? `<div class="small muted">${esc(s.guidance)}</div>` : ''}
          <div class="small muted cd-src">${icon(s.key ? 'chart' : 'edit')}${t(s.key ? 'cd_src_data' : 'cd_src_brief')}</div></div>
        <div class="cd-mv"><button type="button" class="btn ghost icon sm" data-up="${i}" ${i === 0 ? 'disabled' : ''} aria-label="${esc(t('cd_move_up'))}" data-tip="${esc(t('cd_move_up'))}">${icon('chev_u')}</button><button type="button" class="btn ghost icon sm" data-down="${i}" ${i === st.secs.length - 1 ? 'disabled' : ''} aria-label="${esc(t('cd_move_down'))}" data-tip="${esc(t('cd_move_down'))}">${icon('chev_d')}</button></div></li>`;
      const chosen = () => st.secs.filter((s) => s.on && s.heading.trim());
      function syncCount() {
        const n = chosen().length, go = $('#cdGo', m.el);
        $('#cdCount', m.el).textContent = n ? t('cd_count', { n, total: st.secs.length }) : t('cd_none_sel');
        $('#cdCount', m.el).classList.toggle('neg', !n);
        if (go) go.disabled = !n;
      }
      function drawList(focus) {
        $('#cdList', m.el).innerHTML = st.secs.map(secRow).join('');
        $$('[data-on]', m.el).forEach((c) => (c.onchange = () => { const s = st.secs[Number(c.dataset.on)]; s.on = c.checked; c.closest('.cd-sec').classList.toggle('off', !s.on); syncCount(); }));
        $$('[data-name]', m.el).forEach((inp) => (inp.oninput = () => { st.secs[Number(inp.dataset.name)].heading = inp.value; syncCount(); }));
        const move = (i, d) => { const j = i + d; if (j < 0 || j >= st.secs.length) return; [st.secs[i], st.secs[j]] = [st.secs[j], st.secs[i]]; drawList((d < 0 ? '[data-up="' : '[data-down="') + j + '"]'); };
        $$('[data-up]', m.el).forEach((b) => (b.onclick = () => move(Number(b.dataset.up), -1)));
        $$('[data-down]', m.el).forEach((b) => (b.onclick = () => move(Number(b.dataset.down), 1)));
        syncCount();
        if (focus) { const f = $(focus, m.el); if (f && !f.disabled) f.focus(); else { const alt = $(focus.includes('up') ? focus.replace('up', 'down') : focus.replace('down', 'up'), m.el); if (alt && !alt.disabled) alt.focus(); } }
      }
      function drawSuggest() {
        if (st.loading) {
          body().innerHTML = `${bar()}<div class="gen-run" role="status" aria-live="polite"><div class="cd-wait">${PM.loader.html({ size: 'md' })}<strong>${t('cd_analyzing')}</strong></div><div class="small muted">${t('cd_analyzing_note')}</div></div>`;
          m.setFooter(`<button class="btn" data-close>${t('cancel')}</button>`);
          return;
        }
        const pl = st.plan;
        body().innerHTML = `${bar()}
          <div class="cd-sugg"><div class="cd-sugg-h">${icon('spark')}<div><div class="small muted">${t('cd_suggested')}</div><div class="cd-tpl">${esc(pl.base_title)}</div></div><span class="cd-engine">${t(pl.engine === 'claude' ? 'cd_engine_claude' : 'cd_engine_rules')}</span></div><p class="cd-why">${esc(why())}</p></div>
          <h4>${t('cd_include')}</h4><div class="small muted mb">${t('cd_include_hint')}</div>
          <ul class="cd-secs" id="cdList"></ul>
          <div class="cd-add"><input type="text" id="cdAdd" maxlength="120" placeholder="${esc(t('cd_add_ph'))}" aria-label="${esc(t('cd_add_sec'))}"><button type="button" class="btn" id="cdAddBtn">${icon('plus')}${t('cd_add')}</button></div>
          <div class="small muted cd-count" id="cdCount" role="status"></div>
          <div class="form-grid cd-out">
            <div class="fmt-pick"><span class="lbl" id="cdOutL">${t('doc_output')}</span><div class="seg" role="radiogroup" aria-labelledby="cdOutL">${Object.keys(FMT).map((k) => `<button type="button" role="radio" aria-checked="${st.fmt === k}" class="${st.fmt === k ? 'on' : ''}" data-cdfmt="${k}" data-tip="${esc(t(FMT[k].name))}">${icon(FMT[k].icon)}${FMT[k].label}</button>`).join('')}</div></div>
            <label class="f">${t('save_in_folder')}<select id="cdFolder"><option value="">${t('unfiled')}</option>${folders.map((f) => `<option value="${f.id}">${esc(f.name)}</option>`).join('')}</select></label>
          </div>
          <div class="small muted">${icon('check')} ${t('cd_design_note')}</div>`;
        $('#cdFolder', m.el).value = st.folder;
        $('#cdFolder', m.el).onchange = (e) => { st.folder = e.target.value; };
        $$('[data-cdfmt]', m.el).forEach((b) => (b.onclick = () => { st.fmt = b.dataset.cdfmt; $$('[data-cdfmt]', m.el).forEach((x) => { const on = x === b; x.classList.toggle('on', on); x.setAttribute('aria-checked', String(on)); }); }));
        const add = () => {
          const inp = $('#cdAdd', m.el), v = inp.value.trim(); if (!v) { inp.focus(); return; }
          if (st.secs.length >= 20) { toast(t('cd_max')); return; }
          st.secs.push({ heading: v, key: null, guidance: '', on: true }); inp.value = ''; drawList(); inp.focus();
        };
        $('#cdAddBtn', m.el).onclick = add;
        $('#cdAdd', m.el).onkeydown = (e) => { if (e.key === 'Enter') { e.preventDefault(); add(); } };
        m.setFooter(`<button class="btn" id="cdBack">${t('cd_back')}</button><button class="btn primary" id="cdGo">${icon('spark')}${t('generate')}</button>`);
        $('#cdBack', m.el).onclick = () => { st.step = 0; drawDetails(); };
        $('#cdGo', m.el).onclick = () => {
          const secs = chosen().map((s) => ({ heading: s.heading.trim(), key: s.key || null, guidance: s.guidance || '' }));
          if (!secs.length) return;
          out = st.fmt; sessionStorage.setItem('rp_out', out);
          const payload = { type: pl.base_type, format: st.fmt, folder_id: st.folder ? Number(st.folder) : null, custom: { name: st.name, audience: st.audience, description: st.desc, sections: secs } };
          m.close();
          runCreate(payload);
        };
        drawList();
      }
      drawDetails();
    }

    // The progress screen. Each status is a real stage of the work, shown for at least a moment so it can be read.
    function runCreate(body) {
      const steps = ['gen_s_read', 'gen_s_text', 'gen_s_format', 'gen_s_visuals', 'gen_s_design', 'gen_s_save'];
      const m = modal({ title: t('gen_title'), size: 'sm gen', noBackdropClose: true, body: `<div class="gen-run" role="status" aria-live="polite"><div class="progress"><i id="gnBar" style="width:4%"></i></div><ul class="gen-steps">${steps.map((k, i) => `<li data-i="${i}"><span class="dot"></span><span>${t(k)}</span></li>`).join('')}</ul><div class="small muted" id="gnNote">${t('gen_wait')}</div></div>`, footer: '' });
      const lis = $$('.gen-steps li', m.el), bar = $('#gnBar', m.el);
      const show = (i) => { lis.forEach((li, n) => { li.className = n < i ? 'done' : n === i ? 'on' : ''; }); bar.style.width = `${Math.round(((i + 0.5) / steps.length) * 100)}%`; };
      const pause = (ms) => new Promise((ok) => setTimeout(ok, ms));
      const step = async (i, fn) => { show(i); const t0 = Date.now(); const r = fn ? await fn() : undefined; const left = 550 - (Date.now() - t0); if (left > 0) await pause(left); return r; };
      (async () => {
        try {
          await step(0);
          const r = await step(1, () => api('POST', `/api/projects/${p.id}/generate`, body));
          const g = (await api('GET', `/api/generated/${r.generated.id}`)).generated;
          await step(2); await step(3);
          const built = await step(4, () => PM.exporter.build(g));
          await step(5, async () => { form.touched = false; form.folder = null; setSel(g.folder_id != null ? g.folder_id : 'all'); await reloadAll(); });
          lis.forEach((li) => (li.className = 'done')); bar.style.width = '100%';
          await pause(350);
          m.close();
          if (r.unconfirmed) toast(t('unconfirmed_note', { n: r.unconfirmed }));
          ready(g, built);
        } catch (e) { m.close(); toast(e.message || t('err_download'), 'err'); }
      })();
    }

    // done screen: the document is ready in the chosen format
    function ready(g, built) {
      const f = fmtOf(g.format);
      const m = modal({ title: t('gen_ready'), size: 'sm', body: `<div class="gen-done"><span class="ico">${icon(f.icon)}</span><div><div style="font-weight:var(--fw)">${esc(g.title)}</div><div class="small muted">${f.label} · ${esc(folderName(g.folder_id))}</div></div></div>`, footer: `${isSlide(g) ? '' : `<button class="btn" id="rdEdit">${icon('edit')}${t('edit')}</button>`}<button class="btn" id="rdOpen">${icon('eye')}${t('open')}</button><button class="btn primary" id="rdDl">${icon('dl')}${t('download_fmt', { f: f.label })}</button>` });
      $('#rdOpen', m.el).onclick = () => { m.close(); openDoc(g.id); };
      const re = $('#rdEdit', m.el); if (re) re.onclick = () => { m.close(); openDoc(g.id, true); };
      $('#rdDl', m.el).onclick = () => { PM.exporter.save(built.blob, built.filename); toast(t('download_ready'), 'ok'); m.close(); };
    }

    // ---------- the folder view ----------
    const inSel = (g) => sel === 'all' || (sel === 'none' ? g.folder_id == null : String(g.folder_id) === sel);
    const count = (f) => gen.filter((g) => g.folder_id === f).length;

    async function downloadDoc(id, btn) {
      const ok = await busy(btn, async () => { await PM.downloadGenerated(id); return true; });
      if (ok) toast(t('download_ready'), 'ok');
    }
    async function moveDoc(id, to) {
      const g = gen.find((x) => x.id === id);
      if (!g) return;
      const prev = g.folder_id == null ? null : g.folder_id;
      if (prev === to) return;
      const r = await busy(null, () => api('PUT', `/api/generated/${id}`, { folder_id: to }));
      if (!r) return;
      g.folder_id = to; drawDocs();
      toast(t('doc_moved', { f: folderName(to) }), 'ok', { label: t('g_undo'), fn: async () => { try { await api('PUT', `/api/generated/${id}`, { folder_id: prev }); g.folder_id = prev; drawDocs(); } catch (e) { toast(e.message, 'err'); } } });
    }
    function moveDialog(g) {
      const targets = [[null, t('unfiled')], ...folders.map((f) => [f.id, f.name])];
      const m = modal({ title: t('move_to_folder'), body: `<div class="mv-list">${targets.map(([id, nm]) => `<button class="fv-folder ${(g.folder_id == null ? null : g.folder_id) === id ? 'on' : ''}" data-to="${id == null ? '' : id}">${icon('folder')}<span class="nm">${esc(nm)}</span></button>`).join('')}</div>`, footer: `<button class="btn" data-close>${t('cancel')}</button>` });
      $$('[data-to]', m.el).forEach((b) => (b.onclick = () => { m.close(); moveDoc(g.id, b.dataset.to === '' ? null : Number(b.dataset.to)); }));
    }

    const isSlide = (g) => { const d = window.__Reports && window.__Reports.DEFAULTS[g.doc_type]; return !!(d && d.oneSlide && !g.custom); };
    function docRow(g) {
      const f = fmtOf(g.format), renaming = ui.renamingDoc === g.id;
      return `<div class="fv-doc" draggable="${renaming ? 'false' : 'true'}" data-doc="${g.id}">
        <span class="grip" aria-hidden="true">${icon('grip')}</span><span class="ico">${icon(f.icon)}</span>
        <div class="body">${renaming ? `<div class="rn"><input type="text" id="rnDoc" maxlength="120" value="${esc(g.title)}" aria-label="${esc(t('rename_doc'))}"><button class="btn sm primary" data-rn-ok>${t('save')}</button><button class="btn sm" data-rn-no>${t('cancel')}</button></div>` : `<div class="ttl">${esc(g.title)}</div>`}
          <div class="meta"><span class="chip" data-tip="${esc(t(f.name))}">${(g.format || 'docx').toUpperCase()}</span><span>${esc(g.template)}</span><span>${when(g.created_at)}</span>${sel === 'all' ? `<span>${icon('folder')} ${esc(folderName(g.folder_id))}</span>` : ''}</div>
          <div class="acts"><button class="btn sm" data-open="${g.id}">${icon('eye')}${t('open')}</button>${isSlide(g) ? '' : `<button class="btn sm" data-edit="${g.id}">${icon('edit')}${t('edit')}</button>`}<button class="btn sm primary" data-dl="${g.id}">${icon('dl')}${t('download_fmt', { f: f.label })}</button><button class="btn sm" data-rn="${g.id}">${icon('edit')}${t('rename')}</button><button class="btn sm" data-mv="${g.id}">${icon('folder')}${t('move_to_folder')}</button><button class="btn sm ghost icon" data-gdel="${g.id}" aria-label="${esc(t('delete'))}" data-tip="${esc(t('delete'))}">${icon('trash')}</button></div></div></div>`;
    }

    function drawDocs() {
      if (stale(token)) return;
      const el = $('#rpDocs', root);
      const list = gen.filter(inSel);
      const cur = folders.find((f) => String(f.id) === sel);
      const heading = sel === 'all' ? t('all_docs') : sel === 'none' ? t('unfiled') : cur.name;
      const rail = (key, label, n, drop) => `<button class="fv-folder ${sel === key ? 'on' : ''}" data-sel="${key}" ${drop !== undefined ? `data-drop="${drop}"` : ''} ${sel === key ? 'aria-current="true"' : ''}>${icon('folder')}<span class="nm">${esc(label)}</span><span class="ct">${n}</span></button>`;
      el.innerHTML = `<div class="card-head"><h3>${t('generated_docs')}</h3></div><div class="fv">
        <nav class="fv-rail" aria-label="${esc(t('folders'))}"><div class="sub">${t('folders')}</div>
          ${rail('all', t('all_docs'), gen.length)}${rail('none', t('unfiled'), count(null), '')}${folders.map((f) => rail(String(f.id), f.name, count(f.id), f.id)).join('')}
          ${ui.creating ? `<div class="fv-newf"><input type="text" id="fvNew" maxlength="60" placeholder="${esc(t('folder_name'))}" aria-label="${esc(t('folder_name'))}"><button class="btn sm primary icon" data-new-ok aria-label="${esc(t('save'))}" data-tip="${esc(t('save'))}">${icon('check')}</button><button class="btn sm ghost icon" data-new-no aria-label="${esc(t('cancel'))}" data-tip="${esc(t('cancel'))}">${icon('x')}</button></div>${ui.folderErr ? `<div class="fv-err" role="alert">${esc(ui.folderErr)}</div>` : ''}` : `<button class="btn sm" data-new>${icon('plus')}${t('new_folder')}</button>`}</nav>
        <div class="fv-main"><div class="fv-head">${ui.renamingFolder && cur ? `<div class="rn grow" style="display:flex;gap:6px"><input type="text" id="rnFolder" maxlength="60" value="${esc(cur.name)}" aria-label="${esc(t('folder_name'))}" style="flex:1;min-width:0"><button class="btn sm primary" data-rf-ok>${t('save')}</button><button class="btn sm" data-rf-no>${t('cancel')}</button></div>${ui.folderErr ? `<div class="fv-err" role="alert">${esc(ui.folderErr)}</div>` : ''}` : `<h4>${esc(heading)} <span class="muted">(${list.length})</span></h4>${cur ? `<button class="btn sm" data-rf>${icon('edit')}${t('rename')}</button><button class="btn sm danger" data-df>${icon('trash')}${t('delete_folder')}</button>` : ''}`}</div>
          ${folders.length && gen.length ? `<div class="fv-hint">${t('drag_hint')}</div>` : ''}
          ${list.length ? list.map(docRow).join('') : `<div class="fv-empty">${gen.length ? t('folder_empty') : t('no_generated')}</div>`}</div></div>`;

      // folders
      $$('[data-sel]', el).forEach((b) => (b.onclick = () => { setSel(b.dataset.sel); ui.renamingFolder = false; ui.folderErr = ''; drawDocs(); }));
      const nb = $('[data-new]', el); if (nb) nb.onclick = () => { ui.creating = true; ui.folderErr = ''; drawDocs(); $('#fvNew', root).focus(); };
      const submitNew = async () => {
        try { const r = await api('POST', `/api/projects/${p.id}/folders`, { name: $('#fvNew', root).value }); folders.push(r.folder); ui.creating = false; ui.folderErr = ''; setSel(r.folder.id); drawDocs(); toast(t('folder_created'), 'ok'); }
        catch (e) { ui.folderErr = e.message; drawDocs(); $('#fvNew', root).focus(); }
      };
      const ni = $('#fvNew', el);
      if (ni) { ni.onkeydown = (e) => { if (e.key === 'Enter') submitNew(); if (e.key === 'Escape') { ui.creating = false; ui.folderErr = ''; drawDocs(); } }; $('[data-new-ok]', el).onclick = submitNew; $('[data-new-no]', el).onclick = () => { ui.creating = false; ui.folderErr = ''; drawDocs(); }; }
      const rf = $('[data-rf]', el); if (rf) rf.onclick = () => { ui.renamingFolder = true; ui.folderErr = ''; drawDocs(); const i = $('#rnFolder', root); i.focus(); i.select(); };
      const rfi = $('#rnFolder', el);
      if (rfi) {
        const ok = async () => { try { const r = await api('PUT', `/api/folders/${cur.id}`, { name: rfi.value }); cur.name = r.folder.name; ui.renamingFolder = false; ui.folderErr = ''; drawDocs(); toast(t('saved'), 'ok'); } catch (e) { ui.folderErr = e.message; drawDocs(); const i = $('#rnFolder', root); if (i) i.focus(); } };
        rfi.onkeydown = (e) => { if (e.key === 'Enter') ok(); if (e.key === 'Escape') { ui.renamingFolder = false; ui.folderErr = ''; drawDocs(); } };
        $('[data-rf-ok]', el).onclick = ok; $('[data-rf-no]', el).onclick = () => { ui.renamingFolder = false; ui.folderErr = ''; drawDocs(); };
      }
      const df = $('[data-df]', el);
      if (df) df.onclick = async () => {
        const saved = { id: cur.id, name: cur.name };
        const r = await busy(null, () => api('DELETE', `/api/folders/${cur.id}`));
        if (!r) return;
        setSel('all'); await reloadAll();
        toast(t('folder_deleted'), 'ok', { label: t('g_undo'), fn: async () => { try { await api('POST', `/api/projects/${p.id}/folders`, { id: saved.id, name: saved.name }); for (const gid of r.moved) await api('PUT', `/api/generated/${gid}`, { folder_id: saved.id }); setSel(saved.id); await reloadAll(); } catch (e) { toast(e.message, 'err'); } } });
      };

      // documents
      $$('[data-open]', el).forEach((b) => (b.onclick = () => openDoc(Number(b.dataset.open))));
      $$('[data-edit]', el).forEach((b) => (b.onclick = () => openDoc(Number(b.dataset.edit), true)));
      $$('[data-dl]', el).forEach((b) => (b.onclick = () => downloadDoc(Number(b.dataset.dl), b)));
      $$('[data-mv]', el).forEach((b) => (b.onclick = () => moveDialog(gen.find((x) => x.id === Number(b.dataset.mv)))));
      $$('[data-rn]', el).forEach((b) => (b.onclick = () => { ui.renamingDoc = Number(b.dataset.rn); drawDocs(); const i = $('#rnDoc', root); i.focus(); i.select(); }));
      const rn = $('#rnDoc', el);
      if (rn) {
        const g = gen.find((x) => x.id === ui.renamingDoc);
        const ok = async () => { const r = await busy(null, () => api('PUT', `/api/generated/${g.id}`, { title: rn.value })); if (r) { g.title = r.generated.title; ui.renamingDoc = null; drawDocs(); toast(t('doc_renamed'), 'ok'); } };
        rn.onkeydown = (e) => { if (e.key === 'Enter') ok(); if (e.key === 'Escape') { ui.renamingDoc = null; drawDocs(); } };
        $('[data-rn-ok]', el).onclick = ok; $('[data-rn-no]', el).onclick = () => { ui.renamingDoc = null; drawDocs(); };
      }
      $$('[data-gdel]', el).forEach((b) => (b.onclick = async () => { if (await confirmDlg({ title: t('delete'), message: t('confirm_delete_doc'), ok: t('delete'), danger: true })) { await api('DELETE', `/api/generated/${b.dataset.gdel}`); reloadAll(); } }));

      // drag a document onto a folder
      $$('.fv-doc[draggable="true"]', el).forEach((d) => {
        d.ondragstart = (e) => { ui.dragging = Number(d.dataset.doc); d.classList.add('dragging'); e.dataTransfer.effectAllowed = 'move'; try { e.dataTransfer.setData('text/plain', String(ui.dragging)); } catch (x) { /* some browsers block data */ } };
        d.ondragend = () => { d.classList.remove('dragging'); ui.dragging = null; $$('.fv-folder.over', el).forEach((x) => x.classList.remove('over')); };
      });
      $$('[data-drop]', el).forEach((z) => {
        const to = z.dataset.drop === '' ? null : Number(z.dataset.drop);
        z.ondragenter = (e) => { if (ui.dragging != null) { e.preventDefault(); z.classList.add('over'); } };
        z.ondragover = (e) => { if (ui.dragging != null) { e.preventDefault(); e.dataTransfer.dropEffect = 'move'; z.classList.add('over'); } };
        z.ondragleave = (e) => { if (!z.contains(e.relatedTarget)) z.classList.remove('over'); };
        z.ondrop = (e) => { e.preventDefault(); z.classList.remove('over'); const id = ui.dragging != null ? ui.dragging : Number(e.dataTransfer.getData('text/plain')); ui.dragging = null; if (id) moveDoc(id, to); };
      });
    }

    // ---------- templates ----------
    function useTemplate(id) { const tp = templates.find((x) => x.id === Number(id)); if (tp && tp.doc_type !== '*') { type = tp.doc_type; sessionStorage.setItem('rp_type', type); } form.tpl = String(id); createDialog(); }
    function drawTpls() {
      if (stale(token)) return;
      const el = $('#rpTpls', root);
      const swatches = (x) => (x.brand ? `<span class="ct-sw" aria-hidden="true">${['primary', 'secondary', 'accent', 'text', 'muted'].map((k) => `<i style="background:#${x.brand.colors[k]}"></i>`).join('')}</span>` : '');
      el.innerHTML = `<div class="card-head"><h3>${t('custom_templates')}</h3><div class="row" style="gap:6px"><button class="btn sm primary" id="tplClient">${icon('dl')}${t('ct_upload_btn')}</button><button class="btn sm" id="tplNew">${icon('plus')}${t('new_template')}</button></div></div><div class="small muted mb">${t('template_help')}</div>${templates.length ? templates.map((x) => `<div class="list-item"><div class="grow"><div style="font-weight:var(--fw)">${esc(x.name)} <span class="chip blue">${esc(t('ct_chip_' + (x.mode || 'structure')))}</span></div><div class="small muted">${esc(titleOf(x.doc_type))}${x.brand ? ` · ${esc(x.brand.fonts.heading)}${x.brand.fonts.body !== x.brand.fonts.heading ? ' / ' + esc(x.brand.fonts.body) : ''}` : ''}</div>${swatches(x)}</div><button class="btn sm" data-topen="${x.id}">${icon(x.mode === 'structure' ? 'edit' : 'eye')}${t(x.mode === 'structure' ? 'ct_open_plain' : 'ct_open')}</button><button class="btn sm ghost icon" data-tdel="${x.id}" aria-label="${esc(t('delete'))}" data-tip="${esc(t('delete'))}">${icon('trash')}</button></div>`).join('') : `<div class="empty small">${t('no_templates')}</div>`}`;
      $('#tplClient', el).onclick = () => PM.clientTpl.upload({ types, onChanged: reloadAll, onCreated: () => reloadAll(), onUse: useTemplate });
      $$('[data-topen]', el).forEach((b) => (b.onclick = () => PM.clientTpl.open(Number(b.dataset.topen), { types, onChanged: reloadAll, onUse: useTemplate })));
      $$('[data-tdel]', el).forEach((b) => (b.onclick = async () => { if (await confirmDlg({ title: t('delete'), message: t('confirm_delete_tpl'), ok: t('delete'), danger: true })) { await api('DELETE', `/api/templates/${b.dataset.tdel}`); reloadAll(); } }));
      $('#tplNew', el).onclick = () => templateDialog(types, type, reloadAll);
    }

    // ---------- preview, rename and download ----------
    async function openDoc(id, startEditing) {
      const g = (await api('GET', `/api/generated/${id}`)).generated;
      const f = fmtOf(g.format);
      const R = window.__Reports;
      const slide = !!(R && R.DEFAULTS[g.doc_type] && R.DEFAULTS[g.doc_type].oneSlide && !g.custom);
      const edit = (m) => { if (m) m.close(); PM.docEditor.open(g, { onSaved: () => reloadAll(), onTemplate: () => reloadAll() }); };
      if (startEditing && !slide) return edit(null);
      const m = modal({ title: g.title, size: 'xl', body: `<div class="md">${PM.mdToHtml(g.content)}</div>`, footer: '' });
      m.setFooter(`<span class="small muted grow">${slide ? t('ed_no_edit') : t('doc_pages_note')}</span>${slide ? '' : `<button class="btn" id="dEdit">${icon('edit')}${t('edit')}</button>`}<button class="btn" id="dMail">${icon('mail')}${t('em_send')}</button><button class="btn primary" id="dDl">${icon('dl')}${t('download_fmt', { f: f.label })}</button>`);
      const on = (k, fn) => { const e = $('#' + k, m.el); if (e) e.onclick = fn; };
      on('dEdit', () => edit(m));
      on('dMail', () => { if (!PM.email) return; PM.email.open({ build: () => PM.exporter.build(g), title: g.title, kind: g.doc_type === 'minutes' || g.doc_type === 'meeting_minutes' ? 'minutes' : /closure|handover|lessons|acceptance/.test(g.doc_type || '') ? 'closure' : 'report', project_id: g.project_id || (S.project && S.project.id), report_type: g.doc_type ? String(g.doc_type).replace(/_/g, ' ') : '' }); });
      on('dDl', async () => { const ok = await busy($('#dDl', m.el), async () => { await PM.exporter.download(g); return true; }); if (ok) toast(t('download_ready'), 'ok'); });
    }
    drawDocs(); drawTpls();
  };

  function templateDialog(types, curType, done) {
    const m = modal({ title: t('new_template'), size: 'lg', body: `<div class="form-grid"><label class="f">${t('template_name')}<input type="text" id="tn"></label><label class="f">${t('doc_type')}<select id="tt">${types.map((x) => `<option value="${x.id}" ${x.id === curType ? 'selected' : ''}>${esc(x.title)}</option>`).join('')}</select></label>
      <label class="f full">${t('upload_word_tpl')}<input type="file" id="tf" accept=".docx,.md,.txt"></label><div class="full small muted">${t('or_write')}</div>
      <label class="f full"><span class="row"><span class="grow">${t('template_body')}</span><button type="button" class="btn sm" id="tSkel">${t('start_from_default')}</button></span><textarea id="tb" style="min-height:220px;font-family:ui-monospace,monospace;font-size:var(--fs-body)" placeholder="# Executive Summary&#10;Guidance or fixed text for this section. Use {{project.name}}.&#10;&#10;# Progress"></textarea></label>
      <div class="full small muted">${t('template_vars')}: <code>{{project.name}} {{project.client}} {{project.value}} {{project.start_date}} {{project.end_date}} {{date}} {{period.start}} {{period.end}} {{pm.name}} {{progress.actual}} {{progress.planned}} {{progress.spi}}</code></div></div>`,
      footer: `<button class="btn" data-close>${t('cancel')}</button><button class="btn primary" id="tOk">${t('save')}</button>` });
    m.$('#tSkel').onclick = async () => { const r = await busy(m.$('#tSkel'), () => api('GET', `/api/templates/skeleton/${m.$('#tt').value}`)); if (r) m.$('#tb').value = r.body; };
    m.$('#tOk').onclick = async () => {
      const name = m.$('#tn').value.trim();
      if (!name) { m.$('#tn').focus(); return; }
      const fd = new FormData();
      fd.append('name', name); fd.append('doc_type', m.$('#tt').value); fd.append('body', m.$('#tb').value);
      const f = m.$('#tf').files[0]; if (f) fd.append('file', f);
      const r = await busy(m.$('#tOk'), () => api('POST', '/api/templates', fd));
      if (r) { m.close(); toast(t('template_saved', { n: r.sections.length }), 'ok'); done(); }
    };
  }

  // ================= Settings =================
  PM.views.tab_settings = async function (root, p, q, token) {
    let proj = p;
    let team = (await api('GET', `/api/projects/${p.id}/resources`)).resources;
    const DAYS = [0, 1, 2, 3, 4, 5, 6];
    const dayName = (d) => new Intl.DateTimeFormat(S.lang === 'ar' ? 'ar' : 'en-US', { weekday: 'short', timeZone: 'UTC' }).format(new Date(Date.UTC(2023, 0, 1 + d)));
    const hooks = `${location.origin}/api/ingest`;
    const key = S.user.ingest_key;
    const save = async (body, btn) => { const r = await busy(btn, () => api('PUT', `/api/projects/${p.id}`, body)); if (r) { proj = r.project; S.project = r.project; toast(t('saved'), 'ok'); } return r; };

    // ----- Team card: grouped by organization, searchable, edit in a dialog -----
    const TM_PAGE = 5;
    let tmQ = '', tmPage = 1, tmSort = { k: 'name', dir: 1 };
    const reloadTeam = async () => { team = (await api('GET', `/api/projects/${p.id}/resources`)).resources; if (!stale(token)) drawTeam(); };
    const tmFields = (r) => ({ name: r.name, role: r.role || '', organization: r.organization || '', email: r.email || '', teams_name: r.teams_name || '', jira_account: r.jira_account || '' });
    const tmMatch = (r, q) => !q || [r.name, r.role, r.organization, r.email, r.teams_name, r.jira_account].some((x) => String(x || '').toLowerCase().includes(q));
    const tmCols = [['name', 'name'], ['role', 'role'], ['organization', 'tx_org'], ['email', 'email'], ['teams_name', 'Teams'], ['jira_account', 'Jira']];
    const tmRow = (r) => {
      const cell = (v) => (v ? `<span data-tip="${esc(v)}">${esc(v)}</span>` : '');
      return `<tr><td><div class="tm-who"><div class="avatar" aria-hidden="true">${esc(PM.initials(r.name))}</div><span class="tm-name" data-tip="${esc(r.name)}">${esc(r.name)}</span></div></td><td>${r.role ? esc(r.role) : '<span class="faint">' + t('tm_no_role') + '</span>'}</td><td>${r.organization ? esc(r.organization) : '<span class="faint">' + t('tm_no_org') + '</span>'}</td><td class="tm-cut">${cell(r.email)}</td><td class="tm-cut">${cell(r.teams_name)}</td><td class="tm-cut">${cell(r.jira_account)}</td>
        <td class="right tm-act"><button type="button" class="btn sm ghost icon" data-redit="${r.id}" data-tip="${esc(t('tm_edit_tip', { name: r.name }))}" aria-label="${esc(t('tm_edit_tip', { name: r.name }))}">${icon('edit')}</button><button type="button" class="btn sm ghost icon" data-rdel="${r.id}" data-tip="${esc(t('tm_del_tip', { name: r.name }))}" aria-label="${esc(t('tm_del_tip', { name: r.name }))}">${icon('trash')}</button></td></tr>`;
    };
    function drawTeam() {
      const card = $('#teamCard', root); if (!card) return;
      card.innerHTML = `<div class="card-head"><h3 class="tm-title">${t('team')}</h3><span class="chip" aria-label="${team.length}">${team.length}</span><span class="grow"></span><button type="button" class="btn sm" id="r_extract" data-tip="${esc(t('tx_tip'))}">${icon('spark')}${t('tx_btn')}</button><button type="button" class="btn sm primary" id="r_add">${icon('plus')}${t('tm_add')}</button></div>
        ${(() => { const gaps = team.filter((r) => !r.role || !r.email).length; return gaps ? `<div class="banner warn small mb" role="status"><span class="grow">${esc(t('tm_gaps', { n: gaps, total: team.length }))}</span></div>` : ''; })()}
        ${team.length ? `<div class="tm-search"><span class="tm-search-i">${icon('search')}</span><input type="search" id="tmQ" value="${esc(tmQ)}" placeholder="${esc(t('tm_search'))}" aria-label="${esc(t('tm_search'))}"></div><div id="tmList"></div>` : `<div class="empty small">${t('no_team')}</div>`}
        <div class="small muted mt">${t('team_hint')}</div>`;
      if (team.length) { drawTeamList(); const q = $('#tmQ', card); q.oninput = PM.debounce(() => { tmQ = q.value; tmPage = 1; drawTeamList(); }, 160); }
      $('#r_add', card).onclick = () => personDialog(null);
      $('#r_extract', card).onclick = extractFromSchedule;
    }
    function drawTeamList() {
      const box = $('#tmList', root); if (!box) return;
      const q = tmQ.trim().toLowerCase(), { k, dir } = tmSort;
      const list = team.filter((r) => tmMatch(r, q)).sort((a, b) => dir * String(a[k] || '').localeCompare(String(b[k] || '')) || a.name.localeCompare(b.name));
      const pages = Math.max(1, Math.ceil(list.length / TM_PAGE)); tmPage = Math.min(Math.max(tmPage, 1), pages);
      const from = (tmPage - 1) * TM_PAGE, rows = list.slice(from, from + TM_PAGE);
      const th = tmCols.map(([key, lab]) => { const on = tmSort.k === key; return `<th aria-sort="${on ? (dir > 0 ? 'ascending' : 'descending') : 'none'}"><button type="button" class="tm-sort${on ? ' on' : ''}" data-sort="${key}" data-tip="${esc(t('tm_sort_tip'))}">${t(lab) === lab ? lab : t(lab)}${on ? `<span class="tm-arr">${dir > 0 ? '↑' : '↓'}</span>` : ''}</button></th>`; }).join('');
      const nums = Array.from({ length: pages }, (_, i) => i + 1).map((n) => `<button type="button" class="btn sm${n === tmPage ? ' primary' : ' ghost'}" data-pg="${n}" ${n === tmPage ? 'aria-current="page"' : ''}>${n}</button>`).join('');
      box.innerHTML = list.length ? `<div class="table-wrap"><table class="t tm-table"><thead><tr>${th}<th></th></tr></thead><tbody>${rows.map(tmRow).join('')}</tbody></table></div>
        <div class="tm-pager"><span class="small muted">${t('tm_range', { from: from + 1, to: from + rows.length, total: list.length })}</span><span class="grow"></span>${pages > 1 ? `<button type="button" class="btn sm ghost icon" data-pg="${tmPage - 1}" ${tmPage === 1 ? 'disabled' : ''} data-tip="${esc(t('tm_prev'))}" aria-label="${esc(t('tm_prev'))}">${icon(S.lang === 'ar' ? 'fwd' : 'back')}</button>${nums}<button type="button" class="btn sm ghost icon" data-pg="${tmPage + 1}" ${tmPage === pages ? 'disabled' : ''} data-tip="${esc(t('tm_next'))}" aria-label="${esc(t('tm_next'))}">${icon(S.lang === 'ar' ? 'back' : 'fwd')}</button>` : ''}</div>` : `<div class="empty small">${t('tm_none')}</div>`;
      $$('[data-sort]', box).forEach((b) => (b.onclick = () => { tmSort = tmSort.k === b.dataset.sort ? { k: tmSort.k, dir: -tmSort.dir } : { k: b.dataset.sort, dir: 1 }; tmPage = 1; drawTeamList(); }));
      $$('[data-pg]', box).forEach((b) => (b.onclick = () => { tmPage = Number(b.dataset.pg); drawTeamList(); }));
      $$('[data-redit]', box).forEach((b) => (b.onclick = () => personDialog(team.find((x) => x.id === Number(b.dataset.redit)))));
      $$('[data-rdel]', box).forEach((b) => (b.onclick = async () => {
        const r0 = team.find((x) => x.id === Number(b.dataset.rdel)); if (!r0) return;
        if (!(await busy(null, () => api('DELETE', `/api/projects/${p.id}/resources/${r0.id}`)))) return;
        await reloadTeam();
        toast(t('tm_removed', { name: r0.name }), 'ok', { label: t('undo'), fn: async () => { await api('POST', `/api/projects/${p.id}/resources`, tmFields(r0)); await reloadTeam(); } });
      }));
    }
    function personDialog(r) {
      const isNew = !r, v0 = r || {};
      const f = (id, label, val) => `<label class="f">${label}<input type="text" id="${id}" value="${esc(val || '')}"></label>`;
      const orgs = [...new Set(team.map((x) => x.organization).filter(Boolean))].sort();
      const m = modal({ title: isNew ? t('tm_add_title') : t('tm_edit_title'), size: '', body: `<div class="form-grid">${f('pn_name', t('name'), v0.name)}${f('pn_role', t('role'), v0.role)}<label class="f">${t('tx_org')}<input type="text" id="pn_org" list="pnOrgs" value="${esc(v0.organization || '')}"><datalist id="pnOrgs">${orgs.map((o) => `<option value="${esc(o)}">`).join('')}</datalist></label>${f('pn_email', t('email'), v0.email)}${f('pn_teams', 'Teams', v0.teams_name)}${f('pn_jira', 'Jira', v0.jira_account)}</div><div class="small muted mt">${t('team_hint')}</div><div class="small tm-err" id="pnErr" role="alert" hidden></div>`, footer: `<button class="btn" data-close>${t('cancel')}</button><button class="btn primary" id="pnOk">${isNew ? t('add') : t('save')}</button>` });
      const g = (id) => m.$('#' + id).value.trim();
      m.$('#pn_name').focus();
      const submit = async () => {
        if (!g('pn_name')) { const e = m.$('#pnErr'); e.textContent = t('tm_name_req'); e.hidden = false; m.$('#pn_name').focus(); return; }
        const body = { name: g('pn_name'), role: g('pn_role'), organization: g('pn_org'), email: g('pn_email'), teams_name: g('pn_teams'), jira_account: g('pn_jira') };
        const res = await busy(m.$('#pnOk'), () => isNew ? api('POST', `/api/projects/${p.id}/resources`, body) : api('PUT', `/api/projects/${p.id}/resources/${r.id}`, body));
        if (!res) return;
        m.close();
        await reloadTeam();
        toast(isNew ? t('tm_added', { name: body.name }) : t('saved'), 'ok');
      };
      m.$('#pnOk').onclick = submit;
      m.el.addEventListener('keydown', (ev) => { if (ev.key === 'Enter' && ev.target.tagName === 'INPUT') { ev.preventDefault(); submit(); } });
    }
    async function extractFromSchedule(e) {
      const r = await busy(e.currentTarget, () => api('GET', `/api/projects/${p.id}/team/from-schedule`));
      if (!r) return;
      if (!r.people.length) { toast(t('tx_none')); return; }
      if (r.people.every((x) => x.in_team)) { toast(t('tx_all_in'), 'ok'); return; }
      const rows = r.people.map((x, i) => `<label class="tx-row${x.in_team ? ' in' : ''}"><input type="checkbox" data-i="${i}" ${x.in_team ? 'disabled' : x.group ? '' : 'checked'} aria-label="${esc(x.name)}"><span class="tx-name"><b>${esc(x.name)}</b>${x.organization ? `<span class="chip">${esc(x.organization)}</span>` : ''}${x.group && !x.in_team ? `<span class="chip amber">${t('tx_group')}</span>` : ''}</span><span class="small muted tx-n">${t('tx_tasks', { n: x.tasks })}</span>${x.in_team ? `<span class="chip green">${t('tx_in_team')}</span>` : ''}</label>`).join('');
      const m = modal({ title: t('tx_title'), size: '', body: `<p class="small muted">${t('tx_intro', { n: r.people.length })}</p><div class="tx-list">${rows}</div>`, footer: `<button class="btn" data-close>${t('cancel')}</button><button class="btn primary" id="txOk"></button>` });
      const chosen = () => [...m.el.querySelectorAll('.tx-row input:checked:not(:disabled)')].map((c) => r.people[+c.dataset.i]);
      const sync = () => { const n = chosen().length; const b = m.$('#txOk'); b.innerHTML = `${icon('plus')}${t('tx_add', { n })}`; b.disabled = !n; };
      m.el.addEventListener('change', (ev) => { if (ev.target.closest('.tx-row')) sync(); }); sync();
      m.$('#txOk').onclick = async () => {
        const people = chosen().map((x) => ({ name: x.name, organization: x.organization }));
        const res = await busy(m.$('#txOk'), () => api('POST', `/api/projects/${p.id}/team/from-schedule`, { people }));
        if (!res) return;
        m.close();
        await reloadTeam();
        const ids = res.added.map((x) => x.id);
        toast(t('tx_added', { n: ids.length }), 'ok', { label: t('undo'), fn: async () => { for (const id of ids) await api('DELETE', `/api/projects/${p.id}/resources/${id}`); await reloadTeam(); } });
      };
    }
    function draw() {
      if (stale(token)) return;
      root.innerHTML = `<div class="page set-page"><div class="col gap-lg set-cols">
        <div class="card"><div class="card-head"><h3>${t('general')}</h3></div><div class="row gap-lg wrap" style="align-items:flex-start"><div style="width:160px"><div class="small muted" style="margin-bottom:6px">${t('client_logo')}</div><div style="height:90px;border:1px solid var(--border);border-radius:10px;display:grid;place-items:center;background:var(--surface-2);overflow:hidden">${proj.client_logo ? `<img src="${esc(proj.client_logo)}" alt="" style="max-width:100%;max-height:100%;object-fit:contain">` : `<span class="faint small">${t('no_logo')}</span>`}</div><label class="btn sm mt" style="width:100%;justify-content:center"><input type="file" id="logoF" accept="image/*" class="hidden">${icon('upload')}${t('upload_logo')}</label></div>
          <div class="grow form-grid"><label class="f">${t('project_name')}<input type="text" id="s_name" value="${esc(proj.name)}"></label><label class="f">${t('project_code')}<input type="text" id="s_code" value="${esc(proj.code || '')}"></label><label class="f">${t('client')}<input type="text" id="s_client" value="${esc(proj.client || '')}"></label>
          <label class="f">${t('currency')}<input type="text" id="s_cur" value="${esc(proj.currency || '')}" maxlength="3" style="text-transform:uppercase"></label><label class="f">${t('project_value')}<input type="number" id="s_val" value="${proj.value ?? ''}"></label><label class="f">${t('status')}<select id="s_status"><option value="active" ${proj.status === 'active' ? 'selected' : ''}>${t('active')}</option><option value="archived" ${proj.status === 'archived' ? 'selected' : ''}>${t('archived')}</option></select></label>
          <label class="f">${t('start')}<input type="date" id="s_start" value="${proj.start_date || ''}"></label><label class="f">${t('finish')}<input type="date" id="s_end" value="${proj.end_date || ''}"></label></div></div><div class="row mt"><button class="btn primary" id="saveGen">${t('save')}</button></div></div>
        <div class="card"><div class="card-head"><h3>${t('working_time')}</h3></div><div class="row wrap" style="gap:14px">${DAYS.map((d) => `<label class="check"><input type="checkbox" data-day="${d}" ${proj.work_days.includes(d) ? 'checked' : ''}>${dayName(d)}</label>`).join('')}</div>
          <div class="form-grid mt" style="max-width:420px"><label class="f">${t('work_start')}<input type="time" id="s_ws" value="${proj.work_start || '08:00'}"></label><label class="f">${t('work_end')}<input type="time" id="s_we" value="${proj.work_end || '17:00'}"></label></div>
          <div class="mt"><div class="small muted" style="margin-bottom:6px">${t('holidays')}</div><div class="row wrap" id="hols">${proj.holidays.map((h) => `<span class="chip">${h} <a href="#" data-rmh="${h}">${icon('x')}</a></span>`).join('') || `<span class="small faint">${t('no_holidays')}</span>`}<input type="date" id="holNew" style="width:auto"><button class="btn sm" id="holAdd">${t('add')}</button></div></div>
          <div class="small muted mt">${t('calendar_note')}</div><div class="row mt"><button class="btn primary" id="saveCal">${t('save')}</button></div></div>
        <div class="card" id="teamCard"></div>
        <div class="card"><div class="card-head"><h3>${t('pl_title')}</h3></div><div class="small muted mb">${t('pl_hint')}</div><div class="form-grid"><label class="f">${t('pl_sp')}<input type="url" id="s_sp" value="${esc(proj.sharepoint_url || '')}" placeholder="https://company.sharepoint.com/sites/project"></label><label class="f">${t('pl_jira')}<input type="url" id="s_jiraurl" value="${esc(proj.jira_url || '')}" placeholder="https://company.atlassian.net/browse/PROJ"></label></div>
          <div class="row mt"><button class="btn primary" id="saveLinks">${t('save')}</button><span class="small muted">${t('pl_conn_note')} <a href="#/account">${t('pl_conn_go')}</a></span></div></div>
        <div class="card"><div class="card-head"><h3>${t('integrations')}</h3></div><div class="form-grid"><label class="f">${t('jira_key')}<input type="text" id="s_jira" value="${esc(proj.jira_key || '')}" placeholder="PROJ"></label><label class="f">${t('teams_channel')}<input type="text" id="s_teams" value="${esc(proj.teams_channel || '')}" placeholder="teamId/channelId"></label></div>
          <div class="row mt" style="gap:16px"><label class="switch"><input type="checkbox" id="s_auto" ${proj.auto_apply ? 'checked' : ''}><span></span></label><div class="grow"><b>${t('auto_apply')}</b><div class="small muted">${t('auto_apply_hint')}</div></div><label class="f" style="width:130px">${t('threshold')} %<input type="number" id="s_thr" min="50" max="100" value="${Math.round((proj.auto_threshold || 0.9) * 100)}"></label></div>
          <div class="row mt"><button class="btn primary" id="saveInt">${t('save')}</button></div></div>
        ${PM.data.projectCards(proj)}
        <div class="card"><div class="card-head"><h3 style="color:var(--danger)">${t('danger_zone')}</h3></div><div class="row"><div class="grow small muted">${proj.can_delete === false ? t('delete_project_pm_only') : t('delete_project_hint')}</div>${proj.can_delete === false ? '' : `<button class="btn danger" id="delProj">${icon('trash')}${t('delete_project')}</button>`}</div></div></div></div>`;
      bind();
      drawTeam();
      PM.data.bindProject(root, proj);
    }
    function bind() {
      const v = (id) => $('#' + id, root).value;
      $('#saveGen', root).onclick = (e) => save({ name: v('s_name'), code: v('s_code'), client: v('s_client'), currency: v('s_cur').toUpperCase(), value: v('s_val'), status: v('s_status'), start_date: v('s_start'), end_date: v('s_end') }, e.currentTarget);
      $('#logoF', root).onchange = async (e) => { const f = e.target.files[0]; if (!f) return; const fd = new FormData(); fd.append('file', f); const r = await busy(null, () => api('POST', `/api/projects/${p.id}/logo`, fd)); if (r) { proj = { ...proj, ...r.project }; S.project = proj; toast(t('saved'), 'ok'); PM.projectView(p.id, 'settings', new URLSearchParams()); } };
      $('#saveLinks', root).onclick = (e) => save({ sharepoint_url: v('s_sp'), jira_url: v('s_jiraurl') }, e.currentTarget);
      $('#saveCal', root).onclick = (e) => save({ work_days: $$('[data-day]:checked', root).map((c) => Number(c.dataset.day)), work_start: v('s_ws'), work_end: v('s_we'), holidays: proj.holidays }, e.currentTarget);
      $('#holAdd', root).onclick = async () => { const d = v('holNew'); if (!d) return; const r = await save({ holidays: [...proj.holidays, d] }); if (r) draw(); };
      $$('[data-rmh]', root).forEach((a) => (a.onclick = async (e) => { e.preventDefault(); const r = await save({ holidays: proj.holidays.filter((h) => h !== a.dataset.rmh) }); if (r) draw(); }));
      $('#saveInt', root).onclick = (e) => save({ jira_key: v('s_jira'), teams_channel: v('s_teams'), auto_apply: $('#s_auto', root).checked, auto_threshold: Number(v('s_thr')) / 100 }, e.currentTarget);
      const delBtn = $('#delProj', root);
      if (delBtn) delBtn.onclick = async () => { if (await confirmDlg({ title: t('delete_project'), message: t('confirm_delete_project', { name: esc(proj.name) }), ok: t('delete_project'), danger: true })) { const r = await busy(null, () => api('DELETE', `/api/projects/${p.id}`)); if (r) location.hash = '#/projects'; } };
    }
    draw();
  };
})();
