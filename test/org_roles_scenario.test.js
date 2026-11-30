'use strict';
const test = require('node:test');
const assert = require('node:assert');
const { start } = require('./helpers');
const mailer = require('../server/mailer');

const J = (s, m, p, b, t) => s.call(m, p, b, t);

// The scenario from the requirements. Project Manager A runs 5 standalone projects and 2 in programs.
// Project Manager B runs 4 projects in programs only. Program Manager A runs the two programs that hold A's 2 projects and 1 of B's.
test('every role sees and controls what its job needs and nothing more', async () => {
  const s = await start();
  try {
    await s.app.ops.setConfig({ org_features: true }, null); await s.app.ops.config(true);
    mailer.api.transport = async () => ({ sent: true });
    const [adm, pmo, pmA, pmB, pgA, pgB, vw, out] = [await s.user('Adm'), await s.user('Pmo'), await s.user('PmA'), await s.user('PmB'), await s.user('PgA'), await s.user('PgB'), await s.user('Vw'), await s.user('Out')];
    const org = (await J(s, 'POST', '/api/orgs', { name: 'Acme' }, adm.token)).data.id;
    await J(s, 'PUT', `/api/orgs/${org}/seats`, { seats: 20 }, adm.token);
    const join = async (u, role, program_id) => {
      const em = (await s.app.db.query('SELECT email FROM users WHERE id = $1', [u.id])).rows[0].email;
      assert.equal((await J(s, 'POST', `/api/orgs/${org}/invites`, { email: em, role, program_id }, adm.token)).status, 200);
      const iv = (await J(s, 'GET', '/api/orgs', null, u.token)).data.invites[0];
      assert.equal((await J(s, 'POST', `/api/orgs/invites/${iv.id}/accept`, {}, u.token)).status, 200);
    };
    const A1 = (await J(s, 'POST', `/api/orgs/${org}/programs`, { name: 'Digital' }, adm.token)).data.id;
    const A2 = (await J(s, 'POST', `/api/orgs/${org}/programs`, { name: 'Field' }, adm.token)).data.id;
    const B1 = (await J(s, 'POST', `/api/orgs/${org}/programs`, { name: 'Retail' }, adm.token)).data.id;
    await join(pmo, 'pmo_director'); await join(pmA, 'project_manager'); await join(pmB, 'project_manager'); await join(vw, 'viewer');
    await join(pgA, 'program_manager', A1);
    await s.app.db.query("INSERT INTO workspace_members(workspace_id, user_id, role, scope_type, scope_id, granted_by) VALUES ($1,$2,'program_manager','program',$3,$4)", [org, pgA.id, A2, adm.id]); await join(pgB, 'program_manager', B1);
    const mk = async (u, name, program) => {
      const p = await s.project(u.token, name);
      assert.equal((await J(s, 'POST', `/api/projects/${p.id}/move`, { organization_id: org }, u.token)).status, 200);
      if (program) assert.equal((await J(s, 'PUT', `/api/orgs/${org}/projects/${p.id}/program`, { program_id: program }, pmo.token)).status, 200);
      return p;
    };
    const a = []; for (let i = 1; i <= 5; i++) a.push(await mk(pmA, 'A solo ' + i));
    const aP1 = await mk(pmA, 'A in Digital', A1), aP2 = await mk(pmA, 'A in Field', A2);
    const bP1 = await mk(pmB, 'B in Digital', A1), b2 = await mk(pmB, 'B retail 1', B1), b3 = await mk(pmB, 'B retail 2', B1), b4 = await mk(pmB, 'B retail 3', B1);
    const list = async (u) => (await J(s, 'GET', '/api/projects', null, u.token)).data.projects;
    const edit0 = (tok, id) => J(s, 'PUT', `/api/projects/${id}`, { name: 'Renamed' }, tok);
    const names = (l) => l.map((p) => p.name).sort();

    // Project Manager A: 7 own projects, full control, nothing of B
    const la = await list(pmA);
    assert.equal(la.length, 7); assert.ok(la.every((p) => p.can_edit && p.role === 'manager'));
    // Project Manager B: 4 own projects only
    assert.equal((await list(pmB)).length, 4);
    // Program Manager A sees A's two program projects and B's one in Digital, read only, not the solo projects
    const lp = await list(pgA);
    assert.deepEqual(names(lp), ['A in Digital', 'A in Field', 'B in Digital']);
    assert.ok(lp.every((p) => !p.can_edit && p.role === 'viewer'));
    // Program Manager B sees only the Retail program
    assert.deepEqual(names(await list(pgB)), ['B retail 1', 'B retail 2', 'B retail 3']);
    // PMO Director sees all 11, read only on content
    const lm = await list(pmo);
    assert.equal(lm.length, 11); assert.ok(lm.every((p) => !p.can_edit));
    // Viewer and an outsider
    const lv = await list(vw); assert.equal(lv.length, 11); assert.ok(lv.every((p) => !p.can_edit));
    assert.equal((await edit0(vw.token, aP1.id)).status, 403);
    assert.equal((await list(out)).length, 0);
    // The organization Admin never reaches project content (ORG-25)
    assert.equal((await list(adm)).length, 0);
    assert.equal((await J(s, 'GET', `/api/projects/${aP1.id}`, null, adm.token)).status, 404);

    // Control: the Project Manager edits, the Program Manager and PMO Director cannot
    const edit = (tok, id) => J(s, 'PUT', `/api/projects/${id}`, { name: 'Renamed' }, tok);
    assert.equal((await J(s, 'GET', `/api/projects/${aP1.id}`, null, pgA.token)).status, 200);
    assert.equal((await edit(pgA.token, aP1.id)).status, 403);
    assert.equal((await edit(pmo.token, aP1.id)).status, 403);
    assert.equal((await J(s, 'DELETE', `/api/projects/${aP1.id}`, null, pgA.token)).status, 403);
    // isolation: Program Manager A cannot reach B's Retail projects or A's solo projects, PM B cannot reach A's
    assert.equal((await J(s, 'GET', `/api/projects/${b2.id}`, null, pgA.token)).status, 404);
    assert.equal((await J(s, 'GET', `/api/projects/${a[0].id}`, null, pgA.token)).status, 404);
    assert.equal((await J(s, 'GET', `/api/projects/${aP1.id}`, null, pmB.token)).status, 404);
    assert.equal((await edit(pmB.token, aP1.id)).status, 404);
    // Program Manager A cannot change the project of another program, but PM A still can
    assert.equal((await edit(pmA.token, aP1.id)).status, 200);

    // Overview: each person sees the portfolio of their own scope and can narrow it
    const dash = async (u, q = '') => (await J(s, 'GET', '/api/dashboard' + q, null, u.token)).data;
    assert.equal((await dash(pmA)).projects.length, 7);
    const dA = await dash(pgA);
    assert.equal(dA.projects.length, 3);
    assert.equal((await dash(pmo)).projects.length, 11);

    // The Admin's project list stays empty even through the dashboard
    assert.equal((await dash(adm)).projects.length, 0);
  } finally { await s.close(); }
});
