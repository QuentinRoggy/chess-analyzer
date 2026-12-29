// Temps passé sur chaque coup, d'après les horloges du PGN. Sans DOM. Durées en millisecondes.

/** Lit l'horloge d'un commentaire PGN (« [%clk 0:02:58.9] »), ou null. */
export function readClock(comment) {
  const m = /\[%clk\s+(\d+):(\d{1,2}):(\d{1,2}(?:\.\d+)?)\s*\]/.exec(comment);
  return m && Math.round((m[1] * 3600 + m[2] * 60 + +m[3]) * 1000);
}

/**
 * Temps de chaque coup, ou null quand il est inconnu ou incohérent.
 * `control` : en-tête TimeControl, « 180 » ou « 180+2 ». Le différé (« 1/86400 ») et les
 * cadences à plusieurs périodes ne donnent aucun temps.
 * `clocks[i]` : horloge du joueur après le coup i, incrément compris.
 * `untimed` : le premier coup de chacun n'est pas chronométré, comme sur Lichess.
 */
export function moveTimes(control, clocks, count, untimed = false) {
  const m = /^(\d+)(?:\+(\d+(?:\.\d+)?))?$/.exec(control);
  return Array.from({ length: count }, (_, i) => {
    const before = i < 2 ? m && m[1] * 1000 : clocks[i - 2],
      after = clocks[i];
    if (!m || (untimed && i < 2) || before == null || after == null) return null;
    const t = before - after + Math.round((m[2] || 0) * 1000);
    return t < 0 ? null : t;
  });
}

/** Temps moyen des coups connus, ou null s'il n'y en a aucun. */
export function averageTime(times) {
  const known = times.filter(t => t != null);
  return known.length ? known.reduce((a, t) => a + t, 0) / known.length : null;
}

/** « 4 s » sous une minute, « 1 min 20 » au-delà. */
export function timeText(ms) {
  const s = Math.round(ms / 1000);
  return s < 60 ? `${s} s` : `${Math.floor(s / 60)} min ${String(s % 60).padStart(2, '0')}`;
}

/**
 * Phrase du résumé si le joueur a fait trop de fautes à la hâte, sinon null.
 * `times` : temps de toutes ses fautes, imprécisions exclues. Un temps inconnu compte
 * comme une faute, jamais comme une faute rapide : la phrase reste vraie.
 */
export function hasteText(times) {
  const n = times.length,
    fast = times.filter(t => t != null && t < 5000).length;
  if (n < 3 || fast / n < 0.6) return null;
  return `${fast === n ? `Tes ${n}` : `${fast} de tes ${n}`} fautes ont été jouées en moins de 5 secondes.`;
}
