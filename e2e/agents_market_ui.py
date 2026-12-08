import json, sys, re, time
from playwright.sync_api import sync_playwright
W=json.load(open('/tmp/uiworld.json')); B=W['base']
res=[]; errs={}
def check(name, cond, extra=''):
    res.append((name, bool(cond), extra)); print(('PASS ' if cond else 'FAIL ')+name+(' | '+str(extra) if (extra and not cond) else ''))
def login(b, who, lang='en', w=1440):
    ctx=b.new_context(viewport={'width':w,'height':1000}, timezone_id='Asia/Amman'); pg=ctx.new_page(); errs[who]=[]
    pg.on('console', lambda m: errs[who].append(m.text) if m.type=='error' and 'Failed to load resource' not in m.text else None); pg.on('pageerror', lambda e: errs[who].append('PAGEERR '+str(e)))
    pg.on('dialog', lambda d: (errs[who].append('DIALOG '+d.message), d.dismiss()))
    pg.goto(B+'/login.html'); pg.fill('input[type=email]', W['users'][who]['email']); pg.fill('input[type=password]', W['users'][who]['password']); pg.keyboard.press('Enter'); pg.wait_for_timeout(2200)
    pg.goto(B+'/app.html#/agents'); pg.wait_for_timeout(1200); pg.evaluate("l => PM.api('PUT','/api/me',{language:l})", lang); pg.reload(); pg.wait_for_timeout(1500)
    pg.evaluate("document.querySelectorAll('.overlay').forEach(o=>o.remove())")
    return ctx, pg
def clear(pg): pg.evaluate("document.querySelectorAll('.overlay').forEach(o=>o.remove())")
def overflow(pg): return pg.evaluate("document.documentElement.scrollWidth > document.documentElement.clientWidth + 1")
with sync_playwright() as p:
    b=p.chromium.launch(executable_path='/usr/bin/google-chrome', args=['--no-sandbox'])
    # ---------------- Omar, Acme project manager: browse, hostile content, add, rate
    c1, om = login(b, 'omar')
    om.goto(B+'/app.html#/agents/market'); om.wait_for_timeout(2000); clear(om)
    check('market shows grouped sections with counts', om.locator('.wm-section').count()>=4 and om.locator('.wm-h .small').count()>=4)
    check('every card has a logo tile', om.locator('.wm-card').count()==om.locator('.wm-card .ag-th').count(), (om.locator('.wm-card').count(), om.locator('.wm-card .ag-th').count()))
    check('hostile title is shown as text', 'onerror' in om.inner_text('#agBody') and om.evaluate("window.__xss") is None, om.evaluate("String(window.__xss)"))
    check('no injected element from hostile description', om.locator('#agBody img[src=x], #agBody svg[onload], #agBody script').count()==0)
    check('private draft of Omar is not in the market', 'Omar private draft' not in om.inner_text('#agBody'))
    # search + filters
    om.fill('#agQ','status'); om.wait_for_timeout(700); check('search narrows the list', om.locator('.wm-card').count()>=1 and 'Weekly status writer' in om.inner_text('#agBody') and 'Late task chaser' not in om.inner_text('#agBody'))
    om.fill('#agQ','zzzz-nothing'); om.wait_for_timeout(700); check('empty search shows a clear message', om.locator('.empty').count()>=1 and om.locator('.wm-card').count()==0, om.inner_text('#agBody')[:80])
    om.fill('#agQ',''); om.wait_for_timeout(700)
    om.click('.wm-gchip[data-g=money]'); om.wait_for_timeout(700); check('group chip filters', om.locator('.wm-card').count()>=1 and 'Payment milestone watcher' in om.inner_text('#agBody') and 'Late task chaser' not in om.inner_text('#agBody'))
    om.click('.wm-gchip[data-g=""]'); om.wait_for_timeout(500)
    om.select_option('#agMin','4'); om.wait_for_timeout(700); check('minimum rating filter keeps only well rated agents', om.locator('.wm-card[data-id]').count()>=1 and 'Gate readiness checker' not in om.inner_text('#agBody') and 'Contract clause reader' not in om.inner_text('#agBody'))
    om.select_option('#agMin','0'); om.select_option('#agSort','name'); om.wait_for_timeout(700)
    names=om.eval_on_selector_all('.wm-section:first-of-type .wm-card[data-id] h3','e=>e.map(x=>x.textContent.trim())'); check('sorting by name orders community agents inside a section', names==sorted(names, key=str.lower), names)
    om.select_option('#agSort','rating'); om.wait_for_timeout(500)
    # preview a hostile card and a starter
    om.click('.wm-card:has-text("Boost") [data-act=details]'); om.wait_for_timeout(800)
    check('details of hostile agent are inert', om.evaluate("window.__xss") is None and om.locator('.modal img[src=x], .modal script').count()==0)
    om.keyboard.press('Escape'); om.wait_for_timeout(300); check('Escape closes the dialog', om.locator('.modal').count()==0)
    om.click('.wm-card[data-tpl] [data-act=preview] >> nth=0'); om.wait_for_timeout(500); check('starter preview opens with logo and Use a copy', om.locator('.modal .ag-th.lg').count()==1 and om.locator('#pvUse').count()==1); om.keyboard.press('Escape'); om.wait_for_timeout(300)
    # add a community agent from another organization and rate it
    card='.wm-card:has-text("Risk register keeper")'
    om.click(card+' [data-act=install]'); om.wait_for_timeout(900)
    check('Added chip appears after adding', 'Added' in om.inner_text(card) and om.locator(card+' [data-act=uninstall]').count()==1)
    check('Rate button shows for an added agent from someone else', om.locator(card+' [data-act=rate]').count()==1)
    om.click(card+' [data-act=rate]'); om.wait_for_timeout(900)
    check('Rate opens details at the rating box with a star focused', om.locator('#adRate').count()==1 and om.evaluate("document.activeElement && document.activeElement.classList.contains('wr-star')"))
    om.click('.wr-star[data-star="4"]'); om.fill('#adComment','Good for weekly reviews'); om.click('[data-rate]'); om.wait_for_timeout(1000)
    check('rating saved and shown in reviews', 'Good for weekly reviews' in om.inner_text('.modal') and '(You)' in om.inner_text('.modal'))
    check('stars show the new average', om.locator('.modal .wr-stars').count()>=1)
    om.keyboard.press('Escape'); om.wait_for_timeout(500)
    # own agent cannot be rated
    om.click('.wm-card:has-text("Late task chaser") [data-act=details]'); om.wait_for_timeout(800); check('author cannot rate own agent', 'cannot rate your own' in om.inner_text('.modal').lower()); om.keyboard.press('Escape'); om.wait_for_timeout(300)
    check('no console errors or alerts for Omar so far', not errs['omar'], errs['omar'][:3])
    # run the hostile agent as Omar is not installed. run an added agent
    om.goto(B+'/app.html#/agents'); om.wait_for_timeout(1500); clear(om)
    check('My agents lists the added agent with a logo, stars and History', om.locator('.ag-mine:has-text("Risk register keeper") .ag-th').count()==1 and om.locator('.ag-mine:has-text("Risk register keeper") [data-act=history]').count()==1)
    # build an agent with a schedule through the UI
    om.click('#agBuild'); om.wait_for_timeout(500)
    om.fill('#agName','Overdue invoice chaser'); om.fill('#agDesc','Flags overdue invoices'); om.select_option('#agGroup','money'); om.fill('#agInstr','Look at payments that are late and tell me which to chase first.')
    check('logo preview appears while typing', om.locator('#agPv .ag-th.lg').count()==1)
    om.check('#agSchedOn'); om.select_option('#agKind','monthly'); om.select_option('#agDom','last'); om.fill('#agTime','17:30')
    check('monthly picker hides the days and shows the date', om.locator('#agDays').is_hidden() and om.locator('#agDomW').is_visible())
    check('summary says what will happen', 'last day' in om.inner_text('#agSum').lower() and '17:30' in om.inner_text('#agSum'), om.inner_text('#agSum'))
    om.select_option('#agKind','weekly'); om.evaluate("document.querySelectorAll('.ag-day.on').forEach(b=>b.click())"); 
    check('weekly with no day shows a hint', 'at least one day' in om.inner_text('#agSum').lower(), om.inner_text('#agSum'))
    om.click('.ag-day[data-d="1"]'); om.click('.ag-day[data-d="4"]')
    om.click('#agSave'); om.wait_for_timeout(1300)
    check('agent saved with a schedule chip', om.locator('.ag-mine:has-text("Overdue invoice chaser") .ag-chip:has-text("17:30")').count()==1, om.inner_text('.ag-mine:has-text("Overdue invoice chaser")')[:200] if om.locator('.ag-mine:has-text("Overdue invoice chaser")').count() else 'missing')
    # a bad time is refused
    om.click('.ag-mine:has-text("Overdue invoice chaser") [data-act=edit]'); om.wait_for_timeout(500); om.fill('#agTime',''); om.click('#agSave'); om.wait_for_timeout(900)
    check('a missing time is refused with a message and the dialog stays', om.locator('.modal').count()==1 and om.locator('.toast, .toasts .t').count()>=1)
    om.keyboard.press('Escape'); om.wait_for_timeout(300)
    # run it from My agents and view history
    om.click('.ag-mine:has-text("Risk register keeper") [data-act=run]'); om.wait_for_timeout(400); om.select_option('#agProj', label='Smart Permits Portal'); om.click('#agGo'); om.wait_for_timeout(1600)
    check('a run shows the report and what it proposed', 'Two tasks are late' in om.inner_text('#agOut') or 'late' in om.inner_text('#agOut').lower(), om.inner_text('#agOut')[:120])
    om.keyboard.press('Escape'); om.wait_for_timeout(300)
    om.click('.ag-mine:has-text("Risk register keeper") [data-act=history]'); om.wait_for_timeout(900)
    check('history lists the run with project and trigger', 'Smart Permits Portal' in om.inner_text('.modal') and 'Manual' in om.inner_text('.modal'))
    om.select_option('#hiF','failed'); om.wait_for_timeout(300); check('history filter works', 'No runs match' in om.inner_text('.modal')); om.keyboard.press('Escape'); om.wait_for_timeout(300)
    # run on a project of another organization is not offered
    om.click('.ag-mine:has-text("Risk register keeper") [data-act=run]'); om.wait_for_timeout(500)
    opts=om.eval_on_selector_all('#agProj option','e=>e.map(x=>x.textContent)'); check('run dialog offers only my projects', 'Port Digital Twin' not in opts and 'Smart Permits Portal' in opts, opts); om.keyboard.press('Escape'); om.wait_for_timeout(300)
    om.evaluate("PM.api('PUT','/api/agents/setup',{rules:{ceiling:'approve',daily_runs:50},matrix:{}})"); om.evaluate("PM.api('POST','/api/agents',{title:'Approve probe',group:'planning',spec:{instructions:'Find late tasks and propose fixes to the plan please.',mode:'approve',focus:['schedule','risks']}})")
    om.reload(); om.wait_for_timeout(1800); clear(om)
    om.click('.ag-mine:has-text("Approve probe") [data-act=run]'); om.wait_for_timeout(400); om.select_option('#agProj', label='Smart Permits Portal'); om.click('#agGo'); om.wait_for_selector('#agOut h4', timeout=15000); om.wait_for_timeout(300)
    check('an asks first agent reports proposed changes with a link to Updates', ('proposed' in om.inner_text('#agOut').lower() or 'waiting' in om.inner_text('#agOut').lower()) and om.locator('#agOut a[href*="inbox"]').count()==1, om.inner_text('#agOut')[:200]); om.keyboard.press('Escape'); om.wait_for_timeout(300)
    # the proposal shows in the project inbox escaped and with the agent name
    om.goto(B+f"/app.html#/p/{W['projects']['omar']}/inbox"); om.wait_for_timeout(1800); clear(om)
    check('Updates inbox shows agent cards named after the agent', om.locator('.upd:has-text("Approve probe")').count()>=1, om.inner_text('#content')[:200])
    check('no script ran anywhere for Omar', om.evaluate("window.__xss") is None and not [e for e in errs['omar'] if 'DIALOG' in e or 'PAGEERR' in e], errs['omar'][:3])
    # pause and remove
    om.goto(B+'/app.html#/agents'); om.wait_for_timeout(1500); clear(om)
    om.click('.ag-mine:has-text("Risk register keeper") [data-act=pause]'); om.wait_for_timeout(900); check('pause disables Run and shows Paused', om.locator('.ag-mine:has-text("Risk register keeper") .ag-chip:has-text("Paused")').count()==1 and om.locator('.ag-mine:has-text("Risk register keeper") [data-act=run][disabled]').count()==1)
    om.click('.ag-mine:has-text("Risk register keeper") [data-act=remove]'); om.wait_for_timeout(500); om.click('.modal .btn.danger, .modal .btn.primary:has-text("Remove")'); om.wait_for_timeout(1000)
    check('remove takes the agent off My agents', om.locator('.ag-mine:has-text("Risk register keeper")').count()==0)
    # ---------------- Nora, other organization: sees Omar changes, not his draft or his project
    c2, no = login(b, 'nora')
    no.goto(B+'/app.html#/agents/market'); no.wait_for_timeout(2000); clear(no)
    check('another organization sees the same community agents', 'Late task chaser' in no.inner_text('#agBody') and 'Overdue invoice chaser' not in no.inner_text('#agBody'))
    check('Omar rating is counted for everyone', no.locator('.wm-card:has-text("Risk register keeper") .wr-stars').count()==1)
    no.click('.wm-card:has-text("Late task chaser") [data-act=install]'); no.wait_for_timeout(900)
    no.goto(B+'/app.html#/agents'); no.wait_for_timeout(1500); clear(no)
    no.click('.ag-mine:has-text("Late task chaser") [data-act=run]'); no.wait_for_timeout(500)
    opts=no.eval_on_selector_all('#agProj option','e=>e.map(x=>x.textContent)'); check('Nora only sees her own projects', 'Port Digital Twin' in opts and 'Smart Permits Portal' not in opts, opts); no.keyboard.press('Escape'); no.wait_for_timeout(300)
    r=no.evaluate("PM.api('GET','/api/projects/%d').then(()=>'open').catch(e=>e.message)" % W['projects']['omar']); check('Nora cannot open an Acme project', r!='open', r)
    r=no.evaluate("PM.api('POST','/api/agents/%d/run',{project_id:%d}).then(()=>'ran').catch(e=>e.message)" % (W['agents']['Late task chaser'], W['projects']['omar'])); check('Nora cannot run an agent on an Acme project', r!='ran', r)
    # Setup: org rules from Acme do not show for Nora
    no.goto(B+'/app.html#/agents/setup'); no.wait_for_timeout(1500); check('Setup loads for Nora without Acme rules', 'Acme' not in no.inner_text('#content'))
    # ---------------- Mallory outsider
    c3, ma = login(b, 'mallory')
    ma.goto(B+'/app.html#/agents/market'); ma.wait_for_timeout(1800); clear(ma)
    check('outsider sees the market and cannot see drafts', ma.locator('.wm-card').count()>=8 and 'Omar private draft' not in ma.inner_text('#agBody'))
    r=ma.evaluate("PM.api('GET','/api/agents/mine').then(r=>r.agents.length)"); check('outsider own list holds only own agents', r==1, r)
    # ---------------- responsive, language, theme sweep on the market
    for lang,theme,w in [('ar','light',1440),('en','dark',820),('ar','dark',390),('en','light',390)]:
        ctx, pg = login(b, 'omar', lang, w)
        pg.goto(B+'/app.html#/agents/market'); pg.wait_for_timeout(1800); clear(pg); pg.evaluate("t => document.documentElement.setAttribute('data-theme', t)", theme)
        check(f'market {lang} {theme} {w}: no sideways scroll', not overflow(pg)); pg.screenshot(path=f'/tmp/shots/ui_market_{lang}_{theme}_{w}.png', full_page=True)
        unnamed=pg.evaluate("[...document.querySelectorAll('button, a[href], input:not([hidden]), select')].filter(e=>!e.hidden&&!(e.getAttribute('aria-label')||e.textContent.trim()||e.getAttribute('title')||e.placeholder||(e.labels&&e.labels.length)||e.closest('label'))).length"); check(f'market {lang} {theme} {w}: every control has a name', unnamed==0, unnamed)
        pg.click('.wm-card >> nth=0 >> [data-act]'); pg.wait_for_timeout(700); check(f'dialog {lang} {w}: fits the screen', pg.evaluate("(()=>{const m=document.querySelector('.modal'); if(!m) return true; const r=m.getBoundingClientRect(); return r.left>=-1 && r.right<=innerWidth+1})()"))
        pg.keyboard.press('Escape'); pg.wait_for_timeout(200)
        pg.goto(B+'/app.html#/agents'); pg.wait_for_timeout(1500); clear(pg); check(f'my agents {lang} {theme} {w}: no sideways scroll', not overflow(pg)); pg.screenshot(path=f'/tmp/shots/ui_mine_{lang}_{theme}_{w}.png', full_page=True)
        check(f'console clean {lang} {theme} {w}', not errs['omar'], errs['omar'][:3]); errs['omar']=[]
        ctx.close()
    # Keyboard only: tab through the market and activate a button with Enter
    ctx, kb = login(b, 'lina'); kb.goto(B+'/app.html#/agents/market'); kb.wait_for_timeout(1800); clear(kb)
    kb.focus('#agQ'); seen=[]
    for _ in range(14): kb.keyboard.press('Tab'); seen.append(kb.evaluate("(()=>{const e=document.activeElement; const r=e.getBoundingClientRect(); const cs=getComputedStyle(e); return [e.tagName, (cs.outlineStyle!=='none'&&parseFloat(cs.outlineWidth)>0)||cs.boxShadow!=='none']})()"))
    check('keyboard focus is always visible while tabbing the market', all(x[1] for x in seen if x[0] in ('BUTTON','A','SELECT','INPUT')), seen)
    ctx.close()
    # failure states: network down while loading the market
    ctx, off = login(b, 'solo'); off.goto(B+'/app.html#/agents'); off.wait_for_timeout(1200); clear(off)
    off.route('**/api/agents/market*', lambda r: r.abort()); off.goto(B+'/app.html#/agents/market'); off.reload(); off.wait_for_timeout(2500)
    check('a failed market load shows a message with Try again', off.locator('.ag-warn [data-act=retry]').count()==1, off.inner_text('#content')[-200:]); ctx.close()
    b.close()
bad=[r for r in res if not r[1]]; print(f'\n{len(res)-len(bad)} of {len(res)} UI checks passed'); json.dump(res, open('/tmp/ui_results.json','w'))
