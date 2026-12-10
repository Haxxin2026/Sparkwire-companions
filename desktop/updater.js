/* Updates from the project's GitHub releases, without needing a signed app.
   check()   -> asks GitHub for the latest release and picks the file for this computer
   install() -> downloads it, checks its size and the SHA-256 GitHub lists for it (no checksum, no update), then
                Mac: hands the checked .zip to Squirrel.Mac (built into Electron), which swaps the app in place and
                     reopens it: the Apple-sanctioned way for a signed app to update itself. If that fails (an
                     unsigned build, or a release without the .zip), it copies the new app over this one, and if
                     macOS refuses that too, it opens the disk image for a manual drag to Applications.
                Windows: runs the installer once Gloo has exited (its progress window shows); it reopens Gloo when done,
                         and if the install doesn't finish, Gloo is opened again (see runInstallerAfterExit)
   When to close Gloo for each of these, and saving first, is in updateflow.js.
   Only GitHub is contacted, and only to read the public release list and download the app. Squirrel.Mac only ever
   talks to a one-time server on 127.0.0.1 that serves the zip Gloo already checked. */
const electron = require('electron');
const { app, net, shell } = electron;
const fs = require('fs'),
  path = require('path'),
  os = require('os'),
  crypto = require('crypto');
const { execFile, spawn } = require('child_process');
const { isReleaseUrl } = require('./security');

const REPO = 'Haxxin2026/Sparkwire-companions';
const RELEASES = `https://github.com/${REPO}/releases/latest`;
const MAC_ZIP = 'Gloo-mac-universal.zip'; // what Squirrel.Mac installs (from 0.12 on; older releases only have the .dmg)
let lastSquirrelError = ''; // why the last Squirrel.Mac try fell back (for the error log)
const SHA = /^sha256:[0-9a-f]{64}$/i;
// a release file we may download: HTTPS from this repo's releases, with GitHub's SHA-256 for it (every upload has one)
const checked = (a) => !!a && isReleaseUrl(a.browser_download_url, 'download') && SHA.test(a.digest || '');
const fileInfo = (a) => ({ url: a.browser_download_url, size: a.size, sha256: a.digest.slice(7).toLowerCase(), name: a.name });

// "0.10.2" > "0.9.9"; anything after a dash (e.g. "-beta") makes it older than the plain version
function newer(a, b) {
  const p = (v) =>
    String(v || '')
      .replace(/^v/, '')
      .split('-');
  const [ma, pa] = p(a),
    [mb, pb] = p(b);
  const x = ma.split('.').map(Number),
    y = mb.split('.').map(Number);
  for (let i = 0; i < 3; i++) if ((x[i] || 0) !== (y[i] || 0)) return (x[i] || 0) > (y[i] || 0);
  return !pa && !!pb;
}
function assetName(platform, arch) {
  if (platform === 'darwin') return `Gloo-mac-${arch === 'arm64' ? 'arm64' : 'x64'}.dmg`;
  if (platform === 'win32') return 'Gloo-win-x64.exe';
  return null;
}

async function check() {
  const res = await net.fetch(`https://api.github.com/repos/${REPO}/releases/latest`, {
    headers: { accept: 'application/vnd.github+json', 'user-agent': 'Gloo-updater' },
  });
  if (!res.ok) throw new Error('GitHub answered ' + res.status);
  const r = await res.json(),
    version = String(r.tag_name || '').replace(/^v/, '');
  if (!version || !newer(version, app.getVersion())) return null;
  const want = assetName(process.platform, process.arch),
    a =
      (process.platform === 'darwin' && (r.assets || []).find((x) => x.name === 'Gloo-mac-universal.dmg')) ||
      (r.assets || []).find((x) => x.name === want);
  // only this repo's own HTTPS release files, and only with GitHub's SHA-256 for the file
  if (!checked(a)) return null;
  // Mac: the .zip for Squirrel.Mac, under the same rules; without it the disk image is used as before
  const z = process.platform === 'darwin' && (r.assets || []).find((x) => x.name === MAC_ZIP);
  const notes = String(r.body || '')
    .split('\n')
    .map((l) => l.replace(/^[-*#\s]+/, '').trim())
    .filter((l) => l && !/^goo desktop app|\.dmg|\.exe|\.zip|code-signed|open anyway|run anyway/i.test(l))
    .slice(0, 6);
  return Object.assign(fileInfo(a), {
    version,
    zip: checked(z) ? fileInfo(z) : null,
    notes,
    page: isReleaseUrl(r.html_url) ? r.html_url : RELEASES,
  });
}

async function download(info, onProgress) {
  // never install something we can't check: HTTPS from this repo's releases, with a SHA-256 to compare against
  if (!info || !isReleaseUrl(info.url, 'download') || !/^[0-9a-f]{64}$/i.test(info.sha256 || ''))
    throw new Error('The update couldn’t be checked');
  const dir = path.join(app.getPath('userData'), 'updates');
  fs.mkdirSync(dir, { recursive: true });
  const file = path.join(dir, path.basename(String(info.name))),
    part = file + '.part';
  const res = await net.fetch(info.url, { headers: { 'user-agent': 'Gloo-updater' } });
  if (!res.ok || !res.body) throw new Error('Download failed (' + res.status + ')');
  const out = fs.createWriteStream(part),
    hash = crypto.createHash('sha256'),
    reader = res.body.getReader();
  let got = 0,
    lastPct = -1;
  for (;;) {
    const { done, value } = await reader.read();
    if (done) break;
    const buf = Buffer.from(value);
    hash.update(buf);
    got += buf.length;
    if (!out.write(buf)) await new Promise((r) => out.once('drain', r));
    const pct = info.size ? Math.floor((got / info.size) * 100) : 0;
    if (pct !== lastPct) onProgress && onProgress((lastPct = pct));
  }
  await new Promise((r, j) => out.end((e) => (e ? j(e) : r())));
  if (info.size && got !== info.size) throw new Error('The download was incomplete');
  if (hash.digest('hex') !== info.sha256.toLowerCase()) {
    fs.rmSync(part, { force: true });
    throw new Error('The download didn’t match the release');
  }
  fs.renameSync(part, file);
  return file;
}

const run = (cmd, args, timeout = 120000) =>
  new Promise((res, rej) =>
    execFile(cmd, args, { timeout }, (e, out, err) => (e ? rej(new Error(String(err || e.message))) : res(String(out)))),
  );

// the .app this copy of Gloo runs from, if it's one we can safely replace
function currentBundle() {
  const b = path.resolve(app.getPath('exe'), '..', '..', '..');
  if (!b.endsWith('.app')) return null;
  if (/AppTranslocation|^\/Volumes\//.test(b)) return null; // running from the disk image or a quarantine copy
  try {
    fs.accessSync(path.dirname(b), fs.constants.W_OK);
  } catch (e) {
    return null;
  }
  return b;
}

// remove a copy of the app we put aside; if macOS won't let us, move it to the Trash instead; never throws
function tidy(p) {
  try {
    fs.rmSync(p, { recursive: true, force: true });
  } catch (e) {
    Promise.resolve()
      .then(() => shell.trashItem(p))
      .catch(() => {});
  }
}
// leftovers of earlier updates next to the app: Gloo.app.old / Gloo.app.new (up to 0.12) and the hidden ones above
const LEFTOVER = /^(?:[^.].*\.app\.(?:old|new)|\..*\.app\.(?:old|new)-[0-9a-z]+)$/i;
function tidyLeftovers(dir) {
  try {
    for (const f of fs.readdirSync(dir)) if (LEFTOVER.test(f) && /gloo|sparkwire/i.test(f)) tidy(path.join(dir, f));
  } catch (e) {}
}

async function installMac(dmg) {
  const target = currentBundle();
  if (!target) {
    // can't replace it in place: open the disk image so the new version can be dragged to Applications
    await shell.openPath(dmg);
    return { relaunch: false, opened: true, dmg };
  }
  const mnt = fs.mkdtempSync(path.join(os.tmpdir(), 'gloo-update-'));
  let execPath = null;
  await run('hdiutil', ['attach', '-nobrowse', '-readonly', '-noautoopen', '-mountpoint', mnt, dmg]);
  try {
    const src = fs.readdirSync(mnt).find((f) => f.endsWith('.app'));
    if (!src) throw new Error('No app in the update');
    // the new app keeps its own name (e.g. "Gloo.app"), next to where the old one was
    // fresh names each time: a leftover from an earlier update that macOS won't let Gloo delete (App Management)
    // must never stop this one (that left people on 0.11.1 with a half-deleted "Gloo.app.old")
    const dir = path.dirname(target),
      stamp = Date.now().toString(36),
      final = path.join(dir, src),
      fresh = path.join(dir, `.${src}.new-${stamp}`),
      old = path.join(dir, `.${path.basename(target)}.old-${stamp}`);
    tidyLeftovers(dir);
    await run('ditto', [path.join(mnt, src), fresh]);
    fs.renameSync(target, old);
    try {
      if (final !== target) fs.rmSync(final, { recursive: true, force: true });
      fs.renameSync(fresh, final);
    } catch (e) {
      fs.renameSync(old, target); // put the old one back
      throw e;
    }
    tidy(old); // best effort: the update is in place either way
    execPath = path.join(final, 'Contents', 'MacOS', src.replace(/\.app$/, ''));
  } finally {
    run('hdiutil', ['detach', mnt, '-quiet'], 20000).catch(() => {});
  }
  return { relaunch: true, execPath };
}

/* A one-time feed for Squirrel.Mac on 127.0.0.1 (Squirrel needs a URL; Gloo has already downloaded and checked the
   zip, so Squirrel never fetches anything from the internet itself). Both paths carry a random token; anything else
   gets a 404. file() returns the checked zip, or null while it's still downloading. */
function localFeed(file) {
  const http = require('http');
  const token = crypto.randomBytes(24).toString('hex'),
    feedPath = `/${token}/feed.json`,
    zipPath = `/${token}/${MAC_ZIP}`;
  let base = '';
  const server = http.createServer((req, res) => {
    const p = String(req.url || '').split('?')[0],
      f = file();
    if (req.method === 'GET' && p === feedPath && f) {
      const body = JSON.stringify({ url: base + zipPath });
      res.writeHead(200, { 'content-type': 'application/json', 'content-length': Buffer.byteLength(body), 'cache-control': 'no-cache' });
      return res.end(body);
    }
    if (req.method === 'GET' && p === zipPath && f) {
      res.writeHead(200, { 'content-type': 'application/zip', 'content-length': fs.statSync(f).size });
      return fs.createReadStream(f).pipe(res);
    }
    res.writeHead(404);
    res.end();
  });
  return new Promise((resolve, reject) => {
    server.once('error', reject);
    server.listen(0, '127.0.0.1', () => {
      base = `http://127.0.0.1:${server.address().port}`;
      resolve({ feed: base + feedPath, zip: base + zipPath, close: () => server.close() });
    });
  });
}

// Squirrel.Mac: resolves once the new app is downloaded, unpacked and its signature matches this app's; then
// quitAndInstall() swaps it in and reopens Gloo. Throws (so the caller can fall back) on an unsigned build or any error.
async function installSquirrel(zip, onProgress, waitMs = 5 * 60e3) {
  const au = electron.autoUpdater;
  if (!au) throw new Error('No Squirrel here');
  if (!au.listenerCount('error')) au.on('error', () => {}); // a late Squirrel error must never crash Gloo
  let ready = null;
  const srv = await localFeed(() => ready);
  try {
    au.setFeedURL({ url: srv.feed, headers: { 'Cache-Control': 'no-cache' } }); // throws right away when this copy isn't signed
    ready = await download(zip, onProgress);
    await new Promise((resolve, reject) => {
      let t = null;
      const done = (err) => {
        clearTimeout(t);
        au.removeListener('update-downloaded', ok);
        au.removeListener('update-not-available', none);
        au.removeListener('error', bad);
        if (err) reject(err);
        else resolve();
      };
      const ok = () => done(),
        none = () => done(new Error('macOS didn’t take the update')),
        bad = (e) => done(e instanceof Error ? e : new Error(String(e)));
      au.on('update-downloaded', ok);
      au.on('update-not-available', none);
      au.on('error', bad);
      t = setTimeout(() => done(new Error('The update took too long')), waitMs);
      au.checkForUpdates();
    });
  } finally {
    srv.close();
    if (ready) fs.rmSync(ready, { force: true }); // Squirrel keeps its own copy
  }
  return { squirrel: true };
}
function quitAndInstall() {
  electron.autoUpdater.quitAndInstall();
}

/* Windows: the installer must only run once Gloo has fully exited, or it finds Gloo's files still in use. So it isn't
   started here: main.js saves, then calls runInstallerAfterExit() and quits (see updateflow.js). */
function installWin(exe) {
  return { relaunch: false, quit: true, installer: exe };
}
/* A hidden, detached PowerShell helper, so the person is never left without Gloo:
     1. waits for this Gloo (by PID) and its helper processes to exit, so no file is still in use
     2. runs the one-click installer with --updated (it skips its "Gloo is running" question, keeps the shortcuts, and
        shows its small progress window, so the person can see the update happening); --force-run opens Gloo afterwards
     3. waits for the installer only (not for the Gloo it opens), notes how it went in updates/install.log, and if Gloo
        isn't running a few seconds later (the install failed or was cancelled), opens it again
   The paths go in through the environment, never into the command text. */
const WIN_HELPER = [
  "$ErrorActionPreference = 'SilentlyContinue'",
  'function Note($m) { try { Add-Content -LiteralPath $env:GLOO_LOG -Value ((Get-Date -Format o) + " " + $m) } catch {} }',
  'try { Wait-Process -Id ([int]$env:GLOO_WAIT_PID) -Timeout 60 } catch {}',
  'function Running { @(Get-Process -Name $env:GLOO_NAME | Where-Object { $_.Path -eq $env:GLOO_EXE }).Count -gt 0 }',
  'for ($i = 0; $i -lt 20 -and (Running); $i++) { Start-Sleep -Milliseconds 500 }',
  "Note 'installer start'",
  "$p = Start-Process -FilePath $env:GLOO_INSTALLER -ArgumentList '--updated','--force-run' -PassThru",
  '$code = -1',
  'if ($p) { $null = $p.Handle; $p.WaitForExit(); $code = $p.ExitCode }',
  "Note ('installer exit ' + $code)",
  'Start-Sleep -Seconds 6',
  "if (-not (Running) -and (Test-Path -LiteralPath $env:GLOO_EXE)) { Note 'reopened Gloo'; Start-Process -FilePath $env:GLOO_EXE }",
].join('; ');
const WIN_ARGS = ['--updated', '--force-run'];
function runInstallerAfterExit(exe, pid = process.pid, spawnFn = spawn, appExe = process.execPath) {
  const ps = path.join(process.env.SystemRoot || 'C:\\Windows', 'System32', 'WindowsPowerShell', 'v1.0', 'powershell.exe');
  const opts = { detached: true, stdio: 'ignore', windowsHide: true };
  const child = spawnFn(ps, ['-NoProfile', '-NonInteractive', '-WindowStyle', 'Hidden', '-Command', WIN_HELPER], {
    ...opts,
    env: Object.assign({}, process.env, {
      GLOO_INSTALLER: String(exe),
      GLOO_WAIT_PID: String(pid),
      GLOO_EXE: String(appExe),
      GLOO_NAME: path.win32.basename(String(appExe)).replace(/\.exe$/i, ''),
      GLOO_LOG: path.win32.join(path.win32.dirname(String(exe)), 'install.log'),
    }),
  });
  // no PowerShell: run the installer directly; with --updated it gives Gloo a moment to exit, then closes what's left
  if (child && child.on) child.on('error', () => spawnFn(exe, WIN_ARGS, { detached: true, stdio: 'ignore' }).unref());
  if (child && child.unref) child.unref();
  return child;
}

async function install(info, onProgress) {
  lastSquirrelError = '';
  if (process.platform === 'darwin' && info && info.zip) {
    try {
      return await installSquirrel(info.zip, onProgress);
    } catch (e) {
      lastSquirrelError = String((e && e.message) || e).slice(0, 200); // then the older ways below
    }
  }
  const file = await download(info, onProgress);
  if (process.platform === 'darwin')
    // macOS can refuse to let an app replace itself (App Management); then the disk image opens instead
    return installMac(file).catch(async () => {
      await shell.openPath(file);
      return { relaunch: false, opened: true, dmg: file };
    });
  if (process.platform === 'win32') return installWin(file);
  throw new Error('Updates aren’t supported here');
}

module.exports = {
  check,
  install,
  download,
  newer,
  assetName,
  localFeed,
  installSquirrel,
  quitAndInstall,
  installWin,
  runInstallerAfterExit,
  LEFTOVER,
  WIN_HELPER,
  WIN_ARGS,
  squirrelError: () => lastSquirrelError,
  RELEASES,
  MAC_ZIP,
};
