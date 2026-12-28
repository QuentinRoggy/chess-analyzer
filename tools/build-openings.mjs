// Génère public/vendor/openings.json depuis github.com/lichess-org/chess-openings (CC0).
// Usage : node tools/build-openings.mjs a.tsv b.tsv c.tsv d.tsv e.tsv
import { readFileSync, writeFileSync } from 'node:fs';
import { Chess } from '../public/vendor/chess-1.4.0.js';

const names = [],
  pos = {};
const key = c => c.fen().split(' ').slice(0, 4).join(' ');
for (const file of process.argv.slice(2)) {
  for (const row of readFileSync(file, 'utf8').trim().split('\n').slice(1)) {
    const [eco, name, pgn] = row.split('\t'),
      c = new Chess();
    for (const san of pgn
      .replace(/\d+\.\s*/g, '')
      .trim()
      .split(/\s+/)) {
      c.move(san);
      pos[key(c)] ??= -1;
    }
    pos[key(c)] = names.push(`${eco} ${name}`) - 1;
  }
}
writeFileSync(new URL('../public/vendor/openings.json', import.meta.url), JSON.stringify({ names, pos }));
console.log(names.length, 'ouvertures,', Object.keys(pos).length, 'positions');
