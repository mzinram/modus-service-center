import { useState, type CSSProperties, type ReactNode } from 'react';
import { AddRegular, CalendarAddRegular, ChevronDownRegular, ChevronRightRegular, EditRegular, WarningRegular } from '@fluentui/react-icons';
import { fmtDate, fmtTime, groupBy } from '../format';
import type { Absence, Booking, Project, ProjectTask, Resource } from '../types';
import { Empty, Failed, Loading } from '../ui';
import { KindIcon } from './KindIcon';
import { addDays, hoursText, itemId, kindOf, overlaps, parseDay, runsOf, sameDay, spanOf, startOfDay, workOf, type Run } from './plan';

export type ProjectMode = 'projects' | 'people';
interface Props {
  from: Date; /** erster Tag danach */ to: Date; months: number; mode: ProjectMode;
  projects?: Project[]; tasks?: ProjectTask[]; bookings?: Booking[]; absences: Absence[]; resources: Resource[]; error?: string; retry: () => void;
  onProject: (p?: Project) => void; onNewTask: (p: Project) => void; onTask: (t: ProjectTask, plan?: boolean) => void; onDay: (day: Date, itemId?: string) => void; /** zu diesem Monat blättern */ onMonth: (day: Date) => void;
}

const DAY = 86400_000;
const span = (a: Date, b: Date) => (sameDay(a, addDays(b, -1)) ? fmtDate(a) : `${fmtDate(a)} bis ${fmtDate(addDays(b, -1))}`);

/** Projekte und ihre Tätigkeiten über mehrere Monate, oder dieselben Termine nach Personen geordnet */
export function ProjectBoard({ from, to, months, mode, projects, tasks, bookings, absences, resources, error, retry, onProject, onNewTask, onTask, onDay, onMonth }: Props) {
  const [q, setQ] = useState('');
  const [closed, setClosed] = useState<string[]>([]);
  const days = Math.round((to.getTime() - from.getTime()) / DAY);
  // In Tagen rechnen, damit die Zeitumstellung nichts verschiebt
  const pos = (d: Date) => Math.min(Math.max(Math.round((startOfDay(d).getTime() - from.getTime()) / DAY) / days, 0), 1) * 100;
  const box = (a: Date, b: Date): CSSProperties => ({ left: `${pos(a)}%`, width: `${pos(b) - pos(a)}%` });
  const seen = (a: Date, b: Date) => a < to && b > from;
  const clashes = overlaps(bookings ?? []);
  const nameOf = (b: Booking) => b.project?.task ?? b.name;
  const color = (id?: string) => projects?.find((p) => p.id === id)?.color ?? '#5e7198';

  const heads = Array.from({ length: months }, (_, i) => new Date(from.getFullYear(), from.getMonth() + i, 1));
  // Tage im Monat, Wochen im Quartal, sonst nur Monate
  const ticks = months === 1 ? Array.from({ length: days }, (_, i) => addDays(from, i)) : months <= 3 ? Array.from({ length: days }, (_, i) => addDays(from, i)).filter((d) => d.getDay() === 1) : [];
  const back = <>
    {months === 1 && ticks.filter((d) => d.getDay() % 6 === 0).map((d) => <span key={`w${d.getTime()}`} className="pj-weekend" style={box(d, addDays(d, 1))} />)}
    {ticks.map((d) => <span key={d.getTime()} className="pj-line" style={{ left: `${pos(d)}%` }} />)}
    {heads.slice(1).map((d) => <span key={`m${d.getTime()}`} className="pj-line month" style={{ left: `${pos(d)}%` }} />)}
    {seen(new Date(), new Date()) && <span className="now" style={{ left: `${pos(new Date())}%` }} />}
  </>;
  /** Warnzeichen an den Tagen, an denen eine Person doppelt belegt ist */
  const marks = (items: { id: string; start: string; resourceId: string }[], open: (day: Date) => void) => {
    const hits = [...new Map(items.filter((b) => clashes.has(b.id) && seen(new Date(b.start), new Date(b.start))).map((b) => [startOfDay(new Date(b.start)).getTime(), b])).values()];
    return hits.map((b) => {
      const text = clashes.get(b.id)!.map((x) => `${nameOf(x)} ${fmtTime(x.start)} bis ${fmtTime(x.end)} Uhr`).join(', ');
      const who = resources.find((r) => r.id === b.resourceId)?.name ?? '';
      return <button key={b.id} className="pj-clash" style={{ left: `${pos(new Date(b.start)) + 50 / days}%` }} title={`Überschneidung am ${fmtDate(b.start)}${who && `, ${who}`}: ${text}`} aria-label={`Überschneidung am ${fmtDate(b.start)} öffnen`} onClick={() => open(startOfDay(new Date(b.start)))}><WarningRegular /></button>;
    });
  };
  const bar = <T extends { id: string; start: string; end: string }>(r: Run<T>, style: CSSProperties, title: string, onClick: () => void, className = '') =>
    <button key={`${r.items[0].id}`} className={`pj-bar ${className}`} style={{ ...box(r.start, r.end), ...style }} title={title} aria-label={title.replaceAll('\n', ', ')} onClick={onClick} />;

  const head = (label: ReactNode) => (
    <div className="grid-head">
      <div className="res-cell">{label}</div>
      <div className="pj-scale">
        {heads.map((d, i) => <strong key={d.getTime()} style={box(d, i + 1 < heads.length ? heads[i + 1] : to)}>{d.toLocaleDateString('de-DE', { month: months > 6 ? 'short' : 'long', year: months > 6 ? '2-digit' : 'numeric' })}</strong>)}
        {ticks.map((d) => <small key={d.getTime()} className={sameDay(d, new Date()) ? 'today' : ''} style={{ left: `${pos(d)}%`, ...(months === 1 && { width: `${100 / days}%`, textAlign: 'center' }) }}>{months === 1 ? d.getDate() : d.toLocaleDateString('de-DE', { day: '2-digit', month: '2-digit' })}</small>)}
      </div>
    </div>
  );
  const pane = (label: ReactNode, body: ReactNode) => (
    <section className={`grid-pane projects${months === 1 ? ' one' : ''}`} aria-label="Projektplantafel" style={{ '--wide': `${{ 1: 900, 3: 820, 6: 820 }[months] ?? 900}px` } as CSSProperties}>
      {head(label)}
      {error && <Failed text={error} retry={retry} />}
      {!error && (!projects || !tasks || !bookings) ? <Loading rows={8} /> : body}
      <ul className="pj-legend" aria-label="Legende">
        {mode === 'projects' ? <><li><i className="pj-key period" />Zeitraum</li><li><i className="pj-key" />Eingeplant</li></> : <li><i className="pj-key colors" />Projekte, jedes in seiner Farbe</li>}
        {mode === 'people' && <><li><i className="pj-key other-order" />Andere Arbeitsaufträge</li><li><i className="pj-key other-service" />Andere Serviceaktivitäten</li><li><i className="pj-key away" />Abwesend</li></>}
        <li><WarningRegular className="pj-warn" />Überschneidung, Klick öffnet den Tag</li>
      </ul>
    </section>
  );
  const search = (text: string) => <input type="search" aria-label={text} placeholder="Suchen" value={q} onChange={(e) => setQ(e.target.value)} />;
  const match = (t: string) => t.toLowerCase().includes(q.toLowerCase());

  if (mode === 'people') {
    const people = resources.filter((r) => match(r.name));
    return pane(search('Personen filtern'), people.length === 0 ? <Empty title="Keine Ressource gefunden" /> : people.map((r) => {
      const own = bookings?.filter((b) => b.resourceId === r.id) ?? [];
      // Ein Balken je Tätigkeit oder Auftrag, zeitgleiche liegen untereinander
      const ends: Date[] = [];
      const placed = [...groupBy(own, (b) => itemId(b) ?? b.id).values()].flatMap((g) => runsOf(g)).sort((a, b) => a.start.getTime() - b.start.getTime()).map((run) => {
        let lane = ends.findIndex((e) => e <= run.start);
        if (lane < 0) lane = ends.push(run.end) - 1;
        ends[lane] = run.end;
        return { run, lane };
      });
      const inProjects = workOf(own.filter((b) => b.project)), rest = workOf(own.filter((b) => !b.project));
      return (
        <div key={r.id} className="grid-row">
          <div className="res-cell"><i style={{ background: r.color }} /><span><strong title={r.name}>{r.name}</strong><small>{own.length ? [inProjects && `${hoursText(inProjects)} Projekte`, rest && `${hoursText(rest)} sonst`].filter(Boolean).join(', ') : 'frei'}</small></span></div>
          <div className="pj-track" style={{ minHeight: 16 + Math.max(ends.length, 1) * 24 }}>
            {back}
            {absences.filter((a) => a.resourceId === r.id).map((a) => { const s = spanOf(a), end = addDays(startOfDay(new Date(s.end - 1)), 1); return <span key={a.id} className="absent" title={`${a.name}, ${span(new Date(s.start), end)}`} style={box(new Date(s.start), end)} />; })}
            {placed.map(({ run, lane }) => {
              const b = run.items[0], task = b.project && tasks?.find((t) => t.id === itemId(b)), p = b.project && projects?.find((x) => x.id === b.project!.id);
              return bar(run, { top: 8 + lane * 24, ...(b.project && { background: color(b.project.id) }) }, `${[p?.name, nameOf(b)].filter(Boolean).join(': ')}\n${span(run.start, run.end)}, ${hoursText(workOf(run.items))}`, () => (task ? onTask(task) : onDay(run.start, itemId(b))), b.project ? '' : `other-${kindOf(b) ?? 'order'}`);
            })}
            {marks(own, (d) => onDay(d))}
          </div>
        </div>
      );
    }));
  }

  const ofProject = groupBy(tasks ?? [], (t) => t.projectId);
  const inWindow = (p: Project) => !!p.start && !!p.end && seen(parseDay(p.start), addDays(parseDay(p.end), 1));
  const rows = (projects ?? []).filter((p) => match(`${p.name} ${p.number} ${p.account?.name ?? ''} ${(ofProject.get(p.id) ?? []).map((t) => t.title).join(' ')}`))
    .sort((a, b) => Number(inWindow(b)) - Number(inWindow(a)) || (a.start ?? '9').localeCompare(b.start ?? '9') || a.name.localeCompare(b.name, 'de'));
  return pane(<>{search('Projekte durchsuchen')}<button className="btn small" onClick={() => onProject()}><AddRegular />Projekt</button></>,
    rows.length === 0 ? <Empty title={q ? 'Kein Projekt passt zur Suche' : 'Noch kein Projekt'}>{q ? undefined : 'Lege ein Projekt an und plane darin Arbeitsaufträge und Serviceaktivitäten über Wochen und Monate.'}</Empty> : rows.map((p) => {
      const list = ofProject.get(p.id) ?? [], open = !closed.includes(p.id), all = list.flatMap((t) => t.bookings);
      const effort = list.reduce((sum, t) => sum + t.effort, 0), planned = workOf(all);
      return (
        <div key={p.id} className="pj-block" role="group" aria-label={p.name} style={{ '--pj': p.color } as CSSProperties}>
          <div className="grid-row pj-head">
            <div className="res-cell"><i style={{ background: p.color }} />
              <button className="icon-btn small" aria-expanded={open} aria-label={`Tätigkeiten von ${p.name}`} disabled={!list.length} onClick={() => setClosed(open ? [...closed, p.id] : closed.filter((x) => x !== p.id))}>{open && list.length ? <ChevronDownRegular /> : <ChevronRightRegular />}</button>
              <span><strong title={`${p.name}, ${p.number}`}>{p.name}</strong><small title={p.account?.name}>{list.length ? `${hoursText(planned)} von ${hoursText(effort)}` : p.account?.name ?? 'Ohne Kunde'}</small>{effort > 0 && <b className="load" role="img" aria-label={`${Math.round((planned / effort) * 100)} % eingeplant`}><b style={{ width: `${Math.min(1, planned / effort) * 100}%`, background: p.color }} /></b>}</span>
              <button className="icon-btn small" onClick={() => onNewTask(p)} aria-label={`Tätigkeit zu ${p.name} hinzufügen`} title="Tätigkeit hinzufügen"><AddRegular /></button>
              <button className="icon-btn small" onClick={() => onProject(p)} aria-label={`${p.name} bearbeiten`} title="Projekt bearbeiten"><EditRegular /></button></div>
            <div className="pj-track">{back}
              {p.start && p.end ? <span className="pj-period" title={span(parseDay(p.start), addDays(parseDay(p.end), 1))} style={box(parseDay(p.start), addDays(parseDay(p.end), 1))} /> : <button className="link pj-none" onClick={() => onProject(p)}>Zeitraum festlegen</button>}
              {!open && runsOf(all).filter((r) => seen(r.start, r.end)).map((r) => bar(r, {}, `${p.name}\n${span(r.start, r.end)}, ${hoursText(workOf(r.items))}`, () => setClosed(closed.filter((x) => x !== p.id))))}
              {!open && marks(all, (d) => onDay(d))}</div>
          </div>
          {open && list.map((t) => {
            const runs = runsOf(t.bookings).filter((r) => seen(r.start, r.end)), work = workOf(t.bookings), names = [...new Set(t.bookings.map((b) => b.resource))], hits = t.bookings.filter((b) => clashes.has(b.id)).length;
            const last = runs.at(-1), item = t.requirement, first = runsOf(t.bookings)[0];
            // Zeitraum laut Planung, sonst laut Wunsch; liegt er außerhalb, führt ein Link dorthin
            const wish = t.from && t.to ? { start: startOfDay(new Date(t.from)), end: addDays(startOfDay(new Date(t.to)), 1) } : undefined;
            const hidden = !runs.length && !(wish && seen(wish.start, wish.end)) ? first ?? wish : undefined;
            const tail = last && (wish && wish.end > last.end && wish.start <= last.end ? wish.end : last.end);
            return (
              <div key={t.id} className="grid-row">
                <div className="res-cell pj-task"><span><button className="pj-name" onClick={() => onTask(t)} title={[t.title, t.number, t.statusName].filter(Boolean).join(', ')}><KindIcon item={item} />{t.title}</button>
                  <small>{t.done ? 'Erledigt' : `${hoursText(work)} von ${hoursText(t.effort)}`}{hits > 0 && <em><WarningRegular />{hits}</em>}</small></span>
                  {!t.done && <button className="icon-btn small" onClick={() => onTask(t, true)} aria-label={`${t.title} einplanen`} title="Einplanen"><CalendarAddRegular /></button>}</div>
                <div className="pj-track">{back}
                  {wish && seen(wish.start, wish.end) && <span className="pj-period" title={`Gewünscht ${span(wish.start, wish.end)}`} style={box(wish.start, wish.end)} />}
                  {hidden && <button className={`link pj-none${hidden.start >= to ? ' after' : ''}`} onClick={() => onMonth(hidden.start)}>{first ? 'Eingeplant' : 'Vorgesehen'} {span(hidden.start, hidden.end)}</button>}
                  {runs.map((r) => bar(r, {}, `${t.title}\n${span(r.start, r.end)}, ${hoursText(workOf(r.items))}\n${[...new Set(r.items.map((b) => b.resource))].join(', ')}`, () => onTask(t)))}
                  {tail && <span className="pj-who" style={pos(tail) > 72 ? { right: `${100 - Math.min(pos(runs[0].start), wish ? pos(wish.start) : 100)}%`, paddingRight: 8 } : { left: `${pos(tail)}%`, paddingLeft: 8 }}>{names.length > 2 ? `${names[0]} und ${names.length - 1} weitere` : names.join(', ')}</span>}
                  {marks(t.bookings, (d) => onDay(d, t.id))}
                </div>
              </div>
            );
          })}
        </div>
      );
    }));
}
