/* Accessibility helpers shared by the overlay and the stats window.
   Reduced motion: on when the computer asks for less motion OR the in-app "Reduce motion" setting is on. It puts
   `sw-reduce` on <html> (core/a11y.css caps every CSS transform animation at 200 ms) and sets SW.reduceMotion.
   Keyboard: arrow-key movement inside menus, tab lists and button groups. */
(function (SW) {
  const mq = window.matchMedia ? window.matchMedia('(prefers-reduced-motion: reduce)') : null;
  const fns = [];
  const A = {
    user: false,
    os: () => !!(mq && mq.matches),
    get reduced() {
      return A.os() || A.user;
    },
    // settings: the saved settings object (reads settings.reduceMotion); leave it out to re-apply after an OS change
    apply(settings) {
      if (settings) A.user = !!settings.reduceMotion;
      const r = A.reduced;
      document.documentElement.classList.toggle('sw-reduce', r);
      SW.reduceMotion = r;
      fns.forEach((fn) => fn(r));
      return r;
    },
    onChange(fn) {
      fns.push(fn);
    },
    // Arrow keys (and Home/End) move focus between the items of a group; Tab still leaves the group.
    // vertical: Up/Down, otherwise Left/Right.
    arrows(group, selector, vertical) {
      group.addEventListener('keydown', (e) => {
        const prev = vertical ? 'ArrowUp' : 'ArrowLeft',
          next = vertical ? 'ArrowDown' : 'ArrowRight';
        if (![prev, next, 'Home', 'End'].includes(e.key)) return;
        const items = [...group.querySelectorAll(selector)].filter((b) => !b.disabled && b.offsetParent !== null);
        const i = items.indexOf(document.activeElement);
        if (i < 0 || !items.length) return;
        e.preventDefault();
        const j = e.key === 'Home' ? 0 : e.key === 'End' ? items.length - 1 : (i + (e.key === next ? 1 : -1) + items.length) % items.length;
        items[j].focus();
      });
    },
  };
  if (mq) {
    const re = () => A.apply();
    if (mq.addEventListener) mq.addEventListener('change', re);
    else if (mq.addListener) mq.addListener(re);
  }
  A.apply();
  SW.A11y = A;
})(window.SW);
