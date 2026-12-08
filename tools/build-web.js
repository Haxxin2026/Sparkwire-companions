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
// every desktop script the overlay page loads (overlay.js, tour.js, guide.js, ...), so the demo never 404s on one
const overlayHtml = fs.readFileSync(path.join(root, 'desktop/overlay.html'), 'utf8');
for (const [, src] of overlayHtml.matchAll(/<script[^>]*\bsrc="([^"/:?#]+\.js)"/g))
  fs.copyFileSync(path.join(root, 'desktop', src), path.join(out, 'demo', src));
fs.copyFileSync(path.join(root, 'desktop/icon.png'), path.join(out, 'demo/icon.png'));
fs.copyFileSync(path.join(root, 'mobile/icon-192.png'), path.join(out, 'icon-192.png'));
fs.writeFileSync(path.join(out, '.nojekyll'), '');
fs.writeFileSync(path.join(out, 'CNAME'), 'gloostudy.com\n'); // the site's own domain (also set in GitHub → Settings → Pages)
// download pages: gloostudy.com/download/mac, /download/mac-intel, /download/windows
// (the files themselves are stored with each GitHub release; people only ever see the site's address)
// From 0.10.0 the Mac app is one universal app (Apple Silicon and Intel). It is also stored under the old per-chip
// names, so both Mac pages give every Mac a file that opens. Signed and notarized: no "Open Anyway" steps.
const MAC_STEPS = [
  'Open the download and drag <b>Gloo</b> into Applications.',
  'Open Gloo from Applications. macOS asks once if you want to open it; click <b>Open</b>.',
  'When Gloo asks to control your browser or see which window is in front, click <b>Allow</b>. After that Gloo updates itself.',
];
const DL = {
  mac: { name: 'Mac', file: 'Gloo-mac-arm64.dmg', steps: MAC_STEPS },
  'mac-intel': { name: 'Mac', file: 'Gloo-mac-x64.dmg', steps: MAC_STEPS, hidden: true },
  windows: {
    name: 'Windows',
    file: 'Gloo-win-x64.exe',
    steps: [
      'Run the installer.',
      'If Windows says it protected your PC, click <b>More info</b>, then <b>Run anyway</b>.',
      'Gloo appears at the bottom of your screen. Its menu is in the system tray.',
    ],
  },
};
// cookie-free download counter (cloudflare/dl-counter). The download links go to COUNTER/get/<slug>?from=site, which
// counts the download (people and bots apart) and redirects to the newest release file. Empty = link GitHub directly.
const COUNTER = 'https://gloo-dl.gloostudy.workers.dev';
const REL = 'https://github.com/Haxxin2026/Sparkwire-companions/releases/latest/download/';
const dlUrl = (slug, file) => (COUNTER ? `${COUNTER}/get/${slug}?from=site` : REL + file);
const tpl = fs.readFileSync(path.join(root, 'site/download/page.html'), 'utf8');
// GitHub Pages can't send security headers, so each generated page carries a Content-Security-Policy <meta>.
// Its few inline scripts are allowed by their SHA-256 hash only; nothing else can run.
// `connect` lists the only origins the page may fetch from; none by default (the download link is a plain navigation, which CSP doesn't limit).
// A page with the Cloudflare Web Analytics beacon may also load that one script and send its page-view count.
const withCsp = (html, { connect = [] } = {}) => {
  const hashes = [...html.matchAll(/<script>([\s\S]*?)<\/script>/g)].map(
    (m) => `'sha256-${require('crypto').createHash('sha256').update(m[1]).digest('base64')}'`,
  );
  const scripts = [...hashes];
  connect = [...connect];
  if (html.includes('src="https://static.cloudflareinsights.com/beacon.min.js"')) {
    scripts.push('https://static.cloudflareinsights.com');
    connect.push('https://cloudflareinsights.com');
  }
  const csp = `default-src 'self'; script-src ${scripts.join(' ') || "'none'"}; style-src 'self' 'unsafe-inline'; img-src 'self'; font-src 'self'; connect-src ${connect.join(' ') || "'none'"}; object-src 'none'; base-uri 'none'; form-action 'none'`;
  return html.replace('<meta charset="utf-8">', `<meta charset="utf-8"><meta http-equiv="Content-Security-Policy" content="${csp}">`);
};
fs.rmSync(path.join(out, 'download'), { recursive: true, force: true });
for (const [slug, d] of Object.entries(DL)) {
  const others = Object.entries(DL)
    .filter(([s, o]) => s !== slug && !o.hidden && !(slug === 'mac-intel' && s === 'mac'))
    .map(([s, o]) => ` <a href="../${s}/">${o.name}</a>`)
    .join('');
  const html = tpl
    .replace(/{{NAME}}/g, d.name)
    .replace(/{{URL}}/g, dlUrl(slug, d.file))
    .replace('{{STEPS}}', d.steps.map((x) => `<li>${x}</li>`).join(''))
    .replace('{{OTHERS}}', others);
  fs.mkdirSync(path.join(out, 'download', slug), { recursive: true });
  fs.writeFileSync(path.join(out, 'download', slug, 'index.html'), withCsp(html));
}
// /download/ on its own picks the right one for the visitor's computer
fs.writeFileSync(
  path.join(out, 'download', 'index.html'),
  withCsp(`<!DOCTYPE html><meta charset="utf-8"><title>Download Gloo</title><meta name="robots" content="noindex"><script>location.replace(/Windows/i.test(navigator.userAgent) ? 'windows/' : 'mac/');</script><a href="mac/">Mac</a> · <a href="windows/">Windows</a>`),
);
// cache-busting: browsers and the Pages CDN keep old scripts/images for a while, so stamp every local asset with this build's version
const V = (process.env.GITHUB_SHA || String(Date.now())).slice(0, 8);
// (fonts are left alone: site.css asks for them without a stamp, so a stamped <link rel=preload> would download them twice)
const stamp = (file) => {
  const f = path.join(out, file);
  if (!fs.existsSync(f)) return;
  let h = fs.readFileSync(f, 'utf8');
  h = h.replace(
    /\b(src|href|data-src|poster)="(?!https?:|data:|mailto:|#|\/\/)([^"?#]+\.(?:js|css|jpg|jpeg|png|webp|mp4|svg))"/g,
    (m, a, u) => `${a}="${u}?v=${V}"`,
  );
  h = h.replace(/data-src="demo\/\?embed"/g, `data-src="demo/?embed&v=${V}"`).replace(/href="demo\/"/g, `href="demo/?v=${V}"`);
  fs.writeFileSync(f, h);
};
['index.html', 'demo/index.html'].forEach(stamp);
console.log('Built', out);
