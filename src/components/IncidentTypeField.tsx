import type { IncidentType } from '../types';
import { Field } from '../ui';

interface Props { types: IncidentType[]; value: string; onChange: (id: string) => void; /** Mit Kundenanlage verlangt Field Service einen Vorfalltyp */ required?: boolean; hint?: string }
export const IncidentTypeField = ({ types, value, onChange, required, hint = 'Bringt Aufgaben und Produkte mit' }: Props) => (
  <Field label={required ? 'Vorfalltyp *' : 'Vorfalltyp'} hint={value ? hint : required ? 'Mit einer Kundenanlage ist der Vorfalltyp Pflicht.' : undefined}>{(id) => (
    <select id={id} value={value} onChange={(e) => onChange(e.target.value)}>
      <option value="">{required ? 'Bitte wählen' : 'Ohne'}</option>{types.map((x) => <option key={x.id} value={x.id}>{x.name}</option>)}
    </select>)}</Field>
);
