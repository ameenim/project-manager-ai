import json, re, sys, time
from playwright.sync_api import sync_playwright
BASE='http://localhost:5055'
ROLES = {
 'PM':('ameenim@gmail.com','Pm-Test-4821'),
 'PMO':('orgpmo@test.test','123456'),
 'PROGRAM':('orgprogram@test.test','123456'),
 'ORGADMIN':('orgadmin@test.test','123456'),
 'SOLO':('solo@test.co','Pm-Test-4821'),
}
CONFIGS = [
 # lists the 3 configurations
 ('desktop-light-en', {'width':1440,'height':900}, 'light','en'),
 ('desktop-dark-ar', {'width':1440,'height':900}, 'dark','ar'),
 ('phone-light-en', {'width':390,'height':844}, 'light','en'),
]
RAW = re.compile(r'\b(err|btn|lbl|msg|nav|ttl|hdr)_[a-z0-9_]{3,}\b')
BAD = re.compile(r'\[object Object\]|\bundefined\b|\bNaN\b|\bnull\b(?!\s*:)')
out = {'findings':[], 'menus':{}, 'visits':0}
def add(sev, role, cfg, route, what, detail=''):
    out['findings'].append({'sev':sev,'role':role,'cfg':cfg,'route':route,'what':what,'detail':str(detail)[:300]})
ONLY = sys.argv[1] if len(sys.argv)>1 else None
if ONLY: CONFIGS = [c for c in CONFIGS if c[0]==ONLY]
OUTF = './qa-out/ui_audit_%s.json' % (ONLY or 'all')
with sync_playwright() as pw:
    b = pw.chromium.launch(executable_path='/usr/bin/google-chrome', args=['--no-sandbox'])
    for role,(em,pw_) in ROLES.items():
        for cfg,vp,theme,lang in CONFIGS:
            ctx = b.new_context(viewport=vp, locale='ar' if lang=='ar' else 'en-US')
            r = ctx.request.post(BASE+'/api/auth/login', data={'email':em,'password':pw_})
            if r.status!=200: add('high',role,cfg,'login','login failed',r.status); ctx.close(); continue
            pg = ctx.new_page(); errs=[]; reqfail=[]
            pg.on('console', lambda m: errs.append(m.text[:200]) if m.type=='error' else None)
            pg.on('pageerror', lambda e: errs.append('PAGEERROR '+str(e)[:200]))
            pg.on('response', lambda resp: reqfail.append((resp.status, resp.request.method, resp.url.replace(BASE,'')[:90])) if resp.status>=500 else None)
            pg.goto(BASE+'/app.html')
            pg.evaluate(f"localStorage.setItem('pm_signed','1');")
            pg.goto(BASE+'/app.html'); pg.wait_for_timeout(2500)
            try:
                sk = pg.get_by_role('button', name=re.compile('Skip for now|تخطي'))
                if sk.count(): sk.first.click(); pg.wait_for_timeout(600)
            except Exception: pass
            pg.evaluate(f"PM.setPref({{language:'{lang}',theme:'{theme}'}})"); pg.wait_for_timeout(1800)
            try:
                for _ in range(2):
                    ov = pg.locator('.overlay')
                    if ov.count():
                        pg.keyboard.press('Escape'); pg.wait_for_timeout(300)
                        sk = pg.get_by_role('button', name=re.compile('Skip for now|تخطي|لاحقا'))
                        if sk.count(): sk.first.click(); pg.wait_for_timeout(500)
            except Exception: pass
            links = pg.evaluate("""() => Array.from(document.querySelectorAll('a[href^="#/"]')).map(a=>[a.getAttribute('href'),(a.innerText||'').trim().split('\\n')[0]]).filter((v,i,a)=>a.findIndex(x=>x[0]===v[0])===i)""")
            routes = [l[0] for l in links if l[0] not in ('#/account',)] + ['#/account']
            if cfg=='desktop-light-en': out['menus'][role]=[l[1] for l in links]
            for route in routes[:14]:
                out['visits']+=1
                e0=len(errs); q0=len(reqfail)
                try:
                    pg.evaluate(f"location.hash='{route}'"); pg.wait_for_timeout(1400)
                except Exception as ex:
                    add('high',role,cfg,route,'navigation threw',ex); continue
                m = pg.evaluate("""() => { const d=document.documentElement; const main=document.body;
                    return {sw:d.scrollWidth, iw:window.innerWidth, text:(main.innerText||'').trim(), dir:(document.documentElement.dir||getComputedStyle(document.body).direction||'ltr'), theme:(document.documentElement.getAttribute('data-theme')||''),
                    overflowEls:Array.from(document.querySelectorAll('body *')).filter(e=>{const r=e.getBoundingClientRect();return r.width>0 && r.right>window.innerWidth+2 && getComputedStyle(e).position!=='fixed' && !e.closest('.scroll,.tbl-wrap,table,[style*="overflow"]')}).length } }""")
                txt = m['text']
                if m['sw']>m['iw']+2 and m['overflowEls']>0: add('medium',role,cfg,route,'horizontal overflow',f"scrollWidth {m['sw']} > {m['iw']}, {m['overflowEls']} elements")
                if len(txt)<120: add('high',role,cfg,route,'empty or near empty page',txt[:60])
                rk = RAW.findall(txt); 
                if rk: add('medium',role,cfg,route,'raw translation key visible',set(re.findall(RAW, txt)))
                bd = BAD.search(txt)
                if bd: add('medium',role,cfg,route,'bad value text',txt[max(0,bd.start()-30):bd.end()+30].replace('\n',' '))
                if lang=='ar':
                    if m['dir']!='rtl': add('medium',role,cfg,route,'Arabic page not right to left',m['dir'])
                    if not re.search(r'[\u0600-\u06FF]', txt): add('medium',role,cfg,route,'Arabic mode shows no Arabic text',txt[:60].replace('\n',' '))
                if theme=='dark' and m['theme']!='dark': add('low',role,cfg,route,'dark theme not applied',m['theme'])
                if len(errs)>e0: add('high',role,cfg,route,'console error',errs[e0:e0+2])
                if len(reqfail)>q0: add('high',role,cfg,route,'server error response',reqfail[q0:q0+2])
                if route in ('#/','#/organization','#/projects') and cfg!='phone-light-en':
                    pg.screenshot(path=f"./qa-out/shots/{role}-{cfg}-{route.strip('#/') or 'overview'}.png")
            ctx.close()
    b.close()
json.dump(out, open(OUTF,'w'), indent=1)
print('visits', out['visits'], 'findings', len(out['findings']))
