/* Email in the app: the "Send by email" dialog for reports and documents, the Account settings Email card, and the list of
   links a person has shared. The server does the sending. Nothing here builds a message or reads a secret. */
(function () {
  'use strict';
  const PM = window.PM;
  const { esc, t, icon, $, $$, api, toast, modal, confirmDlg, busy, state: S } = PM;

  Object.assign(PM.I18N.en, {
    em_send: 'Send by email', em_copy: 'Copy link', em_title: 'Send this by email', em_to: 'Send to', em_to_ph: 'client@company.com, second@company.com', em_to_hint: 'Separate addresses with a comma. Up to {n} people.',
    em_msg: 'Message (optional)', em_msg_ph: 'A short note for the reader', em_days: 'Link works for', em_days_n: '{n} days', em_pass: 'Passcode (optional)', em_pass_hint: 'Share the passcode with the reader yourself. It is never in the email.',
    em_status: 'Show the headline status in the email', em_from_note: 'The email comes from the platform and shows your name. Replies come to you.', em_building: 'Preparing the file', em_sending: 'Sending',
    em_sent: 'Sent to {n}', em_sent_1: 'Sent to 1 person', em_link_ok: 'Link copied', em_link_made: 'Link ready', em_none: 'Add at least one email address.',
    em_off: 'Email is not set up yet. You can still copy a link.', em_unverified: 'Confirm your email address first so readers can trust the message.', em_confirm_send: 'Send me the confirmation email',
    em_confirm_sent: 'Confirmation email sent. Check your inbox.', em_results: 'Delivery', em_r_sent: 'Sent', em_r_queued: 'Queued', em_r_suppressed: 'Blocked address', em_r_failed: 'Not sent', em_r_invalid: 'Invalid address',
    em_link_label: 'Link', em_done: 'Done', em_ends: 'Ends {d}',
    em_card_h: 'Email notifications', em_card_p: 'Choose which emails you get. Security emails, shared reports and invitations always arrive.', em_main: 'Optional emails', em_main_hint: 'Turn all optional emails off or on.',
    em_f_off: 'Off', em_f_on: 'On', em_f_instant: 'Instant', em_f_daily: 'Daily', em_f_weekly: 'Weekly', em_lang: 'Email language', em_pause: 'Pause until', em_pause_hint: 'No optional emails until this date.',
    em_muted: 'Projects with emails turned off', em_muted_hint: 'Optional emails never mention these projects.', em_always: 'Always sent', em_status_unv: 'Your email address is not confirmed yet.', em_status_ok: 'Your email address is confirmed.',
    em_resend: 'Send confirmation email', em_saved: 'Email settings saved', em_off_note: 'Email is not set up on this platform yet. Your choices are saved for when it is.', em_blocked: 'This address is blocked after a bounce or a complaint. Contact support to unblock it.',
    em_shares_h: 'Links you shared', em_shares_none: 'No shared links yet.', em_views: '{v} views, {d} downloads', em_revoke: 'Turn off', em_revoked: 'Link turned off', em_revoke_q: 'Turn off this link?', em_revoke_m: 'Readers will no longer be able to open it.', em_expired: 'Ended', em_protected: 'Passcode',
  });
  Object.assign(PM.I18N.ar, {
    em_send: 'إرسال بالبريد الإلكتروني', em_copy: 'نسخ الرابط', em_title: 'إرسال هذا بالبريد الإلكتروني', em_to: 'إرسال إلى', em_to_ph: 'client@company.com, second@company.com', em_to_hint: 'افصل العناوين بفاصلة. حتى {n} أشخاص.',
    em_msg: 'رسالة (اختياري)', em_msg_ph: 'ملاحظة قصيرة للقارئ', em_days: 'مدة عمل الرابط', em_days_n: '{n} يوما', em_pass: 'رمز المرور (اختياري)', em_pass_hint: 'شارك رمز المرور مع القارئ بنفسك. لا يرد في البريد أبدا.',
    em_status: 'إظهار الحالة العامة في البريد', em_from_note: 'يصل البريد من المنصة ويظهر اسمك. الردود تصلك أنت.', em_building: 'جار تجهيز الملف', em_sending: 'جار الإرسال',
    em_sent: 'تم الإرسال إلى {n}', em_sent_1: 'تم الإرسال إلى شخص واحد', em_link_ok: 'تم نسخ الرابط', em_link_made: 'الرابط جاهز', em_none: 'أضف عنوان بريد واحدا على الأقل.',
    em_off: 'البريد الإلكتروني غير مفعل بعد. يمكنك نسخ رابط.', em_unverified: 'أكد بريدك الإلكتروني أولا ليثق القراء بالرسالة.', em_confirm_send: 'أرسل لي رسالة التأكيد',
    em_confirm_sent: 'تم إرسال رسالة التأكيد. تحقق من بريدك.', em_results: 'التسليم', em_r_sent: 'تم الإرسال', em_r_queued: 'في الانتظار', em_r_suppressed: 'عنوان محظور', em_r_failed: 'لم يرسل', em_r_invalid: 'عنوان غير صالح',
    em_link_label: 'الرابط', em_done: 'تم', em_ends: 'ينتهي في {d}',
    em_card_h: 'إشعارات البريد الإلكتروني', em_card_p: 'اختر الرسائل التي تصلك. رسائل الأمان والتقارير المشتركة والدعوات تصل دائما.', em_main: 'الرسائل الاختيارية', em_main_hint: 'أوقف كل الرسائل الاختيارية أو شغلها.',
    em_f_off: 'متوقف', em_f_on: 'مفعل', em_f_instant: 'فوري', em_f_daily: 'يومي', em_f_weekly: 'أسبوعي', em_lang: 'لغة الرسائل', em_pause: 'إيقاف مؤقت حتى', em_pause_hint: 'لا رسائل اختيارية حتى هذا التاريخ.',
    em_muted: 'مشاريع بلا رسائل', em_muted_hint: 'لا تذكر الرسائل الاختيارية هذه المشاريع.', em_always: 'تصل دائما', em_status_unv: 'بريدك الإلكتروني غير مؤكد بعد.', em_status_ok: 'بريدك الإلكتروني مؤكد.',
    em_resend: 'إرسال رسالة التأكيد', em_saved: 'تم حفظ إعدادات البريد', em_off_note: 'البريد الإلكتروني غير مفعل على المنصة بعد. تحفظ اختياراتك لحين تفعيله.', em_blocked: 'هذا العنوان محظور بعد ارتداد أو شكوى. تواصل مع الدعم لرفع الحظر.',
    em_shares_h: 'الروابط التي شاركتها', em_shares_none: 'لا توجد روابط مشتركة بعد.', em_views: '{v} مشاهدة، {d} تنزيل', em_revoke: 'إيقاف', em_revoked: 'تم إيقاف الرابط', em_revoke_q: 'إيقاف هذا الرابط؟', em_revoke_m: 'لن يتمكن القراء من فتحه بعد الآن.', em_expired: 'انتهى', em_protected: 'رمز مرور',
  });

  const dayOf = (d) => { try { return new Date(d).toLocaleDateString(S.lang === 'ar' ? 'ar' : 'en-US', { year: 'numeric', month: 'short', day: 'numeric' }); } catch (e) { return ''; } };
  let cache = null;
  const mine = async (fresh) => { if (!cache || fresh) { try { cache = await api('GET', '/api/me/email'); } catch (e) { cache = null; throw e; } } return cache; };

  // ---------- the share dialog ----------
  // o: { build: async () => ({ blob, filename }), title, kind: report|minutes|closure, project_id, project_name, report_type, period, status_line }
  async function open(o) {
    let me = null; try { me = await mine(true); } catch (e) { me = null; }
    const lim = (me && me.sharing) || { max_recipients: 10, link_days_default: 30, link_days_max: 90, passcode_allowed: true, status_in_body_allowed: false };
    const days = [7, 14, 30, 60, 90].filter((d) => d <= lim.link_days_max); if (!days.includes(lim.link_days_default)) days.push(lim.link_days_default); days.sort((a, b) => a - b);
    const live = !me || me.configured !== false;
    const unv = me && me.verified === false;
    const m = modal({ title: t('em_title'), size: 'md', body: `<div class="form-grid" style="grid-template-columns:1fr">
      ${!live ? `<div class="banner warn small">${icon('alert')}<div>${t('em_off')}</div></div>` : ''}
      ${live && unv ? `<div class="banner warn small">${icon('alert')}<div>${t('em_unverified')} <button class="btn sm" id="emConfirm" style="margin-inline-start:8px">${t('em_confirm_send')}</button></div></div>` : ''}
      <label class="f">${t('em_to')}<textarea id="emTo" rows="2" dir="ltr" placeholder="${esc(t('em_to_ph'))}" ${live ? '' : 'disabled'}></textarea><span class="small muted">${t('em_to_hint', { n: lim.max_recipients })}</span></label>
      <label class="f">${t('em_msg')}<textarea id="emMsg" rows="3" maxlength="500" placeholder="${esc(t('em_msg_ph'))}"></textarea></label>
      <div class="form-grid" style="grid-template-columns:1fr 1fr">
        <label class="f">${t('em_days')}<select id="emDays">${days.map((d) => `<option value="${d}" ${d === lim.link_days_default ? 'selected' : ''}>${t('em_days_n', { n: d })}</option>`).join('')}</select></label>
        ${lim.passcode_allowed ? `<label class="f">${t('em_pass')}<input type="text" id="emPass" autocomplete="off" maxlength="40" dir="ltr"></label>` : '<span></span>'}
      </div>
      ${lim.passcode_allowed ? `<div class="small muted">${t('em_pass_hint')}</div>` : ''}
      ${lim.status_in_body_allowed && o.status_line ? `<label class="row" style="gap:8px"><input type="checkbox" id="emStatus"> ${t('em_status')}</label>` : ''}
      <div class="small muted">${t('em_from_note')}</div>
      <div id="emOut"></div></div>`,
      footer: `<button class="btn" data-close>${t('cancel')}</button><button class="btn" id="emLink">${icon('copy')}${t('em_copy')}</button><button class="btn primary" id="emGo" ${live ? '' : 'disabled'}>${icon('mail')}${t('em_send')}</button>` });
    const out = $('#emOut', m.el);
    const conf = $('#emConfirm', m.el);
    if (conf) conf.onclick = () => busy(conf, async () => { await api('POST', '/api/me/email/verify', {}); toast(t('em_confirm_sent'), 'ok'); });
    async function run(mode, btn) {
      const to = $('#emTo', m.el).value.trim();
      if (mode === 'email' && !to) { out.innerHTML = `<div class="banner err small">${t('em_none')}</div>`; return; }
      out.innerHTML = `<div class="small muted">${t('em_building')}</div>`;
      const r = await busy(btn, async () => {
        const built = await o.build();
        const fd = new FormData();
        fd.append('file', built.blob, built.filename);
        const set = (k, v) => { if (v != null && v !== '') fd.append(k, String(v)); };
        set('kind', o.kind || 'report'); set('title', o.title); set('project_id', o.project_id); set('project_name', o.project_name); set('report_type', o.report_type); set('period', o.period); set('status_line', o.status_line);
        set('mode', mode); set('recipients', mode === 'email' ? to : ''); set('message', $('#emMsg', m.el).value.trim()); set('days', $('#emDays', m.el).value);
        const pw = $('#emPass', m.el); if (pw && pw.value.trim()) set('passcode', pw.value.trim());
        const st = $('#emStatus', m.el); if (st && st.checked) set('include_status', '1');
        set('lang', S.lang);
        return api('POST', '/api/reports/share', fd);
      });
      if (!r) { out.innerHTML = ''; return; }
      const rows = (r.results || []).map((x) => `<tr><td dir="ltr">${esc(x.email)}</td><td>${esc(t('em_r_' + x.status) === 'em_r_' + x.status ? x.status : t('em_r_' + x.status))}</td></tr>`).join('');
      out.innerHTML = `${mode === 'email' ? `<div class="banner ok small">${icon('check')}<div>${r.sent === 1 ? t('em_sent_1') : t('em_sent', { n: r.sent })}</div></div>` : `<div class="banner ok small">${icon('check')}<div>${t('em_link_made')}</div></div>`}
        ${rows ? `<table class="tbl small" style="margin-top:8px"><thead><tr><th>${t('em_results')}</th><th></th></tr></thead><tbody>${rows}</tbody></table>` : ''}
        <label class="f" style="margin-top:8px">${t('em_link_label')}<input type="text" readonly dir="ltr" value="${esc(r.link)}" id="emUrl"></label><div class="small muted">${t('em_ends', { d: dayOf(r.expires_at) })}</div>`;
      if (mode === 'link') { try { await navigator.clipboard.writeText(r.link); toast(t('em_link_ok'), 'ok'); } catch (e) { const u = $('#emUrl', m.el); if (u) { u.focus(); u.select(); } } }
      else toast(r.sent === 1 ? t('em_sent_1') : t('em_sent', { n: r.sent }), 'ok');
      const go = $('#emGo', m.el); if (go) go.disabled = true;
    }
    $('#emGo', m.el).onclick = () => run('email', $('#emGo', m.el));
    $('#emLink', m.el).onclick = () => run('link', $('#emLink', m.el));
    return m;
  }

  // ---------- Account settings: the Email card ----------
  function accountCard() { return `<div class="card mt" id="emCard"><div class="card-head"><h3>${t('em_card_h')}</h3></div></div>`; }
  async function bindAccount(root) {
    const card = $('#emCard', root); if (!card) return;
    let d; try { d = await mine(true); } catch (e) { card.hidden = true; return; }
    const freqLabel = (f) => t('em_f_' + f);
    const draw = () => {
      const muted = new Set((d.muted_projects || []).map(Number));
      const projs = (S.projects || []).map((p) => ({ id: Number(p.id), name: p.name }));
      card.innerHTML = `<div class="card-head"><h3>${t('em_card_h')}</h3></div><p class="small muted" style="margin-top:0">${t('em_card_p')}</p>
        <div class="banner ${d.verified ? 'ok' : 'warn'} small">${icon(d.verified ? 'check' : 'alert')}<div>${d.verified ? t('em_status_ok') : t('em_status_unv')} <span dir="ltr">${esc(d.email || '')}</span>${d.verified ? '' : ` <button class="btn sm" id="emResend" style="margin-inline-start:8px">${t('em_resend')}</button>`}</div></div>
        ${d.configured === false ? `<div class="small muted mt">${t('em_off_note')}</div>` : ''}${d.suppressed ? `<div class="banner err small mt">${icon('alert')}<div>${t('em_blocked')}</div></div>` : ''}
        <div class="form-grid mt" style="grid-template-columns:1fr 1fr">
          <label class="f">${t('em_main')}<select id="emMaster"><option value="1" ${d.master ? 'selected' : ''}>${t('em_f_on')}</option><option value="0" ${d.master ? '' : 'selected'}>${freqLabel('off')}</option></select><span class="small muted">${t('em_main_hint')}</span></label>
          <label class="f">${t('em_lang')}<select id="emLang"><option value="en" ${d.lang === 'ar' ? '' : 'selected'}>English</option><option value="ar" ${d.lang === 'ar' ? 'selected' : ''}>العربية</option></select></label>
          ${(d.offered || []).map((c) => `<label class="f">${esc(c.label)}<select data-cat="${esc(c.key)}" ${d.master ? '' : 'disabled'}>${(c.freq || []).map((f) => `<option value="${f}" ${d.categories[c.key] === f ? 'selected' : ''}>${freqLabel(f)}</option>`).join('')}</select><span class="small muted">${esc(c.hint || '')}</span></label>`).join('')}
          <label class="f">${t('em_pause')}<input type="date" id="emPause" value="${d.paused_until ? String(d.paused_until).slice(0, 10) : ''}"><span class="small muted">${t('em_pause_hint')}</span></label><span></span>
        </div>
        ${projs.length ? `<details class="mt"><summary>${t('em_muted')}${muted.size ? ` (${muted.size})` : ''}</summary><div class="small muted" style="margin:6px 0">${t('em_muted_hint')}</div><div class="col" style="gap:6px">${projs.map((p) => `<label class="row" style="gap:8px"><input type="checkbox" data-mute="${p.id}" ${muted.has(p.id) ? 'checked' : ''}> ${esc(p.name)}</label>`).join('')}</div></details>` : ''}
        <details class="mt"><summary>${t('em_always')}</summary><ul class="small muted" style="margin:6px 0 0">${(d.locked || []).map((x) => `<li>${esc(x.label)}</li>`).join('')}</ul></details>
        <div class="card-head mt"><h3>${t('em_shares_h')}</h3></div><div id="emShares" class="small muted">…</div>`;
      const save = async (body) => { const r = await api('PUT', '/api/me/email', body); if (r) { d = { ...d, ...r }; cache = d; toast(t('em_saved'), 'ok'); draw(); } };
      const rs = $('#emResend', card); if (rs) rs.onclick = () => busy(rs, async () => { await api('POST', '/api/me/email/verify', {}); toast(t('em_confirm_sent'), 'ok'); });
      $('#emMaster', card).onchange = (e) => save({ master: e.target.value === '1' });
      $('#emLang', card).onchange = (e) => save({ lang: e.target.value });
      $$('[data-cat]', card).forEach((s) => (s.onchange = () => save({ categories: { [s.dataset.cat]: s.value } })));
      $('#emPause', card).onchange = (e) => save({ paused_until: e.target.value ? new Date(e.target.value + 'T23:59:59').toISOString() : null });
      $$('[data-mute]', card).forEach((c) => (c.onchange = () => { const set = new Set(muted); c.checked ? set.add(Number(c.dataset.mute)) : set.delete(Number(c.dataset.mute)); save({ muted_projects: [...set] }); }));
      loadShares();
    };
    async function loadShares() {
      const host = $('#emShares', card); if (!host) return;
      let r; try { r = await api('GET', '/api/reports/shares'); } catch (e) { host.textContent = ''; return; }
      const list = (r.shares || []).slice(0, 20);
      if (!list.length) { host.textContent = t('em_shares_none'); return; }
      host.innerHTML = `<table class="tbl small"><tbody>${list.map((s) => { const dead = s.revoked || (s.expires_at && Date.parse(s.expires_at) < Date.now()); return `<tr><td><div>${esc(s.title)}</div><div class="muted">${esc((s.recipients || []).join(', '))}</div></td><td class="muted">${t('em_views', { v: s.views, d: s.downloads })}${s.protected ? ' · ' + t('em_protected') : ''}</td><td>${dead ? `<span class="muted">${t('em_expired')}</span>` : `<button class="btn sm" data-rv="${esc(s.id)}">${t('em_revoke')}</button>`}</td></tr>`; }).join('')}</tbody></table>`;
      $$('[data-rv]', host).forEach((b) => (b.onclick = async () => { if (!await confirmDlg({ title: t('em_revoke_q'), message: t('em_revoke_m'), ok: t('em_revoke') })) return; await busy(b, () => api('POST', `/api/reports/shares/${b.dataset.rv}/revoke`, {})); toast(t('em_revoked'), 'ok'); loadShares(); }));
    }
    draw();
  }

  PM.email = { open, accountCard, bindAccount, mine };
})();
