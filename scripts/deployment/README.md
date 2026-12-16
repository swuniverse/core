# PROD vorbereiten, aktualisieren und wiederherstellen

GitHub baut Frontend, Backend und die Migrationsprogramme. Der Server bekommt ein fertiges Linux-x86_64-Release samt passender Node.js-24-Binärdatei und Laufzeitbibliotheken. Auf PROD werden weder npm-Pakete installiert noch Anwendungen gebaut.

PostgreSQL, Redis und Caddy bleiben in Docker. Genau ein Backend läuft als Benutzer `swuniverse-backend` unter systemd. Caddy liefert das statische Frontend und den zum Release passenden Grafikstand aus und leitet API/WebSockets an das Backend weiter. Wiki und Mail behalten ihre bisherigen Docker-Netze und Routen.

## Das spätere PROD-Update in drei Schritten

1. Die freizugebenden Änderungen und die passenden Submodulstände in Git versionieren. Ein Push auf `main` baut und prüft lediglich das Release. **Ein Push aktualisiert PROD nicht.**
2. In GitHub Actions **Build application package / manual PROD update → Run workflow → action: prepare** auswählen. Der optionale `commit` ist der vollständige SHA; ohne Eingabe wird der gewählte Workflow-Stand gebaut. `prepare` überträgt das Release, richtet eine zunächst deaktivierte systemd-Unit ein und führt den Preflight aus. Es stoppt keine laufenden Dienste und führt keine DB-Migration aus.
3. Für den tatsächlichen Wartungstermin denselben Commit mit **action: deploy** starten. Dieser Lauf prüft und überträgt zuerst die fertigen Dateien. Erst danach setzt er Wartung, sichert die DB, probt die Umstellung auf einer wiederhergestellten Kopie, migriert die Originaldatenbank und startet/prüft die neue Version. Danach gibt er das Spiel frei.

Ein erneuter Build desselben Commits muss denselben bereits installierten Dateiinhalt liefern. Ein abweichendes Release mit demselben SHA wird abgelehnt. Verwende keine wechselnden Tags oder manuell bearbeiteten Release-Dateien.

## Einmalige Voraussetzungen

Der bestehende Linux-x86_64-Host braucht systemd, Docker Engine mit Compose-Plugin, Bash, `flock`, `tar`, `rsync`, `getent`, `useradd` und `runuser`. Die mitgelieferte offizielle Node-Binärdatei braucht glibc und libstdc++; ihre Ausführbarkeit sowie bcrypt werden vor einer Wartung geprüft. Node oder npm müssen auf dem Produktionshost nicht zusätzlich installiert werden.

Die SSH-Anmeldung muss entweder als root erfolgen oder die anschließende Auslieferung über `sudo -n bash …/receive-release.sh` ermöglichen. Das Backend selbst erhält keine Root- oder Docker-Rechte. Nutze einen ausschließlich für dieses Repository bestimmten Deployment-Schlüssel.

Repository-Secrets:

- `GHCR_TOKEN`: weiterhin zum Lesen der privaten Git-Submodule erforderlich; es werden keine Anwendungsimages mehr nach GHCR veröffentlicht.
- `SSH_HOST`, `SSH_USERNAME`, `SSH_KEY`, optional `SSH_PORT` (Standard 22).
- `SSH_KNOWN_HOSTS`: geprüfter OpenSSH-known_hosts-Eintrag des Servers. Bei einem abweichenden Port muss der Eintrag `[host]:port` verwenden. Den Host-Schlüssel über einen bereits vertrauenswürdigen Zugang prüfen; der Upload akzeptiert keinen unbekannten oder geänderten Schlüssel automatisch.

Die vorhandene Installation unter `/opt/swuniverse/core` erhalten. Bei der ersten Einrichtung kopiert der Receiver deren `.env.production` nach `config/.env.production`, sofern dort noch keine Datei existiert. Bestehende DB-, JWT-, Pepper- und SMTP-Geheimnisse übernehmen; insbesondere `EMAIL_BLOCKLIST_PEPPER` niemals neu erzeugen. Die Datei bleibt außerhalb von Git mit Modus `0600`.

Der Datenbankcontainer muss zum Compose-Projekt `core` gehören und das vorhandene Volume `core_postgres_data` verwenden. Die vorhandenen Caddy-Volumes heißen `core_caddy_data` und `core_caddy_config`. Nicht mit einem neuen Compose-Projekt oder neuen Volumes ersetzen. Mailcow- und Proxy-Netze müssen bereits vorhanden sein.

Beim ersten tatsächlichen Hybrid-Update werden DB und Redis unter Wartung einmal neu erstellt, um ihre Ports ausschließlich auf `127.0.0.1:5432` und `127.0.0.1:6379` zu veröffentlichen. Das DB-Volume und die tatsächlich installierten Infrastrukturimages werden beibehalten. Spätere Releases ändern lediglich Anwendung und Proxy-Konfiguration; Compose startet unveränderte DB-/Redis-Container nicht neu.

## Verzeichnisse und Betrieb

| Pfad unter `/opt/swuniverse` | Inhalt |
| --- | --- |
| `core/` | Bisheriger Checkout, für alte Backups erhalten |
| `releases/<sha>/` | Unveränderliche Anwendung mit `release.json`, Node, Frontend, Backend, Migrationen und Bibliotheken |
| `current` | Atomarer Verweis auf das aktive Host-Release |
| `static-assets/<assets-sha>/` | Separater unveränderlicher Grafikstand; bei unverändertem SHA keine erneute Übertragung |
| `config/.env.production` | Produktionsgeheimnisse |
| `config/backend.env` | Abgeleitete systemd-Umgebung; keine Shell-Auswertung |
| `data/alliance-assets/` | Dauerhafte Allianzbanner, beim Erstwechsel aus dem bisherigen Backend übernommen |
| `state/` | Sperre, Wartungsmarker, aktiver Stand und Wiederherstellungsjournal |
| `proxy/` | Aktive Caddy-Konfiguration |
| `backups/<zeit>-<uuid>/` | DB-Dump, Anwendungs-/Grafikarchive, Uploads, Images und Prüfnachweise |

Das Backend bindet ausschließlich an die private Gateway-Adresse des bestehenden Docker-Bridge-Netzes. Caddy bekommt einen dazu passenden Alias `swu-backend-host`. Der öffentliche Serverport 3001 wird nicht geöffnet. Readiness wird sowohl vom Host als auch aus Caddy geprüft.

Betriebsstatus und Logs:

```sh
systemctl status swuniverse-backend.service
journalctl -u swuniverse-backend.service -n 100 --no-pager
cat /opt/swuniverse/state/operation.json
```

Die systemd-Unit prüft die Migrationshistorie vor jedem Start. Zusätzlich prüft das Backend selbst das gebaute Migrationsmanifest vor Nest-Initialisierung. Fehlende, widersprüchliche oder neuere Schemata verhindern den Start; diese Prüfungen erstellen keine Tabellen und führen keine Migrationen aus.

## DB-Umstellung und Fehlerverhalten

Der Runner schützt weiterhin die große DB-Umstellung aus 02g10:

1. Release-Prüfsummen, exakte Revision, Plattform, Node, Konfiguration, Infrastruktur und Rückkehrmöglichkeiten prüfen. Die Host-Sperre verhindert parallele Auslieferungen.
2. Wartungsmarker setzen, Caddy auf HTTP 503 schalten, Host- und bisheriges Docker-Backend stoppen und weitere DB-Verbindungen ausschließen.
3. DB-Dump und Uploads sichern. Beim Erstwechsel werden die tatsächlichen alten Images, Umgebungswerte, Mounts und Neustartregeln aufgenommen. Alte Anwendungscontainer werden gestoppt und vor automatischem Neustart geschützt.
4. Den echten Dump auf einer separaten Probe-DB wiederherstellen, mit dem Vorzustand vergleichen, dort ausstehende Migrationen ausführen und Katalog sowie Spielstände prüfen. Erst danach wird die Sicherung als `restorable` versiegelt.
5. Nach erneuter Prüfung der Sicherung genau einen Migrationslauf auf der Originaldatenbank ausführen. Es gibt keinen Produktionsseed. Adminwerte und Spielstände müssen erhalten bleiben; Original und Probe müssen dieselben Katalog-/Zustandsabdrücke liefern.
6. Backend unter Wartung starten, Readiness, Release-ID, Frontend, Grafiken und unveränderte Spielwerte prüfen. Erst nach erfolgreichen Prüfungen, Statusschreibschritten und Proxy-Umschaltung wird der Wartungsmarker entfernt.

API einschließlich Admin/OPTIONS, WebSockets, geplante Jobs und zehn schreibende Startinitialisierungen beachten den persistenten Wartungsmarker. Nur Readiness bleibt am Backend erreichbar; öffentlich zeigt Caddy weiterhin die Wartungsseite. Der DB-Eintrag `game_status` wird nicht verändert.

Fehler bleiben Fehler: Backend stoppen, Wartung beibehalten, keine automatische Rücksicherung und kein Pruning. Geschützte `migration-<datenbank>.log` enthalten die umfangreiche SQL-Ausgabe. Bei Timeout oder Abbruch werden Host-Prozessgruppen sowie Probe-Dienste beendet. Entferne den Wartungsmarker nicht von Hand, um das Spiel freizugeben.

Die entfernte Forschung `434003` („Raider-Klasse Aufklärer“) wird auf ausdrücklichen Betreiberwunsch einschließlich abgeschlossener und laufender Einträge gelöscht und nicht archiviert. Nur diese Forschungs-ID ist im Spielstandsvergleich von der Erhaltung ausgenommen. Alle übrigen Forschungseinträge, Fortschritte und Ressourcen bleiben geschützt; fremde Zielverweise oder Belohnungen auf die entfernte Forschung blockieren die Migration.

Vor Beginn der Originalmigration kann ein korrigierter Deployment-Versuch wiederholt werden. Nach Beginn der Originalmigration oder einem fehlgeschlagenen Kandidatenstart wird ein neuer Versuch abgewiesen, ohne das Wiederherstellungsjournal zu überschreiben. Dann die ausdrückliche Rücksicherung verwenden.

## Ausdrückliche Wiederherstellung

Ein Restore ersetzt den aktuellen DB-Stand durch den Sicherungsstand. Er stellt die dazu passende vorherige Anwendung, Grafiken und Uploads gemeinsam wieder her. Sichere das vollständige Backup-Verzeichnis zusätzlich außerhalb des Servers; enthaltene Geheimnisse und Dumps vertraulich behandeln.

Vom fertigen Release aus, das in `target.json` der Sicherung steht:

```sh
cd /opt/swuniverse/releases/<ziel-sha>
export DEPLOYMENT_ROOT=/opt/swuniverse
bash ./deploy-remote.sh restore /opt/swuniverse/backups/<zeit>-<uuid>
```

Der Runner prüft alle Archive und Manifeste. Er stellt den Dump zunächst auf einer Probe-DB wieder her und startet dort die vorherige Anwendung mit isoliertem Redis, deaktiviertem SMTP und ohne öffentliche Erreichbarkeit. Vor dem Ersetzen der Original-DB legt er zusätzlich `pre-restore-current.dump` und `pre-restore-uploads.tar.gz` an. Erst danach ersetzt er DB und Uploads und startet/prüft den passenden früheren Stand.

Beim ersten Hybrid-Update kann der vorherige Stand noch Docker sein. Die gesicherten Images werden über ihre IDs offline geladen; der Kompatibilitäts-Gate schützt die alte Anwendung während der Rückkehr. Spätere Sicherungen enthalten das vorherige Host-Release samt eigenem Node und Grafikarchiv. Bisherige 02g10-Docker-Backups bleiben über den erhaltenen Docker-Runner nutzbar; deren ursprüngliche Release-Checkouts und Images ebenfalls erhalten.

Bei einem Fehler bleibt Wartung bestehen. Rettungsdump, Uploads und Journal aufbewahren und die Ursache prüfen. Es gibt keine automatische Wiederherstellung und keine automatische Löschung von Images, Assets oder Backups.

## Lokale Prüfung ohne PROD

```sh
node --test scripts/deployment/*.test.mjs
```

Der GitHub-Workflow prüft zusätzlich einen befüllten Katalog-Upgrade-/Dump-/Restore-Lauf und führt das tatsächlich gebaute Release auf einer ausschließlich lokalen `swu_release_test`-Datenbank aus. `release-smoke.mjs` verweigert andere DB-Namen oder externe DB-Hosts. Die Linux-Rehearsal-Umgebung verwendet einen eigenen systemd-Host mit eigenem Docker-Daemon und eigenen Daten.

Die Linux-Probe wartet nach dem Containerstart bis zu 60 Sekunden auf systemd und prüft den eigenen Docker-Daemon vor dem Deployment-Test. Docker startet dort erst nach dem Schreiben seiner Probe-Konfiguration. Bei einem Startfehler bricht der Lauf vor dem PROD-Zugriff ab. Boot-, Containerstatus-, Migrations- und Backend-Logs stehen im GitHub-Artifact `linux-rehearsal-diagnostics` bereit.

Die abschließenden HTTP-Prüfungen verbinden sich ausschließlich mit lokalem Caddy und senden den Website-Host `swuniverse.net` über `http.request`. Sie vergleichen Frontend und Grafik bytegenau mit den Release-Dateien und prüfen den Grafik-Cache-Header. HTTP-Fehler enthalten Status und Antworttext; Caddy-Konfiguration und -Logs liegen ebenfalls im Diagnose-Artifact.
