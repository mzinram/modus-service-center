import { createContext, useContext, useEffect, useRef, useState, type CSSProperties, type PointerEvent as RPointerEvent, type ReactNode } from 'react';
import {
  ArrowClockwiseRegular, EditRegular, PeopleAddRegular, PeopleTeamRegular, ChevronLeftRegular, ChevronRightRegular, MapRegular, PanelLeftContractRegular, PanelLeftExpandRegular, PersonSupportRegular, SearchRegular, WrenchRegular, ZoomInRegular, ZoomOutRegular,
} from '@fluentui/react-icons';
import { errorText, useAction, useApp, useLoad } from '../app-context';
import { BOARD, PHASE } from '../config';
import { fmtDate, fmtDuration, fmtTime } from '../format';
import { ProjectBoard, type ProjectMode } from '../board/ProjectBoard';
import { ProjectDialog, TaskDialog, TaskForm } from '../board/ProjectDialogs';
import { behind, before, ends, shift, tooEarly, workdays, type ShiftPlan } from '../board/depend';
import { ShiftDialog } from '../board/ShiftDialog';
import { BatchDialog } from '../board/BatchDialog';
import { TeamDialog } from '../board/TeamDialog';
import { KindIcon } from '../board/KindIcon';
import { addDays, atHour, chain, crewText, dayTeams, itemId, kindOf, spanText, type Kind, isoDay, MIN, monday, movable, sameDay, spanOf, startOfDay, itemTitle } from '../board/plan';
import { usePan } from '../board/usePan';
import { TourPlanner, type Draft } from '../board/TourPlanner';
import { TourWeek } from '../board/TourWeek';
import type { Absence, Booking, DayTeam, Project, ProjectTask, Requirement, Resource } from '../types';
import { Empty, Failed, Loading } from '../ui';
import { BookingDialog } from '../components/BookingDialog';

/** Sichtbare Stunden der Tagesansicht, von bis */
type Hours = readonly [number, number];
const WORKDAY: Hours = [BOARD.startHour, BOARD.endHour];
const FULLDAY: Hours = [0, 24];
type View = 'day' | 'week' | 'projects' | 'map' | 'tours';
/** „Projekte“ ist eine eigene Ansicht vom Start aus und kein Reiter der Plantafel */
const VIEWS: [View, string][] = [['day', 'Tag'], ['week', 'Woche'], ['map', 'Karte'], ['tours', 'Touren']];
const KINDS: [Kind | 'all', string, ReactNode][] = [['all', 'Beides', null], ['order', 'Arbeitsaufträge', <WrenchRegular className="kind-icon order" />], ['service', 'Serviceaktivitäten', <PersonSupportRegular className="kind-icon service" />]];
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

/** Zeiträume der Projektansicht in Monaten */
const MONTHS = [1, 3, 6, 12];
/** Projekte für Farbe und Namen an den Terminen */
const Projects = createContext<Project[]>([]);

export function Board({ focus, day, byProject = false }: { focus?: string; day?: string; /** nur die Projekte zeigen */ byProject?: boolean }) {
  const { data, go, notify, refresh } = useApp();
  const { busy, run } = useAction();
  const [view, setView] = useState<View>(byProject ? 'projects' : 'day');
  const [months, setMonths] = useState(3);
  const [mode, setMode] = useState<ProjectMode>('projects');
  const [projectEdit, setProjectEdit] = useState<{ project?: Project }>();
  const [taskNew, setTaskNew] = useState<Project>();
  const [taskOpen, setTaskOpen] = useState<{ id: string; plan?: boolean }>();
  // Verschieben im Projekt, das noch bestätigt werden muss
  const [shifting, setShifting] = useState<{ plan: ShiftPlan; tasks: ProjectTask[] }>();
  const [date, setDate] = useState(() => startOfDay(day ? new Date(day) : new Date()));
  // Von Hand verschobene Zeitachse: erster Tag und Zahl der Tage, Stunden am Tag, und beim Schieben der angebrochene Tag
  const [origin, setOrigin] = useState<{ from: Date; count: number }>();
  const [slide, setSlide] = useState(0);
  const [part, setPart] = useState(0);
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
  const [kind, setKind] = useState<Kind | 'all'>('all');
  // Wer gezielt zu einem Auftrag oder einer Serviceaktivität kommt, soll sie auch sehen
  const [seen, setSeen] = useState(focus);
  if (seen !== focus) { setSeen(focus); setKind('all'); }
  const [picked, setPicked] = useState<string[]>([]);
  const [batch, setBatch] = useState(false);
  const [teamEdit, setTeamEdit] = useState<{ team?: DayTeam; day?: Date; preset: string[] }>();
  const moved = useRef(false);

  const unslide = () => { setOrigin(undefined); setSlide(0); setPart(0); };
  const goTo = (d: Date) => { setDate(startOfDay(d)); unslide(); };
  const switchTo = (v: View) => { setView(v); unslide(); };
  const single = view === 'day' || view === 'map';
  const from = single ? date : origin?.from ?? (byProject ? new Date(date.getFullYear(), date.getMonth(), 1) : monday(date));
  const count = single ? 1 : origin?.count ?? (byProject ? Math.round((new Date(from.getFullYear(), from.getMonth() + months, 1).getTime() - from.getTime()) / 86400_000) : 7);
  const days = Array.from({ length: count }, (_, i) => addDays(from, i));
  // Beim Schieben ragt rechts ein weiterer Tag herein
  const cols = part ? [...days, addDays(from, count)] : days;
  const span: Hours = [hours[0] + slide, hours[1] + slide];
  const seenFrom = view === 'day' ? Math.min(from.getTime(), atHour(date, span[0]).getTime()) : from.getTime();
  const seenTo = view === 'day' ? Math.max(addDays(from, 1).getTime(), atHour(date, span[1]).getTime()) : addDays(from, cols.length).getTime();

  // Die Nachbarzeiträume gleich mitladen, damit beim Schieben keine leeren Flächen erscheinen
  const [loadFrom, loadTo] = (byProject ? [new Date(from.getFullYear(), from.getMonth() - 1, 1), new Date(from.getFullYear(), from.getMonth() + months + 2, 1)] : [addDays(monday(from), -7), addDays(monday(from), 21)]).map((d) => d.toISOString());
  const range = `${loadFrom}|${loadTo}`;
  /** Der vorige Stand gilt weiter, wenn er den Ausschnitt abdeckt */
  const whole = <T,>(l: { data?: T[]; stale?: { key: string; data?: T[] } }) => {
    if (l.data || !l.stale?.data) return l.data;
    const [a, b] = l.stale.key.split('|').map((x) => Date.parse(x));
    return a <= seenFrom && b >= seenTo ? l.stale.data : undefined;
  };
  const inView = (x: { start: string; end: string }) => Date.parse(x.start) < seenTo && Date.parse(x.end) > seenFrom;

  const res = useLoad(() => data.resources(), 'resources');
  const bookLoad = useLoad(() => data.bookings(loadFrom, loadTo), range, true), offLoad = useLoad(() => data.absences(loadFrom, loadTo), range), groupLoad = useLoad(() => data.memberships(loadFrom, loadTo), range, true);
  const allBooks = whole(bookLoad), allOff = whole(offLoad);
  const books = { ...bookLoad, data: allBooks?.filter(inView) }, off = { data: allOff?.filter(inView) }, groups = { ...groupLoad, data: whole(groupLoad) };

  const grip = useRef({ date, from, count, slide, origin });
  const { attach, active: sliding } = usePan({
    units: view === 'day' ? hours[1] - hours[0] : count,
    start: () => { grip.current = { date, from, count, slide, origin }; },
    move: (u) => slideTo(u),
    stop: (u) => { slideTo(u); if (!u) { setDate(grip.current.date); setOrigin(grip.current.origin); } },
  });
  const slideTo = (u: number) => {
    const g = grip.current;
    if (view === 'day') {
      // Es gilt der Tag, der in der Mitte liegt
      const h = g.slide + u, over = Math.floor((h + (hours[0] + hours[1]) / 2) / 24);
      setDate(addDays(g.date, over)); setSlide(h - over * 24);
      return;
    }
    const n = Math.floor(u);
    setOrigin({ from: addDays(g.from, n), count: g.count }); setDate(addDays(byProject ? g.from : g.date, n)); setPart(u - n);
  };

  const reqs = useLoad(() => data.requirements(), 'requirements', true);
  const projects = useLoad(() => data.projects(), 'projects', true);
  const tasks = useLoad(() => (byProject ? data.projectTasks() : Promise.resolve(undefined)), `tasks-${byProject}`, true);
  const jump = useLoad(() => (focus && !day ? data.bookingDate(focus) : Promise.resolve(undefined)), focus ?? '-');
  const [jumped, setJumped] = useState<string>();
  if (jump.data && focus && jumped !== focus) { setJumped(focus); switchTo('day'); setDate(startOfDay(new Date(jump.data))); }

  const projectOf = (x: Pick<Booking, 'project'>) => projects.data?.find((p) => p.id === x.project?.id);
  const hasBooking = (r: Resource) => !!books.data?.some((b) => b.resourceId === r.id);
  // Der gesuchte Auftrag bleibt sichtbar, auch wenn der Filter seine Ressource ausblendet
  const isFocus = (r: Resource) => !!focus && !!books.data?.some((b) => b.resourceId === r.id && itemId(b) === focus);
  const kinds = [...new Set(res.data?.filter((r) => !r.person).map((r) => r.kind).filter((k): k is string => !!k))];
  const shownRes = res.data?.filter((r) => r.name.toLowerCase().includes(q.toLowerCase()) && (!show || isFocus(r) || (show === 'person' ? r.person && !r.external : show === 'people' ? r.person : show === 'external' ? r.external : show === 'booked' ? hasBooking(r) : show === 'free' ? !hasBooking(r) : r.kind === show))) ?? [];
  const openReqs = reqs.data?.filter((r) => kind === 'all' || kindOf(r) === kind);
  const shownReqs = openReqs?.filter((r) => `${r.name} ${r.title ?? ''} ${r.account} ${r.city} ${r.project ? `${r.project.task} ${projectOf(r)?.name}` : ''}`.toLowerCase().includes(rq.toLowerCase()))
    .sort((a, b) => Number(itemId(b) === focus) - Number(itemId(a) === focus) || SORTS[sort][1](a, b));

  const teamsOn = (d: Date) => dayTeams(groups.data ?? [], d);
  const teams = teamsOn(date);
  const batchReqs = picked.flatMap((id) => openReqs?.find((r) => r.id === id) ?? []);
  // Teams stehen oben, in der Tagesansicht mit ihren Mitgliedern. In der Woche kann die Besetzung je Tag wechseln.
  const found = (t: DayTeam) => `${t.name} ${crewText(t)}`.toLowerCase().includes(q.toLowerCase());
  const showTeams = !show || show === 'person' || show === 'people';
  const teamRows = view === 'day' && showTeams ? teams.filter(found) : [];
  const weekTeams = view === 'week' && showTeams ? cols.map(teamsOn) : [];
  const weekRows = [...new Map(weekTeams.flat().filter(found).map((t) => [t.id, t])).keys()].map((id) => weekTeams.map((day) => day.find((t) => t.id === id)));
  const inTeam = new Set([...teamRows.flatMap((t) => [t.id, ...t.members.map((m) => m.person.id)]), ...weekRows.map((w) => w.find(Boolean)!.id)]);
  const rows = shownRes.filter((r) => !inTeam.has(r.id));
  const peopleOf = (id: string, d = date) => teamsOn(d).find((t) => t.id === id)?.members.map((m) => m.person.id) ?? [id];
  /** Gemeinsame Termine eines Teams, jeder nur einmal */
  const jointOf = (people: string[]) => books.data?.filter((b) => b.mates?.length && people.includes(b.resourceId) && b.mates.every((m) => people.includes(m.resourceId)) && !b.mates.some((m) => people.indexOf(m.resourceId) < people.indexOf(b.resourceId))) ?? [];

  const plan = (who: string, start: Date, list = batchReqs) => {
    const people = peopleOf(who, start);
    return chain(list, start, people, res.data?.find((r) => r.id === people[0])?.home, allBooks ?? [], allOff ?? []);
  };
  /** Plant mehrere Aufträge nacheinander ein. */
  const saveBatch = async (list: Requirement[], who: string, start: Date) => {
    const legs = plan(who, start, list), end = legs[legs.length - 1].end;
    if (end > atHour(start, view === 'day' ? hours[1] : BOARD.endHour)) { notify(`Die ${legs.length} Aufträge passen nicht mehr in den Tag, sie würden bis ${sameDay(end, start) ? '' : `${fmtDate(end)}, `}${fmtTime(end)} Uhr dauern.`, 'error'); return false; }
    let done = 0;
    const team = teamsOn(start).find((t) => t.id === who);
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
    const team = teamsOn(start).find((t) => t.id === cell), mates = item.booking?.mates;
    let people = peopleOf(cell, start), resourceId = cell, apart = false;
    if (mates?.length) {
      const own = [item.booking!.resourceId, ...mates.map((m) => m.resourceId)];
      const all = (t: DayTeam) => own.every((id) => t.members.some((m) => m.person.id === id));
      if (team && !all(team)) { notify(`${team.name} ist am ${fmtDate(start)} anders besetzt. Der Termin gehört zu ${[item.booking!.resourceId, ...mates.map((m) => m.resourceId)].map((id) => res.data?.find((r) => r.id === id)?.name ?? '–').join(', ')}.`, 'error'); return false; }
      apart = teamsOn(new Date(item.booking!.start)).some(all) && start < addDays(from, days.length) && !teamsOn(start).some(all);
      // Innerhalb des Teams ändert Ziehen nur die Zeit
      if (own.includes(cell) || team) resourceId = item.booking!.resourceId;
      people = own;
    } else if (team && item.booking) { notify('Der Termin gehört zu einer einzelnen Person. Storniere ihn und plane den Auftrag dann für das Team ein.', 'error'); return false; }
    const ownIds = [item.booking?.id, ...(mates?.map((m) => m.id) ?? [])];
    const away = allOff?.some((a) => people.includes(a.resourceId) && new Date(a.start) < end && new Date(a.end) > start);
    const clash = allBooks?.some((b) => people.includes(b.resourceId) && !ownIds.includes(b.id) && new Date(b.start) < end && new Date(b.end) > start);
    if (await run(() => (item.req ? data.book(item.req, team ?? resourceId, start, end, travel) : data.moveBooking(item.booking, resourceId, start, end, travel)))) {
      notify(`${item.req ? 'Eingeplant' : 'Verschoben'}: ${fmtDate(start)}, ${fmtTime(start)} bis ${fmtTime(end)} Uhr${clash ? '. Achtung, es gibt eine Überschneidung.' : away ? '. Achtung, die Ressource ist dann abwesend.' : apart ? '. Achtung, die Personen sind an diesem Tag kein Team.' : ''}`);
      if ((item.req ?? item.booking).project) void checkOrder(item, start, end);
      return true;
    }
    return false;
  };

  /** Prüft nach dem Ziehen eines einzelnen Termins, ob Vorgänger und Nachfolger noch passen */
  const checkOrder = async (item: Item, start: Date, end: Date) => {
    const id = itemId((item.req ?? item.booking)!);
    let all: ProjectTask[];
    try { all = await data.projectTasks(); } catch { return; }
    const t = all.find((x) => x.id === id);
    if (!t) return;
    const early = before(all, t).find((p) => tooEarly(p.task, t));
    if (early) { notify(`Achtung, ${early.task.title} muss vorher fertig sein und endet erst am ${fmtDate(new Date(ends(early.task.bookings)!))}, ${fmtTime(new Date(ends(early.task.bookings)!).toISOString())} Uhr.`, 'error'); }
    if (!behind(all, t).length) return;
    // Verlegt der Termin das Ende der Tätigkeit, ziehen die Nachfolger um dieselben Arbeitstage mit
    const own = item.booking, own2 = own && [own.id, ...(own.mates?.map((m) => m.id) ?? [])];
    const old = own2 && ends(t.bookings.map((b) => (own2.includes(b.id) ? own : b))), now = ends(t.bookings);
    const plan = shift(all, projects.data ?? [], t.id, old != null && now != null && (end.getTime() === now || start < new Date(old)) ? workdays(new Date(old), new Date(now), t.bookings) : 0, true);
    if (plan.moves.length) setShifting({ plan, tasks: all });
  };
  const propose = (plan: ShiftPlan) => {
    setTaskOpen(undefined);
    if (plan.moves.length) setShifting({ plan, tasks: tasks.data ?? [] });
    else if (plan.held) notify(`${plan.root.title} kann nicht früher beginnen, ${plan.held.title} endet erst am ${fmtDate(new Date(ends(plan.held.bookings)!))}.`, 'error');
    else notify('Das ändert keinen Termin.');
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
    return new Date(atHour(date, span[0]).getTime() + Math.min(Math.max((x - r.left) / r.width, 0), 1) * (span[1] - span[0]) * 60 * MIN);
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

  const planTour = (resourceId: string | undefined, id?: string, day?: Date) => { setDriver(resourceId); setTourId(id); if (id) setDraft({ ctx: '' }); if (day) setDate(startOfDay(day)); switchTo('map'); };
  const turn = (dir: number) => {
    if (single) goTo(addDays(date, dir));
    // Nach dem Schieben führt Zurück erst an den Anfang des angebrochenen Monats
    else if (byProject) goTo(new Date(from.getFullYear(), from.getMonth() + (dir < 0 && from.getDate() > 1 ? 0 : dir * (months > 3 ? 3 : 1)), 1));
    else { setDate(addDays(date, dir * 7)); if (origin) setOrigin({ ...origin, from: addDays(origin.from, dir * 7) }); }
  };
  const task = byProject ? tasks.data?.find((t) => t.id === taskOpen?.id) : undefined, taskProject = projects.data?.find((p) => p.id === task?.projectId);
  const openDay = (day: Date, item?: string) => { setTaskOpen(undefined); go({ to: 'board', itemId: item, day: day.toISOString() }); };
  const monthText = (d: Date) => d.toLocaleDateString('de-DE', { month: 'long', year: 'numeric' });
  const title = single
    ? date.toLocaleDateString('de-DE', { weekday: 'short', day: 'numeric', month: 'long', year: 'numeric' })
    : byProject ? (monthText(from) === monthText(days[days.length - 1]) ? monthText(from) : `${monthText(from)} bis ${monthText(days[days.length - 1])}`) : `${fmtDate(days[0])} bis ${fmtDate(days[days.length - 1])}`;

  return (<Projects.Provider value={projects.data ?? []}>
    <section id={byProject ? 'projects' : 'board'} className={`band board${drag?.active ? ' is-dragging' : ''}`} aria-labelledby={byProject ? 'projects-h' : 'board-h'}>
      <header className="band-head">
        <h2 id={byProject ? 'projects-h' : 'board-h'}>{byProject ? 'Projekte' : 'Plantafel'}</h2>
        <div className="date-nav">
          <button className="icon-btn" onClick={() => turn(-1)} aria-label="Zurück"><ChevronLeftRegular /></button>
          <button className="btn" onClick={() => goTo(new Date())}>Heute</button>
          <button className="icon-btn" onClick={() => turn(1)} aria-label="Weiter"><ChevronRightRegular /></button>
          <input type="date" aria-label="Datum wählen" value={isoDay(date)} onChange={(e) => e.target.value && goTo(new Date(`${e.target.value}T00:00`))} />
          <strong>{title}</strong>
        </div>
        {!byProject && <div className="tabs push" role="tablist">{VIEWS.map(([v, name]) => <button key={v} role="tab" aria-selected={view === v} onClick={() => switchTo(v)}>{name}</button>)}</div>}
        <button className={`icon-btn${byProject ? ' push' : ''}`} onClick={refresh} aria-label="Aktualisieren" title="Aktualisieren"><ArrowClockwiseRegular /></button>
        {view !== 'tours' && <div className="board-tools">
          {byProject ? <>
            <div className="tabs kind-switch" role="group" aria-label="Projekte ordnen">{([['projects', 'Nach Projekt'], ['people', 'Nach Person']] as const).map(([m, name]) => <button key={m} aria-pressed={mode === m} onClick={() => setMode(m)}>{name}</button>)}</div>
            <div className="tabs kind-switch push" role="group" aria-label="Zeitraum">{MONTHS.map((m) => <button key={m} aria-pressed={months === m} onClick={() => { setMonths(m); unslide(); }}>{m === 1 ? '1 Monat' : `${m} Monate`}</button>)}</div>
          </> : <div className="tabs kind-switch" role="group" aria-label="Was die Plantafel zeigt">{KINDS.map(([k, name, icon]) => <button key={k} aria-pressed={kind === k} onClick={() => setKind(k)}>{icon}{name}</button>)}</div>}
          {(view === 'day' || view === 'week' || (byProject && mode === 'people')) && <select className={byProject ? undefined : 'push'} aria-label="Ressourcen anzeigen" value={show} onChange={(e) => setShow(e.target.value)}><option value="person">Nur Benutzer</option><option value="people">Interne und externe Personen</option><option value="external">Nur Externe</option><option value="">Alle Ressourcen</option><option value="booked">Mit Buchungen</option><option value="free">Ohne Buchungen</option>{kinds.map((k) => <option key={k} value={k}>Nur {k}</option>)}</select>}
          {view === 'day' && <>
            <label className="check"><input type="checkbox" checked={hours === FULLDAY} onChange={(e) => { setHours(e.target.checked ? FULLDAY : WORKDAY); setSlide(0); }} />24 Std.</label>
            <button className="icon-btn" disabled={zoom <= 1} onClick={() => setZoom(zoom - 0.5)} aria-label="Zeitachse verkleinern"><ZoomOutRegular /></button>
            <button className="icon-btn" disabled={zoom >= 4} onClick={() => setZoom(zoom + 0.5)} aria-label="Zeitachse vergrößern"><ZoomInRegular /></button></>}
        </div>}
      </header>

      {view === 'map' && <TourPlanner date={date} resources={res.data ?? []} bookings={books.data} reqs={openReqs} absences={off.data ?? []} error={res.error ?? books.error ?? reqs.error} retry={() => { res.reload(); books.reload(); reqs.reload(); }}
        resourceId={driver} onResource={setDriver} tourId={tourId} onTour={setTourId} draft={draft} setDraft={setDraft} openItem={setEdit} focus={focus} />}
      {byProject && <ProjectBoard attach={attach} sliding={sliding} part={part} days={count} from={from} to={addDays(from, cols.length)} months={months} mode={mode} projects={projects.data} tasks={tasks.data} bookings={books.data} absences={off.data ?? []} resources={mode === 'people' ? shownRes : res.data ?? []}
        error={projects.error ?? tasks.error ?? books.error ?? res.error} retry={() => { projects.reload(); tasks.reload(); books.reload(); res.reload(); }}
        onProject={(project) => setProjectEdit({ project })} onNewTask={setTaskNew} onTask={(t, plan) => setTaskOpen({ id: t.id, plan })} onDay={openDay} onMonth={goTo} pending={shifting?.plan} onShift={propose} />}
      {shifting && <ShiftDialog plan={shifting.plan} tasks={shifting.tasks} projects={projects.data ?? []} onClose={() => setShifting(undefined)} />}
      {projectEdit && <ProjectDialog project={projectEdit.project} tasks={tasks.data?.filter((t) => t.projectId === projectEdit.project?.id) ?? []} onClose={() => setProjectEdit(undefined)} />}
      {taskNew && <TaskForm project={taskNew} tasks={tasks.data?.filter((t) => t.projectId === taskNew.id) ?? []} onClose={() => setTaskNew(undefined)} onCreated={(id, plan) => { setTaskNew(undefined); if (plan) setTaskOpen({ id, plan }); }} />}
      {task && taskProject && <TaskDialog key={task.id} project={taskProject} task={task} tasks={tasks.data ?? []} onShift={propose} plan={taskOpen?.plan} resources={res.data ?? []} onClose={() => setTaskOpen(undefined)} onDay={openDay} />}
      {view === 'tours' && <TourWeek days={days} onOpen={(t) => planTour(t.resource?.id, t.id, new Date(`${t.date}T00:00`))} onPlan={(d) => planTour(undefined, undefined, d)} />}
      {(view === 'day' || view === 'week') && <div className={`board-body${pane ? '' : ' no-pane'}`}>
        {!pane && <button className="pane-open" onClick={() => setPane(true)} aria-label="Einzuplanende Aufträge einblenden"><PanelLeftExpandRegular /><span>Einzuplanen {openReqs?.length ?? ''}</span></button>}
        {pane && <section className="req-pane" aria-label="Offene Bedarfe">
          <h3>Einzuplanen<span className="count">{openReqs?.length ?? '–'}</span><button className="icon-btn small push" onClick={() => setPane(false)} aria-label="Einzuplanende Aufträge ausblenden" title="Ausblenden"><PanelLeftContractRegular /></button></h3>
          <div className="search"><SearchRegular /><input type="search" aria-label="Bedarfe durchsuchen" placeholder="Auftrag, Firma oder Ort" value={rq} onChange={(e) => setRq(e.target.value)} /></div>
          <select aria-label="Bedarfe sortieren" value={sort} onChange={(e) => setSort(e.target.value)}>{Object.entries(SORTS).map(([k, [name]]) => <option key={k} value={k}>{name}</option>)}</select>
          {reqs.error && <Failed text={reqs.error} retry={reqs.reload} />}
          {reqs.loading && <Loading rows={4} />}
          {shownReqs?.length === 0 && <Empty title="Nichts einzuplanen">{rq ? 'Kein Bedarf passt zur Suche.' : kind === 'service' ? 'Serviceaktivitäten legst du im Ticket an.' : 'Neue Arbeitsaufträge erscheinen hier.'}</Empty>}
          <div className="req-list">{shownReqs?.map((r) => (
            <div key={r.id} className={`req-item${picked.includes(r.id) ? ' picked' : ''}`}><button className={`req kind-${kindOf(r)}${itemId(r) === focus ? ' focus' : ''}`} onPointerDown={(e) => begin(e, { req: r })} onClick={() => open({ req: r })}>
              <span className="line"><strong><KindIcon item={r} />{itemTitle(r)}</strong>{!r.service && <span>{fmtDuration(r.duration)}</span>}</span>
              {projectOf(r) && <span className="pj-tag"><i style={{ background: projectOf(r)!.color }} />{projectOf(r)!.name}</span>}
              <span>{r.account ?? 'Ohne Firma'}</span>
              <span className="muted">{[r.service ? fmtDuration(r.duration) : itemTitle(r) !== r.name && r.name, r.city, r.priority, r.from && `ab ${fmtDate(r.from)}`, r.to && `bis ${fmtDate(r.to)}`].filter(Boolean).join(' · ')}</span>
            </button><input type="checkbox" aria-label={`${r.name}${itemTitle(r) === r.name ? '' : `, ${itemTitle(r)}`} auswählen`} title="Für gemeinsames Einplanen auswählen" checked={picked.includes(r.id)} onChange={(e) => setPicked(e.target.checked ? [...picked, r.id] : picked.filter((x) => x !== r.id))} /></div>
          ))}</div>
          {batchReqs.length > 0 && <div className="batch"><strong>{batchReqs.length} ausgewählt, {fmtDuration(batchReqs.reduce((sum, r) => sum + r.duration, 0))}</strong><button className="link" onClick={() => setPicked([])}>Aufheben</button><button className="btn primary" disabled={!books.data || !res.data} onClick={() => setBatch(true)}>Einplanen</button></div>}
          <p className="muted small-text">Auf die Tafel ziehen oder anklicken. Angehakte Aufträge lassen sich zusammen einplanen.</p>
        </section>}

        <section ref={attach} className={`grid-pane ${view}${kind === 'all' ? '' : ` only-${kind}`}${sliding ? ' sliding' : ''}${part ? ' between' : ''}`} aria-label="Plantafel" style={{ '--part': part, '--wide': view === 'day' ? `${(hours[1] - hours[0]) * 55 * zoom}px` : '770px' } as CSSProperties}>
          <div className="grid-head">
            <div className="res-cell"><input type="search" aria-label="Ressourcen filtern" placeholder="Suchen" value={q} onChange={(e) => setQ(e.target.value)} />
              <button className="btn small" disabled={!res.data || !groups.data} aria-label="Team bilden" title={groups.error ?? 'Team für einen Tag oder Zeitraum bilden'} onClick={() => setTeamEdit({ preset: [] })}><PeopleAddRegular />Team</button></div>
            {view === 'day'
              ? <HourScale date={date} hours={span} />
              : cols.map((d) => <button key={d.getTime()} className={`day-head${sameDay(d, new Date()) ? ' today' : ''}`} onClick={() => { goTo(d); setView('day'); }}>{d.toLocaleDateString('de-DE', { weekday: 'short', day: '2-digit', month: '2-digit' })}</button>)}
          </div>
          {(res.error || books.error) && <Failed text={(res.error ?? books.error)!} retry={() => { res.reload(); books.reload(); }} />}
          {res.loading && <Loading rows={8} />}
          {groups.error && <Failed text={`Teams konnten nicht geladen werden. ${groups.error}`} retry={groups.reload} />}
          {res.data && !rows.length && !teamRows.length && !weekRows.length && <Empty title="Keine Ressource gefunden">{show === 'external' ? 'Externe legst du in Field Service als Ressource vom Typ Kontakt oder Firma an und zeigst sie auf der Plantafel an.' : undefined}</Empty>}
          {teamRows.map((t) => {
            const people = peopleOf(t.id), lead = res.data?.find((r) => r.id === people[0]);
            return <div key={t.id} className="team-block" role="group" aria-label={t.name}>
              <DayRow r={{ id: t.id, name: t.name, color: lead?.color ?? '#5e7198' }} date={date} hours={span} off={[]} bookings={jointOf(people)} drag={drag} begin={begin} open={open} focus={focus}
                head={<div className="res-cell team" onDragOver={(e) => !t.fixed && e.preventDefault()} onDrop={(e) => { e.preventDefault(); const id = e.dataTransfer.getData('text/plain'); if (!t.fixed && res.data?.some((r) => r.id === id)) setTeamEdit({ team: t, preset: [id] }); }}>
                  <PeopleTeamRegular /><span><strong>{t.name}</strong><small title={crewText(t)}>{crewText(t)}</small>{!t.fixed && addDays(new Date(t.start), 1) < new Date(t.end) && <small title={spanText(new Date(t.start), new Date(t.end))}>bis {fmtDate(addDays(new Date(t.end), -1))}</small>}</span><button className="icon-btn small" onClick={() => setTeamEdit({ team: t, preset: [] })} aria-label={`${t.name} bearbeiten`} title="Team bearbeiten"><EditRegular /></button></div>} />
              {people.flatMap((id) => res.data?.find((r) => r.id === id) ?? []).map((r) => <DayRow key={r.id} r={r} date={date} hours={span} off={off.data?.filter((a) => a.resourceId === r.id) ?? []} onTour={() => planTour(r.id)} bookings={books.data?.filter((b) => b.resourceId === r.id) ?? []} drag={drag} begin={begin} open={open} focus={focus} />)}
            </div>; })}
          {weekRows.map((w) => <TeamWeekRow key={w.find(Boolean)!.id} week={w} days={cols} color={res.data?.find((r) => r.id === w.find(Boolean)!.members[0].person.id)?.color} bookingsOf={(t) => jointOf(t.members.map((m) => m.person.id))} onEdit={(team, day) => setTeamEdit({ team, day, preset: [] })} drag={drag} begin={begin} open={open} focus={focus} />)}
          {rows.map((r) => view === 'day'
            ? <DayRow key={r.id} r={r} onJoin={r.person && groups.data ? (id) => setTeamEdit({ preset: [r.id, id] }) : undefined} date={date} hours={span} off={off.data?.filter((a) => a.resourceId === r.id) ?? []} onTour={() => planTour(r.id)} bookings={books.data?.filter((b) => b.resourceId === r.id) ?? []} drag={drag} begin={begin} open={open} focus={focus} />
            : <WeekRow key={r.id} r={r} days={cols} onJoin={r.person && groups.data ? (id) => setTeamEdit({ preset: [r.id, id] }) : undefined} teamOn={(d) => teamsOn(d).find((t) => t.members.some((m) => m.person.id === r.id))?.name} off={off.data?.filter((a) => a.resourceId === r.id) ?? []} bookings={books.data?.filter((b) => b.resourceId === r.id) ?? []} drag={drag} begin={begin} open={open} focus={focus} />)}
        </section>
      </div>}

      {drag?.active && <div className="ghost" style={{ left: drag.x + 12, top: drag.y + 12 }}>
        <strong>{drag.batch ? `${drag.batch.length} Aufträge` : itemTitle((drag.req ?? drag.booking)!)}</strong>
        <span>{drag.target ? drag.batch ? `ab ${fmtTime(drag.target.start)} Uhr nacheinander` : `${fmtTime(drag.target.start)} bis ${fmtTime(drag.target.end)} Uhr` : 'Auf eine Ressource ziehen'}</span>
      </div>}
      {batch && batchReqs.length > 0 && <BatchDialog date={date} reqs={batchReqs} resources={res.data ?? []} teams={teams} plan={plan} onSave={(who, start) => saveBatch(batchReqs, who, start)} onClose={() => setBatch(false)} />}
      {teamEdit && <TeamDialog date={teamEdit.day ?? date} period={view === 'week' ? 'week' : 'day'} people={res.data?.filter((r) => r.person) ?? []} team={teamEdit.team} preset={teamEdit.preset} onClose={() => setTeamEdit(undefined)} />}
      {edit && <BookingDialog key={edit.req?.id ?? edit.booking!.id} req={edit.req} booking={edit.booking} date={date} resources={res.data ?? []} teams={edit.req && teams} project={projectOf(edit.req ?? edit.booking)} onClose={() => setEdit(undefined)}
        onSave={async (resourceId, s, e, travel) => { if (await save(edit, resourceId, s, e, travel)) setEdit(undefined); }} onStatus={() => { setEdit(undefined); }} />}
    </section></Projects.Provider>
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
const phaseClass = (b: Booking) => `kind-${kindOf(b)} ${b.phase === PHASE.completed ? 'done' : b.phase === PHASE.scheduled ? 'planned' : 'running'}`;
const useProjectOf = () => { const all = useContext(Projects); return (b: Booking) => (b.project ? all.find((p) => p.id === b.project!.id) : undefined); };
const projectLine = (p?: Project) => (p ? `Projekt ${p.name}\n` : '');
const kindName = (b: Booking) => ({ order: 'Arbeitsauftrag ', service: 'Serviceaktivität ' })[kindOf(b)!] ?? '';

/** Tageswechsel im Ausschnitt */
const midnights = (date: Date, hours: Hours) => [0, 1].map((n) => addDays(date, n)).filter((d) => d > atHour(date, hours[0]) && d < atHour(date, hours[1]));
function HourScale({ date, hours }: { date: Date; hours: Hours }) {
  const n = hours[1] - hours[0], first = Math.floor(hours[0]), part = hours[0] - first;
  return <div className="hours">{Array.from({ length: n + (part ? 1 : 0) }, (_, i) => first + i).map((h, i) => <span key={h} style={{ flex: `0 0 ${100 / n}%`, marginLeft: i ? undefined : `${(-part / n) * 100}%` }}>
    {h % 24 || h === hours[0] ? `${String((h + 24) % 24).padStart(2, '0')}:00` : <b>{atHour(date, h).toLocaleDateString('de-DE', { weekday: 'short', day: '2-digit', month: '2-digit' })}</b>}</span>)}</div>;
}

function DayRow({ r, date, hours, off, bookings, drag, begin, open, focus, onTour, onJoin, head }: RowProps & { date: Date; hours: Hours; onTour?: () => void; onJoin?: (id: string) => void; head?: ReactNode }) {
  const zero = atHour(date, hours[0]).getTime();
  const pos = (t: number) => Math.min(Math.max((t - zero) / MIN / ((hours[1] - hours[0]) * 60), 0), 1) * 100;
  // Überschneidungen in eigene Spuren legen
  const lanes: number[] = [];
  const end = atHour(date, hours[1]).getTime(), day = date.getTime(), next = addDays(date, 1).getTime();
  const touches = (x: { start: string; end: string }, a: number, b: number) => Date.parse(x.start) < b && Date.parse(x.end) > a;
  // Ohne Verschieben stehen Termine vor und nach der Arbeitszeit am Rand, damit sie nicht untergehen
  const own = bookings.filter((b) => touches(b, day, next)), inside = zero >= day && end <= next ? own : bookings.filter((b) => touches(b, zero, end));
  const placed = inside.sort((a, b) => a.start.localeCompare(b.start)).map((b) => {
    const start = Date.parse(b.start), end = Date.parse(b.end);
    let lane = lanes.findIndex((t) => t <= start);
    if (lane < 0) lane = lanes.push(0) - 1;
    lanes[lane] = end;
    const left = pos(start);
    return { b, lane, left, width: pos(end) - left, travel: b.travel ? ((pos(start + b.travel * MIN) - left) / (pos(end) - left || 1)) * 100 : 0 };
  });
  const n = Math.max(lanes.length, 1), projectOf = useProjectOf();
  const target = drag?.target?.resourceId === r.id ? drag.target : undefined;
  const now = new Date();
  return (
    <div className="grid-row">
      {head ?? <ResCell r={r} bookings={own} days={[date]} onTour={onTour} onJoin={onJoin} />}
      <div className={`day-track${target ? ' over' : ''}`} data-cell={r.id} style={{ height: 10 + n * 46, '--hours': hours[1] - hours[0], backgroundPositionX: `${(-(hours[0] - Math.floor(hours[0])) / (hours[1] - hours[0] - 1)) * 100}%` } as CSSProperties}>
        {midnights(date, hours).map((d) => <span key={d.getTime()} className="day-line" style={{ left: `${pos(d.getTime())}%` }} />)}
        {now.getTime() >= zero && now.getTime() < end && <span className="now" style={{ left: `${pos(now.getTime())}%` }} />}
        {off.filter((a) => spanOf(a).start < end && spanOf(a).end > zero).map((a) => { const s = spanOf(a), left = pos(s.start); return <span key={a.id} className="absent" style={{ left: `${left}%`, width: `${pos(s.end) - left}%` }}>{a.name}</span>; })}
        {placed.map(({ b, lane, left, width, travel }) => (
          <button key={b.id} className={`booking ${phaseClass(b)}${drag?.booking?.id === b.id ? ' moving' : ''}${focus && itemId(b) === focus ? ' focus' : ''}`} data-move={movable(b) || undefined}
            style={{ left: `${left}%`, width: `max(${width}%, 22px)`, top: 5 + lane * 46, borderLeftColor: r.color }}
            title={`${projectLine(projectOf(b))}${itemTitle(b) === b.name ? '' : `${itemTitle(b)}\n`}${kindName(b)}${b.name}, ${fmtTime(b.start)} bis ${fmtTime(b.end)} Uhr, ${b.statusName ?? ''}\n${[b.account, b.city].filter(Boolean).join(', ')}${b.travel ? `\nAnfahrt ${fmtDuration(b.travel)}` : ''}${b.mates?.length ? `\nIm Team mit ${b.mates.map((m) => m.name).join(', ')}` : ''}`}
            onPointerDown={movable(b) ? (e) => begin(e, { booking: b }) : undefined} onClick={() => open({ booking: b })}>
            {travel > 0 && <i className="travel" style={{ width: `${travel}%` }} />}<strong>{!!b.mates?.length && <PeopleTeamRegular aria-label="Teamtermin" />}<KindIcon item={b} />{itemTitle(b)}</strong><span>{projectOf(b)?.name ?? b.account ?? b.statusName}</span>{projectOf(b) && <i className="pj-stripe" style={{ background: projectOf(b)!.color }} />}
            {movable(b) && <i className="resize" onPointerDown={(e) => begin(e, { booking: b }, 'resize')} />}
          </button>
        ))}
        {target && <span className="drop" style={{ left: `${pos(target.start.getTime())}%`, width: `${pos(target.end.getTime()) - pos(target.start.getTime())}%` }}>{fmtTime(target.start)}</span>}
      </div>
    </div>
  );
}

function WeekRow({ r, days, off, bookings, drag, begin, open, focus, teamOn, onJoin }: RowProps & { days: Date[]; teamOn: (d: Date) => string | undefined; onJoin?: (id: string) => void }) {
  return (
    <div className="grid-row">
      <ResCell r={r} bookings={bookings} days={days.slice(0, 7)} onJoin={onJoin} />
      {days.map((d) => {
        const next = addDays(d, 1);
        const over = drag?.target?.resourceId === r.id && sameDay(drag.target.start, d);
        return (
          <div key={d.getTime()} className={`week-cell${over ? ' over' : ''}${d.getDay() % 6 === 0 ? ' weekend' : ''}`} data-cell={r.id} data-day={d.getTime()}>
            {teamOn(d) && <span className="team-chip"><PeopleTeamRegular />{teamOn(d)}</span>}
            {off.filter((a) => new Date(a.start) < next && new Date(a.end) > d).map((a) => <span key={a.id} className="absent">{a.name}</span>)}
            <WeekBookings day={d} color={r.color} bookings={bookings} drag={drag} begin={begin} open={open} focus={focus} />
          </div>
        );
      })}
    </div>
  );
}

function WeekBookings({ day, color, bookings, drag, begin, open, focus }: Omit<RowProps, 'r' | 'off'> & { day: Date; color: string }) {
  const projectOf = useProjectOf();
  return bookings.filter((b) => new Date(b.start) < addDays(day, 1) && new Date(b.end) > day).map((b) => (
    <button key={b.id} className={`booking ${phaseClass(b)}${drag?.booking?.id === b.id ? ' moving' : ''}${focus && itemId(b) === focus ? ' focus' : ''}`} data-move={movable(b) || undefined} style={{ borderLeftColor: color }}
      title={`${projectLine(projectOf(b))}${itemTitle(b) === b.name ? '' : `${itemTitle(b)}\n`}${kindName(b)}${b.name}, ${b.statusName ?? ''}\n${[b.account, b.city].filter(Boolean).join(', ')}${b.mates?.length ? `\nIm Team mit ${b.mates.map((m) => m.name).join(', ')}` : ''}`}
      onPointerDown={movable(b) ? (e) => begin(e, { booking: b }) : undefined} onClick={() => open({ booking: b })}>
      <strong>{sameDay(new Date(b.start), day) ? fmtTime(b.start) : 'weiter'}</strong><KindIcon item={b} /><span>{itemTitle(b)}</span>{projectOf(b) && <i className="pj-stripe" style={{ background: projectOf(b)!.color }} />}
    </button>
  ));
}

/** Ein Team in der Wochenansicht. An Tagen ohne Besetzung lässt sich nichts einplanen. */
function TeamWeekRow({ week, days, color = '#5e7198', bookingsOf, onEdit, drag, ...rest }: Omit<RowProps, 'r' | 'off' | 'bookings'> & { week: (DayTeam | undefined)[]; days: Date[]; color?: string; bookingsOf: (t: DayTeam) => Booking[]; onEdit: (t: DayTeam, day: Date) => void }) {
  const first = week.findIndex(Boolean), team = week[first]!;
  return (
    <div className="grid-row team-week" role="group" aria-label={team.name}>
      <div className="res-cell team"><PeopleTeamRegular /><span><strong>{team.name}</strong><small>{week.filter(Boolean).length === 1 ? '1 Tag' : `${week.filter(Boolean).length} Tage`} besetzt</small></span>
        <button className="icon-btn small" onClick={() => onEdit(team, days[first])} aria-label={`${team.name} bearbeiten`} title="Team bearbeiten"><EditRegular /></button></div>
      {days.map((d, i) => {
        const t = week[i];
        if (!t) return <div key={d.getTime()} className="week-cell weekend" />;
        return (
          <div key={d.getTime()} className={`week-cell${drag?.target?.resourceId === t.id && sameDay(drag.target.start, d) ? ' over' : ''}`} data-cell={t.id} data-day={d.getTime()}>
            <button className="team-chip" onClick={() => onEdit(t, d)} title={`${crewText(t)}\nBesetzung ansehen oder ändern`}>{crewText(t)}</button>
            <WeekBookings day={d} color={color} bookings={bookingsOf(t)} drag={drag} {...rest} />
          </div>
        );
      })}
    </div>
  );
}
