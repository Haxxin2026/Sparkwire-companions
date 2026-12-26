/* What you see and hear of Goo the agent on the overlay page: the listening pill (with what Goo is hearing), Goo's voice,
   the glowing ring when Goo points at something, the "is it okay if I…" card, and a Stop button while Goo works.
   The thinking and acting happen in the main process (desktop/goo-agent.js); this page only shows and speaks.
   Click Goo to talk (or hold Option+Space). If this Mac can't listen, clicking opens a box to type to Goo instead. */
(function (SW) {
  const desk = window.desk;
  const O = SW.Overlay; // set by overlay.js: { goo, d, W(), H(), refresh() }
  if (!desk || !O || !desk.agentHear) return;
  const goo = O.goo,
    d = O.d;
  let info = { ears: false, cloud: false, hotkey: 'Option+Space' };
  desk
    .agentInfo()
    .then((i) => (info = Object.assign(info, i || {})))
    .catch(() => {});

  const css = document.createElement('style');
  css.textContent = `
.ga-pill{position:fixed;z-index:40;min-width:180px;max-width:420px;padding:10px 14px;border-radius:16px;background:rgba(28,22,40,.92);color:#f4eefc;
  font:500 14px/1.35 -apple-system,BlinkMacSystemFont,"Segoe UI",sans-serif;box-shadow:0 10px 30px rgba(20,10,40,.35);transform:translate(-50%,-100%);
  opacity:0;transition:opacity .18s;pointer-events:none}
.ga-pill.on{opacity:1;pointer-events:auto}
.ga-pill .ga-row{display:flex;align-items:center;gap:10px}
.ga-pill .ga-lv{display:flex;gap:3px;align-items:center;height:18px}
.ga-pill .ga-lv i{width:3px;border-radius:2px;background:#b99cff;height:4px;transition:height .08s}
.ga-pill .ga-t{flex:1;min-width:0;overflow-wrap:anywhere}
.ga-pill .ga-t:empty::before{content:attr(data-hint);color:#a99bc0}
.ga-pill input{width:100%;box-sizing:border-box;border:0;border-radius:10px;padding:8px 10px;font:inherit;background:#f4eefc;color:#22182f;outline:none}
.ga-pill button{border:0;border-radius:10px;padding:5px 10px;font:600 12px/1 inherit;background:#3b2f52;color:#f4eefc;cursor:pointer}
.ga-pill button:hover{background:#4b3d68}
.ga-ring{position:fixed;z-index:35;border-radius:14px;pointer-events:none;border:3px solid #a77dff;
  box-shadow:0 0 0 4px rgba(167,125,255,.25),0 0 24px 6px rgba(167,125,255,.55);transform:translate(-50%,-50%);animation:ga-pulse 1.1s ease-in-out infinite}
.ga-ring.quick{animation:ga-pop .7s ease-out forwards}
.ga-label{position:fixed;z-index:36;max-width:280px;padding:7px 11px;border-radius:12px;background:#a77dff;color:#fff;pointer-events:none;
  font:600 13px/1.3 -apple-system,BlinkMacSystemFont,sans-serif;box-shadow:0 6px 18px rgba(80,40,160,.35)}
.ga-trail{position:fixed;inset:0;z-index:34;pointer-events:none}
@keyframes ga-pulse{0%,100%{box-shadow:0 0 0 4px rgba(167,125,255,.25),0 0 18px 4px rgba(167,125,255,.45)}50%{box-shadow:0 0 0 9px rgba(167,125,255,.12),0 0 30px 10px rgba(167,125,255,.6)}}
@keyframes ga-pop{from{opacity:1;transform:translate(-50%,-50%) scale(1.4)}to{opacity:0;transform:translate(-50%,-50%) scale(.9)}}
@media (prefers-reduced-motion:reduce){.ga-ring{animation:none}.ga-ring.quick{animation:none;opacity:0}}`;
  document.head.appendChild(css);

  const pill = document.createElement('div');
  pill.className = 'ga-pill sw-hit';
  pill.setAttribute('role', 'status');
  pill.setAttribute('aria-live', 'polite');
  document.body.appendChild(pill);
  const trail = document.createElementNS('http://www.w3.org/2000/svg', 'svg');
  trail.setAttribute('class', 'ga-trail');
  document.body.appendChild(trail);
  let ring = null,
    label = null,
    pillMode = '',
    hideT = 0,
    confirmId = 0;

  function placePill() {
    pill.style.left = SW.clamp(goo.x, 220, O.W() - 220) + 'px';
    pill.style.top = goo.top - 14 + 'px';
  }
  function showPill(mode, html) {
    clearTimeout(hideT);
    pillMode = mode;
    pill.innerHTML = html;
    placePill();
    pill.classList.add('on');
    O.refresh();
  }
  function hidePill(after) {
    clearTimeout(hideT);
    hideT = setTimeout(() => {
      pill.classList.remove('on');
      pillMode = '';
      O.refresh();
    }, after || 0);
  }
  const E = (s) => String(s).replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' })[c]);

  // ---- listening ----
  function listenUI() {
    showPill(
      'listen',
      `<div class="ga-row"><span class="ga-lv">${'<i></i>'.repeat(5)}</span><span class="ga-t" data-hint="Listening… (${E(info.hotkey)} or click me when you’re done)"></span></div>`,
    );
    goo.setExpr('surprised', 30);
  }
  function typeUI(prefill) {
    showPill(
      'type',
      `<input type="text" maxlength="500" placeholder="Tell ${E(d.name || 'Goo')} what to do…" aria-label="Tell Goo what to do" value="${E(prefill || '')}">`,
    );
    const inp = pill.querySelector('input');
    desk.focus(true);
    setTimeout(() => inp.focus(), 30);
    inp.onkeydown = (e) => {
      if (e.key === 'Enter' && inp.value.trim()) {
        desk.agentHear(inp.value.trim());
        hidePill();
        desk.blur();
      } else if (e.key === 'Escape') (hidePill(), desk.blur());
    };
  }
  // Click on Goo: talk (or type, where Goo can't listen). Returns true if it took the click.
  // Where Goo can't listen (Windows for now, or the helper is missing) the click keeps its old job: the plan card.
  function tap() {
    if (pillMode === 'listen') return (desk.listenStop(), true);
    if (pillMode === 'confirm' || !info.ears) return false;
    desk.listenStart();
    listenUI();
    return true;
  }
  desk.on('agent-hearing', (e) => {
    if (!e) return;
    if (e.t === 'ready' && pillMode !== 'listen') listenUI();
    else if (e.t === 'level' && pillMode === 'listen') {
      pill
        .querySelectorAll('.ga-lv i')
        .forEach((b, i) => (b.style.height = 4 + Math.round(e.v * 14 * (1 - Math.abs(i - 2) * 0.22)) + 'px'));
    } else if ((e.t === 'partial' || e.t === 'final') && pillMode === 'listen') {
      const t = pill.querySelector('.ga-t');
      if (t) t.textContent = e.text || '';
      if (e.t === 'final') (hidePill(e.text ? 900 : 0), goo.setExpr(e.text ? 'happy' : 'wink', 0.8));
    } else if (e.t === 'error') {
      const msg =
        {
          'mic-denied': 'I need the microphone. Allow Gloo in System Settings → Privacy → Microphone.',
          'speech-denied': 'I need Speech Recognition. Allow Gloo in System Settings → Privacy → Speech Recognition.',
          unavailable: 'Speech recognition isn’t available right now. You can type to me instead.',
          'no-input': 'I can’t find a microphone. You can type to me instead.',
          'no-ears': 'I can’t listen on this computer yet. Type to me instead.',
          'mac-only': 'Talking to me works on a Mac for now. Type to me instead.',
        }[e.code] || 'I couldn’t hear that. Type to me instead?';
      SW.UI.say(msg, 7000);
      if (e.code === 'mic-denied') desk.openPrivacy('microphone');
      if (e.code === 'speech-denied') desk.openPrivacy('speech');
      info.ears = info.ears && e.code !== 'no-ears' && e.code !== 'mac-only';
      typeUI();
    }
  });

  // ---- Goo's voice ----
  let voice = null;
  function pickVoice() {
    const vs = speechSynthesis.getVoices().filter((v) => /^en/i.test(v.lang));
    voice =
      ['Samantha (Enhanced)', 'Ava (Premium)', 'Zoe (Premium)', 'Samantha', 'Karen', 'Moira', 'Tessa']
        .map((n) => vs.find((v) => v.name === n))
        .find(Boolean) ||
      vs[0] ||
      null;
  }
  if ('speechSynthesis' in window) {
    pickVoice();
    speechSynthesis.onvoiceschanged = pickVoice;
  }
  function speak(text) {
    if (!('speechSynthesis' in window) || d.settings.gooVoice === false || d.settings.quiet) return;
    speechSynthesis.cancel();
    const u = new SpeechSynthesisUtterance(text);
    if (voice) u.voice = voice;
    u.pitch = 1.35;
    u.rate = 1.06;
    u.onstart = () => goo.setExpr('happy', 30);
    u.onend = () => goo.setExpr('happy', 0.3);
    speechSynthesis.speak(u);
  }
  desk.on('agent-say', (m) => {
    if (!m || !m.text) return;
    SW.UI.say(m.text, Math.min(12000, 2500 + m.text.length * 55));
    if (m.mood) goo.setExpr(m.mood, 1.6);
    speak(m.text);
  });

  // ---- working: status pill with Stop ----
  const ACT = {
    click: 'Clicking',
    type: 'Typing',
    key: 'Pressing keys',
    open_app: 'Opening',
    open_url: 'Opening a page',
    scroll: 'Scrolling',
  };
  function workUI(text) {
    showPill('work', `<div class="ga-row"><span class="ga-t">${E(text)}</span><button data-stop>Stop</button></div>`);
    pill.querySelector('[data-stop]').onclick = () => desk.agentStop();
  }
  desk.on('agent-state', (s) => {
    if (!s) return;
    if (s.state === 'idle') {
      if (pillMode === 'work') hidePill(300);
      goo.setExpr('happy', 0.3);
    } else if (s.state === 'thinking' && pillMode !== 'confirm' && pillMode !== 'listen') (workUI('Thinking…'), goo.setExpr('focus', 30));
    else if (s.state === 'guiding') workUI('Showing you how');
  });
  desk.on(
    'agent-acting',
    (a) => a && pillMode !== 'confirm' && workUI(`${ACT[a.tool] || 'Working'}${a.target ? ' ' + String(a.target).slice(0, 40) : ''}…`),
  );
  desk.on('agent-step', (s) => s && workUI(`Step ${s.i + 1} of ${s.total}`));

  // ---- pointing ----
  function clearPoint() {
    if (ring) ring.remove();
    if (label) label.remove();
    ring = label = null;
    trail.innerHTML = '';
  }
  desk.on('agent-point', (p) => {
    clearPoint();
    if (!p) return;
    ring = document.createElement('div');
    ring.className = 'ga-ring' + (p.ms ? ' quick' : '');
    Object.assign(ring.style, { left: p.x + 'px', top: p.y + 'px', width: p.w + 'px', height: p.h + 'px' });
    document.body.appendChild(ring);
    if (p.ms) return void setTimeout(clearPoint, p.ms);
    // a soft goo trail from Goo to the thing
    const sx = goo.x,
      sy = goo.top + goo.r * 0.4,
      mx = (sx + p.x) / 2,
      my = Math.min(sy, p.y) - 80;
    trail.innerHTML = `<path d="M${sx},${sy} Q${mx},${my} ${p.x},${p.y + p.h / 2}" fill="none" stroke="#a77dff" stroke-opacity=".55" stroke-width="5" stroke-linecap="round" stroke-dasharray="2 12"/>`;
    if (p.text) {
      label = document.createElement('div');
      label.className = 'ga-label';
      label.textContent = p.text;
      document.body.appendChild(label);
      const below = p.y + p.h / 2 + 12,
        lw = Math.min(280, 14 + p.text.length * 7.2);
      label.style.left = SW.clamp(p.x - lw / 2, 8, O.W() - lw - 8) + 'px';
      label.style.top = (below + 40 < O.H() ? below : p.y - p.h / 2 - 48) + 'px';
    }
  });

  // ---- "is it okay if I…" ----
  desk.on('agent-confirm', (c) => {
    if (!c) return;
    confirmId = c.id;
    pillMode = 'confirm';
    const sentence = String(c.sentence).slice(0, 200);
    SW.Cards.show({
      k: 'agent-confirm',
      title: 'Okay to do this?',
      text: `${sentence}. Say “yes” or “no”, or click.`,
      close: false,
      buttons: [
        { label: 'Yes, do it', primary: true, go: () => answer(true) },
        { label: 'No', go: () => answer(false) },
      ],
    });
    speak(`Okay to ${sentence.charAt(0).toLowerCase() + sentence.slice(1)}?`);
    goo.setExpr('surprised', 30);
  });
  function answer(yes) {
    if (!confirmId) return;
    desk.agentConfirm(confirmId, yes);
    confirmId = 0;
    pillMode = '';
    SW.Cards.hide();
  }
  // the main process answered it another way (voice, Stop, a timeout): close the card
  desk.on(
    'agent-state',
    (s) =>
      s &&
      s.state !== 'confirm' &&
      confirmId &&
      SW.Cards.spec &&
      SW.Cards.spec.k === 'agent-confirm' &&
      (SW.Cards.hide(), (confirmId = 0), (pillMode = '')),
  );

  // ---- Gloo's own tools ----
  desk.on('agent-gloo-text', (t) => t && SW.UI.command(t));
  desk.on('agent-plan', (goal) => SW.Cards.askPlan(String(goal || '')));
  desk.on('agent-gloo', (s) => {
    if (!s) return;
    const a = s.args || {};
    if (s.tool === 'task') SW.UI.command(`add ${a.text} to my task list`);
    else if (s.tool === 'remind') SW.UI.command(`remind me to ${a.text} ${a.when}`);
    else if (s.tool === 'focus') SW.UI.command(`start a ${a.minutes} minute focus session`);
  });
  desk.on('agent-need', (n) => {
    if (n === 'screen') desk.openPrivacy('screen');
    else if (n === 'ai' && SW.Cards.aiSetup) SW.Cards.aiSetup({ running: false }, '', {});
  });

  // keep the pill above Goo as it moves (only while it shows, so an idle Gloo stays asleep)
  let following = false;
  function follow() {
    if (!pill.classList.contains('on')) return void (following = false);
    placePill();
    requestAnimationFrame(follow);
  }
  new MutationObserver(() => {
    if (pill.classList.contains('on') && !following) ((following = true), requestAnimationFrame(follow));
  }).observe(pill, { attributes: true, attributeFilter: ['class'] });

  SW.AgentUI = { tap, typeUI, speak };
})(window.SW);
