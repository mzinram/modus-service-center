import { CacheLookupPolicy, InteractionRequiredAuthError, PublicClientApplication } from '@azure/msal-browser';
import { redirectUri } from './index';
import { SignInNeeded } from './types';

const SCOPES = ['https://api.powerplatform.com/CopilotStudio.Copilots.Invoke'];

export interface SignIn { token(): Promise<string>; run(): Promise<void>; /** Die nächste Anmeldung fragt die Zustimmung neu ab */ askConsent(): void }

const TEXT: Record<string, string> = {
  popup_window_error: 'Der Browser hat das Anmeldefenster blockiert. Erlaube Pop-ups für diese Seite und versuche es noch einmal.',
  empty_window_error: 'Der Browser hat das Anmeldefenster blockiert. Erlaube Pop-ups für diese Seite und versuche es noch einmal.',
  user_cancelled: `Die Anmeldung wurde abgebrochen. Hat Microsoft eine falsche Umleitungs-URI gemeldet, fehlt diese Adresse in der App-Registrierung (Plattform „Single-Page-Anwendung“): ${redirectUri()}`,
  access_denied: 'Die Anmeldung wurde abgelehnt. Möglicherweise fehlt die Zustimmung eines Administrators.',
  timed_out: 'Die Anmeldung hat zu lange gedauert. Bitte versuche es noch einmal.',
  post_request_failed: 'Microsoft Entra ist nicht erreichbar. In den Sicherheitseinstellungen der Umgebung muss https://login.microsoftonline.com unter connect-src stehen.',
  no_network_connectivity: 'Es besteht keine Netzwerkverbindung.',
};

/**
 * Meldet den Benutzer für den Agenten an, auf demselben Weg wie die Besuchsbericht-App. Die App läuft eingebettet in
 * Power Apps, der Browser trennt dort den Speicher vom Anmeldefenster. Deshalb liest MSAL die Antwort direkt aus dem Fenster.
 */
export async function createSignIn(config: { clientId: string; tenantId: string }): Promise<SignIn> {
  const msal = new PublicClientApplication({
    auth: {
      clientId: config.clientId, authority: `https://login.microsoftonline.com/${config.tenantId}`, redirectUri: redirectUri() },
    cache: { cacheLocation: 'localStorage' },
    system: { enableLegacyPolling: true },
  });
  let consent = false;
  await msal.initialize();
  return {
    async token() {
      const account = msal.getActiveAccount() ?? msal.getAllAccounts()[0];
      if (!account || consent) throw new SignInNeeded();
      try {
        // Kein verstecktes Fenster: Die Sicherheitsregeln von Power Apps lassen es nicht zu
        return (await msal.acquireTokenSilent({ scopes: SCOPES, account, cacheLookupPolicy: CacheLookupPolicy.AccessTokenAndRefreshToken })).accessToken;
      } catch (e) {
        if (e instanceof InteractionRequiredAuthError) throw new SignInNeeded();
        throw readable(e);
      }
    },
    async run() {
      try {
        if (consent) await msal.clearCache();
        msal.setActiveAccount((await msal.acquireTokenPopup({ scopes: SCOPES, overrideInteractionInProgress: true, prompt: consent ? 'consent' : undefined })).account);
        consent = false;
      } catch (e) { throw readable(e); }
    },
    askConsent() { consent = true; },
  };
}

function readable(e: unknown) {
  const code = (e as { errorCode?: string }).errorCode ?? '';
  return new Error(TEXT[code] ?? `Die Anmeldung beim Agenten hat nicht geklappt${code ? ` (${code})` : ''}.`, { cause: e });
}
