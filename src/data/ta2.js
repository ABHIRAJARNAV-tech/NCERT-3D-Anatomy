// Lazy loader & search helper for the complete Z-Anatomy Terminologia Anatomica 2
// terminology dataset (public/data/ta2.json — 7,297 entries from Z-Anatomy/Models-of-human-anatomy).
import { asset } from '../utils/paths.js';

let ta2Promise = null;
let ta2Cache = null;

export function loadTa2Data() {
  if (!ta2Promise) {
    ta2Promise = fetch(asset('data/ta2.json'))
      .then(res => (res.ok ? res.json() : []))
      .then(rows => {
        ta2Cache = Array.isArray(rows) ? rows : [];
        return ta2Cache;
      })
      .catch(() => {
        ta2Cache = [];
        return [];
      });
  }
  return ta2Promise;
}

export function getTa2Count() {
  return ta2Cache ? ta2Cache.length : 7297;
}

export function searchTa2(query, limit = 60, rows = ta2Cache) {
  if (!rows || !rows.length) return [];
  const q = (query || '').trim().toLowerCase();
  if (!q) return rows.slice(0, limit);
  const out = [];
  for (let i = 0; i < rows.length; i++) {
    const r = rows[i];
    if (r[1].toLowerCase().includes(q) || r[2].toLowerCase().includes(q) || r[0] === q) {
      out.push(r);
      if (out.length >= limit) break;
    }
  }
  return out;
}
