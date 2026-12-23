import { useState } from 'react';
import { useAction, useApp, useLoad } from '../app-context';
import { orderTitle } from '../format';
import type { Ticket } from '../types';
import { Dialog, Empty, Failed, Loading } from '../ui';

/** Ordnet dem Ticket einen Arbeitsauftrag zu, der noch zu keinem Ticket gehört. */
export function LinkOrderDialog({ ticket, onClose, onDone }: { ticket: Ticket; onClose: () => void; onDone: () => void }) {
  const { data } = useApp();
  const { busy, run } = useAction();
  const [q, setQ] = useState('');
  const [all, setAll] = useState(false);
  const r = useLoad(async () => {
    const [orders, account] = await Promise.all([data.openWorkOrders(), data.accountOf(ticket.customer)]);
    return { orders: orders.filter((w) => !w.ticket), account };
  }, ticket.id);
  const account = r.data?.account;
  const rows = r.data?.orders.filter((w) => (all || !account || w.account?.id === account.id) && `${w.number} ${w.summary ?? ''} ${w.incident ?? ''} ${w.account?.name ?? ''}`.toLowerCase().includes(q.trim().toLowerCase()));
  return (
    <Dialog title="Arbeitsauftrag zuordnen" onClose={onClose} wide>
      <input type="search" autoFocus aria-label="Arbeitsauftrag suchen" placeholder="Nummer, Firma oder Beschreibung" value={q} onChange={(e) => setQ(e.target.value)} />
      {account && <label className="check"><input type="checkbox" checked={all} onChange={(e) => setAll(e.target.checked)} />Aufträge aller Firmen zeigen (sonst nur {account.name})</label>}
      {r.error && <Failed text={r.error} retry={r.reload} />}
      {r.loading && <Loading rows={4} />}
      {rows?.length === 0 && <Empty title="Kein passender Arbeitsauftrag">{!all && account ? 'Zeige die Aufträge aller Firmen oder erstelle einen neuen.' : 'Offene Aufträge ohne Ticket erscheinen hier.'}</Empty>}
      <ul className="rows">{rows?.map((w) => (
        <li key={w.id}><span><strong>{orderTitle(w) ?? w.number}</strong><small>{[orderTitle(w) && w.number, w.account?.name, w.type, w.statusName].filter(Boolean).join(' · ')}</small></span>
          <button className="btn small" disabled={busy} onClick={async () => { if (await run(() => data.linkWorkOrder(w.id, ticket.id), `Arbeitsauftrag ${w.number} zugeordnet`)) onDone(); }}>Zuordnen</button></li>))}</ul>
    </Dialog>
  );
}
