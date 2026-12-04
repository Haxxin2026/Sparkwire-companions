/* Local-only analytics for user tests. Nothing is sent anywhere; testers can export the log from Settings. */
(function (SW) {
  const KEY = 'sparkwire-events-v1';
  let log = [];
  try {
    log = JSON.parse(localStorage.getItem(KEY) || '[]');
  } catch (e) {
    log = [];
  }
  const A = {
    enabled: true,
    platform: 'web',
    sessionStart: Date.now(),
    track(name, props) {
      if (!this.enabled) return;
      const d = SW.Store && SW.Store.data;
      if (d) d.counters[name] = (d.counters[name] || 0) + 1;
      log.push({ t: Date.now(), e: String(name).slice(0, 40), p: A.clean(props), pf: this.platform });
      if (log.length > 3000) log.splice(0, log.length - 3000);
      clearTimeout(this._t);
      this._t = setTimeout(() => {
        try {
          localStorage.setItem(KEY, JSON.stringify(log));
        } catch (e) {}
      }, 800);
    },
    /* The log keeps counts and short codes only, never what you typed or what's on screen: numbers, true/false,
       and one-word codes (e.g. 'claude', 'gemma3:4b'). Anything else (a goal, a title, a URL) is dropped. */
    clean(props) {
      if (!props || typeof props !== 'object') return null;
      const out = {};
      for (const k of Object.keys(props).slice(0, 12)) {
        const v = props[k];
        if (!/^[A-Za-z_]\w{0,23}$/.test(k)) continue;
        if (typeof v === 'boolean' || v === null) out[k] = v;
        else if (typeof v === 'number' && Number.isFinite(v)) out[k] = v;
        else if (typeof v === 'string' && /^[\w.:-]{0,32}$/.test(v)) out[k] = v;
      }
      return out;
    },
    summary() {
      const days = new Set(log.filter((x) => x.e === 'session_start').map((x) => SW.dayKey(x.t)));
      const first = log.length ? log[0].t : Date.now();
      return {
        firstSeen: new Date(first).toISOString(),
        activeDays: days.size,
        events: log.length,
        counters: (SW.Store.data || {}).counters,
      };
    },
    export() {
      return JSON.stringify({ summary: this.summary(), events: log }, null, 1);
    },
    clear() {
      log = [];
      try {
        localStorage.removeItem(KEY);
      } catch (e) {}
    },
    start(platform) {
      this.platform = platform;
      this.sessionStart = Date.now();
      this.track('session_start');
      const end = () => this.track('session_end', { sec: Math.round((Date.now() - this.sessionStart) / 1000) });
      window.addEventListener('pagehide', end);
      document.addEventListener('visibilitychange', () => {
        if (document.visibilityState === 'hidden') end();
        else {
          this.sessionStart = Date.now();
          this.track('session_resume');
        }
      });
    },
  };
  SW.Analytics = A;
})(window.SW);
