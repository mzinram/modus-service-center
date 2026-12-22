import { useState } from 'react';
import { useApp, useLoad, type TicketFilter } from '../app-context';
import { ACTIVE_STATUS, PRIORITY } from '../config';
import type { Ticket } from '../types';
import { Failed, Loading } from '../ui';
import { BarChart } from './BarChart';

const TOP = 5;
const byPriority = (list: Ticket[]) => Object.entries(PRIORITY).map(([k, name]) => [list.filter((t) => t.priority === +k).length, name] as const).filter(([n]) => n).map(([n, name]) => `${n} ${name}`).join(', ');

/** Offene Tickets nach Status und Kunde. Ein Klick führt zur passenden Liste, bei einem einzelnen Ticket direkt hinein. */
export function TicketCharts() {
  const { data, go } = useApp();
  const [scope, setScope] = useState<'active' | 'mine'>('active');
  const r = useLoad(() => data.tickets(scope, ''), `charts-${scope}`, true);
  const rows = r.data ?? [];
  const open = (list: Ticket[], filter: TicketFilter) => go(list.length === 1 ? { to: 'ticket', id: list[0].id } : { to: 'tickets', filter: { scope, ...filter } });

  const customers = new Map<string, { name: string; list: Ticket[] }>();
  for (const t of rows) { const k = t.customer?.id ?? ''; const c = customers.get(k) ?? { name: t.customer?.name ?? 'Ohne Kunde', list: [] }; c.list.push(t); customers.set(k, c); }
  const top = [...customers].sort((a, b) => b[1].list.length - a[1].list.length || a[1].name.localeCompare(b[1].name, 'de'));

  return (
    <section className="charts" aria-label="Auswertung">
      <header><h2>Offene Tickets</h2>
        <div className="tabs" role="group" aria-label="Tickets auswerten">{([['active', 'Alle'], ['mine', 'Bei mir']] as const).map(([k, name]) => <button key={k} aria-pressed={scope === k} onClick={() => setScope(k)}>{name}</button>)}</div>
      </header>
      {r.error ? <Failed text={r.error} retry={r.reload} /> : !r.data ? <Loading rows={4} /> : !rows.length ? <p>Es gibt gerade keine offenen Tickets.</p> : <div className="chart-pair">
        <BarChart title="Nach Status" bars={Object.entries(ACTIVE_STATUS).map(([k, name]) => { const list = rows.filter((t) => t.status === +k); return { key: k, label: name, n: list.length, hint: byPriority(list), onOpen: () => open(list, { status: +k }) }; })} />
        <BarChart title="Nach Kunde" bars={top.slice(0, TOP).map(([id, c]) => ({ key: id, label: c.name, n: c.list.length, hint: byPriority(c.list), onOpen: () => open(c.list, { customer: { id, name: c.name } }) }))}
          note={top.length > TOP ? `Die ${TOP} Kunden mit den meisten Tickets, von ${top.length}` : undefined} />
      </div>}
      {rows.length >= 250 && <p className="muted">Ausgewertet sind die neuesten 250 Tickets.</p>}
    </section>
  );
}
