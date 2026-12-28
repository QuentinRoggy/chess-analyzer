// La voix du correcteur : remarques manuscrites et grades. Sans DOM.
// Règle : on rit avec le joueur, jamais de sa personne. Une remarque n'affirme rien de faux sur la position.
import { accuracy } from './judge.js';

const LINES = {
  me: {
    queen: ['Adieu, madame.', 'La dame a été prévenue trop tard.', 'Sans la dame, on voyage plus léger.'],
    blun: [
      'Le doigt est parti avant le cerveau.',
      "Personne n'a rien vu. Sauf Stockfish.",
      "On dira que c'était un sacrifice.",
      'Un classique de la maison.',
      'Ça arrive aux meilleurs. Et surtout à nous.',
    ],
    err: ["L'idée était bonne. Dans une autre position.", 'Presque.', 'Sur le moment, ça semblait malin.'],
    inacc: ['Pas grave. Enfin, un peu.', 'Stockfish a levé un sourcil.', 'On a connu pire. Souvent.'],
    mate: ['Le mat était là. Il faisait coucou.', 'Pourquoi faire court quand on peut faire long ?'],
    miss: ['Un cadeau, poliment refusé.', 'Trop honnête pour en profiter.'],
    brill: ["Qui es-tu, et qu'as-tu fait du patzer ?", 'À encadrer.', "Fais comme si c'était prévu."],
    top: ['Attention, ça ressemble à du talent.', 'Celui-là, on le garde.'],
    only: ['Difficile de se tromper. On a eu peur quand même.'],
    win: ['Échec, mat, et mauvaise foi.'],
  },
  foe: {
    blun: ['Merci pour le cadeau.', 'Patzer reconnaît patzer.', 'Il y en a des deux côtés du plateau.'],
    err: ["Tu n'es pas seul.", 'On compatit. Un peu.'],
    miss: ["Ouf, il n'a rien vu.", 'Sauvé par un confrère.'],
    brill: ['Là, rien à dire. Chapeau.'],
    win: ['Bien joué. Revanche ?'],
  },
};
/** Remarque pour un coup, ou null. Toujours la même pour un même coup. */
export function remark({ kind, mine, ply, queenLost, mateMissed, mates }) {
  const set = LINES[mine ? 'me' : 'foe'];
  const list = (mates && set.win) || (queenLost && set.queen) || (mateMissed && set.mate) || set[kind];
  return list ? list[ply % list.length] : null;
}

// Du plus propre au plus patzer : plus on gaffe, plus le grade est prestigieux.
const GRADES = [
  [95, 'Imposteur', 'Trop propre. On va vérifier tes papiers.'],
  [88, 'Patzer en rémission', 'Rechute possible à tout moment.'],
  [78, 'Patzer du dimanche', 'Du talent, par intermittence.'],
  [65, 'Patzer confirmé', 'De la constance dans la gaffe.'],
  [0, 'Grand maître patzer', 'Le plus haut grade de la maison.'],
];
/** Grade du joueur : [titre, commentaire]. Une gaffe ou une occasion manquée empêche d'être un imposteur. */
export function grade(accuracy, blots) {
  const a = blots ? Math.min(accuracy, 94) : accuracy;
  return GRADES.find(([min]) => a >= min).slice(1);
}
/** Grade d'après les coups jugés du joueur, ou null si la partie est trop courte. */
export function gradeOf(marks) {
  if (marks.length < 5) return null;
  return grade(accuracy(marks), marks.filter(m => m.k === 'miss' || m.k === 'blun').length);
}
