import { Activity } from '@microsoft/agents-activity';
import { ConnectionSettings, CopilotStudioClient } from '@microsoft/agents-copilotstudio-client';
import { contextText } from './index';
import type { SignIn } from './sign-in';
import { listen } from './raw-stream';
import { SignInNeeded, type Agent } from './types';

interface Config { name: string; environmentId: string; schemaName: string; tenantId: string; clientId: string }

/** Copilot-Studio-Agent über das Microsoft 365 Agents SDK. Die passende Adresse fragt das SDK selbst beim Agenten ab. */
export function copilotStudioAgent(config: Config, signIn: SignIn): Agent {
  let current: { token: string; client: CopilotStudioClient } | undefined;
  const connect = async () => {
    const token = await signIn.token();
    if (current?.token !== token) {
      const { environmentId, schemaName, tenantId, clientId } = config;
      current = { token, client: new CopilotStudioClient(new ConnectionSettings({ environmentId, schemaName, tenantId, appClientId: clientId }), token) };
    }
    return current.client;
  };
  return {
    name: config.name,
    signIn: {
      needed: () => signIn.token().then(() => false, (e: unknown) => { if (e instanceof SignInNeeded) return true; throw e; }),
      run: signIn.run,
    },
    start() {
      let id = '', known = '';
      return {
        async ask(question, context, { signal, onText }) {
          const about = contextText(context), parts: string[] = [];
          let suggestions: string[] = [], hidden = false;
          // Nach einem Abbruch oder Fehler ist unklar, wo das Gespräch steht. Die nächste Frage beginnt neu und bekommt den Kontext wieder mit.
          const forget = () => { id = ''; known = ''; };
          signal.addEventListener('abort', forget, { once: true });
          const raw = listen();
          try {
            const client = await connect();
            // Die Gesprächs-ID steht im Browser nur in den Aktivitäten, den Header gibt der Dienst nicht frei. Deshalb mit Startereignis.
            const talk = id || (await client.startConversationWithResponse({ emitStartConversationEvent: true, locale: 'de-DE' })).conversationId?.trim() || (await raw.activities()).find((a) => a.conversation?.id)?.conversation?.id;
            signal.throwIfAborted();
            if (!talk) throw new Error('Der Agent hat das Gespräch nicht begonnen. Bitte versuche es noch einmal.');
            raw.clear();
            id = talk;
            // Der Kontext geht nur mit, wenn sich seit der letzten Frage etwas am Ticket geändert hat
            const text = about === known ? question : `${question}\n\n${about}`;
            for await (const a of client.executeStreaming(Activity.fromObject({ type: 'message', text, locale: 'de-DE' }), talk)) {
              signal.throwIfAborted();
              if (a.type === 'typing' && a.text && isStream(a)) onText([...parts, a.text].join('\n\n'));
              if (a.type !== 'message') continue;
              if (a.text?.trim()) { parts.push(a.text.trim()); onText(parts.join('\n\n')); }
              else if (a.attachments?.length) hidden = true;
              suggestions = (a.suggestedActions?.actions ?? []).map((x) => x.title).filter(Boolean);
            }
            signal.throwIfAborted();
            // Aktivitäten, die das SDK nicht prüfen kann, verwirft es ohne Meldung
            if (!parts.length) parts.push(...(await raw.activities()).filter((a) => a.type === 'message' && a.text?.trim()).map((a) => a.text!.trim()));
            known = about;
          } catch (e) {
            if (signal.aborted) throw e;
            forget();
            if (/InsufficientDelegatedPermissions/.test(await raw.failure())) { signIn.askConsent(); throw new SignInNeeded(); }
            throw readable(e);
          } finally { raw.stop(); }
          if (parts.length) return { text: parts.join('\n\n'), suggestions };
          throw new Error(hidden ? 'Der Agent hat mit einer Karte geantwortet, die hier nicht angezeigt werden kann.' : 'Der Agent hat keine Antwort geschickt.');
        },
      };
    },
  };
}

const isStream = (a: Activity) => [...(a.entities ?? []), a.channelData].some((x) => (x as { streamType?: string } | undefined)?.streamType === 'streaming');

function readable(e: unknown) {
  if (e instanceof SignInNeeded) return e;
  const message = e instanceof Error ? e.message : '', status = /status (\d{3})/.exec(message)?.[1];
  const text = status === '401' || status === '403' ? 'Du hast keinen Zugriff auf den Agenten. Er muss für dich freigegeben sein.'
    : status === '404' ? 'Der Agent wurde nicht gefunden. Ist er in Copilot Studio veröffentlicht?'
    : status === '429' ? 'Der Agent ist gerade ausgelastet. Bitte versuche es gleich noch einmal.'
    : status ? `Der Agent hat mit Fehler ${status} geantwortet.`
    : e instanceof TypeError ? 'Der Agent ist nicht erreichbar. In den Sicherheitseinstellungen der Umgebung muss seine Adresse unter connect-src stehen.'
    : message || 'Der Agent hat nicht geantwortet.';
  return new Error(text, { cause: e });
}
