// Program-guide check for linear channels: does the guide say this channel is airing this game?
import { getCreds, shortEpg } from './xtream.js';
import { norm, teamPresent } from './match.js';

const cache = new Map();        // stream id -> { t, list }
const verdicts = new Map();     // gid:channelId -> { tier, why }
const dec = b => { try { return new TextDecoder().decode(Uint8Array.from(atob(b), c => c.charCodeAt(0))); } catch { return ''; } };
export const verdictFor = (gid, chId) => verdicts.get(gid + ':' + chId);

async function listings(id) {
  const c = cache.get(id); if (c && Date.now() - c.t < 5 * 6e4) return c.list;
  const r = await shortEpg(id);
  const list = (r.epg_listings || []).map(x => ({ start: +x.start_timestamp * 1000, stop: +x.stop_timestamp * 1000,
    title: dec(x.title), desc: dec(x.description) }));
  cache.set(id, { t: Date.now(), list }); return list;
}

// Pure: decide a verdict from guide listings. Returns {tier, why} or null when the guide has nothing for the game window.
export function judge(game, list) {
  const from = game.start - 30 * 6e4, to = game.start + 3 * 36e5;
  const near = list.filter(l => l.stop > from && l.start < to);
  if (!near.length) return null;
  for (const l of near) {
    const text = norm(l.title + ' ' + l.desc);
    if (teamPresent(text, game.home.team) && teamPresent(text, game.away.team))
      return { tier: 4, why: `Program guide lists this game: "${l.title}"` };
  }
  return { tier: 0.25, why: `Program guide shows "${near[0].title}" instead` };
}

// Checks up to 12 candidate linear channels (API calls only, no stream connections).
// Returns a summary: { checked, confirmed, other, empty, errors, firstError } (null when not applicable).
export async function checkLinear(game, items) {
  const c = getCreds();
  if (!c || !c.server) return { skip: 'Program guide checks need the Xtream login (not available with a plain M3U playlist).' };
  if (game.state === 'post') return null;
  const lin = items.filter(m => (m.ch.nk || m.ch.team) && !m.ch.event).slice(0, 12);
  const r = { checked: lin.length, confirmed: 0, other: 0, empty: 0, errors: 0, firstError: '' };
  await Promise.all(lin.map(async m => {
    try {
      const v = judge(game, await listings(m.ch.id));
      if (!v) r.empty++;
      else { verdicts.set(game.gid + ':' + m.ch.id, v); v.tier === 4 ? r.confirmed++ : r.other++; }
    } catch (e) { r.errors++; r.firstError = r.firstError || e.message; }
  }));
  return r;
}
