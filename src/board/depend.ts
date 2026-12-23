import { PHASE } from '../config';
import type { Project, ProjectTask, TaskBooking, TaskMove } from '../types';
import { addDays, isoDay, startOfDay } from './plan';

// Abhängigkeiten „Ende-Anfang“: Ein Nachfolger beginnt erst, wenn alle seine Vorgänger beendet sind.

const open = (b: TaskBooking) => b.phase === PHASE.scheduled;
export const begins = (list: { start: string }[]) => (list.length ? Math.min(...list.map((b) => Date.parse(b.start))) : undefined);
export const ends = (list: { end: string }[]) => (list.length ? Math.max(...list.map((b) => Date.parse(b.end))) : undefined);
export const before = (all: ProjectTask[], t: ProjectTask) => (t.after ?? []).flatMap((l) => { const task = all.find((x) => x.id === l.taskId); return task ? [{ link: l.id, task }] : []; });
export const behind = (all: ProjectTask[], t: ProjectTask) => all.flatMap((x) => (x.after ?? []).filter((l) => l.taskId === t.id).map((l) => ({ link: l.id, task: x })));
/** Alle direkten und indirekten Nachfolger */
export function chainOf(all: ProjectTask[], id: string) {
  const found = new Set<string>(), next = [id];
  for (let at = next.pop(); at; at = next.pop()) for (const t of all) if (!found.has(t.id) && t.after?.some((l) => l.taskId === at)) { found.add(t.id); next.push(t.id); }
  return found;
}
/** Geplanter Nachfolger beginnt vor dem Ende seines geplanten Vorgängers */
export const tooEarly = (prev: { bookings: { end: string }[] }, next: { bookings: { start: string }[] }) => { const a = ends(prev.bookings), b = begins(next.bookings); return a != null && b != null && b < a; };
/** Vorgänger, auf deren Abschluss eine Tätigkeit noch wartet */
export const waitingFor = (all: ProjectTask[], id?: string) => { const t = all.find((x) => x.id === id); return t ? before(all, t).filter((p) => !p.task.done).map((p) => p.task) : []; };

type Days = Set<number>;
/** Montag bis Freitag, dazu die Wochenendtage, an denen die Tätigkeit schon geplant ist */
const daysOf = (list: TaskBooking[]): Days => new Set([1, 2, 3, 4, 5, ...list.map((b) => new Date(b.start).getDay())]);
const step = (day: Date, n: number, days: Days) => {
  let d = startOfDay(day);
  for (let left = Math.abs(n); left > 0;) { d = addDays(d, Math.sign(n)); if (days.has(d.getDay())) left--; }
  return d;
};
/** Arbeitstage zwischen zwei Tagen. Fällt das Ziel auf einen freien Tag, zählt der nächste Arbeitstag. */
export function workdays(a: Date, b: Date, list: TaskBooking[] = []) {
  const days = daysOf(list);
  let from = startOfDay(a), to = startOfDay(b), n = 0;
  while (!days.has(to.getDay())) to = addDays(to, 1);
  const dir = to < from ? -1 : 1;
  if (dir < 0) [from, to] = [to, from];
  for (; from < to; from = addDays(from, 1)) if (days.has(addDays(from, dir < 0 ? 0 : 1).getDay())) n++;
  return n * dir || 0;
}
const at = (day: Date, time: Date) => { const d = new Date(day); d.setHours(time.getHours(), time.getMinutes(), time.getSeconds(), 0); return d; };
/** Verschiebt nur Termine, die noch nicht begonnen haben. Uhrzeit und Dauer bleiben. */
function movesOf(t: ProjectTask, n: number): TaskMove['moves'] {
  const days = daysOf(t.bookings);
  return t.bookings.filter(open).map((booking) => {
    const old = new Date(booking.start), start = at(step(old, n, days), old);
    return { booking, start, end: new Date(start.getTime() + Date.parse(booking.end) - old.getTime()) };
  });
}
const merged = (t: ProjectTask, m?: TaskMove): { start: string; end: string }[] => t.bookings.map((b) => { const x = m?.moves.find((y) => y.booking.id === b.id); return x ? { start: x.start.toISOString(), end: x.end.toISOString() } : b; });

export interface ShiftPlan { root: ProjectTask; /** nur die Nachfolger bewegen sich */ follow: boolean; /** gewünschte Verschiebung in Arbeitstagen */ days: number; moves: TaskMove[]; /** Vorgänger, der die gezogene Tätigkeit aufhält */ held?: ProjectTask; /** begonnene oder erledigte Nachfolger, die stehen bleiben */ stuck: ProjectTask[] }
/**
 * Verschiebt eine Tätigkeit um `days` Arbeitstage und alle Nachfolger mit.
 * Reicht das nicht, rückt ein Nachfolger so weit nach hinten, dass er nach allen Vorgängern beginnt.
 */
export function shift(all: ProjectTask[], projects: Project[], rootId: string, days: number, follow = false): ShiftPlan {
  const root = all.find((t) => t.id === rootId)!, done = new Map<string, TaskMove>(), plan: ShiftPlan = { root, follow, days, moves: [], stuck: [] };
  const limitOf = (t: ProjectTask) => Math.max(-Infinity, ...before(all, t).map((p) => ends(merged(p.task, done.get(p.task.id))) ?? -Infinity));
  const place = (t: ProjectTask, n: number) => {
    const p = projects.find((x) => x.id === t.projectId), limit = limitOf(t), free = t.bookings.every(open);
    let k = n, moves = movesOf(t, k);
    // Hat die Tätigkeit schon begonnen, lässt sich ihr Anfang nicht mehr verlegen
    if (free && moves.length) while (Math.min(...moves.map((m) => m.start.getTime())) < limit) moves = movesOf(t, ++k);
    let window: TaskMove['window'];
    if (t.from && t.to) {
      const set = daysOf(t.bookings), from = new Date(t.from), to = new Date(t.to);
      // Ein Zeitraum, der nur das ganze Projekt meint, bleibt stehen
      const whole = isoDay(from) === p?.start && isoDay(to) === p?.end && (t.id !== rootId || t.bookings.length > 0);
      // Der Zeitraum folgt den Terminen um gleich viele Kalendertage, so liegt er nach dem Zurückschieben wieder an derselben Stelle
      const first = moves.length ? startOfDay(new Date(begins(moves.map((m) => m.booking))!)) : step(addDays(from, -1), 1, set);
      const days = Math.round((step(first, k, set).getTime() - first.getTime()) / 86400_000);
      if (k && !whole) window = { from: addDays(from, days), to: addDays(to, days) };
    }
    if (k && (moves.length || window)) { const m = { task: t, days: k, moves, window }; done.set(t.id, m); plan.moves.push(m); }
    return k;
  };
  const chain = chainOf(all, rootId), shifted = new Map<string, number>();
  if (follow) shifted.set(rootId, days);
  else {
    const k = place(root, days);
    shifted.set(rootId, k);
    if (k !== days) { const limit = limitOf(root); plan.held = before(all, root).find((p) => ends(p.task.bookings) === limit)?.task; }
  }
  // Erst die Vorgänger, dann die Nachfolger
  for (let left = all.filter((t) => chain.has(t.id) && t.id !== rootId); left.length;) {
    const ready = left.filter((t) => !t.after!.some((l) => left.some((x) => x.id === l.taskId)));
    if (!ready.length) break;
    for (const t of ready) {
      const n = Math.max(...t.after!.flatMap((l) => shifted.get(l.taskId) ?? []));
      if (t.done || (t.bookings.length > 0 && !t.bookings.some(open))) { if (n) plan.stuck.push(t); continue; }
      const k = place(t, Number.isFinite(n) ? n : 0);
      if (k) shifted.set(t.id, k);
    }
    left = left.filter((t) => !ready.includes(t));
  }
  return plan;
}
/** Tätigkeiten so, wie sie nach dem Verschieben aussehen */
export const applied = (all: ProjectTask[], plan?: ShiftPlan) => (plan ? all.map((t): ProjectTask => {
  const m = plan.moves.find((x) => x.task.id === t.id);
  if (!m) return t;
  return { ...t, ...(m.window && { from: m.window.from.toISOString(), to: m.window.to.toISOString() }), bookings: t.bookings.map((b) => { const x = m.moves.find((y) => y.booking.id === b.id); return x ? { ...b, start: x.start.toISOString(), end: x.end.toISOString() } : b; }) };
}) : all);
