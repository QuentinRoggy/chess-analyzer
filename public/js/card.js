// Contenu de la carte à partager. Sans DOM : le dessin est dans share.js.
// Règle : le nom de l'adversaire ne sort jamais d'ici.
import { accuracy, isFaultKind } from './judge.js';
import { gradeOf } from './humour.js';

/** Numéro du coup le plus coûteux d'un camp parmi ses fautes, ou 0. `marks[i]` juge le i-ème coup. */
export function worstFault(moves, marks, color) {
  return moves.reduce((worst, m, j) => {
    const mark = marks[j + 1];
    if (m.color !== color || !isFaultKind(mark?.k)) return worst;
    return !worst || mark.loss > marks[worst].loss ? j + 1 : worst;
  }, 0);
}

/**
 * Textes et position de la carte, pour une partie analysée du joueur.
 * `color` : son camp. `named` : montrer son pseudo. `fun` : remarques du correcteur.
 * `title(i)` et `remark(i)` : libellé et remarque du coup i.
 */
export function cardOf({ game, marks, evals, color, named, fun, title, remark }) {
  const [me, foe] = color === 'w' ? [game.white, game.black] : [game.black, game.white],
    mine = marks.filter((_, i) => i && game.moves[i - 1].color === color),
    worst = worstFault(game.moves, marks, color),
    at = worst || game.moves.length,
    won = color === 'w' ? '1-0' : '0-1',
    result =
      game.result === '1/2-1/2'
        ? 'Nulle'
        : game.result === '*'
          ? 'Partie'
          : game.result === won
            ? 'Victoire'
            : 'Défaite';
  const grade = fun ? gradeOf(mine) : null;
  return {
    player: named ? me.name : '',
    fun,
    grade,
    fen: game.fens[at],
    move: game.moves[at - 1],
    flip: color === 'b',
    kind: worst ? marks[worst].k : null,
    best: (worst && evals[worst - 1]?.pv?.[0]) || null,
    caption: worst ? title(worst) : 'Position finale',
    remark: (fun && worst && remark(worst)) || '',
    accuracy: `${accuracy(mine)} % de précision`,
    result: `${result} contre un adversaire${foe.rating ? ` à ${foe.rating}` : ''}`,
    share: grade ? `Mon grade : ${grade[0]}. Et toi ? https://patzer.fr` : 'Ma partie, analysée sur https://patzer.fr',
  };
}
