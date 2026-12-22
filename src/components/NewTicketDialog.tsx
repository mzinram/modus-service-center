import { useState } from 'react';
import { toText } from '../data/text';
import { useAction, useApp, useLoad } from '../app-context';
import { ORIGIN, PRIORITY } from '../config';
import type { Asset, InboxItem, Ref } from '../types';
import { AssetTile } from './AssetTile';
import { Dialog, Field, Lookup } from '../ui';

export function NewTicketDialog({ source, onClose, onCreated = onClose }: { source?: InboxItem; onClose: () => void; onCreated?: () => void }) {
  const { data, go } = useApp();
  const { busy, run } = useAction();
  const [title, setTitle] = useState(source?.title ?? '');
  const [customer, setCustomer] = useState<Ref | undefined>(source?.customer);
  const [asset, setAsset] = useState<Asset | null>(null);
  const [typed, setTyped] = useState<string>();
  // Bei E-Mails den Nachrichtentext als Beschreibung vorschlagen
  const mail = useLoad(async () => (source?.kind === 'email' ? toText((await data.email(source.id)).html) : source?.preview) ?? '', source?.id ?? 'new');
  const description = typed ?? mail.data?.slice(0, 2000) ?? '';
  const [priority, setPriority] = useState(2);
  const [origin, setOrigin] = useState(source?.kind === 'email' ? 2 : source?.kind === 'conversation' ? 3 : 1);

  const save = async () => { if (await run(async () => {
    // Bei einem Kontakt wird die Firma Kunde und der Kontakt Ansprechpartner, damit Anlagen und Arbeitsaufträge passen
    const account = await data.accountOf(customer);
    const contact = customer!.type === 'contact' ? customer : undefined;
    const id = await data.createTicket({
      title: title.trim(), description: description.trim() || undefined, customer: account ?? customer!, contact, asset: asset ? { id: asset.id, name: asset.name } : undefined, priority, origin,
      source: source && { kind: source.kind, id: source.id },
    });
    go({ to: 'ticket', id });
  }, 'Ticket erstellt')) onCreated(); };

  return (
    <Dialog title="Neues Ticket" onClose={onClose} footer={<>
      <button className="btn" onClick={onClose}>Abbrechen</button>
      <button className="btn primary" disabled={busy || !title.trim() || !customer} onClick={save}>{busy ? 'Wird erstellt …' : 'Ticket erstellen'}</button>
    </>}>
      <Field label="Titel *">{(id) => <input id={id} value={title} maxLength={200} onChange={(e) => setTitle(e.target.value)} />}</Field>
      <Field label="Kunde *" hint={source && !source.customer ? `Der Absender ${source.from ?? ''} ist keinem Kunden zugeordnet.` : undefined}>
        {(id) => <Lookup id={id} value={customer} onChange={(c) => { setCustomer(c); setAsset(null); }} search={(q) => data.searchCustomers(q)} placeholder="Firma oder Kontakt" />}
      </Field>
      <AssetTile inDialog value={asset} customer={customer} onChange={setAsset} />
      <div className="row">
        <Field label="Priorität">{(id) => <select id={id} value={priority} onChange={(e) => setPriority(+e.target.value)}>{Object.entries(PRIORITY).map(([k, v]) => <option key={k} value={k}>{v}</option>)}</select>}</Field>
        <Field label="Ursprung">{(id) => <select id={id} value={origin} onChange={(e) => setOrigin(+e.target.value)}>{Object.entries(ORIGIN).map(([k, v]) => <option key={k} value={k}>{v}</option>)}</select>}</Field>
      </div>
      <Field label="Beschreibung">{(id) => <textarea id={id} rows={5} maxLength={2000} value={description} onChange={(e) => setTyped(e.target.value)} />}</Field>
    </Dialog>
  );
}
