// Static preview of the site with GitHub Pages-style URL resolution. See bin/preview-start.
const fs = require('fs');
const http = require('http');
const path = require('path');

const root = fs.realpathSync(path.resolve(__dirname, '..'));
const port = Number(process.env.SANDBOX_PREVIEW_PORT || 3000);

const types = {
  '.html': 'text/html; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.js': 'text/javascript; charset=utf-8',
  '.json': 'application/json; charset=utf-8',
  '.svg': 'image/svg+xml',
  '.png': 'image/png',
  '.jpg': 'image/jpeg',
  '.jpeg': 'image/jpeg',
  '.gif': 'image/gif',
  '.ico': 'image/x-icon',
  '.pdf': 'application/pdf',
  '.txt': 'text/plain; charset=utf-8',
  '.md': 'text/markdown; charset=utf-8',
  '.woff': 'font/woff',
  '.woff2': 'font/woff2',
  '.mp3': 'audio/mpeg',
  '.mp4': 'video/mp4',
};

// Dotfiles (and so "..") and "_" files are not published by Pages; bin/ is excluded in _config.yml.
function refused(urlPath) {
  const segments = urlPath.split('/').filter(Boolean);
  return /[\0\\]/.test(urlPath) || segments[0] === 'bin' || segments.some((s) => /^[._]/.test(s));
}

function stat(urlPath) {
  try {
    return fs.statSync(path.join(root, urlPath));
  } catch {
    return null;
  }
}

function send(res, status, file) {
  let body;
  try {
    if (!fs.realpathSync(file).startsWith(root + path.sep)) throw new Error('outside root');
    body = fs.readFileSync(file);
  } catch {
    if (status === 404) return end(res, 404, 'Not found');
    return send(res, 404, path.join(root, '404.html'));
  }
  const type = types[path.extname(file).toLowerCase()] || 'application/octet-stream';
  end(res, status, body, { 'Content-Type': type });
}

function end(res, status, body, headers) {
  res.writeHead(status, {
    'Content-Type': 'text/plain; charset=utf-8',
    'Content-Length': Buffer.byteLength(body),
    'Cache-Control': 'no-store',
    ...headers,
  });
  res.end(body);
}

function handle(req, res) {
  if (req.method !== 'GET' && req.method !== 'HEAD') return end(res, 405, 'Method not allowed', { Allow: 'GET, HEAD' });

  // Not `new URL`: it normalises ".." away before it can be refused.
  const [rawPath, ...query] = req.url.split('?');
  let urlPath;
  try {
    urlPath = decodeURIComponent(rawPath);
  } catch {
    return end(res, 400, 'Bad request');
  }

  const notFound = () => send(res, 404, path.join(root, '404.html'));
  if (refused(urlPath)) return notFound();

  const slash = urlPath.endsWith('/');
  const found = stat(urlPath);
  if (!slash) {
    if (found?.isFile()) return send(res, 200, path.join(root, urlPath));
    if (stat(`${urlPath}.html`)?.isFile()) return send(res, 200, path.join(root, `${urlPath}.html`));
  }
  if (!found?.isDirectory()) return notFound();
  if (slash) return send(res, 200, path.join(root, urlPath, 'index.html'));

  // One leading slash only, so the Location can't be protocol-relative.
  const location = [`${rawPath.replace(/^\/+/, '/')}/`, ...query].join('?');
  end(res, 301, 'Moved permanently', { Location: location });
}

http.createServer(handle).listen(port, '0.0.0.0', () => {
  // Written here rather than from $! in bin/preview-start: `node` may be a shim that runs us as a child.
  fs.writeFileSync(path.join(root, '.preview.pid'), `${process.pid}\n`);
  console.log(`listening on ${port}`);
});
