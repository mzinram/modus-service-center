import { useState } from 'react';
import { ArrowRightRegular, WarningRegular } from '@fluentui/react-icons';
import { useAction, useApp, useLoad } from '../app-context';
import { fmtDate, fmtTime } from '../format';
import type { Project, ProjectTask, TaskMove } from '../types';
import { Dialog, Failed } from '../ui';
import { applied, begins, behind, ends, tooEarly, type ShiftPlan } from './depend';
import { KindIcon } from './KindIcon';
import { addDays, overlaps, startOfDay } from './plan';

const dayText = (d: Date | number) => `${new Date(d).toLocaleDateString('de-DE', { weekday: 'short' })} ${fmtDate(new Date(d))}`;
const range = (a: Date | number, b: Date | number) => (fmtDate(new Date(a)) === fmtDate(new Date(b)) ? dayText(a) : `${dayText(a)} bis ${dayText(b)}`);
const oldRange = ({ task: t, moves, window }: TaskMove) => { const own = moves.map((m) => m.booking); return own.length ? range(begins(own)!, ends(own)!) : window ? range(new Date(t.from!), new Date(t.to!)) : ''; };
const newRange = ({ moves, window }: TaskMove) => (moves.length ? range(Math.min(...moves.map((m) => m.start.getTime())), Math.max(...moves.map((m) => m.end.getTime()))) : window ? range(window.from, window.to) : '');

/** Zeigt vor dem Speichern, was sich mitbewegt */
export function ShiftDialog({ plan, tasks, projects, onClose }: { plan: ShiftPlan; tasks: ProjectTask[]; projects: Project[]; onClose: () => void }) {
  const { data } = useApp();
  const { busy, run, error } = useAction();
  const [done, setDone] = useState(0);
  const all = plan.moves.flatMap((m) => m.moves), count = all.length;
  const from = startOfDay(new Date(Math.min(...all.map((m) => m.start.getTime())))), to = addDays(startOfDay(new Date(Math.max(...all.map((m) => m.end.getTime())))), 1);
  const load = useLoad(async () => {
    if (!count) return { hits: [], away: [] };
    const [bookings, absences] = await Promise.all([data.bookings(from.toISOString(), to.toISOString()), data.absences(from.toISOString(), to.toISOString())]);
    const moved = plan.moves.flatMap((m) => m.moves.map((x) => ({ id: x.booking.id, resourceId: x.booking.resourceId, who: x.booking.resource, name: m.task.title, start: x.start.toISOString(), end: x.end.toISOString() }))), ids = new Set(moved.map((m) => m.id));
    const found = overlaps([...moved, ...bookings.filter((b) => !ids.has(b.id)).map((b) => ({ id: b.id, resourceId: b.resourceId, who: '', name: b.project?.task ?? b.name, start: b.start, end: b.end }))]);
    return {
      hits: moved.flatMap((m) => { const by = found.get(m.id); return by ? [{ ...m, by: by.map((x) => x.name).join(', ') }] : []; }),
      away: moved.flatMap((m) => { const a = absences.find((x) => x.resourceId === m.resourceId && Date.parse(x.start) < Date.parse(m.end) && Date.parse(x.end) > Date.parse(m.start)); return a ? [{ ...m, by: a.name }] : []; }),
    };
  }, 'shift');
  const issues = [...load.data?.hits ?? [], ...load.data?.away ?? []];
  const later = applied(tasks, plan), root = later.find((t) => t.id === plan.root.id)!;
  const stuck = plan.stuck.filter((t) => later.some((p) => behind(later, p).some((x) => x.task.id === t.id) && tooEarly(p, later.find((x) => x.id === t.id)!)));
  const past = all.some((m) => m.start < startOfDay(new Date()));
  const others = plan.moves.length - (plan.follow ? 0 : 1);
  const save = async () => {
    if (await run(() => data.moveTasks(plan.moves, setDone), `${plan.moves.length === 1 ? plan.moves[0].task.title : `${plan.moves.length} Tätigkeiten`} verschoben`)) onClose(); else setDone(0);
  };
  return (
    <Dialog title={plan.follow ? 'Nachfolger mitbewegen' : `${plan.root.title} verschieben`} onClose={() => { if (!busy) onClose(); }} wide footer={<>
      <button className="btn" disabled={busy} onClick={onClose}>{plan.follow ? 'Nicht verschieben' : 'Abbrechen'}</button>
      <button className="btn primary" disabled={busy} onClick={save}>{busy ? 'Wird verschoben …' : 'Verschieben'}</button>
    </>}>
      {error && !busy && <div className="state state-error" role="alert"><strong>Das Verschieben hat nicht geklappt</strong><p>{error}</p></div>}
      {plan.follow ? <p>{plan.root.title} endet jetzt am {dayText(ends(root.bookings)!)}. Diese Tätigkeiten hängen davon ab:</p> : <p>{others > 0 ? `${others} ${others === 1 ? 'Nachfolger bewegt' : 'Nachfolger bewegen'} sich mit.` : 'Davon hängt keine andere Tätigkeit ab.'}</p>}
      {plan.held && <p className="hint">Früher geht es nicht: {plan.held.title} endet erst am {dayText(ends(later.find((t) => t.id === plan.held!.id)!.bookings)!)} um {fmtTime(new Date(ends(plan.held.bookings)!).toISOString())} Uhr.</p>}
      <ul className="legs pj-shift">{plan.moves.map((m) => <li key={m.task.id}><i style={{ background: projects.find((p) => p.id === m.task.projectId)?.color }} /><span><strong><KindIcon item={m.task.requirement} />{m.task.title}</strong>
        <small><s>{oldRange(m)}</s><ArrowRightRegular aria-label="neu" /><b>{newRange(m)}</b></small></span><em>{Math.abs(m.days)} {Math.abs(m.days) === 1 ? 'Arbeitstag' : 'Arbeitstage'} {m.days > 0 ? 'später' : 'früher'}{m.moves.length > 0 && `, ${m.moves.length} ${m.moves.length === 1 ? 'Termin' : 'Termine'}`}</em></li>)}</ul>
      {stuck.length > 0 && <p className="hint">{stuck.map((t) => t.title).join(', ')} {stuck.length === 1 ? 'hat' : 'haben'} schon begonnen und {stuck.length === 1 ? 'bleibt' : 'bleiben'} stehen, obwohl der Vorgänger dann später endet.</p>}
      {past && <p className="hint">Ein Teil der Termine liegt dann in der Vergangenheit.</p>}
      {load.error && <Failed text={load.error} retry={load.reload} />}
      {load.loading && count > 0 && <p className="muted small-text">Überschneidungen werden geprüft …</p>}
      {issues.length > 0 && <section className="pj-clashes" aria-label="Überschneidungen danach"><h3><WarningRegular />{issues.length === 1 ? 'Ein Termin trifft danach auf einen anderen Einsatz oder eine Abwesenheit' : `${issues.length} Termine treffen danach auf andere Einsätze oder Abwesenheiten`}</h3>
        <ul className="legs">{issues.slice(0, 5).map((x, i) => <li key={`${x.id}${i}`}><span><strong>{dayText(new Date(x.start))}, {x.who}</strong><small>{x.name}: {x.by}</small></span></li>)}{issues.length > 5 && <li>und {issues.length - 5} weitere</li>}</ul>
        <small className="muted">Du kannst trotzdem verschieben und die Tätigkeit danach unter „Termine“ um andere Einsätze herum legen.</small></section>}
      {busy && count > 0 && <div className="pj-progress" role="status"><span>{done} von {count} Terminen verschoben. Bitte lass das Fenster so lange offen.</span><progress max={count} value={done} /></div>}
    </Dialog>
  );
}
