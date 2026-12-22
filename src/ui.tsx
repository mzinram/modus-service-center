import { useEffect, useId, useRef, useState, type ReactNode } from 'react';
import { AppsListRegular, DismissRegular, GridRegular, SearchRegular } from '@fluentui/react-icons';
import { PRIORITY, STATUS } from './config';
import { useDebounced, useLoad, type View } from './app-context';
import { fmtRelative, initials } from './format';
import type { Ref, Ticket } from './types';

export const Loading = ({ rows = 5 }: { rows?: number }) => (
  <div className="skeleton" role="status" aria-label="Wird geladen">{Array.from({ length: rows }, (_, i) => <span key={i} />)}</div>
);

export const Failed = ({ text, retry }: { text: string; retry?: () => void }) => (
  <div className="state state-error" role="alert"><strong>Laden fehlgeschlagen</strong><p>{text}</p>{retry && <button className="btn" onClick={retry}>Erneut versuchen</button>}</div>
);

export const Empty = ({ title, children }: { title: string; children?: ReactNode }) => (
  <div className="state"><strong>{title}</strong>{children && <p>{children}</p>}</div>
);

export const MoreButton = ({ total, shown, onMore }: { total: number; shown: number; onMore: () => void }) => (
  total > shown ? <button className="btn more" onClick={onMore}>Weitere anzeigen ({total - shown})</button> : null
);

export const ViewToggle = ({ view, onChange }: { view: View; onChange: (v: View) => void }) => (
  <div className="tabs" role="group" aria-label="Darstellung">
    <button aria-pressed={view === 'cards'} onClick={() => onChange('cards')}><GridRegular />Karten</button>
    <button aria-pressed={view === 'list'} onClick={() => onChange('list')}><AppsListRegular />Liste</button>
  </div>
);

export interface Column<T> { label: string; /** Breite in Prozent */ w: number; cell: (row: T) => ReactNode }
/** Listenansicht: die erste Spalte öffnet den Eintrag, ein Klick irgendwo in die Zeile auch. */
export function Table<T>({ rows, cols, id, onOpen }: { rows: T[]; cols: Column<T>[]; id: (row: T) => string; onOpen: (row: T) => void }) {
  return (
    <div className="table-wrap"><table>
      <thead><tr>{cols.map((c) => <th key={c.label} style={{ width: `${c.w}%` }}>{c.label}</th>)}</tr></thead>
      <tbody>{rows.map((r) => (
        <tr key={id(r)} onClick={() => onOpen(r)}>{cols.map((c, i) => <td key={c.label}>{i === 0 ? <button onClick={(e) => { e.stopPropagation(); onOpen(r); }}>{c.cell(r)}</button> : c.cell(r)}</td>)}</tr>))}</tbody>
    </table></div>
  );
}

export const Avatar = ({ name, team }: { name?: string; team?: boolean }) => <span className={`avatar${team ? ' team' : ''}`} aria-hidden>{initials(name) || '?'}</span>;

export const Priority = ({ value }: { value: number }) => <span className={`prio prio-${value}`}><i />{PRIORITY[value] ?? '–'}</span>;

export const StatusTag = ({ t }: { t: Pick<Ticket, 'state' | 'status'> }) => (
  <span className={`tag ${t.state === 1 ? 'tag-green' : t.state === 2 ? 'tag-gray' : t.status === 1 ? 'tag-blue' : 'tag-amber'}`}>{STATUS[t.status] ?? 'Unbekannt'}</span>
);

export function DueTag({ t }: { t: Ticket }) {
  const [now] = useState(() => Date.now());
  if (t.state !== 0 || !t.resolveBy) return <span className="muted">–</span>;
  const left = Date.parse(t.resolveBy) - now;
  return <span className={left < 0 ? 'due late' : left < 24 * 3600_000 ? 'due soon' : 'due'}>{left < 0 ? 'überfällig, ' : 'fällig '}{fmtRelative(t.resolveBy)}</span>;
}

export function Field({ label, children, hint }: { label: string; children: (id: string) => ReactNode; hint?: string }) {
  const id = useId();
  return <div className="field"><label htmlFor={id}>{label}</label>{children(id)}{hint && <small>{hint}</small>}</div>;
}

export function Dialog({ title, onClose, children, footer, wide, sheet }: { title: string; onClose: () => void; children: ReactNode; footer?: ReactNode; wide?: boolean; /** als Blatt am rechten Rand */ sheet?: boolean }) {
  const ref = useRef<HTMLDialogElement>(null);
  useEffect(() => { const d = ref.current!; if (!d.open) d.showModal(); }, []);
  return (
    <dialog ref={ref} className={`dialog${wide ? ' wide' : ''}${sheet ? ' sheet' : ''}`} aria-label={title} onCancel={(e) => { e.preventDefault(); onClose(); }}>
      <header><h2>{title}</h2><button className="icon-btn" onClick={onClose} aria-label="Schließen"><DismissRegular /></button></header>
      <div className="dialog-body">{children}</div>
      {footer && <footer>{footer}</footer>}
    </dialog>
  );
}

/** Suche mit Trefferliste; Auswahl per Klick oder Tastatur. */
export function Lookup({ id, value, onChange, search, searchKey = '', placeholder = 'Suchen …', clearable = true, autoFocus }: {
  id?: string; value?: Ref; onChange: (r: Ref | undefined) => void; search: (q: string) => Promise<Ref[]>;
  searchKey?: string; placeholder?: string; clearable?: boolean; autoFocus?: boolean;
}) {
  const [open, setOpen] = useState(false);
  const [q, setQ] = useState('');
  const [active, setActive] = useState(0);
  const dq = useDebounced(q);
  const pick = (r: Ref | undefined) => { onChange(r); setOpen(false); setQ(''); };
  return (
    <div className="lookup" onBlur={(e) => { if (!e.currentTarget.contains(e.relatedTarget)) setOpen(false); }}>
      <SearchRegular className="lookup-icon" />
      <input
        id={id} autoFocus={autoFocus} autoComplete="off" role="combobox" aria-expanded={open} aria-controls={`${id}-list`}
        placeholder={value ? value.name : placeholder} className={value && !open ? 'has-value' : ''}
        value={open ? q : value?.name ?? ''}
        onFocus={() => { setOpen(true); setActive(0); }}
        onChange={(e) => { setQ(e.target.value); setOpen(true); setActive(0); }}
        onKeyDown={(e) => {
          if (e.key === 'ArrowDown') { e.preventDefault(); setActive((a) => a + 1); }
          if (e.key === 'ArrowUp') { e.preventDefault(); setActive((a) => Math.max(0, a - 1)); }
          if (e.key === 'Escape' && open) { e.preventDefault(); e.stopPropagation(); setOpen(false); }
          if (e.key === 'Enter' && open) { e.preventDefault(); document.getElementById(`${id}-opt-${active}`)?.click(); }
        }}
      />
      {value && clearable && !open && <button className="icon-btn small" aria-label="Auswahl entfernen" onClick={() => onChange(undefined)}><DismissRegular /></button>}
      {open && <LookupList id={id} q={dq} searchKey={searchKey} search={search} active={active} pick={pick} />}
    </div>
  );
}

function LookupList({ id, q, search, searchKey, active, pick }: { id?: string; q: string; searchKey: string; search: (q: string) => Promise<Ref[]>; active: number; pick: (r: Ref) => void }) {
  const r = useLoad(() => search(q), `${searchKey}|${q}`);
  return (
    <ul className="lookup-list" id={`${id}-list`} role="listbox">
      {r.loading && <li className="muted">Sucht …</li>}
      {r.error && <li className="error-text">{r.error}</li>}
      {r.data?.length === 0 && <li className="muted">Keine Treffer</li>}
      {r.data?.map((x, i) => (
        <li key={x.id} role="option" aria-selected={i === Math.min(active, r.data!.length - 1)}>
          <button type="button" id={`${id}-opt-${i}`} onMouseDown={(e) => e.preventDefault()} onClick={() => pick(x)}>
            {x.name}{x.type && TYPE_LABEL[x.type] && <span className="muted">{TYPE_LABEL[x.type]}</span>}
          </button>
        </li>
      ))}
    </ul>
  );
}
const TYPE_LABEL: Record<string, string> = { account: 'Firma', contact: 'Kontakt', team: 'Team' };
