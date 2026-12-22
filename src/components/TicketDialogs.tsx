import { useRef, useState } from 'react';
import { useAction, useApp } from '../app-context';
import { RESOLVE_STATUS } from '../config';
import type { LinkedArticle, Ref, Ticket } from '../types';
import { Dialog, Field, Lookup } from '../ui';
import { ResolveKnowledgeFields } from './Knowledge';
import { knowledgeReady, type ResolveKnowledge } from './knowledge-draft';

interface Props { ticket: Ticket; onClose: () => void; onDone: () => void }

export function AssignDialog({ ticket, onClose, onDone }: Props) {
  const { data, me } = useApp();
  const { busy, run } = useAction();
  const [to, setTo] = useState<Ref>();
  const assign = async (r: Ref) => { if (await run(() => data.assignTicket(ticket.id, r), `Ticket an ${r.name} zugewiesen`)) onDone(); };
  return (
    <Dialog title="Ticket zuweisen" onClose={onClose} footer={<>
      {ticket.owner?.id !== me.id && <button className="btn push-left" disabled={busy} onClick={() => assign({ ...me, type: 'systemuser' })}>Mir zuweisen</button>}
      <button className="btn" onClick={onClose}>Abbrechen</button>
      <button className="btn primary" disabled={!to || busy} onClick={() => assign(to!)}>Zuweisen</button>
    </>}>
      <p className="muted">Aktueller Besitzer: {ticket.owner?.name ?? '–'}</p>
      <Field label="Neuer Besitzer">{(id) => <Lookup id={id} autoFocus value={to} onChange={setTo} search={(q) => data.searchAssignees(q)} placeholder="Kollegin, Kollege oder Team" />}</Field>
    </Dialog>
  );
}

export function ResolveDialog({ ticket, openTasks, linked, onClose, onDone }: Props & { openTasks: number; linked: LinkedArticle[] }) {
  const { data } = useApp();
  const { busy, run } = useAction();
  const [text, setText] = useState('');
  const [status, setStatus] = useState(5);
  const [know, setKnow] = useState<ResolveKnowledge>(() => ({ helped: new Set(linked.filter((l) => l.usage === 2).map((l) => l.article.id)) }));
  const drafted = useRef(false);
  // Erst das Wissen sichern, dann das Ticket schließen. Scheitert ein Schritt, holt ein neuer Versuch nur das Fehlende nach.
  const resolve = async () => {
    const now = await data.ticketArticles(ticket.id);
    for (const id of know.helped) { const l = now.find((x) => x.article.id === id); if (!l) await data.linkArticle(ticket.id, id, 2); else if (l.usage === 1) await data.setArticleUsage(l.id, 2); }
    for (const l of now) if (l.usage === 2 && !know.helped.has(l.article.id)) await data.setArticleUsage(l.id, 1);
    if (know.draft && !drafted.current) { await data.createArticle(ticket.id, know.draft); drafted.current = true; }
    await data.resolveTicket(ticket.id, text.trim(), status);
  };
  return (
    <Dialog wide title="Ticket lösen" onClose={onClose} footer={<>
      <button className="btn push-left" disabled={busy} onClick={async () => { if (await run(() => data.cancelTicket(ticket.id), 'Ticket storniert')) onDone(); }}>Stattdessen stornieren</button>
      <button className="btn" onClick={onClose}>Abbrechen</button>
      <button className="btn primary" disabled={busy || !text.trim() || !knowledgeReady(know)} onClick={async () => { if (await run(resolve, 'Ticket gelöst')) onDone(); }}>Ticket lösen</button>
    </>}>
      {openTasks > 0 && <p className="hint">Es {openTasks === 1 ? 'ist noch eine Aktivität' : `sind noch ${openTasks} Aktivitäten`} offen. Dataverse kann offene Aktivitäten beim Lösen abbrechen.</p>}
      <Field label="Art der Lösung">{(id) => <select id={id} value={status} onChange={(e) => setStatus(+e.target.value)}>{Object.entries(RESOLVE_STATUS).map(([k, v]) => <option key={k} value={k}>{v}</option>)}</select>}</Field>
      <Field label="Lösung *">{(id) => <textarea id={id} autoFocus rows={3} maxLength={200} value={text} onChange={(e) => setText(e.target.value)} placeholder="Was hat das Problem behoben?" />}</Field>
      <ResolveKnowledgeFields t={ticket} linked={linked} solution={text} value={know} onChange={setKnow} />
    </Dialog>
  );
}
