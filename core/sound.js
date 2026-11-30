/* Tiny synthesized sound set — no audio files to ship. */
(function (SW) {
  let ac = null,
    master = null;
  const Sound = {
    enabled: true,
    unlock() {
      if (ac) {
        if (ac.state === 'suspended') ac.resume();
        return;
      }
      try {
        ac = new (window.AudioContext || window.webkitAudioContext)();
        master = ac.createGain();
        master.gain.value = 0.35;
        master.connect(ac.destination);
      } catch (e) {
        ac = null;
      }
    },
    tone(f0, f1, dur, type = 'sine', vol = 0.5, delay = 0) {
      if (!this.enabled || !ac) return;
      const t = ac.currentTime + delay,
        o = ac.createOscillator(),
        g = ac.createGain();
      o.type = type;
      o.frequency.setValueAtTime(f0, t);
      o.frequency.exponentialRampToValueAtTime(Math.max(20, f1), t + dur);
      g.gain.setValueAtTime(0.0001, t);
      g.gain.exponentialRampToValueAtTime(vol, t + 0.012);
      g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
      o.connect(g);
      g.connect(master);
      o.start(t);
      o.stop(t + dur + 0.02);
    },
    play(name) {
      if (!this.enabled) return;
      this.unlock();
      if (!ac) return;
      const T = this.tone.bind(this);
      switch (name) {
        case 'boing':
          T(220, 520, 0.18, 'sine', 0.5);
          T(520, 300, 0.12, 'triangle', 0.25, 0.12);
          break;
        case 'giggle':
          [0, 0.07, 0.14].forEach((d, i) => T(700 + i * 90, 900 + i * 90, 0.06, 'triangle', 0.25, d));
          break;
        case 'pop':
          T(900, 300, 0.07, 'square', 0.12);
          break;
        case 'munch':
          [0, 0.11, 0.22].forEach((d) => T(180, 90, 0.07, 'square', 0.12, d));
          break;
        case 'purr':
          for (let i = 0; i < 6; i++) T(95, 80, 0.07, 'sawtooth', 0.05, i * 0.075);
          break;
        case 'hop':
          T(330, 660, 0.1, 'sine', 0.25);
          break;
        case 'land':
          T(160, 70, 0.1, 'sine', 0.35);
          break;
        case 'chime':
          [784, 988, 1175].forEach((f, i) => T(f, f, 0.35, 'sine', 0.3, i * 0.12));
          break;
        case 'yay':
          [523, 659, 784, 1047].forEach((f, i) => T(f, f * 1.01, 0.22, 'triangle', 0.3, i * 0.09));
          break;
        case 'wake':
          [523, 659, 784, 659, 784, 1047].forEach((f, i) => T(f, f, 0.3, 'sine', 0.28, i * 0.22));
          break;
        case 'snore':
          T(110, 90, 0.6, 'sine', 0.08);
          break;
        case 'whoosh':
          T(800, 200, 0.25, 'sawtooth', 0.05);
          break;
        case 'click':
          T(1200, 900, 0.03, 'square', 0.08);
          break;
        case 'find':
          [880, 1320].forEach((f, i) => T(f, f, 0.18, 'triangle', 0.25, i * 0.1));
          break;
      }
    },
  };
  ['pointerdown', 'keydown', 'touchstart'].forEach((e) => window.addEventListener(e, () => Sound.unlock(), { passive: true }));
  SW.Sound = Sound;
})(window.SW);
