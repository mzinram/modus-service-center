export type Ref = { id: string; name: string; type?: string };

export type InboxKind = 'email' | 'case' | 'conversation';

export interface InboxItem {
  id: string;
  kind: InboxKind;
  title: string;
  from?: string;
  /** Kunde (Firma oder Kontakt), falls Dataverse den Absender zuordnen konnte */
  customer?: Ref;
  preview?: string;
  date: string;
  channel?: string;
  status?: string;
  /** verknüpftes Ticket */
  ticket?: Ref;
  owner?: string;
}

export interface EmailDetail {
  html: string;
  subject: string;
  from?: string;
  to?: string;
  cc?: string;
  bcc?: string;
  incoming: boolean;
  /** Sendezeit, ersatzweise der Zeitpunkt der Erfassung */
  date: string;
  status?: string;
  attachments: number;
  files: string[];
}

export interface Ticket {
  id: string;
  number: string;
  title: string;
  description?: string;
  customer?: Ref;
  contact?: Ref;
  owner?: Ref;
  priority: number;
  type?: number;
  origin?: number;
  /** 0 aktiv, 1 behoben, 2 storniert */
  state: number;
  status: number;
  subject?: Ref;
  product?: Ref;
  serialNumber?: string;
  asset?: Ref;
  workOrderType?: Ref;
  incidentType?: Ref;
  wishFrom?: string;
  wishTo?: string;
  responseBy?: string;
  resolveBy?: string;
  escalated: boolean;
  /** Erste Antwort an den Kunden ist erfolgt */
  firstResponse?: boolean;
  sla?: Ref;
  createdOn: string;
  modifiedOn: string;
}

/** Messung einer SLA am Ticket (slakpiinstance) */
export interface Sla { id: string; kind: 'response' | 'resolve' | 'other'; name: string; status: number; start?: string; warn?: string; due?: string; done?: string }

export type TicketPatch = Partial<
  Pick<Ticket, 'title' | 'description' | 'priority' | 'type' | 'origin' | 'status' | 'serialNumber' | 'wishFrom' | 'wishTo'>
> & {
  contact?: Ref | null;
  asset?: Ref | null;
  customer?: Ref;
  workOrderType?: Ref | null;
  incidentType?: Ref | null;
};

export type TicketScope = 'mine' | 'active' | 'teams' | 'closed';

export interface NewTicket {
  title: string;
  description?: string;
  customer: Ref;
  contact?: Ref;
  asset?: Ref;
  priority: number;
  origin: number;
  source?: { kind: InboxKind; id: string };
}

export interface ProcessStage { id: string; name: string; /** Phase liegt auf dem Arbeitsauftrag statt auf dem Ticket */ onWorkOrder?: boolean }
export interface TicketProcess {
  instanceId: string;
  source: string;
  name: string;
  stages: ProcessStage[];
  activeStageId: string;
  finished: boolean;
}

export interface CheckItem { id: string; no: number; name: string; required: boolean; done: boolean; comment?: string }
/** Checkliste einer Prozessphase; ohne `id` ist sie noch eine Vorlage */
export interface Checklist { id?: string; stageId: string; items: CheckItem[] }

export type ActivityKind = 'note' | 'phonecall' | 'task';
export interface TimelineItem {
  /** nur bei E-Mails */
  mail?: { incoming: boolean; from?: string; to?: string; attachments: number };
  id: string;
  type: string;
  typeLabel: string;
  title: string;
  text?: string;
  date: string;
  due?: string;
  by?: string;
  state: 'offen' | 'erledigt' | 'abgebrochen';
  fileName?: string;
}
/** Wissensartikel (knowledgearticle), immer in der neuesten Fassung */
export interface Article { id: string; title: string; summary?: string; published: boolean; stateName: string; internal: boolean; modifiedOn: string }
export interface ArticleDetail extends Article { html: string; number?: string; version?: string }
/** Verknüpfung mit dem Ticket; Verwendung siehe USAGE */
export interface LinkedArticle { id: string; usage: number; article: Article }
export interface NewArticle { title: string; problem: string; solution: string; keywords: string; internal: boolean; /** gleich zur Prüfung geben */ review: boolean }
/** Gestempelte Zeit; ohne `end` läuft sie noch */
export interface TimeEntry { id: string; ticket?: Ref; start: string; end?: string; minutes: number; note?: string; by?: string }
export interface NewActivity { kind: ActivityKind; title: string; text?: string; due?: string }

export interface Asset {
  id: string;
  name: string;
  account?: Ref;
  product?: string;
  category?: string;
  parent?: Ref;
  location?: string;
  serial?: string;
  state: number;
}
export interface AssetHistory { tickets: { id: string; number: string; title: string; date: string; status: string }[]; workOrders: WorkOrder[] }

export interface WorkOrder {
  id: string;
  number: string;
  /** erste Zeile Bezeichnung, danach Beschreibung */
  summary?: string;
  /** Vorfalltyp */
  incident?: string;
  systemStatus: number;
  statusName: string;
  type?: string;
  account?: Ref;
  asset?: Ref;
  ticket?: Ref;
  createdOn: string;
  windowStart?: string;
  windowEnd?: string;
}

/** `group`: bringt eine Vorlage mit mehreren Bedarfen mit und passt nicht zu einer Projekttätigkeit, die genau einen hat */
export interface IncidentType extends Ref { duration?: number; group?: boolean }
export interface WorkOrderOptions { types: (Ref & { priceList?: Ref })[]; incidentTypes: IncidentType[]; priorities: Ref[]; priceLists: Ref[] }

export interface NewWorkOrder {
  /** Ticket oder Projekt, zu dem der Auftrag gehört */
  ticketId?: string;
  projectId?: string;
  account: Ref;
  contact?: Ref;
  type: Ref;
  priceList?: Ref;
  incidentType?: Ref;
  priority?: Ref;
  asset?: Ref;
  summary: string;
  instructions?: string;
  duration: number;
  windowStart?: string;
  windowEnd?: string;
}

/** Serviceaktivität (serviceappointment) zu einem Ticket */
export interface ServiceActivity {
  id: string; title: string; text?: string; service?: Ref; place?: string; status: number; statusName: string; duration: number; createdOn: string;
  /** Termin laut Buchungen; ohne ihn ist die Aktivität noch einzuplanen */
  start?: string; end?: string; people: string[];
}
export interface ServiceType extends Ref { duration?: number }
export interface NewServiceActivity { /** genau eines von beiden: Ticket oder Projekt */ ticketId?: string; projectId?: string; service: Ref; title: string; text?: string; duration: number; windowStart?: string; windowEnd?: string; /** Kunde des Tickets oder Projekts */ customer?: Ref; /** Firma, bei der gearbeitet wird; ohne sie ist die Aktivität ortsunabhängig */ site?: Ref; asset?: Ref }

/** Offener Bedarf: was noch einzuplanen ist */
export interface Requirement {
  id: string;
  name: string;
  duration: number;
  from?: string;
  to?: string;
  /** genau eines von beiden: Arbeitsauftrag oder Serviceaktivität */
  workOrder?: Ref;
  service?: Ref;
  /** Bezeichnung des Arbeitsauftrags, `name` ist die Nummer */
  title?: string;
  account?: string;
  accountId?: string;
  city?: string;
  address?: string;
  lat?: number;
  lon?: number;
  priority?: string;
  ticketId?: string;
  project?: InProject;
  createdOn: string;
}

export interface Place { lat: number; lon: number; label: string }
export interface Resource { id: string; name: string; kind?: string; color: string; person?: boolean; /** Person, die nicht im eigenen Haus arbeitet (Ressource vom Typ Kontakt oder Firma) */ external?: boolean; /** Startort laut Ressource: eigene Adresse oder Standort der Organisationseinheit */ home?: Place }
/** Zuordnung zu einem Team (Crew) von Field Service mit Zeitraum */
export interface Membership { id: string; teamId: string; teamName: string; /** falsch bei Pools und deaktivierten Teams */ crew: boolean; person: Ref; leader: boolean; start: string; end: string }
export interface TeamMember { id: string; leader: boolean }
/** Team, wie es an einem Tag besetzt ist */
export interface DayTeam { id: string; name: string; /** Leitung zuerst */ members: Membership[]; /** Zeitraum mit genau dieser Besetzung */ start: string; end: string; /** Die Mitglieder haben verschiedene Zeiträume, das Team wird deshalb in Field Service gepflegt */ fixed: boolean }
/** Abschnitt eines Teams mit gleicher Besetzung, genau ein Mitglied leitet */
export interface TeamPart { start: Date; end: Date; members: TeamMember[] }
export interface Absence { id: string; resourceId: string; name: string; start: string; end: string }

export interface Booking {
  id: string;
  name: string;
  resourceId: string;
  start: string;
  end: string;
  statusId?: string;
  statusName?: string;
  /** Field-Service-Status 690970000 … 690970005 */
  phase: number;
  workOrder?: Ref;
  service?: Ref;
  /** Buchungen der übrigen Teammitglieder für denselben Einsatz. Zeit und Status gelten immer für alle. */
  mates?: { id: string; resourceId: string; name: string; phase: number }[];
  /** Fahrzeit in Minuten; sie liegt am Anfang der Buchung */
  travel?: number;
  /** Bezeichnung des Arbeitsauftrags, `name` ist die Nummer */
  title?: string;
  account?: string;
  accountId?: string;
  city?: string;
  address?: string;
  lat?: number;
  lon?: number;
  ticketId?: string;
  project?: InProject;
}
/** Servicetour: Tabellen modus_tour und modus_tourstopp, gemeinsam mit der Besuchsbericht-App */
export interface TourHead {
  id?: string;
  name: string;
  /** JJJJ-MM-TT */
  date: string;
  status: number;
  resource?: Ref;
  km?: number;
  minutes?: number;
  stopCount?: number;
}
export interface TourStop {
  id?: string;
  name: string;
  accountId?: string;
  workOrder?: Ref;
  bookingId?: string;
  address?: string;
  lat?: number;
  lon?: number;
  legMinutes?: number;
  legKm?: number;
  arrival?: string;
  stay?: number;
  /** nur gelesen: Offen, Besucht, Übersprungen */
  status?: number;
}
export interface Tour extends TourHead { start?: Place; optimized: boolean; url?: string; stops: TourStop[] }

export interface BookingStatus { id: string; name: string; phase: number; /** Status der Serviceaktivität; fehlt bei Status für Arbeitsaufträge */ service?: number }

export interface Me { id: string; name: string }

/** Projekt hinter einem Arbeitsauftrag oder einer Serviceaktivität, `task` ist die Bezeichnung der Tätigkeit */
export interface InProject { id: string; task: string }
export interface Project {
  id: string;
  number: string;
  name: string;
  account?: Ref;
  lead?: Ref;
  /** Neue Tätigkeiten übernehmen sie */
  asset?: Ref;
  /** JJJJ-MM-TT, beide Tage eingeschlossen */
  start?: string;
  end?: string;
  /** bleibt für ein Projekt immer gleich */
  color: string;
}
export interface ProjectInput { name: string; account?: Ref; lead?: Ref; asset?: Ref; start: string; end: string }
/** Termin einer Tätigkeit im Projekt */
export interface TaskBooking { id: string; resourceId: string; resource: string; start: string; end: string; travel?: number; phase: number }
/** Tätigkeit eines Projekts: ein Arbeitsauftrag oder eine Serviceaktivität */
export interface ProjectTask {
  id: string;
  projectId: string;
  title: string;
  number?: string;
  statusName: string;
  /** erledigt, es ist nichts mehr einzuplanen */
  done: boolean;
  /** geschätzter Aufwand in Minuten über alle Personen */
  effort: number;
  asset?: Ref;
  /** nur bei Arbeitsaufträgen, mit Anlage immer gesetzt */
  incidentType?: Ref;
  from?: string;
  to?: string;
  /** Bedarf für weitere Termine, `duration` ist der gesamte Aufwand */
  requirement: Requirement;
  bookings: TaskBooking[];
  /** Vorgänger, die zuerst beendet sein müssen; fehlt, wenn sie sich nicht laden ließen */
  after?: TaskLink[];
}
/** Abhängigkeit „Ende-Anfang“, `id` ist der Datensatz, `taskId` der Vorgänger */
export interface TaskLink { id: string; taskId: string }
/** Neue Zeiten einer Tätigkeit */
export interface TaskMove { task: ProjectTask; /** Arbeitstage, negativ heißt früher */ days: number; moves: { booking: TaskBooking; start: Date; end: Date }[]; window?: { from: Date; to: Date } }
/** Ein Termin einer Serie */
export interface SeriesSlot { resourceId: string; start: Date; end: Date }

/** Was gelöscht werden soll */
export interface DeleteTarget { kind: 'project' | 'order' | 'service'; id: string; name: string }
/** Was dabei verschwindet. `kept` sind Arbeitsaufträge, die Dynamics nicht löschen lässt. */
export interface Deletion { orders: number; services: number; bookings: number; /** davon begonnen oder erledigt */ started: number; links: number; kept: { name: string; reason: string }[]; steps: number }
