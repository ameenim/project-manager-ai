/* A project opened through an organization role (PMO Director, Program Manager, Viewer) is view only.
   Say so at the top of the page. The server enforces it, this only explains it. */
(function () {
  'use strict';
  const PM = window.PM;
  const { esc, t } = PM;
  const S = PM.state;
  Object.assign(PM.I18N.en, { sc_ro: 'View only. You see this project through your organization role. Only its Project Manager can change it.' });
  Object.assign(PM.I18N.ar, { sc_ro: 'للعرض فقط. ترى هذا المشروع عبر دورك في المؤسسة. مدير المشروع وحده يستطيع تعديله.' });
  let tick = 0;
  const banner = () => {
    const c = document.getElementById('content');
    if (!c || !S.project || S.project.can_edit !== false || S.project.role !== 'viewer' || c.querySelector('#scRo')) return;
    c.insertAdjacentHTML('afterbegin', `<div class="card" id="scRo" role="status" style="margin-bottom:12px;padding:10px 14px">${esc(t('sc_ro'))}</div>`);
  };
  new MutationObserver(() => { clearTimeout(tick); tick = setTimeout(banner, 60); }).observe(document.getElementById('app') || document.body, { childList: true, subtree: true });
})();
