/* Narrow, explicit bridge between the overlay page and the desktop shell. The page gets no Node access. */
const { contextBridge, ipcRenderer, webFrame } = require('electron');
// end-to-end tests only: the test clock, in place before the page's own scripts run. main.js passes --gloo-e2e-clock
// only when it runs from source with GLOO_TEST=1 (never in the installed app); no IPC, so nothing waits on main.
const e2eClock = (process.argv || []).find((a) => a.startsWith('--gloo-e2e-clock='));
if (e2eClock)
  webFrame.executeJavaScript(
    `(window.__glooClock || (() => { const R = Date, c = (window.__glooClock = { offset: 0 }); class D extends R { constructor(...a) { a.length ? super(...a) : super(R.now() + c.offset); } static now() { return R.now() + c.offset; } } window.Date = D; })(), window.__glooClock.offset = ${Number(e2eClock.split('=')[1]) || 0})`,
  );
contextBridge.exposeInMainWorld('desk', {
  interactive: (on) => ipcRenderer.send('interactive', !!on),
  // pop: the menu or the panel, which close on click-away (desktop/clickaway.js)
  focus: (pop) => ipcRenderer.send('focus', !!pop),
  blur: () => ipcRenderer.send('blur'),
  notify: (title, body) => ipcRenderer.send('notify', { title: String(title), body: String(body) }),
  state: (s) => ipcRenderer.send('state', s),
  hideFor: (min) => ipcRenderer.send('hide-for', min),
  openAI: (provider, prompt) =>
    ipcRenderer.send('open-ai', { provider: provider === 'claude' ? 'claude' : 'chatgpt', prompt: String(prompt) }),
  guard: (on) => ipcRenderer.send('guard', !!on),
  markWork: () => ipcRenderer.send('mark-work'),
  backToWork: () => ipcRenderer.send('back-to-work'),
  closeDistraction: (o) =>
    ipcRenderer.invoke('close-distraction', { app: String((o && o.app) || ''), url: String((o && o.url) || ''), bg: !!(o && o.bg) }),
  blocking: (on) => ipcRenderer.send('blocking', !!on),
  rpcResult: (msg) => ipcRenderer.send('rpc-result', msg),
  activity: (on) => ipcRenderer.send('activity', !!on),
  bridgeAllow: (on) => ipcRenderer.send('bridge-allow', !!on),
  revealExtension: () => ipcRenderer.send('reveal-extension'),
  openPrivacy: (pane) => ipcRenderer.send('open-privacy', ['automation', 'screen', 'microphone', 'speech'].includes(pane) ? pane : 'accessibility'),
  openStats: () => ipcRenderer.send('open-stats'),
  quitNow: () => ipcRenderer.send('quit-now'),
  updateNow: () => ipcRenderer.send('update-now'),
  updateSaved: () => ipcRenderer.send('update-saved'),
  checkUpdates: () => ipcRenderer.send('check-updates'),
  openRelease: () => ipcRenderer.send('open-release'),
  permStatus: () => ipcRenderer.invoke('perm-status'),
  aiStatus: (model, fresh) => ipcRenderer.invoke('ai-status', String(model || ''), !!fresh),
  aiAsk: (req) => ipcRenderer.invoke('ai-ask', req),
  openOllama: () => ipcRenderer.send('open-ollama'),
  aiSetup: () => ipcRenderer.invoke('ai-setup'),
  trayPos: () => ipcRenderer.invoke('tray-pos'),
  permReset: (id) => ipcRenderer.invoke('perm-reset', String(id || '')),
  permRequest: (id) => ipcRenderer.invoke('perm-request', String(id)),
  captureWork: (opts) => ipcRenderer.invoke('capture-work', { data: !!(opts && opts.data) }),
  nextlineArm: (on, ctx) =>
    ipcRenderer.send('nextline-arm', !!on, {
      doc: String((ctx && ctx.doc) || '').slice(0, 120),
      kind: String((ctx && ctx.kind) || ''),
      goal: String((ctx && ctx.goal) || '').slice(0, 160),
      step: String((ctx && ctx.step) || '').slice(0, 160),
    }),
  nextlineAccept: () => ipcRenderer.send('nextline-accept'),
  nextlineSkip: () => ipcRenderer.send('nextline-skip'),
  // Goo the agent (desktop/goo-agent.js): talk, type to Goo, answer its "is it okay if…", stop it
  listenStart: () => ipcRenderer.send('listen-start'),
  listenStop: () => ipcRenderer.send('listen-stop'),
  listenCancel: () => ipcRenderer.send('listen-cancel'),
  agentHear: (text, kind) => ipcRenderer.send('agent-hear', String(text || '').slice(0, 1000), String(kind || '')),
  agentConfirm: (id, yes) => ipcRenderer.send('agent-confirm-reply', Number(id) || 0, yes === true),
  agentStop: () => ipcRenderer.send('agent-stop'),
  agentMemory: () => ipcRenderer.invoke('agent-memory'),
  agentForget: (fact) => ipcRenderer.send('agent-forget', String(fact || '').slice(0, 200)),
  agentInfo: () => ipcRenderer.invoke('agent-info'),
  on: (channel, fn) => {
    if (
      [
        'cursor',
        'cmd',
        'active-window',
        'visible-windows',
        'guard-status',
        'rpc',
        'activity',
        'update',
        'update-progress',
        'update-status',
        'ai-text',
        'ai-setup',
        'nextline',
        'agent-say',
        'agent-state',
        'agent-confirm',
        'agent-point',
        'agent-step',
        'agent-acting',
        'agent-gloo',
        'agent-gloo-text',
        'agent-plan',
        'agent-need',
        'agent-hearing',
      ].includes(channel)
    )
      ipcRenderer.on(channel, (_e, data) => fn(data));
  },
  platform: process.platform,
  // crash-proofing (desktop/resilience.js): errors go to the local log; a page that keeps failing asks to be restarted
  logError: (o) =>
    ipcRenderer.send('log-error', {
      where: 'overlay',
      name: String((o && o.name) || 'Error').slice(0, 60),
      message: String((o && o.message) || '').slice(0, 1000),
      stack: String((o && o.stack) || '').slice(0, 4000),
    }),
  recover: (why) => ipcRenderer.send('overlay-recover', String(why || '').slice(0, 40)),
  // a crash-safe copy of the saved state, next to localStorage (see core/store.js)
  stateBackup: {
    save: (json, now) => typeof json === 'string' && ipcRenderer.send('state-save', json, !!now),
    load: () => {
      try {
        return String(ipcRenderer.sendSync('state-load') || '');
      } catch (e) {
        return '';
      }
    },
  },
});
