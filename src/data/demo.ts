import { ACTIVE_STATUS, PHASE, PHASE_LABEL, STATUS } from '../config';
import { minutesBetween } from '../format';
import type {
  ArticleDetail, LinkedArticle, NewArticle, Absence, Asset, AssetHistory, Booking, BookingStatus, CheckItem, Checklist, EmailDetail, InboxItem, InboxKind, NewActivity, NewTicket, NewWorkOrder, ProcessStage, Ref,
  DayTeam, Membership, TeamPart, Requirement, Resource, Ticket, TicketPatch, TicketProcess, TicketScope, TimeEntry, TimelineItem, Tour, WorkOrder,
} from '../types';
import type { DataProvider } from './provider';
import { checkTeamMove, nextTeamName, teamPrefix, articleHtml, keywordsOf, RESOURCE_COLORS } from './shared';

const ago = (h: number) => new Date(Date.now() - h * 3600_000).toISOString();
const at = (day: number, h: number, m = 0) => { const d = new Date(); d.setDate(d.getDate() + day); d.setHours(h, m, 0, 0); return d.toISOString(); };
const ref = (id: string, name: string, type?: string): Ref => ({ id, name, type });
let seq = 100;
const uid = () => `demo-${++seq}`;
const copy = <T,>(v: T): T => structuredClone(v);

const ME = ref('u1', 'Alex Beispiel', 'systemuser');
const USERS = [ME, ref('u2', 'Anna Beispiel', 'systemuser'), ref('u3', 'Jonas Muster', 'systemuser'), ref('t1', 'Service Innendienst', 'team')];
const ACCOUNTS = [ref('a1', 'Nordwerk Kältetechnik GmbH', 'account'), ref('a2', 'Hotel Seeblick', 'account'), ref('a3', 'Bäckerei Kornfeld KG', 'account'), ref('a4', 'Klinik am Paderquell', 'account'), ref('a5', 'Autohaus Lippe', 'account'), ref('a6', 'Fleischerei Emsland', 'account')];
const CONTACTS = [ref('c1', 'Petra Sommer', 'contact'), ref('c2', 'Ralf Winter', 'contact'), ref('c3', 'Mia Herbst', 'contact')];
/** Orte der Beispielkunden */
const SITES: Record<string, { address: string; city: string; lat: number; lon: number }> = {
  a1: { address: 'Hansastraße 12, 32049 Herford', city: 'Herford', lat: 52.1146, lon: 8.6735 }, a2: { address: 'Parkweg 3, 33602 Bielefeld', city: 'Bielefeld', lat: 52.0203, lon: 8.5325 },
  a3: { address: 'Mühlenstraße 40, 33330 Gütersloh', city: 'Gütersloh', lat: 51.9066, lon: 8.3785 }, a4: { address: 'Bahnhofstraße 21, 33102 Paderborn', city: 'Paderborn', lat: 51.7139, lon: 8.7421 },
  a5: { address: 'Lange Straße 55, 32756 Detmold', city: 'Detmold', lat: 51.9363, lon: 8.8792 }, a6: { address: 'Marktplatz 2, 33378 Rheda-Wiedenbrück', city: 'Rheda-Wiedenbrück', lat: 51.8494, lon: 8.3001 },
};
const site = (i: number) => ({ account: ACCOUNTS[i].name, accountId: ACCOUNTS[i].id, ...SITES[ACCOUNTS[i].id] });
const STAGES = ['Identifizieren', 'Recherchieren', 'Abschließen'].map((n, i) => ({ id: `s${i}`, name: n }));

const mk = (id: string, n: number, title: string, acc: number, prio: number, status: number, h: number, more: Partial<Ticket> = {}): Ticket => ({
  id, number: `CAS-0${n}-DEMO`, title, customer: ACCOUNTS[acc], contact: CONTACTS[acc], owner: ME, priority: prio, type: 2, origin: 2, state: 0, status,
  escalated: false, createdOn: ago(h), modifiedOn: ago(h / 2), ...more,
});

/** Beispieldaten für die lokale Entwicklung. Alles frei erfunden. */
export class DemoProvider implements DataProvider {
  readonly demo = true;
  private list: Ticket[] = [
    mk('k1', 1042, 'Kühlanlage meldet Hochdruckstörung', 0, 1, 1, 5, { asset: ref('as1', 'Verbundanlage VK-200'), escalated: true, resolveBy: at(0, 23), description: 'Seit heute früh schaltet die Anlage alle 20 Minuten ab. Fehlercode E-17 im Display.\nWare ist noch im sicheren Bereich.' }),
    mk('k2', 1041, 'Backofen heizt ungleichmäßig', 2, 2, 4, 26, { resolveBy: at(2, 12) }),
    mk('k3', 1039, 'Frage zur Wartungsrechnung', 1, 3, 3, 50, { type: 1, origin: 1, owner: USERS[1] }),
    mk('k4', 1036, 'Klimagerät Zimmer 214 tropft', 1, 2, 1, 73, { owner: USERS[3], asset: ref('as3', 'Klimagerät Zimmer 214') }),
    mk('k5', 1030, 'Türdichtung Kühlzelle ersetzen', 0, 2, 5, 200, { state: 1 }),
  ];
  private assetList: Asset[] = [
    { id: 'as1', name: 'Verbundanlage VK-200', account: ACCOUNTS[0], product: 'VK-200', category: 'Kälteanlage', location: 'Halle 2', serial: 'SN-48213', state: 0 },
    { id: 'as2', name: 'Kühlzelle 4', account: ACCOUNTS[0], product: 'KZ-40', category: 'Kühlzelle', parent: ref('as1', 'Verbundanlage VK-200'), serial: 'SN-48990', state: 0 },
    { id: 'as3', name: 'Klimagerät Zimmer 214', account: ACCOUNTS[1], product: 'AirSplit 25', category: 'Klimagerät', state: 0 },
    { id: 'as4', name: 'Etagenofen Süd', account: ACCOUNTS[2], product: 'EO-3', category: 'Backofen', state: 0 },
  ];
  private inboxItems: InboxItem[] = [
    { id: 'e1', kind: 'email', title: 'Hochdruckstörung an Anlage 2', from: 'Petra Sommer', customer: CONTACTS[0], preview: 'Guten Morgen, seit heute früh schaltet unsere Anlage immer wieder ab …', date: ago(1), ticket: ref('k1', 'CAS-01042-DEMO') },
    { id: 'e2', kind: 'email', title: 'Ersatzteil für Spülmaschine', from: 'Ralf Winter', customer: CONTACTS[1], preview: 'Hallo zusammen, wir benötigen eine neue Pumpe für die Spülmaschine im Erdgeschoss.', date: ago(2) },
    { id: 'e3', kind: 'email', title: 'Terminwunsch Wartung', from: 'info@kornfeld.example', preview: 'Können Sie die Wartung in der ersten Januarwoche einplanen?', date: ago(20) },
    { id: 'o1', kind: 'conversation', title: 'Chat: Öffnungszeiten Notdienst', from: 'Mia Herbst', customer: CONTACTS[2], preview: 'Fragt nach der Erreichbarkeit des Notdienstes an Feiertagen.', date: ago(0.4), channel: 'Livechat', status: 'Offen' },
    { id: 'o2', kind: 'conversation', title: 'Anruf von Hotel Seeblick', from: 'Hotel Seeblick', customer: ACCOUNTS[1], date: ago(28), channel: 'Sprachanruf', status: 'Geschlossen', ticket: ref('k3', 'CAS-01039-DEMO') },
  ];
  private stage: Record<string, number> = { k1: 1, k2: 1, k5: 2 };
  private lines: Record<string, TimelineItem[]> = {
    k1: [
      { id: 'l1', type: 'email', typeLabel: 'E-Mail', title: 'Hochdruckstörung an Anlage 2', text: 'Seit heute früh schaltet unsere Anlage immer wieder ab.', date: ago(5), by: 'Petra Sommer', state: 'erledigt', mail: { incoming: true, from: 'Petra Sommer <p.sommer@nordwerk.example>', to: 'service@modus.example', attachments: 1 } },
      { id: 'l2', type: 'phonecall', typeLabel: 'Telefonanruf', title: 'Rückruf Petra Sommer', text: 'Kondensator verschmutzt? Fotos folgen.', date: ago(4), by: ME.name, state: 'erledigt' },
      { id: 'l3', type: 'task', typeLabel: 'Aufgabe', title: 'Ersatzlüfter prüfen', date: ago(3), due: at(0, 15), by: ME.name, state: 'offen' },
    ],
  };
  private wos: WorkOrder[] = [
    { id: 'w1', number: '00871', summary: 'Klimagerät prüfen, Ablauf reinigen', systemStatus: 690970001, statusName: 'Geplant', type: 'Reparatur', account: ACCOUNTS[1], asset: ref('as3', 'Klimagerät Zimmer 214'), createdOn: ago(60), ticket: ref('k4', 'Klimagerät Zimmer 214 tropft') },
    { id: 'w2', number: '00872', summary: 'Etagenofen Süd: Heizkreis messen', systemStatus: 690970000, statusName: 'Nicht geplant', type: 'Reparatur', account: ACCOUNTS[2], asset: ref('as4', 'Etagenofen Süd'), createdOn: ago(20) },
    { id: 'w3', number: '00873', summary: 'Pumpe Spülmaschine tauschen', systemStatus: 690970000, statusName: 'Nicht geplant', type: 'Reparatur', account: ACCOUNTS[1], createdOn: ago(3) },
    { id: 'w8', number: '00866', summary: 'Jährliche Wartung Backstube', systemStatus: 690970001, statusName: 'Geplant', type: 'Wartung', account: ACCOUNTS[2], createdOn: ago(90) },
    { id: 'w9', number: '00868', summary: 'Verdichter prüfen', systemStatus: 690970002, statusName: 'In Bearbeitung', type: 'Reparatur', account: ACCOUNTS[0], createdOn: ago(80) },
    { id: 'w10', number: '00874', summary: 'Kühlzelle taut ab', systemStatus: 690970000, statusName: 'Nicht geplant', type: 'Reparatur', account: ACCOUNTS[3], createdOn: ago(26) },
    { id: 'w11', number: '00875', summary: 'Klimaanlage Werkstatt warten', systemStatus: 690970000, statusName: 'Nicht geplant', type: 'Wartung', account: ACCOUNTS[4], createdOn: ago(30) },
    { id: 'w12', number: '00876', summary: 'Verflüssiger reinigen', systemStatus: 690970000, statusName: 'Nicht geplant', type: 'Wartung', account: ACCOUNTS[5], createdOn: ago(44) },
  ];
  private reqs: Requirement[] = [
    { id: 'r1', name: '00872', duration: 120, workOrder: ref('w2', '00872'), ...site(2), priority: 'Normal', createdOn: ago(20) },
    { id: 'r2', name: '00873', duration: 60, workOrder: ref('w3', '00873'), ...site(1), priority: 'Hoch', createdOn: ago(3), from: at(0, 8), to: at(1, 17) },
    { id: 'r3', name: '00874', duration: 90, workOrder: ref('w10', '00874'), ...site(3), priority: 'Hoch', createdOn: ago(26), to: at(2, 17) },
    { id: 'r4', name: '00875', duration: 60, workOrder: ref('w11', '00875'), ...site(4), priority: 'Normal', createdOn: ago(30) },
    { id: 'r5', name: '00876', duration: 45, workOrder: ref('w12', '00876'), ...site(5), priority: 'Normal', createdOn: ago(44) },
  ];
  private off: Absence[] = [{ id: 'o1', resourceId: 't2', name: 'Fortbildung', start: at(0, 8), end: at(0, 12) }];
  private tourList: Tour[] = [];
  private res: Resource[] = ['Techniker Nord', 'Techniker Süd', 'Techniker West', 'Technikerin Ost', 'Servicefahrzeug 1'].map((name, i) => ({ id: `t${i}`, name, kind: i === 4 ? 'Ausrüstung' : 'Benutzer', person: i < 4, home: [{ lat: 52.0302, lon: 8.5325, label: 'Niederlassung Bielefeld' }, { lat: 51.9032, lon: 8.3858, label: 'Niederlassung Gütersloh' }][i % 2], color: RESOURCE_COLORS[i] }));
  private books: Booking[] = [
    { id: 'b1', name: '00871', resourceId: 't0', start: at(0, 8), end: at(0, 10, 30), statusId: 'p0', statusName: 'Geplant', phase: PHASE.scheduled, workOrder: ref('w1', '00871'), ...site(1) },
    { id: 'b2', name: '00868', resourceId: 't1', start: at(0, 9), end: at(0, 12), statusId: 'p3', statusName: 'In Arbeit', phase: PHASE.inProgress, workOrder: ref('w9', '00868'), ...site(0) },
    { id: 'b3', name: '00866', resourceId: 't1', start: at(0, 11), end: at(0, 13), statusId: 'p0', statusName: 'Geplant', phase: PHASE.scheduled, workOrder: ref('w8', '00866'), ...site(2) },
    { id: 'b4', name: '00860', resourceId: 't3', start: at(1, 7, 30), end: at(1, 11), statusId: 'p0', statusName: 'Geplant', phase: PHASE.scheduled, workOrder: ref('w7', '00860'), ...site(1) },
  ];

  async me() { return ME; }

  async inbox(kind: InboxKind): Promise<InboxItem[]> {
    if (kind !== 'case') return copy(this.inboxItems.filter((i) => i.kind === kind));
    return this.list.filter((t) => t.state === 0).map((t) => ({
      id: t.id, kind: 'case', title: t.title, from: t.customer?.name, customer: t.customer, preview: t.description, date: t.createdOn,
      channel: 'E-Mail', status: STATUS[t.status], ticket: ref(t.id, t.number), owner: t.owner?.name,
    }));
  }
  async email(id: string): Promise<EmailDetail> {
    const i = this.inboxItems.find((x) => x.id === id);
    const l = Object.values(this.lines).flat().find((x) => x.id === id);
    const base = { incoming: true, status: 'Empfangen', to: 'MODUS Service <service@modus.example>', attachments: 0, files: [] };
    if (!i) return { ...base, html: `<p>Guten Tag,</p><p>${l?.text ?? ''}</p><p>Viele Grüße<br>${l?.mail?.from ?? ''}</p>`, subject: l?.title ?? '', from: l?.mail?.from, cc: 'Werkstattleitung <werkstatt@nordwerk.example>', date: l?.date ?? '', attachments: 1, files: ['Fehlerprotokoll.pdf'] };
    return { ...base, html: `<p>${i.preview}</p><p>Viele Grüße<br>${i.from}</p>`, subject: i.title, from: i.from, date: i.date, ...(id === 'e1' && { attachments: 2, files: ['Typenschild.jpg', 'Bestellung.pdf'] }) };
  }
  async linkToTicket(_k: InboxKind, id: string, ticketId: string) {
    this.inboxItems.find((x) => x.id === id)!.ticket = ref(ticketId, this.list.find((t) => t.id === ticketId)!.number);
  }

  async tickets(scope: TicketScope, search: string) {
    const q = search.toLowerCase();
    return copy(this.list.filter((t) => (scope === 'closed' ? t.state !== 0 : t.state === 0)
      && (scope !== 'mine' || t.owner?.id === ME.id) && (scope !== 'teams' || t.owner?.type === 'team')
      && (!q || `${t.number} ${t.title} ${t.customer?.name}`.toLowerCase().includes(q))));
  }
  private t(id: string) { const t = this.list.find((x) => x.id === id); if (!t) throw new Error('Ticket nicht gefunden'); return t; }
  async ticket(id: string) { return copy(this.t(id)); }
  async createTicket(n: NewTicket) {
    const id = uid();
    this.list.unshift(mk(id, 1043 + this.list.length, n.title, 0, n.priority, 1, 0, { customer: n.customer, contact: n.contact, asset: n.asset, description: n.description, origin: n.origin }));
    if (n.source) await this.linkToTicket(n.source.kind, n.source.id, id);
    return id;
  }
  async updateTicket(id: string, p: TicketPatch) {
    const clean = Object.fromEntries(Object.entries(p).map(([k, v]) => [k, v ?? undefined]));
    Object.assign(this.t(id), clean, { modifiedOn: new Date().toISOString() });
    if (p.status && !ACTIVE_STATUS[p.status]) throw new Error('Ungültiger Status');
  }
  async assignTicket(id: string, to: Ref) { this.t(id).owner = to; }
  async resolveTicket(id: string, resolution: string, status: number) {
    Object.assign(this.t(id), { state: 1, status });
    (this.lines[id] ??= []).unshift({ id: uid(), type: 'incidentresolution', typeLabel: 'Lösung', title: resolution, date: new Date().toISOString(), by: ME.name, state: 'erledigt' });
  }
  async cancelTicket(id: string) { Object.assign(this.t(id), { state: 2, status: 6 }); }
  async reopenTicket(id: string) { Object.assign(this.t(id), { state: 0, status: 1 }); }

  async process(id: string): Promise<TicketProcess> {
    return { instanceId: id, source: 'demo', name: 'Prozess Telefon zu Anfrage', stages: STAGES, activeStageId: STAGES[this.stage[id] ?? 0].id, finished: this.t(id).state === 1 };
  }
  async startProcess() { /* Demo startet jeden Prozess selbst */ }
  async setStage(_t: string, p: TicketProcess, s: string) { this.stage[p.instanceId] = STAGES.findIndex((x) => x.id === s); }
  async finishProcess() { /* im Demo ohne Wirkung */ }

  private checks: (Checklist & { ticketId: string })[] = [];
  async checklists(id: string) { return copy(this.checks.filter((l) => l.ticketId === id)); }
  async createChecklist(ticketId: string, stage: ProcessStage, items: CheckItem[]): Promise<Checklist> {
    const l = { id: uid(), ticketId, stageId: stage.id, items: items.map((x) => ({ ...x, id: uid() })) };
    this.checks.push(l);
    return copy(l);
  }
  private setChecks(listId: string, all: CheckItem[]) { this.checks.find((l) => l.id === listId)!.items = copy(all); }
  async saveCheckItem(listId: string, _x: CheckItem, all: CheckItem[]) { this.setChecks(listId, all); }
  async addCheckItem(listId: string, _x: CheckItem, all: CheckItem[]) { this.setChecks(listId, all); }
  async removeCheckItem(listId: string, _x: CheckItem, all: CheckItem[]) { this.setChecks(listId, all); }

  private wiki: ArticleDetail[] = [
    { id: 'w1', title: 'Hochdruckstörung an Verbundanlagen beheben', summary: 'Kondensator reinigen, Lüfter und Druckschalter prüfen', published: true, stateName: 'Veröffentlicht', internal: false, modifiedOn: ago(700), number: 'KA-01001', version: '2.0', html: articleHtml('Die Anlage schaltet mit Hochdruckstörung ab.', '1. Kondensator auf Verschmutzung prüfen und reinigen.\n2. Laufrichtung und Drehzahl der Lüfter prüfen.\n3. Druckschalter messen und Störung zurücksetzen.') },
    { id: 'w2', title: 'Kühlanlage nach Stromausfall wieder in Betrieb nehmen', summary: 'Reihenfolge beim Wiederanlauf', published: true, stateName: 'Veröffentlicht', internal: true, modifiedOn: ago(1500), number: 'KA-01002', version: '1.1', html: articleHtml('', 'Verdichter nacheinander zuschalten und Drücke beobachten.') },
    { id: 'w3', title: 'Etagenofen: ungleichmäßige Backergebnisse', summary: 'Umluft und Türdichtung prüfen', published: true, stateName: 'Veröffentlicht', internal: false, modifiedOn: ago(300), number: 'KA-01003', version: '1.0', html: articleHtml('Die Bräunung ist je Etage verschieden.', 'Türdichtung und Umluftgebläse prüfen.') },
  ];
  private links: (LinkedArticle & { ticketId: string })[] = [];
  private wikiFind = (words: string[]) => copy(this.wiki.filter((a) => a.published && words.some((w) => `${a.title} ${a.summary} ${a.html}`.toLowerCase().includes(w))));
  async searchArticles(q: string) { return this.wikiFind([q.toLowerCase()]); }
  async suggestArticles(text: string) { return this.wikiFind(keywordsOf(text)); }
  async article(id: string) { return copy(this.wiki.find((a) => a.id === id)!); }
  async ticketArticles(id: string) { return copy(this.links.filter((l) => l.ticketId === id)); }
  async linkArticle(ticketId: string, articleId: string, usage: number) { this.links.unshift({ id: uid(), ticketId, usage, article: this.wiki.find((a) => a.id === articleId)! }); }
  async setArticleUsage(linkId: string, usage: number) { this.links.find((l) => l.id === linkId)!.usage = usage; }
  async unlinkArticle(linkId: string) { this.links = this.links.filter((l) => l.id !== linkId); }
  async createArticle(ticketId: string, a: NewArticle) {
    const id = uid();
    this.wiki.push({ id, title: a.title, summary: a.solution.slice(0, 150), published: false, stateName: a.review ? 'Prüfung erforderlich' : 'Vorgeschlagen', internal: a.internal, modifiedOn: new Date().toISOString(), version: '1.0', html: articleHtml(a.problem, a.solution) });
    await this.linkArticle(ticketId, id, 3);
  }

  private times: TimeEntry[] = [{ id: 'z1', ticket: ref('k1', 'Kühlanlage meldet Hochdruckstörung'), start: ago(4), end: ago(3.5), minutes: 30, note: 'Fehlerspeicher ausgelesen', by: ME.name }];
  async running() { return copy(this.times.find((x) => !x.end) ?? null); }
  async timeEntries(id: string) { return copy(this.times.filter((x) => x.ticket?.id === id)); }
  async clockIn(t: Pick<Ticket, 'id' | 'number'>) {
    if (this.times.some((x) => !x.end)) throw new Error('Du bist noch eingestempelt.');
    this.times.unshift({ id: uid(), ticket: ref(t.id, this.t(t.id).title), start: new Date().toISOString(), minutes: 0, by: ME.name });
  }
  async clockOut(e: TimeEntry, end: string, note?: string) { Object.assign(this.times.find((x) => x.id === e.id)!, { end, minutes: minutesBetween(e.start, end), note }); }
  async discardTime(e: TimeEntry) { this.times = this.times.filter((x) => x.id !== e.id); }

  async timeline(id: string) { return copy(this.lines[id] ?? []); }
  async addActivity(id: string, a: NewActivity) {
    (this.lines[id] ??= []).unshift({
      id: uid(), type: a.kind, typeLabel: { note: 'Notiz', phonecall: 'Telefonanruf', task: 'Aufgabe' }[a.kind], title: a.title, text: a.text, due: a.due,
      date: new Date().toISOString(), by: ME.name, state: a.kind === 'task' ? 'offen' : 'erledigt',
    });
  }
  async completeActivity(i: TimelineItem) { for (const l of Object.values(this.lines)) { const x = l.find((y) => y.id === i.id); if (x) x.state = 'erledigt'; } }

  private find(l: Ref[], q: string) { return l.filter((x) => x.name.toLowerCase().includes(q.toLowerCase())); }
  async searchAssignees(q: string) { return this.find(USERS, q); }
  async searchCustomers(q: string) { return this.find([...ACCOUNTS, ...CONTACTS], q); }
  async searchAccounts(q: string) { return this.find(ACCOUNTS, q); }
  async searchContacts(q: string) { return this.find(CONTACTS, q); }
  async accountOf(c?: Ref) { return c?.type === 'contact' ? ACCOUNTS[CONTACTS.findIndex((x) => x.id === c.id)] : c; }

  async assets(accountId: string | undefined, q: string) {
    return copy(this.assetList.filter((a) => (!accountId || a.account?.id === accountId) && a.name.toLowerCase().includes(q.toLowerCase())));
  }
  async relatedAssets(id: string) { return id === 'k1' ? [ref('as2', 'Kühlzelle 4')] : []; }
  async asset(id: string) { return copy(this.assetList.find((a) => a.id === id)!); }
  async assetHistory(id: string): Promise<AssetHistory> {
    return {
      tickets: this.list.filter((t) => t.asset?.id === id).map((t) => ({ id: t.id, number: t.number, title: t.title, date: t.createdOn, status: STATUS[t.status] })),
      workOrders: copy(this.wos.filter((w) => w.asset?.id === id)),
    };
  }

  async workOrderOptions() {
    return {
      types: [ref('wt1', 'Reparatur'), ref('wt2', 'Wartung'), ref('wt3', 'Installation')],
      incidentTypes: [{ ...ref('it1', 'Störung Kälteanlage'), duration: 120 }, { ...ref('it2', 'Jährliche Wartung'), duration: 180 }],
      priorities: [ref('p1', 'Hoch'), ref('p2', 'Normal')],
      priceLists: [ref('pl1', 'Standardpreisliste')],
    };
  }
  async workOrders(id: string) { return copy(this.wos.filter((w) => w.ticket?.id === id)); }
  async openWorkOrders() { return copy(this.wos); }
  async linkWorkOrder(id: string, ticketId: string) { this.wos.find((w) => w.id === id)!.ticket = ref(ticketId, this.t(ticketId).title); }
  async createWorkOrder(n: NewWorkOrder) {
    // Damit sich die Fehleranzeige ohne Umgebung prüfen lässt
    if (n.summary === 'Fehler') throw new Error('Der Umsatzsteuercode ist erforderlich.');
    const number = `00${874 + this.wos.length}`;
    const w = { id: uid(), number, summary: n.summary, systemStatus: 690970000, statusName: 'Nicht geplant', type: n.type.name, account: n.account, asset: n.asset, createdOn: new Date().toISOString(), windowStart: n.windowStart, windowEnd: n.windowEnd, ticket: ref(n.ticketId, this.t(n.ticketId).title) };
    this.wos.unshift(w);
    this.reqs.unshift({ id: uid(), name: number, duration: n.duration, workOrder: ref(w.id, number), account: n.account.name, accountId: n.account.id, ...SITES[n.account.id], priority: n.priority?.name, ticketId: n.ticketId, createdOn: w.createdOn, from: n.windowStart, to: n.windowEnd });
    return copy(w);
  }

  async resources() { return this.res; }
  async bookingStatuses(): Promise<BookingStatus[]> { return Object.entries(PHASE_LABEL).map(([k, name], i) => ({ id: `p${i}`, name, phase: Number(k) })); }
  async bookings(f: string, t: string) { return copy(this.books.filter((b) => b.start < t && b.end > f && b.phase !== PHASE.canceled)); }
  async bookingDate(id: string) { return this.books.find((b) => b.workOrder?.id === id)?.start; }
  async requirements() { return copy(this.reqs); }
  private groups: Membership[] = [{ id: 'g0', teamId: 'c9', teamName: 'Servicefahrzeug 1', crew: false, person: { id: 't4', name: 'Servicefahrzeug 1' }, leader: false, start: at(-30, 0), end: at(300, 0) }];
  private crews: string[] = [];
  async memberships(f: string, t: string) { return copy(this.groups.filter((g) => g.start < t && g.end > f)); }
  async saveTeam(parts: TeamPart[], current?: DayTeam) {
    const others = this.groups.filter((g) => !current?.members.some((m) => m.id === g.id));
    const hits = (p: TeamPart) => others.filter((g) => g.start < p.end.toISOString() && g.end > p.start.toISOString());
    const nameOf = (id: string) => this.res.find((r) => r.id === id)?.name ?? '–';
    for (const p of parts) for (const m of p.members) if (hits(p).some((g) => g.person.id === m.id)) throw new Error(`Die Ressource „${nameOf(m.id)}“ ist zu der Zeit bereits einer Gruppe zugewiesen.`);
    let teamName = current?.name;
    if (!teamName && parts.length) {
      const prefix = teamPrefix(parts[0]), own = this.crews.filter((c) => c.startsWith(prefix));
      teamName = own.find((c) => !hits(parts[0]).some((g) => g.teamName === c));
      if (!teamName) this.crews.push(teamName = nextTeamName(prefix, own));
    }
    this.groups = [...others, ...parts.flatMap((p) => p.members.map((m) => ({ id: uid(), teamId: `team-${teamName}`, teamName: teamName!, crew: true, person: { id: m.id, name: nameOf(m.id) }, leader: m.leader, start: p.start.toISOString(), end: p.end.toISOString() })))];
  }
  async book(r: Requirement, who: string | DayTeam, start: Date, end: Date, travel?: number) {
    const { account, accountId, city, address, lat, lon, ticketId } = r;
    this.reqs = this.reqs.filter((x) => x.id !== r.id);
    const people = typeof who === 'string' ? [{ id: uid(), resourceId: who, name: '', phase: PHASE.scheduled as number }] : who.members.map((m) => ({ id: uid(), resourceId: m.person.id, name: m.person.name, phase: PHASE.scheduled as number }));
    for (const p of people) this.books.push({ id: p.id, name: r.name, travel, resourceId: p.resourceId, start: start.toISOString(), end: end.toISOString(), statusId: 'p0', statusName: 'Geplant', phase: PHASE.scheduled, workOrder: r.workOrder, account, accountId, city, address, lat, lon, ticketId, mates: people.length > 1 ? people.filter((x) => x !== p) : undefined });
    const w = this.wos.find((x) => x.id === r.workOrder.id); if (w) Object.assign(w, { systemStatus: 690970001, statusName: 'Geplant' });
    return people[0].id;
  }
  private sameTeam(b: Booking) { const ids = [b.id, ...(b.mates ?? []).map((m) => m.id)]; return this.books.filter((x) => ids.includes(x.id)); }
  async moveBooking(b: Booking, resourceId: string, start: Date, end: Date, travel = b.travel) {
    checkTeamMove(b, resourceId);
    for (const x of this.sameTeam(b)) Object.assign(x, { ...(!b.mates && { resourceId }), travel, start: start.toISOString(), end: end.toISOString() });
  }
  async setBookingStatus(b: Booking, statusId: string) {
    const s = (await this.bookingStatuses()).find((x) => x.id === statusId)!;
    for (const x of this.sameTeam(b)) Object.assign(x, { statusId, statusName: s.name, phase: s.phase, mates: x.mates?.map((m) => ({ ...m, phase: s.phase })) });
    if (s.phase === PHASE.canceled && b.workOrder) this.reqs.unshift({ id: uid(), name: b.name, duration: (Date.parse(b.end) - Date.parse(b.start)) / 60000 - (b.travel ?? 0), workOrder: b.workOrder, account: b.account, accountId: b.accountId, city: b.city, address: b.address, lat: b.lat, lon: b.lon, createdOn: new Date().toISOString() });
  }
  async absences(f: string, t: string) { return copy(this.off.filter((o) => o.start < t && o.end > f)); }

  async mapKey(): Promise<string | undefined> { return import.meta.env.VITE_AZURE_MAPS_KEY?.trim() || undefined; }
  async tours(f: string, t: string) { return copy(this.tourList.filter((x) => x.date >= f && x.date <= t).map((x) => ({ ...x, stopCount: x.stops.length }))); }
  async tour(id: string) { const t = this.tourList.find((x) => x.id === id); if (!t) throw new Error('Tour nicht gefunden'); return copy(t); }
  async saveTour(t: Tour) {
    const saved: Tour = copy({ ...t, id: t.id ?? uid(), stops: t.stops.map((x) => ({ ...x, id: x.id ?? uid() })) });
    this.tourList = [...this.tourList.filter((x) => x.id !== saved.id), saved];
    return copy(saved);
  }
  async linkStop(stopId: string, bookingId: string) { for (const t of this.tourList) for (const x of t.stops) if (x.id === stopId) x.bookingId = bookingId; }
  async deleteTour(id: string) { this.tourList = this.tourList.filter((x) => x.id !== id); }
}
