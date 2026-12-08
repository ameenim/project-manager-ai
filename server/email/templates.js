// Every email the platform sends: the catalog (who gets it, whether it can be turned off) and the writing of each one in
// English and Arabic. render() returns the subject, a plain text body and an HTML body. People type some of the words in
// an email (a project manager's name, a report title, a message to a client), and those words reach outside readers, so
// every typed value goes through plain() first: no links, no addresses, no line breaks, a fixed length.
'use strict';

// ---------- what may go into a subject or a body ----------
const URL_RE = /\b(?:https?:\/\/|www\.)\S+/gi;
const MAIL_RE = /[^\s@<>()]+@[^\s@<>()]+\.[^\s@<>()]{2,}/g;
// letters of every language, digits, spaces and common punctuation stay. Control and invisible direction characters go.
const CTRL_RE = /[\u0000-\u001f\u007f-\u009f​-‏‪-‮⁦-⁩﻿]/g;
function plain(v, max = 120) {
  let s = String(v == null ? '' : v).replace(CTRL_RE, ' ').replace(URL_RE, '').replace(MAIL_RE, '').replace(/\s+/g, ' ').trim();
  if (s.length > max) s = s.slice(0, Math.max(1, max - 1)).replace(/\s+\S*$/, '').trimEnd() + '…';
  return s;
}
// A message from a project manager keeps its line breaks (up to 6 lines) but still loses links and addresses.
function note(v, max = 500) {
  const lines = String(v == null ? '' : v).replace(/\r/g, '').split('\n').map((l) => l.replace(CTRL_RE, ' ').replace(URL_RE, '').replace(MAIL_RE, '').replace(/[ \t]+/g, ' ').trim());
  let s = lines.join('\n').replace(/\n{3,}/g, '\n\n').trim();
  if (s.length > max) s = s.slice(0, max - 1).trimEnd() + '…';
  return s.split('\n').slice(0, 8).join('\n');
}
// A message that asks the reader for a secret or for money is refused, because the platform sends it under its own name.
const ASK_RE = /\b(?:send|enter|share|confirm|provide|reply with|give)\b[^.\n]{0,50}\b(?:password|passcode|pin|otp|one time code|verification code|card number|cvv|bank details|iban|account number|login)\b/i;
const asksForSecrets = (s) => ASK_RE.test(String(s || ''));

const h = (v) => String(v == null ? '' : v).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const hexOk = (c) => (/^#[0-9a-fA-F]{6}$/.test(String(c || '')) ? c : '#2F55E4');
const lang2 = (l) => (l === 'ar' ? 'ar' : 'en');
const day = (d, lang) => { const t = d ? new Date(d) : null; if (!t || Number.isNaN(+t)) return ''; return t.toLocaleDateString(lang === 'ar' ? 'ar-EG-u-nu-latn' : 'en-US', { year: 'numeric', month: 'long', day: 'numeric', timeZone: 'UTC' }); };

// ---------- catalog ----------
// group: where it shows in the settings. category: the switch a person has for it (null means it cannot be turned off).
// external: the reader may not have an account.
const CATALOG = [
  { key: 'verify_email', label: 'Confirm email address', group: 'Account security', mandatory: true },
  { key: 'reset_password', label: 'Password reset link', group: 'Account security', mandatory: true },
  { key: 'password_changed', label: 'Password was changed', group: 'Account security', mandatory: true },
  { key: 'report_shared', label: 'Report, minutes or closure documents shared', group: 'Sharing', mandatory: true, external: true },
  { key: 'project_invite', label: 'Added to a project', group: 'Sharing', mandatory: true },
  { key: 'org_invite', label: 'Organization invitation', group: 'Organization', mandatory: true },
  { key: 'handover', label: 'Project assigned to you', group: 'Organization', category: 'assignments' },
  { key: 'late_tasks', label: 'Late tasks or payments alert', group: 'Notifications', category: 'late_tasks' },
  { key: 'digest', label: 'Daily or weekly digest', group: 'Notifications', category: 'digest' },
  { key: 'trial_ending', label: 'Trial ending', group: 'Billing and plan', mandatory: true },
  { key: 'ai_units_low', label: 'AI units running low', group: 'Billing and plan', category: 'ai_units' },
];
const BY_KEY = Object.fromEntries(CATALOG.map((c) => [c.key, c]));
// the switches a person sees. frequency lists what each one allows.
const CATEGORIES = [
  { key: 'late_tasks', label: 'Late tasks and payments', hint: 'An email when tasks or payments in a project become late.', freq: ['instant', 'off'], def: 'instant' },
  { key: 'digest', label: 'Digest', hint: 'One email that sums up what needs your attention.', freq: ['daily', 'weekly', 'off'], def: 'off' },
  { key: 'assignments', label: 'Projects assigned to you', hint: 'An email when a project is handed over to you.', freq: ['instant', 'off'], def: 'instant' },
  { key: 'ai_units', label: 'AI units', hint: 'An email when most of your AI units are used.', freq: ['instant', 'off'], def: 'instant' },
];

// ---------- words ----------
const ROLE = {
  en: { admin: 'Organization admin', pmo_director: 'PMO Director', program_manager: 'Program Manager', project_manager: 'Project Manager', viewer: 'Viewer', auditor: 'Auditor', manager: 'Project manager', editor: 'Editor' },
  ar: { admin: 'مسؤول المنظمة', pmo_director: 'مدير مكتب إدارة المشاريع', program_manager: 'مدير البرنامج', project_manager: 'مدير المشروع', viewer: 'مشاهد', auditor: 'مدقق', manager: 'مدير المشروع', editor: 'محرر' },
};
const roleName = (r, lang) => (ROLE[lang] || ROLE.en)[r] || plain(String(r || '').replace(/_/g, ' '), 40);
const S = {
  en: {
    brand: 'Project Manager AI', hi: (n) => (n ? `Hi ${n},` : 'Hi,'), report: 'Report', project: 'Project', type: 'Report type', period: 'Period', by: 'Shared by', on: 'Shared on', expires: 'Link expires', status: 'Status', file: 'File',
    msgFrom: (n) => `Message from ${n}`, notYou: 'If you did not expect this, you can ignore it.',
    foot_system: 'You are receiving this email because of activity on your Project Manager AI account.',
    foot_prefs: 'Manage email preferences', foot_unsub: 'Unsubscribe from this type of email', foot_report: 'Report this email', foot_stop: 'Stop emails like this from Project Manager AI',
    foot_share: (pm) => `Sent by Project Manager AI on behalf of ${pm}. You received this because ${pm} entered your email address. Not expecting it?`,
    noreply: 'Please do not reply to this message, the mailbox is not monitored.',
    open: 'Open', late: 'late', tasks: 'late tasks', payments: 'late payments', due: 'Due',
  },
  ar: {
    brand: 'مدير المشاريع الذكي', hi: (n) => (n ? `مرحبًا ${n}،` : 'مرحبًا،'), report: 'التقرير', project: 'المشروع', type: 'نوع التقرير', period: 'الفترة', by: 'تمت المشاركة بواسطة', on: 'تاريخ المشاركة', expires: 'ينتهي الرابط في', status: 'الحالة', file: 'الملف',
    msgFrom: (n) => `رسالة من ${n}`, notYou: 'إذا لم تكن تتوقع هذه الرسالة فيمكنك تجاهلها.',
    foot_system: 'وصلتك هذه الرسالة بسبب نشاط على حسابك في مدير المشاريع الذكي.',
    foot_prefs: 'إدارة تفضيلات البريد', foot_unsub: 'إلغاء الاشتراك في هذا النوع من الرسائل', foot_report: 'الإبلاغ عن هذه الرسالة', foot_stop: 'إيقاف رسائل مثل هذه من مدير المشاريع الذكي',
    foot_share: (pm) => `أُرسلت هذه الرسالة من مدير المشاريع الذكي نيابة عن ${pm}. وصلتك لأن ${pm} أدخل عنوان بريدك. لم تكن تتوقعها؟`,
    noreply: 'يرجى عدم الرد على هذه الرسالة لأن صندوق البريد غير مراقب.',
    open: 'فتح', late: 'متأخر', tasks: 'مهام متأخرة', payments: 'دفعات متأخرة', due: 'الاستحقاق',
  },
};

// ---------- the writing of each email ----------
// Each builder returns { subject, headline, paras: [..], quote, rows: [[label, value]], button: { label, url }, after: [..] }.
const BUILD = {
  verify_email(d, L, lang) {
    const en = lang === 'en';
    return {
      subject: en ? 'Confirm your email for Project Manager AI' : 'أكّد بريدك الإلكتروني لمدير المشاريع الذكي',
      headline: en ? 'Confirm your email address' : 'أكّد عنوان بريدك الإلكتروني',
      paras: [L.hi(plain(d.name, 40)), en ? `Confirm your email address to finish setting up your account. This link works for ${d.hours || 48} hours.` : `أكّد عنوان بريدك الإلكتروني لإكمال إعداد حسابك. يعمل هذا الرابط لمدة ${d.hours || 48} ساعة.`],
      button: { label: en ? 'Confirm email' : 'تأكيد البريد', url: d.url }, after: [L.notYou],
    };
  },
  reset_password(d, L, lang) {
    const en = lang === 'en';
    return {
      subject: en ? 'Reset your Project Manager AI password' : 'إعادة تعيين كلمة مرور مدير المشاريع الذكي',
      headline: en ? 'Choose a new password' : 'اختر كلمة مرور جديدة',
      paras: [L.hi(plain(d.name, 40)), en ? `Use this link to choose a new password. It works once and stops working after ${d.minutes || 30} minutes.` : `استخدم هذا الرابط لاختيار كلمة مرور جديدة. يعمل مرة واحدة فقط وينتهي بعد ${d.minutes || 30} دقيقة.`],
      button: { label: en ? 'Choose a new password' : 'اختيار كلمة مرور جديدة', url: d.url },
      after: [en ? 'If you did not ask for this, ignore this email. Your password stays the same.' : 'إذا لم تطلب ذلك فتجاهل هذه الرسالة. ستبقى كلمة مرورك كما هي.'],
    };
  },
  password_changed(d, L, lang) {
    const en = lang === 'en';
    return {
      subject: en ? 'Your password was changed' : 'تم تغيير كلمة مرورك',
      headline: en ? 'Your password was changed' : 'تم تغيير كلمة مرورك',
      paras: [L.hi(plain(d.name, 40)), en ? `The password for your account was changed on ${plain(d.when, 60)}. You were signed out on every device.` : `تم تغيير كلمة مرور حسابك في ${plain(d.when, 60)}. تم تسجيل خروجك من جميع الأجهزة.`],
      button: d.url ? { label: en ? 'Reset my password' : 'إعادة تعيين كلمة المرور', url: d.url } : null,
      after: [en ? 'If this was you, no action is needed. If it was not you, reset your password now and contact support.' : 'إذا كنت أنت من قام بذلك فلا حاجة لأي إجراء. وإذا لم تكن أنت فأعد تعيين كلمة المرور الآن وتواصل مع الدعم.'],
    };
  },
  report_shared(d, L, lang) {
    const en = lang === 'en';
    const pm = plain(d.pm, 50) || (en ? 'A project manager' : 'مدير مشروع');
    const title = plain(d.title, 90);
    const kind = d.kind === 'minutes' ? 'minutes' : d.kind === 'closure' ? 'closure' : 'report';
    const W = {
      en: { report: ['shared a report with you', 'a report'], minutes: ['shared the minutes of', 'the minutes'], closure: ['shared the closure documents for', 'the closure documents'] },
      ar: { report: ['شارك معك تقريرًا', 'تقريرًا'], minutes: ['شارك معك محضر اجتماع', 'محضر الاجتماع'], closure: ['شارك معك مستندات إغلاق', 'مستندات الإغلاق'] },
    }[lang][kind];
    // the name comes first so it stays visible when the subject is cut short in a narrow inbox
    const subject = kind === 'report' ? `${pm} ${W[0]}: ${title}` : kind === 'minutes' ? (en ? `${pm} shared the minutes of ${title}` : `${pm} ${W[0]}: ${title}`) : (en ? `${pm} shared the closure documents for ${title}` : `${pm} ${W[0]}: ${title}`);
    const rows = [
      [L.report, title], [L.project, plain(d.project, 90)], [L.type, plain(d.report_type, 60)], [L.period, plain(d.period, 60)], [L.status, plain(d.status_line, 100)],
      [L.by, pm], [L.on, plain(d.shared_on, 40)], [L.expires, plain(d.expires, 40)],
    ].filter((r) => r[1]);
    return {
      subject,
      headline: en ? `${pm} shared ${W[1]} with you` : `${pm} ${W[0]}`,
      paras: [],
      quote: d.message ? { label: L.msgFrom(pm), text: note(d.message) } : null,
      rows,
      button: { label: en ? 'View full report' : 'عرض التقرير كاملًا', url: d.url },
      after: d.passcode ? [en ? `This report is protected. ${pm} will share the passcode with you separately.` : `هذا التقرير محمي. سيشاركك ${pm} رمز الدخول بشكل منفصل.`] : [],
    };
  },
  project_invite(d, L, lang) {
    const en = lang === 'en';
    const pm = plain(d.pm, 50) || (en ? 'A colleague' : 'زميل'); const pr = plain(d.project, 90);
    return {
      subject: en ? `${pm} added you to ${pr}` : `${pm} أضافك إلى ${pr}`,
      headline: en ? `You were added to ${pr}` : `تمت إضافتك إلى ${pr}`,
      paras: [L.hi(plain(d.name, 40)), en ? `${pm} added you to the project ${pr} as ${roleName(d.role, 'en').toLowerCase()}.` : `أضافك ${pm} إلى المشروع ${pr} بدور ${roleName(d.role, 'ar')}.`],
      button: { label: en ? 'Open the project' : 'فتح المشروع', url: d.url },
    };
  },
  org_invite(d, L, lang) {
    const en = lang === 'en';
    const who = plain(d.admin, 50) || (en ? 'An administrator' : 'مسؤول'); const org = plain(d.org, 80);
    return {
      subject: en ? `${who} invited you to join ${org}` : `${who} دعاك للانضمام إلى ${org}`,
      headline: en ? `Join ${org}` : `انضم إلى ${org}`,
      paras: [en ? `${who} invited you to join ${org} as ${roleName(d.role, 'en')}. Sign in with this email address and accept the invitation from the organization switcher.` : `دعاك ${who} للانضمام إلى ${org} بدور ${roleName(d.role, 'ar')}. سجّل الدخول بهذا البريد ثم اقبل الدعوة من مبدّل المنظمات.`],
      button: d.url ? { label: en ? 'Open Project Manager AI' : 'فتح مدير المشاريع الذكي', url: d.url } : null,
    };
  },
  handover(d, L, lang) {
    const en = lang === 'en'; const pr = plain(d.project, 90);
    return {
      subject: en ? `${pr} was assigned to you` : `تم إسناد ${pr} إليك`,
      headline: en ? `${pr} was assigned to you` : `تم إسناد ${pr} إليك`,
      paras: [L.hi(plain(d.name, 40)), en ? `A project in ${plain(d.org, 80) || 'your organization'} was handed over to you. It keeps its full history, risks, payments and meetings.` : `تم تسليم مشروع في ${plain(d.org, 80) || 'منظمتك'} إليك. يحتفظ المشروع بسجله الكامل ومخاطره ودفعاته واجتماعاته.`],
      button: { label: en ? 'Open the project' : 'فتح المشروع', url: d.url },
    };
  },
  late_tasks(d, L, lang) {
    const en = lang === 'en'; const pr = plain(d.project, 90); const n = Number(d.n) || 0;
    const pay = d.kind === 'payments';
    const rows = (d.items || []).slice(0, 8).map((i) => [plain(i.title, 80), `${L.due} ${plain(i.due, 20)} (${Number(i.late_days) || 0} ${en ? 'days late' : 'يومًا تأخير'})`]);
    return {
      subject: pay ? (en ? `${n} payment${n === 1 ? ' is' : 's are'} late in ${pr}` : `${n} دفعات متأخرة في ${pr}`) : (en ? `${n} task${n === 1 ? ' is' : 's are'} late in ${pr}` : `${n} مهام متأخرة في ${pr}`),
      headline: pay ? (en ? `${n} late payment${n === 1 ? '' : 's'} in ${pr}` : `${n} دفعات متأخرة في ${pr}`) : (en ? `${n} late task${n === 1 ? '' : 's'} in ${pr}` : `${n} مهام متأخرة في ${pr}`),
      paras: [L.hi(plain(d.name, 40))],
      rows, button: { label: en ? 'Open the project' : 'فتح المشروع', url: d.url },
    };
  },
  digest(d, L, lang) {
    const en = lang === 'en';
    const rows = (d.sections || []).slice(0, 12).map((s) => [plain(s.project, 80), [s.late_tasks ? `${s.late_tasks} ${L.tasks}` : '', s.late_payments ? `${s.late_payments} ${L.payments}` : ''].filter(Boolean).join(', ')]);
    return {
      subject: en ? `Your project digest for ${plain(d.date, 40)}` : `ملخص مشاريعك ليوم ${plain(d.date, 40)}`,
      headline: en ? 'What needs your attention' : 'ما يحتاج إلى انتباهك',
      paras: [L.hi(plain(d.name, 40)), ...(d.plan ? [plain(d.plan, 160)] : [])],
      rows, button: { label: en ? 'Open Project Manager AI' : 'فتح مدير المشاريع الذكي', url: d.url },
    };
  },
  trial_ending(d, L, lang) {
    const en = lang === 'en'; const n = Number(d.days) || 0;
    const over = d.over || n <= 0;
    return {
      subject: over ? (en ? 'Your trial has ended' : 'انتهت فترتك التجريبية') : (en ? `Your trial ends in ${n} day${n === 1 ? '' : 's'}` : `تنتهي فترتك التجريبية خلال ${n} أيام`),
      headline: over ? (en ? 'Your trial has ended' : 'انتهت فترتك التجريبية') : (en ? `Your trial ends in ${n} day${n === 1 ? '' : 's'}` : `تنتهي فترتك التجريبية خلال ${n} أيام`),
      paras: [L.hi(plain(d.name, 40)), en ? 'Subscribe to keep your projects, reports and AI tools running without a break.' : 'اشترك لتواصل العمل على مشاريعك وتقاريرك وأدوات الذكاء الاصطناعي دون انقطاع.'],
      button: { label: en ? 'See plans' : 'عرض الخطط', url: d.url },
    };
  },
  ai_units_low(d, L, lang) {
    const en = lang === 'en'; const pct = Number(d.pct) || 0;
    return {
      subject: en ? `You have used ${pct}% of your AI units` : `استخدمت ${pct}% من وحدات الذكاء الاصطناعي`,
      headline: en ? `${pct}% of your AI units are used` : `تم استخدام ${pct}% من وحدات الذكاء الاصطناعي`,
      paras: [L.hi(plain(d.name, 40)), en ? (pct >= 100 ? 'Your AI units are used up. Add more or wait for the next period to keep using AI features.' : 'You can keep working. Add more units before they run out to avoid a pause in AI features.') : (pct >= 100 ? 'نفدت وحدات الذكاء الاصطناعي. أضف المزيد أو انتظر الفترة القادمة لمتابعة استخدام الميزات الذكية.' : 'يمكنك متابعة العمل. أضف وحدات قبل نفادها لتجنب توقف الميزات الذكية.')],
      button: { label: en ? 'Manage plan' : 'إدارة الخطة', url: d.url },
    };
  },
};

// Variables the super admin may use in a subject override: {{name}} style, filled from the same cleaned data.
const fillVars = (tpl, data) => String(tpl || '').replace(/\{\{\s*(\w+)\s*\}\}/g, (m, k) => (data[k] == null || typeof data[k] === 'object' ? '' : plain(data[k], 90)));

// ---------- layout ----------
function layout(spec, ctx) {
  const lang = ctx.lang, L = S[lang], rtl = lang === 'ar', dir = rtl ? 'rtl' : 'ltr', align = rtl ? 'right' : 'left';
  const color = hexOk(ctx.brandColor);
  const font = "-apple-system,'Segoe UI',Roboto,'Helvetica Neue',Arial,'Noto Sans Arabic',Tahoma,sans-serif";
  const logo = ctx.siteUrl ? `<img src="${h(ctx.siteUrl)}/brand/mark-512.png" width="32" height="32" alt="" style="display:inline-block;vertical-align:middle;border:0;border-radius:8px">` : '';
  const p = (t) => `<p style="margin:0 0 14px;font-size:15px;line-height:1.6;color:#2b3350">${h(t)}</p>`;
  const rows = (spec.rows || []).length ? `<table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="border:1px solid #e6e9f1;border-radius:10px;border-collapse:separate;margin:6px 0 20px">${spec.rows.map((r, i) => `<tr><td style="padding:10px 14px;font-size:13px;color:#5d6882;width:34%;text-align:${align};vertical-align:top;${i ? 'border-top:1px solid #eef0f6' : ''}">${h(r[0])}</td><td style="padding:10px 14px;font-size:14px;color:#14192d;text-align:${align};${i ? 'border-top:1px solid #eef0f6' : ''}">${h(r[1])}</td></tr>`).join('')}</table>` : '';
  const quote = spec.quote ? `<div style="margin:6px 0 18px;padding:12px 14px;background:#f6f8fc;border-${rtl ? 'right' : 'left'}:3px solid ${color};border-radius:6px"><div style="font-size:12px;color:#5d6882;margin-bottom:4px">${h(spec.quote.label)}</div><div style="font-size:14px;line-height:1.55;color:#14192d;white-space:pre-line">${h(spec.quote.text)}</div></div>` : '';
  const button = spec.button && spec.button.url ? `<table role="presentation" cellpadding="0" cellspacing="0" style="margin:8px 0 20px"><tr><td style="background:${color};border-radius:8px"><a href="${h(spec.button.url)}" style="display:inline-block;padding:12px 22px;font-size:15px;font-weight:600;color:#ffffff;text-decoration:none">${h(spec.button.label)}</a></td></tr></table><p style="margin:0 0 18px;font-size:12px;color:#5d6882;word-break:break-all">${h(spec.button.url)}</p>` : '';
  const after = (spec.after || []).filter(Boolean).map((t) => `<p style="margin:0 0 12px;font-size:13px;line-height:1.55;color:#5d6882">${h(t)}</p>`).join('');
  const links = [];
  if (ctx.reportUrl) links.push(`<a href="${h(ctx.reportUrl)}" style="color:#5d6882">${h(L.foot_report)}</a>`);
  if (ctx.stopUrl) links.push(`<a href="${h(ctx.stopUrl)}" style="color:#5d6882">${h(L.foot_stop)}</a>`);
  if (ctx.prefsUrl) links.push(`<a href="${h(ctx.prefsUrl)}" style="color:#5d6882">${h(L.foot_prefs)}</a>`);
  if (ctx.unsubPage) links.push(`<a href="${h(ctx.unsubPage)}" style="color:#5d6882">${h(L.foot_unsub)}</a>`);
  const lead = ctx.onBehalfOf ? L.foot_share(plain(ctx.onBehalfOf, 50)) : L.foot_system;
  const foot = `<p style="margin:0 0 8px;font-size:12px;line-height:1.55;color:#7a849c">${h(lead)}</p>${links.length ? `<p style="margin:0 0 8px;font-size:12px;line-height:1.7;color:#7a849c">${links.join(' &nbsp;|&nbsp; ')}</p>` : ''}${ctx.footerText ? `<p style="margin:0 0 8px;font-size:12px;color:#7a849c">${h(note(ctx.footerText, 300))}</p>` : ''}<p style="margin:0;font-size:12px;color:#9aa3b8">${h(L.noreply)}${ctx.legalAddress ? ' ' + h(plain(ctx.legalAddress, 160)) : ''}</p>`;
  const html = `<!doctype html><html lang="${lang}" dir="${dir}"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><meta name="color-scheme" content="light"><title>${h(spec.subject)}</title></head><body style="margin:0;padding:0;background:#f4f6fb;font-family:${font};direction:${dir}"><div style="display:none;max-height:0;overflow:hidden;opacity:0">${h(spec.headline)}</div><table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="background:#f4f6fb"><tr><td align="center" style="padding:24px 12px"><table role="presentation" width="560" cellpadding="0" cellspacing="0" style="width:100%;max-width:560px;background:#ffffff;border:1px solid #e6e9f1;border-radius:14px"><tr><td style="padding:22px 28px 6px;text-align:${align}">${logo} <span style="vertical-align:middle;font-size:15px;font-weight:600;color:#14192d">${h(ctx.brandName || L.brand)}</span></td></tr><tr><td style="padding:10px 28px 4px;text-align:${align}"><h1 style="margin:0 0 14px;font-size:22px;line-height:1.3;color:#14192d">${h(spec.headline)}</h1>${(spec.paras || []).filter(Boolean).map(p).join('')}${quote}${rows}${button}${after}</td></tr><tr><td style="padding:14px 28px 24px;border-top:1px solid #eef0f6;text-align:${align}">${foot}</td></tr></table></td></tr></table></body></html>`;
  // plain text version
  const t = [];
  t.push(spec.headline, '');
  (spec.paras || []).filter(Boolean).forEach((x) => t.push(x, ''));
  if (spec.quote) t.push(`${spec.quote.label}:`, spec.quote.text, '');
  (spec.rows || []).forEach((r) => t.push(`${r[0]}: ${r[1]}`));
  if ((spec.rows || []).length) t.push('');
  if (spec.button && spec.button.url) t.push(`${spec.button.label}:`, spec.button.url, '');
  (spec.after || []).filter(Boolean).forEach((x) => t.push(x, ''));
  t.push('--', lead);
  if (ctx.reportUrl) t.push(`${L.foot_report}: ${ctx.reportUrl}`);
  if (ctx.stopUrl) t.push(`${L.foot_stop}: ${ctx.stopUrl}`);
  if (ctx.prefsUrl) t.push(`${L.foot_prefs}: ${ctx.prefsUrl}`);
  if (ctx.unsubPage) t.push(`${L.foot_unsub}: ${ctx.unsubPage}`);
  t.push(L.noreply);
  return { html, text: t.join('\n') };
}

// render(key, data, { lang, siteUrl, override, brand..., reportUrl, stopUrl, prefsUrl, unsubUrl, onBehalfOf })
// override: { subject, intro } set in the super admin Email settings. The intro is shown above the details.
function render(key, data, ctx = {}) {
  const build = BUILD[key];
  if (!build) throw new Error('Unknown email: ' + key);
  const lang = lang2(ctx.lang);
  const spec = build(data || {}, S[lang], lang);
  const ov = ctx.override || {};
  const sub = ov.subject && String(ov.subject).trim() ? fillVars(ov.subject, { ...data, brand: ctx.brandName || S[lang].brand }) : '';
  const subject = plain(sub || spec.subject, 150) || spec.subject;
  if (ov.intro && String(ov.intro).trim()) spec.paras = [...(spec.paras || []), note(fillVars(ov.intro, data || {}), 400)];
  const body = layout({ ...spec, subject }, { ...ctx, lang });
  return { subject, text: body.text, html: body.html };
}

module.exports = { CATALOG, BY_KEY, CATEGORIES, render, plain, note, asksForSecrets, hexOk, roleName, day };
