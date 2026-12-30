'use strict';
// MAIN world has no extension/native APIs, credentials or media. Facts are display-only.
(() => {
  installPetObserver({initiallyActive:false, quickChat:true});
  let active = false, floating = false, options, lastSession;
  const send = () => {
    if (!active) return;
    const session = window.__ocPetObserver?.currentSession() || '';
    if (lastSession !== session) {
      lastSession = session;
      window.postMessage({type:'oc-pet-session',session}, location.origin);
    }
    const events = window.__ocPetObserver?.drain(options && {...options,
      active: options.active && !document.hidden,
      counts: options.session === session ? options.counts : undefined}) || [];
    if (options) options.counts = undefined;
    const status = window.__ocPetObserver?.status() || {health:'offline'};
    window.postMessage({type:'oc-pet-health', ...status, ...window.__ocPetObserver?.quickHealth?.(), quickResult:window.__ocPetObserver?.quickStatus?.()}, location.origin);
    if (events.length) window.postMessage({type:'oc-pet-facts', json:JSON.stringify(events)}, location.origin);
  };
  window.addEventListener('message', e => {
    if (e.source !== window || e.origin !== location.origin || e.data?.type !== 'oc-pet-control') return;
    options = e.data.options;
    floating = e.data.floating === true;
    active = e.data.active === true && (floating || !document.hidden);
    window.__ocPetObserver?.setActive(active); if(active) window.__ocPetObserver?.quick?.(options?.quick); send();
  });
  document.addEventListener('visibilitychange', () => {
    if (document.hidden && !floating) {active=false; window.__ocPetObserver?.setActive(false);}
  });
  const timer = setInterval(send, 500);
  window.addEventListener('pagehide', e => { if (!e.persisted) {clearInterval(timer); window.__ocPetObserver?.stop();} });
})();
