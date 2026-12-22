import { useEffect, useState } from 'react';
import { Link, useSearchParams } from 'react-router-dom';
import { api } from '../services/api';
import { formatDate } from '../lib/format';
import { LegalLinks } from '../components/legal/LegalLinks';
import { DISCORD_URL, WIKI_URL } from '../lib/external-links';
import { factionColor, factionPoster } from '../components/auth/faction-posters';
import { LoginForm } from '../components/auth/LoginForm';

interface GameStatus {
  status: 'ONLINE' | 'MAINTENANCE_ANNOUNCED' | 'MAINTENANCE';
  message: string;
  round?: number | null;
}

interface GalaxyStats {
  settlers: number;
  colonies: number;
  ships: number;
  totalTechs: number;
  shipClasses: number;
  planetTypes: number;
  buildingTypes: number;
}

interface PublicNews {
  id: number;
  title: string;
  renderedText: string;
  links: string[];
  isChangelog: boolean;
  createdAt: string;
}

interface PublicFaction {
  id: number;
  key: string;
  name: string;
  colorPrimary: string;
  playerCount: number;
  isSelectable: boolean;
}

// Screenshots live under public/landing; a card without src shows a placeholder.
const insights: { title: string; copy: string; src?: string; alt?: string }[] = [
  {
    title: 'Kolonie',
    copy: 'Felder ausbauen, Rohstoffe lenken. Die Bauliste arbeitet im Tick weiter, während du schläfst.',
  },
  {
    title: 'Sternenkarte',
    copy: 'Systeme, Nebel und Hyperraumrouten. Erkunde Feld für Feld, wohin der Langstreckensensor zeigt.',
  },
  {
    title: 'Brücke',
    copy: 'Alarmstufe, Schilde, Waffen, Sensoren: Jedes Schiff rüstest und steuerst du selbst.',
  },
  {
    title: 'Allianz & Handel',
    copy: 'Allianzforum, Diplomatie und Handelsposten. Kämpfe nie allein.',
  },
];

const STATUS_LABEL: Record<GameStatus['status'], string> = {
  ONLINE: 'Online',
  MAINTENANCE_ANNOUNCED: 'Wartung angekündigt',
  MAINTENANCE: 'Wartung läuft',
};

const STATUS_TONE: Record<GameStatus['status'], string> = {
  ONLINE: 'online',
  MAINTENANCE_ANNOUNCED: 'announced',
  MAINTENANCE: 'maintenance',
};

function NewsLinks({ links }: { links: string[] }) {
  if (links.length === 0) return null;
  return (
    <ul className="mus-news__links">
      {links.map((link) => (
        <li key={link}>
          <a href={link} target="_blank" rel="noopener noreferrer">
            {link}
          </a>
        </li>
      ))}
    </ul>
  );
}

export function LandingPage() {
  const [stats, setStats] = useState<GalaxyStats | null>(null);
  const [online, setOnline] = useState<number | null>(null);
  const [news, setNews] = useState<PublicNews[]>([]);
  const [factions, setFactions] = useState<PublicFaction[]>([]);
  const [gameStatus, setGameStatus] = useState<GameStatus>({
    status: 'ONLINE',
    message: '',
  });
  const [searchParams] = useSearchParams();
  const statusMessage = searchParams.get('maintenance') || gameStatus.message;
  const canRegister = gameStatus.status !== 'MAINTENANCE';

  useEffect(() => {
    api.get<GalaxyStats>('/database/overview').then(setStats).catch(() => undefined);
    api
      .get<unknown[]>('/database/online')
      .then((list) => setOnline(Array.isArray(list) ? list.length : null))
      .catch(() => undefined);
    api.get<GameStatus>('/game-status').then(setGameStatus).catch(() => undefined);
    api
      .get<PublicNews[]>('/news')
      .then((items) => setNews(Array.isArray(items) ? items : []))
      .catch(() => undefined);
    api
      .get<PublicFaction[]>('/factions')
      .then((list) => setFactions(Array.isArray(list) ? list.filter((f) => f.isSelectable) : []))
      .catch(() => undefined);
  }, []);


  const ranked = [...factions].sort((a, b) => b.playerCount - a.playerCount);
  const total = ranked.reduce((sum, f) => sum + f.playerCount, 0);
  const [leftFaction, ...rightFactions] = factions;

  function poster(f: PublicFaction) {
    const art = factionPoster(f.key);
    return (
      <figure className="mus-poster" key={f.id} style={factionColor(f.colorPrimary)}>
        {art && <img src={art.src} width={900} height={1350} alt={art.alt} fetchPriority="high" />}
        <figcaption>
          <b>{art?.slogan ?? f.name}</b>
          <span>
            {f.name} · {f.playerCount.toLocaleString('de-DE')} Commander
          </span>
        </figcaption>
      </figure>
    );
  }

  return (
    <main className="mus">
      <header className="mus-band">
        <div className="mus__wrap mus-band__in">
          <Link className="mus-mark" to="/">
            Star Wars Universe
          </Link>
          <section
            className={`mus-status mus-status--${STATUS_TONE[gameStatus.status]}`}
            aria-label="Spielstatus"
          >
            <span>Spielstatus</span>
            <span className="mus-status__state">{STATUS_LABEL[gameStatus.status]}</span>
            {gameStatus.round != null && <span>Runde {gameStatus.round}</span>}
            {statusMessage && <span>{statusMessage}</span>}
          </section>
          <nav aria-label="Hauptnavigation">
            <a href="#einblicke">Einblicke</a>
            <a href="#lage">Lage</a>
            <a href="#durchsagen">Durchsagen</a>
            <a href={WIKI_URL} target="_blank" rel="noopener noreferrer">
              Wiki
            </a>
            <a href={DISCORD_URL} target="_blank" rel="noopener noreferrer">
              Discord
            </a>
            <Link className="mus-keep" to="/login">
              Login
            </Link>
          </nav>
        </div>
      </header>

      <section className="mus__wrap mus-top" aria-labelledby="hero-title">
        <div className="mus-hero">
          {leftFaction && poster(leftFaction)}
          <div className="mus-desk">
            <h1 id="hero-title">Wer meldet sich zum Dienst?</h1>
            <p>
              Ein kostenloses, rundenbasiertes Strategiespiel im Browser. Wähle deine Seite,
              baue Kolonien aus, rüste Flotten und schreibe deine eigene Geschichte.
            </p>
            <p className="mus-promise">Keine Werbung · Keine Premiumfeatures · Kein Pay-to-win</p>
            <LoginForm
              className="mus-sheet mus-sheet--desk"
              heading={<h2>Zurück zum Dienst</h2>}
              meta={
                <div className="mus-meta mus-meta--row mus-meta--split">
                  <Link to="/lost-password">Passwort vergessen?</Link>
                  {canRegister && <Link to="/register">Neu hier? Registrieren</Link>}
                </div>
              }
            />
          </div>
          {rightFactions.map(poster)}
        </div>
        {canRegister && (
          <div className="mus-actions mus-signup">
            <Link className="mus-btn mus-btn--primary" to="/register">
              Registrieren
            </Link>
            <span>Deine Seite wählst du bei der Registrierung.</span>
          </div>
        )}
      </section>

      <section className="mus-sec mus-sec--tint" id="lage" aria-labelledby="list-title">
        <div className="mus__wrap">
          <h2 id="list-title">
            Lage der Galaxis{gameStatus.round != null && `, Runde ${gameStatus.round}`}
          </h2>
          {ranked.length > 0 && (
            <>
              <div className="mus-split" aria-label="Commander je Fraktion">
                {ranked.map((f) => (
                  <div
                    key={f.id}
                    style={{ ...factionColor(f.colorPrimary), flexGrow: total > 0 ? f.playerCount : 1 }}
                  >
                    {f.name} {f.playerCount.toLocaleString('de-DE')}
                  </div>
                ))}
              </div>
              {ranked.length > 1 && ranked[0].playerCount > ranked[1].playerCount && (
                <p className="mus-lead">
                  {ranked[0].name} führt. {ranked[ranked.length - 1].name} zählt auf dich.
                </p>
              )}
            </>
          )}
          {stats && (
            <dl className="mus-figures" aria-label="Zahlen aus dem laufenden Spiel">
              <div>
                <dd>{stats.settlers.toLocaleString('de-DE')}</dd>
                <dt>Commander</dt>
              </div>
              {online !== null && (
                <div>
                  <dd>{online.toLocaleString('de-DE')}</dd>
                  <dt>gerade online</dt>
                </div>
              )}
              <div>
                <dd>{stats.colonies.toLocaleString('de-DE')}</dd>
                <dt>Kolonien</dt>
              </div>
              <div>
                <dd>{stats.ships.toLocaleString('de-DE')}</dd>
                <dt>Schiffe im Einsatz</dt>
              </div>
              <div>
                <dd>{stats.totalTechs.toLocaleString('de-DE')}</dd>
                <dt>Forschungen</dt>
              </div>
            </dl>
          )}
        </div>
      </section>

      <section className="mus-sec" id="einblicke" aria-labelledby="insights-title">
        <div className="mus__wrap">
          <h2 id="insights-title">Einblicke ins Spiel</h2>
          <ul className="mus-insights">
            {insights.map((item) => (
              <li key={item.title}>
                <h3>{item.title}</h3>
                <p>{item.copy}</p>
                {item.src ? (
                  <img src={item.src} alt={item.alt ?? ''} loading="lazy" />
                ) : (
                  // shortcut: placeholder until the real screenshots are delivered
                  <div className="mus-insights__slot" aria-hidden="true">
                    Screenshot folgt
                  </div>
                )}
              </li>
            ))}
          </ul>
        </div>
      </section>

      <section className="mus-sec mus-sec--rule" id="durchsagen" aria-labelledby="news-title">
        <div className="mus__wrap">
          <h2 id="news-title">Durchsagen</h2>
          {news.length > 0 ? (
            <ul className="mus-news">
              {news.slice(0, 3).map((item) => (
                <li key={item.id}>
                  <p className="mus-news__head">
                    <time dateTime={item.createdAt}>{formatDate(item.createdAt)}</time>
                    {item.isChangelog && <span className="mus-news__tag">Changelog</span>}
                  </p>
                  <h3>{item.title}</h3>
                  <div
                    className="mus-news__text"
                    dangerouslySetInnerHTML={{ __html: item.renderedText }}
                  />
                  <NewsLinks links={item.links} />
                  <Link to={`/news/${item.id}`}>Weiterlesen</Link>
                </li>
              ))}
            </ul>
          ) : (
            <p className="mus-lead">Keine System-News vorhanden.</p>
          )}
        </div>
      </section>

      <section
        className="mus-final"
        aria-labelledby="final-title"
        style={factionColor(ranked[ranked.length - 1]?.colorPrimary)}
      >
        <div className="mus__wrap">
          <h2 id="final-title">Die Front wartet nicht.</h2>
          <p>Fragen? Die Community hilft im Discord, die Regeln stehen im Wiki.</p>
          <div className="mus-actions">
            {canRegister && (
              <Link className="mus-btn mus-btn--primary" to="/register">
                Registrieren
              </Link>
            )}
            <a
              className="mus-btn mus-btn--line"
              href={DISCORD_URL}
              target="_blank"
              rel="noopener noreferrer"
            >
              Discord beitreten
            </a>
            <a
              className="mus-btn mus-btn--line"
              href={WIKI_URL}
              target="_blank"
              rel="noopener noreferrer"
            >
              Wiki lesen
            </a>
          </div>
        </div>
      </section>

      <footer className="mus-foot">
        <div className="mus__wrap mus-foot__in">
          <span>Star Wars Universe, Open Source {new Date().getFullYear()}</span>
          <LegalLinks />
          <a href="https://github.com/swuniverse" target="_blank" rel="noopener noreferrer">
            GitHub
          </a>
          <a href={DISCORD_URL} target="_blank" rel="noopener noreferrer">
            Discord
          </a>
          <p className="mus-foot__legal">
            Star Wars ist eine eingetragene Marke von Lucasfilm Ltd. Star Wars Universe ist ein
            nicht-kommerzielles Fanprojekt ohne Verbindung zu Lucasfilm oder Disney.
          </p>
        </div>
      </footer>

      <div className="mus-mobile">
        <Link className="mus-btn mus-btn--line" to="/login">
          Login
        </Link>
        {canRegister && (
          <Link className="mus-btn mus-btn--primary" to="/register">
            Registrieren
          </Link>
        )}
      </div>
    </main>
  );
}
