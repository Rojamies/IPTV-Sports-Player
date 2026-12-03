// Favorite teams, seeded from the Sports Calendar project. Keyed by league + ESPN team id
// (ids repeat across leagues, e.g. 2 is both the Sabres and the Bills).
const T = [
  ['364','Liverpool FC','eng.1'], ['21300','Charlotte FC','usa.1'],
  ['7','Carolina Hurricanes','nhl'], ['2','Buffalo Sabres','nhl'],
  ['30','Charlotte Hornets','nba'],
  ['152',"NC State Men's Basketball",'mens-college-basketball'], ['152',"NC State Women's Basketball",'womens-college-basketball'],
  ['2717',"WCU Men's Basketball",'mens-college-basketball'], ['2717',"WCU Women's Basketball",'womens-college-basketball'],
  ['2','Buffalo Bills','nfl'], ['29','Carolina Panthers','nfl'],
  ['152','NC State Football','college-football'], ['2717','WCU Football','college-football'],
  ['15','Atlanta Braves','mlb'], ['10','New York Yankees','mlb'], ['152','NC State Baseball','college-baseball'],
  ['152',"NC State Women's Volleyball",'womens-college-volleyball'], ['2717',"WCU Women's Volleyball",'womens-college-volleyball'],
];
const KEYS = new Set(T.map(([id, , lg]) => lg + ':' + id));
export const isFavTeam = (league, teamId) => KEYS.has(league + ':' + teamId);
export const isFavGame = g => isFavTeam(g.league, g.home.team.id) || isFavTeam(g.league, g.away.team.id);
