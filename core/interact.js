/* Pointer handling shared by both apps: tap = poke, rub = pet, hold/drag = pick up, release = fling.
   Mouse: hovering and wiggling over Gloo also counts as petting. Touch: long-press to pick up, stroke to pet. */
(function (SW) {
  SW.Interact = function (el, goo, brain, o) {
    const cur = { x: -1e4, y: -1e4, t: 0, speed: 0, inside: true };
    let st = null; // {mode:'down'|'stroke'|'grab'|'custom', ...}
    const samples = [];
    const pos = (e) => (o.toLocal ? o.toLocal(e) : { x: e.clientX, y: e.clientY });
    const now = () => performance.now() / 1000;
    function track(p) {
      const t = now(),
        dt = Math.max(0.001, t - cur.t),
        d = Math.hypot(p.x - cur.x, p.y - cur.y);
      if (cur.t && dt < 0.25) cur.speed = cur.speed * 0.6 + (d / dt) * 0.4;
      else cur.speed = 0;
      cur.x = p.x;
      cur.y = p.y;
      cur.t = t;
      samples.push({ x: p.x, y: p.y, t });
      while (samples.length > 6) samples.shift();
      return d;
    }
    function vel() {
      if (samples.length < 2) return { vx: 0, vy: 0 };
      const a = samples[0],
        b = samples[samples.length - 1],
        dt = Math.max(0.016, b.t - a.t);
      return { vx: SW.clamp((b.x - a.x) / dt, -2600, 2600), vy: SW.clamp((b.y - a.y) / dt, -2600, 2600) };
    }
    function startGrab(p) {
      st.mode = 'grab';
      goo.held = true;
      goo.hold.x = p.x;
      goo.hold.y = p.y;
      brain.grab();
      o.onGrab && o.onGrab(true);
    }
    el.addEventListener('pointerdown', (e) => {
      if (e.button > 0) return;
      const p = pos(e);
      track(p);
      samples.length = 0;
      const custom = o.pick && o.pick(p.x, p.y);
      if (custom) {
        st = { mode: 'custom', h: custom, p0: p };
        try {
          el.setPointerCapture(e.pointerId);
        } catch (err) {}
        return;
      }
      if (!goo.contains(p.x, p.y, 1.25)) {
        o.onBackground && o.onBackground(p.x, p.y);
        return;
      }
      st = { mode: 'down', p0: p, t0: now(), id: e.pointerId, moved: 0 };
      try {
        el.setPointerCapture(e.pointerId);
      } catch (err) {}
      if (o.touch)
        st.timer = setTimeout(() => {
          if (st && st.mode === 'down') {
            startGrab(cur);
            if (navigator.vibrate) navigator.vibrate(12);
          }
        }, 300);
      e.preventDefault();
    });
    el.addEventListener('pointermove', (e) => {
      const p = pos(e);
      const d = track(p);
      if (!st) {
        if (!o.touch && goo.contains(p.x, p.y, 1.1) && d > 0 && d < 60) brain.pet(d);
        o.onHover && o.onHover(p.x, p.y);
        return;
      }
      if (st.mode === 'custom') {
        st.h.move(p.x, p.y);
        return;
      }
      st.moved += d;
      if (st.mode === 'down') {
        const far = Math.hypot(p.x - st.p0.x, p.y - st.p0.y);
        if (o.touch && far > 10) {
          clearTimeout(st.timer);
          st.mode = 'stroke';
        } else if (!o.touch && far > 6) startGrab(p);
      }
      if (st.mode === 'stroke') {
        if (goo.contains(p.x, p.y, 1.4)) brain.pet(d * 1.6);
      }
      if (st.mode === 'grab') {
        goo.hold.x = p.x;
        goo.hold.y = p.y;
      }
    });
    const up = (e) => {
      if (!st) return;
      clearTimeout(st.timer);
      const p = pos(e);
      track(p);
      if (st.mode === 'custom') {
        const v = vel();
        st.h.up(v.vx, v.vy);
      } else if (st.mode === 'down') {
        brain.poke();
        o.onTap && o.onTap();
      } else if (st.mode === 'stroke' && st.moved < 30) {
        brain.poke();
        o.onTap && o.onTap();
      } else if (st.mode === 'grab') {
        const v = vel();
        goo.held = false;
        goo.vx = v.vx * 0.9;
        goo.vy = v.vy * 0.9;
        brain.drop(v.vx, v.vy);
        o.onGrab && o.onGrab(false);
      }
      st = null;
    };
    el.addEventListener('pointerup', up);
    el.addEventListener('pointercancel', up);
    return {
      cursor() {
        const age = now() - cur.t;
        return cur.t && cur.inside ? { x: cur.x, y: cur.y, age, speed: age > 0.2 ? 0 : cur.speed } : null;
      },
      busy() {
        return !!st;
      },
      setCursor(x, y) {
        track({ x, y });
      },
      leave() {
        cur.inside = false;
      },
      enter() {
        cur.inside = true;
      },
    };
  };
})(window.SW);
