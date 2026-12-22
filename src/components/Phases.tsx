import { useState, type ReactNode } from 'react';
import { CheckmarkCircleRegular, CheckmarkRegular, LinkRegular, SaveRegular, WrenchRegular } from '@fluentui/react-icons';
import { useAction, useApp, useLoad } from '../app-context';
import { PHASES, WO } from '../config';
import type { Checklist as List, Ticket, TicketPatch, WorkOrder } from '../types';
import { Dialog, Failed, Loading } from '../ui';
import { Checklist } from './Checklist';
import { changed, invalid } from './ticket-patch';
import { TicketFields } from './TicketFields';

interface Props { t: Ticket; orders?: WorkOrder[]; openTasks: number; onChanged: () => void; onResolve: () => void; onCreateOrder: () => void; onLinkOrder: () => void }

/** Ticketprozess mit Checkliste und Feldern der gewählten Phase */
export function Phases({ t, orders, openTasks, onChanged, onResolve, onCreateOrder, onLinkOrder }: Props) {
  const { data } = useApp();
  const { busy, run } = useAction();
  const active = t.state === 0;
  const r = useLoad(() => data.process(t.id), `${t.id}|${t.state}`);
  const lists = useLoad(() => data.checklists(t.id), t.id);
  const [shown, setShown] = useState<string>();
  const [ask, setAsk] = useState<string>();
  const [draft, setDraft] = useState<TicketPatch>({});
  const p = r.data;
  if (r.error) return <section className="phases"><Failed text={r.error} retry={r.reload} /></section>;
  if (p === undefined) return <section className="phases"><Loading rows={1} /></section>;
  if (p === null) return (
    <section className="phases"><div className="process"><span>Für dieses Ticket läuft noch kein Prozess. Mit dem Prozess bekommst du je Phase eine Checkliste.</span>
      {active && <button className="btn accent" disabled={busy} onClick={async () => { if (await run(() => data.startProcess(t.id), 'Prozess gestartet')) r.reload(); }}>Prozess starten</button>}</div></section>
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

  const patch = changed(t, draft);
  const dirty = Object.keys(patch).length > 0;
  const problem = dirty ? invalid(t, patch) : undefined;
  const save = async () => { if (await run(() => data.updateTicket(t.id, patch), 'Änderungen gespeichert')) { setDraft({}); onChanged(); } };
  const openOrders = orders?.filter((w) => w.systemStatus !== WO.completed && w.systemStatus !== WO.posted && w.systemStatus !== WO.canceled).length ?? 0;

  let extra: ReactNode = null;
  if (active && conf.action === 'order') extra = (
    <div className="actions"><button className="btn" onClick={onCreateOrder}><WrenchRegular />Arbeitsauftrag erstellen</button><button className="btn" onClick={onLinkOrder}><LinkRegular />Vorhandenen zuordnen</button></div>
  );
  if (active && conf.action === 'resolve') extra = <>
    {(openTasks > 0 || openOrders > 0) && <p className="hint">Noch offen: {[openTasks && `${openTasks} ${openTasks === 1 ? 'Aktivität' : 'Aktivitäten'}`, openOrders && `${openOrders} ${openOrders === 1 ? 'Arbeitsauftrag' : 'Arbeitsaufträge'}`].filter(Boolean).join(' und ')}.</p>}
    <div className="actions"><button className="btn primary" disabled={dirty} title={dirty ? 'Speichere zuerst deine Änderungen' : undefined} onClick={onResolve}><CheckmarkCircleRegular />Ticket lösen</button></div>
  </>;

  return (
    <section className="phases" aria-label="Phasen">
      <div className="process" role="group" aria-label="Ticketprozess">
        <ol>{p.stages.map((x, i) => {
          const passed = p.finished || i < at;
          return (
            <li key={x.id} className={`${passed ? 'done' : i === at ? 'current' : ''}${x.id === stage.id ? ' shown' : ''}`} aria-current={!p.finished && i === at ? 'step' : undefined}>
              <button aria-pressed={x.id === stage.id} onClick={() => setShown(x.id)}>{passed && <CheckmarkRegular />}{x.name}</button>
            </li>);
        })}</ol>
        {p.finished ? <span>Prozess abgeschlossen</span> : active && <div className="actions">
          <button className="btn ghosty" disabled={busy || at <= 0} onClick={() => move(p.stages[at - 1].id)}>Phase zurück</button>
          <button className="btn accent" disabled={busy || at < 0} onClick={() => (missing.length ? setAsk(p.stages[at].name) : forward())}>{at < p.stages.length - 1 ? 'Nächste Phase' : 'Prozess abschließen'}</button>
        </div>}
      </div>
      <div className="phase-body">
        {lists.error ? <Failed text={lists.error} retry={lists.reload} /> : !lists.data ? <Loading rows={5} />
          : p.stages.map((x) => <Checklist key={x.id} hidden={x.id !== stage.id} ticketId={t.id} stage={x} list={listOf(x.id, x.name)} editable={active} onSaved={lists.reload} />)}
        <section className="phase-fields" aria-label={`Angaben ${stage.name}`}>
          <h2>{stage.name}</h2>
          <TicketFields t={t} patch={draft} onChange={setDraft} only={conf.fields} disabled={!active || busy} />
          {extra}
          {dirty && <div className="save-bar" role="status">
            <span className={problem ? 'error-text' : undefined}>{problem ?? 'Du hast ungespeicherte Änderungen.'}</span>
            <button className="btn" disabled={busy} onClick={() => setDraft({})}>Verwerfen</button><button className="btn primary" disabled={busy || !!problem} onClick={save}><SaveRegular />Speichern</button>
          </div>}
        </section>
      </div>
      {ask && <Dialog title="Noch Pflichtpunkte offen" onClose={() => setAsk(undefined)} footer={<><button className="btn" onClick={() => { setShown(undefined); setAsk(undefined); }}>Zur Checkliste</button><button className="btn primary" disabled={busy} onClick={forward}>Trotzdem weiter</button></>}>
        <p>In der Phase „{ask}“ {missing.length === 1 ? 'fehlt' : 'fehlen'} noch:</p><ul className="bullets">{missing.map((x) => <li key={x.no}>{x.name}</li>)}</ul>
      </Dialog>}
    </section>
  );
}
