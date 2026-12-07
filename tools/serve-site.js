/* Serves the built website (_site/, from `node tools/build-web.js`) on localhost for tests and Lighthouse.
   Like GitHub Pages: /dir/ serves dir/index.html, unknown paths get 404. Usage: node tools/serve-site.js [port] */
const http = require('http'),
  fs = require('fs'),
  path = require('path');
const ROOT = path.resolve(process.env.SITE_DIR || path.join(__dirname, '..', '_site')),
  PORT = +process.argv[2] || +process.env.PORT || 4173;
const TYPES = {
  '.html': 'text/html; charset=utf-8',
  '.js': 'text/javascript; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.png': 'image/png',
  '.jpg': 'image/jpeg',
  '.jpeg': 'image/jpeg',
  '.svg': 'image/svg+xml',
  '.webp': 'image/webp',
  '.mp4': 'video/mp4',
  '.woff2': 'font/woff2',
  '.json': 'application/json',
  '.webmanifest': 'application/manifest+json',
};
http
  .createServer((req, res) => {
    let p;
    try {
      p = decodeURIComponent(req.url.split('?')[0]);
    } catch (e) {
      res.writeHead(400);
      return res.end();
    }
    let f = path.normalize(path.join(ROOT, p));
    if (f !== ROOT && !f.startsWith(ROOT + path.sep)) {
      res.writeHead(403);
      return res.end();
    }
    try {
      if (fs.statSync(f).isDirectory()) {
        if (!p.endsWith('/')) {
          res.writeHead(301, { location: p + '/' });
          return res.end();
        }
        f = path.join(f, 'index.html');
      }
    } catch (e) {}
    fs.readFile(f, (err, buf) => {
      if (err) {
        res.writeHead(404, { 'content-type': 'text/plain' });
        return res.end('Not found');
      }
      res.writeHead(200, { 'content-type': TYPES[path.extname(f).toLowerCase()] || 'application/octet-stream' });
      res.end(buf);
    });
  })
  .listen(PORT, '127.0.0.1', () => console.log('Serving ' + ROOT + ' at http://127.0.0.1:' + PORT + '/'));
