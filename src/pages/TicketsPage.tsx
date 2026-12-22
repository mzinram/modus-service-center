import { useState } from 'react';
import { AddRegular, ArrowClockwiseRegular, SearchRegular, WarningRegular } from '@fluentui/react-icons';
import { useApp, useDebounced, useLoad } from '../app-context';
import { PRIORITY } from '../config';
import { fmtRelative } from '../format';
import type { TicketScope } from '../types';
import { Avatar, DueTag, Empty, Failed, Loading, Priority, StatusTag } from '../ui';
import { NewTicketDialog } from '../components/NewTicketDialog';

const SCOPES: { id: TicketScope; label: string }[] = [
  { id: 'mine', label: 'Meine Tickets' }, { id: 'active', label: 'Alle aktiven' }, { id: 'teams', label: 'Meine Teams' }, { id: 'closed', label: 'Abgeschlossen' },
];
type Sort = 'new' | 'prio' | 'due';

export function TicketsPage() {
  const { data, go } = useApp();
  const [scope, setScope] = useState<TicketScope>('mine');
  const [q, setQ] = useState('');
  const [prio, setPrio] = useState(0);
  const [sort, setSort] = useState<Sort>('new');
  const [create, setCreate] = useState(false);
  const dq = useDebounced(q.trim());
  const r = useLoad(() => data.tickets(scope, dq), `${scope}|${dq}`);
  const rows = r.data?.filter((t) => !prio || t.priority === prio).sort((a, b) =>
    (sort === 'prio' ? a.priority - b.priority : sort === 'due' ? (a.resolveBy ?? '9').localeCompare(b.resolveBy ?? '9') : 0) || b.createdOn.localeCompare(a.createdOn));

  return (
    <div className="page">
      <header className="page-head">
        <h1>Tickets</h1>
        <div className="tabs" role="tablist">{SCOPES.map((s) => <button key={s.id} role="tab" aria-selected={scope === s.id} onClick={() => setScope(s.id)}>{s.label}</button>)}</div>
        <button className="btn primary push" onClick={() => setCreate(true)}><AddRegular />Neues Ticket</button>
      </header>
      <div className="toolbar">
        <div className="search"><SearchRegular /><input type="search" aria-label="Tickets durchsuchen" placeholder="Nummer, Titel oder Kunde" value={q} onChange={(e) => setQ(e.target.value)} /></div>
        <select aria-label="Priorität filtern" value={prio} onChange={(e) => setPrio(+e.target.value)}><option value={0}>Alle Prioritäten</option>{Object.entries(PRIORITY).map(([k, v]) => <option key={k} value={k}>{v}</option>)}</select>
        <select aria-label="Sortierung" value={sort} onChange={(e) => setSort(e.target.value as Sort)}><option value="new">Neueste zuerst</option><option value="prio">Nach Priorität</option><option value="due">Nach Fälligkeit</option></select>
        <span className="muted">{rows && (rows.length >= 250 ? 'Die neuesten 250 Tickets' : `${rows.length} ${rows.length === 1 ? 'Ticket' : 'Tickets'}`)}</span>
        <button className="icon-btn" onClick={r.reload} aria-label="Aktualisieren" title="Aktualisieren"><ArrowClockwiseRegular /></button>
      </div>
      <div className="scroll">
        {r.error && <Failed text={r.error} retry={r.reload} />}
        {r.loading && <Loading rows={8} />}
        {rows?.length === 0 && <Empty title="Keine Tickets gefunden">{dq || prio ? 'Ändere die Suche oder den Filter.' : 'In dieser Ansicht liegt gerade nichts an.'}</Empty>}
        {!!rows?.length && (
          <table className="tickets">
            <thead><tr><th>Ticket</th><th>Kunde</th><th>Priorität</th><th>Status</th><th>Fällig</th><th>Besitzer</th><th>Erstellt</th></tr></thead>
            <tbody>
              {rows.map((t) => (
                <tr key={t.id} onClick={() => go({ page: 'ticket', id: t.id })}>
                  <td><button className="link-title" onClick={(e) => { e.stopPropagation(); go({ page: 'ticket', id: t.id }); }}>{t.title}</button><small>{t.number}{t.escalated && <span className="escalated"><WarningRegular />Eskaliert</span>}</small></td>
                  <td>{t.customer?.name ?? '–'}</td>
                  <td><Priority value={t.priority} /></td>
                  <td><StatusTag t={t} /></td>
                  <td><DueTag t={t} /></td>
                  <td><span className="owner"><Avatar name={t.owner?.name} team={t.owner?.type === 'team'} />{t.owner?.name ?? '–'}</span></td>
                  <td>{fmtRelative(t.createdOn)}</td>
                </tr>
              ))}
            </tbody>
          </table>
        )}
      </div>
      {create && <NewTicketDialog onClose={() => setCreate(false)} />}
    </div>
  );
}
