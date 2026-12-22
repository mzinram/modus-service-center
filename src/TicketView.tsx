import { useEffect, useRef, useState, type ReactNode } from 'react';
import {
  ArrowLeftRegular, CalendarLtrRegular, CallRegular, CheckmarkCircleRegular, CheckmarkRegular, ClipboardTaskRegular, DocumentRegular, EditRegular,
  MailRegular, NoteRegular, PersonSwapRegular, WarningRegular, WrenchRegular,
} from '@fluentui/react-icons';
import { useAction, useApp, useLoad } from './app-context';
import { ACTIVE_STATUS, CASE_TYPE, ORIGIN, PRIORITY, WO } from './config';
import { fmtDateTime, fmtRelative, fromLocalInput, toLocalInput } from './format';
import type { ActivityKind, Ref, Ticket, TicketPatch, TimelineItem } from './types';
import { Avatar, Dialog, DueTag, Empty, Failed, Field, Loading, Lookup, Priority, StatusTag } from './ui';
import { AssignDialog, ResolveDialog } from './components/TicketDialogs';
import { AssetCard } from './components/AssetCard';
import { WorkOrderDialog } from './components/WorkOrderDialog';

/** Ein Ticket liegt als eigene Ebene über der Seite. Beim Schließen steht die Seite wieder dort, wo sie war. */
export function TicketView({ id, onClose }: { id: string; onClose: () => void }) {
  const { data, go } = useApp();
  const { busy, run } = useAction();
  const [dialog, setDialog] = useState<'assign' | 'resolve' | 'workorder' | 'edit'>();
  const r = useLoad(() => data.ticket(id), id);
  const lines = useLoad(() => data.timeline(id), id);
  const wos = useLoad(() => data.workOrders(id), id);
  const root = useRef<HTMLDivElement>(null);
  const onCloseRef = useRef(onClose);
  useEffect(() => { onCloseRef.current = onClose; });
  useEffect(() => {
    const before = document.activeElement as HTMLElement | null;
    root.current?.focus();
    const esc = (e: KeyboardEvent) => { if (e.key === 'Escape' && !e.defaultPrevented && !document.querySelector('dialog[open]')) onCloseRef.current(); };
    window.addEventListener('keydown', esc);
    return () => { window.removeEventListener('keydown', esc); setTimeout(() => before?.focus({ preventScroll: true })); };
  }, []);

  const t = r.data;
  const active = t?.state === 0;
  const close = () => setDialog(undefined);
  return (
    <div className="sheet-page" role="dialog" aria-modal="true" aria-label={t ? `Ticket ${t.number}` : 'Ticket'} tabIndex={-1} ref={root}>
      <header className="case-head">
        <div className="case-top">
          <button className="btn ghosty" onClick={onClose}><ArrowLeftRegular />Zurück</button>
          {t && <div className="actions">
            {active ? <>
              <button className="btn ghosty" onClick={() => setDialog('assign')}><PersonSwapRegular />Zuweisen</button>
              <button className="btn ghosty" onClick={() => setDialog('workorder')}><WrenchRegular />Arbeitsauftrag erstellen</button>
              <button className="btn light" onClick={() => setDialog('resolve')}><CheckmarkCircleRegular />Ticket lösen</button>
            </> : <button className="btn light" disabled={busy} onClick={async () => { if (await run(() => data.reopenTicket(id), 'Ticket wieder geöffnet')) r.reload(); }}>Wieder öffnen</button>}
          </div>}
        </div>
        {t && <>
          <p>{t.customer?.name ?? 'Ohne Kunde'}{t.contact && t.contact.id !== t.customer?.id && `, ${t.contact.name}`}</p>
          <h1>{t.title}</h1>
          <p className="case-meta"><span>{t.number}</span><StatusTag t={t} /><Priority value={t.priority} />{t.escalated && <span className="escalated"><WarningRegular />Eskaliert</span>}
            <span className="owner"><Avatar name={t.owner?.name} team={t.owner?.type === 'team'} />{t.owner?.name ?? 'Ohne Besitzer'}</span></p>
          <Process id={id} active={active} state={t.state} />
        </>}
      </header>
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
            <ul className="cards">{wos.data?.map((w) => (
              <li key={w.id}>
                <div className="line"><strong>{w.number}</strong><span className="tag tag-blue">{w.statusName}</span></div>
                <p>{w.summary ?? w.type}</p>
                {w.systemStatus !== WO.posted && w.systemStatus !== WO.canceled && <button className="btn small" onClick={() => go({ to: 'board', workOrderId: w.id })}><CalendarLtrRegular />{w.systemStatus === WO.unscheduled ? 'Einplanen' : 'In der Plantafel'}</button>}
              </li>))}</ul>
          </section>
          <AssetCard ticket={t} editable={active} onChanged={r.reload} />
          <Facts t={t} onEdit={active ? () => setDialog('edit') : undefined} />
        </aside>
      </div>}

      {t && dialog === 'edit' && <Details t={t} onClose={close} onSaved={() => { close(); r.reload(); }} />}
      {t && dialog === 'assign' && <AssignDialog ticket={t} onClose={close} onDone={() => { close(); r.reload(); }} />}
      {t && dialog === 'resolve' && <ResolveDialog ticket={t} openTasks={lines.data?.filter((x) => x.state === 'offen').length ?? 0} onClose={close} onDone={() => { close(); r.reload(); lines.reload(); }} />}
      {t && dialog === 'workorder' && <WorkOrderDialog ticket={t} existing={wos.data ?? []} onClose={close} onCreated={() => { close(); wos.reload(); }} />}
    </div>
  );
}

function Process({ id, active, state }: { id: string; active: boolean; state: number }) {
  const { data } = useApp();
  const { busy, run } = useAction();
  const r = useLoad(() => data.process(id), `${id}|${state}`);
  const p = r.data;
  if (r.error) return <Failed text={r.error} retry={r.reload} />;
  if (p === undefined) return <Loading rows={1} />;
  if (p === null) return <div className="process"><span>Für dieses Ticket läuft noch kein Prozess.</span>{active && <button className="btn accent" disabled={busy} onClick={async () => { if (await run(() => data.startProcess(id), 'Prozess gestartet')) r.reload(); }}>Prozess starten</button>}</div>;
  const at = p.stages.findIndex((x) => x.id === p.activeStageId);
  const move = async (stage: string) => { if (await run(() => data.setStage(id, p, stage))) r.reload(); };
  return (
    <div className="process" role="group" aria-label="Ticketprozess">
      <ol>{p.stages.map((x, i) => <li key={x.id} className={p.finished || i < at ? 'done' : i === at ? 'current' : ''} aria-current={!p.finished && i === at ? 'step' : undefined}>{(p.finished || i < at) && <CheckmarkRegular />}{x.name}</li>)}</ol>
      {p.finished ? <span>Prozess abgeschlossen</span> : active && <div className="actions">
        <button className="btn ghosty" disabled={busy || at <= 0} onClick={() => move(p.stages[at - 1].id)}>Phase zurück</button>
        {at < p.stages.length - 1
          ? <button className="btn accent" disabled={busy || at < 0} onClick={() => move(p.stages[at + 1].id)}>Nächste Phase</button>
          : <button className="btn accent" disabled={busy} onClick={async () => { if (await run(() => data.finishProcess(p), 'Prozess abgeschlossen')) r.reload(); }}>Prozess abschließen</button>}
      </div>}
    </div>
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
      <h2>Eckdaten{onEdit && <button className="btn small" onClick={onEdit}><EditRegular />Bearbeiten</button>}</h2>
      <dl className="facts">{rows.map(([k, v]) => v && <div key={k}><dt>{k}</dt><dd>{v}</dd></div>)}</dl>
    </section>
  );
}

function Details({ t, onClose, onSaved }: { t: Ticket; onClose: () => void; onSaved: () => void }) {
  const { data } = useApp();
  const { busy, run } = useAction();
  const [p, setP] = useState<TicketPatch>({});
  const opts = useLoad(() => data.workOrderOptions(), 'options');
  const v = { ...t, ...p };
  const set = (x: TicketPatch) => setP((o) => ({ ...o, ...x }));
  const dirty = Object.keys(p).length > 0;
  const select = (label: string, value: number | undefined, options: Record<number, string>, on: (n: number) => void) => (
    <Field label={label}>{(id) => (
      <select id={id} value={value ?? ''} onChange={(e) => on(+e.target.value)}>
        {(value === undefined || !(value in options)) && <option value={value ?? ''}>–</option>}
        {Object.entries(options).map(([k, l]) => <option key={k} value={k}>{l}</option>)}
      </select>)}</Field>
  );
  const pick = (label: string, value: Ref | null | undefined, options: Ref[] | undefined, on: (r: Ref | null) => void) => (
    <Field label={label}>{(id) => (
      <select id={id} disabled={!options} value={value?.id ?? ''} onChange={(e) => on(options!.find((o) => o.id === e.target.value) ?? null)}>
        <option value="">–</option>
        {value && !options?.some((o) => o.id === value.id) && <option value={value.id}>{value.name}</option>}
        {options?.map((o) => <option key={o.id} value={o.id}>{o.name}</option>)}
      </select>)}</Field>
  );
  return (
    <Dialog title="Ticket bearbeiten" onClose={onClose} wide footer={<>
      <button className="btn" onClick={onClose}>Abbrechen</button>
      <button className="btn primary" disabled={busy || !dirty || !v.title.trim()} onClick={async () => { if (await run(() => data.updateTicket(t.id, p), 'Änderungen gespeichert')) onSaved(); }}>Speichern</button>
    </>}>
      <Field label="Titel">{(id) => <input id={id} maxLength={200} value={v.title} onChange={(e) => set({ title: e.target.value })} />}</Field>
      <Field label="Beschreibung">{(id) => <textarea id={id} rows={6} maxLength={2000} value={v.description ?? ''} onChange={(e) => set({ description: e.target.value })} />}</Field>
      <div className="row">
        {select('Status', v.status, ACTIVE_STATUS, (status) => set({ status }))}
        {select('Priorität', v.priority, PRIORITY, (priority) => set({ priority }))}
      </div>
      <div className="row">
        {select('Art', v.type, CASE_TYPE, (type) => set({ type }))}
        {select('Ursprung', v.origin, ORIGIN, (origin) => set({ origin }))}
      </div>
      <Field label="Ansprechpartner">{(id) => <Lookup id={id} value={v.contact ?? undefined} onChange={(c) => set({ contact: c ?? null })} searchKey={t.customer?.id} search={(q) => data.searchContacts(q, t.customer?.type === 'account' ? t.customer.id : undefined)} placeholder="Kontakt suchen" />}</Field>
      <Field label="Seriennummer">{(id) => <input id={id} maxLength={100} value={v.serialNumber ?? ''} onChange={(e) => set({ serialNumber: e.target.value })} />}</Field>
      <div className="row">
        {pick('Arbeitsauftragstyp', v.workOrderType, opts.data?.types, (workOrderType) => set({ workOrderType }))}
        {pick('Vorfalltyp', v.incidentType, opts.data?.incidentTypes, (incidentType) => set({ incidentType }))}
      </div>
      <div className="row">
        <Field label="Wunschzeit von">{(id) => <input id={id} type="datetime-local" value={toLocalInput(v.wishFrom)} onChange={(e) => set({ wishFrom: fromLocalInput(e.target.value) })} />}</Field>
        <Field label="Wunschzeit bis">{(id) => <input id={id} type="datetime-local" value={toLocalInput(v.wishTo)} onChange={(e) => set({ wishTo: fromLocalInput(e.target.value) })} />}</Field>
      </div>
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
