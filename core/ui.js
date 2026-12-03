/* Shared companion panel: Care, Focus, Tasks, Style, Settings + the "Ask Gloo" command bar, speech bubble and toasts.
   The desktop overlay shows it as a floating card next to Gloo; the phone app shows it as a bottom sheet. */
(function (SW) {
  const $ = (s, r = document) => r.querySelector(s);
  const h = (html) => {
    const t = document.createElement('template');
    t.innerHTML = html.trim();
    return t.content.firstElementChild;
  };
  const E = SW.esc;

  const UI = {
    tab: 'focus',
    open_: false,
    init(o) {
      Object.assign(this, o); // root, platform, store, brain, goo, focus, tasks, host
      this.d = this.store.data;
      this.bubbleEl = h('<div class="sw-bubble" aria-live="polite"></div>');
      this.root.appendChild(this.bubbleEl);
      this.toastEl = h('<div class="sw-toast"></div>');
      this.root.appendChild(this.toastEl);
      this.panel = h(`<div class="sw-panel ${this.platform}" role="dialog" aria-label="Companion menu">
        <header class="sw-head"><div class="sw-who"><b class="sw-name"></b><span class="sw-lvl"></span></div><div class="sw-bar"><i></i></div><button class="sw-x" aria-label="Close"><svg viewBox="0 0 24 24" width="16" height="16" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round"><path d="M6 6l12 12M18 6L6 18"/></svg></button></header>
        <form class="sw-ask"><input name="q" autocomplete="off" placeholder="Ask ${E(this.d.name)}"><button aria-label="Send"><svg viewBox="0 0 24 24" width="16" height="16" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M5 12h14M13 6l6 6-6 6"/></svg></button></form>
        <nav class="sw-tabs">${(this.platform === 'mobile'
          ? [
              ['focus', 'Focus'],
              ['tasks', 'Tasks'],
              ['stats', 'Stats'],
              ['settings', 'Settings'],
            ]
          : [
              ['focus', 'Focus'],
              ['tasks', 'Tasks'],
              ['settings', 'Settings'],
            ]
        )
          .map(([k, l]) => `<button data-tab="${k}">${l}</button>`)
          .join('')}</nav>
        <section class="sw-body"></section></div>`);
      this.root.appendChild(this.panel);
      this.panel.querySelector('.sw-x').onclick = () => this.close();
      this.panel.querySelector('.sw-tabs').onclick = (e) => {
        const b = e.target.closest('button');
        if (b) {
          this.tab = b.dataset.tab;
          this.render();
          SW.Sound.play('click');
        }
      };
      this.panel.querySelector('.sw-ask').onsubmit = (e) => {
        e.preventDefault();
        const i = e.target.q;
        this.command(i.value);
        i.value = '';
      };
      this.body = this.panel.querySelector('.sw-body');
      this.focus.on('change', () => {
        if (this.open_ && this.tab === 'focus') this.render();
      });
      this.tasks.on('change', () => {
        if (this.open_ && this.tab === 'tasks') this.render();
      });
      setInterval(() => {
        if (this.open_ && this.tab === 'focus' && this.focus.mode !== 'idle') this.updTimer();
      }, 500);
      this.renderHead();
    },
    isOpen() {
      return this.open_;
    },
    open(tab) {
      if (tab) this.tab = { care: 'focus', style: 'settings' }[tab] || tab;
      this.open_ = true;
      this.panel.classList.add('on');
      this.render();
      SW.Analytics.track('panel_open', { tab: this.tab });
      this.host.panelChanged && this.host.panelChanged(true);
    },
    close() {
      this.open_ = false;
      this.panel.classList.remove('on');
      this.host.panelChanged && this.host.panelChanged(false);
    },
    toggle(tab) {
      this.open_ && (!tab || tab === this.tab) ? this.close() : this.open(tab);
    },
    renderHead() {
      const F = this.focus,
        today = F.minutesOn(0),
        goal = this.d.focus.dailyGoal;
      this.panel.querySelector('.sw-name').textContent = this.d.name;
      this.panel.querySelector('.sw-lvl').textContent = `${today} of ${goal} min today`;
      this.panel.querySelector('.sw-bar i').style.width = Math.min(100, Math.round((today / goal) * 100)) + '%';
      this.panel.querySelectorAll('.sw-tabs button').forEach((b) => b.classList.toggle('on', b.dataset.tab === this.tab));
    },
    render() {
      this.renderHead();
      this.body.innerHTML = '';
      this.body.appendChild(this['tab_' + this.tab]());
      const aiEl = this.body.querySelector('[data-aistat]');
      if (aiEl && this.host.ai)
        this.host.ai.status(true).then((st) => {
          const auto = this.host.ai.setup && st.setup && st.setup.supported;
          aiEl.textContent =
            st.running && st.model
              ? `Using ${st.model} on this computer${st.vision ? ', which can read your screen' : ' (text only: gemma3:4b can also read your screen)'}.`
              : auto
                ? st.setup.busy
                  ? 'Setting up… '
                  : `Not set up yet. One download, about ${st.setup.gb} GB. `
                : !st.running
                  ? 'No AI found. Install Ollama (ollama.com), then run “ollama pull gemma3:4b”.'
                  : 'Ollama is running. Run “ollama pull gemma3:4b” in Terminal to add a model.';
          if (auto && !(st.running && st.model)) {
            const b = document.createElement('a');
            b.href = '#';
            b.textContent = st.setup.busy ? 'See progress' : 'Set it up';
            b.onclick = (e) => {
              e.preventDefault();
              this.close();
              SW.Cards.aiSetup(st, undefined, {});
            };
            aiEl.appendChild(b);
          }
        });
      this.body.scrollTop = 0;
    },

    /* ---------- speech bubble & toasts ---------- */
    say(text, ms = 3500) {
      const b = this.bubbleEl;
      b.textContent = text;
      b.classList.add('on');
      clearTimeout(this._bt);
      this._bt = setTimeout(() => b.classList.remove('on'), ms);
      this.host.bubbleChanged && this.host.bubbleChanged(true, ms);
    },
    placeBubble(x, y, W) {
      const b = this.bubbleEl,
        w = b.offsetWidth || 200;
      const left = SW.clamp(x - w / 2, 8, (W || innerWidth) - w - 8);
      b.style.transform = `translate(${left}px, ${y - b.offsetHeight - 14}px)`;
      b.style.setProperty('--tail', SW.clamp(x - left, 18, w - 18) + 'px');
    },
    toast(text, ms = 2600) {
      const t = this.toastEl;
      t.textContent = text;
      t.classList.add('on');
      clearTimeout(this._tt);
      this._tt = setTimeout(() => t.classList.remove('on'), ms);
    },

    /* ---------- "Ask Gloo" ---------- */
    command(text) {
      const r = SW.parseCommand(text);
      SW.Analytics.track('command', { type: r.type });
      const B = this.brain;
      switch (r.type) {
        case 'empty':
          return;
        case 'remind': {
          const t = this.tasks.add(r.text, r.due);
          this.say(
            `Okay! I’ll remind you to ${t.text.toLowerCase()} ${SW.fmtDay(t.due).toLowerCase()} at ${SW.fmtTime(t.due)}.${r.guessed ? ' (I guessed one hour — add a time to change it.)' : ''}`,
            5000,
          );
          this.goo.setExpr('happy', 1.5);
          SW.Analytics.track('task_add', { via: 'ask', reminder: true });
          this.host.permission && this.host.permission();
          break;
        }
        case 'add': {
          this.tasks.add(r.text, r.due);
          this.say(`Added “${r.text}” to your list!`, 3500);
          this.goo.setExpr('happy', 1.2);
          SW.Analytics.track('task_add', { via: 'ask' });
          break;
        }
        case 'today': {
          const L = this.tasks.today();
          this.say(
            L.length
              ? `Today: ${L.slice(0, 4)
                  .map((t) => t.text + (t.due ? ' (' + SW.fmtTime(t.due) + ')' : ''))
                  .join(' • ')}${L.length > 4 ? ` • +${L.length - 4} more` : ''}`
              : 'Nothing on your list today. Want to add something?',
            7000,
          );
          this.open('tasks');
          break;
        }
        case 'focus': {
          const m = r.min || this.d.focus.preset;
          if (SW.Cards && SW.Cards.el) {
            this.close();
            SW.Cards.askPlan(undefined, r.min);
            break;
          }
          this.focus.start(m, m >= 45 ? 10 : 5);
          this.open('focus');
          break;
        }
        case 'focusStop':
          SW.Cards.leave('stop');
          break;
        case 'wake':
          this.d.routine.wake = r.hhmm;
          this.store.save();
          this.say(`Morning alarm set for ${r.hhmm}. I’ll do my best wake-up wobble!`, 4500);
          break;
        case 'bed':
          this.d.routine.bed = r.hhmm;
          this.store.save();
          this.say(`Bedtime reminder set for ${r.hhmm}.`, 4000);
          break;
        case 'chat':
          B.chat(r.key);
          break;
        default:
          if (SW.Cards && SW.Cards.el) {
            this.close();
            const pref = this.d.settings.ai;
            if (pref === 'claude' || pref === 'chatgpt') SW.Cards.askAI(pref, text);
            else SW.Cards.aiHelp(text);
          } else B.say('unknown', null, 5000, true);
      }
      if (this.open_ && this.tab !== 'focus') this.render();
      else this.renderHead();
    },

    /* ---------- tabs ---------- */
    tab_focus() {
      const F = this.focus,
        d = this.d,
        today = F.minutesOn(0),
        week = F.weekMinutes();
      const mode = F.mode;
      const el = h(`<div class="sw-focus">
        <div class="sw-ring"><svg viewBox="0 0 120 120"><circle cx="60" cy="60" r="52" class="bg"/><circle cx="60" cy="60" r="52" class="fg" stroke-dasharray="326.7" stroke-dashoffset="326.7"/></svg>
          <div><b class="sw-tl">${mode === 'idle' ? d.focus.preset + ':00' : SW.fmtMMSS(F.left)}</b><span class="sw-tm">${mode === 'idle' ? 'Ready' : mode === 'break' ? 'Break' : mode === 'paused' ? 'Paused' : 'Focusing'}</span></div></div>
        ${
          mode === 'idle'
            ? `<div class="sw-chips">${[
                [25, 5],
                [45, 10],
                [50, 10],
                [15, 3],
              ]
                .map(([a, b]) => `<button data-p="${a}" class="${d.focus.preset === a ? 'on' : ''}">${a} / ${b}</button>`)
                .join(
                  '',
                )}<label class="sw-custom">Custom <input type="number" min="1" max="180" value="${d.focus.preset}"> min</label></div>
          <button class="sw-big" data-f="start">Start</button>`
            : `<div class="sw-row">${mode === 'paused' ? '<button data-f="resume">Resume</button>' : mode === 'break' ? '<button data-f="skip">Skip break</button>' : '<button data-f="pause">Pause</button>'}<button data-f="stop" class="ghost">${mode === 'break' ? 'Done' : 'End session'}</button></div>`
        }
        <div class="sw-goal"><span>Today</span><b>${today} / ${d.focus.dailyGoal} min</b><div class="sw-meter"><i style="width:${Math.min(100, (today / d.focus.dailyGoal) * 100)}%"></i></div></div>
        <div class="sw-goal"><span>This week</span><b>${week} / ${d.focus.weeklyGoal} min</b><div class="sw-meter e"><i style="width:${Math.min(100, (week / d.focus.weeklyGoal) * 100)}%"></i></div></div>
        <details><summary>Goals</summary>
          <label class="sw-in">Daily goal <input type="number" data-g="dailyGoal" min="5" max="720" value="${d.focus.dailyGoal}"> min</label>
          <label class="sw-in">Weekly goal <input type="number" data-g="weeklyGoal" min="10" max="5000" value="${d.focus.weeklyGoal}"> min</label></details>
        <button class="sw-statslink" data-f="stats">See your study stats</button>
        </div>`);
      el.addEventListener('click', (e) => {
        const b = e.target.closest('button');
        if (!b) return;
        if (b.dataset.p) {
          d.focus.preset = +b.dataset.p;
          this.store.save();
          this.render();
        }
        const f = b.dataset.f;
        if (!f) return;
        if (f === 'start') {
          const m = +el.querySelector('.sw-custom input').value || d.focus.preset;
          F.start(m, m >= 45 ? 10 : 5);
        }
        if (f === 'stats') {
          if (this.host.openStats) this.host.openStats();
          else this.open('stats');
          return;
        }
        if (f === 'pause' || f === 'stop') {
          this.close();
          return SW.Cards.leave(f);
        }
        if (f === 'resume') F.resume();
        if (f === 'skip') F.skipBreak();
      });
      el.querySelectorAll('[data-g]').forEach(
        (i) =>
          (i.onchange = () => {
            d.focus[i.dataset.g] = SW.clamp(+i.value || 1, 1, 5000);
            this.store.save();
          }),
      );
      const ci = el.querySelector('.sw-custom input');
      if (ci)
        ci.onchange = () => {
          d.focus.preset = SW.clamp(+ci.value || 25, 1, 180);
          this.store.save();
        };
      setTimeout(() => this.updTimer(), 0);
      return el;
    },
    updTimer() {
      const F = this.focus,
        el = this.body;
      const tl = el.querySelector('.sw-tl'),
        fg = el.querySelector('.sw-ring .fg');
      if (!tl || !fg) return;
      if (F.mode !== 'idle') tl.textContent = SW.fmtMMSS(F.left);
      fg.style.strokeDashoffset = (326.7 * (1 - (F.mode === 'idle' ? 0 : F.progress))).toFixed(1);
      fg.classList.toggle('brk', F.mode === 'break');
    },
    tab_stats() {
      const el = h('<div class="sw-stats"></div>');
      SW.Stats.render(el, this.d, { days: 7, compact: true });
      return el;
    },
    tab_tasks() {
      const d = this.d,
        T = this.tasks,
        now = Date.now();
      const el = h(`<div class="sw-tasks">
        <form class="sw-add"><input name="t" placeholder="Add a task" autocomplete="off"><button>Add</button></form>
        <ul class="sw-list">${
          T.sorted()
            .map(
              (t) =>
                `<li class="${t.done ? 'done' : ''}" data-id="${t.id}"><button class="ck" aria-label="Done">${t.done ? '<svg viewBox="0 0 24 24" width="14" height="14" fill="none" stroke="currentColor" stroke-width="3" stroke-linecap="round" stroke-linejoin="round"><path d="M5 12.5l4.5 4.5L19 7.5"/></svg>' : ''}</button><span>${E(t.text)}</span>${t.due ? `<em class="${!t.done && t.due < now ? 'late' : ''}">${SW.fmtDay(t.due)} ${SW.fmtTime(t.due)}</em>` : ''}<button class="rm" aria-label="Delete"><svg viewBox="0 0 24 24" width="14" height="14" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round"><path d="M6 6l12 12M18 6L6 18"/></svg></button></li>`,
            )
            .join('') || '<li class="empty">No tasks yet.</li>'
        }</ul>
        ${d.tasks.some((t) => t.done) ? '<button class="sw-link" data-a="clear">Clear finished</button>' : ''}
        <h4>Daily routine</h4>
        <label class="sw-in">Wake-up alarm <input type="time" data-r="wake" value="${d.routine.wake}"></label>
        <label class="sw-in">Bedtime reminder <input type="time" data-r="bed" value="${d.routine.bed}"></label>
        <ul class="sw-morning">${d.routine.morning.map((m, i) => `<li><label><input type="checkbox" data-m="${i}" ${d.routine.checked && d.routine.checked.day === SW.dayKey(now) && d.routine.checked.i.includes(i) ? 'checked' : ''}> ${E(m)}</label></li>`).join('')}</ul>
        <p class="sw-hint">${this.host.reminderNote || ''}</p></div>`);
      el.querySelector('.sw-add').onsubmit = (e) => {
        e.preventDefault();
        const v = e.target.t.value.trim();
        if (!v) return;
        const x = SW.extractTime(v);
        T.add(x.text ? x.text[0].toUpperCase() + x.text.slice(1) : v, x.due);
        SW.Analytics.track('task_add', { via: 'list' });
        if (x.due) this.host.permission && this.host.permission();
      };
      el.querySelector('.sw-list').onclick = (e) => {
        const li = e.target.closest('li[data-id]');
        if (!li) return;
        if (e.target.closest('.ck')) {
          const t = T.toggle(li.dataset.id);
        } else if (e.target.closest('.rm')) T.remove(li.dataset.id);
      };
      const cl = el.querySelector('[data-a=clear]');
      if (cl) cl.onclick = () => T.clearDone();
      el.querySelectorAll('[data-r]').forEach(
        (i) =>
          (i.onchange = () => {
            d.routine[i.dataset.r] = i.value;
            d.routine.fired = {};
            this.store.save();
            this.toast(i.value ? 'Saved' : 'Turned off');
          }),
      );
      el.querySelectorAll('[data-m]').forEach(
        (i) =>
          (i.onchange = () => {
            const k = SW.dayKey(Date.now());
            if (!d.routine.checked || d.routine.checked.day !== k) d.routine.checked = { day: k, i: [] };
            const n = +i.dataset.m;
            if (i.checked) {
              d.routine.checked.i.push(n);
              this.goo.setExpr('happy', 1);
            } else d.routine.checked.i = d.routine.checked.i.filter((x) => x !== n);
            this.store.save();
          }),
      );
      setTimeout(() => {
        const i = el.querySelector('.sw-add input');
        if (i && this.platform === 'desktop') i.focus();
      }, 30);
      return el;
    },
    tab_settings() {
      const d = this.d,
        s = d.settings,
        desk = this.platform === 'desktop',
        lk = this.host.strictActive && this.host.strictActive() ? ' disabled' : ''; // a strict session can't be loosened halfway
      const el = h(`<div class="sw-settings">
        <label class="sw-in">Name <input data-name value="${E(d.name)}" maxlength="16"></label>
        <label class="sw-tg"><span>Sounds</span><input type="checkbox" data-s="sound" ${s.sound ? 'checked' : ''}></label>
        <label class="sw-tg"><span>Quiet mode</span><input type="checkbox" data-s="quiet" ${s.quiet ? 'checked' : ''}></label>
        <div class="sw-in"><span>Color</span><span class="sw-swatches">${Object.keys(SW.TINTS)
          .map(
            (id) =>
              `<button data-tint="${id}" class="${d.tint === id ? 'on' : ''}" title="${E(SW.Prog.CATALOG.tint[id] ? SW.Prog.CATALOG.tint[id][0] : id)}" style="background:${SW.TINTS[id].c[2]}"></button>`,
          )
          .join('')}</span></div>
        <label class="sw-in">How often ${E(d.name)} chats <select data-s="chatty">${['Never', 'Rarely', 'Sometimes', 'Often'].map((l, i) => `<option value="${i}" ${s.chatty === i ? 'selected' : ''}>${l}</option>`).join('')}</select></label>
        ${
          desk
            ? `<label class="sw-in">Size <select data-s="size">${[
                ['0.8', 'Small'],
                ['1', 'Medium'],
                ['1.25', 'Large'],
              ]
                .map(([v, l]) => `<option value="${v}" ${String(s.size) === v ? 'selected' : ''}>${l}</option>`)
                .join('')}</select></label>
          <label class="sw-tg"><span>Stay on top of other windows</span><input type="checkbox" data-s="onTop" ${s.onTop ? 'checked' : ''}></label>
          <label class="sw-tg"><span>Open when I log in</span><input type="checkbox" data-s="startup" ${s.startup ? 'checked' : ''}></label>
          <div class="sw-row"><button data-a="hide">Hide for 30 min</button></div>`
            : ''
        }
        <h4>Study help</h4>
        <label class="sw-tg"><span>Notice when I'm stuck</span><input type="checkbox" data-s="stuck" ${s.stuck !== false ? 'checked' : ''}></label>
        <label class="sw-tg"><span>Hints instead of answers</span><input type="checkbox" data-s="hints" ${s.hints !== false ? 'checked' : ''}></label>
        ${desk ? `<label class="sw-tg"><span>Include a screenshot when I ask for help</span><input type="checkbox" data-s="shot" ${s.shot ? 'checked' : ''}></label>` : ''}
        <p class="sw-hint">${desk ? `${E(d.name)} watches for long quiet stretches, lots of searching, or a step taking too long. It only uses which app or page is open and how long you've been idle.` : `${E(d.name)} checks in when a step takes much longer than planned.`}</p>
        <h4>AI</h4>
        <p class="sw-hint">Bigger questions open in your own Claude or ChatGPT, with your plan attached.</p>
        <label class="sw-in">Send questions to <select data-s="ai"><option value="ask" ${s.ai === 'ask' ? 'selected' : ''}>Let me choose</option><option value="claude" ${s.ai === 'claude' ? 'selected' : ''}>Open Claude</option><option value="chatgpt" ${s.ai === 'chatgpt' ? 'selected' : ''}>Open ChatGPT</option></select></label>
        ${
          desk
            ? `<div class="sw-aicard"><b>Talk to ${E(d.name)} from Claude</b><span class="${s.claudeLast && Date.now() - s.claudeLast < 864e5 * 7 ? 'ok' : ''}">${s.claudeLast ? 'Last used ' + SW.fmtDay(s.claudeLast).toLowerCase() : 'Not connected yet'}</span>
          <p class="sw-hint">Lets Claude add tasks, start timers and talk through ${E(d.name)}.</p>
          <div class="sw-row"><button data-a="claudeext">How to connect</button></div>
          <label class="sw-tg"><span>Allow Claude to connect</span><input type="checkbox" data-s="claudeBridge" ${s.claudeBridge !== false ? 'checked' : ''}></label>
          <label class="sw-tg"><span>Let Claude see my screen when I ask</span><input type="checkbox" data-s="claudeSee" ${s.claudeSee ? 'checked' : ''}></label>
          <label class="sw-tg"><span>Let Claude add tasks and start timers</span><input type="checkbox" data-s="aiWrite" ${s.aiWrite !== false ? 'checked' : ''}></label></div>`
            : ''
        }
        ${
          desk
            ? `<h4>Focus guard</h4>
          <label class="sw-tg"><span>Watch for distractions while focusing</span><input type="checkbox" data-s="guard" ${s.guard ? 'checked' : ''}${lk}></label>
          <label class="sw-in">When I drift <select data-s="lock"${lk}><option value="nudge" ${s.lock !== 'strict' ? 'selected' : ''}>Nudge me</option><option value="strict" ${s.lock === 'strict' ? 'selected' : ''}>Block it and take me back</option></select></label>
          <label class="sw-tg"><span>Let me end strict sessions early<small class="sw-sub">Only from your work, after a 10-second wait. Off: the session runs until the timer ends.</small></span><input type="checkbox" data-s="strictEnd" ${s.strictEnd !== false ? 'checked' : ''}${lk}></label>
          ${lk ? '<p class="sw-hint">Locked until this session ends.</p>' : ''}
          <p class="sw-hint">Only during focus, and only the name and address of the app or tab in front. Nothing is saved.</p>
          ${this.host.permSetup ? '<div class="sw-row"><button data-a="perms">Check permissions</button></div>' : ''}
          ${this.host.lastSeen && this.host.lastSeen() ? `<p class="sw-hint">Last window Gloo saw: <b>${E(this.host.lastSeen())}</b></p>` : ''}
          <label class="sw-tg"><span>Social media<small class="sw-sub">Instagram, TikTok, X, Facebook, Reddit, Snapchat, Threads</small></span><input type="checkbox" data-s="blockSocial" ${s.blockSocial !== false ? 'checked' : ''}${lk}></label>
          <label class="sw-tg"><span>Video and streaming<small class="sw-sub">YouTube, Netflix, Hulu, Twitch, Disney+, Prime Video, Max, Peacock, ESPN and more</small></span><input type="checkbox" data-s="blockVideo" ${s.blockVideo !== false ? 'checked' : ''}${lk}></label>
          <label class="sw-tg"><span>Games<small class="sw-sub">Steam, Roblox, Minecraft, Fortnite, Valorant, browser game sites</small></span><input type="checkbox" data-s="blockGames" ${s.blockGames !== false ? 'checked' : ''}${lk}></label>
          <label class="sw-tg"><span>Messaging<small class="sw-sub">Discord, WhatsApp, Telegram, Messenger, iMessage</small></span><input type="checkbox" data-s="blockChat" ${s.blockChat !== false ? 'checked' : ''}${lk}></label>
          <label class="sw-tg"><span>Allow music<small class="sw-sub">Spotify, Apple Music, YouTube Music, SoundCloud and focus music stay open</small></span><input type="checkbox" data-s="allowMusic" ${s.allowMusic !== false ? 'checked' : ''}${lk}></label>
          <label class="sw-in" style="align-items:flex-start;flex-direction:column;gap:4px">Also block <textarea data-dl rows="2" placeholder="slack, nytimes.com" style="width:100%;border-radius:10px;border:1.5px solid var(--line);padding:6px 8px;font:inherit;font-size:13px">${E(s.distract && s.distract.trim().toLowerCase() !== 'youtube, netflix, tiktok, instagram, reddit, twitter, x.com, facebook, twitch, hulu, disneyplus, primevideo, steam, roblox, minecraft' ? s.distract : '')}</textarea></label>`
            : ''
        }
        <label class="sw-tg"><span>Check-ins</span><input type="checkbox" data-s="checkins" ${s.checkins !== false ? 'checked' : ''}></label>
        <label class="sw-tg"><span>Ask what I did when I check off a step quickly</span><input type="checkbox" data-s="honesty" ${s.honesty !== false ? 'checked' : ''}></label>
        ${
          this.host.ai
            ? `<h4>Help from AI</h4>
        <p class="sw-hint" data-aistat>Checking for AI on this computer…</p>
        <label class="sw-tg"><span>Use the AI on this computer<small class="sw-sub">Free and private: it runs on your Mac or PC, nothing goes online</small></span><input type="checkbox" data-s="aiHelp" ${s.aiHelp !== false ? 'checked' : ''}></label>
        <label class="sw-tg"><span>Let it see my screen when I ask<small class="sw-sub">One picture of the window you're working in, only when you ask for help. Never saved.</small></span><input type="checkbox" data-s="aiScreen" ${s.aiScreen !== false ? 'checked' : ''}></label>`
            : ''
        }
        <h4>Privacy</h4>
        <p class="sw-hint">Everything stays on this device.</p>
        <label class="sw-tg"><span>Remember when I was last here</span><input type="checkbox" data-s="memory" ${s.memory ? 'checked' : ''}></label>
        ${
          desk
            ? `<label class="sw-tg"><span>Check for updates<small class="sw-sub">Asks GitHub if there’s a newer ${E(d.name)}. Nothing about you is sent.</small></span><input type="checkbox" data-s="updates" ${s.updates !== false ? 'checked' : ''}></label>
        <div class="sw-row"><button data-a="updates">Check now</button></div>`
            : ''
        }
        <h4>Move to another device</h4>
        ${this.host.phoneQR ? '<div class="sw-row"><button data-a="qr">Send to my phone</button></div>' : ''}
        ${this.host.tour ? '<div class="sw-row"><button data-a="tour">Take the tour</button></div>' : ''}
        <div class="sw-row"><button data-a="export">Copy companion code</button><button data-a="import" class="ghost">Paste a code</button></div>
        <h4>Testing</h4>
        <div class="sw-row"><button data-a="log" class="ghost">Download test log</button><button data-a="reset" class="danger">Start over</button></div>
        <p class="sw-hint">Gloo · prototype</p></div>`);
      const dl = el.querySelector('[data-dl]');
      if (dl)
        dl.onchange = () => {
          s.distract = dl.value.slice(0, 600);
          this.store.save();
        };
      el.querySelector('[data-name]').onchange = (e) => {
        d.name = e.target.value.trim().slice(0, 16) || 'Gloo';
        this.store.save();
        this.renderHead();
        this.panel.querySelector('.sw-ask input').placeholder = `Ask ${d.name}…`;
      };
      el.querySelectorAll('[data-s]').forEach(
        (i) =>
          (i.onchange = () => {
            const k = i.dataset.s;
            s[k] = i.type === 'checkbox' ? i.checked : k === 'ai' || k === 'lock' ? i.value : +i.value;
            if (k === 'sound') SW.Sound.enabled = s.sound;
            this.store.save();
            this.host.settingsChanged && this.host.settingsChanged(k);
            SW.Analytics.track('setting', { k, v: s[k] });
          }),
      );
      el.onclick = async (e) => {
        const b = e.target.closest('button[data-a]');
        if (!b) return;
        const a = b.dataset.a;
        if (a === 'hide') {
          this.close();
          this.host.hideFor(30);
        }
        if (a === 'qr') {
          this.close();
          this.host.phoneQR();
        }
        if (a === 'tour') {
          this.close();
          this.host.tour && this.host.tour(true);
        }
        if (a === 'perms') {
          this.close();
          this.host.permSetup && this.host.permSetup();
        }
        if (a === 'updates') {
          this.host.checkUpdates ? this.host.checkUpdates() : this.toast('Updates only work in the desktop app');
        }
        if (a === 'claudeext') {
          this.host.claudeHelp ? this.host.claudeHelp() : this.toast('Open the README for setup steps');
        }
        if (a === 'export') {
          const code = this.store.exportCode();
          try {
            await navigator.clipboard.writeText(code);
            this.toast('Code copied');
          } catch (err) {
            prompt('Copy this companion code:', code);
          }
          SW.Analytics.track('export_code');
        }
        if (a === 'import') {
          const code = prompt('Paste the companion code from your other device:');
          if (!code) return;
          try {
            this.store.importCode(code);
            this.toast('Welcome back, ' + this.store.data.name + '!');
            setTimeout(() => location.reload(), 600);
          } catch (err) {
            this.toast(err.message);
          }
        }
        if (a === 'log') this.host.download('gloo-test-log.json', SW.Analytics.export());
        if (a === 'reset') {
          if (confirm('Start over with a brand-new companion? This erases everything saved on this device.')) {
            this.store.reset();
            SW.Analytics.clear();
            location.reload();
          }
        }
      };
      el.querySelectorAll('[data-tint]').forEach(
        (b) =>
          (b.onclick = () => {
            d.tint = b.dataset.tint;
            this.goo.tint = d.tint;
            this.goo.setExpr('happy', 1.2);
            this.store.save();
            this.render();
            this.host.styleChanged && this.host.styleChanged();
          }),
      );
      return el;
    },

    /* ---------- first run ---------- */
    adopt(done) {
      const el =
        h(`<div class="sw-adopt"><div class="sw-card"><h2>Meet your companion</h2><p>It keeps you company while you work, and keeps you honest when you focus.</p>
        <label>Name <input value="Gloo" maxlength="16"></label><button class="sw-big">Continue</button><small>Everything stays on this device.</small></div></div>`);
      this.root.appendChild(el);
      const go = () => {
        const v = el.querySelector('input').value.trim() || 'Gloo';
        this.d.name = v.slice(0, 16);
        this.d.adopted = true;
        this.d.adoptedAt = Date.now();
        this.store.save(true);
        el.remove();
        SW.Analytics.track('adopt', { renamed: v !== 'Gloo' });
        this.renderHead();
        done && done();
      };
      el.querySelector('button').onclick = go;
      el.querySelector('input').onkeydown = (e) => {
        if (e.key === 'Enter') go();
      };
      this.host.panelChanged && this.host.panelChanged(true);
    },
  };
  SW.UI = UI;
})(window.SW);
