import { useState } from 'react';
import { CheckmarkCircleRegular, ChevronDownRegular, PauseCircleRegular, QuestionCircleRegular, SearchRegular, WrenchRegular } from '@fluentui/react-icons';
import { useAction, useApp } from '../app-context';
import { ACTIVE_STATUS, STATUS_HINT } from '../config';
import type { Ticket } from '../types';
import { Dialog } from '../ui';

const ICONS: Record<number, typeof SearchRegular> = { 1: WrenchRegular, 2: PauseCircleRegular, 3: QuestionCircleRegular, 4: SearchRegular };

/** Statuswechsel: ein Klick öffnet die Auswahl, ein zweiter speichert */
export function StatusButton({ t, onSaved, onResolve }: { t: Ticket; onSaved: () => void; onResolve: () => void }) {
  const { data } = useApp();
  const { busy, run } = useAction();
  const [open, setOpen] = useState(false);
  const Icon = ICONS[t.status] ?? WrenchRegular;
  const change = async (status: number) => { if (status === t.status || await run(() => data.updateTicket(t.id, { status }), `Status: ${ACTIVE_STATUS[status]}`)) { setOpen(false); if (status !== t.status) onSaved(); } };
  return <>
    <button className="btn status-btn" aria-haspopup="dialog" aria-label={`Status ${ACTIVE_STATUS[t.status] ?? 'unbekannt'} ändern`} onClick={() => setOpen(true)}><Icon />{ACTIVE_STATUS[t.status] ?? 'Status'}<ChevronDownRegular /></button>
    {open && <Dialog title="Status ändern" onClose={() => setOpen(false)}>
      <ul className="choices">
        {Object.entries(ACTIVE_STATUS).map(([k, name]) => { const I = ICONS[+k]; const on = +k === t.status; return (
          <li key={k}><button aria-current={on || undefined} disabled={busy} onClick={() => change(+k)}><i><I /></i><span><strong>{name}</strong><small>{STATUS_HINT[+k]}</small></span>{on && <small>Aktuell</small>}</button></li>); })}
        <li className="apart"><button disabled={busy} onClick={() => { setOpen(false); onResolve(); }}><i><CheckmarkCircleRegular /></i><span><strong>Ticket lösen</strong><small>Lösung festhalten und das Ticket abschließen.</small></span></button></li>
      </ul>
    </Dialog>}
  </>;
}
