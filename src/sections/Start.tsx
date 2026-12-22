import { useState, type ReactNode } from 'react';
import { ArrowRightRegular, CalendarLtrRegular, MailInboxRegular, TicketDiagonalRegular, WarningRegular, WrenchRegular } from '@fluentui/react-icons';
import { useApp, useLoad, type Route } from '../app-context';
import type { Ticket } from '../types';
import { DueTag, Failed, Loading, Lookup, Priority } from '../ui';

const isLate = (t: Ticket) => !!t.resolveBy && Date.parse(t.resolveBy) < Date.now();
const rank = (t: Ticket) => (t.escalated ? 0 : isLate(t) ? 1 : 1 + t.priority);

/** Einstieg: Begrüßung, Suche, die dringendsten Tickets und die Bereiche als Menü mit ihren Zahlen. */
export function Start() {
  const { data, me, go } = useApp();
  const [today] = useState(() => { const from = new Date(); from.setHours(0, 0, 0, 0); const to = new Date(from); to.setDate(to.getDate() + 1); return [from.toISOString(), to.toISOString()]; });
  const [hour] = useState(() => new Date().getHours());
  const mails = useLoad(() => data.inbox('email'), 'email', true);
  const mine = useLoad(() => data.tickets('mine', ''), 'mine', true);
  const reqs = useLoad(() => data.requirements(), 'reqs', true);
  const books = useLoad(() => data.bookings(today[0], today[1]), today[0], true);

  const first = [...(mine.data ?? [])].sort((a, b) => rank(a) - rank(b) || (a.resolveBy ?? '9').localeCompare(b.resolveBy ?? '9') || b.createdOn.localeCompare(a.createdOn)).slice(0, 4);
  const late = mine.data?.filter(isLate).length ?? 0;
  const open = mails.data?.filter((m) => !m.ticket).length;
  const tiles: { to: 'inbox' | 'tickets' | 'orders' | 'board'; title: string; icon: ReactNode; n?: number | string; text: string; error?: string }[] = [
    { to: 'inbox', title: 'Eingang', icon: <MailInboxRegular />, n: open === undefined ? undefined : `${open}${mails.data!.length >= 100 ? '+' : ''}`, text: open === 1 ? 'E-Mail ohne Ticket' : 'E-Mails ohne Ticket', error: mails.error },
    { to: 'tickets', title: 'Tickets', icon: <TicketDiagonalRegular />, n: mine.data?.length, text: late ? `bei dir, ${late} überfällig` : 'bei dir in Arbeit', error: mine.error },
    { to: 'orders', title: 'Aufträge', icon: <WrenchRegular />, n: reqs.data?.length, text: 'warten auf einen Termin', error: reqs.error },
    { to: 'board', title: 'Plantafel', icon: <CalendarLtrRegular />, n: books.data?.length, text: books.data?.length === 1 ? 'Einsatz heute' : 'Einsätze heute', error: books.error },
  ];
  const search = async (q: string) => (await data.tickets('active', q)).slice(0, 12).map((t) => ({ id: t.id, name: `${t.title} (${t.number})` }));

  return (
    <section id="start" className="start" aria-label="Start">
      <div className="start-in">
        <div className="hello">
          <p>{new Date().toLocaleDateString('de-DE', { weekday: 'long', day: 'numeric', month: 'long' })}</p>
          <h1>{hour < 11 ? 'Guten Morgen' : hour < 18 ? 'Guten Tag' : 'Guten Abend'}, {me.name.split(/\s+/)[0]}</h1>
          <label htmlFor="global-search">Welches Ticket suchst du?</label>
          <Lookup id="global-search" onChange={(t) => t && go({ to: 'ticket', id: t.id })} search={search} placeholder="Nummer, Titel oder Kunde" />
        </div>
        <section className="first" aria-label="Das zuerst">
          <h2>Das zuerst</h2>
          {mine.error && <Failed text={mine.error} retry={mine.reload} />}
          {mine.loading && <Loading rows={4} />}
          {mine.data && !first.length && <p>Bei dir liegt gerade kein offenes Ticket.</p>}
          <ul>{first.map((t) => (
            <li key={t.id}><button onClick={() => go({ to: 'ticket', id: t.id })}>
              <span><strong>{t.title}</strong><small>{t.customer?.name ?? 'Ohne Kunde'}</small></span>
              {t.escalated ? <span className="escalated"><WarningRegular />Eskaliert</span> : t.resolveBy ? <DueTag t={t} /> : <Priority value={t.priority} />}
            </button></li>))}</ul>
        </section>
        <div className="tiles">{tiles.map((x) => (
          <button key={x.to} className={`tile tile-${x.to}`} onClick={() => go({ to: x.to } as Route)}>
            <span className="tile-title">{x.icon}{x.title}<ArrowRightRegular className="arrow" /></span>
            <span className="figure">{x.n ?? '–'}</span>
            <span>{x.error ? 'Nicht abrufbar' : x.text}</span>
          </button>))}</div>
      </div>
    </section>
  );
}
