import { runPopupRelay } from '@azure/msal-browser/popup-relay';

/** Läuft in agent-signin.html. Der Klick ist nötig, damit der Browser das Anmeldefenster nicht blockiert. */
const button = document.getElementById('go') as HTMLButtonElement, text = document.getElementById('text')!;
button.onclick = () => {
  button.hidden = true;
  text.textContent = 'Bitte melde dich im neuen Fenster an.';
  try { runPopupRelay({ protocolVersion: 2, allowedAuthorityOrigins: ['https://login.microsoftonline.com'] }); }
  catch { text.textContent = 'Bitte schließe dieses Fenster und starte die Anmeldung im Ticket neu.'; }
};
