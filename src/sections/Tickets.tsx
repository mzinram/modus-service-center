import { useState } from 'react';
import { DismissRegular, SearchRegular, WarningRegular } from '@fluentui/react-icons';
import { useApp, useDebounced, useLoad, useView, type TicketFilter } from '../app-context';
import { ACTIVE_STATUS, PRIORITY } from '../config';
import { fmtRelative } from '../format';
import type { Ticket, TicketScope } from '../types';
import { Avatar, DueTag, Empty, Failed, Loading, MoreButton, Priority, StatusTag, Table, ViewToggle, type Column } from '../ui';

const SCOPES: { id: TicketScope; label: string }[] = [
  { id: 'mine', label: 'Bei mir' }, { id: 'active', label: 'Alle offenen' }, { id: 'teams', label: 'Meine Teams' }, { id: 'closed', label: 'Abgeschlossen' },
];
const COLS: Column<Ticket>[] = [
  { label: 'Ticket', w: 21, cell: (t) => t.title },
  { label: 'Nummer', w: 11, cell: (t) => t.number },
  { label: 'Kunde', w: 15, cell: (t) => t.customer?.name ?? '–' },
  { label: 'Priorität', w: 9, cell: (t) => (t.escalated ? <span className="escalated"><WarningRegular />Eskaliert</span> : <Priority value={t.priority} />) },
  { label: 'Status', w: 12, cell: (t) => <StatusTag t={t} /> },
  { label: 'Fälligkeit', w: 12, cell: (t) => <DueTag t={t} /> },
  { label: 'Besitzer', w: 10, cell: (t) => t.owner?.name ?? '–' },
  { label: 'Erstellt', w: 10, cell: (t) => fmtRelative(t.createdOn) },
];
type Sort = 'new' | 'prio' | 'due';

export function Tickets({ filter }: { filter?: TicketFilter }) {
  const { data, go } = useApp();
  const [view, setView] = useView('tickets');
  const [scope, setScope] = useState<TicketScope>(filter?.scope ?? 'mine');
  const [q, setQ] = useState('');
  const [prio, setPrio] = useState(0);
  const [status, setStatus] = useState(filter?.status ?? 0);
  const [customer, setCustomer] = useState(filter?.customer);
  const [sort, setSort] = useState<Sort>('new');
  const [max, setMax] = useState(18);
  const dq = useDebounced(q.trim());
  const r = useLoad(() => data.tickets(scope, dq), `${scope}|${dq}`, true);
  const rows = r.data?.filter((t) => (!prio || t.priority === prio) && (!status || t.status === status) && (!customer || (t.customer?.id ?? '') === customer.id)).sort((a, b) =>
    (sort === 'prio' ? a.priority - b.priority : sort === 'due' ? (a.resolveBy ?? '9').localeCompare(b.resolveBy ?? '9') : 0) || b.createdOn.localeCompare(a.createdOn));

  return (
    <section id="tickets" className="band ticket-band" aria-labelledby="tickets-h">
      <header className="band-head">
        <h2 id="tickets-h">Tickets</h2>
        <ViewToggle view={view} onChange={setView} />
        <div className="filters">
        <div className="tabs" role="tablist">{SCOPES.map((s) => <button key={s.id} role="tab" aria-selected={scope === s.id} onClick={() => { setScope(s.id); setMax(18); if (s.id === 'closed') setStatus(0); }}>{s.label}</button>)}</div>
        <div className="search"><SearchRegular /><input type="search" aria-label="Tickets durchsuchen" placeholder="Nummer, Titel oder Kunde" value={q} onChange={(e) => setQ(e.target.value)} /></div>
        {customer && <button className="btn chip" aria-label={`Kundenfilter ${customer.name} entfernen`} onClick={() => setCustomer(undefined)}><span>{customer.name}</span><DismissRegular /></button>}
        {scope !== 'closed' && <select aria-label="Status filtern" value={status} onChange={(e) => setStatus(+e.target.value)}><option value={0}>Alle Status</option>{Object.entries(ACTIVE_STATUS).map(([k, v]) => <option key={k} value={k}>{v}</option>)}</select>}
        <select aria-label="Priorität filtern" value={prio} onChange={(e) => setPrio(+e.target.value)}><option value={0}>Alle Prioritäten</option>{Object.entries(PRIORITY).map(([k, v]) => <option key={k} value={k}>{v}</option>)}</select>
        <select aria-label="Sortierung" value={sort} onChange={(e) => setSort(e.target.value as Sort)}><option value="new">Neueste zuerst</option><option value="prio">Nach Priorität</option><option value="due">Nach Fälligkeit</option></select>
        </div>
      </header>
      {r.error && <Failed text={r.error} retry={r.reload} />}
      {r.loading && <Loading rows={6} />}
      {rows?.length === 0 && <Empty title="Keine Tickets gefunden">{dq || prio || status || customer ? 'Ändere die Suche oder den Filter.' : 'In dieser Ansicht liegt gerade nichts an.'}</Empty>}
      {!!rows?.length && (view === 'list'
        ? <Table rows={rows.slice(0, max)} cols={COLS} id={(t) => t.id} onOpen={(t) => go({ to: 'ticket', id: t.id })} />
        : <ul className="ticket-cards">{rows.slice(0, max).map((t) => <li key={t.id}><Card t={t} /></li>)}</ul>)}
      <MoreButton total={rows?.length ?? 0} shown={max} onMore={() => setMax(max + 36)} />
      {rows && rows.length >= 250 && <p className="muted">Geladen sind die neuesten 250 Tickets. Nutze die Suche für ältere.</p>}
    </section>
  );
}

function Card({ t }: { t: Ticket }) {
  const { go } = useApp();
  return (
    <button className={`card ticket-card${t.escalated ? ' hot' : ''}`} onClick={() => go({ to: 'ticket', id: t.id })}>
      <span className="line"><StatusTag t={t} />{t.escalated ? <span className="escalated"><WarningRegular />Eskaliert</span> : <Priority value={t.priority} />}</span>
      <span className="card-title">{t.title}</span>
      <span className="clip">{t.customer?.name ?? 'Ohne Kunde'}</span>
      <span className="card-foot"><Avatar name={t.owner?.name} team={t.owner?.type === 'team'} /><small>{t.owner?.name ?? 'Ohne Besitzer'}<br />{t.number}, {fmtRelative(t.createdOn)}</small>{t.state === 0 && t.resolveBy && <DueTag t={t} />}</span>
    </button>
  );
}
