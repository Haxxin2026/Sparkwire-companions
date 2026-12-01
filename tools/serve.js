/* Serves the project so you can open Gloo's room on your phone (same Wi-Fi). Usage: npm run phone */
const http = require('http'),
  fs = require('fs'),
  path = require('path'),
  os = require('os');
const ROOT = path.join(__dirname, '..'),
  PORT = +process.env.PORT || 8080;
const TYPES = {
  '.html': 'text/html',
  '.js': 'application/javascript',
  '.css': 'text/css',
  '.png': 'image/png',
  '.webmanifest': 'application/manifest+json',
  '.json': 'application/json',
  '.woff2': 'font/woff2',
};
http
  .createServer((req, res) => {
    let p = decodeURIComponent(req.url.split('?')[0]);
    if (p === '/') p = '/mobile/index.html';
    const f = path.normalize(path.join(ROOT, p));
    if (!f.startsWith(ROOT) || f.includes('node_modules')) {
      res.writeHead(403);
      return res.end();
    }
    fs.readFile(f, (err, buf) => {
      if (err) {
        res.writeHead(404);
        return res.end('Not found');
      }
      res.writeHead(200, { 'Content-Type': TYPES[path.extname(f)] || 'application/octet-stream', 'Cache-Control': 'no-cache' });
      res.end(buf);
    });
  })
  .listen(PORT, '0.0.0.0', () => {
    const ips = Object.values(os.networkInterfaces())
      .flat()
      .filter((i) => i && i.family === 'IPv4' && !i.internal)
      .map((i) => i.address);
    console.log(
      `\nGoo's room is running.\n  On this computer:  http://localhost:${PORT}/mobile/index.html\n  On your phone:     ${ips.map((ip) => `http://${ip}:${PORT}/mobile/index.html`).join('\n                     ') || '(no network found)'}\n  Desktop preview:   http://localhost:${PORT}/desktop/overlay.html\n\nPress Ctrl+C to stop.`,
    );
  });
