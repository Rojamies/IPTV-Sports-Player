// Channel parsing and game-to-channel matching. Pure functions, no DOM.
const TZ = 'America/New_York';
export const norm = s => (s || '').normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase()
  .replace(/&/g, ' and ').replace(/['’`.]/g, '').replace(/[^a-z0-9+]+/g, ' ').trim();
const STOP = new Set(['university', 'univ', 'the', 'of', 'and']);
export const toks = s => norm(s).split(' ').map(t => t === 'st' ? 'state' : t).filter(t => t && !STOP.has(t));

// ---- time ----
const MON = { jan: 0, feb: 1, mar: 2, apr: 3, may: 4, jun: 5, jul: 6, aug: 7, sep: 8, oct: 9, nov: 10, dec: 11 };
function etToUtc(y, mo, d, h, mi) {
  const guess = Date.UTC(y, mo, d, h, mi);
  const f = new Intl.DateTimeFormat('en-US', { timeZone: TZ, hourCycle: 'h23', year: 'numeric', month: 'numeric', day: 'numeric', hour: 'numeric', minute: 'numeric' });
  const p = Object.fromEntries(f.formatToParts(new Date(guess)).map(x => [x.type, +x.value]));
  return guess - (Date.UTC(p.year, p.month - 1, p.day, p.hour, p.minute) - guess);
}
// Handles "2 Dec 06:00 PM ET" and "Dec 02 6:00PM ET". Other time zones -> null (unknown).
export function parseTime(s, now = Date.now()) {
  let day, mon, h, mi, ap, tz, m = s.match(/(\d{1,2})\s+([A-Za-z]{3})[a-z]*\s+(\d{1,2}):(\d{2})\s*([AP]M)\s*([A-Z]{2,4})?/i);
  if (m) { day = m[1]; mon = m[2]; h = m[3]; mi = m[4]; ap = m[5]; tz = m[6]; }
  else {
    m = s.match(/([A-Za-z]{3})[a-z]*\s+(\d{1,2})\s+(\d{1,2}):(\d{2})\s*([AP]M)\s*([A-Z]{2,4})?/i);
    if (!m) return null; mon = m[1]; day = m[2]; h = m[3]; mi = m[4]; ap = m[5]; tz = m[6];
  }
  mon = MON[mon.toLowerCase()]; if (mon == null || !/^(ET|EST|EDT)$/i.test(tz || '')) return null;
  const hh = (+h % 12) + (ap.toUpperCase() === 'PM' ? 12 : 0), y = new Date(now).getFullYear();
  let t = etToUtc(y, mon, +day, hh, +mi);
  if (t < now - 180 * 864e5) t = etToUtc(y + 1, mon, +day, hh, +mi);
  else if (t > now + 180 * 864e5) t = etToUtc(y - 1, mon, +day, hh, +mi);
  return t;
}

// ---- channels ----
const DROP = new Set(['us', 'usa', 'fhd', 'hd', 'sd', '4k', 'uhd', 'raw', 'hevc', 'h265', '50fps', '60fps', 'backup', 'hdr', 'east', 'west', 'event', 'only']);
const ALIAS = { foxsports1: 'fs1', foxsports2: 'fs2', nfln: 'nflnetwork', nhln: 'nhlnetwork', mlbn: 'mlbnetwork',
  accn: 'accnetwork', secn: 'secnetwork', btn: 'bigtennetwork', cbssn: 'cbssportsnetwork', golf: 'golfchannel' };
const NETWORKS = new Set(['espn', 'espn2', 'espnu', 'espnews', 'fs1', 'fs2', 'tnt', 'tbs', 'trutv', 'abc', 'cbs', 'nbc', 'fox',
  'nflnetwork', 'mlbnetwork', 'nbatv', 'nhlnetwork', 'accnetwork', 'secnetwork', 'bigtennetwork', 'cbssportsnetwork',
  'golfchannel', 'usanetwork', 'nbcsn']);
// Local affiliates are user-configured: { keyword: network }, e.g. { wsoc: 'abc' }.
let LOCALS_MAP = {};
export const setLocals = m => { LOCALS_MAP = m || {}; };
export function parseLocals(text) {
  const m = {};
  for (const part of (text || '').split(/[,;]|\n/)) {
    const [k, n] = part.split('=').map(x => norm(x || '').replace(/ /g, ''));
    if (k && NETWORKS.has(fixKey(n))) m[k] = fixKey(n);
  }
  return m;
}
export const hasLocalKeyword = name => { const n = norm(name).replace(/ /g, ''); return Object.keys(LOCALS_MAP).some(k => n.includes(k)); };
const fixKey = k => ALIAS[k] || k;
function networkInfo(name) {
  const k = fixKey(norm(name).split(' ').filter(t => !DROP.has(t)).join(''));
  if (NETWORKS.has(k)) return { key: k, local: false };
  const flat = norm(name).replace(/ /g, '');
  for (const kw in LOCALS_MAP) if (flat.includes(kw)) return { key: LOCALS_MAP[kw], local: true };
  return null;
}
export const broadcastKeys = names => new Set((names || []).map(n => fixKey(norm(n).replace(/ /g, ''))).filter(k => NETWORKS.has(k)));

const quality = n => /\b(4k|uhd)\b/i.test(n) ? 4 : /\b(fhd|1080p?)\b/i.test(n) ? 3 : /\bhd\b|\b720p?\b/i.test(n) ? 2 : /\bsd\b/i.test(n) ? 1 : 0;
const ALT = /\b(alt|alternate|backup|spanish|espanol|español|castellano|multi\s?cast|(home|away)\s+feed|radio)\b/i;
export const isNational = g => broadcastKeys(g.nets).size > 0;
export const QUALITY_LABEL = ['', 'SD', 'HD', 'FHD', '4K'];

// "College Basketball - Minnesota" -> "Minnesota"; "Michigan State (Big Ten Network)" -> "Michigan State"
const cleanSide = s => s.replace(/\([^)]*\)/g, ' ').split(/\s+-\s+/).pop().split(/:\s+/).pop().trim();

export function parseChannel(id, name, cat) {
  const out = { id, name, cat, q: quality(name), alt: ALT.test(name), event: false, nk: null, start: null };
  let body = name;
  const m = name.match(/^(.*)\s+@\s+((?:\d{1,2}\s+[A-Za-z]{3}|[A-Za-z]{3}\s+\d{1,2})\b.*)$/);
  if (m) { body = m[1]; out.start = parseTime(m[2]); }
  const ci = body.indexOf(':');
  if (ci >= 0) { out.prefix = body.slice(0, ci).replace(/\s*\d+$/, '').trim(); body = body.slice(ci + 1); }
  const parts = body.trim().split(/\s+(?:vs\.?|v\.?|at|@)\s+/i);
  if (parts.length === 2 && parts[0] && parts[1]) { out.event = true; out.a = toks(cleanSide(parts[0])); out.b = toks(cleanSide(parts[1])); if (!out.a.length || !out.b.length) out.event = false; }
  if (!out.event) out.nk = networkInfo(name);
  return out;
}

// ---- matching ----
export function teamPresent(textNorm, t) {   // is this team named in a (normalized) piece of text?
  const hay = ' ' + textNorm + ' ';
  return [t.location, t.shortDisplayName, t.displayName, t.name].filter(Boolean).map(norm).some(k => k.length >= 4 && hay.includes(' ' + k + ' '))
    || (t.abbreviation && t.abbreviation.length >= 3 && hay.includes(' ' + norm(t.abbreviation) + ' '));
}
function teamKeys(t) {
  const full = [t.location, t.shortDisplayName, t.displayName, t.name].filter(Boolean).map(toks).filter(k => k.length);
  const abbr = t.abbreviation ? norm(t.abbreviation).replace(/ /g, '') : '';
  return { full, abbr };
}
function sideScore(tokens, keys) {
  let best = 0;
  const a = tokens.join('');
  if (keys.abbr.length >= 3 && a === keys.abbr) best = 0.9;
  for (const k of keys.full) {
    if (k.join(' ') === tokens.join(' ')) return 1;
    const sub = (x, y) => x.every(t => y.includes(t));
    if ((sub(tokens, k) || sub(k, tokens)) && (tokens.length > 1 || tokens[0].length >= 4)) best = Math.max(best, 0.6);
  }
  return best;
}
export const TIER_LABEL = { 4: 'Confirmed', 3: 'Probable', 2: 'Probable', 1.5: 'Unverified', 1: 'Unverified', 0.75: 'Unverified', 0.5: 'Unverified', 0.25: 'Unverified' };
export const TIER_WHY = {
  4: 'Both teams and start time match',
  3: 'Both teams match; start time not in channel name',
  2: 'Teams partly match',
  1.5: "Team-name channel (no network channel found). Usually carries this team's games, but not confirmed",
  1: 'National network listed as carrying this game; may be blacked out or a different feed',
  0.75: 'Team-name channel; a network channel is also listed',
  0.5: 'Your local affiliate of a network listed for this game',
  0.25: 'Program guide shows a different program on this channel',
};

export function matchGame(g, channels) {
  const hk = teamKeys(g.home.team), ak = teamKeys(g.away.team), nets = broadcastKeys(g.nets);
  const seen = new Set(), res = [];
  for (const c of channels) {
    let tier = 0;
    if (c.event) {
      const s = Math.max(Math.min(sideScore(c.a, hk), sideScore(c.b, ak)), Math.min(sideScore(c.a, ak), sideScore(c.b, hk)));
      if (s < 0.6) continue;
      let timeOk = false;
      if (c.start != null) { const d = Math.abs(c.start - g.start); if (d > 5 * 36e5) continue; timeOk = d <= 90 * 6e4; }
      tier = s === 1 ? (timeOk ? 4 : 3) : 2;
      if (c.start != null && !timeOk && tier === 4) tier = 3;
    } else if (c.team && g.state !== 'post' && teamChannelFor(c, g)) tier = 1.5;
    else if (c.nk && nets.has(c.nk.key) && g.state !== 'post') tier = c.nk.local ? 0.5 : 1;
    if (!tier) continue;
    const dk = norm(c.name); if (seen.has(dk)) continue; seen.add(dk);   // deduplicate identical channel names
    res.push({ ch: c, tier });
  }
  // A team-name channel only outranks locals when no national network channel was found.
  if (res.some(r => r.tier === 1)) for (const r of res) if (r.tier === 1.5) r.tier = 0.75;
  return res;
}

// Pro-team feed such as "US: NBA CHARLOTTE HORNETS FHD": same league as the game and names one of its teams.
function teamChannelFor(c, g) {
  if (!c.lg || c.lg !== g.league || /\bradio\b/i.test(c.name)) return false;
  const hay = ' ' + norm(c.name) + ' ';
  return [g.home.team, g.away.team].some(t => [t.displayName, t.name].filter(Boolean).map(norm).some(k => k.length >= 4 && hay.includes(' ' + k + ' ')));
}

// Objective ranking: confidence tier, main before alternate, verified reliability, quality. No viewing-history personalization.
export function rank(list, rel = {}) {
  const r = id => { const x = rel[id]; return x ? x.ok - 2 * x.fail : 0; };
  return [...list].sort((x, y) => y.tier - x.tier || (x.ch.alt - y.ch.alt) || (r(y.ch.id) - r(x.ch.id)) || (y.ch.q - x.ch.q) || x.ch.name.localeCompare(y.ch.name));
}
