# Gebäude und Funktionen in die DB übernehmen

**Status:** resolved
**Priority:** P2
**Size:** M
**Blocked by:** sh-AUD-02k

## Ziel

Gebäude und Funktionen in die DB übernehmen. Teil von [sh-AUD-02](sh-AUD-02-spieldaten-in-der-datenbank.md). Es gelten die [Spec](../spieldaten-db-spec.md) und [ADR-0010](../../../docs/adr/0010-spieldaten-in-der-datenbank.md). Gespeicherte Spielwerte bleiben beim Lesen und Schreiben unverändert.

## STU-Quellen

Siehe Quelldateien der Spec für 3 · buildings. Altzuordnungen dienen nur dem einmaligen Abgleich außerhalb der Ziel-DB.

## SWU-Pfade

game-data/data, apps/backend/src/database und apps/backend/src/modules, bei UI-Änderungen apps/frontend/src unter Admin → Spieldaten. Bereich 3 · buildings.

## Akzeptanzkriterien

- [x] building_defs(id), building_production(buildingId, position), building_costs(buildingId, position), building_function_defs(id), building_functions(buildingId, functionId).
- [x] 664 Gebäude, 30 Funktionen und Zuordnungen. Produktion einschließlich Verbrauch mit Vorzeichen, Baukosten, Grenzen und Funktionen bearbeiten. Einmalig heutige Produktionsnormalisierung übernehmen. Keine Korrektur beim Abruf.
- [x] IDs, Spielstände, Verweise und Assets gemäß Manifest migrieren. Fremdschlüssel gemäß Spec setzen.
- [x] Historische Übernahme mit eingefrorenen SWU-Migrationsdaten integrieren. Dev-/CI-Seed aus dem versionierten JSON-Snapshot; optionaler Export nur aus der DB. GameDataService lädt und reloadet atomar nur aus der DB, ohne YAML-Leser oder -Fallback. Datenbank-Rundlauf und Fehlerfall testen.
- [x] Regressionstests für negative Produktion, Werftfunktionen und bestehende Gebäude.
- [x] Fokussierte Prüfungen und Diff-Prüfung dokumentieren. Freigabe gemäß Prüflauf der Spec.

## Comments

2026-12-14 – Gesamtplan umgesetzt, Prüfung ausstehend. Alle elf Katalogbereiche lesen ausschließlich PostgreSQL; vollständiger versionierter JSON-Snapshot, relationale Beziehungen, Admin-CRUD mit Audit/Reload und ID-/Assetumstellung vorhanden. 334 Backend-Suiten/3.240 Tests, 195 Frontend-Suiten/1.475 Tests und 5 Shared-Suiten/46 Tests bestehen; Typechecks bestehen. Historische Upgrade-/CLI-/Rücksicherungsproben wurden durchgeführt, finaler PostgreSQL-Gesamtprüflauf und Builds/Lint/Abschlussreview laufen noch. Hauptmodell gemäß verfügbarem Fallback, abgegrenzte Formular-/Fixturearbeiten an ticket-coder (GPT-6 Luna, high) delegiert. Änderungen uncommitted; abhängige Tickets werden erst nach Abschluss der gesammelten Prüfung freigegeben.

## Answer

664 Gebäude, 30 Funktionen und ihre Beziehungen, Produktion mit Vorzeichen, Kosten, Grenzen und explizite Stilllegung relational gespeichert. Einmalige Übernahme der wirksamen Werte; Verbraucher lesen die DB. Bestehende Gebäude, Werft-/Funktionsverweise, laufende Vorgänge und Assets migriert und geprüft.

Gesammelte Abschlussprüfung: 335 Backend-Suiten/3.244 Tests, 195 Frontend-Suiten/1.476 Tests, 5 Shared-Suiten/46 Tests und 162 PostgreSQL-Suiten/1.501 Tests bestanden; Builds, Typechecks, Lint sowie ID-/Asset-/Diff-Prüfungen grün. Der [Abschlussbericht](../db-catalog-verification.md) enthält die aktuellen Nachweise und Korrekturen.

2026-12-15 – Nach Review und separatem Gesamtprüflauf resolved. Hauptmodell gemäß verfügbarem Fallback für Architektur, Migrationen, Transaktionen und Review; abgegrenzte Formular-/Fixturearbeiten durch ticket-coder (GPT-6 Luna, high). Änderungen uncommitted. Produktive Freigabe weiterhin separat über 02g10.
