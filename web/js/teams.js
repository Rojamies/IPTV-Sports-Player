// Favorite teams. Seeded from the Sports Calendar project; editable in the app (stored on this device).
// Keyed by league + ESPN team id (ids repeat across leagues, e.g. 2 is both the Sabres and the Bills).
import { get, set, del } from './store.js';
const DEFAULT = [
  'eng.1:364', 'usa.1:21300', 'nhl:7', 'nhl:2', 'nba:30',
  'mens-college-basketball:152', 'womens-college-basketball:152', 'mens-college-basketball:2717', 'womens-college-basketball:2717',
  'nfl:2', 'nfl:29', 'college-football:152', 'college-football:2717',
  'mlb:15', 'mlb:10', 'college-baseball:152', 'womens-college-volleyball:152', 'womens-college-volleyball:2717',
];
const keys = () => new Set(get('favs', DEFAULT));
export const isFavTeam = (league, teamId) => keys().has(league + ':' + teamId);
export const isFavGame = g => isFavTeam(g.league, g.home.team.id) || isFavTeam(g.league, g.away.team.id);
export function toggleFav(league, teamId) {
  const k = keys(), id = league + ':' + teamId;
  k.has(id) ? k.delete(id) : k.add(id); set('favs', [...k]); return k.has(id);
}
export const resetFavs = () => del('favs');
export const favCount = () => keys().size;
