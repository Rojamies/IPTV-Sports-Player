// Schedules and scores from ESPN's public (unofficial, undocumented) scoreboard feed.
const BASE = 'https://site.api.espn.com/apis/site/v2/sports';
// [sport, league, label, extra query]
const LEAGUES = [
  ['football','nfl','NFL',''], ['basketball','nba','NBA',''], ['hockey','nhl','NHL',''], ['baseball','mlb','MLB',''],
  ['soccer','usa.1','MLS',''], ['soccer','eng.1','EPL',''], ['soccer','uefa.champions','UCL',''],
  ['football','college-football','NCAAF','&groups=80&limit=300'], ['football','college-football','NCAAF','&groups=81&limit=300'],
  ['basketball','mens-college-basketball','NCAAM','&groups=50&limit=400'],
  ['basketball','womens-college-basketball','NCAAW','&groups=50&limit=400'],
  ['baseball','college-baseball','CBB','&limit=300'], ['volleyball','womens-college-volleyball','NCAA VB','&limit=300'],
];
const ymd = d => d.getFullYear() + String(d.getMonth() + 1).padStart(2, '0') + String(d.getDate()).padStart(2, '0');

function mapEvent(ev, [sport, league, label]) {
  const c = ev.competitions && ev.competitions[0]; if (!c) return null;
  const h = c.competitors.find(x => x.homeAway === 'home'), a = c.competitors.find(x => x.homeAway === 'away');
  if (!h || !a || !h.team || !a.team) return null;
  const t = (ev.status && ev.status.type) || {};
  const side = x => ({ team: x.team, score: x.score ?? '' });
  const nets = [...(c.broadcasts || []).flatMap(b => b.names || []),
                ...(c.geoBroadcasts || []).map(b => b.media && b.media.shortName).filter(Boolean)];
  return { gid: league + ':' + ev.id, id: ev.id, league, label, sport, start: Date.parse(ev.date),
           state: t.state, detail: t.shortDetail || '', home: side(h), away: side(a), nets: [...new Set(nets)] };
}

export async function fetchGames() {
  const now = new Date(), tom = new Date(now.getTime() + 864e5);
  const jobs = [];
  for (const lg of LEAGUES) for (const d of [now, tom]) {
    const url = `${BASE}/${lg[0]}/${lg[1]}/scoreboard?dates=${ymd(d)}${lg[3]}`;
    jobs.push(fetch(url).then(r => r.json()).then(j => (j.events || []).map(e => mapEvent(e, lg)).filter(Boolean)));
  }
  const res = await Promise.allSettled(jobs);
  const failed = res.filter(r => r.status === 'rejected').length;
  const map = new Map();
  for (const r of res) if (r.status === 'fulfilled') for (const g of r.value) map.set(g.gid, g);
  return { games: [...map.values()], failed, total: jobs.length };
}
