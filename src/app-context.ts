import { createContext, useCallback, useContext, useEffect, useRef, useState } from 'react';
import type { DataProvider } from './data/provider';
import type { Me, TicketScope } from './types';

/** Vorauswahl der Ticketliste, z. B. aus einem Diagramm; eine leere Kunden-ID heißt „ohne Kunde“ */
export interface TicketFilter { scope?: TicketScope; status?: number; customer?: { id: string; name: string } }

export type Route =
  | { to: 'start' | 'inbox' | 'orders' }
  | { to: 'tickets'; filter?: TicketFilter }
  | { to: 'board'; /** Arbeitsauftrag oder Serviceaktivität, die gezeigt werden soll */ itemId?: string; /** Tag, an dem sich die Plantafel öffnet */ day?: string }
  | { to: 'projects' }
  | { to: 'ticket'; id: string };

export interface AppContextValue {
  data: DataProvider;
  me: Me;
  go: (r: Route) => void;
  notify: (text: string, tone?: 'ok' | 'error') => void;
  /** zählt nach jeder gespeicherten Änderung hoch, damit alle Bereiche der Seite neu laden */
  version: number;
  refresh: () => void;
}
export const AppContext = createContext<AppContextValue | null>(null);
export const useApp = () => useContext(AppContext)!;

export const errorText = (e: unknown) => (e instanceof Error && e.message ? e.message : 'Unbekannter Fehler');

/** Lädt Daten, verwirft überholte Antworten und behält beim Neuladen den alten Stand. Mit `live` auch nach jeder Änderung in der App. */
export function useLoad<T>(load: () => Promise<T>, key: string, live = false) {
  const version = useContext(AppContext)?.version;
  const stamp = live ? version : 0;
  const [state, setState] = useState<{ key: string; data?: T; error?: string }>({ key: '' });
  const [tick, setTick] = useState(0);
  const loadRef = useRef(load);
  useEffect(() => { loadRef.current = load; });
  useEffect(() => {
    let current = true;
    loadRef.current().then(
      (data) => current && setState({ key, data }),
      (e) => current && setState({ key, error: errorText(e) }),
    );
    return () => { current = false; };
  }, [key, tick, stamp]);
  const reload = useCallback(() => setTick((t) => t + 1), []);
  const current = state.key === key;
  return { data: current ? state.data : undefined, error: current ? state.error : undefined, loading: !current, reload, /** voriger Stand, solange der neue lädt */ stale: current ? undefined : state };
}

/** Führt eine Schreibaktion aus, sperrt doppelte Klicks und meldet Erfolg oder Fehler. */
export function useAction() {
  const { notify, refresh } = useApp();
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string>();
  const lock = useRef(false);
  const run = useCallback(async (fn: () => Promise<unknown>, ok?: string) => {
    if (lock.current) return false;
    lock.current = true;
    setBusy(true);
    setError(undefined);
    try {
      await fn();
      refresh();
      if (ok) notify(ok);
      return true;
    } catch (e) {
      notify(errorText(e), 'error');
      setError(errorText(e));
      return false;
    } finally {
      lock.current = false;
      setBusy(false);
    }
  }, [notify, refresh]);
  return { busy, run, error };
}

export function useDebounced(value: string, ms = 300) {
  const [v, setV] = useState(value);
  useEffect(() => { const t = setTimeout(() => setV(value), ms); return () => clearTimeout(t); }, [value, ms]);
  return v;
}

export type View = 'cards' | 'list';
/** Karten oder Liste, je Bereich auf diesem Gerät gemerkt. */
export function useView(area: string) {
  const key = `msc-view-${area}`;
  const [view, set] = useState<View>(() => { try { return localStorage.getItem(key) === 'list' ? 'list' : 'cards'; } catch { return 'cards'; } });
  const setView = (v: View) => { set(v); try { localStorage.setItem(key, v); } catch { /* ohne Speicher gilt die Wahl nur bis zum Neuladen */ } };
  return [view, setView] as const;
}
