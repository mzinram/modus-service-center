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
