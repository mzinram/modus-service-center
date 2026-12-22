import { useState } from 'react';
import { useAction, useApp, useLoad } from '../app-context';
import { fromLocalInput, toLocalInput } from '../format';
import type { Asset, Ref, Ticket, WorkOrder, WorkOrderOptions } from '../types';
import { AssetTile } from './AssetTile';
import { Dialog, Failed, Field, Loading, Lookup } from '../ui';

interface Props { ticket: Ticket; existing: WorkOrder[]; onClose: () => void; onCreated: () => void }

export function WorkOrderDialog(p: Props) {
  const { data } = useApp();
  const r = useLoad(async () => {
    const [options, account, asset] = await Promise.all([data.workOrderOptions(), data.accountOf(p.ticket.customer), p.ticket.asset && data.asset(p.ticket.asset.id)]);
    return { options, account, asset };
  }, p.ticket.id);
  if (r.data) return <Form {...p} {...r.data} />;
  return <Dialog title="Arbeitsauftrag erstellen" onClose={p.onClose} wide>{r.error ? <Failed text={r.error} retry={r.reload} /> : <Loading rows={6} />}</Dialog>;
}

function Form({ ticket, existing, onClose, onCreated, options, account: initial, asset: attached }: Props & { options: WorkOrderOptions; account?: Ref; asset?: Asset }) {
  const { data, go } = useApp();
  const { busy, run, error } = useAction();
  const [created, setCreated] = useState(false);
  const [account, setAccount] = useState(initial);
  const [asset, setAsset] = useState<Asset | null>(attached ?? null);
  const [typeId, setTypeId] = useState(ticket.workOrderType?.id ?? options.types[0]?.id ?? '');
  const [incidentId, setIncidentId] = useState(ticket.incidentType?.id ?? '');
  const [priceId, setPriceId] = useState<string>();
  const [prioId, setPrioId] = useState('');
  const [duration, setDuration] = useState(options.incidentTypes.find((x) => x.id === ticket.incidentType?.id)?.duration ?? 60);
  const [summary, setSummary] = useState(ticket.title);
  const [instructions, setInstructions] = useState(ticket.description ?? '');
  const [from, setFrom] = useState(toLocalInput(ticket.wishFrom));
  const [to, setTo] = useState(toLocalInput(ticket.wishTo));

  const type = options.types.find((x) => x.id === typeId);
  const priceList = priceId ?? type?.priceList?.id ?? options.priceLists[0]?.id ?? '';
  const range = from && to && to <= from;
  // Field Service nimmt nur Anlagen an, die zur Servicefirma gehören
  const usable = !!asset && !!account && asset.account?.id === account.id;

  const save = (plan: boolean) => run(async () => {
    const w = await data.createWorkOrder({
      ticketId: ticket.id, account: account!, contact: ticket.contact, type: type!, priceList: options.priceLists.find((x) => x.id === priceList),
      incidentType: options.incidentTypes.find((x) => x.id === incidentId), priority: options.priorities.find((x) => x.id === prioId), asset: usable ? { id: asset.id, name: asset.name } : undefined,
      summary: summary.trim(), instructions: instructions.trim() || undefined, duration, windowStart: fromLocalInput(from), windowEnd: fromLocalInput(to),
    });
    setCreated(true);
    onCreated();
    if (plan) go({ to: 'board', workOrderId: w.id });
  }, `Arbeitsauftrag erstellt und dem Ticket ${ticket.number} zugeordnet`);

  const ok = account && type && priceList && summary.trim() && duration > 0 && !range && !busy && !created;
  return (
    <Dialog title="Arbeitsauftrag erstellen" onClose={onClose} wide footer={<>
      <button className="btn" onClick={onClose}>Abbrechen</button>
      <button className="btn" disabled={!ok} onClick={() => save(false)}>{busy ? 'Wird erstellt …' : 'Erstellen'}</button>
      <button className="btn primary" disabled={!ok} onClick={() => save(true)}>Erstellen und einplanen</button>
    </>}>
      {busy && <p className="hint" role="status">Field Service legt den Auftrag an. Das kann bis zu einer Viertelminute dauern.</p>}
      {error && !busy && <div className="state state-error" role="alert"><strong>Der Arbeitsauftrag wurde nicht angelegt</strong><p>{error}</p></div>}
      {existing.length > 0 && <p className="hint">Zu diesem Ticket gibt es schon {existing.length === 1 ? `den Arbeitsauftrag ${existing[0].number}` : `${existing.length} Arbeitsaufträge`}.</p>}
      <Field label="Kurzbeschreibung *">{(id) => <input id={id} value={summary} onChange={(e) => setSummary(e.target.value)} />}</Field>
      <Field label="Servicefirma *" hint={!initial ? 'Der Kontakt im Ticket gehört zu keiner Firma. Bitte wählen.' : undefined}>{(id) => <Lookup id={id} value={account} onChange={setAccount} search={(q) => data.searchAccounts(q)} placeholder="Firma suchen" />}</Field>
      <AssetTile inDialog value={asset} customer={account} onChange={setAsset} note={asset && account && !usable ? (asset.account ? `Die Anlage gehört zu ${asset.account.name} und wird nicht übernommen. Wähle diese Firma, wenn der Einsatz dort stattfindet.` : 'Die Anlage gehört zu keiner Firma und wird nicht übernommen.') : undefined} />
      <div className="row">
        <Field label="Arbeitsauftragstyp *">{(id) => <select id={id} value={typeId} onChange={(e) => setTypeId(e.target.value)}>{options.types.map((x) => <option key={x.id} value={x.id}>{x.name}</option>)}</select>}</Field>
        <Field label="Preisliste *">{(id) => <select id={id} value={priceList} onChange={(e) => setPriceId(e.target.value)}>{options.priceLists.map((x) => <option key={x.id} value={x.id}>{x.name}</option>)}</select>}</Field>
      </div>
      <div className="row">
        <Field label="Vorfalltyp" hint={incidentId ? 'Bringt Aufgaben, Produkte und Dauer mit' : undefined}>{(id) => (
          <select id={id} value={incidentId} onChange={(e) => { setIncidentId(e.target.value); const d = options.incidentTypes.find((x) => x.id === e.target.value)?.duration; if (d) setDuration(d); }}>
            <option value="">Ohne</option>{options.incidentTypes.map((x) => <option key={x.id} value={x.id}>{x.name}</option>)}
          </select>)}</Field>
        <Field label="Dauer in Minuten *">{(id) => <input id={id} type="number" min={15} step={15} value={duration} disabled={!!options.incidentTypes.find((x) => x.id === incidentId)?.duration} onChange={(e) => setDuration(+e.target.value)} />}</Field>
        <Field label="Priorität">{(id) => <select id={id} value={prioId} onChange={(e) => setPrioId(e.target.value)}><option value="">–</option>{options.priorities.map((x) => <option key={x.id} value={x.id}>{x.name}</option>)}</select>}</Field>
      </div>
      <div className="row">
        <Field label="Wunschzeit von">{(id) => <input id={id} type="datetime-local" value={from} onChange={(e) => setFrom(e.target.value)} />}</Field>
        <Field label="Wunschzeit bis" hint={range ? 'Das Ende muss nach dem Beginn liegen.' : undefined}>{(id) => <input id={id} type="datetime-local" value={to} onChange={(e) => setTo(e.target.value)} />}</Field>
      </div>
      <Field label="Anweisungen für die Technik">{(id) => <textarea id={id} rows={4} value={instructions} onChange={(e) => setInstructions(e.target.value)} />}</Field>
    </Dialog>
  );
}
