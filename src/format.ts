const day = new Intl.DateTimeFormat('de-DE', { day: '2-digit', month: '2-digit', year: 'numeric' });
const time = new Intl.DateTimeFormat('de-DE', { hour: '2-digit', minute: '2-digit' });
const rel = new Intl.RelativeTimeFormat('de-DE', { numeric: 'auto' });

export const fmtDate = (v?: string | Date) => (v ? day.format(new Date(v)) : '–');
export const fmtTime = (v: string | Date) => time.format(new Date(v));
export const fmtDateTime = (v?: string) => (v ? `${fmtDate(v)}, ${fmtTime(v)}` : '–');

export function fmtRelative(v: string) {
  const min = Math.round((Date.parse(v) - Date.now()) / 60000);
  if (Math.abs(min) < 60) return rel.format(min, 'minute');
  if (Math.abs(min) < 24 * 60) return rel.format(Math.round(min / 60), 'hour');
  if (Math.abs(min) < 7 * 24 * 60) return rel.format(Math.round(min / 1440), 'day');
  return fmtDate(v);
}
export function fmtDuration(min: number) {
  const h = Math.floor(min / 60), m = Math.round(min % 60);
  return [h && `${h} Std.`, m && `${m} Min.`].filter(Boolean).join(' ') || '0 Min.';
}
/** ISO → Wert für <input type="datetime-local"> in Ortszeit */
export function toLocalInput(iso?: string) {
  if (!iso) return '';
  const d = new Date(iso);
  return new Date(d.getTime() - d.getTimezoneOffset() * 60000).toISOString().slice(0, 16);
}
export const fromLocalInput = (v: string) => (v ? new Date(v).toISOString() : undefined);
export const initials = (n = '') => n.replace(/[^\p{L}\p{N}\s]/gu, '').split(/\s+/).filter(Boolean).slice(0, 2).map((x) => x[0].toUpperCase()).join('');
/** Ganze Minuten zwischen zwei Zeitpunkten, mindestens eine */
export const minutesBetween = (from: string, to: string) => Math.max(1, Math.round((Date.parse(to) - Date.parse(from)) / 60000));
/** Laufende Uhr, z. B. 1:04:09 */
export function fmtClock(ms: number) {
  const sec = Math.max(0, Math.floor(ms / 1000)), p = (x: number) => String(x).padStart(2, '0');
  return `${Math.floor(sec / 3600)}:${p(Math.floor(sec / 60) % 60)}:${p(sec % 60)}`;
}
export function groupBy<T>(list: T[], key: (x: T) => string) {
  const groups = new Map<string, T[]>();
  for (const x of list) { const k = key(x); const g = groups.get(k); if (g) g.push(x); else groups.set(k, [x]); }
  return groups;
}

/** Bezeichnung eines Arbeitsauftrags: erste Zeile der Zusammenfassung, sonst der Vorfalltyp */
export const orderTitle = (w: { summary?: string; incident?: string }) => w.summary?.trim().split('\n')[0].trim() || w.incident;
/** Alles nach der ersten Zeile */
export const orderText = (w: { summary?: string }) => w.summary?.trim().split('\n').slice(1).join('\n').trim() || undefined;
