// Xtream Codes client. Credentials live only in this browser's localStorage.
import { get, set, del } from './store.js';
import { parseChannel } from './match.js';

export const getCreds = () => get('creds', null);
export function saveCreds({ server, user, pass }) {
  let s = server.trim().replace(/\/+$/, ''); if (!/^https?:\/\//i.test(s)) s = 'https://' + s;
  set('creds', { server: s, user: user.trim(), pass: pass.trim() });
}
export const clearCreds = () => { del('creds'); del('catalog'); };

async function api(action) {
  const c = getCreds();
  const r = await fetch(`${c.server}/player_api.php?username=${encodeURIComponent(c.user)}&password=${encodeURIComponent(c.pass)}&action=${action}`);
  if (!r.ok) throw new Error('Provider returned HTTP ' + r.status);
  return r.json();
}
export function streamUrl(id) {
  const c = getCreds();
  return `${c.server}/live/${encodeURIComponent(c.user)}/${encodeURIComponent(c.pass)}/${id}.m3u8`;
}

const SPORTS_CAT = /sport|nfl|nba|nhl|mlb|mls|soccer|football|ufc|espn|ppv|event|premier|ncaa|college|dazn|flo|wnba/i;
const MAX_AGE = 3 * 36e5;   // event channels change daily, so refresh every few hours

// Returns parsed channels relevant to sports (events + national networks + sports categories).
export async function loadCatalog(force = false) {
  const cached = get('catalog', null);
  if (!force && cached && Date.now() - cached.t < MAX_AGE) return hydrate(cached);
  const [cats, streams] = await Promise.all([api('get_live_categories'), api('get_live_streams')]);
  const catName = {}; for (const c of cats) catName[c.category_id] = c.category_name;
  const items = [];
  for (const s of streams) {
    const cn = catName[s.category_id] || '';
    const p = parseChannel(s.stream_id, s.name, s.category_id);
    if (p.event || p.nk || SPORTS_CAT.test(cn)) items.push([s.stream_id, s.name, s.category_id]);
  }
  const usedCats = {}; for (const [, , c] of items) usedCats[c] = catName[c] || '';
  const data = { t: Date.now(), cats: usedCats, items };
  if (!set('catalog', data)) console.warn('Catalog too large for localStorage; not cached');
  return hydrate(data);
}
function hydrate(d) {
  return { t: d.t, cats: d.cats, channels: d.items.map(([id, n, c]) => parseChannel(id, n, c)) };
}
