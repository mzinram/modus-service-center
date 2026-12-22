import { useState, type ReactNode } from 'react';
import { AddRegular, BookOpenRegular, CheckmarkCircleRegular, DismissRegular, LinkRegular, SearchRegular } from '@fluentui/react-icons';
import { useAction, useApp, useDebounced, useLoad } from '../app-context';
import { fmtDate } from '../format';
import type { Article, LinkedArticle, NewArticle, Ticket } from '../types';
import { Dialog, Empty, Failed, Field, Loading } from '../ui';
import { HtmlFrame } from './HtmlFrame';
import { articleReady, draftOf, type ResolveKnowledge } from './knowledge-draft';

const Tags = ({ a }: { a: Article }) => <>{!a.published && <span className="tag tag-amber">{a.stateName}</span>}{a.internal && <span className="tag tag-gray">Intern</span>}</>;
const Row = ({ a, usage, onOpen, children }: { a: Article; usage?: number; onOpen: () => void; children?: ReactNode }) => (
  <li className={usage === 2 ? 'solved' : ''}>
    <button className="article" onClick={onOpen} aria-label={`Artikel ${a.title} öffnen`}><BookOpenRegular />
      <span><strong>{a.title}</strong>{a.summary && <small>{a.summary}</small>}<span className="article-tags">{usage === 2 && <span className="tag tag-green">Hat das Problem gelöst</span>}{usage === 3 && <span className="tag tag-blue">Aus diesem Ticket entstanden</span>}<Tags a={a} /></span></span></button>
    <span className="article-actions">{children}</span>
  </li>
);

/** Wissen am Ticket: verknüpfte Artikel, Vorschläge und Suche; Artikel öffnen sich als Overlay */
export function KnowledgePane({ t, linked, error, reload }: { t: Ticket; linked?: LinkedArticle[]; error?: string; reload: () => void }) {
  const { data } = useApp();
  const { busy, run } = useAction();
  const active = t.state === 0;
  const [q, setQ] = useState('');
  const [show, setShow] = useState<string>();
  const [create, setCreate] = useState(false);
  const dq = useDebounced(q.trim());
  const found = useLoad(() => (dq ? data.searchArticles(dq) : data.suggestArticles(t.title)), `${t.title}|${dq}`);
  const used = new Set(linked?.map((l) => l.article.id));
  const rows = found.data?.filter((a) => !used.has(a.id));
  const act = async (fn: () => Promise<unknown>, ok: string) => { if (await run(fn, ok)) { reload(); return true; } return false; };
  const link = (a: Article, usage = 1) => act(() => data.linkArticle(t.id, a.id, usage), usage === 2 ? 'Als Lösung verknüpft' : 'Artikel verknüpft');
  const open = show ? linked?.find((l) => l.article.id === show) : undefined;
  return <>
    <section>
      <div className="line"><h2>Am Ticket</h2>{active && <button className="btn" onClick={() => setCreate(true)}><AddRegular />Neuer Artikel</button>}</div>
      {error ? <Failed text={error} retry={reload} /> : !linked ? <Loading rows={3} /> : !linked.length ? <Empty title="Noch kein Wissen verknüpft">{active ? 'Übernimm einen Artikel aus der Suche oder halte neues Wissen fest.' : undefined}</Empty>
        : <ul className="articles">{linked.map((l) => (
          <Row key={l.id} a={l.article} usage={l.usage} onOpen={() => setShow(l.article.id)}>
            {active && <>{l.usage !== 3 && <button className="btn small" disabled={busy} aria-pressed={l.usage === 2} onClick={() => act(() => data.setArticleUsage(l.id, l.usage === 2 ? 1 : 2), l.usage === 2 ? 'Nur noch Referenz' : 'Als Lösung markiert')}><CheckmarkCircleRegular />{l.usage === 2 ? 'Doch nicht' : 'Hat geholfen'}</button>}
              <button className="icon-btn" disabled={busy} title="Verknüpfung lösen" aria-label={`Verknüpfung mit ${l.article.title} lösen`} onClick={() => act(() => data.unlinkArticle(l.id), 'Verknüpfung gelöst')}><DismissRegular /></button></>}
          </Row>))}</ul>}
    </section>
    <section>
      <h2>{dq ? 'Suchergebnisse' : 'Vorschläge zum Ticket'}</h2>
      <div className="search"><SearchRegular /><input type="search" aria-label="Wissen durchsuchen" placeholder="Wissensartikel suchen" value={q} onChange={(e) => setQ(e.target.value)} /></div>
      {found.error ? <Failed text={found.error} retry={found.reload} /> : !rows ? <Loading rows={3} /> : !rows.length ? <p className="muted">{dq ? 'Kein veröffentlichter Artikel passt dazu.' : 'Zum Titel des Tickets passt kein Artikel. Suche nach einem anderen Begriff.'}</p>
        : <ul className="articles">{rows.map((a) => <Row key={a.id} a={a} onOpen={() => setShow(a.id)}>{active && <button className="btn small" disabled={busy} onClick={() => link(a)}><LinkRegular />Verknüpfen</button>}</Row>)}</ul>}
    </section>
    {show && <ArticleDialog id={show} onClose={() => setShow(undefined)} footer={active && open?.usage !== 3 && open?.usage !== 2 ? <>
      {!open && <button className="btn" disabled={busy || !linked} onClick={() => found.data?.some((a) => a.id === show) && link(found.data.find((a) => a.id === show)!)}><LinkRegular />Verknüpfen</button>}
      <button className="btn primary" disabled={busy || !linked} onClick={async () => { const a = found.data?.find((x) => x.id === show); if (open ? await act(() => data.setArticleUsage(open.id, 2), 'Als Lösung markiert') : a && await link(a, 2)) setShow(undefined); }}><CheckmarkCircleRegular />Hat geholfen</button></> : undefined} />}
    {create && <NewArticleDialog t={t} onClose={() => setCreate(false)} onDone={() => { setCreate(false); reload(); }} />}
  </>;
}

export function ArticleDialog({ id, footer, onClose }: { id: string; footer?: ReactNode; onClose: () => void }) {
  const { data } = useApp();
  const r = useLoad(() => data.article(id), id);
  const a = r.data;
  return (
    <Dialog title={a?.title ?? 'Wissensartikel'} onClose={onClose} wide footer={footer || undefined}>
      {r.error ? <Failed text={r.error} retry={r.reload} /> : !a ? <Loading rows={6} /> : <>
        <p className="article-tags"><span className="muted">{[a.number, a.version && `Version ${a.version}`, `geändert am ${fmtDate(a.modifiedOn)}`].filter(Boolean).join(' · ')}</span><Tags a={a} /></p>
        {a.html.trim() ? <HtmlFrame html={a.html} title="Inhalt des Artikels" /> : <p className="muted">Dieser Artikel hat noch keinen Inhalt.</p>}
        {/<img\b(?![^>]*src=["']data:)/i.test(a.html) && <p className="muted">Bilder werden hier nicht angezeigt.</p>}
      </>}
    </Dialog>
  );
}

function ArticleFields({ value: d, onChange }: { value: NewArticle; onChange: (d: NewArticle) => void }) {
  const set = (p: Partial<NewArticle>) => onChange({ ...d, ...p });
  return <>
    <p className="hint">Schreibe allgemein, ohne Kundennamen und persönliche Angaben. Der Artikel wird als Entwurf angelegt und erscheint erst nach der Veröffentlichung in der Suche.</p>
    <Field label="Titel des Artikels *">{(id) => <input id={id} maxLength={255} value={d.title} onChange={(e) => set({ title: e.target.value })} />}</Field>
    <Field label="Problem">{(id) => <textarea id={id} rows={4} value={d.problem} onChange={(e) => set({ problem: e.target.value })} />}</Field>
    <Field label="Lösungsweg *">{(id) => <textarea id={id} rows={5} value={d.solution} onChange={(e) => set({ solution: e.target.value })} />}</Field>
    <Field label="Schlagwörter" hint="Mit Komma trennen, sie helfen bei der Suche">{(id) => <input id={id} maxLength={500} value={d.keywords} onChange={(e) => set({ keywords: e.target.value })} />}</Field>
    <label className="tick"><input type="checkbox" checked={d.review} onChange={(e) => set({ review: e.target.checked })} />Gleich zur Prüfung geben</label>
    <label className="tick"><input type="checkbox" checked={d.internal} onChange={(e) => set({ internal: e.target.checked })} />Nur für interne Nutzung</label>
  </>;
}

function NewArticleDialog({ t, onClose, onDone }: { t: Ticket; onClose: () => void; onDone: () => void }) {
  const { data } = useApp();
  const { busy, run } = useAction();
  const [d, setD] = useState(() => draftOf(t));
  return (
    <Dialog title="Neuer Wissensartikel" onClose={onClose} wide footer={<><button className="btn" onClick={onClose}>Abbrechen</button>
      <button className="btn primary" disabled={busy || !articleReady(d)} onClick={async () => { if (await run(() => data.createArticle(t.id, d), 'Artikel angelegt und verknüpft')) onDone(); }}>Artikel anlegen</button></>}>
      <ArticleFields value={d} onChange={setD} />
    </Dialog>
  );
}

/** Abschnitt „Wissen“ beim Lösen des Tickets */
export function ResolveKnowledgeFields({ t, linked, solution, value: k, onChange }: { t: Ticket; linked: LinkedArticle[]; solution: string; value: ResolveKnowledge; onChange: (k: ResolveKnowledge) => void }) {
  const { data } = useApp();
  const [show, setShow] = useState<string>();
  const found = useLoad(() => data.suggestArticles(t.title), t.title);
  const own = linked.filter((l) => l.usage !== 3).map((l) => l.article);
  const list = [...own, ...(found.data ?? []).filter((a) => !linked.some((l) => l.article.id === a.id)).slice(0, 4)];
  const toggle = (id: string) => { const helped = new Set(k.helped); if (!helped.delete(id)) helped.add(id); onChange({ ...k, helped }); };
  return (
    <fieldset className="resolve-knowledge"><legend>Wissen</legend>
      {list.length > 0 && <><p className="muted">Welche Artikel haben geholfen?</p>
        <ul>{list.map((a) => <li key={a.id}><label className="tick"><input type="checkbox" checked={k.helped.has(a.id)} onChange={() => toggle(a.id)} />{a.title}</label><button type="button" className="icon-btn" aria-label={`Artikel ${a.title} ansehen`} onClick={() => setShow(a.id)}><BookOpenRegular /></button></li>)}</ul></>}
      <label className="tick"><input type="checkbox" checked={!!k.draft} onChange={(e) => onChange({ ...k, draft: e.target.checked ? draftOf(t, solution) : undefined })} />Aus der Lösung einen neuen Wissensartikel machen</label>
      {k.draft && <ArticleFields value={k.draft} onChange={(draft) => onChange({ ...k, draft })} />}
      {show && <ArticleDialog id={show} onClose={() => setShow(undefined)} />}
    </fieldset>
  );
}
