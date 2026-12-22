import type {
  Asset, AssetHistory, Booking, BookingStatus, EmailDetail, InboxItem, InboxKind, Me, NewActivity, NewTicket, NewWorkOrder, Ref,
  Requirement, Resource, Ticket, TicketPatch, TicketProcess, TicketScope, TimelineItem, WorkOrder, WorkOrderOptions,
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
  assignTicket(id: string, to: Ref): Promise<void>;
  resolveTicket(id: string, resolution: string, status: number): Promise<void>;
  cancelTicket(id: string): Promise<void>;
  reopenTicket(id: string): Promise<void>;

  process(ticketId: string): Promise<TicketProcess | null>;
  startProcess(ticketId: string): Promise<void>;
  setStage(ticketId: string, p: TicketProcess, stageId: string): Promise<void>;
  finishProcess(p: TicketProcess): Promise<void>;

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
  setAsset(ticketId: string, asset: Ref | null): Promise<void>;

  workOrderOptions(): Promise<WorkOrderOptions>;
  workOrders(ticketId: string): Promise<WorkOrder[]>;
  /** alle noch nicht erledigten Arbeitsaufträge, auch ohne Ticket */
  openWorkOrders(): Promise<WorkOrder[]>;
  createWorkOrder(w: NewWorkOrder): Promise<WorkOrder>;

  resources(): Promise<Resource[]>;
  bookingStatuses(): Promise<BookingStatus[]>;
  bookings(fromIso: string, toIso: string): Promise<Booking[]>;
  /** Beginn der letzten Buchung eines Arbeitsauftrags, um in der Plantafel dorthin zu springen */
  bookingDate(workOrderId: string): Promise<string | undefined>;
  requirements(): Promise<Requirement[]>;
  book(r: Requirement, resourceId: string, start: Date, end: Date): Promise<void>;
  moveBooking(b: Booking, resourceId: string, start: Date, end: Date): Promise<void>;
  setBookingStatus(b: Booking, statusId: string): Promise<void>;
}
