import { useRef, useState } from 'react';
import { AddRegular, CommentRegular, DeleteRegular } from '@fluentui/react-icons';
import { errorText, useApp } from '../app-context';
import type { CheckItem, Checklist as List, ProcessStage } from '../types';

interface Props { ticketId: string; stage: ProcessStage; /** gespeicherte Liste oder Vorlage ohne `id` */ list: List; editable: boolean; /** Alle Phasen bleiben eingehängt, damit laufende Speichervorgänge beim Wechsel erhalten sind */ hidden: boolean; onSaved: () => void }

/**
 * Checkliste einer Phase. Eine Vorlage wird erst beim ersten Haken in Dataverse angelegt, damit bloßes Ansehen nichts schreibt.
 * Haken erscheinen sofort; gespeichert wird nacheinander, damit schnelle Klicks sich nicht überholen.
 */
export function Checklist({ ticketId, stage, list, editable, hidden, onSaved }: Props) {
  const { data, notify } = useApp();
  const [items, setItems] = useState(list.items);
  const [noteOf, setNoteOf] = useState<string>();
  const [text, setText] = useState('');
  const stored = useRef(list);
  const queue = useRef<Promise<void>>(Promise.resolve());
  const pending = useRef(0);

  /** `step` bekommt die gespeicherte Liste; bei einem Fehler gilt wieder der zuletzt gespeicherte Stand */
  const save = (step: (l: List & { id: string }) => Promise<CheckItem[]>) => {
    pending.current++;
    queue.current = queue.current.then(async () => {
      try {
        if (!stored.current.id) stored.current = await data.createChecklist(ticketId, stage, list.items);
        stored.current = { ...stored.current, items: await step(stored.current as List & { id: string }) };
      } catch (e) {
        notify(`Die Checkliste konnte nicht gespeichert werden. ${errorText(e)}`, 'error');
      }
      if (--pending.current === 0) { setItems(stored.current.items); onSaved(); }
    });
  };
  const change = (item: CheckItem, patch: Partial<CheckItem>) => {
    setItems((all) => all.map((x) => (x.no === item.no ? { ...x, ...patch } : x)));
    save(async (l) => {
      const next = l.items.map((x) => (x.no === item.no ? { ...x, ...patch } : x));
      const target = next.find((x) => x.no === item.no);
      if (!target) throw new Error('Der Punkt ist nicht mehr vorhanden.');
      await data.saveCheckItem(l.id, target, next);
      return next;
    });
  };
  const add = () => {
    const name = text.trim();
    if (!name) return;
    const item: CheckItem = { id: crypto.randomUUID(), no: Math.max(0, ...items.map((x) => x.no)) + 10, name, required: false, done: false };
    setText('');
    setItems([...items, item]);
    save(async (l) => { const next = [...l.items, item]; await data.addCheckItem(l.id, item, next); return next; });
  };
  const remove = (item: CheckItem) => {
    setItems(items.filter((x) => x.no !== item.no));
    save(async (l) => { const next = l.items.filter((x) => x.no !== item.no); await data.removeCheckItem(l.id, l.items.find((x) => x.no === item.no)!, next); return next; });
  };

  const row = (x: CheckItem) => (
    <li key={x.no} className={x.done ? 'done' : ''}>
      <label><input type="checkbox" checked={x.done} disabled={!editable} onChange={(e) => change(x, { done: e.target.checked })} /><span>{x.name}</span></label>
      {editable && <span className="check-tools">
        <button className="icon-btn small" aria-label={`Kommentar zu ${x.name}`} aria-expanded={noteOf === x.id} title="Kommentar" onClick={() => setNoteOf(noteOf === x.id ? undefined : x.id)}><CommentRegular /></button>
        {!x.required && <button className="icon-btn small" aria-label={`${x.name} entfernen`} title="Entfernen" onClick={() => remove(x)}><DeleteRegular /></button>}
      </span>}
      {noteOf === x.id
        ? <input className="check-note" autoFocus aria-label="Kommentar" maxLength={2000} defaultValue={x.comment ?? ''} placeholder="Kommentar, Eingabe speichert"
          onKeyDown={(e) => { if (e.key === 'Enter') e.currentTarget.blur(); }} onBlur={(e) => { const comment = e.target.value.trim() || undefined; setNoteOf(undefined); if (comment !== x.comment) change(x, { comment }); }} />
        : x.comment && <p className="check-comment">{x.comment}</p>}
    </li>
  );
  const done = items.filter((x) => x.done).length;
  const must = items.filter((x) => x.required), can = items.filter((x) => !x.required);
  return (
    <section className="checklist" hidden={hidden} aria-label={`Checkliste ${stage.name}`}>
      <h2>Checkliste {stage.name}<span className="count">{done} von {items.length}</span></h2>
      {!items.length && <p className="muted">Für diese Phase gibt es noch keine Punkte.</p>}
      {must.length > 0 && <><h3>Pflicht</h3><ul>{must.map(row)}</ul></>}
      {can.length > 0 && <><h3>Optional</h3><ul>{can.map(row)}</ul></>}
      {editable && <form className="check-add" onSubmit={(e) => { e.preventDefault(); add(); }}>
        <input aria-label="Neuer Punkt" placeholder="Eigenen Punkt ergänzen" maxLength={100} value={text} onChange={(e) => setText(e.target.value)} />
        {text.trim() && <button className="btn"><AddRegular />Ergänzen</button>}
      </form>}
    </section>
  );
}
