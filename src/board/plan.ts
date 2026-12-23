import { BOARD, PHASE } from '../config';
import type { Absence, Booking, DayTeam, Membership, Place, Requirement, Resource, SeriesSlot, TeamMember, TeamPart } from '../types';
import { fmtDate, groupBy } from '../format';
import { roadMinutes } from './geo';

export const MIN = 60_000;
export const startOfDay = (d: Date) => { const x = new Date(d); x.setHours(0, 0, 0, 0); return x; };
export const addDays = (d: Date, n: number) => { const x = new Date(d); x.setDate(x.getDate() + n); return x; };
export const atHour = (d: Date, h: number) => { const x = startOfDay(d); x.setHours(0, 0, 0, Math.round(h * 3600_000)); return x; };
export const monday = (d: Date) => addDays(startOfDay(d), -((d.getDay() + 6) % 7));
export const sameDay = (a: Date, b: Date) => a.toDateString() === b.toDateString();
export const isoDay = (d: Date) => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;

export interface Span { start: number; end: number }
export const spanOf = (b: { start: string; end: string }): Span => ({ start: Date.parse(b.start), end: Date.parse(b.end) });
/** Begonnene und abgeschlossene Einsätze lassen sich nicht versehentlich verschieben. */
export const movable = (b: Booking) => b.phase === PHASE.scheduled;
export const located = <T extends { lat?: number; lon?: number }>(x: T): x is T & { lat: number; lon: number } => x.lat != null && x.lon != null;

/** Frühester Beginn ab `from`, zu dem `length` Minuten zwischen die belegten Zeiten passen */
export function freeFrom(from: number, length: number, busy: Span[]) {
  let t = from;
  for (let moved = true; moved;) {
    moved = false;
    for (const b of busy) if (b.start < t + length * MIN && b.end > t) { t = b.end; moved = true; }
  }
  return t;
}

export interface Slot { depart: number; arrive: number; end: number }
/**
 * Zeitplan einer Tour. Wie in Field Service beginnt eine Buchung mit der Abfahrt, die Fahrzeit gehört also dazu.
 * Feste Stopps (schon begonnen) behalten ihre Zeit, belegte Zeiten werden übersprungen.
 */
export function timetable(start: number, stops: { minutes: number; drive: number; fixed?: Span }[], busy: Span[]): Slot[] {
  let t = start;
  return stops.map((s) => {
    if (s.fixed) { t = Math.max(t, s.fixed.end); return { depart: s.fixed.start, arrive: s.fixed.start, end: s.fixed.end }; }
    // Ankunft auf volle fünf Minuten aufrunden
    const at = (d: number) => (s.drive ? Math.ceil((d + s.drive * MIN) / (5 * MIN)) * 5 * MIN : d);
    let depart = t;
    for (let next = depart; ; depart = next) { next = freeFrom(depart, (at(depart) - depart) / MIN + s.minutes, busy); if (next === depart) break; }
    const arrive = at(depart);
    t = arrive + s.minutes * MIN;
    return { depart, arrive, end: t };
  });
}

export interface Suggestion { resource: Resource; start: Date; travel?: number; minutes: number }
/** Freie Termine in den nächsten Arbeitstagen, die mit der kürzesten Anfahrt und dem frühesten Tag zuerst. */
export function suggest(req: Requirement, resources: Resource[], bookings: Booking[], absences: Absence[], from: Date, days: number): Suggestion[] {
  const minutes = Math.min(req.duration, (BOARD.workEnd - BOARD.workStart) * 60 - 60);
  const now = Date.now();
  const found: (Suggestion & { rank: number })[] = [];
  for (const r of resources) {
    if (!r.person) continue;
    const own = bookings.filter((b) => b.resourceId === r.id).sort((a, b) => a.start.localeCompare(b.start));
    const off = absences.filter((a) => a.resourceId === r.id).map(spanOf);
    let best: (Suggestion & { rank: number }) | undefined;
    for (let i = 0; i < days; i++) {
      const day = addDays(startOfDay(from), i);
      if (day.getDay() % 6 === 0) continue;
      const open = Math.max(atHour(day, BOARD.workStart).getTime(), Math.ceil(now / (15 * MIN)) * 15 * MIN);
      const close = atHour(day, BOARD.workEnd).getTime();
      const today = own.filter((b) => { const s = spanOf(b); return s.start < close && s.end > open; });
      const busy = [...today.map(spanOf), ...off];
      // Möglicher Beginn ist der Tagesanfang oder das Ende eines anderen Einsatzes
      for (const begin of [open, ...today.map((b) => Date.parse(b.end))]) {
        const before = own.filter((b) => { const s = spanOf(b); return s.end <= begin && s.end > atHour(day, 0).getTime() && located(b); }).at(-1);
        const place: Pick<Place, 'lat' | 'lon'> | undefined = before && located(before) ? before : r.home;
        const travel = place && located(req) ? roadMinutes(place, req) : undefined;
        if (travel && travel > 180) continue;
        const total = (travel ?? 0) + minutes;
        const start = freeFrom(begin, total, busy);
        if (start !== begin || start + total * MIN > close) continue;
        if (req.from && start + total * MIN < Date.parse(req.from)) continue;
        const rank = i * 45 + (travel ?? 600);
        if (!best || rank < best.rank) best = { resource: r, start: new Date(start), travel, minutes, rank };
      }
    }
    if (best) found.push(best);
  }
  return found.sort((a, b) => a.rank - b.rank).slice(0, 4);
}

/** Teams, die an diesem Tag mit mindestens zwei Ressourcen besetzt sind */
export function dayTeams(all: Membership[], day: Date): DayTeam[] {
  const from = startOfDay(day).getTime(), to = addDays(startOfDay(day), 1).getTime();
  const today = all.filter((m) => m.crew && Date.parse(m.start) < to && Date.parse(m.end) > from);
  return [...groupBy(today, (m) => m.teamId)].filter(([, m]) => new Set(m.map((x) => x.person.id)).size > 1).map(([id, m]) => {
    const start = Math.max(...m.map((x) => Date.parse(x.start))), end = Math.min(...m.map((x) => Date.parse(x.end)));
    return {
      id, name: m[0].teamName, members: m.sort((a, b) => Number(b.leader) - Number(a.leader) || a.person.name.localeCompare(b.person.name, 'de')),
      start: new Date(start).toISOString(), end: new Date(end).toISOString(),
      fixed: m.some((x) => Date.parse(x.start) !== start || Date.parse(x.end) !== end) || [start, end].some((t) => startOfDay(new Date(t)).getTime() !== t),
    };
  }).sort((a, b) => a.name.localeCompare(b.name, 'de', { numeric: true }));
}
/** Zeitraum als Text, `end` ist der erste Tag danach */
export function spanText(from: Date, end: Date) {
  const last = addDays(end, -1), text = (d: Date) => `${d.toLocaleDateString('de-DE', { weekday: 'short' })} ${fmtDate(d)}`;
  return last <= from ? text(from) : `${text(from)} bis ${text(last)}`;
}
/** Ab wann eine Änderung am Team gilt: ganzer Zeitraum, nur ein Tag oder ab einem Tag */
export type Scope = 'all' | 'day' | 'from';
/** Neue Abschnitte eines Teams. Außerhalb der Änderung bleibt die bisherige Besetzung; ohne Mitglieder entfällt der geänderte Teil. */
export function teamParts(team: DayTeam, scope: Scope, day: Date, span: { start: Date; end: Date }, members: TeamMember[]): TeamPart[] {
  if (scope === 'all') return members.length ? [{ ...span, members }] : [];
  const start = new Date(team.start), end = new Date(team.end), from = startOfDay(day), to = scope === 'day' ? addDays(from, 1) : end;
  const old = team.members.map((m) => ({ id: m.person.id, leader: m.leader }));
  return [{ start, end: from, members: old }, { start: from, end: to, members }, { start: to, end, members: old }].filter((p) => p.members.length && p.start < p.end);
}

export interface Leg { req: Requirement; start: Date; end: Date; travel?: number }
/** Plant mehrere Aufträge nacheinander in ihrer Reihenfolge, mit geschätzter Fahrzeit und um belegte Zeiten herum. */
export function chain(reqs: Requirement[], start: Date, people: string[], home: Resource['home'], bookings: Booking[], absences: Absence[]): Leg[] {
  const own = bookings.filter((b) => people.includes(b.resourceId));
  const before = own.filter((b) => located(b) && sameDay(new Date(b.end), start) && Date.parse(b.end) <= start.getTime()).sort((a, b) => a.end.localeCompare(b.end)).at(-1);
  let at: Pick<Place, 'lat' | 'lon'> | undefined = before && located(before) ? before : home;
  const drives = reqs.map((r) => { if (!located(r)) return undefined; const d = at && roadMinutes(at, r); at = r; return d; });
  const slots = timetable(start.getTime(), reqs.map((r, i) => ({ minutes: r.duration, drive: drives[i] ?? 0 })), [...own, ...absences.filter((a) => people.includes(a.resourceId))].map(spanOf));
  return slots.map((x, i) => ({ req: reqs[i], start: new Date(x.depart), end: new Date(x.end), travel: drives[i] == null ? undefined : (x.arrive - x.depart) / MIN }));
}
export const crewText = (t: DayTeam) => t.members.map((m) => m.person.name).join(', ');

/** Die Tafel plant Arbeitsaufträge und Serviceaktivitäten. Termine ohne beides haben keine Art. */
export type Kind = 'order' | 'service';
type Item = Pick<Booking, 'workOrder' | 'service'>;
export const kindOf = (x: Item): Kind | undefined => (x.service ? 'service' : x.workOrder ? 'order' : undefined);
/** Sprechender Name eines Einsatzes; die Auftragsnummer nur, wenn es nichts Besseres gibt */
export const itemTitle = (x: { name: string; title?: string; project?: { task: string } }) => x.project?.task ?? x.title ?? x.name;
export const itemId = (x: Item) => (x.service ?? x.workOrder)?.id;

// ---------- Projekte ----------
export const parseDay = (v: string) => new Date(`${v}T00:00`);
/** Freie Abschnitte einer Zeitspanne von mindestens `min` Minuten */
export function gaps(span: Span, busy: Span[], min = 30): Span[] {
  const free: Span[] = [];
  let t = span.start;
  for (const b of [...busy].sort((a, c) => a.start - c.start)) {
    if (b.end <= t || b.start >= span.end) continue;
    if (b.start > t) free.push({ start: t, end: b.start });
    t = Math.max(t, b.end);
  }
  if (t < span.end) free.push({ start: t, end: span.end });
  return free.filter((x) => x.end - x.start >= min * MIN);
}

type Timed = { id: string; resourceId: string; start: string; end: string };
/** Zu jedem Termin die anderen derselben Ressource, die sich mit ihm überschneiden */
export function overlaps<T extends Timed>(bookings: T[]) {
  const hits = new Map<string, T[]>();
  for (const own of groupBy(bookings, (b) => b.resourceId).values()) {
    const sorted = own.map((b) => ({ b, ...spanOf(b) })).sort((a, c) => a.start - c.start);
    sorted.forEach((x, i) => {
      for (const y of sorted.slice(i + 1)) {
        if (y.start >= x.end) break;
        hits.set(x.b.id, [...(hits.get(x.b.id) ?? []), y.b]);
        hits.set(y.b.id, [...(hits.get(y.b.id) ?? []), x.b]);
      }
    });
  }
  return hits;
}

export interface SeriesInput { from: Date; to: Date; /** 0 = Sonntag */ weekdays: number[]; /** Beginn in Minuten ab Mitternacht */ begin: number; minutes: number; people: string[]; /** höchstens so viele Minuten verplanen */ limit?: number }
export interface SeriesPlan { slots: SeriesSlot[]; minutes: number; /** Tage, an denen eine Person ganz oder teilweise belegt ist */ cuts: { resourceId: string; day: Date; by: string[]; away: boolean; /** verplante Minuten an diesem Tag */ left: number }[] }
/** Ein Termin je Person und Arbeitstag. Vorhandene Termine und Abwesenheiten bleiben frei, der Rest des Tages wird genutzt. */
export function series(p: SeriesInput, bookings: Timed[], absences: Absence[], nameOf: (b: Timed) => string): SeriesPlan {
  const plan: SeriesPlan = { slots: [], minutes: 0, cuts: [] };
  const own = groupBy(bookings, (b) => b.resourceId), off = groupBy(absences, (a) => a.resourceId);
  const room = () => (p.limit ?? Infinity) - plan.minutes;
  for (let day = startOfDay(p.from); day <= p.to && room() >= 15; day = addDays(day, 1)) {
    if (!p.weekdays.includes(day.getDay())) continue;
    for (const resourceId of p.people) {
      if (room() < 15) break;
      const at = new Date(day); at.setMinutes(p.begin);
      const span = { start: at.getTime(), end: at.getTime() + p.minutes * MIN }, inside = (x: { start: string; end: string }) => Date.parse(x.start) < span.end && Date.parse(x.end) > span.start;
      const hit = own.get(resourceId)?.filter(inside) ?? [], away = off.get(resourceId)?.filter(inside) ?? [];
      let left = 0;
      for (const g of gaps(span, [...hit, ...away].map(spanOf))) {
        const minutes = Math.min((g.end - g.start) / MIN, room());
        if (minutes < 15) break;
        plan.slots.push({ resourceId, start: new Date(g.start), end: new Date(g.start + minutes * MIN) });
        plan.minutes += minutes; left += minutes;
      }
      if (hit.length || away.length) plan.cuts.push({ resourceId, day, by: [...hit.map(nameOf), ...away.map((a) => a.name)], away: !hit.length, left });
    }
  }
  return plan;
}

export interface Run<T> { start: Date; /** erster Tag danach */ end: Date; items: T[] }
/** Fasst Termine an aufeinanderfolgenden Arbeitstagen zu einem Balken zusammen, Wochenenden unterbrechen ihn nicht. */
export function runsOf<T extends { start: string; end: string }>(items: T[]): Run<T>[] {
  const runs: Run<T>[] = [];
  for (const b of [...items].sort((a, c) => a.start.localeCompare(c.start))) {
    const first = startOfDay(new Date(b.start)), end = addDays(startOfDay(new Date(Date.parse(b.end) - 1)), 1), run = runs.at(-1);
    let next = run?.end;
    while (next && next < first && next.getDay() % 6 === 0) next = addDays(next, 1);
    if (run && next && next >= first) { run.items.push(b); if (end > run.end) run.end = end; } else runs.push({ start: first, end, items: [b] });
  }
  return runs;
}
/** Verplante Arbeitszeit ohne Anfahrt */
export const workOf = (items: { start: string; end: string; travel?: number }[]) => items.reduce((sum, b) => sum + (Date.parse(b.end) - Date.parse(b.start)) / MIN - (b.travel ?? 0), 0);
export const hoursText = (min: number) => `${(Math.round(min / 6) / 10).toLocaleString('de-DE')} Std.`;
