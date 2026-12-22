import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import './index.css';
import App from './App';

const root = document.getElementById('root')!;
// Im Anmeldefenster des KI-Agenten startet die App nicht. Das Hauptfenster liest die Antwort aus der Adresse und schließt das Fenster.
if (window.opener && /[#&]state=/.test(location.hash)) root.textContent = 'Anmeldung wird abgeschlossen …';
else createRoot(root).render(<StrictMode><App /></StrictMode>);
