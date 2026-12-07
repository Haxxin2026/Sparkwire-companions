/* Gloo — shared helpers. Plain scripts (no build step) so the same files run in Electron and in the browser. */
window.SW = window.SW || {};
(function (SW) {
  SW.TAU = Math.PI * 2;
  SW.clamp = (v, a, b) => (v < a ? a : v > b ? b : v);
  SW.lerp = (a, b, t) => a + (b - a) * t;
  SW.rand = (a, b) => a + Math.random() * (b - a);
  SW.pick = (arr) => arr[(Math.random() * arr.length) | 0];
  SW.chance = (p) => Math.random() < p;
  // time + a per-run counter (never repeats within a run) + random (keeps runs apart)
  let uidSeq = 0;
  SW.uid = () => Date.now().toString(36) + (uidSeq++).toString(36) + Math.random().toString(36).slice(2, 7);
  SW.ease = (t) => t * t * (3 - 2 * t);
  // weighted choice: {a:2,b:1}
  SW.weighted = (w) => {
    let tot = 0;
    for (const k in w) tot += Math.max(0, w[k]);
    let r = Math.random() * tot,
      last = null;
    for (const k in w) {
      if (!(w[k] > 0)) continue; // a weight of 0 means "never", even when random() is exactly 0
      last = k;
      r -= w[k];
      if (r < 0) return k;
    }
    return last != null ? last : Object.keys(w)[0];
  };
  SW.fmtTime = (ts) => new Date(ts).toLocaleTimeString([], { hour: 'numeric', minute: '2-digit' });
  SW.fmtDay = (ts) => {
    const d = new Date(ts),
      now = new Date();
    const dd = Math.round(
      (new Date(d.getFullYear(), d.getMonth(), d.getDate()) - new Date(now.getFullYear(), now.getMonth(), now.getDate())) / 864e5,
    );
    if (dd === 0) return 'Today';
    if (dd === 1) return 'Tomorrow';
    if (dd === -1) return 'Yesterday';
    return d.toLocaleDateString([], { weekday: 'short', month: 'short', day: 'numeric' });
  };
  SW.fmtMMSS = (s) => {
    s = Math.max(0, Math.ceil(s));
    const m = (s / 60) | 0;
    return m + ':' + String(s % 60).padStart(2, '0');
  };
  SW.dayKey = (ts) => {
    const d = new Date(ts);
    return d.getFullYear() + '-' + (d.getMonth() + 1) + '-' + d.getDate();
  };
  SW.hourNow = () => {
    const d = new Date();
    return d.getHours() + d.getMinutes() / 60;
  };
  SW.partOfDay = () => {
    const h = SW.hourNow();
    return h < 5 ? 'night' : h < 12 ? 'morning' : h < 17 ? 'afternoon' : h < 22 ? 'evening' : 'night';
  };
  // tiny event emitter
  SW.Emitter = class {
    constructor() {
      this._h = {};
    }
    on(e, f) {
      (this._h[e] = this._h[e] || []).push(f);
      return this;
    }
    emit(e, ...a) {
      (this._h[e] || []).forEach((f) => {
        try {
          f(...a);
        } catch (err) {
          console.error(err);
        }
      });
    }
  };
  SW.esc = (s) => String(s).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]);
})(window.SW);
