import type { Place } from '../types';

const rad = (d: number) => (d * Math.PI) / 180;
type Point = Pick<Place, 'lat' | 'lon'>;

/** Luftlinie in Kilometern */
export function airKm(a: Point, b: Point) {
  const h = Math.sin(rad(b.lat - a.lat) / 2) ** 2 + Math.cos(rad(a.lat)) * Math.cos(rad(b.lat)) * Math.sin(rad(b.lon - a.lon) / 2) ** 2;
  return 2 * 6371 * Math.asin(Math.sqrt(h));
}
/** Grobe Schätzung ohne Kartendienst: Umweg 30 %, kurze Wege langsamer als lange */
export const roadKm = (a: Point, b: Point) => airKm(a, b) * 1.3;
export const roadMinutes = (a: Point, b: Point) => { const km = roadKm(a, b); return km < 0.1 ? 0 : Math.ceil(3 + (km / (km < 15 ? 40 : km < 60 ? 65 : 90)) * 60); };

/** Kürzeste Reihenfolge nach Entfernung; liefert Indizes in `pts`. Bis acht Stopps exakt, darüber angenähert. */
export function bestOrder(pts: Point[], start?: Point, end?: Point): number[] {
  const n = pts.length;
  const length = (o: number[]) => {
    let sum = 0, prev = start;
    for (const i of o) { if (prev) sum += airKm(prev, pts[i]); prev = pts[i]; }
    return end && prev ? sum + airKm(prev, end) : sum;
  };
  let best = pts.map((_, i) => i);
  if (n < 2) return best;
  let bestLen = length(best);
  const keep = (o: number[]) => { const l = length(o); if (l < bestLen - 1e-9) { best = [...o]; bestLen = l; return true; } return false; };
  if (n <= 8) {
    const walk = (o: number[], k: number) => {
      if (k === n) { keep(o); return; }
      for (let i = k; i < n; i++) { [o[k], o[i]] = [o[i], o[k]]; walk(o, k + 1); [o[k], o[i]] = [o[i], o[k]]; }
    };
    walk(pts.map((_, i) => i), 0);
    return best;
  }
  for (let first = 0; first < (start ? 1 : n); first++) {
    const rest = new Set(pts.map((_, i) => i));
    const o: number[] = [];
    let at = start;
    if (!start) { o.push(first); rest.delete(first); at = pts[first]; }
    while (rest.size) {
      const next = [...rest].reduce((a, b) => (airKm(at!, pts[a]) <= airKm(at!, pts[b]) ? a : b));
      o.push(next); rest.delete(next); at = pts[next];
    }
    keep(o);
  }
  for (let better = true; better;) {
    better = false;
    for (let i = 0; i < n - 1; i++) for (let j = i + 1; j < n; j++) if (keep([...best.slice(0, i), ...best.slice(i, j + 1).reverse(), ...best.slice(j + 1)])) better = true;
  }
  return best;
}
