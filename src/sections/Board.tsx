import { useEffect, useRef, useState, type CSSProperties, type PointerEvent as RPointerEvent, type ReactNode } from 'react';
import {
  ArrowClockwiseRegular, EditRegular, PeopleAddRegular, PeopleTeamRegular, ChevronLeftRegular, ChevronRightRegular, MapRegular, PanelLeftContractRegular, PanelLeftExpandRegular, SearchRegular, ZoomInRegular, ZoomOutRegular,
} from '@fluentui/react-icons';
import { errorText, useAction, useApp, useLoad } from '../app-context';
import { BOARD, PHASE } from '../config';
import { fmtDate, fmtDuration, fmtTime } from '../format';
import { BatchDialog } from '../board/BatchDialog';
import { TeamDialog } from '../board/TeamDialog';
import { addDays, atHour, chain, crewText, dayTeams, isoDay, MIN, monday, movable, sameDay, spanOf, startOfDay } from '../board/plan';
import { TourPlanner, type Draft } from '../board/TourPlanner';
import { TourWeek } from '../board/TourWeek';
import type { Absence, Booking, DayTeam, Requirement, Resource } from '../types';
import { Empty, Failed, Loading } from '../ui';
import { BookingDialog } from '../components/BookingDialog';

/** Sichtbare Stunden der Tagesansicht, von bis */
type Hours = readonly [number, number];
const WORKDAY: Hours = [BOARD.startHour, BOARD.endHour];
const FULLDAY: Hours = [0, 24];
type View = 'day' | 'week' | 'map' | 'tours';
const VIEWS: [View, string][] = [['day', 'Tag'], ['week', 'Woche'], ['map', 'Karte'], ['tours', 'Touren']];
const SORTS: Record<string, [string, (a: Requirement, b: Requirement) => number]> = {
  new: ['Neueste zuerst', (a, b) => b.createdOn.localeCompare(a.createdOn)],
  due: ['Früheste Frist zuerst', (a, b) => (a.to ?? '9').localeCompare(b.to ?? '9')],
  city: ['Nach Ort', (a, b) => (a.city ?? 'zzz').localeCompare(b.city ?? 'zzz', 'de')],
  long: ['Längste zuerst', (a, b) => b.duration - a.duration],
};

/** Bedarf passend zum Arbeitstag einplanen: mehrtägige Bedarfe werden bis zum Ende der Tafel gebucht, der Rest bleibt offen. */
const endFor = (start: Date, minutes: number) => new Date(Math.min(start.getTime() + minutes * MIN, Math.max(atHour(start, BOARD.endHour).getTime(), start.getTime() + 15 * MIN)));

type Item = { req: Requirement; booking?: undefined } | { booking: Booking; req?: undefined };
type Drag = Item & { /** angehakte Aufträge, die zusammen gezogen werden */ batch?: Requirement[]; /** Zeile, in der das Ziehen begann */ cell?: string; mode: 'move' | 'resize'; x: number; y: number; /** Minuten zwischen Buchungsbeginn und Griffpunkt */ grab: number; active?: boolean; target?: { resourceId: string; start: Date; end: Date } };

export function Board({ focusWorkOrder }: { focusWorkOrder?: string }) {
  const { data, notify, refresh } = useApp();
  const { busy, run } = useAction();
  const [view, setView] = useState<View>('day');
  const [date, setDate] = useState(() => startOfDay(new Date()));
  const [q, setQ] = useState('');
  const [rq, setRq] = useState('');
  const [drag, setDrag] = useState<Drag>();
  const [edit, setEdit] = useState<Item>();
  const [hours, setHours] = useState<Hours>(WORKDAY);
  const [zoom, setZoom] = useState(1);
  const [pane, setPane] = useState(true);
  const [sort, setSort] = useState('new');
  const [show, setShow] = useState('person');
  const [driver, setDriver] = useState<string>();
  const [tourId, setTourId] = useState<string>();
  // Liegt hier und nicht im Planer, damit ein Entwurf den Wechsel der Ansicht übersteht
  const [draft, setDraft] = useState<Draft>({ ctx: '' });
  const [picked, setPicked] = useState<string[]>([]);
  const [batch, setBatch] = useState(false);
  const [teamEdit, setTeamEdit] = useState<{ team?: DayTeam; preset: string[] }>();
  const moved = useRef(false);

  const single = view === 'day' || view === 'map';
  const from = single ? date : monday(date);
  const days = Array.from({ length: single ? 1 : 7 }, (_, i) => addDays(from, i));
  const range = `${from.toISOString()}|${addDays(from, days.length).toISOString()}`;

  const res = useLoad(() => data.resources(), 'resources');
  const books = useLoad(() => data.bookings(from.toISOString(), addDays(from, days.length).toISOString()), range, true);
  const off = useLoad(() => data.absences(from.toISOString(), addDays(from, days.length).toISOString()), `off-${range}`);
  const groups = useLoad(() => data.memberships(from.toISOString(), addDays(from, days.length).toISOString()), `g-${range}`, true);
  const reqs = useLoad(() => data.requirements(), 'requirements', true);
  const jump = useLoad(() => (focusWorkOrder ? data.bookingDate(focusWorkOrder) : Promise.resolve(undefined)), focusWorkOrder ?? '-');
  const [jumped, setJumped] = useState<string>();
  if (jump.data && focusWorkOrder && jumped !== focusWorkOrder) { setJumped(focusWorkOrder); setView('day'); setDate(startOfDay(new Date(jump.data))); }

  const hasBooking = (r: Resource) => !!books.data?.some((b) => b.resourceId === r.id);
  // Der gesuchte Auftrag bleibt sichtbar, auch wenn der Filter seine Ressource ausblendet
  const isFocus = (r: Resource) => !!focusWorkOrder && !!books.data?.some((b) => b.resourceId === r.id && b.workOrder?.id === focusWorkOrder);
  const kinds = [...new Set(res.data?.filter((r) => !r.person).map((r) => r.kind).filter((k): k is string => !!k))];
  const shownRes = res.data?.filter((r) => r.name.toLowerCase().includes(q.toLowerCase()) && (!show || isFocus(r) || (show === 'person' ? r.person : show === 'booked' ? hasBooking(r) : show === 'free' ? !hasBooking(r) : r.kind === show))) ?? [];
  const shownReqs = reqs.data?.filter((r) => `${r.name} ${r.account} ${r.city}`.toLowerCase().includes(rq.toLowerCase()))
    .sort((a, b) => Number(b.workOrder.id === focusWorkOrder) - Number(a.workOrder.id === focusWorkOrder) || SORTS[sort][1](a, b));

  const teams = dayTeams(groups.data ?? [], date);
  const batchReqs = picked.flatMap((id) => reqs.data?.find((r) => r.id === id) ?? []);
  // In der Tagesansicht stehen Teams mit ihren Mitgliedern oben
  const teamRows = view === 'day' && (!show || show === 'person') ? teams.filter((t) => `${t.name} ${crewText(t)}`.toLowerCase().includes(q.toLowerCase())) : [];
  const inTeam = new Set(teamRows.flatMap((t) => [t.id, ...t.members.map((m) => m.person.id)]));
  const rows = shownRes.filter((r) => !inTeam.has(r.id));
  const peopleOf = (id: string) => teams.find((t) => t.id === id)?.members.map((m) => m.person.id) ?? [id];

  const plan = (who: string, start: Date, list = batchReqs) => {
    const people = peopleOf(who);
    return chain(list, start, people, res.data?.find((r) => r.id === people[0])?.home, books.data ?? [], off.data ?? []);
  };
  /** Plant mehrere Aufträge nacheinander ein. */
  const saveBatch = async (list: Requirement[], who: string, start: Date) => {
    const legs = plan(who, start, list), end = legs[legs.length - 1].end;
    if (end > atHour(start, view === 'day' ? hours[1] : BOARD.endHour)) { notify(`Die ${legs.length} Aufträge passen nicht mehr in den Tag, sie würden bis ${sameDay(end, start) ? '' : `${fmtDate(end)}, `}${fmtTime(end)} Uhr dauern.`, 'error'); return false; }
    let done = 0;
    const team = teams.find((t) => t.id === who);
    const ok = await run(async () => {
      try { for (const l of legs) { await data.book(l.req, team ?? who, l.start, l.end, l.travel); done++; } }
      catch (e) { if (done) refresh(); throw new Error(`${done} von ${legs.length} Aufträgen eingeplant. ${errorText(e)}`, { cause: e }); }
    });
    if (!ok) return false;
    setPicked([]);
    notify(`${legs.length} Aufträge für ${team?.name ?? res.data?.find((r) => r.id === who)?.name} eingeplant, ${fmtTime(legs[0].start)} bis ${fmtTime(end)} Uhr`);
    return true;
  };

  const save = async (item: Item, cell: string, start: Date, end: Date, travel?: number) => {
    const team = teams.find((t) => t.id === cell), mates = item.booking?.mates;
    let people = peopleOf(cell), resourceId = cell;
    if (mates?.length) {
      const own = [item.booking!.resourceId, ...mates.map((m) => m.resourceId)];
      // Innerhalb des Teams ändert Ziehen nur die Zeit
      if (own.includes(cell) || (team && own.every((id) => people.includes(id)))) resourceId = item.booking!.resourceId;
      people = own;
    } else if (team && item.booking) { notify('Der Termin gehört zu einer einzelnen Person. Storniere ihn und plane den Auftrag dann für das Team ein.', 'error'); return false; }
    const ownIds = [item.booking?.id, ...(mates?.map((m) => m.id) ?? [])];
    const away = off.data?.some((a) => people.includes(a.resourceId) && new Date(a.start) < end && new Date(a.end) > start);
    const clash = books.data?.some((b) => people.includes(b.resourceId) && !ownIds.includes(b.id) && new Date(b.start) < end && new Date(b.end) > start);
    if (await run(() => (item.req ? data.book(item.req, team ?? resourceId, start, end, travel) : data.moveBooking(item.booking, resourceId, start, end, travel)))) {
      notify(`${item.req ? 'Eingeplant' : 'Verschoben'}: ${fmtDate(start)}, ${fmtTime(start)} bis ${fmtTime(end)} Uhr${clash ? '. Achtung, es gibt eine Überschneidung.' : away ? '. Achtung, die Ressource ist dann abwesend.' : ''}`);
      return true;
    }
    return false;
  };

  /** Rechnet die Zeigerposition in Ressource und Uhrzeit um. */
  const locate = (d: Drag, x: number, y: number): Drag['target'] => {
    const cell = document.elementsFromPoint(x, y).map((e) => e.closest<HTMLElement>('[data-cell]')).find(Boolean);
    if (d.mode === 'resize') {
      const own = document.querySelector<HTMLElement>(`[data-cell="${d.cell}"]`);
      if (!own) return undefined;
      const start = new Date(d.booking!.start);
      const end = new Date(Math.max(snap(timeAt(own, x).getTime()).getTime(), start.getTime() + BOARD.snapMinutes * MIN));
      return { resourceId: d.cell!, start, end };
    }
    if (!cell) return undefined;
    const length = d.booking ? (Date.parse(d.booking.end) - Date.parse(d.booking.start)) / MIN : (d.batch ?? [d.req]).reduce((sum, r) => sum + r.duration, 0);
    let start: Date;
    if (view === 'day') start = snap(timeAt(cell, x).getTime() - d.grab * MIN);
    else {
      start = new Date(Number(cell.dataset.day));
      const old = d.booking && new Date(d.booking.start);
      start.setHours(old ? old.getHours() : 8, old ? old.getMinutes() : 0);
    }
    return { resourceId: cell.dataset.cell!, start, end: d.booking ? new Date(start.getTime() + length * MIN) : endFor(start, length) };
  };
  const timeAt = (cell: HTMLElement, x: number) => {
    const r = cell.getBoundingClientRect();
    return new Date(atHour(date, hours[0]).getTime() + Math.min(Math.max((x - r.left) / r.width, 0), 1) * (hours[1] - hours[0]) * 60 * MIN);
  };
  const snap = (t: number) => new Date(Math.round(t / (BOARD.snapMinutes * MIN)) * BOARD.snapMinutes * MIN);

  const begin = (e: RPointerEvent<HTMLElement>, item: Item, mode: 'move' | 'resize' = 'move') => {
    if (e.button !== 0 || busy) return;
    e.stopPropagation();
    moved.current = false;
    const track = e.currentTarget.closest<HTMLElement>('[data-cell]');
    const grab = item.booking && track && view === 'day' ? (timeAt(track, e.clientX).getTime() - Date.parse(item.booking.start)) / MIN : 0;
    const batch = item.req && batchReqs.length > 1 && picked.includes(item.req.id) ? batchReqs : undefined;
    setDrag({ ...item, batch, cell: track?.dataset.cell, mode, x: e.clientX, y: e.clientY, grab });
  };
  const dragging = !!drag;
  const live = useRef({ drag, locate, save, saveBatch });
  useEffect(() => { live.current = { drag, locate, save, saveBatch }; });
  useEffect(() => {
    if (!dragging) return;
    const origin = { x: live.current.drag!.x, y: live.current.drag!.y };
    const move = (e: PointerEvent) => {
      if (!moved.current && Math.hypot(e.clientX - origin.x, e.clientY - origin.y) < 5) return;
      moved.current = true;
      setDrag((d) => d && { ...d, active: true, x: e.clientX, y: e.clientY, target: live.current.locate(d, e.clientX, e.clientY) });
    };
    const up = () => {
      const d = live.current.drag;
      setDrag(undefined);
      if (!d) return;
      // Der Klick folgt direkt auf pointerup und soll nach dem Ziehen keinen Dialog öffnen
      const wasDrag = moved.current;
      setTimeout(() => { moved.current = false; });
      const b = d.booking;
      const same = b && d.target && d.cell === d.target.resourceId && Date.parse(b.start) === d.target.start.getTime() && Date.parse(b.end) === d.target.end.getTime();
      if (wasDrag && d.target && d.batch) void live.current.saveBatch(d.batch, d.target.resourceId, d.target.start);
      else if (wasDrag && d.target && !same) void live.current.save(d, d.target.resourceId, d.target.start, d.target.end);
    };
    const cancel = (e: KeyboardEvent) => { if (e.key === 'Escape') setDrag(undefined); };
    const abort = () => setDrag(undefined);
    window.addEventListener('pointermove', move);
    window.addEventListener('pointerup', up);
    window.addEventListener('pointercancel', abort);
    window.addEventListener('keydown', cancel);
    return () => {
      window.removeEventListener('pointermove', move);
      window.removeEventListener('pointerup', up);
      window.removeEventListener('pointercancel', abort);
      window.removeEventListener('keydown', cancel);
    };
  }, [dragging]);
  const open = (item: Item) => { if (!moved.current) setEdit(item); };

  const planTour = (resourceId: string | undefined, id?: string, day?: Date) => { setDriver(resourceId); setTourId(id); if (id) setDraft({ ctx: '' }); if (day) setDate(startOfDay(day)); setView('map'); };
  const step = single ? 1 : 7;
  const title = single
    ? date.toLocaleDateString('de-DE', { weekday: 'short', day: 'numeric', month: 'long', year: 'numeric' })
    : `${fmtDate(days[0])} bis ${fmtDate(days[6])}`;

  return (
    <section id="board" className={`band board${drag?.active ? ' is-dragging' : ''}`} aria-labelledby="board-h">
      <header className="band-head">
        <h2 id="board-h">Plantafel</h2>
        <div className="date-nav">
          <button className="icon-btn" onClick={() => setDate(addDays(date, -step))} aria-label="Zurück"><ChevronLeftRegular /></button>
          <button className="btn" onClick={() => setDate(startOfDay(new Date()))}>Heute</button>
          <button className="icon-btn" onClick={() => setDate(addDays(date, step))} aria-label="Weiter"><ChevronRightRegular /></button>
          <input type="date" aria-label="Datum wählen" value={isoDay(date)} onChange={(e) => e.target.value && setDate(new Date(`${e.target.value}T00:00`))} />
          <strong>{title}</strong>
        </div>
        <div className="board-tools push">
          {(view === 'day' || view === 'week') && <select aria-label="Ressourcen anzeigen" value={show} onChange={(e) => setShow(e.target.value)}><option value="person">Nur Benutzer</option><option value="">Alle Ressourcen</option><option value="booked">Mit Buchungen</option><option value="free">Ohne Buchungen</option>{kinds.map((k) => <option key={k} value={k}>Nur {k}</option>)}</select>}
          {view === 'day' && <>
            <label className="check"><input type="checkbox" checked={hours === FULLDAY} onChange={(e) => setHours(e.target.checked ? FULLDAY : WORKDAY)} />24 Std.</label>
            <button className="icon-btn" disabled={zoom <= 1} onClick={() => setZoom(zoom - 0.5)} aria-label="Zeitachse verkleinern"><ZoomOutRegular /></button>
            <button className="icon-btn" disabled={zoom >= 4} onClick={() => setZoom(zoom + 0.5)} aria-label="Zeitachse vergrößern"><ZoomInRegular /></button></>}
        </div>
        <div className="tabs" role="tablist">{VIEWS.map(([v, name]) => <button key={v} role="tab" aria-selected={view === v} onClick={() => setView(v)}>{name}</button>)}</div>
        <button className="icon-btn" onClick={refresh} aria-label="Aktualisieren" title="Aktualisieren"><ArrowClockwiseRegular /></button>
      </header>

      {view === 'map' && <TourPlanner date={date} resources={res.data ?? []} bookings={books.data} reqs={reqs.data} absences={off.data ?? []} error={res.error ?? books.error ?? reqs.error} retry={() => { res.reload(); books.reload(); reqs.reload(); }}
        resourceId={driver} onResource={setDriver} tourId={tourId} onTour={setTourId} draft={draft} setDraft={setDraft} openItem={setEdit} focus={focusWorkOrder} />}
      {view === 'tours' && <TourWeek days={days} onOpen={(t) => planTour(t.resource?.id, t.id, new Date(`${t.date}T00:00`))} onPlan={(d) => planTour(undefined, undefined, d)} />}
      {(view === 'day' || view === 'week') && <div className={`board-body${pane ? '' : ' no-pane'}`}>
        {!pane && <button className="pane-open" onClick={() => setPane(true)} aria-label="Einzuplanende Aufträge einblenden"><PanelLeftExpandRegular /><span>Einzuplanen {reqs.data?.length ?? ''}</span></button>}
        {pane && <section className="req-pane" aria-label="Offene Bedarfe">
          <h3>Einzuplanen<span className="count">{reqs.data?.length ?? '–'}</span><button className="icon-btn small push" onClick={() => setPane(false)} aria-label="Einzuplanende Aufträge ausblenden" title="Ausblenden"><PanelLeftContractRegular /></button></h3>
          <div className="search"><SearchRegular /><input type="search" aria-label="Bedarfe durchsuchen" placeholder="Auftrag, Firma oder Ort" value={rq} onChange={(e) => setRq(e.target.value)} /></div>
          <select aria-label="Bedarfe sortieren" value={sort} onChange={(e) => setSort(e.target.value)}>{Object.entries(SORTS).map(([k, [name]]) => <option key={k} value={k}>{name}</option>)}</select>
          {reqs.error && <Failed text={reqs.error} retry={reqs.reload} />}
          {reqs.loading && <Loading rows={4} />}
          {shownReqs?.length === 0 && <Empty title="Nichts einzuplanen">{rq ? 'Kein Bedarf passt zur Suche.' : 'Neue Arbeitsaufträge erscheinen hier.'}</Empty>}
          <div className="req-list">{shownReqs?.map((r) => (
            <div key={r.id} className={`req-item${picked.includes(r.id) ? ' picked' : ''}`}><button className={`req${r.workOrder.id === focusWorkOrder ? ' focus' : ''}`} onPointerDown={(e) => begin(e, { req: r })} onClick={() => open({ req: r })}>
              <span className="line"><strong>{r.name}</strong><span>{fmtDuration(r.duration)}</span></span>
              <span>{r.account ?? 'Ohne Firma'}</span>
              <span className="muted">{[r.city, r.priority, r.from && `ab ${fmtDate(r.from)}`, r.to && `bis ${fmtDate(r.to)}`].filter(Boolean).join(' · ')}</span>
            </button><input type="checkbox" aria-label={`${r.name} auswählen`} title="Für gemeinsames Einplanen auswählen" checked={picked.includes(r.id)} onChange={(e) => setPicked(e.target.checked ? [...picked, r.id] : picked.filter((x) => x !== r.id))} /></div>
          ))}</div>
          {batchReqs.length > 0 && <div className="batch"><strong>{batchReqs.length} ausgewählt, {fmtDuration(batchReqs.reduce((sum, r) => sum + r.duration, 0))}</strong><button className="link" onClick={() => setPicked([])}>Aufheben</button><button className="btn primary" disabled={!books.data || !res.data} onClick={() => setBatch(true)}>Einplanen</button></div>}
          <p className="muted small-text">Auf die Tafel ziehen oder anklicken. Angehakte Aufträge lassen sich zusammen einplanen.</p>
        </section>}

        <section className={`grid-pane ${view}`} aria-label="Plantafel" style={{ '--wide': view === 'day' ? `${(hours[1] - hours[0]) * 55 * zoom}px` : '770px' } as CSSProperties}>
          <div className="grid-head">
            <div className="res-cell"><input type="search" aria-label="Ressourcen filtern" placeholder={view === 'day' ? 'Suchen' : 'Ressource suchen'} value={q} onChange={(e) => setQ(e.target.value)} />
              {view === 'day' && <button className="btn small" disabled={!res.data || !groups.data} aria-label="Team bilden" title={groups.error ?? 'Team für diesen Tag bilden'} onClick={() => setTeamEdit({ preset: [] })}><PeopleAddRegular />Team</button>}</div>
            {view === 'day'
              ? <div className="hours">{Array.from({ length: hours[1] - hours[0] }, (_, i) => hours[0] + i).map((h) => <span key={h}>{String(h).padStart(2, '0')}:00</span>)}</div>
              : days.map((d) => <button key={d.getTime()} className={`day-head${sameDay(d, new Date()) ? ' today' : ''}`} onClick={() => { setDate(d); setView('day'); }}>{d.toLocaleDateString('de-DE', { weekday: 'short', day: '2-digit', month: '2-digit' })}</button>)}
          </div>
          {(res.error || books.error) && <Failed text={(res.error ?? books.error)!} retry={() => { res.reload(); books.reload(); }} />}
          {res.loading && <Loading rows={8} />}
          {groups.error && <Failed text={`Teams konnten nicht geladen werden. ${groups.error}`} retry={groups.reload} />}
          {res.data && !rows.length && !teamRows.length && <Empty title="Keine Ressource gefunden" />}
          {teamRows.map((t) => {
            const people = peopleOf(t.id), lead = res.data?.find((r) => r.id === people[0]);
            const joint = books.data?.filter((b) => b.mates?.length && people.includes(b.resourceId) && b.mates.every((m) => people.includes(m.resourceId)) && !b.mates.some((m) => people.indexOf(m.resourceId) < people.indexOf(b.resourceId))) ?? [];
            return <div key={t.id} className="team-block" role="group" aria-label={t.name}>
              <DayRow r={{ id: t.id, name: t.name, color: lead?.color ?? '#5e7198' }} date={date} hours={hours} off={[]} bookings={joint} drag={drag} begin={begin} open={open} focus={focusWorkOrder}
                head={<div className="res-cell team" onDragOver={(e) => !t.fixed && e.preventDefault()} onDrop={(e) => { e.preventDefault(); const id = e.dataTransfer.getData('text/plain'); if (!t.fixed && res.data?.some((r) => r.id === id)) setTeamEdit({ team: t, preset: [id] }); }}>
                  <PeopleTeamRegular /><span><strong>{t.name}</strong><small title={crewText(t)}>{crewText(t)}</small></span><button className="icon-btn small" onClick={() => setTeamEdit({ team: t, preset: [] })} aria-label={`${t.name} bearbeiten`} title="Team bearbeiten"><EditRegular /></button></div>} />
              {people.flatMap((id) => res.data?.find((r) => r.id === id) ?? []).map((r) => <DayRow key={r.id} r={r} date={date} hours={hours} off={off.data?.filter((a) => a.resourceId === r.id) ?? []} onTour={() => planTour(r.id)} bookings={books.data?.filter((b) => b.resourceId === r.id) ?? []} drag={drag} begin={begin} open={open} focus={focusWorkOrder} />)}
            </div>; })}
          {rows.map((r) => view === 'day'
            ? <DayRow key={r.id} r={r} onJoin={r.person && groups.data ? (id) => setTeamEdit({ preset: [r.id, id] }) : undefined} date={date} hours={hours} off={off.data?.filter((a) => a.resourceId === r.id) ?? []} onTour={() => planTour(r.id)} bookings={books.data?.filter((b) => b.resourceId === r.id) ?? []} drag={drag} begin={begin} open={open} focus={focusWorkOrder} />
            : <WeekRow key={r.id} r={r} days={days} teamOn={(d) => dayTeams(groups.data ?? [], d).find((t) => t.members.some((m) => m.person.id === r.id))?.name} off={off.data?.filter((a) => a.resourceId === r.id) ?? []} bookings={books.data?.filter((b) => b.resourceId === r.id) ?? []} drag={drag} begin={begin} open={open} focus={focusWorkOrder} />)}
        </section>
      </div>}

      {drag?.active && <div className="ghost" style={{ left: drag.x + 12, top: drag.y + 12 }}>
        <strong>{drag.batch ? `${drag.batch.length} Aufträge` : (drag.req ?? drag.booking)!.name}</strong>
        <span>{drag.target ? drag.batch ? `ab ${fmtTime(drag.target.start)} Uhr nacheinander` : `${fmtTime(drag.target.start)} bis ${fmtTime(drag.target.end)} Uhr` : 'Auf eine Ressource ziehen'}</span>
      </div>}
      {batch && batchReqs.length > 0 && <BatchDialog date={date} reqs={batchReqs} resources={res.data ?? []} teams={teams} plan={plan} onSave={(who, start) => saveBatch(batchReqs, who, start)} onClose={() => setBatch(false)} />}
      {teamEdit && <TeamDialog date={date} people={res.data?.filter((r) => r.person) ?? []} memberships={groups.data ?? []} absences={off.data ?? []} team={teamEdit.team} preset={teamEdit.preset} onClose={() => setTeamEdit(undefined)} />}
      {edit && <BookingDialog key={edit.req?.id ?? edit.booking!.id} req={edit.req} booking={edit.booking} date={date} resources={res.data ?? []} teams={edit.req && teams} onClose={() => setEdit(undefined)}
        onSave={async (resourceId, s, e, travel) => { if (await save(edit, resourceId, s, e, travel)) setEdit(undefined); }} onStatus={() => { setEdit(undefined); }} />}
    </section>
  );
}

interface RowProps {
  r: Resource; bookings: Booking[]; off: Absence[]; drag?: Drag; focus?: string;
  begin: (e: RPointerEvent<HTMLElement>, item: Item, mode?: 'move' | 'resize') => void; open: (item: Item) => void;
}
/** Name mit Auslastung: gebuchte Zeit im Verhältnis zu den Arbeitstagen der Ansicht */
function ResCell({ r, bookings, days, onTour, onJoin }: { r: Resource; bookings: Booking[]; days: Date[]; onTour?: () => void; /** Eine andere Person wurde hierher gezogen */ onJoin?: (id: string) => void }) {
  const [over, setOver] = useState(false);
  const from = days[0].getTime(), to = addDays(days[days.length - 1], 1).getTime();
  const booked = bookings.reduce((sum, b) => { const s = spanOf(b); return sum + Math.max(0, Math.min(s.end, to) - Math.max(s.start, from)) / MIN; }, 0);
  const share = Math.min(1, booked / ((days.length > 1 ? 5 : 1) * (BOARD.workEnd - BOARD.workStart) * 60));
  return (
    <div className={`res-cell${onJoin ? ' person' : ''}${over ? ' over' : ''}`} draggable={!!onJoin} title={onJoin && 'Auf eine andere Person ziehen, um ein Team zu bilden'}
      onDragStart={(e) => { e.dataTransfer.setData('text/plain', r.id); e.dataTransfer.effectAllowed = 'link'; }}
      onDragOver={onJoin && ((e) => { e.preventDefault(); setOver(true); })} onDragLeave={() => setOver(false)} onDrop={onJoin && ((e) => { e.preventDefault(); setOver(false); const id = e.dataTransfer.getData('text/plain'); if (id && id !== r.id) onJoin(id); })}><i style={{ background: r.color }} />
      <span><strong title={r.name}>{r.name}</strong><small>{booked ? `${bookings.length} ${bookings.length === 1 ? 'Buchung' : 'Buchungen'}, ${fmtDuration(booked)}` : 'frei'}</small><b className="load" role="img" aria-label={`${Math.round(share * 100)} % ausgelastet`}><b style={{ width: `${share * 100}%`, background: r.color }} /></b></span>
      {onTour && <button className="icon-btn small" onClick={onTour} aria-label={`Tour von ${r.name} auf der Karte`} title="Tour auf der Karte"><MapRegular /></button>}
    </div>
  );
}
const phaseClass = (b: Booking) => (b.phase === PHASE.completed ? 'done' : b.phase === PHASE.scheduled ? 'planned' : 'running');

function DayRow({ r, date, hours, off, bookings, drag, begin, open, focus, onTour, onJoin, head }: RowProps & { date: Date; hours: Hours; onTour?: () => void; onJoin?: (id: string) => void; head?: ReactNode }) {
  const zero = atHour(date, hours[0]).getTime();
  const pos = (t: number) => Math.min(Math.max((t - zero) / MIN / ((hours[1] - hours[0]) * 60), 0), 1) * 100;
  // Überschneidungen in eigene Spuren legen
  const lanes: number[] = [];
  const placed = [...bookings].sort((a, b) => a.start.localeCompare(b.start)).map((b) => {
    const start = Date.parse(b.start), end = Date.parse(b.end);
    let lane = lanes.findIndex((t) => t <= start);
    if (lane < 0) lane = lanes.push(0) - 1;
    lanes[lane] = end;
    const left = pos(start);
    return { b, lane, left, width: pos(end) - left, travel: b.travel ? ((pos(start + b.travel * MIN) - left) / (pos(end) - left || 1)) * 100 : 0 };
  });
  const n = Math.max(lanes.length, 1);
  const target = drag?.target?.resourceId === r.id ? drag.target : undefined;
  const now = new Date();
  return (
    <div className="grid-row">
      {head ?? <ResCell r={r} bookings={bookings} days={[date]} onTour={onTour} onJoin={onJoin} />}
      <div className={`day-track${target ? ' over' : ''}`} data-cell={r.id} style={{ height: 10 + n * 46, '--hours': hours[1] - hours[0] } as CSSProperties}>
        {sameDay(date, now) && now.getHours() >= hours[0] && now.getHours() < hours[1] && <span className="now" style={{ left: `${pos(now.getTime())}%` }} />}
        {off.map((a) => { const s = spanOf(a), left = pos(s.start); return <span key={a.id} className="absent" style={{ left: `${left}%`, width: `${pos(s.end) - left}%` }}>{a.name}</span>; })}
        {placed.map(({ b, lane, left, width, travel }) => (
          <button key={b.id} className={`booking ${phaseClass(b)}${drag?.booking?.id === b.id ? ' moving' : ''}${focus && b.workOrder?.id === focus ? ' focus' : ''}`}
            style={{ left: `${left}%`, width: `max(${width}%, 22px)`, top: 5 + lane * 46, borderLeftColor: r.color }}
            title={`${b.name}, ${fmtTime(b.start)} bis ${fmtTime(b.end)} Uhr, ${b.statusName ?? ''}\n${[b.account, b.city].filter(Boolean).join(', ')}${b.travel ? `\nAnfahrt ${fmtDuration(b.travel)}` : ''}${b.mates?.length ? `\nIm Team mit ${b.mates.map((m) => m.name).join(', ')}` : ''}`}
            onPointerDown={movable(b) ? (e) => begin(e, { booking: b }) : undefined} onClick={() => open({ booking: b })}>
            {travel > 0 && <i className="travel" style={{ width: `${travel}%` }} />}<strong>{!!b.mates?.length && <PeopleTeamRegular aria-label="Teamtermin" />}{b.name}</strong><span>{b.account ?? b.statusName}</span>
            {movable(b) && <i className="resize" onPointerDown={(e) => begin(e, { booking: b }, 'resize')} />}
          </button>
        ))}
        {target && <span className="drop" style={{ left: `${pos(target.start.getTime())}%`, width: `${pos(target.end.getTime()) - pos(target.start.getTime())}%` }}>{fmtTime(target.start)}</span>}
      </div>
    </div>
  );
}

function WeekRow({ r, days, off, bookings, drag, begin, open, focus, teamOn }: RowProps & { days: Date[]; teamOn: (d: Date) => string | undefined }) {
  return (
    <div className="grid-row">
      <ResCell r={r} bookings={bookings} days={days} />
      {days.map((d) => {
        const next = addDays(d, 1);
        const over = drag?.target?.resourceId === r.id && sameDay(drag.target.start, d);
        return (
          <div key={d.getTime()} className={`week-cell${over ? ' over' : ''}${d.getDay() % 6 === 0 ? ' weekend' : ''}`} data-cell={r.id} data-day={d.getTime()}>
            {teamOn(d) && <span className="team-chip"><PeopleTeamRegular />{teamOn(d)}</span>}
            {off.filter((a) => new Date(a.start) < next && new Date(a.end) > d).map((a) => <span key={a.id} className="absent">{a.name}</span>)}
            {bookings.filter((b) => new Date(b.start) < next && new Date(b.end) > d).map((b) => (
              <button key={b.id} className={`booking ${phaseClass(b)}${drag?.booking?.id === b.id ? ' moving' : ''}${focus && b.workOrder?.id === focus ? ' focus' : ''}`} style={{ borderLeftColor: r.color }}
                title={`${b.name}, ${b.statusName ?? ''}\n${[b.account, b.city].filter(Boolean).join(', ')}`}
                onPointerDown={movable(b) ? (e) => begin(e, { booking: b }) : undefined} onClick={() => open({ booking: b })}>
                <strong>{sameDay(new Date(b.start), d) ? fmtTime(b.start) : 'weiter'}</strong><span>{b.name}</span>
              </button>
            ))}
          </div>
        );
      })}
    </div>
  );
}
