import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { AddRegular } from '@fluentui/react-icons';
import { AppContext, errorText, type AppContextValue, type Route, type SectionId } from './app-context';
import { APP_NAME } from './config';
import { loadProvider } from './data';
import type { DataProvider } from './data/provider';
import type { Me } from './types';
import { Avatar, Failed, Loading } from './ui';
import { NewTicketDialog } from './components/NewTicketDialog';
import { Start } from './sections/Start';
import { Inbox } from './sections/Inbox';
import { Tickets } from './sections/Tickets';
import { Orders } from './sections/Orders';
import { Board } from './sections/Board';
import { TicketView } from './TicketView';

const MENU: { id: SectionId; label: string }[] = [
  { id: 'start', label: 'Start' }, { id: 'inbox', label: 'Eingang' }, { id: 'tickets', label: 'Tickets' }, { id: 'orders', label: 'Aufträge' }, { id: 'board', label: 'Plantafel' },
];

export default function App() {
  const [session, setSession] = useState<{ data: DataProvider; me: Me }>();
  const [error, setError] = useState('');
  const [ticket, setTicket] = useState<string>();
  const [focus, setFocus] = useState<string>();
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
  const go = useCallback((r: Route) => {
    if (r.to === 'ticket') { setTicket(r.id); return; }
    setTicket(undefined);
    if (r.to === 'board') setFocus(r.workOrderId);
    // Erst nach dem Schließen der Ticketebene springen, vorher ist die Seite gesperrt
    setTimeout(() => document.getElementById(r.to)?.scrollIntoView({ behavior: matchMedia('(prefers-reduced-motion: reduce)').matches ? 'auto' : 'smooth' }));
  }, []);
  const ctx = useMemo<AppContextValue | null>(() => (session ? { ...session, go, notify, version, refresh } : null), [session, go, notify, version, refresh]);

  if (error) return <div className="boot"><Failed text={error} retry={() => location.reload()} /></div>;
  if (!ctx) return <div className="boot"><img src="./modus-logo.svg" alt="" width={56} /><Loading rows={2} /></div>;

  return (
    <AppContext value={ctx}>
      <div className="onepage" inert={!!ticket}>
        <TopBar name={ctx.me.name} go={go} onCreate={() => setCreate(true)} />
        <main>
          <Start />
          <Inbox />
          <Tickets />
          <Orders />
          <Board focusWorkOrder={focus} />
        </main>
        {ctx.data.demo && <p className="demo-bar">{APP_NAME} mit Beispieldaten. Es ist keine Umgebung verbunden.</p>}
      </div>
      {ticket && <TicketView key={ticket} id={ticket} onClose={() => setTicket(undefined)} />}
      {create && <NewTicketDialog onClose={() => setCreate(false)} />}
      {toast && <div className={`toast ${toast.tone}`} role={toast.tone === 'error' ? 'alert' : 'status'}>{toast.text}</div>}
    </AppContext>
  );
}

function TopBar({ name, go, onCreate }: { name: string; go: (r: Route) => void; onCreate: () => void }) {
  const [active, setActive] = useState<SectionId>('start');
  const nav = useRef<HTMLElement>(null);
  useEffect(() => {
    // Der Bereich, der die Bildschirmmitte schneidet, ist im Menü markiert
    const io = new IntersectionObserver((es) => es.forEach((e) => e.isIntersecting && setActive(e.target.id as SectionId)), { rootMargin: '-45% 0px -54% 0px' });
    MENU.forEach((m) => io.observe(document.getElementById(m.id)!));
    return () => io.disconnect();
  }, []);
  useEffect(() => {
    const b = nav.current?.querySelector<HTMLElement>('[aria-current]');
    if (b) nav.current!.scrollTo({ left: b.offsetLeft - nav.current!.clientWidth / 2 + b.clientWidth / 2 });
  }, [active]);
  return (
    <header className="topbar">
      <img src="./modus-logo.svg" alt="MODUS Consult" width={40} height={40} />
      <nav ref={nav} aria-label="Hauptmenü">
        {MENU.map((m) => <button key={m.id} aria-current={active === m.id ? 'true' : undefined} onClick={() => go({ to: m.id } as Route)}>{m.label}</button>)}
      </nav>
      <button className="btn accent" onClick={onCreate}><AddRegular />Neues Ticket</button>
      <span title={name}><Avatar name={name} /></span>
    </header>
  );
}
