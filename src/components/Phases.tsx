import { useState, type ReactNode } from 'react';
import { CheckmarkRegular, SaveRegular, WrenchRegular } from '@fluentui/react-icons';
import { useAction, useApp, useLoad } from '../app-context';
import { CASE_TYPE, PHASES, WO } from '../config';
import type { Checklist as List, Ticket, TicketPatch, WorkOrder } from '../types';
import { Dialog, Failed, Loading } from '../ui';
import { Checklist } from './Checklist';
import { changed, invalid, type FieldName } from './ticket-patch';
import { TicketFields } from './TicketFields';

interface Props { t: Ticket; orders?: WorkOrder[]; openTasks: number; onChanged: () => void; onCreateOrder: () => void; onShowAsset: () => void }

/** Arbeitsfläche des Tickets: Phasen, Checkliste der gewählten Phase, daneben das Identifizierte und die Felder */
export function Phases({ t, orders, openTasks, onChanged, onCreateOrder, onShowAsset }: Props) {
  const { data } = useApp();
  const { busy, run } = useAction();
  const active = t.state === 0;
  const r = useLoad(() => data.process(t.id), `${t.id}|${t.state}`);
  const lists = useLoad(() => data.checklists(t.id), t.id);
  const [shown, setShown] = useState<string>();
  const [ask, setAsk] = useState<string>();
  const [draft, setDraft] = useState<TicketPatch>({});
  const p = r.data;
  const patch = changed(t, draft);
  const dirty = Object.keys(patch).length > 0;
  const problem = dirty ? invalid(t, patch) : undefined;
  const save = async () => { if (await run(() => data.updateTicket(t.id, patch), 'Änderungen gespeichert')) { setDraft({}); onChanged(); } };
  const fields = (only: FieldName[], extra?: ReactNode) => (
    <section className="phase-fields" aria-label="Angaben">
      <h2>Angaben</h2>
      <TicketFields t={t} patch={draft} onChange={setDraft} only={only} disabled={!active || busy} />
      {extra}
      {dirty && <div className="save-bar" role="status">
        <span className={problem ? 'error-text' : undefined}>{problem ?? 'Du hast ungespeicherte Änderungen.'}</span>
        <button className="btn" disabled={busy} onClick={() => setDraft({})}>Verwerfen</button><button className="btn primary" disabled={busy || !!problem} onClick={save}><SaveRegular />Speichern</button>
      </div>}
    </section>
  );
  if (r.error) return <div className="phases"><Failed text={r.error} retry={r.reload} /></div>;
  if (p === undefined) return <div className="phases"><Loading rows={5} /></div>;
  if (p === null) return (
    <div className="phases"><div className="phase-body">
      <div className="phase-main no-process"><h2>Checkliste</h2><p>Für dieses Ticket läuft noch kein Prozess. Mit dem Prozess bekommst du je Phase eine Checkliste.</p>
        {active && <div className="phase-foot"><button className="btn accent" disabled={busy} onClick={async () => { if (await run(() => data.startProcess(t.id), 'Prozess gestartet')) r.reload(); }}>Prozess starten</button></div>}</div>
      <div className="phase-side">{fields(PHASES.Identifizieren.fields)}</div>
    </div></div>
  );

  const at = p.stages.findIndex((x) => x.id === p.activeStageId);
  const stage = p.stages.find((x) => x.id === shown) ?? p.stages[Math.max(0, at)];
  const conf = PHASES[stage.name] ?? { fields: ['status'], checks: [] };
  const listOf = (stageId: string, name: string): List => lists.data?.find((l) => l.stageId === stageId)
    ?? { stageId, items: (PHASES[name]?.checks ?? []).map(([text, required], i) => ({ id: `neu-${i}`, no: (i + 1) * 10, name: text, required, done: false })) };
  const missing = at >= 0 && lists.data ? listOf(p.stages[at].id, p.stages[at].name).items.filter((x) => x.required && !x.done) : [];

  const move = async (id: string) => { setAsk(undefined); if (await run(() => data.setStage(t.id, p, id))) { setShown(undefined); r.reload(); } };
  const finish = async () => { setAsk(undefined); if (await run(() => data.finishProcess(p), 'Prozess abgeschlossen')) r.reload(); };
  const forward = () => (at < p.stages.length - 1 ? move(p.stages[at + 1].id) : finish());

  const openOrders = orders?.filter((w) => w.systemStatus !== WO.completed && w.systemStatus !== WO.posted && w.systemStatus !== WO.canceled).length ?? 0;

  const ident = p.stages.find((x) => x.name === 'Identifizieren');
  const viewing = stage.id !== p.activeStageId && !p.finished && at >= 0;
  return (
    <div className="phases">
      <ol className="steps" aria-label="Phasen">{p.stages.map((x, i) => {
        const passed = p.finished || i < at;
        const items = listOf(x.id, x.name).items;
        return (
          <li key={x.id} className={`${passed ? 'done' : i === at ? 'current' : ''}${x.id === stage.id ? ' shown' : ''}`} aria-current={!p.finished && i === at ? 'step' : undefined}>
            <button aria-label={x.name} aria-pressed={x.id === stage.id} onClick={() => setShown(x.id)}>
              <i>{passed ? <CheckmarkRegular /> : i + 1}</i><span><strong>{x.name}</strong>{lists.data && <small>{items.filter((y) => y.done).length} von {items.length} erledigt</small>}</span>
            </button>
          </li>);
      })}</ol>
      <div className="phase-body">
        <div className="phase-main">
          {lists.error ? <Failed text={lists.error} retry={lists.reload} /> : !lists.data ? <Loading rows={5} />
            : p.stages.map((x) => <Checklist key={x.id} hidden={x.id !== stage.id} ticketId={t.id} stage={x} list={listOf(x.id, x.name)} editable={active} onSaved={lists.reload} />)}
          {p.finished ? <p className="phase-foot muted">Prozess abgeschlossen</p> : active && <div className="phase-foot">
            {viewing ? <><span className="muted">Das Ticket steht in der Phase {p.stages[at].name}.</span><button className="btn push" onClick={() => setShown(undefined)}>Zur aktuellen Phase</button></> : <>
              {at > 0 && <button className="btn" disabled={busy} onClick={() => move(p.stages[at - 1].id)}>Phase zurück</button>}
              <button className="btn accent push" disabled={busy || at < 0} onClick={() => (missing.length ? setAsk(p.stages[at].name) : forward())}>{at < p.stages.length - 1 ? `Weiter zu ${p.stages[at + 1].name}` : 'Prozess abschließen'}</button></>}
          </div>}
        </div>
        <div className="phase-side">
          {ident && stage.id !== ident.id && <section className="identified" aria-label="Identifiziert">
            <h2>Identifiziert{active && <button className="link" onClick={() => setShown(ident.id)}>Ändern</button>}</h2>
            <p className="body-text">{t.description || 'Keine Beschreibung hinterlegt.'}</p>
            <dl className="facts">{([['Ansprechpartner', t.contact?.name], ['Art', t.type && CASE_TYPE[t.type]], ['Kundenanlage', t.asset?.name], ['Seriennummer', t.serialNumber]] as const).map(([k, v]) => <div key={k}><dt>{k}</dt><dd>{v || '–'}</dd></div>)}</dl>
          </section>}
          {fields(conf.fields, <>
            {stage.id === ident?.id && <p className="asset-line"><span><small>Kundenanlage</small>{t.asset?.name ?? 'Noch keine angeheftet'}</span><button className="link" onClick={onShowAsset}>{t.asset ? 'Ansehen' : 'Anheften'}</button></p>}
            {active && conf.action === 'order' && <button className="btn" onClick={onCreateOrder}><WrenchRegular />Arbeitsauftrag erstellen</button>}
            {active && conf.action === 'resolve' && (openTasks > 0 || openOrders > 0) && <p className="hint">Noch offen: {[openTasks && `${openTasks} ${openTasks === 1 ? 'Aktivität' : 'Aktivitäten'}`, openOrders && `${openOrders} ${openOrders === 1 ? 'Arbeitsauftrag' : 'Arbeitsaufträge'}`].filter(Boolean).join(' und ')}.</p>}
          </>)}
        </div>
      </div>
      {ask && <Dialog title="Noch Pflichtpunkte offen" onClose={() => setAsk(undefined)} footer={<><button className="btn" onClick={() => { setShown(undefined); setAsk(undefined); }}>Zur Checkliste</button><button className="btn primary" disabled={busy} onClick={forward}>Trotzdem weiter</button></>}>
        <p>In der Phase „{ask}“ {missing.length === 1 ? 'fehlt' : 'fehlen'} noch:</p><ul className="bullets">{missing.map((x) => <li key={x.no}>{x.name}</li>)}</ul>
      </Dialog>}
    </div>
  );
}
