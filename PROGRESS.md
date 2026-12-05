# Fortschritt

Arbeitsstand für den Maintainer und für Claude Code. Claude hält diese Datei aktuell: „Jetzt“ bei jedem Aufgabenwechsel, das Protokoll nach jeder erledigten Aufgabe, die Meilenstein-Tabelle am Ende jedes Meilensteins.

## Jetzt

- **Meilenstein:** M00 — Fundament und Spikes, geplant am 2026-11-29: 35 Aufgaben (17 ursprüngliche, große davon geteilt; M00-03a am selben Tag in 03a, 03b, 03c, M00-13 in 13, 13a, 13b, 13c, am 2026-11-30 M00-13a in 13a und 13d, M00-13d in 13d und 13e), Reihenfolge und Details in [docs/roadmap/M00-foundation.md](docs/roadmap/M00-foundation.md)
- **Ziel:** eine leere, aber echte App im Netz, die offline startet und Design, Sprachen, Verschlüsselung und Speicher als Fundament hat – plus Messungen, ob Loro (Datenkern) und ProseMirror (Editor) halten, was die Specs versprechen.
- **Reihenfolge:**
  1. Fundament ohne Oberfläche: Lizenz, Werkzeugversionen (ADR-0014), Monorepo, Prüfregeln, Skripte, Testwerkzeuge (M00-01 … 04, 13, 13a, 13d, 13e, 13b, 13c)
  2. Früh online, damit alles Weitere auf Handy und iPad testbar ist: CI auf GitHub, Hosting auf Cloudflare, Spike-Labor (M00-14, 15, 15a)
  3. Spikes, riskanteste zuerst: Loro, Editor, Argon2id, Satztrennung (M00-10 … 11b, 09a, 12)
  4. Verschlüsselungskern (M00-09b … 09d)
  5. Sichtbare App: Design-Tokens und Schriften, Sprachen, App-Rahmen, Bauteil-Galerie, PWA (M00-05, 08, 05a, 06, 06a, 07)
  6. Speicher-Fundament (M00-09, 09e)
  7. Abschluss (M00-16)
- **Risiken:**
  - Loro oder `loro-prosemirror` zu langsam oder unreif → Rückfall auf Yjs mit neuem ADR; das würde M01 stark verändern.
  - Argon2id mit 64 MiB ist auf Handy oder iPad zu langsam oder stürzt ab → Parameter oder Bibliothek neu bewerten.
  - Browser trennen Sätze unterschiedlich → die Satzgeschichte könnte zwischen Geräten auseinanderlaufen; M00-12 misst das.
  - ~~Playwright-WebKit läuft unter CachyOS vielleicht nicht~~ → bestätigt; WebKit läuft in der CI und ist dort seit M00-14 grün (Bildtests auch lokal im Container).
  - Neue Hauptversionen (TypeScript 7, ESLint 10, Lingui 6), einige Plugins hinken hinterher → Umgehungen stehen in ADR-0014; ob sie tragen, zeigen M00-03, M00-03a und M00-08.
- **Am Ende ausprobieren:** Beta-Adresse auf dem S21 FE, dem iPad und dem Laptop öffnen, installieren, im Flugmodus starten, Dunkelmodus und Sprachen umschalten, Spike-Ergebnisse lesen.
- **Testgeräte:** Samsung Galaxy S21 FE mit Chrome (Referenz-Handy für alle Zeitvorgaben), iPad mit iPadOS 27.2.1, Laptop mit CachyOS.
- **Aufgabe:** M00-15 erledigt (Beta und Vorschauen auf Cloudflare, Sicherheits-Header); als Nächstes zuerst die offenen Renovate-PRs prüfen und zusammenführen (#5 ESLint 10.16.0 grün; #8 `miniflare>ws` 8.23.1 – Override-Regel in `pnpm-workspace.yaml`, Kommentar mitziehen; #9 Node 26.14.0 – `.node-version`, lokal ggf. Node nachziehen; #4 Playwright-Image 1.65.2 absichtlich rot, bis Renovate das npm-Paket 1.65.2 in dieselbe Gruppe holt), dann M00-15b (Prüfungen der veröffentlichten Seite, offene Punkte unten). Beta: https://scholion-beta.uhl-code-apps.workers.dev · Vorschau eines eigenen PRs: `https://pr-<nr>-scholion-beta.uhl-code-apps.workers.dev`
- **Wartet auf den Maintainer:** nichts. Erledigt am 2026-12-02/05: Renovate-App installiert (arbeitet: Dependency Dashboard #6, PRs #4 und #5); workers.dev-Subdomain auf `uhl-code-apps` geändert (die alte enthielt den Namen der privaten E-Mail-Adresse) und das Protokoll des ersten Beta-Laufs gelöscht; Environment `cloudflare` nur für `main`, neues Token „scholion-ci-deploy“ (nur Workers Scripts: Edit, 1 Jahr) als Environment-Secret, Repository-Secrets und altes Token gelöscht. Noch empfohlen, deine Entscheidung: Ruleset für `main` (Löschen und Force-Push sperren, Pull Request nötig, du als Ausnahme); unter Settings → Actions Freigabe für Fork-Workflows, „Allow GitHub Actions to create and approve pull requests“ aus, „Require actions to be pinned to a full-length commit SHA“ an; im Cloudflare-Konto keine Zahlungsart hinterlegen.
- **Blocker:** keine

## Entscheidungen

Details und Begründungen: [docs/decisions/README.md](docs/decisions/README.md).

| ID | Frage | Antwort | Datum |
|---|---|---|---|
| D-01 | Endgültiger Name | vertagt bis vor der Public Beta (M07-13); „Scholion“ bleibt Arbeitstitel. Neuer Name bevorzugt, weil es „Scholia“ schon gibt (iPad-App, Wikidata-Werkzeug) | 2026-11-25 |
| D-02 | Lizenz | MPL-2.0 für den Code, CC BY 4.0 für die Dokumentation | 2026-11-25 |
| D-03 | Repository-Host | GitHub mit GitHub Actions | 2026-11-25 |
| D-04 | Domain und Hosting | Cloudflare; kostenlose Subdomain für Entwicklung, eigene Domain direkt nach D-01 und vor der Public Beta | 2026-11-25 |
| D-05 | Apple Developer Program | vorerst nein; iPad/iPhone nutzen die PWA; Neubewertung in M11 | 2026-11-25 |
| D-06 | Android-Stores | Google Play und F-Droid, Einrichtung in M11 | 2026-11-25 |
| D-07 | Anrede im Deutschen | unpersönlich, „du“ nur wo unvermeidbar | 2026-11-25 |
| D-08 | Lizenz der Beispielprojekte und Vorlagen | CC0 – frei ohne Bedingungen, damit Nutzer eigene Arbeiten darauf aufbauen können (ADR-0013) | 2026-11-29 |
| D-09 | Lizenzen, die Entwicklungswerkzeuge mitbringen | BlueOak-1.0.0, CC0-1.0 und CC-BY-4.0 nur in Werkzeugen erlaubt; in der App braucht jede eine neue Entscheidung (architecture.md, Dependency policy) | 2026-11-29 |

## Werkzeugversionen

Neueste stabile Versionen laut npm-Registry und nodejs.org; beim Installieren werden genau diese Versionen festgeschrieben, danach hält Renovate sie aktuell. Abweichungen von den Specs hält ADR-0014 fest (M00-02).

| Werkzeug | Version | Lizenz | Geprüft am |
|---|---|---|---|
| Node.js | 26.14.0 in `.node-version` (seit M00-14, damit die CI genau diese Version nutzt; von Renovate am 2026-12-05 angehoben); lokal 26.13.1 aus dem CachyOS-Paket, bis es nachzieht – `engines` verlangt nur ≥ 26. LTS „Lithium“; ohne Corepack, pnpm daher über `packageManager` | MIT | 2026-12-05 |
| pnpm | 12.23.0 | MIT | 2026-11-29 |
| Turborepo | 2.11.13 | MIT | 2026-11-29 |
| TypeScript | 6.0.3 – nicht 7.0.2, weil typescript-eslint und eslint-plugin-lingui noch höchstens 6.0 können | Apache-2.0 | 2026-11-29 |
| Vite | 8.4.0 (mit `@vitejs/plugin-react` 6.3.0) | MIT | 2026-11-29 |
| React, React DOM | 19.3.1 | MIT | 2026-11-29 |
| React Aria Components | 1.22.1 | Apache-2.0 | 2026-11-29 |
| Tailwind CSS, `@tailwindcss/vite` | 4.3.5 | MIT | 2026-11-29 |
| TanStack Router | 1.170.46 | MIT | 2026-11-29 |
| Zustand | 5.1.0 | MIT | 2026-11-29 |
| Loro (`loro-crdt`) | 1.19.1 | MIT | 2026-11-29 |
| `loro-prosemirror` | 0.4.4 | MIT | 2026-11-29 |
| Tiptap (`@tiptap/core`, `/pm`, `/react`) | 3.35.1 | MIT | 2026-11-29 |
| `prosemirror-flat-list` | 0.7.4 | MIT | 2026-11-29 |
| Lingui (`@lingui/core`, `/react`, `/cli`, `/vite-plugin`, `/format-po`, `/babel-plugin-lingui-macro`) | 6.12.0 | MIT | 2026-11-29 |
| Makro-Umwandlung für Lingui: `@rolldown/plugin-babel`, `@babel/core` | 0.3.2, 8.1.4 | MIT | 2026-11-29 |
| `eslint-plugin-lingui` | 0.16.0 | MIT | 2026-11-29 |
| `vite-plugin-pwa` (Workbox 7.4.1) | 2.0.0 | MIT | 2026-11-29 |
| Vitest | 5.1.2 | MIT | 2026-11-29 |
| `@types/node` | 26.6.11 | MIT | 2026-11-29 |
| `yaml` (liest `pnpm-workspace.yaml` in den Repo-Prüfungen) | 2.9.1 | ISC | 2026-11-29 |
| fast-check | 4.11.0 | MIT | 2026-11-29 |
| happy-dom | 21.0.4 | MIT | 2026-11-29 |
| Testing Library (`@testing-library/react`, `/dom`) | 16.3.3, 10.4.2 | MIT | 2026-11-29 |
| `@types/react`, `@types/react-dom` | 19.3.3, 19.3.0 | MIT | 2026-11-29 |
| `@vitest/browser-playwright` (Vitest-Browser-Modus) | 5.1.2 | MIT | 2026-11-29 |
| Playwright, `@playwright/test` | 1.65.1 (Chromium 159, Firefox 159; WebKit läuft auf CachyOS nicht) | Apache-2.0 | 2026-11-29 |
| Playwright-Docker-Image (nur Bildvergleich, ADR-0015) | `mcr.microsoft.com/playwright:v1.65.1-noble`, per Digest festgelegt in `e2e/support/browser-server.ts`; Ubuntu 24.04 mit allen drei Browsern | Apache-2.0 (Playwright), Ubuntu-Pakete gemischt – nur Testwerkzeug, nie ausgeliefert | 2026-12-01 |
| `@axe-core/playwright` | 4.14.1 | MPL-2.0 | 2026-11-29 |
| ESLint, `@eslint/js` | 10.15.0, 10.0.1 – nicht 10.16.0, das am 2026-11-27 erschien und noch unter die Drei-Tage-Regel fällt | MIT | 2026-11-29 |
| typescript-eslint | 8.74.0 | MIT | 2026-11-29 |
| `eslint-plugin-react-hooks` | 7.1.1 | MIT | 2026-11-29 |
| `eslint-plugin-jsx-a11y` | 6.10.2 über `@eslint/compat` 2.1.1 (Ersatz: `eslint-plugin-jsx-a11y-x` 0.2.0) | MIT, Compat Apache-2.0 | 2026-11-29 |
| `@eslint-community/eslint-plugin-eslint-comments` (verlangt eine Begründung bei jeder abgeschalteten Regel) | 4.8.1 | MIT | 2026-11-29 |
| Prettier | 3.10.1 | MIT | 2026-11-29 |
| dependency-cruiser | 18.9.0 | MIT | 2026-11-29 |
| zod (prüft Eingaben; seit M00-03c in den Repo-Prüfungen, später in `core` und `crypto`) | 4.6.7 | MIT | 2026-11-29 |
| Comlink | 4.4.2 | Apache-2.0 | 2026-11-29 |
| Argon2id-Kandidaten | hash-wasm 4.13.0, `@noble/hashes` 2.4.0 – Wahl in M00-09a | MIT | 2026-11-29 |
| wrangler (Cloudflare-Deploy, seit M00-15 im Einsatz) | 4.169.1 – ohne die `@img/*`-Binärdateien von sharp (LGPL), `ws` von miniflare per Override auf 8.23.1 (GHSA-37g9-w4hg-h9qr; Renovate hebt den Override an) | MIT oder Apache-2.0 | 2026-12-02 |
| Lighthouse CI (`@lhci/cli`) | 0.16.1 | Apache-2.0 | 2026-11-29 |
| Yjs (nur Vergleich im Spike) | 13.6.33 | MIT | 2026-11-29 |
| Tauri (CLI, API; ab M08) | 2.13.0 | Apache-2.0 oder MIT | 2026-11-29 |
| Rust (lokal) | 1.91.1 – vor M08 `rustup update` | MIT oder Apache-2.0 | 2026-11-29 |
| GitHub Actions (per Commit-SHA festgelegt) | `actions/checkout` 7.0.1, `actions/setup-node` 7.1.0, `pnpm/action-setup` 6.1.1, `actions/upload-artifact` 7.0.2; Jobs mit Browsern laufen im Playwright-Image (oben) | MIT | 2026-12-01 |

## Spike-Ergebnisse

Wird in M00-10 bis M00-12 ausgefüllt: Kurzfassung der Messungen, Entscheidung, Link auf das ADR.

## Meilensteine

| MS | Status | Abgeschlossen am | Demo auf Geräten |
|---|---|---|---|
| M00 | offen | | |
| M01 | offen | | |
| M02 | offen | | |
| M03 | offen | | |
| M04 | offen | | |
| M05 | offen | | |
| M06 | offen | | |
| M07 | offen | | |
| M08 | offen | | |
| M09 | offen | | |
| M10 | offen | | |
| M11 | offen | | |
| M12 | offen | | |

## Protokoll

Neueste Einträge oben. Format: `JJJJ-MM-TT · Aufgabe · Was ist für Nutzer neu · Commit`

- 2026-12-05 · M00-15 · Die App ist online: die Beta unter https://scholion-beta.uhl-code-apps.workers.dev aus jedem Push auf `main`, eine Vorschau `pr-<nr>-…` für jeden eigenen Pull Request; noch der Platzhalter, aber mit allen Sicherheits-Headern aus der Spec (CSP, Trusted Types vorerst nur meldend, HSTS ohne preload, COOP/CORP), Hash-Dateien ein Jahr unveränderlich, die Seite immer frisch geprüft, Post-Quanten-Schlüsselaustausch X25519MLKEM768 von Cloudflare (mit curl gesehen), in Chromium und Firefox keine Konsolenmeldung. Kostenlos: nur statische Dateien, kein Worker-Code, Request-Logs aus. Werkzeug `wrangler` (Cloudflare) ohne die LGPL-Binärdateien von sharp, ohne Telemetrie und Update-Abfrage. Die Sicherheits-Reviews fanden drei echte Fehler, alle behoben: (1) mein Ausdruck für „ohne Cache“ ergab in GitHub immer „mit Cache“; (2) Repository-Secrets wären für Workflows auf jedem Branch lesbar gewesen – jetzt in der Environment `cloudflare`, nur für `main`; (3) der Deploy-Job führte Code des Pull Requests aus – Vorschauen laufen jetzt über einen eigenen Workflow vom Stand von `main`, der PR liefert nur gebaute Dateien; dazu eine Sperre gegen symbolische Links, über die das Token veröffentlicht werden könnte. Auf der echten Beta gefunden und behoben: eine fehlende Skriptdatei bekam die Startseite mit Jahres-Cache (jetzt 404; wie App-Adressen zu `index.html` kommen, entscheidet M00-05a). Datenschutz: Cloudflare hatte die Subdomain aus deinem E-Mail-Namen gebildet – umbenannt, Protokoll gelöscht. Neue Sicherheitsmeldungen zu `cross-spawn` und `minimatch` per Lockfile behoben. Cross-Origin-Isolation bewusst nicht (kein `SharedArrayBuffer` nötig). Geteilt: die Prüfungen der veröffentlichten Seite folgen in M00-15b. Neue Abhängigkeit: `wrangler` (Werkzeug, nie ausgeliefert) · `feat(web): deploy to Cloudflare Workers static assets with security headers (M00-15, ENC-09)`
- 2026-12-01 · M00-14 · Für Nutzer nichts Sichtbares, aber ab jetzt prüft GitHub jede Änderung von selbst: Formatierung, Lint, Typen, Abhängigkeitsregeln, Lizenzen, bekannte Sicherheitslücken (`pnpm audit`), Build und Bundle-Budget, Unit-, Eigenschafts- und Browsertests, e2e auf Handy, Tablet und Desktop in Chromium, Firefox und WebKit mit axe, Selbsttest der Wächter und Bildvergleich – acht parallele Jobs, zusammen rund drei Minuten. Nachts: Leistungsmessung, Eigenschaftstests mit 10 000 Durchläufen, Audit (erster Lauf heute 03:17 UTC; mit dem nur lesenden Token kann ich ihn nicht per Klick starten, Ergebnis prüfe ich in der nächsten Sitzung). WebKit (Safari-Engine) lief damit zum ersten Mal und zeigte vier Eigenheiten, alle ursächlich behoben: OPFS gibt es nur mit dauerhaftem Browserprofil (Browsertests bekommen jetzt ein frisches je Lauf), WebSockets gehen anders durch den Proxy, unbehandelte Promise-Fehler heißen anders, aufgezeichnete Weiterleitungen sind in WebKit unmöglich. Die Referenzbilder vom Laptop stimmen in der CI ohne jede Toleranz (ADR-0015 bestätigt); das Image zu laden dauert 37 s, daher kein Cache. Jobs mit Browsern laufen im selben Playwright-Image, weil der Ubuntu-Paketspiegel auf manchen Runnern über 20 Minuten für die Browser-Bibliotheken brauchte. Vorab: die 17 Commits auf die noreply-Adresse umgeschrieben (keine private Adresse mehr in Commits oder Dateien), erster Push; `cross-spawn` wegen einer kritischen, nur Windows betreffenden Lücke auf 7.1.0. Renovate wartet 3 + 1 Tage, auch bei Sicherheitsupdates, und schlägt einen still verschobenen Tag nie vor. Regeln als Tests (SHA-Pins, nur lesendes Token, keine fremden Auslöser, keine Ausdrücke in Befehlen, keine Secrets, Pflichtschritte, Projektauswahl, Image überall gleich). Gegenprobe: ein absichtlich falscher Test im Entwurfs-PR #2 machte die CI rot. Spec-Abgleich: ein falscher Kommentar und fünf Hinweise, Sicherheits-Review: ein mittlerer Punkt (Digest-Updates ohne Altersprüfung) und Härtungen – alles umgesetzt. Keine neue Abhängigkeit (`yaml` jetzt auch im e2e-Paket) · `ci: GitHub Actions and Renovate (M00-14)`
- 2026-12-01 · M00-13c · Für Nutzer nichts Sichtbares. Versuch mit Turborepo 2.11.13 in einem Mini-Repo: Ein Kreis `core` → `test-utils` → `core` legt jede Aufgabe lahm („Cyclic dependency detected“), auch wenn die Rückrichtung nur eine devDependency ist und auch mit `--filter`, weil bei uns jede Aufgabe über `^transit` von den Paketen darunter abhängt. Regel deshalb (architecture.md, „Workspace conventions“): `test-utils` importiert kein anderes Paket und enthält nur fachfreie Helfer (Vitest-Setup, Netzwerk-Wächter, Engine-Wahl, später Fixture-Lader und Test-Uhr). Generatoren und Simulatoren, die Werte eines Pakets bauen, liegen in dessen `src/testing/` und heißen `@scholion/<paket>/testing` – der Projektgenerator in `core`, der Mehrgeräte-Simulator (M09-01) in `sync`. `pnpm depcruise` prüft das: `test-utils` darf kein Paket importieren, `src/testing/` gilt als Testcode (darf fast-check nutzen), Produktcode und Build-Konfiguration dürfen es nie importieren; fünf neue Fixture-Tests und ein Test, dass `test-utils` kein Workspace-Paket deklariert, beweisen es. Specs, `.claude/rules` und der `test-engineer`-Agent nachgezogen; der Spec-Abgleich fand vier Doku-Lücken (alte Ortsangaben, ungenaue Tabellenzeile), alle behoben. Keine neuen Abhängigkeiten · `build(deps): test helpers without package cycles (M00-13c)`
- 2026-12-01 · M00-13b · Für Nutzer nichts Sichtbares. Bildvergleich und Leistungsmessung für die e2e-Tests stehen. Laptop und CI rendern Schrift verschieden, darum laufen die Browser der Bildtests in Playwrights offiziellem Docker-Image (per Digest festgelegt, einmal ~2 GB laden); nur die Browser, Testlauf und Wächter bleiben auf dem Laptop (ADR-0015). Nebeneffekt: Bildtests laufen lokal auch in WebKit. Neun Bildprojekte (3 Engines × Handy/Tablet/Desktop, Maßstab 1, reduzierte Bewegung); Beispiel: der Platzhalter hell und dunkel, 18 Referenzbilder (zusammen 144 KB, alle angesehen). Gegenprobe von Hand: ein zusätzlicher Punkt in der Überschrift (10 Pixel) macht den Vergleich rot. Leistung: Projekt `perf` (Chromium als Handy), 4× CPU-Drosselung, Event Timing; der Platzhalter antwortet auf Taps mit p75 = 24 ms (Budget 100 ms). Selbsttests beweisen, dass ein 60-ms-Klick gemessen wird, die Drosselung wirkt und die Netzwerk-Falle auch die Container-Browser stoppt. Das Sicherheits-Review fand nur Niedriges, alles behoben: Der „geheime“ Serverpfad war über `/json` lesbar (entfernt, Doku ehrlich), Bereitschaft jetzt aus dem Container-Log, Playwrights `PW_TEST_CONNECT_*`-Variablen werden abgewiesen, nur lokales Docker, Image-Version wird beim Start geprüft. Keine neue npm-Abhängigkeit · `build(test): visual and performance helpers (M00-13b)`
- 2026-12-01 · M00-13e · Für Nutzer nichts Sichtbares. Jetzt ist jede Testart bewacht: Auch die Tests in echten Browsern (`*.browser.test.ts`) laufen hinter dem Fallen-Proxy aus M00-13a, je Engine ein eigener; nach jedem Test fragt der Browser per Vitest-Kommando nach, was gestoppt wurde, und der Test scheitert – auch wenn er den Fehler abfängt. Dafür laufen Browser-Testdateien je Engine nacheinander (heute 2 Dateien, kein Unterschied spürbar). Neu bewacht ist auch Vitests eigener Prozess (Konfiguration, Plugins, globales Setup – offener Punkt aus dem Review von M00-13d); was dort oder nach dem letzten Test ankommt, lässt den ganzen Lauf scheitern. Ein Selbsttest beweist das in Chromium und Firefox (http, https, Worker, WebSocket, beim Laden, in `beforeAll`/`afterAll`, `it.fails`; WebKit in der CI); dafür ein eigener kleiner Bericht, weil Vitests JSON-Bericht in Firefox die Fehlermeldung verliert. `pnpm test` startet deshalb in `test-utils` jetzt auch Browser (rund 3 s). Der Spec-Abgleich fand drei Doku-/Testlücken, das Sicherheits-Review einen echten Fehler: Vitest lädt die Konfiguration zweimal, die Abschlussprüfung schloss die falschen Fallen – jetzt ein Wächter pro Prozess, mit Regressionstest. Keine neuen Abhängigkeiten · `build(test): network guard for Vitest browser mode (M00-13e)`
- 2026-11-30 · M00-13d · Für Nutzer nichts Sichtbares. Kein Test kann mehr unbemerkt ins Internet: Unit-, Property- und Komponenten-Tests (happy-dom) und der Node-Teil der Playwright-Tests stoppen jede Verbindung, die nicht an die eigene Maschine geht, noch bevor eine DNS-Anfrage rausgeht, und der Test scheitert danach mit einer Liste – auch wenn der Code den Fehler abfängt. Anfragen beim Laden einer Testdatei, in `beforeAll`/`afterAll` oder in Tests, die scheitern sollen (`it.fails`), lassen die Datei scheitern. Ein Selbsttest beweist das in einem verschachtelten Vitest-Lauf mit der echten Konfiguration (16 Fälle, rund 1 s), der e2e-Selbsttest zusätzlich für Node-Code in Playwright-Specs. Die Aufgabe ist geteilt; die Vitest-Browser-Tests folgen in M00-13e. Der Spec-Abgleich fand eine echte Lücke: happy-dom schickt synchrone Anfragen aus einem eigenen Kindprozess – jetzt über happy-doms eigenen Haken abgefangen. Das Sicherheits-Review fand u. a., dass Playwrights `localhost`-Anfragen fälschlich gestoppt wurden und dass ein Umgebungs-Proxy (`NODE_USE_ENV_PROXY`) den Wächter blind machen würde; beides behoben, mit Tests. Keine neuen Abhängigkeiten · `build(test): network guard for Node test code (M00-13d)`
- 2026-11-30 · M00-13a · Für Nutzer nichts Sichtbares. `pnpm e2e` ist echt: Es baut die App und testet sie in Chromium und Firefox (WebKit in der CI) je als Handy (360 × 780), Tablet (820 × 1180) und Desktop (1280 × 800); `pnpm e2e --project chromium-phone` wählt eins. Erste Tests: Platzhalterseite öffnet sich, axe findet keine Barrierefreiheits-Fehler. Jeder Test scheitert automatisch bei Konsolenfehlern oder -warnungen und bei jeder Anfrage ins Netz: Der Browser läuft hinter einem eigenen „Fallen-Proxy“, der alles außer der eigenen Maschine abweist und meldet. Ein Selbsttest beweist das für 9 Fälle in jeder Engine. Das Sicherheits-Review fand eine echte Lücke im ersten Ansatz (Playwright-Routen): Weiterleitungen, Worker, Beacons und Anfragen des Tests selbst liefen daran vorbei – deshalb der Proxy. Die Aufgabe ist geteilt; die Wächter für Vitest und den Node-Teil der Playwright-Tests folgen in M00-13d. Neu: `@playwright/test` (Apache-2.0) und `@axe-core/playwright` (MPL-2.0), nur für Tests · `build(test): Playwright with nine projects, axe and guards (M00-13a)`
- 2026-11-29 · M00-13 · Für Nutzer nichts Sichtbares. M00-13 ist in vier Teile geteilt (13 Vitest, 13a Playwright, 13b Bildvergleich und Leistung, 13c Paket-Kreise). Alle Tests laufen jetzt über eine gemeinsame Vitest-Konfiguration; der Dateiname bestimmt die Testart: Unit, Property (fast-check; `FC_NUM_RUNS` für nächtliche Läufe, `FC_SEED` zum Nachstellen eines Fehlers), Komponenten (React in happy-dom) und neu `pnpm test:browser` in echtem Chromium und Firefox (OPFS, Worker). WebKit startet auf CachyOS nicht (es fehlen Ubuntu-Bibliotheken) und läuft deshalb nur in der CI; jeder Lauf sagt das. Ein Wächter-Test schlägt an, wenn eine Testdatei in keine Testart passt oder ihr Paket sie nicht ausführt. Die Lizenzprüfung zählt die Testwerkzeuge in `test-utils` jetzt als Entwicklungswerkzeuge, nicht als App. Das Sicherheits-Review fand nur Niedriges: ein Test hält den Browser-Testserver unsichtbar und ohne Google-Fonts-Seite; ein Netzwerk-Wächter für alle Tests kommt mit M00-13a. Nebenbei behoben: Turborepo hat Änderungen an `scripts/src/lint/lint.test.ts` beim Lint-Cache übersehen · `build(test): Vitest projects for unit, property, component and browser tests (M00-13)`
- 2026-11-29 · M00-04 · Für Nutzer nichts Sichtbares. `pnpm verify` prüft jetzt alles vor einem Commit (Typen, Lint, Tests, Build, Abhängigkeitsregeln, Lizenzen, Formatierung und das Budget: höchstens 180 KB JavaScript beim ersten Laden, heute 0,4 KB) in rund 10 s; `pnpm verify:fast` (kalt 19 s, sonst 4–5 s) läuft über den Stop-Hook am Ende einer Claude-Runde, wenn sich seit dem letzten grünen Lauf Code geändert hat. Das Budget-Limit liest die Prüfung direkt aus quality.md. `test:prop`, `e2e` und `i18n:*` sagen, mit welcher Aufgabe ihr Werkzeug kommt; ein Test schlägt an, wenn die Aufgabe abgehakt ist und der Platzhalter noch steht, ein anderer hält die Befehlstabelle in AGENTS.md aktuell · `build(scripts): verify gates and bundle budget (M00-04)`
- 2026-11-29 · M00-03c · Für Nutzer nichts Sichtbares. `pnpm licenses:check` prüft die Lizenz jedes der 383 Pakete im Lockfile gegen die Erlaubnisliste und nennt bei einem Verstoß den Weg, über den das Paket ins Projekt kommt. Die 55 Programmdateien für andere Systeme (macOS, Windows, Android …), die Linux nicht installiert, liest es aus der npm-Registry – einmal pro neuer Version mit Netz, danach offline aus dem Cache. BlueOak-1.0.0, CC0-1.0 und CC-BY-4.0 sind nur in Entwicklungswerkzeugen erlaubt (D-09). Das Sicherheits-Review fand zwei Lücken (Paketvarianten, Lizenz-Zusätze nach `WITH` wie die „Commons Clause“), beide geschlossen und mit Tests belegt; zod prüft jetzt auch in `scripts` alle Eingaben · `build(licences): licence check of every lockfile entry (M00-03c)`
- 2026-11-29 · M00-03b · Für Nutzer nichts Sichtbares. `pnpm depcruise` prüft, welches Paket welches importieren darf (Tabelle in architecture.md), dazu Import-Zyklen, nicht deklarierte Pakete, Test- und Build-Code im Produktcode und React im MCP-Server. 25 neue Tests beweisen, dass jede Regel anschlägt, und halten Regeln und Spec-Tabelle gleich. Die Tabelle hat jetzt eine Zeile für `test-utils` (nur Tests dürfen es nutzen), und `crypto` darf zod für das Schlüssel-Schema nutzen · `build(deps): dependency rules with dependency-cruiser (M00-03b)`
- 2026-11-29 · M00-03a · Für Nutzer nichts Sichtbares. `pnpm lint` prüft jetzt jedes Paket (ESLint 10 mit Typinformationen, React-, Barrierefreiheits- und Lingui-Regeln) und verbietet u. a. Uhr und Zufall im Datenkern, `any`, `@ts-ignore`, Importe ohne `.ts`-Endung, `.only` in Tests und abgeschaltete Regeln ohne Begründung; 23 neue Tests beweisen, dass jede Regel anschlägt. Ein zweiter Lauf kommt in unter einer Sekunde aus dem Cache · `build(lint): ESLint 10 rules with fixture tests (M00-03a)`
- 2026-11-29 · M00-03 · Für Nutzer fast nichts: `pnpm dev` zeigt eine Platzhalterseite mit dem Arbeitstitel. Darunter steht das Gerüst: 12 Pakete und 2 Apps mit je einem Test, alle Versionen an einer Stelle (pnpm-Katalog), pnpm installiert nichts, was jünger als drei Tage ist oder Installationsskripte ausführen will; Turborepo-Telemetrie aus · `build(repo): monorepo scaffold (M00-03)`
- 2026-11-29 · M00-02 · Für Nutzer nichts Neues. Werkzeug-Basis festgelegt (ADR-0014): TypeScript 6 statt 7, ESLint 10, Lingui 6, Vite 8, Vitest 5, Node 26, pnpm 12, Hosting auf Cloudflare Workers; alle Specs nennen jetzt dieselben Versionen · `docs(adr): 0014 toolchain baseline (M00-02)`
- 2026-11-29 · M00-01 · Lizenzen stehen fest und liegen im Repository: Code MPL-2.0 (`LICENSE`, unverändert von mozilla.org), Doku CC BY 4.0 (`docs/LICENSE.md`), Beispielprojekte und Vorlagen CC0 (D-08, ADR-0013). Damit ist der offene Punkt vom 2026-11-25 erledigt · `docs(adr): 0013 CC0 for sample projects and templates (M00-01)`

- 2026-11-29 · M00 geplant · Für Nutzer noch nichts Neues. 28 Aufgaben in Arbeitsreihenfolge, Werkzeugversionen geprüft (TypeScript 6 statt 7, ESLint 10, Lingui 6), Referenzgeräte festgelegt · `docs(roadmap): plan M00`
- 2026-11-29 · — · Git-Repository angelegt, Ausgangsstand gesichert · 1bea744

- 2026-11-25 · — · Konzept überarbeitet: Designsystem vertieft (Tokens mit geprüften Kontrasten, Typografie, Bewegung, Handwerks-Checkliste), neue Bauteil-Spezifikation components.md, Referenzscreens, elf Komfort-Features (APP-14 bis APP-21, SKZ-13, TXT-20, TXT-21), Design-Feinschliff vor Beta und 1.0 · —
- 2026-11-25 · — · Anforderung Verschlüsselung aufgenommen: ENC-01 bis ENC-10, ADR-0012, docs/tech/encryption.md, Aufgaben in M00, M01, M06–M09, M11, M12 · —
- 2026-11-25 · M00-01 (teilweise) · Entscheidungen D-02 bis D-07 getroffen, D-01 vertagt; offen bleibt die Lizenzdatei · —
- 2026-11-25 · — · Startpaket: Spezifikation, Roadmap, Claude-Code-Konfiguration, drei Beispielprojekte · —

## Bekannte Probleme und offene Punkte

- ~~Für M00-14 (CI): Registry-Cache der Lizenzprüfung nicht zwischen Branches teilen~~ – erledigt: die CI legt ihn gar nicht in den Cache.
- Für die ersten React-Bauteile (M00-05a, M00-06): eine eigene Lint-Regel `scholion/no-raw-html` gegen ungeprüftes HTML (`dangerouslySetInnerHTML`, `innerHTML`, `insertAdjacentHTML`, `document.write`, `srcdoc`), mit einer Ausnahme nur für das spätere DOMPurify-Modul (Vorschlag aus dem Sicherheits-Review von M00-03a).
- Für M00-12 und M04 (Satzgeschichte): Die Satztrennungs-Regeln liegen laut versioning.md in `packages/i18n`, die Satzgeschichte aber in `packages/core`, und `core` darf `i18n` nicht importieren (seit M00-03b geprüft). Vorschlag: `core` bekommt die Satztrennung als Funktion übergeben, die App setzt die aus `i18n` ein.
- Aus M00-14, für später: (1) Die nächtlichen Eigenschaftstests laufen mit 10 000 Durchläufen; sobald echte CRDT-Eigenschaften kommen (M00-10a), reichen Vitests 5 s je Test womöglich nicht – dann `testTimeout` im `prop`-Projekt für Nachtläufe anheben. (2) Jobs, die etwas veröffentlichen (Deploy ab M00-15, Releases in M12), bauen ohne wiederhergestellten Cache (security-privacy-legal.md, Supply chain). (3) GitHub schaltet den nächtlichen Lauf nach 60 Tagen ohne Aktivität im Repo ab; dann per Klick wieder starten. (4) cross-spawn 7.1.2 behebt eine Windows-Regression aus 7.1.0 (für uns ohne Belang); Renovate bringt sie nach der Wartezeit. (5) Der Ubuntu-Paketspiegel der Runner war im ersten Lauf mal schnell, mal extrem langsam – darum laufen Browser-Jobs im Playwright-Image; Jobs ohne Browser brauchen keine Systempakete.
- Für M00-15b (gefunden in M00-15): (1) Cloudflare hängt NEL/Report-To-Header an – Browser würden Netzwerkfehler an a.nel.cloudflare.com melden, ohne Zustimmung; klären, ob und wie sich das für workers.dev abstellen lässt, sonst dokumentieren. (2) `http://` liefert die Seite ohne Umleitung aus; Browser fragen `.dev` nie per HTTP an (HSTS-Preload der Endung), aber der ENC-09-Test „HTTPS only“ braucht eine Entscheidung. (3) Lighthouse und der Deployment-Test laufen gegen die Vorschau bzw. Beta, also mit Netz – außerhalb der Test-Runner mit Netzwerkwächter. (4) Ein 404 unter `/assets/*` bekommt die Jahres-Cache-Regel: prüfen, ob Browser den 404 speichern (Problem nur beim Zurückrollen auf eine ältere Version). (5) `workflow_run` gibt es nur bei GitHub; ein Umzug zu Forgejo bräuchte einen anderen Weg, das Token von PRs fernzuhalten. (6) `miniflare>ws`-Override entfernen, sobald miniflare ws ≥ 8.23.0 verlangt.
- Aus dem Sicherheits-Review von M00-13a, bewusst später: (1) Der Netzwerk-Wächter lässt jeden Port auf der eigenen Maschine durch, ein Test könnte also einen lokalen Dienst (z. B. eine lokale KI) erreichen – enger fassen, sobald Tests feste lokale Server brauchen; (2) DNS-Vorabfragen, WebRTC und WebTransport umgehen jeden Proxy – die WebRTC-Synchronisierung in M09 braucht einen eigenen Wächter; (3) ab M00-15 die Sicherheits-Header (CSP) auch in `vite preview` ausliefern, damit e2e-Tests sie mitprüfen.
- Aus dem Sicherheits-Review von M00-13d, bewusst später: (1) ~~Der Vitest-Hauptprozess ist noch unbewacht~~ – erledigt mit M00-13e; (2) jeder Test könnte das Protokoll des Wächters über `guardNodeNetwork().endTest()` selbst leeren – später auf die Setup-Dateien beschränken (Lint-Regel oder eigener Einstiegspunkt); (3) Anfragen nach dem letzten `afterAll` einer Datei oder in Dateien, deren Tests alle übersprungen werden, werden gestoppt, aber nicht gemeldet. Die Grenzen stehen in quality.md („No live network“).
- Aus M00-13c, für später: (1) Der Projektgenerator liegt in `@scholion/core/testing`; die nächtlichen Leistungstests in `e2e/` dürfen nur `core` und `test-utils` importieren und können ein erzeugtes Projekt daher nicht selbst über `vault` speichern – beim Planen der Leistungstests (spätestens M04-12) klären, z. B. Projektdateien vorab mit einem Skript in `scripts/` erzeugen. (2) Sobald die Abdeckungsmessung eingerichtet wird, `src/testing/**` ausnehmen, sonst verzerren Testhelfer das 90-%-Ziel von `core`.
- Aus M00-13b, bewusst später: (1) Bildtests mit Docker Desktop, rootless Docker oder Podman sind ungeprüft – dort erreicht `--network=host` die Loopback-Adresse des Rechners womöglich nicht (dann scheitern die Tests, es leckt nichts); (2) über denselben Container könnten künftig auch die normalen e2e-Tests lokal in WebKit laufen (heute nur in der CI).
- Rust ist lokal auf 1.91.1 (November 2025); vor der Desktop-App in M08 `rustup update` ausführen.
- Vorschlag aus dem Sicherheits-Review von M00-03 (Entscheidung des Maintainers, weil Agenten ihre eigenen Rechte nicht ändern): `.claude/settings.json` erlaubt `pnpm *` ohne Nachfrage, also auch `pnpm dlx` (lädt beliebige Pakete und führt sie aus), `pnpm add`, `pnpm approve-builds` und `pnpm config set`. Diese vier besser auf „nachfragen“ stellen.
- CLAUDE.md (Abschnitt „Hooks“) nennt nur `docs/`, `fixtures/` und `.claude/` als nicht formatiert; seit M00-03 lässt Prettier auch die Leitfäden in der Wurzel (PROGRESS.md, AGENTS.md …) unverändert (`.prettierignore`). Kann bei Gelegenheit ergänzt werden.
