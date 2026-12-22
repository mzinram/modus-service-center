import { DAY_TEAM, PHASE } from '../config';
import type { Booking } from '../types';

export const RESOURCE_COLORS = ['#1d5b94', '#a51164', '#198754', '#b86a10', '#5e7198', '#0f7f8f'];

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
/** Nächste freie Nummer für ein Tagesteam */
export const nextTeamName = (names: string[]) => `${DAY_TEAM} ${Math.max(0, ...names.map((x) => Number(/(\d+)$/.exec(x)?.[1] ?? 0))) + 1}`;
