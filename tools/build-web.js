// Builds the public website into _site/: landing page, phone app (/app/), desktop demo (/demo/), shared engine (/core/).
// No dependencies. Usage: node tools/build-web.js
const fs = require('fs'),
  path = require('path');
const root = path.join(__dirname, '..'),
  out = path.join(root, '_site');
fs.rmSync(out, { recursive: true, force: true });
const copy = (from, to) => fs.cpSync(path.join(root, from), path.join(out, to), { recursive: true });
copy('site', '.');
copy('core', 'core');
copy('mobile', 'app');
fs.mkdirSync(path.join(out, 'demo'), { recursive: true });
fs.copyFileSync(path.join(root, 'desktop/overlay.html'), path.join(out, 'demo/index.html'));
fs.copyFileSync(path.join(root, 'desktop/overlay.js'), path.join(out, 'demo/overlay.js'));
fs.copyFileSync(path.join(root, 'desktop/icon.png'), path.join(out, 'demo/icon.png'));
fs.copyFileSync(path.join(root, 'mobile/icon-192.png'), path.join(out, 'icon-192.png'));
fs.writeFileSync(path.join(out, '.nojekyll'), '');
fs.writeFileSync(path.join(out, 'CNAME'), 'gloostudy.com\n'); // the site's own domain (also set in GitHub → Settings → Pages)
// download pages: gloostudy.com/download/mac, /download/mac-intel, /download/windows
// (the files themselves are stored with each GitHub release; people only ever see the site's address)
const REL = 'https://github.com/Haxxin2026/Sparkwire-companions/releases/latest/download/';
const MAC_STEPS = [
  'Open the download and drag <b>Gloo</b> into Applications.',
  'Open Gloo. macOS stops it the first time.',
  'Go to System Settings → Privacy &amp; Security and click <b>Open Anyway</b>. You only do this once; after that Gloo updates itself.',
];
const DL = {
  mac: { name: 'Mac (Apple Silicon)', file: 'Gloo-mac-arm64.dmg', steps: MAC_STEPS.concat(['If it says the app is damaged, run <code>xattr -cr "/Applications/Gloo.app"</code> in Terminal.']) },
  'mac-intel': { name: 'Mac (Intel)', file: 'Gloo-mac-x64.dmg', steps: MAC_STEPS },
  windows: {
    name: 'Windows',
    file: 'Gloo-win-x64.exe',
    steps: ['Run the installer.', 'If Windows says it protected your PC, click <b>More info</b>, then <b>Run anyway</b>.', 'Gloo appears at the bottom of your screen. Its menu is in the system tray.'],
  },
};
const tpl = fs.readFileSync(path.join(root, 'site/download/page.html'), 'utf8');
fs.rmSync(path.join(out, 'download'), { recursive: true, force: true });
for (const [slug, d] of Object.entries(DL)) {
  const others = Object.entries(DL)
    .filter(([s]) => s !== slug)
    .map(([s, o]) => ` <a href="../${s}/">${o.name}</a>`)
    .join('');
  const html = tpl
    .replace(/{{NAME}}/g, d.name)
    .replace(/{{URL}}/g, REL + d.file)
    .replace('{{STEPS}}', d.steps.map((x) => `<li>${x}</li>`).join(''))
    .replace('{{OTHERS}}', others);
  fs.mkdirSync(path.join(out, 'download', slug), { recursive: true });
  fs.writeFileSync(path.join(out, 'download', slug, 'index.html'), html);
}
// /download/ on its own picks the right one for the visitor's computer
fs.writeFileSync(
  path.join(out, 'download', 'index.html'),
  `<!DOCTYPE html><meta charset="utf-8"><title>Download Gloo</title><meta name="robots" content="noindex"><script>location.replace(/Windows/i.test(navigator.userAgent) ? 'windows/' : 'mac/');</script><a href="mac/">Mac</a> · <a href="windows/">Windows</a>`,
);
// cache-busting: browsers and the Pages CDN keep old scripts/images for a while, so stamp every local asset with this build's version
const V = (process.env.GITHUB_SHA || String(Date.now())).slice(0, 8);
const stamp = (file) => {
  const f = path.join(out, file);
  if (!fs.existsSync(f)) return;
  let h = fs.readFileSync(f, 'utf8');
  h = h.replace(
    /\b(src|href|data-src|poster)="(?!https?:|data:|mailto:|#|\/\/)([^"?#]+\.(?:js|css|jpg|jpeg|png|webp|mp4|svg|woff2))"/g,
    (m, a, u) => `${a}="${u}?v=${V}"`,
  );
  h = h.replace(/data-src="demo\/\?embed"/g, `data-src="demo/?embed&v=${V}"`).replace(/href="demo\/"/g, `href="demo/?v=${V}"`);
  fs.writeFileSync(f, h);
};
['index.html', 'demo/index.html'].forEach(stamp);
console.log('Built', out);
