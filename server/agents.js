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
const TRIGGERS = ['manual'];                                      // automatic triggers come in a later release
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
  const instructions = text(s.instructions, 1500);
  if (instructions.length < 20) throw new SpecError('Write what the agent should do in at least 20 characters');
  const mode = s.mode == null ? 'suggest' : s.mode;
  if (!MODES.includes(mode)) throw new SpecError('Choose how much the agent does on its own');
  const focus = [...new Set((Array.isArray(s.focus) ? s.focus : []).filter((f) => FOCUS.includes(f)))];
  if (!focus.length) throw new SpecError('Choose at least one thing for the agent to read');
  const triggers = [...new Set((Array.isArray(s.triggers) ? s.triggers : ['manual']).filter((x) => TRIGGERS.includes(x)))];
  return { instructions, mode, focus, triggers: triggers.length ? triggers : ['manual'] };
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

module.exports = function createAgents({ on, ctx, err: _err, store, P_, stats, rawProject, S, TODAY, meter, claude }) {
  const q = (sql, params) => store.db.query(sql, params);
  const uid = () => ctx().user.id;
  const num = (v) => (v == null ? 0 : Number(v));
  const idOf = (s) => Number(s);
  const guard = (fn) => { try { return fn(); } catch (e) { if (e instanceof SpecError) throw err(400, e.message); throw e; } };
  const clean = (o) => JSON.parse(JSON.stringify(o));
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
  const setupView = (s) => ({ rules: s.rules, matrix: s.matrix, actions: ACTIONS, levels: LEVELS, modes: MODES, never_act: [...NEVER_ACT] });

  // What the Agents screen opens with: my agents (the ones I made and the ones I added), the starter templates, and my setup.
  async function overview() {
    const ok = await tables();
    const setup = await settings(uid());
    if (!ok) return { available: false, custom: [], templates: TEMPLATES.map(tplView), setup: setupView(setup) };
    const rows = (await q(SELECT + ' WHERE mi.user_id IS NOT NULL ORDER BY (a.owner_id = $1) DESC, a.updated_at DESC', [uid()])).rows;
    return { available: true, custom: rows.map(view), templates: TEMPLATES.map(tplView), setup: setupView(setup) };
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
  on('GET', '/api/agents/setup', async () => ({ setup: setupView(await settings(uid())) }));
  on('PUT', '/api/agents/setup', async (m, query, b) => {
    await need();
    const s = guard(() => normalizeSetup(b && b.rules, b && b.matrix));
    await q('INSERT INTO agent_settings(user_id, rules, matrix) VALUES ($1, $2::jsonb, $3::jsonb) ON CONFLICT (user_id) DO UPDATE SET rules = EXCLUDED.rules, matrix = EXCLUDED.matrix, updated_at = now()', [uid(), JSON.stringify(s.rules), JSON.stringify(s.matrix)]);
    return { setup: setupView(s) };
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
    const s = await settings(uid());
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

  // ---------- running: the agent reads one project and writes findings, it never changes the project ----------
  const LV = { High: 3, Medium: 2, Low: 1 };
  function facts(P, focus) {
    const st = stats(P), today = TODAY(), out = [`Project: ${P.p.name}${P.p.client ? ` for ${P.p.client}` : ''}`, `Today: ${today}`];
    if (focus.includes('schedule')) {
      out.push(`Progress ${st.progress}%${st.planned != null ? ` against ${st.planned}% planned` : ''}. Late tasks: ${st.overdue}. Health: ${st.health}. Forecast end: ${st.forecast_end || 'none'}. Contract end: ${P.p.end_date || 'none'}.`);
      const late = S.progressMetrics(P.tasks, rawProject(P), today).rows.filter((t) => t.finish && t.finish < today && (t.progress || 0) < 100).slice(0, 12);
      if (late.length) out.push('Late tasks:\n' + late.map((t) => `- ${t.name} (finish ${t.finish}, ${t.progress || 0}% done${t.assignee ? `, ${t.assignee}` : ''})`).join('\n'));
    }
    const items = (P.items || []).filter((i) => i.status !== 'ignored');
    if (focus.includes('risks')) {
      const r = items.filter((i) => i.kind === 'risk' && (i.state || 'open') !== 'closed').sort((a, b) => ((LV[(b.data || {}).probability] || 2) * (LV[(b.data || {}).impact] || 2)) - ((LV[(a.data || {}).probability] || 2) * (LV[(a.data || {}).impact] || 2))).slice(0, 10);
      out.push(r.length ? 'Open risks:\n' + r.map((i) => `- ${i.title} (probability ${(i.data || {}).probability || 'Medium'}, impact ${(i.data || {}).impact || 'Medium'})`).join('\n') : 'Open risks: none');
    }
    if (focus.includes('payments')) {
      const p = items.filter((i) => i.kind === 'milestone' && (i.state || 'pending') !== 'paid').slice(0, 10);
      out.push(p.length ? 'Payments not yet paid:\n' + p.map((i) => `- ${i.title} (due ${(i.data || {}).due_date || 'no date'}, ${i.state || 'pending'}${(i.data || {}).due_date && (i.data || {}).due_date < today ? ', late' : ''})`).join('\n') : 'Payments not yet paid: none');
    }
    if (focus.includes('deliverables')) {
      const d = items.filter((i) => i.kind === 'deliverable' && i.state !== 'closed').slice(0, 10);
      out.push(d.length ? 'Open deliverables:\n' + d.map((i) => `- ${i.title} (due ${(i.data || {}).due_date || 'no date'}${(i.data || {}).due_date && (i.data || {}).due_date < today ? ', late' : ''})`).join('\n') : 'Open deliverables: none');
    }
    if (focus.includes('review')) out.push(`Waiting for review: ${st.pendingItems} proposed items and ${st.pendingInbox} updates in the inbox.`);
    return out.join('\n');
  }
  const aiCall = (payload) => claude().callClaude(payload);
  on('POST', '/api/agents/(\\d+)/run', async (m, query, b) => {
    await need();
    const r = await one(idOf(m[1]));
    if (!r || !r.installed) throw err(404, 'Agent not found');
    if (r.paused) throw err(409, 'This agent is paused. Resume it to run it.');
    const s = await settings(uid());
    if (s.rules.kill_switch) throw err(409, 'All agents are switched off in your Setup. Switch them on to run one.');
    if (!process.env.ANTHROPIC_API_KEY) throw err(503, 'The AI service is not connected on this server');
    const today = num((await q("SELECT count(*) AS c FROM agent_runs WHERE user_id = $1 AND created_at > now() - interval '1 day'", [uid()])).rows[0].c);
    if (today >= s.rules.daily_runs) throw err(429, `You reached your limit of ${s.rules.daily_runs} agent runs for today. You can raise it in Setup.`);
    const P = P_(b && b.project_id, 'viewer');            // only a project the person can already open
    const spec = clean(r.run_spec);
    if (meter()) { const stop = await meter().before(); if (stop) throw err(402, stop); }
    const system = `You are the agent "${r.title}" inside Project Manager AI. Follow the instructions you are given. You can only read the facts below and you cannot change anything. Reply with plain sentences or short lines, at most 8 lines, in US English. Do not use dashes as punctuation and do not use semicolons. Do not invent facts that are not in the data.\n\nInstructions:\n${spec.instructions}`;
    let status = 'done', result;
    try {
      const out = await aiCall({ system, user: facts(P, spec.focus), max_tokens: 1200 });
      if (meter()) await meter().after('agent run', out);
      result = text(out.text, 3000) || 'The agent had nothing to report.';
    } catch (e) { status = 'failed'; result = 'The agent could not finish. Try again in a moment.'; }
    const id = store.nid();
    await q('INSERT INTO agent_runs(id, agent_id, user_id, project_id, project_name, status, result) VALUES ($1, $2, $3, $4, $5, $6, $7)', [id, r.id, uid(), P.id, P.p.name, status, result]);
    return { run: { id, agent_id: r.id, project_id: P.id, project: P.p.name, status, result, effective_mode: modeRank(spec.mode) > modeRank(s.rules.ceiling) ? s.rules.ceiling : spec.mode } };
  });
  on('GET', '/api/agents/(\\d+)/runs', async (m) => {
    await need();
    const r = await one(idOf(m[1]));
    if (!visible(r)) throw err(404, 'Agent not found');
    const rows = (await q('SELECT id, project_id, project_name, status, result, created_at FROM agent_runs WHERE agent_id = $1 AND user_id = $2 ORDER BY created_at DESC, id DESC LIMIT 20', [r.id, uid()])).rows;
    return { runs: rows.map((x) => ({ id: x.id, project_id: x.project_id, project: x.project_name, status: x.status, result: x.result, at: x.created_at })) };
  });

  return { overview };
};

// Any change to a built in agent goes through here. Built in agents are refused with 403, an unknown id is a 404.
function assertChangeable(id) {
  if (BUILTIN.some((a) => a.id === id)) throw err(403, 'Built in agents are view only. They cannot be edited, paused or removed.');
  throw err(404, 'Agent not found');
}

Object.assign(module.exports, { BUILTIN, listFor, assertChangeable, normalize, normalizeSetup, meta, TEMPLATES, GROUPS, MODES, FOCUS, ACTIONS, LEVELS });
