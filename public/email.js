'use strict';
// Pages behind the links in our emails: confirm an address, manage email preferences, unsubscribe from one kind,
// stop emails from a sender, and report an email. Every link carries a signed or random value, so nobody signs in.
(function () {
  var $ = function (id) { return document.getElementById(id); };
  var mode = (location.pathname.match(/^\/email\/(verify|preferences|stop|report|unsubscribe)$/) || [])[1];
  var t = new URLSearchParams(location.search).get('t') || '';
  var ar = /^ar/i.test(navigator.language || '');
  var X = ar ? {
    verifyH: 'تأكيد بريدك الإلكتروني', verifySub: 'اضغط الزر لتأكيد هذا العنوان.', verifyBtn: 'تأكيد', verifyOk: 'تم تأكيد بريدك الإلكتروني. يمكنك إغلاق هذه الصفحة.',
    prefH: 'تفضيلات البريد الإلكتروني', prefSub: 'اختر الرسائل التي تصلك. رسائل الأمان والمشاركة تصل دائما.', master: 'كل الرسائل الاختيارية', saved: 'تم الحفظ.', on: 'مفعل', off: 'متوقف', instant: 'فوري', daily: 'يومي', weekly: 'أسبوعي',
    unH: 'إيقاف هذا النوع من الرسائل', unSub: 'لن تصلك رسائل من هذا النوع بعد الآن. يمكنك تغيير ذلك من إعدادات الحساب.', unBtn: 'إيقاف', unOk: 'تم الإيقاف.',
    stopH: 'إيقاف رسائل هذا المرسل', stopSub: 'لن تصلك رسائل مشاركة من هذا المرسل.', stopBtn: 'إيقاف الرسائل', stopOk: 'تم. لن تصلك رسائل أخرى من هذا المرسل.',
    repH: 'الإبلاغ عن هذا البريد', repSub: 'سنغلق الرابط ونمنع المزيد من الرسائل إلى عنوانك ونراجع المرسل.', repBtn: 'إبلاغ', repOk: 'شكرا لك. تم إغلاق الرابط.',
    bad: 'هذا الرابط غير صالح أو انتهت صلاحيته.', wait: 'لحظة'
  } : {
    verifyH: 'Confirm your email', verifySub: 'Press the button to confirm this address.', verifyBtn: 'Confirm', verifyOk: 'Your email is confirmed. You can close this page.',
    prefH: 'Email preferences', prefSub: 'Choose which emails you get. Security and sharing emails always arrive.', master: 'All optional emails', saved: 'Saved.', on: 'On', off: 'Off', instant: 'Instant', daily: 'Daily', weekly: 'Weekly',
    unH: 'Stop this kind of email', unSub: 'You will no longer get this kind of email. You can change this later in Account settings.', unBtn: 'Stop these emails', unOk: 'Done. These emails are turned off.',
    stopH: 'Stop emails from this sender', stopSub: 'You will not get any more shared reports from this sender.', stopBtn: 'Stop emails', stopOk: 'Done. You will not get more emails from this sender.',
    repH: 'Report this email', repSub: 'We will close the link, stop further emails to your address and review the sender.', repBtn: 'Report', repOk: 'Thank you. The link is now closed.',
    bad: 'This link is not valid or has expired.', wait: 'One moment'
  };
  if (ar) { document.documentElement.lang = 'ar'; document.documentElement.dir = 'rtl'; }
  function say(m, k) { var e = $('msg'); e.hidden = !m; e.textContent = m || ''; e.className = 'mp-msg' + (k ? ' ' + k : ''); }
  function head(h, s) { $('h').textContent = h; $('sub').textContent = s || ''; document.title = h; }
  function post(path, body) {
    return fetch(path, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify(body), referrerPolicy: 'no-referrer' }).then(function (r) { return r.json().catch(function () { return {}; }).then(function (d) { if (!r.ok) throw new Error(d.error || X.bad); return d; }); });
  }
  function button(label, fn) { var b = document.createElement('button'); b.type = 'button'; b.className = 'mp-btn'; b.textContent = label; b.onclick = function () { b.disabled = true; say(X.wait); fn(b); }; var row = document.createElement('div'); row.className = 'mp-row'; row.appendChild(b); $('body').appendChild(row); return b; }
  function bad(e) { say(e && e.message ? e.message : X.bad, 'bad'); }
  function simple(h, s, btn, path, ok) { head(h, s); if (!t) return bad(); button(btn, function (b) { post(path, { t: t }).then(function () { b.hidden = true; say(ok, 'good'); }).catch(function (e) { b.disabled = false; bad(e); }); }); }
  if (mode === 'verify') simple(X.verifyH, X.verifySub, X.verifyBtn, '/api/public/email/verify', X.verifyOk);
  else if (mode === 'stop') simple(X.stopH, X.stopSub, X.stopBtn, '/api/public/email/stop', X.stopOk);
  else if (mode === 'report') simple(X.repH, X.repSub, X.repBtn, '/api/public/email/abuse', X.repOk);
  else if (mode === 'unsubscribe') simple(X.unH, X.unSub, X.unBtn, '/api/public/email/unsub', X.unOk);
  else if (mode === 'preferences') {
    head(X.prefH, X.prefSub);
    var state = null;
    var label = function (v) { return X[v] || v; };
    var draw = function () {
      $('body').textContent = '';
      var add = function (title, hint, control) { var r = document.createElement('div'); r.className = 'mp-opt'; var d = document.createElement('div'); d.textContent = title; if (hint) { var s = document.createElement('small'); s.textContent = hint; d.appendChild(s); } r.appendChild(d); r.appendChild(control); $('body').appendChild(r); };
      var sel = function (opts, cur, fn) { var s = document.createElement('select'); opts.forEach(function (o) { var e = document.createElement('option'); e.value = o; e.textContent = label(o); if (o === cur) e.selected = true; s.appendChild(e); }); s.onchange = function () { fn(s.value); }; return s; };
      add(X.master, state.email, sel(['on', 'off'], state.master ? 'on' : 'off', function (v) { save({ master: v === 'on' }); }));
      state.offered.forEach(function (c) { add(c.label, c.hint, sel((c.freq || ['off', 'instant']).slice(), state.categories[c.key], function (v) { var o = {}; o[c.key] = v; save({ categories: o }); })); });
    };
    var save = function (b) { b.t = t; post('/api/public/email/prefs', b).then(function (d) { state = d; draw(); say(X.saved, 'good'); }).catch(bad); };
    fetch('/api/public/email/prefs?t=' + encodeURIComponent(t), { referrerPolicy: 'no-referrer' }).then(function (r) { return r.json().then(function (d) { if (!r.ok) throw new Error(d.error || X.bad); return d; }); }).then(function (d) { state = d; draw(); }).catch(bad);
  } else { head(X.bad); }
})();
