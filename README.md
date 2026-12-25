# Star Wars Universe

Star Wars Universe ist ein tickbasiertes Browser-Strategiespiel im Star-Wars-Setting, inspiriert von [Star Trek Universe](https://stuniverse.de). Dieses Repository enthält den aktuellen Nx-Monorepo-Stand für API, Web-Client und gemeinsame Typen.

## Laufzeitarchitektur

- **Monorepo:** Nx Workspace mit `apps/*` und `packages/*`
- **Frontend:** React 19 + Vite + React Router + Zustand + Tailwind CSS
- **Backend:** NestJS 11 + TypeORM
- **Datenhaltung:** PostgreSQL 16
- **Caching/Queues/State:** Redis 7
- **Realtime:** Socket.io Gateway (`/game`) für Tick-, Kampf- und Spielstatus-Updates
- **Gemeinsame Typen:** `packages/shared`

## Lokales Setup

### Voraussetzungen

- Node.js 22+
- Docker & Docker Compose
- [just](https://github.com/casey/just)
- [process-compose](https://f1bonacc1.github.io/process-compose/installation/) (z. B. `brew install f1bonacc1/tap/process-compose` auf macOS)
- Git

### Repository klonen

Das Repository verwendet die Submodule `assets` und `game-data`. Für beide wird Zugriff auf die entsprechenden Repositories benötigt.

Abhängigkeiten werden mit npm und dem versionierten `package-lock.json` installiert.

```bash
git clone --recurse-submodules https://github.com/swuniverse/core.git
cd core
```

Wenn das Repository schon ohne Submodule geklont wurde:

```bash
git submodule update --init --recursive
```

### Entwicklungsumgebung starten

```bash
cp .env.example .env
just setup
just up
```

`just setup` installiert Abhängigkeiten, startet PostgreSQL und Redis im Hintergrund und führt ausstehende Migrationen aus. `just up` startet anschließend Infrastruktur, Backend und Frontend in der process-compose-Oberfläche. Dort lassen sich die Prozesse auswählen, ihre Logs getrennt ansehen und Prozesse neu starten. Mit Ctrl-C oder F10 wird die Umgebung beendet; die Daten bleiben im lokalen Volume erhalten. Backend und Frontend werden weiterhin über Nx gestartet.

Backend und Frontend starten erst, wenn PostgreSQL und Redis bereit sind. Sind sie nach etwa zehn Minuten noch nicht bereit, markiert process-compose die Infrastruktur als fehlgeschlagen.

- Frontend: <http://localhost:5173>
- Backend API: <http://localhost:3001>
- PostgreSQL: `127.0.0.1:5490`
- Redis: `127.0.0.1:6379`

### Häufige Entwicklungsbefehle

```bash
just infra-detached  # PostgreSQL und Redis im Hintergrund starten
just dev             # Backend und Frontend starten
just down            # lokale Infrastruktur stoppen
just logs            # Infrastruktur-Logs verfolgen
just migrate         # ausstehende Migrationen ausführen
just migrate-revert  # letzte Migration zurücknehmen
```

## Umgebungsvariablen

Ausgangspunkt ist `.env.example`:

```bash
cp .env.example .env
```

Wichtige Variablen:

- `NODE_ENV=development` — lokale Laufzeitumgebung
- `DATABASE_URL` — lokale PostgreSQL-Verbindung
- `REDIS_URL` — Redis-Verbindung
- `JWT_SECRET` — Signaturschlüssel für Auth/JWT
- `GAME_DATA_PATH` — Pfad zum `game-data`-Submodul
- `TYPEORM_SYNCHRONIZE=false` — empfohlen; Schemaänderungen per Migration
- `GAME_MAIN_TICK_SCHEDULE_HOURS` / `GAME_BUILD_TIME_MULTIPLIER` — optionale Test-/Tick-Anpassungen
- SMTP-Variablen — optional für Mailversand

Für migrationsbasierte Schemaänderungen stehen u. a. diese Befehle bereit:

```bash
just migrate
just migrate-revert
just migration-generate
npm run docker:typeorm:migrate
```

## Qualitätschecks

```bash
just build      # alle Apps/Packages bauen
just lint       # Linting im gesamten Workspace
just test       # Jest/Vitest-Suites ausführen
just typecheck  # TypeScript-Prüfung ohne Emit
```

Backend-Integrationstests gegen echtes Postgres 16 (Docker oder `INTEGRATION_DATABASE_URL`) laufen separat mit `npx nx run backend:test-integration`, siehe `apps/backend/src/testing/integration/README.md`.

## Projektstruktur

```text
apps/
  backend/       NestJS API inkl. Tick- und WebSocket-Server
  frontend/      React/Vite SPA mit Spiel-, Admin- und Datenbankseiten
packages/
  shared/        Gemeinsame TypeScript-Typen, DTOs und Konstanten
game-data/       Spiel- und Balancingdaten (Git-Submodule)
assets/          Spielgrafiken (Git-Submodule)
scripts/         Entwicklungsstarter
.github/         CI und Deployment
```

## Deployment

Der Workflow [`.github/workflows/deploy.yml`](.github/workflows/deploy.yml) baut geprüfte Linux-Releases. Das Backend läuft unter systemd, Caddy liefert das Frontend aus; DB, Redis und Caddy bleiben in Docker. Entwickelt wird auf `dev`: Jeder Push dorthin aktualisiert `dev.swuniverse.net`. Ein Pull Request von `dev` nach `main` bringt den Stand nach PROD; das Update mit DB-Sicherung und Migrationsprobelauf startet erst nach der Freigabe in GitHub Actions. Einrichtung, Wartungsmodus und Wiederherstellung stehen in der [Deployment-Anleitung](scripts/deployment/README.md). `.env.production.example` ist die Vorlage für die geschützte Konfiguration auf dem Produktionshost.

## Lokales Arbeitsmaterial

Dokumentation unter `docs/`, Tickets und Specs im CLI-Tool `aven`, Ergebnisse unter `output/` sowie persönliche Editor- und Agentenkonfiguration bleiben lokal (Dateien werden ignoriert). Sie werden für Installation, Build und Deployment nicht benötigt.

## Lizenz

MIT
