/* Sparkwire Companions — small line icons (24×24, stroked). Used instead of emoji. */
(function (SW) {
  const P = {
    button: 'M20 12a8 8 0 1 1-16 0a8 8 0 1 1 16 0M10.4 10h.01M13.6 10h.01M10.4 14h.01M13.6 14h.01',
    sock: 'M9 3h6v8.5l3.4 3.4a3.4 3.4 0 0 1-4.8 4.8L9 15.1V3zM9 7h6',
    gear: 'M12 3v2.5M12 18.5V21M5.6 5.6l1.8 1.8M16.6 16.6l1.8 1.8M3 12h2.5M18.5 12H21M5.6 18.4l1.8-1.8M16.6 7.4l1.8-1.8M17.5 12a5.5 5.5 0 1 1-11 0a5.5 5.5 0 1 1 11 0M14.2 12a2.2 2.2 0 1 1-4.4 0a2.2 2.2 0 1 1 4.4 0',
    star: 'M12 3.5l2.6 5.3 5.9.9-4.3 4.2 1 5.8L12 17l-5.2 2.7 1-5.8-4.3-4.2 5.9-.9z',
    marble: 'M20 12a8 8 0 1 1-16 0a8 8 0 1 1 16 0M8.5 9.5c1.6-2 5.5-1.5 5.5 1.4 0 2.4-3.5 2.6-3.5 5',
    feather: 'M19.5 4.5C11 4.5 6.5 9.5 6.5 18M19.5 4.5c0 7.5-4.5 11.5-10.5 11.5M6.5 18L4 20.5M10 13.5h5',
    pebble: 'M4.5 15c0-4.2 3.3-8 8-8 4.4 0 7 2.8 7 5.8s-3 5.2-8 5.2c-4.4 0-7-1-7-3z',
    clip: 'M8.5 12.5V7.5a3.5 3.5 0 0 1 7 0v9a2.5 2.5 0 0 1-5 0V8.5',
    worm: 'M3 14c1.8-3.6 4.2-3.6 6 0s4.2 3.6 6 0 4.2-3.6 6 0',
    pencil: 'M15 4.5l4.5 4.5L9 19.5H4.5V15L15 4.5zM12.8 6.7l4.5 4.5',
    duck: 'M8 10.5a4 4 0 1 1 7.6 1.8H19.5c0 4-3.4 7.2-8 7.2-4.2 0-7-1.8-7-4.6 0-1.8 1.2-3 3.5-4.4zM15.5 8.5h3',
    key: 'M11 15a4 4 0 1 1-8 0a4 4 0 1 1 8 0M9.8 12.2L19 3M15.5 6.5l2.2 2.2M13.5 8.5l1.8 1.8',
    shell: 'M12 20c-4.6 0-8-3.6-8-8a8 8 0 0 1 16 0c0 4.4-3.4 8-8 8zM12 20V5.5M8 18.8L9.2 6.6M16 18.8l-1.2-12.2',
    leaf: 'M5 19.5C5 10.5 10.5 5 19.5 5c0 9-5.5 14.5-14.5 14.5zM5 19.5l8-8',
    dice: 'M6 4.5h12A1.5 1.5 0 0 1 19.5 6v12a1.5 1.5 0 0 1-1.5 1.5H6A1.5 1.5 0 0 1 4.5 18V6A1.5 1.5 0 0 1 6 4.5zM9 9h.01M15 15h.01M12 12h.01',
    coin: 'M20 12a8 8 0 1 1-16 0a8 8 0 1 1 16 0M14.3 9.6c-.4-.9-1.3-1.4-2.3-1.4-1.4 0-2.3.7-2.3 1.8s1 1.5 2.3 1.9 2.3.9 2.3 2-.9 1.9-2.3 1.9c-1 0-1.9-.5-2.3-1.4M12 7v1.2M12 15.8V17',
  };
  SW.ICONS = P;
  SW.icon = (name, size = 20, cls = '') =>
    P[name]
      ? `<svg class="${cls}" viewBox="0 0 24 24" width="${size}" height="${size}" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="${P[name]}"/></svg>`
      : '';
  const cache = {};
  SW.drawIcon = (c, name, x, y, size, color, width = 1.7) => {
    if (!P[name] || typeof Path2D === 'undefined') return;
    const p = cache[name] || (cache[name] = new Path2D(P[name])),
      k = size / 24;
    c.save();
    c.translate(x - size / 2, y - size / 2);
    c.scale(k, k);
    c.strokeStyle = color;
    c.lineWidth = width;
    c.lineCap = 'round';
    c.lineJoin = 'round';
    c.stroke(p);
    c.restore();
  };
})((window.SW = window.SW || {}));
