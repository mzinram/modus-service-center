import { broadcastResponseToMainFrame } from '@azure/msal-browser/redirect-bridge';

/** Läuft in agent-redirect.html und reicht die Antwort von Microsoft Entra an die Zwischenseite weiter. */
broadcastResponseToMainFrame().catch(() => { document.getElementById('text')!.textContent = 'Die Anmeldung konnte nicht abgeschlossen werden. Bitte schließe dieses Fenster und versuche es noch einmal.'; });
