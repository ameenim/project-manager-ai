/* Export an overview dashboard as a report in Word, PowerPoint or Excel.
   Each chosen widget becomes one section with a chart and its table. Excel also gets sheets of rows. */
(function () {
  'use strict';
  const PM = window.PM;
  const { esc, t, icon, $, $$, api, toast } = PM;
  const DOC_ROWS = 12; // longest table inside a Word page or a slide, Excel has every row

  // column definitions for the Excel row sheets, in the same order the server writes them
  const COL = (h, kind, w) => ({ h, kind: kind || 'text', w: w || 16 });
  const SHEETS = [
    ['projects', 'Projects', [COL('Project', 'text', 30), COL('Client', 'text', 22), COL('Code', 'text', 12), COL('Status', 'text', 12), COL('Health', 'text', 16), COL('Progress', 'pct', 11), COL('Planned', 'pct', 11), COL('SPI', 'dec', 9), COL('Tasks', 'int', 9), COL('Overdue', 'int', 10), COL('Open risks', 'int', 11), COL('Currency', 'text', 10), COL('Value', 'money', 15), COL('Start', 'date', 13), COL('End', 'date', 13), COL('Forecast end', 'date', 14), COL('Slip days', 'int', 10), COL('Pending review', 'int', 14)]],
    ['tasks', 'Tasks', [COL('Project', 'text', 26), COL('WBS', 'text', 9), COL('Phase', 'text', 22), COL('Task', 'text', 40), COL('Start', 'date', 13), COL('Finish', 'date', 13), COL('Days', 'int', 8), COL('Progress', 'pct', 11), COL('Status', 'text', 14), COL('Owner', 'text', 18), COL('Critical', 'text', 10), COL('Milestone', 'text', 11), COL('Predecessors', 'text', 16), COL('Notes', 'text', 36)]],
    ['payments', 'Payments', [COL('Project', 'text', 26), COL('Payment', 'text', 34), COL('Due', 'date', 13), COL('Amount', 'money', 15), COL('Currency', 'text', 10), COL('Percent', 'dec', 10), COL('State', 'text', 12), COL('Status', 'text', 14), COL('Late', 'text', 8)]],
    ['deliverables', 'Deliverables', [COL('Project', 'text', 26), COL('Deliverable', 'text', 38), COL('Due', 'date', 13), COL('State', 'text', 12), COL('Status', 'text', 14), COL('Late', 'text', 8), COL('Outcome', 'text', 36)]],
    ['requirements', 'Requirements', [COL('Project', 'text', 26), COL('Requirement', 'text', 46), COL('Category', 'text', 18), COL('Priority', 'text', 12), COL('State', 'text', 12)]],
    ['risks', 'Risks', [COL('Project', 'text', 26), COL('Risk', 'text', 38), COL('Category', 'text', 16), COL('Probability', 'text', 13), COL('Impact', 'text', 11), COL('Level', 'text', 11), COL('State', 'text', 12), COL('Owner', 'text', 18), COL('Response', 'text', 18), COL('Mitigation', 'text', 40)]],
    ['team', 'Team', [COL('Project', 'text', 26), COL('Name', 'text', 24), COL('Role', 'text', 22), COL('Email', 'text', 30), COL('Open tasks', 'int', 12), COL('Late tasks', 'int', 12)]],
    ['workload', 'Workload', [COL('Project', 'text', 26), COL('Owner', 'text', 24), COL('Done', 'int', 10), COL('In progress', 'int', 12), COL('Not started', 'int', 12), COL('Late', 'int', 10), COL('Total', 'int', 10)]],
    ['activity', 'Activity', [COL('Time', 'text', 18), COL('Project', 'text', 26), COL('Actor', 'text', 20), COL('Action', 'text', 20), COL('Summary', 'text', 60)]],
  ];

  const num = (v) => { if (v === '' || v == null || typeof v === 'boolean') return false; const n = Number(String(v).replace(/[,%]/g, '')); return Number.isFinite(n); };
  const cell = (v) => ({ text: v == null ? '' : String(v) });

  // a widget table (header row plus rows) becomes a chart when it has numbers worth drawing
  function chartOf(title, csv) {
    const head = csv[0] || [], rows = csv.slice(1);
    if (rows.length < 2 || head.length < 2) return null;
    const cols = [];
    for (let c = 1; c < head.length; c++) if (rows.every((r) => num(r[c]))) cols.push(c);
    if (!cols.length) return null;
    const ctype = cols.length === 1 && rows.length <= 4 ? 'pie' : rows.length > 8 ? 'bar' : 'column';
    return { ctype, title, labels: rows.map((r) => r[0]), series: cols.slice(0, 6).map((c) => ({ name: String(head[c]), values: rows.map((r) => Number(String(r[c]).replace(/[,%]/g, ''))) })) };
  }
  // a page holds about eight columns. A table with many columns and few rows is turned on its side, otherwise the first columns stay.
  const MAXC = 8;
  function tableOf(csv) {
    if (!csv || csv.length < 2) return null;
    let head = csv[0].map(String), all = csv.slice(1), cut = 0;
    if (head.length > MAXC && all.length <= MAXC) {
      const rows0 = all;
      all = head.slice(1).map((h, c) => [h, ...rows0.map((r) => r[c + 1])]);
      head = [head[0], ...rows0.map((r) => String(r[0]))];
    }
    if (head.length > MAXC) { cut = head.length - MAXC; head = head.slice(0, MAXC); all = all.map((r) => r.slice(0, MAXC)); }
    const rows = all.slice(0, DOC_ROWS);
    return { t: 'table', head: head.map((h) => [cell(h)]), rows: rows.map((r) => head.map((_, c) => [cell(r[c])])), more: all.length - rows.length, cut };
  }

  function filterText(f) {
    const L = [];
    if (f.y) L.push(`${t('wfl_year')} ${f.y}`);
    if (f.m) L.push(`${t('wfl_month')} ${f.m}`); else if (f.q) L.push(`Q${f.q}`);
    if (f.s) L.push(t('gf_s_' + f.s));
    if (f.h) L.push(t('health_' + f.h));
    if (f.cur) L.push(f.cur);
    if (f.c) L.push(f.c);
    if (f.pm && f.pm.length) L.push(t('gf_manager') + ' ' + f.pm.length);
    if (f.pg && f.pg.length) L.push(t('gf_program') + ' ' + f.pg.length);
    if (f.p && f.p.length) L.push(t('gf_n_projects', { n: f.p.length }));
    return L.join(', ');
  }

  // Read each widget as it is on screen: the same table the widget exports and the same chart picture.
  // This keeps the report equal to the dashboard, including the widget filters and the overview filters.
  async function sections(items, ctx) {
    const out = []; let kpis = [];
    for (const it of items) {
      try {
        const live = ctx.live(it.id), info = live && live.info;
        if (!info) continue;
        if (info.kpis) { kpis = info.kpis.slice(0, 6); continue; }
        const csv = typeof info.csv === 'function' ? info.csv() : null;
        if (!Array.isArray(csv) || csv.length < 2 || !Array.isArray(csv[0])) continue;
        const clean = csv.map((row) => (Array.isArray(row) ? row : [row]));
        let image = null;
        try { image = await PM.dash.h.rasterSvg(live.body); } catch (e) { image = null; }
        const table = clean.length >= 2 ? tableOf(clean) : null;
        let chart = null;
        if (!image) { try { chart = clean.length >= 3 ? chartOf(it.label, clean) : null; } catch (e) { chart = null; } }
        if (!table && !image && !chart) continue;
        out.push({ heading: String(it.label || it.id), chart, image, table, csv: clean });
      } catch (e) { console.warn('Widget skipped in report', it.id, e); }
    }
    return { sections: out, kpis };
  }

  function open(o) {
    const portfolio = o.scope === 'portfolio', f = PM.dashFilters.get(o.fkey), on = PM.dashFilters.isOn(f);
    const items = o.items;
    const FM = [['docx', 'Word', 'file'], ['pptx', 'PowerPoint', 'cols'], ['xlsx', 'Excel', 'list']];
    const m = PM.modal({ title: t('ex_title'), size: 'lg', body: `<div class="ex">
      <section class="ex-sec"><h3 class="ex-h">${esc(t('ex_format'))}</h3>
        <div class="ex-fmt" id="exFmt" role="radiogroup" aria-label="${esc(t('ex_format'))}">${FM.map(([k, l, ic], i) => `<button type="button" role="radio" data-f="${k}" aria-checked="${i === 0}" class="ex-card${i === 0 ? ' on' : ''}"><span class="ex-ic">${icon(ic)}</span><span class="ex-t">${l}</span><span class="ex-d small muted">${esc(t('ex_hint_' + k))}</span></button>`).join('')}</div></section>
      <section class="ex-sec"><div class="row ex-bar"><h3 class="ex-h grow">${esc(t('ex_include'))}<span class="ex-n small muted" id="exCount"></span></h3><button type="button" class="btn sm ghost" id="exAll">${esc(t('ex_all'))}</button><button type="button" class="btn sm ghost" id="exNone">${esc(t('ex_none'))}</button></div>
        <div class="ex-list" id="exList">${items.map((x) => `<label class="ex-opt"><input type="checkbox" data-id="${esc(x.id)}" checked><span>${esc(x.label)}</span></label>`).join('')}</div></section>
      <button type="button" class="ex-note small ${on ? 'on' : ''}" id="exNote" aria-expanded="false" aria-controls="exFlt" title="${esc(t('ex_filters_edit'))}">${icon('filter')}<span class="grow" id="exNoteT">${esc(on ? t('ex_filters_on', { f: filterText(f) }) : t('ex_filters_off'))}</span><span class="ex-edit">${esc(t('ex_filters_edit'))}${icon('chev_d')}</span></button>
      <div class="ex-flt" id="exFlt" hidden></div>
      <div class="small ex-err" id="exErr" role="alert" hidden></div></div>`,
      footer: `<button class="btn" data-close>${esc(t('cancel'))}</button><button class="btn" id="exMail">${icon('mail')}${esc(t('em_send'))}</button><button class="btn primary" id="exGo">${icon('file')}${esc(t('ex_go'))}</button>` });
    let fmt = 'docx';
    const count = () => { const n = $$('#exList input:checked', m.el).length; $('#exCount', m.el).textContent = ` ${n}/${items.length}`; };
    $('#exFmt', m.el).onclick = (e) => { const b = e.target.closest('[data-f]'); if (!b) return; fmt = b.dataset.f; $$('#exFmt .ex-card', m.el).forEach((x) => { const on2 = x === b; x.classList.toggle('on', on2); x.setAttribute('aria-checked', String(on2)); }); };
    $('#exList', m.el).onchange = count; count();
    const setAll = (v) => { $$('#exList input', m.el).forEach((i) => (i.checked = v)); count(); };
    $('#exAll', m.el).onclick = () => setAll(true); $('#exNone', m.el).onclick = () => setAll(false);
    // the filter note opens the same filters as the overview. Edits apply to the overview too and the report follows them.
    let bar = null, pending = Promise.resolve();
    const showNote = () => {
      const cur = PM.dashFilters.get(o.fkey), nowOn = PM.dashFilters.isOn(cur), n = $('#exNote', m.el);
      n.classList.toggle('on', nowOn); $('#exNoteT', m.el).textContent = nowOn ? t('ex_filters_on', { f: filterText(cur) }) : t('ex_filters_off');
    };
    $('#exNote', m.el).onclick = () => {
      const box = $('#exFlt', m.el), n = $('#exNote', m.el), open2 = box.hidden;
      box.hidden = !open2; n.setAttribute('aria-expanded', String(open2));
      if (open2 && !bar) {
        bar = PM.dashFilters.mountBar(box, { key: o.fkey, scope: o.scope, d: o.ctx.data, onChange: (nf, prev) => {
          showNote();
          pending = Promise.resolve(o.apply ? o.apply(nf, prev) : null).then(() => { if (bar) bar.update(o.ctx.data); showNote(); });
        } });
      }
    };
    const runExport = async (share) => {
      const ids = new Set($$('#exList input:checked', m.el).map((i) => i.dataset.id)), err = $('#exErr', m.el), go = $('#exGo', m.el);
      if (!ids.size) { err.textContent = t('ex_need_one'); err.hidden = false; return; }
      err.hidden = true; go.disabled = true; go.setAttribute('aria-busy', 'true');
      try {
        await pending;
        const qs = PM.dashFilters.query(o.fkey);
        const rd = await api('GET', o.reportUrl + qs);
        const d = o.ctx.data, S = await sections(items.filter((x) => ids.has(x.id)), o.ctx);
        const today = new Date().toISOString().slice(0, 10);
        const proj = portfolio ? t('ex_scope_portfolio') : (d.project && d.project.name) || '';
        const title = portfolio ? t('ex_t_portfolio') : `${t('ex_t_project')} ${proj}`.trim();
        const meta = { project: proj, client: portfolio ? '' : (d.project && d.project.client) || '', code: portfolio ? '' : (d.project && d.project.code) || '', date: today, pm: PM.state.user && PM.state.user.name || '', filters: rd.filter_text || (PM.dashFilters.isOn(PM.dashFilters.get(o.fkey)) ? filterText(PM.dashFilters.get(o.fkey)) : '') };
        const g = { format: fmt, title, type_title: portfolio ? t('ex_t_portfolio') : t('ex_t_project'), meta, doc_type: 'dashboard', content: '', dashboard: { kpis: S.kpis, sections: S.sections, data: fmt === 'xlsx' ? dataOf(rd, o.mode()) : null } };
        if (share) {
          go.disabled = false; go.removeAttribute('aria-busy');
          PM.email.open({ build: () => PM.exporter.build(g), title, kind: 'report', project_id: portfolio ? '' : (d.project && d.project.id) || '', project_name: proj, report_type: items.filter((x) => ids.has(x.id)).map((x) => x.label || x.id).slice(0, 4).join(', '), period: (meta.filters || '').slice(0, 80) });
          return;
        }
        const r = await PM.exporter.download(g);
        m.close(); toast(t('ex_ready') + ': ' + r.filename, 'ok');
      } catch (e) { console.error('Report export failed', e); err.textContent = t('ex_failed') + (e && e.message ? ' (' + String(e.message).slice(0, 140) + ')' : ''); err.hidden = false; go.disabled = false; go.removeAttribute('aria-busy'); }
    };
    $('#exGo', m.el).onclick = () => runExport(false);
    const mailBtn = $('#exMail', m.el); if (!PM.email) mailBtn.hidden = true; else mailBtn.onclick = () => runExport(true);
  }

  // row tables for Excel. Money columns also get an amount converted to the display currency.
  function dataOf(rd, mode) {
    const tables = [];
    for (const [key, name, cols] of SHEETS) {
      const rows = rd.tables && rd.tables[key];
      if (!rows || !rows.length) continue;
      tables.push({ name, cols, rows, conv: mode && mode !== 'native' ? mode : null, key });
    }
    return { tables, truncated: !!rd.truncated, cap: rd.cap, filters: rd.filter_text || '' };
  }

  PM.dashReport = { open, chartOf, tableOf, filterText, SHEETS, DOC_ROWS };
})();
