// Xtream Codes client. Credentials live only in this browser's localStorage.
import { get, set, del } from './store.js';
import { parseChannel, hasLocalKeyword } from './match.js';
import { parseM3U, toHls, xtreamFromM3U } from './m3u.js';

export const getCreds = () => get('creds', null);
export function saveCreds({ server, user, pass, m3u }) {
  m3u = (m3u || '').trim();
  if (m3u) {   // a standard get.php playlist URL carries the Xtream login, so use full Xtream mode
    const x = xtreamFromM3U(m3u);
    return set('creds', x || { m3u });
  }
  let s = server.trim().replace(/\/+$/, ''); if (!/^https?:\/\//i.test(s)) s = 'https://' + s;
  set('creds', { server: s, user: user.trim(), pass: pass.trim() });
}
export const clearCreds = () => { del('creds'); del('catalog'); };

async function api(action, extra = '') {
  const c = getCreds();
  const r = await fetch(`${c.server}/player_api.php?username=${encodeURIComponent(c.user)}&password=${encodeURIComponent(c.pass)}&action=${action}${extra}`);
  if (!r.ok) throw new Error('Provider returned HTTP ' + r.status);
  return r.json();
}
export const shortEpg = id => api('get_short_epg', `&stream_id=${encodeURIComponent(id)}&limit=6`);
export function streamUrl(ch) {
  if (ch.url) return toHls(ch.url);
  const id = ch.id, c = getCreds();
  return `${c.server}/live/${encodeURIComponent(c.user)}/${encodeURIComponent(c.pass)}/${id}.m3u8`;
}

const SPORTS_CAT = /sport|nfl|nba|nhl|mlb|mls|soccer|football|ufc|espn|ppv|event|premier|ncaa|college|dazn|flo|wnba/i;
const MAX_AGE = 3 * 36e5;   // event channels change daily, so refresh every few hours

// Returns parsed channels relevant to sports (events + national networks + sports categories).
export async function loadCatalog(force = false) {
  const cached = get('catalog', null);
  if (!force && cached && Date.now() - cached.t < MAX_AGE) return hydrate(cached);
  let cats, streams;
  const creds = getCreds();
  if (creds.m3u) {   // M3U-only mode: no EPG checks available
    const r = await fetch(creds.m3u); if (!r.ok) throw new Error('Playlist returned HTTP ' + r.status);
    const list = parseM3U(await r.text()), groups = [...new Set(list.map(x => x.group))];
    cats = groups.map((g, i) => ({ category_id: i, category_name: g }));
    streams = list.map((x, i) => ({ stream_id: i + 1, name: x.name, category_id: groups.indexOf(x.group), url: x.url }));
  } else [cats, streams] = await Promise.all([api('get_live_categories'), api('get_live_streams')]);
  const catName = {}; for (const c of cats) catName[c.category_id] = c.category_name;
  const items = [];
  for (const s of streams) {
    const cn = catName[s.category_id] || '';
    const p = parseChannel(s.stream_id, s.name, s.category_id);
    if (p.event || p.nk || hasLocalKeyword(s.name) || SPORTS_CAT.test(cn)) items.push([s.stream_id, s.name, s.category_id, s.url]);
  }
  const usedCats = {}; for (const [, , c] of items) usedCats[c] = catName[c] || '';
  const data = { t: Date.now(), cats: usedCats, items };
  if (!set('catalog', data)) console.warn('Catalog too large for localStorage; not cached');
  return hydrate(data);
}
function hydrate(d) {
  return { t: d.t, cats: d.cats, channels: d.items.map(([id, n, c, u]) => {
    const ch = parseChannel(id, n, c), cn = d.cats[c] || '';
    if (u) ch.url = u;
    if (!ch.event && /\bteams?\b/i.test(cn)) {   // pro-team feeds live in categories like "USA | NBA Teams"
      const m = cn.match(/\b(NFL|NBA|NHL|MLB)\b/i);
      if (m) { ch.team = true; ch.lg = m[1].toLowerCase(); if (/backup/i.test(cn)) ch.alt = true; }
    }
    return ch;
  }) };
}
