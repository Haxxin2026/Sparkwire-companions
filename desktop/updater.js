/* Updates from the project's GitHub releases, without needing a signed app.
   check()   -> asks GitHub for the latest release and picks the file for this computer
   install() -> downloads it, checks its size and the SHA-256 GitHub lists for it (no checksum, no update), then
                Mac: copies the new app over this one and restarts (falls back to opening the disk image)
                Windows: runs the installer quietly; it reopens Gloo when done
   Only GitHub is contacted, and only to read the public release list and download the app. */
const { app, net, shell } = require('electron');
const fs = require('fs'),
  path = require('path'),
  os = require('os'),
  crypto = require('crypto');
const { execFile, spawn } = require('child_process');
const { isReleaseUrl } = require('./security');

const REPO = 'Haxxin2026/Sparkwire-companions';
const RELEASES = `https://github.com/${REPO}/releases/latest`;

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
  // only this repo's own HTTPS release files, and only with GitHub's SHA-256 for the file (every upload has one)
  if (!a || !isReleaseUrl(a.browser_download_url, 'download') || !/^sha256:[0-9a-f]{64}$/i.test(a.digest || '')) return null;
  const notes = String(r.body || '')
    .split('\n')
    .map((l) => l.replace(/^[-*#\s]+/, '').trim())
    .filter((l) => l && !/^goo desktop app|\.dmg|\.exe|code-signed|open anyway|run anyway/i.test(l))
    .slice(0, 6);
  return {
    version,
    url: a.browser_download_url,
    size: a.size,
    sha256: a.digest.slice(7).toLowerCase(),
    name: a.name,
    notes,
    page: isReleaseUrl(r.html_url) ? r.html_url : RELEASES,
  };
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

async function installMac(dmg) {
  const target = currentBundle();
  if (!target) {
    // can't replace it in place: open the disk image so the new version can be dragged to Applications
    await shell.openPath(dmg);
    return { relaunch: false, opened: true };
  }
  const mnt = fs.mkdtempSync(path.join(os.tmpdir(), 'gloo-update-'));
  let execPath = null;
  await run('hdiutil', ['attach', '-nobrowse', '-readonly', '-noautoopen', '-mountpoint', mnt, dmg]);
  try {
    const src = fs.readdirSync(mnt).find((f) => f.endsWith('.app'));
    if (!src) throw new Error('No app in the update');
    // the new app keeps its own name (e.g. "Gloo.app"), next to where the old one was
    const final = path.join(path.dirname(target), src),
      fresh = final + '.new',
      old = target + '.old';
    fs.rmSync(fresh, { recursive: true, force: true });
    fs.rmSync(old, { recursive: true, force: true });
    await run('ditto', [path.join(mnt, src), fresh]);
    fs.renameSync(target, old);
    try {
      if (final !== target) fs.rmSync(final, { recursive: true, force: true });
      fs.renameSync(fresh, final);
    } catch (e) {
      fs.renameSync(old, target); // put the old one back
      throw e;
    }
    fs.rmSync(old, { recursive: true, force: true });
    execPath = path.join(final, 'Contents', 'MacOS', src.replace(/\.app$/, ''));
  } finally {
    run('hdiutil', ['detach', mnt, '-quiet'], 20000).catch(() => {});
  }
  return { relaunch: true, execPath };
}

function installWin(exe) {
  // the one-click installer replaces the app in place; --force-run opens Gloo again afterwards
  spawn(exe, ['/S', '--force-run'], { detached: true, stdio: 'ignore' }).unref();
  return { relaunch: false, quit: true };
}

async function install(info, onProgress) {
  const file = await download(info, onProgress);
  if (process.platform === 'darwin')
    // macOS can refuse to let an app replace itself (App Management); then the disk image opens instead
    return installMac(file).catch(async () => {
      await shell.openPath(file);
      return { relaunch: false, opened: true };
    });
  if (process.platform === 'win32') return installWin(file);
  throw new Error('Updates aren’t supported here');
}

module.exports = { check, install, download, newer, assetName, RELEASES };
