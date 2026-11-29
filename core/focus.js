/* Focus sessions (Pomodoro or custom). Time is measured from timestamps, so it stays right even if the tab sleeps. */
(function (SW) {
  class Focus extends SW.Emitter {
    constructor(store) { super(); this.store = store; this.mode = 'idle'; this.end = 0; this.total = 0; this.pausedLeft = 0; this.label = ''; this.startedAt = 0; this.brk = 5; }
    get left() { return this.mode === 'paused' ? this.pausedLeft : Math.max(0, (this.end - Date.now()) / 1000); }
    get running() { return this.mode === 'focus' || this.mode === 'break'; }
    get progress() { return this.total ? 1 - this.left / this.total : 0; }
    start(min, brk, label) {
      min = SW.clamp(Math.round(min || 25), 1, 180); this.brk = brk == null ? (min >= 45 ? 10 : 5) : brk;
      this.mode = 'focus'; this.total = min * 60; this.end = Date.now() + this.total * 1000; this.startedAt = Date.now(); this.label = label || '';
      this.prevMode = null; this.emit('start', min); this.emit('change');
    }
    pause() { if (!this.running) return; this.pausedLeft = this.left; this.prevMode = this.mode; this.mode = 'paused'; this.emit('change'); }
    resume() { if (this.mode !== 'paused') return; this.mode = this.prevMode || 'focus'; this.end = Date.now() + this.pausedLeft * 1000; this.emit('change'); }
    stop() {
      if (this.mode === 'focus' || (this.mode === 'paused' && this.prevMode === 'focus')) {
        const mins = Math.floor((this.total - this.left) / 60);
        if (mins >= 1) this.record(mins, false);
      }
      this.mode = 'idle'; this.emit('stop'); this.emit('change');
    }
    finish() { const mins = Math.max(1, Math.round((this.total - this.left) / 60)); this.record(mins, true); this.mode = 'idle'; this.emit('finished', mins); this.emit('change'); return mins; }
    startBreak(min) { this.mode = 'break'; this.total = (min || this.brk || 5) * 60; this.end = Date.now() + this.total * 1000; this.prevMode = null; this.emit('change'); }
    skipBreak() { if (this.mode === 'break') { this.mode = 'idle'; this.emit('breakEnd'); this.emit('change'); } }
    record(mins, done) { const d = this.store.data, meta = this.meta ? this.meta() || {} : {}; d.focus.history.push(Object.assign({ at: this.startedAt || Date.now(), min: mins, done }, meta)); if (d.focus.history.length > 500) d.focus.history.shift(); this.store.save(); }
    tick() {
      if (this.mode === 'focus' && this.left <= 0) {
        const mins = Math.round(this.total / 60); this.record(mins, true);
        this.mode = 'break'; this.total = this.brk * 60; this.end = Date.now() + this.total * 1000;
        this.emit('complete', mins); this.emit('change');
      } else if (this.mode === 'break' && this.left <= 0) { this.mode = 'idle'; this.emit('breakEnd'); this.emit('change'); }
    }
    minutesOn(dayOffset = 0) { const k = SW.dayKey(Date.now() - dayOffset * 864e5); return this.store.data.focus.history.filter((h) => SW.dayKey(h.at) === k).reduce((a, h) => a + h.min, 0); }
    weekMinutes() { let t = 0; for (let i = 0; i < 7; i++) t += this.minutesOn(i); return t; }
    sessionsDone() { return this.store.data.focus.history.filter((h) => h.done).length; }
  }
  SW.Focus = Focus;
})(window.SW);
