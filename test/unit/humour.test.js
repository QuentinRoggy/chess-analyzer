import { test } from 'node:test';
import assert from 'node:assert/strict';
import { grade, remark } from '../../public/js/humour.js';

test('la remarque est stable, et colle à la situation', () => {
  const r = { kind: 'blun', mine: true, ply: 16 };
  assert.equal(remark(r), remark(r));
  assert.match(remark({ ...r, ply: 0, queenLost: true }), /madame/);
  assert.match(remark({ kind: 'miss', mine: true, ply: 0, mateMissed: true }), /mat/);
  assert.match(remark({ kind: 'best', mine: false, ply: 1, mates: true }), /Revanche/);
});
test('les coups ordinaires restent sans remarque', () => {
  for (const kind of ['best', 'great', 'ok', 'book']) assert.equal(remark({ kind, mine: true, ply: 3 }), null);
  assert.equal(remark({ kind: 'inacc', mine: false, ply: 3 }), null);
});
test('les grades', () => {
  assert.equal(grade(97, 0)[0], 'Imposteur');
  assert.equal(grade(97, 1)[0], 'Patzer en rémission');
  assert.equal(grade(20, 6)[0], 'Grand maître patzer');
});
