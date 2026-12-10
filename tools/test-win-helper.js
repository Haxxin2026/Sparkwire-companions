/* Runs the real Windows update helper (updater.js WIN_HELPER) in PowerShell with a fake installer and a fake app.
   Windows only (CI's windows-latest e2e job); elsewhere it says so and passes.
   Checks: it waits for the old Gloo to exit, runs the installer with --updated --force-run, waits for it, writes the
   log, and when the install fails and Gloo isn't running, opens Gloo again. Usage: node tools/test-win-helper.js */
if (process.platform !== 'win32') {
  console.log('win helper: skipped (Windows only)');
  process.exit(0);
}
const Module = require('module'),
  fs = require('fs'),
  os = require('os'),
  path = require('path');
const { spawn, spawnSync } = require('child_process');
const load = Module._load;
Module._load = function (req, ...rest) {
  return req === 'electron' ? { app: {}, net: {}, shell: {} } : load.call(this, req, ...rest);
};
const U = require('../desktop/updater.js');
const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'gloo-winhelper-'));
const installer = path.join(dir, 'Gloo-win-x64.cmd'),
  app = path.join(dir, 'FakeGloo.cmd'),
  log = path.join(dir, 'install.log');
// the fake installer notes its arguments and fails; the fake app notes that it was opened
fs.writeFileSync(installer, `@echo %* > "${path.join(dir, 'args.txt')}"\r\n@exit /b 3\r\n`);
fs.writeFileSync(app, `@echo opened > "${path.join(dir, 'opened.txt')}"\r\n`);
// "the old Gloo": a process that lives ~3 s
const old = spawn('ping', ['-n', '4', '127.0.0.1'], { stdio: 'ignore' });
const t0 = Date.now();
const ps = path.join(process.env.SystemRoot || 'C:\\Windows', 'System32', 'WindowsPowerShell', 'v1.0', 'powershell.exe');
const r = spawnSync(ps, ['-NoProfile', '-NonInteractive', '-Command', U.WIN_HELPER], {
  env: Object.assign({}, process.env, {
    GLOO_INSTALLER: installer,
    GLOO_WAIT_PID: String(old.pid),
    GLOO_EXE: app,
    GLOO_NAME: 'FakeGloo',
    GLOO_LOG: log,
  }),
  timeout: 90000,
  encoding: 'utf8',
});
const wait = (f, ms = 5000) => {
  for (const end = Date.now() + ms; Date.now() < end && !fs.existsSync(f); ) spawnSync(ps, ['-NoProfile', '-Command', 'Start-Sleep -Milliseconds 200']);
  return fs.existsSync(f);
};
let fail = 0;
const ok = (name, cond, info) => {
  if (!cond) {
    fail++;
    console.log('FAIL', name, info === undefined ? '' : info);
  }
};
const text = fs.existsSync(log) ? fs.readFileSync(log, 'utf8') : '';
ok('powershell ran cleanly', r.status === 0, [r.status, r.stderr]);
ok('waited for the old Gloo to exit first', Date.now() - t0 > 2500, Date.now() - t0);
ok('installer got --updated --force-run', wait(path.join(dir, 'args.txt')) && /--updated\s+--force-run/.test(fs.readFileSync(path.join(dir, 'args.txt'), 'utf8')));
ok('log notes the start and the exit code', /installer start/.test(text) && /installer exit 3\b/.test(text), text);
ok('a failed install opens Gloo again', wait(path.join(dir, 'opened.txt')) && /reopened Gloo/.test(text), text);
console.log(fail ? `${fail} win helper checks FAILED` : 'All 5 win helper checks passed');
process.exit(fail ? 1 : 0);
