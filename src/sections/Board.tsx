import { useEffect, useRef, useState, type CSSProperties, type PointerEvent as RPointerEvent } from 'react';
import { ArrowClockwiseRegular, ChevronLeftRegular, ChevronRightRegular, SearchRegular } from '@fluentui/react-icons';
import { useAction, useApp, useLoad } from '../app-context';
import { BOARD, PHASE } from '../config';
import { fmtDate, fmtDuration, fmtTime } from '../format';
import type { Booking, Requirement, Resource } from '../types';
import { Empty, Failed, Loading } from '../ui';
import { BookingDialog } from '../components/BookingDialog';

const MIN = 60_000;
const startOfDay = (d: Date) => { const x = new Date(d); x.setHours(0, 0, 0, 0); return x; };
const addDays = (d: Date, n: number) => { const x = new Date(d); x.setDate(x.getDate() + n); return x; };
const atHour = (d: Date, h: number) => { const x = startOfDay(d); x.setHours(h); return x; };
const monday = (d: Date) => addDays(startOfDay(d), -((d.getDay() + 6) % 7));
const sameDay = (a: Date, b: Date) => a.toDateString() === b.toDateString();
const HOURS = Array.from({ length: BOARD.endHour - BOARD.startHour }, (_, i) => BOARD.startHour + i);
const SPAN = (BOARD.endHour - BOARD.startHour) * 60;

/** Bedarf passend zum Arbeitstag einplanen: mehrtägige Bedarfe werden bis zum Ende der Tafel gebucht, der Rest bleibt offen. */
const endFor = (start: Date, minutes: number) => new Date(Math.min(start.getTime() + minutes * MIN, Math.max(atHour(start, BOARD.endHour).getTime(), start.getTime() + 15 * MIN)));

type Item = { req: Requirement; booking?: undefined } | { booking: Booking; req?: undefined };
type Drag = Item & { mode: 'move' | 'resize'; x: number; y: number; /** Minuten zwischen Buchungsbeginn und Griffpunkt */ grab: number; active?: boolean; target?: { resourceId: string; start: Date; end: Date } };

export function Board({ focusWorkOrder }: { focusWorkOrder?: string }) {
  const { data, notify, refresh } = useApp();
  const { busy, run } = useAction();
  const [view, setView] = useState<'day' | 'week'>('day');
  const [date, setDate] = useState(() => startOfDay(new Date()));
  const [q, setQ] = useState('');
  const [rq, setRq] = useState('');
  const [drag, setDrag] = useState<Drag>();
  const [edit, setEdit] = useState<Item>();
  const moved = useRef(false);

  const from = view === 'day' ? date : monday(date);
  const days = Array.from({ length: view === 'day' ? 1 : 7 }, (_, i) => addDays(from, i));
  const range = `${from.toISOString()}|${addDays(from, days.length).toISOString()}`;

  const res = useLoad(() => data.resources(), 'resources');
  const books = useLoad(() => data.bookings(from.toISOString(), addDays(from, days.length).toISOString()), range, true);
  const reqs = useLoad(() => data.requirements(), 'requirements', true);
  const jump = useLoad(() => (focusWorkOrder ? data.bookingDate(focusWorkOrder) : Promise.resolve(undefined)), focusWorkOrder ?? '-');
  const [jumped, setJumped] = useState<string>();
  if (jump.data && focusWorkOrder && jumped !== focusWorkOrder) { setJumped(focusWorkOrder); setView('day'); setDate(startOfDay(new Date(jump.data))); }

  const shownRes = res.data?.filter((r) => r.name.toLowerCase().includes(q.toLowerCase())) ?? [];
  const shownReqs = reqs.data?.filter((r) => `${r.name} ${r.account} ${r.city}`.toLowerCase().includes(rq.toLowerCase()))
    .sort((a, b) => Number(b.workOrder.id === focusWorkOrder) - Number(a.workOrder.id === focusWorkOrder));

  const save = async (item: Item, resourceId: string, start: Date, end: Date) => {
    const clash = books.data?.some((b) => b.resourceId === resourceId && b.id !== item.booking?.id && new Date(b.start) < end && new Date(b.end) > start);
    if (await run(() => (item.req ? data.book(item.req, resourceId, start, end) : data.moveBooking(item.booking, resourceId, start, end)))) {
      notify(`${item.req ? 'Eingeplant' : 'Verschoben'}: ${fmtDate(start)}, ${fmtTime(start)} bis ${fmtTime(end)} Uhr${clash ? '. Achtung, es gibt eine Überschneidung.' : ''}`);
      return true;
    }
    return false;
  };

  /** Rechnet die Zeigerposition in Ressource und Uhrzeit um. */
  const locate = (d: Drag, x: number, y: number): Drag['target'] => {
    const cell = document.elementsFromPoint(x, y).map((e) => e.closest<HTMLElement>('[data-cell]')).find(Boolean);
    if (d.mode === 'resize') {
      const own = document.querySelector<HTMLElement>(`[data-cell="${d.booking!.resourceId}"]`);
      if (!own) return undefined;
      const start = new Date(d.booking!.start);
      const end = new Date(Math.max(snap(timeAt(own, x).getTime()).getTime(), start.getTime() + BOARD.snapMinutes * MIN));
      return { resourceId: d.booking!.resourceId, start, end };
    }
    if (!cell) return undefined;
    const length = d.booking ? (Date.parse(d.booking.end) - Date.parse(d.booking.start)) / MIN : d.req.duration;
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
    return new Date(atHour(date, BOARD.startHour).getTime() + Math.min(Math.max((x - r.left) / r.width, 0), 1) * SPAN * MIN);
  };
  const snap = (t: number) => new Date(Math.round(t / (BOARD.snapMinutes * MIN)) * BOARD.snapMinutes * MIN);

  const begin = (e: RPointerEvent<HTMLElement>, item: Item, mode: 'move' | 'resize' = 'move') => {
    if (e.button !== 0 || busy) return;
    e.stopPropagation();
    moved.current = false;
    const track = e.currentTarget.closest<HTMLElement>('[data-cell]');
    const grab = item.booking && track && view === 'day' ? (timeAt(track, e.clientX).getTime() - Date.parse(item.booking.start)) / MIN : 0;
    setDrag({ ...item, mode, x: e.clientX, y: e.clientY, grab });
  };
  const dragging = !!drag;
  const live = useRef({ drag, locate, save });
  useEffect(() => { live.current = { drag, locate, save }; });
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
      const same = b && d.target && b.resourceId === d.target.resourceId && Date.parse(b.start) === d.target.start.getTime() && Date.parse(b.end) === d.target.end.getTime();
      if (wasDrag && d.target && !same) void live.current.save(d, d.target.resourceId, d.target.start, d.target.end);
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

  const step = view === 'day' ? 1 : 7;
  const title = view === 'day'
    ? date.toLocaleDateString('de-DE', { weekday: 'long', day: 'numeric', month: 'long', year: 'numeric' })
    : `${fmtDate(days[0])} bis ${fmtDate(days[6])}`;

  return (
    <section id="board" className={`band board${drag?.active ? ' is-dragging' : ''}`} aria-labelledby="board-h">
      <header className="band-head">
        <h2 id="board-h">Plantafel</h2>
        <div className="date-nav">
          <button className="icon-btn" onClick={() => setDate(addDays(date, -step))} aria-label="Zurück"><ChevronLeftRegular /></button>
          <button className="btn" onClick={() => setDate(startOfDay(new Date()))}>Heute</button>
          <button className="icon-btn" onClick={() => setDate(addDays(date, step))} aria-label="Weiter"><ChevronRightRegular /></button>
          <input type="date" aria-label="Datum wählen" value={`${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, '0')}-${String(date.getDate()).padStart(2, '0')}`} onChange={(e) => e.target.value && setDate(new Date(`${e.target.value}T00:00`))} />
          <strong>{title}</strong>
        </div>
        <div className="tabs push" role="tablist"><button role="tab" aria-selected={view === 'day'} onClick={() => setView('day')}>Tag</button><button role="tab" aria-selected={view === 'week'} onClick={() => setView('week')}>Woche</button></div>
        <button className="icon-btn" onClick={refresh} aria-label="Aktualisieren" title="Aktualisieren"><ArrowClockwiseRegular /></button>
      </header>

      <div className="board-body">
        <section className="req-pane" aria-label="Offene Bedarfe">
          <h3>Einzuplanen<span className="count">{reqs.data?.length ?? '–'}</span></h3>
          <div className="search"><SearchRegular /><input type="search" aria-label="Bedarfe durchsuchen" placeholder="Auftrag, Firma oder Ort" value={rq} onChange={(e) => setRq(e.target.value)} /></div>
          {reqs.error && <Failed text={reqs.error} retry={reqs.reload} />}
          {reqs.loading && <Loading rows={4} />}
          {shownReqs?.length === 0 && <Empty title="Nichts einzuplanen">{rq ? 'Kein Bedarf passt zur Suche.' : 'Neue Arbeitsaufträge erscheinen hier.'}</Empty>}
          <div className="req-list">{shownReqs?.map((r) => (
            <button key={r.id} className={`req${r.workOrder.id === focusWorkOrder ? ' focus' : ''}`} onPointerDown={(e) => begin(e, { req: r })} onClick={() => open({ req: r })}>
              <span className="line"><strong>{r.name}</strong><span>{fmtDuration(r.duration)}</span></span>
              <span>{r.account ?? 'Ohne Firma'}</span>
              <span className="muted">{[r.city, r.priority, r.from && `ab ${fmtDate(r.from)}`, r.to && `bis ${fmtDate(r.to)}`].filter(Boolean).join(' · ')}</span>
            </button>
          ))}</div>
          <p className="muted small-text">Auf die Tafel ziehen oder anklicken, um einen Termin zu wählen.</p>
        </section>

        <section className={`grid-pane ${view}`} aria-label="Plantafel">
          <div className="grid-head">
            <div className="res-cell"><input type="search" aria-label="Ressourcen filtern" placeholder="Ressource suchen" value={q} onChange={(e) => setQ(e.target.value)} /></div>
            {view === 'day'
              ? <div className="hours">{HOURS.map((h) => <span key={h}>{String(h).padStart(2, '0')}:00</span>)}</div>
              : days.map((d) => <button key={d.getTime()} className={`day-head${sameDay(d, new Date()) ? ' today' : ''}`} onClick={() => { setDate(d); setView('day'); }}>{d.toLocaleDateString('de-DE', { weekday: 'short', day: '2-digit', month: '2-digit' })}</button>)}
          </div>
          {(res.error || books.error) && <Failed text={(res.error ?? books.error)!} retry={() => { res.reload(); books.reload(); }} />}
          {res.loading && <Loading rows={8} />}
          {res.data && !shownRes.length && <Empty title="Keine Ressource gefunden" />}
          {shownRes.map((r) => view === 'day'
            ? <DayRow key={r.id} r={r} date={date} bookings={books.data?.filter((b) => b.resourceId === r.id) ?? []} drag={drag} begin={begin} open={open} focus={focusWorkOrder} />
            : <WeekRow key={r.id} r={r} days={days} bookings={books.data?.filter((b) => b.resourceId === r.id) ?? []} drag={drag} begin={begin} open={open} focus={focusWorkOrder} />)}
        </section>
      </div>

      {drag?.active && <div className="ghost" style={{ left: drag.x + 12, top: drag.y + 12 }}>
        <strong>{(drag.req ?? drag.booking)!.name}</strong>
        <span>{drag.target ? `${fmtTime(drag.target.start)} bis ${fmtTime(drag.target.end)} Uhr` : 'Auf eine Ressource ziehen'}</span>
      </div>}
      {edit && <BookingDialog key={edit.req?.id ?? edit.booking!.id} req={edit.req} booking={edit.booking} date={date} resources={res.data ?? []} onClose={() => setEdit(undefined)}
        onSave={async (resourceId, s, e) => { if (await save(edit, resourceId, s, e)) setEdit(undefined); }} onStatus={() => { setEdit(undefined); }} />}
    </section>
  );
}

interface RowProps {
  r: Resource; bookings: Booking[]; drag?: Drag; focus?: string;
  begin: (e: RPointerEvent<HTMLElement>, item: Item, mode?: 'move' | 'resize') => void; open: (item: Item) => void;
}
const ResCell = ({ r, count }: { r: Resource; count: number }) => <div className="res-cell"><i style={{ background: r.color }} /><span><strong>{r.name}</strong><small>{[r.kind, count ? `${count} ${count === 1 ? 'Buchung' : 'Buchungen'}` : 'frei'].filter(Boolean).join(' · ')}</small></span></div>;
const phaseClass = (b: Booking) => (b.phase === PHASE.completed ? 'done' : b.phase === PHASE.scheduled ? 'planned' : 'running');
/** Begonnene und abgeschlossene Einsätze lassen sich nicht versehentlich verschieben. */
const movable = (b: Booking) => b.phase === PHASE.scheduled;

function DayRow({ r, date, bookings, drag, begin, open, focus }: RowProps & { date: Date }) {
  const zero = atHour(date, BOARD.startHour).getTime();
  const pos = (t: number) => Math.min(Math.max((t - zero) / MIN / SPAN, 0), 1) * 100;
  // Überschneidungen in eigene Spuren legen
  const lanes: number[] = [];
  const placed = [...bookings].sort((a, b) => a.start.localeCompare(b.start)).map((b) => {
    const start = Date.parse(b.start), end = Date.parse(b.end);
    let lane = lanes.findIndex((t) => t <= start);
    if (lane < 0) lane = lanes.push(0) - 1;
    lanes[lane] = end;
    const left = pos(start);
    return { b, lane, left, width: pos(end) - left };
  });
  const n = Math.max(lanes.length, 1);
  const target = drag?.target?.resourceId === r.id ? drag.target : undefined;
  const now = new Date();
  return (
    <div className="grid-row">
      <ResCell r={r} count={bookings.length} />
      <div className={`day-track${target ? ' over' : ''}`} data-cell={r.id} style={{ height: 10 + n * 46, '--hours': HOURS.length } as CSSProperties}>
        {sameDay(date, now) && now.getHours() >= BOARD.startHour && now.getHours() < BOARD.endHour && <span className="now" style={{ left: `${pos(now.getTime())}%` }} />}
        {placed.map(({ b, lane, left, width }) => (
          <button key={b.id} className={`booking ${phaseClass(b)}${drag?.booking?.id === b.id ? ' moving' : ''}${focus && b.workOrder?.id === focus ? ' focus' : ''}`}
            style={{ left: `${left}%`, width: `max(${width}%, 22px)`, top: 5 + lane * 46, borderLeftColor: r.color }}
            title={`${b.name}, ${fmtTime(b.start)} bis ${fmtTime(b.end)} Uhr, ${b.statusName ?? ''}\n${[b.account, b.city].filter(Boolean).join(', ')}`}
            onPointerDown={movable(b) ? (e) => begin(e, { booking: b }) : undefined} onClick={() => open({ booking: b })}>
            <strong>{b.name}</strong><span>{b.account ?? b.statusName}</span>
            {movable(b) && <i className="resize" onPointerDown={(e) => begin(e, { booking: b }, 'resize')} />}
          </button>
        ))}
        {target && <span className="drop" style={{ left: `${pos(target.start.getTime())}%`, width: `${pos(target.end.getTime()) - pos(target.start.getTime())}%` }}>{fmtTime(target.start)}</span>}
      </div>
    </div>
  );
}

function WeekRow({ r, days, bookings, drag, begin, open, focus }: RowProps & { days: Date[] }) {
  return (
    <div className="grid-row">
      <ResCell r={r} count={bookings.length} />
      {days.map((d) => {
        const next = addDays(d, 1);
        const over = drag?.target?.resourceId === r.id && sameDay(drag.target.start, d);
        return (
          <div key={d.getTime()} className={`week-cell${over ? ' over' : ''}${d.getDay() % 6 === 0 ? ' weekend' : ''}`} data-cell={r.id} data-day={d.getTime()}>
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
