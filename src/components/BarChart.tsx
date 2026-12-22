export interface Bar { key: string; label: string; n: number; hint?: string; onOpen: () => void }

/** Waagerechte Balken mit direkter Beschriftung; jeder Balken ist eine Schaltfläche zu seinen Datensätzen */
export function BarChart({ title, bars, note }: { title: string; bars: Bar[]; note?: string }) {
  const max = Math.max(1, ...bars.map((b) => b.n));
  return (
    <section className="chart" aria-label={title}>
      <h3>{title}</h3>
      <ul>{bars.map((b) => (
        <li key={b.key}><button disabled={!b.n} onClick={b.onOpen} aria-label={`${b.label}: ${b.n} ${b.n === 1 ? 'Ticket' : 'Tickets'} anzeigen`}>
          <span className="bar-label">{b.label}</span>
          <span className="bar-track"><i style={{ width: `${(b.n / max) * 100}%` }} /><strong>{b.n}</strong></span>
          {b.hint && <span className="bar-tip" aria-hidden="true"><strong>{b.n} {b.n === 1 ? 'Ticket' : 'Tickets'}</strong>{b.hint}</span>}
        </button></li>))}</ul>
      {note && <p className="muted">{note}</p>}
    </section>
  );
}
