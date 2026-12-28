// Stockfish dans des Web Workers : plusieurs positions sont analysées en parallèle.
const FILE = new URL('../vendor/stockfish-19.0.2/stockfish-19-lite-single.js', import.meta.url);
export const LEVELS = { fast: { depth: 12, ms: 500 }, normal: { depth: 16, ms: 1500 }, deep: { depth: 20, ms: 5000 } };

class Engine {
  constructor() {
    this.worker = new Worker(FILE);
    this.ready = new Promise((ok, ko) => {
      const t = setTimeout(() => ko(new Error('Le moteur ne démarre pas.')), 45000);
      this.worker.onerror = () => {
        clearTimeout(t);
        const e = new Error("Le moteur s'est arrêté.");
        ko(e);
        this.fail?.(e);
      };
      this.worker.onmessage = e => {
        for (const l of String(e.data).split('\n')) {
          if (l === 'uciok') {
            this.send('setoption name Hash value 32');
            this.send('isready');
          } else if (l === 'readyok') {
            clearTimeout(t);
            ok();
          } else this.line?.(l);
        }
      };
    });
    this.send('uci');
  }
  send(cmd) {
    this.worker.postMessage(cmd);
  }
  /** Renvoie { cp | mate, pv, alt } du point de vue des Blancs ; alt est l'évaluation du deuxième choix. */
  eval(fen, { depth, ms, multi = 2 }, onInfo) {
    const sign = fen.split(' ')[1] === 'w' ? 1 : -1;
    return new Promise((ok, ko) => {
      let r = { cp: 0, pv: [] },
        alt;
      const lines = []; // toutes les suites demandées, de la meilleure à la moins bonne
      this.fail = ko;
      this.line = l => {
        const m = /^info .*\bscore (cp|mate) (-?\d+).*? pv (.+)$/.exec(l);
        if (m && !/bound/.test(l)) {
          const rank = +(/ multipv (\d+) /.exec(l)?.[1] ?? 1),
            score = { [m[1]]: m[2] * sign };
          lines[rank - 1] = { ...score, pv: m[3].trim().split(' ').slice(0, 10) };
          if (rank === 2) alt = score;
          else if (rank === 1) {
            r = { [m[1]]: m[2] * sign, pv: m[3].trim().split(' ').slice(0, 10) };
            if (onInfo && +/ depth (\d+)/.exec(l)[1] >= 8) onInfo({ ...r, alt });
          }
        } else if (l.startsWith('bestmove')) {
          this.line = null;
          ok(multi > 2 ? { ...r, alt, lines: lines.filter(Boolean) } : { ...r, alt });
        }
      };
      if (multi !== this.multi) this.send('setoption name MultiPV value ' + (this.multi = multi));
      this.send('position fen ' + fen);
      this.send(`go depth ${depth} movetime ${ms}`);
    });
  }
}
let pool = [];
export function stopEngines() {
  pool.forEach(e => e.worker.terminate());
  pool = [];
}

/** Évalue chaque position ; onEval(index, évaluation) est appelé au fil de l'eau. */
export async function evaluate(fens, level, onEval, active) {
  const max = matchMedia('(pointer:coarse)').matches ? 2 : 4;
  const n = Math.max(1, Math.min(max, (navigator.hardwareConcurrency || 2) - 1));
  while (pool.length < n) pool.push(new Engine());
  let next = 0;
  await Promise.all(
    pool.map(async e => {
      await e.ready;
      while (active() && next < fens.length) {
        const i = next++,
          r = await e.eval(fens[i], LEVELS[level]);
        if (!active()) return;
        onEval(i, r);
      }
    }),
  );
}

/* Un moteur à part répond en direct pendant l'exploration ; seule la dernière demande compte. */
let live = null,
  token = 0,
  queue = Promise.resolve();
export function stopLive() {
  token++;
  live?.send('stop');
}
/** Évalue une position ; renvoie null si une demande plus récente l'a remplacée. */
export function evaluateLive(fen, onInfo, limits = { depth: 20, ms: 1800 }) {
  stopLive();
  const id = token;
  const job = queue.then(async () => {
    if (id !== token) return null;
    live ??= new Engine();
    try {
      await live.ready;
      if (id !== token) return null;
      const r = await live.eval(fen, limits, r => id === token && onInfo(r));
      return id === token ? r : null;
    } catch (e) {
      live?.worker.terminate();
      live = null;
      throw e;
    }
  });
  queue = job.catch(() => {});
  return job;
}
