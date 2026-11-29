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
      // what each finished session remembers for the stats view
      this.focus.meta = () => { const P = this.d.plan; if (!P || !P.sess || this.focus.mode !== 'focus') return {}; const t = P.sess.work + P.sess.away + P.sess.distract; return { goal: P.goal, steps: P.steps.length, stepsDone: P.steps.filter((x) => x.done).length, focusPct: t > 30 ? Math.round((P.sess.work / t) * 100) : undefined, stuck: (this._st && this._st.asks) || 0 }; };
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
    sample(kind, sec) { const P = this.plan; if (!P || this.focus.mode !== 'focus') return; const s = P.cur || (P.cur = { work: 0, away: 0, distract: 0, start: Date.now() }); s[kind] = (s[kind] || 0) + sec; const ss = P.sess || (P.sess = { work: 0, away: 0, distract: 0 }); ss[kind] = (ss[kind] || 0) + sec; P.focusedSec = (P.focusedSec || 0) + (kind === 'work' ? sec : 0); },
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
      if (spec.list) h.push('<ul>' + spec.list.map((it, i) => `<li class="${it.done ? 'done' : ''}" data-i="${i}"><span class="bx" data-a="tick" data-i="${i}">${it.done ? '<svg viewBox="0 0 24 24" width="13" height="13" fill="none" stroke="currentColor" stroke-width="3" stroke-linecap="round" stroke-linejoin="round"><path d="M5 12.5l4.5 4.5L19 7.5"/></svg>' : ''}</span><span>${E(it.t)}</span></li>`).join('') + '</ul>');
      if (spec.ai) h.push(`<div class="ai"><button data-a="claude">Claude</button><button data-a="chatgpt">ChatGPT</button></div>`);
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
      if (t.dataset.a === 'claude' || t.dataset.a === 'chatgpt') { if (s.raw) { this.hide(); this.host.openAI(t.dataset.a, s.question); this.goo.setExpr('happy', 1.2); return; } this.askAI(t.dataset.a, s.question || val); return; }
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
      c.strokeStyle = 'rgba(255,255,255,.85)'; c.lineWidth = 1.5; c.setLineDash([4, 5]); c.beginPath(); c.moveTo(T.x, T.y); c.quadraticCurveTo(mx, my, ex, ey); c.stroke(); c.setLineDash([]);
      c.fillStyle = '#fff'; c.beginPath(); c.arc(T.x, T.y, 4, 0, SW.TAU); c.fill();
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
      this.show({ k: 'ask', title: 'What are you working on?', input: { placeholder: 'Finish the introduction by 11', value: prefill != null ? prefill : p },
        buttons: [{ label: 'Make a plan', primary: true, go: (v) => { if (!v) { this.el.querySelector('[data-in]').focus(); return; } this.makePlan(v); } }] });
      this.goo.pose('point', 2, this.goo.x > innerWidth / 2 ? -1 : 1); this.goo.setExpr('happy', 1.5);
    },
    makePlan(text) {
      const P = planFrom(text, this.pendingMin || this.d.focus.preset); this.pendingMin = null; P.cur = { work: 0, away: 0, distract: 0, start: Date.now() }; P.sess = { work: 0, away: 0, distract: 0 }; this.d.plan = P; this._stk().asks = 0; this.store.save();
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
      this.show({ k: 'doubt', title: ck.fast ? 'That was quick' : 'Did you finish?', text: why + ' What did you get done?', input: { placeholder: 'One line' },
        buttons: [{ label: 'Not yet', go: () => { this.goo.setExpr('happy', 1.2); this.showPlan(); } }, { label: 'Done', primary: true, go: (v) => { if (!v || v.length < 8) { this.toastFn && this.toastFn('Add a few words about what you finished'); this.el.querySelector('[data-in]').focus(); return; } st.honor = true; st.note = v.slice(0, 140); this.tick(i, true); } }] });
      SW.Analytics.track('step_doubt', { fast: ck.fast, ratio: Math.round(ck.ratio * 100) });
    },
    planDone() {
      const P = this.plan, mins0 = this.focus.mode === 'focus' || this.focus.mode === 'paused' ? this.focus.finish() : 0, real = P.focusedSec ? Math.round(P.focusedSec / 60) : null, mins = real != null ? Math.min(mins0 || real, real) : mins0;
      const t = this.tasks.list.find((x) => !x.done && x.text === P.goal); if (t) this.tasks.toggle(t.id); else this.brain.taskDone();
      this.d.plan = null; this.store.save();
      this.brain.focusEnd(true, Math.max(1, mins), true);
      const ob = objOf(P.goal), short = ob && ob.length <= 26 ? cap(ob) : P.goal.length <= 26 ? P.goal : 'Plan';
      const honest = P.steps.some((s) => s.honor);
      this.show({ k: 'done', title: `${short} done`, text: real != null ? `${real} minute${real === 1 ? '' : 's'} of focus.${honest ? ' Some steps marked on your word.' : ''}` : '', buttons: [{ label: 'Take a break', primary: true, fit: true, go: () => { this.focus.startBreak(5); this.hide(); this.goo.setExpr('sleepy', 2); } }], ttl: 20000 });
    },
    timeUp(m) {
      const P = this.plan;
      this.show({ k: 'timeup', title: `${m} minutes done`, text: P && P.steps.some((s) => !s.done) ? `Still on the list: ${P.steps.find((s) => !s.done).t.toLowerCase()}.` : 'That’s a full session.',
        buttons: [{ label: 'Keep going', go: () => { this.focus.start(10, 5, P ? P.goal : ''); P ? this.showPlan() : this.hide(); } }, { label: 'Take a break', primary: true, go: () => this.hide() }], ttl: 30000 });
    },
    breakOver() {
      const P = this.plan;
      this.show({ k: 'break', bubble: true, title: P ? `Back to your ${P.noun}?` : 'Break’s over', text: P ? `Next up: ${(P.steps.find((s) => !s.done) || P.steps[0]).t.toLowerCase()}.` : 'Go again?',
        buttons: [{ label: 'Later', go: () => { this.snoozeUntil = Date.now() + 15 * 60000; this.hide(); } }, { label: 'Start', primary: true, fit: true, go: () => { if (P) { this.focus.start(P.min, 5, P.goal); this.showPlan(); } else this.askPlan(); } }], ttl: 60000 });
    },
    /* the gentle nudge from the brief: only when present, not focusing, and not too often */
    maybeCheckIn(present) { this.checkStuck();
      const s = this.d.settings; if (!s.checkins || s.quiet || s.chatty === 0 || this.spec || !present || this.focus.mode !== 'idle' || this.brain.act === 'sleep') return;
      const now = Date.now(), gap = [0, 60, 35, 20][s.chatty] * 60000; if (now < this.snoozeUntil || now - this.lastCheck < gap) return;
      this.lastCheck = now;
      const P = this.plan && this.plan.steps.some((x) => !x.done) ? this.plan : null, T = this.tasks.today()[0];
      const what = P ? P.noun : T ? T.text.toLowerCase() : null;
      this.goo.zing(); this.goo.setExpr('excited', 1.5);
      this.show({ k: 'checkin', bubble: true, title: what ? `Still working on your ${what}?` : 'Want to focus?',
        buttons: [{ label: 'Start', primary: true, fit: true, go: () => (P ? (this.focus.start(P.min, 5, P.goal), this.showPlan()) : this.askPlan(T ? T.text : '')) }, { label: 'Later', go: () => { this.snoozeUntil = Date.now() + 30 * 60000; this.hide(); } }], ttl: 45000 });
      SW.Sound.play('pop');
    },
    /* called by the desktop shell's optional focus guard */
    detour(info) {
      if (this.focus.mode !== 'focus' || (this.spec && this.spec.k === 'detour')) return;
      if (this._lastDetour && Date.now() - this._lastDetour < 3 * 60000) return; this._lastDetour = Date.now();
      const P = this.plan, step = P ? (P.steps.find((s) => !s.done) || P.steps[0]).t : 'focus session', ob = objOf(step);
      this.goo.setExpr('surprised', 1); this.goo.zing(); this.goo.pose('point', 3, -1); SW.Sound.play('pop');
      this.show({ k: 'detour', title: 'Off track?', text: ob ? `Your ${ob.toLowerCase()} is still on the list.` : `\u201c${step}\u201d is still on the list.`, tether: info && info.point,
        buttons: [{ label: '5-min break', go: () => { this.focus.pause(); this.focus.startBreak(5); this.hide(); } }, { label: `Back to ${P ? P.noun : 'work'}`, primary: true, go: () => { this.hide(); this.host.backToWork && this.host.backToWork(); this.goo.setExpr('happy', 1.2); } }] });
      SW.Analytics.track('detour', { app: info && info.kind });
    },
    /* ---------- "are you stuck?" ----------
       On-device signals only: how long the current step has taken, how long you've been idle on your work,
       and how often you've bounced to search/answer sites. Nothing about the screen's contents is read. */
    _stk() { return this._st || (this._st = { hops: [], lastKind: '', idle: 0, lastAsk: 0, asks: 0, snooze: {}, work: null }); },
    noteWindow(w, kind) {
      const S = this._stk(), now = Date.now();
      if (kind === 'work' && (w.title || w.app)) S.work = { app: w.app || '', title: w.title || '', url: w.url || '' };
      if (kind === 'search' && S.lastKind !== 'search') S.hops.push(now);
      S.hops = S.hops.filter((t) => now - t < 6 * 60000); S.lastKind = kind;
    },
    noteIdle(sec, onWork) { this._stk().idle = onWork ? sec : 0; },
    checkStuck() {
      const P = this.plan, S = this._stk(), now = Date.now();
      if (this.d.settings.stuck === false || this.focus.mode !== 'focus' || !P || !P.cur || this.spec) return;
      if (now - S.lastAsk < 8 * 60000 || S.asks >= 3) return;
      const i = P.steps.findIndex((s) => !s.done); if (i < 0 || (S.snooze[i] && now < S.snooze[i])) return;
      const stepMin = (now - P.cur.start) / 60000, expect = Math.max(7, (P.min / Math.max(1, P.steps.length)) * 1.8);
      let why = null;
      if (S.idle >= 150 && stepMin > 3) why = 'quiet';
      else if (S.hops.length >= 4) why = 'search';
      else if (stepMin >= expect) why = 'long';
      if (why) this.stuck(i, why, stepMin);
    },
    stuck(i, why, stepMin) {
      const P = this.plan, S = this._stk(), step = P.steps[i].t; S.lastAsk = Date.now(); S.asks++; S.hops = [];
      const m = Math.max(1, Math.round(stepMin)), what = why === 'quiet' ? 'You’ve been still for a few minutes.' : why === 'search' ? 'Lots of searching back and forth.' : `This step has taken ${m} minutes.`;
      const on = S.work && S.work.title ? ` You’re in “${S.work.title.length > 42 ? S.work.title.slice(0, 40) + '…' : S.work.title}”.` : '';
      this.goo.setExpr('surprised', 1.2); this.goo.pose('point', 1.6, this.goo.x > innerWidth / 2 ? -1 : 1); SW.Sound.play('pop');
      this.show({ k: 'stuck', title: `Stuck on “${step.length > 34 ? step.slice(0, 32) + '…' : step}”?`, text: what + on,
        buttons: [{ label: 'I’m fine', go: () => { S.snooze[i] = Date.now() + 15 * 60000; this.hide(); } }, { label: 'Split it', go: () => this.splitStep(i) }, { label: 'Get a hint', primary: true, go: () => this.hint(i, m) }] });
      SW.Analytics.track('stuck', { why, min: m });
    },
    // turn one step into three smaller ones; the classic way to get moving again
    splitStep(i) {
      const P = this.plan, st = P.steps[i], ob = objOf(st.t), of = st.of || st.t;
      const parts = [ob ? `Reread the ${ob.toLowerCase()}` : 'Reread the problem', 'Write down what you already know', 'Do the smallest next piece'];
      P.steps.splice(i, 1, ...parts.map((t) => ({ t, done: false, of }))); P.cur = { work: 0, away: 0, distract: 0, start: Date.now() }; this.store.save();
      this.goo.setExpr('happy', 1.2); this.showPlan();
    },
    hintPrompt(i, min, withShot) {
      const P = this.plan, S = this._stk(), d = this.d, step = P.steps[i].t, w = S.work;
      let host = ''; try { host = w && w.url ? new URL(w.url).hostname.replace(/^www\./, '') : ''; } catch (e) {}
      const of = P.steps[i].of, L = [`I'm studying and I'm stuck.`, '', `Goal: ${P.goal}`, `Step I'm stuck on: ${of ? of + ' (right now: ' + step.toLowerCase() + ')' : step}, about ${min} min so far`];
      if (w && (w.title || w.app)) L.push(`What I have open: ${w.title || w.app}${host ? ' (' + host + ')' : ''}`);
      if (withShot) L.push('', 'I pasted a screenshot of my screen below.');
      L.push('', d.settings.hints !== false ? 'Act like a good tutor. Don’t give me the final answer. Ask me one short question to find where I’m stuck, then give me one small hint.' : 'Walk me through it briefly, step by step.');
      return L.join('\n');
    },
    async hint(i, min) {
      const desk = this.platform === 'desktop', want = desk && this.d.settings.shot && this.host.captureWork;
      let shot = false;
      if (want) { this.hide(); shot = await this.host.captureWork(); if (shot) this.toastFn && this.toastFn('Screenshot copied. Paste it into the chat.'); }
      const prompt = this.hintPrompt(i, min, shot), pref = this.d.settings.ai;
      if (pref === 'claude' || pref === 'chatgpt') { this.hide(); this.host.openAI(pref, prompt); this.goo.setExpr('happy', 1.2); return; }
      this.show({ k: 'ai', title: 'Where should I send it?', text: shot ? 'Your screenshot is on the clipboard.' : 'I’ll open it with your plan attached.', ai: true, question: prompt, raw: true });
    },
    askChat() {
      this.show({ k: 'chat', title: `Ask ${this.d.name}`, input: { placeholder: 'Remind me to stretch at 4' },
        buttons: [{ label: 'Ask', primary: true, fit: true, go: (v) => { if (!v) return; this.hide(); SW.UI.command(v); } }] });
    },
    /* ---------- hand-off to the user's own AI ---------- */
    offerAI(question) {
      this.show({ k: 'ai', title: 'Ask an AI?', text: 'I’ll open it in your Claude or ChatGPT.', ai: true, question });
      this.goo.setExpr('surprised', 1.5); this.goo.pose('point', 1.6, this.goo.x > innerWidth / 2 ? -1 : 1);
    },
    aiPrompt(q) {
      const d = this.d, P = d.plan, T = this.tasks.today().slice(0, 6);
      const lines = [`I'm using my desktop study buddy, ${d.name} (a friendly jelly companion). Please help me with this:`, '', q, ''];
      if (P) lines.push(`Context — my current focus plan: "${P.goal}". Steps: ${P.steps.map((s) => (s.done ? '[x] ' : '[ ] ') + s.t).join('; ')}.`);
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
