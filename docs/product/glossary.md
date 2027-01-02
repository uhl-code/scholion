# Glossary

Domain vocabulary used in code, UI and documentation. Code uses the **code name**. UI labels come from translation catalogs; the English and German labels below are the reference wording for translators. Keep one word per concept everywhere ([../ux/design-system.md](../ux/design-system.md#voice-and-microcopy)).

| Code name | English UI | German UI | French UI | Meaning |
|---|---|---|---|---|
| `project` | Project | Projekt | Projet | One scholarly work (paper, thesis, book). |
| `brief` | Brief | Steckbrief | Fiche | Question, thesis, audience, scope, constraints of a project. |
| `question` | Research question | Forschungsfrage / Fallfrage | Question de recherche | The question the work answers; the first line a user types. |
| `outline` | Outline | Gliederung | Plan | Tree of sections. |
| `section` | Section | Abschnitt | Section | Node of the outline, with heading, number, status, budget. |
| `keyStatement` | Key statement | Kernaussage | Idée principale | One sentence summarising what a section establishes. |
| `sketch` | Sketch | Skizze | Esquisse | Thinking layer of a section, made of blocks. |
| `block` | Block | Baustein | Élément | Unit of the sketch with a type (thought, claim …). |
| `prose` | Text | Text | Texte | Formulated layer of a section, made of paragraphs. |
| `paragraph` | Paragraph | Absatz | Paragraphe | Prose block. |
| `sentence` | Sentence | Satz | Phrase | Unit of the sentence ledger. |
| `sendToText` | Formulate | Ausformulieren | Rédiger | Turn sketch blocks into a prose scaffold. |
| `source` | Source | Quelle | Source | Bibliographic item (CSL-JSON). |
| `library` | Library | Bibliothek | Bibliothèque | All sources of a project. |
| `excerpt` | Excerpt | Exzerpt | Extrait | Quote, paraphrase or note tied to a source and pinpoint. |
| `locator` | Pinpoint | Fundstelle | Référence précise | Page, Rn., §, paragraph … within a source. |
| `citation` | Citation | Zitat | Citation | Reference to one or more sources in text. |
| `note` | Note | Notiz | Note | Atomic note (Zettel) with links. |
| `debate` | Dispute | Meinungsstreit / Streitstand | Controverse | Question with positions, arguments and own view. |
| `position` | Position | Ansicht | Position | One answer to a debate's question, with proponents. |
| `argument` | Argument | Argument | Argument | Reason for or against a position, with kind and strength. |
| `ownView` | Own view | Stellungnahme | Prise de position | The author's decision with reasons. |
| `derivation` | Derivation | Herleitung | Dérivation | Ordered steps with justifications. |
| `step` | Step | Schritt | Étape | One line of a derivation. |
| `board` | Canvas | Leinwand | Tableau | Spatial arrangement of cards. |
| `term` | Term | Begriff | Terme | Glossary entry; may define an abbreviation. |
| `inbox` | Inbox | Eingang | Boîte de réception | Captured items from outside the app. |
| `parkingLot` | Parking lot | Parkplatz | Parking d'idées | Stray thoughts captured during focused work. |
| `version` | Version | Version | Version | Earlier state of a sentence. |
| `variant` | Variant | Variante | Variante | Alternative formulation kept alongside the active one. |
| `snapshot` | Snapshot | Fassung | Version enregistrée | Named state of the whole project. |
| `experiment` | Experiment | Experiment | Essai | Fork of the project to try a different structure. |
| `provenance` | Origin | Herkunft | Origine | Whether text was typed, pasted, imported, AI-suggested … |
| `check` | Check | Prüfung | Vérification | Rule that finds issues (missing source, …). |
| `changeSet` | Proposed changes | Änderungsvorschläge | Modifications proposées | Changes from AI, other programs or imports awaiting review. |
| `contextPack` | AI pack | KI-Paket | Dossier IA | Markdown bundle copied to an AI chat. |
| `vault` | Project folder | Projektordner | Dossier du projet | On-disk representation of a project. |
| `marginRail` | Margin | Randspalte | Marge | Column beside the text with markers. |
| `randnummer` | Margin number | Randnummer (Rn.) | Numéro marginal | Paragraph number in the margin for long legal works. |
| `redThread` | Red thread | Roter Faden | Fil conducteur | Overview of key statements in order. |
| `focusSession` | Focus session | Fokussitzung | Session de concentration | Time-boxed or open work session with a goal. |
| `encryptedProject` | Encrypted project | Verschlüsseltes Projekt | Projet chiffré | Project whose stored data is readable only after unlocking. |
| `passphrase` | Passphrase | Passphrase | Phrase secrète | Secret phrase that unlocks an encrypted project. |
| `recoveryKey` | Recovery key | Wiederherstellungsschlüssel | Clé de récupération | Long random key, saved once, that unlocks the project if the passphrase is lost. |
| `lock` | Lock | Sperren | Verrouiller | Close access to an encrypted project until it is unlocked again. |
| `capture` | Capture | Festhalten | Noter | Save a stray thought into the parking lot without leaving the current place. |
| `peek` | Peek | Vorschau | Aperçu | Preview card of a citation, reference, link, term or footnote. |
| `snippet` | Text snippet | Textbaustein | Bloc de texte | Reusable phrase with placeholders, inserted with `;;`. |
| `appearance` | Appearance | Darstellung | Apparence | Theme, text size, spacing, line length, font and density. |
| `theme` | Theme | Farben | Couleurs | Automatic, Light, Dark, Reading room, High contrast (Automatisch, Hell, Dunkel, Lesesaal, Hoher Kontrast). |
| `density` | Density | Abstände der Oberfläche | Densité | How close the rows of the interface stand: comfortable or compact. |
| `saveAsFile` | Save as a file | Als Datei sichern | Enregistrer dans un fichier | Write a project, or a recovery key, into a file the user keeps. In German always "sichern"; "gespeichert" is what the app does by itself. |
| `trash` | Trash | Papierkorb | Corbeille | Deleted sections of a project, or deleted projects, kept for 30 days. |

The types of blocks (`blockType`), as the slash menu names them. `note` is another word here than above: a note to oneself in the sketch, no atomic note. `embed` and `ink` are not in the list, because they come with what they show (a dispute, a drawing). "Section" (Abschnitt: Neue Überschrift) stands in the menu, too, but is no block.

| Code name | English UI | German UI | French UI | Description in the menu |
|---|---|---|---|---|
| `thought` | Thought | Gedanke | Idée | — |
| `question` | Question | Frage | Question | What needs an answer |
| `claim` | Claim | Behauptung | Thèse | What the work argues |
| `pro` | Pro | Pro | Pour | Speaks for it |
| `contra` | Contra | Contra | Contre | Speaks against it |
| `evidence` | Evidence | Beleg | Preuve | Supports a statement |
| `definition` | Definition | Definition | Définition | What a term means |
| `example` | Example | Beispiel | Exemple | — |
| `quote` | Quote | Wörtliches Zitat | Citation textuelle | — |
| `formula` | Formula | Formel | Formule | — |
| `todo` | To-do | Aufgabe | À faire | To tick off |
| `note` | Note to self | Notiz an mich | Note pour soi | — |
