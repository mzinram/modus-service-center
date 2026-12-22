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
  from?: string;
  to?: string;
  attachments: number;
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
  createdOn: string;
  modifiedOn: string;
}

export type TicketPatch = Partial<
  Pick<Ticket, 'title' | 'description' | 'priority' | 'type' | 'origin' | 'status' | 'serialNumber' | 'wishFrom' | 'wishTo'>
> & {
  contact?: Ref | null;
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

export type ActivityKind = 'note' | 'phonecall' | 'task';
export interface TimelineItem {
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
  summary?: string;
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

export interface WorkOrderOptions { types: (Ref & { priceList?: Ref })[]; incidentTypes: (Ref & { duration?: number })[]; priorities: Ref[]; priceLists: Ref[] }

export interface NewWorkOrder {
  ticketId: string;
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

export interface Requirement {
  id: string;
  name: string;
  duration: number;
  from?: string;
  to?: string;
  workOrder: Ref;
  account?: string;
  city?: string;
  priority?: string;
  ticketId?: string;
  createdOn: string;
}

export interface Resource { id: string; name: string; kind?: string; color: string }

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
  travel?: number;
  account?: string;
  city?: string;
}
export interface BookingStatus { id: string; name: string; phase: number }

export interface Me { id: string; name: string }
