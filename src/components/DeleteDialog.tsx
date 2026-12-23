import { useState } from 'react';
import { DeleteRegular } from '@fluentui/react-icons';
import { useAction, useApp, useLoad } from '../app-context';
import type { Deletion, DeleteTarget } from '../types';
import { Dialog, Failed, Loading } from '../ui';

const count = (n: number, one: string, many: string) => `${n} ${n === 1 ? one : many}`;
const KIND = { project: 'Projekt', order: 'Arbeitsauftrag', service: 'Serviceaktivität' };

/** Knopf mit Rückfrage. Was gelöscht wird, steht vorher vollständig da. */
export function DeleteButton({ target, disabled, onDeleted }: { target: DeleteTarget; disabled?: boolean; onDeleted: () => void }) {
  const [open, setOpen] = useState(false);
  return <>
    <button className="btn danger push-left" disabled={disabled} onClick={() => setOpen(true)}><DeleteRegular />Löschen</button>
    {open && <DeleteDialog target={target} onClose={() => setOpen(false)} onDeleted={onDeleted} />}
  </>;
}

function DeleteDialog({ target, onClose, onDeleted }: { target: DeleteTarget; onClose: () => void; onDeleted: () => void }) {
  const { data, refresh } = useApp();
  const { busy, run, error } = useAction();
  const [done, setDone] = useState(0);
  const r = useLoad(() => data.deletion(target), `delete-${target.id}`);
  const d = r.data, project = target.kind === 'project', stuck = !!d && !project && d.kept.length > 0;
  const go = async () => { setDone(0); if (await run(() => data.remove(target, setDone), `${KIND[target.kind]} „${target.name}“ gelöscht`)) { onClose(); onDeleted(); } else { r.reload(); refresh(); } };
  return (
    <Dialog title={`${KIND[target.kind]} löschen`} onClose={() => { if (!busy) onClose(); }} footer={<>
      <button className="btn" disabled={busy} onClick={onClose}>{stuck ? 'Schließen' : 'Abbrechen'}</button>
      {!stuck && <button className="btn danger solid" disabled={busy || !d} onClick={go}><DeleteRegular />{busy ? 'Wird gelöscht …' : 'Endgültig löschen'}</button>}
    </>}>
      <p className="big">{target.name}</p>
      {r.error ? <Failed text={r.error} retry={r.reload} /> : !d ? <Loading rows={3} /> : stuck ? <p>{d.kept[0].reason} Deshalb lässt sich der Arbeitsauftrag nicht löschen.</p> : <Summary d={d} project={project} />}
      {busy && !!d?.steps && <div className="pj-progress" role="status"><span>{done} von {d.steps} Schritten erledigt. Bitte lass das Fenster so lange offen.</span><progress max={d.steps} value={done} /></div>}
      {error && !busy && <div className="state state-error" role="alert"><strong>Das Löschen ist fehlgeschlagen</strong><p>{error}</p></div>}
    </Dialog>
  );
}

function Summary({ d, project }: { d: Deletion; project: boolean }) {
  const gone = [
    project && d.orders > 0 && count(d.orders, 'Arbeitsauftrag', 'Arbeitsaufträge'), project && d.services > 0 && count(d.services, 'Serviceaktivität', 'Serviceaktivitäten'),
    d.bookings > 0 && count(d.bookings, 'Termin', 'Termine'), d.links > 0 && count(d.links, 'Abhängigkeit', 'Abhängigkeiten'),
  ].filter(Boolean);
  return <>
    {gone.length > 0 && <div><p>Mitgelöscht {gone.length === 1 && gone[0].toString().startsWith('1 ') ? 'wird' : 'werden'}:</p><ul className="del-list">{gone.map((x) => <li key={String(x)}>{x}</li>)}</ul></div>}
    {d.started > 0 && <p className="pj-warn-text">{d.started === 1 ? 'Ein Termin ist' : `${d.started} Termine sind`} schon begonnen oder erledigt.</p>}
    {d.kept.length > 0 && <p>{count(d.kept.length, 'Arbeitsauftrag bleibt', 'Arbeitsaufträge bleiben')} in Dynamics erhalten und {d.kept.length === 1 ? 'verliert' : 'verlieren'} nur den Bezug zum Projekt, weil dort schon Einsätze abgeschlossen oder abgerechnet sind: {d.kept.map((k) => k.name).join(', ')}</p>}
    {project && <p>Verkaufschancen, Angebote und Aufträge zum Projekt bleiben bestehen, verlieren aber den Bezug dazu.</p>}
    <p><strong>Das gilt auch in Dynamics und lässt sich nicht rückgängig machen.</strong></p>
  </>;
}
