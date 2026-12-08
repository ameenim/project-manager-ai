/* Agents.
   One place that lists the agents of the app. Phase 0 shows the built in agents: the Thinking Area assistant, the document agent,
   the meeting agent and the watcher that reads Outlook and Jira. They are view only. Nothing here edits, pauses or removes them,
   and the work still happens in the screens that own it, so this page links back to those screens. */
(function () {
  'use strict';
  const PM = window.PM;
  const { esc, t, icon } = PM;

  Object.assign(PM.I18N.en, {
    nav_agents: 'Agents', ag_title: 'Agents', ag_sub: 'The helpers that work for you across the app. Built in agents are view only.',
    ag_built_in: 'Built in', ag_view_only: 'View only', ag_ready: 'Ready', ag_setup: 'Needs setup', ag_back: 'All agents',
    ag_sec_builtin: 'Built in agents', ag_edit: 'Edit', ag_remove: 'Remove',
    ag_locked: 'Built in agents are view only. They cannot be edited or removed.',
    ag_h_does: 'What it does', ag_h_works: 'Where it works', ag_h_out: 'Where results appear', ag_h_needs: 'What it needs', ag_h_mode: 'How much it does on its own',
    ag_mode_notify: 'Tells you', ag_mode_suggest: 'Suggests', ag_mode_approve: 'Asks first', ag_mode_auto: 'Acts alone',
    ag_wk_thinking: 'Thinking Area', ag_wk_project: 'Every project screen', ag_wk_documents: 'Project documents', ag_wk_review: 'Review tab',
    ag_wk_reports: 'Reports and client templates', ag_wk_meetings: 'Meetings tab', ag_wk_updates: 'Updates inbox', ag_wk_notifications: 'Notification center',
    ag_need_claude: 'The AI service must be connected on the server.', ag_need_jira_or_outlook: 'Connect Outlook or Jira so it has something to watch.',
    ag_out_action_cards: 'Action cards in the chat. You press Apply, and Undo brings the old value back.',
    ag_out_review: 'Items in the Review tab. Nothing changes in the plan until you accept an item.',
    ag_out_updates: 'Items in the Updates inbox. You assign, apply or dismiss each one.',
    ag_open_thinking: 'Open Thinking Area', ag_open_projects: 'Open projects', ag_failed: 'Agents could not load.',
    ag_thinking_name: 'Thinking Area assistant', ag_thinking_short: 'Answers questions about your projects and makes changes you approve.',
    ag_thinking_d1: 'Reads your projects, schedule, risks and payments to answer in plain words.', ag_thinking_d2: 'Proposes changes as action cards that you apply or undo.', ag_thinking_d3: 'Suggests next steps from late tasks, risks and deadlines.',
    ag_documents_name: 'Document agent', ag_documents_short: 'Reads contracts and files, then writes reports and client documents.',
    ag_documents_d1: 'Extracts tasks, payments, risks and requirements from uploaded documents.', ag_documents_d2: 'Sends what it found to the Review tab for you to accept.', ag_documents_d3: 'Writes reports, one pagers and client documents from project data.',
    ag_meetings_name: 'Meeting agent', ag_meetings_short: 'Turns a meeting into minutes and project updates.',
    ag_meetings_d1: 'Transcribes recordings and live meetings.', ag_meetings_d2: 'Writes the minutes with decisions, actions and risks.', ag_meetings_d3: 'Sends the items to the Updates inbox so you decide what to apply.',
    ag_watcher_name: 'Watcher', ag_watcher_short: 'Watches Outlook and Jira and brings changes to your inbox.',
    ag_watcher_d1: 'Checks your connected Outlook and Jira on a schedule.', ag_watcher_d2: 'Turns new mail and ticket changes into items in the Updates inbox.', ag_watcher_d3: 'Raises late tasks and payments in the notification center.',
  });
  Object.assign(PM.I18N.ar, {
    nav_agents: 'الوكلاء', ag_title: 'الوكلاء', ag_sub: 'المساعدون الذين يعملون لصالحك في التطبيق. الوكلاء المدمجون للعرض فقط.',
    ag_built_in: 'مدمج', ag_view_only: 'للعرض فقط', ag_ready: 'جاهز', ag_setup: 'يحتاج إعدادا', ag_back: 'كل الوكلاء',
    ag_sec_builtin: 'الوكلاء المدمجون', ag_edit: 'تعديل', ag_remove: 'إزالة',
    ag_locked: 'الوكلاء المدمجون للعرض فقط ولا يمكن تعديلهم أو إزالتهم.',
    ag_h_does: 'ماذا يفعل', ag_h_works: 'أين يعمل', ag_h_out: 'أين تظهر النتائج', ag_h_needs: 'ماذا يحتاج', ag_h_mode: 'مقدار ما ينجزه بنفسه',
    ag_mode_notify: 'يخبرك', ag_mode_suggest: 'يقترح', ag_mode_approve: 'يسأل أولا', ag_mode_auto: 'يعمل وحده',
    ag_wk_thinking: 'مساحة التفكير', ag_wk_project: 'كل شاشات المشروع', ag_wk_documents: 'مستندات المشروع', ag_wk_review: 'تبويب المراجعة',
    ag_wk_reports: 'التقارير وقوالب العميل', ag_wk_meetings: 'تبويب الاجتماعات', ag_wk_updates: 'صندوق التحديثات', ag_wk_notifications: 'مركز الإشعارات',
    ag_need_claude: 'يجب ربط خدمة الذكاء الاصطناعي على الخادم.', ag_need_jira_or_outlook: 'اربط Outlook أو Jira ليكون لديه ما يراقبه.',
    ag_out_action_cards: 'بطاقات إجراء في المحادثة. تضغط تطبيق، ويعيد التراجع القيمة السابقة.',
    ag_out_review: 'عناصر في تبويب المراجعة. لا يتغير شيء في الخطة حتى تقبل العنصر.',
    ag_out_updates: 'عناصر في صندوق التحديثات. تسند كل عنصر أو تطبقه أو تتجاهله.',
    ag_open_thinking: 'افتح مساحة التفكير', ag_open_projects: 'افتح المشاريع', ag_failed: 'تعذر تحميل الوكلاء.',
    ag_thinking_name: 'مساعد مساحة التفكير', ag_thinking_short: 'يجيب عن أسئلة مشاريعك وينفذ التغييرات التي توافق عليها.',
    ag_thinking_d1: 'يقرأ مشاريعك وجدولك ومخاطرك ودفعاتك ليجيب بكلمات واضحة.', ag_thinking_d2: 'يقترح التغييرات في بطاقات إجراء تطبقها أو تتراجع عنها.', ag_thinking_d3: 'يقترح الخطوات التالية من المهام المتأخرة والمخاطر والمواعيد.',
    ag_documents_name: 'وكيل المستندات', ag_documents_short: 'يقرأ العقود والملفات ثم يكتب التقارير ومستندات العميل.',
    ag_documents_d1: 'يستخرج المهام والدفعات والمخاطر والمتطلبات من المستندات المرفوعة.', ag_documents_d2: 'يرسل ما وجده إلى تبويب المراجعة لتقبله أنت.', ag_documents_d3: 'يكتب التقارير والملخصات ومستندات العميل من بيانات المشروع.',
    ag_meetings_name: 'وكيل الاجتماعات', ag_meetings_short: 'يحول الاجتماع إلى محضر وتحديثات للمشروع.',
    ag_meetings_d1: 'ينسخ التسجيلات والاجتماعات المباشرة.', ag_meetings_d2: 'يكتب المحضر بالقرارات والإجراءات والمخاطر.', ag_meetings_d3: 'يرسل العناصر إلى صندوق التحديثات لتقرر ما تطبقه.',
    ag_watcher_name: 'المراقب', ag_watcher_short: 'يراقب Outlook وJira ويحمل التغييرات إلى صندوقك.',
    ag_watcher_d1: 'يفحص Outlook وJira المربوطين حسب جدول.', ag_watcher_d2: 'يحول البريد الجديد وتغييرات التذاكر إلى عناصر في صندوق التحديثات.', ag_watcher_d3: 'يرفع المهام والدفعات المتأخرة في مركز الإشعارات.',
  });

  // where each place named by the server opens
  const GO = { thinking: '#/thinking', project: '#/projects', documents: '#/projects', review: '#/projects', reports: '#/projects', meetings: '#/projects', updates: '#/projects', notifications: '#/notifications' };
  const $c = () => document.getElementById('content');
  const statusChip = (a) => `<span class="ag-chip ${a.ready ? 'ok' : 'warn'}">${t(a.ready ? 'ag_ready' : 'ag_setup')}</span>`;
  const lockChips = () => `<span class="ag-chip">${t('ag_built_in')}</span><span class="ag-chip">${icon('lock')}${t('ag_view_only')}</span>`;

  function card(a) {
    return `<a class="card ag-card" href="#/agents/${esc(a.key)}" data-agent="${esc(a.id)}"><span class="ag-ic">${icon('agent')}</span><div class="grow ag-main"><div class="ag-top"><b>${esc(t('ag_' + a.key + '_name'))}</b>${statusChip(a)}</div><div class="small muted">${esc(t('ag_' + a.key + '_short'))}</div><div class="ag-chips">${lockChips()}</div></div><span class="ag-go">${icon('chev_r', 'flip')}</span></a>`;
  }

  async function list() {
    const r = await PM.api('GET', '/api/agents');
    $c().innerHTML = `<div class="page ag-page"><div class="page-head"><div><h1>${t('ag_title')}</h1><p class="muted">${t('ag_sub')}</p></div></div><h2 class="ag-sec">${t('ag_sec_builtin')}</h2><div class="ag-list">${r.agents.map(card).join('')}</div></div>`;
  }

  async function detail(key) {
    const r = await PM.api('GET', '/api/agents');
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

  PM.views.agents = async function (key) {
    PM.shell('agents', '');
    try { if (key) await detail(key); else await list(); } catch (e) { $c().innerHTML = `<div class="page"><div class="card empty">${esc(e.message || t('ag_failed'))}</div></div>`; }
  };
})();
