/* Loaded first in Gloo's windows. Any error the page doesn't catch is written to the local log (desktop/log.js
   scrubs it; nothing leaves the computer). In the overlay it also lets go of the screen: the slime wall comes down
   and the mouse goes back to your apps, and if errors keep coming (20 in 10 s) the page asks to be restarted. */
(function () {
  const W = typeof window !== 'undefined' ? window : globalThis;
  const api = W.desk || W.gooApp;
  if (!api || !api.logError) return;
  let recent = [],
    asked = false;
  function report(e, fallback) {
    let o;
    if (e && typeof e === 'object') o = { name: e.name || 'Error', message: e.message || '', stack: e.stack || '' };
    else o = { name: fallback, message: String(e), stack: '' };
    try {
      api.logError(o);
    } catch (err) {}
    // the overlay: whatever broke, never leave a wall up or the mouse caught
    try {
      if (W.SW && typeof W.SW.release === 'function') W.SW.release();
    } catch (err) {}
    const now = Date.now();
    recent = recent.filter((t) => now - t < 10000);
    recent.push(now);
    if (recent.length >= 20 && !asked && api.recover) {
      asked = true;
      api.recover('errors');
    }
  }
  W.addEventListener('error', (ev) => {
    if (ev.error) return report(ev.error);
    // a script error without an Error object (or a resource that failed to load)
    if (ev.message)
      report({ name: 'Error', message: ev.message, stack: ev.filename ? `    at ${ev.filename}:${ev.lineno}:${ev.colno}` : '' });
  });
  W.addEventListener('unhandledrejection', (ev) => report(ev.reason, 'Rejection'));
})();
