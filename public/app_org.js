/* Organization (Team plan). Shown only when the owner has switched organization features on. One screen: the person's
   workspaces, invitations, and for an organization the members, seats, the shared AI units and the handover queue. */
(function () {
  'use strict';
  const PM = window.PM;
  const { esc, t, icon } = PM;
  const $c = () => document.getElementById('content');
  const $ = (s) => document.querySelector(s);

  Object.assign(PM.I18N.en, {
    nav_org: 'Organization', org_title: 'Organization', org_sub: 'Your workspaces, your team and the AI units you share.',
    org_assign_hint: 'Place each project in a program and give it to a Project Manager.', org_no_pm: 'No Project Manager yet. Invite one from the members list.', org_assigned: 'Saved',
    org_mine: 'Your workspaces', org_personal: 'Personal', org_convert: 'Convert my workspace', org_convert_hint: 'Keep every project and invite your team. Unused days of your plan become a credit.',
    org_create: 'Create an organization', org_name: 'Organization name', org_invites: 'Invitations', org_accept: 'Accept', org_role_admin: 'Admin', org_role_project_manager: 'Project Manager', org_role_viewer: 'Viewer',
    org_role_pmo_director: 'PMO Director', org_role_program_manager: 'Program Manager', org_members: 'Members', org_need_program: 'Create a program first, a Program Manager runs one program', org_invite: 'Invite', org_email: 'Email', org_role: 'Role', org_remove: 'Remove', org_leave: 'Leave',
    org_pending: 'Pending invitations', org_revoke: 'Cancel', org_seats: 'Seats', org_seats_used: '{used} of {total} seats in use', org_set_seats: 'Change seats',
    org_pool: 'Shared AI units', org_pool_used: '{used} of {total} units used this period', org_by_member: 'Use by member', org_overage: 'When the units run out', org_stop: 'Stop AI use until the next period', org_capped: 'Allow up to a limit',
    org_cap: 'Extra units allowed', org_save: 'Save', org_queue: 'Projects waiting for a new manager', org_queue_empty: 'No projects are waiting.', org_from: 'Left by {name}', org_assign: 'Hand over to', org_hand: 'Hand over',
    org_done: 'Done', org_confirm_remove: 'Remove this person? Their active projects go to the handover queue and the rest are archived.', org_confirm_leave: 'Leave this organization?',
    org_programs: 'Programs', org_program: 'Program', org_new_program: 'New program', org_program_name: 'Program name', org_add: 'Add', org_projects_n: '{n} projects', org_close_program: 'Close program', org_close_confirm: 'Close this program? Its projects return to the organization level.',
    org_kpi_projects: 'Projects', org_kpi_progress: 'Progress', org_kpi_spi: 'Schedule index', org_kpi_overdue: 'Overdue tasks', org_kpi_review: 'Waiting for review', org_cur_more: '+{n} more currencies', org_kpi_planned: 'Planned {n}%', org_kpi_value: 'Contract value', org_kpi_end: 'Latest forecast end',
    org_col_project: 'Project', org_col_health: 'Health', org_col_progress: 'Progress', org_col_overdue: 'Overdue', org_col_end: 'Forecast end', org_none_projects: 'No projects in this program yet.', org_restricted: 'This program has {n} projects. Your role manages the structure and does not open project numbers.',
    org_place: 'Place a project', org_unplaced: 'Choose a project', org_to_program: 'Choose a program', org_no_program: 'Organization level', org_role_extra: 'Add a role', org_for_program: 'Program',
    org_portfolios: 'Portfolios', org_portfolio: 'Portfolio', org_new_portfolio: 'New portfolio', org_portfolio_name: 'Portfolio name', org_overview: 'Organization overview', org_programs_n: '{n} programs', org_close_portfolio: 'Close portfolio', org_close_portfolio_confirm: 'Close this portfolio? Its programs and projects return to the organization level.', org_not_in_portfolio: 'Programs outside a portfolio', org_unplaced_projects: 'Projects outside any program', org_col_name: 'Name', org_role_viewer_portfolio: 'Viewer of one portfolio', org_restricted_org: 'This organization has {n} projects. Your role manages the structure and does not open project numbers.',
    org_security: 'Security and governance', org_enterprise_only: 'Audit trail, provisioning from your identity provider and AI controls are part of the Enterprise plan.', org_role_auditor: 'Auditor', org_ai_policy: 'AI policy', org_ai_on: 'Allow AI features', org_member_cap: 'Limit per member each period (units, 0 for none)', org_audit: 'Audit trail', org_audit_export: 'Download as CSV', org_audit_empty: 'No events yet.', org_col_time: 'Time', org_col_actor: 'Who', org_col_action: 'Change', org_scim: 'Provisioning from your identity provider (SCIM)', org_scim_hint: 'Give your identity provider this address and a token. New people are added as Project Managers, deactivated people are removed and their active projects go to the handover queue.', org_scim_make: 'Create token', org_scim_replace: 'Replace token', org_scim_revoke: 'Revoke', org_scim_on: 'A token is active', org_scim_off: 'No token', org_scim_once: 'Copy this token now. It is shown only once.', org_plan: 'Plan',
    org_credit: 'Your workspace is now an organization. A credit of {amount} for unused days goes on the first invoice.', org_none: 'You are not part of an organization yet.', org_events: 'Billing history',
  });
  Object.assign(PM.I18N.ar, {
    nav_org: 'المؤسسة', org_title: 'المؤسسة', org_sub: 'مساحات عملك وفريقك ووحدات الذكاء الاصطناعي المشتركة.',
    org_assign_hint: 'ضع كل مشروع في برنامج وأسنده إلى مدير مشروع.', org_no_pm: 'لا يوجد مدير مشروع بعد. ادع واحدا من قائمة الأعضاء.', org_assigned: 'تم الحفظ',
    org_mine: 'مساحات عملك', org_personal: 'شخصية', org_convert: 'حوّل مساحة عملي', org_convert_hint: 'احتفظ بكل مشاريعك وادعُ فريقك. الأيام غير المستخدمة من خطتك تصبح رصيدا.',
    org_create: 'إنشاء مؤسسة', org_name: 'اسم المؤسسة', org_invites: 'الدعوات', org_accept: 'قبول', org_role_admin: 'مدير', org_role_project_manager: 'مدير مشروع', org_role_viewer: 'مشاهد',
    org_role_pmo_director: 'مدير مكتب المشاريع', org_role_program_manager: 'مدير برنامج', org_members: 'الأعضاء', org_need_program: 'أنشئ برنامجاً أولاً، فمدير البرنامج يدير برنامجاً واحداً', org_invite: 'دعوة', org_email: 'البريد الإلكتروني', org_role: 'الدور', org_remove: 'إزالة', org_leave: 'مغادرة',
    org_pending: 'الدعوات المعلقة', org_revoke: 'إلغاء', org_seats: 'المقاعد', org_seats_used: '{used} من {total} مقاعد مستخدمة', org_set_seats: 'تغيير المقاعد',
    org_pool: 'وحدات الذكاء الاصطناعي المشتركة', org_pool_used: 'تم استخدام {used} من {total} وحدة في هذه الفترة', org_by_member: 'الاستخدام حسب العضو', org_overage: 'عند نفاد الوحدات', org_stop: 'إيقاف الذكاء الاصطناعي حتى الفترة التالية', org_capped: 'السماح حتى حد معين',
    org_cap: 'وحدات إضافية مسموحة', org_save: 'حفظ', org_queue: 'مشاريع تنتظر مديرا جديدا', org_queue_empty: 'لا توجد مشاريع بالانتظار.', org_from: 'غادرها {name}', org_assign: 'التسليم إلى', org_hand: 'تسليم',
    org_done: 'تم', org_confirm_remove: 'هل تريد إزالة هذا الشخص؟ تنتقل مشاريعه النشطة إلى قائمة التسليم وتؤرشف البقية.', org_confirm_leave: 'هل تريد مغادرة هذه المؤسسة؟',
    org_programs: 'البرامج', org_program: 'برنامج', org_new_program: 'برنامج جديد', org_program_name: 'اسم البرنامج', org_add: 'إضافة', org_projects_n: '{n} مشاريع', org_close_program: 'إغلاق البرنامج', org_close_confirm: 'هل تريد إغلاق هذا البرنامج؟ تعود مشاريعه إلى مستوى المؤسسة.',
    org_kpi_projects: 'المشاريع', org_kpi_progress: 'التقدم', org_kpi_spi: 'مؤشر الجدول', org_kpi_overdue: 'مهام متأخرة', org_kpi_review: 'بانتظار المراجعة', org_cur_more: '+{n} عملات أخرى', org_kpi_planned: 'المخطط {n}%', org_kpi_value: 'قيمة العقود', org_kpi_end: 'أحدث تاريخ انتهاء متوقع',
    org_col_project: 'المشروع', org_col_health: 'الحالة', org_col_progress: 'التقدم', org_col_overdue: 'متأخر', org_col_end: 'الانتهاء المتوقع', org_none_projects: 'لا توجد مشاريع في هذا البرنامج بعد.', org_restricted: 'يضم هذا البرنامج {n} مشاريع. دورك يدير الهيكل ولا يفتح أرقام المشاريع.',
    org_place: 'وضع مشروع', org_unplaced: 'اختر مشروعا', org_to_program: 'اختر برنامجا', org_no_program: 'مستوى المؤسسة', org_role_extra: 'إضافة دور', org_for_program: 'البرنامج',
    org_portfolios: 'المحافظ', org_portfolio: 'محفظة', org_new_portfolio: 'محفظة جديدة', org_portfolio_name: 'اسم المحفظة', org_overview: 'نظرة عامة على المؤسسة', org_programs_n: '{n} برامج', org_close_portfolio: 'إغلاق المحفظة', org_close_portfolio_confirm: 'هل تريد إغلاق هذه المحفظة؟ تعود برامجها ومشاريعها إلى مستوى المؤسسة.', org_not_in_portfolio: 'برامج خارج المحافظ', org_unplaced_projects: 'مشاريع خارج أي برنامج', org_col_name: 'الاسم', org_role_viewer_portfolio: 'مشاهد لمحفظة واحدة', org_restricted_org: 'تضم هذه المؤسسة {n} مشاريع. دورك يدير الهيكل ولا يفتح أرقام المشاريع.',
    org_security: 'الأمان والحوكمة', org_enterprise_only: 'سجل التدقيق والتزويد من مزود الهوية وضوابط الذكاء الاصطناعي جزء من خطة المؤسسات.', org_role_auditor: 'مدقق', org_ai_policy: 'سياسة الذكاء الاصطناعي', org_ai_on: 'السماح بميزات الذكاء الاصطناعي', org_member_cap: 'حد لكل عضو في كل فترة (وحدات، 0 بلا حد)', org_audit: 'سجل التدقيق', org_audit_export: 'تنزيل بصيغة CSV', org_audit_empty: 'لا توجد أحداث بعد.', org_col_time: 'الوقت', org_col_actor: 'من', org_col_action: 'التغيير', org_scim: 'التزويد من مزود الهوية (SCIM)', org_scim_hint: 'أعطِ مزود الهوية هذا العنوان ورمزا. يضاف الأشخاص الجدد كمديري مشاريع، ويُزال من يتم تعطيلهم وتنتقل مشاريعهم النشطة إلى قائمة التسليم.', org_scim_make: 'إنشاء رمز', org_scim_replace: 'استبدال الرمز', org_scim_revoke: 'إلغاء', org_scim_on: 'يوجد رمز نشط', org_scim_off: 'لا يوجد رمز', org_scim_once: 'انسخ هذا الرمز الآن. يظهر مرة واحدة فقط.', org_plan: 'الخطة',
    org_credit: 'أصبحت مساحة عملك مؤسسة. سيُضاف رصيد بقيمة {amount} عن الأيام غير المستخدمة إلى أول فاتورة.', org_none: 'لست جزءا من مؤسسة بعد.', org_events: 'سجل الفوترة',
  });

  const fail = (e) => PM.toast(e.message, 'err');
  const roleName = (r) => t('org_role_' + r);
  const money = (c) => (Math.abs(c) / 100).toFixed(2);

  // The organization lives in three screens (Structure, People, Plan and governance) and in the Dashboard. The older addresses
  // still work: they forward to the matching screen. The numbers pages of one program or portfolio stay as drill downs.
  PM.views.organization = async function (wid, pid, kind) {
    const OR = (PM.state.status && PM.state.status.org_roles) || [], home0 = PM.state.status && PM.state.status.org_id;
    const first = OR.length && OR.every((r) => r === 'auditor') ? 'plan' : 'structure';
    if (!wid) { if (home0 && OR.length) { location.replace(`#/organization/${home0}/${first}`); return; } PM.shell('organization', ''); try { await home(); } catch (e) { $c().innerHTML = `<div class="page"><div class="card empty">${esc(e.message)}</div></div>`; } return; }
    if (kind === 'overview') { location.replace('#/'); return; }
    if (!kind) { location.replace(`#/organization/${wid}/${first}`); return; }
    // a Project Manager has no organization screens, an Auditor reads the audit trail only
    if (['structure', 'people', 'plan'].includes(kind) && OR.length && OR.every((r) => r === 'project_manager')) { location.replace('#/'); return; }
    if (['structure', 'people'].includes(kind) && OR.length && OR.every((r) => r === 'auditor')) { location.replace(`#/organization/${wid}/plan`); return; }
    if (['structure', 'people', 'plan'].includes(kind)) { try { await PM.orgUi[kind](wid, pid || undefined); } catch (e) { $c().innerHTML = `<div class="page"><div class="card empty">${esc(e.message)}</div></div>`; } return; }
    PM.shell('org_structure', '');
    try { pid && kind === 'portfolio' ? await portfolioPage(wid, pid) : pid ? await programPage(wid, pid) : await PM.orgUi.structure(wid); } catch (e) { $c().innerHTML = `<div class="page"><div class="card empty">${esc(e.message)}</div></div>`; }
  };

  async function home() {
    const r = await PM.api('GET', '/api/orgs');
    const orgs = r.organizations.filter((x) => !x.personal);
    const rows = r.organizations.map((x) => `<a class="card row" href="${x.personal ? '#/organization' : '#/organization/' + x.id}"><div class="grow"><b>${esc(x.name)}</b><div class="small muted">${x.personal ? t('org_personal') : x.roles.map(roleName).join(', ')}</div></div>${x.personal ? '' : icon('chev_r')}</a>`).join('');
    const inv = r.invites.length ? `<div class="card mt"><div class="card-head"><h3>${t('org_invites')}</h3></div>${r.invites.map((i) => `<div class="row"><div class="grow"><b>${esc(i.organization)}</b> <span class="small muted">${roleName(i.role)}</span></div><button class="btn primary" data-acc="${i.id}">${t('org_accept')}</button></div>`).join('')}</div>` : '';
    const convert = orgs.length ? '' : `<div class="card mt"><div class="card-head"><h3>${t('org_convert')}</h3></div><p class="muted">${t('org_convert_hint')}</p><div class="row wrap"><input id="orgName" maxlength="80" placeholder="${esc(t('org_name'))}"><button class="btn primary" id="orgConv">${t('org_convert')}</button><button class="btn" id="orgNew">${t('org_create')}</button></div></div>`;
    $c().innerHTML = `<div class="page org-page"><div class="page-head"><div><h1>${t('org_title')}</h1><p class="muted">${t('org_sub')}</p></div></div><div class="stack">${rows}</div>${inv}${orgs.length ? '' : `<p class="muted mt">${t('org_none')}</p>`}${convert}</div>`;
    document.querySelectorAll('[data-acc]').forEach((b) => { b.onclick = async () => { try { const x = await PM.api('POST', `/api/orgs/invites/${b.dataset.acc}/accept`, {}); location.hash = '#/organization/' + x.organization_id; } catch (e) { fail(e); } }; });
    if ($('#orgConv')) $('#orgConv').onclick = async () => { try { const x = await PM.api('POST', '/api/orgs/convert', { name: $('#orgName').value }); PM.toast(t('org_credit', { amount: money(x.credit_cents) }), 'ok'); location.hash = '#/organization/' + x.id; } catch (e) { fail(e); } };
    if ($('#orgNew')) $('#orgNew').onclick = async () => { try { const x = await PM.api('POST', '/api/orgs', { name: $('#orgName').value }); location.hash = '#/organization/' + x.id; } catch (e) { fail(e); } };
  }

  // Compact multi currency total: one currency stays a big number, several become a tidy stacked list (top 3, rest folded).
  function valueHtml(by) {
    const cs = Object.keys(by || {}).filter((c) => Number(by[c]) || Number(by[c]) === 0).sort((a, b) => by[b] - by[a]);
    const num = (c) => Math.round(by[c]).toLocaleString();
    if (!cs.length) return '0';
    if (cs.length === 1) return `${num(cs[0])} ${esc(cs[0])}`;
    const row = (c) => `<div class="org-cur"><span>${esc(c)}</span><b>${num(c)}</b></div>`;
    const more = cs.length > 3 ? `<details class="org-cur-more"><summary class="small">${t('org_cur_more', { n: cs.length - 3 })}</summary>${cs.slice(3).map(row).join('')}</details>` : '';
    return `<div class="org-curs">${cs.slice(0, 3).map(row).join('')}${more}</div>`;
  }

  async function programPage(wid, pid) {
    const d = await PM.api('GET', `/api/orgs/${wid}/programs/${pid}/dashboard`);
    const back = `<a class="small" href="#/organization/${wid}/structure">${icon('chev_l')} ${t('os_title')}</a>`;
    if (d.restricted) { $c().innerHTML = `<div class="page org-page">${back}<div class="page-head"><div><h1>${esc(d.name)}</h1></div></div><div class="card"><p>${t('org_restricted', { n: d.project_count })}</p></div></div>`; return; }
    const T = d.totals, kpi = (l, v, sub) => `<div class="card"><div class="small muted">${l}</div><div style="font-size:var(--fs-metric);font-weight:var(--fw)">${v}</div>${sub ? `<div class="small muted">${sub}</div>` : ''}</div>`;
    const val = valueHtml(T.value_by_currency);
    const health = ['red', 'amber', 'green'].filter((h) => T.health[h]).map((h) => `<span class="org-hc">${PM.healthChip(h)}<b>${T.health[h]}</b></span>`).join('');
    const rows = d.projects.map((p) => `<tr><td><a href="#/p/${p.id}/overview"><b>${esc(p.name)}</b></a></td><td>${PM.healthChip(p.health)}</td><td>${p.progress == null ? '' : p.progress + '%'}</td><td>${p.overdue}</td><td>${esc(p.forecast_end || '')}</td></tr>`).join('');
    let place = '';
    let all = [], progs = [], myRoles = [];
    try { myRoles = (await PM.api('GET', `/api/orgs/${wid}`)).roles; } catch (e) { myRoles = []; }
    // placing projects is for the roles that manage them, a Viewer only reads the numbers
    if (myRoles.some((x) => ['admin', 'pmo_director', 'program_manager'].includes(x))) { try { all = (await PM.api('GET', `/api/orgs/${wid}/projects`)).projects; progs = (await PM.api('GET', `/api/orgs/${wid}/programs`)).programs.filter((x) => x.status === 'active'); } catch (e) { all = []; } }
    let structure = false, ports = [];
    try { structure = myRoles.some((x) => ['admin', 'pmo_director'].includes(x)); if (structure) ports = (await PM.api('GET', `/api/orgs/${wid}/portfolios`)).portfolios.filter((x) => x.status === 'active'); } catch (e) { structure = false; }
    const manage = all.length || progs.length;
    const cur = progs.find((x) => x.id === Number(pid));
    const pfSel = structure ? `<div class="card mt"><div class="card-head"><h3>${t('org_portfolio')}</h3></div><div class="row wrap"><select id="pgF"><option value="">${t('org_no_program')}</option>${ports.map((x) => `<option value="${x.id}" ${cur && cur.portfolio_id === x.id ? 'selected' : ''}>${esc(x.name)}</option>`).join('')}</select><button class="btn" id="pgFGo">${t('org_add')}</button></div></div>` : '';
    if (manage) place = `<div class="card mt"><div class="card-head"><h3>${t('org_place')}</h3></div><div class="row wrap"><select id="plP"><option value="">${t('org_unplaced')}</option>${all.map((x) => `<option value="${x.id}">${esc(x.name)}${x.program_id ? '' : ''}</option>`).join('')}</select><select id="plG"><option value="${pid}">${esc(d.name)}</option><option value="">${t('org_no_program')}</option>${progs.filter((x) => x.id !== Number(pid)).map((x) => `<option value="${x.id}">${esc(x.name)}</option>`).join('')}</select><button class="btn" id="plGo">${t('org_add')}</button>${structure ? `<button class="btn" id="pgCl">${t('org_close_program')}</button>` : ''}</div></div>${pfSel}`;
    $c().innerHTML = `<div class="page org-page">${back}<div class="page-head"><div><h1>${esc(d.name)}</h1><div class="row wrap">${health}</div></div></div>
      <div class="grid g4">${kpi(t('org_kpi_projects'), T.active + ' / ' + T.projects)}${kpi(t('org_kpi_progress'), T.progress + '%', t('org_kpi_planned', { n: T.planned }))}${kpi(t('org_kpi_spi'), T.spi == null ? '-' : T.spi)}${kpi(t('org_kpi_overdue'), T.overdue)}</div>
      <div class="grid g3 mt">${kpi(t('org_kpi_review'), T.pending_review)}${kpi(t('org_kpi_value'), val)}${kpi(t('org_kpi_end'), esc(T.latest_forecast_end || '-'))}</div>
      <div class="card mt"><div class="table-wrap">${d.projects.length ? `<table><thead><tr><th>${t('org_col_project')}</th><th>${t('org_col_health')}</th><th>${t('org_col_progress')}</th><th>${t('org_col_overdue')}</th><th>${t('org_col_end')}</th></tr></thead><tbody>${rows}</tbody></table>` : `<p class="muted">${t('org_none_projects')}</p>`}</div></div>${place}</div>`;
    if ($('#plGo')) $('#plGo').onclick = async () => { if (!$('#plP').value) return; try { await PM.api('PUT', `/api/orgs/${wid}/projects/${$('#plP').value}/program`, { program_id: $('#plG').value ? Number($('#plG').value) : null }); await programPage(wid, pid); } catch (e) { fail(e); } };
    if ($('#pgFGo')) $('#pgFGo').onclick = async () => { try { await PM.api('PUT', `/api/orgs/${wid}/programs/${pid}/portfolio`, { portfolio_id: $('#pgF').value ? Number($('#pgF').value) : null }); PM.toast(t('org_done'), 'ok'); } catch (e) { fail(e); } };
    if ($('#pgCl')) $('#pgCl').onclick = async () => { if (!(await PM.confirmDlg({ title: t('org_close_program'), message: t('org_close_confirm'), ok: t('org_close_program'), danger: true }))) return; try { await PM.api('DELETE', `/api/orgs/${wid}/programs/${pid}`); location.hash = '#/organization/' + wid; } catch (e) { fail(e); } };
  }

  const kpi = (l, v, sub) => `<div class="card"><div class="small muted">${l}</div><div style="font-size:var(--fs-metric);font-weight:var(--fw)">${v}</div>${sub ? `<div class="small muted">${sub}</div>` : ''}</div>`;
  const totalsHtml = (T) => {
    const val = valueHtml(T.value_by_currency);
    const health = ['red', 'amber', 'green'].filter((h) => T.health[h]).map((h) => `<span class="org-hc">${PM.healthChip(h)}<b>${T.health[h]}</b></span>`).join('');
    return `<div class="row wrap">${health}</div><div class="grid g4 mt">${kpi(t('org_kpi_projects'), T.active + ' / ' + T.projects)}${kpi(t('org_kpi_progress'), T.progress + '%', t('org_kpi_planned', { n: T.planned }))}${kpi(t('org_kpi_spi'), T.spi == null ? '-' : T.spi)}${kpi(t('org_kpi_overdue'), T.overdue)}</div>
      <div class="grid g3 mt">${kpi(t('org_kpi_review'), T.pending_review)}${kpi(t('org_kpi_value'), val)}${kpi(t('org_kpi_end'), esc(T.latest_forecast_end || '-'))}</div>`;
  };
  const childTable = (title, rows, href) => rows.length ? `<div class="card mt"><div class="card-head"><h3>${title}</h3></div><div class="table-wrap"><table><thead><tr><th>${t('org_col_name')}</th><th>${t('org_col_health')}</th><th>${t('org_col_progress')}</th><th>${t('org_col_overdue')}</th><th>${t('org_kpi_projects')}</th></tr></thead><tbody>${rows.map((c) => { const T = c.totals, h = T.health.red ? 'red' : T.health.amber ? 'amber' : 'green'; return `<tr><td><a href="${href(c)}"><b>${esc(c.name)}</b></a></td><td>${T.active ? PM.healthChip(h) : ''}</td><td>${T.progress}%</td><td>${T.overdue}</td><td>${T.projects}</td></tr>`; }).join('')}</tbody></table></div></div>` : '';
  const projectTable = (title, list) => list.length ? `<div class="card mt"><div class="card-head"><h3>${title}</h3></div><div class="table-wrap"><table><thead><tr><th>${t('org_col_project')}</th><th>${t('org_col_health')}</th><th>${t('org_col_progress')}</th><th>${t('org_col_overdue')}</th><th>${t('org_col_end')}</th></tr></thead><tbody>${list.map((p) => `<tr><td><a href="#/p/${p.id}/overview"><b>${esc(p.name)}</b></a></td><td>${PM.healthChip(p.health)}</td><td>${p.progress == null ? '' : p.progress + '%'}</td><td>${p.overdue}</td><td>${esc(p.forecast_end || '')}</td></tr>`).join('')}</tbody></table></div></div>` : '';
  const head = (wid, name) => `<a class="small" href="#/organization/${wid}/structure">${icon('chev_l')} ${t('os_title')}</a><div class="page-head"><div><h1>${esc(name)}</h1></div></div>`;

  async function portfolioPage(wid, id) {
    const d = await PM.api('GET', `/api/orgs/${wid}/portfolios/${id}/dashboard`);
    if (d.restricted) { $c().innerHTML = `<div class="page org-page">${head(wid, d.name)}<div class="card"><p>${t('org_restricted', { n: d.project_count })}</p></div></div>`; return; }
    let closeBtn = '';
    try { await PM.api('GET', `/api/orgs/${wid}/members`); const o = await PM.api('GET', `/api/orgs/${wid}`); if (o.roles.some((x) => ['admin', 'pmo_director'].includes(x))) closeBtn = `<div class="row mt"><button class="btn" id="pfCl">${t('org_close_portfolio')}</button></div>`; } catch (e) { closeBtn = ''; }
    $c().innerHTML = `<div class="page org-page">${head(wid, d.name)}${totalsHtml(d.totals)}${childTable(t('org_programs'), d.programs, (c) => `#/organization/${wid}/program/${c.id}`)}${projectTable(t('org_kpi_projects'), d.projects)}${closeBtn}</div>`;
    if ($('#pfCl')) $('#pfCl').onclick = async () => { if (!(await PM.confirmDlg({ title: t('org_close_portfolio'), message: t('org_close_portfolio_confirm'), ok: t('org_close_portfolio'), danger: true }))) return; try { await PM.api('DELETE', `/api/orgs/${wid}/portfolios/${id}`); location.hash = '#/organization/' + wid; } catch (e) { fail(e); } };
  }
})();
