/* Organization screens: Structure, People and Plan and governance. Loaded with app_org.js the first time one is opened.
   Each screen reads what its role may see. The Admin manages people and the plan and sees counts only, a PMO Director and an
   Admin shape the structure, a Program Manager places projects inside their own program, everyone else reads. */
(function () {
  'use strict';
  const PM = window.PM;
  const { esc, t, icon } = PM;
  const S = PM.state;
  const $c = () => document.getElementById('content');
  const $ = (s, r) => (r || document).querySelector(s);
  const $$ = (s, r) => [...(r || document).querySelectorAll(s)];
  const api = (...a) => PM.api(...a);
  const fail = (e) => PM.toast(e.message, 'err');

  Object.assign(PM.I18N.en, {
    os_title: 'Structure', os_crumb: 'Organization', os_sub_manage: 'Portfolios, programs and projects of {org}. Select a row to see its details.',
    os_sub_place: 'The programs you run and their projects. Place projects and choose who manages them.', os_sub_read: 'Portfolios, programs and projects you can see. Read only.',
    os_add_portfolio: 'Add portfolio', os_add_program: 'Add program', os_add_project: 'Add project', os_name: 'Name', os_add: 'Add',
    os_col_name: 'Name', os_col_health: 'Health', os_col_owner: 'Owner', os_col_progress: 'Progress',
    os_kind_portfolio: 'Portfolio', os_kind_program: 'Program', os_kind_project: 'Project', os_expand: 'Expand', os_collapse: 'Collapse',
    os_no_owner: 'No owner yet', os_unplaced_kind: 'Not placed',
    os_tray: 'Not placed yet', os_tray_hint: 'Drag a project onto a program, or choose where it goes.', os_tray_hint_read: 'These projects are not in a program yet.', os_tray_empty: 'Every project has a place.',
    os_move_to: 'Move to', os_choose_program: 'Choose a program', os_choose_manager: 'Choose a manager',
    os_moved: 'Project moved', os_undo: 'Undo', os_saved: 'Saved', os_renamed: 'Renamed', os_added: 'Added',
    os_open_numbers: 'Open numbers', os_open_project: 'Open project', os_rename: 'Rename', os_in_portfolio: 'Portfolio', os_no_portfolio: 'No portfolio', os_lead: 'Program Manager', os_lead_hint: 'Program Managers are set in People.',
    os_change_people: 'Open People', os_programs_in: 'Programs', os_projects_in: 'Projects', os_none_inside: 'Nothing inside yet.',
    os_restricted: 'Your role manages the structure and does not read project numbers.', os_close_portfolio_confirm: 'Close this portfolio? Its programs and projects return to the organization level.',
    os_empty: 'No portfolios or programs yet. Add a program to start.', os_no_access: 'You have no role in an organization yet.', os_drop_here: 'Drop to place here', os_manager: 'Project Manager',
    op_title: 'People', op_sub_admin: 'Invite people, change roles and hand projects over.', op_sub_read: 'Everyone in {org} and their roles. Only an Admin changes roles.',
    op_members: 'Members', op_invited: 'Invited', op_handover: 'Waiting for handover', op_invite: 'Invite people', op_edit: 'Edit', op_save: 'Save', op_cancel: 'Cancel', op_role_saved: 'Role updated',
    op_col_name: 'Name', op_col_role: 'Role', op_col_scope: 'Scope', op_whole: 'Whole organization', op_you: 'You', op_none_invited: 'No pending invitations.',
    op_invite_title: 'Invite people', op_email: 'Email address', op_role: 'Role', op_program: 'Program', op_portfolio: 'Portfolio', op_send: 'Send invite', op_sent: 'Invitation sent',
    op_need_program: 'Add a program first. A Program Manager runs one program.', op_role_admin_d: 'Manages people, seats, AI units and security. Does not read project numbers.',
    op_role_pmo_director_d: 'Sets up the structure and reads numbers across the organization.', op_role_program_manager_d: 'Runs one program and places its projects.',
    op_role_project_manager_d: 'Runs projects and works inside them.', op_role_viewer_d: 'Reads numbers across the organization or one portfolio and changes nothing.', op_role_auditor_d: 'Reads the audit trail only. Enterprise plan.',
    op_scope_program: 'Program {name}', op_scope_portfolio: 'Portfolio view', op_handover_hint: 'Choose the Project Manager who takes each project.',
    ol_title: 'Plan and governance', ol_sub: 'Seats, shared AI units, security and billing for {org}.', ol_tab_plan: 'Seats and AI units', ol_tab_security: 'Security and audit', ol_tab_billing: 'Billing history', ol_read_only: 'Only an Admin changes the plan.',
  });
  Object.assign(PM.I18N.ar, {
    os_title: 'الهيكل', os_crumb: 'المؤسسة', os_sub_manage: 'محافظ وبرامج ومشاريع {org}. اختر صفا لرؤية تفاصيله.',
    os_sub_place: 'البرامج التي تديرها ومشاريعها. ضع المشاريع واختر من يديرها.', os_sub_read: 'المحافظ والبرامج والمشاريع التي يمكنك رؤيتها. للقراءة فقط.',
    os_add_portfolio: 'إضافة محفظة', os_add_program: 'إضافة برنامج', os_add_project: 'إضافة مشروع', os_name: 'الاسم', os_add: 'إضافة',
    os_col_name: 'الاسم', os_col_health: 'الحالة', os_col_owner: 'المسؤول', os_col_progress: 'التقدم',
    os_kind_portfolio: 'محفظة', os_kind_program: 'برنامج', os_kind_project: 'مشروع', os_expand: 'توسيع', os_collapse: 'طي',
    os_no_owner: 'لا يوجد مسؤول بعد', os_unplaced_kind: 'غير موضوع',
    os_tray: 'لم توضع بعد', os_tray_hint: 'اسحب مشروعا إلى برنامج أو اختر مكانه.', os_tray_hint_read: 'هذه المشاريع ليست في برنامج بعد.', os_tray_empty: 'لكل مشروع مكانه.',
    os_move_to: 'النقل إلى', os_choose_program: 'اختر برنامجا', os_choose_manager: 'اختر مديرا',
    os_moved: 'تم نقل المشروع', os_undo: 'تراجع', os_saved: 'تم الحفظ', os_renamed: 'تمت إعادة التسمية', os_added: 'تمت الإضافة',
    os_open_numbers: 'فتح الأرقام', os_open_project: 'فتح المشروع', os_rename: 'إعادة التسمية', os_in_portfolio: 'المحفظة', os_no_portfolio: 'بلا محفظة', os_lead: 'مدير البرنامج', os_lead_hint: 'يُعيَّن مديرو البرامج من صفحة الأشخاص.',
    os_change_people: 'فتح الأشخاص', os_programs_in: 'البرامج', os_projects_in: 'المشاريع', os_none_inside: 'لا شيء بداخلها بعد.',
    os_restricted: 'دورك يدير الهيكل ولا يطلع على أرقام المشاريع.', os_close_portfolio_confirm: 'هل تريد إغلاق هذه المحفظة؟ تعود برامجها ومشاريعها إلى مستوى المؤسسة.',
    os_empty: 'لا توجد محافظ أو برامج بعد. أضف برنامجا للبدء.', os_no_access: 'ليس لك دور في مؤسسة بعد.', os_drop_here: 'أفلت هنا للوضع', os_manager: 'مدير المشروع',
    op_title: 'الأشخاص', op_sub_admin: 'ادعُ الأشخاص وغيّر الأدوار وسلّم المشاريع.', op_sub_read: 'كل من في {org} وأدوارهم. المدير وحده يغيّر الأدوار.',
    op_members: 'الأعضاء', op_invited: 'المدعوون', op_handover: 'بانتظار التسليم', op_invite: 'دعوة أشخاص', op_edit: 'تعديل', op_save: 'حفظ', op_cancel: 'إلغاء', op_role_saved: 'تم تحديث الدور',
    op_col_name: 'الاسم', op_col_role: 'الدور', op_col_scope: 'النطاق', op_whole: 'المؤسسة كاملة', op_you: 'أنت', op_none_invited: 'لا توجد دعوات معلقة.',
    op_invite_title: 'دعوة أشخاص', op_email: 'البريد الإلكتروني', op_role: 'الدور', op_program: 'البرنامج', op_portfolio: 'المحفظة', op_send: 'إرسال الدعوة', op_sent: 'تم إرسال الدعوة',
    op_need_program: 'أضف برنامجا أولا. يدير مدير البرنامج برنامجا واحدا.', op_role_admin_d: 'يدير الأشخاص والمقاعد ووحدات الذكاء الاصطناعي والأمان. لا يطلع على أرقام المشاريع.',
    op_role_pmo_director_d: 'يجهّز الهيكل ويطلع على الأرقام في كل المؤسسة.', op_role_program_manager_d: 'يدير برنامجا واحدا ويضع مشاريعه.',
    op_role_project_manager_d: 'يدير المشاريع ويعمل داخلها.', op_role_viewer_d: 'يطلع على الأرقام في المؤسسة أو في محفظة واحدة ولا يغيّر شيئا.', op_role_auditor_d: 'يقرأ سجل التدقيق فقط. خطة المؤسسات.',
    op_scope_program: 'البرنامج {name}', op_scope_portfolio: 'عرض محفظة', op_handover_hint: 'اختر مدير المشروع الذي يتسلم كل مشروع.',
    ol_title: 'الخطة والحوكمة', ol_sub: 'المقاعد ووحدات الذكاء الاصطناعي المشتركة والأمان والفوترة لـ {org}.', ol_tab_plan: 'المقاعد ووحدات الذكاء الاصطناعي', ol_tab_security: 'الأمان والتدقيق', ol_tab_billing: 'سجل الفوترة', ol_read_only: 'المدير وحده يغيّر الخطة.',
  });

  const ROLE_ORDER = ['admin', 'pmo_director', 'program_manager', 'project_manager', 'viewer', 'auditor'];
  const roleName = (r) => t('org_role_' + r);
  const money = (c) => (Math.abs(c) / 100).toFixed(2);
  const pl = (n, k) => t(n === 1 ? k + '_1' : k, { n });
  const loading = () => { $c().innerHTML = `<div class="page org-page"><div class="card">${PM.skeleton ? PM.skeleton.list(4) : ''}</div></div>`; };
  const head = (crumb, title, sub, actions) => `<div class="page-head"><div class="grow"><div class="small muted">${esc(t('os_crumb'))} / ${esc(crumb)}</div><h1>${esc(title)}</h1><p class="muted">${esc(sub || '')}</p></div>${actions ? `<div class="row wrap">${actions}</div>` : ''}</div>`;
  const failPage = (e) => { $c().innerHTML = `<div class="page org-page"><div class="card empty">${esc(e.message)}</div></div>`; };

  // A side panel for one thing at a time. It closes on Escape, on a click outside and returns focus to what opened it.
  let panel = null;
  function openPanel(title, sub, body, bind) {
    if (panel) panel.close();
    const back = document.activeElement;
    const el = document.createElement('div');
    el.className = 'drawer-ov';
    el.innerHTML = `<aside class="drawer sm" role="dialog" aria-modal="true" aria-label="${esc(title)}"><header class="drawer-h"><div class="grow"><div class="drawer-t">${esc(title)}</div><div class="small muted">${esc(sub || '')}</div></div><button class="btn ghost icon" data-x type="button" aria-label="${esc(t('close'))}" data-tip="${esc(t('close'))}">${icon('x')}</button></header><div class="drawer-b org-page" id="orgPanel">${body}</div></aside>`;
    (document.fullscreenElement || document.body).appendChild(el);
    requestAnimationFrame(() => el.classList.add('on'));
    const close = () => { if (!el.isConnected) return; el.remove(); document.removeEventListener('keydown', onKey); panel = null; if (back && back.isConnected) back.focus(); };
    const onKey = (e) => { if (e.key === 'Escape' && !document.querySelector('.overlay')) close(); };
    document.addEventListener('keydown', onKey);
    el.addEventListener('mousedown', (e) => { if (e.target === el) close(); });
    $('[data-x]', el).onclick = close;
    panel = { close, el, $: (s) => $(s, el), $$: (s) => $$(s, el), set: (h) => { $('#orgPanel', el).innerHTML = h; } };
    if (bind) bind(panel);
    const first = $('input, select, button:not([data-x])', $('#orgPanel', el)); (first || $('[data-x]', el)).focus();
    return panel;
  }

  const worst = (l) => (l.some((p) => p.health === 'red') ? 'red' : l.some((p) => p.health === 'amber') ? 'amber' : l.some((p) => p.health === 'green') ? 'green' : null);
  const avg = (l) => { const v = l.filter((p) => p.progress != null).map((p) => p.progress); return v.length ? Math.round(v.reduce((a, b) => a + b, 0) / v.length) : null; };
  const bar = (v) => (v == null ? '' : `<span class="ow-bar"><span class="progress"><i style="width:${v}%"></i></span><span class="small muted">${v}%</span></span>`);

  // ---------------------------------------------------------------- Structure
  async function structure(wid) {
    PM.shell('org_structure', '');
    loading();
    let o, d, mb;
    const load = async () => { [o, d, mb] = await Promise.all([api('GET', `/api/orgs/${wid}`), api('GET', `/api/orgs/${wid}/structure`), api('GET', `/api/orgs/${wid}/members`)]); };
    try { await load(); } catch (e) { return failPage(e); }
    const key = `pm_os_open_${wid}`;
    let open;
    try { open = new Set(JSON.parse(sessionStorage.getItem(key) || 'null') || []); } catch (e) { open = new Set(); }
    if (!open.size) { d.portfolios.forEach((f) => open.add('f' + f.id)); if (d.projects.length <= 60) d.programs.forEach((g) => open.add('g' + g.id)); }
    const save = () => { try { sessionStorage.setItem(key, JSON.stringify([...open])); } catch (e) { /* storage may be blocked */ } };
    let flash = null, adding = null;

    const paint = () => {
      const { manage, place, numbers } = d.can;
      const wide = o.roles.some((r) => ['admin', 'pmo_director'].includes(r));
      const pms = mb.members.filter((x) => x.roles.includes('project_manager'));
      const projOf = (gid) => d.projects.filter((p) => p.program_id === gid);
      const progsOf = (fid) => d.programs.filter((g) => g.portfolio_id === fid);
      const loose = d.projects.filter((p) => p.program_id == null);
      const rows = [];
      const addRow = (r) => rows.push(r);
      const progRows = (g, depth) => {
        const ps = projOf(g.id), k = 'g' + g.id, isOpen = open.has(k);
        addRow({ key: k, kind: 'program', id: g.id, name: g.name, depth, kids: ps.length, open: isOpen, meta: pl(ps.length, 'ow_n_projects'), health: g.numbers ? worst(ps) : null, progress: g.numbers ? avg(ps) : null, owner: g.managers.map((m) => m.name).join(', ') || t('os_no_owner'), drop: place, canAddProject: place && o.roles.some((r) => ['pmo_director', 'program_manager'].includes(r)) });
        if (isOpen) ps.forEach((p) => addRow({ key: 'p' + p.id, kind: 'project', id: p.id, name: p.name, depth: depth + 1, meta: '', health: p.health || null, progress: p.progress == null ? null : p.progress, owner: p.manager || t('os_no_owner'), drag: place }));
      };
      d.portfolios.forEach((f) => {
        const gs = progsOf(f.id), all = gs.flatMap((g) => projOf(g.id)), k = 'f' + f.id, isOpen = open.has(k);
        addRow({ key: k, kind: 'portfolio', id: f.id, name: f.name, depth: 0, kids: gs.length, open: isOpen, meta: t('org_programs_n', { n: gs.length }), health: numbers ? worst(all) : null, progress: numbers ? avg(all) : null, owner: '', canAddProgram: manage });
        if (isOpen) gs.forEach((g) => progRows(g, 1));
      });
      // a program whose portfolio the person cannot see sits at the top level, so a Program Manager still finds it
      const seen = new Set(d.portfolios.map((f) => f.id));
      d.programs.filter((g) => g.portfolio_id == null || !seen.has(g.portfolio_id)).forEach((g) => progRows(g, 0));
      if (adding && adding.where === 'root') addRow({ key: 'new', kind: 'new', depth: 0, parent: null });
      const treeRows = [];
      rows.forEach((r) => { treeRows.push(r); if (adding && adding.where === r.key) treeRows.push({ key: 'new', kind: 'new', depth: r.depth + 1, parent: r }); });
      const iconOf = { portfolio: 'folder', program: 'grid', project: 'file', new: 'plus' };
      const rowHtml = (r) => {
        if (r.kind === 'new') return `<form class="os-row os-new-row" data-new style="--d:${r.depth}"><span class="os-ind"></span><span class="os-tg"></span><span class="os-ic">${icon('plus')}</span><input class="grow" name="n" maxlength="80" placeholder="${esc(t('os_name'))}" aria-label="${esc(t(adding.kind === 'portfolio' ? 'org_portfolio_name' : 'org_program_name'))}"><button class="btn primary sm" type="submit">${esc(t('os_add'))}</button><button class="btn sm" type="button" data-cancel>${esc(t('op_cancel'))}</button></form>`;
        const tg = r.kids ? `<button class="btn ghost icon sm os-tg" type="button" data-tg="${r.key}" aria-expanded="${r.open}" aria-label="${esc(t(r.open ? 'os_collapse' : 'os_expand'))} ${esc(r.name)}" data-tip="${esc(t(r.open ? 'os_collapse' : 'os_expand'))}"><span class="os-chev ${r.open ? 'open' : ''}">${icon('chev_r')}</span></button>` : '<span class="os-tg"></span>';
        const add = r.canAddProgram ? `<button class="btn ghost icon sm" type="button" data-addprog="${r.id}" aria-label="${esc(t('os_add_program'))}: ${esc(r.name)}" data-tip="${esc(t('os_add_program'))}">${icon('plus')}</button>` : r.canAddProject ? `<button class="btn ghost icon sm" type="button" data-addproj="${r.id}" aria-label="${esc(t('os_add_project'))}: ${esc(r.name)}" data-tip="${esc(t('os_add_project'))}">${icon('plus')}</button>` : '';
        return `<div class="os-row ${flash === r.key ? 'os-flash' : ''}" role="treeitem" aria-level="${r.depth + 1}" ${r.kids ? `aria-expanded="${r.open}"` : ''} data-key="${r.key}" data-kind="${r.kind}" data-id="${r.id}" ${r.drop ? 'data-drop="1"' : ''} ${r.drag ? 'draggable="true"' : ''} style="--d:${r.depth}">
          <span class="os-ind"></span>${tg}<span class="os-ic ${r.kind}">${icon(iconOf[r.kind])}</span>
          <button class="os-name" type="button" data-open="${r.key}"><span class="os-n">${esc(r.name)}</span><span class="small muted">${esc(t('os_kind_' + r.kind))}${r.meta ? ' · ' + esc(r.meta) : ''}</span></button>
          ${numbers ? `<span class="os-c os-h">${r.health ? PM.healthChip(r.health) : ''}</span><span class="os-c os-p">${bar(r.progress)}</span>` : ''}
          <span class="os-c os-o small">${esc(r.owner || '')}</span><span class="os-c os-a">${add}</span></div>`;
      };
      const tray = loose;
      const progOpts = (cur) => `<option value="">${esc(t('os_choose_program'))}</option>${wide && cur != null ? `<option value="none">${esc(t('gm_nopg'))}</option>` : ''}${d.programs.map((g) => `<option value="${g.id}" ${cur === g.id ? 'selected' : ''}>${esc(g.name)}</option>`).join('')}`;
      const trayHtml = tray.length || place ? `<aside class="os-tray card" id="osTray"><div class="row"><h3 class="grow">${esc(t('os_tray'))}</h3><span class="chip ${tray.length ? 'amber' : 'green'}">${tray.length}</span></div><p class="small muted">${esc(t(place ? 'os_tray_hint' : 'os_tray_hint_read'))}</p>
        ${tray.length ? tray.map((p) => `<div class="os-card ${flash === 'p' + p.id ? 'os-flash' : ''}" ${place ? 'draggable="true"' : ''} data-drag="${p.id}"><div class="row"><b class="grow">${esc(p.name)}</b>${p.health ? PM.healthChip(p.health) : ''}</div>
          ${place ? `<label class="f small">${esc(t('os_move_to'))}<select data-mv="${p.id}">${progOpts(null)}</select></label><label class="f small">${esc(t('os_manager'))}<select data-mg="${p.id}"><option value="">${esc(t(p.manager_id ? 'gm_none' : 'os_choose_manager'))}</option>${pms.map((u) => `<option value="${u.user_id}" ${p.manager_id === u.user_id ? 'selected' : ''}>${esc(u.name)}</option>`).join('')}</select></label>` : ''}</div>`).join('') : `<div class="os-ok">${icon('check')}<span>${esc(t('os_tray_empty'))}</span></div>`}</aside>` : '';
      const actions = (manage ? `<button class="btn ${o.roles.some((r) => ['pmo_director', 'program_manager'].includes(r)) ? '' : 'primary'}" type="button" id="osAddProgram">${icon('plus')}${esc(t('os_add_program'))}</button><button class="btn" type="button" id="osAddPortfolio">${icon('plus')}${esc(t('os_add_portfolio'))}</button>` : '')
        + (o.roles.some((r) => ['pmo_director', 'program_manager'].includes(r)) ? `<button class="btn primary" type="button" id="osNewProject">${icon('plus')}${esc(t('new_project'))}</button>` : '');
      const sub = manage ? t('os_sub_manage', { org: o.name }) : place ? t('os_sub_place') : t('os_sub_read');
      const cols = `<div class="os-head small muted" role="presentation"><span class="grow">${esc(t('os_col_name'))}</span>${numbers ? `<span class="os-c os-h">${esc(t('os_col_health'))}</span><span class="os-c os-p">${esc(t('os_col_progress'))}</span>` : ''}<span class="os-c os-o">${esc(t('os_col_owner'))}</span><span class="os-c os-a"></span></div>`;
      const empty = !d.portfolios.length && !d.programs.length && !adding;
      $c().innerHTML = `<div class="page org-page">${head(t('os_title'), t('os_title'), sub, actions)}
        <div class="os-wrap"><section class="card os-tree" role="tree" aria-label="${esc(t('os_title'))}">${cols}${empty ? `<div class="empty"><p>${esc(t('os_empty'))}</p></div>` : treeRows.map(rowHtml).join('')}${numbers ? '' : `<p class="small muted os-note">${esc(t('os_restricted'))}</p>`}</section>${trayHtml}</div></div>`;
      flash = null;
      bind();
    };

    const refresh = async (k) => { flash = k || null; try { await load(); } catch (e) { return fail(e); } paint(); PM.orgBadge.refresh(true); };
    const assign = async (id, gid, quiet) => {
      const p = d.projects.find((x) => x.id === Number(id));
      const prev = p ? p.program_id : null;
      try { await api('PUT', `/api/orgs/${wid}/projects/${id}/program`, { program_id: gid }); } catch (e) { fail(e); return paint(); }
      if (gid) open.add('g' + gid), save();
      await refresh('p' + id);
      if (!quiet) PM.toast(t('os_moved'), 'ok', { label: t('os_undo'), fn: () => assign(id, prev, true) });
    };
    const pick = (v) => (v === 'none' ? null : v ? Number(v) : undefined);

    function bind() {
      const root = $c();
      $$('[data-tg]', root).forEach((b) => { b.onclick = () => { const k = b.dataset.tg; open.has(k) ? open.delete(k) : open.add(k); save(); paint(); }; });
      $$('[data-open]', root).forEach((b) => { b.onclick = () => nodePanel(b.dataset.open); });
      $$('[data-addprog]', root).forEach((b) => { b.onclick = () => { adding = { kind: 'program', where: 'f' + b.dataset.addprog, portfolio: Number(b.dataset.addprog) }; open.add('f' + b.dataset.addprog); paint(); const i = $('[data-new] input'); if (i) i.focus(); }; });
      $$('[data-addproj]', root).forEach((b) => { b.onclick = () => PM.newProjectDialog({ program_id: Number(b.dataset.addproj) }); });
      const addRoot = (kind) => { adding = { kind, where: 'root' }; paint(); const i = $('[data-new] input'); if (i) i.focus(); };
      if ($('#osAddProgram', root)) $('#osAddProgram', root).onclick = () => addRoot('program');
      if ($('#osAddPortfolio', root)) $('#osAddPortfolio', root).onclick = () => addRoot('portfolio');
      if ($('#osNewProject', root)) $('#osNewProject', root).onclick = () => PM.newProjectDialog();
      const nf = $('[data-new]', root);
      if (nf) {
        nf.onsubmit = async (e) => {
          e.preventDefault();
          const name = nf.n.value.trim(); if (!name) { nf.n.focus(); return; }
          const a = adding;
          try {
            const r = await api('POST', `/api/orgs/${wid}/${a.kind === 'portfolio' ? 'portfolios' : 'programs'}`, { name });
            if (a.kind === 'program' && a.portfolio) await api('PUT', `/api/orgs/${wid}/programs/${r.id}/portfolio`, { portfolio_id: a.portfolio });
            adding = null; open.add((a.kind === 'portfolio' ? 'f' : 'g') + r.id); save();
            PM.toast(t('os_added'), 'ok');
            await refresh((a.kind === 'portfolio' ? 'f' : 'g') + r.id);
          } catch (er) { fail(er); nf.n.focus(); }
        };
        nf.onkeydown = (e) => { if (e.key === 'Escape') { adding = null; paint(); } };
        $('[data-cancel]', nf).onclick = () => { adding = null; paint(); };
      }
      // choosing from the lists is the keyboard friendly way to do what dragging does
      $$('[data-mv]', root).forEach((s) => { s.onchange = () => { const v = pick(s.value); if (v !== undefined) assign(s.dataset.mv, v); }; });
      $$('[data-mg]', root).forEach((s) => { s.onchange = async () => { if (!s.value) return; try { await api('PUT', `/api/orgs/${wid}/projects/${s.dataset.mg}/manager`, { user_id: Number(s.value) }); PM.toast(t('os_saved'), 'ok'); await refresh('p' + s.dataset.mg); } catch (e) { fail(e); } }; });
      // dragging a project onto a program
      $$('[draggable="true"]', root).forEach((el) => {
        el.addEventListener('dragstart', (e) => { const id = el.dataset.drag || el.dataset.id; e.dataTransfer.setData('text/plain', id); e.dataTransfer.effectAllowed = 'move'; el.classList.add('dragging'); });
        el.addEventListener('dragend', () => { el.classList.remove('dragging'); $$('.os-over', root).forEach((x) => x.classList.remove('os-over')); });
      });
      $$('[data-drop]', root).forEach((el) => {
        el.addEventListener('dragover', (e) => { e.preventDefault(); el.classList.add('os-over'); });
        el.addEventListener('dragleave', () => el.classList.remove('os-over'));
        el.addEventListener('drop', (e) => { e.preventDefault(); el.classList.remove('os-over'); const id = e.dataTransfer.getData('text/plain'); if (id) assign(id, Number(el.dataset.id)); });
      });
    }

    // the details of one row
    function nodePanel(k) {
      const kind = k[0] === 'f' ? 'portfolio' : k[0] === 'g' ? 'program' : 'project', id = Number(k.slice(1));
      const { manage, place } = d.can;
      const wide = o.roles.some((r) => ['admin', 'pmo_director'].includes(r));
      const pms = mb.members.filter((x) => x.roles.includes('project_manager'));
      const rename = (cur) => (manage && kind !== 'project' ? `<form class="os-form" data-rn><label class="f">${esc(t('os_rename'))}<input name="n" maxlength="80" value="${esc(cur)}"></label><button class="btn primary sm" type="submit">${esc(t('op_save'))}</button></form>` : '');
      const stat = (l, v) => `<div class="os-kv"><span class="small muted">${esc(l)}</span><span>${v}</span></div>`;
      if (kind === 'portfolio') {
        const f = d.portfolios.find((x) => x.id === id); if (!f) return;
        const gs = d.programs.filter((g) => g.portfolio_id === id);
        openPanel(f.name, t('os_kind_portfolio'), `${rename(f.name)}${stat(t('os_programs_in'), gs.length)}${gs.length ? `<div class="os-list">${gs.map((g) => `<button class="os-li" type="button" data-go="g${g.id}"><b>${esc(g.name)}</b><span class="small muted">${esc(pl(d.projects.filter((p) => p.program_id === g.id).length, 'ow_n_projects'))}</span></button>`).join('')}</div>` : `<p class="muted small">${esc(t('os_none_inside'))}</p>`}
          <div class="row wrap os-actions">${d.can.numbers ? `<a class="btn" href="#/organization/${wid}/portfolio/${id}">${esc(t('os_open_numbers'))}</a>` : ''}${manage ? `<button class="btn danger" type="button" data-close-node>${esc(t('org_close_portfolio'))}</button>` : ''}</div>`, (pn) => nodeBind(pn, kind, id));
      } else if (kind === 'program') {
        const g = d.programs.find((x) => x.id === id); if (!g) return;
        const ps = d.projects.filter((p) => p.program_id === id);
        openPanel(g.name, t('os_kind_program'), `${rename(g.name)}
          ${manage ? `<label class="f">${esc(t('os_in_portfolio'))}<select data-pf><option value="">${esc(t('os_no_portfolio'))}</option>${d.portfolios.map((f) => `<option value="${f.id}" ${g.portfolio_id === f.id ? 'selected' : ''}>${esc(f.name)}</option>`).join('')}</select></label>` : stat(t('os_in_portfolio'), esc((d.portfolios.find((f) => f.id === g.portfolio_id) || {}).name || t('os_no_portfolio')))}
          ${stat(t('os_lead'), esc(g.managers.map((m) => m.name).join(', ') || t('os_no_owner')))}${o.roles.includes('admin') ? `<p class="small muted">${esc(t('os_lead_hint'))} <a href="#/organization/${wid}/people">${esc(t('os_change_people'))}</a></p>` : ''}
          ${stat(t('os_projects_in'), ps.length)}${ps.length ? `<div class="os-list">${ps.map((p) => `<button class="os-li" type="button" data-go="p${p.id}"><b>${esc(p.name)}</b><span class="small muted">${esc(p.manager || t('os_no_owner'))}</span></button>`).join('')}</div>` : `<p class="muted small">${esc(t('os_none_inside'))}</p>`}
          <div class="row wrap os-actions">${g.numbers ? `<a class="btn" href="#/organization/${wid}/program/${id}">${esc(t('os_open_numbers'))}</a>` : ''}${manage ? `<button class="btn danger" type="button" data-close-node>${esc(t('org_close_program'))}</button>` : ''}</div>`, (pn) => nodeBind(pn, kind, id));
      } else {
        const p = d.projects.find((x) => x.id === id); if (!p) return;
        openPanel(p.name, t('os_kind_project'), `${place ? `<label class="f">${esc(t('gf_program'))}<select data-pp>${wide ? `<option value="none">${esc(t('gm_nopg'))}</option>` : p.program_id == null ? `<option value="">${esc(t('os_choose_program'))}</option>` : ''}${d.programs.map((g) => `<option value="${g.id}" ${p.program_id === g.id ? 'selected' : ''}>${esc(g.name)}</option>`).join('')}</select></label>
          <label class="f">${esc(t('os_manager'))}<select data-pm>${p.manager_id ? '' : `<option value="">${esc(t('os_choose_manager'))}</option>`}${pms.map((u) => `<option value="${u.user_id}" ${p.manager_id === u.user_id ? 'selected' : ''}>${esc(u.name)}</option>`).join('')}</select></label>` : `${stat(t('gf_program'), esc((d.programs.find((g) => g.id === p.program_id) || {}).name || t('gm_nopg')))}${stat(t('os_manager'), esc(p.manager || t('os_no_owner')))}`}
          ${p.health ? stat(t('os_col_health'), PM.healthChip(p.health)) + stat(t('os_col_progress'), bar(p.progress)) : ''}
          <div class="row wrap os-actions">${p.health !== undefined ? `<a class="btn primary" href="#/p/${p.id}/overview">${esc(t('os_open_project'))}</a>` : ''}</div>`, (pn) => nodeBind(pn, kind, id));
      }
    }
    function nodeBind(pn, kind, id) {
      $$('[data-go]', pn.el).forEach((b) => { b.onclick = () => { pn.close(); nodePanel(b.dataset.go); }; });
      const rn = pn.$('[data-rn]');
      if (rn) rn.onsubmit = async (e) => { e.preventDefault(); const name = rn.n.value.trim(); if (!name) return; try { await api('PUT', `/api/orgs/${wid}/${kind === 'portfolio' ? 'portfolios' : 'programs'}/${id}`, { name }); pn.close(); PM.toast(t('os_renamed'), 'ok'); await refresh((kind === 'portfolio' ? 'f' : 'g') + id); } catch (er) { fail(er); } };
      const pf = pn.$('[data-pf]');
      if (pf) pf.onchange = async () => { try { await api('PUT', `/api/orgs/${wid}/programs/${id}/portfolio`, { portfolio_id: pf.value ? Number(pf.value) : null }); pn.close(); PM.toast(t('os_saved'), 'ok'); await refresh('g' + id); } catch (er) { fail(er); } };
      const pp = pn.$('[data-pp]');
      if (pp) pp.onchange = () => { const v = pick(pp.value); if (v === undefined) return; pn.close(); assign(id, v); };
      const pm = pn.$('[data-pm]');
      if (pm) pm.onchange = async () => { if (!pm.value) return; try { await api('PUT', `/api/orgs/${wid}/projects/${id}/manager`, { user_id: Number(pm.value) }); pn.close(); PM.toast(t('os_saved'), 'ok'); await refresh('p' + id); } catch (er) { fail(er); } };
      const cl = pn.$('[data-close-node]');
      if (cl) cl.onclick = async () => {
        const isP = kind === 'portfolio';
        if (!(await PM.confirmDlg({ title: t(isP ? 'org_close_portfolio' : 'org_close_program'), message: t(isP ? 'os_close_portfolio_confirm' : 'org_close_confirm'), ok: t(isP ? 'org_close_portfolio' : 'org_close_program'), danger: true }))) return;
        try { await api('DELETE', `/api/orgs/${wid}/${isP ? 'portfolios' : 'programs'}/${id}`); pn.close(); await refresh(); } catch (er) { fail(er); }
      };
    }
    paint();
  }

  // ---------------------------------------------------------------- People
  async function people(wid, tab) {
    PM.shell('org_people', '');
    loading();
    let o, mb, d, queue = [];
    const me = S.user && S.user.id;
    const load = async () => {
      [o, mb, d] = await Promise.all([api('GET', `/api/orgs/${wid}`), api('GET', `/api/orgs/${wid}/members`), api('GET', `/api/orgs/${wid}/structure`)]);
      queue = o.roles.some((r) => ['admin', 'pmo_director', 'program_manager'].includes(r)) ? (await api('GET', `/api/orgs/${wid}/handovers`)).handovers : [];
    };
    try { await load(); } catch (e) { return failPage(e); }
    let cur = tab || 'members', editing = null;
    const primary = (x) => ROLE_ORDER.find((r) => x.roles.includes(r));
    const programOf = (uid) => (d.programs.find((g) => g.managers.some((m) => m.user_id === uid)) || {}).name;

    const paint = () => {
      const admin = o.roles.includes('admin'), ent = o.plan === 'enterprise';
      const tabs = [['members', t('op_members'), mb.members.length], ...(admin ? [['invited', t('op_invited'), mb.invites.length]] : []), ...(queue.length || admin ? [['handover', t('op_handover'), queue.length, queue.length > 0]] : [])];
      if (!tabs.some((x) => x[0] === cur)) cur = 'members';
      const scope = (x) => { const r = primary(x); return r === 'program_manager' ? t('op_scope_program', { name: programOf(x.user_id) || '' }) : t('op_whole'); };
      const member = (x) => {
        const isMe = x.user_id === me;
        if (editing === x.user_id) {
          const progs = d.programs;
          return `<tr class="editing"><td><b>${esc(x.name)}</b><div class="small muted">${esc(x.email)}</div></td><td><select data-role aria-label="${esc(t('op_role'))}">${ROLE_ORDER.filter((r) => r !== 'auditor' || ent || primary(x) === 'auditor').map((r) => `<option value="${r}" ${primary(x) === r ? 'selected' : ''}>${roleName(r)}</option>`).join('')}</select>${progs.length ? `<select data-prog aria-label="${esc(t('op_program'))}" ${primary(x) === 'program_manager' ? '' : 'hidden'}>${progs.map((g) => `<option value="${g.id}" ${g.managers.some((m) => m.user_id === x.user_id) ? 'selected' : ''}>${esc(g.name)}</option>`).join('')}</select>` : ''}</td><td></td><td class="os-end"><button class="btn primary sm" type="button" data-save="${x.user_id}">${esc(t('op_save'))}</button><button class="btn sm" type="button" data-cancel>${esc(t('op_cancel'))}</button></td></tr>`;
        }
        return `<tr><td><b>${esc(x.name)}</b>${isMe ? ` <span class="chip">${esc(t('op_you'))}</span>` : ''}<div class="small muted">${esc(x.email)}</div></td><td><span class="chip">${esc(x.roles.map(roleName).join(', '))}</span></td><td class="small muted">${esc(scope(x))}</td><td class="os-end">${admin ? `<button class="btn sm" type="button" data-edit="${x.user_id}">${esc(t('op_edit'))}</button>` : ''}${admin || isMe ? `<button class="btn ghost sm" type="button" data-rm="${x.user_id}">${esc(isMe ? t('org_leave') : t('org_remove'))}</button>` : ''}</td></tr>`;
      };
      let body = '';
      if (cur === 'members') body = `<div class="table-wrap"><table class="os-people"><thead><tr><th>${esc(t('op_col_name'))}</th><th>${esc(t('op_col_role'))}</th><th>${esc(t('op_col_scope'))}</th><th></th></tr></thead><tbody>${mb.members.map(member).join('')}</tbody></table></div>`;
      else if (cur === 'invited') body = mb.invites.length ? mb.invites.map((i) => `<div class="row"><div class="grow"><b>${esc(i.email)}</b><div class="small muted">${esc(roleName(i.role))}</div></div><button class="btn sm" type="button" data-rv="${i.id}">${esc(t('org_revoke'))}</button></div>`).join('') : `<div class="empty"><p>${esc(t('op_none_invited'))}</p></div>`;
      else body = `${queue.length ? `<p class="small muted">${esc(t('op_handover_hint'))}</p>` : ''}${queue.length ? queue.map((h) => `<div class="row wrap"><div class="grow"><b>${esc(h.project_name || '')}</b><div class="small muted">${esc(t('org_from', { name: h.from_name || '' }))}</div></div><select data-to="${h.id}" aria-label="${esc(t('gf_manager'))}">${mb.members.filter((x) => x.roles.includes('project_manager')).map((x) => `<option value="${x.user_id}">${esc(x.name)}</option>`).join('')}</select><button class="btn primary sm" type="button" data-ho="${h.id}">${esc(t('org_hand'))}</button></div>`).join('') : `<div class="empty"><p>${esc(t('org_queue_empty'))}</p></div>`}`;
      $c().innerHTML = `<div class="page org-page">${head(t('op_title'), t('op_title'), admin ? t('op_sub_admin') : t('op_sub_read', { org: o.name }), admin ? `<button class="btn primary" type="button" id="opInvite">${icon('plus')}${esc(t('op_invite'))}</button>` : '')}
        <div class="card"><div class="tabs" role="tablist">${tabs.map(([k, l, n, alert]) => `<a class="tab ${cur === k ? 'active' : ''}" role="tab" aria-selected="${cur === k}" href="#" data-tab="${k}">${esc(l)} <span class="chip ${alert ? 'amber' : ''}">${n}</span></a>`).join('')}</div>${body}</div></div>`;
      bind();
    };
    const go = async (fn, msg) => { try { await fn(); await load(); editing = null; paint(); PM.orgBadge.refresh(true); if (msg) PM.toast(msg, 'ok'); } catch (e) { fail(e); } };
    function bind() {
      const root = $c();
      $$('[data-tab]', root).forEach((a) => { a.onclick = (e) => { e.preventDefault(); cur = a.dataset.tab; editing = null; paint(); }; });
      if ($('#opInvite', root)) $('#opInvite', root).onclick = invitePanel;
      $$('[data-edit]', root).forEach((b) => { b.onclick = () => { editing = Number(b.dataset.edit); paint(); const s = $('[data-role]'); if (s) s.focus(); }; });
      const cancel = $('[data-cancel]', root); if (cancel) cancel.onclick = () => { editing = null; paint(); };
      const rs = $('[data-role]', root);
      if (rs) rs.onchange = () => { const pg = $('[data-prog]', root); if (pg) pg.hidden = rs.value !== 'program_manager'; if (rs.value === 'program_manager' && !pg) { PM.toast(t('op_need_program'), 'err'); rs.value = 'project_manager'; } };
      $$('[data-save]', root).forEach((b) => { b.onclick = () => { const r = $('[data-role]', root).value, pg = $('[data-prog]', root); go(() => api('PUT', `/api/orgs/${wid}/members/${b.dataset.save}`, { role: r, program_id: r === 'program_manager' && pg ? Number(pg.value) : undefined }), t('op_role_saved')); }; });
      $$('[data-rm]', root).forEach((b) => { b.onclick = async () => { const self = Number(b.dataset.rm) === me; if (!(await PM.confirmDlg({ title: t(self ? 'org_leave' : 'org_remove'), message: t(self ? 'org_confirm_leave' : 'org_confirm_remove'), ok: t(self ? 'org_leave' : 'org_remove'), danger: true }))) return; try { await api('DELETE', `/api/orgs/${wid}/members/${b.dataset.rm}`); if (self) { location.hash = '#/organization'; location.reload(); } else { await load(); paint(); PM.orgBadge.refresh(true); } } catch (e) { fail(e); } }; });
      $$('[data-rv]', root).forEach((b) => { b.onclick = () => go(() => api('DELETE', `/api/orgs/${wid}/invites/${b.dataset.rv}`)); });
      $$('[data-ho]', root).forEach((b) => { b.onclick = () => go(() => api('POST', `/api/orgs/${wid}/handovers/${b.dataset.ho}/transfer`, { user_id: Number($(`[data-to="${b.dataset.ho}"]`, root).value) }), t('org_done')); });
    }
    function invitePanel() {
      const ent = o.plan === 'enterprise';
      const roles = ['project_manager', 'viewer', 'admin', 'pmo_director', ...(d.programs.length ? ['program_manager'] : []), ...(d.portfolios.length ? ['viewer_portfolio'] : []), ...(ent ? ['auditor'] : [])];
      openPanel(t('op_invite_title'), o.name, `<form id="inForm" class="col gap-lg"><label class="f">${esc(t('op_email'))}<input type="email" name="e" required autocomplete="off"></label>
        <label class="f">${esc(t('op_role'))}<select name="r">${roles.map((r) => `<option value="${r}">${esc(r === 'viewer_portfolio' ? t('org_role_viewer_portfolio') : roleName(r))}</option>`).join('')}</select></label>
        <p class="small muted" id="inHelp"></p>
        <label class="f" id="inPg" hidden>${esc(t('op_program'))}<select name="p">${d.programs.map((g) => `<option value="${g.id}">${esc(g.name)}</option>`).join('')}</select></label>
        <label class="f" id="inPf" hidden>${esc(t('op_portfolio'))}<select name="f">${d.portfolios.map((f) => `<option value="${f.id}">${esc(f.name)}</option>`).join('')}</select></label>
        <div class="row wrap"><button class="btn primary" type="submit">${esc(t('op_send'))}</button></div></form>`, (pn) => {
        const f = pn.$('#inForm'), help = () => { const r = f.r.value; pn.$('#inHelp').textContent = t('op_role_' + (r === 'viewer_portfolio' ? 'viewer' : r) + '_d'); pn.$('#inPg').hidden = r !== 'program_manager'; pn.$('#inPf').hidden = r !== 'viewer_portfolio'; };
        f.r.onchange = help; help();
        f.onsubmit = async (e) => {
          e.preventDefault();
          const r = f.r.value, btn = f.querySelector('button[type=submit]');
          await PM.busy(btn, async () => { await api('POST', `/api/orgs/${wid}/invites`, { email: f.e.value, role: r === 'viewer_portfolio' ? 'viewer' : r, program_id: r === 'program_manager' ? Number(f.p.value) : undefined, portfolio_id: r === 'viewer_portfolio' ? Number(f.f.value) : undefined }); pn.close(); cur = 'invited'; await load(); paint(); PM.toast(t('op_sent'), 'ok'); });
        };
      });
    }
    paint();
  }

  // ---------------------------------------------------------------- Plan and governance
  async function plan(wid, tab) {
    PM.shell('org_plan', '');
    loading();
    let o;
    try { o = await api('GET', `/api/orgs/${wid}`); } catch (e) { return failPage(e); }
    const admin = o.roles.includes('admin'), ent = o.plan === 'enterprise', canAudit = o.roles.some((r) => ['admin', 'auditor'].includes(r));
    const tabs = [...(o.seats != null || o.pool ? [['plan', t('ol_tab_plan')]] : []), ...(canAudit ? [['security', t('ol_tab_security')]] : []), ...(admin && o.events && o.events.length ? [['billing', t('ol_tab_billing')]] : [])];
    let cur = tabs.some((x) => x[0] === tab) ? tab : (tabs[0] || [])[0];
    const label = (a) => { const x = String(a).replace(/[._]/g, ' '); return x.charAt(0).toUpperCase() + x.slice(1); };
    let audit = [], ai = null, scim = null;
    if (ent && canAudit) { try { audit = (await api('GET', `/api/orgs/${wid}/audit?limit=50`)).events; ai = await api('GET', `/api/orgs/${wid}/ai-policy`); } catch (e) { audit = []; } }
    if (ent && admin) { try { scim = await api('GET', `/api/orgs/${wid}/scim-token`); } catch (e) { scim = null; } }

    const planBody = () => {
      const pct = o.pool && o.pool.total ? Math.min(100, Math.round((o.pool.used / o.pool.total) * 100)) : 0;
      const seats = o.seats != null ? `<div class="card"><div class="card-head"><h3>${esc(t('org_seats'))}</h3></div><p>${esc(t('org_seats_used', { used: o.seats_used, total: o.seats }))}</p>${admin ? `<div class="row wrap"><input id="stN" type="number" min="1" value="${o.seats}" aria-label="${esc(t('org_seats'))}"><button class="btn" type="button" id="stS">${esc(t('org_set_seats'))}</button></div>` : ''}</div>` : '';
      const by = admin && o.by_member && o.by_member.length ? `<h4>${esc(t('org_by_member'))}</h4>${o.by_member.map((x) => `<div class="row"><div class="grow">${esc(x.name || '')}</div><span>${Math.round(x.units)}</span></div>`).join('')}` : '';
      const ov = admin && o.pool ? `<h4>${esc(t('org_overage'))}</h4><div class="row wrap"><select id="ovP" aria-label="${esc(t('org_overage'))}"><option value="stop" ${o.pool.policy === 'stop' ? 'selected' : ''}>${esc(t('org_stop'))}</option><option value="capped" ${o.pool.policy === 'capped' ? 'selected' : ''}>${esc(t('org_capped'))}</option></select><input id="ovC" type="number" min="0" value="${o.pool.overage_cap}" aria-label="${esc(t('org_cap'))}" placeholder="${esc(t('org_cap'))}"><button class="btn" type="button" id="ovS">${esc(t('org_save'))}</button></div>` : '';
      const pool = o.pool ? `<div class="card mt"><div class="card-head"><h3>${esc(t('org_pool'))}</h3></div><p>${esc(t('org_pool_used', { used: Math.round(o.pool.used), total: Math.round(o.pool.total) }))}</p><div class="progress" role="progressbar" aria-valuenow="${pct}" aria-valuemin="0" aria-valuemax="100"><i style="width:${pct}%"></i></div>${by}${ov}</div>` : '';
      return `${seats}${pool}${admin ? '' : `<p class="small muted mt">${esc(t('ol_read_only'))}</p>`}`;
    };
    const securityBody = () => {
      if (!ent) return `<div class="card"><p class="muted">${esc(t('org_enterprise_only'))}</p></div>`;
      return `<div class="card">${ai && admin ? `<h4>${esc(t('org_ai_policy'))}</h4><div class="row wrap"><label class="row"><input type="checkbox" id="aiOn" ${ai.enabled ? 'checked' : ''}> ${esc(t('org_ai_on'))}</label><input id="aiCap" type="number" min="0" value="${ai.member_cap_units}" aria-label="${esc(t('org_member_cap'))}" placeholder="${esc(t('org_member_cap'))}"><button class="btn" type="button" id="aiSave">${esc(t('org_save'))}</button></div>` : ''}
        ${scim ? `<h4>${esc(t('org_scim'))}</h4><p class="small muted">${esc(t('org_scim_hint'))}</p><p class="small"><code>${esc(location.origin)}/scim/v2</code></p><div class="row wrap"><span class="chip ${scim.active ? 'green' : ''}">${esc(scim.active ? t('org_scim_on') : t('org_scim_off'))}</span><button class="btn" type="button" id="scMake">${esc(scim.active ? t('org_scim_replace') : t('org_scim_make'))}</button>${scim.active ? `<button class="btn" type="button" id="scRev">${esc(t('org_scim_revoke'))}</button>` : ''}</div><div id="scOut"></div>` : ''}
        <h4>${esc(t('org_audit'))}</h4><div class="row wrap"><button class="btn" type="button" id="auX">${esc(t('org_audit_export'))}</button></div>
        ${audit.length ? `<div class="table-wrap"><table><thead><tr><th>${esc(t('org_col_time'))}</th><th>${esc(t('org_col_actor'))}</th><th>${esc(t('org_col_action'))}</th></tr></thead><tbody>${audit.map((e) => `<tr><td class="small nowrap">${esc(new Date(e.created_at).toLocaleString())}</td><td>${esc(e.actor || '')}</td><td>${esc(label(e.action))}</td></tr>`).join('')}</tbody></table></div>` : ''}</div>`;
    };
    const billingBody = () => `<div class="card">${o.events.map((e) => `<div class="row small"><div class="grow">${esc(String(e.kind).replace('_', ' '))}</div><span>${Number(e.amount_cents) < 0 ? '-' : ''}${money(e.amount_cents)} ${esc(e.currency)}</span></div>`).join('')}</div>`;

    const paint = async () => {
      const body = cur === 'plan' ? planBody() : cur === 'security' ? securityBody() : cur === 'billing' ? billingBody() : '';
      $c().innerHTML = `<div class="page org-page">${head(t('ol_title'), t('ol_title'), t('ol_sub', { org: o.name }))}${tabs.length > 1 ? `<div class="tabs" role="tablist">${tabs.map(([k, l]) => `<a class="tab ${cur === k ? 'active' : ''}" role="tab" aria-selected="${cur === k}" href="#" data-tab="${k}">${esc(l)}</a>`).join('')}</div>` : ''}${body}</div>`;
      const root = $c();
      $$('[data-tab]', root).forEach((a) => { a.onclick = (e) => { e.preventDefault(); cur = a.dataset.tab; paint(); }; });
      const go = async (fn) => { try { await fn(); o = await api('GET', `/api/orgs/${wid}`); if (ent && canAudit) { try { audit = (await api('GET', `/api/orgs/${wid}/audit?limit=50`)).events; ai = await api('GET', `/api/orgs/${wid}/ai-policy`); } catch (e) { /* keep the last copy */ } } if (ent && admin) { try { scim = await api('GET', `/api/orgs/${wid}/scim-token`); } catch (e) { scim = null; } } PM.toast(t('os_saved'), 'ok'); paint(); } catch (e) { fail(e); } };
      if ($('#stS', root)) $('#stS', root).onclick = () => go(() => api('PUT', `/api/orgs/${wid}/seats`, { seats: Number($('#stN', root).value) }));
      if ($('#ovS', root)) $('#ovS', root).onclick = () => go(() => api('PUT', `/api/orgs/${wid}/overage`, { policy: $('#ovP', root).value, cap_units: Number($('#ovC', root).value) }));
      if ($('#aiSave', root)) $('#aiSave', root).onclick = () => go(() => api('PUT', `/api/orgs/${wid}/ai-policy`, { enabled: $('#aiOn', root).checked, member_cap_units: Number($('#aiCap', root).value) || 0 }));
      if ($('#scMake', root)) $('#scMake', root).onclick = async () => { try { const r = await api('POST', `/api/orgs/${wid}/scim-token`); $('#scOut', root).innerHTML = `<p class="small">${esc(t('org_scim_once'))}</p><p><code style="user-select:all;word-break:break-all">${esc(r.token)}</code></p>`; } catch (e) { fail(e); } };
      if ($('#scRev', root)) $('#scRev', root).onclick = () => go(() => api('DELETE', `/api/orgs/${wid}/scim-token`));
      if ($('#auX', root)) $('#auX', root).onclick = async () => { try { const r = await api('GET', `/api/orgs/${wid}/audit/export`); const a = document.createElement('a'); a.href = URL.createObjectURL(new Blob([r.csv], { type: 'text/csv' })); a.download = r.filename; document.body.appendChild(a); a.click(); a.remove(); setTimeout(() => URL.revokeObjectURL(a.href), 5000); } catch (e) { fail(e); } };
    };
    paint();
  }

  PM.orgUi = { structure, people, plan };
})();
