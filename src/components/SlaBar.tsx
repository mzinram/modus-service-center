import { useEffect, useState } from 'react';
import { CheckmarkCircleRegular, ClockAlarmRegular, PauseCircleRegular, TimerRegular, WarningRegular } from '@fluentui/react-icons';
import { useAction, useApp, useLoad } from '../app-context';
import { fmtDateTime } from '../format';
import { slaState, slaText, span, type SlaState } from '../sla';
import type { Sla, Ticket } from '../types';
import { Dialog } from '../ui';

const ICON: Record<SlaState, typeof TimerRegular> = { ok: TimerRegular, warn: ClockAlarmRegular, late: WarningRegular, paused: PauseCircleRegular, met: CheckmarkCircleRegular, missed: WarningRegular };

/** SLA-Uhren im Kopf des Tickets, Einzelheiten im Dialog */
export function SlaBar({ t, onChanged }: { t: Ticket; onChanged: () => void }) {
  const { data } = useApp();
  const [now, setNow] = useState(() => Date.now());
  const [open, setOpen] = useState(false);
  const key = `${t.id}|${t.priority}|${t.state}|${t.firstResponse}`;
  const r = useLoad(() => data.slas(t.id), `sla-${key}`, true);
  const { reload } = r;
  useEffect(() => { const i = setInterval(() => setNow(Date.now()), 30_000); return () => clearInterval(i); }, []);
  // Dataverse berechnet die Zeiten nach dem Speichern, kurz darauf wird nachgeladen
  useEffect(() => { const i = [4000, 12_000].map((ms) => setTimeout(() => { setNow(Date.now()); reload(); }, ms)); return () => i.forEach(clearTimeout); }, [key, reload]);
  const rows = (r.data ?? []).flatMap((x) => { const state = slaState(x, t, now); return state ? [{ x, state }] : []; });
  if (r.error) return <button className="sla sla-none" onClick={reload} title={r.error}><TimerRegular />SLA nicht abrufbar</button>;
  if (!r.data) return null;
  return <>
    {rows.map(({ x, state }) => { const Icon = ICON[state]; return <button key={x.id} className={`sla sla-${state}`} onClick={() => setOpen(true)} title={x.due && `Eskalation: ${fmtDateTime(x.due)}`}><Icon /><b>{x.name}</b>{slaText(x, state, now)}</button>; })}
    {!rows.length && t.state === 0 && <button className="sla sla-none" onClick={() => setOpen(true)}><TimerRegular />Keine SLA</button>}
    {open && <SlaDialog t={t} rows={rows} now={now} onClose={() => setOpen(false)} onChanged={onChanged} />}
  </>;
}

function SlaDialog({ t, rows, now, onClose, onChanged }: { t: Ticket; rows: { x: Sla; state: SlaState }[]; now: number; onClose: () => void; onChanged: () => void }) {
  const { data } = useApp();
  const { busy, run } = useAction();
  const respond = async () => { if (await run(() => data.markFirstResponse(t.id), 'Erste Antwort vermerkt')) onChanged(); };
  return (
    <Dialog title="SLA" onClose={onClose} footer={<button className="btn" onClick={onClose}>Schließen</button>}>
      {t.sla && rows.length > 0 && <p className="muted">{t.sla.name}</p>}
      {!rows.length && <p>Für dieses Ticket läuft keine SLA. Neue Tickets bekommen die Standard-SLA automatisch, die Zeiten richten sich nach der Priorität.</p>}
      {rows.map(({ x, state }) => <section key={x.id} className="sla-item">
        <div className="line"><h3>{x.name}</h3><span className={`sla sla-${state}`}>{slaText(x, state, now)}</span></div>
        <Meter x={x} state={state} now={now} />
        <dl className="facts">
          <dt>Beginn</dt><dd>{x.start ? fmtDateTime(x.start) : '–'}</dd>
          <dt>Warnung ab</dt><dd>{x.warn ? fmtDateTime(x.warn) : '–'}</dd>
          <dt>Läuft ab und eskaliert</dt><dd>{x.due ? `${fmtDateTime(x.due)}${state === 'ok' || state === 'warn' ? `, in ${span(Date.parse(x.due) - now)}` : ''}` : '–'}</dd>
          {x.done && <><dt>Erledigt</dt><dd>{fmtDateTime(x.done)}</dd></>}
        </dl>
        {x.kind === 'response' && t.state === 0 && !t.firstResponse && <button className="btn primary" disabled={busy} onClick={respond}><CheckmarkCircleRegular />Erste Antwort ist erfolgt</button>}
        {x.kind === 'resolve' && t.state === 0 && <p className="muted small-text">Endet, sobald du das Ticket löst.</p>}
      </section>)}
    </Dialog>
  );
}

/** Verstrichene Zeit mit Markierung für die Warnung */
function Meter({ x, state, now }: { x: Sla; state: SlaState; now: number }) {
  if (!x.start || !x.due) return null;
  const from = Date.parse(x.start), all = Date.parse(x.due) - from;
  if (all <= 0) return null;
  const pct = (ms: number) => Math.min(100, Math.max(0, ((ms - from) / all) * 100));
  const end = state === 'missed' || state === 'late' ? from + all : x.done ? Date.parse(x.done) : now;
  return <div className={`sla-meter ${state}`} aria-hidden="true"><i style={{ width: `${pct(end)}%` }} />{x.warn && <b style={{ left: `${pct(Date.parse(x.warn))}%` }} />}</div>;
}
