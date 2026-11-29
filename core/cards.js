/* Goo's action cards: small glass cards that pop up next to Goo for the focus flow —
   "What are we working on?" → plan + timer → check-ins → "A quick detour?" → "Done! Take a break?" —
   plus the hand-off to the user's own Claude or ChatGPT. */
(function (SW) {
  const E = SW.esc;
  const cap = (s) => { s = String(s || '').trim().replace(/[.!?]+$/, ''); return s ? s[0].toUpperCase() + s.slice(1) : s; };

  // "Finish the introduction" -> "introduction" (for "Your introduction is still on the list")
  function objOf(t) { const s = String(t || '').trim().replace(/^(finish|finishing|write|writing|do|doing|complete|completing|start|work on|working on|study for|studying for|review|reviewing|draft|drafting|read|reading|edit|editing|fix|fixing|make|making|prepare|preparing)\s+/i, '').replace(/^(the|my|a|an)\s+/i, ''); return s === String(t || '').trim() ? null : s; }
  function planFrom(text, preset) {
    let min = null, m;
    let s = ' ' + String(text || '') + ' ';
    if ((m = s.match(/\s(?:for\s+)?(\d{1,3})\s*-?\s*(?:min|mins|minutes|m)\b/i))) { min = +m[1]; s = s.replace(m[0], ' '); }
    else if ((m = s.match(/\s(?:for\s+)?(an?|one|two|1|2)\s+(?:hour|hours|hr|hrs)\b/i))) { min = (/two|2/.test(m[1]) ? 120 : 60); s = s.replace(m[0], ' '); }
    const t = SW.extractTime(s); s = t.text.replace(/\s+(?:by|before|until)$/i, '').trim();
    const goal = cap(s) || 'Focus time';
    const low = goal.toLowerCase();
    let prep = 'Get everything you need open', noun = 'work';
    if (/paper|essay|intro|introduction|draft|report|write|writing|thesis|article|story/.test(low)) { prep = 'Open research notes'; noun = 'paper'; }
    else if (/pset|p-set|problem|homework|\bhw\b/.test(low)) { prep = 'Gather notes & formulas'; noun = 'problem set'; }
    else if (/study|exam|test|quiz|review|read|flashcard|midterm|final/.test(low)) { prep = 'Clear your desk & open your notes'; noun = 'studying'; }
    else if (/math|physics|chem|calc/.test(low)) { prep = 'Gather notes & formulas'; noun = 'problem set'; }
    else if (/code|bug|project|app|build|design|deck|slides/.test(low)) { prep = 'Open the project'; noun = 'project'; }
    const parts = goal.split(/\s*(?:,|;|\bthen\b|\band then\b|\band\b)\s*/i).map(cap).filter(Boolean).slice(0, 4);
    return { goal, steps: [{ t: prep, done: false }].concat(parts.map((p) => ({ t: p, done: false }))), min: SW.clamp(min || preset || 25, 5, 180), due: t.due, noun, created: Date.now() };
  }

  const Cards = {
    el: null, spec: null, tether: null, snoozeUntil: 0, lastCheck: Date.now(),
    init(o) {
      Object.assign(this, o); this.d = this.store.data;
      this.el = document.createElement('div'); this.el.className = 'sw-acard'; this.el.setAttribute('role', 'dialog'); this.root.appendChild(this.el);
      this.pill = document.createElement('div'); this.pill.className = 'sw-pill'; this.pill.innerHTML = '<i></i>Focus session'; this.root.appendChild(this.pill);
      this.el.addEventListener('click', (e) => this.onClick(e));
      this.el.addEventListener('keydown', (e) => { if (e.key === 'Enter') { const p = this.el.querySelector('button.pri'); if (p) { e.preventDefault(); p.click(); } } if (e.key === 'Escape') this.hide(); });
      this.focus.on('complete', (m) => this.timeUp(m));
      this.focus.on('breakEnd', () => this.breakOver());
      this.autoSample();
    },
    get open() { return !!this.spec; },
    /* ---------- honesty check: was the user actually working on the current step? ----------
       Only three numbers per step are kept (seconds working / away / on a distraction). Hosts feed them:
       desktop from "seconds since last input" + the optional focus guard, phone from page visibility. */
    sample(kind, sec) { const P = this.plan; if (!P || this.focus.mode !== 'focus') return; const s = P.cur || (P.cur = { work: 0, away: 0, distract: 0, start: Date.now() }); s[kind] = (s[kind] || 0) + sec; P.focusedSec = (P.focusedSec || 0) + (kind === 'work' ? sec : 0); },
    autoSample() {
      if (this.platform === 'desktop') return;
      let hiddenAt = 0;
      document.addEventListener('visibilitychange', () => { if (document.hidden) hiddenAt = Date.now(); else if (hiddenAt) { this.sample('away', (Date.now() - hiddenAt) / 1000); hiddenAt = 0; } });
      setInterval(() => { if (!document.hidden) this.sample('work', 1); }, 1000);
    },
    stepCheck(i) {
      const P = this.plan, s = P.cur || { work: 0, away: 0, distract: 0, start: P.created }, now = Date.now();
      const el = (now - (s.start || P.created)) / 1000, real = P.steps.length - 1;
      const minS = i === 0 ? 15 : SW.clamp((P.min * 60 / Math.max(1, real)) * 0.3, 90, 900);
      const tracked = s.work + s.away + s.distract, ratio = tracked > 30 ? s.work / tracked : 1;
      return { ok: el >= minS && ratio >= 0.5, fast: el < minS, el, ratio, s };
    },
    /* ---------- generic card ---------- */
    show(spec) {
      this.spec = spec; this.tether = spec.tether || null;
      const h = [];
      if (spec.close !== false) h.push('<button class="x" data-a="close" aria-label="Close">×</button>');
      h.push(`<h3><span>${E(spec.title)}</span>${spec.timer ? '<span class="tm"></span>' : ''}</h3>`);
      if (spec.text) h.push(`<p>${E(spec.text)}</p>`);
      if (spec.ol) h.push('<ol class="st">' + spec.ol.map((x) => `<li>${E(x)}</li>`).join('') + '</ol>');
      if (spec.input) h.push(`<input type="text" data-in value="${E(spec.input.value || '')}" placeholder="${E(spec.input.placeholder || '')}" maxlength="160">`);
      if (spec.list) h.push('<ul>' + spec.list.map((it, i) => `<li class="${it.done ? 'done' : ''}" data-i="${i}"><span class="bx" data-a="tick" data-i="${i}">${it.done ? '✓' : ''}</span><span>${E(it.t)}</span></li>`).join('') + '</ul>');
      if (spec.ai) h.push(`<div class="ai"><button data-a="claude">✳️ Ask Claude</button><button data-a="chatgpt">◎ Ask ChatGPT</button></div>`);
      if (spec.buttons && spec.buttons.length) h.push('<div class="row">' + spec.buttons.map((b, i) => `<button data-b="${i}" class="${b.primary ? 'pri' : ''} ${b.fit ? 'fit' : ''}">${E(b.label)}</button>`).join('') + '</div>');
      this.el.innerHTML = h.join(''); this.el.classList.toggle('bubble', !!spec.bubble);
      this.el.classList.add('on'); this.place();
      const inp = this.el.querySelector('[data-in]'); if (inp) setTimeout(() => { this.host.focusInput && this.host.focusInput(); inp.focus(); inp.setSelectionRange(inp.value.length, inp.value.length); }, 60);
      clearTimeout(this._ttl); if (spec.ttl) this._ttl = setTimeout(() => { if (this.spec === spec) this.hide(); }, spec.ttl);
      this.host.cardChanged && this.host.cardChanged(true);
      SW.Analytics.track('card', { k: spec.k });
    },
    hide() { this.spec = null; this.tether = null; this.el.classList.remove('on'); this.host.cardChanged && this.host.cardChanged(false); },
    onClick(e) {
      const s = this.spec; if (!s) return; const t = e.target.closest('[data-a],[data-b]'); if (!t) return;
      const inp = this.el.querySelector('[data-in]'), val = inp ? inp.value.trim() : '';
      if (t.dataset.a === 'close') { this.hide(); if (s.onClose) s.onClose(); return; }
      if (t.dataset.a === 'tick') { s.onTick && s.onTick(+t.dataset.i); return; }
      if (t.dataset.a === 'claude' || t.dataset.a === 'chatgpt') { this.askAI(t.dataset.a, s.question || val); return; }
      const b = s.buttons[+t.dataset.b]; if (b && b.go) b.go(val);
    },
    contains(x, y) { if (!this.spec) return false; const r = this.el.getBoundingClientRect(); return x >= r.left - 6 && x <= r.right + 6 && y >= r.top - 6 && y <= r.bottom + 6; },
    place() {
      if (!this.spec) return; const g = this.goo, W = innerWidth, el = this.el, w = el.offsetWidth, h = el.offsetHeight;
      const right = g.x > W / 2; let left = right ? g.x - w + g.r * 0.4 : g.x - g.r * 0.4;
      if (this.platform === 'mobile') left = (W - w) / 2;
      left = SW.clamp(left, 12, W - w - 12); const top = SW.clamp(g.top - h - (this.spec.bubble ? 20 : 14), 12, innerHeight - h - 12);
      el.style.transform = el.classList.contains('on') ? `translate(${left}px,${top}px)` : `translate(${left}px,${top + 8}px)`;
      el.style.setProperty('--tail', SW.clamp(g.x - left, 24, w - 24) + 'px');
      const tm = el.querySelector('.tm'); if (tm) tm.textContent = this.focus.mode === 'idle' ? SW.fmtMMSS(this.spec.min * 60 || 1500) : SW.fmtMMSS(this.focus.left);
      this._box = { left, top, w, h };
    },
    drawTether(c) {
      const T = this.tether; if (!T || !this.spec) return; const g = this.goo, ex = g.x - g.r * 0.9, ey = g.y - g.r * 0.1;
      const mx = (T.x + ex) / 2, my = Math.max(T.y, ey) + 60;
      c.save(); c.lineCap = 'round';
      for (const [w, a] of [[10, 0.12], [5, 0.25], [2, 0.9]]) { c.strokeStyle = `rgba(210,190,255,${a})`; c.lineWidth = w; c.beginPath(); c.moveTo(T.x, T.y); c.quadraticCurveTo(mx, my, ex, ey); c.stroke(); }
      const k = (performance.now() / 1200) % 1, px = (1 - k) * (1 - k) * T.x + 2 * (1 - k) * k * mx + k * k * ex, py = (1 - k) * (1 - k) * T.y + 2 * (1 - k) * k * my + k * k * ey;
      c.fillStyle = '#fff'; c.shadowColor = '#c8b0ff'; c.shadowBlur = 10; c.beginPath(); c.arc(px, py, 3, 0, SW.TAU); c.fill();
      c.shadowBlur = 0; c.strokeStyle = '#fff'; c.lineWidth = 2.5; c.beginPath(); c.arc(T.x, T.y, 9, 0, SW.TAU); c.stroke(); c.strokeStyle = 'rgba(200,170,255,.6)'; c.lineWidth = 6; c.beginPath(); c.arc(T.x, T.y, 13, 0, SW.TAU); c.stroke();
      c.restore();
    },
    /* ---------- focus flow ---------- */
    get plan() { return this.d.plan; },
    tap() {
      if (this.spec) { this.hide(); return; }
      if (this.focus.mode !== 'idle' && this.plan) this.showPlan();
      else if (this.focus.mode !== 'idle') this.show({ k: 'timer', title: this.focus.mode === 'break' ? 'Break time' : 'Focusing together', timer: true, buttons: [{ label: this.focus.mode === 'paused' ? 'Resume' : 'Pause', go: () => { this.focus.mode === 'paused' ? this.focus.resume() : this.focus.pause(); this.hide(); } }, { label: 'End', primary: true, fit: true, go: () => { this.focus.stop(); this.hide(); } }] });
      else this.askPlan();
    },
    askPlan(prefill, min) {
      this.pendingMin = min || null;
      const p = this.plan && this.plan.steps.some((s) => !s.done) ? this.plan.goal : '';
      this.show({ k: 'ask', title: 'What are we working on?', input: { placeholder: 'e.g. Finish the introduction by 11 AM', value: prefill != null ? prefill : p },
        buttons: [{ label: 'Make a plan', primary: true, go: (v) => { if (!v) { this.el.querySelector('[data-in]').focus(); return; } this.makePlan(v); } }] });
      this.goo.pose('point', 2, this.goo.x > innerWidth / 2 ? -1 : 1); this.goo.setExpr('happy', 1.5);
    },
    makePlan(text) {
      const P = planFrom(text, this.pendingMin || this.d.focus.preset); this.pendingMin = null; P.cur = { work: 0, away: 0, distract: 0, start: Date.now() }; this.d.plan = P; this.store.save();
      if (P.due && !this.tasks.list.some((t) => !t.done && t.text === P.goal)) this.tasks.add(P.goal, P.due);
      else if (!this.tasks.list.some((t) => !t.done && t.text === P.goal)) this.tasks.add(P.goal, null);
      SW.Analytics.track('plan', { steps: P.steps.length, min: P.min, due: !!P.due });
      this.focus.start(P.min, P.min >= 45 ? 10 : 5, P.goal);
      this.showPlan();
    },
    showPlan() {
      const P = this.plan; if (!P) return this.askPlan();
      this.show({ k: 'plan', title: 'Your focus plan', timer: true, list: P.steps,
        onTick: (i) => this.tick(i),
        buttons: [{ label: 'Mark done', go: () => { const i = P.steps.findIndex((s) => !s.done); if (i >= 0) this.tick(i); } }] });
    },
    tick(i, force) {
      const P = this.plan; if (!P || !P.steps[i]) return; const st = P.steps[i];
      if (st.done) { st.done = false; st.ok = st.honor = undefined; this.store.save(); return this.showPlan(); }
      if (!force && this.d.settings.honesty !== false && this.focus.mode !== 'idle') { const ck = this.stepCheck(i); if (!ck.ok) return this.doubt(i, ck); st.ok = true; }
      st.done = true; st.at = Date.now(); P.cur = { work: 0, away: 0, distract: 0, start: Date.now() }; this.store.save();
      this.goo.setExpr('happy', 1.2); this.goo.impulse(1.2); this.goo.zing(); SW.Sound.play('pop'); this.brain.reward('task', st.honor ? 1 : 3);
      SW.Analytics.track('step_done', { verified: !!st.ok, honor: !!st.honor });
      if (P.steps.every((s) => s.done)) return this.planDone();
      this.showPlan();
    },
    // Goo isn't convinced: ask kindly, and ask for one line about what got done
    doubt(i, ck) {
      const P = this.plan, st = P.steps[i], m = Math.max(1, Math.round(ck.el / 60));
      const why = ck.fast ? `You started “${st.t}” ${ck.el < 60 ? 'just now' : m < 2 ? 'a minute ago' : m + ' minutes ago'}.` : ck.s.distract > ck.s.away ? `You were on ${this.lastDistract || 'something else'} for most of it.` : 'You were away from your computer for most of it.';
      this.goo.setExpr('oops', 2); this.goo.pose('point', 2, this.goo.x > innerWidth / 2 ? -1 : 1);
      this.show({ k: 'doubt', title: ck.fast ? 'That was quick! 👀' : 'Did you really finish?', text: why + ' Tell me in one line what you got done:', input: { placeholder: 'e.g. wrote the hook and thesis sentence' },
        buttons: [{ label: 'Not yet', go: () => { this.goo.setExpr('happy', 1.2); this.showPlan(); } }, { label: 'Yes, done', primary: true, go: (v) => { if (!v || v.length < 8) { this.toastFn && this.toastFn('Just one short line — what did you finish?'); this.el.querySelector('[data-in]').focus(); return; } st.honor = true; st.note = v.slice(0, 140); this.tick(i, true); } }] });
      SW.Analytics.track('step_doubt', { fast: ck.fast, ratio: Math.round(ck.ratio * 100) });
    },
    planDone() {
      const P = this.plan, mins0 = this.focus.mode === 'focus' || this.focus.mode === 'paused' ? this.focus.finish() : 0, real = P.focusedSec ? Math.round(P.focusedSec / 60) : null, mins = real != null ? Math.min(mins0 || real, real) : mins0;
      const t = this.tasks.list.find((x) => !x.done && x.text === P.goal); if (t) this.tasks.toggle(t.id); else this.brain.taskDone();
      this.d.plan = null; this.store.save();
      this.brain.focusEnd(true, Math.max(1, mins), true);
      const ob = objOf(P.goal), short = ob && ob.length <= 26 ? cap(ob) : P.goal.length <= 26 ? P.goal : 'Plan';
      const honest = P.steps.some((s) => s.honor);
      this.show({ k: 'done', title: `${short} complete!`, text: real != null ? `${real} minute${real === 1 ? '' : 's'} of real focus${honest ? ' (some steps on your word \u2014 I trust you!)' : '.'}` : '', list: [{ t: 'Nice work. Take a breather?', done: true }], buttons: [{ label: 'Take a break', primary: true, fit: true, go: () => { this.focus.startBreak(5); this.hide(); this.goo.setExpr('sleepy', 2); } }], ttl: 20000 });
    },
    timeUp(m) {
      const P = this.plan;
      this.show({ k: 'timeup', title: `${m} minutes done!`, text: P && P.steps.some((s) => !s.done) ? `Still on the list: ${P.steps.find((s) => !s.done).t.toLowerCase()}.` : 'That’s a full session. Proud of you!',
        buttons: [{ label: 'Keep going', go: () => { this.focus.start(10, 5, P ? P.goal : ''); P ? this.showPlan() : this.hide(); } }, { label: 'Take a break', primary: true, go: () => this.hide() }], ttl: 30000 });
    },
    breakOver() {
      const P = this.plan;
      this.show({ k: 'break', bubble: true, title: P ? `Back to your ${P.noun}?` : 'Break’s over!', text: P ? `Next up: ${(P.steps.find((s) => !s.done) || P.steps[0]).t.toLowerCase()}.` : 'Want to go again?',
        buttons: [{ label: 'Later', go: () => { this.snoozeUntil = Date.now() + 15 * 60000; this.hide(); } }, { label: '▶ Start Focus', primary: true, fit: true, go: () => { if (P) { this.focus.start(P.min, 5, P.goal); this.showPlan(); } else this.askPlan(); } }], ttl: 60000 });
    },
    /* the gentle nudge from the brief: only when present, not focusing, and not too often */
    maybeCheckIn(present) {
      const s = this.d.settings; if (!s.checkins || s.quiet || s.chatty === 0 || this.spec || !present || this.focus.mode !== 'idle' || this.brain.act === 'sleep') return;
      const now = Date.now(), gap = [0, 60, 35, 20][s.chatty] * 60000; if (now < this.snoozeUntil || now - this.lastCheck < gap) return;
      this.lastCheck = now;
      const P = this.plan && this.plan.steps.some((x) => !x.done) ? this.plan : null, T = this.tasks.today()[0];
      const what = P ? P.noun : T ? T.text.toLowerCase() : null;
      this.goo.zing(); this.goo.setExpr('excited', 1.5);
      this.show({ k: 'checkin', bubble: true, title: what ? `Still working on your ${what}? 👀` : 'Want to focus together? ✨',
        buttons: [{ label: '▶ Start Focus', primary: true, fit: true, go: () => (P ? (this.focus.start(P.min, 5, P.goal), this.showPlan()) : this.askPlan(T ? T.text : '')) }, { label: 'Later', go: () => { this.snoozeUntil = Date.now() + 30 * 60000; this.hide(); } }], ttl: 45000 });
      SW.Sound.play('pop');
    },
    /* called by the desktop shell's optional focus guard */
    detour(info) {
      if (this.focus.mode !== 'focus' || (this.spec && this.spec.k === 'detour')) return;
      if (this._lastDetour && Date.now() - this._lastDetour < 3 * 60000) return; this._lastDetour = Date.now();
      const P = this.plan, step = P ? (P.steps.find((s) => !s.done) || P.steps[0]).t : 'focus session', ob = objOf(step);
      this.goo.setExpr('surprised', 1); this.goo.zing(); this.goo.pose('point', 3, -1); SW.Sound.play('pop');
      this.show({ k: 'detour', title: 'A quick detour?', text: ob ? `Your ${ob.toLowerCase()} is still on the list.` : `\u201c${step}\u201d is still on the list.`, tether: info && info.point,
        buttons: [{ label: '5-min break', go: () => { this.focus.pause(); this.focus.startBreak(5); this.hide(); } }, { label: `Back to ${P ? P.noun : 'work'}`, primary: true, go: () => { this.hide(); this.host.backToWork && this.host.backToWork(); this.goo.setExpr('happy', 1.2); } }] });
      SW.Analytics.track('detour', { app: info && info.kind });
    },
    askChat() {
      this.show({ k: 'chat', title: `Ask ${this.d.name}`, input: { placeholder: 'e.g. remind me to drink water in an hour' },
        buttons: [{ label: 'Ask', primary: true, fit: true, go: (v) => { if (!v) return; this.hide(); SW.UI.command(v); } }] });
    },
    /* ---------- hand-off to the user's own AI ---------- */
    offerAI(question) {
      this.show({ k: 'ai', title: 'Ask a bigger brain?', text: 'That one’s big for a small jelly. I can pass it to your own Claude or ChatGPT, with our plan for context.', ai: true, question });
      this.goo.setExpr('surprised', 1.5); this.goo.pose('point', 1.6, this.goo.x > innerWidth / 2 ? -1 : 1);
    },
    aiPrompt(q) {
      const d = this.d, P = d.plan, T = this.tasks.today().slice(0, 6);
      const lines = [`I'm using my desktop study buddy, ${d.name} (a friendly jelly companion). Please help me with this:`, '', q, ''];
      if (P) lines.push(`Context — my current focus plan: "${P.goal}". Steps: ${P.steps.map((s) => (s.done ? '✓ ' : '☐ ') + s.t).join('; ')}.`);
      if (T.length) lines.push(`My tasks today: ${T.map((t) => t.text + (t.due ? ' (' + SW.fmtTime(t.due) + ')' : '')).join('; ')}.`);
      lines.push('Keep the answer short and practical.');
      return lines.join('\n');
    },
    askAI(provider, q) {
      if (!q) { this.toastFn && this.toastFn('Type a question first'); return; }
      const prompt = this.aiPrompt(q); this.hide();
      this.host.openAI(provider, prompt);
      this.goo.setExpr('happy', 1.5); this.goo.pose('wave', 1.5);
      SW.Analytics.track('ai_handoff', { provider });
    },
    planFrom,
  };
  SW.Cards = Cards;
})(window.SW);
