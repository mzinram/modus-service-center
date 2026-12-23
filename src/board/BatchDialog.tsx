import { useState } from 'react';
import { fmtDate, fmtDuration, fmtTime } from '../format';
import type { DayTeam, Requirement, Resource } from '../types';
import { Dialog, Field } from '../ui';
import { WhoOptions } from './WhoOptions';
import { itemTitle, type Leg } from './plan';

interface Props { date: Date; reqs: Requirement[]; resources: Resource[]; teams: DayTeam[]; plan: (who: string, start: Date) => Leg[]; onSave: (who: string, start: Date) => Promise<boolean>; onClose: () => void }

/** Plant mehrere Aufträge nacheinander für eine Person oder ein Team ein */
export function BatchDialog({ date, reqs, resources, teams, plan, onSave, onClose }: Props) {
  const [who, setWho] = useState(teams[0]?.id ?? '');
  const [time, setTime] = useState('08:00');
  const [saving, setSaving] = useState(false);
  const start = new Date(date);
  start.setHours(Number(time.slice(0, 2)), Number(time.slice(3, 5)), 0, 0);
  const legs = who && time ? plan(who, start) : [];
  return (
    <Dialog title={`${reqs.length} Aufträge am ${fmtDate(date)} einplanen`} onClose={onClose} footer={<>
      <button className="btn" onClick={onClose}>Abbrechen</button>
      <button className="btn primary" disabled={saving || !legs.length} onClick={async () => { setSaving(true); if (await onSave(who, start)) onClose(); else setSaving(false); }}>Einplanen</button>
    </>}>
      <div className="row">
        <Field label="Für *">{(id) => <select id={id} value={who} onChange={(e) => setWho(e.target.value)}><option value="">Bitte wählen</option><WhoOptions teams={teams} resources={resources} /></select>}</Field>
        <Field label="Ab *">{(id) => <input id={id} type="time" step={900} value={time} onChange={(e) => setTime(e.target.value)} />}</Field>
      </div>
      <ol className="legs">{reqs.map((r, i) => (
        <li key={r.id}><strong>{itemTitle(r)}</strong><span>{r.account ?? 'Ohne Firma'}</span><small>{legs[i] ? `${fmtTime(legs[i].start)} bis ${fmtTime(legs[i].end)} Uhr${legs[i].travel == null ? '' : `, davon ${fmtDuration(legs[i].travel!)} Anfahrt`}` : fmtDuration(r.duration)}</small></li>))}</ol>
      <p className="muted small-text">Die Reihenfolge entspricht dem Anhaken. Fahrzeiten sind geschätzt, belegte Zeiten werden übersprungen.</p>
    </Dialog>
  );
}
