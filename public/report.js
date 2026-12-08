'use strict';
// The page a client opens from the email. No sign in. The link itself is the key, and an optional passcode protects the file.
(function () {
  var $ = function (id) { return document.getElementById(id); };
  var token = (location.pathname.match(/\/r\/([0-9a-f]{64})/) || [])[1];
  var ar = /^ar/i.test(navigator.language || '');
  var L = ar ? {
    load: 'جارٍ التحميل', down: 'تنزيل', pass: 'رمز المرور', by: 'شاركه معك ', gone: 'هذا الرابط لم يعد متاحا', goneText: 'اطلب من المرسل رابطا جديدا.',
    bad: 'رمز المرور غير صحيح.', lock: 'محاولات كثيرة. حاول لاحقا.', ask: 'أدخل رمز المرور الذي أرسله لك المرسل.', report: 'الإبلاغ عن هذا البريد', note: 'يفتح هذا الرابط لمن يملكه فقط. لا تشاركه مع غيرك.',
    f: { project: 'المشروع', type: 'نوع التقرير', period: 'الفترة', status: 'الحالة', file: 'الملف', size: 'الحجم', expires: 'ينتهي في' }, title: 'تقرير مشترك'
  } : {
    load: 'Loading', down: 'Download', pass: 'Passcode', by: 'Shared with you by ', gone: 'This link is no longer available', goneText: 'Ask the sender for a new one.',
    bad: 'That passcode is not right.', lock: 'Too many tries. Please try again later.', ask: 'Enter the passcode the sender gave you.', report: 'Report this email', note: 'Anyone with this link can open it. Please do not forward it.',
    f: { project: 'Project', type: 'Report type', period: 'Period', status: 'Status', file: 'File', size: 'Size', expires: 'Link ends' }, title: 'Shared report'
  };
  if (ar) { document.documentElement.lang = 'ar'; document.documentElement.dir = 'rtl'; }
  $('loading').textContent = L.load; $('get').textContent = L.down; $('passLabel').textContent = L.pass; $('note').textContent = L.note;
  function gone() { $('loading').hidden = true; $('view').hidden = true; $('gone').hidden = false; $('goneTitle').textContent = L.gone; $('goneText').textContent = L.goneText; document.title = L.gone; }
  function say(t, kind) { var m = $('msg'); m.hidden = !t; m.textContent = t || ''; m.className = 'mp-msg' + (kind ? ' ' + kind : ''); }
  function size(n) { return n > 1048576 ? (n / 1048576).toFixed(1) + ' MB' : Math.max(1, Math.round(n / 1024)) + ' KB'; }
  function row(t, k, v) { if (!v) return; var tr = document.createElement('tr'), a = document.createElement('th'), b = document.createElement('td'); a.textContent = k; b.textContent = v; tr.appendChild(a); tr.appendChild(b); t.appendChild(tr); }
  if (!token) return gone();
  fetch('/api/public/report/' + token, { headers: { accept: 'application/json' }, referrerPolicy: 'no-referrer' }).then(function (r) { return r.ok ? r.json() : Promise.reject(r.status); }).then(function (d) {
    $('loading').hidden = true; $('view').hidden = false;
    $('title').textContent = d.title || L.title; document.title = d.title || L.title;
    $('by').textContent = d.shared_by ? L.by + d.shared_by : '';
    var t = $('facts'); row(t, L.f.project, d.project); row(t, L.f.type, d.report_type); row(t, L.f.period, d.period); row(t, L.f.status, d.status_line); row(t, L.f.file, d.filename); row(t, L.f.size, d.size ? size(d.size) : ''); row(t, L.f.expires, d.expires_at ? new Date(d.expires_at).toLocaleDateString(ar ? 'ar' : 'en-US', { year: 'numeric', month: 'short', day: 'numeric' }) : '');
    if (d.protected) { $('gate').hidden = false; say(L.ask); }
    $('get').onclick = function () {
      var btn = $('get'); btn.disabled = true; say('');
      var pass = $('pass').value;
      var req = d.protected ? fetch('/api/public/report/' + token + '/file', { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ passcode: pass }), referrerPolicy: 'no-referrer' }) : fetch('/api/public/report/' + token + '/file', { referrerPolicy: 'no-referrer' });
      req.then(function (r) {
        if (r.status === 403) throw L.bad; if (r.status === 429) throw L.lock; if (!r.ok) throw L.goneText;
        var cd = r.headers.get('content-disposition') || '', name = ((/filename="([^"]+)"/.exec(cd)) || [])[1]; return r.blob().then(function (b) { var a = document.createElement('a'); a.href = URL.createObjectURL(b); a.download = d.filename || name || 'report'; document.body.appendChild(a); a.click(); setTimeout(function () { URL.revokeObjectURL(a.href); a.remove(); }, 1500); });
      }).catch(function (e) { say(typeof e === 'string' ? e : L.goneText, 'bad'); }).then(function () { btn.disabled = false; });
    };
    if (d.protected) $('pass').addEventListener('keydown', function (e) { if (e.key === 'Enter') $('get').click(); });
  }).catch(gone);
})();
