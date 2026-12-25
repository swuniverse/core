# PROD vorbereiten, aktualisieren und wiederherstellen

GitHub baut Frontend, Backend und die Migrationsprogramme. Der Server bekommt ein fertiges Linux-x86_64-Release samt passender Node.js-24-Binärdatei und Laufzeitbibliotheken. Auf PROD werden weder npm-Pakete installiert noch Anwendungen gebaut.

PostgreSQL, Redis und Caddy bleiben in Docker. Genau ein Backend läuft als Benutzer `swuniverse-backend` unter systemd. Caddy liefert das statische Frontend und den zum Release passenden Grafikstand aus und leitet API/WebSockets an das Backend weiter. Wiki und Mail behalten ihre bisherigen Docker-Netze und Routen.

## Das spätere PROD-Update in drei Schritten

1. Auf `dev` entwickeln, direkt oder über Pull Requests nach `dev`. Jeder Push baut und prüft das Release und aktualisiert `dev.swuniverse.net`.
2. Pull Request von `dev` nach `main` öffnen und mit **Create a merge commit** mergen. Squash oder Rebase lassen `dev` und `main` auseinanderlaufen. Der Merge baut das Release, **aktualisiert PROD aber noch nicht**.
3. Zum Wartungstermin den wartenden Lauf in GitHub Actions öffnen: **Review deployments → production → Approve and deploy**. Der Lauf überträgt und prüft zuerst die fertigen Dateien. Erst danach setzt er Wartung, sichert die DB, probt die Umstellung auf einer wiederhergestellten Kopie, migriert die Originaldatenbank und startet/prüft die neue Version. Danach gibt er das Spiel frei.

Wartet noch ein älterer Lauf auf Freigabe, diesen ablehnen: Nur der neueste Stand von `main` wird ausgeliefert. Einen dringenden Fix direkt nach `main` anschließend nach `dev` mergen, sonst fehlt er dort.

Von Hand geht es weiterhin über **Run workflow** auf `main`, ebenfalls mit Freigabe: `prepare` überträgt das Release, richtet die systemd-Unit ein und führt nur den Preflight aus; `deploy` aktualisiert PROD. Das optionale Feld `commit` ist ein vollständiger SHA.

Das Environment `production` (Einstellungen → Environments) muss eine Freigabe verlangen und auf `main` beschränkt sein. Ohne diese Regel würde ein Merge PROD sofort aktualisieren.

Ein erneuter Build desselben Commits muss denselben bereits installierten Dateiinhalt liefern. Ein abweichendes Release mit demselben SHA wird abgelehnt. Verwende keine wechselnden Tags oder manuell bearbeiteten Release-Dateien.

## Einmalige Voraussetzungen

Der bestehende Linux-x86_64-Host braucht systemd, Docker Engine mit Compose-Plugin, Bash, `flock`, `tar`, `rsync`, `getent`, `useradd` und `runuser`. Die mitgelieferte offizielle Node-Binärdatei braucht glibc und libstdc++; ihre Ausführbarkeit sowie bcrypt werden vor einer Wartung geprüft. Node oder npm müssen auf dem Produktionshost nicht zusätzlich installiert werden.

Die SSH-Anmeldung muss entweder als root erfolgen oder die anschließende Auslieferung über `sudo -n bash …/receive-release.sh` ermöglichen. Das Backend selbst erhält keine Root- oder Docker-Rechte. Nutze einen ausschließlich für dieses Repository bestimmten Deployment-Schlüssel.

Repository-Secrets:

- `GHCR_TOKEN`: weiterhin zum Lesen des privaten Assets-Submoduls erforderlich; es werden keine Anwendungsimages mehr nach GHCR veröffentlicht.
- `SSH_HOST`, `SSH_USERNAME`, `SSH_KEY`, optional `SSH_PORT` (Standard 22).
- `SSH_KNOWN_HOSTS`: geprüfter OpenSSH-known_hosts-Eintrag des Servers. Bei einem abweichenden Port muss der Eintrag `[host]:port` verwenden. Den Host-Schlüssel über einen bereits vertrauenswürdigen Zugang prüfen; der Upload akzeptiert keinen unbekannten oder geänderten Schlüssel automatisch.

Die vorhandene Installation unter `/opt/swuniverse/core` erhalten. Bestehende DB-, JWT-, Pepper- und SMTP-Geheimnisse übernehmen; insbesondere `EMAIL_BLOCKLIST_PEPPER` niemals neu erzeugen. Die Datei bleibt außerhalb von Git mit Modus `0600`.

Der Datenbankcontainer muss zum Compose-Projekt `core` gehören und das vorhandene Volume `core_postgres_data` verwenden. Die vorhandenen Caddy-Volumes heißen `core_caddy_data` und `core_caddy_config`. Nicht mit einem neuen Compose-Projekt oder neuen Volumes ersetzen. Mailcow- und Proxy-Netze müssen bereits vorhanden sein.

## Verzeichnisse und Betrieb

| Pfad unter `/opt/swuniverse` | Inhalt |
| --- | --- |
| `core/` | Bisheriger Checkout, für alte Backups erhalten |
| `releases/<sha>/` | Unveränderliche Anwendung mit `release.json`, Node, Frontend, Backend, Migrationen und Bibliotheken |
| `current` | Atomarer Verweis auf das aktive Host-Release |
| `static-assets/<assets-sha>/` | Separater unveränderlicher Grafikstand; bei unverändertem SHA keine erneute Übertragung |
| `config/.env.production` | Produktionsgeheimnisse |
| `config/backend.env` | Abgeleitete systemd-Umgebung; keine Shell-Auswertung |
| `data/alliance-assets/` | Dauerhafte Allianzbanner |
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
2. Wartungsmarker setzen, Caddy auf HTTP 503 schalten, Host-Backend stoppen und weitere DB-Verbindungen ausschließen.
3. DB-Dump und Uploads sichern. 
4. Den echten Dump auf einer separaten Probe-DB wiederherstellen, mit dem Vorzustand vergleichen, dort ausstehende Migrationen ausführen und Katalog sowie Spielstände prüfen. Erst danach wird die Sicherung als `restorable` versiegelt.
5. Nach erneuter Prüfung der Sicherung genau einen Migrationslauf auf der Originaldatenbank ausführen. Es gibt keinen Produktionsseed. Original und Probe müssen dieselben Katalog-/Zustandsabdrücke liefern.
6. Backend unter Wartung starten, Readiness, Release-ID, Frontend, Grafiken und unveränderte Spielwerte prüfen. Erst nach erfolgreichen Prüfungen, Statusschreibschritten und Proxy-Umschaltung wird der Wartungsmarker entfernt.

API einschließlich Admin/OPTIONS, WebSockets, geplante Jobs und zehn schreibende Startinitialisierungen beachten den persistenten Wartungsmarker. Nur Readiness bleibt am Backend erreichbar; öffentlich zeigt Caddy weiterhin die Wartungsseite. Der DB-Eintrag `game_status` wird nicht verändert.

Fehler bleiben Fehler: Backend stoppen, Wartung beibehalten, keine automatische Rücksicherung und kein Pruning. Geschützte `migration-<datenbank>.log` enthalten die umfangreiche SQL-Ausgabe. Bei Timeout oder Abbruch werden Host-Prozessgruppen sowie Probe-Dienste beendet. Entferne den Wartungsmarker nicht von Hand, um das Spiel freizugeben.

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

Bei einem Fehler bleibt Wartung bestehen. Rettungsdump, Uploads und Journal aufbewahren und die Ursache prüfen. Es gibt keine automatische Wiederherstellung und keine automatische Löschung von Images, Assets oder Releases.

## Aufbewahrung der Sicherungen

Nach einem erfolgreichen `deploy` bleiben die fünf neuesten wiederherstellbaren Sicherungen und alle jüngeren unvollständigen erhalten. Ältere werden gelöscht. Nach Fehlern, bei `prepare` und bei `restore` wird keine Sicherung gelöscht. Sicherungen, die länger bleiben sollen, außerhalb des Servers ablegen. Der Upload unter `/tmp/swu-release-*` wird gelöscht, sobald das Release installiert ist.

## Testumgebung dev.swuniverse.net

Dev läuft als eigenes Compose-Projekt `swu-dev` neben PROD, mit eigener Datenbank, eigenem Redis und eigenem Verzeichnis `/opt/swuniverse-dev`. Es startet dasselbe Release-Paket. Der PROD-Caddy leitet nur `dev.swuniverse.net` an den Container `swu-dev-web` weiter; diese Route wird mit einem PROD-Update aktiv.

- **Aktualisieren:** Jeder Push auf `dev` aktualisiert die Testumgebung. Für einen Feature-Branch den Workflow auf diesem Branch mit **action: deploy-dev** starten. Der nächste Push auf `dev` ersetzt ihn wieder.
- **Daten holen oder zurücksetzen** (als root; ersetzt die gesamte Dev-Datenbank):

  ```sh
  bash /opt/swuniverse-dev/current/scripts/deployment/dev-server.sh refresh-data
  ```

  PROD wird nur gelesen. Die Kopie wird in `swu_import` anonymisiert und erst danach zur Dev-Datenbank. Nötig auch, wenn ein Feature-Branch Migrationen hinterlassen hat, die `dev` nicht kennt.
- **Zugang:** `/opt/swuniverse-dev/config/secrets.env` enthält `WEB_PASSWORD` (Browser-Abfrage, Benutzer `dev`) und `LOGIN_PASSWORD` (alle Spielkonten, Name `spieler-<id>`). Die Datei entsteht beim ersten Deployment.
- **Mails** verlassen Dev nie. Sie stehen im Log: `docker logs swu-dev-swu-dev-backend-1`.

`dev-anonymize.sql` entfernt Zugangsdaten, Nachrichten, Forum, Holonetz, Chroniken und Multi-Account-Daten und ersetzt Spieler- und Charakternamen. Namen von Kolonien, Schiffen und Allianzen bleiben. Neue Tabellen mit personenbezogenen Daten dort ergänzen; auffällige Spaltennamen lassen das Skript abbrechen, Freitextspalten nicht.

## Lokale Prüfung ohne PROD

```sh
node --test scripts/deployment/*.test.mjs
```

Der GitHub-Workflow führt das gebaute Release auf einer ausschließlich lokalen `swu_release_test`-Datenbank aus (`release-smoke.mjs` verweigert andere DB-Namen oder externe DB-Hosts).
