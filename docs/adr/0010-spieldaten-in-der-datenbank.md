# Spieldaten in der Datenbank

## Ausgangslage vor Welle 1

SWU lädt die Spielinhalte beim Start aus YAML-Dateien im Submodul `game-data` (`GAME_DATA_PATH`). Gemeint sind Waren, Gebäude, Terraforming, Kolonieklassen, Module, Fertigung, Rümpfe und Schiffsklassen, Forschung, Kampf, Torpedos und Handel. `GameDataService` (global, `onModuleInit`) hält die Daten in Maps und bietet rund 60 synchrone Getter an. 139 Backend-Dateien hängen davon ab.

Einige Bereiche liegen schon heute zusätzlich in Tabellen, sind dort aber nur eine Projektion. `ShipClassService.seedDefaults()` überschreibt `ship_class_defs` bei jedem Start aus `ship-classes.yaml`, und `FactionService.seedDefaults()` macht dasselbe für Fraktionen. Was ein Admin in der Datenbank ändert, geht deshalb beim nächsten Neustart verloren. Der Admin-Schiffseditor kann nur Baupläne und Spawns pflegen.

STU kennt keinen Inhalts-Seed. Rümpfe und Module liegen nur in der Datenbank und werden im Admin-Werkzeug `CreateRump` gepflegt. Eine neue Umgebung entsteht per Dump.

Der Product Owner hat am 2026-11-17 die Umstellung auf DB-basierte Spieldaten beschlossen. Die fachlichen Einzelheiten wurden am 2026-12-13 und der vollständige DB-Zielzustand am 2026-12-14 festgelegt (sh-AUD-02).

## Entscheidung

1. **Die Datenbank ist die einzige Laufzeitquelle für alle Spielinhalte.** Zielzustand ist, dass Waren, Gebäude, Terraforming, Kolonieklassen, Module, Fertigung, Rümpfe, Schiffsklassen, Forschung, Kampf, Torpedos, Handel und ihre Beziehungen in PostgreSQL liegen. Admin-Editoren pflegen diese Werte. Nach der jeweiligen Umstellung gibt es für den Bereich keinen YAML-Leser und keinen YAML-Fallback; nach Abschluss aller Wellen gilt das für das gesamte Spiel.
2. **Ein versionierter JSON-Snapshot dient ausschließlich dem Dev-/CI-Seed.** Er bildet einen freigegebenen Datenbankstand ab und versorgt frische Entwicklungs-, CI- und Integrationstest-Datenbanken reproduzierbar. Der Seed liest kein YAML und ist kein Produktions-Laufzeitweg. Historische Eingaben, die frühere TypeORM-Migrationen für einmalige Übernahmen benötigen, bleiben unveränderlich und im Migrationspfad isoliert; aktuelle Katalogänderungen fließen nicht in diese Eingaben zurück.
3. **YAML ist nur ein optionales Ausgabeformat.** Ein Export kann Datenbankinhalte im `game-data`-Format für Review, Diff oder Archiv ablegen. YAML-Änderungen werden nie zurückimportiert und sind weder Seedquelle noch Laufzeit-Fallback. Das Submodul `game-data` ist damit kein maßgeblicher Datenbestand.
4. **STU dient als Schema- und Beziehungsreferenz.** Seine normalisierten Tabellen helfen, Entitäten, Kosten, Funktionen, Voraussetzungen und geordnete Zuordnungen sinnvoll zu modellieren. STU ist weder Laufzeitquelle noch Autorität für SWU-Spielwerte oder SWU-Identitäten. Übernommen werden nur fachlich geprüfte SWU-Werte.
5. **Beziehungen werden relational und explizit gespeichert.** Eigenständige, häufig genutzte Beziehungen erhalten passende Tabellen, Fremdschlüssel und bei Listen eine stabile Position. Fachlich referenzierte Datensätze werden vor versehentlichem Löschen geschützt. Eigenschaften bleiben explizit; Namen oder IDs dienen nicht als versteckte Regelschalter. Forschungsnamen in Moduldefinitionen sind Beschriftungen. Nur ausdrücklich zugeordnete Forschungs-IDs sind Voraussetzungen.
6. **Änderungen bleiben nachvollziehbar.** Jeder schreibende Admin-Zugriff auf Spieldaten erzeugt im selben Commit einen Eintrag in `game_data_changes` (Admin, Zeitpunkt, Bereich, Schlüssel, Werte vorher und nachher). Schemaänderungen bleiben Migrationen, Inhaltsänderungen nicht. Ein Austausch zwischen Umgebungen entsteht erst, wenn ein entsprechender Staging-Prozess festgelegt ist.
7. **Die Umstellung erfolgt in Wellen.** Migrationen überführen die bestehenden SWU-Werte und erhalten Referenzen und Spielstände. Frische Entwicklungs- und CI-Datenbanken werden aus dem versionierten JSON-Snapshot erzeugt. Produktionsfreigabe und Migration vor Backend-Start folgen den Vorgaben aus 02g10.

## Laufzeitmodell

- `GameDataService` behält seine synchronen Getter und Maps als Cache. Beim Start lädt er die vollständigen Datenbereiche und ihre Beziehungen aus der Datenbank. Erst wenn die Wellen abgeschlossen sind, gibt es keine dateibasierte Laufzeitquelle mehr.
- Nach dem erfolgreichen Commit einer Admin-Änderung lädt der Dienst den betroffenen Bereich neu und tauscht die Maps vollständig aus. Leser sehen also entweder den alten oder den neuen Stand, nie eine Mischung. Schlägt das Neuladen fehl, bleibt der alte Stand aktiv und der Fehler wird geloggt; fehlende oder ungültige DB-Daten werden nicht durch YAML ersetzt.
- Migrationen sind vor dem Backend-Start auszuführen. Ein Backend mit ausstehenden erforderlichen Migrationen startet nicht. Der JSON-Snapshot wird ausdrücklich als Seed für Entwicklungs- und CI-Datenbanken verwendet, nicht automatisch beim Produktionsstart.
- In Produktion läuft genau ein Backend-Prozess, die Ticks laufen darin mit. Laufen später mehrere Instanzen, wird die Invalidierung über den vorhandenen Redis-Dienst verteilt. Das ist bewusst noch nicht gebaut.
### Änderung durch den Product Owner am 14.12.2026

Diese Entscheidung ersetzt die bisherigen Regeln zu Rohwerten, STU-IDs und Startkorrekturen. Sie gilt auch für bereits umgestellte Bereiche. Die Umsetzung beginnt mit der Korrektur von Welle 1 gemäß [Spec](../../.scratch/stu-parity/spieldaten-db-spec.md).

- Die DB speichert pro Stammdatum genau einen wirksamen Wert. Einmalig übernimmt die Migration den bisher im Spiel verwendeten Wert. Speichern validiert die expliziten Eingaben. Laden und Reload lesen, verbinden und indizieren die gespeicherten Daten. Weder Getter noch Editoren, Startdienste oder Ansichten ergänzen oder überschreiben Spielwerte. Bei fehlenden Pflichtdaten wird die Änderung abgelehnt.
- Dynamische Spielzustände wie Beschädigung, aktive Ausrüstung und Forschungsboni bleiben wirksam. Änderungen an Stammdaten dürfen keine stillen Korrekturen an Bestandsschiffen auslösen. Unverträgliche Änderungen erfordern eine explizite Bestandsmigration.
- Jede Klasse mit Rumpf besitzt einen eigenständigen Rumpf unter ihrem SWU-Klassenschlüssel. Die Migration teilt bisher gemeinsame Rümpfe auf und entfernt die Herkunftsdaten. Das gilt auch für Stationen gemäß [ADR-0004](0004-stationen-als-spacecraft-und-stationsrollen.md).
- Alle übernommenen STU-Identitäten erhalten SWU-Schlüssel, auch aktiv genutzte numerische IDs. Die Umstellung umfasst Spielstände, Verweise, Code und Assets. Die Zuordnung gilt nur für die Migration. Es bleibt keine Übersetzungstabelle in der produktiven Datenbank. Eigene Laufzeit-IDs von Spielern, Schiffen und Aufträgen bleiben bestehen.
- Seed und optionaler Export verwenden die wirksamen SWU-Werte. Der Dev-/CI-Seed basiert auf einem versionierten JSON-Snapshot; historische Importe bleiben isoliert reproduzierbar. Nach Umstellung enthält der Katalog weder Quellnamen noch STU-Metadaten. Admin-Formulare verwenden strukturierte Felder für häufige Listen und JSON nur für seltene Sonderwerte.

## Verworfene Alternativen

- **YAML bleibt maßgeblich, Datenbank als Cache:** Admin-Pflege wäre nicht dauerhaft wirksam und widerspräche der Entscheidung vom 2026-11-17.
- **Jede Inhaltsänderung als Migration:** zu schwerfällig für Balancing, und Admin-Editoren wären überflüssig.
- **STU-Dump als Verteilweg:** SWU-Werte und Identitäten müssen eigenständig geprüft und verwaltet werden.
- **YAML-Dateien als Dev-/CI-Seed:** Sie könnten Laufzeit- oder Importlogik versehentlich zur zweiten maßgeblichen Quelle machen.
- **Alle Bereiche auf einmal:** zu riskant bei 139 abhängigen Dateien.

## Konsequenzen

- Die Spec `.scratch/stu-parity/spieldaten-db-spec.md` führt Bereiche, Tabellen, Migrationsfolge und Abnahmekriterien bis zum DB-Zielzustand.
- Entwicklungs-, CI- und Integrationstestdatenbanken werden mit einem versionierten JSON-Snapshot bestückt. Tests beziehen ihre realistischen Katalog-Fixtures aus diesem Snapshot oder aus ausdrücklich definierten Testdaten, nicht aus dem optionalen YAML-Export.
- Wer Spieldaten ändert, braucht Admin-Rechte. Jeder schreibende Endpunkt steht hinter `AdminGuard`.
- Eine fehlerhafte Admin-Eingabe wirkt sofort im laufenden Spiel. Die Editoren validieren deshalb serverseitig, mindestens so streng wie heute `game-data/scripts/validate.ts`.
