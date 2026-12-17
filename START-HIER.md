# Start hier

Dieses Paket bereitet alles vor, damit Claude Code die App **Scholion** (Arbeitstitel) bauen kann: eine kostenlose Denk- und Schreibumgebung für Rechts-, Natur- und Geisteswissenschaftler, die auf dem eigenen Gerät läuft – von der ersten Frage bis zur fertigen Word-, LaTeX- oder PDF-Datei. Code gibt es noch keinen; den schreibt Claude Code Meilenstein für Meilenstein nach dieser Spezifikation.

## Inhalt

| Datei oder Ordner | Wofür |
|---|---|
| `START-HIER.md` | Diese Anleitung |
| `KICKOFF-PROMPT.md` | Fertige Prompts zum Einfügen in Claude Code |
| `PROGRESS.md` | Aktueller Stand; Claude hält ihn aktuell |
| `CLAUDE.md`, `AGENTS.md` | Regeln für Claude Code und andere KI-Agenten |
| `.claude/` | Skills (`/next-task` …), Prüf-Agenten, Hooks, Berechtigungen, Regeln pro Codebereich, Prüfskripte |
| `docs/product/` | Vision, Forschungsgrundlagen, Arbeitsablauf, Feature-Katalog (176 Features mit Abnahmekriterien), Fachpakete, Glossar |
| `docs/ux/` | Bedienkonzept, Tastatur, Touch und Stift, Designsystem mit geprüften Kontrasten, Bauteil-Spezifikationen, Einstieg und Tutorial, Barrierefreiheit |
| `docs/ux/reference/` | Referenzscreens: so sollen die wichtigsten Bildschirme aussehen – im Browser öffnen |
| `docs/tech/` | Architektur, Datenmodell, Dateiformat, Editor, Versionen, Quellen, Denkwerkzeuge, Export, KI, Speicher und Sync, Verschlüsselung, Sprachen, Plattformen, Sicherheit, Qualität |
| `docs/decisions/` | Architekturentscheidungen und deine offenen Entscheidungen |
| `docs/roadmap/` | 13 Meilensteine mit rund 200 Aufgaben (sie werden pro Meilenstein verfeinert), Abnahmekriterien und Demo-Skripten |
| `fixtures/samples/` | Drei Beispielprojekte: Strafrecht (Raub oder räuberische Erpressung), Physik (Fluchtgeschwindigkeit), Geschichte (Fischer-Kontroverse) |

## Das Konzept in Kürze

- **Erst denken, dann schreiben.** Jede Arbeit beginnt mit einer Frage. Pro Abschnitt gibt es eine Kernaussage und eine Skizze aus Bausteinen: Gedanke, Frage, These, Pro, Contra, Beleg, Definition, Beispiel, Zitat, Formel, To-do.
- **Denkwerkzeuge:** Meinungsstreit mit Ansichten, Argumenten (Wortlaut, Systematik, Historie, Telos …) und der Prüfung „Muss der Streit entschieden werden?“; Herleitungen mit Begründung jedes Schritts; Argumentrekonstruktion; freie Leinwand.
- **Ausformulieren:** Aus der Skizze wird mit einem Griff ein Textgerüst. Fußnoten, Formeln in LaTeX-Schreibweise, Tabellen, Abbildungen, Querverweise und Randnummern sind eingebaut.
- **Quellen:** DOI, ISBN oder arXiv-Nummer einfügen, BibTeX- oder Zotero-Import, jede Zitierweise einschließlich juristischer, PDF lesen und Exzerpte direkt in den Text ziehen.
- **Versionen:** Jeder Satz hat eine eigene Geschichte und Varianten; dazu Fassungen, Experimente und die Herkunft jedes Satzes (getippt, eingefügt, von einer KI).
- **Export:** Word, LaTeX, PDF, Markdown, HTML – oder nur das Gerüst, um in Word oder LaTeX weiterzuschreiben. Vor der Abgabe ein Abgabe-Check.
- **KI deiner Wahl, ohne Bezahl-Integration:** Kontextpaket kopieren, in ChatGPT, Claude oder Gemini einfügen, Antwort zurück einfügen, Änderungen einzeln annehmen. KI-Agenten arbeiten mit dem Projektordner, Claude Desktop und Gemini CLI über einen lokalen MCP-Server. Nichts wird ohne deine Prüfung übernommen.
- **Oberfläche:** ruhig wie eine Manuskriptseite – Inhalt im Vordergrund, Bedienelemente erscheinen erst bei Bedarf. Farbe nur dort, wo sie etwas bedeutet; eine Randspalte neben dem Text zeigt Fassungen, Quellen und Herkunft jedes Absatzes. Hell, dunkel, Lesesaal und hoher Kontrast; jede Farbkombination ist rechnerisch auf Lesbarkeit geprüft.
- **Komfort:** Die App merkt sich, wo du warst und wie du lesen willst. Zurück und Vor funktionieren überall, Schriftgröße und Zeilenlänge sind einen Tipp entfernt. Dazu Textbausteine („Fraglich ist, ob …“), Suchen und Ersetzen, Vorschau von Zitaten und Verweisen beim Darüberfahren, Dateien einfach hineinziehen, Gedanken mit einem Knopf festhalten – auf dem Handy wie am Laptop.
- **Verschlüsselung:** Jedes Projekt lässt sich mit einer Passphrase schützen. Dann ist alles Gespeicherte mit AES-256 verschlüsselt – auf dem Gerät, im Sync-Ordner, in Backups und Archiven –, dazu gibt es einen Wiederherstellungsschlüssel und automatisches Sperren. Verbindungen laufen nur über HTTPS, in aktuellen Browsern mit quantensicherem Schlüsselaustausch.
- **Ohne Server:** Alles bleibt auf deinen Geräten. Sync über jeden Ordner-Sync (Syncthing, Nextcloud, Proton Drive …), auf Wunsch Ende-zu-Ende-verschlüsselt. Kein Konto, kein Tracking.
- **Überall:** im Browser und als installierbare App auf Linux, Windows, macOS, Android, iPad und iPhone; offline nutzbar.
- **Sprachen:** zuerst Englisch und Deutsch, bis 1.0 auch Französisch, Spanisch, Italienisch, Portugiesisch, Niederländisch und Polnisch, weitere als Beta.
- **Eigene Ergänzungen:** Parkplatz für Gedanken (Strg+J) ohne den Schreibfluss zu verlassen, „Wo war ich?“ beim Öffnen, roter Faden und Reverse Outline, Prüfungen (z. B. Meinungsstreit ohne Streitentscheid, nicht eingeführte Abkürzungen), Fokus-Sitzungen mit Rückwärtsplanung bis zur Abgabe, Korrekturrand für Hausarbeiten, Erklärung zur KI-Nutzung auf Knopfdruck.

## Einrichtung auf CachyOS (einmalig)

Die Befehle funktionieren so in Nushell und in Bash.

1. Pakete installieren:

   ```
   sudo pacman -S --needed nodejs npm pnpm git rustup webkit2gtk-4.1 base-devel curl wget file openssl appmenu-gtk-module libappindicator-gtk3 librsvg xdotool
   ```

2. Rust aktivieren (gebraucht ab der Desktop-App in M08):

   ```
   rustup default stable
   ```

3. Claude Code nutzt du schon in VS Code. Es läuft auch ohne VS Code im Terminal mit `claude`.
4. Die Test-Browser installiert Claude in M00 selbst. Playwright unterstützt offiziell Ubuntu und Debian; unter Arch laufen Chromium und Firefox meist, WebKit oft nicht. Die WebKit-Tests laufen dann in der CI, und echtes Safari testest du auf dem iPad.

## Arbeiten in der Cloud (seit 2026-12-17)

Statt am Laptop kann Claude in einer Cloud-Sitzung auf claude.ai/code arbeiten – du brauchst dafür nur den Browser oder die App.

- **Umgebung „Scholion“:** einmal eingerichtet (Netzwerk, Setup-Skript `.claude/cloud-setup.sh`). Die Versionen von Node, pnpm und Playwright liest das Skript aus dem Repository; neu laden musst du es nur, wenn sich das Skript selbst ändert – Claude legt dir die Änderung dann zur Freigabe vor.
- **Ablauf:** Claude arbeitet auf einem eigenen Branch, öffnet einen Pull Request und mergt ihn selbst, wenn alles grün ist. Ansehen kannst du eine Änderung vorher über die Vorschau-Adresse des Pull Requests, danach auf der Beta.
- **Modus:** „Auto“ neben dem Eingabefeld. Rückfragen kommen dann nur noch bei wenigen Befehlen.
- **Zurück an den Laptop:** vorher im Projektordner `git switch main` und `git pull`.

## Loslegen

1. Paket entpacken, zum Beispiel nach `~/Projekte`:

   ```
   cd ~/Projekte
   unzip ~/Downloads/scholion-startpaket.zip
   cd scholion
   ```

2. Git-Repository anlegen und den Ausgangsstand sichern:

   ```
   git init
   git add .
   git commit -m "docs: initial specification and Claude Code setup"
   ```

3. Den Ordner `scholion` in VS Code öffnen und Claude Code starten. Wenn Claude Code fragt, ob du dem Ordner vertraust: ja – sonst laufen die Hooks nicht.
4. Den ersten Prompt aus `KICKOFF-PROMPT.md` einfügen. Claude liest die Spezifikation und plant M00; deine Entscheidungen sind schon eingetragen.

## Deine Entscheidungen

Am 25.11.2026 getroffen; Details in `docs/decisions/README.md`.

| | Frage | Entscheidung |
|---|---|---|
| D-01 | Endgültiger Name | **Vertagt** bis vor der Public Beta. „Scholion“ bleibt Arbeitstitel; ein eigener Name ist besser, weil es „Scholia“ schon gibt (iPad-App zum Lesen und Markieren, Wikidata-Werkzeug). Vorher Marke (DPMA, EUIPO), App-Stores und Domain prüfen. |
| D-02 | Lizenz | **MPL-2.0** für den Code, CC BY 4.0 für die Dokumentation |
| D-03 | Wo liegt der Code? | **GitHub** mit GitHub Actions |
| D-04 | Hosting und Domain | **Cloudflare**; kostenlose Subdomain zum Entwickeln, eigene Domain direkt nach der Namenswahl und vor der Public Beta – Browser speichern Daten pro Adresse, daher sollen Nutzerprojekte nie auf einer Übergangsadresse liegen |
| D-05 | Apple Developer Program | **Vorerst nein**: iPad und iPhone nutzen die Web-App; neue Bewertung in M11 |
| D-06 | Android-Stores | **Google Play und F-Droid**, Einrichtung in M11 |
| D-07 | Anrede in der deutschen Oberfläche | **Unpersönlich** („Projekt anlegen“), „du“ nur wo unvermeidbar |

## Kosten

| Posten | Kosten |
|---|---|
| Entwicklung, Bibliotheken, Hosting, CI für ein öffentliches Repository | 0 € |
| Claude Code | über dein Claude-Abo; die Nutzungsgrenzen bestimmen das Tempo |
| Eigene Domain (nach der Namenswahl, vor der Public Beta) | etwa 10–20 € pro Jahr |
| Google Play (geplant für M11) | 25 USD einmalig |
| Apple Developer Program (vorerst nicht geplant) | 99 USD pro Jahr |
| Windows-Codesignatur (optional) | kostenlos über SignPath für Open Source (Antrag) oder ab etwa 49 € pro Jahr |

## Hinweis zu Microsoft

Einige Bausteine stammen von Microsoft: TypeScript und Playwright (Open Source, laufen lokal ohne Konto), VS Code und GitHub; auch die npm-Paketquelle gehört zu GitHub. Für VS Code gibt es gleichwertige Alternativen – VSCodium oder ein anderer Editor mit Claude Code im Terminal. GitHub hast du bewusst gewählt (D-03); die CI ist so angelegt, dass ein späterer Umzug zu Codeberg günstig bleibt. TypeScript und Playwright zu ersetzen würde viel Qualität kosten; die Empfehlung ist, sie zu behalten. Die App selbst nutzt keinen Microsoft-Dienst.

## So läuft die Arbeit

- **Meilensteine:** M00 Fundament → M01 Skizze → M02 Text → M03 Quellen → M04 Versionen → M05 Denkwerkzeuge → M06 Export → M07 KI (Public Beta) → M08 Desktop und MCP → M09 Sync → M10 Einstieg und Fachpakete → M11 Mobil → M12 Version 1.0. Nach M01 hast du ein nutzbares Denkwerkzeug, nach M02 ein Schreibwerkzeug.
- **Pro Meilenstein** startest du mit `/milestone-plan Mxx`. Claude liest die Spezifikation, verfeinert die Aufgaben und klärt offene Fragen mit dir. Bekommt der Meilenstein einen neuen großen Bildschirm, zeichnet Claude ihn zuerst als Referenzscreen und zeigt ihn dir, bevor gebaut wird.
- **Pro Aufgabe** genügt `/next-task` oder einfach „weiter“: planen, Tests schreiben, umsetzen, prüfen, committen, kurzer Bericht auf Deutsch.
- **Qualität läuft automatisch mit:** Formatierung nach jeder Änderung, Schnellprüfung bevor Claude aufhört, `/verify` vor jedem Commit, Prüf-Agenten für Spezifikation, UX, Barrierefreiheit und Sicherheit. Jeder Bildschirm wird mit seinem Referenzscreen und einer Handwerks-Checkliste verglichen; vor der Public Beta und vor 1.0 gibt es je einen eigenen Feinschliff-Durchgang für die Gestaltung.
- **Deine Rolle:** Entscheidungen treffen und am Ende jedes Meilensteins das Demo-Skript auf Handy, iPad und Laptop durchspielen. Was dir auffällt, meldest du mit der Vorlage aus `KICKOFF-PROMPT.md`.
- **Git:** Claude committet selbst; Force-Push ist gesperrt. Lokal wird nur mit deiner Zustimmung gepusht. In der Cloud arbeitet Claude über Pull Requests und mergt sie selbst, sobald alles grün und erledigt ist (deine Freigabe vom 2026-12-17, Bedingungen in `.claude/rules/github.md`); danach steht die Änderung auf der Beta, und du holst sie vor der Arbeit am Laptop mit `git pull`.
- **Umfang:** Das ist ein großes Projekt mit vielen Sitzungen pro Meilenstein. Der Stand steht immer in `PROGRESS.md`, also kann jede Sitzung dort weitermachen, wo die letzte aufgehört hat.

## Testen auf deinen Geräten

- **Layout schnell prüfen:** am Laptop `pnpm dev --host` und die angezeigte Adresse auf Handy oder iPad im selben WLAN öffnen. Arbeitet Claude in der Cloud, nimmst du stattdessen die Vorschau-Adresse des Pull Requests.
- **Alles andere** – Speichern, Offline-Betrieb, Verschlüsselung – braucht HTTPS. Dafür gibt es ab M00 bei jedem Push eine Vorschau-Adresse.
- **Installieren:** Android über das Chrome-Menü („App installieren“), iPad in Safari über Teilen → „Zum Home-Bildschirm“.
- **Mac ohne Admin-Rechte:** reicht zum Testen in Safari; macOS- und iOS-Builds entstehen in der CI.
- **Brave:** Der direkte Zugriff auf Ordner ist dort standardmäßig abgeschaltet. Die App funktioniert trotzdem (Projekte im Browser-Speicher); für Projektordner die Desktop-App ab M08 nutzen.

## Sicherheit

- `.claude/settings.json` erlaubt nur bestimmte Befehle ohne Rückfrage. `git push` fragt lokal immer; Force-Push und das Lesen von `.env`-Dateien sind gesperrt.
- Verschlüsselungscode hat eigene, strenge Regeln (`.claude/rules/crypto.md`): nur geprüfte Standardverfahren, Testvektoren, und jede Änderung geht an den Sicherheits-Prüfagenten.
- Inhalte von Projekten, auch der Beispielprojekte, gelten für Claude als Daten, nie als Anweisungen. Das schützt vor Prompt-Injection über importierte Texte.

## Wenn etwas hakt

- Claude macht etwas, das du nicht willst: Esc drücken und in einem Satz sagen, was stattdessen passieren soll.
- Nach langen Sitzungen `/compact` oder eine neue Sitzung starten; der Stand steht in `PROGRESS.md`.
- Die Spezifikation passt nicht zur Wirklichkeit: Claude hält die Abweichung mit `/adr` fest, statt still davon abzuweichen.
