import { useState } from 'react';
import { useAction, useApp, useLoad } from '../app-context';
import { AssetTile } from '../components/AssetTile';
import { IncidentTypeField } from '../components/IncidentTypeField';
import type { Asset, ProjectTask, Ref } from '../types';
import { Failed } from '../ui';

/** Kundenanlage einer Tätigkeit. Fehlt dem Arbeitsauftrag noch der Vorfalltyp, wird erst mit ihm gespeichert. */
export function TaskAsset({ task, customer, disabled }: { task: ProjectTask; customer?: Ref; disabled?: boolean }) {
  const { data } = useApp();
  const { busy, run } = useAction();
  const [draft, setDraft] = useState<Asset>();
  const [typeId, setTypeId] = useState('');
  const order = !!task.number, accountId = task.requirement.accountId;
  const foreign = order && !!draft && draft.account?.id !== accountId;
  const asks = !!draft && !foreign && !task.incidentType;
  const options = useLoad(() => (asks ? data.workOrderOptions() : Promise.resolve(undefined)), `task-types-${asks}`);
  const types = options.data?.incidentTypes.filter((x) => !x.group) ?? [];
  const save = async (asset: Asset | null, type?: Ref) => {
    if (await run(() => data.setTaskAsset(task, asset && { id: asset.id, name: asset.name }, type), asset ? `Kundenanlage ${asset.name} gespeichert` : 'Kundenanlage entfernt')) setDraft(undefined);
  };
  const pick = (a: Asset | null) => {
    setTypeId('');
    if (a && order && (a.account?.id !== accountId || !task.incidentType)) setDraft(a);
    else void save(a);
  };
  return <section className="task-asset" aria-label="Anlage der Tätigkeit">
    <AssetTile inDialog value={draft ?? task.asset} customer={customer} busy={busy} onChange={task.done || disabled ? undefined : pick} note={foreign ? 'Die Anlage gehört nicht zur Servicefirma des Arbeitsauftrags. Wähle eine andere.' : undefined} />
    {!draft && task.incidentType && <p className="muted">Vorfalltyp: {task.incidentType.name}</p>}
    {options.error && <Failed text={options.error} retry={options.reload} />}
    {asks && <IncidentTypeField required types={types} value={typeId} onChange={setTypeId} />}
    {draft && <div className="task-asset-save">
      <button type="button" className="btn" disabled={busy} onClick={() => setDraft(undefined)}>Verwerfen</button>
      {!foreign && <button type="button" className="btn primary" disabled={busy || !typeId} onClick={() => save(draft, types.find((x) => x.id === typeId))}>Anlage speichern</button>}
    </div>}
  </section>;
}
