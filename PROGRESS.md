# Fortschritt

Arbeitsstand für den Maintainer und für Claude Code. Claude hält diese Datei aktuell: „Jetzt“ bei jedem Aufgabenwechsel, das Protokoll nach jeder erledigten Aufgabe, die Meilenstein-Tabelle am Ende jedes Meilensteins.

## Jetzt

- **Meilenstein:** M00 — Fundament und Spikes, noch nicht geplant (nächster Schritt: `/milestone-plan M00`)
- **Aufgabe:** —
- **Wartet auf den Maintainer:** nichts. D-01 (endgültiger Name) folgt vor der Public Beta in M07-13.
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

## Werkzeugversionen

Wird in M00-02 ausgefüllt.

| Werkzeug | Version | Lizenz | Geprüft am |
|---|---|---|---|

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

- 2026-11-25 · — · Konzept überarbeitet: Designsystem vertieft (Tokens mit geprüften Kontrasten, Typografie, Bewegung, Handwerks-Checkliste), neue Bauteil-Spezifikation components.md, Referenzscreens, elf Komfort-Features (APP-14 bis APP-21, SKZ-13, TXT-20, TXT-21), Design-Feinschliff vor Beta und 1.0 · —
- 2026-11-25 · — · Anforderung Verschlüsselung aufgenommen: ENC-01 bis ENC-10, ADR-0012, docs/tech/encryption.md, Aufgaben in M00, M01, M06–M09, M11, M12 · —
- 2026-11-25 · M00-01 (teilweise) · Entscheidungen D-02 bis D-07 getroffen, D-01 vertagt; offen bleibt die Lizenzdatei · —
- 2026-11-25 · — · Startpaket: Spezifikation, Roadmap, Claude-Code-Konfiguration, drei Beispielprojekte · —

## Bekannte Probleme und offene Punkte

Keine.
