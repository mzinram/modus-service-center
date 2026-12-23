import { useState } from 'react';
import { ArrowSwapRegular, AttachRegular, BoxToolboxRegular, ChevronRightRegular, DismissRegular } from '@fluentui/react-icons';
import { useApp, useDebounced, useLoad } from '../app-context';
import { fmtDate, orderTitle } from '../format';
import type { Asset, Ref } from '../types';
import { Dialog, Empty, Failed, Loading } from '../ui';

interface Props {
  value?: Ref | null;
  /** Kunde oder Firma, deren Anlagen zuerst zur Auswahl stehen */
  customer?: Ref;
  /** Ohne `onChange` nur Anzeige */
  onChange?: (a: Asset | null) => void;
  busy?: boolean;
  /** Hinweis unter der Anlage, z. B. bei abweichender Firma */
  note?: string;
  /** Innerhalb eines Dialogs führen Tickets der Historie nicht weg */
  inDialog?: boolean;
}

/** Kundenanlage, in allen Formularen gleich: ansehen, wechseln, entfernen */
export function AssetTile({ value, customer, onChange, busy, note, inDialog }: Props) {
  const { data } = useApp();
  const [open, setOpen] = useState<'view' | 'pick'>();
  const r = useLoad(() => (value ? data.asset(value.id) : Promise.resolve(undefined)), value?.id ?? '-');
  const a = r.data?.id === value?.id ? r.data : undefined;
  const owner = a?.account && customer?.type === 'account' && a.account.id !== customer.id ? a.account.name : undefined;
  const hint = note ?? (owner && `Gehört zu ${owner}, nicht zum Kunden.`);
  return (
    <div className="asset" role="group" aria-label="Kundenanlage">
      {value ? <div className="asset-tile">
        <button type="button" className="asset-main" aria-label={`Kundenanlage ${value.name} ansehen`} onClick={() => setOpen('view')}>
          <i><BoxToolboxRegular /></i>
          <span><small>Kundenanlage</small><strong>{value.name}</strong><small>{a ? [a.serial, a.location, a.category].filter(Boolean).join(' · ') || 'Keine weiteren Angaben' : r.loading ? 'Wird geladen …' : ''}</small></span>
          <ChevronRightRegular />
        </button>
        {onChange && <span className="asset-tools">
          <button type="button" className="icon-btn" aria-label="Andere Anlage wählen" title="Andere Anlage wählen" disabled={busy} onClick={() => setOpen('pick')}><ArrowSwapRegular /></button>
          <button type="button" className="icon-btn" aria-label="Anlage entfernen" title="Anlage entfernen" disabled={busy} onClick={() => onChange(null)}><DismissRegular /></button>
        </span>}
      </div> : <button type="button" className="asset-tile empty" disabled={!onChange || busy} onClick={() => setOpen('pick')}>
        <i>{onChange ? <AttachRegular /> : <BoxToolboxRegular />}</i><span><small>Kundenanlage</small><strong>{onChange ? 'Anlage anheften' : 'Keine Anlage'}</strong></span>
      </button>}
      {value && hint && <p className="asset-note">{hint}</p>}
      {open === 'view' && value && <AssetDialog id={value.id} inDialog={inDialog} onClose={() => setOpen(undefined)} />}
      {open === 'pick' && onChange && <PickDialog current={value?.id} customer={customer} onClose={() => setOpen(undefined)} onPick={(x) => { setOpen(undefined); onChange(x); }} />}
    </div>
  );
}

export const AssetFacts = ({ a }: { a: Asset }) => (
  <dl className="facts">
    {([['Firma', a.account?.name], ['Produkt', a.product], ['Kategorie', a.category], ['Kennzeichen', a.serial], ['Standort', a.location], ['Übergeordnet', a.parent?.name]] as const)
      .map(([k, v]) => v && <div key={k}><dt>{k}</dt><dd>{v}</dd></div>)}
  </dl>
);

function AssetDialog({ id, onClose, inDialog }: { id: string; onClose: () => void; inDialog?: boolean }) {
  const { data, go } = useApp();
  const a = useLoad(() => data.asset(id), id);
  const h = useLoad(() => data.assetHistory(id), id);
  return (
    <Dialog title={a.data?.name ?? 'Kundenanlage'} onClose={onClose} wide>
      {a.error && <Failed text={a.error} />}
      {a.data ? <AssetFacts a={a.data} /> : !a.error && <Loading rows={3} />}
      {h.error && <Failed text={h.error} retry={h.reload} />}
      {h.loading && <Loading rows={4} />}
      {h.data && <>
        <h3>Tickets ({h.data.tickets.length})</h3>
        {h.data.tickets.length ? <ul className="rows">{h.data.tickets.map((t) => <li key={t.id}>{inDialog ? <span>{t.number} · {t.title}</span> : <button type="button" className="link" onClick={() => { onClose(); go({ to: 'ticket', id: t.id }); }}>{t.number} · {t.title}</button>}<span className="muted">{t.status}, {fmtDate(t.date)}</span></li>)}</ul> : <p className="muted">Keine Tickets</p>}
        <h3>Arbeitsaufträge ({h.data.workOrders.length})</h3>
        {h.data.workOrders.length ? <ul className="rows">{h.data.workOrders.map((w) => <li key={w.id}><span>{w.number} · {orderTitle(w) ?? w.type}</span><span className="muted">{w.statusName}, {fmtDate(w.createdOn)}</span></li>)}</ul> : <p className="muted">Keine Arbeitsaufträge</p>}
      </>}
    </Dialog>
  );
}

function PickDialog({ current, customer, onClose, onPick }: { current?: string; customer?: Ref; onClose: () => void; onPick: (a: Asset) => void }) {
  const { data } = useApp();
  const [q, setQ] = useState('');
  const [all, setAll] = useState(false);
  const dq = useDebounced(q.trim());
  const acc = useLoad(() => data.accountOf(customer), customer?.id ?? '-');
  const ready = !acc.loading;
  const limit = all ? undefined : acc.data?.id;
  const r = useLoad(() => (ready ? data.assets(limit, dq) : Promise.resolve(undefined)), `${ready}|${limit}|${dq}`);
  return (
    <Dialog title="Kundenanlage wählen" onClose={onClose} wide>
      <input type="search" autoFocus aria-label="Anlage suchen" placeholder="Name oder Kennzeichen" value={q} onChange={(e) => setQ(e.target.value)} />
      {acc.data && <label className="check"><input type="checkbox" checked={all} onChange={(e) => setAll(e.target.checked)} />Anlagen aller Firmen zeigen (sonst nur {acc.data.name})</label>}
      {r.error && <Failed text={r.error} retry={r.reload} />}
      {(r.loading || !r.data) && !r.error && <Loading rows={4} />}
      {r.data?.length === 0 && <Empty title="Keine Anlagen gefunden">{all || !acc.data ? 'Ändere den Suchbegriff.' : 'Für diese Firma ist keine passende Anlage angelegt.'}</Empty>}
      <ul className="asset-list">{r.data?.map((a) => (
        <li key={a.id}><button type="button" className="asset-tile asset-main" aria-label={`${a.name} anheften`} disabled={a.id === current} onClick={() => onPick(a)}>
          <i><BoxToolboxRegular /></i><span><strong>{a.name}</strong><small>{[a.serial, a.location, a.category, a.account?.name].filter(Boolean).join(' · ')}</small></span>{a.id === current && <small>Angeheftet</small>}
        </button></li>))}</ul>
    </Dialog>
  );
}
