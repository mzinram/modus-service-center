import { useMemo, useState } from 'react';
import DOMPurify from 'dompurify';
import { AddRegular, ArrowClockwiseRegular, ChatRegular, LinkRegular, MailRegular, TicketDiagonalRegular } from '@fluentui/react-icons';
import { useAction, useApp, useLoad } from '../app-context';
import { fmtDateTime, fmtRelative } from '../format';
import type { InboxItem, InboxKind, Ref } from '../types';
import { Dialog, Empty, Failed, Field, Loading, Lookup } from '../ui';
import { NewTicketDialog } from '../components/NewTicketDialog';

const KINDS: { kind: InboxKind; label: string; empty: string }[] = [
  { kind: 'email', label: 'E-Mails', empty: 'Keine eingegangenen E-Mails' },
  { kind: 'case', label: 'Anfragen', empty: 'Keine offenen Anfragen' },
  { kind: 'conversation', label: 'Unterhaltungen', empty: 'Keine Unterhaltungen' },
];
const ICON = { email: <MailRegular />, case: <TicketDiagonalRegular />, conversation: <ChatRegular /> };

export function InboxPage() {
  const { data } = useApp();
  const [tab, setTab] = useState<InboxKind | 'all'>('all');
  const [openOnly, setOpenOnly] = useState(false);
  const [selected, setSelected] = useState<string>();
  // Jeder Kanal lädt für sich: fehlt für einen die Berechtigung, bleiben die anderen nutzbar
  const email = useLoad(() => data.inbox('email'), 'email');
  const cases = useLoad(() => data.inbox('case'), 'case');
  const conv = useLoad(() => data.inbox('conversation'), 'conversation');
  const src = { email, case: cases, conversation: conv };
  const shown = KINDS.filter((k) => tab === 'all' || k.kind === tab);

  const items = shown.flatMap((k) => src[k.kind].data ?? [])
    .filter((i) => !openOnly || !i.ticket || i.kind === 'case')
    .sort((a, b) => b.date.localeCompare(a.date));
  const loading = shown.some((k) => src[k.kind].loading);
  const current = items.find((i) => i.kind + i.id === selected);
  const reload = () => { email.reload(); cases.reload(); conv.reload(); };

  return (
    <div className="page">
      <header className="page-head">
        <h1>Eingang</h1>
        <div className="tabs" role="tablist">
          <button role="tab" aria-selected={tab === 'all'} onClick={() => setTab('all')}>Alle</button>
          {KINDS.map((k) => (
            <button key={k.kind} role="tab" aria-selected={tab === k.kind} onClick={() => setTab(k.kind)}>{k.label}<span className="count">{src[k.kind].data?.length ?? '–'}</span></button>
          ))}
        </div>
        <label className="check"><input type="checkbox" checked={openOnly} onChange={(e) => setOpenOnly(e.target.checked)} />Nur ohne Ticket</label>
        <button className="icon-btn" onClick={reload} aria-label="Aktualisieren" title="Aktualisieren"><ArrowClockwiseRegular /></button>
      </header>
      <div className={`split${current ? ' has-detail' : ''}`}>
        <section className="inbox-list" aria-label="Eingänge">
          {shown.map((k) => src[k.kind].error && <Failed key={k.kind} text={`${k.label}: ${src[k.kind].error}`} retry={src[k.kind].reload} />)}
          {items.map((i) => (
            <button key={i.kind + i.id} className={`inbox-item${current === i ? ' selected' : ''}`} onClick={() => setSelected(i.kind + i.id)}>
              <span className={`kind kind-${i.kind}`}>{ICON[i.kind]}</span>
              <span className="inbox-text">
                <span className="line"><strong>{i.from ?? 'Unbekannter Absender'}</strong><time>{fmtRelative(i.date)}</time></span>
                <span className="subject">{i.title}</span>
                <span className="preview">{i.preview}</span>
              </span>
              {i.ticket && i.kind !== 'case' && <span className="tag tag-green">{i.ticket.name}</span>}
            </button>
          ))}
          {loading && <Loading />}
          {!loading && !items.length && !shown.some((k) => src[k.kind].error) && <Empty title={tab === 'all' ? 'Der Eingang ist leer' : KINDS.find((k) => k.kind === tab)!.empty} />}
        </section>
        <section className="inbox-detail" aria-label="Vorschau">
          {current ? <Detail key={current.id} item={current} onBack={() => setSelected(undefined)} onLinked={src[current.kind].reload} /> : <Empty title="Nichts ausgewählt">Wähle links einen Eingang, um ihn zu lesen und weiterzuverarbeiten.</Empty>}
        </section>
      </div>
    </div>
  );
}

function Detail({ item, onBack, onLinked }: { item: InboxItem; onBack: () => void; onLinked: () => void }) {
  const { go } = useApp();
  const [dialog, setDialog] = useState<'new' | 'link'>();
  return (
    <article>
      <button className="btn back" onClick={onBack}>Zurück zur Liste</button>
      <header className="detail-head">
        <h2>{item.title}</h2>
        <p className="muted">{[item.from, fmtDateTime(item.date), item.channel, item.status, item.owner && `Besitzer: ${item.owner}`].filter(Boolean).join(' · ')}</p>
        <div className="actions">
          {item.ticket
            ? <button className="btn primary" onClick={() => go({ page: 'ticket', id: item.ticket!.id })}><TicketDiagonalRegular />Ticket {item.ticket.name} öffnen</button>
            : <>
              <button className="btn primary" onClick={() => setDialog('new')}><AddRegular />Ticket erstellen</button>
              <button className="btn" onClick={() => setDialog('link')}><LinkRegular />Mit Ticket verknüpfen</button>
            </>}
        </div>
      </header>
      {item.kind === 'email' ? <EmailBody id={item.id} /> : <p className="body-text">{item.preview || 'Keine Beschreibung vorhanden.'}</p>}
      {dialog === 'new' && <NewTicketDialog source={item} onClose={() => setDialog(undefined)} />}
      {dialog === 'link' && <LinkDialog item={item} onClose={() => setDialog(undefined)} onDone={() => { setDialog(undefined); onLinked(); }} />}
    </article>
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
