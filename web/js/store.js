// Tiny localStorage helpers. Everything stays on this device.
const P = 'iptv_';
export const get = (k, d) => { try { const v = JSON.parse(localStorage.getItem(P + k)); return v ?? d; } catch { return d; } };
export const set = (k, v) => { try { localStorage.setItem(P + k, JSON.stringify(v)); return true; } catch { return false; } };
export const del = k => localStorage.removeItem(P + k);
