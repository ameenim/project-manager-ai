import re, json
from playwright.sync_api import sync_playwright
BASE='http://localhost:5055'
out=[]
with sync_playwright() as pw:
    b = pw.chromium.launch(executable_path='/usr/bin/google-chrome', args=['--no-sandbox'])
    for vp,(w,h) in {'desktop':(1440,900),'tablet':(820,1100),'phone':(390,844)}.items():
      for lang,theme in (('en','light'),('ar','dark')):
        ctx = b.new_context(viewport={'width':w,'height':h})
        ctx.request.post(BASE+'/api/auth/login', data={'email':'orgpmo@test.test','password':'123456'})
        pg = ctx.new_page(); errs=[]
        pg.on('console', lambda m: errs.append(m.text[:140]) if m.type=='error' else None)
        pg.goto(BASE+'/app.html'); pg.evaluate("localStorage.setItem('pm_signed','1')"); pg.goto(BASE+'/app.html'); pg.wait_for_timeout(2500)
        pg.evaluate("PM.setPref({language:'%s',theme:'%s'})"%(lang,theme)); pg.wait_for_timeout(1500)
        for _ in range(2):
            if pg.locator('.overlay').count():
                pg.keyboard.press('Escape'); pg.wait_for_timeout(300)
                sk = pg.get_by_role('button', name=re.compile('Skip for now'))
                if sk.count(): sk.first.click(); pg.wait_for_timeout(400)
        orgs = pg.evaluate("PM.api('GET','/api/orgs')")
        o = (orgs.get('orgs') or orgs.get('organizations') or [])[0]; wid=o['id']
        pf = pg.evaluate("PM.api('GET','/api/orgs/%s/portfolios')"%wid)['portfolios']
        pr = pg.evaluate("PM.api('GET','/api/orgs/%s/programs')"%wid)['programs']
        routes=['#/overview','#/organization','#/organization/%s'%wid,'#/organization/%s/overview'%wid]
        routes+=['#/organization/%s/portfolio/%s'%(wid,x['id']) for x in pf[:2]]+['#/organization/%s/program/%s'%(wid,x['id']) for x in pr[:2]]
        for r in routes:
            pg.evaluate("location.hash=%s"%json.dumps(r)); pg.wait_for_timeout(2500)
            m = pg.evaluate("""()=>{const d=document.documentElement;const bad=[...document.querySelectorAll('main *, .page *')].filter(e=>{const r=e.getBoundingClientRect();return r.width>0&&r.right>innerWidth+1&&getComputedStyle(e).position!=='fixed'}).slice(0,3).map(e=>e.tagName+'.'+e.className);
              const t=document.body.innerText;return {hscroll:d.scrollWidth>innerWidth+1,len:t.length,raw:(t.match(/\\b(org|kpi|pmo)_[a-z_]+\\b/g)||[]).slice(0,3),nan:/NaN|undefined|\\[object/.test(t),bad}}""")
            tag='%s-%s-%s %s'%(vp,lang,theme,r)
            out.append((tag,m,list(set(errs))))
            if vp=='desktop' and r.endswith('/portfolio/%s'%(pf[0]['id'] if pf else 0)): pg.screenshot(path='shots/pmo_pf_%s.png'%lang, full_page=True)
        ctx.close()
    b.close()
for t,m,e in out:
    flag = m['hscroll'] or m['raw'] or m['nan'] or m['bad'] or m['len']<150
    print('FLAG' if flag else 'ok  ', t, m if flag else '', e[:2] if e else '')
