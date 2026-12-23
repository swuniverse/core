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

1. DNS für mcp.swuniverse.net auf den Caddy-Host setzen. Den normalen Spielrelease mit dem geänderten Caddy-Generator ausrollen. Auch im Wartungsmodus bleibt die Route aktiv.
2. Aus einem vollständigen Checkout auf dem Host mit laufender Produktionsdatenbank und Docker Compose v2 im Repository-Stamm `sudo bash apps/admin-mcp/install.sh` ausführen. Für spätere MCP-Updates denselben Befehl wiederholen. Der MCP wird separat vom Spielrelease gebaut. Bei bereits vorhandener gleichnamiger DB-Rolle bricht die Ersteinrichtung ab.
3. Das Secret aus /etc/swu-mcp/token über einen sicheren Kanal im Client als Bearer-Token für https://mcp.swuniverse.net/mcp hinterlegen. Streamable HTTP mit statischem Authorization-Header ist erforderlich. Kein OAuth. Alle Tokeninhaber sehen interne Karteninformationen.
4. Über den Client tools/list und get_map_summary mit gültiger layerId prüfen. Logs über `docker compose -f docker-compose.mcp.yml logs`. Abschalten mit `docker compose -f docker-compose.mcp.yml down`. Zum Tokenwechsel als root die Datei /etc/swu-mcp/token entfernen und das Installationsskript erneut ausführen, anschließend den Dienst mit `docker compose -f docker-compose.mcp.yml up -d --force-recreate` neu erstellen. Passwort und initialized erhalten.
