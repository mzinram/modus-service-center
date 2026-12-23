import type { FieldName } from './components/ticket-patch';

/** Beschriftungen und Optionswerte, abgeglichen mit den Metadaten von MODUS Presales. */
export const APP_NAME = 'Service Center';

export const PRIORITY: Record<number, string> = { 1: 'Hoch', 2: 'Normal', 3: 'Niedrig' };
export const CASE_TYPE: Record<number, string> = { 1: 'Frage', 2: 'Problem', 3: 'Anforderung' };
export const ORIGIN: Record<number, string> = {
  1: 'Telefon', 2: 'E-Mail', 3: 'Internet', 2483: 'Facebook', 3986: 'Twitter', 700610000: 'IoT', 534020001: 'Vertrag',
};
export const ACTIVE_STATUS: Record<number, string> = { 1: 'In Bearbeitung', 2: 'Zurückgestellt', 3: 'Warten auf Details', 4: 'Recherchieren' };
/** Was die offenen Status bedeuten, für die Auswahl beim Statuswechsel */
export const STATUS_HINT: Record<number, string> = { 1: 'Das Ticket wird gerade bearbeitet.', 2: 'Das Ticket ruht vorerst.', 3: 'Es fehlen noch Angaben, zum Beispiel vom Kunden.', 4: 'Die Ursache wird noch gesucht.' };
export const STATUS: Record<number, string> = {
  ...ACTIVE_STATUS, 5: 'Problem behoben', 6: 'Storniert', 1000: 'Bereitgestellte Informationen', 2000: 'Zusammengeführt',
};
export const RESOLVE_STATUS: Record<number, string> = { 5: 'Problem behoben', 1000: 'Bereitgestellte Informationen' };

/** Systemstatus des Arbeitsauftrags; MODUS Presales hat zusätzlich eigene Werte, z. B. „Warten“ (279870001) */
export const WO = { unscheduled: 690970000, scheduled: 690970001, completed: 690970003, posted: 690970004, canceled: 690970005 } as const;
export const PHASE = { scheduled: 690970000, traveling: 690970001, onBreak: 690970002, inProgress: 690970003, completed: 690970004, canceled: 690970005 } as const;
export const PHASE_LABEL: Record<number, string> = {
  690970000: 'Geplant', 690970001: 'Anfahrt', 690970002: 'Pause', 690970003: 'In Arbeit', 690970004: 'Abgeschlossen', 690970005: 'Storniert',
};

/**
 * Status der Serviceaktivität (statuscode) mit zugehörigem statecode und der Phase, die ihm auf der Tafel entspricht.
 * Buchungsstatus für Serviceaktivitäten tragen dieselben Werte in msdyn_serviceappointmentstatus.
 */
export const SERVICE_STATUS: Record<number, { state: number; phase: number }> = {
  1: { state: 0, phase: PHASE.scheduled }, 2: { state: 0, phase: PHASE.scheduled }, 3: { state: 3, phase: PHASE.scheduled }, 4: { state: 3, phase: PHASE.scheduled },
  6: { state: 3, phase: PHASE.inProgress }, 7: { state: 3, phase: PHASE.inProgress }, 8: { state: 1, phase: PHASE.completed }, 9: { state: 2, phase: PHASE.canceled }, 10: { state: 2, phase: PHASE.canceled },
};
export const SERVICE = { requested: 1, reserved: 4, running: 6, canceled: 9 } as const;
/** msdyn_worklocation am Bedarf: vor Ort beim Kunden oder ortsunabhängig */
export const WORK_PLACE = { onSite: 690970000, anywhere: 690970002 } as const;
/** Abgesagter Bedarf (msdyn_requirementstatus.msdyn_status) */
export const REQUIREMENT_CANCELED = 690970002;

/** Sichtbarer Arbeitstag der Plantafel und Raster beim Ziehen */
export const BOARD = { startHour: 6, endHour: 20, workStart: 8, workEnd: 17, snapMinutes: 15, defaultDuration: 60 };

/** Optionswerte der Tour-Tabellen */
export const TOUR_SERVICE = 425670001;
export const TOUR_STATUS: Record<number, string> = { 425670000: 'Geplant', 425670001: 'Unterwegs', 425670002: 'Abgeschlossen', 425670003: 'Abgebrochen' };
export const TOUR_PLANNED = 425670000;
export const STOP_STATUS: Record<number, string> = { 425670000: 'Offen', 425670001: 'Besucht', 425670002: 'Übersprungen' };
export const STOP_OPEN = 425670000;
/** Von der App gebildete Teams sind Ressourcen vom Typ „Team“ (Crew) mit diesem Namen und einer Nummer. Die Mitglieder gelten nur für einen Zeitraum. */
export const TEAM_NAMES = { day: 'Tagesteam', longer: 'Wochenteam' } as const;
export const CREW = { type: 6, leader: 192350000, member: 192350001, leaderStrategy: 192350001 } as const;
/** Umgebungsvariable mit dem Azure-Maps-Schlüssel, gemeinsam mit der Besuchsbericht-App */
export const MAP_KEY_VARIABLE = 'modus_AzureMapsKey';

export interface ProcessConfig { set: string; incident: string; name: string; processId: string; stages: { id: string; name: string; onWorkOrder?: boolean }[] }
/**
 * Geschäftsprozessflüsse auf der Anfrage in MODUS Presales. Die Reihenfolge der Phasen steht nur in der
 * Prozessdefinition (workflow.clientdata), deshalb ist sie hier hinterlegt. Der erste Eintrag ist der Standard.
 */
export const PROCESSES: ProcessConfig[] = [
  {
    set: 'phonetocaseprocesses', incident: 'incidentid', name: 'Telefon-zu-Anfrage-Prozess', processId: '0ffbcde4-61c1-4355-aa89-aa1d7b2b8792',
    stages: [
      { id: '15322a8f-67b8-47fb-8763-13a28686c29d', name: 'Identifizieren' },
      { id: '92a6721b-d465-4d36-aef7-e8822d7a5a6a', name: 'Recherchieren' },
      { id: '356ecd08-43c3-4585-ae94-6053984bc0a9', name: 'Abschließen' },
    ],
  },
  {
    set: 'msdyn_bpf_989e9b1857e24af18787d5143b67523bs', incident: 'bpf_incidentid', name: 'Anfrage-an-Arbeitsauftrag-Prozess', processId: '989e9b18-57e2-4af1-8787-d5143b67523b',
    stages: [
      { id: 'c02b68da-ca4d-4d12-8da9-7de4684b8e13', name: 'Identifizieren' },
      { id: '2d827664-559a-4937-beb1-52b3f836b967', name: 'Recherchieren' },
      { id: '33b294ec-e49c-46d6-a08c-976adda6b692', name: 'Abschließen' },
      { id: 'f38f738a-a7a5-4acd-8907-e05739d5e38c', name: 'Arbeitsauftrag', onWorkOrder: true },
      { id: 'f3e0cd24-0346-466c-984d-7b40c8483c7e', name: 'Einplanen', onWorkOrder: true },
      { id: '01ed2fa2-cc32-4eef-8c97-1a9d4a3be5fb', name: 'Auftrag schließen', onWorkOrder: true },
    ],
  },
];

interface PhaseConfig { fields: FieldName[]; /** Prüfpunkt und ob er Pflicht ist */ checks: [string, boolean][]; action?: 'order' | 'resolve' }
/** Felder und Checklisten-Vorlage je Prozessphase. Der Schlüssel ist der Name der Phase. */
export const PHASES: Record<string, PhaseConfig> = {
  Identifizieren: {
    fields: ['title', 'customer', 'contact', 'priority', 'type', 'serialNumber', 'origin'],
    checks: [['Kunde und Ansprechpartner geprüft', true], ['Problem verständlich beschrieben', true], ['Priorität festgelegt', true], ['Betroffene Kundenanlage angeheftet', false], ['Auf doppelte Tickets geprüft', false]],
  },
  Recherchieren: {
    fields: ['incidentType', 'workOrderType', 'wishFrom', 'wishTo'], action: 'order',
    checks: [['Ursache eingegrenzt', true], ['Entschieden, ob ein Einsatz vor Ort nötig ist', true], ['Kunde über den Stand informiert', true], ['Historie der Anlage angesehen', false], ['Garantie oder Vertrag geprüft', false], ['Lösung aus der Ferne versucht', false]],
  },
  Abschließen: {
    fields: [], action: 'resolve',
    checks: [['Lösung dokumentiert', true], ['Kunde hat die Lösung bestätigt', true], ['Offene Aktivitäten erledigt', true], ['Arbeitsauftrag abgeschlossen', false], ['Daten der Kundenanlage aktualisiert', false]],
  },
  Arbeitsauftrag: {
    fields: ['workOrderType', 'incidentType', 'wishFrom', 'wishTo'], action: 'order',
    checks: [['Arbeitsauftrag erstellt und zugeordnet', true], ['Einsatzadresse geprüft', true], ['Anweisungen für die Technik ergänzt', false], ['Benötigte Teile geklärt', false]],
  },
  Einplanen: {
    fields: ['wishFrom', 'wishTo'],
    checks: [['Termin mit dem Kunden abgestimmt', true], ['Passende Ressource gebucht', true], ['Zugang vor Ort geklärt', false]],
  },
  'Auftrag schließen': {
    fields: [], action: 'resolve',
    checks: [['Einsatzbericht liegt vor', true], ['Zeiten und Material erfasst', true], ['Kunde informiert', true]],
  },
};
/** Optionswerte der Checklisten-Tabellen mc_cl und mc_cl_item */
export const CHECK = { open: 600000000, no: 600000003, allDone: 600000000, requiredDone: 600000001, notDone: 600000002, itemDone: 600000000, itemOpen: 600000001 } as const;
/** Typ „Arbeit“ am Zeiteintrag (msdyn_timeentry) */
export const TIME_TYPE_WORK = 192350000;
/** Verwendung eines Wissensartikels am Ticket (knowledgearticleincident) */
export const USAGE: Record<number, string> = { 1: 'Referenz', 2: 'Lösung', 3: 'Quelle' };

/**
 * Copilot-Studio-Agent im Ticket. Das sind öffentliche Kennungen, keine Geheimnisse.
 * `clientId` ist die Anwendungs-ID der Entra-App-Registrierung (Plattform „Single-Page-Anwendung“, delegierte
 * Berechtigung CopilotStudio.Copilots.Invoke). Solange sie leer ist, bleibt der Agent abgeschaltet.
 */
export const AGENT = {
  name: 'MODUS Service Agent',
  environmentId: '66b5f2af-c71f-e8df-a92c-7efc82da8e46',
  schemaName: 'cr8cf_modusserviceagent_jkhw3N',
  tenantId: 'a5de6c8e-a0cc-437c-84c8-df39d877a94b',
  clientId: 'f3d2184e-518c-4013-a728-0d2bf2e31b94',
};
