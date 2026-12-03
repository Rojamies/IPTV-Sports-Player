import { get, set } from './store.js';
import { fetchGames } from './espn.js';
import { isFavGame, toggleFav, resetFavs, favCount, isFavTeam } from './teams.js';
import { checkLinear, verdictFor } from './epg.js';
import { matchGame, rank, TIER_LABEL, TIER_WHY, QUALITY_LABEL, setLocals, parseLocals, isNational } from './match.js';
import { getCreds, saveCreds, clearCreds, loadCatalog, streamUrl } from './xtream.js';

const BUILD = '2026-12-02.5';
// Charlotte-area affiliates found in the provider's catalog; editable in settings.
const DEFAULT_LOCALS = 'wsoc=abc, wbtv=cbs, wcnc=nbc, wjzy=fox';
const localsText = () => { const t = get('localsText', ''); return !t || t === 'wsoc=abc' ? DEFAULT_LOCALS : t; };
const $ = id => document.getElementById(id);
const esc = s => String(s ?? '').replace(/[&<>"]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
const S = { games: [], channels: [], catalog: null, tab: 'games', filter: 'today', favOnly: false, q: '', cur: null, note: '' };
let hls = null, wake = null, relTimer = null, retried = false, uiTimer = null;

function toast(msg) { const t = $('toast'); t.textContent = msg; t.hidden = false; clearTimeout(toast.t); toast.t = setTimeout(() => t.hidden = true, 3000); }

// ---------- data ----------
const rel = () => get('rel', {});
const matches = g => rank(matchGame(g, S.channels).map(m => { const v = verdictFor(g.gid, m.ch.id); return v ? { ...m, tier: v.tier, why: v.why } : m; }), rel());
const epgNote = new Map(), epgDone = new Map();
function guideLine(r) {
  if (r === undefined) return 'Program guide: checking network channels…';
  if (!r) return '';
  if (r.skip) return r.skip;
  if (!r.checked) return 'Program guide: no network channel is listed for this game (event channels are matched by name).';
  const p = [r.confirmed && r.confirmed + ' confirmed', r.other && r.other + ' showing another program', r.empty && r.empty + ' with no guide entry near this game', r.errors && r.errors + ' failed (' + r.firstError + ')'].filter(Boolean);
  return `Program guide: checked ${r.checked} network channel${r.checked === 1 ? '' : 's'} — ${p.join(', ')}.`;
}   // gid -> time of last program-guide check
const fmtTime = ms => new Date(ms).toLocaleTimeString([], { hour: 'numeric', minute: '2-digit' });
const dayStart = ms => { const d = new Date(ms); d.setHours(0, 0, 0, 0); return +d; };
const statusText = g => g.state === 'in' ? g.detail : g.state === 'post' ? 'Final' : fmtTime(g.start);

async function refreshGames() {
  try {
    const r = await fetchGames();
    if (r.games.length || !S.games.length) S.games = r.games;
    S.note = r.failed ? `${r.failed} of ${r.total} score feeds failed to load` : '';
  } catch (e) { S.note = 'Could not load schedules: ' + e.message; }
  render(); if (!$('detail').hidden && S.detailGid) openGame(S.detailGid, true); if ($('drawer').classList.contains('open')) renderDrawer();
}
async function refreshCatalog(force) {
  if (!getCreds()) return;
  try { S.catalog = await loadCatalog(force); S.channels = S.catalog.channels; render(); }
  catch (e) { toast('Channel list failed: ' + e.message); }
}

// ---------- games list ----------
function visibleGames() {
  const t0 = dayStart(Date.now()), t1 = t0 + 864e5, t2 = t1 + 864e5;
  return S.games.filter(g => {
    if (S.favOnly && !isFavGame(g)) return false;
    if (S.filter === 'live') return g.state === 'in';
    if (S.filter === 'today') return g.state === 'in' || (g.start >= t0 && g.start < t1);
    return g.start >= t1 && g.start < t2;
  }).sort((a, b) => ({ in: 0, pre: 1, post: 2 }[a.state] - { in: 0, pre: 1, post: 2 }[b.state]) || (isFavGame(b) - isFavGame(a)) || (isNational(b) - isNational(a)) || a.start - b.start);
}
function gameCard(g) {
  const n = S.channels.length ? matches(g).length : null;
  const row = x => `<div class="row"><span>${esc(x.team.displayName)}</span><b class="sc">${g.state === 'pre' ? '' : esc(x.score)}</b></div>`;
  return `<div class="card" data-gid="${esc(g.gid)}"><div class="meta"><span>${esc(g.label)} ${isFavGame(g) ? '<span class="fav">★</span>' : ''}</span>
    <span class="${g.state === 'in' ? 'live' : ''}">${g.state === 'in' ? '● ' : ''}${esc(statusText(g))}</span></div>
    ${row(g.away)}${row(g.home)}
    <div class="meta" style="margin:6px 0 0"><span>${g.nets.length ? 'TV: ' + esc(g.nets.join(', ')) : ''}</span><span>${n == null ? '' : n + ' broadcast' + (n === 1 ? '' : 's')}</span></div></div>`;
}
function renderGames() {
  const live = S.games.filter(g => g.state === 'in').length, list = visibleGames();
  const chip = (k, t) => `<button data-f="${k}" class="${S.filter === k ? 'on' : ''}">${t}</button>`;
  $('view').innerHTML = `<div class="chips">${chip('live', 'Live' + (live ? ' (' + live + ')' : ''))}${chip('today', 'Today')}${chip('tomorrow', 'Tomorrow')}
    <button data-fav class="${S.favOnly ? 'on' : ''}">★ Favorites</button></div>
    ${!getCreds() ? '<div class="empty">Add your provider login (⚙) to see where each game is on.</div>' : S.catalog ? '' : '<div class="empty">Loading channel list…</div>'}
    ${S.note ? `<p class="muted">${esc(S.note)}</p>` : ''}
    ${list.map(gameCard).join('') || `<div class="empty">${S.games.length ? 'No games here.' : 'Loading games…'}</div>`}`;
}

// ---------- game detail ----------
const quality = c => c.q ? QUALITY_LABEL[c.q] : '';
function bcRow(m, i) {
  const c = m.ch, lab = TIER_LABEL[m.tier], r = rel()[c.id];
  const start = c.start && c.start > Date.now() ? ` · starts ${fmtTime(c.start)}` : '';
  const flags = [c.alt ? 'Alternate' : 'Main', quality(c), r ? (r.fail > r.ok ? 'Unreliable here' : r.ok ? 'Worked before' : '') : ''].filter(Boolean).join(' · ');
  return `<div class="card bc" data-i="${i}"><div><div class="nm">${esc(c.name.replace(/\s+@\s+.*$/, ''))}</div>
    <small>${esc(flags)}${esc(start)}</small><br><small>${esc(m.why || TIER_WHY[m.tier])}</small></div>
    <span class="badge ${lab === 'Confirmed' ? 'b-confirmed' : lab === 'Probable' ? 'b-probable' : ''}">${lab}</span></div>`;
}
let detailList = [], showAll = false;
function openGame(gid, keep) {
  const g = S.games.find(x => x.gid === gid); if (!g) return;
  S.detailGid = gid; if (!keep) showAll = false;
  detailList = S.channels.length ? matches(g) : [];
  const shown = showAll ? detailList : detailList.slice(0, 3);
  const side = x => `<div class="row"><span>${esc(x.team.displayName)} <button class="fvb" data-fav-team="${esc(g.league + ':' + x.team.id)}" aria-label="Toggle favorite">${isFavTeam(g.league, x.team.id) ? '★' : '☆'}</button></span><b class="sc">${g.state === 'pre' ? '' : esc(x.score)}</b></div>`;
  $('detail').innerHTML = `<div class="inner"><button id="dback">← Back</button>
    <div class="hero"><small>${esc(g.label)} · ${esc(g.sport)}</small>${side(g.away)}${side(g.home)}
    <div class="${g.state === 'in' ? 'live' : 'muted'}">${esc(statusText(g))}${g.state === 'pre' ? ' · ' + new Date(g.start).toLocaleDateString([], { weekday: 'short', month: 'short', day: 'numeric' }) : ''}</div></div>
    <h3>${showAll ? 'All broadcasts' : 'Best broadcasts'} ${detailList.length ? '(' + detailList.length + ')' : ''}</h3>
    ${getCreds() && S.channels.length ? `<p class="muted" style="margin:0 0 6px">${esc(guideLine(g.state === 'post' ? null : epgNote.get(gid)))}</p>` : ''}
    ${!getCreds() ? '<div class="empty">Add your provider login (⚙) first.</div>' : !S.channels.length ? '<div class="empty">Channel list still loading…</div>'
      : shown.map((m, i) => bcRow(m, i)).join('') || '<div class="empty">No matching channels yet. Event channels usually appear close to game time, so check again soon.</div>'}
    ${!showAll && detailList.length > 3 ? `<button id="dall" style="width:100%">Show all ${detailList.length}</button>` : ''}</div>`;
  $('detail').hidden = false;
  if (getCreds() && getCreds().server && S.channels.length && Date.now() - (epgDone.get(gid) || 0) > 5 * 6e4) {
    epgDone.set(gid, Date.now());
    checkLinear(g, detailList).catch(e => ({ skip: 'Guide check failed: ' + e.message })).then(r => { epgNote.set(gid, r); if (S.detailGid === gid) openGame(gid, true); });
  }
}

// ---------- channels tab ----------
function renderChannels() {
  const q = S.q.toLowerCase().trim();
  const hits = q ? S.channels.filter(c => c.name.toLowerCase().includes(q)).slice(0, 60) : [];
  $('view').innerHTML = `<input id="cq" placeholder="Search sports channels…" value="${esc(S.q)}" autocapitalize="off">
    ${!S.channels.length ? '<div class="empty">Add your provider login (⚙) to browse channels.</div>' : !q ? `<div class="empty">${S.channels.length} sports-related channels loaded. Type to search.</div>` : ''}
    ${hits.map(c => `<div class="card" data-ch="${c.id}"><div class="nm">${esc(c.name)}</div><small>${esc(S.catalog.cats[c.cat] || '')}</small></div>`).join('')}`;
  const el = $('cq'); if (el && q) { el.focus(); el.setSelectionRange(99, 99); }
}
function render() { if (S.tab === 'games') renderGames(); else if (document.activeElement.id !== 'cq') renderChannels(); }

// ---------- player ----------
const v = () => $('v');
function stopPlayback() {
  clearTimeout(relTimer); if (hls) { hls.destroy(); hls = null; }
  const el = v(); el.pause(); el.removeAttribute('src'); el.load();
}
function markRel(id, ok) { const r = rel(), x = r[id] || { ok: 0, fail: 0 }; x[ok ? 'ok' : 'fail']++; r[id] = x; set('rel', r); }
function startStream() {
  stopPlayback(); $('perr').hidden = true; $('spin').hidden = false;
  const url = streamUrl(S.cur.ch), el = v();
  if (window.Hls && Hls.isSupported()) {
    hls = new Hls({ enableWorker: true });
    hls.loadSource(url); hls.attachMedia(el);
    hls.on(Hls.Events.MANIFEST_PARSED, () => el.play().catch(() => { }));
    hls.on(Hls.Events.ERROR, (e, d) => { if (d.fatal) fail(d.details); });
  } else if (el.canPlayType('application/vnd.apple.mpegurl')) { el.src = url; el.play().catch(() => { }); }
  else fail('This browser cannot play HLS');
}
function fail(why) {
  const cur = S.cur; stopPlayback(); $('spin').hidden = true; markRel(cur.ch.id, false);
  if (!retried) { retried = true; $('spin').hidden = false; setTimeout(() => S.cur === cur && startStream(), 2000); return; }
  $('perrmsg').textContent = `Stream stopped (${why}). The channel may not be live yet, or your 2 connection limit may be in use.`;
  $('pnext').hidden = !nextOf(); $('perr').hidden = false; $('player').classList.add('ui');
}
const nextOf = () => { const l = S.cur.list || [], i = l.findIndex(m => m.ch.id === S.cur.ch.id); return l[i + 1] || (l.length > 1 ? l.find(m => m.ch.id !== S.cur.ch.id) : null); };
async function play(game, ch, list) {
  S.cur = { game, ch, list: list || [{ ch, tier: 1 }] }; retried = false;
  $('ptitle').textContent = game ? `${game.away.team.shortDisplayName || game.away.team.displayName} @ ${game.home.team.shortDisplayName || game.home.team.displayName}` : ch.name;
  $('psub').textContent = ch.name.replace(/\s+@\s+.*$/, '');
  $('player').hidden = false; $('detail').hidden = true; closeDrawer(); startStream(); pingUi();
  const rec = get('recent', []).filter(r => r.gid !== (game ? game.gid : 'ch:' + ch.id));
  rec.unshift({ gid: game ? game.gid : 'ch:' + ch.id, title: $('ptitle').textContent, chId: ch.id, chName: ch.name, ts: Date.now() });
  set('recent', rec.slice(0, 6));
  try { wake = await navigator.wakeLock.request('screen'); } catch { }
}
function closePlayer() {
  stopPlayback(); if (document.fullscreenElement) document.exitFullscreen().catch(() => { });
  if (wake) { wake.release().catch(() => { }); wake = null; }
  $('player').hidden = true; S.cur = null; closeDrawer();
}
v().addEventListener('playing', () => { $('spin').hidden = true; $('perr').hidden = true; clearTimeout(relTimer); const id = S.cur && S.cur.ch.id; relTimer = setTimeout(() => id && markRel(id, true), 8000); });
v().addEventListener('waiting', () => { $('spin').hidden = false; });
function pingUi() { $('player').classList.add('ui'); clearTimeout(uiTimer); uiTimer = setTimeout(() => $('drawer').classList.contains('open') || $('perr').hidden === false || $('player').classList.remove('ui'), 3500); }

// fullscreen: rotate to landscape on enter, hand orientation back to the system on exit
async function toggleFs() {
  if (document.fullscreenElement) return document.exitFullscreen();
  try { await $('player').requestFullscreen(); } catch { toast('Fullscreen not available'); return; }
  try { await screen.orientation.lock('landscape'); } catch { }
}
document.addEventListener('fullscreenchange', () => { if (!document.fullscreenElement) { try { screen.orientation.unlock(); } catch { } } });

// ---------- quick switch ----------
function closeDrawer() { $('drawer').classList.remove('open'); }
function renderDrawer() {
  const rec = get('recent', []);
  $('qslist').innerHTML = rec.map((r, i) => {
    const g = S.games.find(x => x.gid === r.gid), cur = S.cur && (S.cur.game ? S.cur.game.gid : 'ch:' + S.cur.ch.id) === r.gid;
    const st = g ? `${g.state === 'pre' ? '' : g.away.score + '–' + g.home.score + ' · '}${statusText(g)}` : '';
    return `<div class="qs ${cur ? 'cur' : ''}" data-i="${i}"><b>${esc(r.title)}</b>${cur ? ' <span class="badge">Now</span>' : ''}<br><small>${esc(st)}</small><br><small>${esc(r.chName.replace(/\s+@\s+.*$/, ''))}</small></div>`;
  }).join('') || '<div class="empty">Games you watch will appear here.</div>';
}
function openDrawer() { renderDrawer(); $('drawer').classList.add('open'); $('player').classList.add('ui'); }
function quickSwitchTo(i) {
  const r = get('recent', [])[i]; if (!r) return;
  const g = S.games.find(x => x.gid === r.gid), ch = S.channels.find(c => String(c.id) === String(r.chId));
  if (g) { const list = matches(g), m = list.find(x => String(x.ch.id) === String(r.chId));
    if (m) return play(g, m.ch, list);          // last-selected broadcast still exists
    closePlayer(); return openGame(g.gid);      // expired: show available broadcasts
  }
  if (ch && r.gid.startsWith('ch:')) return play(null, ch);
  toast('That game is no longer in the schedule');
}
// swipe up from bottom of the player
let ty = null;
$('player').addEventListener('touchstart', e => { const t = e.touches[0]; ty = t.clientY > innerHeight * 0.75 ? t.clientY : null; }, { passive: true });
$('player').addEventListener('touchend', e => { if (ty != null && ty - e.changedTouches[0].clientY > 60) openDrawer(); ty = null; });

// ---------- events ----------
document.addEventListener('click', e => {
  const t = e.target.closest('button,.card,.qs'); if (!t && !e.target.closest('#player')) return;
  if (t && t.dataset.tab) { S.tab = t.dataset.tab; document.querySelectorAll('#top nav button').forEach(b => b.classList.toggle('on', b === t)); return render(); }
  if (t && t.dataset.f) { S.filter = t.dataset.f; return render(); }
  if (t && 'fav' in t.dataset) { S.favOnly = !S.favOnly; return render(); }
  if (t && t.dataset.gid && !t.closest('#detail')) return openGame(t.dataset.gid);
  if (t && t.dataset.ch) { const ch = S.channels.find(c => String(c.id) === t.dataset.ch); return play(null, ch); }
  if (t && t.closest('#detail')) {
    if (t.id === 'dback') { $('detail').hidden = true; S.detailGid = null; return; }
    if (t.dataset.favTeam) { const [lg, id] = t.dataset.favTeam.split(':'); toggleFav(lg, id); openGame(S.detailGid, true); return render(); }
    if (t.id === 'dall') { showAll = true; return openGame(S.detailGid, true); }
    if (t.classList.contains('bc')) { const list = detailList, m = (showAll ? list : list.slice(0, 3))[+t.dataset.i]; return play(S.games.find(g => g.gid === S.detailGid), m.ch, list); }
  }
  if (t && t.closest('#drawer') && t.dataset.i != null) return quickSwitchTo(+t.dataset.i);
  if (t && t.closest('#qslist')) return;
  if (t && t.id === 'pback') return closePlayer();
  if (t && t.id === 'pqs') return $('drawer').classList.contains('open') ? closeDrawer() : openDrawer();
  if (t && t.id === 'pfs') return toggleFs();
  if (t && t.id === 'pplay') { v().paused ? v().play() : v().pause(); return pingUi(); }
  if (t && t.id === 'prec') { retried = false; return startStream(); }
  if (t && t.id === 'pnext') { const n = nextOf(); if (n) play(S.cur.game, n.ch, S.cur.list); return; }
  if (t && t.id === 'pclose') return closePlayer();
  if (e.target.closest('#player') && !e.target.closest('button,#drawer,#perr')) { closeDrawer(); $('player').classList.contains('ui') ? $('player').classList.remove('ui') : pingUi(); }
});
document.addEventListener('input', e => { if (e.target.id === 'cq') { S.q = e.target.value; renderChannels(); } });

// ---------- settings ----------
function openSettings() { const c = getCreds() || {}; $('srv').value = c.server || ''; $('usr').value = c.user || ''; $('pwd').value = c.pass || ''; $('m3u').value = c.m3u || ''; $('locals').value = localsText(); $('setmsg').textContent = (S.catalog ? `${S.channels.length} channels loaded. ` : '') + `${favCount()} favorite teams. Build ${BUILD}.`; $('settings').showModal(); }
$('gear').onclick = openSettings;
function applyLocals() { set('localsText', $('locals').value); setLocals(parseLocals($('locals').value)); }
$('save').onclick = () => {
  applyLocals();
  if ($('m3u').value.trim() || ($('srv').value && $('usr').value && $('pwd').value)) {
    saveCreds({ server: $('srv').value, user: $('usr').value, pass: $('pwd').value, m3u: $('m3u').value }); S.catalog = null; S.channels = []; epgDone.clear(); refreshCatalog(true);
  }
};
$('hardreload').onclick = async () => {   // drop the service worker and cached app files, then reload fresh
  try { for (const r of await navigator.serviceWorker.getRegistrations()) await r.unregister(); for (const k of await caches.keys()) await caches.delete(k); } catch { }
  location.reload();
};
$('resetfav').onclick = () => { resetFavs(); $('setmsg').textContent = `Favorites reset to Sports Calendar defaults (${favCount()} teams).`; render(); };
$('reload').onclick = () => { applyLocals(); $('setmsg').textContent = 'Reloading…'; refreshCatalog(true).then(() => $('setmsg').textContent = `${S.channels.length} channels loaded`); };
$('signout').onclick = () => { clearCreds(); S.catalog = null; S.channels = []; $('settings').close(); render(); };

// ---------- boot ----------
setLocals(parseLocals(localsText()));
if ('serviceWorker' in navigator && location.protocol.startsWith('http') && location.hostname !== 'localhost') navigator.serviceWorker.register('sw.js').catch(() => { });
render(); refreshGames(); refreshCatalog(false);
setInterval(() => { if (document.visibilityState === 'visible') refreshGames(); }, 60000);
document.addEventListener('visibilitychange', () => { if (document.visibilityState === 'visible') { refreshGames(); if (S.cur && v().paused === false && !wake) navigator.wakeLock.request('screen').then(w => wake = w).catch(() => { }); } });
if (!getCreds()) setTimeout(openSettings, 400);
