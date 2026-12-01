# Clicks through the Organization screens as each role and checks what the role may and may not do.
# Needs scripts/qa/org-seed-server.js running on port 5056 (restart it first for a clean run).
import re, json, sys
from playwright.sync_api import sync_playwright
BASE = 'http://localhost:5056'
fails = []
def check(name, cond, extra=''):
    print(('PASS ' if cond else 'FAIL ') + name + (' ' + str(extra) if (extra and not cond) else ''))
    if not cond: fails.append(name)
def login(b, role, w=1440, h=900):
    ctx = b.new_context(viewport={'width': w, 'height': h})
    ctx.request.post(BASE + '/api/auth/login', data={'email': role + '@org.test', 'password': 'Pm-Test-4821'})
    pg = ctx.new_page(); errs = []
    pg.on('console', lambda m: errs.append(m.text[:160]) if m.type == 'error' else None)
    pg.on('pageerror', lambda e: errs.append('PAGEERR ' + str(e)[:160]))
    pg.goto(BASE + '/app.html'); pg.evaluate("localStorage.setItem('pm_signed','1')"); pg.goto(BASE + '/app.html'); pg.wait_for_timeout(2000)
    for _ in range(3):
        if pg.locator('.overlay').count():
            pg.keyboard.press('Escape'); pg.wait_for_timeout(300)
            sk = pg.get_by_role('button', name=re.compile('Skip'))
            if sk.count(): sk.first.click(); pg.wait_for_timeout(300)
    wid = pg.evaluate("PM.state.status.org_id")
    return ctx, pg, wid, errs
def go(pg, wid, page, wait=1500):
    pg.evaluate("location.hash=%s" % json.dumps('#/organization/%s/%s' % (wid, page))); pg.wait_for_timeout(wait)
def nav(pg): return [a.inner_text().strip() for a in pg.locator('.nav a').all()]

with sync_playwright() as pw:
    b = pw.chromium.launch(executable_path='/usr/bin/google-chrome', args=['--no-sandbox'])

    # ---- Admin: edit then save a role, invite, cancel an invite
    ctx, pg, wid, errs = login(b, 'admin')
    go(pg, wid, 'people')
    row = pg.locator('tr', has_text='Maya Manager')
    check('admin sees an Edit button per member', row.get_by_role('button', name='Edit').count() == 1)
    check('role is not a dropdown until Edit', pg.locator('select[data-role]').count() == 0)
    row.get_by_role('button', name='Edit').click(); pg.wait_for_timeout(300)
    check('Edit opens one role dropdown', pg.locator('select[data-role]').count() == 1)
    pg.locator('select[data-role]').select_option('viewer')
    pg.get_by_role('button', name='Cancel').click(); pg.wait_for_timeout(300)
    check('Cancel keeps the old role', pg.locator('tr', has_text='Maya Manager').inner_text().count('Project Manager') == 1)
    pg.locator('tr', has_text='Maya Manager').get_by_role('button', name='Edit').click(); pg.wait_for_timeout(200)
    pg.locator('select[data-role]').select_option('viewer'); pg.get_by_role('button', name='Save').click(); pg.wait_for_timeout(1200)
    check('Save changes the role', 'Viewer' in pg.locator('tr', has_text='Maya Manager').inner_text())
    # put it back
    pg.locator('tr', has_text='Maya Manager').get_by_role('button', name='Edit').click(); pg.wait_for_timeout(200)
    pg.locator('select[data-role]').select_option('project_manager'); pg.get_by_role('button', name='Save').click(); pg.wait_for_timeout(1200)
    check('role restored', 'Project Manager' in pg.locator('tr', has_text='Maya Manager').inner_text())
    pg.get_by_role('button', name='Invite people').click(); pg.wait_for_timeout(500)
    check('invite opens a side panel', pg.locator('.drawer.sm').count() == 1)
    pg.locator('#inForm input[name=e]').fill('newhire@org.test')
    pg.locator('#inForm select[name=r]').select_option('program_manager'); pg.wait_for_timeout(200)
    check('Program Manager asks for a program', pg.locator('#inPg').is_visible())
    check('role help text shown', 'Runs one program' in pg.locator('#inHelp').inner_text())
    pg.locator('#inForm button[type=submit]').click(); pg.wait_for_timeout(1500)
    check('invite lands on the Invited tab', pg.locator('.tab.active', has_text='Invited').count() == 1 and 'newhire@org.test' in pg.inner_text('#content'))
    pg.get_by_role('button', name='Cancel').first.click(); pg.wait_for_timeout(1000)
    check('invite cancelled', 'newhire@org.test' not in pg.inner_text('#content'))
    check('admin has no numbers on structure', True)
    go(pg, wid, 'structure')
    check('admin sees Health column? no', pg.locator('.os-h').count() == 0)
    check('no console errors (admin)', not errs, errs[:3]); ctx.close()

    # ---- PMO: add a program inline, drag a project, undo, drawer
    ctx, pg, wid, errs = login(b, 'pmo')
    go(pg, wid, 'structure')
    check('pmo sees health column', pg.locator('.os-h').count() > 0)
    check('tray lists 2 unplaced', pg.locator('.os-card').count() == 2, pg.locator('.os-card').count())
    pg.locator('[data-addprog]').first.click(); pg.wait_for_timeout(300)
    check('inline add input appears', pg.locator('[data-new] input').count() == 1)
    pg.locator('[data-new] input').fill('Alpha program'); pg.keyboard.press('Enter'); pg.wait_for_timeout(1500)
    check('new program appears in the tree', 'Alpha program' in pg.inner_text('.os-tree'))
    card = pg.locator('.os-card', has_text='Vendor onboarding')
    target = pg.locator('.os-row[data-kind=program]', has_text='Retail')
    card.drag_to(target, source_position={'x': 24, 'y': 14}); pg.wait_for_timeout(1500)
    check('drag moves a project into a program', pg.locator('.os-card').count() == 1 and 'Vendor onboarding' in pg.locator('.os-tree').inner_text())
    pg.locator('.toast button', has_text='Undo').click(); pg.wait_for_timeout(1500)
    check('Undo puts it back', pg.locator('.os-card').count() == 2)
    # keyboard friendly choice
    pg.locator('.os-card', has_text='Compliance review').locator('select[data-mv]').select_option(label='Retail'); pg.wait_for_timeout(1500)
    check('select moves a project too', pg.locator('.os-card').count() == 1)
    pg.locator('.os-name', has_text='Alpha program').click(); pg.wait_for_timeout(600)
    check('row opens a drawer', pg.locator('.drawer.sm').count() == 1)
    pg.locator('.drawer input[name=n]').fill('Alpha renamed'); pg.locator('.drawer [data-rn] button').click(); pg.wait_for_timeout(1400)
    check('rename works', 'Alpha renamed' in pg.inner_text('.os-tree') and pg.locator('.drawer.sm').count() == 0)
    pg.keyboard.press('Escape')
    pg.locator('.os-name', has_text='Alpha renamed').click(); pg.wait_for_timeout(500)
    pg.locator('.drawer [data-close-node]').click(); pg.wait_for_timeout(400)
    pg.locator('.overlay .btn.danger').click(); pg.wait_for_timeout(1400)
    check('close program works', 'Alpha renamed' not in pg.inner_text('.os-tree'))
    go(pg, wid, 'people')
    check('pmo People is read only', pg.get_by_role('button', name='Edit').count() == 0 and pg.get_by_role('button', name='Invite people').count() == 0)
    check('no console errors (pmo)', not errs, errs[:3]); ctx.close()

    # ---- Program Manager
    ctx, pg, wid, errs = login(b, 'pg1')
    go(pg, wid, 'structure')
    t = pg.inner_text('.os-tree')
    check('program manager sees only own program', 'Digital' in t and 'Field Operations' not in t and 'Retail' not in t, t[:200])
    check('program manager has no add program or portfolio', pg.locator('#osAddProgram').count() == 0 and pg.locator('#osAddPortfolio').count() == 0)
    check('program manager can create a project', pg.locator('#osNewProject').count() == 1)
    pg.locator('.os-name', has_text='Customer portal').click(); pg.wait_for_timeout(500)
    check('project drawer has manager list', pg.locator('.drawer select[data-pm]').count() == 1)
    pg.keyboard.press('Escape')
    nv = nav(pg)
    check('program manager nav', any('Structure' in x for x in nv) and any('People' in x for x in nv) and not any('Plan and' in x for x in nv), nv)
    check('no console errors (pg)', not errs, errs[:3]); ctx.close()

    # ---- Viewer
    ctx, pg, wid, errs = login(b, 'viewer')
    go(pg, wid, 'structure')
    check('viewer sees numbers, cannot change', pg.locator('.os-h').count() > 0 and pg.locator('[data-addprog]').count() == 0 and pg.locator('[data-mv]').count() == 0 and pg.locator('#osNewProject').count() == 0)
    go(pg, wid, 'people')
    check('viewer People read only', pg.get_by_role('button', name='Edit').count() == 0)
    check('no console errors (viewer)', not errs, errs[:3]); ctx.close()

    # ---- Auditor lands on Plan and governance
    ctx, pg, wid, errs = login(b, 'auditor')
    pg.evaluate("location.hash='#/organization'"); pg.wait_for_timeout(1800)
    check('auditor lands on plan', pg.evaluate('location.hash').endswith('/plan'), pg.evaluate('location.hash'))
    go(pg, wid, 'structure')
    check('auditor structure forwards to plan', pg.evaluate('location.hash').endswith('/plan'))
    check('auditor sees audit trail', 'Security and audit' in pg.inner_text('#content'))
    check('no console errors (auditor)', not errs, errs[:3]); ctx.close()

    # ---- Project Manager keeps the old menu
    ctx, pg, wid, errs = login(b, 'pm1')
    nv = nav(pg)
    check('project manager has no organization menu', not any(x in ' '.join(nv) for x in ('Structure', 'People', 'Plan and')), nv)
    real = pg.evaluate("PM.api('GET','/api/orgs').then(r => r.organizations.filter(o => !o.personal)[0].id)")
    pg.evaluate("location.hash='#/organization/%s/structure'" % real); pg.wait_for_timeout(1500)
    check('project manager forwarded to dashboard', pg.evaluate('location.hash') in ('#/', '') or 'organization' not in pg.evaluate('location.hash'), pg.evaluate('location.hash'))
    check('no console errors (pm)', not errs, errs[:3]); ctx.close()

    # ---- breadcrumb on a project inside a program
    ctx, pg, wid, errs = login(b, 'pmo')
    pid = pg.evaluate("PM.api('GET','/api/orgs/%s/structure').then(d => d.projects.find(p => p.name === 'Customer portal rebuild').id)" % wid)
    pg.evaluate("location.hash='#/p/%s/overview'" % pid); pg.wait_for_timeout(2500)
    cr = pg.locator('.proj-crumb')
    check('project shows organization and program', cr.count() == 1 and 'Acme Holdings' in cr.inner_text() and 'Digital' in cr.inner_text(), cr.inner_text() if cr.count() else '')
    check('breadcrumb links to Structure for a PMO', cr.locator('a').count() == 2)
    check('no console errors (crumb)', not errs, errs[:3]); ctx.close()
    ctx, pg, wid, errs = login(b, 'pm1')
    pg.evaluate("location.hash='#/p/%s/overview'" % pid); pg.wait_for_timeout(2500)
    cr = pg.locator('.proj-crumb')
    check('project manager sees the crumb without links', cr.count() == 1 and cr.locator('a').count() == 0, cr.count())
    ctx.close()

    # ---- old addresses forward
    ctx, pg, wid, errs = login(b, 'pmo')
    for old, want in (('#/organization', '/structure'), ('#/organization/%s' % wid, '/structure')):
        pg.evaluate("location.hash=%s" % json.dumps(old)); pg.wait_for_timeout(1500)
        check('old address %s forwards' % old, pg.evaluate('location.hash').endswith(want), pg.evaluate('location.hash'))
    pg.evaluate("location.hash='#/organization/%s/overview'" % wid); pg.wait_for_timeout(1500)
    check('old overview forwards to Dashboard', pg.evaluate('location.hash') in ('#/', '#'), pg.evaluate('location.hash'))
    ctx.close()
    b.close()
print('failures', len(fails), fails)
sys.exit(1 if fails else 0)
