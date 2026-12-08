// The scheduled part of email: late task alerts, the daily or weekly digest, the trial ending notice and the AI units
// notice. It looks at the same conditions as the notification center (so an email and the bell always agree) and sends
// each situation once. The log remembers what was sent (the dedupe key), so a restart or a second run never repeats it.
// Without a configured mail service nothing is evaluated.
'use strict';
const T = require('./templates');
const { missing } = require('./index');

function localParts(now, tz) {
  try {
    const f = new Intl.DateTimeFormat('en-CA', { timeZone: tz, year: 'numeric', month: '2-digit', day: '2-digit', hour: '2-digit', hourCycle: 'h23', weekday: 'short' }).formatToParts(now);
    const g = (t) => (f.find((x) => x.type === t) || {}).value;
    return { date: `${g('year')}-${g('month')}-${g('day')}`, hour: Number(g('hour')), weekday: g('weekday') };
  } catch (e) { const d = now.toISOString(); return { date: d.slice(0, 10), hour: now.getUTCHours(), weekday: ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'][now.getUTCDay()] }; }
}
const weekKey = (date) => { const d = new Date(date + 'T00:00:00Z'); const j = new Date(Date.UTC(d.getUTCFullYear(), 0, 1)); return `${d.getUTCFullYear()}-W${Math.ceil(((d - j) / 86400e3 + j.getUTCDay() + 1) / 7)}`; };

function createJob({ svc, getNotifications }) {
  const q = svc.q;
  const sentBefore = async (userId, dedupe) => (await q("SELECT 1 FROM email_log WHERE user_id = $1 AND dedupe = $2 AND status NOT IN ('skipped','suppressed','failed') LIMIT 1", [userId, dedupe])).rows.length > 0;
  let running = false;

  // now: a Date (tests pass one). Returns how many emails were handed to the service.
  async function run({ now = new Date(), limit = 500 } = {}) {
    const notifications = getNotifications();
    if (running || !notifications || !svc.live()) return 0;
    running = true;
    let sent = 0;
    try {
      const tz = process.env.APP_TZ || 'Asia/Dubai';
      const local = localParts(now, tz);
      const site = svc.siteUrl();
      let users;
      try { users = (await q("SELECT u.id, u.name, u.email, u.prefs, u.avatar FROM users u JOIN email_state s ON s.user_id = u.id LEFT JOIN user_flags f ON f.user_id = u.id WHERE s.verified_at IS NOT NULL AND COALESCE(f.status, 'active') = 'active' ORDER BY u.id LIMIT $1", [limit])).rows; }
      catch (e) { if (missing(e)) return 0; throw e; }
      for (const u of users) {
        try {
          const p = await svc.prefsOf(u.id);
          if (p.paused_until && Date.parse(p.paused_until) > now.getTime()) continue;
          const user = { id: u.id, name: u.name, email: u.email, prefs: u.prefs || {}, avatar: u.avatar || null };
          const conds = await notifications.conditions(user);
          const first = String(u.name || '').split(' ')[0];
          const url = `${site}/app.html`;

          // trial ending (everyone) and AI units
          for (const c of conds.filter((x) => x.kind === 'plan')) {
            if (c.sig === 'trial_3' || c.sig === 'trial_over') {
              const d = `trial:${c.sig}:${u.id}`;
              if (!(await sentBefore(u.id, d))) { const r = await svc.send('trial_ending', { to: u.email, userId: u.id, data: { name: first, days: c.n, over: c.sig === 'trial_over', url: `${site}/app.html#/account` }, dedupe: d }); if (r.status === 'sent' || r.status === 'queued') sent++; }
            }
            if (c.sig === 'tokens80' || c.sig === 'tokens100') {
              const d = `units:${c.sig}:${u.id}:${local.date.slice(0, 7)}`;
              if (!(await sentBefore(u.id, d))) { const r = await svc.send('ai_units_low', { to: u.email, userId: u.id, data: { name: first, pct: c.sig === 'tokens100' ? 100 : (c.extra && c.extra.pct) || 80, url: `${site}/app.html#/account` }, dedupe: d }); if (r.status === 'sent' || r.status === 'queued') sent++; }
            }
          }

          // late tasks and payments, once per situation
          if (p.master && p.categories.late_tasks === 'instant') {
            const late = conds.filter((x) => (x.kind === 'late_tasks' || x.kind === 'late_payments') && !p.muted_projects.includes(Number(x.project_id)));
            const todo = [];
            for (const c of late) { const d = `late:${c.kind}:${c.project_id}:${c.sig}`; if (!(await sentBefore(u.id, d))) todo.push({ c, d }); }
            if (todo.length) {
              const list = await notifications.list(user).catch(() => ({ items: [] }));
              for (const { c, d } of todo) {
                const item = list.items.find((i) => Number(i.project_id) === Number(c.project_id) && i.kind === c.kind);
                let items = [];
                if (item) { try { items = ((await notifications.entries(user, item.id)).entries || []).slice(0, 8); } catch (e) { items = []; } }
                const r = await svc.send('late_tasks', { to: u.email, userId: u.id, projectId: c.project_id, data: { name: first, project: c.project, n: c.n, kind: c.kind === 'late_payments' ? 'payments' : 'tasks', items, url: `${site}/app.html#/p/${c.project_id}/${c.kind === 'late_payments' ? 'logs' : 'schedule'}` }, dedupe: d });
                if (r.status === 'sent' || r.status === 'queued') sent++;
              }
            }
          }

          // the digest
          const freq = p.categories.digest;
          if (p.master && freq !== 'off' && local.hour >= 7) {
            const key = freq === 'weekly' ? (local.weekday === 'Mon' ? `digest:${weekKey(local.date)}` : null) : `digest:${local.date}`;
            if (key && !(await sentBefore(u.id, key))) {
              const by = new Map();
              for (const c of conds.filter((x) => (x.kind === 'late_tasks' || x.kind === 'late_payments') && !p.muted_projects.includes(Number(x.project_id)))) {
                const s = by.get(c.project_id) || { project: c.project, late_tasks: 0, late_payments: 0 }; if (c.kind === 'late_tasks') s.late_tasks = c.n; else s.late_payments = c.n; by.set(c.project_id, s);
              }
              const plan = conds.find((x) => x.kind === 'plan' && ['trial_3', 'trial_5', 'trial_over', 'tokens80', 'tokens100'].includes(x.sig));
              const planText = plan ? ({ trial_3: 'Your trial ends soon.', trial_5: 'Your trial ends soon.', trial_over: 'Your trial has ended.', tokens80: 'You have used most of your AI units.', tokens100: 'Your AI units are used up.' })[plan.sig] : '';
              if (by.size || planText) {
                const r = await svc.send('digest', { to: u.email, userId: u.id, data: { name: first, date: local.date, sections: [...by.values()], plan: planText, url }, dedupe: key });
                if (r.status === 'sent' || r.status === 'queued') sent++;
              }
            }
          }
        } catch (e) { console.error('email job for one person', e.message); }
      }
    } finally { running = false; }
    return sent;
  }
  return { run };
}

module.exports = { createJob, localParts };
