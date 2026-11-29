// Builds the public website into _site/: landing page, phone app (/app/), desktop demo (/demo/), shared engine (/core/).
// No dependencies. Usage: node tools/build-web.js
const fs = require('fs'), path = require('path');
const root = path.join(__dirname, '..'), out = path.join(root, '_site');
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
console.log('Built', out);
