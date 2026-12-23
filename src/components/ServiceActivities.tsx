import { useState } from 'react';
import { CalendarLtrRegular, PersonSupportRegular } from '@fluentui/react-icons';
import { useAction, useApp, useLoad } from '../app-context';
import { SERVICE_STATUS } from '../config';
import { fmtDate, fmtDateTime, fmtDuration, fmtTime, fromLocalInput, toLocalInput } from '../format';
import type { Ref, ServiceActivity, ServiceType, Ticket } from '../types';
import { Dialog, Empty, Failed, Field, Loading } from '../ui';
import { AssetTile } from './AssetTile';
import { DeleteButton } from './DeleteDialog';

const isOpen = (a: ServiceActivity) => [0, 3].includes(SERVICE_STATUS[a.status]?.state ?? 0);
const when = (a: ServiceActivity) => (a.start && a.end ? `${fmtDate(a.start)}, ${fmtTime(a.start)} bis ${fmtTime(a.end)} Uhr` : undefined);

/** Serviceaktivitäten des Tickets mit Termin und eingeplanten Personen */
export function ServiceList({ items, error, reload, onCreate }: { items?: ServiceActivity[]; error?: string; reload: () => void; onCreate?: () => void }) {
  const { data, go } = useApp();
  const { busy, run } = useAction();
  const [open, setOpen] = useState<ServiceActivity>();
  const show = (a: ServiceActivity) => go({ to: 'board', itemId: a.id });
  return <>
    {onCreate && <div className="actions"><button className="btn primary" onClick={onCreate}><PersonSupportRegular />Neue Serviceaktivität</button></div>}
    {error && <Failed text={error} retry={reload} />}
    {!items && !error && <Loading rows={2} />}
    {items?.length === 0 && <Empty title="Noch keine Serviceaktivität zu diesem Ticket">Für Beratung, Einweisung oder Hilfe aus der Ferne, also alles ohne Arbeitsauftrag.</Empty>}
    <ul className="order-rows">{items?.map((a) => (
      <li key={a.id}>
        <span><button className="link" onClick={() => setOpen(a)}>{a.title}</button><small>{[a.service?.name, when(a) ?? (isOpen(a) ? `${fmtDuration(a.duration)}, noch ohne Termin` : undefined), a.people.join(', ')].filter(Boolean).join(' · ')}</small></span>
        <span className="tag tag-service">{a.statusName}</span>
        {(isOpen(a) || a.start) && <button className="btn small" onClick={() => show(a)}><CalendarLtrRegular />{a.start ? 'In der Plantafel' : 'Einplanen'}</button>}
      </li>))}</ul>
    {open && <Dialog title={open.title} onClose={() => setOpen(undefined)} footer={<>
      <DeleteButton target={{ kind: 'service', id: open.id, name: open.title }} disabled={busy} onDeleted={() => { setOpen(undefined); reload(); }} />
      {isOpen(open) && !open.start && <button className="btn" disabled={busy} onClick={async () => { if (await run(() => data.cancelServiceActivity(open.id), 'Serviceaktivität abgesagt')) { setOpen(undefined); reload(); } }}>Serviceaktivität absagen</button>}
      <button className="btn" onClick={() => setOpen(undefined)}>Schließen</button>
      {(isOpen(open) || open.start) && <button className="btn primary" onClick={() => { setOpen(undefined); show(open); }}><CalendarLtrRegular />{open.start ? 'In der Plantafel' : 'Einplanen'}</button>}
    </>}>
      {open.text && <p className="body-text">{open.text}</p>}
      <dl className="facts">
        <dt>Status</dt><dd>{open.statusName}</dd>
        <dt>Dienstleistung</dt><dd>{open.service?.name ?? '–'}</dd>
        <dt>Termin</dt><dd>{when(open) ?? 'Noch nicht eingeplant'}</dd>
        <dt>Dauer</dt><dd>{fmtDuration(open.duration)}</dd>
        <dt>Personen</dt><dd>{open.people.join(', ') || '–'}</dd>
        <dt>Ort</dt><dd>{open.place ?? '–'}</dd>
        <dt>Erstellt</dt><dd>{fmtDateTime(open.createdOn)}</dd>
      </dl>
    </Dialog>}
  </>;
}

interface Props { ticket: Ticket; onClose: () => void; onCreated: () => void }
export function ServiceDialog(p: Props) {
  const { data } = useApp();
  const r = useLoad(async () => { const [types, account] = await Promise.all([data.serviceTypes(), data.accountOf(p.ticket.customer)]); return { types, account }; }, p.ticket.id);
  if (r.data) return <Form {...p} {...r.data} />;
  return <Dialog title="Serviceaktivität erstellen" onClose={p.onClose} wide>{r.error ? <Failed text={r.error} retry={r.reload} /> : <Loading rows={5} />}</Dialog>;
}

function Form({ ticket, onClose, onCreated, types, account }: Props & { types: ServiceType[]; account?: Ref }) {
  const { data, go } = useApp();
  const { busy, run } = useAction();
  const [typeId, setTypeId] = useState(types[0]?.id ?? '');
  const [title, setTitle] = useState(ticket.title);
  const [text, setText] = useState('');
  const [duration, setDuration] = useState(types[0]?.duration ?? 60);
  const [onSite, setOnSite] = useState(!!account);
  const [from, setFrom] = useState(toLocalInput(ticket.wishFrom));
  const [to, setTo] = useState(toLocalInput(ticket.wishTo));
  const type = types.find((x) => x.id === typeId);
  const range = from && to && to <= from;
  const ok = !!type && !!title.trim() && duration > 0 && !range && !busy;
  const save = async (plan: boolean) => {
    let id = '';
    if (!await run(async () => {
      id = await data.createServiceActivity({ ticketId: ticket.id, service: type!, title: title.trim(), text: text.trim() || undefined, duration, windowStart: fromLocalInput(from), windowEnd: fromLocalInput(to), customer: ticket.customer, site: onSite ? account : undefined });
    }, `Serviceaktivität zum Ticket ${ticket.number} erstellt`)) return;
    onCreated();
    if (plan) go({ to: 'board', itemId: id });
  };
  return (
    <Dialog title="Serviceaktivität erstellen" onClose={onClose} wide footer={<>
      <button className="btn" onClick={onClose}>Abbrechen</button>
      <button className="btn" disabled={!ok} onClick={() => save(false)}>Erstellen</button>
      <button className="btn primary" disabled={!ok} onClick={() => save(true)}>Erstellen und einplanen</button>
    </>}>
      {!types.length && <p className="hint">In Dynamics ist noch keine Dienstleistung angelegt. Ohne sie lässt sich keine Serviceaktivität erstellen.</p>}
      <Field label="Betreff *">{(id) => <input id={id} maxLength={200} value={title} onChange={(e) => setTitle(e.target.value)} />}</Field>
      <AssetTile inDialog value={ticket.asset} customer={ticket.customer} />
      <div className="row">
        <Field label="Dienstleistung *">{(id) => <select id={id} value={typeId} onChange={(e) => { setTypeId(e.target.value); const d = types.find((x) => x.id === e.target.value)?.duration; if (d) setDuration(d); }}>{types.map((x) => <option key={x.id} value={x.id}>{x.name}</option>)}</select>}</Field>
        <Field label="Dauer in Minuten *">{(id) => <input id={id} type="number" min={15} step={15} value={duration} onChange={(e) => setDuration(+e.target.value)} />}</Field>
        <Field label="Wo?" hint={account ? undefined : 'Zum Ticket gibt es keine Firma mit Adresse.'}>{(id) => <select id={id} disabled={!account} value={onSite ? 'site' : 'any'} onChange={(e) => setOnSite(e.target.value === 'site')}>{account && <option value="site">Beim Kunden: {account.name}</option>}<option value="any">Im Haus oder aus der Ferne</option></select>}</Field>
      </div>
      <div className="row">
        <Field label="Frühestens">{(id) => <input id={id} type="datetime-local" value={from} onChange={(e) => setFrom(e.target.value)} />}</Field>
        <Field label="Spätestens" hint={range ? 'Das Ende muss nach dem Beginn liegen.' : undefined}>{(id) => <input id={id} type="datetime-local" value={to} onChange={(e) => setTo(e.target.value)} />}</Field>
      </div>
      <Field label="Beschreibung">{(id) => <textarea id={id} rows={3} maxLength={2000} value={text} onChange={(e) => setText(e.target.value)} />}</Field>
    </Dialog>
  );
}
