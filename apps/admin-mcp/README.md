# SWU Analyst für SWN-NA3S

Nach npm ci im Repository den lokalen MCP-Client mit dem Programm node und dem absoluten Pfad zu apps/admin-mcp/server.mjs als Argument konfigurieren (stdio). SWU_MCP_READER_URL über die Prozessumgebung setzen. Nur für interne Kartenanalyse mit einem eigenen PostgreSQL-Lesekonto verwenden. Die benötigten Spalten stehen in reader.sql. Die Ergebnisse enthalten interne Standorte unabhängig vom Kartenwissen der Spieler.

- get_map_summary benötigt layerId.
- find_strategic_systems erwartet beispielsweise folgende Testwerte

```json
{"layerId":1,"rebel":{"x":1,"y":0},"empire":{"x":7,"y":0},"excludedSystemIds":[5]}
```

## Kartenanalyse ab 0.2.0

- `list_map_layers` liefert IDs, Abmessungen, Status und Belegung. `get_map_summary` zählt direkt in PostgreSQL. Unbekannte Ebenen ergeben einen Fehler, leere Ebenen liefern Nullwerte.
- `get_star_system` benötigt systemId und liefert die Himmelskörper.
- `get_faction_zones`, `get_protected_zones` und `get_neutral_ports` benötigen layerId. Sektoren zählen ab 0. Die Schutzliste beschreibt die Ausschlüsse für M1. Bei wholeLayer gilt der Schutz für die gesamte Ebene.
- `calculate_route` erhält layerId, start und target mit x und y sowie optional towing. Die Wegpunkte markieren Richtungswechsel und das Ziel. Der Normalflug prüft isPassable wie FlightService und kostet je Schritt einen Hyperantriebspunkt, beim Schleppen zwei. Der Plan berücksichtigt weder Wurmlöcher noch Sensorgrenzen, Reaktionen oder den Zustand konkreter Schiffe.
- `find_strategic_systems` erwartet zwei passierbare Referenzfelder in den jeweiligen Fraktionszonen. Es schließt Anfängerebenen, neutrale Häfen und alle Zonen außer NEUTRAL und CONTESTED aus. Weitere System-IDs können über excludedSystemIds ausgeschlossen werden. Die besten 20 Treffer sind nach Distanzdifferenz, Summe und ID sortiert. Für beide Weganalysen gilt ein Speicherlimit von vier Millionen Rasterplätzen inklusive Rand.
- `get_game_data` liefert aktive Feldtypen, Waren und Schiffsklassen aus der Datenbank. Kataloge, Zonen und Häfen unterstützen offset und limit (Standard 100, maximal 500).
- `get_server_version` liefert die vom Deployment gesetzte gemeinsame Release-ID und die MCP-Version. Ohne Release-ID wird null ausgegeben.

Beim Update erweitert das Deployment über reader.sql die Spaltenrechte der vorhandenen Rolle. Es behält das Passwort bei. Für manuell verwaltete Installationen lässt sich die Aktualisierung mit `psql -X -v upgrade=1 -f reader.sql` gegen die Spieldatenbank ausführen.

## Test

Im App-Verzeichnis npm test ausführen. Für den Integrationstest fixture.sql ausschließlich in einem frischen, temporären PostgreSQL-Cluster als Administrator laden. Das Skript erzeugt Tabellen und die Rolle analyst. SWU_TEST_URL für diese Rolle setzen und npm test wiederholen. Anschließend den Testcluster verwerfen.

## Remote auf dem Produktionshost

Für den bereits eingerichteten Server genügt **Deploy PROD** im normalen Workflow. Der Build bei einem Push und **Prepare PROD** ersetzen keinen laufenden Container.

- Das geprüfte Release enthält unter `mcp/` den Docker-Build-Kontext samt Lockfile. GitHub Actions startet den Container mit zufälligen Testdaten und prüft die authentifizierte Werkzeugliste. Der Test verwendet keine Produktionszugänge.
- Der Host baut das Image vor der Wartung. Docker benötigt dabei Zugriff auf das Basisimage und npm oder einen passenden Cache. Das bestehende Compose-Projekt `swu-mcp` bleibt erhalten. Der Wechsel erfolgt nach dem Backend-Test vor der Freigabe. Compose wartet bis zu 90 Sekunden auf den Healthcheck.
- Die Sicherung enthält das bisherige Image. Restore startet es ohne erneuten Build. Die Dateien in `/etc/swu-mcp/` separat geschützt sichern. Sie sind weder im Release noch im Image enthalten.
- Die Route `https://mcp.swuniverse.net/mcp` bleibt auch während der Spielwartung aktiv. Der Healthcheck prüft den Token und die Werkzeugliste. Eine Kartenabfrage mit `get_map_summary` prüft zusätzlich Datenbank und Leserechte.

### Neue Installation

DNS auf den Caddy-Host setzen. Auf einem neuen Host bleibt der Dienst bis zur Ersteinrichtung deaktiviert. Aus dem Verzeichnis `current/mcp` des ersten installierten Releases einmalig `sudo bash apps/admin-mcp/install.sh` ausführen. Dafür müssen die Produktionsdatenbank und das Netzwerk core_default vorhanden sein. Das Skript legt die Rolle swu_mcp_reader an und bricht bei einer bereits vorhandenen gleichnamigen Rolle ab.

Das Secret aus /etc/swu-mcp/token über einen sicheren Kanal im Client als Bearer-Token hinterlegen. Alle Tokeninhaber sehen interne Karteninformationen. Logs aus dem Verzeichnis current/mcp mit `docker compose -p swu-mcp -f docker-compose.mcp.yml logs` prüfen. Bei gelöschtem Container vor einem weiteren Deployment die bestehende Installation mit dem Installationsskript wiederherstellen und die Secrets beibehalten.

## Frontanalyse ab 0.3.0

`get_front_activity` akzeptiert 1 bis 100 systemIds. Die Fraktionssummen gelten für die gesamte Spielwelt. Aktiv bedeutet letzte Aktivität innerhalb von sieben Tagen, abgeschlossenes Onboarding, weder NPC noch Admin noch im Urlaub. Gruppen mit weniger als drei Konten werden ausgelassen, bei weniger als drei Schiffseignern bleiben die Schiffswerte null. Fehlende Daten bedeuten keine gesicherte Null. Die Leserolle erhält nur Zugriff auf die beiden aggregierten Views. Die Hilfsansicht active_pilots bleibt intern.

- faction 1 ist Allianz, 2 Imperium. colony zählt nicht aufgegebene Kolonien, full vollständig erkundete Galaxiefelder und explored persönliche Systementdeckungen. Diese Kennzahlen sind keine aktuellen Sensorrechte.
- ships zählt reguläre Schiffe außerhalb von Bau, Verschrottung und Zerstörung, ohne deaktivierte, private und RPG-versteckte Einheiten. median_capacity ist der Median der positiven verbauten Maximalwerte. ready schätzt Bereitschaft aus IDLE, aktivem Hyperantrieb, positiver Ladung und Crewzuweisungen, ohne angedockte oder getragene Schiffe. with_sensors zählt darunter aktive Langstreckensensoren. charged_66 und charged_78 zählen innerhalb ready die aktuell geladenen Reichweiten für das M1-Modell.
- calculate_route liefert bis zu 100 statische Warnfelder. Spezialschaden und Effekte sind getrennt vom bedingten Deflektorschaden zu beurteilen. Weder der Eintritt von Kampfreaktionen noch die Auslösung einzelner Typ-Effekte wird simuliert.

## Kampfdaten ab 0.4.0

Drei Werkzeuge lesen die Kampfwerte direkt aus der Datenbank, einschließlich Änderungen über den Katalog-Editor. Sie enthalten keine Spielerdaten.

- `get_combat_data` liefert Formeln, Faktoren je Schiffskategorie, Modifikatoren zwischen Waffen- und Schildtyp in Prozent sowie alle Torpedos mit erlaubten Kategorien. Nicht jeder gepflegte Wert wirkt im Kampf. Maßgeblich ist `combat.engine.ts`.
- `get_ship_combat_stats` liefert je Klasse Hülle, Schilde, Ausweichen, Energie und Torpedolager ohne Module, dazu Modulstufen, Slots und Standardbestückung. Filter: category oder key. Standard sind 20 Klassen je Seite, höchstens 100.
- `get_ship_modules` liefert die Module mit Grundwerten für Stufe 1 und allen baubaren Stufen. Die Kampfberechnung skaliert den Waffenschaden mit `damage_level_scaling` je weiterer Stufe. Filter: category.
- Werte der Kolonieverteidigung stehen im Code (`colony-defense.service.ts`) und fehlen hier.
