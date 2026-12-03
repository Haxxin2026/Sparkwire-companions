/* Gloo — walks you through a macOS permission, click by click. macOS doesn't let an app flip its own permission
   switches, so Gloo opens the right place and shows a small moving picture of exactly what to click there (a cursor
   going to the switch, the password box, the Allow button). It gets out of the way while you do it (the screen
   stays clickable) and notices the moment it worked. */
(function (SW) {
  const E = (s) =>
    String(s == null ? '' : s).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]);
  const CURSOR =
    '<svg class="pc-cur" viewBox="0 0 24 24" width="22" height="22"><path d="M5 3l14 8.5-6.2 1.3L16 20l-2.6 1.2-3.2-7.1L5 18z" fill="#fff" stroke="#111" stroke-width="1.4" stroke-linejoin="round"/></svg>';

  // the little moving pictures
  const scenes = {
    accessibility: (
      name,
      pane,
    ) => `<div class="pc-win"><div class="pc-bar"><i></i><i></i><i></i><span>Privacy &amp; Security › ${pane || 'Accessibility'}</span></div>
        <div class="pc-body"><div class="pc-side"><b>Privacy &amp; Security</b></div><div class="pc-list">
        <div class="pc-row"><span class="pc-ic g2"></span>Zoom<em class="pc-sw"></em></div>
        <div class="pc-row hl"><span class="pc-ic"></span>${E(name)}<em class="pc-sw flip"></em></div>
        <div class="pc-row"><span class="pc-ic g3"></span>Terminal<em class="pc-sw"></em></div></div></div>
        <div class="pc-pass"><b>System Settings</b><span>Enter your password to allow this.</span><i>••••••••</i><u>Modify Settings</u></div>${CURSOR.replace('pc-cur', 'pc-cur acc')}</div>`,
    ask: (
      name,
      app,
    ) => `<div class="pc-win pc-alert"><div class="pc-al"><span class="pc-ic big"></span><b>“${E(name)}” wants access to control “${E(app)}”.</b>
        <span>Allowing control will provide access to documents and data in “${E(app)}”.</span>
        <div class="pc-btns"><u>Don’t Allow</u><u class="yes">Allow</u></div></div>${CURSOR.replace('pc-cur', 'pc-cur ask')}</div>`,
    automation: (
      name,
      app,
    ) => `<div class="pc-win"><div class="pc-bar"><i></i><i></i><i></i><span>Privacy &amp; Security › Automation</span></div>
        <div class="pc-body"><div class="pc-side"><b>Privacy &amp; Security</b></div><div class="pc-list">
        <div class="pc-row"><span class="pc-ic"></span><b>${E(name)}</b></div>
        <div class="pc-row sub hl"><span class="pc-ic g4"></span>${E(app)}<em class="pc-sw flip"></em></div>
        <div class="pc-row"><span class="pc-ic g2"></span>Raycast</div></div></div>${CURSOR.replace('pc-cur', 'pc-cur auto')}</div>`,
  };

  const Coach = {
    /* item: { id, label } from perm-status. o: { name, hide: element to tuck away while you're in System Settings,
       done(ok) } */
    async run(item, o) {
      const desk = window.desk;
      if (!desk || !desk.permRequest) return o.done && o.done(false);
      const name = o.name || 'Gloo',
        screen = item.id === 'screen',
        acc = item.id === 'accessibility' || screen, // both are a switch in System Settings
        app = item.label,
        pane = screen ? 'Screen &amp; System Audio Recording' : 'Accessibility';
      let fixTimer = 0;
      let stopped = false,
        poll = 0;
      const tuck = (on) => {
        if (o.hide) o.hide.style.display = on ? 'none' : '';
        o.refresh && o.refresh();
      };
      const finish = (ok) => {
        if (stopped) return;
        stopped = true;
        clearInterval(poll);
        clearTimeout(fixTimer);
        tuck(false);
        SW.Cards.hide();
        o.done && o.done(ok);
      };
      const show = (scene, title, steps) =>
        SW.Cards.show({
          k: 'permcoach',
          close: false,
          title,
          html: `<div class="pc-scene">${scene}</div><ol class="pc-steps">${steps.map((s) => `<li>${s}</li>`).join('')}</ol>`,
          buttons: [
            { label: 'Skip for now', go: () => finish(false) },
            { label: acc ? 'Open it again' : 'Try again', go: () => ask() },
          ],
        });
      const accSteps = [
        `System Settings is open on <b>${pane}</b>.`,
        `Find <b>${E(name)}</b> in the list and turn its switch <b>on</b>.`,
        `Type your Mac password (or use Touch ID) and click <b>Modify Settings</b>.`,
        screen
          ? `If macOS asks to quit ${E(name)}, click <b>Quit &amp; Reopen</b>. ${E(name)} comes right back.`
          : `Not in the list? Click <b>+</b> at the bottom, open Applications and pick ${E(name)}.`,
      ];
      // the switch already looks on, but macOS still says no: an entry left over from an older Gloo. Offer a reset.
      const offerFix = () =>
        SW.Cards.show({
          k: 'permcoach',
          close: false,
          title: 'Switch is on but it’s not working?',
          html: `<ol class="pc-steps"><li>Click <b>Fix it</b>. ${E(name)} clears its old entry and asks again.</li><li>In System Settings, turn ${E(name)} <b>on</b> again.</li></ol>`,
          buttons: [
            { label: 'Skip for now', go: () => finish(false) },
            {
              label: 'Fix it',
              primary: true,
              go: async () => {
                if (desk.permReset) await desk.permReset(item.id);
                show(scenes.accessibility(name, pane), `Turn on ${name} again`, accSteps);
              },
            },
          ],
        });
      const askSteps = [`A box pops up in the middle of your screen.`, `Click <b>Allow</b>.`];
      const autoSteps = [
        `System Settings is open on <b>Automation</b>.`,
        `Under <b>${E(name)}</b>, turn on <b>${E(app)}</b>.`,
        `Type your Mac password if it asks.`,
      ];
      const ask = async () => {
        if (acc) {
          show(scenes.accessibility(name, pane), `Turn on ${name} in System Settings`, accSteps);
          clearTimeout(fixTimer);
          fixTimer = setTimeout(() => !stopped && offerFix(), 25000);
        } else show(scenes.ask(name, app), `Click “Allow” for ${app}`, askSteps);
        const r = await desk.permRequest(item.id);
        if (r && r.ok) return done();
        if (r && r.needOpen) {
          SW.Cards.show({
            k: 'permcoach',
            title: `Open ${app} first`,
            text: `${name} can only ask once ${app} is open. Open it (any window is fine), then come back and tap Try again.`,
            buttons: [
              { label: 'Skip for now', go: () => finish(false) },
              { label: 'Try again', primary: true, go: () => ask() },
            ],
          });
          return;
        }
        if (r && r.denied) show(scenes.automation(name, app), `Turn on ${app} for ${name}`, autoSteps);
      };
      const done = () => {
        if (stopped) return;
        clearInterval(poll);
        clearTimeout(fixTimer);
        SW.Sound.play('chime');
        SW.Cards.show({
          k: 'permcoach',
          close: false,
          title: 'That worked',
          text: screen
            ? `${name} can read your work now when you ask for help.`
            : `${name} can see ${acc ? 'which app is in front' : 'which ' + app + ' tab is open'} now.`,
          buttons: [],
        });
        setTimeout(() => finish(true), 1300);
      };
      tuck(true);
      poll = setInterval(async () => {
        const st = await desk.permStatus();
        const it = st.items.find((x) => x.id === item.id);
        if (it && it.ok) done();
      }, 1000);
      ask();
    },
  };
  SW.PermCoach = Coach;
})(window.SW);
