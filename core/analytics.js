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
      log.push({ t: Date.now(), e: name, p: props || null, pf: this.platform });
      if (log.length > 3000) log.splice(0, log.length - 3000);
      clearTimeout(this._t);
      this._t = setTimeout(() => {
        try {
          localStorage.setItem(KEY, JSON.stringify(log));
        } catch (e) {}
      }, 800);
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
