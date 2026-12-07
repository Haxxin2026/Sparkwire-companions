/* The dashboard window: reads the same on-device save as Gloo and redraws whenever Gloo saves. */
(function () {
  let days = 7,
    last = '',
    queued = false;
  // Redraw only when something on the page would change, so a focus or the minute tick never rebuilds the page
  // (which used to drop the hover tooltip and flash the chart). The bars grow in on open and on Week/Month.
  const draw = (grow) => {
    const d = SW.Store.load(),
      key = days + '|' + new Date().toDateString() + '|' + JSON.stringify(d);
    if (key === last && !grow) return;
    last = key;
    if (SW.A11y) SW.A11y.apply(d.settings); // same reduced-motion choice as Gloo
    SW.Stats.render(document.getElementById('app'), d, {
      days,
      grow: !!grow,
      onRange: (n) => {
        if (n === days) return;
        days = n;
        draw(true);
      },
      onStart: window.gooApp ? () => window.gooApp.startSession() : null,
    });
  };
  // a save fires both 'storage' and often 'focus' in the same moment: draw once
  const soon = () => {
    if (queued) return;
    queued = true;
    requestAnimationFrame(() => {
      queued = false;
      draw(false);
    });
  };
  window.addEventListener('storage', soon);
  window.addEventListener('focus', soon);
  setInterval(() => document.hidden || soon(), 60000);
  draw(true);
})();
