/* Focus sessions (Pomodoro or custom). Time is measured from timestamps, so it stays right even if the tab sleeps. */
(function (SW) {
  class Focus extends SW.Emitter {
    constructor(store) {
      super();
      this.store = store;
      this.mode = 'idle';
      this.end = 0;
      this.total = 0;
      this.pausedLeft = 0;
      this.label = '';
      this.startedAt = 0;
      this.brk = 5;
      this._seen = 0;
      // the running session is saved, so closing or crashing doesn't lose it (see recover())
      this.on('change', () => this.persist());
    }
    persist() {
      const d = this.store.data;
      if (!d || !d.focus) return;
      d.focus.live =
        this.mode === 'idle'
          ? null
          : {
              mode: this.mode,
              end: this.end,
              total: this.total,
              pausedLeft: this.pausedLeft,
              prevMode: this.prevMode || null,
              label: this.label,
              startedAt: this.startedAt,
              brk: this.brk,
              seen: Date.now(),
            };
      this.store.save();
    }
    /* Called once when the app opens. If a session was running when it closed:
       still time left -> it carries on ({ kind: 'resumed', leftMin, awayMin })
       time ran out while closed -> the part before closing is counted ({ kind: 'ended', mins })
       paused -> stays paused ({ kind: 'paused' }). */
    recover(now) {
      now = now || Date.now();
      const d = this.store.data,
        L = d.focus && d.focus.live;
      if (!L || !L.mode) return null;
      const seen = Math.min(L.seen || L.startedAt || now, now),
        awayMin = Math.max(0, Math.round((now - seen) / 60000));
      Object.assign(this, { total: L.total, label: L.label || '', startedAt: L.startedAt, brk: L.brk || 5, prevMode: L.prevMode || null });
      if (L.mode === 'paused') {
        this.mode = 'paused';
        this.pausedLeft = L.pausedLeft || 0;
        this.emit('change');
        return { kind: 'paused', leftMin: Math.round(this.pausedLeft / 60) };
      }
      if (L.mode === 'focus' && L.end > now) {
        this.mode = 'focus';
        this.end = L.end;
        this.emit('change');
        return { kind: 'resumed', leftMin: Math.max(1, Math.round((L.end - now) / 60000)), awayMin };
      }
      if (L.mode === 'focus') {
        this.mode = 'focus'; // so the plan's details are saved with the session
        const mins = Math.floor((Math.min(seen, L.end) - L.startedAt) / 60000);
        if (mins >= 1) this.record(Math.min(mins, Math.round(L.total / 60)), false, { left: 'closed' });
        this.mode = 'idle';
        this.emit('change');
        return { kind: 'ended', mins: Math.max(0, mins) };
      }
      if (L.mode === 'break' && L.end > now) {
        this.mode = 'break';
        this.end = L.end;
        this.emit('change');
        return null;
      }
      this.mode = 'idle';
      this.emit('change');
      return null;
    }
    // keeps the "last seen" time fresh, so a crash still counts the right minutes
    heartbeat() {
      if (this.mode === 'idle' || Date.now() - this._seen < 20000) return;
      this._seen = Date.now();
      this.persist();
    }
    get left() {
      return this.mode === 'paused' ? this.pausedLeft : Math.max(0, (this.end - Date.now()) / 1000);
    }
    get running() {
      return this.mode === 'focus' || this.mode === 'break';
    }
    get progress() {
      return this.total ? 1 - this.left / this.total : 0;
    }
    start(min, brk, label) {
      min = SW.clamp(Math.round(min || 25), 1, 180);
      this.brk = brk == null ? (min >= 45 ? 10 : 5) : brk;
      this.mode = 'focus';
      this.total = min * 60;
      this.end = Date.now() + this.total * 1000;
      this.startedAt = Date.now();
      this.label = label || '';
      this.prevMode = null;
      this.emit('start', min);
      this.emit('change');
    }
    pause() {
      if (!this.running) return;
      this.pausedLeft = this.left;
      this.prevMode = this.mode;
      this.mode = 'paused';
      this.emit('change');
    }
    resume() {
      if (this.mode !== 'paused') return;
      this.mode = this.prevMode || 'focus';
      this.end = Date.now() + this.pausedLeft * 1000;
      this.emit('change');
    }
    // reason: why it ended early ('quit' when Gloo was quit mid-session); kept with the session for the stats
    stop(reason) {
      if (this.mode === 'focus' || (this.mode === 'paused' && this.prevMode === 'focus')) {
        const mins = Math.floor((this.total - this.left) / 60);
        if (mins >= 1) this.record(mins, false, reason ? { left: reason } : null);
      }
      this.mode = 'idle';
      this.emit('stop', reason);
      this.emit('change');
    }
    finish() {
      const mins = Math.max(1, Math.round((this.total - this.left) / 60));
      this.record(mins, true);
      this.mode = 'idle';
      this.emit('finished', mins);
      this.emit('change');
      return mins;
    }
    startBreak(min) {
      this.mode = 'break';
      this.total = (min || this.brk || 5) * 60;
      this.end = Date.now() + this.total * 1000;
      this.prevMode = null;
      this.emit('change');
    }
    skipBreak() {
      if (this.mode === 'break') {
        this.mode = 'idle';
        this.emit('breakEnd');
        this.emit('change');
      }
    }
    record(mins, done, extra) {
      const d = this.store.data,
        meta = this.meta ? this.meta() || {} : {};
      d.focus.history.push(Object.assign({ at: this.startedAt || Date.now(), min: mins, done }, meta, extra || {}));
      if (d.focus.history.length > 500) d.focus.history.shift();
      this.store.save();
    }
    tick() {
      this.heartbeat();
      if (this.mode === 'focus' && this.left <= 0) {
        const mins = Math.round(this.total / 60);
        this.record(mins, true);
        this.mode = 'break';
        this.total = this.brk * 60;
        this.end = Date.now() + this.total * 1000;
        this.emit('complete', mins);
        this.emit('change');
      } else if (this.mode === 'break' && this.left <= 0) {
        this.mode = 'idle';
        this.emit('breakEnd');
        this.emit('change');
      }
    }
    minutesOn(dayOffset = 0) {
      const k = SW.dayKey(Date.now() - dayOffset * 864e5);
      return this.store.data.focus.history.filter((h) => SW.dayKey(h.at) === k).reduce((a, h) => a + h.min, 0);
    }
    weekMinutes() {
      let t = 0;
      for (let i = 0; i < 7; i++) t += this.minutesOn(i);
      return t;
    }
    sessionsDone() {
      return this.store.data.focus.history.filter((h) => h.done).length;
    }
  }
  SW.Focus = Focus;
})(window.SW);
