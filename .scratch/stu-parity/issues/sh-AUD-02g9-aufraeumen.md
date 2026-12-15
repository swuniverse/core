# Ungenutzte Quelldateien separat entfernen

**Status:** resolved
**Priority:** P2
**Size:** S
**Blocked by:** sh-AUD-02g8

## Ziel

Ungenutzte Quelldateien separat entfernen. Teil von [sh-AUD-02](sh-AUD-02-spieldaten-in-der-datenbank.md). Es gelten die [Spec](../spieldaten-db-spec.md) und [ADR-0010](../../../docs/adr/0010-spieldaten-in-der-datenbank.md). Gespeicherte Spielwerte bleiben beim Lesen und Schreiben unverändert.

## STU-Quellen

Siehe Quelldateien der Spec für Backups und combat. Altzuordnungen dienen nur dem einmaligen Abgleich außerhalb der Ziel-DB.

## SWU-Pfade

game-data/data, apps/backend/src/database und apps/backend/src/modules, bei UI-Änderungen apps/frontend/src unter Admin → Spieldaten. Bereich Backups und combat.

## Akzeptanzkriterien

- [x] Alle Leser einschließlich historischer Migrationen prüfen. Drei *.backup.yaml, zwei *.yaml.backup und combat/colony-defense.yaml aus dem Submodul entfernen.
- [x] name-mapping.yaml und combat/balance-constants.yaml nur für die in der Spec genannten Werkzeuge behalten.
- [x] Mit frischem Checkout prüfen, dass historische Migrationen ihre eingefrorenen Eingaben verwenden, der Dev-/CI-Seed aus dem versionierten JSON-Snapshot läuft und der optionale YAML-Export ausschließlich DB-Daten ausgibt. Kein YAML-Laufzeit- oder Seed-Fallback. Submodulstand dokumentieren.
- [x] Fokussierte Prüfungen und Diff-Prüfung dokumentieren. Freigabe gemäß Prüflauf der Spec.

## Comments

2026-12-14 – Gesamtplan umgesetzt, Prüfung ausstehend. Alle elf Katalogbereiche lesen ausschließlich PostgreSQL; vollständiger versionierter JSON-Snapshot, relationale Beziehungen, Admin-CRUD mit Audit/Reload und ID-/Assetumstellung vorhanden. 334 Backend-Suiten/3.240 Tests, 195 Frontend-Suiten/1.475 Tests und 5 Shared-Suiten/46 Tests bestehen; Typechecks bestehen. Historische Upgrade-/CLI-/Rücksicherungsproben wurden durchgeführt, finaler PostgreSQL-Gesamtprüflauf und Builds/Lint/Abschlussreview laufen noch. Hauptmodell gemäß verfügbarem Fallback, abgegrenzte Formular-/Fixturearbeiten an ticket-coder (GPT-6 Luna, high) delegiert. Änderungen uncommitted; abhängige Tickets werden erst nach Abschluss der gesammelten Prüfung freigegeben.

## Answer

Sechs ungenutzte YAML-Dateien entfernt. Laufzeit und Seed lesen keine YAML-Dateien; historische Migrationen verwenden eingefrorene Backend-Eingaben. name-mapping.yaml und combat/balance-constants.yaml bleiben ausschließlich Werkzeugquellen gemäß Spec. Submodulstände und Neuinstallationsnachweis sind im Abschlussbericht dokumentiert.

Gesammelte Abschlussprüfung: 335 Backend-Suiten/3.244 Tests, 195 Frontend-Suiten/1.476 Tests, 5 Shared-Suiten/46 Tests und 162 PostgreSQL-Suiten/1.501 Tests bestanden; Builds, Typechecks, Lint sowie ID-/Asset-/Diff-Prüfungen grün. Der [Abschlussbericht](../db-catalog-verification.md) enthält die aktuellen Nachweise und Korrekturen.

2026-12-15 – Nach Review und separatem Gesamtprüflauf resolved. Hauptmodell gemäß verfügbarem Fallback für Architektur, Migrationen, Transaktionen und Review; abgegrenzte Formular-/Fixturearbeiten durch ticket-coder (GPT-6 Luna, high). Änderungen uncommitted. Produktive Freigabe weiterhin separat über 02g10.
