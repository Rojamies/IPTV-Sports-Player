// M3U playlist helpers (fallback when the provider gives only a playlist URL).
const VOD = /\/(movie|series)\//i;
export function parseM3U(text) {
  const out = []; let meta = null;
  for (const raw of text.split(/\r?\n/)) {
    const l = raw.trim();
    if (l.startsWith('#EXTINF')) {
      const g = /group-title="([^"]*)"/.exec(l);
      meta = { name: l.slice(l.lastIndexOf(',') + 1).trim(), group: g ? g[1] : '' };
    } else if (l && !l.startsWith('#') && meta) {
      if (!VOD.test(l)) out.push({ ...meta, url: l });   // ignore movies and series; keep live channels only
      meta = null;
    }
  }
  return out;
}
// Browsers cannot play raw .ts; Xtream-style live URLs usually also serve .m3u8.
export const toHls = url => /\/live\/[^/]+\/[^/]+\/\d+\.ts(\?.*)?$/.test(url) ? url.replace(/\.ts(\?.*)?$/, '.m3u8') : url;
// A standard Xtream get.php playlist URL carries the login, so it can unlock the full Xtream mode (EPG checks).
export function xtreamFromM3U(url) {
  try {
    const u = new URL(url), user = u.searchParams.get('username'), pass = u.searchParams.get('password');
    if (user && pass && /get\.php$/.test(u.pathname)) return { server: u.origin, user, pass };
  } catch { }
  return null;
}
