# MODUS Service Center

Kundenservice-App für Dynamics 365 als Power Apps Code App: Eingangskanäle, Tickets, Kundenanlagen, Arbeitsaufträge und eine eigene Plantafel. Vom Start aus klickt man sich durch die Funktionen, es ist immer nur eine Ansicht zu sehen. Alle Daten liegen in Dataverse, die App bringt keine eigenen Tabellen mit.

## Funktionen

| Bereich | Inhalt |
| --- | --- |
| Start | Einstieg mit Ticketsuche, den dringendsten eigenen Tickets und den Bereichen als Menü mit ihren Zahlen. |
| Eingang | Empfangene E-Mails, neue Anfragen und Unterhaltungen als Karten je Kanal oder als Liste. Aus jedem Eingang ein Ticket erstellen oder ihn mit einem vorhandenen verknüpfen. |
| Tickets | Als Karten oder Liste: „Bei mir“, „Alle offenen“, „Meine Teams“ und „Abgeschlossen“ mit Suche. |
| Ticket | Prozessphasen, Ticketfelder, Aktivitäten mit Notiz, Telefonat und Aufgabe, Zuweisen, Lösen, Abbrechen, Wiederöffnen. |
| Kundenanlage | Anlage anheften, wechseln oder entfernen. Details und Historie ansehen. |
| Aufträge | Alle offenen Arbeitsaufträge, auch ohne Ticket, als Karten nach Stand oder als Liste. Neue entstehen aus dem Ticket und lassen sich direkt einplanen. |
| Plantafel | Tages- und Wochenansicht. Offene Bedarfe per Drag-and-drop einplanen, Buchungen verschieben, in der Dauer ändern oder stornieren. |

## Entwicklung

Voraussetzung ist Node.js 22 oder neuer.

```bash
npm install
npm run dev      # lokal unter localhost, mit Beispieldaten
npm run lint
npm run build
```

Lokal ohne Power Apps zeigt die App Beispieldaten und einen Hinweis darauf. Im Power-Apps-Player wird immer Dataverse benutzt.

## Veröffentlichen

```bash
npx pa auth login
npm run build
npx pa app push
```

`power.config.json` legt Umgebung und App fest. Nach dem ersten Veröffentlichen muss die App in Power Apps für die Kollegen freigegeben werden. Sie benötigen außerdem eine Power-Apps-Premium-Lizenz und passende Sicherheitsrollen in Dataverse.

## Aufbau

| Pfad | Zweck |
| --- | --- |
| `src/App.tsx` | Kopfleiste und Weg durch die Ansichten |
| `src/sections` | Start, Eingang, Tickets, Aufträge, Plantafel |
| `src/TicketView.tsx` | Ein Ticket |
| `src/components` | Dialoge und Anlagenkarte |
| `src/data/provider.ts` | Schnittstelle zwischen Oberfläche und Daten |
| `src/data/dataverse.ts` | Alle Abfragen und Schreibzugriffe in Dataverse |
| `src/data/demo.ts` | Beispieldaten für die lokale Entwicklung |
| `src/config.ts` | Statuswerte, Prozesse und Phasen, Zeiten der Plantafel |
| `src/generated`, `.power` | Von der Power-Apps-CLI erzeugt, nicht von Hand ändern |

## Gut zu wissen

- **Prozessphasen** stehen fest in `src/config.ts`. Wird ein Prozess in Dynamics geändert, muss die Liste angepasst werden.
- **Anlage am Ticket** ist das Feld für die primäre Kundenanlage. Weitere über die N:N-Beziehung verknüpfte Anlagen werden nur angezeigt.
- **Das Ticketfeld `modus_arbeitsauftragerstellen`** setzt die App absichtlich nicht. Es startet einen Workflow, der einen zweiten Arbeitsauftrag anlegen würde.
- **Die Plantafel** prüft keine Arbeitszeiten, Abwesenheiten oder Qualifikationen. Überschneidungen zeigt sie nebeneinander an.
- **E-Mails** lassen sich lesen, aber nicht beantworten.
