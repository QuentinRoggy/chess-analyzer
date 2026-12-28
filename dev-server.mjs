// Serveur de développement : fichiers de public/ + le même relais que nginx. Ne pas utiliser en production.
import { createServer } from 'node:http';
import { readFile } from 'node:fs/promises';
import { extname, join, normalize } from 'node:path';

const ROOT = join(import.meta.dirname, 'public');
const API = process.env.CHESS_API ?? 'https://api.chess.com/pub/';
const TYPES = { '.html': 'text/html', '.css': 'text/css', '.js': 'text/javascript', '.wasm': 'application/wasm', '.woff2': 'font/woff2' };

createServer(async (req, res) => {
  const { pathname } = new URL(req.url, 'http://localhost');
  const api = /^\/api\/(player\/[\w-]{1,50}\/games\/(?:archives|\d{4}\/\d{2}))$/.exec(pathname);
  try {
    if (api) {
      const r = await fetch(API + api[1], { headers: { 'User-Agent': `Debrief-dev/1.0 (username: ${process.env.CHESS_USER ?? 'inconnu'})` } });
      res.writeHead(r.status, { 'Content-Type': 'application/json' }).end(Buffer.from(await r.arrayBuffer()));
      return;
    }
    const file = normalize(join(ROOT, pathname.endsWith('/') ? pathname + 'index.html' : pathname));
    if (!file.startsWith(ROOT)) throw new Error('hors du site');
    const body = await readFile(file);
    res.writeHead(200, { 'Content-Type': TYPES[extname(file)] ?? 'text/plain' }).end(body);
  } catch {
    res.writeHead(api ? 502 : 404).end();
  }
}).listen(8080, '127.0.0.1', () => console.log('http://localhost:8080'));
