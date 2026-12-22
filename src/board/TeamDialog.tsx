import { useState } from 'react';
import { useAction, useApp, useLoad } from '../app-context';
import { fmtDate } from '../format';
import type { DayTeam, Membership, Resource } from '../types';
import { Dialog, Failed, Field } from '../ui';
import { addDays, isoDay, monday, spanText, startOfDay, teamParts, type Scope } from './plan';

type Period = 'day' | 'week' | 'free';
interface Props { date: Date; /** Vorauswahl für ein neues Team */ period: Period; people: Resource[]; team?: DayTeam; /** vorausgewählte Personen, die erste leitet */ preset: string[]; onClose: () => void }

const parse = (v: string) => new Date(`${v}T00:00`);

/** Bildet, ändert oder löst ein Team für einen Tag, eine Woche oder einen freien Zeitraum auf */
export function TeamDialog({ date, period: initial, people, team, preset, onClose }: Props) {
  const { data } = useApp();
  const { busy, run } = useAction();
  const [dayText, setDayText] = useState(isoDay(date));
  const day = team && dayText ? parse(dayText) : startOfDay(date), today = startOfDay(new Date());
  // Die laufende Woche beginnt heute, damit vergangene Tage niemanden sperren
  const week = monday(day), weekend = day.getDay() % 6 === 0;
  const weekSpan = { start: today > week && today <= day ? today : week, end: addDays(week, weekend ? 7 : 5) };
  const [period, setPeriod] = useState<Period>(team ? 'free' : initial);
  const [first, setFirst] = useState(isoDay(team ? new Date(team.start) : day));
  const [last, setLast] = useState(isoDay(addDays(team ? new Date(team.end) : weekSpan.end, -1)));
  const [scope, setScope] = useState<Scope>('all');
  const [ids, setIds] = useState([...(team?.members.map((m) => m.person.id) ?? []), ...preset.filter((id) => !team?.members.some((m) => m.person.id === id))]);
  const [lead, setLead] = useState(team?.members.find((m) => m.leader)?.person.id);

  const old = team && { start: new Date(team.start), end: new Date(team.end) };
  const long = !!old && addDays(old.start, 1) < old.end;
  const free = first && last && first <= last ? { start: parse(first), end: addDays(parse(last), 1) } : undefined;
  // Zeitraum, für den die gewählte Besetzung gelten soll
  const inside = !!old && !!dayText && day >= (scope === 'from' ? addDays(old.start, 1) : old.start) && day < old.end;
  const span = scope !== 'all' && !inside ? undefined : scope === 'day' ? { start: day, end: addDays(day, 1) } : scope === 'from' ? { start: day, end: old!.end } : period === 'day' ? { start: day, end: addDays(day, 1) } : period === 'week' ? weekSpan : free;
  const key = span ? `${span.start.toISOString()}|${span.end.toISOString()}` : '-';
  const load = useLoad(async () => {
    if (!span) return undefined;
    const range = [span.start.toISOString(), span.end.toISOString()] as const;
    const [groups, off] = await Promise.all([data.memberships(...range), data.absences(...range)]);
    return { groups: groups.filter((m) => !team?.members.some((x) => x.id === m.id)), off };
  }, `team-${key}`);

  // Field Service lässt jede Ressource zur selben Zeit nur in einer Gruppe zu
  const taken = (id: string) => load.data?.groups.find((m) => m.person.id === id);
  const takenText = (m: Membership) => `${m.teamName} (${spanText(startOfDay(new Date(m.start)), new Date(m.end))})`;
  const clash = team && load.data?.groups.find((m) => m.teamId === team.id);
  const chosen = ids.filter((id) => !taken(id));
  const leader = lead && chosen.includes(lead) ? lead : chosen[0];
  const members = chosen.map((id) => ({ id, leader: id === leader }));
  const known = [...people, ...(team?.members.filter((m) => !people.some((p) => p.id === m.person.id)).map((m) => ({ id: m.person.id, name: m.person.name })) ?? [])];
  const missing = known.filter((p) => ids.includes(p.id) && taken(p.id));

  // Übernehmen: ein Tag auf den nächsten Arbeitstag, eine Woche auf die nächste Woche
  let next: { start: Date; end: Date } | undefined;
  if (old && !team.fixed && !long) { let d = old.end; while (d.getDay() % 6 === 0) d = addDays(d, 1); next = { start: d, end: addDays(d, 1) }; }
  else if (old && !team.fixed && old.end <= addDays(old.start, 7)) { const m = addDays(monday(addDays(old.end, -1)), 7); next = { start: m, end: addDays(m, 5) }; }

  const act = async (fn: () => Promise<void>, text: string) => { if (await run(fn, text)) onClose(); };
  const ready = !busy && !!load.data && !!span && !clash && members.length > 1;
  const save = () => act(() => data.saveTeam(team ? teamParts(team, scope, day, span!, members) : [{ ...span!, members }], team), team ? `${team.name} geändert` : `Team gebildet: ${spanText(span!.start, span!.end)}`);
  const when = scope === 'day' ? ` am ${fmtDate(day)}` : scope === 'from' ? ` ab ${fmtDate(day)}` : '';

  return (
    <Dialog title={team ? team.name : 'Team bilden'} onClose={onClose} footer={<>
      {team && !team.fixed && <button className="btn push-left" disabled={busy || (scope !== 'all' && !inside)} onClick={() => act(() => data.saveTeam(teamParts(team, scope, day, old!, []), team), `${team.name}${when} aufgelöst`)}>Auflösen{when}</button>}
      <button className="btn" onClick={onClose}>{team?.fixed ? 'Schließen' : 'Abbrechen'}</button>
      {!team?.fixed && <button className="btn primary" disabled={!ready} onClick={save}>{team ? 'Speichern' : 'Team bilden'}</button>}
    </>}>
      {team && <p className="big">{spanText(startOfDay(old!.start), old!.end)}</p>}
      {team?.fixed && <p className="hint">Die Mitglieder gehören unterschiedlich lange zu diesem Team. Die Besetzung wird deshalb in Field Service gepflegt.</p>}
      {!team && <div className="pick-row" role="radiogroup" aria-label="Zeitraum">{([['day', 'Nur dieser Tag'], ['week', 'Ganze Woche'], ['free', 'Zeitraum wählen']] as const).map(([v, name]) => <label key={v}><input type="radio" name="team-period" checked={period === v} onChange={() => setPeriod(v)} />{name}</label>)}</div>}
      {team && !team.fixed && long && <div className="pick-row" role="radiogroup" aria-label="Änderung gilt">{([['all', 'Ganzer Zeitraum'], ['day', 'Nur an einem Tag'], ['from', 'Ab einem Tag']] as [Scope, string][]).map(([v, name]) => <label key={v}><input type="radio" name="team-scope" checked={scope === v} onChange={() => setScope(v)} />{name}</label>)}</div>}
      {scope !== 'all' && <Field label={scope === 'day' ? 'Tag *' : 'Ab *'} hint={inside ? undefined : 'Der Tag liegt nicht im Zeitraum des Teams.'}>{(id) => <input id={id} type="date" min={isoDay(scope === 'from' ? addDays(old!.start, 1) : old!.start)} max={isoDay(addDays(old!.end, -1))} value={dayText} onChange={(e) => setDayText(e.target.value)} />}</Field>}
      {!team?.fixed && scope === 'all' && period === 'free' && <div className="row">
        <Field label="Von *">{(id) => <input id={id} type="date" value={first} onChange={(e) => setFirst(e.target.value)} />}</Field>
        <Field label="Bis einschließlich *" hint={first && last && first > last ? 'Das Ende liegt vor dem Beginn.' : undefined}>{(id) => <input id={id} type="date" min={first} value={last} onChange={(e) => setLast(e.target.value)} />}</Field>
      </div>}
      {!team?.fixed && <p className="muted">{span && !team && `${spanText(span.start, span.end)}. `}Wähle mindestens zwei Personen.{team && ' Schon geplante Termine bleiben bei den bisherigen Personen.'}</p>}
      {load.error && <Failed text={load.error} retry={load.reload} />}
      {clash && <p className="hint">{team.name} ist in diesem Zeitraum schon anders besetzt: {spanText(startOfDay(new Date(clash.start)), new Date(clash.end))}. Verkürze den Zeitraum.</p>}
      {missing.length > 0 && <p className="hint">{missing.map((p) => `${p.name} gehört schon zu ${takenText(taken(p.id)!)}`).join('. ')}.</p>}
      <ul className="team-pick">{known.map((p) => {
        const other = taken(p.id), on = chosen.includes(p.id), away = load.data?.off.find((a) => a.resourceId === p.id);
        return (
          <li key={p.id}>
            <label><input type="checkbox" checked={on} disabled={!!other || team?.fixed} onChange={(e) => setIds(e.target.checked ? [...ids, p.id] : ids.filter((x) => x !== p.id))} /><span>{p.name}{(other || away) && <small>{other ? `schon in ${takenText(other)}` : `abwesend: ${away!.name}, ${fmtDate(away!.start)}${fmtDate(away!.start) === fmtDate(away!.end) ? '' : ` bis ${fmtDate(away!.end)}`}`}</small>}</span></label>
            {on && <label className="lead"><input type="radio" name="team-lead" checked={leader === p.id} disabled={team?.fixed} onChange={() => setLead(p.id)} />Leitung</label>}
          </li>);
      })}</ul>
      {team && next && scope === 'all' && <button className="link" disabled={busy || members.length < 2} onClick={() => act(() => data.saveTeam([{ ...next, members }]), `Team übernommen: ${spanText(next.start, next.end)}`)}>Besetzung auch für {spanText(next.start, next.end)} übernehmen</button>}
    </Dialog>
  );
}
