import { useEffect, useState } from 'react';
import { PlayRegular, StopRegular, TimerRegular } from '@fluentui/react-icons';
import { useAction, useApp, useLoad } from '../app-context';
import { fmtClock, fmtDate, fmtDateTime, fmtDuration, fmtTime, fromLocalInput, toLocalInput } from '../format';
import type { Ticket, TimeEntry } from '../types';
import { Dialog, Empty, Failed, Field, Loading } from '../ui';

function Clock({ since }: { since: string }) {
  const [now, setNow] = useState(() => Date.now());
  useEffect(() => { const t = setInterval(() => setNow(Date.now()), 1000); return () => clearInterval(t); }, []);
  return <span className="clock">{fmtClock(now - Date.parse(since))}</span>;
}
const useRunning = () => { const { data } = useApp(); return useLoad(() => data.running(), 'running', true); };

/** Ein- und Ausstempeln auf ein Ticket */
export function ClockButton({ t }: { t: Ticket }) {
  const { data } = useApp();
  const { busy, run } = useAction();
  const r = useRunning();
  const [open, setOpen] = useState(false);
  const entry = r.data ?? undefined;
  const here = entry?.ticket?.id === t.id;
  if (!here && t.state !== 0) return null;
  return <>
    {here ? <button className="btn clock-on" onClick={() => setOpen(true)} title={`Eingestempelt seit ${fmtDateTime(entry.start)}`}><StopRegular /><Clock since={entry.start} />Ausstempeln</button>
      : <button className="btn ghosty" disabled={busy || r.loading} onClick={() => (entry ? setOpen(true) : run(() => data.clockIn(t), 'Eingestempelt, die Zeit läuft'))}><PlayRegular />Einstempeln</button>}
    {open && entry && <ClockOutDialog entry={entry} next={here ? undefined : t} onClose={() => setOpen(false)} />}
  </>;
}

const LONG = 10 * 3600_000;
function ClockOutDialog({ entry, next, onClose }: { entry: TimeEntry; /** danach auf dieses Ticket einstempeln */ next?: Ticket; onClose: () => void }) {
  const { data } = useApp();
  const { busy, run } = useAction();
  const [note, setNote] = useState('');
  const [end, setEnd] = useState('');
  const [opened] = useState(() => Date.now());
  const at = fromLocalInput(end);
  const problem = at && (Date.parse(at) <= Date.parse(entry.start) ? 'Das Ende muss nach dem Beginn liegen.' : Date.parse(at) > opened + 60_000 ? 'Das Ende darf nicht in der Zukunft liegen.' : undefined);
  const stop = async () => {
    const ok = await run(async () => { await data.clockOut(entry, at ?? new Date().toISOString(), note.trim() || undefined); if (next) await data.clockIn(next); }, next ? `Auf ${next.number} eingestempelt` : 'Ausgestempelt');
    if (ok) onClose();
  };
  return (
    <Dialog title={next ? 'Du bist noch eingestempelt' : 'Ausstempeln'} onClose={onClose} footer={<>
      <button className="btn" disabled={busy} onClick={async () => { if (await run(async () => { await data.discardTime(entry); if (next) await data.clockIn(next); }, 'Zeit verworfen')) onClose(); }}>{next ? 'Verwerfen und hier starten' : 'Zeit verwerfen'}</button>
      <button className="btn primary push" disabled={busy || !!problem} onClick={stop}><StopRegular />{next ? 'Ausstempeln und hier starten' : 'Ausstempeln'}</button>
    </>}>
      <div className="clock-face"><Clock since={entry.start} /><span>{entry.ticket?.name}<small>seit {fmtDateTime(entry.start)}</small></span></div>
      {opened - Date.parse(entry.start) > LONG && <p className="hint">Die Zeit läuft schon sehr lange. Trage unten das richtige Ende ein, falls du das Ausstempeln vergessen hast.</p>}
      <Field label="Was hast du gemacht?">{(id) => <textarea id={id} rows={3} maxLength={500} value={note} onChange={(e) => setNote(e.target.value)} />}</Field>
      <Field label="Ende" hint={problem || 'Leer lassen für jetzt'}>{(id) => <input id={id} type="datetime-local" min={toLocalInput(entry.start)} value={end} onChange={(e) => setEnd(e.target.value)} />}</Field>
    </Dialog>
  );
}

/** Laufende Zeit in der Kopfleiste, damit sie in jeder Ansicht sichtbar bleibt */
export function RunningChip({ hideFor }: { hideFor?: string }) {
  const { go } = useApp();
  const e = useRunning().data;
  if (!e?.ticket || e.ticket.id === hideFor) return null;
  return <button className="running" title={`Eingestempelt auf ${e.ticket.name}`} aria-label={`Eingestempelt auf ${e.ticket.name}, Ticket öffnen`} onClick={() => go({ to: 'ticket', id: e.ticket!.id })}><TimerRegular /><Clock since={e.start} /><span className="running-name">{e.ticket.name}</span></button>;
}

export function TimeList({ entries, error, reload }: { entries?: TimeEntry[]; error?: string; reload: () => void }) {
  if (error) return <Failed text={error} retry={reload} />;
  if (!entries) return <Loading rows={3} />;
  if (!entries.length) return <Empty title="Noch keine Zeiten">Mit „Einstempeln“ oben startest du die Uhr für dieses Ticket.</Empty>;
  const sum = entries.reduce((a, e) => a + (e.end ? e.minutes : 0), 0);
  return <>
    <p className="time-sum"><strong>{fmtDuration(sum)}</strong> erfasst</p>
    <ul className="order-rows">{entries.map((e) => (
      <li key={e.id}><span><strong>{e.by ?? 'Unbekannt'}</strong><small>{fmtDate(e.start)}, {fmtTime(e.start)} bis {e.end ? `${fmtDate(e.end) === fmtDate(e.start) ? '' : `${fmtDate(e.end)}, `}${fmtTime(e.end)}` : 'jetzt'}</small>{e.note && <small className="time-note">{e.note}</small>}</span>
        {e.end ? <strong>{fmtDuration(e.minutes)}</strong> : <span className="tag tag-amber">Läuft</span>}</li>))}</ul>
  </>;
}
