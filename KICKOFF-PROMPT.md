# Prompts für Claude Code

Den jeweiligen Block in Claude Code einfügen (VS Code oder Terminal), im Ordner `scholion`.

## 1. Allererster Start

```
Hallo! Dieses Repository enthält die vollständige Spezifikation für die App „Scholion“ (Arbeitstitel), aber noch keinen Code.

Lies bitte CLAUDE.md, AGENTS.md, START-HIER.md, docs/README.md und docs/roadmap/README.md. Prüfe dann mit `node .claude/scripts/check-docs.mjs`, ob die Dokumentation in sich stimmig ist.

Meine Entscheidungen D-02 bis D-07 stehen schon in docs/decisions/README.md; den Namen (D-01) legen wir vor der Public Beta fest.

Führe danach den Skill milestone-plan für M00 aus. Erkläre technische Punkte kurz und in einfachen Worten; ich programmiere als Hobby.
```

## 2. Jede weitere Sitzung

```
/next-task
```

Oder einfach: `weiter`

## 3. Neuer Meilenstein

```
/milestone-plan M01
```

## 4. Ende eines Meilensteins

```
Schließe M01 ab: Prüfe die Exit-Kriterien, führe /verify aus, aktualisiere PROGRESS.md und gib mir das Demo-Skript als kurze Checkliste für Handy, iPad und Laptop – mit der Vorschau-Adresse.
```

## 5. Rückmeldung nach dem Testen

```
Ich habe M01 getestet.
Gerät und Browser: Samsung Galaxy S21 FE, Chrome
Was ich gemacht habe: …
Was passiert ist: …
Was ich erwartet hätte: …
(Screenshot anbei)
Nimm das bitte als Aufgaben in den Meilenstein auf und priorisiere sie.
```

## 6. Etwas ist kaputt

```
Fehler: … (genaue Meldung oder Screenshot)
Schritte zum Nachstellen: …
Schreib zuerst einen Test, der den Fehler zeigt, und behebe ihn dann.
```

## 7. Entscheidung nachträglich ändern

```
Ich möchte D-02 ändern: … Halte das bitte mit /adr fest und passe alle betroffenen Stellen an.
```

## 8. Neue Idee

```
Neue Idee: … Prüfe bitte, ob sie zu den Produktprinzipien passt. Wenn ja, nimm sie mit Feature-ID, Priorität und Abnahmekriterien in den Feature-Katalog auf und ordne sie einem Meilenstein zu – aber setze sie noch nicht um.
```

## 9. Release vorbereiten

```
/release-check 0.8.0-beta.1
```

## Tipps

- **Plan-Modus:** Bei größeren Aufgaben plant Claude zuerst und wartet auf dein Okay. Du kannst ihn auch selbst einschalten (Umschalt+Tab im Terminal, Modus-Auswahl in VS Code).
- **Lange Sitzungen:** Nach einem Meilenstein `/compact` oder eine neue Sitzung; der Stand steht in `PROGRESS.md`.
- **Unterbrechen:** Esc stoppt Claude sofort; dann in einem Satz sagen, was stattdessen passieren soll.
- **Screenshots:** Bei UI-Problemen hilft ein Screenshot mehr als eine Beschreibung – einfach in den Chat ziehen.
