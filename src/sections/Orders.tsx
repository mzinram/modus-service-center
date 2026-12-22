import { useState } from 'react';
import { CalendarLtrRegular, SearchRegular, TicketDiagonalRegular } from '@fluentui/react-icons';
import { useApp, useLoad } from '../app-context';
import { WO } from '../config';
import { fmtDateTime, fmtRelative } from '../format';
import type { WorkOrder } from '../types';
import { Dialog, Failed, Loading, MoreButton } from '../ui';

const LANES: { title: string; empty: string; match: (w: WorkOrder) => boolean }[] = [
  { title: 'Einzuplanen', empty: 'Alles hat einen Termin.', match: (w) => w.systemStatus === WO.unscheduled },
  { title: 'Eingeplant', empty: 'Kein Auftrag eingeplant.', match: (w) => w.systemStatus === WO.scheduled },
  { title: 'In Arbeit oder wartend', empty: 'Gerade ist nichts in Arbeit.', match: (w) => w.systemStatus !== WO.unscheduled && w.systemStatus !== WO.scheduled },
];

export function Orders() {
  const { data } = useApp();
  const [q, setQ] = useState('');
  const [open, setOpen] = useState<WorkOrder>();
  const r = useLoad(() => data.openWorkOrders(), 'orders', true);
  const rows = r.data?.filter((w) => `${w.number} ${w.summary} ${w.account?.name} ${w.asset?.name} ${w.type}`.toLowerCase().includes(q.trim().toLowerCase()));
  return (
    <section id="orders" className="band orders" aria-labelledby="orders-h">
      <header className="band-head">
        <h2 id="orders-h">Aufträge</h2>
        <div className="search"><SearchRegular /><input type="search" aria-label="Aufträge durchsuchen" placeholder="Nummer, Firma oder Anlage" value={q} onChange={(e) => setQ(e.target.value)} /></div>
      </header>
      {r.error && <Failed text={r.error} retry={r.reload} />}
      <div className="lanes">{LANES.map((l) => <Lane key={l.title} {...l} rows={rows?.filter(l.match)} loading={r.loading} onOpen={setOpen} />)}</div>
      {open && <OrderDialog w={open} onClose={() => setOpen(undefined)} />}
    </section>
  );
}

function Lane({ title, empty, rows, loading, onOpen }: { title: string; empty: string; rows?: WorkOrder[]; loading: boolean; onOpen: (w: WorkOrder) => void }) {
  const [max, setMax] = useState(5);
  return (
    <section className="lane" aria-label={title}>
      <h3>{title}<span className="count">{rows?.length ?? '–'}</span></h3>
      {loading && <Loading rows={4} />}
      {rows?.length === 0 && <p className="muted">{empty}</p>}
      <ul>{rows?.slice(0, max).map((w) => (
        <li key={w.id}><button className="card" onClick={() => onOpen(w)}>
          <span className="line"><strong>{w.number}</strong><small>{w.systemStatus === WO.unscheduled || w.systemStatus === WO.scheduled ? w.type : w.statusName}</small></span>
          <span className="card-title">{w.account?.name ?? 'Ohne Firma'}</span>
          {w.summary && <span className="clip">{w.summary}</span>}
        </button></li>))}</ul>
      <MoreButton total={rows?.length ?? 0} shown={max} onMore={() => setMax(max + 15)} />
    </section>
  );
}

function OrderDialog({ w, onClose }: { w: WorkOrder; onClose: () => void }) {
  const { go } = useApp();
  return (
    <Dialog title={`Arbeitsauftrag ${w.number}`} onClose={onClose} footer={<>
      {w.ticket && <button className="btn" onClick={() => { onClose(); go({ to: 'ticket', id: w.ticket!.id }); }}><TicketDiagonalRegular />Ticket öffnen</button>}
      <button className="btn primary" onClick={() => { onClose(); go({ to: 'board', workOrderId: w.id }); }}><CalendarLtrRegular />{w.systemStatus === WO.unscheduled ? 'Einplanen' : 'In der Plantafel zeigen'}</button>
    </>}>
      {w.summary && <p className="body-text">{w.summary}</p>}
      <dl className="facts">
        <dt>Status</dt><dd>{w.statusName}</dd>
        <dt>Art</dt><dd>{w.type ?? '–'}</dd>
        <dt>Firma</dt><dd>{w.account?.name ?? '–'}</dd>
        <dt>Kundenanlage</dt><dd>{w.asset?.name ?? '–'}</dd>
        <dt>Ticket</dt><dd>{w.ticket?.name ?? 'Ohne Ticket erstellt'}</dd>
        {(w.windowStart || w.windowEnd) && <><dt>Wunschzeit</dt><dd>{fmtDateTime(w.windowStart)} bis {fmtDateTime(w.windowEnd)}</dd></>}
        <dt>Erstellt</dt><dd>{fmtRelative(w.createdOn)}</dd>
      </dl>
    </Dialog>
  );
}
