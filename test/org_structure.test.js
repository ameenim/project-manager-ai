'use strict';
const test = require('node:test');
const assert = require('node:assert');
const { start } = require('./helpers');
const mailer = require('../server/mailer');

const J = (s, m, p, b, t) => s.call(m, p, b, t);

// The Structure screen and the Dashboard organization widget read one role aware endpoint.
test('the structure endpoint shows each role the tree it may see and the numbers it may read', async () => {
  const s = await start();
  try {
    await s.app.ops.setConfig({ org_features: true }, null); await s.app.ops.config(true);
    mailer.api.transport = async () => ({ sent: true });
    const [adm, pmo, pm, pg, vw, aud] = [await s.user('Adm'), await s.user('Pmo'), await s.user('Pm'), await s.user('Pg'), await s.user('Vw'), await s.user('Aud')];
    const org = (await J(s, 'POST', '/api/orgs', { name: 'Acme' }, adm.token)).data.id;
    await J(s, 'PUT', `/api/orgs/${org}/seats`, { seats: 20 }, adm.token);
    const join = async (u, role, program_id) => {
      const em = (await s.app.db.query('SELECT email FROM users WHERE id = $1', [u.id])).rows[0].email;
      assert.equal((await J(s, 'POST', `/api/orgs/${org}/invites`, { email: em, role, program_id }, adm.token)).status, 200);
      const iv = (await J(s, 'GET', '/api/orgs', null, u.token)).data.invites[0];
      assert.equal((await J(s, 'POST', `/api/orgs/invites/${iv.id}/accept`, {}, u.token)).status, 200);
    };
    await s.app.db.query("UPDATE billing_accounts SET plan_code = 'enterprise' WHERE workspace_id = $1", [org]);
    const empty = (await J(s, 'GET', `/api/orgs/${org}/structure`, null, adm.token)).data;
    assert.deepEqual(empty.checklist, { team: false, program: false, placed: false, managers: false });
    const G1 = (await J(s, 'POST', `/api/orgs/${org}/programs`, { name: 'Digital' }, adm.token)).data.id;
    const G2 = (await J(s, 'POST', `/api/orgs/${org}/programs`, { name: 'Field' }, adm.token)).data.id;
    const PF = (await J(s, 'POST', `/api/orgs/${org}/portfolios`, { name: 'Growth' }, adm.token)).data.id;
    assert.equal((await J(s, 'PUT', `/api/orgs/${org}/programs/${G1}/portfolio`, { portfolio_id: PF }, adm.token)).status, 200);
    await join(pmo, 'pmo_director'); await join(pm, 'project_manager'); await join(vw, 'viewer'); await join(aud, 'auditor'); await join(pg, 'program_manager', G1);
    const mk = async (name, program) => {
      const p = await s.project(pm.token, name);
      assert.equal((await J(s, 'POST', `/api/projects/${p.id}/move`, { organization_id: org }, pm.token)).status, 200);
      if (program) assert.equal((await J(s, 'PUT', `/api/orgs/${org}/projects/${p.id}/program`, { program_id: program }, pmo.token)).status, 200);
      return p;
    };
    await mk('In Digital', G1); await mk('In Field', G2); await mk('Loose');
    const get = async (u) => J(s, 'GET', `/api/orgs/${org}/structure`, null, u.token);

    // Admin: the whole tree, counts only, a setup checklist and what needs attention
    const a = (await get(adm)).data;
    assert.equal(a.can.manage, true); assert.equal(a.can.numbers, false);
    assert.equal(a.portfolios.length, 1); assert.equal(a.programs.length, 2); assert.equal(a.projects.length, 3);
    assert.ok(a.projects.every((p) => p.health === undefined && p.progress === undefined), 'the Admin never reads project numbers');
    assert.equal(a.attention.unplaced, 1);
    assert.ok(a.programs.find((p) => p.id === G1).managers[0].name.startsWith('Pg'));
    assert.equal(a.checklist.team, true); assert.equal(a.checklist.placed, false);

    // PMO Director: the same tree with numbers
    const m = (await get(pmo)).data;
    assert.equal(m.can.manage, true); assert.equal(m.can.numbers, true); assert.equal(m.projects.length, 3);
    assert.ok(m.projects.every((p) => p.health !== undefined));

    // Program Manager: places projects, sees only the program they run, numbers for it
    const g = (await get(pg)).data;
    assert.equal(g.can.manage, false); assert.equal(g.can.place, true); assert.equal(g.checklist, null);
    assert.deepEqual(g.programs.map((p) => p.name), ['Digital']);
    assert.deepEqual(g.projects.map((p) => p.name), ['In Digital']);
    assert.ok(g.projects.every((p) => p.health !== undefined));

    // Viewer: reads everything, changes nothing
    const v = (await get(vw)).data;
    assert.equal(v.can.manage, false); assert.equal(v.can.place, false); assert.equal(v.projects.length, 3);
    assert.equal(v.attention.unplaced, 0);

    // Auditor and Project Manager: no tree and no numbers. An outsider is refused
    const u = (await get(aud)).data;
    assert.equal(u.programs.length, 0); assert.equal(u.projects.length, 0); assert.equal(u.can.numbers, false);
    const pj = (await get(pm)).data;
    assert.equal(pj.programs.length, 0); assert.equal(pj.projects.length, 0); assert.equal(pj.can.manage, false); assert.equal(pj.can.place, false);
    const out = await s.user('Out');
    assert.equal((await get(out)).status, 403);
  } finally { mailer.api.transport = null; await s.close(); }
});
