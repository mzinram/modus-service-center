import { useState } from 'react';
import { CalendarLtrRegular, WarningRegular } from '@fluentui/react-icons';
import { useAction, useApp, useLoad } from '../app-context';
import { AssetTile } from '../components/AssetTile';
import { IncidentTypeField } from '../components/IncidentTypeField';
import { DeleteButton } from '../components/DeleteDialog';
import { BOARD, PHASE } from '../config';
import { fmtDate, fmtTime } from '../format';
import type { Absence, Asset, Booking, Project, ProjectTask, Ref, Resource, ServiceType, SeriesSlot, WorkOrderOptions } from '../types';
import { Dialog, Empty, Failed, Field, Loading, Lookup } from '../ui';
import { before, ends, shift, workdays, type ShiftPlan } from './depend';
import { DependTab, OrderAlert } from './DependTab';
import { KindIcon } from './KindIcon';
import { TaskAsset } from './TaskAsset';
import { addDays, gaps, hoursText, isoDay, MIN, overlaps, parseDay, runsOf, series, spanOf, startOfDay, workOf, type Kind, type SeriesPlan, type Span, itemTitle } from './plan';

export function ProjectDialog({ project, tasks, onClose }: { project?: Project; /** Tätigkeiten des Projekts */ tasks: ProjectTask[]; onClose: () => void }) {
  const { data, notify } = useApp();
  const { busy, run } = useAction();
  const [name, setName] = useState(project?.name ?? '');
  const [account, setAccount] = useState(project?.account);
  const [lead, setLead] = useState(project?.lead);
  const [asset, setAsset] = useState<Ref | undefined>(project?.asset);
  const [picked, setPicked] = useState<Asset>();
  const [pass, setPass] = useState(true);
  const [typeId, setTypeId] = useState('');
  const [start, setStart] = useState(project ? project.start ?? '' : isoDay(new Date()));
  const [end, setEnd] = useState(project ? project.end ?? '' : isoDay(addDays(new Date(), 90)));
  const wrong = !!start && !!end && end < start;
  // Tätigkeiten mit einer eigenen, abweichenden Anlage bleiben, wie sie sind. Bei Aufträgen muss die Anlage zur Servicefirma gehören.
  const open = picked && picked.id !== project?.asset?.id ? tasks.filter((t) => !t.done && t.asset?.id !== picked.id && (!t.asset || t.asset.id === project?.asset?.id)) : [];
  const heirs = open.filter((t) => !t.number || t.requirement.accountId === picked?.account?.id);
  const untyped = pass ? heirs.filter((t) => t.number && !t.incidentType).length : 0;
  const options = useLoad(() => (untyped ? data.workOrderOptions() : Promise.resolve(undefined)), `project-types-${!!untyped}`);
  const types = options.data?.incidentTypes.filter((x) => !x.group) ?? [];
  const save = async () => {
    const missed: string[] = [];
    if (!await run(async () => {
      await data.saveProject({ name: name.trim(), account, lead, asset, start, end }, project?.id);
      const type = types.find((x) => x.id === typeId);
      // Das Projekt steht schon. Eine abgelehnte Tätigkeit soll die übrigen nicht aufhalten.
      if (pass && asset) for (const t of heirs) try { await data.setTaskAsset(t, asset, t.number && !t.incidentType ? type : undefined); } catch (e) { missed.push(`${t.title}: ${e instanceof Error ? e.message : 'Fehler'}`); }
    }, project ? 'Projekt gespeichert' : `Projekt „${name.trim()}“ angelegt`)) return;
    if (missed.length) setTimeout(() => notify(`Das Projekt ist gespeichert, aber die Anlage ließ sich nicht überall übernehmen. ${missed.join(' ')}`, 'error'));
    onClose();
  };
  return (
    <Dialog title={project ? project.name : 'Neues Projekt'} onClose={onClose} footer={<>
      {project && <DeleteButton target={{ kind: 'project', id: project.id, name: project.name }} disabled={busy} onDeleted={onClose} />}
      <button className="btn" onClick={onClose}>Abbrechen</button>
      <button className="btn primary" disabled={busy || !name.trim() || !account || !start || !end || wrong || (untyped > 0 && !typeId)} onClick={save}>{project ? 'Speichern' : 'Anlegen'}</button>
    </>}>
      {project && <p className="muted">Projektnummer {project.number}</p>}
      <Field label="Projektname *">{(id) => <input id={id} maxLength={100} value={name} onChange={(e) => setName(e.target.value)} />}</Field>
      <Field label="Kunde *">{(id) => <Lookup id={id} value={account} onChange={setAccount} search={(q) => data.searchAccounts(q)} placeholder="Firma suchen" />}</Field>
      <Field label="Projektleitung">{(id) => <Lookup id={id} value={lead} onChange={setLead} search={async (q) => (await data.searchAssignees(q)).filter((x) => x.type === 'systemuser')} placeholder="Person suchen" />}</Field>
      <AssetTile inDialog value={asset} customer={account} busy={busy} onChange={(a) => { setAsset(a ? { id: a.id, name: a.name } : undefined); setPicked(a ?? undefined); setTypeId(''); }} />
      {heirs.length > 0 && <label className="check"><input type="checkbox" checked={pass} onChange={(e) => setPass(e.target.checked)} />{heirs.length === 1 ? 'Auch in die vorhandene Tätigkeit übernehmen' : `Auch in ${heirs.length} vorhandene Tätigkeiten übernehmen`}</label>}
      {open.length > heirs.length && <p className="muted">{open.length - heirs.length === 1 ? 'Ein Arbeitsauftrag bleibt' : `${open.length - heirs.length} Arbeitsaufträge bleiben`} unverändert, weil die Anlage nicht zur Servicefirma gehört.</p>}
      {options.error && <Failed text={options.error} retry={options.reload} />}
      {untyped > 0 && <IncidentTypeField required types={types} value={typeId} onChange={setTypeId} hint={`Gilt für ${untyped === 1 ? 'den Arbeitsauftrag' : `${untyped} Arbeitsaufträge`} ohne Vorfalltyp und bringt Aufgaben und Produkte mit`} />}
      <div className="row">
        <Field label="Start *">{(id) => <input id={id} type="date" value={start} onChange={(e) => setStart(e.target.value)} />}</Field>
        <Field label="Ende *" hint={wrong ? 'Das Ende liegt vor dem Start.' : undefined}>{(id) => <input id={id} type="date" min={start} value={end} onChange={(e) => setEnd(e.target.value)} />}</Field>
      </div>
    </Dialog>
  );
}

interface FormProps { project: Project; /** Tätigkeiten des Projekts, die vorher fertig sein können */ tasks: ProjectTask[]; onClose: () => void; /** mit `plan` geht es direkt weiter zum Einplanen */ onCreated: (id: string, plan: boolean) => void }
/** Neue Tätigkeit: ein Arbeitsauftrag oder eine Serviceaktivität im Projekt */
export function TaskForm(p: FormProps) {
  const { data } = useApp();
  const r = useLoad(async () => { const [options, services, asset] = await Promise.all([data.workOrderOptions(), data.serviceTypes(), p.project.asset && data.asset(p.project.asset.id)]); return { options, services, asset }; }, 'task-form');
  if (r.data) return <Form {...p} {...r.data} />;
  return <Dialog title="Neue Tätigkeit" onClose={p.onClose} wide>{r.error ? <Failed text={r.error} retry={r.reload} /> : <Loading rows={5} />}</Dialog>;
}
function Form({ project, tasks, onClose, onCreated, options, services, asset: inherited }: FormProps & { options: WorkOrderOptions; services: ServiceType[]; /** Anlage des Projekts als Vorgabe */ asset?: Asset }) {
  const { data } = useApp();
  const { notify } = useApp();
  const { busy, run, error } = useAction();
  const [prevId, setPrevId] = useState('');
  const [kind, setKind] = useState<Kind>('order');
  const [title, setTitle] = useState('');
  const [hours, setHours] = useState(40);
  const [from, setFrom] = useState(project.start ?? isoDay(new Date()));
  const [to, setTo] = useState(project.end ?? isoDay(addDays(new Date(), 30)));
  const [account, setAccount] = useState<Ref | undefined>(project.account);
  const [asset, setAsset] = useState<Asset | null>(inherited ?? null);
  const [incidentId, setIncidentId] = useState('');
  const [typeId, setTypeId] = useState(options.types[0]?.id ?? '');
  const [priceId, setPriceId] = useState<string>();
  const [serviceId, setServiceId] = useState(services[0]?.id ?? '');
  const [onSite, setOnSite] = useState(true);
  const [text, setText] = useState('');
  const type = options.types.find((x) => x.id === typeId), service = services.find((x) => x.id === serviceId);
  const priceList = options.priceLists.find((x) => x.id === (priceId ?? type?.priceList?.id)) ?? options.priceLists[0];
  const wrong = !!from && !!to && to < from;
  // Field Service nimmt nur Anlagen an, die zur Servicefirma gehören
  const usable = !!asset && !!account && asset.account?.id === account.id;
  const ok = !busy && !!title.trim() && hours > 0 && !!from && !!to && !wrong && !!account && (kind === 'order' ? !!type && !!priceList && (!usable || !!incidentId) : !!service);
  const save = async (plan: boolean) => {
    let id = '';
    const time = { projectId: project.id, duration: Math.round(hours * 60), windowStart: parseDay(from).toISOString(), windowEnd: new Date(addDays(parseDay(to), 1).getTime() - MIN).toISOString() };
    if (await run(async () => {
      if (kind === 'order') id = (await data.createWorkOrder({ ...time, account: account!, type: type!, priceList, asset: usable ? { id: asset.id, name: asset.name } : undefined, incidentType: options.incidentTypes.find((x) => x.id === incidentId), summary: title.trim(), instructions: text.trim() || undefined })).id;
      else id = await data.createServiceActivity({ ...time, service: service!, title: title.trim(), text: text.trim() || undefined, customer: account, site: onSite ? account : undefined, asset: asset ? { id: asset.id, name: asset.name } : undefined });
      const prev = tasks.find((t) => t.id === prevId);
      // Die Tätigkeit steht schon. Scheitert nur die Abhängigkeit, darf ein neuer Versuch sie nicht noch einmal anlegen.
      if (prev) try { const made = (await data.projectTasks()).find((t) => t.id === id); if (!made) throw new Error('Die neue Tätigkeit ist noch nicht verfügbar.'); await data.linkTasks(prev, made); }
      catch (e) { setTimeout(() => notify(`Die Tätigkeit ist angelegt, aber ohne Abhängigkeit. Ergänze sie unter „Abhängigkeiten“. ${e instanceof Error ? e.message : ''}`, 'error')); }
    }, `${kind === 'order' ? 'Arbeitsauftrag' : 'Serviceaktivität'} im Projekt ${project.name} angelegt`)) onCreated(id, plan);
  };
  return (
    <Dialog title="Neue Tätigkeit" onClose={onClose} wide footer={<>
      <button className="btn" onClick={onClose}>Abbrechen</button>
      <button className="btn" disabled={!ok} onClick={() => save(false)}>{busy ? 'Wird erstellt …' : 'Erstellen'}</button>
      <button className="btn primary" disabled={!ok} onClick={() => save(true)}>Erstellen und einplanen</button>
    </>}>
      <p className="big pj-title"><i style={{ background: project.color }} />{project.name}</p>
      {error && !busy && <div className="state state-error" role="alert"><strong>Die Tätigkeit wurde nicht angelegt</strong><p>{error}</p></div>}
      <div className="pick-row" role="radiogroup" aria-label="Art der Tätigkeit">{([['order', 'Arbeitsauftrag'], ['service', 'Serviceaktivität']] as const).map(([k, name]) => <label key={k}><input type="radio" name="task-kind" checked={kind === k} onChange={() => setKind(k)} />{name}</label>)}</div>
      {kind === 'service' && !services.length && <p className="hint">In Dynamics ist noch keine Dienstleistung angelegt. Ohne sie lässt sich keine Serviceaktivität erstellen.</p>}
      <Field label="Bezeichnung *">{(id) => <input id={id} autoFocus maxLength={100} value={title} onChange={(e) => setTitle(e.target.value)} />}</Field>
      <div className="row">
        <Field label="Aufwand in Stunden *" hint="Summe über alle Personen">{(id) => <input id={id} type="number" min={0.5} step={0.5} value={hours} onChange={(e) => setHours(+e.target.value)} />}</Field>
        <Field label="Von *">{(id) => <input id={id} type="date" value={from} onChange={(e) => setFrom(e.target.value)} />}</Field>
        <Field label="Bis *" hint={wrong ? 'Das Ende liegt vor dem Beginn.' : undefined}>{(id) => <input id={id} type="date" min={from} value={to} onChange={(e) => setTo(e.target.value)} />}</Field>
      </div>
      {tasks.length > 0 && <Field label="Beginnt erst nach" hint="Weitere Vorgänger lassen sich später ergänzen.">{(id) => <select id={id} value={prevId} onChange={(e) => setPrevId(e.target.value)}><option value="">Keine Abhängigkeit</option>{tasks.map((t) => <option key={t.id} value={t.id}>{t.title}</option>)}</select>}</Field>}
      <Field label="Servicefirma *">{(id) => <Lookup id={id} value={account} onChange={setAccount} search={(q) => data.searchAccounts(q)} placeholder="Firma suchen" />}</Field>
      <AssetTile inDialog value={asset} customer={account} onChange={setAsset} note={kind === 'order' && asset && account && !usable ? 'Die Anlage gehört nicht zur Servicefirma und wird nicht übernommen.' : undefined} />
      {kind === 'order' ? <>
        <IncidentTypeField types={options.incidentTypes.filter((x) => !x.group)} value={incidentId} required={usable} onChange={setIncidentId} hint="Bringt Aufgaben und Produkte mit. Der Aufwand bleibt, wie du ihn angibst." />
        <div className="row">
          <Field label="Arbeitsauftragstyp *">{(id) => <select id={id} value={typeId} onChange={(e) => setTypeId(e.target.value)}>{options.types.map((x) => <option key={x.id} value={x.id}>{x.name}</option>)}</select>}</Field>
          <Field label="Preisliste *">{(id) => <select id={id} value={priceList?.id ?? ''} onChange={(e) => setPriceId(e.target.value)}>{options.priceLists.map((x) => <option key={x.id} value={x.id}>{x.name}</option>)}</select>}</Field>
        </div></> : <div className="row">
        <Field label="Dienstleistung *">{(id) => <select id={id} value={serviceId} onChange={(e) => setServiceId(e.target.value)}>{services.map((x) => <option key={x.id} value={x.id}>{x.name}</option>)}</select>}</Field>
        <Field label="Wo?">{(id) => <select id={id} value={onSite ? 'site' : 'any'} onChange={(e) => setOnSite(e.target.value === 'site')}><option value="site">Beim Kunden</option><option value="any">Im Haus oder aus der Ferne</option></select>}</Field>
      </div>}
      <Field label="Beschreibung">{(id) => <textarea id={id} rows={3} maxLength={2000} value={text} onChange={(e) => setText(e.target.value)} />}</Field>
    </Dialog>
  );
}

const WEEKDAYS: [number, string][] = [[1, 'Mo'], [2, 'Di'], [3, 'Mi'], [4, 'Do'], [5, 'Fr'], [6, 'Sa'], [0, 'So']];
/** Mehr legt die App in einem Durchgang nicht an, weil jeder Termin etwa eine Sekunde braucht */
const MAX_SLOTS = 250;
const nameOf = (b: { name?: string } & Partial<Booking>) => itemTitle({ ...b, name: b.name ?? '' });
const dayText = (d: Date | string) => `${new Date(d).toLocaleDateString('de-DE', { weekday: 'short' })} ${fmtDate(d)}`;

interface TaskProps { project: Project; task: ProjectTask; /** alle Tätigkeiten, für die Abhängigkeiten */ tasks: ProjectTask[]; onShift: (p: ShiftPlan) => void; resources: Resource[]; /** direkt mit dem Einplanen beginnen */ plan?: boolean; onClose: () => void; onDay: (day: Date, itemId?: string) => void }
/** Eine Tätigkeit über Wochen einplanen, Termine ansehen und Überschneidungen auflösen */
export function TaskDialog({ project, task, tasks, onShift, resources, plan: planFirst, onClose, onDay }: TaskProps) {
  const [step, setStep] = useState<{ done: number; all: number }>();
  const [tab, setTab] = useState<'plan' | 'dates' | 'links'>(!task.done && (planFirst || !task.bookings.length) ? 'plan' : 'dates');
  const work = workOf(task.bookings), item = task.requirement, linked = (task.after?.length ?? 0) + tasks.filter((t) => t.after?.some((l) => l.taskId === task.id)).length;
  // Während Termine entstehen, bleibt der Dialog offen, damit der Stand sichtbar ist
  return (
    <Dialog title={task.title} onClose={() => { if (!step) onClose(); }} wide footer={<>
      <DeleteButton target={{ kind: task.number ? 'order' : 'service', id: task.id, name: task.title }} disabled={!!step} onDeleted={onClose} />
      <button className="btn" disabled={!!step} onClick={onClose}>Schließen</button>
    </>}>
      <p className="big pj-title"><i style={{ background: project.color }} />{project.name}</p>
      <p className="muted"><KindIcon item={item} />{[task.number ? `Arbeitsauftrag ${task.number}` : 'Serviceaktivität', task.statusName, item.account].filter(Boolean).join(' · ')}</p>
      <div className="pj-sum"><strong>{hoursText(work)} von {hoursText(task.effort)} eingeplant</strong><b className="load"><b style={{ width: `${task.effort ? Math.min(1, work / task.effort) * 100 : 0}%`, background: project.color }} /></b></div>
      <TaskAsset task={task} customer={item.accountId ? { id: item.accountId, name: item.account ?? '', type: 'account' } : project.account} disabled={!!step} />
      <div className="tabs" role="tablist"><button role="tab" aria-selected={tab === 'plan'} disabled={task.done || !!step} onClick={() => setTab('plan')}>Einplanen</button><button role="tab" aria-selected={tab === 'dates'} disabled={!!step} onClick={() => setTab('dates')}>Termine ({task.bookings.length})</button><button role="tab" aria-selected={tab === 'links'} disabled={!!step} onClick={() => setTab('links')}>Abhängigkeiten{linked ? ` (${linked})` : ''}</button></div>
      {!step && <OrderAlert task={task} tasks={tasks} projects={[project]} onShift={onShift} />}
      {step && <div className="pj-progress" role="status"><span>{step.done} von {step.all} Terminen gespeichert. Bitte lass das Fenster so lange offen.</span><progress max={step.all} value={step.done} /></div>}
      {tab === 'links' ? <DependTab task={task} tasks={tasks} /> : tab === 'plan' ? <PlanTab project={project} task={task} prev={before(tasks, task).map((x) => x.task)} left={task.effort - work} resources={resources} step={step} setStep={setStep} onDone={() => setTab('dates')} /> : <DatesTab task={task} onMove={(to) => onShift(shift(tasks, [project], task.id, workdays(new Date(task.bookings.filter((b) => b.phase === PHASE.scheduled).map((b) => b.start).sort()[0]), to, task.bookings)))} setStep={setStep} busy={!!step} onDay={onDay} />}
    </Dialog>
  );
}

function PlanTab({ project, task, prev, left, resources, step, setStep, onDone }: { project: Project; task: ProjectTask; /** Vorgänger */ prev: ProjectTask[]; left: number; resources: Resource[]; step?: object; setStep: (s?: { done: number; all: number }) => void; onDone: () => void }) {
  const { data, notify, refresh } = useApp();
  const { busy, run } = useAction();
  // Vor dem Ende der Vorgänger kann nichts beginnen
  const limit = ends(prev.flatMap((p) => p.bookings)), last = prev.find((p) => ends(p.bookings) === limit), unplanned = prev.filter((p) => !p.done && !p.bookings.length);
  const [first] = useState(() => [isoDay(new Date()), task.from ? isoDay(new Date(task.from)) : project.start ?? '', limit == null ? '' : isoDay(new Date(limit).getHours() >= BOARD.workStart ? addDays(new Date(limit), 1) : new Date(limit))].sort().at(-1)!);
  const [from, setFrom] = useState(first);
  const [to, setTo] = useState(() => { const end = task.to ? isoDay(new Date(task.to)) : project.end; return end && end >= first ? end : isoDay(addDays(parseDay(first), 28)); });
  const [weekdays, setWeekdays] = useState([1, 2, 3, 4, 5]);
  const [begin, setBegin] = useState(`${String(BOARD.workStart).padStart(2, '0')}:00`);
  const [hours, setHours] = useState(8);
  const [people, setPeople] = useState([...new Set(task.bookings.map((b) => b.resourceId))]);
  const [onlyEffort, setOnlyEffort] = useState(true);
  const [q, setQ] = useState('');
  const wrong = !!from && !!to && to < from;
  const long = !wrong && !!from && !!to && parseDay(to) > addDays(parseDay(from), 400);
  const ready = !!from && !!to && !wrong && !long;
  const busyLoad = useLoad(async () => {
    if (!ready) return undefined;
    const range = [parseDay(from).toISOString(), addDays(parseDay(to), 1).toISOString()] as const;
    const [bookings, absences] = await Promise.all([data.bookings(...range), data.absences(...range)]);
    return { bookings, absences };
  }, `series-${from}-${to}`, true);
  const [h, m] = begin.split(':').map(Number);
  const make = (who: string[], limit?: number): SeriesPlan | undefined => (busyLoad.data && begin && hours > 0 && hours <= 24 ? series({ from: parseDay(from), to: parseDay(to), weekdays, begin: h * 60 + m, minutes: hours * 60, people: who, limit }, busyLoad.data.bookings, busyLoad.data.absences, nameOf as never) : undefined);
  const plan = make(people, onlyEffort ? Math.max(left, 0) : undefined);
  const name = (id: string) => resources.find((r) => r.id === id)?.name ?? task.bookings.find((b) => b.resourceId === id)?.resource ?? '–';
  const known = resources.filter((r) => r.person && (people.includes(r.id) || r.name.toLowerCase().includes(q.toLowerCase())));
  const early = limit != null && !!plan?.slots.some((x) => x.start.getTime() < limit);
  const tooMany = !!plan && plan.slots.length > MAX_SLOTS;

  const save = async (slots: SeriesSlot[]) => {
    let done = 0;
    setStep({ done, all: slots.length });
    const ok = await run(async () => {
      if (!task.requirement.id) throw new Error('Zu diesem Arbeitsauftrag gibt es keinen Bedarf. Lege ihn in Field Service an.');
      try { await data.bookSeries(task.requirement, slots, (n) => { done = n; setStep({ done, all: slots.length }); }); }
      // Was schon gespeichert ist, zählt beim nächsten Versuch als belegt
      catch (e) { if (done) refresh(); throw new Error(`${done} von ${slots.length} Terminen gespeichert. ${e instanceof Error ? e.message : ''}`, { cause: e }); }
    });
    setStep(undefined);
    if (ok) { notify(`${slots.length} ${slots.length === 1 ? 'Termin' : 'Termine'} für ${task.title} eingeplant`); onDone(); }
  };

  return <>
    {last && <p className={early ? 'pj-wrong' : 'muted'}>Beginnt erst nach {last.title}, also ab {dayText(new Date(limit!))}, {fmtTime(new Date(limit!).toISOString())} Uhr.{early && ' Wähle einen späteren Beginn.'}</p>}
    {unplanned.length > 0 && <p className="muted">Noch nicht eingeplant ist der Vorgänger {unplanned.map((p) => p.title).join(', ')}.</p>}
    <div className="row">
      <Field label="Von *">{(id) => <input id={id} type="date" value={from} onChange={(e) => setFrom(e.target.value)} />}</Field>
      <Field label="Bis einschließlich *" hint={wrong ? 'Das Ende liegt vor dem Beginn.' : long ? 'Plane höchstens 400 Tage auf einmal.' : undefined}>{(id) => <input id={id} type="date" min={from} value={to} onChange={(e) => setTo(e.target.value)} />}</Field>
      <Field label="Beginn *">{(id) => <input id={id} type="time" value={begin} onChange={(e) => setBegin(e.target.value)} />}</Field>
      <Field label="Stunden pro Tag *">{(id) => <input id={id} type="number" min={0.5} max={24} step={0.5} value={hours} onChange={(e) => setHours(+e.target.value)} />}</Field>
    </div>
    <div className="pick-row" role="group" aria-label="Wochentage">{WEEKDAYS.map(([d, text]) => <label key={d}><input type="checkbox" checked={weekdays.includes(d)} onChange={(e) => setWeekdays(e.target.checked ? [...weekdays, d] : weekdays.filter((x) => x !== d))} />{text}</label>)}</div>
    <h3 className="pj-h">Personen</h3>
    <input type="search" aria-label="Personen suchen" placeholder="Person suchen" value={q} onChange={(e) => setQ(e.target.value)} />
    {busyLoad.error && <Failed text={busyLoad.error} retry={busyLoad.reload} />}
    <ul className="team-pick pj-people">{known.map((r) => {
      const own = make([r.id]);
      const cut = own?.cuts.length ?? 0;
      return <li key={r.id}><label><input type="checkbox" checked={people.includes(r.id)} onChange={(e) => setPeople(e.target.checked ? [...people, r.id] : people.filter((x) => x !== r.id))} /><span>{r.name}<small>{own ? `${hoursText(own.minutes)} frei${cut ? `, an ${cut} ${cut === 1 ? 'Tag' : 'Tagen'} teilweise oder ganz belegt` : ''}` : ready ? 'Freie Zeiten werden geladen …' : ''}</small></span></label></li>;
    })}</ul>
    <label className="check"><input type="checkbox" checked={onlyEffort} onChange={(e) => setOnlyEffort(e.target.checked)} />Nur bis der offene Aufwand von {hoursText(Math.max(left, 0))} verplant ist</label>
    {plan && people.length > 0 && <section className="pj-preview" aria-label="Vorschau">
      {plan.slots.length ? <strong>{plan.slots.length} {plan.slots.length === 1 ? 'Termin' : 'Termine'}, {hoursText(plan.minutes)}, {fmtDate(plan.slots[0].start)} bis {fmtDate(plan.slots[plan.slots.length - 1].end)}</strong> : <strong>{onlyEffort && left <= 0 ? 'Der Aufwand ist schon verplant.' : 'In diesem Zeitraum ist keine Zeit frei.'}</strong>}
      {plan.slots.length > 0 && onlyEffort && plan.minutes < left && <p>Es fehlen dann noch {hoursText(left - plan.minutes)}. Verlängere den Zeitraum oder wähle weitere Personen.</p>}
      {tooMany && <p>Das sind mehr als {MAX_SLOTS} Termine. Verkürze den Zeitraum und plane den Rest danach.</p>}
      {plan.cuts.length > 0 && <details><summary>An {plan.cuts.length} {plan.cuts.length === 1 ? 'Tag' : 'Tagen'} wird um andere Einsätze oder Abwesenheiten herum geplant</summary>
        <ul>{plan.cuts.slice(0, 60).map((c) => <li key={`${c.resourceId}${c.day.getTime()}`}>{dayText(c.day)}, {name(c.resourceId)}: {c.by.join(', ')} ({c.left ? `${hoursText(c.left)} bleiben` : 'kein Termin'})</li>)}{plan.cuts.length > 60 && <li>und {plan.cuts.length - 60} weitere</li>}</ul></details>}
    </section>}
    <div className="actions"><button className="btn primary" disabled={busy || !!step || !plan?.slots.length || tooMany || early} onClick={() => save(plan!.slots)}>{plan?.slots.length && people.length ? `${plan.slots.length} ${plan.slots.length === 1 ? 'Termin' : 'Termine'} einplanen` : 'Einplanen'}</button></div>
  </>;
}

function DatesTab({ task, busy: stepping, setStep, onDay, onMove }: { task: ProjectTask; onMove: (to: Date) => void; busy: boolean; setStep: (s?: { done: number; all: number }) => void; onDay: TaskProps['onDay'] }) {
  const { data, notify, refresh } = useApp();
  const { busy, run } = useAction();
  const [since, setSince] = useState(isoDay(new Date()));
  const [more, setMore] = useState(false);
  const firstOpen = task.bookings.filter((b) => b.phase === PHASE.scheduled).map((b) => b.start).sort()[0], begin = firstOpen ? isoDay(new Date(firstOpen)) : '';
  const [target, setTarget] = useState('');
  const sorted = [...task.bookings].sort((a, b) => a.start.localeCompare(b.start));
  const key = sorted.length ? `${sorted[0].start}|${sorted.map((b) => b.end).sort().at(-1)}` : '-';
  const load = useLoad(async () => (sorted.length ? data.bookings(startOfDay(new Date(sorted[0].start)).toISOString(), addDays(startOfDay(new Date(key.split('|')[1])), 1).toISOString()) : []), `dates-${task.id}-${key}`, true);
  if (!sorted.length) return <Empty title="Noch keine Termine">Plane die Tätigkeit unter „Einplanen“ ein. Du kannst sie auch in der Tagesansicht auf eine Person ziehen.</Empty>;

  const hits = overlaps(load.data ?? []), full = new Map(load.data?.map((b) => [b.id, b]));
  const clashes = sorted.flatMap((b) => { const own = full.get(b.id), by = hits.get(b.id); return own && by ? [{ own, by, who: b.resource }] : []; });
  const free = clashes.filter((c) => c.own.phase === PHASE.scheduled && !c.own.mates?.length);
  const later = since ? sorted.filter((b) => b.phase === PHASE.scheduled && b.start >= parseDay(since).toISOString() && full.has(b.id)) : [];
  const locked = busy || stepping;

  const steps = async <T,>(list: T[], act: (x: T) => Promise<unknown>, text: string) => {
    let done = 0;
    setStep({ done, all: list.length });
    const ok = await run(async () => { try { for (const x of list) { await act(x); setStep({ done: ++done, all: list.length }); } } catch (e) { if (done) refresh(); throw e; } });
    setStep(undefined);
    if (ok) notify(text);
  };
  /** Kürzt oder teilt den Termin so, dass die anderen Einsätze und Abwesenheiten der Person frei bleiben */
  const resolve = () => run(async () => {
    const range = [startOfDay(new Date(free[0].own.start)).toISOString(), addDays(startOfDay(new Date(free[free.length - 1].own.end)), 1).toISOString()] as const;
    const off: Absence[] = await data.absences(...range);
    let changed = 0, lost = 0;
    // Neue Zeiten schon angepasster Termine: Überschneiden sich zwei davon miteinander, weicht nur der erste aus
    const now = new Map<string, Span[]>();
    setStep({ done: 0, all: free.length });
    try {
      for (const [i, c] of free.entries()) {
        const away = off.filter((a) => a.resourceId === c.own.resourceId), before = spanOf(c.own);
        const parts = gaps(before, [...c.by.flatMap((b) => now.get(b.id) ?? [spanOf(b)]), ...away.map(spanOf)]), [first, ...rest] = parts;
        now.set(c.own.id, parts);
        if (first?.start === before.start && first.end === before.end) { setStep({ done: i + 1, all: free.length }); continue; }
        if (first) {
          await data.moveBooking(c.own, c.own.resourceId, new Date(first.start), new Date(first.end), first.start === before.start ? c.own.travel : undefined);
          if (rest.length) await data.bookSeries(task.requirement, rest.map((g) => ({ resourceId: c.own.resourceId, start: new Date(g.start), end: new Date(g.end) })), () => undefined);
          changed++;
        } else { await data.unplan(c.own); changed++; }
        lost += (before.end - before.start - parts.reduce((sum, g) => sum + g.end - g.start, 0)) / MIN;
        setStep({ done: i + 1, all: free.length });
      }
    } catch (e) { if (changed) refresh(); throw e; } finally { setStep(undefined); }
    notify(`${changed} ${changed === 1 ? 'Termin' : 'Termine'} angepasst, ${hoursText(lost)} sind wieder einzuplanen`);
  });

  const runs = runsOf(sorted), shown = more ? runs : runs.slice(0, 8);
  return <>
    {load.error && <Failed text={load.error} retry={load.reload} />}
    {load.loading && <p className="muted small-text">Überschneidungen werden geprüft …</p>}
    {clashes.length > 0 && <section className="pj-clashes" aria-label="Überschneidungen">
      <h3><WarningRegular />{clashes.length === 1 ? 'Ein Termin überschneidet sich' : `${clashes.length} Termine überschneiden sich`}</h3>
      <ul className="legs">{clashes.slice(0, 20).map((c) => <li key={c.own.id}><span><strong>{dayText(c.own.start)}, {c.who}</strong><small>{c.by.map((b) => `${nameOf(b)}, ${fmtTime(b.start)} bis ${fmtTime(b.end)} Uhr`).join('; ')}</small></span><button className="btn small" disabled={locked} onClick={() => onDay(startOfDay(new Date(c.own.start)), task.id)}><CalendarLtrRegular />Tag öffnen</button></li>)}{clashes.length > 20 && <li>und {clashes.length - 20} weitere</li>}</ul>
      {free.length > 0 && <div className="actions"><button className="btn primary" disabled={locked} onClick={resolve}>Um die anderen Einsätze herum legen</button><small className="muted">Die Termine werden gekürzt oder geteilt. Die fehlende Zeit zählt wieder als offener Aufwand.</small></div>}
    </section>}
    <ul className="legs">{shown.map((r) => <li key={r.items[0].id}><span><strong>{fmtDate(r.start) === fmtDate(addDays(r.end, -1)) ? dayText(r.start) : `${dayText(r.start)} bis ${dayText(addDays(r.end, -1))}`}</strong><small>{r.items.length} {r.items.length === 1 ? 'Termin' : 'Termine'}, {hoursText(workOf(r.items))}, {[...new Set(r.items.map((b) => b.resource))].join(', ')}</small></span><button className="btn small" disabled={locked} onClick={() => onDay(r.start, task.id)}><CalendarLtrRegular />Tag öffnen</button></li>)}</ul>
    {runs.length > shown.length && <button className="link" onClick={() => setMore(true)}>Alle {runs.length} Abschnitte zeigen</button>}
    {begin && <div className="pj-undo"><Field label="Beginn verschieben auf">{(id) => <input id={id} type="date" value={target || begin} onChange={(e) => setTarget(e.target.value)} />}</Field>
      <button className="btn" disabled={locked || !target || target === begin} onClick={() => onMove(parseDay(target))}>Verschieben …</button></div>}
    {sorted.some((b) => b.phase === PHASE.scheduled) && <div className="pj-undo"><Field label="Geplante Termine zurücknehmen ab">{(id) => <input id={id} type="date" value={since} onChange={(e) => setSince(e.target.value)} />}</Field>
      <button className="btn" disabled={locked || !later.length} onClick={() => steps(teamOnce(later.map((b) => full.get(b.id)!)), (b) => data.unplan(b), `${later.length} ${later.length === 1 ? 'Termin' : 'Termine'} zurückgenommen`)}>{later.length} {later.length === 1 ? 'Termin' : 'Termine'} zurücknehmen</button></div>}
  </>;
}
/** Bei Teamterminen gilt das Zurücknehmen für alle, deshalb zählt jeder nur einmal */
const teamOnce = (list: Booking[]) => list.filter((b, i) => !b.mates?.some((m) => list.slice(0, i).some((x) => x.id === m.id)));
