import type { DayTeam, Resource } from '../types';
import { crewText } from './plan';

/** Auswahl aus den Teams des Tages und allen Ressourcen */
export const WhoOptions = ({ teams, resources }: { teams: DayTeam[]; resources: Resource[] }) => <>
  {teams.length > 0 && <optgroup label="Teams des Tages">{teams.map((t) => <option key={t.id} value={t.id}>{t.name}: {crewText(t)}</option>)}</optgroup>}
  <optgroup label="Ressourcen">{resources.filter((r) => !teams.some((t) => t.id === r.id)).map((r) => <option key={r.id} value={r.id}>{r.name}</option>)}</optgroup>
</>;
