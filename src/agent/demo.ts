import { toMessage } from './index';
import type { Agent } from './types';

/** Nur für die lokale Entwicklung: antwortet aus dem übergebenen Kontext, ohne KI */
export const demoAgent: Agent = {
  name: 'Beispiel-Agent',
  start: () => {
    let turn = 0;
    return {
      async ask(question, context, { signal, onText }) {
        const f = context.facts as { ticket: { titel: string; status: string }; verlauf: unknown[] };
        const text = /fehler/i.test(question) ? '' : `Beispielantwort ${++turn} zu ${context.label}: „${f.ticket.titel}“ steht auf „${f.ticket.status}“ und hat ${f.verlauf.length} Einträge im Verlauf. Übergeben wurden ${toMessage(question, context).length} Zeichen.`;
        if (!text) throw new Error('Der Agent hat nicht geantwortet.');
        for (let i = 20; i < text.length; i += 20) { await new Promise((r) => setTimeout(r, 25)); signal.throwIfAborted(); onText(text.slice(0, i)); }
        return { text, suggestions: ['Was ist der nächste Schritt?'] };
      },
    };
  },
};
