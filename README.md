# MODUS Service Center

Kundenservice-App für Dynamics 365 als Power Apps Code App: Eingangskanäle, Tickets, Kundenanlagen, Arbeitsaufträge, Serviceaktivitäten und eine eigene Plantafel mit Karte und Tourenplanung. Vom Start aus klickt man sich durch die Funktionen, es ist immer nur eine Ansicht zu sehen. Alle Daten liegen in Dataverse. Servicetouren nutzen die Tabellen `modus_tour` und `modus_tourstopp`, gemeinsam mit der Besuchsbericht-App.

## Funktionen

| Bereich | Inhalt |
| --- | --- |
| Start | Einstieg mit Ticketsuche, den dringendsten eigenen Tickets, den Bereichen Eingang, Tickets und Aufträge mit ihren Zahlen und zwei Diagrammen (offene Tickets nach Status und Kunde). Ein Klick auf einen Balken öffnet die passende Ticketliste. Die Plantafel liegt oben neben „Neues Ticket“. |
| Eingang | Empfangene E-Mails, neue Anfragen und Unterhaltungen als Karten je Kanal oder als Liste. Aus jedem Eingang ein Ticket erstellen oder ihn mit einem vorhandenen verknüpfen. |
| Tickets | Als Karten oder Liste: „Bei mir“, „Alle offenen“, „Meine Teams“ und „Abgeschlossen“ mit Suche. |
| Ticket | Im Kopf die SLA-Uhren für erste Antwort und Lösung mit Warnung und Eskalation, Statuswechsel, Ein- und Ausstempeln, Beschreibung und Grunddaten. Sieben Reiter: Bearbeitung, Verlauf, Arbeitsaufträge, Serviceaktivitäten, Zeiten, Wissen, Anlage und Daten. Unten rechts der KI-Agent. In der Bearbeitung je Prozessphase eine Checkliste zum Abhaken und die passenden Felder zum direkten Bearbeiten, Arbeitsaufträge erstellen oder vorhandene zuordnen, Aktivitäten mit Notiz, Telefonat und Aufgabe, Zuweisen, Lösen, Abbrechen, Wiederöffnen. |
| Kundenanlage | Anlage anheften, wechseln oder entfernen. Details und Historie ansehen. |
| Aufträge | Alle offenen Arbeitsaufträge, auch ohne Ticket, als Karten nach Stand oder als Liste. An erster Stelle steht die Bezeichnung, die Nummer dahinter. Bezeichnung und Beschreibung lassen sich im Auftrag bearbeiten. Neue entstehen aus dem Ticket und lassen sich direkt einplanen. |
| Plantafel | Tages- und Wochenansicht für Arbeitsaufträge (blau, Schraubenschlüssel) und Serviceaktivitäten (magenta, Person mit Headset), zusammen oder einzeln. Bei „einzeln“ bleiben die übrigen Termine grau stehen, damit niemand doppelt belegt wird. Filter für interne und externe Personen. Offene Bedarfe per Drag-and-drop einplanen, Buchungen verschieben, in der Dauer ändern oder stornieren. Vorschläge für freie Termine, Auslastung, Abwesenheiten, Zeitachse mit Zoom und 24 Stunden. |
| Projekte | Eigene Ansicht, Knopf „Projekte“ oben auf dem Start neben „Plantafel“: Projekte mit ihren Tätigkeiten über 1, 3, 6 oder 12 Monate, jedes in eigener Farbe. „Nach Person“ zeigt dieselben Termine zusammen mit allen übrigen Einsätzen und Abwesenheiten. Tätigkeiten sind Arbeitsaufträge oder Serviceaktivitäten und werden als Serie eingeplant, ein Termin je Person und Arbeitstag, um belegte Zeiten herum. Überschneidungen sind rot markiert und lassen sich im Dialog der Tätigkeit auflösen. Tätigkeiten können voneinander abhängen (Ende-Anfang, mehrere Vorgänger und Nachfolger). Pfeile zeigen die Reihenfolge, beim Ziehen eines Balkens bewegen sich die Nachfolger nach Bestätigung mit. In Tag und Woche tragen Projekttermine einen Streifen in der Projektfarbe. |
| Karte | Offene Aufträge und gebuchte Einsätze auf der Karte. Tour für eine Ressource zusammenstellen, Reihenfolge optimieren, Tag auffüllen, Ankunftszeiten mit Fahrzeit berechnen, als Tour speichern und die Termine buchen. |
| Touren | Alle Servicetouren der Woche, je Tag eine Spalte. |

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
| `src/board` | Karte, Tourenplaner, Fahrstrecke und Zeitplan |
| `src/components` | Dialoge, Phasen, Checkliste und die Kundenanlage (`AssetTile`, in allen Formularen gleich) |
| `src/data/provider.ts` | Schnittstelle zwischen Oberfläche und Daten |
| `src/data/dataverse.ts` | Alle Abfragen und Schreibzugriffe in Dataverse |
| `src/data/demo.ts` | Beispieldaten für die lokale Entwicklung |
| `src/config.ts` | Statuswerte, Prozesse und Phasen, Zeiten der Plantafel |
| `src/generated`, `.power` | Von der Power-Apps-CLI erzeugt, nicht von Hand ändern |

## Gut zu wissen

- **Prozessphasen** stehen fest in `src/config.ts`, ebenso Felder und Checklisten-Vorlage je Phase (`PHASES`). Wird ein Prozess in Dynamics geändert, muss die Liste angepasst werden.
- **Checklisten** liegen in den Standardtabellen `mc_cl` und `mc_cl_item`. Das Nachschlagefeld `modus_AnfrageId` (Lösung „Besuchsbericht“) verbindet die Liste mit dem Ticket, `mc_target_field` enthält die ID der Prozessphase. Angelegt wird eine Liste erst beim ersten Haken. Geänderte Vorlagen gelten nur für neue Listen. Benutzer brauchen Rechte auf beide Tabellen.
- **Wissen** nutzt die Standardtabellen `knowledgearticle` und `knowledgearticleincident` (Verwendung: 1 Referenz, 2 Lösung, 3 Quelle). Gesucht wird in veröffentlichten Artikeln. Neue Artikel entstehen als Entwurf; geprüft und veröffentlicht wird im Kundenservicehub.
- **KI-Agent:** `src/agent`. Die Oberfläche kennt nur die Schnittstelle in `types.ts`. `ticket-context.ts` stellt bei jeder Frage den aktuellen Stand des Tickets zusammen. Beispielantworten gibt es nur lokal.
  - `copilot-studio.ts` spricht über das Microsoft 365 Agents SDK mit dem Agenten. Den Connector „Microsoft Copilot Studio“ benutzt die App nicht, weil er Agenten mit der Microsoft-Copilot-Laufzeit laut Microsoft nicht unterstützt.
  - Die Kennungen stehen in `src/config.ts` unter `AGENT`. Ohne `clientId` bleibt der Agent abgeschaltet, und das Fenster im Ticket nennt die Umleitungs-URI.
  - App-Registrierung in Microsoft Entra: ein Mandant, Plattform „Single-Page-Anwendung“ mit der Umleitungs-URI `https://66b5f2afc71fe8dfa92c7efc82da8e.46.environment.api.powerplatformusercontent.com/` (nur der Ursprung, gleich für alle Code Apps der Umgebung), delegierte Berechtigung `CopilotStudio.Copilots.Invoke` der Power Platform API. Kein Geheimnis nötig.
  - In der Content Security Policy der Umgebung müssen unter `connect-src` stehen: `https://login.microsoftonline.com` und `https://66b5f2afc71fe8dfa92c7efc82da8e.46.environment.api.powerplatform.com`.
  - Der Agent muss veröffentlicht und für die Benutzer freigegeben sein. Jede Frage verbraucht Copilot Credits.
  - Die Anmeldung läuft wie in der Besuchsbericht-App in einem Fenster, dessen Adresse MSAL ausliest (`enableLegacyPolling`), weil der Browser den Speicher der eingebetteten App vom Anmeldefenster trennt.
- **Stempelzeiten** sind Zeiteinträge (`msdyn_timeentry`). Das Nachschlagefeld `modus_AnfrageId` (Lösung „Besuchsbericht“) verbindet sie mit dem Ticket. Ohne Ende läuft die Zeit noch; je Benutzer läuft höchstens eine. Benutzer brauchen Rechte auf die Tabelle.
- **Umsatzsteuercode:** Field Service lehnt steuerpflichtige Arbeitsaufträge ohne Code ab. Die App nimmt den Code der Firma, sonst den einzigen aktiven Code der Umgebung.
- **Anlage am Ticket** ist das Feld für die primäre Kundenanlage. Weitere über die N:N-Beziehung verknüpfte Anlagen werden nur angezeigt.
- **Das Ticketfeld `modus_arbeitsauftragerstellen`** setzt die App absichtlich nicht. Es startet einen Workflow, der einen zweiten Arbeitsauftrag anlegen würde.
- **Projekte** liegen in der vorhandenen Tabelle „Projekt“ (`m365_salesprojekt`). Arbeitsaufträge hängen über das Nachschlagefeld `modus_ProjektId` (Lösung „Besuchsbericht“) am Projekt, Serviceaktivitäten über „Bezug“. Benutzer brauchen Rechte auf die Tabelle „Projekt“. Die Projektfarbe ergibt sich aus der Reihenfolge der Anlage; nach acht Projekten wiederholen sich die Farben.
- **Abhängigkeiten** liegen in der Tabelle „Tätigkeitsabhängigkeit“ (`modus_taetigkeitsabhaengigkeit`, Lösung „Besuchsbericht“) und verbinden die Bedarfe zweier Tätigkeiten über `modus_VorgaengerId` und `modus_NachfolgerId`. Benutzer brauchen Rechte auf die Tabelle. Die Standardtabelle von Field Service erlaubt nur einen Vorgänger und einen Nachfolger je Bedarf und wird deshalb nicht benutzt. Gerechnet wird in Arbeitstagen (`src/board/depend.ts`). Dass ein Einsatz erst nach Abschluss seiner Vorgänger beginnt, prüft nur diese App, nicht Dataverse.
- **Kundenanlage im Projekt** steht im Nachschlagefeld `modus_KundenanlageId` an `m365_salesprojekt`, bei Serviceaktivitäten im gleichnamigen Feld an `serviceappointment` (beide Lösung „Besuchsbericht“), bei Arbeitsaufträgen im Standardfeld. Neue Tätigkeiten übernehmen die Anlage des Projekts und können davon abweichen. Beim Setzen am Projekt lässt sie sich auch in vorhandene Tätigkeiten ohne eigene Anlage übernehmen.
- **Bezeichnung eines Arbeitsauftrags** ist die erste Zeile der Arbeitsauftragszusammenfassung (`msdyn_workordersummary`), die weiteren Zeilen sind die Beschreibung. Ohne Zusammenfassung steht dort der Vorfalltyp, sonst die Nummer. Die Techniker-App „MODUS Service“ liest dasselbe Feld nach derselben Regel.
- **Vorfalltyp ist Pflicht**, sobald ein Arbeitsauftrag eine Kundenanlage hat, das verlangt Field Service. Er überschreibt die Dauer im Bedarf, im Projekt stellt die App den angegebenen Aufwand wieder her. Vorfalltypen mit Vorlage für Anforderungsgruppen (`msdyn_incidenttype_requirementgroup`) stehen im Projekt nicht zur Wahl, weil eine Tätigkeit genau einen Bedarf hat.
- **Zeitachse schieben:** Freie Fläche oder Kopfzeile ziehen, auf dem Touchscreen wischen oder waagerecht scrollen (`src/board/usePan.ts`). Die Tagesansicht läuft stundenweise auch über Mitternacht, Woche und Projekte tageweise. Die App lädt dafür die Nachbarzeiträume mit. „Heute“ stellt den normalen Ausschnitt wieder her.
- **Löschen** gibt es für Projekte, Arbeitsaufträge und Serviceaktivitäten, immer mit den Dataverse-Rechten des angemeldeten Benutzers und nach einer Rückfrage, die alles Mitgelöschte zählt. Dynamics verlangt, dass zuerst die Termine weg sind, und lässt Aufträge mit abgeschlossenen Terminen, Istwerten (`msdyn_actual`) oder Status „Gebucht“ nicht löschen. Die App prüft das vorab. Beim Löschen eines Projekts bleiben solche Aufträge ohne Projektbezug erhalten. Rückgängig machen lässt es sich nicht.
- **Serien** legt die App Termin für Termin an (höchstens 250 je Durchgang), weil Field Service nach jeder Buchung Bedarf und Auftrag fortschreibt. Bricht ein Durchgang ab, bleiben die gespeicherten Termine stehen, und ein neuer plant um sie herum. Gesetzliche Feiertage kennt die App nur, wenn sie als Abwesenheit eingetragen sind.
- **Serviceaktivitäten mit mehreren Terminen** reichen vom ersten bis zum letzten Termin und sind erst abgeschlossen, wenn alle es sind.
- **Teams auf Zeit** sind Ressourcen vom Typ „Team“ (Crew). Für einen Tag heißen sie „Tagesteam 1“, für längere Zeiträume „Wochenteam 1“ und so weiter. Die App legt sie bei Bedarf an und verwendet sie wieder. Die Besetzung steht in `bookableresourcegroup` mit Beginn und Ende. Das Ende ist 23:59 Uhr, weil Field Service zwei verschiedene Leitungen auch dann ablehnt, wenn sich ihre Zeiträume nur um Mitternacht berühren. Gilt eine Änderung nur für einen Tag oder ab einem Tag, teilt die App den Zeitraum in Abschnitte mit eigener Besetzung. Haben die Mitglieder eines Teams verschiedene Zeiträume, ist es in der App nur lesbar. Field Service lässt jede Ressource zur selben Zeit nur in einer Gruppe zu, auch wenn das Team deaktiviert ist.
- **Teamtermine** sind je Mitglied eine Buchung mit gemeinsamem Buchungskopf (`Header`), `msdyn_resourcegroup` und `msdyn_crewmembertype`. Verschieben, Dauer, Status und Storno gelten für alle. Field Service zählt die gebuchten Stunden aller Mitglieder auf die Dauer des Bedarfs an.
- **SLAs** kommen aus Dataverse: Das Ticket zeigt die Messungen aus `slakpiinstance`. Standard ist „Ticket-SLA nach Priorität“ (erste Antwort / Lösung): Hoch 1 / 8 Stunden, Normal 4 / 24, Niedrig 8 / 40, Warnung nach 75 %, rund um die Uhr. Die Zeiten ändert man in Dynamics an der SLA, die App übernimmt sie. Die erste Antwort endet über `firstresponsesent`, die Lösung mit dem Lösen des Tickets. Die SLA selbst setzt weder „Eskaliert“ am Ticket noch verschickt sie Nachrichten.
- **Serviceaktivitäten** (`serviceappointment`) gehören zum Ticket. Die App legt dazu einen Bedarf an (`msdyn_resourcerequirement` mit `msdyn_serviceappointment`), aus dem beim Einplanen eine Buchung entsteht. Aktivitäten aus der Standard-App ohne Bedarf stehen ebenfalls unter „Einzuplanen“, den Bedarf legt dann die Buchung an. Buchungen nutzen die Status mit Wert in `msdyn_serviceappointmentstatus`, Termin und Status der Aktivität zieht die App nach. Dataverse verlangt schon beim Anlegen eine Zeit, bis zum Einplanen ist sie ein Platzhalter.
- **Externe Personen** sind Ressourcen vom Typ Kontakt oder Firma mit „Auf Plantafel anzeigen“. Sie werden in Field Service angelegt.
- **Die Plantafel** prüft keine Arbeitszeitkalender oder Qualifikationen. Überschneidungen zeigt sie nebeneinander an, bei Abwesenheiten (`msdyn_timeoffrequest`) warnt sie.
- **Fahrzeiten** liegen wie in Field Service am Anfang der Buchung: Der Beginn ist die Abfahrt, `msdyn_estimatedarrivaltime` die Ankunft.
- **Karte und Fahrstrecke** kommen von Azure Maps. Der Schlüssel steht in der Umgebungsvariable `modus_AzureMapsKey`; `https://atlas.microsoft.com` muss in der Content Security Policy der Umgebung unter `img-src` und `connect-src` stehen. Ohne Route schätzt die App die Fahrzeit nach Entfernung.
- **Touren** tragen die Tourart „Servicetour“. Die Nachschlagefelder `modus_RessourceId` (Tour), `modus_ArbeitsauftragId` und `modus_BuchungId` (Tour-Stopp) liegen in der Lösung „Besuchsbericht“. Benutzer brauchen Rechte auf beide Tabellen.
- **Startort** einer Tour ist die Einstellung an der Ressource: eigene Adresse oder Organisationseinheit. Ohne Startort beginnt die Tour beim ersten Stopp.
- **E-Mails** lassen sich lesen, aber nicht beantworten.
