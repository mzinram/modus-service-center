import { createContext, useCallback, useContext, useEffect, useRef, useState } from 'react';
import type { DataProvider } from './data/provider';
import type { Me } from './types';

export type Route =
  | { page: 'inbox' }
  | { page: 'tickets' }
  | { page: 'ticket'; id: string }
  | { page: 'board'; workOrderId?: string };

export interface AppContextValue {
  data: DataProvider;
  me: Me;
  go: (r: Route) => void;
  notify: (text: string, tone?: 'ok' | 'error') => void;
}
export const AppContext = createContext<AppContextValue | null>(null);
export const useApp = () => useContext(AppContext)!;

export const errorText = (e: unknown) => (e instanceof Error && e.message ? e.message : 'Unbekannter Fehler');

/** Lädt Daten, verwirft überholte Antworten und behält beim Neuladen den alten Stand. */
export function useLoad<T>(load: () => Promise<T>, key: string) {
  const [state, setState] = useState<{ key: string; data?: T; error?: string }>({ key: '' });
  const [tick, setTick] = useState(0);
  const loadRef = useRef(load);
  useEffect(() => { loadRef.current = load; });
  useEffect(() => {
    let live = true;
    loadRef.current().then(
      (data) => live && setState({ key, data }),
      (e) => live && setState({ key, error: errorText(e) }),
    );
    return () => { live = false; };
  }, [key, tick]);
  const reload = useCallback(() => setTick((t) => t + 1), []);
  const current = state.key === key;
  return { data: current ? state.data : undefined, error: current ? state.error : undefined, loading: !current, reload };
}

/** Führt eine Schreibaktion aus, sperrt doppelte Klicks und meldet Erfolg oder Fehler. */
export function useAction() {
  const { notify } = useApp();
  const [busy, setBusy] = useState(false);
  const lock = useRef(false);
  const run = useCallback(async (fn: () => Promise<unknown>, ok?: string) => {
    if (lock.current) return false;
    lock.current = true;
    setBusy(true);
    try {
      await fn();
      if (ok) notify(ok);
      return true;
    } catch (e) {
      notify(errorText(e), 'error');
      return false;
    } finally {
      lock.current = false;
      setBusy(false);
    }
  }, [notify]);
  return { busy, run };
}

export function useDebounced(value: string, ms = 300) {
  const [v, setV] = useState(value);
  useEffect(() => { const t = setTimeout(() => setV(value), ms); return () => clearTimeout(t); }, [value, ms]);
  return v;
}
