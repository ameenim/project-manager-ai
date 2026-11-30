// A test organization for the platform owner. The owner (config testbed_email) is the Project Manager of a test organization,
// and three separate test accounts hold the Organization Admin, PMO Director and Program Manager roles.
// The seed is idempotent and runs on every start, so it reaches production on Publish. There is no role switcher.
'use strict';

const ORG_NAME = 'Test Organization';
const PASSWORD = '123456';
const ACCOUNTS = [
  { key: 'admin', type: 'admin', name: 'Organization Admin', email: 'orgadmin@test.test' },
  { key: 'pmo_director', type: 'pmo_director', name: 'Organization PMO', email: 'orgpmo@test.test' },
  { key: 'program_manager', type: 'program_manager', name: 'Organization Program Manager', email: 'orgprogram@test.test' },
];

class Testbed {
  constructor({ db, store, auth, ops, orgs, workspaces, api }) { Object.assign(this, { db, store, auth, ops, orgs, workspaces, api }); }
  q(t, p) { return this.db.query(t, p); }
  async email() { try { return String((await this.ops.config()).testbed_email || '').trim().toLowerCase(); } catch (e) { return ''; } }
  // the organization made by this seed. The earlier role-switcher organization carries a different flag and is left as it is.
  async org(ownerId) {
    return (await this.q("SELECT id, settings FROM workspaces WHERE kind = 'business' AND owner_id = $1 AND settings ? 'testorg' ORDER BY id LIMIT 1", [ownerId])).rows[0] || null;
  }

  // One organization per person. The earlier role-switcher test organization is removed (its projects go back to their owners), and the
  // owner leaves any other organization so Test Organization is the only one. An organization where the owner is the last Admin is kept and reported.
  async trimLegacy(oid) {
    const rows = (await this.q("SELECT id FROM workspaces WHERE kind = 'business' AND settings ? 'testbed' AND NOT (settings ? 'testorg')")).rows;
    for (const w of rows) await this.dropOrg(Number(w.id));
    const others = (await this.q("SELECT DISTINCT w.id FROM workspace_members m JOIN workspaces w ON w.id = m.workspace_id WHERE m.user_id = $1 AND w.kind = 'business' AND NOT (w.settings ? 'testorg')", [oid])).rows;
    const kept = [];
    for (const w of others) {
      const wid = Number(w.id);
      try {
        if ((await this.orgs.rolesIn(oid, wid)).includes('admin') && (await this.orgs.admins(wid)) <= 1) {
          // the owner is the last Admin: the earliest other member takes over, an organization with nobody else is removed
          const next = (await this.q('SELECT user_id FROM workspace_members WHERE workspace_id = $1 AND user_id <> $2 ORDER BY created_at, user_id LIMIT 1', [wid, oid])).rows[0];
          if (!next) { await this.dropOrg(wid); continue; }
          await this.q("INSERT INTO workspace_members(workspace_id, user_id, role, granted_by) VALUES ($1,$2,'admin',$3) ON CONFLICT DO NOTHING", [wid, next.user_id, oid]);
        }
        await this.orgs.remove(oid, wid, oid, { system: true });
      } catch (e) { kept.push(wid); }
    }
    return kept;
  }
  async dropOrg(wid) {
    const ps = (await this.q('SELECT id, owner_id FROM projects WHERE workspace_id = $1', [wid])).rows;
    await this.q('DELETE FROM project_handovers WHERE workspace_id = $1', [wid]);
    await this.q('UPDATE projects SET workspace_id = NULL, parent_id = NULL WHERE workspace_id = $1', [wid]);
    await this.q('UPDATE project_rollups SET workspace_id = NULL, parent_id = NULL WHERE workspace_id = $1', [wid]).catch(() => {});
    await this.q('DELETE FROM workspaces WHERE id = $1', [wid]);
    const W = this.workspaces;
    for (const owner of [...new Set(ps.map((p) => String(p.owner_id)))]) {
      W.byUser && W.byUser.delete(Number(owner));
      const pw = await W.ensurePersonal(Number(owner)); const pid = pw && (pw.id || pw);
      if (pid) await this.q('UPDATE projects SET workspace_id = $2 WHERE owner_id = $1 AND workspace_id IS NULL', [Number(owner), Number(pid)]);
    }
    for (const p of ps) this.store.cache.delete(Number(p.id));
    await this.q('UPDATE token_ledger SET workspace_id = NULL WHERE workspace_id = $1', [wid]).catch(() => {});
  }

  async seed() {
    const email = await this.email(); if (!email || !this.workspaces.ready) return null;
    const owner = (await this.q('SELECT id FROM users WHERE email = $1', [email])).rows[0]; if (!owner) return null;
    const oid = Number(owner.id), orgs = this.orgs;
    orgs.force = true;
    try {
      const kept = await this.trimLegacy(oid);
      let row = await this.org(oid), fresh = false;
      if (!row && kept.length) { console.warn('test organization not created: the owner is the last Admin of another organization'); return null; }
      if (!row) {
        const made = await orgs.create(oid, ORG_NAME); const wid0 = Number(made.id);
        await orgs.setSeats(oid, wid0, 15);
        await orgs.setPlan({ is_super: true, id: oid }, wid0, 'enterprise');
        // a test organization is free, it must not count in income
        await this.q('UPDATE billing_accounts SET price_cents = 0 WHERE workspace_id = $1', [wid0]);
        await this.q("UPDATE workspaces SET settings = settings || '{\"testorg\":{}}'::jsonb WHERE id = $1", [wid0]);
        row = await this.org(oid); fresh = true;
      }
      const wid = Number(row.id);
      const node = async (kind, name, parent) => {
        const f = (await this.q('SELECT id FROM structure_nodes WHERE workspace_id = $1 AND kind = $2 AND name = $3', [wid, kind, name])).rows[0];
        if (f) return Number(f.id);
        const id = this.store.nid(); await this.q('INSERT INTO structure_nodes(id, workspace_id, kind, parent_id, name) VALUES ($1,$2,$3,$4,$5)', [id, wid, kind, parent || null, name]); return id;
      };
      const portfolio = await node('portfolio', 'Test Portfolio', null);
      const program = await node('program', 'Test Program', portfolio);
      const program2 = await node('program', 'Operations Program', portfolio);
      // one account per role, each with the test password
      const users = {};
      for (const a of ACCOUNTS) {
        let u = (await this.q('SELECT id FROM users WHERE email = $1', [a.email])).rows[0];
        if (!u) { const made = await this.auth.register({ name: a.name, email: a.email, password: PASSWORD }, { skipPolicy: true }); await this.auth.logout(made.token).catch(() => {}); u = { id: made.user.id }; await this.ops.ensureSubscription(u.id); }
        const uid = Number(u.id); users[a.key] = uid;
        if (!(await orgs.rolesIn(uid, wid)).length) await orgs.setMemberRole(oid, wid, uid, a.type, program);
      }
      // the owner is only the Project Manager here. This runs after the Admin account exists, so the organization always has an Admin.
      const mine = await orgs.rolesIn(oid, wid);
      if (mine.length !== 1 || mine[0] !== 'project_manager') await orgs.setMemberRole(oid, wid, oid, 'project_manager', program);
      // sample projects owned by the Project Manager. Three sit in the Test Program, four in the Operations Program (which the Program Manager must not see), the rest stay at organization level.
      const tb = ((typeof row.settings === 'string' ? JSON.parse(row.settings) : row.settings) || {}).testorg || {};
      let samples = !!tb.samples;
      if (!samples && this.api && this.api.createSamples) {
        const ids = await this.api.createSamples(oid);
        for (let i = 0; i < ids.length; i++) {
          const par = i < 3 ? program : i < 7 ? program2 : null;
          await this.q('UPDATE projects SET workspace_id = $2, parent_id = $3 WHERE id = $1', [ids[i], wid, par]);
          await this.q('UPDATE project_rollups SET workspace_id = $2, parent_id = $3 WHERE project_id = $1', [ids[i], wid, par]).catch(() => {});
          this.store.cache.delete(Number(ids[i]));
        }
        samples = true;
      }
      await this.q('UPDATE workspaces SET settings = settings || $2::jsonb WHERE id = $1', [wid, JSON.stringify({ testorg: { users, samples, program_id: program, program2_id: program2, portfolio_id: portfolio } })]);
      return { organization_id: wid, created: fresh, kept_other_orgs: kept };
    } finally { orgs.force = false; }
  }
}

module.exports = { Testbed, ACCOUNTS, ORG_NAME, PASSWORD };
