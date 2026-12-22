import { ACTIVE_STATUS, CASE_TYPE, PRIORITY, STATUS, USAGE } from '../config';
import type { DataProvider } from '../data/provider';
import { fmtDateTime } from '../format';
import type { AgentContext } from './types';

const cut = (t: string | undefined, n: number) => (t && t.length > n ? `${t.slice(0, n)} …` : t);

/** Stellt bei jeder Frage den aktuellen Stand des Tickets zusammen, mit den Rechten des angemeldeten Benutzers */
export async function ticketContext(data: DataProvider, id: string): Promise<AgentContext> {
  const [t, process, lines, orders, articles] = await Promise.all([data.ticket(id), data.process(id), data.timeline(id), data.workOrders(id), data.ticketArticles(id)]);
  const asset = t.asset && await data.asset(t.asset.id).catch(() => undefined);
  return {
    label: t.number, record: { table: 'incident', id },
    facts: {
      ticket: {
        nummer: t.number, titel: t.title, beschreibung: cut(t.description, 4000), status: ACTIVE_STATUS[t.status] ?? STATUS[t.status], prioritaet: PRIORITY[t.priority], art: t.type && CASE_TYPE[t.type],
        eskaliert: t.escalated, kunde: t.customer?.name, ansprechpartner: t.contact?.name, besitzer: t.owner?.name, erstellt: fmtDateTime(t.createdOn), faellig: t.resolveBy && fmtDateTime(t.resolveBy),
        phase: process?.stages.find((s) => s.id === process.activeStageId)?.name,
      },
      anlage: asset ? { name: asset.name, produkt: asset.product, kategorie: asset.category, seriennummer: asset.serial ?? t.serialNumber, standort: asset.location } : (t.asset || t.serialNumber) && { name: t.asset?.name, seriennummer: t.serialNumber },
      verlauf: lines.slice(0, 15).map((x) => ({ art: x.typeLabel, titel: x.title, von: x.mail?.from ?? x.by, datum: fmtDateTime(x.date), status: x.state, text: cut(x.text, 800) })),
      arbeitsauftraege: orders.map((o) => ({ nummer: o.number, status: o.statusName, zusammenfassung: cut(o.summary, 300) })),
      wissensartikel: articles.map((a) => ({ id: a.article.id, titel: a.article.title, verwendung: USAGE[a.usage] })),
    },
  };
}
