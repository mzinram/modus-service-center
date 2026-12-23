import { useCallback, useEffect, useMemo, useRef, useState, type ReactNode } from 'react';
import { AddRegular, ArrowLeftRegular, CalendarLtrRegular, GanttChartRegular } from '@fluentui/react-icons';
import { AppContext, errorText, type AppContextValue, type Route } from './app-context';
import { APP_NAME } from './config';
import { loadProvider } from './data';
import type { DataProvider } from './data/provider';
import type { Me } from './types';
import { Avatar, Failed, Loading } from './ui';
import { RunningChip } from './components/TimeClock';
import { NewTicketDialog } from './components/NewTicketDialog';
import { Start } from './sections/Start';
import { Inbox } from './sections/Inbox';
import { Tickets } from './sections/Tickets';
import { Orders } from './sections/Orders';
import { Board } from './sections/Board';
import { TicketView } from './TicketView';

const TITLE = { start: 'Start', inbox: 'Eingang', tickets: 'Tickets', orders: 'Aufträge', board: 'Plantafel', projects: 'Projekte', ticket: 'Ticket' };
const keyOf = (r: Route) => (r.to === 'ticket' ? `ticket-${r.id}` : r.to);

export default function App() {
  const [session, setSession] = useState<{ data: DataProvider; me: Me }>();
  const [error, setError] = useState('');
  // Weg durch die App: unten liegt immer der Start, oben die sichtbare Ansicht
  const [path, setPath] = useState<Route[]>([{ to: 'start' }]);
  const [version, setVersion] = useState(0);
  const [create, setCreate] = useState(false);
  const [toast, setToast] = useState<{ text: string; tone: 'ok' | 'error' }>();

  useEffect(() => {
    let live = true;
    loadProvider().then(async (data) => ({ data, me: await data.me() })).then((s) => live && setSession(s), (e) => live && setError(errorText(e)));
    return () => { live = false; };
  }, []);
  useEffect(() => {
    if (!toast) return;
    const t = setTimeout(() => setToast(undefined), toast.tone === 'error' ? 9000 : 3500);
    return () => clearTimeout(t);
  }, [toast]);

  const notify = useCallback((text: string, tone: 'ok' | 'error' = 'ok') => setToast({ text, tone }), []);
  const refresh = useCallback(() => setVersion((v) => v + 1), []);
  const go = useCallback((r: Route) => setPath((p) => {
    // Liegt das Ziel schon auf dem Weg, geht es dorthin zurück statt im Kreis
    const at = p.findIndex((x) => keyOf(x) === keyOf(r));
    return at < 0 ? [...p, r] : [...p.slice(0, at), r];
  }), []);
  const back = useCallback(() => setPath((p) => (p.length > 1 ? p.slice(0, -1) : p)), []);
  const ctx = useMemo<AppContextValue | null>(() => (session ? { ...session, go, notify, version, refresh } : null), [session, go, notify, version, refresh]);

  const top = path[path.length - 1];
  if (error) return <div className="boot"><Failed text={error} retry={() => location.reload()} /></div>;
  if (!ctx) return <div className="boot"><img src="./modus-logo.svg" alt="" width={56} /><Loading rows={2} /></div>;

  return (
    <AppContext value={ctx}>
      <div className="app">
        <header className="topbar">
          <button className="brand" onClick={() => go({ to: 'start' })} aria-label="Zum Start"><img src="./modus-logo.svg" alt="" width={40} height={40} /><strong>{APP_NAME}</strong></button>
          {path.length > 1 && <button className="btn ghosty" onClick={back} aria-label={`Zurück zu ${TITLE[path[path.length - 2].to]}`}><ArrowLeftRegular />{TITLE[path[path.length - 2].to]}</button>}
          <RunningChip hideFor={top.to === 'ticket' ? top.id : undefined} />
          {top.to === 'start' && <button className="btn ghosty push to-board" aria-label="Projekte" onClick={() => go({ to: 'projects' })}><GanttChartRegular /><span>Projekte</span></button>}
          {top.to === 'start' && <button className="btn ghosty to-board" aria-label="Plantafel" onClick={() => go({ to: 'board' })}><CalendarLtrRegular /><span>Plantafel</span></button>}
          <button className="btn accent push" onClick={() => setCreate(true)}><AddRegular />Neues Ticket</button>
          <span title={ctx.me.name}><Avatar name={ctx.me.name} /></span>
        </header>
        <main>{path.map((r, i) => (
          <Screen key={keyOf(r)} shown={i === path.length - 1}>
            {r.to === 'start' && <><Start />{ctx.data.demo && <p className="demo-bar">{APP_NAME} mit Beispieldaten. Es ist keine Umgebung verbunden.</p>}</>}
            {r.to === 'inbox' && <Inbox />}
            {r.to === 'tickets' && <Tickets filter={r.filter} />}
            {r.to === 'orders' && <Orders />}
            {r.to === 'board' && <Board focus={r.itemId} day={r.day} />}
            {r.to === 'projects' && <Board byProject />}
            {r.to === 'ticket' && <TicketView id={r.id} />}
          </Screen>))}</main>
      </div>
      {create && <NewTicketDialog onClose={() => setCreate(false)} />}
      {toast && <Toast {...toast} />}
    </AppContext>
  );
}

/** Als Popover liegt die Meldung auch über einem offenen Dialog, sonst bliebe ein Fehler beim Speichern unsichtbar. */
function Toast({ text, tone }: { text: string; tone: 'ok' | 'error' }) {
  const ref = useRef<HTMLDivElement>(null);
  useEffect(() => { const el = ref.current!; el.showPopover(); return () => { if (el.isConnected) el.hidePopover(); }; }, [text, tone]);
  return <div ref={ref} popover="manual" className={`toast ${tone}`} role={tone === 'error' ? 'alert' : 'status'}>{text}</div>;
}

/** Verdeckte Ansichten bleiben bestehen, damit Filter, Suche und Scrollposition beim Zurückgehen erhalten sind. */
function Screen({ shown, children }: { shown: boolean; children: ReactNode }) {
  const ref = useRef<HTMLDivElement>(null);
  useEffect(() => { if (shown) ref.current?.focus({ preventScroll: true }); }, [shown]);
  return <div ref={ref} className={`screen${shown ? '' : ' behind'}`} inert={!shown} tabIndex={-1}>{children}</div>;
}
