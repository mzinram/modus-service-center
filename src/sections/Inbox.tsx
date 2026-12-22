import { useMemo, useState, type ReactNode } from 'react';
import DOMPurify from 'dompurify';
import { AddRegular, ArrowClockwiseRegular, ChatRegular, LinkRegular, MailRegular, TicketDiagonalRegular } from '@fluentui/react-icons';
import { useAction, useApp, useLoad, useView } from '../app-context';
import { fmtDateTime, fmtRelative } from '../format';
import type { InboxItem, InboxKind, Ref } from '../types';
import { Dialog, Empty, Failed, Field, Loading, Lookup, MoreButton, Table, ViewToggle, type Column } from '../ui';
import { NewTicketDialog } from '../components/NewTicketDialog';

const KINDS: { kind: InboxKind; label: string; empty: string; icon: ReactNode }[] = [
  { kind: 'email', label: 'E-Mails', empty: 'Keine E-Mails.', icon: <MailRegular /> },
  { kind: 'case', label: 'Anfragen', empty: 'Keine offenen Anfragen.', icon: <TicketDiagonalRegular /> },
  { kind: 'conversation', label: 'Unterhaltungen', empty: 'Keine Unterhaltungen.', icon: <ChatRegular /> },
];

type Loaded = { data?: InboxItem[]; error?: string; loading: boolean; reload: () => void };
const COLS: Column<InboxItem>[] = [
  { label: 'Betreff', w: 36, cell: (i) => i.title },
  { label: 'Von', w: 24, cell: (i) => i.from ?? 'Unbekannt' },
  { label: 'Kanal', w: 13, cell: (i) => <span className="channel">{KINDS.find((k) => k.kind === i.kind)!.icon}{i.kind === 'email' ? 'E-Mail' : i.kind === 'case' ? 'Anfrage' : i.channel ?? 'Unterhaltung'}</span> },
  { label: 'Ticket', w: 15, cell: (i) => (i.ticket ? <span className="tag tag-green">{i.ticket.name}</span> : <span className="tag tag-amber">Ohne Ticket</span>) },
  { label: 'Eingegangen', w: 12, cell: (i) => fmtRelative(i.date) },
];

export function Inbox() {
  const { data, go, refresh } = useApp();
  const [view, setView] = useView('inbox');
  const [openOnly, setOpenOnly] = useState(false);
  const [only, setOnly] = useState<InboxKind | ''>('');
  const [max, setMax] = useState(25);
  const [item, setItem] = useState<InboxItem>();
  // Jeder Kanal lädt für sich: fehlt für einen die Berechtigung, bleiben die anderen nutzbar
  const src: Record<InboxKind, Loaded> = {
    email: useLoad(() => data.inbox('email'), 'email', true),
    case: useLoad(() => data.inbox('case'), 'case', true),
    conversation: useLoad(() => data.inbox('conversation'), 'conversation', true),
  };
  const kinds = KINDS.filter((k) => !only || k.kind === only);
  const rowsOf = (k: InboxKind) => src[k].data?.filter((i) => !openOnly || k === 'case' || !i.ticket).sort((a, b) => b.date.localeCompare(a.date));
  const all = kinds.flatMap((k) => rowsOf(k.kind) ?? []).sort((a, b) => b.date.localeCompare(a.date));
  const loading = kinds.some((k) => src[k.kind].loading);
  const open = (i: InboxItem) => (i.kind === 'case' ? go({ to: 'ticket', id: i.id }) : setItem(i));
  return (
    <section id="inbox" className="band inbox" aria-labelledby="inbox-h">
      <header className="band-head">
        <h2 id="inbox-h">Eingang</h2>
        <label className="check"><input type="checkbox" checked={openOnly} onChange={(e) => setOpenOnly(e.target.checked)} />Nur ohne Ticket</label>
        <select aria-label="Kanal" value={only} onChange={(e) => { setOnly(e.target.value as InboxKind | ''); setMax(25); }}><option value="">Alle Kanäle</option>{KINDS.map((k) => <option key={k.kind} value={k.kind}>{k.label}</option>)}</select>
        <ViewToggle view={view} onChange={setView} />
        <button className="icon-btn" onClick={refresh} aria-label="Aktualisieren" title="Aktualisieren"><ArrowClockwiseRegular /></button>
      </header>
      {view === 'cards'
        ? <div className="lanes">{kinds.map((k) => <Channel key={k.kind} {...k} src={src[k.kind]} rows={rowsOf(k.kind)} onOpen={open} />)}</div>
        : <>
          {kinds.map((k) => src[k.kind].error && <Failed key={k.kind} text={`${k.label}: ${src[k.kind].error}`} retry={src[k.kind].reload} />)}
          {loading && <Loading rows={6} />}
          {!loading && !all.length && <Empty title="Hier liegt nichts" />}
          {!loading && !!all.length && <Table rows={all.slice(0, max)} cols={COLS} id={(i) => i.kind + i.id} onOpen={open} />}
          {!loading && <MoreButton total={all.length} shown={max} onMore={() => setMax(max + 50)} />}
        </>}
      {item && <Reader item={item} onClose={() => setItem(undefined)} />}
    </section>
  );
}

function Channel({ kind, label, empty, icon, src, rows, onOpen }: (typeof KINDS)[number] & { src: Loaded; rows?: InboxItem[]; onOpen: (i: InboxItem) => void }) {
  const [max, setMax] = useState(8);
  return (
    <section className={`lane lane-${kind}`} aria-label={label}>
      <h3>{icon}{label}<span className="count">{rows ? `${rows.length}${src.data!.length >= 100 ? '+' : ''}` : '–'}</span></h3>
      {src.error && <Failed text={src.error} retry={src.reload} />}
      {src.loading && <Loading rows={5} />}
      {rows?.length === 0 && <p className="muted">{empty}</p>}
      <ul>{rows?.slice(0, max).map((i) => (
        <li key={i.id}><button className="card" onClick={() => onOpen(i)}>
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
