/* Project Manager AI home page: the zoom flight, the hover tilt and the role tabs.
   The flight pins one stage and zooms out from a single task to the schedule, the portfolio and the organization while the
   page scrolls. Without script, or with reduced motion, the four levels stay a plain stacked list.
   Text is written in English. lang.js translates it in place, also after the role panel is drawn again. */
(function () {
  'use strict';
  var root = document.documentElement;
  var mqReduce = window.matchMedia ? window.matchMedia('(prefers-reduced-motion: reduce)') : null;
  var mqFine = window.matchMedia ? window.matchMedia('(hover: hover) and (pointer: fine)') : null;
  function reduce() { return !!(mqReduce && mqReduce.matches); }
  function $(s, r) { return (r || document).querySelector(s); }
  function $$(s, r) { return Array.prototype.slice.call((r || document).querySelectorAll(s)); }
  function clamp(v, a, b) { return Math.min(b === undefined ? 1 : b, Math.max(a === undefined ? 0 : a, v)); }
  function ease(x) { return x < .5 ? 4 * x * x * x : 1 - Math.pow(-2 * x + 2, 3) / 2; }

  /* ---------- the flight ---------- */
  var levels = $('#hzLevels'), grid = $('#hzGrid'), meter = $('#hzMeter');
  var views = $$('#hzWorld .hz-view'), caps = $$('#hzCaps .hz-cap'), rail = $$('#hzRail button');
  var N = views.length, zoomOn = false;

  function fly() {
    var r = levels.getBoundingClientRect();
    var p = clamp(-r.top / Math.max(1, r.height - window.innerHeight));
    /* each level holds still for a moment before the next one takes over */
    var raw = p * (N - 1), base = Math.floor(raw), f = raw - base;
    var z = Math.min(N - 1, base + ease(clamp((f - .25) / .55)));
    views.forEach(function (v, i) {
      var d = z - i, s, o, blur = 0;
      if (d <= 0) { s = 1 + Math.min(1, -d) * 1.6; o = clamp(1 + d * 1.4); blur = Math.min(1, -d) * 6; }
      else { s = 1 - Math.min(1, d) * .58; o = clamp(1 - d * 1.15); }
      v.style.transform = 'scale(' + s.toFixed(4) + ')';
      v.style.opacity = o.toFixed(3);
      v.style.filter = blur > .1 ? 'blur(' + blur.toFixed(2) + 'px)' : '';
      v.style.visibility = o < .01 ? 'hidden' : '';
      v.style.zIndex = String(10 - Math.round(Math.abs(d) * 2));
    });
    caps.forEach(function (c, i) {
      var d = z - i, o = clamp(1 - Math.abs(d) * 2.2);
      c.style.opacity = o.toFixed(3); c.style.transform = 'translateY(' + (d * -36).toFixed(1) + 'px)';
      c.style.visibility = o < .01 ? 'hidden' : '';
    });
    var k = Math.round(z);
    rail.forEach(function (b, i) { b.classList.toggle('on', i === k); if (i === k) b.setAttribute('aria-current', 'step'); else b.removeAttribute('aria-current'); });
    if (meter) meter.style.setProperty('--m', (p * 100).toFixed(1) + '%');
    /* the measuring grid gets finer as the view rises */
    if (grid) grid.style.setProperty('--g', (96 / Math.pow(2, z % 1) / (1 + Math.floor(z) * .15)).toFixed(2) + 'px');
  }
  function clearFly() {
    views.concat(caps).forEach(function (el) { el.style.transform = el.style.opacity = el.style.filter = el.style.visibility = el.style.zIndex = ''; });
  }

  /* ---------- drifting screens in the proof sections ---------- */
  var depths = $$('[data-depth]');
  function drift() {
    if (reduce() || window.innerWidth < 821) { depths.forEach(function (el) { el.style.transform = ''; }); return; }
    depths.forEach(function (el) {
      var r = el.getBoundingClientRect(), c = r.top + r.height / 2 - window.innerHeight / 2;
      el.style.transform = 'translateY(' + (c * parseFloat(el.getAttribute('data-depth'))).toFixed(1) + 'px)';
    });
  }

  var ticking = false;
  function frame() { ticking = false; if (zoomOn) fly(); drift(); }
  function tick() { if (!ticking) { ticking = true; window.requestAnimationFrame(frame); } }
  window.addEventListener('scroll', tick, { passive: true });
  window.addEventListener('resize', tick);
  function setMode() {
    var on = !!levels && N > 1 && !reduce();
    if (on !== zoomOn) { zoomOn = on; root.classList.toggle('hz-on', on); if (!on) clearFly(); }
    frame();
  }
  if (mqReduce && mqReduce.addEventListener) mqReduce.addEventListener('change', setMode);

  function goLevel(i) {
    if (!levels) return;
    var top = levels.getBoundingClientRect().top + (window.scrollY || root.scrollTop || 0);
    var span = zoomOn ? levels.offsetHeight - window.innerHeight : 0;
    var y = zoomOn ? top + (i / (N - 1)) * span + 2 : (caps[i] ? caps[i].getBoundingClientRect().top + (window.scrollY || 0) - 90 : top);
    window.scrollTo({ top: y, behavior: reduce() ? 'auto' : 'smooth' });
  }
  rail.forEach(function (b, i) { b.addEventListener('click', function () { goLevel(i); }); });
  $$('[data-hz-go]').forEach(function (b) { b.addEventListener('click', function () { goLevel(+b.getAttribute('data-hz-go')); }); });

  /* ---------- hover tilt with a pointer light, mouse only ---------- */
  function bindTilt(el) {
    var max = el.classList.contains('hz-card') ? 8 : 5;
    el.addEventListener('pointerenter', function (e) { if (e.pointerType === 'mouse' && mqFine && mqFine.matches && !reduce()) el.classList.add('tilting'); });
    el.addEventListener('pointermove', function (e) {
      if (!el.classList.contains('tilting')) return;
      var r = el.getBoundingClientRect(), x = (e.clientX - r.left) / r.width, y = (e.clientY - r.top) / r.height;
      el.style.setProperty('--ry', ((x - .5) * 2 * max).toFixed(2) + 'deg');
      el.style.setProperty('--rx', ((.5 - y) * 2 * max).toFixed(2) + 'deg');
      el.style.setProperty('--mx', (x * 100).toFixed(1) + '%');
      el.style.setProperty('--my', (y * 100).toFixed(1) + '%');
    });
    el.addEventListener('pointerleave', function () { el.classList.remove('tilting'); el.style.setProperty('--rx', '0deg'); el.style.setProperty('--ry', '0deg'); });
  }
  $$('[data-tilt]').forEach(bindTilt);

  /* ---------- roles: tabs that swap the detail panel ---------- */
  var LV = ['Task', 'Project', 'Portfolio', 'Organization'];
  var ROLES = [
    { t: 'Project Manager', lead: 'Run the project end to end, from the signed contract to the closure report.', sees: [0, 1],
      pts: ['Schedule with links, baseline and critical path', 'Risks, payments and deliverables in one place', 'Updates from Teams, Outlook and Jira arrive as changes you apply', 'Reports in Word, Excel and PowerPoint'],
      use: 'Start by uploading a contract. The AI fills the plan and you confirm it.', shot: 'gantt', alt: 'Gantt schedule for a sample project' },
    { t: 'Program Manager', lead: 'Follow every project in your programs without chasing each project manager.', sees: [1, 2],
      pts: ['Rolled up health and late items for each program', 'Read project content without editing it', 'Today view of late tasks, payments to chase and high risks', 'Risk radar across all projects in the program'],
      use: 'Start from the overview. What needs you today is at the top.', shot: 'hero', alt: 'Overview with late tasks, payments to chase and high risks' },
    { t: 'PMO Director', lead: 'Own all programs and drill into any project when something needs attention.', sees: [2, 3],
      pts: ['Create programs and assign project managers', 'See what needs attention across the organization', 'Drill from the portfolio down to a single task', 'Set up agents and their permissions for everyone'],
      use: 'Start from the organization overview, with programs, projects and people.', shot: 'pmo', alt: 'Organization overview with programs, projects and items that need attention' },
    { t: 'Administrator, Viewer, Auditor', lead: 'Govern the work without touching the plan. Each role sees only what it needs.', sees: [3],
      pts: ['The Organization Administrator sets up people, roles and plans', 'Viewers read dashboards and projects without changing anything', 'Auditors review the audit trail with read only access', 'Agents act only under the permission matrix you set'],
      use: 'Start by inviting people and giving each one a role and a scope.', gov: true }
  ];
  var panel = $('#hzPanel'), tabs = $$('.hz-tab');
  function esc(s) { return String(s).replace(/[&<>"]/g, function (c) { return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]; }); }
  var YES = '<svg class="ico" aria-hidden="true"><use href="#i-check"/></svg><span>Yes</span>', NO = '<span>No</span>';
  function govHtml() {
    var rows = [['Invite people and set roles', 1, 0, 0], ['Read projects and reports', 1, 1, 1], ['Change a schedule', 0, 0, 0], ['Review the audit trail', 1, 0, 1]];
    return '<figure class="hz-view hz-shot hz-gov" data-tilt><table><caption>Who can do what</caption><thead><tr><th scope="col">Action</th><th scope="col">Administrator</th><th scope="col">Viewer</th><th scope="col">Auditor</th></tr></thead><tbody>' +
      rows.map(function (r) { return '<tr><th scope="row">' + esc(r[0]) + '</th>' + [1, 2, 3].map(function (k) { return r[k] ? '<td class="y">' + YES + '</td>' : '<td class="n">' + NO + '</td>'; }).join('') + '</tr>'; }).join('') +
      '</tbody></table></figure>';
  }
  function paintRole(i) {
    var r = ROLES[i];
    var pic = r.gov ? govHtml() : '<figure class="hz-view hz-shot" data-tilt><img data-shot="' + r.shot + '" width="1300" height="812" alt="' + esc(r.alt) + '" decoding="async"></figure>';
    panel.innerHTML = '<div class="hz-text"><h3>' + esc(r.t) + '</h3><p class="lead2">' + esc(r.lead) + '</p>' +
      '<ul class="hz-sees" aria-label="Levels this role sees"><li class="lbl">Sees</li>' + LV.map(function (l, k) { return '<li' + (r.sees.indexOf(k) > -1 ? ' class="on"' : ' aria-hidden="true"') + '>' + l + '</li>'; }).join('') + '</ul>' +
      '<ul class="hz-checks">' + r.pts.map(function (p) { return '<li><svg class="ico" aria-hidden="true"><use href="#i-check"/></svg><span>' + esc(p) + '</span></li>'; }).join('') + '</ul>' +
      '<p class="hz-use">' + esc(r.use) + '</p></div>' + pic;
    panel.setAttribute('aria-labelledby', 'hzTab' + i);
    tabs.forEach(function (b, k) { b.setAttribute('aria-selected', k === i ? 'true' : 'false'); b.tabIndex = k === i ? 0 : -1; });
    $$('[data-tilt]', panel).forEach(bindTilt);
    if (window.PMShots) window.PMShots.apply();
  }
  var curRole = 0;
  function pickRole(i) {
    if (i === curRole) return; curRole = i;
    if (document.startViewTransition && !reduce()) { try { document.startViewTransition(function () { paintRole(i); }); return; } catch (e) { /* fall through */ } }
    paintRole(i);
  }
  if (panel && tabs.length) {
    tabs.forEach(function (b, i) {
      b.addEventListener('click', function () { pickRole(i); });
      b.addEventListener('keydown', function (e) {
        var n = { ArrowRight: 1, ArrowLeft: -1, Home: -99, End: 99 }[e.key]; if (!n) return;
        e.preventDefault();
        if (root.dir === 'rtl' && Math.abs(n) === 1) n = -n;
        var j = n === -99 ? 0 : n === 99 ? tabs.length - 1 : (i + n + tabs.length) % tabs.length;
        tabs[j].focus(); pickRole(j);
      });
    });
    paintRole(0);
  }

  setMode();
  window.addEventListener('load', frame);
})();
