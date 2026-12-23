import type {
  Deletion, DeleteTarget,
  Article, ArticleDetail, LinkedArticle, NewArticle, Absence, Asset, AssetHistory, Booking, BookingStatus, CheckItem, Checklist, EmailDetail, InboxItem, InboxKind, Me, NewActivity, NewTicket, NewWorkOrder, ProcessStage, Ref,
  Requirement, Resource, Ticket, TicketPatch, TicketProcess, TicketScope, TimeEntry, TimelineItem, Tour, TourHead, WorkOrder, WorkOrderOptions, DayTeam, Membership, TeamPart, NewServiceActivity, ServiceActivity, ServiceType, Sla, Project, ProjectInput, ProjectTask, TaskMove, SeriesSlot,
} from '../types';

/** Die Oberfläche kennt nur dieses Interface; Dataverse und Beispieldaten setzen es um. */
export interface DataProvider {
  readonly demo: boolean;
  me(): Promise<Me>;

  inbox(kind: InboxKind): Promise<InboxItem[]>;
  email(id: string): Promise<EmailDetail>;
  linkToTicket(kind: InboxKind, id: string, ticketId: string): Promise<void>;

  tickets(scope: TicketScope, search: string): Promise<Ticket[]>;
  ticket(id: string): Promise<Ticket>;
  createTicket(t: NewTicket): Promise<string>;
  updateTicket(id: string, patch: TicketPatch): Promise<void>;
  /** Laufende und beendete SLA-Messungen, abgebrochene nicht */
  slas(ticketId: string): Promise<Sla[]>;
  markFirstResponse(ticketId: string): Promise<void>;
  assignTicket(id: string, to: Ref): Promise<void>;
  resolveTicket(id: string, resolution: string, status: number): Promise<void>;
  cancelTicket(id: string): Promise<void>;
  reopenTicket(id: string): Promise<void>;

  process(ticketId: string): Promise<TicketProcess | null>;
  startProcess(ticketId: string): Promise<void>;
  setStage(ticketId: string, p: TicketProcess, stageId: string): Promise<void>;
  finishProcess(p: TicketProcess): Promise<void>;

  /** Gespeicherte Checklisten des Tickets, je Prozessphase höchstens eine */
  checklists(ticketId: string): Promise<Checklist[]>;
  /** Legt die Checkliste einer Phase an. Gibt es sie schon, kommt die vorhandene zurück. */
  createChecklist(ticketId: string, stage: ProcessStage, items: CheckItem[]): Promise<Checklist>;
  /** `all` ist jeweils der neue Stand der ganzen Liste, aus dem sich ihr Gesamtstatus ergibt */
  saveCheckItem(listId: string, item: CheckItem, all: CheckItem[]): Promise<void>;
  addCheckItem(listId: string, item: CheckItem, all: CheckItem[]): Promise<void>;
  removeCheckItem(listId: string, item: CheckItem, all: CheckItem[]): Promise<void>;

  /** Veröffentlichte Wissensartikel zu einem Suchbegriff */
  searchArticles(q: string): Promise<Article[]>;
  /** Veröffentlichte Artikel, die zu den Wörtern eines Textes passen, beste zuerst */
  suggestArticles(text: string): Promise<Article[]>;
  article(id: string): Promise<ArticleDetail>;
  ticketArticles(ticketId: string): Promise<LinkedArticle[]>;
  linkArticle(ticketId: string, articleId: string, usage: number): Promise<void>;
  setArticleUsage(linkId: string, usage: number): Promise<void>;
  unlinkArticle(linkId: string): Promise<void>;
  /** Legt einen Entwurf an und verknüpft ihn als Quelle mit dem Ticket */
  createArticle(ticketId: string, a: NewArticle): Promise<void>;

  /** Meine laufende Stempelzeit, egal auf welchem Ticket */
  running(): Promise<TimeEntry | null>;
  timeEntries(ticketId: string): Promise<TimeEntry[]>;
  clockIn(ticket: Pick<Ticket, 'id' | 'number'>): Promise<void>;
  clockOut(entry: TimeEntry, end: string, note?: string): Promise<void>;
  /** Löscht eine versehentlich gestartete, noch laufende Zeit */
  discardTime(entry: TimeEntry): Promise<void>;

  timeline(ticketId: string): Promise<TimelineItem[]>;
  addActivity(ticketId: string, a: NewActivity): Promise<void>;
  completeActivity(item: TimelineItem): Promise<void>;

  searchAssignees(q: string): Promise<Ref[]>;
  searchCustomers(q: string): Promise<Ref[]>;
  searchAccounts(q: string): Promise<Ref[]>;
  searchContacts(q: string, accountId?: string): Promise<Ref[]>;
  /** Firma hinter einem Kunden (bei Kontakten die übergeordnete Firma) */
  accountOf(customer?: Ref): Promise<Ref | undefined>;

  assets(accountId: string | undefined, q: string): Promise<Asset[]>;
  /** weitere Anlagen aus der Standardbeziehung Ticket–Kundenanlage (nur lesend) */
  relatedAssets(ticketId: string): Promise<Ref[]>;
  asset(id: string): Promise<Asset>;
  assetHistory(id: string): Promise<AssetHistory>;

  workOrderOptions(): Promise<WorkOrderOptions>;
  workOrders(ticketId: string): Promise<WorkOrder[]>;
  /** alle noch nicht erledigten Arbeitsaufträge, auch ohne Ticket */
  openWorkOrders(): Promise<WorkOrder[]>;
  createWorkOrder(w: NewWorkOrder): Promise<WorkOrder>;
  linkWorkOrder(id: string, ticketId: string): Promise<void>;
  /** Bezeichnung und Beschreibung, so wie sie auch die Technik in MODUS Service sieht */
  setOrderText(id: string, title: string, text: string): Promise<void>;

  serviceTypes(): Promise<ServiceType[]>;
  serviceActivities(ticketId: string): Promise<ServiceActivity[]>;
  /** Legt Serviceaktivität und Bedarf an und liefert die ID der Serviceaktivität */
  createServiceActivity(a: NewServiceActivity): Promise<string>;
  /** Sagt eine noch nicht eingeplante Serviceaktivität ab */
  cancelServiceActivity(id: string): Promise<void>;

  /** Aktive Projekte */
  projects(): Promise<Project[]>;
  /** Legt ein Projekt an oder ändert es und liefert seine ID */
  saveProject(p: ProjectInput, id?: string): Promise<string>;
  /** Arbeitsaufträge und Serviceaktivitäten aller aktiven Projekte mit ihren Terminen, abgesagte nicht */
  projectTasks(): Promise<ProjectTask[]>;
  /** Setzt oder entfernt die Kundenanlage einer Tätigkeit, der Aufwand bleibt. Ein Arbeitsauftrag braucht dazu einen Vorfalltyp. */
  setTaskAsset(task: ProjectTask, asset: Ref | null, incidentType?: Ref): Promise<void>;
  /** `next` beginnt erst, wenn `prev` beendet ist */
  linkTasks(prev: ProjectTask, next: ProjectTask): Promise<void>;
  unlinkTasks(linkId: string): Promise<void>;
  /** Verschiebt Termine und Zeiträume. Scheitert ein Schritt, werden die übrigen zurückgesetzt. */
  moveTasks(moves: TaskMove[], onStep: (done: number) => void): Promise<void>;
  /** Bucht viele Termine zu einem Bedarf nacheinander und meldet nach jedem den Stand */
  bookSeries(r: Requirement, slots: SeriesSlot[], onStep: (done: number) => void): Promise<void>;

  /** Zeigt, was mit einem Projekt, Arbeitsauftrag oder einer Serviceaktivität verschwindet */
  deletion(t: DeleteTarget): Promise<Deletion>;
  /** Löscht endgültig, mit den Rechten des angemeldeten Benutzers */
  remove(t: DeleteTarget, onStep: (done: number) => void): Promise<void>;

  resources(): Promise<Resource[]>;
  bookingStatuses(): Promise<BookingStatus[]>;
  bookings(fromIso: string, toIso: string): Promise<Booking[]>;
  /** Beginn der letzten Buchung eines Arbeitsauftrags oder einer Serviceaktivität, um in der Plantafel dorthin zu springen */
  bookingDate(id: string): Promise<string | undefined>;
  /** Arbeitsaufträge und Serviceaktivitäten, die noch einen Termin brauchen */
  requirements(): Promise<Requirement[]>;
  /** Zuordnungen zu Teams und Pools, die den Zeitraum berühren */
  memberships(fromIso: string, toIso: string): Promise<Membership[]>;
  /** Bildet ein Team oder ersetzt mit `current` dessen Besetzung. Ohne Abschnitte wird es aufgelöst. Buchungen bleiben bei den Personen. */
  saveTeam(parts: TeamPart[], current?: DayTeam): Promise<void>;
  /** Bucht einen Bedarf und liefert die ID der (ersten) Buchung. Ein Team bekommt je Mitglied eine Buchung. `travel` ist die Fahrzeit in Minuten am Anfang der Buchung. */
  book(r: Requirement, who: string | DayTeam, start: Date, end: Date, travel?: number): Promise<string>;
  /** Verschiebt bei einem Team die Buchungen aller Mitglieder */
  moveBooking(b: Booking, resourceId: string, start: Date, end: Date, travel?: number): Promise<void>;
  /** Gilt bei einem Team für alle Mitglieder */
  setBookingStatus(b: Booking, statusId: string): Promise<void>;
  /** Storniert den Termin. Auftrag oder Serviceaktivität sind danach wieder einzuplanen. */
  unplan(b: Booking): Promise<void>;
  absences(fromIso: string, toIso: string): Promise<Absence[]>;

  /** Schlüssel für Karte und Fahrstrecke; ohne ihn zeigt die App OpenStreetMap und schätzt die Fahrzeiten */
  mapKey(): Promise<string | undefined>;
  /** Servicetouren von Tag bis Tag (JJJJ-MM-TT, beide eingeschlossen) */
  tours(fromDay: string, toDay: string): Promise<TourHead[]>;
  tour(id: string): Promise<Tour>;
  /** Legt die Tour an oder aktualisiert sie und liefert sie mit den IDs der Stopps zurück */
  saveTour(t: Tour): Promise<Tour>;
  linkStop(stopId: string, bookingId: string): Promise<void>;
  deleteTour(id: string): Promise<void>;
}
