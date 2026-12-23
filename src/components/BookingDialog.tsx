import { useState } from 'react';
import { useAction, useApp, useLoad } from '../app-context';
import { addDays, itemId, spanText, startOfDay, suggest, itemTitle } from '../board/plan';
import { PHASE } from '../config';
import { fmtDate, fmtDuration, fmtTime, toLocalInput } from '../format';
import { waitingFor } from '../board/depend';
import { KindIcon } from '../board/KindIcon';
import { WhoOptions } from '../board/WhoOptions';
import type { Booking, DayTeam, Project, Requirement, Resource } from '../types';
import { Dialog, Field } from '../ui';

interface Props {
  req?: Requirement; booking?: Booking; date: Date; resources: Resource[]; /** Teams am Tag `date` */ teams?: DayTeam[]; project?: Project;
  onClose: () => void; onSave: (resourceId: string, start: Date, end: Date, travel?: number) => Promise<void>; onStatus: () => void;
}

export function BookingDialog({ req, booking, date, resources, teams = [], project, onClose, onSave, onStatus }: Props) {
  const { data, go } = useApp();
  const { busy, run } = useAction();
  const [saving, setSaving] = useState(false);
  const statuses = useLoad(() => data.bookingStatuses(), 'statuses');
  const [resource, setResource] = useState(booking?.resourceId ?? '');
  const [start, setStart] = useState(() => {
    if (booking) return toLocalInput(booking.start);
    const d = new Date(date); d.setHours(8, 0, 0, 0);
    return toLocalInput(d.toISOString());
  });
  const [minutes, setMinutes] = useState(booking ? Math.round((Date.parse(booking.end) - Date.parse(booking.start)) / 60000) : req!.duration);
  const [travel, setTravel] = useState(booking?.travel);
  const from = startOfDay(date);
  const plan = useLoad(async () => {
    const range = [from.toISOString(), addDays(from, 7).toISOString()] as const;
    const [b, a] = await Promise.all([data.bookings(...range), data.absences(...range)]);
    return suggest(req!, resources, b, a, from, 7);
  }, req ? `suggest-${req.id}-${from.getTime()}` : '-');
  const item = (req ?? booking)!;
  const locked = !!booking && booking.phase !== PHASE.scheduled;
  // Teams gibt es nur in ihrem Zeitraum
  const team = teams.find((t) => t.id === resource);
  const wrongDay = !!start && !!team && (new Date(start) < new Date(team.start) || new Date(start) >= new Date(team.end));
  const service = !!item.service;
  const options = statuses.data?.filter((s) => (s.service != null) === service);
  const undo = async () => { if (await run(() => data.unplan(booking!), service ? 'Termin zurückgenommen, die Serviceaktivität ist wieder einzuplanen' : 'Buchung storniert')) onStatus(); };
  // Erst wenn alle Vorgänger im Projekt fertig sind, kann dieser Einsatz beginnen
  const waits = useLoad(async () => (booking?.project ? waitingFor(await data.projectTasks(), itemId(booking)) : []), `waits-${booking?.id ?? '-'}`);
  const blocked = (phase: number) => phase !== PHASE.scheduled && phase !== PHASE.canceled && (waits.loading || !!waits.data?.length);
  const setStatus = async (id: string, text: string) => { if (await run(() => data.setBookingStatus(booking!, id), text)) onStatus(); };
  const save = async () => { setSaving(true); const s = new Date(start); await onSave(resource, s, new Date(s.getTime() + minutes * 60000), travel); setSaving(false); };

  return (
    <Dialog title={req ? `${itemTitle(item)} einplanen` : itemTitle(item)} onClose={onClose} footer={<>
      {booking && !locked && <button className="btn push-left" disabled={busy} onClick={undo}>{service ? 'Termin zurücknehmen' : 'Buchung stornieren'}</button>}
      <button className="btn" onClick={onClose}>{locked ? 'Schließen' : 'Abbrechen'}</button>
      {!locked && <button className="btn primary" disabled={saving || busy || wrongDay || !resource || !start || !(minutes > 0)} onClick={save}>{req ? 'Einplanen' : 'Speichern'}</button>}
    </>}>
      {service && <p><span className="tag tag-service"><KindIcon item={item} />Serviceaktivität</span></p>}
      {project && <p className="pj-title"><i style={{ background: project.color }} />{project.name}: {item.project!.task}</p>}
      <p className="big">{item.account ?? 'Ohne Firma'}</p>
      <p className="muted">{[!service && itemTitle(item) !== item.name && `Arbeitsauftrag ${item.name}`, item.address ?? item.city, booking?.travel && `Fahrzeit ${fmtDuration(booking.travel)}`].filter(Boolean).join(' · ')}{item.ticketId && <> <button className="link" onClick={() => { onClose(); go({ to: 'ticket', id: item.ticketId! }); }}>Ticket öffnen</button></>}</p>
      {req && !plan.error && <section className="suggest" aria-label="Vorschläge">
        <h3>Vorschläge</h3>
        {plan.loading && <p className="muted small-text">Freie Termine werden gesucht …</p>}
        {plan.data?.length === 0 && <p className="muted small-text">In den nächsten sieben Tagen ist kein passender Termin frei.</p>}
        {plan.data?.map((x) => (
          <button key={x.resource.id} type="button" aria-pressed={resource === x.resource.id && start === toLocalInput(x.start.toISOString())} onClick={() => { setResource(x.resource.id); setStart(toLocalInput(x.start.toISOString())); setMinutes(x.minutes + (x.travel ?? 0)); setTravel(x.travel); }}>
            <strong>{x.resource.name}</strong><span>{x.start.toLocaleDateString('de-DE', { weekday: 'short' })} {fmtDate(x.start)}, {fmtTime(x.start)} Uhr</span><small>{x.travel == null ? 'Anfahrt unbekannt' : !x.travel ? 'Schon vor Ort' : `etwa ${x.travel} Min. Anfahrt`}</small>
          </button>))}
      </section>}
      {locked && <p className="hint">Der Einsatz hat schon begonnen oder ist abgeschlossen. Zeit und Ressource sind deshalb gesperrt.</p>}
      {!!booking?.mates?.length && <p className="hint">Teamtermin mit {booking.mates.map((m) => m.name).join(', ')}. Zeit, Status und Stornierung gelten für alle.</p>}
      <Field label="Ressource *" hint={wrongDay ? `Das Team gilt nur ${spanText(new Date(team!.start), new Date(team!.end))}. Wähle einen Tag in diesem Zeitraum oder eine einzelne Ressource.` : undefined}>{(id) => <select id={id} disabled={locked || !!booking?.mates?.length} value={resource} onChange={(e) => { setResource(e.target.value); if (req && travel) { setMinutes(minutes - travel); setTravel(undefined); } }}><option value="">Bitte wählen</option><WhoOptions teams={teams} resources={resources} /></select>}</Field>
      <div className="row">
        <Field label="Beginn *">{(id) => <input id={id} type="datetime-local" disabled={locked} value={start} onChange={(e) => setStart(e.target.value)} />}</Field>
        <Field label="Dauer in Minuten *" hint={minutes > 0 ? `${fmtDuration(minutes)}${travel ? `, davon ${fmtDuration(travel)} Anfahrt` : ''}` : undefined}>{(id) => <input id={id} type="number" min={15} step={15} disabled={locked} value={minutes} onChange={(e) => setMinutes(+e.target.value)} />}</Field>
      </div>
      {!!booking && !!waits.data?.length && <p className="hint">{waits.data.map((t) => t.title).join(' und ')} {waits.data.length === 1 ? 'ist' : 'sind'} noch nicht abgeschlossen. Erst danach kann dieser Einsatz beginnen.</p>}
      {booking && <Field label="Status" hint={service ? 'Eine Statusänderung wird sofort gespeichert. „Abgesagt“ und „Nicht erschienen“ beenden die Serviceaktivität.' : 'Eine Statusänderung wird sofort gespeichert und wirkt auf den Arbeitsauftrag.'}>{(id) => (
        <select id={id} disabled={busy || !statuses.data} value={booking.statusId ?? ''} onChange={(e) => setStatus(e.target.value, 'Status geändert')}>
          {!options?.some((s) => s.id === booking.statusId) && <option value={booking.statusId ?? ''}>{booking.statusName ?? '–'}</option>}
          {options?.map((s) => <option key={s.id} value={s.id} disabled={s.id !== booking.statusId && blocked(s.phase)}>{s.name}</option>)}
        </select>)}</Field>}
    </Dialog>
  );
}
