/* Local profile storage. Everything stays on this device unless the user exports it. */
(function (SW) {
  const KEY = 'sparkwire-companion-v1';
  const VERSION = 1;

  function defaults() {
    return {
      v: VERSION,
      created: Date.now(),
      lastSeen: Date.now(),
      adopted: false,
      character: 'goo',
      name: 'Goo',
      tint: 'classic',
      wear: { hat: null, face: null, neck: null },
      stats: { mood: 0.75, energy: 0.85, xp: 0, level: 1, bond: 0 },
      unlocked: { hat: ['bow'], face: ['glasses'], neck: [], tint: ['classic', 'ocean'], wall: ['lavender'], rug: ['round'], plant: ['fern'], poster: ['stars'] },
      room: { wall: 'lavender', rug: 'round', plant: 'fern', poster: 'stars', lamp: true },
      collection: [],
      tasks: [],
      focus: { history: [], dailyGoal: 60, weeklyGoal: 300, preset: 25, brk: 5 },
      routine: { wake: '', bed: '', morning: ['Drink a glass of water', 'Check today’s tasks', 'Stretch for a minute'] },
      settings: { sound: true, quiet: false, chatty: 2, size: 1, onTop: true, startup: false, memory: true, guard: false, lock: 'nudge', honesty: true, ai: 'ask', aiWrite: true, checkins: true, stuck: true, hints: true, shot: false, claudeSee: false },
      counters: {},
    };
  }

  function merge(base, saved) {
    if (!saved || typeof saved !== 'object') return base;
    for (const k in saved) {
      if (base[k] && typeof base[k] === 'object' && !Array.isArray(base[k]) && saved[k] && typeof saved[k] === 'object' && !Array.isArray(saved[k])) base[k] = merge(base[k], saved[k]);
      else base[k] = saved[k];
    }
    return base;
  }

  const Store = {
    data: null,
    _t: null,
    load() {
      let saved = null;
      try { saved = JSON.parse(localStorage.getItem(KEY) || 'null'); } catch (e) { saved = null; }
      this.data = merge(defaults(), saved);
      // v2 sizes are ~25% smaller; map the old Small/Medium/Large onto the new ones once
      const st = this.data.settings;
      if (!st.simpleV1) { this.data.wear = { hat: null, face: null, neck: null }; st.simpleV1 = true; } // v0.6 dropped accessories if (saved && saved.settings && saved.settings.size != null && !st.sizeV2) { st.size = st.size >= 1.6 ? 1.25 : st.size >= 1.2 ? 1 : 0.8; st.sizeV2 = true; } else st.sizeV2 = true;
      this.data.v = VERSION;
      return this.data;
    },
    save(now) {
      clearTimeout(this._t);
      const write = () => { try { localStorage.setItem(KEY, JSON.stringify(this.data)); } catch (e) { /* storage full or blocked */ } };
      if (now) write(); else this._t = setTimeout(write, 300);
    },
    reset() { try { localStorage.removeItem(KEY); } catch (e) {} this.data = defaults(); this.save(true); return this.data; },
    // "Companion code": the whole profile as text, so the same Goo can move between phone and computer before accounts exist.
    exportCode() {
      const json = JSON.stringify(this.data);
      return 'SWC1.' + btoa(unescape(encodeURIComponent(json)));
    },
    importCode(code) {
      code = String(code || '').trim();
      if (!code.startsWith('SWC1.')) throw new Error('That doesn’t look like a companion code.');
      const json = decodeURIComponent(escape(atob(code.slice(5))));
      const obj = JSON.parse(json);
      if (!obj || obj.character !== 'goo') throw new Error('That code is for a different companion.');
      this.data = merge(defaults(), obj);
      this.save(true);
      return this.data;
    },
    defaults,
  };
  SW.Store = Store;
})(window.SW);
