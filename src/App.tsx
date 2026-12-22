import { useCallback, useEffect, useMemo, useState } from 'react';
import { CalendarLtrRegular, MailInboxRegular, TicketDiagonalRegular } from '@fluentui/react-icons';
import { AppContext, errorText, type AppContextValue, type Route } from './app-context';
import { APP_NAME } from './config';
import { loadProvider } from './data';
import type { DataProvider } from './data/provider';
import type { Me } from './types';
import { Avatar, Failed, Loading } from './ui';
import { InboxPage } from './pages/InboxPage';
import { TicketsPage } from './pages/TicketsPage';
import { TicketPage } from './pages/TicketPage';
import { BoardPage } from './pages/BoardPage';

const NAV = [
  { page: 'inbox', label: 'Eingang', icon: <MailInboxRegular /> },
  { page: 'tickets', label: 'Tickets', icon: <TicketDiagonalRegular /> },
  { page: 'board', label: 'Plantafel', icon: <CalendarLtrRegular /> },
] as const;

export default function App() {
  const [session, setSession] = useState<{ data: DataProvider; me: Me }>();
  const [error, setError] = useState('');
  const [route, setRoute] = useState<Route>({ page: 'inbox' });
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
  const ctx = useMemo<AppContextValue | null>(() => (session ? { ...session, go: setRoute, notify } : null), [session, notify]);

  if (error) return <div className="boot"><Failed text={error} retry={() => location.reload()} /></div>;
  if (!ctx) return <div className="boot"><img src="./modus-logo.svg" alt="" width={56} /><Loading rows={2} /></div>;

  const current = route.page === 'ticket' ? 'tickets' : route.page;
  return (
    <AppContext value={ctx}>
      <div className="shell">
        <nav className="rail" aria-label="Hauptnavigation">
          <img src="./modus-logo.svg" alt="MODUS Consult" width={40} height={40} />
          {NAV.map((n) => (
            <button key={n.page} className={current === n.page ? 'active' : ''} aria-current={current === n.page ? 'page' : undefined} onClick={() => setRoute({ page: n.page })}>
              {n.icon}<span>{n.label}</span>
            </button>
          ))}
          <span className="rail-user" title={ctx.me.name}><Avatar name={ctx.me.name} /></span>
        </nav>
        <main>
          {ctx.data.demo && <div className="demo-bar">{APP_NAME} mit Beispieldaten. Es ist keine Umgebung verbunden.</div>}
          {route.page === 'inbox' && <InboxPage />}
          {route.page === 'tickets' && <TicketsPage />}
          {route.page === 'ticket' && <TicketPage key={route.id} id={route.id} />}
          {route.page === 'board' && <BoardPage focusWorkOrder={route.workOrderId} />}
        </main>
      </div>
      {toast && <div className={`toast ${toast.tone}`} role={toast.tone === 'error' ? 'alert' : 'status'}>{toast.text}</div>}
    </AppContext>
  );
}
