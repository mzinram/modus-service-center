import { useState } from 'react';
import { CalendarLtrRegular, EditRegular, SearchRegular, TicketDiagonalRegular } from '@fluentui/react-icons';
import { useAction, useApp, useLoad, useView } from '../app-context';
import { WO } from '../config';
import { fmtDateTime, fmtRelative, orderText, orderTitle } from '../format';
import { DeleteButton } from '../components/DeleteDialog';
import { AssetTile } from '../components/AssetTile';
import type { WorkOrder } from '../types';
import { Dialog, Empty, Failed, Field, Loading, MoreButton, Table, ViewToggle, type Column } from '../ui';

const LANES: { title: string; empty: string; match: (w: WorkOrder) => boolean }[] = [
  { title: 'Einzuplanen', empty: 'Alles hat einen Termin.', match: (w) => w.systemStatus === WO.unscheduled },
  { title: 'Eingeplant', empty: 'Kein Auftrag eingeplant.', match: (w) => w.systemStatus === WO.scheduled },
  { title: 'In Arbeit oder wartend', empty: 'Gerade ist nichts in Arbeit.', match: (w) => w.systemStatus !== WO.unscheduled && w.systemStatus !== WO.scheduled },
];

const COLS: Column<WorkOrder>[] = [
  { label: 'Bezeichnung', w: 20, cell: (w) => <strong>{orderTitle(w) ?? w.number}</strong> },
  { label: 'Auftrag', w: 8, cell: (w) => w.number },
  { label: 'Firma', w: 17, cell: (w) => w.account?.name ?? '–' },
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
  const rows = r.data?.filter((w) => `${w.number} ${w.summary} ${w.incident} ${w.account?.name} ${w.asset?.name} ${w.type}`.toLowerCase().includes(q.trim().toLowerCase()));
  return (
    <section id="orders" className="band orders" aria-labelledby="orders-h">
      <header className="band-head">
        <h2 id="orders-h">Aufträge</h2>
        <div className="search"><SearchRegular /><input type="search" aria-label="Aufträge durchsuchen" placeholder="Auftrag, Firma oder Anlage" value={q} onChange={(e) => setQ(e.target.value)} /></div>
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
      {open && <OrderDialog w={r.data?.find((w) => w.id === open.id) ?? open} onClose={() => setOpen(undefined)} />}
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
          <span className="line"><strong>{orderTitle(w) ?? w.number}</strong><small>{w.systemStatus === WO.unscheduled || w.systemStatus === WO.scheduled ? w.type : w.statusName}</small></span>
          <span className="clip">{[orderTitle(w) && w.number, w.account?.name ?? 'Ohne Firma'].filter(Boolean).join(' · ')}</span>
        </button></li>))}</ul>
      <MoreButton total={rows?.length ?? 0} shown={max} onMore={() => setMax(max + 15)} />
    </section>
  );
}

function OrderDialog({ w, onClose }: { w: WorkOrder; onClose: () => void }) {
  const { go } = useApp();
  const [edit, setEdit] = useState(false);
  const title = orderTitle(w), text = orderText(w);
  if (edit) return <OrderTextDialog w={w} onClose={() => setEdit(false)} />;
  return (
    <Dialog title={title ?? `Arbeitsauftrag ${w.number}`} onClose={onClose} footer={<>
      <DeleteButton target={{ kind: 'order', id: w.id, name: title ? `${w.number}, ${title}` : w.number }} onDeleted={onClose} />
      {w.ticket && <button className="btn" onClick={() => { onClose(); go({ to: 'ticket', id: w.ticket!.id }); }}><TicketDiagonalRegular />Ticket öffnen</button>}
      <button className="btn primary" onClick={() => { onClose(); go({ to: 'board', itemId: w.id }); }}><CalendarLtrRegular />{w.systemStatus === WO.unscheduled ? 'Einplanen' : 'In der Plantafel zeigen'}</button>
    </>}>
      {text && <p className="body-text">{text}</p>}
      <p><button className="btn small" onClick={() => setEdit(true)}><EditRegular />Bezeichnung und Beschreibung</button></p>
      <AssetTile inDialog value={w.asset} customer={w.account} />
      <dl className="facts">
        <dt>Nummer</dt><dd>{w.number}</dd>
        {w.incident && <><dt>Vorfalltyp</dt><dd>{w.incident}</dd></>}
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

/** Beides steht im selben Feld des Auftrags und erscheint in MODUS Service als Überschrift und Text. */
function OrderTextDialog({ w, onClose }: { w: WorkOrder; onClose: () => void }) {
  const { data } = useApp();
  const { busy, run } = useAction();
  const [title, setTitle] = useState(orderTitle(w) ?? '');
  const [text, setText] = useState(orderText(w) ?? '');
  const save = async () => { if (await run(() => data.setOrderText(w.id, title, text), 'Bezeichnung gespeichert')) onClose(); };
  return (
    <Dialog title={`Arbeitsauftrag ${w.number}`} onClose={onClose} footer={<>
      <button className="btn" onClick={onClose}>Abbrechen</button>
      <button className="btn primary" disabled={busy || !title.trim()} onClick={save}>Speichern</button>
    </>}>
      <Field label="Bezeichnung *" hint="Steht in der Plantafel und bei der Technik an erster Stelle.">{(id) => <input id={id} maxLength={200} value={title} onChange={(e) => setTitle(e.target.value)} />}</Field>
      <Field label="Beschreibung">{(id) => <textarea id={id} rows={6} maxLength={1500} value={text} onChange={(e) => setText(e.target.value)} />}</Field>
    </Dialog>
  );
}
