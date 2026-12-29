// Le site d'où viennent les parties : chess.com ou Lichess.
import { S } from './state.js';
import { chesscom } from './chesscom.js';
import { lichess } from './lichess.js';

const SITES = { chesscom, lichess };
export const site = () => SITES[S.site];
