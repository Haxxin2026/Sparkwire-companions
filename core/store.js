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
      name: 'Gloo',
      tint: 'classic',
      wear: { hat: null, face: null, neck: null },
      stats: { mood: 0.75, energy: 0.85, xp: 0, level: 1, bond: 0 },
      unlocked: {
        hat: ['bow'],
        face: ['glasses'],
        neck: [],
        tint: ['classic', 'ocean'],
        wall: ['lavender'],
        rug: ['round'],
        plant: ['fern'],
        poster: ['stars'],
      },
      room: { wall: 'lavender', rug: 'round', plant: 'fern', poster: 'stars', lamp: true },
      collection: [],
      tasks: [],
      focus: { history: [], dailyGoal: 60, weeklyGoal: 300, preset: 25, brk: 5 },
      routine: { wake: '', bed: '', morning: [] }, // Gloo is about studying now: no alarms or morning list unless you add them
      settings: {
        sound: true,
        quiet: false,
        chatty: 2,
        size: 1,
        onTop: true,
        startup: false,
        showDock: false, // macOS: Gloo lives in the menu bar; on adds a Dock icon too
        memory: true,
        guard: true, // blocking is on from the start
        lock: 'strict',
        honesty: true,
        ai: 'ask',
        aiWrite: true,
        checkins: true,
        stuck: true,
        hints: true,
        shot: false,
        claudeSee: false,
      },
      counters: {},
    };
  }

  const isObj = (v) => !!v && typeof v === 'object' && !Array.isArray(v);
  /* Saved values win, but a saved value of the wrong type can't replace a core object or list ("tasks": null would
     break every start), and keys like __proto__ from a pasted code are skipped so they can't reach Object.prototype. */
  function merge(base, saved) {
    if (!isObj(saved)) return base;
    for (const k of Object.keys(saved)) {
      if (k === '__proto__' || k === 'constructor' || k === 'prototype') continue;
      const b = Object.prototype.hasOwnProperty.call(base, k) ? base[k] : undefined,
        v = saved[k];
      if (isObj(b)) {
        if (isObj(v)) base[k] = merge(b, v);
      } else if (Array.isArray(b)) {
        if (Array.isArray(v)) base[k] = v;
      } else base[k] = v;
    }
    return base;
  }

  /* The desktop app keeps a crash-safe copy of every save in a file (desktop/resilience.js: temp file, then rename).
     localStorage is the main copy, but Chromium writes it to disk lazily, so after a hard crash the file can be newer. */
  const backup = () => (typeof window !== 'undefined' && window.desk && window.desk.stateBackup) || null;
  function parse(text) {
    try {
      const o = JSON.parse(text || 'null');
      return o && typeof o === 'object' && !Array.isArray(o) ? o : null;
    } catch (e) {
      return null;
    }
  }
  // the newer of the two copies; a damaged copy loses to a good one
  function pickSaved(local, file) {
    if (!file) return local;
    if (!local) return file;
    return (file.savedAt || 0) > (local.savedAt || 0) ? file : local;
  }
  // the save minus the fields that change on their own every few seconds
  const body = (json) => json.replace(/"(lastSeen|savedAt)":\d+,?/g, '');

  const Store = {
    data: null,
    _t: null,
    _body: '',
    _at: 0,
    load() {
      let local = null;
      try {
        local = parse(localStorage.getItem(KEY));
      } catch (e) {
        local = null;
      }
      const b = backup();
      const saved = pickSaved(local, b ? parse(b.load()) : null);
      this.data = merge(defaults(), saved);
      // v2 sizes are ~25% smaller; map the old Small/Medium/Large onto the new ones once
      const st = this.data.settings;
      if (!st.simpleV1) {
        this.data.wear = { hat: null, face: null, neck: null };
        st.simpleV1 = true;
      } // v0.6 dropped accessories
      // v0.10.5: productivity only. Drop the starter morning list and alarms nobody set themselves.
      if (!st.focusOnlyV1) {
        const r = this.data.routine || (this.data.routine = {});
        if ((r.morning || []).join('|') === 'Drink a glass of water|Check today’s tasks|Stretch for a minute') r.morning = [];
        st.focusOnlyV1 = true;
        st.guard = true; // and blocking is on for everyone once (it can still be turned off in Settings → Blocking)
      }
      if (this.data.name === 'Goo') this.data.name = 'Gloo'; // v0.9: Goo is now called Gloo (a name the user picked stays)
      this.data.v = VERSION;
      return this.data;
    },
    save(now) {
      clearTimeout(this._t);
      this._t = null;
      const write = () => {
        this._t = null;
        let json;
        try {
          this.data.savedAt = Date.now();
          json = JSON.stringify(this.data);
        } catch (e) {
          return;
        }
        // the overlay saves every couple of seconds just to stamp lastSeen; nothing else changed, so skip the disk
        // write unless the last one is 30 s old
        const b = body(json);
        if (!now && b === this._body && Date.now() - this._at < 30000) return;
        this._body = b;
        this._at = Date.now();
        try {
          localStorage.setItem(KEY, json);
        } catch (e) {
          /* storage full or blocked */
        }
        const bk = backup();
        if (bk)
          try {
            bk.save(json, !!now);
          } catch (e) {}
      };
      if (now) write();
      else this._t = setTimeout(write, 300);
    },
    // a save that is still waiting happens now (the page is closing)
    flush() {
      if (this._t) this.save(true);
    },
    reset() {
      try {
        localStorage.removeItem(KEY);
      } catch (e) {}
      this.data = defaults();
      this.save(true);
      return this.data;
    },
    // "Companion code": the whole profile as text, so the same Gloo can move between phone and computer before accounts exist.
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
    /* Small enough for a QR code: name, look, tasks, routine, the current plan and recent sessions.
       Compressed with the browser's own deflate, then made URL-safe. */
    async exportCompact(maxLen) {
      const d = this.data,
        keep = (n) => ({
          character: d.character,
          name: d.name,
          tint: d.tint,
          adopted: true,
          tasks: d.tasks
            .filter((t) => !t.done)
            .slice(-20)
            .map((t) => ({ text: String(t.text).slice(0, 60), due: t.due || null })),
          plan: d.plan
            ? {
                goal: d.plan.goal,
                kind: d.plan.kind,
                noun: d.plan.noun,
                min: d.plan.min,
                steps: d.plan.steps.map((x) => ({ t: x.t, done: !!x.done })),
              }
            : null,
          focus: { dailyGoal: d.focus.dailyGoal, weeklyGoal: d.focus.weeklyGoal, preset: d.focus.preset },
          // recent sessions as small rows: [minutes since 2020, length, finished, goal number, rating]
          h: (() => {
            const goals = [],
              rows = (n ? d.focus.history.slice(-n) : []).map((x) => {
                const g = x.goal ? String(x.goal).slice(0, 32) : '';
                let gi = g ? goals.indexOf(g) : -1;
                if (g && gi < 0) gi = goals.push(g) - 1;
                return [Math.round((x.at - EPOCH) / 60000), x.min, x.done ? 1 : 0, gi, x.rating ? x.rating[0] : 0];
              });
            return { g: goals, r: rows };
          })(),
          coach: d.coach && { k: d.coach.k, log: [] },
        });
      let n = 40,
        out = '';
      for (;;) {
        out = 'SWZ1.' + (await pack(JSON.stringify(keep(n))));
        if (!maxLen || out.length <= maxLen || n === 0) return out;
        n = n > 20 ? Math.floor(n * 0.6) : 0;
      }
    },
    async importCompact(code) {
      code = String(code || '').trim();
      if (!code.startsWith('SWZ1.')) throw new Error('That link isn’t from Gloo.');
      const obj = JSON.parse(await unpack(code.slice(5)));
      if (!obj || obj.character !== 'goo') throw new Error('That link is for a different companion.');
      const d = this.data;
      // the phone keeps its own settings and room; history merges without duplicates
      // a link cut short or made by hand may miss parts: import what is there
      const R = { g: 'great', o: 'ok', r: 'rough' },
        H = obj.h && Array.isArray(obj.h.r) ? obj.h : { g: [], r: [] },
        goals = Array.isArray(H.g) ? H.g : [],
        F = isObj(obj.focus) ? obj.focus : {},
        objTasks = Array.isArray(obj.tasks) ? obj.tasks.filter(isObj) : [],
        incoming = H.r.filter(Array.isArray).map(([t, min, done, gi, r]) => ({
          at: EPOCH + t * 60000,
          min,
          done: !!done,
          goal: gi >= 0 ? goals[gi] : undefined,
          rating: R[r],
        }));
      const seen = new Set(d.focus.history.map((h) => Math.round(h.at / 60000)));
      d.focus.history = d.focus.history
        .concat(incoming.filter((h) => !seen.has(Math.round(h.at / 60000))))
        .sort((a, b) => a.at - b.at)
        .slice(-500);
      const texts = new Set(d.tasks.map((t) => t.text));
      d.tasks = d.tasks.concat(
        objTasks
          .filter((t) => !texts.has(t.text))
          .map((t, i) => ({
            id: 'q' + Date.now().toString(36) + i,
            text: t.text,
            due: t.due || null,
            done: false,
            notified: false,
            created: Date.now(),
          })),
      );
      Object.assign(d, { name: obj.name || d.name, tint: obj.tint || d.tint, adopted: true });
      if (obj.plan && !d.plan) d.plan = Object.assign(obj.plan, { created: Date.now() });
      if (obj.coach && !d.coach) d.coach = obj.coach;
      Object.assign(d.focus, {
        dailyGoal: F.dailyGoal || d.focus.dailyGoal,
        weeklyGoal: F.weeklyGoal || d.focus.weeklyGoal,
        preset: F.preset || d.focus.preset,
      });
      this.save(true);
      return { name: d.name, sessions: incoming.length, tasks: objTasks.length };
    },
    defaults,
  };
  const EPOCH = Date.UTC(2020, 0, 1);
  const b64url = (bytes) => {
    let s = '';
    for (let i = 0; i < bytes.length; i++) s += String.fromCharCode(bytes[i]);
    return btoa(s).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
  };
  const fromB64url = (t) => {
    const s = atob(t.replace(/-/g, '+').replace(/_/g, '/'));
    const b = new Uint8Array(s.length);
    for (let i = 0; i < s.length; i++) b[i] = s.charCodeAt(i);
    return b;
  };
  async function pipe(bytes, stream) {
    const out = new Blob([bytes]).stream().pipeThrough(stream);
    return new Uint8Array(await new Response(out).arrayBuffer());
  }
  async function pack(json) {
    const raw = new TextEncoder().encode(json);
    if (typeof CompressionStream === 'undefined') return 'r' + b64url(raw);
    return 'z' + b64url(await pipe(raw, new CompressionStream('deflate-raw')));
  }
  async function unpack(t) {
    const bytes = fromB64url(t.slice(1));
    return new TextDecoder().decode(t[0] === 'z' ? await pipe(bytes, new DecompressionStream('deflate-raw')) : bytes);
  }
  SW.Store = Store;
  // quitting, reloading or closing the window: don't lose the last 300 ms
  if (typeof addEventListener === 'function') {
    addEventListener('pagehide', () => Store.flush());
    addEventListener('beforeunload', () => Store.flush());
  }
})(window.SW);
