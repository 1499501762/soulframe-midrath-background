// Local-only, preview files only. Never expose repository data or the source clip.
import { createServer } from 'node:http';
import { readFile } from 'node:fs/promises';
import { extname, resolve } from 'node:path';
import { gzipSync } from 'node:zlib';

const types = {
  '.js': 'text/javascript',
  '.webp': 'image/webp',
  '.avif': 'image/avif',
  '.css': 'text/css',
  '.html': 'text/html',
};
const imageAsset =
  /^\/assets\/midrath\/(?:winter\/)?Midrath-(?:Winter-)?[A-Za-z0-9]+(?:\.small)?\.(?:webp|avif)$/;
const files = new Set([
  ...[
    'index.html',
    'preview.css',
    'preview.js',
    ...['Rest', 'Grove', 'Thistles', 'Clouds', 'Clouds2', 'Clouds3', 'Clouds4', 'Reeds', 'Motion'].map(
      (n) => 'winter/Midrath-Winter-' + n + '.webp'
    ),
    ...['Rest', 'Grove', 'Thistles', 'Clouds', 'Clouds2', 'Clouds3', 'Clouds4', 'Moon', 'Suns'].map((n) => 'Midrath-' + n + '.webp'),
  ].map((f) => '/assets/midrath/' + f),
  ...['Scene.js', 'Scene.min.js', 'Scene.css', 'Sky.js', 'Sky.min.js'].map(
    (f) => '/wiki/mediawiki/Gadget-Midrath' + f
  ),
]);
createServer(async (req, res) => {
  const path = req.url.split('?')[0];
  if (path === '/') return res.writeHead(302, { Location: '/assets/midrath/index.html' }).end();
  if (!files.has(path) && !imageAsset.test(path)) return res.writeHead(404).end();
  try {
    const bytes = await readFile(resolve(import.meta.dirname, '..', '.' + path));
    const ext = extname(path);
    const headers = {
      'Content-Type': types[ext],
      'Cache-Control': ext === '.webp' || ext === '.avif' ? 'public, max-age=60' : 'no-store',
    };
    let body = bytes;
    if (
      (ext === '.js' || ext === '.css' || ext === '.html') &&
      /\bgzip\b/.test(req.headers['accept-encoding'] || '')
    ) {
      body = gzipSync(bytes);
      headers['Content-Encoding'] = 'gzip';
      headers.Vary = 'Accept-Encoding';
    }
    res.writeHead(200, headers).end(body);
  } catch {
    res.writeHead(404).end();
  }
}).listen(41249, '127.0.0.1', () => console.log('http://127.0.0.1:41249/'));
