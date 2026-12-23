import { useState, type ReactNode } from 'react';
import {
  CalendarLtrRegular, CallRegular, CheckmarkCircleRegular, ClipboardTaskRegular, ContactCardRegular, DocumentRegular, EditRegular, LinkRegular,
  MailRegular, NoteRegular, PersonSupportRegular, PersonSwapRegular, TextDescriptionRegular, WarningRegular, WrenchRegular,
} from '@fluentui/react-icons';
import { useAction, useApp, useLoad } from './app-context';
import { CASE_TYPE, ORIGIN, WO } from './config';
import { fmtDateTime, fmtRelative, fromLocalInput, orderTitle } from './format';
import type { ActivityKind, Asset, Ticket, TicketPatch, TimelineItem } from './types';
import { Avatar, Dialog, DueTag, Empty, Failed, Loading, Priority, StatusTag } from './ui';
import { AgentPanel } from './agent/AgentPanel';
import { AssignDialog, ResolveDialog } from './components/TicketDialogs';
import { AssetCard } from './components/AssetCard';
import { AssetTile } from './components/AssetTile';
import { EmailBody } from './components/EmailBody';
import { KnowledgePane } from './components/Knowledge';
import { LinkOrderDialog } from './components/LinkOrderDialog';
import { Phases } from './components/Phases';
import { changed, invalid, type FieldName } from './components/ticket-patch';
import { StatusButton } from './components/StatusButton';
import { ClockButton, TimeList } from './components/TimeClock';
import { TicketFields } from './components/TicketFields';
import { ServiceDialog, ServiceList } from './components/ServiceActivities';
import { SlaBar } from './components/SlaBar';
import { WorkOrderDialog } from './components/WorkOrderDialog';

type Tab = 'work' | 'log' | 'orders' | 'services' | 'times' | 'know' | 'facts';

export function TicketView({ id }: { id: string }) {
  const { data, go } = useApp();
  const { busy, run } = useAction();
  const [dialog, setDialog] = useState<'assign' | 'resolve' | 'workorder' | 'service' | 'link' | 'edit' | 'text' | 'basics'>();
  const [tab, setTab] = useState<Tab>('work');
  const r = useLoad(() => data.ticket(id), id, true);
  const [kind, setKind] = useState('');
  const lines = useLoad(() => data.timeline(id), id, true);
  const times = useLoad(() => data.timeEntries(id), id, true);
  const know = useLoad(() => data.ticketArticles(id), id, true);
  const wos = useLoad(() => data.workOrders(id), id, true);

  const acts = useLoad(() => data.serviceActivities(id), id, true);

  const t = r.data;
  const active = t?.state === 0;
  const close = () => setDialog(undefined);
  const setAsset = async (a: Asset | null) => { if (await run(() => data.updateTicket(id, { asset: a && { id: a.id, name: a.name } }), a ? 'Anlage angeheftet' : 'Anlage entfernt')) r.reload(); };
  const openTasks = lines.data?.filter((x) => x.state === 'offen').length ?? 0;
  const shown = lines.data?.filter((x) => !kind || x.type === kind);
  const tabs: [Tab, string, number?][] = [['work', 'Bearbeitung'], ['log', 'Verlauf', lines.data?.length], ['orders', 'Arbeitsaufträge', wos.data?.length], ['services', 'Serviceaktivitäten', acts.data?.length], ['times', 'Zeiten', times.data?.length], ['know', 'Wissen', know.data?.length], ['facts', 'Anlage und Daten']];
  // Verdeckte Reiter bleiben eingehängt, damit Eingaben beim Wechsel nicht verloren gehen
  const panel = (id: Tab, name: string) => ({ role: 'tabpanel', 'aria-label': name, hidden: tab !== id, className: `case-pane pane-${id}` });
  return (
    <article className="case" aria-label={t ? `Ticket ${t.number}` : 'Ticket'}>
      <header className="case-head">
        {t && <>
          <div className="case-top">
            <h1>{t.title}</h1>
            <div className="actions">
              {active && <StatusButton t={t} onSaved={r.reload} onResolve={() => setDialog('resolve')} />}
              <ClockButton t={t} />
              {active ? <button className="btn light" onClick={() => setDialog('resolve')}><CheckmarkCircleRegular />Ticket lösen</button>
                : <button className="btn light" disabled={busy} onClick={async () => { if (await run(() => data.reopenTicket(id), 'Ticket wieder geöffnet')) r.reload(); }}>Wieder öffnen</button>}
            </div>
          </div>
          <div className="case-top">
            <p className="case-meta"><strong>{t.customer?.name ?? 'Ohne Kunde'}</strong><span>{t.number}</span>{!active && <StatusTag t={t} />}<Priority value={t.priority} />{t.escalated && <span className="escalated"><WarningRegular />Eskaliert</span>}{active && t.resolveBy && <DueTag t={t} />}
              <span className="owner"><Avatar name={t.owner?.name} team={t.owner?.type === 'team'} />{t.owner?.name ?? 'Ohne Besitzer'}</span></p>
            <div className="ribbon">
              <button onClick={() => setDialog('text')}><TextDescriptionRegular />Beschreibung</button>
              {active && <button onClick={() => setDialog('basics')}><ContactCardRegular />Grunddaten</button>}
              {active && <button onClick={() => setDialog('assign')}><PersonSwapRegular />Zuweisen</button>}
            </div>
          </div>
          <div className="sla-row" role="group" aria-label="SLA"><SlaBar t={t} onChanged={r.reload} /></div>
          <div className="tabs case-tabs" role="tablist" aria-label="Bereiche des Tickets">{tabs.map(([k, name, n]) => <button key={k} role="tab" aria-selected={tab === k} onClick={() => setTab(k)}>{name}{!!n && <span className="count">{n}</span>}</button>)}</div>
        </>}
      </header>
      {r.error && <Failed text={r.error} retry={r.reload} />}
      {r.loading && <Loading rows={8} />}
      {t && <>
        <div {...panel('work', 'Bearbeitung')}>
          <Phases t={t} orders={wos.data} openTasks={openTasks} onChanged={r.reload} onCreateOrder={() => setDialog('workorder')} onAsset={setAsset} />
        </div>
        <div {...panel('log', 'Verlauf')}>
          {active && <section><h2>Neuer Eintrag</h2><Composer ticketId={id} onSaved={lines.reload} /></section>}
          <section>
            <h2>Verlauf</h2>
            {!!lines.data?.length && <div className="tabs kinds" role="group" aria-label="Verlauf filtern">{FILTERS.map(([k, name]) => { const n = lines.data!.filter((x) => !k || x.type === k).length; return (k === '' || k === 'email' || n > 0) && <button key={k} aria-pressed={kind === k} onClick={() => setKind(k)}>{name}<span className="count">{n}</span></button>; })}</div>}
            {!!lines.data?.length && !shown?.length && <p className="muted">{kind === 'email' ? 'Diesem Ticket ist keine E-Mail zugeordnet.' : 'Keine Einträge dieser Art.'}</p>}
            {lines.error && <Failed text={lines.error} retry={lines.reload} />}
            {lines.loading && <Loading />}
            {lines.data?.length === 0 && <Empty title="Noch keine Aktivitäten">{active ? 'Halte eine Notiz, ein Telefonat oder eine Aufgabe fest.' : undefined}</Empty>}
            <ul className="timeline">{shown?.map((x) => <TimelineRow key={x.id} item={x} onDone={lines.reload} />)}</ul>
          </section>
        </div>
        <div {...panel('orders', 'Arbeitsaufträge')}>
          {active && <div className="actions"><button className="btn primary" onClick={() => setDialog('workorder')}><WrenchRegular />Neuer Arbeitsauftrag</button><button className="btn" onClick={() => setDialog('link')}><LinkRegular />Vorhandenen zuordnen</button></div>}
          {wos.error && <Failed text={wos.error} retry={wos.reload} />}
          {wos.loading && <Loading rows={2} />}
          {wos.data?.length === 0 && <Empty title="Noch kein Arbeitsauftrag zu diesem Ticket" />}
          <ul className="order-rows">{wos.data?.map((w) => (
            <li key={w.id}>
              <span><strong>{orderTitle(w) ?? w.type ?? w.number}</strong><small>{[w.number, orderTitle(w) && w.type].filter(Boolean).join(' · ')}</small></span>
              <span className="tag tag-blue">{w.statusName}</span>
              {w.systemStatus !== WO.posted && w.systemStatus !== WO.canceled && <button className="btn small" onClick={() => go({ to: 'board', itemId: w.id })}><CalendarLtrRegular />{w.systemStatus === WO.unscheduled ? 'Einplanen' : 'In der Plantafel'}</button>}
            </li>))}</ul>
        </div>
        <div {...panel('services', 'Serviceaktivitäten')}><ServiceList items={acts.data} error={acts.error} reload={() => { acts.reload(); lines.reload(); }} onCreate={active ? () => setDialog('service') : undefined} /></div>
        <div {...panel('times', 'Zeiten')}><TimeList entries={times.data} error={times.error} reload={times.reload} /></div>
        <div {...panel('know', 'Wissen')}><KnowledgePane t={t} linked={know.data} error={know.error} reload={know.reload} /></div>
        <div {...panel('facts', 'Anlage und Daten')}>
          <AssetCard ticket={t} busy={busy} onChange={active ? setAsset : undefined} />
          <Facts t={t} onEdit={active ? () => setDialog('edit') : undefined} />
        </div>
      </>}

      {t && dialog === 'text' && <DescriptionDialog t={t} onClose={close} onSaved={() => { close(); r.reload(); }} />}
      {t && <AgentPanel ticketId={id} label={t.number} active={active} />}
      {t && dialog === 'basics' && <Details t={t} title="Grunddaten" only={BASICS} onClose={close} onSaved={() => { close(); r.reload(); }} />}
      {t && dialog === 'edit' && <Details t={t} title="Ticket bearbeiten" only={ALL} onClose={close} onSaved={() => { close(); r.reload(); }} />}
      {t && dialog === 'assign' && <AssignDialog ticket={t} onClose={close} onDone={() => { close(); r.reload(); }} />}
      {t && dialog === 'resolve' && <ResolveDialog linked={know.data ?? []} ticket={t} openTasks={openTasks} onClose={close} onDone={() => { close(); r.reload(); lines.reload(); }} />}
      {t && dialog === 'service' && <ServiceDialog ticket={t} onClose={close} onCreated={() => { close(); setTab('services'); acts.reload(); lines.reload(); }} />}
      {t && dialog === 'link' && <LinkOrderDialog ticket={t} onClose={close} onDone={() => { close(); wos.reload(); }} />}
      {t && dialog === 'workorder' && <WorkOrderDialog ticket={t} existing={wos.data ?? []} onClose={close} onCreated={() => { close(); setTab('orders'); wos.reload(); }} />}
    </article>
  );
}

function DescriptionDialog({ t, onClose, onSaved }: { t: Ticket; onClose: () => void; onSaved: () => void }) {
  const { data } = useApp();
  const { busy, run } = useAction();
  const [text, setText] = useState(t.description ?? '');
  const save = async () => { if (await run(() => data.updateTicket(t.id, { description: text.trim() || undefined }), 'Beschreibung gespeichert')) onSaved(); };
  if (t.state !== 0) return <Dialog title="Beschreibung" onClose={onClose} wide><p className="body-text">{t.description || 'Keine Beschreibung hinterlegt.'}</p></Dialog>;
  return (
    <Dialog title="Beschreibung" onClose={onClose} wide footer={<>
      <button className="btn" onClick={onClose}>Abbrechen</button>
      <button className="btn primary" disabled={busy || text.trim() === (t.description ?? '').trim()} onClick={save}>Speichern</button>
    </>}>
      <textarea aria-label="Beschreibung" className="description" autoFocus maxLength={2000} placeholder="Worum geht es?" value={text} onChange={(e) => setText(e.target.value)} />
    </Dialog>
  );
}

function Facts({ t, onEdit }: { t: Ticket; onEdit?: () => void }) {
  const rows: [string, ReactNode][] = [
    ['Lösung bis', t.resolveBy && <>{fmtDateTime(t.resolveBy)} {t.state === 0 && <DueTag t={t} />}</>], ['Erste Antwort bis', t.responseBy && fmtDateTime(t.responseBy)],
    ['Art', t.type && CASE_TYPE[t.type]], ['Ursprung', t.origin && ORIGIN[t.origin]], ['Ansprechpartner', t.contact?.name], ['Thema', t.subject?.name], ['Produkt', t.product?.name],
    ['Seriennummer', t.serialNumber], ['Arbeitsauftragstyp', t.workOrderType?.name], ['Vorfalltyp', t.incidentType?.name],
    ['Wunschzeit', (t.wishFrom || t.wishTo) && `${fmtDateTime(t.wishFrom)} bis ${fmtDateTime(t.wishTo)}`], ['Erstellt', fmtDateTime(t.createdOn)], ['Geändert', fmtDateTime(t.modifiedOn)],
  ];
  return (
    <section className="panel">
      <h2>Ticketdaten{onEdit && <button className="btn small" onClick={onEdit}><EditRegular />Alle Felder bearbeiten</button>}</h2>
      <dl className="facts">{rows.map(([k, v]) => v && <div key={k}><dt>{k}</dt><dd>{v}</dd></div>)}</dl>
    </section>
  );
}

const ALL: FieldName[] = ['title', 'customer', 'contact', 'status', 'priority', 'type', 'origin', 'serialNumber', 'workOrderType', 'incidentType', 'wishFrom', 'wishTo', 'description'];
const BASICS: FieldName[] = ['title', 'customer', 'contact', 'priority', 'type', 'serialNumber', 'origin'];
function Details({ t, title, only, onClose, onSaved }: { t: Ticket; title: string; only: FieldName[]; onClose: () => void; onSaved: () => void }) {
  const { data } = useApp();
  const { busy, run } = useAction();
  const [draft, setDraft] = useState<TicketPatch>({});
  const p = changed(t, draft);
  const problem = invalid(t, p);
  return (
    <Dialog title={title} onClose={onClose} wide footer={<>
      <button className="btn" onClick={onClose}>Abbrechen</button>
      <button className="btn primary" disabled={busy || !Object.keys(p).length || !!problem} onClick={async () => { if (await run(() => data.updateTicket(t.id, p), 'Änderungen gespeichert')) onSaved(); }}>Speichern</button>
    </>}>
      <AssetTile inDialog value={draft.asset === undefined ? t.asset : draft.asset} customer={draft.customer ?? t.customer} onChange={(a) => setDraft({ ...draft, asset: a && { id: a.id, name: a.name } })} />
      <TicketFields t={t} patch={draft} onChange={setDraft} only={only} />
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

const ICONS: Record<string, ReactNode> = { note: <NoteRegular />, phonecall: <CallRegular />, task: <ClipboardTaskRegular />, email: <MailRegular />, serviceappointment: <PersonSupportRegular />, incidentresolution: <CheckmarkCircleRegular /> };
const FILTERS = [['', 'Alle'], ['email', 'E-Mails'], ['phonecall', 'Telefonate'], ['task', 'Aufgaben'], ['serviceappointment', 'Serviceaktivitäten'], ['note', 'Notizen']] as const;
const doable = (x: TimelineItem) => x.state === 'offen' && (x.type === 'task' || x.type === 'phonecall');
function TimelineRow({ item, onDone }: { item: TimelineItem; onDone: () => void }) {
  const { data } = useApp();
  const { busy, run } = useAction();
  const [open, setOpen] = useState(false);
  const done = async () => { if (await run(() => data.completeActivity(item), 'Als erledigt markiert')) { setOpen(false); onDone(); } };
  return (
    <li className={item.state === 'offen' ? 'open' : ''}>
      <button className="activity" aria-label={`${item.typeLabel} ${item.title} öffnen`} onClick={() => setOpen(true)}>
        <span className="kind">{ICONS[item.type] ?? <DocumentRegular />}</span>
        <span className="activity-main">
          <span className="line"><span className="muted">{item.mail ? (item.mail.incoming ? 'E-Mail eingegangen' : 'E-Mail ausgehend') : <>{item.typeLabel}{item.by && ` · ${item.by}`}</>}</span><time title={fmtDateTime(item.date)}>{fmtRelative(item.date)}</time></span>
          <strong>{item.title}</strong>
          {item.mail && <span className="mail-line"><span>Von {item.mail.from ?? '–'}</span><span>An {item.mail.to ?? '–'}</span>{item.mail.attachments > 0 && <span>{item.mail.attachments} {item.mail.attachments === 1 ? 'Anhang' : 'Anhänge'}</span>}</span>}
          {item.text && <span className="activity-text">{item.text}</span>}
          {item.state === 'offen' && <span className="tag tag-amber">Offen{item.due && `, fällig ${fmtDateTime(item.due)}`}</span>}
        </span>
      </button>
      {doable(item) && <button className="btn small" disabled={busy} onClick={done}>Erledigt</button>}
      {open && <Dialog title={item.title} onClose={() => setOpen(false)} wide footer={doable(item) ? <>
        <button className="btn" onClick={() => setOpen(false)}>Schließen</button><button className="btn primary" disabled={busy} onClick={done}><CheckmarkCircleRegular />Als erledigt markieren</button></> : undefined}>
        {item.type !== 'email' && <dl className="facts">{([['Art', item.typeLabel], ['Von', item.by], ['Erstellt', fmtDateTime(item.date)], ['Fällig', item.due && fmtDateTime(item.due)], ['Status', { offen: 'Offen', erledigt: 'Erledigt', abgebrochen: 'Abgebrochen' }[item.state]], ['Anhang', item.fileName]] as const)
          .map(([k, v]) => v && <div key={k}><dt>{k}</dt><dd>{v}</dd></div>)}</dl>}
        {item.type === 'email' ? <EmailBody id={item.id} /> : <p className="body-text activity-body">{item.text || 'Kein weiterer Text hinterlegt.'}</p>}
      </Dialog>}
    </li>
  );
}
