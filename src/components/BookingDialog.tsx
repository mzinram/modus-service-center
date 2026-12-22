import { useState } from 'react';
import { useAction, useApp, useLoad } from '../app-context';
import { PHASE } from '../config';
import { fmtDuration, toLocalInput } from '../format';
import type { Booking, Requirement, Resource } from '../types';
import { Dialog, Field } from '../ui';

interface Props {
  req?: Requirement; booking?: Booking; date: Date; resources: Resource[];
  onClose: () => void; onSave: (resourceId: string, start: Date, end: Date) => Promise<void>; onStatus: () => void;
}

export function BookingDialog({ req, booking, date, resources, onClose, onSave, onStatus }: Props) {
  const { data } = useApp();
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
  const item = (req ?? booking)!;
  const locked = !!booking && booking.phase !== PHASE.scheduled;
  const canceled = statuses.data?.find((s) => s.phase === PHASE.canceled);
  const setStatus = async (id: string, text: string) => { if (await run(() => data.setBookingStatus(booking!, id), text)) onStatus(); };
  const save = async () => { setSaving(true); const s = new Date(start); await onSave(resource, s, new Date(s.getTime() + minutes * 60000)); setSaving(false); };

  return (
    <Dialog title={req ? `${item.name} einplanen` : `Buchung ${item.name}`} onClose={onClose} footer={<>
      {booking && !locked && canceled && <button className="btn push-left" disabled={busy} onClick={() => setStatus(canceled.id, 'Buchung storniert')}>Buchung stornieren</button>}
      <button className="btn" onClick={onClose}>{locked ? 'Schließen' : 'Abbrechen'}</button>
      {!locked && <button className="btn primary" disabled={saving || busy || !resource || !start || !(minutes > 0)} onClick={save}>{req ? 'Einplanen' : 'Speichern'}</button>}
    </>}>
      <p className="big">{item.account ?? 'Ohne Firma'}</p>
      <p className="muted">{[item.city, booking?.travel && `Fahrzeit ${fmtDuration(booking.travel)}`].filter(Boolean).join(' · ')}</p>
      {locked && <p className="hint">Der Einsatz hat schon begonnen oder ist abgeschlossen. Zeit und Ressource sind deshalb gesperrt.</p>}
      <Field label="Ressource *">{(id) => <select id={id} disabled={locked} value={resource} onChange={(e) => setResource(e.target.value)}><option value="">Bitte wählen</option>{resources.map((r) => <option key={r.id} value={r.id}>{r.name}</option>)}</select>}</Field>
      <div className="row">
        <Field label="Beginn *">{(id) => <input id={id} type="datetime-local" disabled={locked} value={start} onChange={(e) => setStart(e.target.value)} />}</Field>
        <Field label="Dauer in Minuten *" hint={minutes > 0 ? fmtDuration(minutes) : undefined}>{(id) => <input id={id} type="number" min={15} step={15} disabled={locked} value={minutes} onChange={(e) => setMinutes(+e.target.value)} />}</Field>
      </div>
      {booking && <Field label="Status" hint="Eine Statusänderung wird sofort gespeichert und wirkt auf den Arbeitsauftrag.">{(id) => (
        <select id={id} disabled={busy || !statuses.data} value={booking.statusId ?? ''} onChange={(e) => setStatus(e.target.value, 'Status geändert')}>
          {!statuses.data?.some((s) => s.id === booking.statusId) && <option value={booking.statusId ?? ''}>{booking.statusName ?? '–'}</option>}
          {statuses.data?.map((s) => <option key={s.id} value={s.id}>{s.name}</option>)}
        </select>)}</Field>}
    </Dialog>
  );
}
