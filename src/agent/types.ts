/** Was der Agent über die Stelle weiß, an der der Benutzer gerade arbeitet */
export interface AgentContext {
  /** Kurzname für die Anzeige, z. B. die Ticketnummer */
  label: string;
  /** Datensatz in Dataverse, damit der Agent bei Bedarf selbst nachlesen kann */
  record: { table: string; id: string };
  /** Inhaltliche Angaben, gegliedert nach Thema */
  facts: Record<string, unknown>;
}
export interface AgentReply { text: string; /** Vorschläge für die nächste Frage */ suggestions?: string[] }
/** Ein Gespräch; der Agent merkt sich darin den Verlauf */
export interface AgentConversation {
  /** `onText` liefert den bisherigen Text, falls der Agent seine Antwort schrittweise schickt */
  ask(question: string, context: AgentContext, opts: { signal: AbortSignal; onText: (text: string) => void }): Promise<AgentReply>;
}
/** Schnittstelle zum KI-Agenten. Die Oberfläche kennt nur sie, nicht das SDK dahinter. */
export interface Agent {
  name: string;
  start(): AgentConversation;
  /** Fehlt, wenn der Agent keine eigene Anmeldung braucht. `run` öffnet ein Fenster und muss direkt aus einem Klick kommen. */
  signIn?: { needed(): Promise<boolean>; run(): Promise<void> };
}
/** Die Anmeldung fehlt oder ist abgelaufen */
export class SignInNeeded extends Error {
  constructor() { super('Die Anmeldung beim Agenten ist abgelaufen. Bitte melde dich neu an.'); }
}
