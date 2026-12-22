import type { Agent, AgentContext } from './types';

/**
 * Hier wird der Copilot-Studio-Agent angeschlossen: eine Klasse mit `start()` und `ask()` schreiben, die das SDK aufruft, und sie zurückgeben.
 * Solange keiner angeschlossen ist, sagt das Fenster im Ticket das offen. Beispielantworten gibt es nur lokal.
 */
export async function loadAgent(demo: boolean): Promise<Agent | null> {
  return demo ? (await import('./demo')).demoAgent : null;
}

/** Frage und Kontext als eine Nachricht, für Agenten, die nur Text entgegennehmen */
export const toMessage = (question: string, c: AgentContext) => JSON.stringify({ question, context: { record: c.record, ...c.facts } });
