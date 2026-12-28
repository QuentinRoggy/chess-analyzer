// Serveur de développement : fichiers de public/ + le même relais que nginx. Ne pas utiliser en production.
import { createServer } from 'node:http';
import { readFile } from 'node:fs/promises';
import { extname, join, normalize } from 'node:path';

const ROOT = join(import.meta.dirname, 'public');
const API = process.env.CHESS_API ?? 'https://api.chess.com/pub/';
// Même politique de sécurité qu'en production : une page qui marche ici marche derrière nginx.
const CSP = /Content-Security-Policy "([^"]+)"/.exec(
  await readFile(join(import.meta.dirname, 'nginx/debrief.conf'), 'utf8'),
)[1];
const PORT = +(process.env.PORT ?? 8080);
const TYPES = {
  '.html': 'text/html',
  '.css': 'text/css',
  '.js': 'text/javascript',
  '.wasm': 'application/wasm',
  '.woff2': 'font/woff2',
  '.svg': 'image/svg+xml',
  '.json': 'application/json',
  '.png': 'image/png',
  '.webmanifest': 'application/manifest+json',
};

createServer(async (req, res) => {
  const { pathname } = new URL(req.url, 'http://localhost');
  const api = /^\/api\/(player\/[\w-]{1,50}\/games\/(?:archives|\d{4}\/\d{2}))$/.exec(pathname);
  try {
    if (api) {
      const r = await fetch(API + api[1], {
        headers: { 'User-Agent': `Patzer-dev/1.0 (username: ${process.env.CHESS_USER ?? 'inconnu'})` },
      });
      res.writeHead(r.status, { 'Content-Type': 'application/json' }).end(Buffer.from(await r.arrayBuffer()));
      return;
    }
    const file = normalize(join(ROOT, pathname.endsWith('/') ? pathname + 'index.html' : pathname));
    if (!file.startsWith(ROOT)) throw new Error('hors du site');
    const body = await readFile(file);
    res
      .writeHead(200, { 'Content-Type': TYPES[extname(file)] ?? 'text/plain', 'Content-Security-Policy': CSP })
      .end(body);
  } catch {
    res.writeHead(api ? 502 : 404).end();
  }
}).listen(PORT, '127.0.0.1', () => console.log(`http://localhost:${PORT}`));
