import { useState, type ReactNode } from 'react';
import {
  CalendarLtrRegular, CallRegular, CheckmarkCircleRegular, ClipboardTaskRegular, DocumentRegular, EditRegular, LinkRegular,
  MailRegular, NoteRegular, PersonSwapRegular, WarningRegular, WrenchRegular,
} from '@fluentui/react-icons';
import { useAction, useApp, useLoad } from './app-context';
import { CASE_TYPE, ORIGIN, WO } from './config';
import { fmtDateTime, fmtRelative, fromLocalInput } from './format';
import type { ActivityKind, Ticket, TicketPatch, TimelineItem } from './types';
import { Avatar, Dialog, DueTag, Empty, Failed, Loading, Priority, StatusTag } from './ui';
import { AssignDialog, ResolveDialog } from './components/TicketDialogs';
import { AssetCard } from './components/AssetCard';
import { LinkOrderDialog } from './components/LinkOrderDialog';
import { Phases } from './components/Phases';
import { changed, invalid, type FieldName } from './components/ticket-patch';
import { TicketFields } from './components/TicketFields';
import { WorkOrderDialog } from './components/WorkOrderDialog';

export function TicketView({ id }: { id: string }) {
  const { data, go } = useApp();
  const { busy, run } = useAction();
  const [dialog, setDialog] = useState<'assign' | 'resolve' | 'workorder' | 'link' | 'edit'>();
  const r = useLoad(() => data.ticket(id), id, true);
  const lines = useLoad(() => data.timeline(id), id, true);
  const wos = useLoad(() => data.workOrders(id), id, true);

  const t = r.data;
  const active = t?.state === 0;
  const close = () => setDialog(undefined);
  return (
    <article className="case" aria-label={t ? `Ticket ${t.number}` : 'Ticket'}>
      <header className="case-head">
        {t && <div className="case-top">
          <p>{t.customer?.name ?? 'Ohne Kunde'}{t.contact && t.contact.id !== t.customer?.id && `, ${t.contact.name}`}</p>
          <div className="actions">
            {active ? <>
              <button className="btn ghosty" onClick={() => setDialog('edit')}><EditRegular />Bearbeiten</button>
              <button className="btn ghosty" onClick={() => setDialog('assign')}><PersonSwapRegular />Zuweisen</button>
              <button className="btn ghosty" onClick={() => setDialog('workorder')}><WrenchRegular />Arbeitsauftrag erstellen</button>
              <button className="btn light" onClick={() => setDialog('resolve')}><CheckmarkCircleRegular />Ticket lösen</button>
            </> : <button className="btn light" disabled={busy} onClick={async () => { if (await run(() => data.reopenTicket(id), 'Ticket wieder geöffnet')) r.reload(); }}>Wieder öffnen</button>}
          </div>
        </div>}
        {t && <>
          <h1>{t.title}</h1>
          <p className="case-meta"><span>{t.number}</span><StatusTag t={t} /><Priority value={t.priority} />{t.escalated && <span className="escalated"><WarningRegular />Eskaliert</span>}
            <span className="owner"><Avatar name={t.owner?.name} team={t.owner?.type === 'team'} />{t.owner?.name ?? 'Ohne Besitzer'}</span></p>
        </>}
      </header>
      {t && <Phases t={t} orders={wos.data} openTasks={lines.data?.filter((x) => x.state === 'offen').length ?? 0} onChanged={r.reload} onResolve={() => setDialog('resolve')} onCreateOrder={() => setDialog('workorder')} onLinkOrder={() => setDialog('link')} />}
      {r.error && <Failed text={r.error} retry={r.reload} />}
      {r.loading && <Loading rows={8} />}
      {t && <div className="case-body">
        <section className="story" aria-label="Verlauf">
          <h2>Worum es geht</h2>
          <p className="body-text lead">{t.description || 'Keine Beschreibung hinterlegt.'}</p>
          <h2>Verlauf</h2>
          {active && <Composer ticketId={id} onSaved={lines.reload} />}
          {lines.error && <Failed text={lines.error} retry={lines.reload} />}
          {lines.loading && <Loading />}
          {lines.data?.length === 0 && <Empty title="Noch keine Aktivitäten">{active ? 'Halte oben eine Notiz, ein Telefonat oder eine Aufgabe fest.' : undefined}</Empty>}
          <ul className="timeline">{lines.data?.map((x) => <TimelineRow key={x.id} item={x} onDone={lines.reload} />)}</ul>
        </section>
        <aside>
          <section className="panel orders-panel">
            <h2>Arbeitsaufträge</h2>
            {wos.error && <Failed text={wos.error} retry={wos.reload} />}
            {wos.loading && <Loading rows={2} />}
            {wos.data?.length === 0 && <p>Noch kein Arbeitsauftrag zu diesem Ticket.</p>}
            {active && <div className="actions"><button className="btn small" onClick={() => setDialog('workorder')}><WrenchRegular />Erstellen</button><button className="btn small" onClick={() => setDialog('link')}><LinkRegular />Vorhandenen zuordnen</button></div>}
            <ul className="cards">{wos.data?.map((w) => (
              <li key={w.id}>
                <div className="line"><strong>{w.number}</strong><span className="tag tag-blue">{w.statusName}</span></div>
                <p>{w.summary ?? w.type}</p>
                {w.systemStatus !== WO.posted && w.systemStatus !== WO.canceled && <button className="btn small" onClick={() => go({ to: 'board', workOrderId: w.id })}><CalendarLtrRegular />{w.systemStatus === WO.unscheduled ? 'Einplanen' : 'In der Plantafel'}</button>}
              </li>))}</ul>
          </section>
          <AssetCard ticket={t} editable={active} onChanged={r.reload} />
          <Facts t={t} />
        </aside>
      </div>}

      {t && dialog === 'edit' && <Details t={t} onClose={close} onSaved={() => { close(); r.reload(); }} />}
      {t && dialog === 'assign' && <AssignDialog ticket={t} onClose={close} onDone={() => { close(); r.reload(); }} />}
      {t && dialog === 'resolve' && <ResolveDialog ticket={t} openTasks={lines.data?.filter((x) => x.state === 'offen').length ?? 0} onClose={close} onDone={() => { close(); r.reload(); lines.reload(); }} />}
      {t && dialog === 'link' && <LinkOrderDialog ticket={t} onClose={close} onDone={() => { close(); wos.reload(); }} />}
      {t && dialog === 'workorder' && <WorkOrderDialog ticket={t} existing={wos.data ?? []} onClose={close} onCreated={() => { close(); wos.reload(); }} />}
    </article>
  );
}

function Facts({ t }: { t: Ticket }) {
  const rows: [string, ReactNode][] = [
    ['Lösung bis', t.resolveBy && <>{fmtDateTime(t.resolveBy)} {t.state === 0 && <DueTag t={t} />}</>], ['Erste Antwort bis', t.responseBy && fmtDateTime(t.responseBy)],
    ['Art', t.type && CASE_TYPE[t.type]], ['Ursprung', t.origin && ORIGIN[t.origin]], ['Ansprechpartner', t.contact?.name], ['Thema', t.subject?.name], ['Produkt', t.product?.name],
    ['Seriennummer', t.serialNumber], ['Arbeitsauftragstyp', t.workOrderType?.name], ['Vorfalltyp', t.incidentType?.name],
    ['Wunschzeit', (t.wishFrom || t.wishTo) && `${fmtDateTime(t.wishFrom)} bis ${fmtDateTime(t.wishTo)}`], ['Erstellt', fmtDateTime(t.createdOn)], ['Geändert', fmtDateTime(t.modifiedOn)],
  ];
  return (
    <section className="panel">
      <h2>Eckdaten</h2>
      <dl className="facts">{rows.map(([k, v]) => v && <div key={k}><dt>{k}</dt><dd>{v}</dd></div>)}</dl>
    </section>
  );
}

const ALL: FieldName[] = ['title', 'customer', 'contact', 'status', 'priority', 'type', 'origin', 'serialNumber', 'workOrderType', 'incidentType', 'wishFrom', 'wishTo', 'description'];
function Details({ t, onClose, onSaved }: { t: Ticket; onClose: () => void; onSaved: () => void }) {
  const { data } = useApp();
  const { busy, run } = useAction();
  const [draft, setDraft] = useState<TicketPatch>({});
  const p = changed(t, draft);
  const problem = invalid(t, p);
  return (
    <Dialog title="Ticket bearbeiten" onClose={onClose} wide footer={<>
      <button className="btn" onClick={onClose}>Abbrechen</button>
      <button className="btn primary" disabled={busy || !Object.keys(p).length || !!problem} onClick={async () => { if (await run(() => data.updateTicket(t.id, p), 'Änderungen gespeichert')) onSaved(); }}>Speichern</button>
    </>}>
      <TicketFields t={t} patch={draft} onChange={setDraft} only={ALL} />
      {problem && <p className="error-text">{problem}</p>}
    </Dialog>
  );
}

const KINDS: { kind: ActivityKind; label: string; icon: ReactNode; title: string }[] = [
  { kind: 'note', label: 'Notiz', icon: <NoteRegular />, title: 'Überschrift' },
  { kind: 'phonecall', label: 'Telefonat', icon: <CallRegular />, title: 'Betreff des Telefonats' },
  { kind: 'task', label: 'Aufgabe', icon: <ClipboardTaskRegular />, title: 'Was ist zu tun?' },
];

function Composer({ ticketId, onSaved }: { ticketId: string; onSaved: () => void }) {
  const { data } = useApp();
  const { busy, run } = useAction();
  const [kind, setKind] = useState<ActivityKind>('note');
  const [title, setTitle] = useState('');
  const [text, setText] = useState('');
  const [due, setDue] = useState('');
  const k = KINDS.find((x) => x.kind === kind)!;
  const save = async () => {
    const subject = title.trim() || (kind === 'note' ? text.trim().split('\n')[0].slice(0, 80) : '');
    if (await run(() => data.addActivity(ticketId, { kind, title: subject, text: text.trim() || undefined, due: kind === 'task' ? fromLocalInput(due) : undefined }), `${k.label} gespeichert`)) {
      setTitle(''); setText(''); setDue(''); onSaved();
    }
  };
  return (
    <div className="composer">
      <div className="tabs small" role="tablist">{KINDS.map((x) => <button key={x.kind} role="tab" aria-selected={kind === x.kind} onClick={() => setKind(x.kind)}>{x.icon}{x.label}</button>)}</div>
      <input aria-label={k.title} placeholder={k.title} maxLength={200} value={title} onChange={(e) => setTitle(e.target.value)} />
      <textarea aria-label="Details" placeholder="Details" rows={2} maxLength={2000} value={text} onChange={(e) => setText(e.target.value)} />
      <div className="composer-foot">
        {kind === 'task' && <label>Fällig <input type="datetime-local" value={due} onChange={(e) => setDue(e.target.value)} /></label>}
        <button className="btn primary push" disabled={busy || !(title.trim() || (kind === 'note' && text.trim()))} onClick={save}>{k.label} speichern</button>
      </div>
    </div>
  );
}

const ICONS: Record<string, ReactNode> = { note: <NoteRegular />, phonecall: <CallRegular />, task: <ClipboardTaskRegular />, email: <MailRegular />, incidentresolution: <CheckmarkCircleRegular /> };
function TimelineRow({ item, onDone }: { item: TimelineItem; onDone: () => void }) {
  const { data } = useApp();
  const { busy, run } = useAction();
  const [open, setOpen] = useState(false);
  const long = (item.text?.length ?? 0) > 220;
  return (
    <li className={item.state === 'offen' ? 'open' : ''}>
      <span className="kind">{ICONS[item.type] ?? <DocumentRegular />}</span>
      <div>
        <div className="line"><span className="muted">{item.typeLabel}{item.by && ` · ${item.by}`}</span><time title={fmtDateTime(item.date)}>{fmtRelative(item.date)}</time></div>
        <strong>{item.title}</strong>
        {item.text && <p className="body-text">{long && !open ? `${item.text.slice(0, 220)} …` : item.text}</p>}
        {long && <button className="link" onClick={() => setOpen(!open)}>{open ? 'Weniger anzeigen' : 'Mehr anzeigen'}</button>}
        {item.fileName && <p className="muted">Anhang: {item.fileName}</p>}
        {item.state === 'offen' && <div className="line"><span className="tag tag-amber">Offen{item.due && `, fällig ${fmtDateTime(item.due)}`}</span>
          {(item.type === 'task' || item.type === 'phonecall') && <button className="btn small" disabled={busy} onClick={async () => { if (await run(() => data.completeActivity(item), 'Als erledigt markiert')) onDone(); }}>Erledigt</button>}</div>}
      </div>
    </li>
  );
}
