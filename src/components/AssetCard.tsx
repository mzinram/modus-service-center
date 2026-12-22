import { useState } from 'react';
import { AttachRegular } from '@fluentui/react-icons';
import { useAction, useApp, useDebounced, useLoad } from '../app-context';
import { fmtDate } from '../format';
import type { Asset, Ticket } from '../types';
import { Dialog, Empty, Failed, Loading } from '../ui';

const Facts = ({ a }: { a: Asset }) => (
  <dl className="facts">
    {([['Firma', a.account?.name], ['Produkt', a.product], ['Kategorie', a.category], ['Kennzeichen', a.serial], ['Standort', a.location], ['Übergeordnet', a.parent?.name]] as const)
      .map(([k, v]) => v && <div key={k}><dt>{k}</dt><dd>{v}</dd></div>)}
  </dl>
);

export function AssetCard({ ticket, editable, onChanged }: { ticket: Ticket; editable: boolean; onChanged: () => void }) {
  const { data } = useApp();
  const { busy, run } = useAction();
  const [view, setView] = useState<string>();
  const [picking, setPicking] = useState(false);
  const related = useLoad(() => data.relatedAssets(ticket.id), ticket.id);
  const others = related.data?.filter((a) => a.id !== ticket.asset?.id) ?? [];
  return (
    <section className="panel">
      <h2>Kundenanlage</h2>
      {ticket.asset ? <AssetSummary id={ticket.asset.id} onOpen={() => setView(ticket.asset!.id)} /> : <p className="muted">Keine Anlage angeheftet.</p>}
      {others.length > 0 && <p className="muted">Weitere verknüpfte Anlagen: {others.map((a) => <button key={a.id} className="link" onClick={() => setView(a.id)}>{a.name}</button>)}</p>}
      {related.error && <p className="error-text">Weitere Anlagen konnten nicht geladen werden.</p>}
      {editable && <div className="actions">
        <button className="btn small" onClick={() => setPicking(true)}><AttachRegular />{ticket.asset ? 'Andere Anlage' : 'Anlage anheften'}</button>
        {ticket.asset && <button className="btn small" disabled={busy} onClick={async () => { if (await run(() => data.setAsset(ticket.id, null), 'Anlage entfernt')) onChanged(); }}>Entfernen</button>}
      </div>}
      {view && <AssetDialog id={view} onClose={() => setView(undefined)} />}
      {picking && <PickDialog ticket={ticket} onClose={() => setPicking(false)} onDone={() => { setPicking(false); onChanged(); }} />}
    </section>
  );
}

function AssetSummary({ id, onOpen }: { id: string; onOpen: () => void }) {
  const { data } = useApp();
  const r = useLoad(() => data.asset(id), id);
  if (r.error) return <Failed text={r.error} retry={r.reload} />;
  if (!r.data) return <Loading rows={2} />;
  return <><p className="big">{r.data.name}</p><Facts a={r.data} /><button className="link" onClick={onOpen}>Details und Historie ansehen</button></>;
}

function AssetDialog({ id, onClose }: { id: string; onClose: () => void }) {
  const { data, go } = useApp();
  const a = useLoad(() => data.asset(id), id);
  const h = useLoad(() => data.assetHistory(id), id);
  return (
    <Dialog title={a.data?.name ?? 'Kundenanlage'} onClose={onClose} wide>
      {a.error && <Failed text={a.error} />}
      {a.data ? <Facts a={a.data} /> : !a.error && <Loading rows={3} />}
      {h.error && <Failed text={h.error} retry={h.reload} />}
      {h.loading && <Loading rows={4} />}
      {h.data && <>
        <h3>Tickets ({h.data.tickets.length})</h3>
        {h.data.tickets.length ? <ul className="rows">{h.data.tickets.map((t) => <li key={t.id}><button className="link" onClick={() => { onClose(); go({ page: 'ticket', id: t.id }); }}>{t.number} · {t.title}</button><span className="muted">{t.status}, {fmtDate(t.date)}</span></li>)}</ul> : <p className="muted">Keine Tickets</p>}
        <h3>Arbeitsaufträge ({h.data.workOrders.length})</h3>
        {h.data.workOrders.length ? <ul className="rows">{h.data.workOrders.map((w) => <li key={w.id}><span>{w.number} · {w.summary ?? w.type}</span><span className="muted">{w.statusName}, {fmtDate(w.createdOn)}</span></li>)}</ul> : <p className="muted">Keine Arbeitsaufträge</p>}
      </>}
    </Dialog>
  );
}

function PickDialog({ ticket, onClose, onDone }: { ticket: Ticket; onClose: () => void; onDone: () => void }) {
  const { data } = useApp();
  const { busy, run } = useAction();
  const [q, setQ] = useState('');
  const [all, setAll] = useState(false);
  const dq = useDebounced(q.trim());
  const acc = useLoad(() => data.accountOf(ticket.customer), ticket.customer?.id ?? '-');
  const ready = !acc.loading;
  const limit = all ? undefined : acc.data?.id;
  const r = useLoad(() => (ready ? data.assets(limit, dq) : Promise.resolve(undefined)), `${ready}|${limit}|${dq}`);
  return (
    <Dialog title="Kundenanlage anheften" onClose={onClose} wide>
      <input type="search" autoFocus aria-label="Anlage suchen" placeholder="Name oder Kennzeichen" value={q} onChange={(e) => setQ(e.target.value)} />
      <label className="check"><input type="checkbox" checked={all} onChange={(e) => setAll(e.target.checked)} />Anlagen aller Firmen zeigen{acc.data && ` (sonst nur ${acc.data.name})`}</label>
      {r.error && <Failed text={r.error} retry={r.reload} />}
      {(r.loading || !r.data) && !r.error && <Loading rows={4} />}
      {r.data?.length === 0 && <Empty title="Keine Anlagen gefunden">{all ? 'Ändere den Suchbegriff.' : 'Für diese Firma ist keine passende Anlage angelegt.'}</Empty>}
      <ul className="rows">{r.data?.map((a) => (
        <li key={a.id}><span><strong>{a.name}</strong><small>{[a.product, a.category, a.account?.name].filter(Boolean).join(' · ')}</small></span>
          <button className="btn small" disabled={busy || a.id === ticket.asset?.id} onClick={async () => { if (await run(() => data.setAsset(ticket.id, { id: a.id, name: a.name }), 'Anlage angeheftet')) onDone(); }}>{a.id === ticket.asset?.id ? 'Angeheftet' : 'Anheften'}</button></li>
      ))}</ul>
    </Dialog>
  );
}
