/* Checks the update logic. Usage: node tools/test-updater.js   (LIVE=1 also asks GitHub and downloads the Windows app; installing needs a real Mac or PC) */
const Module = require('module'),
  os = require('os'),
  path = require('path'),
  fs = require('fs');
const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'goo-upd-'));
let version = '0.7.0';
const fake = {
  app: { getVersion: () => version, getPath: () => tmp },
  net: { fetch: (...a) => fetch(...a) },
  shell: { openPath: async () => '' },
};
const load = Module._load;
Module._load = function (req, ...rest) {
  return req === 'electron' ? fake : load.call(this, req, ...rest);
};
const U = require('../desktop/updater.js');
let fail = 0,
  n = 0;
const eq = (name, got, want) => {
  n++;
  if (JSON.stringify(got) !== JSON.stringify(want)) {
    fail++;
    console.log('FAIL', name, 'want', want, 'got', got);
  }
};
eq('newer patch', U.newer('0.7.1', '0.7.0'), true);
eq('newer minor', U.newer('0.10.0', '0.9.9'), true);
eq('same', U.newer('0.7.1', '0.7.1'), false);
eq('older', U.newer('0.6.9', '0.7.0'), false);
eq('v prefix', U.newer('v0.8.0', '0.7.1'), true);
eq('beta is older than release', U.newer('0.8.0-beta', '0.8.0'), false);
eq('release is newer than beta', U.newer('0.8.0', '0.8.0-beta'), true);
eq('mac arm', U.assetName('darwin', 'arm64'), 'Gloo-mac-arm64.dmg');
eq('mac intel', U.assetName('darwin', 'x64'), 'Gloo-mac-x64.dmg');
eq('windows', U.assetName('win32', 'x64'), 'Gloo-win-x64.exe');
eq('linux', U.assetName('linux', 'x64'), null);
// Windows: the installer is handed back, not started; main.js starts it through a helper that waits for Gloo to exit
// Mac: leftovers of earlier copy-in-place updates are recognised (and only those)
eq(
  'mac leftovers',
  [
    'Gloo.app.old',
    'Gloo.app.new',
    '.Gloo.app.old-lx3k9a',
    '.Gloo.app.new-lx3k9a',
    'Gloo.app',
    'Gloo Notes.app',
    '.DS_Store',
    'Other.app.oldish',
  ].map((f) => U.LEFTOVER.test(f)),
  [true, true, true, true, false, false, false, false],
);
eq('windows install waits for the quit', U.installWin('C:\\x\\Gloo-win-x64.exe'), {
  relaunch: false,
  quit: true,
  installer: 'C:\\x\\Gloo-win-x64.exe',
});
{
  const calls = [];
  U.runInstallerAfterExit(
    'C:\\x\\Gloo-win-x64.exe',
    77,
    (cmd, args, opts) => (calls.push({ cmd, args, opts }), { on() {}, unref() {} }),
    'C:\\P\\gloo\\Gloo.exe',
  );
  eq(
    'windows helper: one detached hidden process',
    calls.map((c) => [c.opts.detached, c.opts.windowsHide, c.opts.stdio]),
    [[true, true, 'ignore']],
  );
  eq('windows helper: waits on this PID', calls[0].opts.env.GLOO_WAIT_PID, '77');
  const env = calls[0].opts.env;
  eq('windows helper: knows the app to reopen', [env.GLOO_EXE, env.GLOO_NAME], ['C:\\P\\gloo\\Gloo.exe', 'Gloo']);
  eq(
    'windows helper: notes go next to the download',
    /Gloo-win-x64\.exe$/.test(env.GLOO_INSTALLER) && /install\.log$/.test(env.GLOO_LOG),
    true,
  );
  eq('windows helper: no path in the command text', calls[0].args.join(' ').includes('C:\\x'), false);
  const h = U.WIN_HELPER;
  eq('windows installer: --updated (no "Gloo is running" box) and --force-run', U.WIN_ARGS, ['--updated', '--force-run']);
  eq('windows installer: visible progress, not /S', /'\/S'/.test(h), false);
  eq('windows helper: waits for the installer only, not the Gloo it opens', /-Wait\b/.test(h) === false && /WaitForExit\(\)/.test(h), true);
  eq('windows helper: reopens Gloo if the install did not', /Start-Process -FilePath \$env:GLOO_EXE/.test(h), true);
  // no PowerShell: the installer runs straight away with the same arguments
  const c2 = [];
  U.runInstallerAfterExit(
    'C:\\x\\Gloo-win-x64.exe',
    77,
    (cmd, args, opts) => {
      c2.push({ cmd, args });
      return c2.length === 1 ? { on: (ev, fn) => ev === 'error' && fn(new Error('ENOENT')), unref() {} } : { unref() {} };
    },
    'C:\\P\\gloo\\Gloo.exe',
  );
  eq('windows fallback: installer with the same arguments', c2[1] && [c2[1].cmd, c2[1].args], [
    'C:\\x\\Gloo-win-x64.exe',
    ['--updated', '--force-run'],
  ]);
}
(async () => {
  if (process.env.LIVE) {
    const realPlat = process.platform;
    Object.defineProperty(process, 'platform', { value: 'win32' });
    const info = await U.check();
    console.log(
      'live check:',
      info && { version: info.version, name: info.name, size: info.size, sha256: !!info.sha256, notes: info.notes },
    );
    eq('found an update from 0.7.0', !!info, true);
    if (info) {
      let last = 0;
      const t0 = Date.now();
      const file = await U.download(info, (p) => (last = p)).catch((e) => e);
      console.log(
        'download:',
        file && (file.message || path.basename(file)),
        'progress',
        last + '%',
        'in',
        Math.round((Date.now() - t0) / 1000) + 's',
      );
      const got = path.join(tmp, 'updates', info.name);
      eq('downloaded file has the right size', fs.existsSync(got) && fs.statSync(got).size, info.size);
    }
    version = '99.0.0';
    eq('no update when newest', await U.check(), null);
    Object.defineProperty(process, 'platform', { value: realPlat });
  }
  fs.rmSync(tmp, { recursive: true, force: true });
  console.log(fail ? `\n${fail} of ${n} failing` : `All ${n} update checks passed`);
  process.exit(fail ? 1 : 0);
})();
