import { useEffect, useRef, useState } from 'react';
import { ArrowResetRegular, BotSparkleRegular, DismissRegular, NoteAddRegular, SendRegular, StopRegular } from '@fluentui/react-icons';
import { errorText, useAction, useApp, useLoad } from '../app-context';
import { AGENT } from '../config';
import { loadAgent, redirectUri } from './index';
import { Markdown } from './Markdown';
import { ticketContext } from './ticket-context';
import { SignInNeeded, type AgentConversation } from './types';

interface Message { id: number; from: 'me' | 'agent'; text: string; error?: boolean; open?: boolean; suggestions?: string[] }
const STARTERS = ['Fasse das Ticket zusammen', 'Was ist der nächste sinnvolle Schritt?', 'Welche Angaben fehlen noch?', 'Entwirf eine Antwort an den Kunden'];

/** KI-Agent unten rechts im Ticket. Das Gespräch bleibt erhalten, solange das Ticket geöffnet ist. */
export function AgentPanel({ ticketId, label, active }: { ticketId: string; label: string; active: boolean }) {
  const { data } = useApp();
  const { busy, run } = useAction();
  const agent = useLoad(() => loadAgent(data.demo), 'agent');
  const needed = useLoad(async () => (await agent.data?.signIn?.needed()) ?? false, agent.data ? 'ready' : 'wait');
  const login = useAction();
  const [open, setOpen] = useState(false);
  const [list, setList] = useState<Message[]>([]);
  const [text, setText] = useState('');
  const [pending, setPending] = useState(false);
  const talk = useRef<AgentConversation>(undefined);
  const abort = useRef<AbortController>(undefined);
  const next = useRef(0);
  const end = useRef<HTMLDivElement>(null);
  const input = useRef<HTMLTextAreaElement>(null);
  useEffect(() => { end.current?.scrollIntoView({ block: 'nearest' }); }, [list, open]);
  useEffect(() => { if (open) input.current?.focus(); }, [open, needed.data]);
  useEffect(() => () => abort.current?.abort(), []);

  const signedOut = !!agent.data && needed.data === true, ready = !!agent.data && needed.data === false;

  const ask = async (question: string) => {
    if (!agent.data || !ready || pending || !question.trim()) return;
    const id = next.current += 2, ctl = new AbortController();
    const patch = (m: Partial<Message>) => { if (abort.current === ctl) setList((l) => l.map((x) => (x.id === id ? { ...x, ...m } : x))); };
    abort.current = ctl;
    setText(''); setPending(true);
    setList((l) => [...l.map((x) => ({ ...x, suggestions: undefined })), { id: id - 1, from: 'me', text: question.trim() }, { id, from: 'agent', text: '', open: true }]);
    try {
      const context = await ticketContext(data, ticketId);
      ctl.signal.throwIfAborted();
      // Auch wenn das SDK den Abbruch nicht unterstützt, wartet das Fenster danach nicht weiter
      const stopped = new Promise<never>((_, no) => ctl.signal.addEventListener('abort', () => no(ctl.signal.reason), { once: true }));
      const r = await Promise.race([(talk.current ??= agent.data.start()).ask(question.trim(), context, { signal: ctl.signal, onText: (t) => { if (!ctl.signal.aborted) patch({ text: t }); } }), stopped]);
      patch({ ...r, open: false });
    } catch (e) {
      patch(ctl.signal.aborted ? { open: false, text: 'Antwort abgebrochen.', error: true } : { open: false, text: errorText(e), error: true });
      if (e instanceof SignInNeeded) needed.reload();
    } finally { if (abort.current === ctl) setPending(false); }
  };
  const stop = () => abort.current?.abort();
  const reset = () => { stop(); abort.current = undefined; talk.current = undefined; setList([]); setPending(false); };

  if (!open) return <button className="agent-launch" onClick={() => setOpen(true)}><BotSparkleRegular />Agent fragen</button>;
  const last = list[list.length - 1];
  return (
    <aside className="agent" aria-label="KI-Agent" onKeyDown={(e) => { if (e.key === 'Escape') setOpen(false); }}>
      <header><BotSparkleRegular /><h2>{agent.data?.name ?? 'KI-Agent'}<small>kennt Ticket {label}</small></h2>
        {list.length > 0 && <button className="icon-btn" title="Neues Gespräch" aria-label="Neues Gespräch" onClick={reset}><ArrowResetRegular /></button>}
        <button className="icon-btn" aria-label="Agent schließen" onClick={() => setOpen(false)}><DismissRegular /></button></header>
      <div className="agent-talk" role="log" aria-live="polite" aria-busy={pending}>
        {agent.data === null && <div className="state"><strong>Noch nicht verbunden</strong><p>Für {AGENT.name} fehlt noch die App-Registrierung in Microsoft Entra. Diese Adresse muss dort als Umleitungs-URI für eine Single-Page-Anwendung stehen:</p><code>{redirectUri()}</code></div>}
        {signedOut && <div className="state"><strong>Anmeldung nötig</strong><p>Der Agent antwortet mit deinen Rechten. Melde dich dafür einmal mit deinem Firmenkonto an.</p>
          <button className="btn primary" disabled={login.busy} onClick={() => login.run(async () => { await agent.data!.signIn!.run(); needed.reload(); }, 'Beim Agenten angemeldet')}>{login.busy ? 'Anmeldung läuft …' : 'Anmelden'}</button>{login.error && <p role="alert">{login.error}</p>}</div>}
        {needed.error && <div className="state state-error"><strong>Anmeldung nicht möglich</strong><p>{needed.error}</p><button className="btn" onClick={needed.reload}>Nochmals versuchen</button></div>}
        {agent.error && <div className="state state-error"><strong>Agent nicht erreichbar</strong><p>{agent.error}</p></div>}
        {ready && !list.length && <><p>Frag mich etwas zu diesem Ticket. Ich kenne Grunddaten, Anlage, Verlauf, Arbeitsaufträge und verknüpftes Wissen.</p>
          <div className="agent-ideas">{STARTERS.map((q) => <button key={q} onClick={() => ask(q)}>{q}</button>)}</div></>}
        {list.map((m) => (
          <div key={m.id} className={`msg msg-${m.from}${m.error ? ' msg-error' : ''}`}>
            {m.from === 'agent' && m.text && !m.error ? <Markdown text={m.text} /> : <p>{m.text || <span className="typing" aria-label="Der Agent schreibt"><i /><i /><i /></span>}</p>}
            {m.from === 'agent' && !m.open && !m.error && active && <button className="link" disabled={busy} onClick={() => run(() => data.addActivity(ticketId, { kind: 'note', title: 'Antwort des KI-Agenten', text: m.text }), 'Als Notiz gespeichert')}><NoteAddRegular />Als Notiz speichern</button>}
          </div>))}
        {!!last?.suggestions?.length && <div className="agent-ideas">{last.suggestions.map((q) => <button key={q} onClick={() => ask(q)}>{q}</button>)}</div>}
        <div ref={end} />
      </div>
      <form onSubmit={(e) => { e.preventDefault(); void ask(text); }}>
        <textarea ref={input} rows={1} maxLength={2000} aria-label="Frage an den Agenten" placeholder="Frage zum Ticket" disabled={!ready} value={text} onChange={(e) => setText(e.target.value)}
          onKeyDown={(e) => { if (e.key === 'Enter' && !e.shiftKey && !e.nativeEvent.isComposing) { e.preventDefault(); void ask(text); } }} />
        {pending ? <button type="button" className="btn primary" aria-label="Antwort abbrechen" onClick={stop}><StopRegular /></button>
          : <button className="btn primary" aria-label="Frage senden" disabled={!ready || !text.trim()}><SendRegular /></button>}
      </form>
    </aside>
  );
}
