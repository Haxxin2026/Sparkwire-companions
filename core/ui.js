/* Shared companion panel: Care, Focus, Tasks, Style, Settings + the "Ask Goo" command bar, speech bubble and toasts.
   The desktop overlay shows it as a floating card next to Goo; the phone app shows it as a bottom sheet. */
(function (SW) {
  const $ = (s, r = document) => r.querySelector(s);
  const h = (html) => { const t = document.createElement('template'); t.innerHTML = html.trim(); return t.content.firstElementChild; };
  const E = SW.esc;

  const UI = {
    tab: 'care', open_: false,
    init(o) {
      Object.assign(this, o); // root, platform, store, brain, goo, focus, tasks, host
      this.d = this.store.data;
      this.bubbleEl = h('<div class="sw-bubble" aria-live="polite"></div>'); this.root.appendChild(this.bubbleEl);
      this.toastEl = h('<div class="sw-toast"></div>'); this.root.appendChild(this.toastEl);
      this.panel = h(`<div class="sw-panel ${this.platform}" role="dialog" aria-label="Companion menu">
        <header class="sw-head"><div class="sw-who"><b class="sw-name"></b><span class="sw-lvl"></span></div><div class="sw-bar"><i></i></div><button class="sw-x" aria-label="Close">×</button></header>
        <form class="sw-ask"><input name="q" autocomplete="off" placeholder="Ask ${E(this.d.name)}… e.g. remind me to drink water in an hour"><button aria-label="Send">➤</button></form>
        <nav class="sw-tabs">${[['care', 'Care'], ['focus', 'Focus'], ['tasks', 'Tasks'], ['style', 'Style'], ['settings', 'Settings']].map(([k, l]) => `<button data-tab="${k}">${l}</button>`).join('')}</nav>
        <section class="sw-body"></section></div>`);
      this.root.appendChild(this.panel);
      this.panel.querySelector('.sw-x').onclick = () => this.close();
      this.panel.querySelector('.sw-tabs').onclick = (e) => { const b = e.target.closest('button'); if (b) { this.tab = b.dataset.tab; this.render(); SW.Sound.play('click'); } };
      this.panel.querySelector('.sw-ask').onsubmit = (e) => { e.preventDefault(); const i = e.target.q; this.command(i.value); i.value = ''; };
      this.body = this.panel.querySelector('.sw-body');
      this.focus.on('change', () => { if (this.open_ && this.tab === 'focus') this.render(); });
      this.tasks.on('change', () => { if (this.open_ && this.tab === 'tasks') this.render(); });
      setInterval(() => { if (this.open_ && this.tab === 'focus' && this.focus.mode !== 'idle') this.updTimer(); }, 500);
      this.renderHead();
    },
    isOpen() { return this.open_; },
    open(tab) { if (tab) this.tab = tab; this.open_ = true; this.panel.classList.add('on'); this.render(); SW.Analytics.track('panel_open', { tab: this.tab }); this.host.panelChanged && this.host.panelChanged(true); },
    close() { this.open_ = false; this.panel.classList.remove('on'); this.host.panelChanged && this.host.panelChanged(false); },
    toggle(tab) { this.open_ && (!tab || tab === this.tab) ? this.close() : this.open(tab); },
    renderHead() {
      const L = SW.Prog.levelInfo(this.d);
      this.panel.querySelector('.sw-name').textContent = this.d.name;
      this.panel.querySelector('.sw-lvl').textContent = `Friendship ${L.level} · ${L.name}`;
      this.panel.querySelector('.sw-bar i').style.width = (L.max ? 100 : Math.round((L.cur / L.span) * 100)) + '%';
      this.panel.querySelectorAll('.sw-tabs button').forEach((b) => b.classList.toggle('on', b.dataset.tab === this.tab));
    },
    render() { this.renderHead(); this.body.innerHTML = ''; this.body.appendChild(this['tab_' + this.tab]()); this.body.scrollTop = 0; },

    /* ---------- speech bubble & toasts ---------- */
    say(text, ms = 3500) {
      const b = this.bubbleEl; b.textContent = text; b.classList.add('on'); clearTimeout(this._bt); this._bt = setTimeout(() => b.classList.remove('on'), ms);
      this.host.bubbleChanged && this.host.bubbleChanged(true, ms);
    },
    placeBubble(x, y, W) { const b = this.bubbleEl, w = b.offsetWidth || 200; const left = SW.clamp(x - w / 2, 8, (W || innerWidth) - w - 8); b.style.transform = `translate(${left}px, ${y - b.offsetHeight - 14}px)`; b.style.setProperty('--tail', (SW.clamp(x - left, 18, w - 18)) + 'px'); },
    toast(text, ms = 2600) { const t = this.toastEl; t.textContent = text; t.classList.add('on'); clearTimeout(this._tt); this._tt = setTimeout(() => t.classList.remove('on'), ms); },

    /* ---------- "Ask Goo" ---------- */
    command(text) {
      const r = SW.parseCommand(text); SW.Analytics.track('command', { type: r.type });
      const B = this.brain;
      switch (r.type) {
        case 'empty': return;
        case 'remind': { const t = this.tasks.add(r.text, r.due); this.say(`Okay! I’ll remind you to ${t.text.toLowerCase()} ${SW.fmtDay(t.due).toLowerCase()} at ${SW.fmtTime(t.due)}.${r.guessed ? ' (I guessed one hour — add a time to change it.)' : ''}`, 5000); this.goo.setExpr('happy', 1.5); SW.Analytics.track('task_add', { via: 'ask', reminder: true }); this.host.permission && this.host.permission(); break; }
        case 'add': { this.tasks.add(r.text, r.due); this.say(`Added “${r.text}” to your list!`, 3500); this.goo.setExpr('happy', 1.2); SW.Analytics.track('task_add', { via: 'ask' }); break; }
        case 'today': { const L = this.tasks.today(); this.say(L.length ? `Today: ${L.slice(0, 4).map((t) => t.text + (t.due ? ' (' + SW.fmtTime(t.due) + ')' : '')).join(' • ')}${L.length > 4 ? ` • +${L.length - 4} more` : ''}` : 'Nothing on your list today. Want to add something?', 7000); this.open('tasks'); break; }
        case 'focus': { const m = r.min || this.d.focus.preset; if (SW.Cards && SW.Cards.el) { this.close(); SW.Cards.askPlan(undefined, r.min); break; } this.focus.start(m, m >= 45 ? 10 : 5); this.open('focus'); break; }
        case 'focusStop': this.focus.stop(); break;
        case 'wake': this.d.routine.wake = r.hhmm; this.store.save(); this.say(`Morning alarm set for ${r.hhmm}. I’ll do my best wake-up wobble!`, 4500); break;
        case 'bed': this.d.routine.bed = r.hhmm; this.store.save(); this.say(`Bedtime reminder set for ${r.hhmm}.`, 4000); break;
        case 'chat': B.chat(r.key); break;
        default: if (SW.Cards && SW.Cards.el) { this.close(); const pref = this.d.settings.ai; if (pref === 'claude' || pref === 'chatgpt') SW.Cards.askAI(pref, text); else SW.Cards.offerAI(text); } else B.say('unknown', null, 5000, true);
      }
      if (this.open_ && this.tab !== 'focus') this.render(); else this.renderHead();
    },

    /* ---------- tabs ---------- */
    tab_care() {
      const d = this.d, st = d.stats, word = (v, a) => a[Math.min(a.length - 1, Math.floor(v * a.length))];
      const el = h(`<div class="sw-care">
        <div class="sw-meters"><div><span>Mood</span><b>${word(st.mood, ['Grumbly', 'Meh', 'Okay', 'Happy', 'Overjoyed'])}</b><div class="sw-meter"><i style="width:${st.mood * 100}%"></i></div></div>
        <div><span>Energy</span><b>${word(st.energy, ['Sleepy', 'Drowsy', 'Steady', 'Peppy', 'Bouncy'])}</b><div class="sw-meter e"><i style="width:${st.energy * 100}%"></i></div></div></div>
        <h4>Treats</h4><div class="sw-treats">${Object.keys(SW.FOODS).map((k) => `<button class="sw-treat" data-food="${k}" title="${SW.FOODS[k]}"><canvas width="64" height="64"></canvas><span>${SW.FOODS[k]}</span></button>`).join('')}</div>
        <h4>Play</h4><div class="sw-actions">
          <button data-a="toy">⚽ Play ball</button><button data-a="trick">✨ Do a trick</button>
          <button data-a="sleep">${this.brain.act === 'sleep' ? '☀️ Wake up' : '🌙 Nap time'}</button><button data-a="snap">📸 Snapshot</button></div>
        <h4>Treasure shelf <small>${d.collection.length}/${SW.Prog.TRINKETS.length} found</small></h4>
        <div class="sw-shelf">${SW.Prog.TRINKETS.map((t) => { const got = d.collection.find((c) => c.id === t[0]); return `<div class="${got ? 'got' : ''}" title="${got ? E(t[2]) : '???'}">${got ? t[1] : '?'}</div>`; }).join('')}</div>
        <p class="sw-hint">${E(d.name)} goes exploring on its own and sometimes finds treasure.</p></div>`);
      el.querySelectorAll('.sw-treat canvas').forEach((cv) => { const c = cv.getContext('2d'); SW.drawFood(c, cv.parentNode.dataset.food, 32, 34, 22); });
      el.querySelector('.sw-treats').onclick = (e) => { const b = e.target.closest('.sw-treat'); if (b) { this.host.giveTreat(b.dataset.food); this.close(); } };
      el.querySelector('.sw-actions').onclick = (e) => {
        const b = e.target.closest('button'); if (!b) return; const a = b.dataset.a;
        if (a === 'toy') { this.host.toy(); this.close(); }
        if (a === 'trick') this.brain.trick();
        if (a === 'sleep') { this.brain.act === 'sleep' ? this.brain.wakeUp() : this.brain.sleepNow(); this.render(); }
        if (a === 'snap') this.host.snapshot();
      };
      return el;
    },
    tab_focus() {
      const F = this.focus, d = this.d, today = F.minutesOn(0), week = F.weekMinutes();
      const mode = F.mode;
      const el = h(`<div class="sw-focus">
        <div class="sw-ring"><svg viewBox="0 0 120 120"><circle cx="60" cy="60" r="52" class="bg"/><circle cx="60" cy="60" r="52" class="fg" stroke-dasharray="326.7" stroke-dashoffset="326.7"/></svg>
          <div><b class="sw-tl">${mode === 'idle' ? d.focus.preset + ':00' : SW.fmtMMSS(F.left)}</b><span class="sw-tm">${mode === 'idle' ? 'Ready when you are' : mode === 'break' ? 'Break time' : mode === 'paused' ? 'Paused' : 'Focusing together'}</span></div></div>
        ${mode === 'idle' ? `<div class="sw-chips">${[[25, 5], [45, 10], [50, 10], [15, 3]].map(([a, b]) => `<button data-p="${a}" class="${d.focus.preset === a ? 'on' : ''}">${a} / ${b}</button>`).join('')}<label class="sw-custom">Custom <input type="number" min="1" max="180" value="${d.focus.preset}"> min</label></div>
          <button class="sw-big" data-f="start">Start focus session</button>`
        : `<div class="sw-row">${mode === 'paused' ? '<button data-f="resume">Resume</button>' : mode === 'break' ? '<button data-f="skip">Skip break</button>' : '<button data-f="pause">Pause</button>'}<button data-f="stop" class="ghost">${mode === 'break' ? 'Done' : 'End session'}</button></div>`}
        <div class="sw-goal"><span>Today</span><b>${today} / ${d.focus.dailyGoal} min</b><div class="sw-meter"><i style="width:${Math.min(100, (today / d.focus.dailyGoal) * 100)}%"></i></div></div>
        <div class="sw-goal"><span>This week</span><b>${week} / ${d.focus.weeklyGoal} min</b><div class="sw-meter e"><i style="width:${Math.min(100, (week / d.focus.weeklyGoal) * 100)}%"></i></div></div>
        <details><summary>Goals &amp; history</summary>
          <label class="sw-in">Daily goal <input type="number" data-g="dailyGoal" min="5" max="720" value="${d.focus.dailyGoal}"> min</label>
          <label class="sw-in">Weekly goal <input type="number" data-g="weeklyGoal" min="10" max="5000" value="${d.focus.weeklyGoal}"> min</label>
          <ul class="sw-hist">${d.focus.history.slice(-6).reverse().map((x) => `<li>${SW.fmtDay(x.at)} ${SW.fmtTime(x.at)} — ${x.min} min ${x.done ? '✅' : '(stopped early)'}</li>`).join('') || '<li>No sessions yet.</li>'}</ul></details>
        <p class="sw-hint">${E(d.name)} studies at a tiny desk while you focus, and celebrates when you finish.</p></div>`);
      el.addEventListener('click', (e) => {
        const b = e.target.closest('button'); if (!b) return;
        if (b.dataset.p) { d.focus.preset = +b.dataset.p; this.store.save(); this.render(); }
        const f = b.dataset.f; if (!f) return;
        if (f === 'start') { const m = +el.querySelector('.sw-custom input').value || d.focus.preset; F.start(m, m >= 45 ? 10 : 5); }
        if (f === 'pause') F.pause(); if (f === 'resume') F.resume(); if (f === 'stop') F.stop(); if (f === 'skip') F.skipBreak();
      });
      el.querySelectorAll('[data-g]').forEach((i) => (i.onchange = () => { d.focus[i.dataset.g] = SW.clamp(+i.value || 1, 1, 5000); this.store.save(); }));
      const ci = el.querySelector('.sw-custom input'); if (ci) ci.onchange = () => { d.focus.preset = SW.clamp(+ci.value || 25, 1, 180); this.store.save(); };
      setTimeout(() => this.updTimer(), 0);
      return el;
    },
    updTimer() {
      const F = this.focus, el = this.body; const tl = el.querySelector('.sw-tl'), fg = el.querySelector('.sw-ring .fg'); if (!tl || !fg) return;
      if (F.mode !== 'idle') tl.textContent = SW.fmtMMSS(F.left);
      fg.style.strokeDashoffset = (326.7 * (1 - (F.mode === 'idle' ? 0 : F.progress))).toFixed(1);
      fg.classList.toggle('brk', F.mode === 'break');
    },
    tab_tasks() {
      const d = this.d, T = this.tasks, now = Date.now();
      const el = h(`<div class="sw-tasks">
        <form class="sw-add"><input name="t" placeholder="Add a task… (try “essay draft friday at 5pm”)" autocomplete="off"><button>Add</button></form>
        <ul class="sw-list">${T.sorted().map((t) => `<li class="${t.done ? 'done' : ''}" data-id="${t.id}"><button class="ck" aria-label="Done">${t.done ? '✔' : ''}</button><span>${E(t.text)}</span>${t.due ? `<em class="${!t.done && t.due < now ? 'late' : ''}">${SW.fmtDay(t.due)} ${SW.fmtTime(t.due)}</em>` : ''}<button class="rm" aria-label="Delete">×</button></li>`).join('') || '<li class="empty">Nothing here yet. Add something, or ask: “remind me to call mom at 6”.</li>'}</ul>
        ${d.tasks.some((t) => t.done) ? '<button class="sw-link" data-a="clear">Clear finished</button>' : ''}
        <h4>Daily routine</h4>
        <label class="sw-in">Wake-up alarm <input type="time" data-r="wake" value="${d.routine.wake}"></label>
        <label class="sw-in">Bedtime reminder <input type="time" data-r="bed" value="${d.routine.bed}"></label>
        <ul class="sw-morning">${d.routine.morning.map((m, i) => `<li><label><input type="checkbox" data-m="${i}" ${d.routine.checked && d.routine.checked.day === SW.dayKey(now) && d.routine.checked.i.includes(i) ? 'checked' : ''}> ${E(m)}</label></li>`).join('')}</ul>
        <p class="sw-hint">${this.host.reminderNote || ''}</p></div>`);
      el.querySelector('.sw-add').onsubmit = (e) => { e.preventDefault(); const v = e.target.t.value.trim(); if (!v) return; const x = SW.extractTime(v); T.add(x.text ? x.text[0].toUpperCase() + x.text.slice(1) : v, x.due); SW.Analytics.track('task_add', { via: 'list' }); if (x.due) this.host.permission && this.host.permission(); };
      el.querySelector('.sw-list').onclick = (e) => { const li = e.target.closest('li[data-id]'); if (!li) return; if (e.target.closest('.ck')) { const t = T.toggle(li.dataset.id); } else if (e.target.closest('.rm')) T.remove(li.dataset.id); };
      const cl = el.querySelector('[data-a=clear]'); if (cl) cl.onclick = () => T.clearDone();
      el.querySelectorAll('[data-r]').forEach((i) => (i.onchange = () => { d.routine[i.dataset.r] = i.value; d.routine.fired = {}; this.store.save(); this.toast(i.value ? 'Saved — ' + i.value : 'Turned off'); }));
      el.querySelectorAll('[data-m]').forEach((i) => (i.onchange = () => { const k = SW.dayKey(Date.now()); if (!d.routine.checked || d.routine.checked.day !== k) d.routine.checked = { day: k, i: [] }; const n = +i.dataset.m; if (i.checked) { d.routine.checked.i.push(n); this.goo.setExpr('happy', 1); } else d.routine.checked.i = d.routine.checked.i.filter((x) => x !== n); this.store.save(); }));
      setTimeout(() => { const i = el.querySelector('.sw-add input'); if (i && this.platform === 'desktop') i.focus(); }, 30);
      return el;
    },
    tab_style() {
      const d = this.d, C = SW.Prog.CATALOG, req = (r) => (typeof r === 'number' ? `Friendship ${r}` : r === 'focus1' ? 'Finish 1 focus session' : 'Finish 5 focus sessions');
      const row = (slot, title, none) => `<h4>${title}</h4><div class="sw-items" data-slot="${slot}">${none ? `<button data-id="" class="${!d.wear[slot] ? 'on' : ''}">None</button>` : ''}${Object.keys(C[slot]).map((id) => { const [label, r] = C[slot][id], got = d.unlocked[slot].includes(id), on = slot === 'tint' ? d.tint === id : ['wall', 'rug', 'plant', 'poster'].includes(slot) ? d.room[slot] === id : d.wear[slot] === id; return `<button data-id="${id}" class="${on ? 'on' : ''} ${got ? '' : 'lock'}" ${got ? '' : `title="${req(r)}"`}>${slot === 'tint' ? `<i style="background:${SW.TINTS[id].c[2]}"></i>` : ''}${got ? label : '🔒 ' + label}<small>${got ? '' : req(r)}</small></button>`; }).join('')}</div>`;
      const el = h(`<div class="sw-style">${row('tint', 'Color')}${row('hat', 'Head', 1)}${row('face', 'Face', 1)}${row('neck', 'Neck', 1)}
        ${this.platform === 'mobile' ? `${row('wall', 'Room — wallpaper')}${row('rug', 'Room — rug')}${row('plant', 'Room — plant')}${row('poster', 'Room — poster')}<label class="sw-in"><input type="checkbox" data-lamp ${d.room.lamp ? 'checked' : ''}> Lamp on</label>` : ''}
        <p class="sw-hint">New items unlock as your friendship grows. No grinding needed — just hang out.</p></div>`);
      el.onclick = (e) => {
        const b = e.target.closest('button'); if (!b) return; const slot = b.parentNode.dataset.slot, id = b.dataset.id;
        if (b.classList.contains('lock')) { this.toast('Unlocks at: ' + req(C[slot][id][1])); return; }
        if (slot === 'tint') d.tint = id; else if (['wall', 'rug', 'plant', 'poster'].includes(slot)) d.room[slot] = id; else d.wear[slot] = id || null;
        this.goo.tint = d.tint; this.goo.wear = Object.assign({}, d.wear); this.goo.setExpr('happy', 1.2); this.goo.impulse(1.4); this.store.save(); SW.Analytics.track('customize', { slot, id }); this.render(); this.host.styleChanged && this.host.styleChanged();
      };
      const lamp = el.querySelector('[data-lamp]'); if (lamp) lamp.onchange = () => { d.room.lamp = lamp.checked; this.store.save(); };
      return el;
    },
    tab_settings() {
      const d = this.d, s = d.settings, desk = this.platform === 'desktop';
      const el = h(`<div class="sw-settings">
        <label class="sw-in">Name <input data-name value="${E(d.name)}" maxlength="16"></label>
        <label class="sw-tg"><input type="checkbox" data-s="sound" ${s.sound ? 'checked' : ''}> Sounds</label>
        <label class="sw-tg"><input type="checkbox" data-s="quiet" ${s.quiet ? 'checked' : ''}> Quiet mode <small>(no chatter, fewer tricks)</small></label>
        <label class="sw-in">How often ${E(d.name)} chats <select data-s="chatty">${['Never', 'Rarely', 'Sometimes', 'Often'].map((l, i) => `<option value="${i}" ${s.chatty === i ? 'selected' : ''}>${l}</option>`).join('')}</select></label>
        ${desk ? `<label class="sw-in">Size <select data-s="size">${[['1', 'Small'], ['1.3', 'Medium'], ['1.7', 'Large']].map(([v, l]) => `<option value="${v}" ${String(s.size) === v ? 'selected' : ''}>${l}</option>`).join('')}</select></label>
          <label class="sw-tg"><input type="checkbox" data-s="onTop" ${s.onTop ? 'checked' : ''}> Stay on top of other windows</label>
          <label class="sw-tg"><input type="checkbox" data-s="startup" ${s.startup ? 'checked' : ''}> Open when I log in</label>
          <div class="sw-row"><button data-a="hide">Hide for 30 min</button></div>` : ''}
        <h4>AI helpers</h4>
        <p class="sw-hint">${E(d.name)} handles reminders, timers and plans by itself, for free. For bigger questions it hands off to <b>your own</b> Claude or ChatGPT account, so there’s no extra AI bill. It sends only your question, plus your current plan and today’s tasks as context, and only when you click.</p>
        <label class="sw-in">When I ask something big <select data-s="ai"><option value="ask" ${s.ai === 'ask' ? 'selected' : ''}>Let me choose</option><option value="claude" ${s.ai === 'claude' ? 'selected' : ''}>Open Claude</option><option value="chatgpt" ${s.ai === 'chatgpt' ? 'selected' : ''}>Open ChatGPT</option></select></label>
        ${desk ? `<div class="sw-aicard"><b>Talk to ${E(d.name)} from Claude</b><span class="${s.claudeLast && Date.now() - s.claudeLast < 864e5 * 7 ? 'ok' : ''}">${s.claudeLast ? 'Connected — last used ' + SW.fmtDay(s.claudeLast).toLowerCase() : 'Not connected yet'}</span>
          <p class="sw-hint">Install the “Goo for Claude” extension in the Claude desktop app. Then you can chat with Claude and it can plan focus sessions, add reminders and talk through ${E(d.name)} on your screen — using your Claude plan.</p>
          <div class="sw-row"><button data-a="claudeext">How to connect</button></div>
          <label class="sw-tg"><input type="checkbox" data-s="claudeBridge" ${s.claudeBridge !== false ? 'checked' : ''}> Allow Claude to connect</label>
          <label class="sw-tg"><input type="checkbox" data-s="aiWrite" ${s.aiWrite !== false ? 'checked' : ''}> Let Claude add tasks and start timers <small>(off = look &amp; talk only)</small></label></div>` : ''}
        ${desk ? `<h4>Focus guard</h4>
          <label class="sw-tg"><input type="checkbox" data-s="guard" ${s.guard ? 'checked' : ''}> Watch for distractions during focus sessions</label>
          <label class="sw-in">When I drift <select data-s="lock"><option value="nudge" ${s.lock !== 'strict' ? 'selected' : ''}>Gentle nudge</option><option value="strict" ${s.lock === 'strict' ? 'selected' : ''}>Strict: slime it &amp; take me back</option></select></label>
          <p class="sw-hint">Only while a focus session is running, ${E(d.name)} checks which app or website is in front (its name, window title and web address — never the screen, never what you type) and compares it to the list below. Nothing is saved or sent. Strict mode covers the distracting window in goo, blocks clicks on it and switches you back to your work tab; you can always take a break or end the session. Your Mac will ask for permission the first time.</p>
          <label class="sw-in" style="align-items:flex-start;flex-direction:column;gap:4px">Distraction list <textarea data-dl rows="2" style="width:100%;border-radius:10px;border:1.5px solid var(--line);padding:6px 8px;font:inherit;font-size:13px">${E(s.distract || 'youtube, netflix, tiktok, instagram, reddit, twitter, x.com, facebook, twitch, hulu, disneyplus, primevideo, steam, roblox, minecraft')}</textarea></label>` : ''}
        <label class="sw-tg"><input type="checkbox" data-s="checkins" ${s.checkins !== false ? 'checked' : ''}> Gentle check-ins (“Want to focus together?”)</label>
        <label class="sw-tg"><input type="checkbox" data-s="honesty" ${s.honesty !== false ? 'checked' : ''}> Honesty check when I tick off a step <small>(${E(d.name)} asks if it was too fast or you were away)</small></label>
        <h4>Memory &amp; privacy</h4>
        <p class="sw-hint">Everything ${E(d.name)} knows lives only on this device: your tasks, focus history, treasures and settings. Nothing is uploaded, and ${E(d.name)} never looks at your screen, camera or messages.</p>
        <label class="sw-tg"><input type="checkbox" data-s="memory" ${s.memory ? 'checked' : ''}> Let ${E(d.name)} remember greetings and when you were last here</label>
        <h4>Move ${E(d.name)} to another device</h4>
        <p class="sw-hint">Copy this companion code on one device and paste it on the other. Accounts and automatic sync are planned.</p>
        <div class="sw-row"><button data-a="export">Copy companion code</button><button data-a="import" class="ghost">Paste a code</button></div>
        <h4>For user tests</h4>
        <div class="sw-row"><button data-a="log" class="ghost">Download test log</button><button data-a="reset" class="danger">Start over</button></div>
        <p class="sw-hint">Sparkwire Companions prototype · ${desk ? 'desktop' : 'phone'} build</p></div>`);
      const dl = el.querySelector('[data-dl]'); if (dl) dl.onchange = () => { s.distract = dl.value.slice(0, 600); this.store.save(); };
      el.querySelector('[data-name]').onchange = (e) => { d.name = e.target.value.trim().slice(0, 16) || 'Goo'; this.store.save(); this.renderHead(); this.panel.querySelector('.sw-ask input').placeholder = `Ask ${d.name}…`; };
      el.querySelectorAll('[data-s]').forEach((i) => (i.onchange = () => {
        const k = i.dataset.s; s[k] = i.type === 'checkbox' ? i.checked : k === 'ai' || k === 'lock' ? i.value : +i.value;
        if (k === 'sound') SW.Sound.enabled = s.sound; this.store.save(); this.host.settingsChanged && this.host.settingsChanged(k); SW.Analytics.track('setting', { k, v: s[k] });
      }));
      el.onclick = async (e) => {
        const b = e.target.closest('button[data-a]'); if (!b) return; const a = b.dataset.a;
        if (a === 'hide') { this.close(); this.host.hideFor(30); }
        if (a === 'claudeext') { this.host.claudeHelp ? this.host.claudeHelp() : this.toast('Open the README for setup steps'); }
        if (a === 'export') { const code = this.store.exportCode(); try { await navigator.clipboard.writeText(code); this.toast('Companion code copied!'); } catch (err) { prompt('Copy this companion code:', code); } SW.Analytics.track('export_code'); }
        if (a === 'import') { const code = prompt('Paste the companion code from your other device:'); if (!code) return; try { this.store.importCode(code); this.toast('Welcome back, ' + this.store.data.name + '!'); setTimeout(() => location.reload(), 600); } catch (err) { this.toast(err.message); } }
        if (a === 'log') this.host.download('sparkwire-test-log.json', SW.Analytics.export());
        if (a === 'reset') { if (confirm('Start over with a brand-new companion? This erases everything saved on this device.')) { this.store.reset(); SW.Analytics.clear(); location.reload(); } }
      };
      return el;
    },

    /* ---------- first run ---------- */
    adopt(done) {
      const el = h(`<div class="sw-adopt"><div class="sw-card"><h2>A little jelly found you!</h2><p>It’s friendly, curious and a tiny bit clumsy. It wants to keep you company while you study, work and wind down.</p>
        <label>Give it a name <input value="Goo" maxlength="16"></label><button class="sw-big">Adopt</button><small>Everything stays on this device.</small></div></div>`);
      this.root.appendChild(el);
      const go = () => { const v = el.querySelector('input').value.trim() || 'Goo'; this.d.name = v.slice(0, 16); this.d.adopted = true; this.d.adoptedAt = Date.now(); this.store.save(true); el.remove(); SW.Analytics.track('adopt', { renamed: v !== 'Goo' }); this.renderHead(); done && done(); };
      el.querySelector('button').onclick = go; el.querySelector('input').onkeydown = (e) => { if (e.key === 'Enter') go(); };
      this.host.panelChanged && this.host.panelChanged(true);
    },
  };
  SW.UI = UI;
})(window.SW);
