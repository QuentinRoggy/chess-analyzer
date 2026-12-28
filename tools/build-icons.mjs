// Fabrique les icônes d'installation à partir de public/icon.svg : node tools/build-icons.mjs
// Utilise le Chromium des tests (ou CHROME_PATH).
import { readFile, writeFile } from 'node:fs/promises';
import { chromium } from '@playwright/test';

const PUBLIC = new URL('../public/', import.meta.url);
const svg = await readFile(new URL('icon.svg', PUBLIC), 'utf8');
const [, square, king] = /^<svg[^>]*>(<rect[^>]*\/>)(.*)<\/svg>$/s.exec(svg.trim());
/** Fond jusqu'aux bords : le téléphone découpe lui-même la forme. Le roi est réduit pour rester entier. */
const full = scale =>
  `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 45 45">${square.replace(/ rx="[^"]*"/, '')}` +
  `<g transform="translate(22.5 22.5) scale(${scale}) translate(-22.5 -22.5)">${king}</g></svg>`;

const ICONS = [
  ['icon-192.png', 192, svg],
  ['icon-512.png', 512, svg],
  ['icon-maskable-512.png', 512, full(0.82)],
  ['apple-touch-icon.png', 180, full(0.9)],
];
const browser = await chromium.launch({ executablePath: process.env.CHROME_PATH });
for (const [name, size, source] of ICONS) {
  const page = await browser.newPage({ viewport: { width: size, height: size } });
  await page.setContent(`<style>body{margin:0}svg{display:block;width:100vw;height:100vh}</style>${source}`);
  await writeFile(new URL('icons/' + name, PUBLIC), await page.screenshot({ omitBackground: source === svg }));
  await page.close();
}
await browser.close();
