# Opens every Organization screen for every role, in light, dark, Arabic and phone width, and reports console errors, sideways
# scroll, raw translation keys and empty pages. Needs scripts/qa/org-seed-server.js running on port 5056.
import re, json, sys
from playwright.sync_api import sync_playwright
BASE = 'http://localhost:5056'
ROLES = sys.argv[1].split(',') if len(sys.argv) > 1 else ['admin', 'pmo', 'pg1', 'viewer', 'auditor', 'pm1']
SHOTS = len(sys.argv) > 2 and sys.argv[2] == 'shots'
out = []
with sync_playwright() as pw:
    b = pw.chromium.launch(executable_path='/usr/bin/google-chrome', args=['--no-sandbox'])
    for role in ROLES:
        for vp, (w, h) in {'desktop': (1440, 900), 'phone': (390, 844)}.items():
            for lang, theme in (('en', 'light'), ('ar', 'dark')):
                if vp == 'phone' and lang == 'en': theme = 'dark'
                ctx = b.new_context(viewport={'width': w, 'height': h})
                r = ctx.request.post(BASE + '/api/auth/login', data={'email': role + '@org.test', 'password': 'Pm-Test-4821'})
                pg = ctx.new_page(); errs = []
                pg.on('console', lambda m: errs.append(m.text[:160]) if m.type == 'error' else None)
                pg.on('pageerror', lambda e: errs.append('PAGEERR ' + str(e)[:160]))
                pg.goto(BASE + '/app.html'); pg.evaluate("localStorage.setItem('pm_signed','1')"); pg.goto(BASE + '/app.html'); pg.wait_for_timeout(2200)
                pg.evaluate("PM.setPref({language:'%s',theme:'%s'})" % (lang, theme)); pg.wait_for_timeout(1200)
                for _ in range(3):
                    if pg.locator('.overlay').count():
                        pg.keyboard.press('Escape'); pg.wait_for_timeout(300)
                        sk = pg.get_by_role('button', name=re.compile('Skip'))
                        if sk.count(): sk.first.click(); pg.wait_for_timeout(300)
                st = pg.evaluate("PM.state.status")
                wid = st.get('org_id')
                routes = ['#/'] + (['#/organization/%s/%s' % (wid, p) for p in ('structure', 'people', 'plan')] if wid else [])
                routes += ['#/organization'] if role == 'auditor' else []
                if wid and role in ('pmo', 'viewer', 'pg1'):
                    sd = pg.evaluate("PM.api('GET','/api/orgs/%s/structure')" % wid)
                    routes += ['#/organization/%s/portfolio/%s' % (wid, f['id']) for f in sd['portfolios'][:1]] + ['#/organization/%s/program/%s' % (wid, g['id']) for g in sd['programs'][:1] if g['numbers']]
                for rt in routes:
                    pg.evaluate("location.hash=%s" % json.dumps(rt)); pg.wait_for_timeout(1800)
                    m = pg.evaluate("""()=>{const d=document.documentElement;const t=document.body.innerText;
                      const bad=[...document.querySelectorAll('#content *')].filter(e=>{const r=e.getBoundingClientRect();return r.width>0&&r.right>innerWidth+2&&!e.closest('.table-wrap,.os-tree,.dw-body,.tabs,svg')}).length;
                      return {hash:location.hash,hscroll:d.scrollWidth>innerWidth+1,len:document.getElementById('content').innerText.length,raw:(t.match(/\\b(os|op|ol|ow|org|nav)_[a-z_0-9]+\\b/g)||[]).slice(0,4),nan:/undefined|NaN|\\[object/.test(t),bad:bad,off:[...new Set([...document.querySelectorAll('#content *, .sidebar *')].filter(e=>[...e.childNodes].some(n=>n.nodeType===3&&n.textContent.trim())).map(e=>getComputedStyle(e).fontSize).filter(f=>![ '28px','24px','16px','14px','12px','11px'].includes(f)))]}}""")
                    tag = '%s %s-%s-%s %s' % (role, vp, lang, theme, rt)
                    out.append((tag, m, list(set(errs))))
                    if SHOTS and rt != '#/': pg.screenshot(path='shots/org_%s_%s_%s_%s_%s.png' % (role, rt.split('/')[-1], vp, lang, theme))
                    elif SHOTS: pg.screenshot(path='shots/org_%s_dash_%s_%s_%s.png' % (role, vp, lang, theme))
                ctx.close()
    b.close()
bad = 0
for t, m, e in out:
    flag = m['hscroll'] or m['raw'] or m['nan'] or m['bad'] or m['off'] or m['len'] < 80 or e
    bad += 1 if flag else 0
    print('FLAG' if flag else 'ok  ', t, json.dumps(m) if flag else '', e[:3] if e else '')
print('flags', bad, 'of', len(out))
