import { PersonSupportRegular, WrenchRegular } from '@fluentui/react-icons';
import { kindOf } from './plan';

/** Schraubenschlüssel für Arbeitsaufträge, Person mit Headset für Serviceaktivitäten */
export function KindIcon({ item }: { item: Parameters<typeof kindOf>[0] }) {
  const kind = kindOf(item);
  if (kind === 'service') return <PersonSupportRegular className="kind-icon service" aria-label="Serviceaktivität" />;
  return kind ? <WrenchRegular className="kind-icon order" aria-label="Arbeitsauftrag" /> : null;
}
