import { useState } from 'react';
import { CalendarLtrRegular, SearchRegular, TicketDiagonalRegular } from '@fluentui/react-icons';
import { useApp, useLoad, useView } from '../app-context';
import { WO } from '../config';
import { fmtDateTime, fmtRelative } from '../format';
import { DeleteButton } from '../components/DeleteDialog';
import { AssetTile } from '../components/AssetTile';
import type { WorkOrder } from '../types';
import { Dialog, Empty, Failed, Loading, MoreButton, Table, ViewToggle, type Column } from '../ui';

const LANES: { title: string; empty: string; match: (w: WorkOrder) => boolean }[] = [
  { title: 'Einzuplanen', empty: 'Alles hat einen Termin.', match: (w) => w.systemStatus === WO.unscheduled },
  { title: 'Eingeplant', empty: 'Kein Auftrag eingeplant.', match: (w) => w.systemStatus === WO.scheduled },
  { title: 'In Arbeit oder wartend', empty: 'Gerade ist nichts in Arbeit.', match: (w) => w.systemStatus !== WO.unscheduled && w.systemStatus !== WO.scheduled },
];

const COLS: Column<WorkOrder>[] = [
  { label: 'Auftrag', w: 8, cell: (w) => w.number },
  { label: 'Firma', w: 17, cell: (w) => w.account?.name ?? '–' },
  { label: 'Kurzbeschreibung', w: 20, cell: (w) => w.summary ?? '–' },
  { label: 'Art', w: 9, cell: (w) => w.type ?? '–' },
  { label: 'Status', w: 11, cell: (w) => <span className={`tag ${w.systemStatus === WO.unscheduled ? 'tag-amber' : 'tag-blue'}`}>{w.statusName}</span> },
  { label: 'Kundenanlage', w: 14, cell: (w) => w.asset?.name ?? '–' },
  { label: 'Ticket', w: 11, cell: (w) => w.ticket?.name ?? '–' },
  { label: 'Erstellt', w: 10, cell: (w) => fmtRelative(w.createdOn) },
];

export function Orders() {
  const [view, setView] = useView('orders');
  const [max, setMax] = useState(25);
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
        <ViewToggle view={view} onChange={setView} />
      </header>
      {r.error && <Failed text={r.error} retry={r.reload} />}
      {view === 'cards'
        ? <div className="lanes">{LANES.map((l) => <Lane key={l.title} {...l} rows={rows?.filter(l.match)} loading={r.loading} onOpen={setOpen} />)}</div>
        : <>
          {r.loading && <Loading rows={6} />}
          {rows?.length === 0 && <Empty title="Keine Aufträge gefunden" />}
          {!!rows?.length && <Table rows={rows.slice(0, max)} cols={COLS} id={(w) => w.id} onOpen={setOpen} />}
          <MoreButton total={rows?.length ?? 0} shown={max} onMore={() => setMax(max + 50)} />
        </>}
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
      <DeleteButton target={{ kind: 'order', id: w.id, name: w.summary ? `${w.number}, ${w.summary}` : w.number }} onDeleted={onClose} />
      {w.ticket && <button className="btn" onClick={() => { onClose(); go({ to: 'ticket', id: w.ticket!.id }); }}><TicketDiagonalRegular />Ticket öffnen</button>}
      <button className="btn primary" onClick={() => { onClose(); go({ to: 'board', itemId: w.id }); }}><CalendarLtrRegular />{w.systemStatus === WO.unscheduled ? 'Einplanen' : 'In der Plantafel zeigen'}</button>
    </>}>
      {w.summary && <p className="body-text">{w.summary}</p>}
      <AssetTile inDialog value={w.asset} customer={w.account} />
      <dl className="facts">
        <dt>Status</dt><dd>{w.statusName}</dd>
        <dt>Art</dt><dd>{w.type ?? '–'}</dd>
        <dt>Firma</dt><dd>{w.account?.name ?? '–'}</dd>
        <dt>Ticket</dt><dd>{w.ticket?.name ?? 'Ohne Ticket erstellt'}</dd>
        {(w.windowStart || w.windowEnd) && <><dt>Wunschzeit</dt><dd>{fmtDateTime(w.windowStart)} bis {fmtDateTime(w.windowEnd)}</dd></>}
        <dt>Erstellt</dt><dd>{fmtRelative(w.createdOn)}</dd>
      </dl>
    </Dialog>
  );
}
