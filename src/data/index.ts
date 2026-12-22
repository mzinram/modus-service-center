import { getContext } from '@microsoft/power-apps/app';
import type { DataProvider } from './provider';
import { DataverseProvider } from './dataverse';
import { DemoProvider } from './demo';

/** Läuft die App im Power-Apps-Player, wird immer Dataverse benutzt. Beispieldaten gibt es nur lokal. */
export async function loadProvider(): Promise<DataProvider> {
  const embedded = window.self !== window.top;
  try {
    const ctx = await Promise.race([
      getContext(),
      new Promise<never>((_, rej) => setTimeout(() => rej(new Error('Power Apps antwortet nicht. Bitte die App neu laden.')), embedded ? 20000 : 1200)),
    ]);
    return new DataverseProvider(ctx);
  } catch (e) {
    if (embedded || !['localhost', '127.0.0.1'].includes(location.hostname)) throw e;
    return new DemoProvider();
  }
}
