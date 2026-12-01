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
