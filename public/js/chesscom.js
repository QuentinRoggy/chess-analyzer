// Accès aux parties publiques, par le relais /api/ de nginx (voir nginx/debrief.conf).
const SPEED = { bullet: 'bullet', blitz: 'blitz', rapid: 'rapide', daily: 'différé' };
const base = user => `/api/player/${encodeURIComponent(user.toLowerCase())}/games/`;

const TRANSIENT = [502, 503, 504];
async function getJson(url) {
  const get = () => fetch(url, { signal: AbortSignal.timeout(20000) });
  let r = await get();
  if (TRANSIENT.includes(r.status)) {
    // Panne souvent passagère : un seul nouvel essai, après une seconde.
    await new Promise(ok => setTimeout(ok, 1000));
    r = await get();
  }
  if (!r.ok) throw Object.assign(new Error('HTTP ' + r.status), { status: r.status });
  return r.json();
}
function fromApi(g) {
  const result = g.white.result === 'win' ? '1-0' : g.black.result === 'win' ? '0-1' : '1/2-1/2';
  const side = p => ({ name: p.username, rating: p.rating });
  return {
    id: g.url,
    url: g.url,
    pgn: g.pgn,
    date: g.end_time * 1000,
    result,
    speed: SPEED[g.time_class] || '',
    white: side(g.white),
    black: side(g.black),
  };
}
export const apiGames = json => (json.games || []).filter(g => g.rules === 'chess' && g.pgn).map(fromApi);
/** Mois disponibles, du plus ancien au plus récent, au format « 2026/12 ». */
export async function fetchMonths(user) {
  const { archives = [] } = await getJson(base(user) + 'archives');
  return archives.map(u => u.slice(-7)).filter(m => /^\d{4}\/\d{2}$/.test(m));
}
export const fetchMonth = async (user, month) => apiGames(await getJson(base(user) + month));
