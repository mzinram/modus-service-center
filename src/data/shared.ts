import { PHASE, TEAM_NAMES } from '../config';
import type { Booking, TeamPart } from '../types';

export const RESOURCE_COLORS = ['#1d5b94', '#a51164', '#198754', '#b86a10', '#5e7198', '#0f7f8f'];

/** Acht unterscheidbare Farben. Ein Projekt behält seine, weil die Reihenfolge der Anlage nie wechselt. */
export const PROJECT_COLORS = ['#257de0', '#f47230', '#00b894', '#f2a600', '#ee7fac', '#008a17', '#6a4ce2', '#ec4647'];

const STOP = new Set('aber alle auch auf aus bei beim das dem den der des die dies diese ein eine einem einen einer eines fehlt für frage geht hat ich ihr im in ist keine kein kunde mehr mit nach nicht noch nur oder problem sehr sich sie sind über um und uns von vor weiter wie wir wird zu zum zur the and for with from not'.split(' '));
/** Aussagekräftige Wörter eines Textes für die Artikelsuche, die längsten zuerst */
export const keywordsOf = (text: string) => [...new Set(text.toLowerCase().split(/[^\p{L}\p{N}]+/u))].filter((w) => w.length > 3 && !STOP.has(w)).sort((a, b) => b.length - a.length).slice(0, 6);
const esc = (t: string) => t.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');
const paragraphs = (t: string) => t.trim().split(/\n{2,}/).map((p) => `<p>${esc(p).replace(/\n/g, '<br>')}</p>`).join('');
export const articleHtml = (problem: string, solution: string) => `${problem.trim() && `<h2>Problem</h2>${paragraphs(problem)}`}<h2>Lösung</h2>${paragraphs(solution)}`;

/** Regeln für Buchungen eines Teams, gleich für Dataverse und Beispieldaten */
export function checkTeamMove(b: Booking, resourceId: string) {
  if (!b.mates?.length) return;
  if (resourceId !== b.resourceId) throw new Error('Das ist ein Termin des Teams. Er lässt sich nur im Team verschieben. Storniere ihn, um den Auftrag anders zu vergeben.');
  if (b.mates.some((m) => m.phase !== PHASE.scheduled)) throw new Error('Ein Teammitglied hat den Einsatz schon begonnen. Die Zeit ist deshalb gesperrt.');
}
/** Teams für einen Tag und für längere Zeiträume heißen verschieden */
export const teamPrefix = (p: TeamPart) => (p.end.getTime() - p.start.getTime() > 26 * 3600_000 ? TEAM_NAMES.longer : TEAM_NAMES.day);
/** Nächste freie Nummer für ein Team */
export const nextTeamName = (prefix: string, names: string[]) => `${prefix} ${Math.max(0, ...names.map((x) => Number(/(\d+)$/.exec(x)?.[1] ?? 0))) + 1}`;

/** Farbe nach der Projektnummer (die erste in Presales endet auf 1004), damit sie auch bleibt, wenn andere Projekte gelöscht werden */
export const projectColor = (number: string | undefined, index: number) => PROJECT_COLORS[(/\d+$/.test(number ?? '') ? Number(/\d+$/.exec(number!)![0]) - 4 : index) % PROJECT_COLORS.length];
