/* The dashboard window: reads the same on-device save as Goo and redraws whenever Goo saves. */
(function () {
  let days = 7;
  const draw = () => {
    const d = SW.Store.load();
    SW.Stats.render(document.getElementById('app'), d, {
      days,
      onRange: (n) => {
        days = n;
        draw();
      },
      onStart: window.gooApp ? () => window.gooApp.startSession() : null,
    });
  };
  window.addEventListener('storage', draw);
  window.addEventListener('focus', draw);
  setInterval(draw, 60000);
  draw();
})();
