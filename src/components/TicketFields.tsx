import type { ReactNode } from 'react';
import { useApp, useLoad } from '../app-context';
import { ACTIVE_STATUS, CASE_TYPE, ORIGIN, PRIORITY } from '../config';
import { fromLocalInput, toLocalInput } from '../format';
import type { Ref, Ticket, TicketPatch } from '../types';
import { Field, Lookup } from '../ui';
import type { FieldName } from './ticket-patch';

const WIDE: FieldName[] = ['title', 'description'];

/** Bearbeitbare Felder eines Tickets. `only` bestimmt Auswahl und Reihenfolge. */
export function TicketFields({ t, patch, onChange, only, disabled }: { t: Ticket; patch: TicketPatch; onChange: (p: TicketPatch) => void; only: FieldName[]; disabled?: boolean }) {
  const { data } = useApp();
  const opts = useLoad(() => data.workOrderOptions(), 'options');
  const v = { ...t, ...patch };
  const set = (x: TicketPatch) => onChange({ ...patch, ...x });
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
  const fields: Record<FieldName, () => ReactNode> = {
    title: () => <Field label="Titel">{(id) => <input id={id} maxLength={200} value={v.title} onChange={(e) => set({ title: e.target.value })} />}</Field>,
    description: () => <Field label="Beschreibung">{(id) => <textarea id={id} rows={5} maxLength={2000} value={v.description ?? ''} onChange={(e) => set({ description: e.target.value })} />}</Field>,
    customer: () => <Field label="Kunde">{(id) => <Lookup id={id} clearable={false} value={v.customer} onChange={(c) => c && set({ customer: c, contact: c.id === t.customer?.id ? t.contact ?? null : null })} search={(q) => data.searchCustomers(q)} placeholder="Firma oder Kontakt" />}</Field>,
    contact: () => <Field label="Ansprechpartner">{(id) => <Lookup id={id} value={v.contact ?? undefined} onChange={(c) => set({ contact: c ?? null })} searchKey={v.customer?.id} search={(q) => data.searchContacts(q, v.customer?.type === 'account' ? v.customer.id : undefined)} placeholder="Kontakt suchen" />}</Field>,
    status: () => select('Status', v.status, ACTIVE_STATUS, (status) => set({ status })),
    priority: () => select('Priorität', v.priority, PRIORITY, (priority) => set({ priority })),
    type: () => select('Art', v.type, CASE_TYPE, (type) => set({ type })),
    origin: () => select('Ursprung', v.origin, ORIGIN, (origin) => set({ origin })),
    serialNumber: () => <Field label="Seriennummer">{(id) => <input id={id} maxLength={100} value={v.serialNumber ?? ''} onChange={(e) => set({ serialNumber: e.target.value })} />}</Field>,
    workOrderType: () => pick('Arbeitsauftragstyp', v.workOrderType, opts.data?.types, (workOrderType) => set({ workOrderType })),
    incidentType: () => pick('Vorfalltyp', v.incidentType, opts.data?.incidentTypes, (incidentType) => set({ incidentType })),
    wishFrom: () => <Field label="Wunschzeit von">{(id) => <input id={id} type="datetime-local" value={toLocalInput(v.wishFrom)} onChange={(e) => set({ wishFrom: fromLocalInput(e.target.value) })} />}</Field>,
    wishTo: () => <Field label="Wunschzeit bis">{(id) => <input id={id} type="datetime-local" value={toLocalInput(v.wishTo)} onChange={(e) => set({ wishTo: fromLocalInput(e.target.value) })} />}</Field>,
  };
  return <fieldset className="field-grid" disabled={disabled}>{only.map((f) => <div key={f} className={WIDE.includes(f) ? 'wide' : f === 'wishFrom' ? 'row-start' : undefined}>{fields[f]()}</div>)}</fieldset>;
}
