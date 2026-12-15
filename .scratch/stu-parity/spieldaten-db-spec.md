# Spec: Spieldaten in der Datenbank

Herkunft: [sh-AUD-02](issues/sh-AUD-02-spieldaten-in-der-datenbank.md), Entscheidung in [ADR-0010](../../docs/adr/0010-spieldaten-in-der-datenbank.md). Ergänzende PO-Entscheidung vom 2026-12-14.

## Ziel

Alle Spielinhalte und fachlichen Beziehungen liegen letztlich in PostgreSQL und werden über Admin-Editoren gepflegt. `GameDataService` bleibt die einzige Laufzeit-Lesestelle mit synchronen Gettern; nach Abschluss der Wellen liest kein Produktivpfad YAML. Entwicklungs- und CI-Datenbanken werden aus einem versionierten JSON-Snapshot eines freigegebenen DB-Stands geseedet. YAML ist nur ein optionaler Export aus der DB für Review, Diff und Archiv. STU dient als Schema- und Beziehungsreferenz, nicht als SWU-Werte- oder Laufzeitquelle.

## Historische YAML-Bestände vor der Umstellung

Die Tabelle dokumentiert die bisherigen Dateien und Leser für die einmalige Datenübernahme. Sie beschreibt weder den Seed noch die Laufzeitquelle des Zielzustands. Erforderliche historische Migrationsinputs werden unveränderlich eingefroren und im jeweiligen Migrationspfad isoliert. Der Dev-/CI-Seed liest ausschließlich den versionierten JSON-Snapshot.

| Bereich | YAML-Dateien (`game-data/data/…`) | DB vor Welle 1 | Welle |
| --- | --- | --- | --- |
| Rümpfe | `ship-building/stu-rump-stats`, `stu-rump-crew`, `stu-rump-crew-positions`, `stu-rump-specials`, `stu-rump-module-rules` | – | 1 |
| Schiffsklassen | `ship-building/ship-classes`, `ship-class-slots`, `ship-class-hangar` | `ship_class_defs` (Projektion, bei jedem Start überschrieben) | 1 |
| Module und Fertigung | `modules/*.yaml` (11), `fabrication/stu-fabrication`, `fabrication/stu-module-stats` | – | 1 |
| Waren und Handel | `commodities/stu-commodity-map`, `trade/basic-trade`, `torpedoes/stu-torpedoes` | `basic_trade_rates` (Laufzeitkurse, kein Inhalt) | 2 |
| Gebäude | `buildings/stu-buildings`, `stu-building-functions`, `stu-building-upgrades`, `stu-field-build`, `swu-field-build-categories`, `terraforming/stu-terraforming` | – | 3 |
| Kolonien | `colony-classes/stu-colony-classes`, `swu-letter-resources`, `colony-social/stu-social-effects` | – | 3 |
| Forschung | `research/rebels`, `research/imperials` | `research` (nur Spielerfortschritt) | 4 |
| Kampf | `combat/formulas`, `combat/weapon-shield-modifiers` | – | 4 |

## Verbindlicher Zielstand nach der PO-Entscheidung vom 14.12.2026

### Laufzeit, Seed und Export

- Jeder umgestellte Bereich liest zur Laufzeit ausschließlich aus PostgreSQL. Nach Abschluss aller Wellen gilt das für alle Kataloge und Beziehungen. Fehlende Tabellen oder fehlerhafte DB-Daten führen zu einem Fehler; YAML wird niemals als Ersatz gelesen.
- Der reproduzierbare Dev-/CI-Seed lädt den vollständigen, versionierten JSON-Snapshot in eine frische oder zurückgesetzte Testdatenbank. Er liest keine YAML-Dateien und läuft nicht automatisch beim Produktionsstart. Seed und optionale Exporte bilden dieselben geprüften SWU-Werte ab.
- Ein Export kann den aktuellen DB-Stand als YAML für Review, Diff und Archiv ausgeben. Der Export ist optional; seine Dateien werden nicht zurückimportiert und nicht als Laufzeit-, Seed- oder Testfixturequelle verwendet.
- Frühere Migrationen behalten die für ihre historische Wiederholbarkeit nötigen Eingaben unverändert. Diese Eingaben sind vom laufenden Katalog, dem JSON-Seed und optionalen YAML-Export getrennt. Der Migrationspfad muss mit einem frischen Checkout reproduzierbar bleiben.
- STU wird herangezogen, um eine gute relationale Struktur für Kosten, Funktionen, Voraussetzungen und andere Beziehungen zu prüfen. Übernommene Werte, Namen und IDs sind SWU-eigene Entscheidungen; STU-Daten werden nicht zur Laufzeit geladen.

### Explizite Werte und Beziehungen

- Jede fachliche Eigenschaft hat genau einen gespeicherten wirksamen Wert. Getter, Editoren, Startdienste, Seed und Migration leiten keine Werte aus Namen, Quell-IDs oder einer zweiten Altspalte ab.
- Häufig genutzte Beziehungen und Listen werden relational gespeichert, mit stabiler Reihenfolge, wo Reihenfolge fachlich zählt. Jede Beziehung erhält den passenden Fremdschlüssel; referenzierte Katalogeinträge werden mit `RESTRICT` vor versehentlichem Löschen geschützt.
- Modul-Forschungsnamen sind Beschriftungen. Sie werden nicht automatisch in Forschungs-IDs umgewandelt. Voraussetzungen verweisen nur dann auf Forschung, wenn sie durch eine explizite SWU-ID belegt sind.

### Änderungsprotokoll

Tabelle `game_data_changes`:

| Spalte | Typ | Inhalt |
| --- | --- | --- |
| `id` | serial | |
| `adminUserId` | int, FK `users` | wer |
| `changedAt` | timestamptz | wann |
| `domain` | varchar(32) | z. B. `rump`, `ship_class`, `module` |
| `entityKey` | varchar(128) | fachlicher Schlüssel (`shipClassKey`, `key`, `itemKey`) |
| `action` | varchar(8) | `CREATE`, `UPDATE`, `DELETE` |
| `before` | jsonb, null | Spielwerte vorher |
| `after` | jsonb, null | Spielwerte nachher |

Das Protokoll wird in derselben Transaktion wie die Änderung geschrieben. Admins können es je Bereich und Schlüssel nur lesen (`GET admin/game-data/changes`).

### Ein Wert pro Eigenschaft

[ADR-0010](../../docs/adr/0010-spieldaten-in-der-datenbank.md) gilt für alle Wellen. Die folgenden Abschnitte beschreiben den Zielzustand. 02a–f sind umgesetzt, enthalten aber noch Altwerte und Ableitungen. Ihre historischen Abnahmekriterien gelten für die Korrekturtickets nur, soweit sie der neuen Entscheidung entsprechen.

- Die Migration friert einmalig die bisher wirksamen SWU-Stammdaten ein. Bei Widersprüchen dokumentiert 02g2 den tatsächlichen Verbraucher und seine Einheit. STU liefert keine fehlenden Spielwerte. Wenn zwei Spielpfade für dieselbe Eigenschaft verschiedene Werte verwenden, stoppt die Übernahme für diesen Fall bis zur fachlichen Klärung. Echte Unterschiede wie Grundwert und Ausrüstungsbonus getrennt prüfen.
- Beispiel X-Wing. Der alte Import lieferte Crew 1/1, das Spiel verwendet als Klassenbasis 1/2. Übernommen wird 1/2. Speichert ein Admin 1/5, müssen DB, API, Werft, neuer Bau, Export, Reload und Neustart 1/5 liefern. Der B-Wing bleibt unverändert. Kein zweiter Rohwert, keine Regel für zusätzliche Sitze. Effekte aus konkreter Ausrüstung, Schaden und Forschung bleiben dynamisch.
- Schreibwege übernehmen nur explizite Eingaben. Bei widersprüchlichen Grenzen, fehlenden Pflichtwerten oder betroffenen Bestandsobjekten mit unvereinbaren Werten wird die Änderung mit Grund und Anzahl abgelehnt. Keine Neuberechnung beim Speichern, keine automatischen Schiffsänderungen bei Start oder Reload. Bereits gebaute Schiffe und begonnene Aufträge behalten ihren gespeicherten Zustand. Eine gewollte Bestandsänderung braucht eine eigene geprüfte Migration.

### ID-Wechsel und Betrieb

[Inventur, Nummernbereiche und offene Migrationssperren](swu-id-inventur.md). Die produktive Freigabe erfordert [02g10](issues/sh-AUD-02g10-prod-deployment.md).

1. Pro Fachbereich alle bisherigen Identitäten, Nutzungsstellen und Dateien inventarisieren. Numerische Katalog-IDs durch explizit vergebene, positive SWU-Integer außerhalb der bisherigen und reservierten IDs des jeweiligen Bereichs ersetzen. Fest versionierte Zuordnung je Bereich und fachlichem Schlüssel im Migrationscode. Keine Vergabe anhand der aktuellen Dateireihenfolge, keine Semantik aus Nummernbereichen. Neue IDs anschließend stabil halten. Klassen und Rümpfe verwenden den SWU-Klassenschlüssel. Interne SWU-Zeilen-IDs bleiben erhalten, soweit sie keine übernommenen STU-Identitäten sind.
2. Tabellen, Fremdschlüssel, JSONB, Arrays, Schlüssel in Objekten, Spielstände, Lager, Baupläne, laufende Aufträge, Fortschritt, Handelsverläufe, API-Typen, Konfiguration, feste Konstanten, Fixtures und Skripte erfassen. Quell-IDs in anderen, noch dateibasierten Bereichen im selben Wechsel ersetzen. Namen und Herkunftsfelder wie stuName, stuRawName, stuSource*, rawName und reine Importquellen aus den Katalogen und Exporten entfernen. Technische IDs wie die Kolonie eines laufenden Auftrags bleiben unberührt.
3. Je Bereich ein prüfbares Verzeichnis der alten und neuen Asset-Pfade samt Dateihashes erstellen. Auch Varianten, Cursor, Vorschaubilder, direkte URLs und Fallbacks berücksichtigen. Neue Pfade in assets bereitstellen, Aufrufer in Core und Daten in game-data gemeinsam umstellen. Keine verwaisten Links oder neuen Platzhalter. Alte Dateinamen erst nach erfolgreicher Umschaltung entfernen.
4. Vorab auf einer wiederhergestellten Kopie prüfen. Bei fehlenden, mehrdeutigen oder kollidierenden Zuordnungen abbrechen. Geteilte Rümpfe werden ausdrücklich je Klasse vervielfältigt. Jeden Bereich in einem abgestimmten Release mit gesicherten Submodulständen, DB-Backup und pausierten Schreibzugriffen und Ticks umstellen. Datenänderungen transaktional ausführen, anschließend Referenzen, Summen, Spielwerte und Assets prüfen. Bei Fehlern vor Freigabe den zusammengehörigen alten Stand wiederherstellen. Keine parallelen alten und neuen Schreibpfade.
5. Historische TypeORM-Migrationen dürfen nicht von veränderlichen Laufzeit- oder Exportdateien abhängen. Ihre einmalig benötigten Eingaben werden unveränderlich eingefroren und für den historischen Upgradepfad isoliert. Frische Entwicklungs- und CI-Datenbanken werden mit dem versionierten JSON-Snapshot bestückt; Neuinstallation und Upgrade ergeben denselben SWU-Katalog. Kein produktiver Rückgriff auf alte IDs, Namenslisten oder YAML bei fehlender Tabelle. Migration vor Backend-Start ausführen. Bei ausstehender Migration mit konkretem Hinweis abbrechen.

### Muster und Prüfaufwand aus Welle 1

- Pro Bereich eine Erstmigration mit eingefrorenen historischen Eingaben und ein Eintrag in GAME_DATA_SYNCS und DB_DOMAINS. Ein eigenständiger, idempotenter Dev-/CI-Seed bezieht seine vollständigen Werte aus einem versionierten JSON-Snapshot des geprüften Datenbankstands. In Zielreihenfolge zuerst Waren, dann abhängige Tabellen. Historische Migrationsreihenfolge bleibt bestehen. Integrationstests seeden nach den Migrationen in connectIntegrationDatabase und resetDatabase. Geänderte Testdaten zurücksetzen.
- GameDataService bleibt global mit synchronen Gettern und liest den Katalog ausschließlich aus PostgreSQL. Mehrere Abfragen eines Bereichs lesen denselben konsistenten Stand. Erlaubt sind Joins, Sortierung und Suchindizes. Nach erfolgreicher Validierung alle betroffenen Maps gemeinsam austauschen. Bei Reload-Fehler alten Stand behalten und Fehler protokollieren. Kein stiller Ersatz aus YAML. Unit-Fixtures enthalten vollständige SWU-Werte aus dem JSON-Snapshot oder explizite Testdaten.
- Admin → Spieldaten verwendet die vorhandenen Listen, Auswahl, unveränderlichen Schlüssel, Fehleranzeige und Löschbestätigung. GET für den Bereich, POST für Anlage, PUT und DELETE mit Schlüssel unter admin/game-data/<Bereich>/<Sammlung>. Getrennte Bearbeitung von Grundwerten und geheimen Werten. Strukturierte Zeilen für Kosten, Produktion, Crewposten, Modulregeln, Voraussetzungen und Freischaltungen mit Hinzufügen, Entfernen und Auswahl über SWU-Namen. JSON nur für seltene Sonderwerte. Große Bestände bereichsweise laden und durchsuchbar machen.
- JWT und AdminGuard, serverseitige Typ-, Grenz- und Referenzprüfung. Löschprüfung unter derselben Transaktion wie Änderung und game_data_changes. Vorher und nachher enthalten die wirksamen Werte. Reload erst nach Commit. Keine Geheimwerte in Spielerantworten.
- Optionaler YAML-Export über backend:game-data-export --domain=<Bereich> in ein temporäres Verzeichnis. Er darf ausschließlich DB-Werte ausgeben und dient nur dem Vergleich mit dem SWU-Format einschließlich Reihenfolge, leeren Listen, null und fehlenden optionalen Feldern. Er ist weder Teil des Seeds noch Voraussetzung für den Laufzeitstart. Früherer Rohdatenvergleich wird durch fachlichen Vorher-nachher-Vergleich plus verlustfreien SWU-Rundlauf ersetzt.
- Pro Ticket fokussierte Tests und Diff-Prüfung. Gesammelter Prüflauf vor Freigabe abhängiger Tickets mit Builds, Lint, Typechecks, Unit-, Frontend- und PostgreSQL-Suiten. Die volle Integration dauerte bei 02f rund 20 Minuten. Getrennt von Builds starten, um den Timeout beim Datenbankaufbau zu vermeiden. Frontend-Typecheck getrennt vom Build ausführen. Für jeden Editor 403, ungültige Daten, Referenzkonflikt, Rollback bei Auditfehler, Reload und tatsächliche Formular-Payloads testen.

## Korrektur der ersten Welle

- ship_class_defs bleibt Eigentümer der Klassenwerte einschließlich crewMin und crewMax. classCrewMin, classCrewMax und crewFromClass entfallen. ship_rumps erhält shipClassKey als PK und FK auf den eindeutigen Klassenschlüssel. Je Klasse mit Rumpf genau ein Datensatz. Schiffsklassen ohne Rumpf wie Rettungskapseln behalten diesen Zustand. ship_rump_module_rules verwendet (shipClassKey, moduleType). Crewposten und Rumpfmerkmale einschließlich Bau-EPS bleiben pro Klasse getrennt. Gleiche Werte nur einmal speichern und bei Bedarf referenzieren.
- Bestandsaufnahme in Dev mit 76 aktiven Klassen, davon 74 mit 46 verschiedenen Rumpf-IDs. 12 IDs werden geteilt. Von 169 Rümpfen haben 123 keine direkte aktive Zuordnung. Vor Entfernung indirekte Verweise, historische Klassen und Sonderregeln prüfen. Stationsrümpfe mit Teilwerten erhalten. Die Arbeitsdroiden 161/163 erhalten das explizite Baumerkmal resourceOnly. Alte Zuordnungen wie 1201/Peregrine verschwinden aus Datenmodell, UI, API und Export.
- ship_class_slot_rules und klassenbezogene Slotlisten speichern endgültige Anzahl, Reihenfolge, Layout und Grafik. ship_class_hangar speichert wirksame Kosten, Standardausrüstung und Torpedowerte. Leere Listen lösen keine Ersatzberechnung aus. Werft, Stationswerft, Enzyklopädie und Bau verwenden dieselbe Basis. Im Admin-Editor werden diese Werte direkt gepflegt.
- 02g6 ergänzt `station.specialModuleCommodityIds` als geordnete Liste in `ship_class_station_modules(shipClassKey, position, commodityId)`. Auch Konstrukte tragen explizite Stationsmerkmale und Klassenbaukosten. Stationsbau und Verfügbarkeitsanzeige lesen diese Werte ohne Rollen- oder Waren-ID-Schalter. Die bisherigen Standardpläne werden einmalig als historische Migrationsdaten eingefroren; Migration und expliziter Dev-/CI-Seed legen nur fehlende Pläne an. Start und Reload erzeugen, ergänzen und benennen keine Pläne. Die Pläne liegen in der Datenbank und im versionierten JSON-Snapshot; ein optionaler Export kann sie als `ship-building/standard-buildplans.yaml` ausgeben. Bestehende Pläne werden beim Seed nicht überschrieben.
- module_defs bleibt über den SWU-Modulnamen referenziert. fabrication_items und fabrication_item_costs behalten itemKey und Kostenposition. module_stats verweist auf die SWU-Ausgabeware. Modulstufe nur an einer Stelle je fachlichem Wert speichern. Slottyp und Slotgruppe explizit setzen, bei nicht einbaubaren Waren explizit leer lassen. Keine Heuristik aus Anzeigenamen. Sechs Statistikzeilen ohne Fertigungsposten vor jeder Bereinigung separat auf anderweitige Nutzung prüfen.
- 02g3–8 bilden eine gemeinsame Umstellung. Änderungen je Ticket mit kompatiblem Zwischenstand oder in einer gemeinsamen isolierten Arbeitsfassung entwickeln. Erst nach geprüfter Migration und vollständiger Umstellung aller Verbraucher ausrollen. Keine alten Mappings in der Ziel-DB.

## Folgewellen

Für jede Tabellenzeile gelten der ID-Wechsel, die API-, Export- und Testregeln oben. Spalten für fachliche IDs, Beziehungen und Reihenfolge explizit modellieren. Jede Liste erhält eine stabile Position. Wo der Altbestand IDs als Schalter verwendet, ersetzt ein gespeichertes Merkmal diese Logik. Neue Bereiche übernehmen keine Quellmetadaten. Der normalisierte STU-Aufbau ist ein Modellierungshinweis für relationale Beziehungen; SWU behält seine eigenen Schlüssel und expliziten Werte.

| Welle und Bereich | Tabellen und Schlüssel | Loader und Editor |
|---|---|---|
| 2 · commodities | commodity_defs(id) | 397 Waren. Kurzname, Dichte, Sortierung, Sichtbarkeit, Bindung, Handel, Beamen, Lagerung, Effekte, Vorkommen und Kleinfahrzeugmerkmale direkt bearbeiten. Keine Flags aus Typ, Hangar oder ID ableiten. |
| 2 · trade_torpedoes | basic_trade_networks(networkId), basic_trade_goods(commodityId), torpedo_defs(id, commodityId eindeutig) | Netze, Startwerte und sieben Torpedotypen bearbeiten. Bestehende basic_trade_rates mitmigrieren. Startwerte gelten nur für fehlende Kombinationen. Keine Kursgeschichte überschreiben. |
| 3 · buildings | building_defs(id), building_production(buildingId, position), building_costs(buildingId, position), building_function_defs(id), building_functions(buildingId, functionId) | 664 Gebäude, 30 Funktionen und Zuordnungen. Produktion einschließlich Verbrauch mit Vorzeichen, Baukosten, Grenzen und Funktionen bearbeiten. Einmalig heutige Produktionsnormalisierung übernehmen. Keine Korrektur beim Abruf. |
| 3 · field_rules | field_build_rules(id), field_categories(key), field_category_tiles(categoryKey, position), field_category_rules(id) | 5.156 Einzelregeln, 19 Kategorien und zehn Gruppenregeln. Gelände, Gebäude, Forschung, Sichtbarkeit und Regelmodus pflegen. Vorrang und Mehrfachzuordnung erhalten. |
| 3 · upgrades | building_upgrades(id), terraforming_defs(id), jeweils eigene Kostentabelle nach ID und Position | 499 Ausbauten und 490 Umwandlungen. Ausgang, Ziel, Forschung, Energie, Dauer und Material pflegen. Bereits laufende Vorgänge erhalten. |
| 3 · colonies | colony_class_defs(classId), colony_letter_resources(letter, position), colony_social_effects(key) | 55 Klassen, elf Ressourcenprofile, besiedelbare Felder, Vorkommen, Wachstum und Sozialwerte je Fraktion einschließlich Standardprofil bearbeiten. Bestehende Kolonien und Karten behalten ihre Zuordnung. |
| 4 · research | tech_defs(id), tech_dependencies(techId, position), tech_unlocks(techId, position), tech_rewards(techId), tech_roots(faction, position) | 484 Einträge bei 448 bisherigen Nummern. Altidentität aus Fraktion und ID, neue eindeutige SWU-ID je Definition. Fraktionskontext, SHARED, Wurzeln, Abhängigkeiten, Belohnungen und Freischaltungen prüfen. Keine Auswahl des ersten Treffers. |
| 4 · combat | combat_formulas(key), weapon_shield_modifiers(weaponFamily, shieldFamily) | Aktive Formeln und 15 Modifikatoren über typisierte Felder und Matrix pflegen. Nur gespeicherte Faktoren lesen. Konkrete Gefechte weiterhin dynamisch auswerten. |

### Physische Struktur der vollständigen Umsetzung

`catalog-schema-v1.json` beschreibt die typisierten Spalten und Sammlungen; `catalog-relations-v1.ts` erzeugt daraus die relationalen Tabellen und liest sie verlustfrei zurück. Jede fachliche Liste und Map hat eigene Zeilen, auch Materialkosten, Produktion, Voraussetzungen, Freischaltungen und Generatorphasen. Die Tabellen speichern diese Inhalte in Integer-, Boolean-, Text- und numerischen Spalten. Die Schema-Datei ist ein Codevertrag und enthält keine Spielwerte.

Die Stammtabellen heißen unter anderem `commodity_defs`, `building_defs`, `building_function_defs`, `field_build_rules`, `field_categories`, `building_upgrades`, `terraforming_defs`, `colony_class_defs`, `tech_defs`, `torpedo_defs` und `weapon_shield_modifiers`. Die Handelsstartwaren stehen in `basic_trade_defs`; `basic_trade_rates` bleibt getrennte Kursgeschichte. Weitere Kindtabellen verwenden stabile Namen mit `catalog_<Bereich>_…`. Fachliche IDs bzw. zusammengesetzte Schlüssel sind eindeutig; bei Torpedos ist zusätzlich die Ausgabeware eindeutig.

`_key` ist der stabile interne Beziehungsschlüssel einer Zeile, `_parent` verweist per FK auf den Eigentümer und `_position` erhält die Reihenfolge. Referenzen zwischen fachlichen Definitionen verwenden deren SWU-ID bzw. SWU-Schlüssel und `RESTRICT`. Das Löschen einer eigenen Kosten- oder Listenzeile erfolgt über die Elternbeziehung mit `CASCADE`. Präsenzspalten unterscheiden fehlende optionale Eigenschaften von explizitem `null`, `false`, `0` und leeren Listen. Weder ein Startdienst noch ein Getter ergänzt diese Werte aus Altspalten.

Oberflächen verwenden zusätzlich `terrain_tile_defs`, `surface_generation_profiles`, `surface_generation_bonuses` und `surface_archetype_mappings`. Ebenen, numerische Feldidentitäten, Normalisierung, Basiskacheln und Phasen sind gespeichert. `tech_root_profiles` hält auch explizit leere Fraktionswurzeln; `tech_roots` speichert ihre geordnete Mitgliedschaft. `building_defs.isRetired` speichert die Stilllegung ausdrücklich. Alle elf Bereiche sind in `GAME_DATA_SYNCS` und den DB-Ladern registriert. Der JSON-Snapshot umfasst den vollständigen Stand einschließlich dieser Beziehungen.

### Beziehungen und Freigabe

- Welle 2 setzt nach vollständiger Umstellung Fremdschlüssel auf commodity_defs für ship_class_build_costs.commodityId, ship_class_station_modules.commodityId, ship_class_hangar.hangarCommodityId und defaultTorpedoCommodityId, fabrication_items.outputCommodityId, fabrication_item_costs.commodityId und module_stats.outputCommodityId. Hangarkosten und Standardmodullisten in geordnete Kindtabellen mit Waren-FK überführen. Quellnummern wie stuSourceCommodityId entfallen. Löschverhalten RESTRICT bei fachlichen Verweisen.
- In Welle 3 folgen Referenzen auf Waren, Gebäude und Funktionen einschließlich Werften. In Welle 4 folgen Referenzen auf Forschung einschließlich Freischaltungen aus früheren Wellen. Bis zur jeweiligen Umstellung gegen den aktuellen Katalog prüfen. Für mehrdeutige alte Forschungsschlüssel die Zuordnung vorab aus dem fachlichen Kontext belegen. Fraktionsübergreifende Verweise bei Bedarf je Fraktion explizit modellieren.
- Die acht Bereiche decken 16 aktive Quelldateien ab. Welle 2 umfasst Waren, Grundhandel und Torpedos. Welle 3 umfasst die fünf Gebäudedateien, Terraforming und drei Koloniedateien. Welle 4 umfasst die zwei Forschungs- und die zwei aktiven Kampfdateien. enabledRootResearchIds und andere wirksame Einstellungen mitführen.

### Aufräumen in 02g9

Die drei *.backup.yaml, die beiden Forschungsdateien *.yaml.backup und combat/colony-defense.yaml nach Prüfung aller Leser aus dem Submodul entfernen. name-mapping.yaml bleibt ausschließlich als Werkzeugquelle für import-stu-research, apply-rename und validate. combat/balance-constants.yaml bleibt Eingabe für validate. Beide sind aus DB, Laufzeit, Seed und Export ausgeschlossen. Erst bei Ablösung ihrer letzten Skriptverwendung entfernen. Historische Migrationen müssen mit einem frischen Checkout funktionieren.

## Reihenfolge und Tickets

| Ticket | Inhalt | Blockiert durch |
| --- | --- | --- |
| [sh-AUD-02a](issues/sh-AUD-02a-spieldaten-rahmen.md) | Änderungsprotokoll, DB-Ladeweg mit `reload`, Startreihenfolge | – |
| [sh-AUD-02b](issues/sh-AUD-02b-spieldaten-seed-export.md) | Import-/Seed-/Export-Gerüst, Seed im Integrations-Setup | 02a |
| [sh-AUD-02c](issues/sh-AUD-02c-rumpfe-und-schiffsklassen-in-db.md) | Tabellen, Erstmigration, Loader für Rümpfe und Schiffsklassen; `seedDefaults` überschreibt nicht mehr | 02b |
| [sh-AUD-02d](issues/sh-AUD-02d-rumpf-editor.md) | Admin-Editor für Rümpfe und Schiffsklassen | 02c |
| [sh-AUD-02e](issues/sh-AUD-02e-module-und-fertigung-in-db.md) | Tabellen, Erstmigration, Loader für Module und Fertigung | 02b |
| [sh-AUD-02f](issues/sh-AUD-02f-modul-editor.md) | Admin-Editor für Module und Fertigung | 02e, 02d |
| [sh-AUD-02g](issues/sh-AUD-02g-folgewellen-planen.md) | Spec-Ergänzung und Tickets für die Wellen 2–4 | 02d, 02f |
| [sh-AUD-02g1](issues/sh-AUD-02g1-inventur.md) | SWU-Schlüssel und ID-Vergabe festlegen | 02g |
| [sh-AUD-02g2](issues/sh-AUD-02g2-spielwerte.md) | Wirksame Werte vor der Migration sichern | 02g1 |
| [sh-AUD-02g3](issues/sh-AUD-02g3-rumpfmigration.md) | Eigene Rümpfe pro SWU-Klasse migrieren | 02g2 |
| [sh-AUD-02g4](issues/sh-AUD-02g4-klassenwerte.md) | Crew, Basiswerte, Slots und Hangar direkt speichern | 02g3 |
| [sh-AUD-02g5](issues/sh-AUD-02g5-modulwerte.md) | Module und Fertigung auf SWU-Werte umstellen | 02g2 |
| [sh-AUD-02g6](issues/sh-AUD-02g6-verbraucher.md) | Überschreibungen in Werft und Spiel entfernen | 02g4, 02g5 |
| [sh-AUD-02g7](issues/sh-AUD-02g7-editoren.md) | Direkte Eingabe in den Welle-1-Editoren ermöglichen | 02g6 |
| [sh-AUD-02g8](issues/sh-AUD-02g8-swu-export.md) | Seed, Export und Neuinstallation mit SWU-Daten prüfen | 02g7 |
| [sh-AUD-02g9](issues/sh-AUD-02g9-aufraeumen.md) | Ungenutzte Quelldateien separat entfernen | 02g8 |
| [sh-AUD-02h](issues/sh-AUD-02h-commodities.md) | Waren in die DB übernehmen | 02g9 |
| [sh-AUD-02i](issues/sh-AUD-02i-commodities-editor.md) | Waren im Adminbereich bearbeiten | 02h |
| [sh-AUD-02j](issues/sh-AUD-02j-trade-torpedoes.md) | Grundhandel und Torpedos in die DB übernehmen | 02i |
| [sh-AUD-02k](issues/sh-AUD-02k-trade-torpedoes-editor.md) | Grundhandel und Torpedos im Adminbereich bearbeiten | 02j |
| [sh-AUD-02l](issues/sh-AUD-02l-buildings.md) | Gebäude und Funktionen in die DB übernehmen | 02k |
| [sh-AUD-02m](issues/sh-AUD-02m-buildings-editor.md) | Gebäude und Funktionen im Adminbereich bearbeiten | 02l |
| [sh-AUD-02n](issues/sh-AUD-02n-field-rules.md) | Feldregeln in die DB übernehmen | 02m |
| [sh-AUD-02o](issues/sh-AUD-02o-field-rules-editor.md) | Feldregeln im Adminbereich bearbeiten | 02n |
| [sh-AUD-02p](issues/sh-AUD-02p-upgrades.md) | Ausbauten und Terraforming in die DB übernehmen | 02o |
| [sh-AUD-02q](issues/sh-AUD-02q-upgrades-editor.md) | Ausbauten und Terraforming im Adminbereich bearbeiten | 02p |
| [sh-AUD-02r](issues/sh-AUD-02r-colonies.md) | Kolonieklassen, Ressourcen und Sozialwerte in die DB übernehmen | 02q |
| [sh-AUD-02s](issues/sh-AUD-02s-colonies-editor.md) | Kolonieklassen, Ressourcen und Sozialwerte im Adminbereich bearbeiten | 02r |
| [sh-AUD-02t](issues/sh-AUD-02t-research.md) | Forschung in die DB übernehmen | 02s |
| [sh-AUD-02u](issues/sh-AUD-02u-research-editor.md) | Forschung im Adminbereich bearbeiten | 02t |
| [sh-AUD-02v](issues/sh-AUD-02v-combat.md) | Kampfformeln und Schildmodifikatoren in die DB übernehmen | 02u |
| [sh-AUD-02w](issues/sh-AUD-02w-combat-editor.md) | Kampfformeln und Schildmodifikatoren im Adminbereich bearbeiten | 02v |
| [sh-AUD-02g10](issues/sh-AUD-02g10-prod-deployment.md) | Produktionsmigration vor Backend-Start absichern, vor produktiver Freigabe von 02g3–8 erforderlich | 02g |
