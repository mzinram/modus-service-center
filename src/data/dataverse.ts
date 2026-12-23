import { SLA_STATUS } from '../sla';
import type { IContext } from '@microsoft/power-apps/app';
import { getClient, type IOperationResult } from '@microsoft/power-apps/data';
import { dataSourcesInfo } from '../../.power/schemas/appschemas/dataSourcesInfo';
import { CHECK, CREW, TEAM_NAMES, MAP_KEY_VARIABLE, REQUIREMENT_CANCELED, SERVICE, SERVICE_STATUS, WORK_PLACE, PHASE, PROCESSES, STOP_OPEN, TOUR_PLANNED, TOUR_SERVICE, WO, TIME_TYPE_WORK } from '../config';
import { groupBy, minutesBetween, orderTitle } from '../format';
import type {
  Deletion, DeleteTarget, Project, ProjectInput, ProjectTask, TaskLink, TaskMove, SeriesSlot, Article, ArticleDetail, DayTeam, Membership, TeamPart, NewServiceActivity, ServiceActivity, ServiceType, Sla, LinkedArticle, NewArticle, Absence, Asset, AssetHistory, Booking, BookingStatus, CheckItem, Checklist, EmailDetail, InboxItem, InboxKind, Me, NewActivity, NewTicket, NewWorkOrder, ProcessStage, Ref,
  Requirement, Resource, Ticket, TicketPatch, TicketProcess, TicketScope, TimeEntry, TimelineItem, Tour, TourHead, TourStop, WorkOrder, WorkOrderOptions,
} from '../types';
import type { DataProvider } from './provider';
import { articleHtml, checkTeamMove, keywordsOf, nextTeamName, projectColor, RESOURCE_COLORS, teamPrefix } from './shared';
import { toText } from './text';

type Row = Record<string, unknown>;
type SetName = Exclude<keyof typeof dataSourcesInfo, 'closeincident'>;
interface Query { select?: string[]; filter?: string; orderBy?: string[]; top?: number; expand?: string[] }

const LABEL = '@OData.Community.Display.V1.FormattedValue';
const TYPE = '@Microsoft.Dynamics.CRM.lookuplogicalname';

const client = getClient(dataSourcesInfo);

async function unwrap<T>(p: Promise<IOperationResult<T>>): Promise<T> {
  const r = await p;
  if (!r.success) throw new Error(message(r.error));
  return r.data;
}
/** Holt aus Fehlern des SDK den Text, den Dataverse geliefert hat. */
function message(e: unknown): string {
  const raw = (e as { message?: string } | undefined)?.message ?? '';
  const inner = /"message"\s*:\s*"((?:[^"\\]|\\.)*)"/.exec(raw)?.[1];
  return inner?.replace(/\\"/g, '"').replace(/\\r?\\n/g, ' ') || raw || 'Der Aufruf in Dataverse ist fehlgeschlagen.';
}

const list = (set: SetName, q: Query) => unwrap(client.retrieveMultipleRecordsAsync<Row>(set, q));
const get = (set: SetName, id: string, q: Query = {}) => unwrap(client.retrieveRecordAsync<Row>(set, id, q));
const create = (set: SetName, rec: Row) => unwrap(client.createRecordAsync<Row, Row>(set, compact(rec)));
const update = (set: SetName, id: string, rec: Row) => unwrap(client.updateRecordAsync<Row, Row>(set, id, rec));
const remove = (set: SetName, id: string) => unwrap(client.deleteRecordAsync(set, id));

const compact = (r: Row) => Object.fromEntries(Object.entries(r).filter(([, v]) => v !== undefined && v !== ''));
const s = (v: unknown) => (v == null || v === '' ? undefined : String(v));
const n = (v: unknown) => (v == null ? undefined : Number(v));
const label = (r: Row, col: string) => s(r[col + LABEL]);
const quote = (v: string) => v.replace(/'/g, "''");
const bind = (set: string, id?: string) => (id ? `/${set}(${id})` : undefined);
const lookup = (r: Row, col: string): Ref | undefined => {
  const id = s(r[`_${col}_value`]);
  return id ? { id, name: s(r[`_${col}_value${LABEL}`]) ?? '(ohne Namen)', type: s(r[`_${col}_value${TYPE}`]) } : undefined;
};
const TICKET_COLS = [
  'incidentid', 'ticketnumber', 'title', 'description', '_customerid_value', '_primarycontactid_value', '_ownerid_value', 'prioritycode', 'casetypecode',
  'caseorigincode', 'statecode', 'statuscode', '_subjectid_value', '_productid_value', 'productserialnumber', '_m365_primarekundenanlage_value',
  '_mc_arbeitsauftragstyp_value', '_msdyn_incidenttype_value', 'mc_wunschzeitvon', 'mc_wunschzeitbis', 'responseby', 'resolveby', 'isescalated', 'firstresponsesent', '_slaid_value', 'createdon', 'modifiedon',
];
const toTicket = (r: Row): Ticket => ({
  id: String(r.incidentid), number: s(r.ticketnumber) ?? '–', title: s(r.title) ?? '(ohne Titel)', description: s(r.description),
  customer: lookup(r, 'customerid'), contact: lookup(r, 'primarycontactid'), owner: lookup(r, 'ownerid'),
  priority: n(r.prioritycode) ?? 2, type: n(r.casetypecode), origin: n(r.caseorigincode), state: n(r.statecode) ?? 0, status: n(r.statuscode) ?? 1,
  subject: lookup(r, 'subjectid'), product: lookup(r, 'productid'), serialNumber: s(r.productserialnumber), asset: lookup(r, 'm365_primarekundenanlage'),
  workOrderType: lookup(r, 'mc_arbeitsauftragstyp'), incidentType: lookup(r, 'msdyn_incidenttype'), wishFrom: s(r.mc_wunschzeitvon), wishTo: s(r.mc_wunschzeitbis),
  responseBy: s(r.responseby), resolveBy: s(r.resolveby), escalated: r.isescalated === true, firstResponse: r.firstresponsesent === true, sla: lookup(r, 'slaid'), createdOn: String(r.createdon), modifiedOn: String(r.modifiedon),
});

const WO_COLS = [
  'msdyn_workorderid', 'msdyn_name', 'msdyn_workordersummary', 'msdyn_systemstatus', '_msdyn_workordertype_value', '_msdyn_serviceaccount_value',
  '_msdyn_customerasset_value', '_msdyn_servicerequest_value', '_msdyn_primaryincidenttype_value', 'createdon', 'msdyn_timefrompromised', 'msdyn_timetopromised',
];
/** Datum ohne Uhrzeit als JJJJ-MM-TT in Ortszeit */
const dayOf = (v: unknown) => { const t = s(v); if (!t || t.length === 10) return t; const d = new Date(t); return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`; };
const toWorkOrder = (r: Row): WorkOrder => ({
  id: String(r.msdyn_workorderid), number: s(r.msdyn_name) ?? '–', summary: toText(s(r.msdyn_workordersummary)), incident: lookup(r, 'msdyn_primaryincidenttype')?.name, systemStatus: n(r.msdyn_systemstatus) ?? 0,
  statusName: label(r, 'msdyn_systemstatus') ?? '–', type: lookup(r, 'msdyn_workordertype')?.name, account: lookup(r, 'msdyn_serviceaccount'),
  asset: lookup(r, 'msdyn_customerasset'), ticket: lookup(r, 'msdyn_servicerequest'), createdOn: String(r.createdon), windowStart: s(r.msdyn_timefrompromised), windowEnd: s(r.msdyn_timetopromised),
});

/** Ort und Kunde eines Arbeitsauftrags für Tafel und Karte */
const PLACE_COLS = 'msdyn_workorderid,msdyn_name,msdyn_address1,msdyn_postalcode,msdyn_city,msdyn_latitude,msdyn_longitude,_msdyn_serviceaccount_value,_msdyn_servicerequest_value,_modus_projektid_value,_msdyn_primaryincidenttype_value,msdyn_workordersummary';
const titleOf = (wo: Row) => orderTitle({ summary: toText(s(wo.msdyn_workordersummary)), incident: lookup(wo, 'msdyn_primaryincidenttype')?.name });
/** Bezeichnung der Tätigkeit, sonst die Auftragsnummer */
const taskName = (wo: Row) => titleOf(wo) || String(wo.msdyn_name);
const place = (wo: Row) => {
  const account = lookup(wo, 'msdyn_serviceaccount');
  // 0/0 steht in alten Datensätzen für „nicht geocodiert“
  const known = !!n(wo.msdyn_latitude) && !!n(wo.msdyn_longitude);
  return {
    title: titleOf(wo), account: account?.name, accountId: account?.id, city: s(wo.msdyn_city), ticketId: s(wo._msdyn_servicerequest_value),
    project: wo._modus_projektid_value ? { id: String(wo._modus_projektid_value), task: taskName(wo) } : undefined,
    address: [s(wo.msdyn_address1), [s(wo.msdyn_postalcode), s(wo.msdyn_city)].filter(Boolean).join(' ')].filter(Boolean).join(', ') || undefined,
    lat: known ? n(wo.msdyn_latitude) : undefined, lon: known ? n(wo.msdyn_longitude) : undefined,
  };
};
/** Startort nach der Einstellung an der Ressource: 690970000 eigene Adresse, 690970001 Organisationseinheit */
const startPlace = (r: Row) => {
  const user = r.UserId as Row | null, unit = r.msdyn_OrganizationalUnit as Row | null;
  if (r.msdyn_startlocation === 690970000 && user?.address1_latitude) return { lat: Number(user.address1_latitude), lon: Number(user.address1_longitude), label: s(user.address1_composite)?.split(/[\r\n]+/).slice(0, 2).join(', ') ?? 'Eigene Adresse' };
  if (r.msdyn_startlocation === 690970001 && unit?.msdyn_latitude) return { lat: Number(unit.msdyn_latitude), lon: Number(unit.msdyn_longitude), label: s(unit.msdyn_name) ?? 'Standort' };
  return undefined;
};
const travelCols = (start: Date, travel?: number): Row => (travel == null ? {} : { msdyn_estimatedtravelduration: Math.round(travel), msdyn_estimatedarrivaltime: new Date(start.getTime() + travel * 60000).toISOString() });

const timeCols = (name: string, start: Date, end: Date) => ({ name: name.slice(0, 100), starttime: start.toISOString(), endtime: end.toISOString(), duration: Math.round((end.getTime() - start.getTime()) / 60000) });
const SERVICE_COLS = ['activityid', 'subject', 'description', 'location', 'statecode', 'statuscode', 'scheduledstart', 'scheduleddurationminutes', '_serviceid_value', '_regardingobjectid_value', '_modus_kundenanlageid_value', 'createdon'];
/** Kontakte (2) und Firmen (5) sind externe Personen, Benutzer (3) die eigenen */
const EXTERNAL_TYPES = [2, 5];
const PERSON_TYPES = [3, ...EXTERNAL_TYPES];
const phaseOfStatus = (r: Row) => n(r.msdyn_fieldservicestatus) ?? SERVICE_STATUS[Number(r.msdyn_serviceappointmentstatus)]?.phase ?? PHASE.scheduled;
/** Lädt Zeilen zu vielen IDs in Paketen, damit die Adresse der Abfrage nicht zu lang wird */
async function anyOf(col: string, ids: string[], load: (filter: string) => Promise<Row[]>, size = 25) {
  const parts = Array.from({ length: Math.ceil(ids.length / size) }, (_, i) => ids.slice(i * size, i * size + size));
  return (await Promise.all(parts.map((p) => load(p.map((id) => `${col} eq ${id}`).join(' or '))))).flat();
}

const TOUR_COLS = ['modus_tourid', 'modus_name', 'modus_datum', 'modus_status', 'modus_anzahlstopps', 'modus_distanzkm', 'modus_fahrzeitmin', '_modus_ressourceid_value'];
const toTour = (r: Row): TourHead => ({
  id: String(r.modus_tourid), name: s(r.modus_name) ?? 'Tour', date: (s(r.modus_datum) ?? '').slice(0, 10), status: n(r.modus_status) ?? TOUR_PLANNED, resource: lookup(r, 'modus_ressourceid'),
  stopCount: n(r.modus_anzahlstopps), km: n(r.modus_distanzkm), minutes: n(r.modus_fahrzeitmin),
});

const ASSET_COLS = [
  'msdyn_customerassetid', 'msdyn_name', '_msdyn_account_value', '_msdyn_product_value', '_msdyn_customerassetcategory_value', '_msdyn_parentasset_value',
  '_msdyn_functionallocation_value', 'msdyn_assettag', 'statecode',
];
const toAsset = (r: Row): Asset => ({
  id: String(r.msdyn_customerassetid), name: s(r.msdyn_name) ?? '(ohne Namen)', account: lookup(r, 'msdyn_account'), product: lookup(r, 'msdyn_product')?.name,
  category: lookup(r, 'msdyn_customerassetcategory')?.name, parent: lookup(r, 'msdyn_parentasset'), location: lookup(r, 'msdyn_functionallocation')?.name,
  serial: s(r.msdyn_assettag), state: n(r.statecode) ?? 0,
});

const isTicketRef = (r?: Ref) => (r?.type === 'incident' ? r : undefined);
const byName = (a: { name: string }, b: { name: string }) => a.name.localeCompare(b.name, 'de');

const MAIL_COLS = ['sender', 'torecipients', '_emailsender_value'];
const address = (name?: string, addr?: string) => (name && addr && name.toLowerCase() !== addr.toLowerCase() ? `${name} <${addr}>` : name ?? addr);
const sender = (r: Row) => address(lookup(r, 'emailsender')?.name, s(r.sender));
const recipients = (r: Row) => s(r.torecipients)?.split(';').map((x) => x.trim()).filter(Boolean).join('; ');
const ARTICLE_COLS = ['knowledgearticleid', 'title', 'description', 'statecode', 'statuscode', 'isinternal', 'modifiedon'];
const ARTICLE_TEXT = ['title', 'keywords', 'description', 'content'];
const ARTICLE_NEEDS_REVIEW = 3;
const toArticle = (r: Row): Article => ({
  id: String(r.knowledgearticleid), title: s(r.title) ?? '(ohne Titel)', summary: s(r.description), published: r.statecode === 3, stateName: label(r, 'statuscode') ?? 'Entwurf', internal: r.isinternal === true, modifiedOn: String(r.modifiedon),
});
const TIME_COLS = ['msdyn_timeentryid', 'msdyn_start', 'msdyn_end', 'msdyn_duration', 'msdyn_externaldescription', '_modus_anfrageid_value', '_ownerid_value'];

/** Zuordnungen bis 23:59 Uhr gelten in der App bis zum Tageswechsel */
function groupEnd(value: string) {
  const end = new Date(value);
  if (end.getHours() === 23 && end.getMinutes() === 59) end.setHours(24, 0, 0, 0);
  return end.toISOString();
}

export class DataverseProvider implements DataProvider {
  readonly demo = false;
  private user?: Promise<Me>;
  private ctx: IContext;
  constructor(ctx: IContext) { this.ctx = ctx; }

  me() {
    return (this.user ??= (async () => {
      const u = this.ctx.user;
      if (u.systemUserId) return { id: u.systemUserId.replace(/[{}]/g, ''), name: u.fullName ?? 'Angemeldet' };
      if (!u.objectId) throw new Error('Der angemeldete Benutzer konnte nicht ermittelt werden.');
      const [r] = await list('systemusers', { select: ['systemuserid', 'fullname'], filter: `azureactivedirectoryobjectid eq ${u.objectId}`, top: 1 });
      if (!r) throw new Error('Für dich gibt es in dieser Umgebung keinen Benutzer.');
      return { id: String(r.systemuserid), name: String(r.fullname) };
    })());
  }

  // ---------- Eingang ----------
  async inbox(kind: InboxKind): Promise<InboxItem[]> {
    if (kind === 'email') {
      const rows = await list('emails', {
        select: ['activityid', 'subject', 'sender', '_emailsender_value', '_regardingobjectid_value', 'createdon', 'senton', 'statuscode', '_ownerid_value'],
        filter: 'directioncode eq false', orderBy: ['createdon desc'], top: 100,
      });
      return rows.map((r) => {
        const from = lookup(r, 'emailsender');
        const about = lookup(r, 'regardingobjectid');
        return {
          id: String(r.activityid), kind, title: s(r.subject) ?? '(ohne Betreff)', from: from?.name ?? s(r.sender),
          customer: from?.type === 'account' || from?.type === 'contact' ? from : about?.type === 'account' || about?.type === 'contact' ? about : undefined,
          preview: about ? `Bezug: ${about.name}` : undefined, date: String(r.createdon), status: label(r, 'statuscode'), ticket: isTicketRef(about), owner: lookup(r, 'ownerid')?.name,
        };
      });
    }
    if (kind === 'conversation') {
      const rows = await list('msdyn_ocliveworkitems', {
        select: ['activityid', 'subject', 'msdyn_title', 'msdyn_channel', 'statuscode', 'createdon', '_msdyn_customer_value', '_msdyn_issueid_value', '_regardingobjectid_value', '_msdyn_activeagentid_value', 'description'],
        orderBy: ['createdon desc'], top: 100,
      });
      return rows.map((r) => {
        const customer = lookup(r, 'msdyn_customer');
        const issue = lookup(r, 'msdyn_issueid');
        return {
          id: String(r.activityid), kind, title: s(r.msdyn_title) ?? s(r.subject) ?? '(ohne Titel)', from: customer?.name ?? 'Unbekannter Kontakt', customer,
          preview: toText(s(r.description)), date: String(r.createdon), channel: label(r, 'msdyn_channel'), status: label(r, 'statuscode'),
          ticket: issue ? { ...issue, type: 'incident' } : isTicketRef(lookup(r, 'regardingobjectid')), owner: lookup(r, 'msdyn_activeagentid')?.name,
        };
      });
    }
    const rows = await list('incidents', { select: TICKET_COLS, filter: 'statecode eq 0', orderBy: ['createdon desc'], top: 100 });
    return rows.map((r) => {
      const t = toTicket(r);
      return {
        id: t.id, kind, title: t.title, from: t.customer?.name, customer: t.customer, preview: toText(t.description), date: t.createdOn,
        channel: label(r, 'caseorigincode'), status: label(r, 'statuscode'), ticket: { id: t.id, name: t.number }, owner: t.owner?.name,
      };
    });
  }

  async email(id: string): Promise<EmailDetail> {
    const [r, x] = await Promise.all([
      get('emails', id, { select: ['subject', 'description', 'directioncode', 'senton', 'createdon', 'statuscode', 'attachmentcount', ...MAIL_COLS] }),
      // Beteiligte mit Namen, Cc und Dateinamen; fehlen sie, reichen die Adressen aus der E-Mail selbst
      get('emails', id, { select: ['activityid'], expand: ['email_activity_parties($select=participationtypemask,addressused,_partyid_value)', 'email_activity_mime_attachment($select=filename)'] }).catch((): Row => ({})),
    ]);
    const parties = (mask: number) => ((x.email_activity_parties ?? []) as Row[]).filter((p) => p.participationtypemask === mask).map((p) => address(lookup(p, 'partyid')?.name, s(p.addressused))).filter(Boolean).join('; ') || undefined;
    return {
      html: s(r.description) ?? '', subject: s(r.subject) ?? '(ohne Betreff)', from: parties(1) ?? sender(r), to: parties(2) ?? recipients(r), cc: parties(3), bcc: parties(4),
      incoming: r.directioncode === false, date: s(r.senton) ?? String(r.createdon), status: label(r, 'statuscode'), attachments: n(r.attachmentcount) ?? 0,
      files: ((x.email_activity_mime_attachment ?? []) as Row[]).map((f) => s(f.filename)).filter((f) => f !== undefined),
    };
  }

  async linkToTicket(kind: InboxKind, id: string, ticketId: string) {
    if (kind === 'email') await update('emails', id, { 'regardingobjectid_incident_email@odata.bind': bind('incidents', ticketId) });
    if (kind === 'conversation') await update('msdyn_ocliveworkitems', id, { 'regardingobjectid_incident_msdyn_ocliveworkitem@odata.bind': bind('incidents', ticketId) });
  }

  // ---------- Tickets ----------
  async tickets(scope: TicketScope, search: string) {
    const f = [scope === 'closed' ? 'statecode ne 0' : 'statecode eq 0'];
    if (scope === 'mine') f.push(`_ownerid_value eq ${(await this.me()).id}`);
    if (scope === 'teams') {
      // "_owningteam_value ne null" liefert auch Tickets von Benutzern, deshalb über die IDs der eigenen Teams
      const teams = await list('teams', { select: ['teamid'], filter: `teammembership_association/any(u:u/systemuserid eq ${(await this.me()).id})` });
      if (!teams.length) return [];
      f.push(`Microsoft.Dynamics.CRM.In(PropertyName='ownerid',PropertyValues=[${teams.map((t) => `"${String(t.teamid)}"`).join(',')}])`);
    }
    if (search) {
      const q = quote(search);
      f.push(`(contains(title,'${q}') or contains(ticketnumber,'${q}') or contains(customerid_account/name,'${q}') or contains(customerid_contact/fullname,'${q}'))`);
    }
    return (await list('incidents', { select: TICKET_COLS, filter: f.join(' and '), orderBy: ['createdon desc'], top: 250 })).map(toTicket);
  }
  async ticket(id: string) { return toTicket(await get('incidents', id, { select: TICKET_COLS })); }

  async createTicket(t: NewTicket) {
    // Der Schlüssel wird hier vergeben, damit die App nicht davon abhängt, ob das SDK den Datensatz zurückliefert
    const id = crypto.randomUUID();
    await create('incidents', {
      incidentid: id, title: t.title, description: t.description?.slice(0, 2000), prioritycode: t.priority, caseorigincode: t.origin,
      [t.customer.type === 'contact' ? 'customerid_contact@odata.bind' : 'customerid_account@odata.bind']: bind(t.customer.type === 'contact' ? 'contacts' : 'accounts', t.customer.id),
      'primarycontactid@odata.bind': bind('contacts', t.contact?.id), 'm365_PrimareKundenanlage@odata.bind': bind('msdyn_customerassets', t.asset?.id),
    });
    if (t.source) await this.linkToTicket(t.source.kind, t.source.id, id);
    return id;
  }

  async slas(ticketId: string): Promise<Sla[]> {
    const [t, rows] = await Promise.all([
      get('incidents', ticketId, { select: ['_firstresponsebykpiid_value', '_resolvebykpiid_value'] }),
      list('slakpiinstances', { select: ['slakpiinstanceid', 'name', 'status', 'applicablefromvalue', 'warningtime', 'failuretime', 'succeededon', 'createdon'], filter: `_regarding_value eq ${ticketId} and status ne ${SLA_STATUS.canceled}`, orderBy: ['createdon desc'], top: 50 }),
    ]);
    const kind = (id: unknown): Sla['kind'] => (id === t._firstresponsebykpiid_value ? 'response' : id === t._resolvebykpiid_value ? 'resolve' : 'other');
    const all = rows.map((r) => {
      const k = kind(r.slakpiinstanceid);
      return {
        id: String(r.slakpiinstanceid), kind: k, name: { response: 'Erste Antwort', resolve: 'Lösung', other: s(r.name) ?? 'SLA' }[k], status: n(r.status) ?? SLA_STATUS.running,
        start: s(r.applicablefromvalue) ?? s(r.createdon), warn: s(r.warningtime), due: s(r.failuretime), done: s(r.succeededon),
      };
    });
    // Je Kennzahl nur die neueste Messung
    const order = { response: 0, resolve: 1, other: 2 };
    return all.filter((x, i) => all.findIndex((y) => y.name === x.name) === i).sort((a, b) => order[a.kind] - order[b.kind]);
  }
  async markFirstResponse(ticketId: string) { await update('incidents', ticketId, { firstresponsesent: true }); }
  async updateTicket(id: string, p: TicketPatch) {
    const rec: Row = {};
    const map: [keyof TicketPatch, string][] = [
      ['title', 'title'], ['description', 'description'], ['priority', 'prioritycode'], ['type', 'casetypecode'], ['origin', 'caseorigincode'],
      ['status', 'statuscode'], ['serialNumber', 'productserialnumber'], ['wishFrom', 'mc_wunschzeitvon'], ['wishTo', 'mc_wunschzeitbis'],
    ];
    for (const [k, col] of map) if (k in p) rec[col] = p[k] ?? null;
    if ('contact' in p) rec['primarycontactid@odata.bind'] = bind('contacts', p.contact?.id) ?? null;
    if ('asset' in p) rec['m365_PrimareKundenanlage@odata.bind'] = bind('msdyn_customerassets', p.asset?.id) ?? null;
    if ('workOrderType' in p) rec['mc_Arbeitsauftragstyp@odata.bind'] = bind('msdyn_workordertypes', p.workOrderType?.id) ?? null;
    if ('incidentType' in p) rec['msdyn_incidenttype@odata.bind'] = bind('msdyn_incidenttypes', p.incidentType?.id) ?? null;
    if (p.customer) rec[p.customer.type === 'contact' ? 'customerid_contact@odata.bind' : 'customerid_account@odata.bind'] = bind(p.customer.type === 'contact' ? 'contacts' : 'accounts', p.customer.id);
    await update('incidents', id, rec);
  }
  async assignTicket(id: string, to: Ref) { await update('incidents', id, { 'ownerid@odata.bind': bind(to.type === 'team' ? 'teams' : 'systemusers', to.id) }); }

  async resolveTicket(id: string, resolution: string, status: number) {
    // „Behoben“ darf nur über die Aktion CloseIncident gesetzt werden, nicht per Update
    await unwrap(client.executeAsync<unknown, void>({
      dataverseRequest: {
        action: 'customapi',
        parameters: {
          operationName: 'CloseIncident', tableName: 'closeincident',
          body: { IncidentResolution: { '@odata.type': 'Microsoft.Dynamics.CRM.incidentresolution', subject: resolution, 'incidentid@odata.bind': bind('incidents', id) }, Status: status },
        },
      },
    }));
  }
  async cancelTicket(id: string) { await update('incidents', id, { statecode: 2, statuscode: 6 }); }
  async reopenTicket(id: string) { await update('incidents', id, { statecode: 0, statuscode: 1 }); }

  // ---------- Ticketprozess ----------
  async process(ticketId: string): Promise<TicketProcess | null> {
    const found = (await Promise.all(PROCESSES.map(async (c) => {
      const rows = await list(c.set as SetName, {
        select: ['businessprocessflowinstanceid', '_activestageid_value', 'statecode', 'modifiedon'], filter: `_${c.incident}_value eq ${ticketId}`, orderBy: ['modifiedon desc'], top: 1,
      });
      return rows.map((r) => ({ c, r }));
    }))).flat().sort((a, b) => Number(a.r.statecode) - Number(b.r.statecode) || String(b.r.modifiedon).localeCompare(String(a.r.modifiedon)));
    if (!found.length) return null;
    const { c, r } = found[0];
    return { instanceId: String(r.businessprocessflowinstanceid), source: c.set, name: c.name, stages: c.stages, activeStageId: String(r._activestageid_value), finished: r.statecode === 1 };
  }
  async startProcess(ticketId: string) {
    const c = PROCESSES[0];
    await create(c.set as SetName, {
      [`${c.incident}@odata.bind`]: bind('incidents', ticketId), 'activestageid@odata.bind': bind('processstages', c.stages[0].id),
      'processid@odata.bind': bind('workflows', c.processId), traversedpath: c.stages[0].id,
    });
  }
  async setStage(ticketId: string, p: TicketProcess, stageId: string) {
    const i = p.stages.findIndex((x) => x.id === stageId);
    const rec: Row = { 'activestageid@odata.bind': bind('processstages', stageId), traversedpath: p.stages.slice(0, i + 1).map((x) => x.id).join(',') };
    if (p.stages[i].onWorkOrder) {
      const [wo] = await this.workOrders(ticketId);
      if (!wo) throw new Error('Diese Phase gehört zum Arbeitsauftrag. Bitte zuerst einen Arbeitsauftrag erstellen.');
      rec['bpf_msdyn_workorderid@odata.bind'] = bind('msdyn_workorders', wo.id);
    }
    await update(p.source as SetName, p.instanceId, rec);
  }
  async finishProcess(p: TicketProcess) { await update(p.source as SetName, p.instanceId, { statecode: 1, statuscode: 2 }); }

  // ---------- Checklisten ----------
  async checklists(ticketId: string): Promise<Checklist[]> {
    const [lists, items] = await Promise.all([
      list('mc_cls', { select: ['mc_clid', 'mc_target_field'], filter: `_modus_anfrageid_value eq ${ticketId} and statecode eq 0`, orderBy: ['createdon asc'], top: 50 }),
      list('mc_cl_items', { select: ['mc_cl_itemid', 'mc_name', 'mc_no', 'mc_is_required', 'mc_is_done', 'mc_comment', '_mc_cl_value'], filter: `mc_cl/_modus_anfrageid_value eq ${ticketId} and statecode eq 0`, orderBy: ['mc_no asc'], top: 500 }),
    ]);
    return lists.map((l) => ({
      id: String(l.mc_clid), stageId: s(l.mc_target_field) ?? '',
      items: items.filter((i) => i._mc_cl_value === l.mc_clid).map((i) => ({ id: String(i.mc_cl_itemid), no: n(i.mc_no) ?? 0, name: s(i.mc_name) ?? '–', required: i.mc_is_required === true, done: i.mc_is_done === CHECK.itemDone, comment: s(i.mc_comment) })),
    }));
  }
  async createChecklist(ticketId: string, stage: ProcessStage, items: CheckItem[]): Promise<Checklist> {
    const found = (await this.checklists(ticketId)).find((l) => l.stageId === stage.id);
    if (found) return found;
    const id = crypto.randomUUID();
    const rows = items.map((x) => ({ ...x, id: crypto.randomUUID() }));
    // Das Zielfeld trägt die Phase. Die Plugin-Logik der Vertriebs-Checklisten erwartet Lead oder Verkaufschance und bleibt deshalb aus.
    await create('mc_cls', {
      mc_clid: id, mc_name: stage.name, mc_target_field: stage.id, mc_result: CHECK.open, mc_elemente_state: CHECK.notDone, mc_assumption_of_risk_state: CHECK.no,
      mc_four_eye_principle_state: CHECK.no, mc_suppress_plugin_logic: true, 'modus_AnfrageId@odata.bind': bind('incidents', ticketId),
    });
    try {
      for (const x of rows) await this.createItem(id, x);
    } catch (e) {
      // Keine halbe Liste stehen lassen
      for (const x of rows) await remove('mc_cl_items', x.id).catch(() => undefined);
      await remove('mc_cls', id).catch(() => undefined);
      throw e;
    }
    return { id, stageId: stage.id, items: rows };
  }
  private createItem(listId: string, x: CheckItem) {
    return create('mc_cl_items', {
      mc_cl_itemid: x.id, mc_name: x.name, mc_no: x.no, mc_is_required: x.required, mc_is_done: x.done ? CHECK.itemDone : CHECK.itemOpen, mc_suppress_plugin_logic: true, 'mc_cl@odata.bind': bind('mc_cls', listId),
    });
  }
  private listState(listId: string, all: CheckItem[]) {
    const state = all.every((x) => x.done) ? CHECK.allDone : all.every((x) => x.done || !x.required) ? CHECK.requiredDone : CHECK.notDone;
    return update('mc_cls', listId, { mc_elemente_state: state });
  }
  async saveCheckItem(listId: string, x: CheckItem, all: CheckItem[]) {
    await update('mc_cl_items', x.id, { mc_is_done: x.done ? CHECK.itemDone : CHECK.itemOpen, mc_comment: x.comment ?? null });
    await this.listState(listId, all);
  }
  async addCheckItem(listId: string, x: CheckItem, all: CheckItem[]) { await this.createItem(listId, x); await this.listState(listId, all); }
  async removeCheckItem(listId: string, x: CheckItem, all: CheckItem[]) { await remove('mc_cl_items', x.id); await this.listState(listId, all); }

  // ---------- Wissen ----------
  private articles = async (filter: string) => (await list('knowledgearticles', { select: ARTICLE_COLS, filter: `statecode eq 3 and isrootarticle eq false and islatestversion eq true and (${filter})`, orderBy: ['modifiedon desc'], top: 50 })).map(toArticle);
  async searchArticles(q: string) { return this.articles(ARTICLE_TEXT.map((c) => `contains(${c},'${quote(q)}')`).join(' or ')); }
  async suggestArticles(text: string) {
    const words = keywordsOf(text);
    if (!words.length) return [];
    const rows = await this.articles(words.flatMap((w) => ['title', 'keywords'].map((c) => `contains(${c},'${quote(w)}')`)).join(' or '));
    const score = (a: Article) => words.filter((w) => a.title.toLowerCase().includes(w)).length;
    return rows.sort((a, b) => score(b) - score(a)).slice(0, 8);
  }
  async article(id: string): Promise<ArticleDetail> {
    const r = await get('knowledgearticles', id, { select: [...ARTICLE_COLS, 'content', 'articlepublicnumber', 'majorversionnumber', 'minorversionnumber'] });
    return { ...toArticle(r), html: s(r.content) ?? '', number: s(r.articlepublicnumber), version: `${r.majorversionnumber}.${r.minorversionnumber}` };
  }
  async ticketArticles(ticketId: string): Promise<LinkedArticle[]> {
    const rows = await list('knowledgearticleincidents', { select: ['knowledgearticleincidentid', 'knowledgeusage', '_knowledgearticleid_value'], filter: `_incidentid_value eq ${ticketId} and statecode eq 0`, orderBy: ['createdon desc'], top: 50 });
    const ids = [...new Set(rows.map((r) => s(r._knowledgearticleid_value)).filter((x) => x !== undefined))];
    if (!ids.length) return [];
    const found = new Map((await list('knowledgearticles', { select: ARTICLE_COLS, filter: ids.map((x) => `knowledgearticleid eq ${x}`).join(' or ') })).map((r) => [String(r.knowledgearticleid), toArticle(r)]));
    return rows.flatMap((r) => { const article = found.get(String(r._knowledgearticleid_value)); return article ? [{ id: String(r.knowledgearticleincidentid), usage: n(r.knowledgeusage) ?? 1, article }] : []; });
  }
  async linkArticle(ticketId: string, articleId: string, usage: number) {
    await create('knowledgearticleincidents', { knowledgeusage: usage, 'incidentid@odata.bind': bind('incidents', ticketId), 'knowledgearticleid@odata.bind': bind('knowledgearticles', articleId) });
  }
  async setArticleUsage(linkId: string, usage: number) { await update('knowledgearticleincidents', linkId, { knowledgeusage: usage }); }
  async unlinkArticle(linkId: string) { await remove('knowledgearticleincidents', linkId); }
  async createArticle(ticketId: string, a: NewArticle) {
    const [lang] = await list('languagelocale', { select: ['languagelocaleid'], filter: 'localeid eq 1031', top: 1 });
    const knowledgearticleid = crypto.randomUUID();
    await create('knowledgearticles', {
      knowledgearticleid, title: a.title.trim(), content: articleHtml(a.problem, a.solution), keywords: a.keywords.trim(), description: a.solution.trim().slice(0, 150), isinternal: a.internal,
      'languagelocaleid@odata.bind': bind('languagelocale', lang && String(lang.languagelocaleid)),
    });
    try {
      if (a.review) await update('knowledgearticles', knowledgearticleid, { statuscode: ARTICLE_NEEDS_REVIEW });
      await this.linkArticle(ticketId, knowledgearticleid, 3);
    } catch (e) {
      // Ohne Verknüpfung keinen verwaisten Entwurf zurücklassen, sonst entstünde beim nächsten Versuch ein zweiter
      await remove('knowledgearticles', knowledgearticleid).catch(() => undefined);
      throw e;
    }
  }

  // ---------- Stempelzeiten ----------
  private toTime = (r: Row): TimeEntry => ({
    id: String(r.msdyn_timeentryid), ticket: lookup(r, 'modus_anfrageid'), start: String(r.msdyn_start), end: s(r.msdyn_end), minutes: n(r.msdyn_duration) ?? 0,
    note: s(r.msdyn_externaldescription), by: lookup(r, 'ownerid')?.name,
  });
  async running(): Promise<TimeEntry | null> {
    const rows = await list('msdyn_timeentries', { select: TIME_COLS, filter: `_ownerid_value eq ${(await this.me()).id} and msdyn_end eq null and _modus_anfrageid_value ne null and statecode eq 0`, orderBy: ['msdyn_start desc'], top: 1 });
    return rows[0] ? this.toTime(rows[0]) : null;
  }
  async timeEntries(ticketId: string) {
    return (await list('msdyn_timeentries', { select: TIME_COLS, filter: `_modus_anfrageid_value eq ${ticketId} and statecode eq 0`, orderBy: ['msdyn_start desc'], top: 200 })).map(this.toTime);
  }
  async clockIn(ticket: Pick<Ticket, 'id' | 'number'>) {
    const me = await this.me();
    const [open, resource] = await Promise.all([this.running(), list('bookableresources', { select: ['bookableresourceid'], filter: `_userid_value eq ${me.id} and statecode eq 0`, top: 1 })]);
    if (open) throw new Error(`Du bist noch auf „${open.ticket?.name ?? 'einem Ticket'}“ eingestempelt.`);
    // Ohne Ende gilt der Zeiteintrag als laufend
    await create('msdyn_timeentries', {
      msdyn_timeentryid: crypto.randomUUID(), msdyn_description: `Ticketzeit | ${ticket.number}`, msdyn_type: TIME_TYPE_WORK, msdyn_start: new Date().toISOString(),
      'modus_AnfrageId@odata.bind': bind('incidents', ticket.id), 'msdyn_bookableresource@odata.bind': bind('bookableresources', resource[0] && String(resource[0].bookableresourceid)),
    });
  }
  async clockOut(e: TimeEntry, end: string, note?: string) {
    await update('msdyn_timeentries', e.id, { msdyn_end: end, msdyn_duration: minutesBetween(e.start, end), ...(note && { msdyn_externaldescription: note }) });
  }
  async discardTime(e: TimeEntry) { await remove('msdyn_timeentries', e.id); }

  // ---------- Aktivitäten ----------
  async timeline(ticketId: string): Promise<TimelineItem[]> {
    const [acts, notes, mails] = await Promise.all([
      list('activitypointers', {
        select: ['activityid', 'activitytypecode', 'subject', 'description', 'scheduledend', 'actualend', 'createdon', 'statecode', '_ownerid_value'],
        filter: `_regardingobjectid_value eq ${ticketId}`, orderBy: ['createdon desc'], top: 200,
      }),
      list('annotations', {
        select: ['annotationid', 'subject', 'notetext', 'filename', 'createdon', '_createdby_value'], filter: `_objectid_value eq ${ticketId}`, orderBy: ['createdon desc'], top: 100,
      }),
      list('emails', { select: ['activityid', 'directioncode', 'senton', 'attachmentcount', ...MAIL_COLS], filter: `_regardingobjectid_value eq ${ticketId}`, orderBy: ['createdon desc'], top: 200 }),
    ]);
    const mail = new Map(mails.map((m) => [String(m.activityid), m]));
    const items: TimelineItem[] = acts.map((r) => { const m = mail.get(String(r.activityid)); return {
      id: String(r.activityid), type: String(r.activitytypecode), typeLabel: label(r, 'activitytypecode') ?? 'Aktivität', title: s(r.subject) ?? '(ohne Betreff)',
      text: toText(s(r.description)), date: s(m?.senton) ?? String(r.createdon), due: s(r.scheduledend), by: lookup(r, 'ownerid')?.name,
      mail: m && { incoming: m.directioncode === false, from: sender(m), to: recipients(m), attachments: n(m.attachmentcount) ?? 0 },
      state: r.statecode === 1 ? 'erledigt' : r.statecode === 2 ? 'abgebrochen' : 'offen',
    }; });
    items.push(...notes.map((r): TimelineItem => ({
      id: String(r.annotationid), type: 'note', typeLabel: 'Notiz', title: s(r.subject) ?? 'Notiz', text: toText(s(r.notetext)), date: String(r.createdon),
      by: lookup(r, 'createdby')?.name, state: 'erledigt', fileName: s(r.filename),
    })));
    return items.sort((a, b) => b.date.localeCompare(a.date));
  }
  async addActivity(ticketId: string, a: NewActivity) {
    const ticket = bind('incidents', ticketId);
    if (a.kind === 'note') await create('annotations', { subject: a.title, notetext: a.text, 'objectid_incident@odata.bind': ticket });
    if (a.kind === 'task') await create('tasks', { subject: a.title, description: a.text, scheduledend: a.due, 'regardingobjectid_incident_task@odata.bind': ticket });
    if (a.kind === 'phonecall') {
      const activityid = crypto.randomUUID();
      await create('phonecalls', { activityid, subject: a.title, description: a.text, directioncode: true, 'regardingobjectid_incident_phonecall@odata.bind': ticket });
      await update('phonecalls', activityid, { statecode: 1, statuscode: 2 });
    }
  }
  async completeActivity(i: TimelineItem) {
    if (i.type === 'task') await update('tasks', i.id, { statecode: 1, statuscode: 5 });
    if (i.type === 'phonecall') await update('phonecalls', i.id, { statecode: 1, statuscode: 2 });
  }

  // ---------- Suche ----------
  async searchAssignees(q: string): Promise<Ref[]> {
    const c = quote(q);
    const [users, teams] = await Promise.all([
      list('systemusers', { select: ['systemuserid', 'fullname'], filter: `isdisabled eq false and accessmode eq 0 and applicationid eq null${q ? ` and contains(fullname,'${c}')` : ''}`, orderBy: ['fullname asc'], top: 25 }),
      list('teams', { select: ['teamid', 'name'], filter: `teamtype eq 0${q ? ` and contains(name,'${c}')` : ''}`, orderBy: ['name asc'], top: 10 }),
    ]);
    return [
      ...users.map((r) => ({ id: String(r.systemuserid), name: String(r.fullname), type: 'systemuser' })),
      ...teams.map((r) => ({ id: String(r.teamid), name: String(r.name), type: 'team' })),
    ];
  }
  async searchCustomers(q: string) { return (await Promise.all([this.searchAccounts(q), this.searchContacts(q)])).flat(); }
  async searchAccounts(q: string): Promise<Ref[]> {
    const rows = await list('accounts', { select: ['accountid', 'name'], filter: `statecode eq 0${q ? ` and contains(name,'${quote(q)}')` : ''}`, orderBy: ['name asc'], top: 20 });
    return rows.map((r) => ({ id: String(r.accountid), name: s(r.name) ?? '(ohne Namen)', type: 'account' }));
  }
  async searchContacts(q: string, accountId?: string): Promise<Ref[]> {
    const f = ['statecode eq 0'];
    if (accountId) f.push(`_parentcustomerid_value eq ${accountId}`);
    if (q) f.push(`contains(fullname,'${quote(q)}')`);
    const rows = await list('contacts', { select: ['contactid', 'fullname'], filter: f.join(' and '), orderBy: ['fullname asc'], top: 20 });
    return rows.map((r) => ({ id: String(r.contactid), name: s(r.fullname) ?? '(ohne Namen)', type: 'contact' }));
  }
  async accountOf(c?: Ref) {
    if (c?.type !== 'contact') return c;
    const parent = lookup(await get('contacts', c.id, { select: ['_parentcustomerid_value'] }), 'parentcustomerid');
    return parent?.type === 'account' ? parent : undefined;
  }

  // ---------- Kundenanlagen ----------
  async assets(accountId: string | undefined, q: string) {
    const f = ['statecode eq 0'];
    if (accountId) f.push(`_msdyn_account_value eq ${accountId}`);
    if (q) f.push(`(contains(msdyn_name,'${quote(q)}') or contains(msdyn_assettag,'${quote(q)}'))`);
    return (await list('msdyn_customerassets', { select: ASSET_COLS, filter: f.join(' and '), orderBy: ['msdyn_name asc'], top: 50 })).map(toAsset);
  }
  async asset(id: string) { return toAsset(await get('msdyn_customerassets', id, { select: ASSET_COLS })); }
  async relatedAssets(ticketId: string): Promise<Ref[]> {
    const r = await get('incidents', ticketId, { select: ['incidentid'], expand: ['msdyn_incident_msdyn_customerasset($select=msdyn_customerassetid,msdyn_name)'] });
    return ((r.msdyn_incident_msdyn_customerasset as Row[] | undefined) ?? []).map((a) => ({ id: String(a.msdyn_customerassetid), name: String(a.msdyn_name) }));
  }
  async assetHistory(id: string): Promise<AssetHistory> {
    const [cases, wos] = await Promise.all([
      list('incidents', { select: ['incidentid', 'ticketnumber', 'title', 'createdon', 'statuscode'], filter: `_m365_primarekundenanlage_value eq ${id}`, orderBy: ['createdon desc'], top: 25 }),
      list('msdyn_workorders', { select: WO_COLS, filter: `_msdyn_customerasset_value eq ${id}`, orderBy: ['createdon desc'], top: 25 }),
    ]);
    return {
      tickets: cases.map((r) => ({ id: String(r.incidentid), number: s(r.ticketnumber) ?? '–', title: s(r.title) ?? '–', date: String(r.createdon), status: label(r, 'statuscode') ?? '–' })),
      workOrders: wos.map(toWorkOrder),
    };
  }

  // ---------- Arbeitsaufträge ----------
  async workOrderOptions(): Promise<WorkOrderOptions> {
    const [types, inc, prio, lists, groups] = await Promise.all([
      list('msdyn_workordertypes', { select: ['msdyn_workordertypeid', 'msdyn_name', '_msdyn_pricelist_value'], filter: 'statecode eq 0', top: 100 }),
      list('msdyn_incidenttypes', { select: ['msdyn_incidenttypeid', 'msdyn_name', 'msdyn_estimatedduration'], filter: 'statecode eq 0', top: 200 }),
      list('msdyn_priorities', { select: ['msdyn_priorityid', 'msdyn_name'], filter: 'statecode eq 0', top: 50 }),
      list('pricelevels', { select: ['pricelevelid', 'name'], filter: 'statecode eq 0', top: 100 }),
      list('msdyn_incidenttype_requirementgroups', { select: ['_msdyn_incidenttypeid_value'], filter: 'statecode eq 0', top: 500 }).catch(() => []),
    ]);
    return {
      types: types.map((r) => ({ id: String(r.msdyn_workordertypeid), name: String(r.msdyn_name), priceList: lookup(r, 'msdyn_pricelist') })).sort(byName),
      incidentTypes: inc.map((r) => ({ id: String(r.msdyn_incidenttypeid), name: String(r.msdyn_name), duration: n(r.msdyn_estimatedduration), group: groups.some((g) => g._msdyn_incidenttypeid_value === r.msdyn_incidenttypeid) })).sort(byName),
      priorities: prio.map((r) => ({ id: String(r.msdyn_priorityid), name: String(r.msdyn_name) })).sort(byName),
      priceLists: lists.map((r) => ({ id: String(r.pricelevelid), name: String(r.name) })).sort(byName),
    };
  }
  async workOrders(ticketId: string) {
    return (await list('msdyn_workorders', { select: WO_COLS, filter: `_msdyn_servicerequest_value eq ${ticketId}`, orderBy: ['createdon desc'], top: 50 })).map(toWorkOrder);
  }
  async openWorkOrders() {
    const f = ['statecode eq 0', ...[WO.completed, WO.posted, WO.canceled].map((x) => `msdyn_systemstatus ne ${x}`)];
    return (await list('msdyn_workorders', { select: WO_COLS, filter: f.join(' and '), orderBy: ['createdon desc'], top: 200 })).map(toWorkOrder);
  }
  async setOrderText(id: string, title: string, text: string) { await update('msdyn_workorders', id, { msdyn_workordersummary: [title.trim(), text.trim()].filter(Boolean).join('\n') }); }
  async createWorkOrder(w: NewWorkOrder) {
    const a = await get('accounts', w.account.id, {
      select: ['address1_name', 'address1_line1', 'address1_line2', 'address1_line3', 'address1_city', 'address1_postalcode', 'address1_stateorprovince', 'address1_country',
        'address1_latitude', 'address1_longitude', 'msdyn_taxexempt', '_msdyn_billingaccount_value', '_msdyn_serviceterritory_value', '_msdyn_salestaxcode_value'],
    });
    // Field Service lehnt steuerpflichtige Aufträge ohne Umsatzsteuercode ab. Vorrang hat der Code der Firma, sonst gilt der einzige aktive.
    const taxable = a.msdyn_taxexempt !== true;
    let taxCode = lookup(a, 'msdyn_salestaxcode')?.id;
    if (taxable && !taxCode) {
      const codes = await list('msdyn_taxcodes', { select: ['msdyn_taxcodeid'], filter: 'statecode eq 0', top: 2 });
      if (codes.length !== 1) throw new Error(`Bitte hinterlege bei ${w.account.name} einen Umsatzsteuercode. Ohne ihn lässt sich kein Arbeitsauftrag anlegen.`);
      taxCode = String(codes[0].msdyn_taxcodeid);
    }
    const id = crypto.randomUUID();
    await create('msdyn_workorders', {
      msdyn_workorderid: id, msdyn_systemstatus: WO.unscheduled, msdyn_taxable: taxable, 'msdyn_taxcode@odata.bind': bind('msdyn_taxcodes', taxCode),
      msdyn_workordersummary: w.summary, msdyn_instructions: w.instructions, msdyn_timefrompromised: w.windowStart, msdyn_timetopromised: w.windowEnd,
      msdyn_primaryincidentestimatedduration: w.incidentType ? w.duration : undefined,
      'msdyn_servicerequest@odata.bind': bind('incidents', w.ticketId), 'modus_ProjektId@odata.bind': bind('m365_salesprojekts', w.projectId),
      'msdyn_serviceaccount@odata.bind': bind('accounts', w.account.id),
      'msdyn_billingaccount@odata.bind': bind('accounts', lookup(a, 'msdyn_billingaccount')?.id ?? w.account.id),
      'msdyn_serviceterritory@odata.bind': bind('territories', lookup(a, 'msdyn_serviceterritory')?.id),
      'msdyn_workordertype@odata.bind': bind('msdyn_workordertypes', w.type.id),
      'msdyn_pricelist@odata.bind': bind('pricelevels', w.priceList?.id),
      'msdyn_primaryincidenttype@odata.bind': bind('msdyn_incidenttypes', w.incidentType?.id),
      'msdyn_priority@odata.bind': bind('msdyn_priorities', w.priority?.id),
      'msdyn_customerasset@odata.bind': bind('msdyn_customerassets', w.asset?.id),
      'msdyn_reportedbycontact@odata.bind': bind('contacts', w.contact?.id),
      // Einsatzadresse: Field Service füllt sie nur im Standardformular vor, deshalb hier von der Firma übernehmen
      msdyn_addressname: a.address1_name ?? undefined, msdyn_address1: a.address1_line1 ?? undefined, msdyn_address2: a.address1_line2 ?? undefined, msdyn_address3: a.address1_line3 ?? undefined,
      msdyn_city: a.address1_city ?? undefined, msdyn_postalcode: a.address1_postalcode ?? undefined, msdyn_stateorprovince: a.address1_stateorprovince ?? undefined,
      msdyn_country: a.address1_country ?? undefined, msdyn_latitude: a.address1_latitude ?? undefined, msdyn_longitude: a.address1_longitude ?? undefined,
    });
    // Den Bedarf legt Field Service an. Ohne Vorfalltyp übernimmt er die gewünschte Dauer nicht, mit Vorfalltyp nimmt er dessen Dauer. Im Projekt zählt der angegebene Aufwand.
    if (!w.incidentType || w.projectId) {
      const reqs = await list('msdyn_resourcerequirements', { select: ['msdyn_resourcerequirementid', 'msdyn_duration'], filter: `_msdyn_workorder_value eq ${id}`, top: 5 }).catch(() => []);
      if (reqs.length === 1 && n(reqs[0].msdyn_duration) !== w.duration) {
        await update('msdyn_resourcerequirements', String(reqs[0].msdyn_resourcerequirementid), { msdyn_duration: w.duration }).catch(() => undefined);
      }
    }
    return toWorkOrder(await get('msdyn_workorders', id, { select: WO_COLS }));
  }

  async linkWorkOrder(id: string, ticketId: string) { await update('msdyn_workorders', id, { 'msdyn_servicerequest@odata.bind': bind('incidents', ticketId) }); }

  // ---------- Serviceaktivitäten ----------
  async serviceTypes(): Promise<ServiceType[]> {
    const rows = await list('services', { select: ['serviceid', 'name', 'duration'], filter: 'isschedulable eq true', top: 200 });
    return rows.map((r) => ({ id: String(r.serviceid), name: s(r.name) ?? '–', duration: n(r.duration) })).sort(byName);
  }
  async serviceActivities(ticketId: string): Promise<ServiceActivity[]> {
    const rows = await list('serviceappointments', { select: SERVICE_COLS, filter: `_regardingobjectid_value eq ${ticketId}`, orderBy: ['createdon desc'], top: 100 });
    if (!rows.length) return [];
    const ids = rows.map((r) => String(r.activityid));
    const [books, reqs] = await Promise.all([this.serviceBookings(ids), this.serviceRequirements(ids)]);
    return rows.map((r) => {
      const own = books.filter((b) => b._msdyn_serviceappointment_value === r.activityid);
      return {
        id: String(r.activityid), title: s(r.subject) ?? '(ohne Betreff)', text: toText(s(r.description)), service: lookup(r, 'serviceid'), place: s(r.location), status: n(r.statuscode) ?? SERVICE.requested, statusName: label(r, 'statuscode') ?? '–',
        duration: n(reqs.get(String(r.activityid))?.msdyn_duration) ?? n(r.scheduleddurationminutes) ?? 60, createdOn: String(r.createdon),
        start: s(own[0]?.starttime), end: s(own[0]?.endtime), people: [...new Set(own.map((b) => lookup(b, 'resource')?.name ?? '–'))],
      };
    });
  }
  /** Gültige Buchungen zu Serviceaktivitäten, früheste zuerst */
  private async serviceBookings(ids: string[]) {
    const rows = await anyOf('_msdyn_serviceappointment_value', ids, (f) => list('bookableresourcebookings', { select: ['bookableresourcebookingid', 'starttime', 'endtime', '_resource_value', '_msdyn_serviceappointment_value', 'msdyn_estimatedtravelduration'], expand: ['BookingStatus($select=status,msdyn_fieldservicestatus,msdyn_serviceappointmentstatus)'], filter: `statecode eq 0 and (${f})`, orderBy: ['starttime asc'], top: 5000 }), 10);
    return rows.filter((r) => (r.BookingStatus as Row | null)?.status !== 3);
  }
  private async serviceRequirements(ids: string[]) {
    const rows = await anyOf('_msdyn_serviceappointment_value', ids, (f) => list('msdyn_resourcerequirements', { select: ['msdyn_resourcerequirementid', 'msdyn_duration', 'msdyn_timefrompromised', 'msdyn_timetopromised', 'msdyn_latitude', 'msdyn_longitude', '_msdyn_serviceappointment_value', '_msdyn_priority_value'], filter: `statecode eq 0 and (${f})`, orderBy: ['createdon asc'], top: 1000 }));
    // Bei mehreren zählt der älteste
    return new Map(rows.reverse().map((r) => [String(r._msdyn_serviceappointment_value), r]));
  }
  /** Kunde und Ticket oder Projekt zu Serviceaktivitäten; der Kunde steht nur dort */
  private async serviceContext(rows: Row[]) {
    const refs = rows.map((r) => lookup(r, 'regardingobjectid'));
    const tickets = await anyOf('incidentid', [...new Set(refs.filter((x) => x?.type === 'incident').map((x) => x!.id))], (f) => list('incidents', { select: ['incidentid', '_customerid_value'], filter: f, top: 1000 }));
    const projects = await anyOf('m365_salesprojektid', [...new Set(refs.filter((x) => x?.type === 'm365_salesprojekt').map((x) => x!.id))], (f) => list('m365_salesprojekts', { select: ['m365_salesprojektid', '_m365_kunde_value'], filter: f, top: 1000 }));
    const customer = new Map([...tickets.map((t) => [String(t.incidentid), lookup(t, 'customerid')] as const), ...projects.map((x) => [String(x.m365_salesprojektid), lookup(x, 'm365_kunde')] as const)]);
    return (r: Row) => {
      const ref = lookup(r, 'regardingobjectid'), project = ref?.type === 'm365_salesprojekt', who = ref?.type === 'incident' || (project && ref) ? customer.get(ref.id) : ref?.type === 'account' || ref?.type === 'contact' ? ref : undefined;
      return { account: who?.name, accountId: who?.type === 'account' ? who.id : undefined, ticketId: ref?.type === 'incident' ? ref.id : undefined, address: s(r.location), project: project && ref ? { id: ref.id, task: s(r.subject) ?? '(ohne Betreff)' } : undefined };
    };
  }
  /** Auch Serviceaktivitäten aus der Standard-App, die noch keinen Bedarf haben, lassen sich einplanen. */
  private async openServices(): Promise<Requirement[]> {
    const rows = await list('serviceappointments', { select: SERVICE_COLS, filter: '(statecode eq 0 or statecode eq 3)', orderBy: ['createdon desc'], top: 200 });
    if (!rows.length) return [];
    const ids = rows.map((r) => String(r.activityid));
    const [books, reqs, context] = await Promise.all([this.serviceBookings(ids), this.serviceRequirements(ids), this.serviceContext(rows)]);
    const booked = new Set(books.map((b) => b._msdyn_serviceappointment_value));
    return rows.filter((r) => !booked.has(r.activityid)).map((r) => {
      const id = String(r.activityid), name = s(r.subject) ?? '(ohne Betreff)', q = reqs.get(id);
      const known = !!n(q?.msdyn_latitude) && !!n(q?.msdyn_longitude);
      return {
        id, name, duration: n(q?.msdyn_duration) || n(r.scheduleddurationminutes) || 60, service: { id, name }, ...context(r), priority: q && lookup(q, 'msdyn_priority')?.name, createdOn: String(r.createdon),
        from: q ? s(q.msdyn_timefrompromised) : s(r.scheduledstart), to: q ? s(q.msdyn_timetopromised) : undefined, lat: known ? n(q?.msdyn_latitude) : undefined, lon: known ? n(q?.msdyn_longitude) : undefined,
      };
    });
  }
  async createServiceActivity(a: NewServiceActivity) {
    const site = a.site && await get('accounts', a.site.id, { select: ['address1_line1', 'address1_postalcode', 'address1_city', 'address1_latitude', 'address1_longitude'] });
    const address = site && [s(site.address1_line1), [s(site.address1_postalcode), s(site.address1_city)].filter(Boolean).join(' ')].filter(Boolean).join(', ');
    // Dataverse verlangt schon beim Anlegen eine Zeit. Bis zum Einplanen ist sie nur ein Platzhalter, danach setzt sie die Buchung.
    const start = a.windowStart ? new Date(a.windowStart) : new Date(Math.ceil(Date.now() / 3600_000) * 3600_000);
    const id = crypto.randomUUID();
    await create('serviceappointments', {
      activityid: id, subject: a.title, description: a.text, location: address || (a.site ? a.site.name : 'Im Haus oder aus der Ferne'), scheduledstart: start.toISOString(), scheduledend: new Date(start.getTime() + a.duration * 60000).toISOString(),
      'serviceid_serviceappointment@odata.bind': bind('services', a.service.id), 'regardingobjectid_incident_serviceappointment@odata.bind': bind('incidents', a.ticketId),
      'regardingobjectid_m365_salesprojekt_serviceappointment@odata.bind': bind('m365_salesprojekts', a.projectId),
      'modus_KundenanlageId_ServiceAppointment@odata.bind': bind('msdyn_customerassets', a.asset?.id),
      // 11 = Kunde
      serviceappointment_activity_parties: a.customer && [{ participationtypemask: 11, [`partyid_${a.customer.type === 'contact' ? 'contact' : 'account'}@odata.bind`]: bind(a.customer.type === 'contact' ? 'contacts' : 'accounts', a.customer.id) }],
    });
    try {
      await create('msdyn_resourcerequirements', {
        msdyn_name: a.title.slice(0, 100), msdyn_duration: a.duration, msdyn_timefrompromised: a.windowStart, msdyn_timetopromised: a.windowEnd, msdyn_worklocation: site ? WORK_PLACE.onSite : WORK_PLACE.anywhere,
        msdyn_latitude: site?.address1_latitude ?? undefined, msdyn_longitude: site?.address1_longitude ?? undefined, 'msdyn_serviceappointment@odata.bind': bind('serviceappointments', id),
      });
    } catch (e) { await remove('serviceappointments', id).catch(() => undefined); throw e; }
    return id;
  }
  async cancelServiceActivity(id: string) {
    if ((await this.serviceBookings([id])).length) throw new Error('Die Serviceaktivität hat schon einen Termin. Nimm ihn zuerst in der Plantafel zurück.');
    await update('serviceappointments', id, { statecode: SERVICE_STATUS[SERVICE.canceled].state, statuscode: SERVICE.canceled });
    const [req, [status]] = await Promise.all([this.serviceRequirements([id]), list('msdyn_requirementstatuses', { select: ['msdyn_requirementstatusid'], filter: `msdyn_status eq ${REQUIREMENT_CANCELED} and statecode eq 0`, top: 1 })]);
    if (req.has(id) && status) await update('msdyn_resourcerequirements', String(req.get(id)!.msdyn_resourcerequirementid), { 'msdyn_Status@odata.bind': bind('msdyn_requirementstatuses', String(status.msdyn_requirementstatusid)) });
  }
  /** Die Standardlogik gleicht die Serviceaktivität mit der Buchung ab. Hier wird nur nachgezogen, was danach noch abweicht. */
  private async syncService(id: string, wanted: number) {
    const [r, books] = await Promise.all([get('serviceappointments', id, { select: ['statuscode', 'scheduledstart', 'scheduledend'] }), this.serviceBookings([id])]);
    // Bei mehreren Terminen reicht die Serviceaktivität vom ersten bis zum letzten und ist erst fertig, wenn alle es sind
    const states = books.map((b) => n((b.BookingStatus as Row | null)?.msdyn_serviceappointmentstatus));
    const status = (!states.length || states.every((x) => x === states[0]) ? states[0] : states.some((x) => x && x > SERVICE.reserved) ? SERVICE.running : SERVICE.reserved) ?? wanted;
    const start = books.map((b) => String(b.starttime)).sort()[0], end = books.map((b) => String(b.endtime)).sort().at(-1);
    if (start && end && (Date.parse(String(r.scheduledstart)) !== Date.parse(start) || Date.parse(String(r.scheduledend)) !== Date.parse(end))) await update('serviceappointments', id, { scheduledstart: start, scheduledend: end });
    if (r.statuscode !== status) await update('serviceappointments', id, { statecode: SERVICE_STATUS[status].state, statuscode: status });
  }

  // ---------- Projekte ----------
  async projects(): Promise<Project[]> {
    const rows = await list('m365_salesprojekts', { select: ['m365_salesprojektid', 'm365_projektid', 'm365_thema', '_m365_kunde_value', '_m365_projektleiter_value', '_modus_kundenanlageid_value', 'm365_startdatum', 'm365_enddatum', 'statecode'], orderBy: ['createdon asc'], top: 1000 });
    return rows.map((r, i) => ({
      id: String(r.m365_salesprojektid), number: s(r.m365_projektid) ?? '–', name: s(r.m365_thema) ?? s(r.m365_projektid) ?? '(ohne Namen)', account: lookup(r, 'm365_kunde'), lead: lookup(r, 'm365_projektleiter'), asset: lookup(r, 'modus_kundenanlageid'),
      start: dayOf(r.m365_startdatum), end: dayOf(r.m365_enddatum), color: projectColor(s(r.m365_projektid), i), open: r.statecode === 0,
    })).filter((p) => p.open);
  }
  async saveProject(p: ProjectInput, id?: string) {
    const midnight = (d: string) => new Date(`${d}T00:00`).toISOString();
    const rec: Row = { m365_thema: p.name, m365_startdatum: midnight(p.start), m365_enddatum: midnight(p.end), 'm365_Kunde@odata.bind': bind('accounts', p.account?.id), 'm365_Projektleiter@odata.bind': bind('systemusers', p.lead?.id), 'modus_KundenanlageId@odata.bind': bind('msdyn_customerassets', p.asset?.id) };
    if (!id) { const key = crypto.randomUUID(); await create('m365_salesprojekts', { m365_salesprojektid: key, ...rec }); return key; }
    // Leeren heißt null, sonst bliebe die alte Zuordnung stehen
    await update('m365_salesprojekts', id, { ...rec, 'm365_Kunde@odata.bind': rec['m365_Kunde@odata.bind'] ?? null, 'm365_Projektleiter@odata.bind': rec['m365_Projektleiter@odata.bind'] ?? null, 'modus_KundenanlageId@odata.bind': rec['modus_KundenanlageId@odata.bind'] ?? null });
    return id;
  }
  async projectTasks(): Promise<ProjectTask[]> {
    const projects = (await this.projects()).map((p) => p.id);
    const [links, orders, services] = await Promise.all([
      // Ohne Rechte auf die Tabelle bleibt die Projektansicht nutzbar und weist darauf hin
      list('modus_taetigkeitsabhaengigkeits', { select: ['modus_taetigkeitsabhaengigkeitid', '_modus_vorgaengerid_value', '_modus_nachfolgerid_value'], filter: 'statecode eq 0', orderBy: ['createdon asc'], top: 5000 }).catch(() => undefined),
      anyOf('_modus_projektid_value', projects, (f) => list('msdyn_workorders', { select: [...PLACE_COLS.split(','), '_msdyn_customerasset_value', '_msdyn_primaryincidenttype_value', 'msdyn_systemstatus', 'msdyn_timefrompromised', 'msdyn_timetopromised', 'createdon'], filter: `msdyn_systemstatus ne ${WO.canceled} and (${f})`, orderBy: ['createdon asc'], top: 1000 })),
      anyOf('_regardingobjectid_value', projects, (f) => list('serviceappointments', { select: SERVICE_COLS, filter: `statecode ne 2 and (${f})`, orderBy: ['createdon asc'], top: 1000 })),
    ]);
    const orderIds = orders.map((r) => String(r.msdyn_workorderid)), serviceIds = services.map((r) => String(r.activityid));
    const [orderBooks, orderReqs, serviceBooks, serviceReqs, context] = await Promise.all([
      anyOf('_msdyn_workorder_value', orderIds, (f) => list('bookableresourcebookings', { select: ['bookableresourcebookingid', 'starttime', 'endtime', '_resource_value', '_msdyn_workorder_value', 'msdyn_estimatedtravelduration'], expand: ['BookingStatus($select=status,msdyn_fieldservicestatus,msdyn_serviceappointmentstatus)'], filter: `statecode eq 0 and (${f})`, orderBy: ['starttime asc'], top: 5000 }), 10),
      anyOf('_msdyn_workorder_value', orderIds, (f) => list('msdyn_resourcerequirements', { select: ['msdyn_resourcerequirementid', 'msdyn_name', 'msdyn_duration', '_msdyn_workorder_value'], filter: `statecode eq 0 and (${f})`, orderBy: ['createdon asc'], top: 1000 })),
      this.serviceBookings(serviceIds), this.serviceRequirements(serviceIds), this.serviceContext(services),
    ]);
    const toBooking = (b: Row) => ({ id: String(b.bookableresourcebookingid), resourceId: String(b._resource_value), resource: lookup(b, 'resource')?.name ?? '–', start: String(b.starttime), end: String(b.endtime), travel: n(b.msdyn_estimatedtravelduration), phase: phaseOfStatus((b.BookingStatus as Row | null) ?? {}) });
    const live = groupBy(orderBooks.filter((b) => (b.BookingStatus as Row | null)?.status !== 3), (b) => String(b._msdyn_workorder_value));
    const reqs = groupBy(orderReqs, (r) => String(r._msdyn_workorder_value)), books = groupBy(serviceBooks, (b) => String(b._msdyn_serviceappointment_value));
    // Die Abhängigkeit verbindet Bedarfe, weil Arbeitsaufträge und Serviceaktivitäten beide einen haben
    const taskOf = new Map([...orderReqs.map((r) => [String(r.msdyn_resourcerequirementid), String(r._msdyn_workorder_value)] as const), ...[...serviceReqs].map(([id, r]) => [String(r.msdyn_resourcerequirementid), id] as const)]);
    const after = (id: string): TaskLink[] | undefined => links?.flatMap((l) => { const prev = taskOf.get(String(l._modus_vorgaengerid_value)); return prev && taskOf.get(String(l._modus_nachfolgerid_value)) === id ? [{ id: String(l.modus_taetigkeitsabhaengigkeitid), taskId: prev }] : []; });
    return [
      ...orders.map((r) => {
        // Bei mehreren Bedarfen zählt der älteste, wie bei Serviceaktivitäten
        const id = String(r.msdyn_workorderid), req = reqs.get(id)?.[0], number = String(r.msdyn_name), effort = n(req?.msdyn_duration) ?? 0;
        return {
          id, projectId: String(r._modus_projektid_value), after: after(id), title: taskName(r), number, statusName: label(r, 'msdyn_systemstatus') ?? '–', done: [WO.completed, WO.posted].some((x) => x === r.msdyn_systemstatus), effort, asset: lookup(r, 'msdyn_customerasset'), incidentType: lookup(r, 'msdyn_primaryincidenttype'), from: s(r.msdyn_timefrompromised), to: s(r.msdyn_timetopromised),
          requirement: { id: s(req?.msdyn_resourcerequirementid) ?? '', name: s(req?.msdyn_name) ?? number, duration: effort, workOrder: { id, name: number }, ...place(r), createdOn: String(r.createdon) }, bookings: (live.get(id) ?? []).map(toBooking),
        };
      }),
      ...services.map((r) => {
        const id = String(r.activityid), req = serviceReqs.get(id), title = s(r.subject) ?? '(ohne Betreff)', effort = n(req?.msdyn_duration) || n(r.scheduleddurationminutes) || 60;
        return {
          id, projectId: lookup(r, 'regardingobjectid')!.id, after: after(id), title, statusName: label(r, 'statuscode') ?? '–', done: r.statecode === 1, effort, asset: lookup(r, 'modus_kundenanlageid'), from: s(req?.msdyn_timefrompromised), to: s(req?.msdyn_timetopromised),
          requirement: { id, name: title, duration: effort, service: { id, name: title }, ...context(r), lat: n(req?.msdyn_latitude) || undefined, lon: n(req?.msdyn_longitude) || undefined, createdOn: String(r.createdon) }, bookings: (books.get(id) ?? []).map(toBooking),
        };
      }),
    ];
  }

  async setTaskAsset(t: ProjectTask, asset: Ref | null, incidentType?: Ref) {
    const link = bind('msdyn_customerassets', asset?.id) ?? null;
    if (!t.number) { await update('serviceappointments', t.id, { 'modus_KundenanlageId_ServiceAppointment@odata.bind': link }); return; }
    const type = incidentType?.id === t.incidentType?.id ? undefined : incidentType;
    await update('msdyn_workorders', t.id, { 'msdyn_customerasset@odata.bind': link, ...(type && { 'msdyn_primaryincidenttype@odata.bind': bind('msdyn_incidenttypes', type.id), msdyn_primaryincidentestimatedduration: t.effort }) });
    if (!type || !t.requirement.id) return;
    // Ein neuer Vorfalltyp überschreibt den Aufwand im Bedarf mit seiner eigenen Dauer
    const req = await get('msdyn_resourcerequirements', t.requirement.id, { select: ['msdyn_duration'] });
    if (n(req.msdyn_duration) !== t.effort) await update('msdyn_resourcerequirements', t.requirement.id, { msdyn_duration: t.effort });
  }
  async linkTasks(prev: ProjectTask, next: ProjectTask) {
    const [a, b] = await Promise.all([prev, next].map(async (t) => (t.requirement.service ? this.requirementOf(t.requirement) : t.requirement.id)));
    if (!a || !b) throw new Error('Zu einem der Arbeitsaufträge gibt es keinen Bedarf. Lege ihn in Field Service an.');
    await create('modus_taetigkeitsabhaengigkeits', { modus_name: `${prev.title} → ${next.title}`.slice(0, 250), 'modus_VorgaengerId@odata.bind': bind('msdyn_resourcerequirements', a), 'modus_NachfolgerId@odata.bind': bind('msdyn_resourcerequirements', b) });
  }
  async unlinkTasks(linkId: string) { await remove('modus_taetigkeitsabhaengigkeits', linkId); }
  async moveTasks(moves: TaskMove[], onStep: (done: number) => void) {
    const undo: (() => Promise<unknown>)[] = [];
    let done = 0;
    const time = (start: Date, end: Date, travel?: number): Row => ({ ...travelCols(start, travel), starttime: start.toISOString(), endtime: end.toISOString(), duration: Math.round((end.getTime() - start.getTime()) / 60000) });
    try {
      for (const m of moves) {
        // Nacheinander, weil Field Service nach jeder Buchung denselben Bedarf und Auftrag fortschreibt
        for (const { booking: b, start, end } of m.moves) {
          await update('bookableresourcebookings', b.id, time(start, end, b.travel));
          undo.push(() => update('bookableresourcebookings', b.id, time(new Date(b.start), new Date(b.end), b.travel)));
          onStep(++done);
        }
        const r = m.task.requirement;
        if (m.window) {
          const [set, id] = r.workOrder ? ['msdyn_workorders', r.workOrder.id] as const : ['msdyn_resourcerequirements', await this.requirementOf(r)] as const;
          const old = { msdyn_timefrompromised: m.task.from ?? null, msdyn_timetopromised: m.task.to ?? null }, next = { msdyn_timefrompromised: m.window.from.toISOString(), msdyn_timetopromised: m.window.to.toISOString() };
          await update(set, id, next);
          undo.push(() => update(set, id, old));
          // Die Liste „Einzuplanen“ liest den Zeitraum am Bedarf
          if (r.workOrder && r.id) { await update('msdyn_resourcerequirements', r.id, next); undo.push(() => update('msdyn_resourcerequirements', r.id, old)); }
        }
        if (r.service && m.moves.length) { await this.syncService(r.service.id, SERVICE.reserved); }
      }
    } catch (e) {
      let left = 0;
      for (let i = undo.length - 1; i >= 0; i--) await undo[i]().catch(() => { left++; });
      for (const m of moves) if (m.task.requirement.service && m.moves.length) await this.syncService(m.task.requirement.service.id, SERVICE.reserved).catch(() => { left++; });
      throw new Error(`${left ? 'Nicht alle Termine ließen sich zurücksetzen, bitte prüfe die Plantafel.' : 'Es wurde nichts verschoben.'} ${e instanceof Error ? e.message : ''}`, { cause: e });
    }
  }

  // ---------- Löschen ----------
  /** Alles, was am Ziel hängt. Dynamics verweigert das Löschen eines Auftrags erst nach seinen Terminen, deshalb wird vorher geprüft, was bleiben muss. */
  private async doomed(t: DeleteTarget) {
    const [orders, services] = await Promise.all([
      t.kind === 'service' ? [] : list('msdyn_workorders', { select: ['msdyn_workorderid', 'msdyn_name', 'msdyn_systemstatus'], filter: `${t.kind === 'project' ? '_modus_projektid_value' : 'msdyn_workorderid'} eq ${t.id}`, top: 1000 }),
      t.kind === 'order' ? [] : list('serviceappointments', { select: ['activityid', 'subject'], filter: `${t.kind === 'project' ? '_regardingobjectid_value' : 'activityid'} eq ${t.id}`, top: 1000 }),
    ]);
    const orderIds = orders.map((r) => String(r.msdyn_workorderid)), serviceIds = services.map((r) => String(r.activityid));
    // Auch stornierte Termine, denn sie sperren den Auftrag ebenso
    const books = (col: string, ids: string[]) => anyOf(col, ids, (f) => list('bookableresourcebookings', { select: ['bookableresourcebookingid', '_header_value', col], expand: ['BookingStatus($select=status,msdyn_fieldservicestatus,msdyn_serviceappointmentstatus)'], filter: f, orderBy: ['starttime asc'], top: 5000 }), 10);
    const needs = (col: string, ids: string[]) => anyOf(col, ids, (f) => list('msdyn_resourcerequirements', { select: ['msdyn_resourcerequirementid', col], filter: f, top: 5000 }));
    const wo = '_msdyn_workorder_value', sa = '_msdyn_serviceappointment_value';
    const [actuals, orderBooks, serviceBooks, orderReqs, serviceReqs] = await Promise.all([
      anyOf(wo, orderIds, (f) => list('msdyn_actuals', { select: ['msdyn_actualid', wo], filter: f, top: 5000 })).catch(() => undefined),
      books(wo, orderIds), books(sa, serviceIds), needs(wo, orderIds), needs(sa, serviceIds),
    ]);
    const booksOf = groupBy([...orderBooks, ...serviceBooks], (b) => String(b[wo] ?? b[sa])), reqsOf = groupBy([...orderReqs, ...serviceReqs], (r) => String(r[wo] ?? r[sa]));
    const billed = new Set(actuals?.map((a) => String(a[wo])));
    const finished = (b: Row) => phaseOfStatus((b.BookingStatus as Row | null) ?? {}) === PHASE.completed;
    const begun = (b: Row) => { const status = (b.BookingStatus as Row | null) ?? {}; return status.status !== 3 && ![PHASE.scheduled, PHASE.canceled].some((x) => x === phaseOfStatus(status)); };
    const kept: Deletion['kept'] = [];
    const parts = [
      ...orders.flatMap((r) => {
        const id = String(r.msdyn_workorderid), own = booksOf.get(id) ?? [];
        const reason = r.msdyn_systemstatus === WO.posted ? 'Er ist in Dynamics schon gebucht.' : billed.has(id) ? 'Dazu sind schon Istwerte zur Abrechnung erfasst.'
          : own.some(finished) ? 'Ein Termin ist schon abgeschlossen, und abgeschlossene Termine lässt Dynamics nicht löschen.'
          : !actuals && own.some(begun) ? 'Die Arbeit hat schon begonnen, und dir fehlt das Leserecht auf die Istwerte, um das Löschen zu prüfen.' : undefined;
        if (reason) kept.push({ name: s(r.msdyn_name) ?? '–', reason });
        return reason ? [] : [{ set: 'msdyn_workorders' as const, id, name: s(r.msdyn_name) ?? '–', books: own, reqs: reqsOf.get(id) ?? [] }];
      }),
      ...services.map((r) => { const id = String(r.activityid); return { set: 'serviceappointments' as const, id, name: s(r.subject) ?? '–', books: booksOf.get(id) ?? [], reqs: reqsOf.get(id) ?? [] }; }),
    ];
    const reqIds = parts.flatMap((p) => p.reqs.map((r) => String(r.msdyn_resourcerequirementid)));
    // Ohne Rechte auf die Tabelle hat auch niemand Abhängigkeiten gesehen
    const links = await Promise.all(['_modus_vorgaengerid_value', '_modus_nachfolgerid_value'].map((c) => anyOf(c, reqIds, (f) => list('modus_taetigkeitsabhaengigkeits', { select: ['modus_taetigkeitsabhaengigkeitid'], filter: f, top: 5000 })))).then((x) => [...new Set(x.flat().map((l) => String(l.modus_taetigkeitsabhaengigkeitid)))]).catch(() => []);
    return { parts, kept, links, begun };
  }
  async deletion(t: DeleteTarget): Promise<Deletion> {
    const { parts, kept, links, begun } = await this.doomed(t), books = parts.flatMap((p) => p.books);
    return {
      orders: parts.filter((p) => p.set === 'msdyn_workorders').length, services: parts.filter((p) => p.set === 'serviceappointments').length, bookings: books.length, started: books.filter(begun).length, links: links.length, kept,
      steps: links.length + books.length + parts.reduce((sum, p) => sum + 1 + p.reqs.length, 0) + Number(t.kind === 'project'),
    };
  }
  async remove(t: DeleteTarget, onStep: (done: number) => void) {
    // Frisch laden, damit nichts übersehen wird, das seit der Rückfrage dazukam
    const { parts, kept, links } = await this.doomed(t);
    if (t.kind !== 'project' && !parts.length) throw new Error(kept[0]?.reason ?? 'Den Datensatz gibt es nicht mehr.');
    let done = 0;
    const drop = async (set: SetName, id: string) => { await remove(set, id); onStep(++done); };
    try {
      for (const id of links) await drop('modus_taetigkeitsabhaengigkeits', id);
      // Nacheinander, weil Field Service nach jedem Termin denselben Bedarf und Auftrag fortschreibt
      for (const p of parts) {
        for (const b of p.books) await drop('bookableresourcebookings', String(b.bookableresourcebookingid));
        for (const r of p.reqs) await drop('msdyn_resourcerequirements', String(r.msdyn_resourcerequirementid));
        await drop(p.set, p.id);
      }
      if (t.kind === 'project') await drop('m365_salesprojekts', t.id);
    } catch (e) {
      throw new Error(`${done ? 'Ein Teil ist schon gelöscht, der Rest steht noch in Dynamics. Du kannst es erneut versuchen.' : 'Es wurde nichts gelöscht.'} ${e instanceof Error ? e.message : ''}`, { cause: e });
    }
    // Übrig gebliebene Klammern um Teambuchungen stören nicht, deshalb ist ein Fehler hier egal
    const headers = [...new Set(parts.flatMap((p) => p.books.flatMap((b) => s(b._header_value) ?? [])))];
    const used = await anyOf('_header_value', headers, (f) => list('bookableresourcebookings', { select: ['_header_value'], filter: f, top: 5000 })).catch(() => undefined);
    if (used) for (const h of headers) if (!used.some((b) => b._header_value === h)) await remove('bookableresourcebookingheaders', h).catch(() => undefined);
  }

  // ---------- Plantafel ----------
  async resources(): Promise<Resource[]> {
    const rows = await list('bookableresources', { select: ['bookableresourceid', 'name', 'resourcetype', 'msdyn_startlocation'], expand: ['UserId($select=address1_latitude,address1_longitude,address1_composite)', 'msdyn_OrganizationalUnit($select=msdyn_name,msdyn_latitude,msdyn_longitude)'], filter: 'statecode eq 0 and msdyn_displayonscheduleboard eq true', orderBy: ['name asc'], top: 200 });
    // Eigene Teams zeigt die Plantafel nur an Tagen, an denen sie besetzt sind
    return rows.filter((r) => r.resourcetype !== CREW.type || !Object.values(TEAM_NAMES).some((x) => s(r.name)?.startsWith(x))).map((r, i) => ({ id: String(r.bookableresourceid), name: s(r.name) ?? '–', kind: label(r, 'resourcetype'), person: PERSON_TYPES.includes(Number(r.resourcetype)), external: EXTERNAL_TYPES.includes(Number(r.resourcetype)), home: startPlace(r), color: RESOURCE_COLORS[i % RESOURCE_COLORS.length] }));
  }
  private statuses?: Promise<BookingStatus[]>;
  bookingStatuses() {
    // Nur Status mit Zuordnung, sonst stimmt der Status des Arbeitsauftrags oder der Serviceaktivität nicht mehr
    return (this.statuses ??= list('bookingstatuses', { select: ['bookingstatusid', 'name', 'msdyn_fieldservicestatus', 'msdyn_serviceappointmentstatus'], filter: 'statecode eq 0 and (msdyn_fieldservicestatus ne null or msdyn_serviceappointmentstatus ne null)', top: 100 })
      .then((rows) => rows.map((r) => ({ id: String(r.bookingstatusid), name: String(r.name), phase: phaseOfStatus(r), service: r.msdyn_fieldservicestatus == null ? n(r.msdyn_serviceappointmentstatus) : undefined })).sort((a, b) => a.phase - b.phase))
      .catch((e) => { this.statuses = undefined; throw e; }));
  }
  private bookingRows(from: string, to: string) {
    return list('bookableresourcebookings', {
      select: ['bookableresourcebookingid', 'name', 'starttime', 'endtime', 'msdyn_estimatedtravelduration', 'msdyn_latitude', 'msdyn_longitude', '_resource_value', '_bookingstatus_value', '_header_value', 'msdyn_crewmembertype', '_msdyn_resourcegroup_value'],
      expand: ['BookingStatus($select=status,msdyn_fieldservicestatus,msdyn_serviceappointmentstatus)', 'msdyn_serviceappointment($select=activityid,subject,location,_regardingobjectid_value)', `msdyn_workorder($select=${PLACE_COLS})`],
      filter: `starttime lt ${to} and endtime gt ${from} and statecode eq 0`, orderBy: ['starttime asc'], top: 5000,
    });
  }
  async bookings(from: string, to: string): Promise<Booking[]> {
    // Lange Zeiträume in Monatspaketen laden; ein Termin kann in zweien vorkommen
    const last = Date.parse(to), parts: [string, string][] = [];
    for (let t = Date.parse(from); t < last; t += 31 * 86400_000) parts.push([new Date(t).toISOString(), new Date(Math.min(t + 31 * 86400_000, last)).toISOString()]);
    const rows = [...new Map((await Promise.all(parts.map(([a, b]) => this.bookingRows(a, b)))).flat().map((r) => [r.bookableresourcebookingid, r])).values()];
    const active = rows.filter((r) => (r.BookingStatus as Row | null)?.status !== 3);
    const phaseOf = (r: Row) => phaseOfStatus((r.BookingStatus as Row | null) ?? {});
    const context = await this.serviceContext(active.flatMap((r) => (r.msdyn_serviceappointment ? [r.msdyn_serviceappointment as Row] : [])));
    // Buchungen eines Teams hängen am selben Buchungskopf und nennen das Team
    const crew = groupBy(active.filter((r) => r._header_value && r._msdyn_resourcegroup_value && (r.msdyn_crewmembertype === CREW.leader || r.msdyn_crewmembertype === CREW.member)), (r) => String(r._header_value));
    return active.map((r) => {
      const mates = crew.get(String(r._header_value))?.filter((x) => x !== r && x._resource_value !== r._resource_value && x._msdyn_resourcegroup_value === r._msdyn_resourcegroup_value);
      const wo = r.msdyn_workorder as Row | null, sa = r.msdyn_serviceappointment as Row | null;
      const status = lookup(r, 'bookingstatus');
      return {
        id: String(r.bookableresourcebookingid), name: s(r.name) ?? '–', resourceId: String(r._resource_value), start: String(r.starttime), end: String(r.endtime),
        statusId: status?.id, statusName: status?.name, phase: phaseOf(r),
        mates: mates?.length && r._msdyn_resourcegroup_value ? mates.map((x) => ({ id: String(x.bookableresourcebookingid), resourceId: String(x._resource_value), name: lookup(x, 'resource')?.name ?? '–', phase: phaseOf(x) })) : undefined, travel: n(r.msdyn_estimatedtravelduration),
        workOrder: wo ? { id: String(wo.msdyn_workorderid), name: String(wo.msdyn_name) } : undefined, service: sa ? { id: String(sa.activityid), name: s(sa.subject) ?? '(ohne Betreff)' } : undefined,
        ...(wo ? place(wo) : { ...(sa && context(sa)), lat: n(r.msdyn_latitude), lon: n(r.msdyn_longitude) }),
      };
    });
  }
  async bookingDate(id: string) {
    const rows = await list('bookableresourcebookings', { select: ['starttime'], expand: ['BookingStatus($select=status)'], filter: `(_msdyn_workorder_value eq ${id} or _msdyn_serviceappointment_value eq ${id}) and statecode eq 0`, orderBy: ['starttime desc'], top: 20 });
    const r = rows.find((x) => (x.BookingStatus as Row | null)?.status !== 3);
    return r && String(r.starttime);
  }
  async requirements(): Promise<Requirement[]> { return (await Promise.all([this.openOrders(), this.openServices()])).flat().sort((a, b) => b.createdOn.localeCompare(a.createdOn)); }
  private async openOrders(): Promise<Requirement[]> {
    const rows = await list('msdyn_resourcerequirements', {
      select: ['msdyn_resourcerequirementid', 'msdyn_name', 'msdyn_duration', 'msdyn_remainingduration', 'msdyn_timefrompromised', 'msdyn_timetopromised', 'msdyn_fromdate', 'msdyn_todate', '_msdyn_priority_value', 'createdon'],
      expand: [`msdyn_WorkOrder($select=msdyn_systemstatus,${PLACE_COLS})`],
      filter: `statecode eq 0 and _msdyn_workorder_value ne null and msdyn_Status/msdyn_status eq 690970000 and (msdyn_remainingduration gt 0 or msdyn_WorkOrder/msdyn_systemstatus eq ${WO.unscheduled})`
        + [WO.completed, WO.posted, WO.canceled].map((x) => ` and msdyn_WorkOrder/msdyn_systemstatus ne ${x}`).join(''),
      orderBy: ['createdon desc'], top: 200,
    });
    return rows.map((r) => {
      const wo = r.msdyn_WorkOrder as Row;
      return {
        id: String(r.msdyn_resourcerequirementid), name: s(r.msdyn_name) ?? '–', duration: n(r.msdyn_remainingduration) || n(r.msdyn_duration) || 60,
        from: s(r.msdyn_timefrompromised) ?? s(r.msdyn_fromdate), to: s(r.msdyn_timetopromised) ?? s(r.msdyn_todate), workOrder: { id: String(wo.msdyn_workorderid), name: String(wo.msdyn_name) },
        ...place(wo), priority: lookup(r, 'msdyn_priority')?.name, createdOn: String(r.createdon),
      };
    });
  }
  async memberships(from: string, to: string): Promise<Membership[]> {
    const rows = await list('bookableresourcegroups', {
      select: ['bookableresourcegroupid', 'fromdate', 'todate', 'msdyn_crewmembertype', '_parentresource_value', '_childresource_value'], expand: ['ParentResource($select=resourcetype,statecode)'],
      filter: `statecode eq 0 and fromdate lt ${to} and todate gt ${from}`, orderBy: ['fromdate asc'], top: 500,
    });
    return rows.flatMap((r) => {
      const team = lookup(r, 'parentresource'), person = lookup(r, 'childresource');
      // Auch deaktivierte Teams belegen ihre Mitglieder noch, angezeigt werden sie nicht
      const parent = r.ParentResource as Row | null;
      return team && person ? [{ id: String(r.bookableresourcegroupid), teamId: team.id, teamName: team.name, crew: parent?.resourcetype === CREW.type && parent.statecode === 0, person, leader: r.msdyn_crewmembertype === CREW.leader, start: String(r.fromdate), end: groupEnd(String(r.todate)) }] : [];
    });
  }
  /** Ein Team, das im Zeitraum noch niemand nutzt. Sind alle belegt, entsteht ein neues. */
  private async freeTeam(part: TeamPart): Promise<Ref> {
    const prefix = teamPrefix(part), leaderId = part.members.find((m) => m.leader)!.id;
    const [teams, used] = await Promise.all([
      list('bookableresources', { select: ['bookableresourceid', 'name'], filter: `statecode eq 0 and resourcetype eq ${CREW.type} and startswith(name,'${prefix}')`, orderBy: ['name asc'], top: 200 }),
      // Auch Zuordnungen, die genau zum Beginn enden, stehen einer anderen Leitung im Weg
      this.memberships(new Date(part.start.getTime() - 60_000).toISOString(), part.end.toISOString()),
    ]);
    const free = teams.find((t) => !used.some((m) => m.teamId === t.bookableresourceid));
    if (free) return { id: String(free.bookableresourceid), name: String(free.name) };
    const { timezone } = await get('bookableresources', leaderId, { select: ['timezone'] });
    const id = crypto.randomUUID(), name = nextTeamName(prefix, teams.map((t) => String(t.name)));
    await create('bookableresources', { bookableresourceid: id, name, resourcetype: CREW.type, timezone, msdyn_crewstrategy: CREW.leaderStrategy, msdyn_displayonscheduleboard: true });
    return { id, name };
  }
  async saveTeam(parts: TeamPart[], current?: DayTeam) {
    if (!current && !parts.length) return;
    const team = current ?? await this.freeTeam(parts[0]);
    const undo: (() => Promise<unknown>)[] = [];
    // Field Service lässt zwei Leitungen nicht am selben Zeitpunkt zu, auch nicht um Mitternacht. Gespeichert wird deshalb bis 23:59 Uhr.
    const span = (from: Date, to: Date, leader: boolean): Row => ({ fromdate: from.toISOString(), todate: new Date(to.getTime() - 60_000).toISOString(), msdyn_crewmembertype: leader ? CREW.leader : CREW.member });
    // Vorhandene Zuordnungen weiterverwenden: jede übernimmt den ersten Abschnitt ihrer Person
    const kept = (current?.members ?? []).map((row) => ({ row, part: parts.find((p) => p.members.some((m) => m.id === row.person.id)) }));
    const leads = (p: TeamPart | undefined, id: string) => !!p?.members.some((m) => m.id === id && m.leader);
    const change = async (row: Membership, from: Date, to: Date, leader: boolean) => {
      await update('bookableresourcegroups', row.id, span(from, to, leader));
      undo.unshift(() => update('bookableresourcegroups', row.id, span(new Date(row.start), new Date(row.end), row.leader)));
    };
    try {
      // Zur selben Zeit gibt es nur eine Leitung: erst zurückstufen und kürzen, dann befördern und ergänzen
      for (const { row, part } of kept) {
        const from = part?.start ?? new Date(row.start), to = part?.end ?? new Date(row.end), leader = row.leader && leads(part, row.person.id);
        if (leader !== row.leader || from.getTime() !== Date.parse(row.start) || to.getTime() !== Date.parse(row.end)) await change(row, from, to, leader);
      }
      for (const { row, part } of kept) if (part && !row.leader && leads(part, row.person.id)) await change(row, part.start, part.end, true);
      for (const p of parts) for (const m of [...p.members].sort((a, b) => Number(b.leader) - Number(a.leader))) {
        if (kept.some((k) => k.part === p && k.row.person.id === m.id)) continue;
        const id = crypto.randomUUID();
        await create('bookableresourcegroups', { bookableresourcegroupid: id, name: team.name, ...span(p.start, p.end, m.leader), 'ParentResource@odata.bind': bind('bookableresources', team.id), 'ChildResource@odata.bind': bind('bookableresources', m.id) });
        undo.unshift(() => remove('bookableresourcegroups', id));
      }
    } catch (e) {
      for (const back of undo) await back().catch(() => undefined);
      throw e;
    }
    for (const { row, part } of kept) if (!part) await remove('bookableresourcegroups', row.id);
  }

  /** Liefert die Funktion, die einen Termin zu diesem Bedarf anlegt */
  private async booker(r: Requirement) {
    const service = r.service?.id;
    const status = (await this.bookingStatuses()).find((x) => (service ? x.service === SERVICE.reserved : x.service == null && x.phase === PHASE.scheduled));
    if (!status) throw new Error(service ? 'In dieser Umgebung fehlt ein Buchungsstatus „Reserviert“ für Serviceaktivitäten.' : 'In dieser Umgebung fehlt ein Buchungsstatus „Geplant“ mit Field-Service-Zuordnung.');
    const requirement = service ? await this.requirementOf(r) : r.id;
    const what: Row = service ? { 'msdyn_serviceappointment@odata.bind': bind('serviceappointments', service), msdyn_latitude: r.lat, msdyn_longitude: r.lon } : { 'msdyn_workorder@odata.bind': bind('msdyn_workorders', r.workOrder!.id) };
    return async (resourceId: string, start: Date, end: Date, travel?: number, extra: Row = {}) => {
      const id = crypto.randomUUID();
      await create('bookableresourcebookings', {
        bookableresourcebookingid: id, ...travelCols(start, travel), ...timeCols(r.name, start, end), bookingtype: 1, ...extra,
        'Resource@odata.bind': bind('bookableresources', resourceId), 'BookingStatus@odata.bind': bind('bookingstatuses', status.id),
        ...what, 'msdyn_ResourceRequirement@odata.bind': bind('msdyn_resourcerequirements', requirement),
      });
      return id;
    };
  }
  async bookSeries(r: Requirement, slots: SeriesSlot[], onStep: (done: number) => void) {
    const add = await this.booker(r);
    let done = 0;
    // Nacheinander, weil Field Service nach jeder Buchung denselben Bedarf und Auftrag fortschreibt
    try { for (const x of slots) { await add(x.resourceId, x.start, x.end); onStep(++done); } } finally { if (done && r.service) await this.syncService(r.service.id, SERVICE.reserved); }
  }
  async book(r: Requirement, who: string | DayTeam, start: Date, end: Date, travel?: number) {
    const service = r.service?.id, time = timeCols(r.name, start, end), make = await this.booker(r);
    const add = (resourceId: string, extra?: Row) => make(resourceId, start, end, travel, extra);
    const synced = async (id: string) => { if (service) await this.syncService(service, SERVICE.reserved); return id; };
    if (typeof who === 'string') return synced(await add(who));
    const header = crypto.randomUUID(), done: string[] = [];
    try {
      await create('bookableresourcebookingheaders', { bookableresourcebookingheaderid: header, ...time });
      for (const m of who.members) done.push(await add(m.person.id, {
        'Header@odata.bind': bind('bookableresourcebookingheaders', header), 'msdyn_resourcegroup@odata.bind': bind('bookableresources', who.id), msdyn_crewmembertype: m.leader ? CREW.leader : CREW.member,
      }));
      // Falls Field Service einen eigenen Buchungskopf vergeben hat, gehören die Buchungen sonst nicht zusammen
      const rows = await list('bookableresourcebookings', { select: ['bookableresourcebookingid', '_header_value'], filter: done.map((id) => `bookableresourcebookingid eq ${id}`).join(' or '), top: 50 });
      for (const x of rows) if (x._header_value !== header) await update('bookableresourcebookings', String(x.bookableresourcebookingid), { 'Header@odata.bind': bind('bookableresourcebookingheaders', header) });
    } catch (e) {
      // Entweder ist das ganze Team gebucht oder niemand
      for (const id of done) await remove('bookableresourcebookings', id).catch(() => undefined);
      await remove('bookableresourcebookingheaders', header).catch(() => undefined);
      throw e;
    }
    return synced(done[0]);
  }
  /** Bedarf der Serviceaktivität, fehlt er noch, entsteht er hier */
  private async requirementOf(r: Requirement) {
    const found = (await this.serviceRequirements([r.id])).get(r.id);
    if (found) return String(found.msdyn_resourcerequirementid);
    const id = crypto.randomUUID();
    await create('msdyn_resourcerequirements', { msdyn_resourcerequirementid: id, msdyn_name: r.name.slice(0, 100), msdyn_duration: r.duration, 'msdyn_serviceappointment@odata.bind': bind('serviceappointments', r.id) });
    return id;
  }
  async moveBooking(b: Booking, resourceId: string, start: Date, end: Date, travel = b.travel) {
    checkTeamMove(b, resourceId);
    const rec = (from: Date, to: Date, drive?: number): Row => ({ ...travelCols(from, drive), starttime: from.toISOString(), endtime: to.toISOString(), duration: Math.round((to.getTime() - from.getTime()) / 60000) });
    await this.forTeam(b, (id) => update('bookableresourcebookings', id, { ...rec(start, end, travel), ...(resourceId !== b.resourceId && { 'Resource@odata.bind': bind('bookableresources', resourceId) }) }),
      (id) => update('bookableresourcebookings', id, rec(new Date(b.start), new Date(b.end), b.travel)));
    if (b.service) await this.syncService(b.service.id, (await this.bookingStatuses()).find((x) => x.id === b.statusId)?.service ?? SERVICE.reserved);
  }
  async setBookingStatus(b: Booking, statusId: string) {
    const set = (to?: string) => (id: string) => update('bookableresourcebookings', id, { 'BookingStatus@odata.bind': bind('bookingstatuses', to) });
    await this.forTeam(b, set(statusId), set(b.statusId));
    const service = (await this.bookingStatuses()).find((x) => x.id === statusId)?.service;
    if (b.service && service) await this.syncService(b.service.id, service);
  }
  async unplan(b: Booking) {
    const status = (await this.bookingStatuses()).find((x) => (b.service ? x.service === SERVICE.canceled : x.service == null && x.phase === PHASE.canceled));
    if (!status) throw new Error('In dieser Umgebung fehlt ein Buchungsstatus zum Stornieren.');
    await this.setBookingStatus(b, status.id);
    // Sonst bliebe die Serviceaktivität abgesagt und käme nicht zurück in die Liste
    if (b.service && !(await this.serviceBookings([b.service.id])).length) await this.syncService(b.service.id, SERVICE.requested);
  }
  /** Ändert alle Buchungen eines Teams. Scheitert eine, werden die übrigen zurückgesetzt. */
  private async forTeam(b: Booking, change: (id: string) => Promise<unknown>, undo: (id: string) => Promise<unknown>) {
    const done: string[] = [];
    try { for (const id of [b.id, ...(b.mates ?? []).map((m) => m.id)]) { await change(id); done.push(id); } } catch (e) {
      for (const id of done) await undo(id).catch(() => undefined);
      throw e;
    }
  }
  /** Ohne Filter auf den Status: Field Service setzt genehmigte Anträge auf „Inaktiv“, offene stehen auf „Aktiv“. */
  async absences(from: string, to: string): Promise<Absence[]> {
    const rows = await list('msdyn_timeoffrequests', { select: ['msdyn_timeoffrequestid', 'msdyn_name', 'msdyn_starttime', 'msdyn_endtime', '_msdyn_resource_value', 'mc_typ'], filter: `msdyn_starttime lt ${to} and msdyn_endtime gt ${from}`, top: 500 });
    return rows.map((r) => ({ id: String(r.msdyn_timeoffrequestid), resourceId: String(r._msdyn_resource_value), name: label(r, 'mc_typ') ?? 'Abwesend', start: String(r.msdyn_starttime), end: String(r.msdyn_endtime) }));
  }

  // ---------- Karte und Touren ----------
  private key?: Promise<string | undefined>;
  mapKey() {
    return (this.key ??= (async () => {
      const [def] = await list('environmentvariabledefinitions', { select: ['environmentvariabledefinitionid', 'defaultvalue'], filter: `schemaname eq '${MAP_KEY_VARIABLE}'`, top: 1 });
      if (!def) return undefined;
      const [value] = await list('environmentvariablevalues', { select: ['value'], filter: `_environmentvariabledefinitionid_value eq ${String(def.environmentvariabledefinitionid)}`, top: 1 });
      return s(value?.value) ?? s(def.defaultvalue);
    })().catch((e) => { this.key = undefined; throw e; }));
  }
  async tours(from: string, to: string) {
    return (await list('modus_tours', { select: TOUR_COLS, filter: `statecode eq 0 and modus_tourart eq ${TOUR_SERVICE} and modus_datum ge ${from} and modus_datum le ${to}`, orderBy: ['modus_datum asc', 'createdon asc'], top: 200 })).map(toTour);
  }
  async tour(id: string): Promise<Tour> {
    const [r, stops] = await Promise.all([
      get('modus_tours', id, { select: [...TOUR_COLS, 'modus_startadresse', 'modus_startbreite', 'modus_startlaenge', 'modus_optimiert', 'modus_navigationsurl'] }),
      list('modus_tourstopps', {
        select: ['modus_tourstoppid', 'modus_name', 'modus_status', '_modus_firmaid_value', '_modus_arbeitsauftragid_value', '_modus_buchungid_value', 'modus_adresse', 'modus_breite', 'modus_laenge', 'modus_fahrzeitmin', 'modus_distanzkm', 'modus_geplanteankunft', 'modus_aufenthaltmin'],
        filter: `_modus_tourid_value eq ${id} and statecode eq 0`, orderBy: ['modus_reihenfolge asc'], top: 100,
      }),
    ]);
    const lat = n(r.modus_startbreite), lon = n(r.modus_startlaenge);
    return {
      ...toTour(r), start: lat != null && lon != null ? { lat, lon, label: s(r.modus_startadresse) ?? 'Start' } : undefined, optimized: r.modus_optimiert === true, url: s(r.modus_navigationsurl),
      stops: stops.map((x): TourStop => ({
        id: String(x.modus_tourstoppid), name: s(x.modus_name) ?? '–', status: n(x.modus_status), accountId: s(x._modus_firmaid_value), workOrder: lookup(x, 'modus_arbeitsauftragid'), bookingId: s(x._modus_buchungid_value),
        address: s(x.modus_adresse), lat: n(x.modus_breite), lon: n(x.modus_laenge), legMinutes: n(x.modus_fahrzeitmin), legKm: n(x.modus_distanzkm), arrival: s(x.modus_geplanteankunft), stay: n(x.modus_aufenthaltmin),
      })),
    };
  }
  async saveTour(t: Tour): Promise<Tour> {
    const round = (v: number | undefined, d = 0) => (v == null ? null : Math.round(v * 10 ** d) / 10 ** d);
    const head: Row = {
      modus_name: t.name.slice(0, 200), modus_datum: t.date, modus_status: t.status, modus_startadresse: t.start?.label.slice(0, 300) ?? null, modus_startbreite: t.start?.lat ?? null, modus_startlaenge: t.start?.lon ?? null,
      modus_optimiert: t.optimized, modus_distanzkm: round(t.km, 1), modus_fahrzeitmin: round(t.minutes), modus_anzahlstopps: t.stops.length, modus_navigationsurl: t.url?.slice(0, 2000) ?? null,
    };
    if (t.resource) head['modus_RessourceId@odata.bind'] = bind('bookableresources', t.resource.id);
    const id = t.id ?? crypto.randomUUID();
    if (t.id) await update('modus_tours', id, head);
    else await create('modus_tours', { modus_tourid: id, modus_tourart: TOUR_SERVICE, ...head });

    const old = t.id ? await list('modus_tourstopps', { select: ['modus_tourstoppid'], filter: `_modus_tourid_value eq ${id}`, top: 200 }) : [];
    const kept = new Set(t.stops.map((x) => x.id));
    for (const o of old) if (!kept.has(String(o.modus_tourstoppid))) await remove('modus_tourstopps', String(o.modus_tourstoppid));
    const stops: TourStop[] = [];
    for (const [i, x] of t.stops.entries()) {
      const rec: Row = {
        modus_name: x.name.slice(0, 200), modus_reihenfolge: i + 1, modus_adresse: x.address?.slice(0, 300) ?? null, modus_breite: x.lat ?? null, modus_laenge: x.lon ?? null,
        modus_fahrzeitmin: round(x.legMinutes), modus_distanzkm: round(x.legKm, 1), modus_geplanteankunft: x.arrival ?? null, modus_aufenthaltmin: round(x.stay),
      };
      if (x.accountId) rec['modus_FirmaId@odata.bind'] = bind('accounts', x.accountId);
      if (x.workOrder) rec['modus_ArbeitsauftragId@odata.bind'] = bind('msdyn_workorders', x.workOrder.id);
      if (x.bookingId) rec['modus_BuchungId@odata.bind'] = bind('bookableresourcebookings', x.bookingId);
      const stopId = x.id ?? crypto.randomUUID();
      if (x.id) await update('modus_tourstopps', stopId, rec);
      else await create('modus_tourstopps', { modus_tourstoppid: stopId, modus_status: STOP_OPEN, 'modus_TourId@odata.bind': bind('modus_tours', id), ...rec });
      stops.push({ ...x, id: stopId });
    }
    return { ...t, id, stops };
  }
  async linkStop(stopId: string, bookingId: string) { await update('modus_tourstopps', stopId, { 'modus_BuchungId@odata.bind': bind('bookableresourcebookings', bookingId) }); }
  async deleteTour(id: string) { await remove('modus_tours', id); }
}
