'use strict';
// The agent registry and the agent marketplace.
// Built in agents: the helpers that already exist in the app (the Thinking Area assistant, document reading and writing,
// meetings, and the sync watcher) are listed so they can be seen in one place. They are view only. They cannot be edited,
// paused or removed, here or through the API. The work itself still happens in the screens and servers that own it.
// Custom agents: a person builds an agent as plain data (see normalize), keeps it as a draft, publishes it to the marketplace,
// and other people add a copy. An agent is never code. Today an agent reads the facts of one project the person can already
// open and writes findings. It never changes project data. The rules and permission matrix in Setup say how much a person lets
// agents do, and they can only make things stricter than the safe defaults.

const err = (status, message) => Object.assign(new Error(message), { status, expose: true });

// key is stable, text lives in the screen's language files (public/app_agents.js) under ag_<key>_*
const BUILTIN = [
  { id: 'builtin:thinking', key: 'thinking', core: true, needs: ['claude'], mode: 'approve', link: '#/thinking', works_in: ['thinking', 'project'], output: 'action_cards' },
  { id: 'builtin:documents', key: 'documents', core: true, needs: ['claude'], mode: 'approve', link: '#/projects', works_in: ['documents', 'review', 'reports'], output: 'review' },
  { id: 'builtin:meetings', key: 'meetings', core: true, needs: ['claude'], mode: 'suggest', link: '#/projects', works_in: ['meetings', 'updates'], output: 'updates' },
  { id: 'builtin:watcher', key: 'watcher', core: true, needs: ['jira_or_outlook'], mode: 'suggest', link: '#/projects', works_in: ['updates', 'notifications'], output: 'updates' },
];

function ready(a, st) {
  if (a.needs.includes('claude') && !st.claude) return false;
  if (a.needs.includes('jira_or_outlook') && !(st.jira || st.outlook)) return false;
  return true;
}
function listFor(st) {
  return BUILTIN.map((a) => ({ id: a.id, key: a.key, core: true, builtin: true, view_only: true, mode: a.mode, link: a.link, works_in: a.works_in.slice(), output: a.output, needs: a.needs.slice(), ready: ready(a, st) }));
}

// ---------- the agent definition ----------
const GROUPS = ['planning', 'risks', 'money', 'documents', 'meetings', 'reporting'];
const MODES = ['notify', 'suggest', 'approve', 'auto'];          // how much an agent may do on its own, least to most
const FOCUS = ['schedule', 'risks', 'payments', 'deliverables', 'review'];   // which facts of a project an agent reads
const TRIGGERS = ['manual', 'schedule', 'upload', 'meeting', 'sync'];   // when a run starts
const SCHEDULES = ['daily', 'weekdays', 'weekly', 'monthly'];            // how a schedule repeats: every day, Monday to Friday, chosen days of the week, a date each month
const CHANGE_TYPES = ['update_progress', 'change_schedule', 'add_risks', 'payments']; // what an agent may propose today. Documents and messages come later
const MAX_CHANGES = 5;
const ACTIONS = ['change_schedule', 'update_progress', 'add_risks', 'payments', 'create_documents', 'send_updates'];
const LEVELS = ['never', 'ask', 'act'];
const NEVER_ACT = new Set(['payments', 'send_updates']);            // money and messages to other people always need a person
const MAX_AGENTS = 30, MAX_ADDED = 40, DEFAULT_RUNS = 20;

class SpecError extends Error {}
const text = (v, max) => String(v == null ? '' : v).replace(/[\u0000-\u0008\u000b\u000c\u000e-\u001f\u007f]/g, ' ').replace(/[ \t]+/g, ' ').trim().slice(0, max);
const line = (v, max) => text(v, max).replace(/\s*\n\s*/g, ' ');

function meta(b) {
  const title = line(b && b.title, 60);
  if (title.length < 3) throw new SpecError('Give the agent a name of at least 3 characters');
  const group = b && b.group;
  if (!GROUPS.includes(group)) throw new SpecError('Choose what the agent helps with');
  return { title, description: line(b && b.description, 200), group };
}
function normalize(raw) {
  const s = raw && typeof raw === 'object' ? raw : {};
  const instructions = text(s.instructions, 100000);
  if (instructions.length > 1500) throw new SpecError('The instructions are too long. Keep them under 1500 characters');
  if (instructions.length < 20) throw new SpecError('Write what the agent should do in at least 20 characters');
  const mode = s.mode == null ? 'suggest' : s.mode;
  if (!MODES.includes(mode)) throw new SpecError('Choose how much the agent does on its own');
  const focus = [...new Set((Array.isArray(s.focus) ? s.focus : []).filter((f) => FOCUS.includes(f)))];
  if (!focus.length) throw new SpecError('Choose at least one thing for the agent to read');
  const asked = (Array.isArray(s.triggers) ? s.triggers : []).map((x) => (x === 'daily' ? 'schedule' : x));   // "daily" was the first schedule
  const triggers = [...new Set(['manual', ...asked.filter((x) => TRIGGERS.includes(x))])];   // a person can always press Run
  const out = { instructions, mode, focus, triggers };
  if (triggers.includes('schedule')) out.schedule = normalizeSchedule(s.schedule);
  return out;
}

// ---------- the schedule: when an agent runs by itself ----------
const validZone = (z) => { try { new Intl.DateTimeFormat('en-US', { timeZone: z }); return true; } catch (e) { return false; } };
function normalizeSchedule(raw) {
  const r = raw && typeof raw === 'object' ? raw : {};
  const kind = r.kind == null ? 'daily' : r.kind;
  if (!SCHEDULES.includes(kind)) throw new SpecError('Choose how often the agent runs');
  const time = r.time == null ? '08:00' : String(r.time);
  if (!/^([01]\d|2[0-3]):[0-5]\d$/.test(time)) throw new SpecError('Choose a time of day for the run');
  const tz = r.tz && validZone(String(r.tz)) ? String(r.tz) : 'UTC';
  const out = { kind, time, tz };
  if (kind === 'weekly') {
    const days = [...new Set((Array.isArray(r.days) ? r.days : []).map(Number).filter((d) => Number.isInteger(d) && d >= 0 && d <= 6))].sort((a, b) => a - b);
    if (!days.length) throw new SpecError('Choose at least one day of the week');
    out.days = days;
  }
  if (kind === 'monthly') {
    if (r.day === 'last') out.day = 'last';
    else { const d = Number(r.day == null ? 1 : r.day); if (!Number.isInteger(d) || d < 1 || d > 31) throw new SpecError('Choose a day of the month from 1 to 31'); out.day = d; }
  }
  return out;
}
// a spec saved when "daily" was the only automatic choice still runs, every day
const upgrade = (spec) => {
  if (spec && Array.isArray(spec.triggers) && spec.triggers.includes('daily')) { spec.triggers = [...new Set(spec.triggers.map((x) => (x === 'daily' ? 'schedule' : x)))]; if (!spec.schedule) spec.schedule = { kind: 'daily', time: '08:00', tz: 'UTC' }; }
  return spec;
};
// the local weekday, date and minute of day in a time zone
function localParts(ms, tz) {
  const f = new Intl.DateTimeFormat('en-US', { timeZone: tz, weekday: 'short', year: 'numeric', month: 'numeric', day: 'numeric', hour: 'numeric', minute: 'numeric', hourCycle: 'h23' });
  const p = Object.fromEntries(f.formatToParts(new Date(ms)).map((x) => [x.type, x.value]));
  return { wd: ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'].indexOf(p.weekday), y: Number(p.year), mo: Number(p.month), d: Number(p.day), min: Number(p.hour) * 60 + Number(p.minute) };
}
// true when this schedule is due: today is one of its days and its time has come
function scheduleDue(sch, ms) {
  const lp = localParts(ms, sch.tz || 'UTC'), [h, m] = sch.time.split(':').map(Number);
  if (lp.min < h * 60 + m) return false;
  if (sch.kind === 'weekdays') return lp.wd >= 1 && lp.wd <= 5;
  if (sch.kind === 'weekly') return (sch.days || []).includes(lp.wd);
  if (sch.kind === 'monthly') { const last = new Date(Date.UTC(lp.y, lp.mo, 0)).getUTCDate(); return lp.d === (sch.day === 'last' ? last : Math.min(sch.day, last)); }
  return true;
}

// ---------- setup: rules and the permission matrix ----------
const defaultRules = () => ({ kill_switch: false, ceiling: 'approve', daily_runs: DEFAULT_RUNS });
const defaultMatrix = () => Object.fromEntries(ACTIONS.map((a) => [a, NEVER_ACT.has(a) ? 'never' : 'ask']));
function normalizeSetup(rulesIn, matrixIn) {
  const r = rulesIn && typeof rulesIn === 'object' ? rulesIn : {}, m = matrixIn && typeof matrixIn === 'object' ? matrixIn : {};
  const rules = defaultRules();
  if ('kill_switch' in r) rules.kill_switch = !!r.kill_switch;
  if ('ceiling' in r) { if (!MODES.includes(r.ceiling)) throw new SpecError('Choose how much agents may do on their own'); rules.ceiling = r.ceiling; }
  if ('daily_runs' in r) { const n = Number(r.daily_runs); if (!Number.isInteger(n) || n < 1 || n > 100) throw new SpecError('Daily runs must be a whole number from 1 to 100'); rules.daily_runs = n; }
  const matrix = defaultMatrix();
  for (const a of ACTIONS) {
    if (!(a in m)) continue;
    if (!LEVELS.includes(m[a])) throw new SpecError('Choose never, ask me first or act and tell me');
    let v = m[a];
    if (v === 'act' && (NEVER_ACT.has(a) || rules.ceiling !== 'auto')) v = 'ask';   // the matrix can only be as free as the ceiling allows
    if (rules.ceiling === 'notify' && v === 'ask') v = 'never';
    matrix[a] = v;
  }
  return { rules, matrix };
}
const modeRank = (m) => MODES.indexOf(m);

// ---------- starter agents in the marketplace (a person uses a copy) ----------
const TEMPLATES = [
  { key: 'status', group: 'reporting', mode: 'suggest', focus: ['schedule', 'risks', 'payments'], instructions: 'Write a short weekly status for this project. Cover progress against plan, what is late, the top risks and any late payments. End with the three things the project manager should do this week.' },
  { key: 'late', group: 'planning', mode: 'suggest', focus: ['schedule'], instructions: 'Find the late and slipping tasks. For each one say how late it is and the most likely cause. Suggest who to contact and what to ask them.' },
  { key: 'risks', group: 'risks', mode: 'suggest', focus: ['risks', 'schedule'], instructions: 'Review the open risks. Point out risks that look worse because of the schedule, risks with no clear owner or action, and any risk that should be raised with the client.' },
  { key: 'payments', group: 'money', mode: 'notify', focus: ['payments', 'deliverables'], instructions: 'Check payment milestones against their deliverables. List payments that are late or about to fall due, and say whether the deliverable behind each one is ready.' },
  { key: 'review', group: 'documents', mode: 'suggest', focus: ['review', 'deliverables'], instructions: 'Look at what is waiting for review. Group the waiting items, say which ones look urgent, and suggest the order to work through them.' },
  { key: 'closeout', group: 'planning', mode: 'suggest', focus: ['schedule', 'deliverables', 'payments'], instructions: 'Check whether this project is ready to close. List open tasks, open deliverables and unpaid milestones that block closing, and what to do about each.' },
];

module.exports = function createAgents({ on, ctx, err: _err, store, P_, stats, rawProject, S, TODAY, meter, claude, applyAction, addInbox, describeAction }) {
  const q = (sql, params) => store.db.query(sql, params);
  const uid = () => ctx().user.id;
  const num = (v) => (v == null ? 0 : Number(v));
  const idOf = (s) => { const n = Number(s); return Number.isSafeInteger(n) && n > 0 ? n : 0; };
  const guard = (fn) => { try { return fn(); } catch (e) { if (e instanceof SpecError) throw err(400, e.message); throw e; } };
  const clean = (o) => upgrade(JSON.parse(JSON.stringify(o)));
  let have = false;
  // the tables arrive with the schema. Until they are there, the custom agents are simply off.
  async function tables() {
    if (have) return true;
    try { have = !!(await q("SELECT to_regclass('public.agents') AS t, to_regclass('public.agent_runs') AS r, to_regclass('public.agent_settings') AS s")).rows.some((r) => r.t && r.r && r.s); } catch (e) { have = false; }
    return have;
  }
  const need = async () => { if (!(await tables())) throw err(503, 'Custom agents are not available yet on this server'); };

  // ---------- reading ----------
  const SELECT = `
    SELECT a.id, a.owner_id, u.name AS author, a.title, a.description, a.grp, a.status, a.version, a.published_at, a.updated_at,
      CASE WHEN a.owner_id = $1 THEN a.spec ELSE COALESCE(a.published_spec, a.spec) END AS run_spec,
      (a.published_spec IS NOT NULL AND a.spec <> a.published_spec) AS unpublished_changes,
      COALESCE(r.n, 0)::int AS rating_count, COALESCE(r.sum, 0)::int AS rating_sum,
      COALESCE(i.n, 0)::int AS installs, mi.user_id IS NOT NULL AS installed, COALESCE(mi.paused, false) AS paused,
      mr.stars AS my_rating, mr.comment AS my_comment,
      ((COALESCE(r.sum, 0) + 10.5) / (COALESCE(r.n, 0) + 3.0))::float8 AS score
    FROM agents a
    JOIN users u ON u.id = a.owner_id
    LEFT JOIN (SELECT agent_id, SUM(stars) AS sum, COUNT(*) AS n FROM agent_ratings GROUP BY agent_id) r ON r.agent_id = a.id
    LEFT JOIN (SELECT agent_id, COUNT(DISTINCT user_id) AS n FROM agent_installs GROUP BY agent_id) i ON i.agent_id = a.id
    LEFT JOIN agent_installs mi ON mi.agent_id = a.id AND mi.user_id = $1
    LEFT JOIN agent_ratings mr ON mr.agent_id = a.id AND mr.user_id = $1`;
  const one = async (id) => (await q(SELECT + ' WHERE a.id = $2', [uid(), id])).rows[0] || null;
  const visible = (r) => !!r && (r.owner_id === uid() || r.status === 'published' || r.installed);
  const view = (r) => ({
    id: r.id, title: r.title, description: r.description, group: r.grp, status: r.status, version: r.version, author: r.author, mine: r.owner_id === uid(),
    installs: r.installs, rating_count: r.rating_count, rating: r.rating_count ? Math.round((r.rating_sum / r.rating_count) * 10) / 10 : null,
    installed: !!r.installed, paused: !!r.paused, my_rating: r.my_rating || null, my_comment: r.my_comment || '', unpublished_changes: !!r.unpublished_changes,
    published_at: r.published_at, updated_at: r.updated_at, spec: clean(r.run_spec),
  });

  async function settings(userId) {
    if (!(await tables())) return normalizeSetup({}, {});
    const row = (await q('SELECT rules, matrix FROM agent_settings WHERE user_id = $1', [userId])).rows[0];
    return normalizeSetup(row && row.rules, row && row.matrix);
  }
  // ---------- organization rules: an organization can only make the rules stricter, never freer ----------
  // They live in the organization's settings. The Admin and the PMO Director set them. For a person the stricter of the personal
  // and the organization rules wins: any kill switch, the lowest ceiling, the lowest daily limit and the lowest level per action.
  async function orgs(userId) {
    try {
      if (!store.scope || !(await store.scope.orgOn())) return [];
      const rows = (await q(`SELECT w.id, w.name, w.settings->'agent_rules' AS ar, bool_or(m.role IN ('admin', 'pmo_director')) AS can, jsonb_agg(jsonb_build_object('role', m.role, 'st', m.scope_type, 'sid', m.scope_id)) AS grants
        FROM workspace_members m JOIN workspaces w ON w.id = m.workspace_id WHERE m.user_id = $1 AND w.kind = 'business' GROUP BY w.id, w.name, w.settings ORDER BY w.id`, [userId])).rows;
      const out = [];
      for (const r of rows) {
        const nodeRules = (await q("SELECT settings->'agent_rules_nodes' AS n FROM workspaces WHERE id = $1", [r.id])).rows[0].n || {};
        const nodes = (await q("SELECT id, kind, name, parent_id FROM structure_nodes WHERE workspace_id = $1 AND status = 'active' ORDER BY kind DESC, name", [r.id])).rows.map((n) => ({ id: Number(n.id), kind: n.kind, name: n.name, parent_id: n.parent_id == null ? null : Number(n.parent_id), ar: nodeRules[String(n.id)] || null }));
        const grants = r.grants || [];
        // a program manager sets the rules for their own program, the Admin and the PMO Director for any portfolio or program
        for (const n of nodes) n.can_manage = !!r.can || grants.some((g) => g.role === 'program_manager' && g.st === 'program' && Number(g.sid) === n.id);
        out.push({ id: Number(r.id), name: r.name, can_manage: !!r.can, ar: r.ar && typeof r.ar === 'object' ? r.ar : null, nodes });
      }
      return out;
    } catch (e) { return []; }
  }
  function merged(personal, list, extra = []) {
    const rules = { ...personal.rules }, matrix = { ...personal.matrix }, by = [];
    for (const o of [...list, ...extra]) {
      if (!o.ar) continue;
      const r = o.ar.rules || {}, m = o.ar.matrix || {};
      if (r.kill_switch) rules.kill_switch = true;
      if (MODES.includes(r.ceiling) && modeRank(r.ceiling) < modeRank(rules.ceiling)) rules.ceiling = r.ceiling;
      if (Number.isInteger(r.daily_runs) && r.daily_runs < rules.daily_runs) rules.daily_runs = r.daily_runs;
      for (const k of ACTIONS) if (LEVELS.includes(m[k]) && LEVELS.indexOf(m[k]) < LEVELS.indexOf(matrix[k])) matrix[k] = m[k];
      by.push(o.name);
    }
    return { ...normalizeSetup(rules, matrix), by };
  }
  // For a run on one project the rules of the portfolio and program the project sits in apply as well.
  async function nodeLayers(projectId) {
    try {
      const p = (await q('SELECT workspace_id, parent_id FROM projects WHERE id = $1', [Number(projectId)])).rows[0];
      if (!p || !p.workspace_id || !p.parent_id) return [];
      const rules = (await q("SELECT settings->'agent_rules_nodes' AS n FROM workspaces WHERE id = $1", [p.workspace_id])).rows[0].n || {};
      const out = []; let id = Number(p.parent_id);
      for (let i = 0; i < 4 && id; i++) {
        const n = (await q('SELECT id, name, parent_id FROM structure_nodes WHERE id = $1 AND workspace_id = $2', [id, p.workspace_id])).rows[0];
        if (!n) break;
        if (rules[String(n.id)]) out.push({ name: n.name, ar: rules[String(n.id)] });
        id = n.parent_id == null ? 0 : Number(n.parent_id);
      }
      return out;
    } catch (e) { return []; }
  }
  const effective = async (userId, projectId) => merged(await settings(userId), await orgs(userId), projectId ? await nodeLayers(projectId) : []);
  const setupView = (s, eff, list) => ({ rules: s.rules, matrix: s.matrix, actions: ACTIONS, levels: LEVELS, modes: MODES, never_act: [...NEVER_ACT], effective: { rules: (eff || s).rules, matrix: (eff || s).matrix }, limited_by: eff ? eff.by : [], org_manage: (list || []).filter((o) => o.can_manage || o.nodes.some((n) => n.can_manage)).map((o) => ({ id: o.id, name: o.name })) });
  const fullView = async (s, userId) => { const list = await orgs(userId); return setupView(s, merged(s, list), list); };

  // What the Agents screen opens with: my agents (the ones I made and the ones I added), the starter templates, and my setup.
  async function overview() {
    const ok = await tables();
    const setup = await fullView(await settings(uid()), uid());
    if (!ok) return { available: false, custom: [], templates: TEMPLATES.map(tplView), setup };
    const rows = (await q(SELECT + ' WHERE mi.user_id IS NOT NULL ORDER BY (a.owner_id = $1) DESC, a.updated_at DESC', [uid()])).rows;
    return { available: true, custom: rows.map(view), templates: TEMPLATES.map(tplView), setup };
  }
  const tplView = (t) => ({ key: t.key, group: t.group, mode: t.mode, focus: t.focus.slice(), instructions: t.instructions });

  // ---------- the marketplace ----------
  on('GET', '/api/agents/market', async (m, query) => {
    await need();
    const params = [uid()], where = ["a.status = 'published'"];
    const add = (v) => { params.push(v); return '$' + params.length; };
    if (query.group && GROUPS.includes(query.group)) where.push('a.grp = ' + add(query.group));
    const term = String(query.q || '').trim().slice(0, 80);
    if (term) { const p = add('%' + term.replace(/[\\%_]/g, (c) => '\\' + c) + '%'); where.push(`(a.title ILIKE ${p} OR a.description ILIKE ${p} OR u.name ILIKE ${p})`); }
    if (query.source === 'mine') where.push('a.owner_id = $1');
    if (query.source === 'added') where.push('mi.user_id IS NOT NULL');
    const min = Number(query.min_rating);
    if (min >= 1 && min <= 5) where.push(`COALESCE(r.n, 0) > 0 AND (COALESCE(r.sum, 0)::float8 / COALESCE(r.n, 1)) >= ${add(min)}`);
    const order = { installs: 'installs DESC, score DESC', newest: 'a.published_at DESC NULLS LAST', name: 'lower(a.title) ASC' }[query.sort] || 'score DESC, installs DESC';
    const limit = Math.min(Math.max(parseInt(query.limit, 10) || 100, 1), 200);
    const rows = (await q(`${SELECT} WHERE ${where.join(' AND ')} ORDER BY ${order}, a.id DESC LIMIT ${limit + 1}`, params)).rows;
    return { agents: rows.slice(0, limit).map(view), truncated: rows.length > limit };
  });
  on('GET', '/api/agents/mine', async () => {
    await need();
    return { agents: (await q(SELECT + " WHERE a.owner_id = $1 ORDER BY (a.status = 'draft') DESC, a.updated_at DESC", [uid()])).rows.map(view) };
  });
  on('GET', '/api/agents/setup', async () => ({ setup: await fullView(await settings(uid()), uid()) }));
  on('PUT', '/api/agents/setup', async (m, query, b) => {
    await need();
    const s = guard(() => normalizeSetup(b && b.rules, b && b.matrix));
    await q('INSERT INTO agent_settings(user_id, rules, matrix) VALUES ($1, $2::jsonb, $3::jsonb) ON CONFLICT (user_id) DO UPDATE SET rules = EXCLUDED.rules, matrix = EXCLUDED.matrix, updated_at = now()', [uid(), JSON.stringify(s.rules), JSON.stringify(s.matrix)]);
    return { setup: await fullView(s, uid()) };
  });

  on('GET', '/api/agents/(\\d+)', async (m) => {
    await need();
    const r = await one(idOf(m[1]));
    if (!visible(r)) throw err(404, 'Agent not found');
    const reviews = (await q('SELECT r.user_id, r.stars, r.comment, r.updated_at, u.name FROM agent_ratings r JOIN users u ON u.id = r.user_id WHERE r.agent_id = $1 ORDER BY r.updated_at DESC LIMIT 20', [r.id])).rows;
    return { agent: view(r), reviews: reviews.map((x) => ({ name: x.name, stars: x.stars, comment: x.comment, at: x.updated_at, mine: x.user_id === uid() })) };
  });

  // ---------- building ----------
  const mineOr404 = async (id) => { const r = await one(id); if (!r || r.owner_id !== uid()) throw err(404, 'Agent not found'); return r; };
  // an agent may not ask for more freedom than the person's own rules allow
  const checkCeiling = async (spec) => {
    const s = await effective(uid());
    if (modeRank(spec.mode) > modeRank(s.rules.ceiling)) throw err(400, `Your rules allow agents to go up to "${s.rules.ceiling}". Lower this agent or change your rules in Setup.`);
  };
  on('POST', '/api/agents', async (m, query, b) => {
    await need();
    const tpl = b && b.template ? TEMPLATES.find((t) => t.key === b.template) : null;
    if (b && b.template && !tpl) throw err(400, 'That starter agent does not exist');
    const src = tpl ? { title: b.title, description: b.description, group: tpl.group, instructions: tpl.instructions, mode: tpl.mode, focus: tpl.focus, triggers: ['manual'] } : (b || {});
    const mt = guard(() => meta(src)), spec = guard(() => normalize(src.spec && !tpl ? src.spec : src));
    await checkCeiling(spec);
    if (num((await q('SELECT count(*) AS c FROM agents WHERE owner_id = $1', [uid()])).rows[0].c) >= MAX_AGENTS) throw err(400, `You can keep up to ${MAX_AGENTS} agents. Delete one you no longer use.`);
    const id = store.nid();
    await q('INSERT INTO agents(id, owner_id, title, description, grp, spec) VALUES ($1, $2, $3, $4, $5, $6::jsonb)', [id, uid(), mt.title, mt.description, mt.group, JSON.stringify(spec)]);
    await q('INSERT INTO agent_installs(user_id, agent_id) VALUES ($1, $2) ON CONFLICT DO NOTHING', [uid(), id]);
    return { agent: view(await one(id)) };
  });
  on('PUT', '/api/agents/(\\d+)', async (m, query, b) => {
    await need();
    const r = await mineOr404(idOf(m[1]));
    const mt = guard(() => meta({ title: b.title != null ? b.title : r.title, description: b.description != null ? b.description : r.description, group: b.group != null ? b.group : r.grp }));
    const spec = b.spec != null ? guard(() => normalize(b.spec)) : clean(r.run_spec);
    await checkCeiling(spec);
    await q('UPDATE agents SET title = $2, description = $3, grp = $4, spec = $5::jsonb, updated_at = now() WHERE id = $1', [r.id, mt.title, mt.description, mt.group, JSON.stringify(spec)]);
    return { agent: view(await one(r.id)) };
  });
  // Publishing copies the draft to what everyone runs. An agent someone already added changes only when its author publishes again.
  on('POST', '/api/agents/(\\d+)/publish', async (m) => {
    await need();
    const r = await mineOr404(idOf(m[1]));
    const spec = guard(() => normalize(r.run_spec));
    await checkCeiling(spec);
    await q("UPDATE agents SET published_spec = $2::jsonb, status = 'published', version = CASE WHEN published_spec IS NULL THEN 1 ELSE version + 1 END, published_at = now(), updated_at = now() WHERE id = $1", [r.id, JSON.stringify(spec)]);
    return { agent: view(await one(r.id)) };
  });
  on('POST', '/api/agents/(\\d+)/unpublish', async (m) => {
    await need();
    const r = await mineOr404(idOf(m[1]));
    if (r.status !== 'published') throw err(400, 'This agent is not published');
    await q("UPDATE agents SET status = 'unpublished', updated_at = now() WHERE id = $1", [r.id]);
    return { agent: view(await one(r.id)) };
  });
  on('DELETE', '/api/agents/(\\d+)', async (m) => {
    await need();
    const r = await mineOr404(idOf(m[1]));
    const others = num((await q('SELECT count(*) AS c FROM agent_installs WHERE agent_id = $1 AND user_id <> $2', [r.id, uid()])).rows[0].c);
    if (others) throw err(409, `${others} ${others === 1 ? 'person uses' : 'people use'} this agent. Unpublish it instead and it keeps working for them.`);
    await q('DELETE FROM agents WHERE id = $1', [r.id]);
    return { ok: true };
  });

  // ---------- using, pausing and removing ----------
  on('POST', '/api/agents/(\\d+)/install', async (m) => {
    await need();
    const r = await one(idOf(m[1]));
    if (!r || !(r.owner_id === uid() || r.status === 'published')) throw err(404, 'Agent not found');
    const added = num((await q('SELECT count(*) AS c FROM agent_installs WHERE user_id = $1', [uid()])).rows[0].c);
    if (!r.installed && added >= MAX_ADDED) throw err(400, `You can use up to ${MAX_ADDED} agents. Remove one first.`);
    await q('INSERT INTO agent_installs(user_id, agent_id) VALUES ($1, $2) ON CONFLICT DO NOTHING', [uid(), r.id]);
    return { agent: view(await one(r.id)) };
  });
  on('DELETE', '/api/agents/(\\d+)/install', async (m) => {
    await need();
    const id = idOf(m[1]), r = await one(id);
    if (r && r.owner_id === uid()) throw err(400, 'This is your own agent. Delete it instead, or pause it.');
    await q('DELETE FROM agent_installs WHERE user_id = $1 AND agent_id = $2', [uid(), id]);
    const now = await one(id);
    return { agent: visible(now) ? view(now) : null };
  });
  on('POST', '/api/agents/(\\d+)/pause', async (m, query, b) => {
    await need();
    const r = await one(idOf(m[1]));
    if (!r || !r.installed) throw err(404, 'Agent not found');
    await q('UPDATE agent_installs SET paused = $3 WHERE user_id = $1 AND agent_id = $2', [uid(), r.id, !!(b && b.paused)]);
    return { agent: view(await one(r.id)) };
  });

  // ---------- ratings ----------
  on('PUT', '/api/agents/(\\d+)/rating', async (m, query, b) => {
    await need();
    const r = await one(idOf(m[1]));
    if (!visible(r) || r.status === 'draft') throw err(404, 'Agent not found');
    if (r.owner_id === uid()) throw err(403, 'You cannot rate your own agent');
    if (!r.installed) throw err(403, 'Use the agent before you rate it');
    const stars = Number(b && b.stars);
    if (!Number.isInteger(stars) || stars < 1 || stars > 5) throw err(400, 'Choose from 1 to 5 stars');
    const comment = line(b && b.comment, 400);
    if (String((b && b.comment) || '').trim().length > 280) throw err(400, 'The comment is too long (at most 280 characters)');
    await q('INSERT INTO agent_ratings(agent_id, user_id, stars, comment) VALUES ($1, $2, $3, $4) ON CONFLICT (agent_id, user_id) DO UPDATE SET stars = EXCLUDED.stars, comment = EXCLUDED.comment, updated_at = now()', [r.id, uid(), stars, comment]);
    return { agent: view(await one(r.id)) };
  });
  on('DELETE', '/api/agents/(\\d+)/rating', async (m) => {
    await need();
    await q('DELETE FROM agent_ratings WHERE agent_id = $1 AND user_id = $2', [idOf(m[1]), uid()]);
    const r = await one(idOf(m[1]));
    return { agent: visible(r) ? view(r) : null };
  });

  // ---------- running: the agent reads one project, writes findings, and may propose changes ----------
  // Findings are text. Changes never go straight into a project: each one becomes a card in the project's Updates inbox,
  // where the person applies or dismisses it and can undo it. Only when the person's Setup allows "act and tell me" and both the
  // ceiling and the agent are set to act alone does a change apply on its own, and then it shows in the inbox with Undo.
  const LV = { High: 3, Medium: 2, Low: 1 };
  let cols = false;     // agent_runs gained trigger and changes with migration 18. Until it is there, runs still work and automatic triggers wait.
  async function runCols() {
    if (cols) return true;
    try { cols = (await q("SELECT count(*)::int AS n FROM information_schema.columns WHERE table_name = 'agent_runs' AND column_name IN ('trigger', 'changes')")).rows[0].n === 2; } catch (e) { cols = false; }
    return cols;
  }
  const allowedTypes = (s, mode) => (modeRank(mode) >= modeRank('approve') ? CHANGE_TYPES.filter((t) => s.matrix[t] !== 'never') : []);
  function facts(P, focus, withIds, types) {
    const st = stats(P), today = TODAY(), out = [`Project: ${P.p.name}${P.p.client ? ` for ${P.p.client}` : ''}`, `Today: ${today}`];
    const id = (x) => (withIds ? `[id ${x.id}] ` : '');
    if (focus.includes('schedule')) {
      out.push(`Progress ${st.progress}%${st.planned != null ? ` against ${st.planned}% planned` : ''}. Late tasks: ${st.overdue}. Health: ${st.health}. Forecast end: ${st.forecast_end || 'none'}. Contract end: ${P.p.end_date || 'none'}.`);
      const rows = S.progressMetrics(P.tasks, rawProject(P), today).rows;
      const late = rows.filter((t) => t.finish && t.finish < today && (t.progress || 0) < 100).slice(0, 12);
      if (late.length) out.push('Late tasks:\n' + late.map((t) => `- ${id(t)}${t.name} (finish ${t.finish}, ${t.progress || 0}% done${t.assignee ? `, ${t.assignee}` : ''})`).join('\n'));
      if (withIds && (types.includes('update_progress') || types.includes('change_schedule'))) {
        const parents = new Set(P.tasks.map((t) => t.parent_id).filter(Boolean));
        const open = P.tasks.filter((t) => !parents.has(t.id) && !t.is_milestone && (t.progress || 0) < 100).slice(0, 25);
        if (open.length) out.push('Open tasks:\n' + open.map((t) => `- [id ${t.id}] ${t.name} (start ${t.start}, ${t.progress || 0}% done)`).join('\n'));
      }
    }
    const items = (P.items || []).filter((i) => i.status !== 'ignored');
    if (focus.includes('risks')) {
      const r = items.filter((i) => i.kind === 'risk' && (i.state || 'open') !== 'closed').sort((a, b) => ((LV[(b.data || {}).probability] || 2) * (LV[(b.data || {}).impact] || 2)) - ((LV[(a.data || {}).probability] || 2) * (LV[(a.data || {}).impact] || 2))).slice(0, 10);
      out.push(r.length ? 'Open risks:\n' + r.map((i) => `- ${i.title} (probability ${(i.data || {}).probability || 'Medium'}, impact ${(i.data || {}).impact || 'Medium'})`).join('\n') : 'Open risks: none');
    }
    if (focus.includes('payments')) {
      const p = items.filter((i) => i.kind === 'milestone' && (i.state || 'pending') !== 'paid').slice(0, 10);
      out.push(p.length ? 'Payments not yet paid:\n' + p.map((i) => `- ${id(i)}${i.title} (due ${(i.data || {}).due_date || 'no date'}, ${i.state || 'pending'}${(i.data || {}).due_date && (i.data || {}).due_date < today ? ', late' : ''})`).join('\n') : 'Payments not yet paid: none');
    }
    if (focus.includes('deliverables')) {
      const d = items.filter((i) => i.kind === 'deliverable' && i.state !== 'closed').slice(0, 10);
      out.push(d.length ? 'Open deliverables:\n' + d.map((i) => `- ${i.title} (due ${(i.data || {}).due_date || 'no date'}${(i.data || {}).due_date && (i.data || {}).due_date < today ? ', late' : ''})`).join('\n') : 'Open deliverables: none');
    }
    if (focus.includes('review')) out.push(`Waiting for review: ${st.pendingItems} proposed items and ${st.pendingInbox} updates in the inbox.`);
    return out.join('\n');
  }
  const aiCall = (payload) => claude().callClaude(payload);
  const SHAPES = {
    update_progress: '{"type":"update_progress","task_id":<id of an open task>,"progress":<0 to 100>,"reason":"<one short sentence>"}',
    change_schedule: '{"type":"change_schedule","task_id":<id of an open task>,"delay_days":<1 to 30 working days later>,"reason":"<one short sentence>"}',
    add_risks: '{"type":"add_risks","title":"<short risk name>","description":"<one or two sentences>","probability":"High|Medium|Low","impact":"High|Medium|Low","reason":"<one short sentence>"}',
    payments: '{"type":"payments","milestone_id":<id of a payment>,"state":"invoiced|paid","reason":"<one short sentence>"}',
  };
  const norm = (v) => String(v || '').toLowerCase().replace(/[^\p{L}\p{N}]+/gu, ' ').trim();
  // Turns one proposal from the model into a project action, or null when it does not hold up against the real project.
  function toAction(P, c, types) {
    if (!c || !types.includes(c.type)) return null;
    const why = line(c.reason, 200);
    if (c.type === 'update_progress' || c.type === 'change_schedule') {
      const t = P.tasks.find((x) => x.id === Number(c.task_id));
      if (!t || P.tasks.some((x) => x.parent_id === t.id) || (t.progress || 0) >= 100) return null;
      if (c.type === 'update_progress') { const pr = Math.round(Number(c.progress)); if (!Number.isFinite(pr) || pr < 0 || pr > 100 || pr === (t.progress || 0)) return null; return { key: `progress:${t.id}`, why, action: { type: 'update_task', task_id: t.id, progress: pr } }; }
      const d = Math.round(Number(c.delay_days)); if (!Number.isFinite(d) || d < 1 || d > 30) return null;
      return { key: `schedule:${t.id}`, why, action: { type: 'update_task', task_id: t.id, delay_days: d } };
    }
    if (c.type === 'add_risks') {
      const title = line(c.title, 200); if (title.length < 3) return null;
      if ((P.items || []).some((i) => i.kind === 'risk' && i.status !== 'ignored' && norm(i.title) === norm(title))) return null;
      const lv = (v) => (LV[v] ? v : 'Medium');
      return { key: `risk:${norm(title).slice(0, 60)}`, why, action: { type: 'create_item', kind: 'risk', title, description: text(c.description, 500), data: { probability: lv(c.probability), impact: lv(c.impact), mitigation: '' } } };
    }
    if (c.type === 'payments') {
      const it = (P.items || []).find((x) => x.id === Number(c.milestone_id) && x.kind === 'milestone' && x.status !== 'ignored');
      const to = c.state === 'paid' ? 'paid' : c.state === 'invoiced' ? 'invoiced' : null;
      if (!it || !to || (it.state || 'pending') === to || it.state === 'paid') return null;
      return { key: `payment:${it.id}:${to}`, why, action: { type: to === 'paid' ? 'milestone_paid' : 'milestone_invoiced', milestone_id: it.id } };
    }
    return null;
  }
  // One run: reads the project, asks the model, sends proposed changes to the inbox, and keeps a record of the run.
  async function execute({ r, P, spec, s, trigger, canEdit }) {
    const effective = modeRank(spec.mode) > modeRank(s.rules.ceiling) ? s.rules.ceiling : spec.mode;
    const types = canEdit ? allowedTypes(s, effective) : [];
    const changeRules = types.length ? `\n\nYou may also propose changes. After your report, reply as JSON only, in this exact shape: {"report":"<your report, at most 8 short lines>","changes":[<at most ${MAX_CHANGES} changes>]}. Each change must use one of these shapes and only ids that appear in the data:\n${types.map((t) => SHAPES[t]).join('\n')}\nPropose a change only when the data clearly supports it. An empty list is fine. Never invent ids.` : '';
    const how = types.length ? 'You can read the facts below, write findings, and propose changes as described at the end.' : 'You can only read the facts below and you cannot change anything. Reply with plain sentences or short lines, at most 8 lines.';
    const system = `You are the agent "${r.title}" inside Project Manager AI. Follow the instructions you are given. ${how} Write in US English. Do not use dashes as punctuation and do not use semicolons. Do not invent facts that are not in the data.${changeRules}\n\nInstructions:\n${spec.instructions}`;
    let status = 'done', result, changes = [];
    try {
      const out = await aiCall({ system, user: facts(P, spec.focus, types.length > 0, types), max_tokens: 1600 });
      if (meter()) await meter().after('agent run', out);
      let raw = String(out.text || ''), proposals = [];
      if (types.length) {
        const a = raw.indexOf('{'), z = raw.lastIndexOf('}');
        try { const j = JSON.parse(raw.slice(a, z + 1)); raw = String(j.report || ''); proposals = Array.isArray(j.changes) ? j.changes.slice(0, MAX_CHANGES) : []; } catch (e) { proposals = []; }
      }
      result = text(raw, 3000) || 'The agent had nothing to report.';
      const seen = new Set();
      for (const c of proposals) {
        const level = s.matrix[c && c.type];
        if (!level || level === 'never') { changes.push({ outcome: 'blocked', type: c && c.type }); continue; }
        const a = toAction(P, c, types);
        if (!a || seen.has(a.key)) { changes.push({ outcome: 'skipped', type: c && c.type }); continue; }
        seen.add(a.key);
        const ext_id = `agent:${r.id}:${a.key}`;
        if (P.inbox.some((x) => x.ext_id === ext_id && x.status === 'pending')) { changes.push({ outcome: 'duplicate', type: c.type, summary: describeAction(P, a.action) }); continue; }
        const base = { source: 'agent', ext_id, sender: r.title, subject: r.title, body: a.why, action: a.action, confidence: null };
        if (level === 'act' && effective === 'auto') {
          try {
            const o = applyAction(P, a.action, `Agent: ${r.title}`, null);
            addInbox(P, { ...base, status: 'auto_applied', action: { ...a.action, prev: o.prev, summary: o.summary }, summary: o.summary });
            changes.push({ outcome: 'applied', type: c.type, summary: o.summary });
          } catch (e) { changes.push({ outcome: 'skipped', type: c.type }); }
        } else {
          const summary = describeAction(P, a.action);
          addInbox(P, { ...base, status: 'pending', summary });
          changes.push({ outcome: 'proposed', type: c.type, summary });
        }
      }
    } catch (e) { status = 'failed'; result = 'The agent could not finish. Try again in a moment.'; changes = []; }
    const id = store.nid();
    if (await runCols()) await q('INSERT INTO agent_runs(id, agent_id, user_id, project_id, project_name, status, result, trigger, changes) VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9)', [id, r.id, uid(), P.id, P.p.name, status, result, trigger, JSON.stringify(changes)]);
    else await q('INSERT INTO agent_runs(id, agent_id, user_id, project_id, project_name, status, result) VALUES ($1, $2, $3, $4, $5, $6, $7)', [id, r.id, uid(), P.id, P.p.name, status, result]);
    return { id, agent_id: r.id, project_id: P.id, project: P.p.name, status, result, trigger, changes, effective_mode: effective, limited_by: s.by };
  }
  on('POST', '/api/agents/(\\d+)/run', async (m, query, b) => {
    await need();
    const r = await one(idOf(m[1]));
    if (!r || !r.installed) throw err(404, 'Agent not found');
    if (r.paused) throw err(409, 'This agent is paused. Resume it to run it.');
    const s = await effective(uid(), b && b.project_id);
    if (s.rules.kill_switch) throw err(409, 'All agents are switched off in your Setup. Switch them on to run one.');
    if (!process.env.ANTHROPIC_API_KEY) throw err(503, 'The AI service is not connected on this server');
    const today = num((await q("SELECT count(*) AS c FROM agent_runs WHERE user_id = $1 AND created_at > now() - interval '1 day'", [uid()])).rows[0].c);
    if (today >= s.rules.daily_runs) throw err(429, `You reached your limit of ${s.rules.daily_runs} agent runs for today. You can raise it in Setup.`);
    const P = P_(b && b.project_id, 'viewer');            // only a project the person can already open
    let canEdit = false; try { P_(b && b.project_id, 'editor'); canEdit = true; } catch (e) { canEdit = false; }
    const spec = clean(r.run_spec);
    // only the scheduler may say a run was automatic, and only for a trigger this agent has
    const trigger = ctx().scheduled && b && TRIGGERS.includes(b.trigger) && b.trigger !== 'manual' && spec.triggers.includes(b.trigger) ? b.trigger : 'manual';
    if (meter()) { const stop = await meter().before(); if (stop) throw err(402, stop); }
    return { run: await execute({ r, P, spec, s, trigger, canEdit }) };
  });
  on('GET', '/api/agents/(\\d+)/runs', async (m, query) => {
    await need();
    const r = await one(idOf(m[1]));
    if (!visible(r)) throw err(404, 'Agent not found');
    const withCols = await runCols();
    const limit = Math.min(Math.max(Number(query && query.limit) || 20, 1), 50), offset = Math.min(Math.max(Math.floor(Number(query && query.offset)) || 0, 0), 1000000);
    const total = num((await q('SELECT count(*) AS c FROM agent_runs WHERE agent_id = $1 AND user_id = $2', [r.id, uid()])).rows[0].c);
    const rows = (await q(`SELECT id, project_id, project_name, status, result, created_at${withCols ? ', trigger, changes' : ''} FROM agent_runs WHERE agent_id = $1 AND user_id = $2 ORDER BY created_at DESC, id DESC LIMIT ${limit} OFFSET ${offset}`, [r.id, uid()])).rows;
    return { total, runs: rows.map((x) => ({ id: x.id, project_id: x.project_id, project: x.project_name, status: x.status, result: x.result, at: x.created_at, trigger: x.trigger || 'manual', changes: x.changes || [] })) };
  });

  // ---------- automatic runs ----------
  // An upload, a finished meeting or a sync that found changes only leaves a note here. The scheduler (every minute) turns notes and the daily schedule into runs, as the person.
  const uploads = new Map();
  const onEvent = (kind, userId, projectId) => { if (['upload', 'meeting', 'sync'].includes(kind)) uploads.set(`${kind}:${userId}:${projectId}`, { kind, user_id: Number(userId), project_id: Number(projectId) }); };
  async function due(now = Date.now()) {
    const notes = [...uploads.values()]; uploads.clear();
    if (!(await tables()) || !(await runCols())) return [];
    const rows = (await q(`SELECT i.user_id, a.id AS agent_id, (CASE WHEN a.owner_id = i.user_id THEN a.spec ELSE COALESCE(a.published_spec, a.spec) END) AS spec
      FROM agent_installs i JOIN agents a ON a.id = i.agent_id WHERE i.paused = false LIMIT 2000`)).rows.filter((x) => x.spec && Array.isArray(x.spec.triggers) && x.spec.triggers.some((t) => t !== 'manual'));   // a legacy daily spec counts too
    const jobs = [];
    for (const n of notes) for (const x of rows) if (x.user_id === n.user_id && x.spec.triggers.includes(n.kind)) jobs.push({ user_id: x.user_id, agent_id: x.agent_id, trigger: n.kind, project_id: n.project_id });
    for (const x of rows) {
      upgrade(x.spec);
      if (!x.spec.triggers.includes('schedule') || !x.spec.schedule || !scheduleDue(x.spec.schedule, now)) continue;
      // one run per scheduled day. A run in the last 20 hours means today's is already done, also after a restart.
      const done = num((await q("SELECT count(*) AS c FROM agent_runs WHERE agent_id = $1 AND user_id = $2 AND trigger IN ('schedule', 'daily') AND created_at > now() - interval '20 hours'", [x.agent_id, x.user_id])).rows[0].c);
      if (!done) jobs.push({ user_id: x.user_id, agent_id: x.agent_id, trigger: 'schedule', project_id: null });
    }
    return jobs;
  }

  // ---------- organization rules: read and set ----------
  on('GET', '/api/agents/org', async () => {
    const list = await orgs(uid());
    return { orgs: list.map((o) => ({ id: o.id, name: o.name, can_manage: o.can_manage, rules: o.ar ? normalizeSetup(o.ar.rules, o.ar.matrix) : null, nodes: o.nodes.map((n) => ({ id: n.id, kind: n.kind, name: n.name, can_manage: n.can_manage, rules: n.ar ? normalizeSetup(n.ar.rules, n.ar.matrix) : null })) })) };
  });
  on('PUT', '/api/agents/org', async (m, query, b) => {
    const o = (await orgs(uid())).find((x) => x.id === Number(b && b.workspace_id));
    if (!o) throw err(404, 'Organization not found');
    const node = b.node_id != null && b.node_id !== '' ? o.nodes.find((n) => n.id === Number(b.node_id)) : null;
    if (b.node_id != null && b.node_id !== '' && !node) throw err(404, 'Portfolio or program not found');
    if (node ? !node.can_manage : !o.can_manage) throw err(403, node ? 'You can set agent rules only for a program you run' : 'Only an Admin or PMO Director can set the organization rules for agents');
    const patch = b.clear ? null : guard(() => normalizeSetup(b.rules, b.matrix));
    if (node) await q("UPDATE workspaces SET settings = CASE WHEN $3::jsonb IS NULL THEN jsonb_set(settings, '{agent_rules_nodes}', COALESCE(settings->'agent_rules_nodes', '{}'::jsonb) - $2::text, true) ELSE jsonb_set(settings, '{agent_rules_nodes}', COALESCE(settings->'agent_rules_nodes', '{}'::jsonb) || jsonb_build_object($2::text, $3::jsonb), true) END WHERE id = $1", [o.id, String(node.id), patch ? JSON.stringify(patch) : null]);
    else await q("UPDATE workspaces SET settings = CASE WHEN $2::jsonb IS NULL THEN settings - 'agent_rules' ELSE jsonb_set(settings, '{agent_rules}', $2::jsonb, true) END WHERE id = $1", [o.id, patch ? JSON.stringify(patch) : null]);
    return { ok: true, rules: patch };
  });

  return { overview, due, onEvent };
};

// Any change to a built in agent goes through here. Built in agents are refused with 403, an unknown id is a 404.
function assertChangeable(id) {
  if (BUILTIN.some((a) => a.id === id)) throw err(403, 'Built in agents are view only. They cannot be edited, paused or removed.');
  throw err(404, 'Agent not found');
}

Object.assign(module.exports, { BUILTIN, listFor, assertChangeable, normalize, normalizeSetup, meta, TEMPLATES, GROUPS, MODES, FOCUS, ACTIONS, LEVELS });
