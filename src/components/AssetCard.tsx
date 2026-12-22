import { useApp, useLoad } from '../app-context';
import type { Asset, Ticket } from '../types';
import { AssetFacts, AssetTile } from './AssetTile';

/** Kundenanlage mit allen Angaben und den weiteren verknüpften Anlagen */
export function AssetCard({ ticket, onChange, busy }: { ticket: Ticket; onChange?: (a: Asset | null) => void; busy?: boolean }) {
  const { data } = useApp();
  const related = useLoad(() => data.relatedAssets(ticket.id), ticket.id);
  const a = useLoad(() => (ticket.asset ? data.asset(ticket.asset.id) : Promise.resolve(undefined)), ticket.asset?.id ?? '-');
  const others = related.data?.filter((x) => x.id !== ticket.asset?.id) ?? [];
  return (
    <section className="panel">
      <h2>Kundenanlage</h2>
      <AssetTile value={ticket.asset} customer={ticket.customer} onChange={onChange} busy={busy} />
      {ticket.asset && a.data && <AssetFacts a={a.data} />}
      {others.length > 0 && <><h3>Weitere verknüpfte Anlagen</h3>{others.map((x) => <AssetTile key={x.id} value={x} customer={ticket.customer} />)}</>}
      {related.error && <p className="error-text">Weitere Anlagen konnten nicht geladen werden.</p>}
    </section>
  );
}
