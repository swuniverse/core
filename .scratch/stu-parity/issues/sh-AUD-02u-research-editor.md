# Forschung im Adminbereich bearbeiten

**Status:** resolved
**Priority:** P2
**Size:** M
**Blocked by:** sh-AUD-02t

## Ziel

Forschung im Adminbereich bearbeiten. Teil von [sh-AUD-02](sh-AUD-02-spieldaten-in-der-datenbank.md). Es gelten die [Spec](../spieldaten-db-spec.md) und [ADR-0010](../../../docs/adr/0010-spieldaten-in-der-datenbank.md). Gespeicherte Spielwerte bleiben beim Lesen und Schreiben unverändert.

## STU-Quellen

Siehe Quelldateien der Spec für 4 · research. Altzuordnungen dienen nur dem einmaligen Abgleich außerhalb der Ziel-DB.

## SWU-Pfade

game-data/data, apps/backend/src/database und apps/backend/src/modules, bei UI-Änderungen apps/frontend/src unter Admin → Spieldaten. Bereich 4 · research.

## Akzeptanzkriterien

- [x] 484 Einträge bei 448 bisherigen Nummern. Altidentität aus Fraktion und ID, neue eindeutige SWU-ID je Definition. Fraktionskontext, SHARED, Wurzeln, Abhängigkeiten, Belohnungen und Freischaltungen prüfen. Keine Auswahl des ersten Treffers.
- [x] Liste, Suche und CRUD mit stabilen SWU-Schlüsseln umsetzen. Häufige Listen strukturiert pflegen. Geheimwerte abschirmen.
- [x] JWT, AdminGuard, Referenzprüfung, Löschschutz und transaktionales Audit mit Reload nach Commit umsetzen.
- [x] Adminansicht und Reload lesen ausschließlich DB-Werte; fehlende oder fehlerhafte DB-Daten erhalten keinen YAML-Fallback.
- [x] 403, ungültige Eingaben, Audit-Rollback und Formular-Payload testen. Fachliche Prüfung nach Reload für gleiche Altnummer in zwei Fraktionen, SHARED, enabledRootResearchIds und Forschungsfortschritt.
- [x] Fokussierte Prüfungen und Diff-Prüfung dokumentieren. Freigabe gemäß Prüflauf der Spec.

## Comments

2026-12-14 – Gesamtplan umgesetzt, Prüfung ausstehend. Alle elf Katalogbereiche lesen ausschließlich PostgreSQL; vollständiger versionierter JSON-Snapshot, relationale Beziehungen, Admin-CRUD mit Audit/Reload und ID-/Assetumstellung vorhanden. 334 Backend-Suiten/3.240 Tests, 195 Frontend-Suiten/1.475 Tests und 5 Shared-Suiten/46 Tests bestehen; Typechecks bestehen. Historische Upgrade-/CLI-/Rücksicherungsproben wurden durchgeführt, finaler PostgreSQL-Gesamtprüflauf und Builds/Lint/Abschlussreview laufen noch. Hauptmodell gemäß verfügbarem Fallback, abgegrenzte Formular-/Fixturearbeiten an ticket-coder (GPT-6 Luna, high) delegiert. Änderungen uncommitted; abhängige Tickets werden erst nach Abschluss der gesammelten Prüfung freigegeben.

## Answer

Forschungseditor mit strukturierten Abhängigkeiten, Freischaltungen, Belohnungen und Fraktionswurzeln umgesetzt. Eindeutige Schlüssel, Fraktions-/Zyklusprüfung und Referenzschutz; historische wiederholte Voraussetzungen bleiben beim unveränderten Bearbeiten gültig. Audit und Reload geprüft.

Gesammelte Abschlussprüfung: 335 Backend-Suiten/3.244 Tests, 195 Frontend-Suiten/1.476 Tests, 5 Shared-Suiten/46 Tests und 162 PostgreSQL-Suiten/1.501 Tests bestanden; Builds, Typechecks, Lint sowie ID-/Asset-/Diff-Prüfungen grün. Der [Abschlussbericht](../db-catalog-verification.md) enthält die aktuellen Nachweise und Korrekturen.

2026-12-15 – Nach Review und separatem Gesamtprüflauf resolved. Hauptmodell gemäß verfügbarem Fallback für Architektur, Migrationen, Transaktionen und Review; abgegrenzte Formular-/Fixturearbeiten durch ticket-coder (GPT-6 Luna, high). Änderungen uncommitted. Produktive Freigabe weiterhin separat über 02g10.
