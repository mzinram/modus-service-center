import type { Sla, Ticket } from './types';

/** Status der Messung in Dataverse (slakpiinstance.status) */
export const SLA_STATUS = { running: 0, missed: 1, warning: 2, paused: 3, met: 4, canceled: 5 } as const;
export type SlaState = 'ok' | 'warn' | 'late' | 'paused' | 'met' | 'missed';

/**
 * Stand einer Messung. Dataverse setzt Warnung und Ablauf über einen Flow mit etwas Verzug,
 * deshalb entscheidet bei laufenden Messungen die Uhrzeit.
 */
export function slaState(x: Sla, t: Pick<Ticket, 'state' | 'firstResponse'>, now: number): SlaState | undefined {
  if (x.status === SLA_STATUS.met) return 'met';
  const done = x.kind === 'response' && t.firstResponse;
  if (done || t.state !== 0) {
    if (x.status === SLA_STATUS.missed) return 'missed';
    // Die Bestätigung von Dataverse steht noch aus. Bei abgebrochenen Tickets zählt nichts mehr.
    return done || (t.state === 1 && x.kind === 'resolve') ? (x.due && Date.parse(x.due) < now ? 'missed' : 'met') : undefined;
  }
  if (x.status === SLA_STATUS.paused) return 'paused';
  if (x.status === SLA_STATUS.missed || (x.due && Date.parse(x.due) <= now)) return 'late';
  return x.status === SLA_STATUS.warning || (x.warn && Date.parse(x.warn) <= now) ? 'warn' : 'ok';
}

/** „45 Min.“, „7 Std. 45 Min.“, ab zwei Tagen „3 Tage 4 Std.“ */
export function span(ms: number) {
  const min = Math.max(0, Math.floor(Math.abs(ms) / 60000)), d = Math.floor(min / 1440), h = Math.floor((min % 1440) / 60);
  if (d >= 2) return `${d} Tage${h && d < 14 ? ` ${h} Std.` : ''}`;
  const hours = Math.floor(min / 60), m = min % 60;
  return [hours && `${hours} Std.`, (m || !hours) && `${m} Min.`].filter(Boolean).join(' ');
}

export function slaText(x: Sla, state: SlaState, now: number) {
  const left = x.due ? span(Date.parse(x.due) - now) : '';
  return { ok: `noch ${left}`, warn: `nur noch ${left}`, late: `eskaliert seit ${left}`, paused: 'angehalten', met: 'eingehalten', missed: 'nicht eingehalten' }[state];
}
