import { useState, type ReactNode } from 'react';
import {
  ArrowClockwiseRegular, ArrowLeftRegular, CalendarLtrRegular, CallRegular, CheckmarkCircleRegular, CheckmarkRegular, ClipboardTaskRegular, DocumentRegular,
  MailRegular, NoteRegular, PersonSwapRegular, WarningRegular, WrenchRegular,
} from '@fluentui/react-icons';
import { useAction, useApp, useLoad } from '../app-context';
import { ACTIVE_STATUS, CASE_TYPE, ORIGIN, PRIORITY, WO } from '../config';
import { fmtDateTime, fmtRelative, fromLocalInput, toLocalInput } from '../format';
import type { ActivityKind, Ref, Ticket, TicketPatch, TimelineItem } from '../types';
import { Avatar, DueTag, Empty, Failed, Field, Loading, Lookup, Priority, StatusTag } from '../ui';
import { AssignDialog, ResolveDialog } from '../components/TicketDialogs';
import { AssetCard } from '../components/AssetCard';
import { WorkOrderDialog } from '../components/WorkOrderDialog';

export function TicketPage({ id }: { id: string }) {
  const { data, go } = useApp();
  const { busy, run } = useAction();
  const [dialog, setDialog] = useState<'assign' | 'resolve' | 'workorder'>();
  const r = useLoad(() => data.ticket(id), id);
  const lines = useLoad(() => data.timeline(id), id);
  const wos = useLoad(() => data.workOrders(id), id);
  const proc = useLoad(() => data.process(id), id);
  const t = r.data;
  if (r.error) return <div className="page"><Failed text={r.error} retry={r.reload} /></div>;
  if (!t) return <div className="page"><Loading rows={8} /></div>;
  const active = t.state === 0;
  const close = () => setDialog(undefined);

  return (
    <div className="page ticket">
      <header className="ticket-head">
        <button className="icon-btn" onClick={() => go({ page: 'tickets' })} aria-label="Zurück zu den Tickets"><ArrowLeftRegular /></button>
        <div className="ticket-title">
          <h1>{t.title}</h1>
          <p><span>{t.number}</span><StatusTag t={t} /><Priority value={t.priority} />{t.escalated && <span className="escalated"><WarningRegular />Eskaliert</span>}
            <span className="owner"><Avatar name={t.owner?.name} team={t.owner?.type === 'team'} />{t.owner?.name}</span></p>
        </div>
        <div className="actions">
          {active ? <>
            <button className="btn" onClick={() => setDialog('assign')}><PersonSwapRegular />Zuweisen</button>
            <button className="btn" onClick={() => setDialog('workorder')}><WrenchRegular />Arbeitsauftrag erstellen</button>
            <button className="btn primary" onClick={() => setDialog('resolve')}><CheckmarkCircleRegular />Ticket lösen</button>
          </> : <button className="btn" disabled={busy} onClick={async () => { if (await run(() => data.reopenTicket(id), 'Ticket wieder geöffnet')) r.reload(); }}>Wieder öffnen</button>}
        </div>
      </header>

      <section className="process" aria-label="Ticketprozess">
        {proc.loading && <Loading rows={1} />}
        {proc.error && <Failed text={proc.error} retry={proc.reload} />}
        {proc.data === null && <div className="process-start"><span>Für dieses Ticket läuft noch kein Prozess.</span>{active && <button className="btn" disabled={busy} onClick={async () => { if (await run(() => data.startProcess(id), 'Prozess gestartet')) proc.reload(); }}>Prozess starten</button>}</div>}
        {proc.data && (() => {
          const p = proc.data;
          const at = p.stages.findIndex((x) => x.id === p.activeStageId);
          const move = async (stage: string) => { if (await run(() => data.setStage(id, p, stage))) proc.reload(); };
          return <>
            <ol>{p.stages.map((x, i) => <li key={x.id} className={p.finished || i < at ? 'done' : i === at ? 'current' : ''} aria-current={!p.finished && i === at ? 'step' : undefined}><i>{p.finished || i < at ? <CheckmarkRegular /> : i + 1}</i><span>{x.name}</span></li>)}</ol>
            {p.finished ? <span className="muted">Prozess abgeschlossen</span> : active && <div className="actions">
              <button className="btn" disabled={busy || at <= 0} onClick={() => move(p.stages[at - 1].id)}>Zurück</button>
              {at < p.stages.length - 1
                ? <button className="btn accent" disabled={busy || at < 0} onClick={() => move(p.stages[at + 1].id)}>Nächste Phase</button>
                : <button className="btn accent" disabled={busy} onClick={async () => { if (await run(() => data.finishProcess(p), 'Prozess abgeschlossen')) proc.reload(); }}>Prozess abschließen</button>}
            </div>}
          </>;
        })()}
      </section>

      <div className="ticket-grid">
        <Details key={t.modifiedOn} t={t} editable={active} onSaved={r.reload} />

        <section className="panel" aria-label="Aktivitäten">
          <h2>Aktivitäten<button className="icon-btn small" onClick={lines.reload} aria-label="Aktivitäten aktualisieren"><ArrowClockwiseRegular /></button></h2>
          {active && <Composer ticketId={id} onSaved={lines.reload} />}
          {lines.error && <Failed text={lines.error} retry={lines.reload} />}
          {lines.loading && <Loading />}
          {lines.data?.length === 0 && <Empty title="Noch keine Aktivitäten">Halte oben eine Notiz, ein Telefonat oder eine Aufgabe fest.</Empty>}
          <ul className="timeline">{lines.data?.map((x) => <TimelineRow key={x.id} item={x} onDone={lines.reload} />)}</ul>
        </section>

        <aside>
          <section className="panel">
            <h2>Kunde</h2>
            <p className="big">{t.customer?.name ?? 'Kein Kunde hinterlegt'}</p>
            {t.contact && <p className="muted">Ansprechpartner: {t.contact.name}</p>}
          </section>
          <AssetCard ticket={t} editable={active} onChanged={r.reload} />
          <section className="panel">
            <h2>Arbeitsaufträge</h2>
            {wos.error && <Failed text={wos.error} retry={wos.reload} />}
            {wos.loading && <Loading rows={2} />}
            {wos.data?.length === 0 && <p className="muted">Noch kein Arbeitsauftrag zu diesem Ticket.</p>}
            <ul className="cards">{wos.data?.map((w) => (
              <li key={w.id}>
                <div className="line"><strong>{w.number}</strong><span className="tag tag-blue">{w.statusName}</span></div>
                <p>{w.summary ?? w.type}</p>
                {w.systemStatus !== WO.posted && w.systemStatus !== WO.canceled && <button className="btn small" onClick={() => go({ page: 'board', workOrderId: w.id })}><CalendarLtrRegular />{w.systemStatus === WO.unscheduled ? 'Einplanen' : 'In der Plantafel'}</button>}
              </li>))}</ul>
          </section>
        </aside>
      </div>

      {dialog === 'assign' && <AssignDialog ticket={t} onClose={close} onDone={() => { close(); r.reload(); }} />}
      {dialog === 'resolve' && <ResolveDialog ticket={t} openTasks={lines.data?.filter((x) => x.state === 'offen').length ?? 0} onClose={close} onDone={() => { close(); r.reload(); lines.reload(); proc.reload(); }} />}
      {dialog === 'workorder' && <WorkOrderDialog ticket={t} existing={wos.data ?? []} onClose={close} onCreated={() => { close(); wos.reload(); }} />}
    </div>
  );
}

function Details({ t, editable, onSaved }: { t: Ticket; editable: boolean; onSaved: () => void }) {
  const { data } = useApp();
  const { busy, run } = useAction();
  const [p, setP] = useState<TicketPatch>({});
  const opts = useLoad(() => data.workOrderOptions(), 'options');
  const v = { ...t, ...p };
  const set = (x: TicketPatch) => setP((o) => ({ ...o, ...x }));
  const dirty = Object.keys(p).length > 0;
  const select = (label: string, value: number | undefined, options: Record<number, string>, on: (n: number) => void) => (
    <Field label={label}>{(id) => (
      <select id={id} disabled={!editable} value={value ?? ''} onChange={(e) => on(+e.target.value)}>
        {(value === undefined || !(value in options)) && <option value={value ?? ''}>–</option>}
        {Object.entries(options).map(([k, l]) => <option key={k} value={k}>{l}</option>)}
      </select>)}</Field>
  );
  const pick = (label: string, value: Ref | null | undefined, options: Ref[] | undefined, on: (r: Ref | null) => void) => (
    <Field label={label}>{(id) => (
      <select id={id} disabled={!editable || !options} value={value?.id ?? ''} onChange={(e) => on(options!.find((o) => o.id === e.target.value) ?? null)}>
        <option value="">–</option>
        {value && !options?.some((o) => o.id === value.id) && <option value={value.id}>{value.name}</option>}
        {options?.map((o) => <option key={o.id} value={o.id}>{o.name}</option>)}
      </select>)}</Field>
  );
  return (
    <section className="panel" aria-label="Ticketdaten">
      <h2>Ticketdaten</h2>
      <Field label="Titel">{(id) => <input id={id} readOnly={!editable} maxLength={200} value={v.title} onChange={(e) => set({ title: e.target.value })} />}</Field>
      <Field label="Beschreibung">{(id) => <textarea id={id} readOnly={!editable} rows={6} maxLength={2000} value={v.description ?? ''} onChange={(e) => set({ description: e.target.value })} />}</Field>
      <div className="row">
        {editable ? select('Status', v.status, ACTIVE_STATUS, (status) => set({ status })) : <Field label="Status">{() => <StatusTag t={t} />}</Field>}
        {select('Priorität', v.priority, PRIORITY, (priority) => set({ priority }))}
      </div>
      <div className="row">
        {select('Art', v.type, CASE_TYPE, (type) => set({ type }))}
        {select('Ursprung', v.origin, ORIGIN, (origin) => set({ origin }))}
      </div>
      <Field label="Ansprechpartner">{(id) => editable
        ? <Lookup id={id} value={v.contact ?? undefined} onChange={(c) => set({ contact: c ?? null })} searchKey={t.customer?.id} search={(q) => data.searchContacts(q, t.customer?.type === 'account' ? t.customer.id : undefined)} placeholder="Kontakt suchen" />
        : <input id={id} readOnly value={t.contact?.name ?? '–'} />}</Field>
      <Field label="Seriennummer">{(id) => <input id={id} readOnly={!editable} maxLength={100} value={v.serialNumber ?? ''} onChange={(e) => set({ serialNumber: e.target.value })} />}</Field>
      <div className="row">
        {pick('Arbeitsauftragstyp', v.workOrderType, opts.data?.types, (workOrderType) => set({ workOrderType }))}
        {pick('Vorfalltyp', v.incidentType, opts.data?.incidentTypes, (incidentType) => set({ incidentType }))}
      </div>
      <div className="row">
        <Field label="Wunschzeit von">{(id) => <input id={id} type="datetime-local" readOnly={!editable} value={toLocalInput(v.wishFrom)} onChange={(e) => set({ wishFrom: fromLocalInput(e.target.value) })} />}</Field>
        <Field label="Wunschzeit bis">{(id) => <input id={id} type="datetime-local" readOnly={!editable} value={toLocalInput(v.wishTo)} onChange={(e) => set({ wishTo: fromLocalInput(e.target.value) })} />}</Field>
      </div>
      <dl className="facts">
        {t.subject && <><dt>Thema</dt><dd>{t.subject.name}</dd></>}
        {t.product && <><dt>Produkt</dt><dd>{t.product.name}</dd></>}
        <dt>Erste Antwort bis</dt><dd>{fmtDateTime(t.responseBy)}</dd>
        <dt>Lösung bis</dt><dd>{t.resolveBy ? fmtDateTime(t.resolveBy) : '–'} {active(t) && t.resolveBy && <DueTag t={t} />}</dd>
        <dt>Erstellt</dt><dd>{fmtDateTime(t.createdOn)}</dd>
        <dt>Geändert</dt><dd>{fmtDateTime(t.modifiedOn)}</dd>
      </dl>
      {dirty && <div className="save-bar"><button className="btn" onClick={() => setP({})}>Verwerfen</button><button className="btn primary" disabled={busy || !v.title.trim()} onClick={async () => { if (await run(() => data.updateTicket(t.id, p), 'Änderungen gespeichert')) { setP({}); onSaved(); } }}>Speichern</button></div>}
    </section>
  );
}
const active = (t: Ticket) => t.state === 0;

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
