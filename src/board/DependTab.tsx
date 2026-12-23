import { useState } from 'react';
import { DismissRegular, WarningRegular } from '@fluentui/react-icons';
import { useAction, useApp } from '../app-context';
import { fmtDate } from '../format';
import type { Project, ProjectTask } from '../types';
import { Field } from '../ui';
import { before, begins, behind, chainOf, ends, shift, tooEarly, type ShiftPlan } from './depend';
import { KindIcon } from './KindIcon';

const when = (t: ProjectTask) => (t.done ? 'Erledigt' : t.bookings.length ? `${fmtDate(new Date(begins(t.bookings)!))} bis ${fmtDate(new Date(ends(t.bookings)!))}` : 'Noch nicht eingeplant');

/** Hinweis, wenn die Reihenfolge nicht mehr stimmt, mit dem Weg zur Lösung */
export function OrderAlert({ task, tasks, projects, onShift }: { task: ProjectTask; tasks: ProjectTask[]; projects: Project[]; onShift: (p: ShiftPlan) => void }) {
  const prev = before(tasks, task).map((x) => x.task).filter((p) => tooEarly(p, task)), next = behind(tasks, task).map((x) => x.task).filter((t) => tooEarly(task, t));
  if (!prev.length && !next.length) return null;
  const fix = prev.length ? shift(tasks, projects, task.id, 0) : shift(tasks, projects, task.id, 0, true);
  return <section className="pj-clashes" aria-label="Reihenfolge"><h3><WarningRegular />Die Reihenfolge stimmt nicht</h3>
    <p>{prev.length ? `${task.title} beginnt, bevor ${prev.map((p) => p.title).join(' und ')} beendet ist.` : `${next.map((t) => t.title).join(' und ')} ${next.length === 1 ? 'beginnt' : 'beginnen'}, bevor ${task.title} beendet ist.`}</p>
    {fix.moves.length > 0 && <div className="actions"><button className="btn primary" onClick={() => onShift(fix)}>{prev.length ? 'Nach hinten verschieben' : 'Nachfolger verschieben'}</button></div>}</section>;
}

export function DependTab({ task, tasks }: { task: ProjectTask; tasks: ProjectTask[] }) {
  const { data } = useApp();
  const { busy, run } = useAction();
  const [side, setSide] = useState<'prev' | 'next'>('prev');
  const [pick, setPick] = useState('');
  const prev = before(tasks, task), next = behind(tasks, task);
  // Alles, was schon davor oder danach liegt, würde einen Kreis bilden oder wäre doppelt
  const later = chainOf(tasks, task.id), linked = new Set([...prev, ...next].map((x) => x.task.id));
  const free = tasks.filter((t) => t.projectId === task.projectId && t.id !== task.id && !linked.has(t.id) && (side === 'prev' ? !later.has(t.id) : !chainOf(tasks, t.id).has(task.id)));
  const other = free.find((t) => t.id === pick);
  if (!task.after) return <p className="hint">Die Abhängigkeiten ließen sich nicht laden. Vermutlich fehlt deiner Sicherheitsrolle das Leserecht auf die Tabelle „Tätigkeitsabhängigkeit“.</p>;
  const add = async () => { if (await run(() => (side === 'prev' ? data.linkTasks(other!, task) : data.linkTasks(task, other!)), 'Abhängigkeit gespeichert')) setPick(''); };
  const list = (title: string, rows: typeof prev, none: string) => <section className="pj-links" aria-label={title}><h3 className="pj-h">{title}</h3>
    {rows.length ? <ul className="legs">{rows.map(({ link, task: t }) => <li key={link}><span><strong><KindIcon item={t.requirement} />{t.title}</strong><small>{when(t)}</small></span><button className="icon-btn small" disabled={busy} aria-label={`Abhängigkeit zu ${t.title} entfernen`} title="Abhängigkeit entfernen" onClick={() => run(() => data.unlinkTasks(link), 'Abhängigkeit entfernt')}><DismissRegular /></button></li>)}</ul> : <p className="muted">{none}</p>}</section>;
  return <>
    {list('Beginnt erst nach', prev, 'Kann jederzeit beginnen.')}
    {list('Danach folgt', next, 'Keine andere Tätigkeit wartet darauf.')}
    <section className="pj-links" aria-label="Neue Abhängigkeit"><h3 className="pj-h">Neue Abhängigkeit</h3>
      <div className="pick-row" role="radiogroup" aria-label="Richtung">{([['prev', 'Muss vorher fertig sein'], ['next', 'Folgt danach']] as const).map(([k, name]) => <label key={k}><input type="radio" name="link-side" checked={side === k} onChange={() => { setSide(k); setPick(''); }} />{name}</label>)}</div>
      <Field label="Tätigkeit">{(id) => <select id={id} disabled={!free.length} value={pick} onChange={(e) => setPick(e.target.value)}><option value="">{free.length ? 'Auswählen …' : 'Keine weitere Tätigkeit möglich'}</option>{free.map((t) => <option key={t.id} value={t.id}>{t.title}</option>)}</select>}</Field>
      <div className="actions"><button className="btn primary" disabled={busy || !other} onClick={add}>Hinzufügen</button></div></section>
  </>;
}
