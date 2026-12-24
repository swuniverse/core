# SWU Analyst für SWN-NA3S

Nach npm ci im Repository den lokalen MCP-Client mit dem Programm node und dem absoluten Pfad zu apps/admin-mcp/server.mjs als Argument konfigurieren (stdio). SWU_MCP_READER_URL über die Prozessumgebung setzen. Nur für interne Kartenanalyse mit einem eigenen PostgreSQL-Lesekonto verwenden. Die benötigten Spalten stehen in map.sql. Die Ergebnisse enthalten interne Standorte unabhängig vom Kartenwissen der Spieler.

- get_map_summary benötigt layerId.
- find_strategic_systems erwartet beispielsweise folgende Testwerte

```json
{"layerId":1,"rebel":{"x":1,"y":0},"empire":{"x":7,"y":0},"excludedSystemIds":[5]}
```

Beide Startfelder müssen passierbar sein und in der passenden Fraktionszone liegen. Nur neutrale und umkämpfte Systeme ohne neutralen Hafen werden berücksichtigt. Start- und Schutzsysteme explizit ausschließen. Die kürzesten orthogonalen Wege innerhalb einer Ebene berücksichtigen die Passierbarkeit und deren Überschreibung. Schiffskosten, Sonderwege und weitere Flugbeschränkungen bleiben offen. Sortierung nach Distanzdifferenz, Summe und ID. Maximal 20 Ergebnisse, 100000 Felder und 5 Sekunden SQL-Laufzeit.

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
