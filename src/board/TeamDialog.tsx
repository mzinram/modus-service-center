import { useState } from 'react';
import { useAction, useApp } from '../app-context';
import { fmtDate } from '../format';
import type { Absence, DayTeam, Membership, Resource } from '../types';
import { Dialog } from '../ui';
import { addDays, startOfDay } from './plan';

interface Props { date: Date; people: Resource[]; memberships: Membership[]; absences: Absence[]; team?: DayTeam; /** vorausgewählte Personen, die erste leitet */ preset: string[]; onClose: () => void }

/** Bildet, ändert oder löst ein Team für einen Tag auf */
export function TeamDialog({ date, people, memberships, absences, team, preset, onClose }: Props) {
  const { data } = useApp();
  const { busy, run } = useAction();
  const from = startOfDay(date), to = addDays(from, 1);
  const touches = (x: { start: string; end: string }) => new Date(x.start) < to && new Date(x.end) > from;
  // Field Service lässt jede Ressource zur selben Zeit nur in einer Gruppe zu
  const taken = (id: string) => memberships.find((m) => m.person.id === id && m.teamId !== team?.id && touches(m))?.teamName;
  const [ids, setIds] = useState(() => (team ? [...team.members.map((m) => m.person.id), ...preset.filter((id) => !taken(id) && !team.members.some((m) => m.person.id === id))] : preset.filter((id) => !taken(id))));
  const [lead, setLead] = useState(team?.members.find((m) => m.leader)?.person.id);
  const leader = lead && ids.includes(lead) ? lead : ids[0];
  const missing = people.find((p) => preset.includes(p.id) && taken(p.id));
  const known = [...people, ...(team?.members.filter((m) => !people.some((p) => p.id === m.person.id)).map((m) => ({ id: m.person.id, name: m.person.name })) ?? [])];
  const members = ids.map((id) => ({ id, leader: id === leader }));
  let next = addDays(from, 1);
  while (next.getDay() % 6 === 0) next = addDays(next, 1);
  const act = async (fn: () => Promise<void>, text: string) => { if (await run(fn, text)) onClose(); };

  return (
    <Dialog title={team ? `${team.name} am ${fmtDate(date)}` : `Team für ${fmtDate(date)} bilden`} onClose={onClose} footer={<>
      {team && !team.fixed && <button className="btn push-left" disabled={busy} onClick={() => act(() => data.dissolveTeam(team), `${team.name} aufgelöst`)}>Auflösen</button>}
      <button className="btn" onClick={onClose}>{team?.fixed ? 'Schließen' : 'Abbrechen'}</button>
      {team && <button className="btn" disabled={busy || ids.length < 2} onClick={() => act(() => data.saveTeam(next, addDays(next, 1), members), `Team für ${fmtDate(next)} übernommen`)}>Für {next.toLocaleDateString('de-DE', { weekday: 'short' })} {fmtDate(next)} übernehmen</button>}
      {!team?.fixed && <button className="btn primary" disabled={busy || ids.length < 2} onClick={() => act(() => data.saveTeam(from, to, members, team), team ? `${team.name} geändert` : 'Team gebildet')}>{team ? 'Speichern' : 'Team bilden'}</button>}
    </>}>
      {team?.fixed ? <p className="hint">Dieses Team gilt länger als einen Tag. Die Besetzung wird deshalb in Field Service gepflegt.</p>
        : <p className="muted">Wähle mindestens zwei Personen. Das Team gilt nur für diesen Tag.{team && ' Schon geplante Termine bleiben bei den bisherigen Personen.'}</p>}
      {missing && <p className="hint">{missing.name} gehört an diesem Tag schon zu {taken(missing.id)}.</p>}
      <ul className="team-pick">{known.map((p) => {
        const other = taken(p.id), on = ids.includes(p.id), away = absences.find((a) => a.resourceId === p.id && touches(a));
        return (
          <li key={p.id}>
            <label><input type="checkbox" checked={on} disabled={!!other || team?.fixed} onChange={(e) => setIds(e.target.checked ? [...ids, p.id] : ids.filter((x) => x !== p.id))} /><span>{p.name}{(other || away) && <small>{other ? `schon in ${other}` : `abwesend: ${away!.name}`}</small>}</span></label>
            {on && <label className="lead"><input type="radio" name="team-lead" checked={leader === p.id} disabled={team?.fixed} onChange={() => setLead(p.id)} />Leitung</label>}
          </li>);
      })}</ul>
    </Dialog>
  );
}
