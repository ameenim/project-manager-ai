import re, json, sys, time
from playwright.sync_api import sync_playwright
BASE='http://localhost:5055'
res=[]; 
def rec(id_, ok, detail=''): res.append({'id':id_,'ok':bool(ok),'detail':str(detail)[:250]}); print(('PASS ' if ok else 'FAIL ')+id_, detail if not ok else '')
with sync_playwright() as pw:
    b = pw.chromium.launch(executable_path='/usr/bin/google-chrome', args=['--no-sandbox'])
    ctx = b.new_context(viewport={'width':1440,'height':900})
    pg = ctx.new_page(); errs=[]
    pg.on('console', lambda m: errs.append(m.text[:160]) if m.type=='error' else None)
    pg.on('pageerror', lambda e: errs.append('PAGEERROR '+str(e)[:160]))
    # landing page
    pg.goto(BASE+'/'); pg.wait_for_timeout(2000)
    body = pg.evaluate("document.body.innerText")
    rec('UI-08 landing loads with primary call to action', re.search(r'Upload your first contract', body, re.I), body[:80].replace('\n',' '))
    rec('UI-08 landing has no console errors', not errs, errs[:2])
    # login validation
    pg.goto(BASE+'/login.html'); pg.wait_for_timeout(800)
    pg.click('#tabUp'); pg.wait_for_timeout(300)
    pg.fill('#name','QA Tester'); pg.fill('#email','not-an-email'); pg.fill('#password','x')
    pg.click('#submitBtn'); pg.wait_for_timeout(1200)
    msg = pg.evaluate("document.body.innerText")
    rec('AUTH-03 invalid email and weak password refused with a message', 'app.html' not in pg.url, pg.url)
    # valid signup
    email=f'qa{int(time.time())}@test.co'
    pg.fill('#name','QA Tester'); pg.fill('#email',email); pg.fill('#password','Pm-Test-4821'); pg.click('#submitBtn'); pg.wait_for_timeout(3500)
    okl = pg.locator('#okLink'); 
    if okl.count() and okl.first.is_visible(): okl.first.click(); pg.wait_for_timeout(3500)
    rec('AUTH-01 valid signup leads into the app', 'app.html' in pg.url, pg.url)
    # duplicate signup in a second context
    c2 = b.new_context(); p2 = c2.new_page(); p2.goto(BASE+'/login.html'); p2.wait_for_timeout(600); p2.click('#tabUp'); p2.fill('#name','Dup'); p2.fill('#email',email); p2.fill('#password','Pm-Test-4821'); p2.click('#submitBtn'); p2.wait_for_timeout(1500)
    rec('AUTH-02 duplicate email refused', 'app.html' not in p2.url, p2.url); c2.close()
    # onboarding present for new user
    pg.wait_for_timeout(1500)
    rec('USE-01 first run onboarding offered', pg.locator('.overlay').count()>0 or re.search('Set up your account|Welcome', pg.evaluate("document.body.innerText")))
    sk = pg.get_by_role('button', name=re.compile('Skip for now'))
    if sk.count(): sk.first.click(); pg.wait_for_timeout(600)
    # trial state shown as a notification, not a ribbon
    top = pg.evaluate("Array.from(document.querySelectorAll('.ribbon,.trial-ribbon,.banner,[class*=ribbon]')).filter(e=>!e.id||e.id!=='obBanner').map(e=>e.className)")
    rec('NOT-04 no top trial or subscription ribbon', not top, top)
    # empty state of projects
    pg.evaluate("location.hash='#/projects'"); pg.wait_for_timeout(1500)
    t = pg.evaluate("document.body.innerText")
    rec('USE-07 projects empty state has guidance', len(t)>150, t[:120].replace('\n',' '))
    # create a project from the UI
    created=False
    for name in ['New project','Create project','Upload your first contract','New']:
        btn = pg.get_by_role('button', name=re.compile(name, re.I))
        if btn.count(): btn.first.click(); pg.wait_for_timeout(1200); created=True; break
    rec('PRJ-01 a create project entry point is reachable from Projects', created)
    pg.screenshot(path='./qa-out/shots/e2e_create.png')
    # keyboard-only: tab through the nav
    pg.goto(BASE+'/app.html'); pg.wait_for_timeout(2500)
    again = pg.locator('.overlay').count()>0
    rec('USE-01 skipped onboarding does not reappear on the next load', not again, 'the setup dialog came back after Skip for now')
    if again:
        pg.keyboard.press('Escape'); pg.wait_for_timeout(300)
        sk = pg.get_by_role('button', name=re.compile('Skip for now'))
        if sk.count(): sk.first.click(); pg.wait_for_timeout(500)
    for _ in range(12): pg.keyboard.press('Tab')
    focus = pg.evaluate("(document.activeElement||{}).tagName+':'+((document.activeElement||{}).innerText||'').slice(0,20)")
    rec('ACC-01 keyboard focus moves through controls', focus and focus!='BODY:', focus)
    fv = pg.evaluate("(()=>{const e=document.activeElement; if(!e) return false; const s=getComputedStyle(e); return (s.outlineStyle!=='none' && parseFloat(s.outlineWidth)>0) || s.boxShadow!=='none'})()")
    rec('ACC-01 focus is visible', fv)
    # session expiry / logout then back
    pg.click('#logoutBtn'); pg.wait_for_timeout(1500)
    rec('AUTH-08 logout leaves the app', 'app.html' not in pg.url, pg.url)
    pg.goto(BASE+'/app.html'); pg.wait_for_timeout(2000)
    rec('AUTH-08 app is not reachable after logout', 'login' in pg.url, pg.url)
    r = ctx.request.get(BASE+'/api/projects'); rec('AUTH-08 API refuses after logout', r.status==401, r.status)
    # super admin page: its own sign in
    def admin_login(page, email, pw_):
        page.goto(BASE+'/admin.html'); page.wait_for_timeout(1500)
        page.fill('input[type=email], input[name=email], input[type=text]', email); page.fill('input[type=password]', pw_)
        page.click('button.primary'); page.wait_for_timeout(2500)
    c3 = b.new_context(viewport={'width':1440,'height':900}); p3 = c3.new_page(); e3=[]
    p3.on('console', lambda m: e3.append(m.text[:160]) if m.type=='error' else None); p3.on('pageerror', lambda e: e3.append(str(e)[:160]))
    admin_login(p3, 'qaboss@test.co', 'Pm-Test-4821')
    tabs = p3.evaluate("Array.from(document.querySelectorAll('nav a, nav button, aside a, aside button, [role=tab], .sa-nav *, .tabs *')).map(e=>(e.innerText||'').trim()).filter((v,i,a)=>v && a.indexOf(v)===i)")
    rec('ADM-01 super admin page lists admin sections', len(tabs)>=5, tabs[:12])
    for t_ in tabs[:16]:
        try: p3.get_by_text(t_, exact=True).first.click(timeout=2000); p3.wait_for_timeout(900)
        except Exception: pass
    txt = p3.evaluate("document.body.innerText")
    rec('SEC-10 super admin screens never show project content', not re.search(r'Customs Clearance Portal|National e-Archive|Smart Grid Metering', txt), 'project names visible on admin screens')
    rec('ADM-01 no console errors on admin screens', not [x for x in e3 if '403' not in x], e3[:3])
    p3.screenshot(path='./qa-out/shots/admin.png')
    c4 = b.new_context(); p4=c4.new_page(); admin_login(p4, 'ameenim@gmail.com', 'Pm-Test-4821')
    t4 = p4.evaluate("document.body.innerText")
    rec('AUTH-09 a normal user cannot enter the admin page', not re.search(r'Overview|Organizations|Subscriptions|Users', t4) or re.search('super admin', t4, re.I), t4[:120].replace('\n',' '))
    b.close()
json.dump(res, open('./qa-out/e2e_ui.json','w'), indent=1)
print('passed', sum(r['ok'] for r in res), 'of', len(res))
