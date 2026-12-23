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
