// Accès aux parties publiques de Lichess, en direct depuis le navigateur. Mêmes fonctions que chesscom.js.
// Règles de Lichess : une demande à la fois, et une minute d'attente après un refus (429).
import { store } from './state.js';

const API = 'https://lichess.org/api/games/user/',
  PAGE = 50,
  PAUSE = 60_000,
  SILENCE = 20_000, // sans rien recevoir pendant ce temps, on abandonne
  BATCH = 25; // Lichess envoie environ 25 parties par seconde
const SPEED = {
  ultraBullet: 'ultrabullet',
  bullet: 'bullet',
  blitz: 'blitz',
  rapid: 'rapide',
  classical: 'lente',
  correspondence: 'différé',
};
const fail = status => Object.assign(new Error('HTTP ' + status), { status });

/** Partie d'échecs classique, depuis la position de départ, avec au moins un coup. */
export const isClassic = g =>
  g.variant === 'standard' && !g.initialFen && !!g.moves && !!g.pgn && !['aborted', 'started'].includes(g.status);

export function fromLichess(g) {
  const side = p => ({
    name: p?.user?.name ?? p?.name ?? (p?.aiLevel ? `Stockfish niveau ${p.aiLevel}` : 'Anonyme'),
    rating: p?.rating,
  });
  const url = 'https://lichess.org/' + g.id;
  return {
    id: url,
    url,
    pgn: g.pgn,
    date: g.lastMoveAt || g.createdAt,
    result: g.winner === 'white' ? '1-0' : g.winner === 'black' ? '0-1' : '1/2-1/2',
    speed: SPEED[g.speed] || '',
    white: side(g.players.white),
    black: side(g.players.black),
  };
}

/* La pause est enregistrée : recharger la page ou changer d'onglet ne la contourne pas. */
let pause = 0;
const paused = () => {
  const left = Math.max(pause, store.get('lichessPause', 0)) - Date.now();
  return left > 0 && left <= PAUSE;
};
/** Un seul téléchargement à la fois, tous onglets de Patzer confondus. */
const alone = (signal, fn) =>
  globalThis.navigator?.locks ? navigator.locks.request('patzer-lichess', { signal }, fn) : fn();

let current = null;
/** Lit les parties au fil de leur arrivée, et les confie à `take`, une à une. Remplace la demande en cours. */
async function download(user, params, take) {
  current?.abort();
  const control = (current = new AbortController()),
    { signal } = control,
    query = new URLSearchParams({ pgnInJson: true, clocks: true, ...params });
  const patient = async promise => {
    const timer = setTimeout(() => control.abort(new Error('Lichess ne répond plus')), SILENCE);
    try {
      return await promise;
    } finally {
      clearTimeout(timer);
    }
  };
  await alone(signal, async () => {
    if (paused()) throw fail(429);
    const r = await patient(
      fetch(`${API}${encodeURIComponent(user)}?${query}`, {
        headers: { Accept: 'application/x-ndjson' },
        credentials: 'omit',
        signal,
      }),
    );
    if (r.status === 429) {
      pause = Date.now() + PAUSE;
      store.set('lichessPause', pause);
    }
    if (!r.ok) throw fail(r.status);
    const reader = r.body.getReader(),
      decoder = new TextDecoder();
    let rest = '';
    for (;;) {
      const { value, done } = await patient(reader.read());
      const lines = (rest + decoder.decode(value, { stream: !done })).split('\n');
      rest = done ? '' : lines.pop();
      for (const line of lines) if (line.trim()) await take(JSON.parse(line));
      if (done) return;
    }
  });
}
/** Une page : ajoute les parties classiques à `games` et renvoie la suite, ou une liste vide à la fin. */
async function page(user, games, until) {
  let read = 0,
    oldest = until;
  await download(user, { max: PAGE, ...(until && { until }) }, g => {
    read++;
    oldest = g.createdAt;
    if (isClassic(g)) games.push(fromLichess(g));
  });
  return read < PAGE || oldest === until ? [] : [oldest];
}

export const lichess = {
  name: 'Lichess',
  older: 'Charger plus de parties',
  async first(user, games) {
    let more = await page(user, games);
    // Un amateur de variantes peut n'avoir presque aucune partie classique parmi les 50 dernières.
    for (let i = 0; i < 2 && more.length && games.length < 10; i++) more = await page(user, games, more[0]);
    return more;
  },
  async next(user, [until]) {
    const games = [];
    return { more: await page(user, games, until), games };
  },
  async recent(user, read) {
    let batch = [];
    await download(user, { max: 300 }, async g => {
      if (isClassic(g)) batch.push(fromLichess(g));
      if (batch.length >= BATCH) await read(batch.splice(0));
    });
    await read(batch);
  },
};
