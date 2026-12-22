import type { NewArticle, Ticket } from '../types';

export const draftOf = (t: Ticket, solution = ''): NewArticle => ({ title: t.title, problem: t.description ?? '', solution, keywords: '', internal: true, review: true });
export const articleReady = (d: NewArticle) => !!d.title.trim() && !!d.solution.trim();
/** Wissen beim Lösen: welche Artikel geholfen haben und ob aus der Lösung ein neuer Artikel wird */
export interface ResolveKnowledge { helped: Set<string>; draft?: NewArticle }
export const knowledgeReady = (k: ResolveKnowledge) => !k.draft || articleReady(k.draft);
