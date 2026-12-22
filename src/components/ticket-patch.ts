import type { Ref, Ticket, TicketPatch } from '../types';

export type FieldName = 'title' | 'description' | 'customer' | 'contact' | 'status' | 'priority' | 'type' | 'origin' | 'serialNumber' | 'workOrderType' | 'incidentType' | 'wishFrom' | 'wishTo';

/** Entfernt aus den Änderungen, was wieder dem gespeicherten Stand entspricht. */
export function changed(t: Ticket, p: TicketPatch): TicketPatch {
  const plain = (v: unknown) => (v && typeof v === 'object' ? (v as Ref).id : v) || undefined;
  return Object.fromEntries(Object.entries(p).filter(([k, v]) => plain(v) !== plain(t[k as keyof Ticket])));
}

/** Warum sich die Änderungen nicht speichern lassen */
export function invalid(t: Ticket, p: TicketPatch): string | undefined {
  const v = { ...t, ...p };
  if (!v.title.trim()) return 'Das Ticket braucht einen Titel.';
  if (v.wishFrom && v.wishTo && v.wishTo <= v.wishFrom) return 'Die Wunschzeit muss nach ihrem Beginn enden.';
}
