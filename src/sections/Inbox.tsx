import { useMemo, useState, type ReactNode } from 'react';
import DOMPurify from 'dompurify';
import { AddRegular, ArrowClockwiseRegular, ChatRegular, LinkRegular, MailRegular, TicketDiagonalRegular } from '@fluentui/react-icons';
import { useAction, useApp, useLoad } from '../app-context';
import { fmtDateTime, fmtRelative } from '../format';
import type { InboxItem, InboxKind, Ref } from '../types';
import { Dialog, Failed, Field, Loading, Lookup, MoreButton } from '../ui';
import { NewTicketDialog } from '../components/NewTicketDialog';

const KINDS: { kind: InboxKind; label: string; empty: string; icon: ReactNode }[] = [
  { kind: 'email', label: 'E-Mails', empty: 'Keine E-Mails.', icon: <MailRegular /> },
  { kind: 'case', label: 'Anfragen', empty: 'Keine offenen Anfragen.', icon: <TicketDiagonalRegular /> },
  { kind: 'conversation', label: 'Unterhaltungen', empty: 'Keine Unterhaltungen.', icon: <ChatRegular /> },
];

export function Inbox() {
  const { refresh } = useApp();
  const [openOnly, setOpenOnly] = useState(false);
  const [item, setItem] = useState<InboxItem>();
  return (
    <section id="inbox" className="band inbox" aria-labelledby="inbox-h">
      <header className="band-head">
        <h2 id="inbox-h">Eingang</h2>
        <label className="check"><input type="checkbox" checked={openOnly} onChange={(e) => setOpenOnly(e.target.checked)} />Nur ohne Ticket</label>
        <button className="btn" onClick={refresh}><ArrowClockwiseRegular />Aktualisieren</button>
      </header>
      <div className="lanes">{KINDS.map((k) => <Channel key={k.kind} {...k} openOnly={openOnly} onOpen={setItem} />)}</div>
      {item && <Reader item={item} onClose={() => setItem(undefined)} />}
    </section>
  );
}

/** Jeder Kanal lädt für sich: fehlt für einen die Berechtigung, bleiben die anderen nutzbar. */
function Channel({ kind, label, empty, icon, openOnly, onOpen }: (typeof KINDS)[number] & { openOnly: boolean; onOpen: (i: InboxItem) => void }) {
  const { data, go } = useApp();
  const [max, setMax] = useState(5);
  const r = useLoad(() => data.inbox(kind), kind, true);
  const rows = r.data?.filter((i) => !openOnly || kind === 'case' || !i.ticket).sort((a, b) => b.date.localeCompare(a.date));
  return (
    <section className={`lane lane-${kind}`} aria-label={label}>
      <h3>{icon}{label}<span className="count">{rows ? `${rows.length}${r.data!.length >= 100 ? '+' : ''}` : '–'}</span></h3>
      {r.error && <Failed text={r.error} retry={r.reload} />}
      {r.loading && <Loading rows={5} />}
      {rows?.length === 0 && <p className="muted">{empty}</p>}
      <ul>{rows?.slice(0, max).map((i) => (
        <li key={i.id}><button className="card" onClick={() => (i.kind === 'case' ? go({ to: 'ticket', id: i.id }) : onOpen(i))}>
          <span className="line"><small className="clip">{i.from ?? 'Unbekannter Absender'}</small><time>{fmtRelative(i.date)}</time></span>
          <span className="card-title">{i.title}</span>
          {i.preview && <span className="clip">{i.preview}</span>}
          {i.ticket && i.kind !== 'case' && <span className="tag tag-green">Ticket {i.ticket.name}</span>}
        </button></li>))}</ul>
      <MoreButton total={rows?.length ?? 0} shown={max} onMore={() => setMax(max + 15)} />
    </section>
  );
}

function Reader({ item, onClose }: { item: InboxItem; onClose: () => void }) {
  const { go } = useApp();
  const [dialog, setDialog] = useState<'new' | 'link'>();
  return (
    <Dialog title={item.title} onClose={onClose} sheet footer={item.ticket
      ? <button className="btn primary" onClick={() => { onClose(); go({ to: 'ticket', id: item.ticket!.id }); }}><TicketDiagonalRegular />Ticket {item.ticket.name} öffnen</button>
      : <>
        <button className="btn" onClick={() => setDialog('link')}><LinkRegular />Mit Ticket verknüpfen</button>
        <button className="btn primary" onClick={() => setDialog('new')}><AddRegular />Ticket erstellen</button>
      </>}>
      <p className="muted">{[item.from, fmtDateTime(item.date), item.channel, item.status, item.owner && `Besitzer: ${item.owner}`].filter(Boolean).join(' · ')}</p>
      {item.kind === 'email' ? <EmailBody id={item.id} /> : <p className="body-text">{item.preview || 'Keine Beschreibung vorhanden.'}</p>}
      {dialog === 'new' && <NewTicketDialog source={item} onClose={() => setDialog(undefined)} onCreated={onClose} />}
      {dialog === 'link' && <LinkDialog item={item} onClose={() => setDialog(undefined)} onDone={onClose} />}
    </Dialog>
  );
}

function EmailBody({ id }: { id: string }) {
  const { data } = useApp();
  const r = useLoad(() => data.email(id), id);
  const doc = useMemo(() => {
    if (!r.data) return '';
    // Fremdes HTML: bereinigen, keine Skripte, keine externen Bilder (Tracking), nur in isoliertem Rahmen anzeigen
    const clean = DOMPurify.sanitize(r.data.html, { FORBID_TAGS: ['style', 'form', 'input', 'button', 'iframe', 'link', 'meta', 'base'], FORBID_ATTR: ['srcset', 'background'] });
    const policy = "default-src 'none'; img-src data:; style-src 'unsafe-inline'";
    return `<!doctype html><meta http-equiv="Content-Security-Policy" content="${policy}"><style>body{font:15px/1.55 "Segoe UI",system-ui,sans-serif;color:#1a171b;margin:0;overflow-wrap:anywhere}img:not([src^="data:"]){display:none}</style>${clean}`;
  }, [r.data]);
  if (r.error) return <Failed text={r.error} retry={r.reload} />;
  if (!r.data) return <Loading rows={4} />;
  return (
    <>
      <dl className="mail-meta">
        <dt>Von</dt><dd>{r.data.from ?? '–'}</dd><dt>An</dt><dd>{r.data.to ?? '–'}</dd>
        {r.data.attachments > 0 && <><dt>Anhänge</dt><dd>{r.data.attachments}</dd></>}
      </dl>
      <iframe className="mail-frame" sandbox="" srcDoc={doc} title="Inhalt der E-Mail" />
    </>
  );
}

function LinkDialog({ item, onClose, onDone }: { item: InboxItem; onClose: () => void; onDone: () => void }) {
  const { data } = useApp();
  const { busy, run } = useAction();
  const [t, setT] = useState<Ref>();
  const search = async (q: string) => (await data.tickets('active', q)).slice(0, 20).map((x) => ({ id: x.id, name: `${x.number} · ${x.title}` }));
  return (
    <Dialog title="Mit Ticket verknüpfen" onClose={onClose} footer={<>
      <button className="btn" onClick={onClose}>Abbrechen</button>
      <button className="btn primary" disabled={!t || busy} onClick={async () => { if (await run(() => data.linkToTicket(item.kind, item.id, t!.id), 'Mit Ticket verknüpft')) onDone(); }}>Verknüpfen</button>
    </>}>
      <Field label="Ticket">{(id) => <Lookup id={id} value={t} onChange={setT} search={search} placeholder="Nummer oder Titel" />}</Field>
    </Dialog>
  );
}
